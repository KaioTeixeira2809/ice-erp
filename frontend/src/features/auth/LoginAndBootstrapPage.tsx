import { useEffect, useState, type FormEvent } from "react";
import { Building2, Lock, Mail, Moon, Phone, Sun, UserCheck } from "lucide-react";
import { Link } from "react-router-dom";

import { VylireLogo, VylireSymbol } from "../../components/VylireLogo";
import { useTheme } from "../theme/ThemeContext";
import { useAuth } from "./AuthContext";

const REMEMBER_EMAIL_KEY = "vylire_remembered_email";

export function LoginAndBootstrapPage() {
  const { needsBootstrap, login, bootstrapAdmin } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [fullName, setFullName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [rememberEmail, setRememberEmail] = useState(true);
  const [forgotHint, setForgotHint] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem(REMEMBER_EMAIL_KEY);
    if (saved) setEmail(saved);
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (rememberEmail && email.trim()) {
        window.localStorage.setItem(REMEMBER_EMAIL_KEY, email.trim());
      } else {
        window.localStorage.removeItem(REMEMBER_EMAIL_KEY);
      }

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
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-br from-[#08081A] via-[#131136] to-[#070714] p-4">
      {/* Brilhos roxos luminosos de fundo */}
      <div className="pointer-events-none absolute -left-32 -top-28 h-[460px] w-[460px] rounded-full bg-[#6D5CFF]/35 blur-[120px]" />
      <div className="pointer-events-none absolute -bottom-32 -right-24 h-[520px] w-[520px] rounded-full bg-[#9B5CFF]/28 blur-[130px]" />
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-[380px] w-[620px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#5B5CE6]/20 blur-[110px]" />

      {/* Linhas luminosas roxas estilo identidade Vylire */}
      <svg
        viewBox="0 0 1440 900"
        fill="none"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-55"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="bgStreak1" x1="0" y1="0" x2="1440" y2="900" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#9B96FF" stopOpacity="0" />
            <stop offset="45%" stopColor="#7C6CFF" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#5B5CE6" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d="M-120 740C240 620 480 830 880 650C1140 530 1320 260 1560 140"
          stroke="url(#bgStreak1)"
          strokeWidth="2"
        />
        <path
          d="M-80 210C260 80 540 280 860 150C1140 35 1310 -40 1540 90"
          stroke="url(#bgStreak1)"
          strokeWidth="1.5"
        />
      </svg>

      {/* Logo Vylire gigante translúcida com brilho roxo ao fundo */}
      <div
        className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
        aria-hidden="true"
      >
        <VylireSymbol className="h-[480px] w-[580px] -rotate-6 opacity-[0.16] drop-shadow-[0_0_65px_rgba(123,118,247,0.75)] sm:h-[640px] sm:w-[760px]" />
      </div>

      <button
        type="button"
        onClick={toggleTheme}
        className="absolute right-4 top-4 z-20 rounded-full border border-white/15 bg-white/10 p-2 text-white/80 shadow-xs backdrop-blur-md transition hover:bg-white/20 hover:text-white dark:text-amber-300"
        title={theme === "dark" ? "Modo claro" : "Modo escuro"}
      >
        {theme === "dark" ? (
          <Sun className="h-4 w-4" strokeWidth={1.6} />
        ) : (
          <Moon className="h-4 w-4" strokeWidth={1.6} />
        )}
      </button>

      {/* Card principal dividido (estilo split-card moderno Vylire) */}
      <div className="relative z-10 grid w-full max-w-4xl overflow-hidden rounded-3xl border border-white/15 bg-white shadow-[0_25px_80px_-15px_rgba(91,92,230,0.45)] dark:border-[#242942] dark:bg-[#131626] md:grid-cols-12">
        {/* Painel Esquerdo — Gradiente Índigo Vylire com traços orgânicos */}
        <div className="relative flex flex-col justify-between overflow-hidden bg-gradient-to-br from-[#7B76F7] via-[#5B5CE6] to-[#413DC4] p-8 text-white md:col-span-7 md:p-10">
          {/* Curvas topográficas e detalhes geométricos SVG */}
          <svg
            viewBox="0 0 420 420"
            fill="none"
            className="pointer-events-none absolute inset-0 h-full w-full opacity-35"
            preserveAspectRatio="xMidYMid slice"
            aria-hidden="true"
          >
            <path
              d="M-30 95C30 110 75 70 95 20C115 -25 140 -10 155 -30"
              stroke="white"
              strokeWidth="1.2"
            />
            <path
              d="M-35 125C45 145 95 92 120 32C140 -15 168 0 185 -28"
              stroke="white"
              strokeWidth="1"
            />
            <path
              d="M-40 155C60 175 118 115 146 44C166 -5 198 10 218 -24"
              stroke="white"
              strokeWidth="0.8"
            />
            <path
              d="M235 440C250 365 295 320 340 335C385 350 405 295 445 275"
              stroke="white"
              strokeWidth="1.2"
            />
            <path
              d="M262 445C275 380 315 342 355 356C395 370 412 320 448 302"
              stroke="white"
              strokeWidth="1"
            />
            <path
              d="M290 448C302 396 334 366 368 378C402 390 418 348 450 332"
              stroke="white"
              strokeWidth="0.8"
            />
            <circle cx="290" cy="88" r="5" stroke="white" strokeWidth="1.4" />
            <circle cx="62" cy="340" r="5" stroke="white" strokeWidth="1.4" />
            <path d="M168 58V70M162 64H174" stroke="white" strokeWidth="1.4" strokeLinecap="round" />
            <path d="M210 296V308M204 302H216" stroke="white" strokeWidth="1.4" strokeLinecap="round" />
          </svg>

          {/* Grade de pontinhos decorativa */}
          <div
            className="pointer-events-none absolute right-8 top-6 grid grid-cols-3 gap-1.5 opacity-60"
            aria-hidden="true"
          >
            {Array.from({ length: 18 }).map((_, i) => (
              <span key={i} className="h-1 w-1 rounded-full bg-white" />
            ))}
          </div>

          <div className="relative z-10">
            <VylireLogo variant="full" tone="dark" symbolTone="white" size="md" />
          </div>

          <div className="relative z-10 my-10 space-y-3">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
              {needsBootstrap ? "Bem-vindo à Vylire!" : "Bem-vindo de volta!"}
            </h2>
            <p className="max-w-xs text-xs leading-relaxed text-white/85 sm:text-sm">
              {needsBootstrap
                ? "Configure a conta principal da sua empresa para conectar vendas, estoque, produção e financeiro."
                : "Entre com sua conta para acompanhar pedidos, finanças, produção e indicadores em tempo real."}
            </p>
          </div>

          <div className="relative z-10 text-[11px] font-medium text-white/75">
            Vylire — Gestão conectada. Decisões inteligentes.
          </div>
        </div>

        {/* Painel Direito — Formulário limpo com inputs em pílula */}
        <div className="flex flex-col justify-center bg-white p-8 dark:bg-[#131626] md:col-span-5 md:p-9">
          <div className="mb-6">
            <h1 className="text-xl font-bold text-[#17182B] dark:text-white">
              {needsBootstrap ? "Criar acesso" : "Entrar"}
            </h1>
            <p className="mt-1 text-xs text-[#667085] dark:text-slate-400">
              {needsBootstrap
                ? "Preencha os dados do administrador inicial."
                : "Informe seu e-mail e senha cadastrados."}
            </p>
          </div>

          {error && (
            <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[11px] font-medium text-[#DC4F5D] dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3">
            {needsBootstrap && (
              <>
                <div className="relative">
                  <Building2
                    className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-[#98A2B3]"
                    strokeWidth={1.6}
                  />
                  <input
                    type="text"
                    placeholder="Nome da empresa"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className="w-full rounded-full border border-[#E6E8F0] bg-[#F7F8FC] py-2 pl-10 pr-4 text-xs text-[#17182B] focus:border-[#5B5CE6] focus:bg-white focus:outline-none dark:border-[#242942] dark:bg-[#0B0D17] dark:text-white"
                  />
                </div>
                <div className="relative">
                  <UserCheck
                    className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-[#98A2B3]"
                    strokeWidth={1.6}
                  />
                  <input
                    type="text"
                    required
                    placeholder="Seu nome completo *"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-full border border-[#E6E8F0] bg-[#F7F8FC] py-2 pl-10 pr-4 text-xs text-[#17182B] focus:border-[#5B5CE6] focus:bg-white focus:outline-none dark:border-[#242942] dark:bg-[#0B0D17] dark:text-white"
                  />
                </div>
                <div className="relative">
                  <Phone
                    className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-[#98A2B3]"
                    strokeWidth={1.6}
                  />
                  <input
                    type="tel"
                    placeholder="WhatsApp (opcional)"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full rounded-full border border-[#E6E8F0] bg-[#F7F8FC] py-2 pl-10 pr-4 text-xs text-[#17182B] focus:border-[#5B5CE6] focus:bg-white focus:outline-none dark:border-[#242942] dark:bg-[#0B0D17] dark:text-white"
                  />
                </div>
              </>
            )}

            <div className="relative">
              <Mail
                className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-[#98A2B3]"
                strokeWidth={1.6}
              />
              <input
                type="email"
                required
                placeholder="E-mail"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-full border border-[#E6E8F0] bg-[#F7F8FC] py-2 pl-10 pr-4 text-xs text-[#17182B] focus:border-[#5B5CE6] focus:bg-white focus:outline-none dark:border-[#242942] dark:bg-[#0B0D17] dark:text-white"
              />
            </div>

            <div className="relative">
              <Lock
                className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-[#98A2B3]"
                strokeWidth={1.6}
              />
              <input
                type="password"
                required
                minLength={needsBootstrap ? 8 : 1}
                placeholder={needsBootstrap ? "Senha (mín. 8 caracteres)" : "Senha"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-full border border-[#E6E8F0] bg-[#F7F8FC] py-2 pl-10 pr-4 text-xs text-[#17182B] focus:border-[#5B5CE6] focus:bg-white focus:outline-none dark:border-[#242942] dark:bg-[#0B0D17] dark:text-white"
              />
            </div>

            {!needsBootstrap && (
              <div className="flex items-center justify-between px-1 text-[11px]">
                <label className="flex cursor-pointer items-center gap-1.5 text-[#667085] dark:text-slate-400">
                  <input
                    type="checkbox"
                    checked={rememberEmail}
                    onChange={(e) => setRememberEmail(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-[#5B5CE6]"
                  />
                  Lembrar e-mail
                </label>

                <button
                  type="button"
                  onClick={() => setForgotHint((v) => !v)}
                  className="font-medium text-[#5B5CE6] hover:underline dark:text-indigo-300"
                >
                  Esqueceu a senha?
                </button>
              </div>
            )}

            {forgotHint && (
              <p className="rounded-xl border border-[#E6E8F0] bg-[#F7F8FC] px-3 py-2 text-[10.5px] text-[#667085] dark:border-[#242942] dark:bg-[#0B0D17] dark:text-slate-300">
                Solicite ao administrador da empresa uma redefinição de senha em{" "}
                <strong>Sistema → Equipe & Perfis</strong>.
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="mt-1 w-full rounded-full bg-gradient-to-r from-[#6A6CF2] to-[#5B5CE6] py-2.5 text-xs font-semibold text-white shadow-md shadow-[#5B5CE6]/25 transition hover:brightness-105 disabled:opacity-60"
            >
              {submitting
                ? "Entrando..."
                : needsBootstrap
                  ? "Criar conta e entrar"
                  : "Entrar"}
            </button>
          </form>

          <div className="mt-6 text-center text-[11px] text-[#667085] dark:text-slate-400">
            É cliente cadastrado?{" "}
            <Link
              to="/portal"
              className="font-semibold text-[#5B5CE6] hover:underline dark:text-indigo-300"
            >
              Acessar Portal
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
