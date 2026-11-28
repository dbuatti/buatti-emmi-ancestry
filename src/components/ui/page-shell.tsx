import { ReactNode } from 'react';

export function PageShell({
  children,
  maxWidth = 'max-w-5xl',
  className = '',
}: {
  children: ReactNode;
  maxWidth?: 'max-w-3xl' | 'max-w-5xl' | 'max-w-6xl' | 'max-w-7xl';
  className?: string;
}) {
  return (
    <div className={`min-h-screen bg-[#FAF6F0] text-stone-900 font-serif ${className}`}>
      <main className={`${maxWidth} mx-auto px-4 md:px-8 py-8`}>{children}</main>
    </div>
  );
}

export function PageHeader({
  icon,
  title,
  subtitle,
  actions,
}: {
  icon?: ReactNode;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl md:text-3xl font-bold text-stone-900 font-serif flex items-center gap-3">
          {icon && <span className="text-[#800020] shrink-0">{icon}</span>}
          {title}
        </h1>
        {subtitle && <p className="text-stone-600 font-sans mt-1 max-w-3xl">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
