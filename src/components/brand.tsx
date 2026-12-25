import type { SVGProps } from "react";

type CompassMarkProps = SVGProps<SVGSVGElement> & { inverse?: boolean };

export function CompassMark({ inverse = false, ...props }: CompassMarkProps) {
  const ink = inverse ? "#ffffff" : "var(--foreground)";
  return (
    <svg viewBox="0 0 128 128" fill="none" aria-hidden="true" {...props}>
      <path d="M64 3 73 25 64 21 55 25 64 3Z" fill={ink}/>
      <path d="M125 64 103 73 107 64 103 55 125 64Z" fill={ink}/>
      <path d="M64 125 55 103 64 107 73 103 64 125Z" fill={ink}/>
      <path d="M3 64 25 55 21 64 25 73 3 64Z" fill={ink}/>
      <circle cx="64" cy="64" r="48" stroke={ink} strokeWidth="8"/>
      <path d="M64 16V25M112 64H103M64 112V103M16 64H25" stroke={ink} strokeWidth="4" strokeLinecap="round"/>
      <path d="m88 39-17 37-31 31 17-38 31-30Z" fill="#1688ee"/>
      <path d="m40 107 31-31 17-37-48 68Z" fill={ink}/>
      <path d="m71 76 17-37-31 30 14 7Z" fill="#55b8ff"/>
    </svg>
  );
}

export function BrandLogo({ variant = "full", className = "" }: { variant?: "full" | "compact" | "mark"; className?: string }) {
  if (variant === "mark") {
    return <CompassMark className={className} />;
  }
  return (
    <div className={`inline-flex items-center gap-3 ${className}`}>
      <CompassMark className={variant === "compact" ? "h-9 w-9 shrink-0" : "h-12 w-12 shrink-0"} />
      <span className="min-w-0">
        <span className="block text-[1.35rem] font-extrabold leading-none tracking-[-0.045em] text-[var(--foreground)]">Zeitlotse</span>
        {variant === "full" && <span className="mt-1 block text-xs font-medium tracking-wide text-[var(--muted)]">Deine Zeit. Dein Überblick.</span>}
      </span>
    </div>
  );
}
