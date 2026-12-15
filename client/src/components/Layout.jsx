import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, LifeBuoy, ClipboardList, Siren, Users, UserCheck, Bot, Settings, BookOpen, LogOut, Menu, X, Wallet, FileSpreadsheet, HandCoins,
} from 'lucide-react';
import { api, auth, ROLE_LABEL } from '../api';

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { section: 'Recruitment' },
  { to: '/requirements', label: 'Inward', icon: ClipboardList },
  { to: '/candidates', label: 'Outward', icon: Users },
  { to: '/interview-forms', label: 'Interview Forms', icon: FileSpreadsheet },
  { to: '/portal-payments', label: 'Portal Payment', icon: Wallet },
  { to: '/placement-payments', label: 'Placement Payment', icon: HandCoins },
  { to: '/rescue-recruitment', label: 'Rescue Board Recruitment', icon: LifeBuoy, badge: 'rescue_recruit' },
  { section: 'Onboarding' },
  { to: '/onboarding', label: 'Onboarding', icon: UserCheck },
  { to: '/rescue-onboarding', label: 'Rescue Board Onboarding', icon: Siren, badge: 'rescue_onb' },
  { section: 'Intelligence' },
  { to: '/ai', label: 'AI Agents', icon: Bot },
  { section: 'Help' },
  { to: '/guide', label: 'Process Guide', icon: BookOpen },
  { to: '/settings', label: 'Settings', icon: Settings, admin: true },
];

export default function Layout() {
  const [open, setOpen] = useState(false);
  const [counts, setCounts] = useState({});
  const user = auth.user;
  const nav = useNavigate();
  const loc = useLocation();

  useEffect(() => {
    setOpen(false);
    api('/tasks/summary').then((s) => setCounts((c) => ({ ...c, tasks: s.overdue + s.today, overdue: s.overdue, rescue: s.rescue, rescue_recruit: s.rescue_recruit, rescue_onb: s.rescue_onb }))).catch(() => {});
  }, [loc.pathname]);

  const logout = () => { auth.clear(); nav('/login'); };

  const sidebar = (
    <div className="flex h-full flex-col bg-side text-slate-200">
      <div className="flex items-center gap-2.5 px-5 py-5">
        <div className="grid h-9 w-9 place-items-center rounded-lg bg-indigo-600 font-bold text-white">R</div>
        <div>
          <div className="text-sm font-semibold text-white">EPIL Recruitment</div>
          <div className="text-[11px] text-[#9dbdb0]">FMS-26 Portal</div>
        </div>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-4">
        {NAV.filter((n) => {
          const role = user?.role;
          if (n.admin) return role === 'admin';
          return true;
        }).map((n, i) => n.section ? (
          <div key={i} className="px-3 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wider text-[#8fb3a5]">{n.section}</div>
        ) : (
          <NavLink key={n.to} to={n.to} end={n.end}
            className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${isActive ? 'bg-side-active font-medium text-white' : 'hover:bg-side-hover hover:text-white'}`}>
            <n.icon className="h-4 w-4 shrink-0" />
            <span className="flex-1 leading-tight">{n.label}</span>
            {n.badge && counts[n.badge] > 0 && (
              <span className={`rounded-full px-1.5 text-[11px] font-semibold ${n.badge.startsWith('rescue') ? 'bg-rose-500 text-white' : 'bg-indigo-500 text-white'}`}>{counts[n.badge]}</span>
            )}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-side-line p-3">
        <div className="flex items-center gap-3 rounded-lg px-2 py-2">
          <div className="grid h-8 w-8 place-items-center rounded-full bg-side-active text-xs font-semibold text-white">{user?.name?.[0]}</div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm text-white">{user?.name}</div>
            <div className="truncate text-[11px] text-[#9dbdb0]">{ROLE_LABEL[user?.role]}</div>
          </div>
          <button onClick={logout} title="Logout" className="rounded p-1.5 hover:bg-side-hover"><LogOut className="h-4 w-4" /></button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-full">
      <aside className="hidden w-64 shrink-0 lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setOpen(false)} />
          <aside className="relative h-full w-64">{sidebar}</aside>
          <button className="absolute left-[16.5rem] top-4 rounded bg-white p-1" onClick={() => setOpen(false)}><X className="h-5 w-5" /></button>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
          <button onClick={() => setOpen(true)}><Menu className="h-5 w-5" /></button>
          <span className="font-semibold">EPIL Recruitment</span>
        </header>
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
