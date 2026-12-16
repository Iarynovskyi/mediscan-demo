import { Tooltip } from '@mantine/core';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink } from 'react-router';

import { useSummary } from '../api/client';
import { useAuth } from '../auth/AuthProvider';
import { useNavCollapsed } from '../lib/nav';
import { Logo } from './Logo';
import { ModelDownBanner, NavToggle, SidebarFooter } from './SidebarFooter';

export { initials } from './SidebarFooter';

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      style={{ flex: '0 0 18px' }}
    >
      {children}
    </svg>
  );
}

export function Layout({ children, flush = false }: { children: ReactNode; flush?: boolean }) {
  const { t } = useTranslation();
  const { data: summary } = useSummary();
  const { hasRole } = useAuth();
  const [collapsed, toggle] = useNavCollapsed();
  const high = summary?.byRisk?.high ?? 0;

  const item = (to: string, label: string, icon: ReactNode, extra?: ReactNode, end = false) => (
    <Tooltip label={label} position="right" withArrow disabled={!collapsed}>
      <NavLink to={to} end={end} className="ms-nav-item" aria-label={collapsed ? label : undefined}>
        {icon}
        <span className="ms-nav-label">{label}</span>
        {extra}
      </NavLink>
    </Tooltip>
  );

  return (
    <div className="ms-shell">
      <nav aria-label={t('menu.region')} className="ms-nav" data-collapsed={collapsed || undefined}>
        <div className="ms-nav-head">
          <Link to="/" className="ms-nav-brand" aria-label={t('menu.home')} data-testid="nav-home">
            <Logo />
            <span className="ms-nav-label" style={{ fontWeight: 700, fontSize: 16 }}>
              MediScan
            </span>
          </Link>
          <NavToggle collapsed={collapsed} onToggle={toggle} />
        </div>
        <div className="ms-nav-links">
          {item(
            '/',
            t('menu.worklist'),
            <Icon>
              <path d="M4 6h16M4 12h16M4 18h10" />
            </Icon>,
            high > 0 && (
              <span className="ms-nav-count" aria-label={t('menu.highUnreviewed', { count: high })}>
                {high}
              </span>
            ),
            true,
          )}
          {hasRole('doctor', 'technician') &&
            item(
              '/upload',
              t('menu.upload'),
              <Icon>
                <path d="M12 16V4M7 9l5-5 5 5M4 20h16" />
              </Icon>,
            )}
          {hasRole('doctor', 'technician') &&
            item(
              '/uploads',
              t('menu.sent'),
              <Icon>
                <path d="M4 12l5 5L20 6" />
              </Icon>,
            )}
          {hasRole('doctor', 'admin') &&
            item(
              '/stats',
              t('menu.stats'),
              <Icon>
                <path d="M5 20V10M12 20V4M19 20v-7" />
              </Icon>,
            )}
          {hasRole('admin') &&
            item(
              '/admin',
              t('menu.admin'),
              <Icon>
                <circle cx="12" cy="12" r="3" />
                <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" />
              </Icon>,
            )}
        </div>
        <div className="ms-nav-spacer" />
        <SidebarFooter collapsed={collapsed} />
      </nav>
      <main className={flush ? 'ms-main ms-main-flush' : 'ms-main'}>
        {!flush && <ModelDownBanner />}
        {children}
      </main>
    </div>
  );
}
