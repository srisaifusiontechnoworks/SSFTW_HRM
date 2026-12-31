import { useEffect, useState } from 'react';
import {
  Award,
  Banknote,
  BookOpen,
  Briefcase,
  Building2,
  CalendarCheck,
  CalendarOff,
  CheckCircle2,
  Clock,
  CreditCard,
  Eye,
  FileText,
  GraduationCap,
  HeartHandshake,
  History,
  Inbox,
  Laptop,
  ShieldCheck,
  Timer,
  TrendingUp,
  User,
} from 'lucide-react';
import { fetchMyProfile, type EmployeeRecord } from '../api/employees';
import {
  employeeDocumentsApi,
  type EmployeeDocumentRecord,
} from '../api/employeeDocuments';
import { useAuth } from '../context/AuthContext';

type SectionId =
  | 'A'
  | 'B'
  | 'C'
  | 'D'
  | 'E'
  | 'F'
  | 'G'
  | 'H'
  | 'I'
  | 'J'
  | 'K'
  | 'L'
  | 'M'
  | 'N'
  | 'O'
  | 'P'
  | 'Q'
  | 'R'
  | 'S'
  | 'T';

const SECTIONS: Array<{
  id: SectionId;
  label: string;
  icon: typeof User;
  integrated: boolean;
}> = [
  { id: 'A', label: 'A. Identity & Personal', icon: User, integrated: true },
  { id: 'B', label: 'B. Employment Info', icon: Briefcase, integrated: true },
  { id: 'C', label: 'C. Reporting Structure', icon: Building2, integrated: true },
  { id: 'D', label: 'D. Education & Qualifications', icon: GraduationCap, integrated: false },
  { id: 'E', label: 'E. Previous Experience', icon: History, integrated: false },
  { id: 'F', label: 'F. Skills & Competencies', icon: Award, integrated: false },
  { id: 'G', label: 'G. Documents & Verification', icon: FileText, integrated: true },
  { id: 'H', label: 'H. Compensation & Payroll', icon: Banknote, integrated: true },
  { id: 'I', label: 'I. Statutory & Financial', icon: CreditCard, integrated: true },
  { id: 'J', label: 'J. Attendance & Shifts', icon: CalendarCheck, integrated: true },
  { id: 'K', label: 'K. Leave Information', icon: CalendarOff, integrated: true },
  { id: 'L', label: 'L. Overtime Information', icon: Timer, integrated: true },
  { id: 'M', label: 'M. Advances & Loans', icon: Banknote, integrated: true },
  { id: 'N', label: 'N. Performance & Appraisal', icon: TrendingUp, integrated: false },
  { id: 'O', label: 'O. Training & Development', icon: BookOpen, integrated: false },
  { id: 'P', label: 'P. Benefits & Dependents', icon: HeartHandshake, integrated: false },
  { id: 'Q', label: 'Q. Company Assets', icon: Laptop, integrated: false },
  { id: 'R', label: 'R. Lifecycle & History', icon: Clock, integrated: true },
  { id: 'S', label: 'S. Requests & Communication', icon: Inbox, integrated: true },
  { id: 'T', label: 'T. Profile Completeness', icon: CheckCircle2, integrated: true },
];

function formatRef(
  val?: string | { id: string; code: string; name: string } | null,
): string | null {
  if (!val) return null;
  return typeof val === 'string' ? val : val.name;
}

function DetailRow({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-[#E5EAF0] py-2 sm:flex-row sm:items-center sm:justify-between">
      <span className="text-xs font-medium text-[#64748B]">{label}</span>
      <span className="text-sm font-medium text-[#182230]">
        {value && value.trim() ? value : 'Not Provided'}
      </span>
    </div>
  );
}

function NotIntegratedNotice({ sectionName }: { sectionName: string }) {
  return (
    <div className="rounded-[10px] border border-dashed border-[#E5EAF0] bg-zinc-50 p-6 text-center">
      <ShieldCheck className="mx-auto mb-2 h-6 w-6 text-[#64748B]" />
      <p className="text-sm font-medium text-[#182230]">{sectionName}</p>
      <p className="mt-1 text-xs text-[#64748B]">
        Not yet integrated — backend module/API for this section is pending
        future implementation.
      </p>
    </div>
  );
}

export function UnifiedMyProfilePage() {
  const { user } = useAuth();
  const [activeSection, setActiveSection] = useState<SectionId>('A');
  const [profile, setProfile] = useState<EmployeeRecord | null>(null);
  const [documents, setDocuments] = useState<EmployeeDocumentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [docError, setDocError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([
      fetchMyProfile(),
      employeeDocumentsApi.listMine().catch(() => [] as EmployeeDocumentRecord[]),
    ])
      .then(([emp, docs]) => {
        if (!active) return;
        setProfile(emp);
        setDocuments(docs ?? []);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : 'Failed to load your profile',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleOpenDocument = async (
    doc: EmployeeDocumentRecord,
    mode: 'preview' | 'download',
  ) => {
    setDocError(null);
    try {
      const blob = await employeeDocumentsApi.fetchMyBlob(doc.id, mode);
      const url = URL.createObjectURL(blob);
      if (mode === 'preview') {
        window.open(url, '_blank', 'noopener,noreferrer');
      } else {
        const a = document.createElement('a');
        a.href = url;
        a.download = doc.title;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch {
      setDocError('Unable to open document. Please try again.');
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-[#E5EAF0] bg-white p-6 text-sm text-[#64748B]">
        Loading your profile...
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="rounded-xl border border-[#D84B50]/30 bg-[#D84B50]/10 p-6 text-sm text-[#D84B50]">
        {error ?? 'No linked employee record found for your account.'}
      </div>
    );
  }

  const fullName = `${profile.firstName} ${profile.lastName}`.trim();
  const activeMeta = SECTIONS.find((s) => s.id === activeSection)!;
  const employmentStatusBadge = (status?: string | null) => {
    const s = (status || 'ACTIVE').toUpperCase();
    if (s === 'PROBATION') return 'bg-[#DBEAFE] text-[#1E40AF]';
    if (s === 'SUSPENDED') return 'bg-[#FEE2E2] text-[#991B1B]';
    if (s === 'INACTIVE' || s === 'SEPARATED' || s === 'TERMINATED') {
      return 'bg-[#F1F5F9] text-[#334155]';
    }
    return 'bg-[#DCFCE7] text-[#166534]';
  };

  return (
    <div className="space-y-6">
      {/* Profile Header */}
      <div className="rounded-xl border border-[#E5EAF0] bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-zinc-950 text-lg font-bold text-yellow-400">
              {profile.firstName?.[0]}
              {profile.lastName?.[0]}
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[#182230]">{fullName}</h1>
              <p className="text-xs text-[#64748B]">
                {formatRef(profile.designation) ?? 'Designation N/A'} ·{' '}
                {formatRef(profile.department) ?? 'Department N/A'} · ID:{' '}
                <span className="font-mono">{profile.employeeCode}</span>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-[#F1F5F9] px-3 py-1 font-medium text-[#334155]">
              Category: {user?.category}
            </span>
            <span
              className={`rounded-full px-3 py-1 font-medium ${employmentStatusBadge(profile.employmentStatus)}`}
            >
              {profile.employmentStatus ?? 'ACTIVE'}
            </span>
          </div>
        </div>
      </div>

      {/* Mobile Section Selector */}
      <div className="lg:hidden">
        <label htmlFor="profile-section-select" className="sr-only">
          Select Profile Section
        </label>
        <select
          id="profile-section-select"
          value={activeSection}
          onChange={(e) => setActiveSection(e.target.value as SectionId)}
          className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900"
        >
          {SECTIONS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {/* Desktop Split Layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <aside className="hidden lg:col-span-3 lg:block">
          <nav
            aria-label="Profile sections"
            className="space-y-1 rounded-xl border border-zinc-200 bg-white p-2 shadow-sm"
          >
            {SECTIONS.map((s) => {
              const Icon = s.icon;
              const isActive = s.id === activeSection;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setActiveSection(s.id)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                    isActive
                      ? 'bg-zinc-950 text-yellow-400'
                      : 'text-zinc-700 hover:bg-zinc-100'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{s.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        <section className="lg:col-span-9">
          <div className="rounded-xl border border-[#E5EAF0] bg-white p-5 shadow-sm space-y-4">
            <div className="border-b border-[#E5EAF0] pb-3">
              <h2 className="text-lg font-semibold text-[#182230]">
                {activeMeta.label}
              </h2>
            </div>

            {activeSection === 'A' && (
              <div>
                <DetailRow label="Full Legal Name" value={fullName} />
                <DetailRow label="Employee ID" value={profile.employeeCode} />
                <DetailRow
                  label="Date of Birth"
                  value={
                    profile.dateOfBirth
                      ? new Date(profile.dateOfBirth).toLocaleDateString()
                      : null
                  }
                />
                <DetailRow label="Email" value={profile.user?.email ?? null} />
                <DetailRow label="Phone" value={profile.phone} />
                <DetailRow label="Address" value={profile.address} />
              </div>
            )}

            {activeSection === 'B' && (
              <div>
                <DetailRow label="Employee ID" value={profile.employeeCode} />
                <DetailRow
                  label="Department"
                  value={formatRef(profile.department)}
                />
                <DetailRow
                  label="Designation"
                  value={formatRef(profile.designation)}
                />
                <DetailRow
                  label="Employment Status"
                  value={profile.employmentStatus}
                />
                <DetailRow
                  label="Joining Date"
                  value={
                    profile.hireDate
                      ? new Date(profile.hireDate).toLocaleDateString()
                      : null
                  }
                />
              </div>
            )}

            {activeSection === 'C' && (
              <div>
                <DetailRow
                  label="Reporting HR"
                  value={
                    profile.assignedHr
                      ? profile.assignedHr.employee
                        ? `${profile.assignedHr.employee.firstName} ${profile.assignedHr.employee.lastName} (${profile.assignedHr.employee.employeeCode})`
                        : profile.assignedHr.username
                      : 'Not Assigned'
                  }
                />
                <DetailRow
                  label="Department"
                  value={formatRef(profile.department) ?? 'Not Assigned'}
                />
              </div>
            )}

            {activeSection === 'G' && (
              <div className="space-y-3">
                {docError && (
                  <p className="text-xs text-red-600">{docError}</p>
                )}
                {documents.length === 0 ? (
                  <p className="text-xs text-zinc-500">
                    No documents uploaded for your profile.
                  </p>
                ) : (
                  <ul className="divide-y divide-zinc-100">
                    {documents.map((doc) => (
                      <li
                        key={doc.id}
                        className="flex items-center justify-between py-2.5 text-sm"
                      >
                        <div>
                          <div className="font-medium text-zinc-900">
                            {doc.title}
                          </div>
                          <div className="text-xs text-zinc-500">
                            {doc.category} · {Math.round(doc.fileSize / 1024)} KB
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => void handleOpenDocument(doc, 'preview')}
                            className="inline-flex items-center gap-1 rounded border border-zinc-300 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                          >
                            <Eye className="h-3.5 w-3.5" /> Preview
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleOpenDocument(doc, 'download')}
                            className="inline-flex items-center gap-1 rounded border border-zinc-300 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                          >
                            Download
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {['D', 'E', 'F', 'N', 'O', 'P', 'Q'].includes(activeSection) && (
              <NotIntegratedNotice sectionName={activeMeta.label} />
            )}

            {['H', 'I', 'J', 'K', 'L', 'M', 'R', 'S', 'T'].includes(
              activeSection,
            ) && (
              <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-xs text-zinc-600">
                Use the corresponding self-service module in the sidebar to view
                detailed {activeMeta.label.replace(/^[A-T]\.\s*/, '')} records
                under your account.
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
