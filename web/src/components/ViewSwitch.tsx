import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import { homeFor } from '../auth/access';
import { useAuth } from '../auth/AuthProvider';
import { setViewPreference, type ViewPreference } from '../lib/device';

export function ViewSwitch({ to }: { to: ViewPreference }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { me } = useAuth();
  return (
    <div className="ms-view-switch">
      <button
        type="button"
        className="ms-linkbtn"
        data-testid={`view-${to}`}
        onClick={() => {
          setViewPreference(to);
          void navigate(homeFor(me?.user.roles ?? [], to === 'mobile'));
        }}
      >
        {t(to === 'full' ? 'view.full' : 'view.mobile')}
      </button>
    </div>
  );
}
