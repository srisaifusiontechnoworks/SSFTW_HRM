import { useEffect, useState } from 'react';
import { Camera, CheckCircle2, Download, Eye, FileText, PenLine, Upload } from 'lucide-react';
import {
  type DocumentCategory,
  employeeDocumentsApi,
  type EmployeeDocumentRecord,
} from '../../../api/employeeDocuments';
import { DocumentPreviewModal } from '../../../components/employees/DocumentPreviewModal';
import { DocumentUploadModal } from '../../../components/employees/DocumentUploadModal';

export function EmployeeDocumentsPage() {
  const [docs, setDocs] = useState<EmployeeDocumentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [uploadConfig, setUploadConfig] = useState<{
    category: DocumentCategory;
    subType?: 'PHOTOGRAPH';
    title: string;
  } | null>(null);
  const [preview, setPreview] = useState<{
    title: string;
    mimeType: string;
    objectUrl: string;
  } | null>(null);
  const [ackDoc, setAckDoc] = useState<EmployeeDocumentRecord | null>(null);
  const [typedSignature, setTypedSignature] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [ackSubmitting, setAckSubmitting] = useState(false);
  const [ackError, setAckError] = useState<string | null>(null);

  const loadDocs = () => {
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
  };

  useEffect(() => {
    loadDocs();
  }, []);

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-zinc-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-zinc-900">My Documents &amp; Photograph</h2>
            <p className="mt-1 text-xs text-zinc-500">
              Upload your photograph and personal documents (PAN, Aadhaar, Address Proof, Education). Submitted documents are locked for review and cannot be edited or deleted by employees.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setUploadConfig({
                  category: 'PHOTO',
                  subType: 'PHOTOGRAPH',
                  title: 'Upload Photograph',
                })
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              <Camera className="h-3.5 w-3.5" />
              Upload Photo
            </button>
            <button
              type="button"
              onClick={() =>
                setUploadConfig({
                  category: 'IDENTITY',
                  title: 'Upload Personal Document',
                })
              }
              className="inline-flex items-center gap-1.5 rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload Document
            </button>
          </div>
        </div>

        {notice && (
          <div className="mt-3 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
            {notice}
          </div>
        )}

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
            {docs.map((doc) => {
              const ack = doc.acknowledgements?.[0];
              const isLetter =
                doc.subType === 'OFFER_LETTER' ||
                doc.subType === 'APPOINTMENT_LETTER' ||
                doc.category === 'EMPLOYMENT';
              const statusBadge =
                doc.reviewStatus === 'VERIFIED'
                  ? 'bg-emerald-100 text-emerald-800'
                  : doc.reviewStatus === 'REJECTED'
                    ? 'bg-rose-100 text-rose-800'
                    : 'bg-amber-100 text-amber-800';
              return (
                <div
                  key={doc.id}
                  className="flex flex-col justify-between gap-2 rounded-md border border-zinc-200 p-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 font-medium text-zinc-900">
                        <FileText className="h-4 w-4 shrink-0 text-zinc-400" />
                        <span className="truncate">{doc.title}</span>
                      </div>
                      <div className="mt-1 text-xs text-zinc-500">
                        {doc.category}
                        {doc.subType ? ` • ${doc.subType.replace(/_/g, ' ')}` : ''}
                        {doc.addressType ? ` (${doc.addressType})` : ''} •{' '}
                        {(doc.fileSize / 1024).toFixed(1)} KB • v{doc.version ?? 1}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${statusBadge}`}>
                          {doc.reviewStatus ?? 'PENDING'}
                        </span>
                        {ack && (
                          <span className="inline-flex items-center gap-1 rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800">
                            <CheckCircle2 className="h-3 w-3" />
                            Acknowledged ({ack.typedSignature})
                          </span>
                        )}
                      </div>
                      {doc.reviewStatus === 'REJECTED' && doc.reviewReason && (
                        <p className="mt-1 text-[11px] text-rose-700">
                          Rejection reason: {doc.reviewReason}
                        </p>
                      )}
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
                      {isLetter && !ack && (
                        <button
                          type="button"
                          title="Acknowledge / Electronic Sign"
                          onClick={() => {
                            setAckDoc(doc);
                            setTypedSignature('');
                            setConsentAccepted(false);
                            setAckError(null);
                          }}
                          className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-indigo-700"
                        >
                          <PenLine className="h-3 w-3" />
                          Acknowledge
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {uploadConfig && (
        <DocumentUploadModal
          initialCategory={uploadConfig.category}
          initialSubType={uploadConfig.subType}
          modalTitle={uploadConfig.title}
          onClose={() => setUploadConfig(null)}
          onUpload={async (file, category, title, onProgress, options) => {
            await employeeDocumentsApi.uploadMine(
              file,
              category,
              title,
              onProgress,
              options,
            );
            setUploadConfig(null);
            setNotice('Document uploaded and queued for HR review.');
            loadDocs();
          }}
        />
      )}

      {ackDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-zinc-200 bg-white p-5 shadow-xl space-y-4">
            <div>
              <h3 className="text-base font-semibold text-zinc-900">
                Electronic Letter Acknowledgement
              </h3>
              <p className="mt-1 text-xs text-zinc-600">
                {ackDoc.title} (Version {ackDoc.version ?? 1})
              </p>
            </div>
            {ackError && (
              <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {ackError}
              </div>
            )}
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                Full Name (Electronic Signature) *
              </label>
              <input
                type="text"
                value={typedSignature}
                onChange={(e) => setTypedSignature(e.target.value)}
                placeholder="Enter your full name"
                className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
              />
            </div>
            <label className="flex items-start gap-2 text-xs text-zinc-700">
              <input
                type="checkbox"
                checked={consentAccepted}
                onChange={(e) => setConsentAccepted(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                I confirm that I have viewed and understood this letter and record my electronic acknowledgement.
              </span>
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={ackSubmitting}
                onClick={() => setAckDoc(null)}
                className="rounded-md border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={ackSubmitting}
                onClick={async () => {
                  setAckError(null);
                  setAckSubmitting(true);
                  try {
                    await employeeDocumentsApi.acknowledgeMine(ackDoc.id, {
                      typedSignature,
                      consentAccepted,
                    });
                    setAckDoc(null);
                    setNotice('Letter acknowledgement recorded.');
                    loadDocs();
                  } catch (err: unknown) {
                    const msg =
                      (err as { response?: { data?: { message?: string } } })
                        ?.response?.data?.message ?? 'Failed to record acknowledgement.';
                    setAckError(String(msg));
                  } finally {
                    setAckSubmitting(false);
                  }
                }}
                className="rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {ackSubmitting ? 'Submitting...' : 'Submit Acknowledgement'}
              </button>
            </div>
          </div>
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
