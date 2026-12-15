import { useTranslation } from 'react-i18next';

export function DemoBanner() {
  const { t } = useTranslation();
  return (
    <div role="note" className="ms-demo-banner" data-testid="demo-banner">
      {t('demo.banner')}
    </div>
  );
}
