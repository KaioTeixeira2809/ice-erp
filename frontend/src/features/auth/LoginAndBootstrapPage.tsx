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
    <div className="relative flex min-h-screen items-center justify-center bg-[#F5F7FA] p-4 dark:bg-[#0B1120]">
      <button
        type="button"
        onClick={toggleTheme}
        className="absolute right-4 top-4 rounded-full bg-white p-2 text-[#718EBF] shadow-xs dark:bg-slate-800 dark:text-amber-400"
        title="Alternar tema"
      >
        {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </button>

      <div className="grid w-full max-w-3xl overflow-hidden rounded-2xl border border-[#E6EFF5] bg-white shadow-lg dark:border-slate-800 dark:bg-[#111827] md:grid-cols-5">
        <div className="flex flex-col justify-between bg-gradient-to-br from-[#4C49ED] to-[#0A06F4] p-6 text-white md:col-span-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/20">
              <Snowflake className="h-5 w-5 text-white" />
            </div>
            <span className="text-lg font-extrabold tracking-tight">IceDash.</span>
          </div>
          <div className="my-6 space-y-2">
            <h2 className="text-lg font-bold leading-snug">
              Gestão enxuta e integrada para sua empresa de gelo.
            </h2>
            <p className="text-[11px] leading-relaxed text-white/80">
              Vendas, produção, revenda, estoque, entregas, financeiro real e ROI em um só painel.
            </p>
          </div>
          <p className="text-[11px] text-white/75">Alimentação única entre módulos.</p>
        </div>

        <div className="p-6 md:col-span-3">
          <h1 className="text-base font-bold text-[#343C6A] dark:text-white">
            {needsBootstrap ? "Criar Administrador Inicial" : "Acessar Plataforma"}
          </h1>
          <p className="mt-0.5 text-xs text-[#718EBF] dark:text-slate-400">
            {needsBootstrap
              ? "Configure a conta do proprietário para liberar o sistema."
              : "Entre com seu e-mail e senha corporativos."}
          </p>

          {error && (
            <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs font-medium text-[#FE5C73] dark:border-rose-900 dark:bg-rose-950/50">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-4 space-y-3">
            {needsBootstrap && (
              <>
                <div className="relative">
                  <Building2 className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#8BA3CB]" />
                  <input
                    type="text"
                    placeholder="Nome da Empresa (ex: Gelo Cristal)"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className="w-full rounded-lg border border-[#DFEAF2] py-2 pl-9 pr-3 text-xs focus:border-[#2D60FF] focus:outline-none"
                  />
                </div>
                <div className="relative">
                  <UserCheck className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#8BA3CB]" />
                  <input
                    type="text"
                    required
                    placeholder="Seu Nome Completo *"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-lg border border-[#DFEAF2] py-2 pl-9 pr-3 text-xs focus:border-[#2D60FF] focus:outline-none"
                  />
                </div>
                <input
                  type="tel"
                  placeholder="WhatsApp (opcional)"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full rounded-lg border border-[#DFEAF2] px-3 py-2 text-xs focus:border-[#2D60FF] focus:outline-none"
                />
              </>
            )}

            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#8BA3CB]" />
              <input
                type="email"
                required
                placeholder="E-mail"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-[#DFEAF2] py-2 pl-9 pr-3 text-xs focus:border-[#2D60FF] focus:outline-none"
              />
            </div>

            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#8BA3CB]" />
              <input
                type="password"
                required
                minLength={needsBootstrap ? 8 : 1}
                placeholder={needsBootstrap ? "Senha (mín. 8 caracteres)" : "Senha"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-[#DFEAF2] py-2 pl-9 pr-3 text-xs focus:border-[#2D60FF] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-gradient-to-r from-[#4C49ED] to-[#1814F3] py-2.5 text-xs font-semibold text-white transition hover:opacity-95 disabled:opacity-50"
            >
              {submitting
                ? "Processando..."
                : needsBootstrap
                  ? "Cadastrar e Entrar"
                  : "Entrar"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
