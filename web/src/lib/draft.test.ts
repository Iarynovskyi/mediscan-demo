import { applyPatientToAll, draftFields, newDraft, validateDraft } from './draft';

const NOW = new Date(2026, 11, 15, 12);
const blob = (size = 10) => new Blob([new Uint8Array(size)]);
const draft = (over = {}) => ({ ...newDraft(blob(), 'a.png', NOW), ...over });

describe('чернетка', () => {
  it('за замовчуванням: дата сьогодні, проєкція «не знаю»', () => {
    const d = newDraft(blob(), 'a.png', NOW);
    expect(d.studyDate).toBe('2026-12-15');
    expect(d.view).toBe('auto');
    expect(d.state).toBe('draft');
  });

  it.each([
    [{ patient: '' }, { patient: 'required' }],
    [{ patient: '  ' }, { patient: 'required' }],
    [{ patient: 'П-12x' }, { patient: 'badCode' }],
    [{ patient: 'Я' }, { patient: 'tooShort' }],
    [{ patient: 'П-1', birthYear: '1899' }, { birthYear: 'birthYear' }],
    [{ patient: 'П-1', birthYear: '2027' }, { birthYear: 'birthYear' }],
    [{ patient: 'П-1', studyDate: '2026-12-17' }, { studyDate: 'studyDate' }],
    [{ patient: 'П-1', studyDate: '' }, {}],
    [{ patient: 'П-1', birthYear: '2000', studyDate: '1999-05-01' }, { studyDate: 'beforeBirth' }],
    [{ patient: 'П-1', note: 'x'.repeat(501) }, { note: 'note' }],
    [{ patient: 'Іваненко Петро', birthYear: '1961', note: 'ok' }, {}],
    [{ patient: 'p-0042' }, {}],
  ])('%o -> %o', (over, errors) => {
    expect(validateDraft(draft(over), 10, NOW)).toEqual(errors);
  });

  it('завеликий файл', () => {
    expect(validateDraft({ ...draft({ patient: 'П-1' }), file: blob(2 * 1024 * 1024) }, 1, NOW)).toEqual({
      file: 'tooLarge',
    });
  });

  it('«Заповнити для всіх» копіює пацієнта, стать і рік, крім уже надісланих', () => {
    const src = draft({ key: 'a', patient: 'П-0201', sex: 'F', birthYear: '1961', note: 'лише тут' });
    const sent = draft({ key: 'c', state: 'sent', patient: 'П-9' });
    const out = applyPatientToAll([src, draft({ key: 'b' }), sent], src);
    expect(out[1]).toMatchObject({ patient: 'П-0201', sex: 'F', birthYear: '1961', note: '' });
    expect(out[2].patient).toBe('П-9');
  });

  it('у запит: код як patientCode, інакше patientName; порожні поля не йдуть', () => {
    expect(draftFields(draft({ patient: ' п-0042 ' }), 'desktop')).toEqual({
      patientCode: 'п-0042',
      view: 'auto',
      studyDate: '2026-12-15',
      device: 'desktop',
    });
    expect(
      draftFields(draft({ patient: 'Тест Пацієнт', sex: 'M', birthYear: '1950', view: 'AP' }), 'mobile'),
    ).toEqual({
      patientName: 'Тест Пацієнт',
      sex: 'M',
      birthYear: '1950',
      view: 'AP',
      studyDate: '2026-12-15',
      device: 'mobile',
    });
  });
});
