import { Outlet, Link, useLocation } from 'react-router-dom';
import { AreaSwitcher } from '@/components/AreaSwitcher';
import { RESEARCH_NAV } from '@/lib/research-nav';

type NavGroup = { label: string; items: typeof RESEARCH_NAV };

const GROUPS: NavGroup[] = [
  { label: 'Overview', items: RESEARCH_NAV.filter((n) => ['/research', '/research/tasks'].includes(n.to)) },
  { label: 'People & records', items: RESEARCH_NAV.filter((n) => ['/research/people', '/research/records', '/research/matrix', '/research/tree'].includes(n.to)) },
  { label: 'Correspondence', items: RESEARCH_NAV.filter((n) => ['/research/centre', '/research/assistant', '/research/documents'].includes(n.to)) },
  { label: 'Analysis', items: RESEARCH_NAV.filter((n) => ['/research/clues', '/research/triangulate', '/research/goals'].includes(n.to)) },
];

export default function ResearchLayout() {
  const { pathname } = useLocation();
  const isActive = (n: (typeof RESEARCH_NAV)[number]) =>
    n.exact ? pathname === n.to : pathname === n.to || pathname.startsWith(n.to + '/')
      || (n.to === '/research/people' && pathname.startsWith('/research/familysearch/'));

  return (
    <>
      <header className="bg-[#F4EFE6] border-b border-stone-200 shadow-sm sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 md:px-8 pt-3 flex items-center justify-between gap-3">
          <Link to="/research" className="min-w-0">
            <span className="block text-base md:text-lg font-bold text-[#800020] font-serif leading-tight truncate">
              Buatti — Emmi Research
            </span>
            <span className="block text-[11px] text-stone-500 font-sans leading-tight">Private workspace</span>
          </Link>
          <AreaSwitcher />
        </div>

        <div className="hidden md:block max-w-7xl mx-auto px-4 md:px-8">
          <nav aria-label="Research sections" className="flex items-center gap-1 py-2 flex-wrap">
            {GROUPS.map((g, gi) => (
              <div key={g.label} className="flex items-center gap-1">
                {gi > 0 && <span className="w-px h-5 bg-stone-300 mx-1" aria-hidden="true" />}
                <span className="text-[10px] uppercase tracking-wider text-stone-400 font-sans font-semibold mr-1 hidden lg:inline">{g.label}</span>
                {g.items.map((n) => {
                  const active = isActive(n);
                  const Icon = n.icon;
                  return (
                    <Link
                      key={n.to}
                      to={n.to}
                      aria-current={active ? 'page' : undefined}
                      className={`inline-flex items-center gap-1.5 text-xs font-sans font-medium px-2.5 py-1.5 rounded-md transition-colors ${
                        active ? 'bg-[#800020] text-white shadow-sm' : 'text-stone-700 hover:bg-stone-200/70'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" /> {n.label}
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>
        </div>

        <div className="md:hidden max-w-7xl mx-auto px-2">
          <nav
            aria-label="Research sections"
            className="flex gap-1 items-center overflow-x-auto py-2 px-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {GROUPS.map((g, gi) => (
              <div key={g.label} className="flex items-center gap-1 shrink-0">
                {gi > 0 && <span className="w-px h-5 bg-stone-300 mx-1 shrink-0" aria-hidden="true" />}
                {g.items.map((n) => {
                  const active = isActive(n);
                  const Icon = n.icon;
                  return (
                    <Link
                      key={n.to}
                      to={n.to}
                      aria-current={active ? 'page' : undefined}
                      className={`shrink-0 inline-flex items-center gap-1.5 text-xs font-sans font-medium px-3 py-1.5 rounded-md transition-colors ${
                        active ? 'bg-[#800020] text-white shadow-sm' : 'text-stone-700 hover:bg-stone-200/70'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" /> {n.label}
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>
        </div>
      </header>
      <Outlet />
    </>
  );
}
