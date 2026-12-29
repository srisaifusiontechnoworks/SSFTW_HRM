import { useState, type DragEvent, type FormEvent } from 'react';
import { Upload, X } from 'lucide-react';
import type {
  AddressType,
  DocumentCategory,
  DocumentSubType,
} from '../../api/employeeDocuments';

interface DocumentUploadModalProps {
  initialCategory?: DocumentCategory;
  initialSubType?: DocumentSubType;
  modalTitle?: string;
  onUpload: (
    file: File,
    category: DocumentCategory,
    title: string,
    onProgress: (pct: number) => void,
    options?: { subType?: DocumentSubType; addressType?: AddressType },
  ) => Promise<void>;
  onClose: () => void;
}

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXT = /\.(pdf|jpg|jpeg|png)$/i;

const SUBTYPE_OPTIONS: Array<{ value: DocumentSubType; label: string; category: DocumentCategory }> = [
  { value: 'PHOTOGRAPH', label: 'Photograph', category: 'PHOTO' },
  { value: 'PAN_CARD', label: 'PAN Card', category: 'IDENTITY' },
  { value: 'AADHAAR_CARD', label: 'Aadhaar Card (Identity / Address Proof)', category: 'IDENTITY' },
  { value: 'ADDRESS_PROOF_EB', label: 'Electricity / EB Bill (Address Proof)', category: 'IDENTITY' },
  { value: 'ADDRESS_PROOF_RENTAL', label: 'Rental Agreement (Address Proof)', category: 'IDENTITY' },
  { value: 'ADDRESS_PROOF_GAS', label: 'Gas Bill (Address Proof)', category: 'IDENTITY' },
  { value: 'ADDRESS_PROOF_TELEPHONE', label: 'Telephone / Utility Bill (Address Proof)', category: 'IDENTITY' },
  { value: 'ADDRESS_PROOF_OTHER', label: 'Other Address Proof', category: 'IDENTITY' },
  { value: 'EDUCATION_CERTIFICATE', label: 'Education Certificate', category: 'EDUCATION' },
  { value: 'OFFER_LETTER', label: 'Offer Letter', category: 'EMPLOYMENT' },
  { value: 'APPOINTMENT_LETTER', label: 'Appointment Letter', category: 'EMPLOYMENT' },
  { value: 'OTHER', label: 'Other Supporting Document', category: 'EMPLOYMENT' },
];

export function DocumentUploadModal({
  initialCategory = 'EDUCATION',
  initialSubType,
  modalTitle = 'Upload Employee Document',
  onUpload,
  onClose,
}: DocumentUploadModalProps) {
  const [category, setCategory] = useState<DocumentCategory>(initialCategory);
  const [subType, setSubType] = useState<DocumentSubType | ''>(initialSubType ?? '');
  const [addressType, setAddressType] = useState<AddressType | ''>('');
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const selectFile = (candidate: File | null) => {
    if (!candidate) return;
    if (!ALLOWED_EXT.test(candidate.name)) {
      setError('Only PDF, JPG, JPEG, and PNG files are allowed.');
      return;
    }
    if (candidate.size === 0 || candidate.size > MAX_BYTES) {
      setError('File must be non-empty and at most 5 MB.');
      return;
    }
    setError(null);
    setFile(candidate);
    if (!title.trim()) {
      setTitle(candidate.name.replace(/\.[^.]+$/, ''));
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (e.dataTransfer.files?.[0]) {
      selectFile(e.dataTransfer.files[0]);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!file) {
      setError('Please select a file to upload.');
      return;
    }
    if (!title.trim()) {
      setError('Document title is required.');
      return;
    }

    setError(null);
    setSubmitting(true);
    setProgress(0);
    try {
      await onUpload(file, category, title.trim(), setProgress, {
        subType: subType || undefined,
        addressType: addressType || undefined,
      });
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string | string[] } } })
          ?.response?.data?.message ?? 'Failed to upload document.';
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
            {modalTitle}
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

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                Category *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as DocumentCategory)}
                className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-blue-500 focus:outline-none"
              >
                <option value="PHOTO">Photograph</option>
                <option value="IDENTITY">Identity / Address Proof</option>
                <option value="EDUCATION">Education Certificate</option>
                <option value="EMPLOYMENT">Employment Document</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                Document Type (Optional)
              </label>
              <select
                value={subType}
                onChange={(e) => {
                  const val = e.target.value as DocumentSubType | '';
                  setSubType(val);
                  const matched = SUBTYPE_OPTIONS.find((o) => o.value === val);
                  if (matched) setCategory(matched.category);
                }}
                className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-blue-500 focus:outline-none"
              >
                <option value="">Select type...</option>
                {SUBTYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {(subType === 'AADHAAR_CARD' || subType.startsWith('ADDRESS_PROOF_')) && (
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                Associated Address Type (Optional)
              </label>
              <select
                value={addressType}
                onChange={(e) => setAddressType(e.target.value as AddressType | '')}
                className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-blue-500 focus:outline-none"
              >
                <option value="">Not specified / Both</option>
                <option value="PERMANENT">Permanent Address</option>
                <option value="TEMPORARY">Temporary / Current Address</option>
              </select>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700">
              Document Title *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. B.Tech Degree Certificate"
              className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDrop}
            className="rounded-md border-2 border-dashed border-zinc-300 p-4 text-center"
          >
            <Upload className="mx-auto mb-2 h-6 w-6 text-zinc-400" />
            <p className="text-xs text-zinc-600">
              Drag & drop a PDF, JPG, or PNG (max 5 MB), or
            </p>
            <label className="mt-2 inline-block cursor-pointer rounded-md bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-200">
              Choose File
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                className="hidden"
                onChange={(e) => selectFile(e.target.files?.[0] ?? null)}
              />
            </label>
            {file && (
              <p className="mt-2 text-xs font-medium text-blue-700">
                Selected: {file.name} ({(file.size / 1024).toFixed(1)} KB)
              </p>
            )}
          </div>

          {submitting && (
            <div className="space-y-1">
              <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200">
                <div
                  className="h-full bg-blue-600 transition-all"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="text-right text-xs text-zinc-500">{progress}%</p>
            </div>
          )}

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
              {submitting ? 'Uploading...' : 'Upload'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
