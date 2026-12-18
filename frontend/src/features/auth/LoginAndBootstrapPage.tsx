import { useState, type FormEvent } from "react";
import { Snowflake, Lock, Mail, UserCheck, Building2, Moon, Sun } from "lucide-react";

import { useTheme } from "../theme/ThemeContext";
import { useAuth } from "./AuthContext";

export function LoginAndBootstrapPage() {
  const { needsBootstrap, login, bootstrapAdmin } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [fullName, setFullName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (needsBootstrap) {
        await bootstrapAdmin({
          full_name: fullName,
          email,
          password,
          phone: phone || undefined,
          company_name: companyName || undefined,
        });
      } else {
        await login(email, password);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha na autenticação.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-[#F7F8FC] p-4 dark:bg-[#0B0F1A]">
      <button
        type="button"
        onClick={toggleTheme}
        className="absolute right-4 top-4 rounded-full border border-slate-200 bg-white p-1.5 text-slate-500 dark:border-slate-800 dark:bg-[#111623] dark:text-amber-400"
        title="Alternar tema"
      >
        {theme === "dark" ? (
          <Sun className="h-3.5 w-3.5" strokeWidth={1.5} />
        ) : (
          <Moon className="h-3.5 w-3.5" strokeWidth={1.5} />
        )}
      </button>

      <div className="w-full max-w-sm rounded-xl border border-slate-200/80 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-[#111623]">
        <div className="mb-5 flex items-center gap-2">
          <Snowflake className="h-4 w-4 text-[#5B5CE6]" strokeWidth={1.6} />
          <span className="text-sm font-bold text-[#5B5CE6] dark:text-indigo-400">gelo.erp</span>
        </div>

        <h1 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
          {needsBootstrap ? "Criar administrador inicial" : "Entrar no sistema"}
        </h1>
        <p className="mt-0.5 text-[11px] text-slate-400">
          {needsBootstrap
            ? "Cadastre a conta principal para iniciar o uso."
            : "Informe seu e-mail e senha cadastrados."}
        </p>

        {error && (
          <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-2 text-[11px] text-rose-600 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-2.5">
          {needsBootstrap && (
            <>
              <div className="relative">
                <Building2 className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" strokeWidth={1.5} />
                <input
                  type="text"
                  placeholder="Nome da Empresa"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full rounded-lg border py-1.5 pl-8 pr-3 text-xs focus:border-[#5B5CE6] focus:outline-none"
                />
              </div>
              <div className="relative">
                <UserCheck className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" strokeWidth={1.5} />
                <input
                  type="text"
                  required
                  placeholder="Seu Nome Completo *"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-lg border py-1.5 pl-8 pr-3 text-xs focus:border-[#5B5CE6] focus:outline-none"
                />
              </div>
              <input
                type="tel"
                placeholder="WhatsApp (opcional)"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-lg border px-3 py-1.5 text-xs focus:border-[#5B5CE6] focus:outline-none"
              />
            </>
          )}

          <div className="relative">
            <Mail className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" strokeWidth={1.5} />
            <input
              type="email"
              required
              placeholder="E-mail"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border py-1.5 pl-8 pr-3 text-xs focus:border-[#5B5CE6] focus:outline-none"
            />
          </div>

          <div className="relative">
            <Lock className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" strokeWidth={1.5} />
            <input
              type="password"
              required
              minLength={needsBootstrap ? 8 : 1}
              placeholder={needsBootstrap ? "Senha (mín. 8 caracteres)" : "Senha"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border py-1.5 pl-8 pr-3 text-xs focus:border-[#5B5CE6] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-[#5B5CE6] py-2 text-xs font-medium text-white transition hover:bg-indigo-600 disabled:opacity-50"
          >
            {submitting
              ? "Entrando..."
              : needsBootstrap
                ? "Criar conta e entrar"
                : "Entrar"}
          </button>
        </form>
      </div>
    </div>
  );
}
