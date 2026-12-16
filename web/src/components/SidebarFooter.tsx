import {
  Popover,
  SegmentedControl,
  Switch,
  Tooltip,
  useComputedColorScheme,
  useMantineColorScheme,
} from '@mantine/core';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import { useHealth } from '../api/client';
import { useAuth } from '../auth/AuthProvider';
import { setAlertsEnabled, useAlertsEnabled } from '../lib/alerts';
import { LanguageSwitch } from './LanguageSwitch';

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
      <div className="ms-menu-head">
        <Avatar login={me.user.login} />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis' }}>{me.user.login}</div>
          <div style={{ fontSize: 12, color: 'var(--ms-muted)' }} data-testid="user-roles">
            {roles}
          </div>
        </div>
      </div>
      <div className="ms-menu-sep" />
      <div className="ms-menu-field">
        <span>{t('lang.label')}</span>
        <LanguageSwitch />
      </div>
      <div className="ms-menu-field">
        <span>{t('theme.label')}</span>
        <ThemeSwitch />
      </div>
      {me.user.roles.includes('doctor') && (
        <div className="ms-menu-field" style={{ alignItems: 'flex-start' }}>
          <Switch
            size="sm"
            checked={alertsOn}
            onChange={(e) => setAlertsEnabled(e.currentTarget.checked)}
            aria-label={t('alerts.toggle')}
            aria-description={t('alerts.hint')}
            label={t('alerts.toggle')}
            description={t('alerts.hint')}
            styles={{ label: { fontSize: 13 }, description: { fontSize: 11, lineHeight: 1.35 } }}
          />
        </div>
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

function UserButton({
  collapsed,
  opened,
  onClick,
  controls,
}: {
  collapsed: boolean;
  opened: boolean;
  onClick: () => void;
  controls?: string;
}) {
  const { t } = useTranslation();
  const { me } = useAuth();
  if (!me) return null;
  return (
    <button
      type="button"
      title={collapsed ? me.user.login : undefined}
      className="ms-foot-row ms-user-btn"
      data-testid="user-menu-button"
      aria-haspopup={collapsed ? 'dialog' : undefined}
      aria-controls={controls}
      aria-expanded={opened}
      aria-label={t('userMenu.open', { login: me.user.login })}
      onClick={onClick}
    >
      <Avatar login={me.user.login} />
      <span className="ms-foot-text" data-testid="current-user" style={{ fontWeight: 600 }}>
        {me.user.login}
      </span>
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        aria-hidden
        className="ms-nav-label ms-user-chevron"
      >
        <path d={collapsed ? 'M8 10l4-4 4 4M8 14l4 4 4-4' : 'M6 9l6 6 6-6'} />
      </svg>
    </button>
  );
}

function UserMenu({ collapsed }: { collapsed: boolean }) {
  const { t } = useTranslation();
  const { me } = useAuth();
  const [openIn, setOpenIn] = useState<boolean | null>(null);
  const opened = openIn === collapsed;
  const setOpened = (o: boolean) => setOpenIn(o ? collapsed : null);
  const id = useId();
  if (!me) return null;
  const close = () => setOpened(false);
  if (!collapsed) {
    return (
      <div
        className="ms-user-acc"
        onKeyDown={(e) => {
          if (e.key === 'Escape' && opened) {
            e.stopPropagation();
            close();
            (
              e.currentTarget.querySelector('[data-testid="user-menu-button"]') as HTMLElement | null
            )?.focus();
          }
        }}
      >
        <UserButton collapsed={false} opened={opened} controls={id} onClick={() => setOpened(!opened)} />
        {opened && (
          <div id={id} role="region" aria-label={t('userMenu.region')} data-testid="user-menu">
            <MenuBody close={close} />
          </div>
        )}
      </div>
    );
  }
  return (
    <Popover
      opened={opened}
      onChange={setOpened}
      position="right-end"
      withArrow
      shadow="md"
      offset={10}
      width={280}
      trapFocus
      returnFocus
    >
      <Popover.Target>
        <UserButton collapsed opened={opened} onClick={() => setOpened(!opened)} />
      </Popover.Target>
      <Popover.Dropdown aria-label={t('userMenu.region')} data-testid="user-menu">
        <MenuBody close={close} />
      </Popover.Dropdown>
    </Popover>
  );
}

export function NavToggle({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { t } = useTranslation();
  const label = collapsed ? t('menu.expand') : t('menu.collapse');
  return (
    <Tooltip label={label} position="right" withArrow>
      <button
        type="button"
        className="ms-nav-toggle"
        aria-label={label}
        aria-expanded={!collapsed}
        data-testid="nav-toggle"
        onClick={onToggle}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden
        >
          <path d={collapsed ? 'M9 6l6 6-6 6' : 'M15 6l-6 6 6 6'} />
        </svg>
      </button>
    </Tooltip>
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
