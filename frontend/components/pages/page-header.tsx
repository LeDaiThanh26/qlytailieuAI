import { Icon, type IconName } from "../icons";

export function PageHeader({ icon, title, description, actions }: { icon?: IconName; title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 px-4 pb-3.5 pt-4 sm:px-5 sm:pb-4 sm:pt-5">
      <div className="flex min-w-0 flex-1 basis-60 items-start gap-3">
        {icon && (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-linear-to-br from-brand-50 to-brand-100 text-brand-600 ring-1 ring-brand-200/70 sm:h-10 sm:w-10">
            <Icon name={icon} size={20} />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">{title}</h1>
          {description && <p className="mt-0.5 text-xs leading-relaxed text-slate-500 sm:text-sm">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
