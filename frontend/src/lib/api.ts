export interface RoleSummary {
  id: string;
  slug: string;
  name: string;
  is_system: boolean;
  is_active: boolean;
}

export interface AuthUser {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  scope: string;
  is_active: boolean;
  is_superuser: boolean;
  last_login_at: string | null;
  roles: RoleSummary[];
  permissions: string[];
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in_minutes: number;
  user: AuthUser;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function resolveApiBase(): string {
  const raw = (import.meta.env.VITE_API_BASE_URL ?? "").trim();
  if (!raw) return "/api/v1";
  const cleaned = raw.replace(/\/+$/, "");
  return cleaned.endsWith("/api/v1") ? cleaned : `${cleaned}/api/v1`;
}

export const API_BASE = resolveApiBase();

let accessTokenMemory: string | null = null;
let refreshPromise: Promise<string | null> | null = null;

export function setAccessToken(token: string | null): void {
  accessTokenMemory = token;
}

export function getAccessToken(): string | null {
  return accessTokenMemory;
}

async function tryRefreshToken(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(`${API_BASE}/auth/refresh`, {
          method: "POST",
          credentials: "include",
        });
        if (!res.ok) {
          setAccessToken(null);
          return null;
        }
        const data = (await res.json()) as TokenResponse;
        setAccessToken(data.access_token);
        return data.access_token;
      } catch {
        setAccessToken(null);
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { idempotent?: boolean; skipAuthRetry?: boolean } = {},
): Promise<T> {
  const { idempotent, skipAuthRetry, headers, ...rest } = options;

  const buildHeaders = (token: string | null): HeadersInit => {
    const h = new Headers(headers);
    if (!h.has("Content-Type") && rest.body && !(rest.body instanceof FormData)) {
      h.set("Content-Type", "application/json");
    }
    if (token) {
      h.set("Authorization", `Bearer ${token}`);
    }
    if (idempotent && !h.has("Idempotency-Key")) {
      h.set("Idempotency-Key", crypto.randomUUID());
    }
    return h;
  };

  const performFetch = async (token: string | null) => {
    const canRetryTransient =
      !rest.method || rest.method.toUpperCase() === "GET" || path.startsWith("/auth/");
    const maxAttempts = canRetryTransient ? 2 : 1;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const resp = await fetch(`${API_BASE}${path}`, {
          ...rest,
          credentials: "include",
          headers: buildHeaders(token),
        });
        if ([502, 503, 504].includes(resp.status) && attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 2500));
          continue;
        }
        return resp;
      } catch (err) {
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 2500));
          continue;
        }
        if (err instanceof TypeError) {
          throw new ApiError(
            503,
            "Não foi possível conectar ao servidor agora (ele pode estar acordando no plano gratuito). Aguarde alguns segundos e tente novamente.",
          );
        }
        throw err;
      }
    }
    throw new ApiError(503, "Servidor temporariamente indisponível.");
  };

  let res = await performFetch(accessTokenMemory);

  if (res.status === 401 && !skipAuthRetry && !path.startsWith("/auth/login")) {
    const renewed = await tryRefreshToken();
    if (renewed) {
      res = await performFetch(renewed);
    }
  }

  if (!res.ok) {
    let message = `Erro ${res.status}`;
    try {
      const errBody = (await res.json()) as { detail?: string };
      if (errBody.detail) {
        message = errBody.detail;
      }
    } catch {
      // ignora corpo não-JSON
    }
    throw new ApiError(res.status, message);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}

export async function downloadAuthenticatedFile(path: string, filename: string): Promise<void> {
  const runFetch = (token: string | null) =>
    fetch(`${API_BASE}${path}`, {
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });

  let res = await runFetch(accessTokenMemory);
  if (res.status === 401) {
    const renewed = await tryRefreshToken();
    if (renewed) {
      res = await runFetch(renewed);
    }
  }
  if (!res.ok) {
    throw new ApiError(res.status, "Falha ao exportar arquivo.");
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
