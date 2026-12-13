// Loads /api/config once (app name, roles, processes, steps, masters) and shares it with every screen.
import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  Circle, ClipboardList, Users, UserCheck, ShoppingCart, Truck, Package, Factory, Wrench, FileText, Wallet, Receipt,
  Building2, Briefcase, Boxes, ClipboardCheck, HandCoins, Phone, Mail, CalendarCheck, Warehouse, Ticket,
} from 'lucide-react';

// Icons a process may name in project.config.js (add more here from lucide.dev if you need them)
const Icons = { Circle, ClipboardList, Users, UserCheck, ShoppingCart, Truck, Package, Factory, Wrench, FileText, Wallet, Receipt,
  Building2, Briefcase, Boxes, ClipboardCheck, HandCoins, Phone, Mail, CalendarCheck, Warehouse, Ticket };
import { api } from './api';

const Ctx = createContext(null);

export function ConfigProvider({ children }) {
  const [cfg, setCfg] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(() => api('/config').then(setCfg).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (cfg) document.title = cfg.app.name; }, [cfg]);
  if (error) return <div className="p-10 text-center text-rose-600">Could not load the portal: {error}</div>;
  if (!cfg) return <div className="p-10 text-center text-slate-400">Loading…</div>;
  return <Ctx.Provider value={{ ...cfg, reload: load, proc: (k) => cfg.processes.find((p) => p.key === k) }}>{children}</Ctx.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const useConfig = () => useContext(Ctx);

/** lucide icon by name from the config ('Users', 'ClipboardList' …) */
export function Icon({ name, ...p }) {
  const C = Icons[name] || Icons.Circle;
  return <C {...p} />;
}
