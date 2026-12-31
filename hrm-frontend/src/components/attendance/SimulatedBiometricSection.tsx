import { useEffect, useState, type FormEvent } from 'react';
import {
  fetchSimulatedPunches,
  submitSimulatedPunch,
  type SimulatedPunchPayload,
} from '../../api/attendance';
import { fetchShiftAssignableEmployees, type ShiftAssignableEmployee } from '../../api/shifts';

export function SimulatedBiometricSection({
  onPunchSubmitted,
}: {
  onPunchSubmitted?: () => void;
} = {}) {
  const [employees, setEmployees] = useState<ShiftAssignableEmployee[]>([]);
  const [punches, setPunches] = useState<Array<Record<string, unknown>>>([]);
  const [employeeId, setEmployeeId] = useState('');
  const [biometricPin, setBiometricPin] = useState('');
  const [punchTimestamp, setPunchTimestamp] = useState(() =>
    new Date().toISOString().slice(0, 16),
  );
  const [verificationMode, setVerificationMode] =
    useState<SimulatedPunchPayload['verificationMode']>('MANUAL_SIMULATION');
  const [reference, setReference] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<Record<string, unknown> | null>(null);

  const loadData = async () => {
    try {
      const [empList, punchList] = await Promise.all([
        fetchShiftAssignableEmployees(),
        fetchSimulatedPunches(),
      ]);
      setEmployees(empList);
      setPunches(punchList);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? 'Failed to load simulated biometric data.';
      setError(String(msg));
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!employeeId) {
      setError('Select an employee.');
      return;
    }
    if (!punchTimestamp) {
      setError('Select punch date and time.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await submitSimulatedPunch({
        employeeId,
        biometricPin: biometricPin.trim() || undefined,
        punchTimestamp: new Date(punchTimestamp).toISOString(),
        verificationMode,
        reference: reference.trim() || undefined,
      });
      setLastResult(res as Record<string, unknown>);
      setReference('');
      await loadData();
      onPunchSubmitted?.();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string | string[] } } })?.response
          ?.data?.message ?? 'Failed to submit simulated punch.';
      setError(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-zinc-900">
            Simulated Biometric Punch Input (HR Only)
          </h2>
          <p className="text-xs text-zinc-500">
            Submits raw punch events to Step A (Shift Resolution) & Step B (Punch Interpretation) without directly setting attendance status.
          </p>
        </div>
        <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
          SIMULATED_DEVICE
        </span>
      </div>

      {error && (
        <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 md:grid-cols-5">
        <select
          value={employeeId}
          onChange={(e) => setEmployeeId(e.target.value)}
          className="rounded border border-zinc-300 px-2.5 py-1.5 text-sm"
        >
          <option value="">Select Employee...</option>
          {employees.map((emp) => (
            <option key={emp.id} value={emp.id}>
              {emp.employeeCode} — {emp.firstName} {emp.lastName}
            </option>
          ))}
        </select>

        <input
          type="text"
          placeholder="Biometric PIN (optional)"
          value={biometricPin}
          onChange={(e) => setBiometricPin(e.target.value)}
          className="rounded border border-zinc-300 px-2.5 py-1.5 text-sm"
        />

        <input
          type="datetime-local"
          value={punchTimestamp}
          onChange={(e) => setPunchTimestamp(e.target.value)}
          className="rounded border border-zinc-300 px-2.5 py-1.5 text-sm"
        />

        <select
          value={verificationMode}
          onChange={(e) =>
            setVerificationMode(e.target.value as SimulatedPunchPayload['verificationMode'])
          }
          className="rounded border border-zinc-300 px-2.5 py-1.5 text-sm"
        >
          <option value="MANUAL_SIMULATION">MANUAL_SIMULATION</option>
          <option value="PIN">PIN</option>
          <option value="FINGERPRINT">FINGERPRINT</option>
          <option value="FACE">FACE</option>
          <option value="CARD">CARD</option>
        </select>

        <div className="flex gap-2">
          <input
            type="text"
            placeholder="Reference / note"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            className="w-full rounded border border-zinc-300 px-2.5 py-1.5 text-sm"
          />
          <button
            type="submit"
            disabled={submitting}
            className="shrink-0 rounded bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {submitting ? 'Submitting...' : 'Submit Punch'}
          </button>
        </div>
      </form>

      {lastResult && (
        <div className="rounded border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 space-y-1">
          <div className="font-semibold">
            Latest Processing Result: {String(lastResult.processingStatus)}
          </div>
          <pre className="overflow-x-auto text-[11px] text-emerald-800">
            {JSON.stringify(
              {
                shiftResolution: lastResult.shiftResolution,
                punchInterpretation: lastResult.punchInterpretation,
                attendanceCalculation: lastResult.attendanceCalculation,
                calendarLeaveEvaluation: lastResult.calendarLeaveEvaluation,
              },
              null,
              2,
            )}
          </pre>
        </div>
      )}

      <div className="max-h-56 overflow-y-auto rounded border border-zinc-200 divide-y divide-zinc-100">
        {punches.length === 0 ? (
          <div className="p-3 text-xs text-zinc-500">No simulated punches recorded yet.</div>
        ) : (
          punches.map((p) => (
            <div key={String(p.id)} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
              <div>
                <span className="font-semibold">{String(p.employeeCode ?? p.employeeId)}</span>{' '}
                <span className="text-zinc-500">| PIN: {String(p.biometricPin)}</span>{' '}
                <span className="text-zinc-500">| {String(p.punchTimestamp)}</span>
              </div>
              <span className="rounded bg-zinc-100 px-2 py-0.5 font-medium text-zinc-700">
                {String(p.processingStatus)}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
