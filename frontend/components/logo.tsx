import { Icon } from "./icons";

/** Biểu tượng DocAI: ô vuông bo góc gradient xanh da trời với tia sáng AI. */
export function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-[28%] bg-linear-to-br from-brand-500 to-brand-700 text-white shadow-sm shadow-brand-600/30 ${className ?? ""}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <Icon name="sparkles" size={Math.round(size * 0.55)} />
    </span>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={`font-semibold tracking-tight text-slate-900 ${className ?? ""}`}>
      Doc<span className="text-brand-600">AI</span>
    </span>
  );
}
