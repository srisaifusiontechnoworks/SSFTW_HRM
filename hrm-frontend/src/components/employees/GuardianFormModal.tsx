import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type {
  CreateGuardianPayload,
  GuardianRecord,
} from '../../api/guardians';

interface GuardianFormModalProps {
  initial?: GuardianRecord | null;
  occupiedPriorities: Array<1 | 2>;
  onSubmit: (payload: CreateGuardianPayload) => Promise<void>;
  onClose: () => void;
}

export function GuardianFormModal({
  initial,
  occupiedPriorities,
  onSubmit,
  onClose,
}: GuardianFormModalProps) {
  const defaultPriority: 1 | 2 = initial
    ? initial.priority
    : occupiedPriorities.includes(1)
      ? 2
      : 1;

  const [priority, setPriority] = useState<1 | 2>(defaultPriority);
  const [fullName, setFullName] = useState(initial?.fullName ?? '');
  const [relationship, setRelationship] = useState(initial?.relationship ?? '');
  const [phone, setPhone] = useState(initial?.phone ?? '');
  const [address, setAddress] = useState(initial?.address ?? '');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const trimmedName = fullName.trim();
    const trimmedRel = relationship.trim();
    const trimmedPhone = phone.trim();

    if (!trimmedName || !trimmedRel || !trimmedPhone) {
      setError('Full name, relationship, and phone number are required.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({
        priority,
        fullName: trimmedName,
        relationship: trimmedRel,
        phone: trimmedPhone,
        address: address.trim() || null,
      });
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string | string[] } } })
          ?.response?.data?.message ?? 'Failed to save guardian.';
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
            {initial ? `Edit Guardian ${initial.priority}` : 'Add Guardian'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700">
              Guardian Position *
            </label>
            <select
              value={priority}
              onChange={(e) => setPriority(Number(e.target.value) as 1 | 2)}
              disabled={Boolean(initial)}
              className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-blue-500 focus:outline-none disabled:bg-zinc-100"
            >
              <option
                value={1}
                disabled={!initial && occupiedPriorities.includes(1)}
              >
                Guardian 1 {occupiedPriorities.includes(1) && !initial ? '(Occupied)' : ''}
              </option>
              <option
                value={2}
                disabled={!initial && occupiedPriorities.includes(2)}
              >
                Guardian 2 {occupiedPriorities.includes(2) && !initial ? '(Occupied)' : ''}
              </option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700">
              Full Name *
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Suresh Kumar"
              className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700">
              Relationship *
            </label>
            <input
              type="text"
              value={relationship}
              onChange={(e) => setRelationship(e.target.value)}
              placeholder="e.g. Father, Mother, Spouse"
              className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700">
              Phone Number *
            </label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="e.g. 9876543210"
              className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700">
              Address (Optional)
            </label>
            <textarea
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Residential address"
              className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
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
              {submitting ? 'Saving...' : initial ? 'Save Changes' : 'Add Guardian'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
