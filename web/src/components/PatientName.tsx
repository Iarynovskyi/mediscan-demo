import { patientLabel } from '../lib/format';

export function patientText(code: string, name?: string | null): string {
  return name ? `${name} (${patientLabel(code)})` : patientLabel(code);
}

export function PatientName({ code, name }: { code: string; name?: string | null }) {
  if (!name) return <>{patientLabel(code)}</>;
  return (
    <>
      {name}{' '}
      <span className="ms-patient-code" data-testid="patient-code">
        {patientLabel(code)}
      </span>
    </>
  );
}
