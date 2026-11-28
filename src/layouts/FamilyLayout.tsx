import { Outlet, Link, useLocation } from 'react-router-dom';
import { AreaSwitcher } from '@/components/AreaSwitcher';
import { Users, GitFork, BookOpen, ScrollText } from 'lucide-react';

const NAV = [
  { to: '/family/tree', label: 'Family Tree', icon: GitFork },
  { to: '/family/people', label: 'People', icon: Users },
  { to: '/family/sources', label: 'Records & Sources', icon: ScrollText },
  { to: '/family/stories', label: 'Family Stories', icon: BookOpen },
];

export default function FamilyLayout() {
  const { pathname } = useLocation();
  return (
    <div className="min-h-screen bg-[#FAF6F0] text-stone-900 font-serif">
      <header className="bg-[#F4EFE6] border-b border-stone-200 shadow-sm sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 md:px-8 py-3 flex items-center justify-between gap-3">
          <Link to="/family" className="min-w-0">
            <span className="block text-base md:text-lg font-bold text-[#800020] font-serif leading-tight truncate">
              Buatti — Emmi Family
            </span>
            <span className="block text-[11px] text-stone-500 font-sans leading-tight">Our family history, shared with relatives</span>
          </Link>
          <div className="flex items-center gap-2">
            <nav className="hidden sm:flex flex-wrap gap-1" aria-label="Family sections">
              {NAV.map((n) => {
                const active = pathname === n.to || pathname.startsWith(n.to + '/');
                const Icon = n.icon;
                return (
                  <Link
                    key={n.to}
                    to={n.to}
                    aria-current={active ? 'page' : undefined}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-sans font-medium transition-colors ${
                      active ? 'bg-[#800020] text-white shadow-sm' : 'text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" /> {n.label}
                  </Link>
                );
              })}
            </nav>
            <AreaSwitcher />
          </div>
        </div>
        {/* Mobile nav */}
        <div className="sm:hidden max-w-6xl mx-auto px-2 pb-2">
          <nav className="flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Family sections">
            {NAV.map((n) => {
              const active = pathname === n.to || pathname.startsWith(n.to + '/');
              const Icon = n.icon;
              return (
                <Link
                  key={n.to}
                  to={n.to}
                  aria-current={active ? 'page' : undefined}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-sans font-medium transition-colors ${
                    active ? 'bg-[#800020] text-white shadow-sm' : 'text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" /> {n.label}
                </Link>
              );
            })}
          </nav>
        </div>
      </header>
      <main className="max-w-6xl mx-auto px-4 md:px-8 py-6">
        <Outlet />
      </main>
      <footer className="border-t border-stone-200 bg-[#F4EFE6] py-6 px-4 text-center text-xs text-stone-500 font-sans mt-8">
        <p>Buatti — Emmi Ancestry Project • Shared with family</p>
      </footer>
    </div>
  );
}
