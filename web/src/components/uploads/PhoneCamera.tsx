import { Alert, Button, Modal } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { mobileUrl } from '../../lib/device';
import { QrCode } from './QrCode';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

export function phoneReach(loc: Pick<Location, 'hostname' | 'protocol'> = window.location) {
  const local = LOCAL_HOSTS.includes(loc.hostname) || loc.hostname.endsWith('.localhost');
  return { local, https: loc.protocol === 'https:' };
}

function PhoneIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      aria-hidden
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <rect x="6" y="2" width="12" height="20" rx="2.5" />
      <path d="M11 18h2" strokeLinecap="round" />
    </svg>
  );
}

export function PhoneCameraButton() {
  const { t } = useTranslation('upload');
  const [open, setOpen] = useState(false);
  const url = mobileUrl();
  const reach = phoneReach();
  return (
    <>
      <Button
        variant="filled"
        leftSection={<PhoneIcon />}
        onClick={() => setOpen(true)}
        data-testid="phone-camera-button"
      >
        {t('phone.button')}
      </Button>
      <Modal opened={open} onClose={() => setOpen(false)} title={t('phone.modalTitle')} centered size="sm">
        <div data-testid="phone-camera-modal" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <QrCode text={url} size={220} />
          <span
            style={{
              alignSelf: 'center',
              color: 'var(--ms-text-soft)',
              fontSize: 13,
              wordBreak: 'break-all',
            }}
            data-testid="mobile-url"
          >
            {url}
          </span>
          <ol
            style={{
              margin: 0,
              paddingLeft: 20,
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              fontSize: 14,
            }}
          >
            <li>{t('phone.step1')}</li>
            <li>{t('phone.step2')}</li>
          </ol>
          {(reach.local || !reach.https) && (
            <Alert color="yellow" variant="light" title={t('phone.unreachable')}>
              {reach.local ? t('phone.localhost') : t('phone.noHttps')}
            </Alert>
          )}
        </div>
      </Modal>
    </>
  );
}
