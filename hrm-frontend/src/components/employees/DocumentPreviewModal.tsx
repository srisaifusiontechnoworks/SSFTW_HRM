import { X } from 'lucide-react';

interface DocumentPreviewModalProps {
  title: string;
  mimeType: string;
  objectUrl: string;
  onClose: () => void;
}

export function DocumentPreviewModal({
  title,
  mimeType,
  objectUrl,
  onClose,
}: DocumentPreviewModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="flex h-[85vh] w-full max-w-4xl flex-col rounded-lg border border-zinc-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3">
          <h3 className="text-sm font-semibold text-zinc-900">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-auto bg-zinc-100 p-4">
          {mimeType === 'application/pdf' ? (
            <iframe
              src={objectUrl}
              title={title}
              className="h-full w-full rounded border border-zinc-200 bg-white"
            />
          ) : (
            <div className="flex h-full items-center justify-center">
              <img
                src={objectUrl}
                alt={title}
                className="max-h-full max-w-full rounded border border-zinc-200 object-contain"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
