import { useId } from "react";

interface VylireLogoProps {
  variant?: "full" | "symbol" | "compact";
  tone?: "auto" | "light" | "dark";
  symbolTone?: "brand" | "white";
  size?: "sm" | "md" | "lg";
  showTagline?: boolean;
  className?: string;
}

export function VylireSymbol({
  className = "h-6 w-7",
  tone = "brand",
}: {
  className?: string;
  tone?: "brand" | "white";
}) {
  const uid = useId().replace(/:/g, "");

  if (tone === "white") {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 120 100"
        fill="none"
        className={className}
        aria-hidden="true"
      >
        <path
          d="M10 14C8.4 11.5 10.2 8 13.2 8H33.5C36.8 8 39.8 9.8 41.5 12.6L66.8 55.2L51.5 85.4C48.2 91.2 39.8 91.2 36.2 85.6L10 14Z"
          fill="#FFFFFF"
        />
        <path
          d="M36.5 85.2C39.8 90.8 48.2 91.2 52.8 86.2L84.8 49.4C86.6 47.4 85.2 44 82.4 44H62.8C60 44 57.4 45.4 55.8 47.6L36.5 85.2Z"
          fill="#FFFFFF"
          fillOpacity="0.8"
        />
        <path
          d="M65.4 37.8C63.6 37.8 62.6 35.8 63.7 34.4L81.2 12.4C83.5 9.5 87 8 90.8 8H107.6C110.2 8 111.6 10.9 110 12.9L92.5 34.8C90.4 37.2 87.4 37.8 84.2 37.8H65.4Z"
          fill="#FFFFFF"
          fillOpacity="0.96"
        />
      </svg>
    );
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 120 100"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={`${uid}-left`}
          x1="8"
          y1="10"
          x2="58"
          y2="92"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#A8A4FF" />
          <stop offset="55%" stopColor="#6B68F5" />
          <stop offset="100%" stopColor="#4B47D6" />
        </linearGradient>
        <linearGradient
          id={`${uid}-fold`}
          x1="36"
          y1="90"
          x2="88"
          y2="46"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#6C6BF6" />
          <stop offset="100%" stopColor="#4744D1" />
        </linearGradient>
        <linearGradient
          id={`${uid}-wing`}
          x1="72"
          y1="38"
          x2="112"
          y2="8"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#5B5CE6" />
          <stop offset="100%" stopColor="#9B96FF" />
        </linearGradient>
      </defs>
      <path
        d="M10 14C8.4 11.5 10.2 8 13.2 8H33.5C36.8 8 39.8 9.8 41.5 12.6L66.8 55.2L51.5 85.4C48.2 91.2 39.8 91.2 36.2 85.6L10 14Z"
        fill={`url(#${uid}-left)`}
      />
      <path
        d="M36.5 85.2C39.8 90.8 48.2 91.2 52.8 86.2L84.8 49.4C86.6 47.4 85.2 44 82.4 44H62.8C60 44 57.4 45.4 55.8 47.6L36.5 85.2Z"
        fill={`url(#${uid}-fold)`}
        opacity="0.96"
      />
      <path
        d="M65.4 37.8C63.6 37.8 62.6 35.8 63.7 34.4L81.2 12.4C83.5 9.5 87 8 90.8 8H107.6C110.2 8 111.6 10.9 110 12.9L92.5 34.8C90.4 37.2 87.4 37.8 84.2 37.8H65.4Z"
        fill={`url(#${uid}-wing)`}
      />
    </svg>
  );
}

export function VylireLogo({
  variant = "full",
  tone = "auto",
  symbolTone = "brand",
  size = "md",
  showTagline = false,
  className = "",
}: VylireLogoProps) {
  const symbolSizes = {
    sm: "h-5 w-6",
    md: "h-6 w-7",
    lg: "h-8 w-10",
  }[size];

  const textSizes = {
    sm: "text-[14px]",
    md: "text-[17px]",
    lg: "text-[22px]",
  }[size];

  const textToneClass =
    tone === "dark"
      ? "text-white"
      : tone === "light"
        ? "text-[#17182B]"
        : "text-[#17182B] dark:text-white";

  const dotClass =
    symbolTone === "white"
      ? "bg-white"
      : "bg-gradient-to-tr from-[#5B5CE6] to-[#9B96FF]";

  if (variant === "symbol" || variant === "compact") {
    return (
      <div className={`inline-flex items-center gap-1.5 ${className}`} title="Vylire">
        <VylireSymbol className={symbolSizes} tone={symbolTone} />
        {variant === "compact" && (
          <span className={`font-semibold tracking-tight ${textSizes} ${textToneClass}`}>
            Vyl
            <span className="relative inline-block">
              ı
              <span
                className={`absolute left-1/2 top-[0.12em] h-[0.22em] w-[0.28em] -translate-x-1/2 -rotate-18 rounded-[2px] ${dotClass}`}
                aria-hidden="true"
              />
            </span>
            re
          </span>
        )}
      </div>
    );
  }

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <VylireSymbol className={symbolSizes} tone={symbolTone} />
      <div className="flex flex-col leading-none">
        <span
          className={`font-bold tracking-[-0.025em] ${textSizes} ${textToneClass}`}
          aria-label="Vylire"
        >
          Vyl
          <span className="relative inline-block">
            ı
            <span
              className={`absolute left-1/2 top-[0.11em] h-[0.21em] w-[0.28em] -translate-x-1/2 -rotate-18 rounded-[2px] ${dotClass}`}
              aria-hidden="true"
            />
          </span>
          re
        </span>
        {showTagline && (
          <span className="mt-1 text-[10px] font-medium tracking-wide text-[#667085] dark:text-slate-400">
            Gestão conectada. Decisões inteligentes.
          </span>
        )}
      </div>
    </div>
  );
}
