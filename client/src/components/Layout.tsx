import { NavLink, Outlet } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Building2, ChartLine, Coins, FileText, Gauge, Table2, Zap } from 'lucide-react';
import { api } from '../api';
import { ICON, Skeleton } from './ui';

const NAV = [
  { to: '/enterprise', label: 'Підприємство', icon: Building2 },
  { to: '/resources', label: 'Ресурси і тарифи', icon: Coins },
  { to: '/consumption', label: 'Споживання', icon: Table2 },
  { to: '/indicators', label: 'Індикатори', icon: Gauge },
  { to: '/charts', label: 'Графіки', icon: ChartLine },
  { to: '/report', label: 'Звіт', icon: FileText },
];

export function Layout() {
  const enterprise = useQuery({ queryKey: ['enterprise'], queryFn: api.enterprise });
  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-logo">
            <Zap {...ICON} aria-hidden />
          </div>
          <div className="brand-text">
            <span className="brand-name">Енергомоніторинг</span>
            <span className="brand-sub">
              {enterprise.data ? enterprise.data.shortName : enterprise.isError ? 'Підприємство' : <Skeleton width={150} height={10} />}
            </span>
          </div>
        </div>
        <nav className="nav" aria-label="Розділи">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}>
              <Icon {...ICON} aria-hidden />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          Гупаленко М. М., ТР-32
          <br />
          Комп'ютерний еко-енергетичний менеджмент
        </div>
      </aside>
      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}
