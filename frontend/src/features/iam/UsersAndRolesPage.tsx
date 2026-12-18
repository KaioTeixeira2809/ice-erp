import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { UserPlus, Shield, Users as UsersIcon, Check } from "lucide-react";

import { apiRequest, type RoleSummary } from "../../lib/api";
import { useAuth } from "../auth/AuthContext";

interface PermissionItem {
  id: string;
  code: string;
  module: string;
  description: string;
}

interface RoleDetail extends RoleSummary {
  description: string | null;
  permissions: PermissionItem[];
}

interface UserItem {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  is_active: boolean;
  is_superuser: boolean;
  roles: RoleSummary[];
}

interface EmployeeItem {
  id: string;
  user_id: string | null;
  full_name: string;
  phone: string | null;
  email: string | null;
  job_title: string;
  is_active: boolean;
}

export function UsersAndRolesPage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"users" | "roles" | "employees">("users");
  const [feedback, setFeedback] = useState<string | null>(null);

  // Form novo usuário
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [jobTitle, setJobTitle] = useState("Operacional");
  const [selectedRoleId, setSelectedRoleId] = useState("");

  // Edição de perfil selecionado
  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [editingPerms, setEditingPerms] = useState<string[]>([]);

  const canManageUsers = hasPermission("users:manage");
  const canReadRoles = hasPermission("roles:read");
  const canManageRoles = hasPermission("roles:manage");

  const { data: users = [] } = useQuery({
    queryKey: ["iam-users"],
    queryFn: () => apiRequest<UserItem[]>("/iam/users"),
  });

  const { data: employees = [] } = useQuery({
    queryKey: ["iam-employees"],
    queryFn: () => apiRequest<EmployeeItem[]>("/iam/employees"),
  });

  const { data: roles = [] } = useQuery({
    queryKey: ["iam-roles"],
    queryFn: () => apiRequest<RoleDetail[]>("/iam/roles"),
    enabled: canReadRoles,
  });

  const { data: permissions = [] } = useQuery({
    queryKey: ["iam-permissions"],
    queryFn: () => apiRequest<PermissionItem[]>("/iam/permissions"),
    enabled: canReadRoles,
  });

  const createUserMutation = useMutation({
    mutationFn: () =>
      apiRequest<UserItem>("/iam/users", {
        method: "POST",
        body: JSON.stringify({
          full_name: fullName,
          email,
          password,
          job_title: jobTitle,
          role_ids: selectedRoleId ? [selectedRoleId] : [],
          create_employee: true,
        }),
      }),
    onSuccess: () => {
      setFullName("");
      setEmail("");
      setPassword("");
      setFeedback("Usuário e colaborador criados com sucesso.");
      void queryClient.invalidateQueries({ queryKey: ["iam-users"] });
      void queryClient.invalidateQueries({ queryKey: ["iam-employees"] });
    },
  });

  const toggleUserActiveMutation = useMutation({
    mutationFn: (u: UserItem) =>
      apiRequest<UserItem>(`/iam/users/${u.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !u.is_active }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["iam-users"] });
    },
  });

  const saveRolePermsMutation = useMutation({
    mutationFn: () =>
      apiRequest<RoleDetail>(`/iam/roles/${editingRoleId}`, {
        method: "PATCH",
        body: JSON.stringify({ permission_codes: editingPerms }),
      }),
    onSuccess: () => {
      setEditingRoleId(null);
      setFeedback("Permissões do perfil atualizadas.");
      void queryClient.invalidateQueries({ queryKey: ["iam-roles"] });
    },
  });

  const handleCreateUser = (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    createUserMutation.mutate();
  };

  const openRoleEditor = (role: RoleDetail) => {
    setEditingRoleId(role.id);
    setEditingPerms(role.permissions.map((p) => p.code));
  };

  const togglePerm = (code: string) => {
    setEditingPerms((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code],
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xs font-semibold text-slate-700 dark:text-slate-100">Usuários, Perfis e Equipe</h1>
          <p className="text-xs text-slate-400 dark:text-slate-400">
            Controle de acessos configurável por perfil e cadastro operacional de colaboradores.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-[#242942] dark:bg-[#131626]">
          <button
            type="button"
            onClick={() => setTab("users")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              tab === "users"
                ? "bg-[#5B5CE6] text-white"
                : "text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            Usuários ({users.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("employees")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              tab === "employees"
                ? "bg-[#5B5CE6] text-white"
                : "text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            Colaboradores ({employees.length})
          </button>
          {canReadRoles && (
            <button
              type="button"
              onClick={() => setTab("roles")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === "roles"
                  ? "bg-[#5B5CE6] text-white"
                  : "text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              Perfis RBAC ({roles.length})
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300">
          {feedback}
        </div>
      )}

      {tab === "users" && (
        <div className="grid gap-4 lg:grid-cols-3">
          {canManageUsers && (
            <form
              onSubmit={handleCreateUser}
              className="space-y-3 rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827] shadow-xs"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-100">
                <UserPlus className="h-4 w-4 text-[#5B5CE6]" />
                Novo Usuário
              </div>
              <input
                type="text"
                required
                placeholder="Nome completo"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                type="email"
                required
                placeholder="E-mail de acesso"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                type="password"
                required
                minLength={8}
                placeholder="Senha inicial (mín. 8)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                type="text"
                required
                placeholder="Função (ex: Entregador, Produção)"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <select
                value={selectedRoleId}
                onChange={(e) => setSelectedRoleId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="">Selecione um perfil...</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
              {createUserMutation.isError && (
                <p className="text-xs text-rose-600">
                  {createUserMutation.error instanceof Error
                    ? createUserMutation.error.message
                    : "Erro ao criar usuário."}
                </p>
              )}
              <button
                type="submit"
                disabled={createUserMutation.isPending}
                className="w-full rounded-xl bg-[#5B5CE6] py-2 text-xs font-semibold text-white hover:bg-indigo-600 disabled:opacity-50"
              >
                {createUserMutation.isPending ? "Salvando..." : "Cadastrar Usuário"}
              </button>
            </form>
          )}

          <div
            className={`${canManageUsers ? "lg:col-span-2" : "lg:col-span-3"} overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]`}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200/80 dark:border-slate-800 bg-slate-50 text-[11px] uppercase text-slate-400 dark:bg-slate-800/70 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2">Usuário</th>
                    <th className="px-3 py-2">Perfis</th>
                    <th className="px-3 py-2">Status</th>
                    {canManageUsers && <th className="px-3 py-2 text-right">Ação</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="px-3 py-2">
                        <p className="font-semibold text-slate-700 dark:text-slate-100">{u.full_name}</p>
                        <p className="text-xs text-slate-400 dark:text-slate-400">{u.email}</p>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap gap-1">
                          {u.roles.map((r) => (
                            <span
                              key={r.id}
                              className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            >
                              {r.name}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                            u.is_active
                              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                              : "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
                          }`}
                        >
                          {u.is_active ? "Ativo" : "Inativo"}
                        </span>
                      </td>
                      {canManageUsers && (
                        <td className="px-3 py-2 text-right">
                          {!u.is_superuser && (
                            <button
                              type="button"
                              onClick={() => toggleUserActiveMutation.mutate(u)}
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#242942] dark:bg-[#1B1F34] dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                              {u.is_active ? "Desativar" : "Reativar"}
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === "employees" && (
        <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center gap-2 border-b border-slate-200/80 dark:border-slate-800 px-5 py-4">
            <UsersIcon className="h-4 w-4 text-[#5B5CE6]" />
            <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-100">Quadro de Colaboradores</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200/80 dark:border-slate-800 bg-slate-50 text-[11px] uppercase text-slate-400 dark:bg-slate-800/70 dark:text-slate-400">
                <tr>
                  <th className="px-3 py-2">Nome</th>
                  <th className="px-3 py-2">Função</th>
                  <th className="px-3 py-2">Contato</th>
                  <th className="px-3 py-2">Situação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {employees.map((emp) => (
                  <tr key={emp.id}>
                    <td className="px-3 py-2 font-medium text-slate-700 dark:text-slate-100">{emp.full_name}</td>
                    <td className="px-3 py-2 text-slate-400 dark:text-slate-300">{emp.job_title}</td>
                    <td className="px-3 py-2 text-xs text-slate-400 dark:text-slate-400">
                      {emp.email || emp.phone || "—"}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                          emp.is_active
                            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                            : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300"
                        }`}
                      >
                        {emp.is_active ? "Ativo" : "Inativo"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "roles" && canReadRoles && (
        <div className="grid gap-4 lg:grid-cols-2">
          {roles.map((role) => (
            <div key={role.id} className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827] shadow-xs">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Shield className="h-4 w-4 text-[#5B5CE6]" />
                    <h3 className="font-bold text-slate-700 dark:text-slate-100">{role.name}</h3>
                  </div>
                  <p className="mt-1 text-xs text-slate-400 dark:text-slate-400">{role.description}</p>
                </div>
                {canManageRoles && (
                  <button
                    type="button"
                    onClick={() => openRoleEditor(role)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#242942] dark:bg-[#1B1F34] dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Editar Permissões
                  </button>
                )}
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {role.permissions.map((perm) => (
                  <span
                    key={perm.id}
                    className="rounded-md bg-[#ECECFF] px-2 py-0.5 text-[11px] font-medium text-[#5B5CE6] dark:bg-[#5B5CE6]/20 dark:text-indigo-300"
                  >
                    {perm.code}
                  </span>
                ))}
              </div>

              {editingRoleId === role.id && (
                <div className="mt-4 border-t border-slate-200/80 dark:border-slate-800 pt-4">
                  <p className="mb-2 text-xs font-bold uppercase text-slate-400 dark:text-slate-400">
                    Selecionar Permissões
                  </p>
                  <div className="grid max-h-60 gap-1.5 overflow-y-auto sm:grid-cols-2">
                    {permissions.map((p) => {
                      const checked = editingPerms.includes(p.code);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => togglePerm(p.code)}
                          className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition ${
                            checked
                              ? "border-[#5B5CE6] bg-[#ECECFF] text-[#17182B] dark:border-[#5B5CE6] dark:bg-[#5B5CE6]/20 dark:text-indigo-200"
                              : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-[#242942] dark:text-slate-300 dark:hover:bg-slate-800/70"
                          }`}
                        >
                          <span
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              checked
                                ? "border-sky-600 bg-[#5B5CE6] text-white"
                                : "border-slate-300"
                            }`}
                          >
                            {checked && <Check className="h-3 w-3" />}
                          </span>
                          <span className="truncate font-mono text-[11px]">{p.code}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-3 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingRoleId(null)}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-400 dark:text-slate-300"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() => saveRolePermsMutation.mutate()}
                      disabled={saveRolePermsMutation.isPending}
                      className="rounded-lg bg-[#5B5CE6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-600"
                    >
                      Salvar Permissões
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
