import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import i18n from '../../i18n';
import { prefetchClasses, prefetchHeatmaps } from '../../lib/heatmap';
import { detail, predictions } from '../../test/fixtures';
import { renderUi } from '../../test/render';
import { DEFAULT_VIEW, Viewer } from './Viewer';

function viewer() {
  renderUi(
    <Viewer
      src="/img.png"
      alt="Знімок"
      maskSrc="/api/studies/s1/heatmap?class=3"
      maskOpacity={0.6}
      view={DEFAULT_VIEW}
      onView={() => undefined}
    />,
  );
  fireEvent.load(screen.getByRole('img', { name: /^Знімок/ }).querySelector('img:not([data-testid])')!);
}

describe('теплова карта: стан побудови', () => {
  beforeEach(() => i18n.changeLanguage('uk'));

  it('поки карта рахується: «Будуємо карту…» зі спінером; після завантаження зникає', () => {
    viewer();
    expect(screen.getByTestId('mask-loading')).toHaveTextContent('Будуємо карту…');
    fireEvent.load(screen.getByTestId('heatmap-mask'));
    expect(screen.queryByTestId('mask-loading')).toBeNull();
    expect(screen.getByTestId('heatmap-mask')).toHaveStyle({ opacity: '0.6' });
  });

  it('помилка: «Не вдалося» і кнопка, повтор запитує карту ще раз', async () => {
    viewer();
    fireEvent.error(screen.getByTestId('heatmap-mask'));
    expect(screen.queryByTestId('mask-loading')).toBeNull();
    const err = screen.getByTestId('mask-error');
    expect(err).toHaveTextContent('Не вдалося побудувати карту');
    await userEvent.click(screen.getByRole('button', { name: 'Спробувати ще раз' }));
    expect(screen.queryByTestId('mask-error')).toBeNull();
    expect(screen.getByTestId('mask-loading')).toBeInTheDocument();
    expect(screen.getByTestId('heatmap-mask')).toHaveAttribute(
      'src',
      '/api/studies/s1/heatmap?class=3&retry=1',
    );
  });
});

describe('prefetch карт наступних станів', () => {
  it('2-3 наступні видимі стани без готової карти, без вибраного і «Без патологій»', () => {
    const d = detail();
    const visible = prefetchClasses(d.analysis!.predictions, null, []);
    expect(visible.length).toBeGreaterThan(0);
    expect(visible.length).toBeLessThanOrEqual(3);
    const preds = predictions({
      Pneumothorax: 0.86,
      'Pleural Effusion': 0.7,
      Edema: 0.6,
      Cardiomegaly: 0.55,
    });
    const ids = Object.fromEntries(preds.map((p) => [p.name_en, p.id]));
    expect(prefetchClasses(preds, ids.Pneumothorax, [])).not.toContain(ids.Pneumothorax);
    expect(prefetchClasses(preds, ids.Pneumothorax, [ids['Pleural Effusion']])).not.toContain(
      ids['Pleural Effusion'],
    );
  });

  it('по черзі й лише раз на адресу', async () => {
    const loaded: string[] = [];
    class FakeImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(v: string) {
        loaded.push(v);
        setTimeout(() => this.onload?.(), 0);
      }
    }
    vi.stubGlobal('Image', FakeImage);
    await prefetchHeatmaps(['/a', '/b']);
    await prefetchHeatmaps(['/a', '/c']);
    expect(loaded).toEqual(['/a', '/b', '/c']);
    vi.unstubAllGlobals();
  });
});
