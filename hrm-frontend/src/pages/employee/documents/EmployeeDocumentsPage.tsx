import { useEffect, useState } from 'react';
import { Download, Eye, FileText } from 'lucide-react';
import {
  employeeDocumentsApi,
  type EmployeeDocumentRecord,
} from '../../../api/employeeDocuments';
import { DocumentPreviewModal } from '../../../components/employees/DocumentPreviewModal';

export function EmployeeDocumentsPage() {
  const [docs, setDocs] = useState<EmployeeDocumentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{
    title: string;
    mimeType: string;
    objectUrl: string;
  } | null>(null);

  useEffect(() => {
    setLoading(true);
    employeeDocumentsApi
      .listMine()
      .then(setDocs)
      .catch((err: unknown) => {
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response
            ?.data?.message ?? 'Failed to load your documents.';
        setError(msg);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-5">
      <h2 className="text-base font-semibold text-zinc-900">My Documents</h2>
      <p className="mt-1 text-xs text-zinc-500">
        View and download your permitted employee documents.
      </p>

      {loading ? (
        <div className="py-8 text-xs text-zinc-500">Loading documents...</div>
      ) : error ? (
        <div className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {error}
        </div>
      ) : docs.length === 0 ? (
        <div className="py-8 text-xs text-zinc-500">
          No documents uploaded for your profile yet.
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {docs.map((doc) => (
            <div
              key={doc.id}
              className="flex items-start justify-between gap-3 rounded-md border border-zinc-200 p-3"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 font-medium text-zinc-900">
                  <FileText className="h-4 w-4 shrink-0 text-zinc-400" />
                  <span className="truncate">{doc.title}</span>
                </div>
                <div className="mt-1 text-xs text-zinc-500">
                  {doc.category} • {(doc.fileSize / 1024).toFixed(1)} KB
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  title="Preview"
                  onClick={async () => {
                    const blob = await employeeDocumentsApi.fetchMyBlob(
                      doc.id,
                      'preview',
                    );
                    setPreview({
                      title: doc.title,
                      mimeType: doc.mimeType,
                      objectUrl: URL.createObjectURL(blob),
                    });
                  }}
                  className="rounded p-1 text-zinc-500 hover:bg-zinc-100"
                >
                  <Eye className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  title="Download"
                  onClick={async () => {
                    const blob = await employeeDocumentsApi.fetchMyBlob(
                      doc.id,
                      'download',
                    );
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = doc.title;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="rounded p-1 text-zinc-500 hover:bg-zinc-100"
                >
                  <Download className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {preview && (
        <DocumentPreviewModal
          title={preview.title}
          mimeType={preview.mimeType}
          objectUrl={preview.objectUrl}
          onClose={() => {
            URL.revokeObjectURL(preview.objectUrl);
            setPreview(null);
          }}
        />
      )}
    </div>
  );
}
