import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { UpsertIdentityPayload } from '../../api/employeeIdentity';

interface IdentityFormModalProps {
  onSubmit: (payload: UpsertIdentityPayload) => Promise<void>;
  onClose: () => void;
}

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const AADHAAR_REGEX = /^[2-9][0-9]{11}$/;

export function IdentityFormModal({
  onSubmit,
  onClose,
}: IdentityFormModalProps) {
  const [pan, setPan] = useState('');
  const [aadhaar, setAadhaar] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleClose = () => {
    setPan('');
    setAadhaar('');
    setError(null);
    onClose();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const normalizedPan = pan.trim().toUpperCase();
    const normalizedAadhaar = aadhaar.replace(/[\s-]/g, '').trim();

    if (!normalizedPan && !normalizedAadhaar) {
      setError('Enter at least a PAN or Aadhaar number.');
      return;
    }

    if (normalizedPan && !PAN_REGEX.test(normalizedPan)) {
      setError('Invalid PAN format (expected 10 characters, e.g. ABCDE1234F).');
      return;
    }

    if (normalizedAadhaar && !AADHAAR_REGEX.test(normalizedAadhaar)) {
      setError('Invalid Aadhaar format (expected 12 digits, not starting with 0 or 1).');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({
        ...(normalizedPan ? { pan: normalizedPan } : {}),
        ...(normalizedAadhaar ? { aadhaar: normalizedAadhaar } : {}),
      });
      setPan('');
      setAadhaar('');
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string | string[] } } })
          ?.response?.data?.message ?? 'Failed to save identity details.';
      setError(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md rounded-lg border border-zinc-200 bg-white shadow-lg">
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
          <h3 className="text-base font-semibold text-zinc-900">
            Update Identity Details
          </h3>
          <button
            type="button"
            onClick={handleClose}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <p className="text-xs text-zinc-500">
            For security, existing identity numbers are never pre-filled. Enter
            only the field(s) you want to add or replace.
          </p>

          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700">
              PAN Number
            </label>
            <input
              type="text"
              value={pan}
              onChange={(e) => setPan(e.target.value.toUpperCase())}
              placeholder="ABCDE1234F"
              maxLength={10}
              autoComplete="off"
              className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm uppercase text-zinc-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700">
              Aadhaar Number
            </label>
            <input
              type="text"
              value={aadhaar}
              onChange={(e) => setAadhaar(e.target.value)}
              placeholder="12-digit Aadhaar (only if authorized)"
              maxLength={14}
              autoComplete="off"
              className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={handleClose}
              disabled={submitting}
              className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Save Identity'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
