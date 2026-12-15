import { useTranslation } from 'react-i18next';
import { Autocomplete } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useEffect } from 'react';

import { usePatientByName, usePatients } from '../../api/client';
import type { PatientOption } from '../../api/types';
import { isPatientCode } from '../../lib/draft';
import { patientLabel } from '../../lib/format';

const CODE_QUERY = /^\s*(?:[ПпPp]\s*-?\s*)?№?\s*\d*\s*$/;

export function PatientField({
  value,
  onChange,
  onFound,
  label,
  placeholder,
  error,
  size = 'md',
}: {
  value: string;
  onChange: (v: string) => void;
  onFound?: (p: PatientOption) => void;
  label: string;
  placeholder: string;
  error?: string | null;
  size?: 'sm' | 'md' | 'lg';
}) {
  const { t } = useTranslation('upload');
  const codeLike = CODE_QUERY.test(value);
  const { data } = usePatients(codeLike ? value : '');
  const [name] = useDebouncedValue(codeLike || isPatientCode(value) ? '' : value, 400);
  const byName = usePatientByName(name);
  const found = byName.data?.[0] ?? null;
  useEffect(() => {
    if (found) onFound?.(found);
  }, [found?.code]); // eslint-disable-line react-hooks/exhaustive-deps

  const counts = new Map((data ?? []).map((p) => [patientLabel(p.code), p.studies]));
  let status: string | null = null;
  if (name.trim().length >= 2 && byName.isSuccess)
    status = found ? t('patientFound', { code: found.code, count: found.studies }) : t('patientNew');
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <Autocomplete
        label={label}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        data={codeLike ? [...counts.keys()] : []}
        filter={({ options }) => options}
        renderOption={({ option }) => (
          <span>
            {option.value}{' '}
            <span style={{ color: 'var(--ms-muted)', fontSize: 12 }}>
              · {t('patientStudies', { count: counts.get(option.value) ?? 0 })}
            </span>
          </span>
        )}
        size={size}
        autoComplete="off"
        inputMode="text"
        withAsterisk
        error={error || undefined}
        description={status}
        data-testid="patient-input"
      />
      <span className="ms-privacy-hint" data-testid="privacy-hint" role="note">
        {t('privacyHint')}
      </span>
    </div>
  );
}
