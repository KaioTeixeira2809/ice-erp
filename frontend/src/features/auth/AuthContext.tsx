import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

import { apiRequest, setAccessToken, type AuthUser, type TokenResponse } from "../../lib/api";

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  needsBootstrap: boolean;
  hasPermission: (code: string) => boolean;
  login: (email: string, password: string) => Promise<void>;
  bootstrapAdmin: (payload: {
    full_name: string;
    email: string;
    password: string;
    phone?: string;
    company_name?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsBootstrap, setNeedsBootstrap] = useState(false);

  const initSession = useCallback(async () => {
    setLoading(true);
    try {
      const status = await apiRequest<{ needs_bootstrap: boolean }>("/auth/bootstrap-status", {
        skipAuthRetry: true,
      });
      setNeedsBootstrap(status.needs_bootstrap);

      if (!status.needs_bootstrap) {
        try {
          const renewed = await apiRequest<TokenResponse>("/auth/refresh", {
            method: "POST",
            skipAuthRetry: true,
          });
          setAccessToken(renewed.access_token);
          setUser(renewed.user);
        } catch {
          setAccessToken(null);
          setUser(null);
        }
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void initSession();
  }, [initSession]);

  const login = useCallback(async (email: string, password: string) => {
    const data = await apiRequest<TokenResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
      skipAuthRetry: true,
    });
    setAccessToken(data.access_token);
    setUser(data.user);
    setNeedsBootstrap(false);
  }, []);

  const bootstrapAdmin = useCallback(
    async (payload: {
      full_name: string;
      email: string;
      password: string;
      phone?: string;
      company_name?: string;
    }) => {
      const data = await apiRequest<TokenResponse>("/auth/bootstrap", {
        method: "POST",
        body: JSON.stringify(payload),
        skipAuthRetry: true,
      });
      setAccessToken(data.access_token);
      setUser(data.user);
      setNeedsBootstrap(false);
    },
    [],
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest<void>("/auth/logout", {
        method: "POST",
        skipAuthRetry: true,
      });
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const me = await apiRequest<AuthUser>("/auth/me");
    setUser(me);
  }, []);

  const hasPermission = useCallback(
    (code: string) => {
      if (!user) return false;
      if (user.is_superuser) return true;
      return user.permissions.includes(code);
    },
    [user],
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        needsBootstrap,
        hasPermission,
        login,
        bootstrapAdmin,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth deve ser utilizado dentro de AuthProvider.");
  }
  return ctx;
}
