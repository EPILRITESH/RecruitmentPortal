// App shell: dark-green sidebar (built from the processes in project.config.js) + page area.
import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, ListChecks, Settings, BookOpen, LogOut, Menu, X } from 'lucide-react';
import { api, auth } from '../api';
import { useConfig, Icon } from '../config';
import ChangePassword from './ChangePassword';

export default function Layout() {
  const { app, roles, processes } = useConfig();
  const [open, setOpen] = useState(false);
  const [due, setDue] = useState(0);
  const [user, setUser] = useState(auth.user);
  const nav = useNavigate();
  const loc = useLocation();

  useEffect(() => {
    setOpen(false);
    api('/tasks/summary').then((s) => setDue(s.due)).catch(() => {});
  }, [loc.pathname]);

  const NAV = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/looker', label: 'Looker – My Tasks', icon: ListChecks, badge: due },
    { section: 'Processes (FMS)' },
    ...processes.map((p) => ({ to: `/p/${p.key}`, label: p.label, iconName: p.icon })),
    { section: 'Help' },
    { to: '/guide', label: 'Process Guide', icon: BookOpen },
    ...(user?.role === 'admin' ? [{ to: '/settings', label: 'Settings', icon: Settings }] : []),
  ];

  const logout = () => { auth.clear(); nav('/login'); };

  const sidebar = (
    <div className="flex h-full flex-col bg-side text-slate-200">
      <div className="flex items-center gap-2.5 px-5 py-5">
        {app.logo ? <img src={app.logo} alt="" className="h-9 w-9 rounded-lg bg-white object-contain p-0.5" />
          : <div className="grid h-9 w-9 place-items-center rounded-lg bg-indigo-600 font-bold text-white">{app.short}</div>}
        <div>
          <div className="text-sm font-semibold text-white">{app.name}</div>
          <div className="text-[11px] text-[#9dbdb0]">{app.subtitle}</div>
        </div>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-4">
        {NAV.map((n, i) => n.section ? (
          <div key={i} className="px-3 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wider text-[#8fb3a5]">{n.section}</div>
        ) : (
          <NavLink key={n.to} to={n.to} end={n.end}
            className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${isActive ? 'bg-side-active font-medium text-white' : 'hover:bg-side-hover hover:text-white'}`}>
            {n.icon ? <n.icon className="h-4 w-4 shrink-0" /> : <Icon name={n.iconName} className="h-4 w-4 shrink-0" />}
            <span className="flex-1 truncate">{n.label}</span>
            {n.badge > 0 && <span className="rounded-full bg-indigo-500 px-1.5 text-[11px] font-semibold text-white">{n.badge}</span>}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-side-line p-3">
        <div className="flex items-center gap-3 rounded-lg px-2 py-2">
          <div className="grid h-8 w-8 place-items-center rounded-full bg-side-active text-xs font-semibold text-white">{user?.name?.[0]}</div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm text-white">{user?.name}</div>
            <div className="truncate text-[11px] text-[#9dbdb0]">{roles[user?.role] || user?.role}</div>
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
          <button onClick={() => setOpen(true)} aria-label="Menu"><Menu className="h-5 w-5" /></button>
          <span className="font-semibold">{app.name}</span>
        </header>
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6"><Outlet /></div>
        </main>
      </div>
      {user?.must_change_password && <ChangePassword forced onDone={() => { const u = { ...user, must_change_password: false }; auth.set(null, u); setUser(u); }} />}
    </div>
  );
}
