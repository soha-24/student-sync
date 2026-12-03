import { useCallback, useEffect, useState } from 'react';
import {
  CheckSquare,
  Clock,
  Download,
  Link2Off,
  Search,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, formatSchoolDate } from '../../lib/api';
import { ErrorStateCard, TableSkeleton } from '../../components/StateViews';
import type { AttendanceRecord, AttendanceSession, ClassSection, StudentRecord } from '../../types';

interface AdminDashboardData {
  date: string;
  cutoffTime: string;
  kpis: {
    coveragePct: number;
    submittedClasses: number;
    totalClasses: number;
    activeStudents: number;
    presentToday: number;
    pendingRosters: number;
    unlinkedGuardians: number;
  };
  classStatuses: Array<{
    classId: string;
    className: string;
    sessionType: string;
    teacherName: string;
    submitted: boolean;
    presentCount: number;
    totalCount: number;
    submittedAt: string;
    cutoffTime: string;
  }>;
}

interface RosterInspectData {
  classSection: ClassSection;
  date: string;
  session: AttendanceSession | null;
  roster: StudentRecord[];
  records: AttendanceRecord[];
}

interface AdminDashboardPageProps {
  onNavigate: (route: string) => void;
  onOpenAdminRoster?: (classId: string) => void;
}

export function AdminDashboardPage({ onNavigate, onOpenAdminRoster }: AdminDashboardPageProps) {
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const [inspectData, setInspectData] = useState<RosterInspectData | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<AdminDashboardData>('/api/admin/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load school overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  async function inspectClass(classId: string) {
    setInspectLoading(true);
    try {
      const res = await apiFetch<RosterInspectData>(`/api/admin/class-roster/${classId}`);
      setInspectData(res);
    } catch {
      // ignore
    } finally {
      setInspectLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="flex flex-col gap-gutter-xl">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-lg">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-28 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg animate-pulse"
            />
          ))}
        </div>
        <TableSkeleton rows={5} />
      </div>
    );
  }

  if (error || !data) {
    return <ErrorStateCard message={error || 'Unable to load dashboard.'} onRetry={loadDashboard} />;
  }

  const filtered = data.classStatuses.filter((row) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      row.className.toLowerCase().includes(q) ||
      row.teacherName.toLowerCase().includes(q) ||
      (row.submitted ? 'submitted' : 'not yet submitted').includes(q)
    );
  });

  return (
    <>
      {/* Modular Bento KPI Strip */}
      <section
        aria-label="Key school metrics"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-lg items-stretch"
      >
        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-sm">
          <header className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-label text-label-sm font-semibold text-light-on-surface-variant">
              Today&apos;s coverage
            </h2>
            <CheckSquare className="w-5 h-5 text-light-secondary" aria-hidden="true" />
          </header>
          <div className="flex items-baseline gap-gutter-sm">
            <p className="font-headline text-headline-lg font-bold text-light-on-surface tabular-nums">
              {data.kpis.coveragePct}%
            </p>
            <span className="font-body text-body-sm text-present tabular-nums">
              {data.kpis.submittedClasses} / {data.kpis.totalClasses} classes
            </span>
          </div>
        </article>

        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-sm">
          <header className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-label text-label-sm font-semibold text-light-on-surface-variant">
              Active students
            </h2>
            <Users className="w-5 h-5 text-light-primary" aria-hidden="true" />
          </header>
          <div className="flex items-baseline gap-gutter-sm">
            <p className="font-headline text-headline-lg font-bold text-light-on-surface tabular-nums">
              {data.kpis.activeStudents}
            </p>
            <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              {data.kpis.presentToday} present today
            </span>
          </div>
        </article>

        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-sm">
          <header className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-label text-label-sm font-semibold text-light-on-surface-variant">
              Pending rosters
            </h2>
            <Clock className="w-5 h-5 text-late" aria-hidden="true" />
          </header>
          <div className="flex items-baseline gap-gutter-sm">
            <p className="font-headline text-headline-lg font-bold text-light-on-surface tabular-nums">
              {data.kpis.pendingRosters}
            </p>
            <span className="font-body text-body-sm text-late">
              Cutoff {data.cutoffTime}
            </span>
          </div>
        </article>

        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-sm">
          <header className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-label text-label-sm font-semibold text-light-on-surface-variant">
              Unlinked guardians
            </h2>
            <Link2Off className="w-5 h-5 text-absent" aria-hidden="true" />
          </header>
          <div className="flex items-baseline gap-gutter-sm">
            <p className="font-headline text-headline-lg font-bold text-light-on-surface tabular-nums">
              {data.kpis.unlinkedGuardians}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('parents')}
              className="font-body text-body-sm text-light-primary hover:underline text-left"
            >
              Students need parent link
            </button>
          </div>
        </article>
      </section>

      {/* Primary Action Table: Class Submission Status */}
      <section className="flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div>
            <h2 className="font-headline text-headline-md font-semibold text-light-on-surface">
              Today&apos;s class submission status
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Monitor assigned teacher submissions and follow up on pending rosters.
            </p>
          </div>
          <div className="relative flex items-center w-full sm:w-64">
            <Search
              aria-hidden="true"
              className="w-[18px] h-[18px] text-light-outline absolute left-gutter-md pointer-events-none"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Filter classes or teachers"
              placeholder="Search class or teacher"
              className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest pl-10 pr-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none"
            />
          </div>
        </div>

        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                  Class &amp; Section
                </th>
                <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                  Assigned teacher
                </th>
                <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                  Submission
                </th>
                <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                  Present / Total
                </th>
                <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                  Submitted at
                </th>
                <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant text-right">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-surface-container">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-gutter-lg py-gutter-xl text-center font-body text-body-md text-light-on-surface-variant">
                    No classes match &ldquo;{search}&rdquo;.
                  </td>
                </tr>
              ) : (
                filtered.map((row) => (
                  <tr
                    key={row.classId}
                    className="hover:bg-light-surface-container-low transition-colors duration-100"
                  >
                    <td className="px-gutter-lg py-gutter-md font-body text-body-md font-semibold text-light-on-surface">
                      {row.className}
                    </td>
                    <td className="px-gutter-lg py-gutter-md font-body text-body-md text-light-on-surface-variant">
                      {row.teacherName}
                    </td>
                    <td className="px-gutter-lg py-gutter-md">
                      {row.submitted ? (
                        <span className="inline-flex items-center px-gutter-sm py-gutter-xs rounded-full bg-present-container text-on-present-container font-label text-label-sm font-semibold whitespace-nowrap">
                          Submitted
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-gutter-sm py-gutter-xs rounded-full bg-late-container text-on-late-container font-label text-label-sm font-semibold whitespace-nowrap">
                          Not yet submitted
                        </span>
                      )}
                    </td>
                    <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-light-on-surface tabular-nums">
                      {row.submitted ? `${row.presentCount} / ${row.totalCount}` : `— / ${row.totalCount}`}
                    </td>
                    <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-light-on-surface-variant tabular-nums">
                      {row.submittedAt}
                    </td>
                    <td className="px-gutter-lg py-gutter-md text-right">
                      {row.submitted ? (
                        <button
                          type="button"
                          onClick={() => inspectClass(row.classId)}
                          className="font-label text-label-sm font-semibold text-light-primary hover:underline"
                        >
                          Review
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            if (onOpenAdminRoster) onOpenAdminRoster(row.classId);
                            else inspectClass(row.classId);
                          }}
                          className="font-label text-label-sm font-semibold text-light-primary hover:underline"
                        >
                          Open roster
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Class Roster Review Modal */}
      {(inspectLoading || inspectData) && (
        <div
          className="fixed inset-0 z-50 bg-light-inverse-surface/40 flex items-center justify-center p-gutter-lg"
          role="dialog"
          aria-modal="true"
          aria-labelledby="inspect-roster-title"
        >
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-2xl w-full p-gutter-xl flex flex-col gap-gutter-lg max-h-[85vh] overflow-y-auto">
            <header className="flex items-center justify-between gap-gutter-sm">
              <div>
                <h2 id="inspect-roster-title" className="font-headline text-headline-md font-semibold text-light-on-surface">
                  {inspectData ? inspectData.classSection.name : 'Loading roster…'}
                </h2>
                {inspectData && (
                  <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                    {formatSchoolDate(inspectData.date)} · {inspectData.classSection.sessionType} ·{' '}
                    {inspectData.session ? `Submitted at ${inspectData.session.submittedAt}` : 'Not yet submitted'}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setInspectData(null)}
                aria-label="Close modal"
                className="p-gutter-xs rounded text-light-outline hover:text-light-on-surface"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </header>

            {inspectLoading || !inspectData ? (
              <TableSkeleton rows={4} />
            ) : (
              <div className="border border-light-outline-variant rounded-md overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <tr>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm font-semibold text-light-on-surface-variant">
                        Student ID
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm font-semibold text-light-on-surface-variant">
                        Student
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm font-semibold text-light-on-surface-variant text-right">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-surface-container">
                    {inspectData.roster.map((stu) => {
                      const rec = inspectData.records.find((r) => r.studentId === stu.id);
                      const status = rec?.status || 'Pending';
                      const pillClass =
                        status === 'Present'
                          ? 'bg-present-container text-on-present-container'
                          : status === 'Late'
                            ? 'bg-late-container text-on-late-container'
                            : status === 'Absent'
                              ? 'bg-absent-container text-on-absent-container'
                              : 'bg-light-surface-container text-light-on-surface-variant';
                      return (
                        <tr key={stu.id}>
                          <td className="px-gutter-md py-gutter-sm font-mono text-mono-md text-light-on-surface-variant tabular-nums">
                            {stu.studentCode}
                          </td>
                          <td className="px-gutter-md py-gutter-sm font-body text-body-md font-semibold text-light-on-surface">
                            {stu.name}
                          </td>
                          <td className="px-gutter-md py-gutter-sm text-right">
                            <span className={`inline-flex items-center px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm font-semibold ${pillClass}`}>
                              {status}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => {
                  setInspectData(null);
                  onNavigate('reports');
                }}
                className="inline-flex items-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded border border-light-outline-variant font-label text-label-sm font-semibold text-light-on-surface hover:bg-light-surface-container-low"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>View reports</span>
              </button>
              <button
                type="button"
                onClick={() => setInspectData(null)}
                className="px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-sm font-semibold hover:bg-light-primary-container"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
