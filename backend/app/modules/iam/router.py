import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Cookie, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.audit import AuditLog, record_audit_log
from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import (
    create_access_token,
    generate_refresh_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.modules.iam.catalog import PERMISSION_CATALOG, seed_iam_and_settings
from app.modules.iam.deps import get_client_ip, get_current_user, require_permissions
from app.modules.iam.models import Employee, Permission, RefreshToken, Role, User
from app.modules.iam.schemas import (
    AuditLogOut,
    AuthMeOut,
    BootstrapAdminIn,
    EmployeeCreateIn,
    EmployeeOut,
    EmployeeUpdateIn,
    LoginIn,
    PermissionOut,
    RoleCreateIn,
    RoleOut,
    RoleUpdateIn,
    TokenResponseOut,
    UserCreateIn,
    UserOut,
    UserUpdateIn,
)
from app.modules.settings.models import CompanySettings
from app.modules.settings.seed import seed_operational_defaults

auth_router = APIRouter(prefix="/auth", tags=["Autenticação"])
iam_router = APIRouter(prefix="/iam", tags=["Usuários, Perfis e Auditoria"])

REFRESH_COOKIE_NAME = "ice_refresh_token"


def _as_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=UTC)


def _build_auth_me(user: User) -> AuthMeOut:
    perms = sorted(
        {p.code for p in PERMISSION_CATALOG} if user.is_superuser else user.permission_codes()
    )
    return AuthMeOut(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        phone=user.phone,
        scope=user.scope,
        is_active=user.is_active,
        is_superuser=user.is_superuser,
        last_login_at=user.last_login_at,
        roles=user.roles,
        permissions=perms,
    )


def _set_refresh_cookie(response: Response, raw_token: str) -> None:
    settings = get_settings()
    samesite = (
        "none"
        if settings.cookie_secure and settings.cookie_samesite == "none"
        else settings.cookie_samesite
    )
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=raw_token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=samesite,
        max_age=settings.refresh_token_expire_days * 86400,
        path=f"{settings.api_v1_prefix}/auth",
    )


def _issue_session(
    db: Session,
    *,
    user: User,
    request: Request,
    response: Response,
) -> TokenResponseOut:
    settings = get_settings()
    now = datetime.now(UTC)
    raw_refresh = generate_refresh_token()
    db.add(
        RefreshToken(
            user_id=user.id,
            token_hash=hash_token(raw_refresh),
            expires_at=now + timedelta(days=settings.refresh_token_expire_days),
            user_agent=(request.headers.get("user-agent") or "")[:255] or None,
            ip_address=get_client_ip(request),
            created_at=now,
        )
    )
    user.last_login_at = now
    user.failed_login_attempts = 0
    user.locked_until = None

    access_token = create_access_token(
        subject=str(user.id),
        scope=user.scope,
        extra_claims={"is_superuser": user.is_superuser},
    )
    _set_refresh_cookie(response, raw_refresh)
    return TokenResponseOut(
        access_token=access_token,
        expires_in_minutes=settings.access_token_expire_minutes,
        user=_build_auth_me(user),
    )


@auth_router.get("/bootstrap-status")
def bootstrap_status(db: Session = Depends(get_db)) -> dict[str, bool]:
    """Indica se o sistema ainda precisa da criação do primeiro administrador."""
    user_count = db.scalar(select(func.count()).select_from(User)) or 0
    return {"needs_bootstrap": user_count == 0}


@auth_router.post(
    "/bootstrap",
    response_model=TokenResponseOut,
    status_code=status.HTTP_201_CREATED,
)
def bootstrap_admin(
    payload: BootstrapAdminIn,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> TokenResponseOut:
    """Cria o primeiro usuário administrador quando o banco ainda não possui contas."""
    existing_count = db.scalar(select(func.count()).select_from(User)) or 0
    if existing_count > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="O sistema já foi inicializado com um administrador.",
        )

    seed_iam_and_settings(db)
    seed_operational_defaults(db)
    admin_role = db.scalar(select(Role).where(Role.slug == "admin"))

    user = User(
        full_name=payload.full_name.strip(),
        email=payload.email.lower().strip(),
        phone=payload.phone,
        password_hash=hash_password(payload.password),
        scope="internal",
        is_active=True,
        is_superuser=True,
        roles=[admin_role] if admin_role else [],
    )
    db.add(user)
    db.flush()

    db.add(
        Employee(
            user_id=user.id,
            full_name=user.full_name,
            phone=user.phone,
            email=user.email,
            job_title="Proprietário / Administrador",
            is_active=True,
        )
    )

    if payload.company_name:
        company = db.scalar(
            select(CompanySettings).where(CompanySettings.singleton_key == "default")
        )
        if company:
            company.company_name = payload.company_name.strip()

    record_audit_log(
        db,
        actor_user_id=user.id,
        entity_type="user",
        entity_id=user.id,
        action="bootstrap_admin",
        new_values={"email": user.email, "roles": ["admin"]},
        ip_address=get_client_ip(request),
    )

    token_resp = _issue_session(db, user=user, request=request, response=response)
    db.commit()
    return token_resp


@auth_router.post("/login", response_model=TokenResponseOut)
def login(
    payload: LoginIn,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> TokenResponseOut:
    settings = get_settings()
    now = datetime.now(UTC)
    user = db.scalar(select(User).where(User.email == payload.email.lower().strip()))

    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="E-mail ou senha inválidos.",
        )

    if user.locked_until and _as_utc(user.locked_until) > now:
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED,
            detail=(
                "Conta temporariamente bloqueada por excesso de tentativas. Aguarde alguns minutos."
            ),
        )

    if not verify_password(payload.password, user.password_hash):
        user.failed_login_attempts += 1
        if user.failed_login_attempts >= settings.max_login_attempts:
            user.locked_until = now + timedelta(minutes=settings.lockout_minutes)
        record_audit_log(
            db,
            actor_user_id=user.id,
            entity_type="auth",
            entity_id=user.id,
            action="login_failed",
            new_values={"attempts": user.failed_login_attempts},
            ip_address=get_client_ip(request),
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="E-mail ou senha inválidos.",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Usuário desativado. Procure o administrador.",
        )

    token_resp = _issue_session(db, user=user, request=request, response=response)
    record_audit_log(
        db,
        actor_user_id=user.id,
        entity_type="auth",
        entity_id=user.id,
        action="login",
        ip_address=get_client_ip(request),
    )
    db.commit()
    return token_resp


@auth_router.post("/refresh", response_model=TokenResponseOut)
def refresh_session(
    request: Request,
    response: Response,
    refresh_token: str | None = Cookie(default=None, alias=REFRESH_COOKIE_NAME),
    db: Session = Depends(get_db),
) -> TokenResponseOut:
    if not refresh_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sessão expirada ou ausente.",
        )

    now = datetime.now(UTC)
    stored = db.scalar(
        select(RefreshToken).where(RefreshToken.token_hash == hash_token(refresh_token))
    )
    if stored is None or stored.revoked_at is not None or _as_utc(stored.expires_at) <= now:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token de renovação inválido ou expirado.",
        )

    user = db.scalar(select(User).where(User.id == stored.user_id))
    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Usuário inativo ou inexistente.",
        )

    stored.revoked_at = now
    token_resp = _issue_session(db, user=user, request=request, response=response)
    db.commit()
    return token_resp


@auth_router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    response: Response,
    refresh_token: str | None = Cookie(default=None, alias=REFRESH_COOKIE_NAME),
    db: Session = Depends(get_db),
) -> None:
    settings = get_settings()
    if refresh_token:
        stored = db.scalar(
            select(RefreshToken).where(RefreshToken.token_hash == hash_token(refresh_token))
        )
        if stored and stored.revoked_at is None:
            stored.revoked_at = datetime.now(UTC)
            db.commit()

    response.delete_cookie(
        key=REFRESH_COOKIE_NAME,
        path=f"{settings.api_v1_prefix}/auth",
        secure=settings.cookie_secure,
        samesite="none"
        if settings.cookie_secure and settings.cookie_samesite == "none"
        else settings.cookie_samesite,
    )


@auth_router.get("/me", response_model=AuthMeOut)
def me(current_user: User = Depends(get_current_user)) -> AuthMeOut:
    return _build_auth_me(current_user)


# --- Perfis e Permissões (RBAC Configurável) ---


@iam_router.get(
    "/permissions",
    response_model=list[PermissionOut],
    dependencies=[Depends(require_permissions("roles:read"))],
)
def list_permissions(db: Session = Depends(get_db)) -> list[Permission]:
    return list(db.scalars(select(Permission).order_by(Permission.module, Permission.code)).all())


@iam_router.get(
    "/roles",
    response_model=list[RoleOut],
    dependencies=[Depends(require_permissions("roles:read"))],
)
def list_roles(db: Session = Depends(get_db)) -> list[Role]:
    return list(db.scalars(select(Role).order_by(Role.name)).all())


def _resolve_permissions(db: Session, codes: list[str]) -> list[Permission]:
    if not codes:
        return []
    perms = list(db.scalars(select(Permission).where(Permission.code.in_(codes))).all())
    found = {p.code for p in perms}
    unknown = sorted(set(codes) - found)
    if unknown:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Permissões desconhecidas: {', '.join(unknown)}",
        )
    return perms


@iam_router.post(
    "/roles",
    response_model=RoleOut,
    status_code=status.HTTP_201_CREATED,
)
def create_role(
    payload: RoleCreateIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("roles:manage")),
) -> Role:
    if db.scalar(select(Role).where(Role.slug == payload.slug)):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Já existe um perfil com este identificador.",
        )

    perms = _resolve_permissions(db, payload.permission_codes)
    role = Role(
        slug=payload.slug,
        name=payload.name.strip(),
        description=payload.description,
        is_system=False,
        is_active=True,
        permissions=perms,
    )
    db.add(role)
    db.flush()

    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="role",
        entity_id=role.id,
        action="create",
        new_values={
            "slug": role.slug,
            "name": role.name,
            "permissions": sorted(p.code for p in perms),
        },
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(role)
    return role


@iam_router.patch("/roles/{role_id}", response_model=RoleOut)
def update_role(
    role_id: uuid.UUID,
    payload: RoleUpdateIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("roles:manage")),
) -> Role:
    role = db.scalar(select(Role).where(Role.id == role_id))
    if role is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Perfil não encontrado.")

    old_snapshot = {
        "name": role.name,
        "description": role.description,
        "is_active": role.is_active,
        "permissions": sorted(p.code for p in role.permissions),
    }

    if payload.name is not None:
        role.name = payload.name.strip()
    if payload.description is not None:
        role.description = payload.description
    if payload.is_active is not None:
        if role.slug == "admin" and not payload.is_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="O perfil Administrador padrão não pode ser desativado.",
            )
        role.is_active = payload.is_active
    if payload.permission_codes is not None:
        role.permissions = _resolve_permissions(db, payload.permission_codes)

    new_snapshot = {
        "name": role.name,
        "description": role.description,
        "is_active": role.is_active,
        "permissions": sorted(p.code for p in role.permissions),
    }
    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="role",
        entity_id=role.id,
        action="update",
        old_values=old_snapshot,
        new_values=new_snapshot,
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(role)
    return role


# --- Usuários e Colaboradores ---


@iam_router.get(
    "/users",
    response_model=list[UserOut],
    dependencies=[Depends(require_permissions("users:read"))],
)
def list_users(db: Session = Depends(get_db)) -> list[User]:
    return list(db.scalars(select(User).order_by(User.full_name)).all())


def _resolve_roles(db: Session, role_ids: list[uuid.UUID]) -> list[Role]:
    if not role_ids:
        return []
    roles = list(db.scalars(select(Role).where(Role.id.in_(role_ids))).all())
    if len(roles) != len(set(role_ids)):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Um ou mais perfis informados não existem.",
        )
    return roles


@iam_router.post(
    "/users",
    response_model=UserOut,
    status_code=status.HTTP_201_CREATED,
)
def create_user(
    payload: UserCreateIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("users:manage")),
) -> User:
    email = payload.email.lower().strip()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Já existe um usuário cadastrado com este e-mail.",
        )

    roles = _resolve_roles(db, payload.role_ids)
    user = User(
        full_name=payload.full_name.strip(),
        email=email,
        phone=payload.phone,
        password_hash=hash_password(payload.password),
        scope="internal",
        is_active=payload.is_active,
        is_superuser=False,
        roles=roles,
    )
    db.add(user)
    db.flush()

    if payload.create_employee:
        db.add(
            Employee(
                user_id=user.id,
                full_name=user.full_name,
                phone=user.phone,
                email=user.email,
                job_title=payload.job_title.strip(),
                is_active=user.is_active,
            )
        )

    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="user",
        entity_id=user.id,
        action="create",
        new_values={
            "email": user.email,
            "full_name": user.full_name,
            "roles": [r.slug for r in roles],
            "is_active": user.is_active,
        },
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(user)
    return user


@iam_router.patch("/users/{user_id}", response_model=UserOut)
def update_user(
    user_id: uuid.UUID,
    payload: UserUpdateIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("users:manage")),
) -> User:
    user = db.scalar(select(User).where(User.id == user_id))
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Usuário não encontrado.")

    old_snapshot = {
        "full_name": user.full_name,
        "phone": user.phone,
        "is_active": user.is_active,
        "roles": [r.slug for r in user.roles],
    }

    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.phone is not None:
        user.phone = payload.phone
    if payload.role_ids is not None:
        user.roles = _resolve_roles(db, payload.role_ids)
    if payload.password is not None:
        user.password_hash = hash_password(payload.password)
    if payload.is_active is not None:
        if user.id == actor.id and not payload.is_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Você não pode desativar sua própria conta.",
            )
        user.is_active = payload.is_active
        if not payload.is_active:
            # Revoga imediatamente sessões ativas do usuário desativado
            now = datetime.now(UTC)
            active_tokens = db.scalars(
                select(RefreshToken).where(
                    RefreshToken.user_id == user.id,
                    RefreshToken.revoked_at.is_(None),
                )
            ).all()
            for token in active_tokens:
                token.revoked_at = now

    new_snapshot = {
        "full_name": user.full_name,
        "phone": user.phone,
        "is_active": user.is_active,
        "roles": [r.slug for r in user.roles],
        "password_changed": payload.password is not None,
    }
    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="user",
        entity_id=user.id,
        action="update",
        old_values=old_snapshot,
        new_values=new_snapshot,
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(user)
    return user


@iam_router.get(
    "/employees",
    response_model=list[EmployeeOut],
    dependencies=[Depends(require_permissions("users:read"))],
)
def list_employees(db: Session = Depends(get_db)) -> list[Employee]:
    return list(db.scalars(select(Employee).order_by(Employee.full_name)).all())


@iam_router.post(
    "/employees",
    response_model=EmployeeOut,
    status_code=status.HTTP_201_CREATED,
)
def create_employee(
    payload: EmployeeCreateIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("users:manage")),
) -> Employee:
    employee = Employee(
        user_id=payload.user_id,
        full_name=payload.full_name.strip(),
        phone=payload.phone,
        email=payload.email.lower().strip() if payload.email else None,
        job_title=payload.job_title.strip(),
        hired_at=payload.hired_at,
        notes=payload.notes,
        is_active=True,
    )
    db.add(employee)
    db.flush()

    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="employee",
        entity_id=employee.id,
        action="create",
        new_values={"full_name": employee.full_name, "job_title": employee.job_title},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(employee)
    return employee


@iam_router.patch("/employees/{employee_id}", response_model=EmployeeOut)
def update_employee(
    employee_id: uuid.UUID,
    payload: EmployeeUpdateIn,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_permissions("users:manage")),
) -> Employee:
    employee = db.scalar(select(Employee).where(Employee.id == employee_id))
    if employee is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Colaborador não encontrado.",
        )

    old_snapshot = {
        "full_name": employee.full_name,
        "job_title": employee.job_title,
        "is_active": employee.is_active,
    }
    for field in ("full_name", "phone", "job_title", "hired_at", "is_active", "notes"):
        val = getattr(payload, field)
        if val is not None:
            setattr(employee, field, val.strip() if isinstance(val, str) else val)
    if payload.email is not None:
        employee.email = payload.email.lower().strip()

    record_audit_log(
        db,
        actor_user_id=actor.id,
        entity_type="employee",
        entity_id=employee.id,
        action="update",
        old_values=old_snapshot,
        new_values={
            "full_name": employee.full_name,
            "job_title": employee.job_title,
            "is_active": employee.is_active,
        },
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(employee)
    return employee


# --- Auditoria ---


@iam_router.get(
    "/audit-logs",
    response_model=list[AuditLogOut],
    dependencies=[Depends(require_permissions("audit:read"))],
)
def list_audit_logs(
    entity_type: str | None = Query(default=None),
    action: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> list[AuditLog]:
    stmt = select(AuditLog)
    if entity_type:
        stmt = stmt.where(AuditLog.entity_type == entity_type)
    if action:
        stmt = stmt.where(AuditLog.action == action)
    stmt = stmt.order_by(AuditLog.created_at.desc()).limit(limit).offset(offset)
    return list(db.scalars(stmt).all())
