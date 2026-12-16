import {
  Popover,
  SegmentedControl,
  Switch,
  Tooltip,
  useComputedColorScheme,
  useMantineColorScheme,
} from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';

import { useHealth } from '../api/client';
import { useAuth } from '../auth/AuthProvider';
import { setAlertsEnabled, useAlertsEnabled } from '../lib/alerts';
import { LanguageSwitch } from './LanguageSwitch';
import { Logo } from './Logo';

function Dot({ color, size = 8 }: { color: string; size?: number }) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, borderRadius: size / 2, background: color, flex: `0 0 ${size}px` }}
    />
  );
}

export function initials(login: string): string {
  const parts = login.split(/[._-]+/).filter(Boolean);
  const s = parts.length > 1 ? parts[0][0] + parts[1][0] : login.slice(0, 2);
  return s.toUpperCase();
}

function Avatar({ login }: { login: string }) {
  return (
    <span aria-hidden className="ms-avatar">
      {initials(login)}
    </span>
  );
}

function ThemeSwitch() {
  const { t } = useTranslation();
  const { setColorScheme } = useMantineColorScheme();
  const scheme = useComputedColorScheme('dark');
  return (
    <SegmentedControl
      size="xs"
      value={scheme}
      onChange={(v) => setColorScheme(v as 'dark' | 'light')}
      aria-label={t('theme.label')}
      data-testid="theme-switch"
      data={[
        { value: 'dark', label: t('theme.darkShort') },
        { value: 'light', label: t('theme.lightShort') },
      ]}
    />
  );
}

function MenuBody({ close }: { close: () => void }) {
  const { t } = useTranslation();
  const { me, logout } = useAuth();
  const navigate = useNavigate();
  const alertsOn = useAlertsEnabled();
  if (!me) return null;
  const roles = me.user.roles.map((r) => t(`roles.${r}`)).join(', ');
  return (
    <div className="ms-menu">
      <span className="ms-menu-role" data-testid="user-roles">
        {roles.charAt(0).toUpperCase() + roles.slice(1)}
      </span>
      <div className="ms-menu-field">
        <span>{t('lang.label')}</span>
        <LanguageSwitch />
      </div>
      <div className="ms-menu-field">
        <span>{t('theme.label')}</span>
        <ThemeSwitch />
      </div>
      {me.user.roles.includes('doctor') && (
        <Tooltip label={t('alerts.hint')} multiline w={240} withArrow position="top" withinPortal={false}>
          <div className="ms-menu-field">
            <Switch
              size="sm"
              checked={alertsOn}
              onChange={(e) => setAlertsEnabled(e.currentTarget.checked)}
              aria-description={t('alerts.hint')}
              label={t('alerts.toggle')}
              labelPosition="left"
              styles={{
                body: { width: '100%', justifyContent: 'space-between' },
                label: { fontSize: 13, paddingLeft: 0 },
              }}
              style={{ width: '100%' }}
            />
          </div>
        </Tooltip>
      )}
      <div className="ms-menu-sep" />
      {me.user.passwordLocked ? (
        <span className="ms-menu-item ms-menu-note" data-testid="password-locked">
          {t('menu.changePassword')}: {t('menu.passwordLocked')}
        </span>
      ) : (
        <button
          type="button"
          className="ms-menu-item"
          onClick={() => {
            close();
            navigate('/change-password');
          }}
        >
          {t('menu.changePassword')}
        </button>
      )}
      <button
        type="button"
        className="ms-menu-item ms-menu-danger"
        onClick={() => {
          close();
          void logout();
        }}
      >
        {t('actions.signOut')}
      </button>
    </div>
  );
}

function UserMenu({ collapsed }: { collapsed: boolean }) {
  const { t } = useTranslation();
  const { me } = useAuth();
  const [openIn, setOpenIn] = useState<boolean | null>(null);
  const opened = openIn === collapsed;
  const setOpened = (o: boolean) => setOpenIn(o ? collapsed : null);
  if (!me) return null;
  return (
    <Popover
      opened={opened}
      onChange={setOpened}
      position={collapsed ? 'right-end' : 'top-start'}
      offset={collapsed ? 10 : 6}
      width={collapsed ? 260 : 'target'}
      shadow="md"
      trapFocus
      returnFocus
      closeOnEscape
      closeOnClickOutside
    >
      <Popover.Target>
        <button
          type="button"
          title={collapsed ? me.user.login : undefined}
          className="ms-foot-row ms-user-btn"
          data-testid="user-menu-button"
          aria-haspopup="dialog"
          aria-expanded={opened}
          aria-label={t('userMenu.open', { login: me.user.login })}
          onClick={() => setOpened(!opened)}
        >
          <Avatar login={me.user.login} />
          <span className="ms-foot-text" data-testid="current-user" style={{ fontWeight: 600 }}>
            {me.user.login}
          </span>
        </button>
      </Popover.Target>
      <Popover.Dropdown aria-label={t('userMenu.region')} data-testid="user-menu">
        <MenuBody close={() => setOpened(false)} />
      </Popover.Dropdown>
    </Popover>
  );
}

function SidebarIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden
    >
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <path d="M9 4v16" />
    </svg>
  );
}

export function NavHead({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { t } = useTranslation();
  if (collapsed) {
    return (
      <div className="ms-nav-head">
        <Tooltip label={t('menu.expand')} position="right" withArrow>
          <button
            type="button"
            className="ms-nav-logo-btn"
            aria-label={t('menu.expand')}
            aria-expanded={false}
            data-testid="nav-toggle"
            onClick={onToggle}
          >
            <span className="ms-nav-logo">
              <Logo />
            </span>
            <span className="ms-nav-logo-alt">
              <SidebarIcon />
            </span>
          </button>
        </Tooltip>
      </div>
    );
  }
  return (
    <div className="ms-nav-head">
      <Link to="/" className="ms-nav-brand" aria-label={t('menu.home')} data-testid="nav-home">
        <Logo />
        <span className="ms-nav-label" style={{ fontWeight: 700, fontSize: 16 }}>
          MediScan
        </span>
      </Link>
      <Tooltip label={t('menu.collapse')} position="right" withArrow>
        <button
          type="button"
          className="ms-nav-toggle"
          aria-label={t('menu.collapse')}
          aria-expanded
          data-testid="nav-toggle"
          onClick={onToggle}
        >
          <SidebarIcon />
        </button>
      </Tooltip>
    </div>
  );
}

export function SidebarFooter({ collapsed }: { collapsed: boolean }) {
  return (
    <div className="ms-nav-foot">
      <UserMenu collapsed={collapsed} />
    </div>
  );
}

export function ModelDownBanner() {
  const { t } = useTranslation();
  const { data: h } = useHealth();
  if (!h || h.inference?.ok !== false) return null;
  return (
    <div role="alert" className="ms-banner" data-testid="model-down-banner">
      <Dot color="var(--ms-high-fg)" size={10} />
      <span>{t('status.modelDownBanner')}</span>
    </div>
  );
}
