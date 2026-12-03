import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { EmptyStateCard, ErrorStateCard, TableSkeleton } from '../../components/StateViews';
import type { ClassSection } from '../../types';

interface ClassReportSummary {
  classId: string;
  className: string;
  eligible: number;
  present: number;
  late: number;
  absent: number;
  rate: number;
}

interface BelowThresholdStudent {
  studentId: string;
  studentCode: string;
  studentName: string;
  className: string;
  present: number;
  late: number;
  absent: number;
  eligible: number;
  rate: number;
}

interface AdminReportsResponse {
  threshold: number;
  classes: ClassSection[];
  summaries: ClassReportSummary[];
  belowThreshold: BelowThresholdStudent[];
  totalRecords: number;
}

interface AdminReportsPageProps {
  exportTrigger?: { format: 'CSV' | 'PDF'; seq: number } | null;
}

export function AdminReportsPage({ exportTrigger }: AdminReportsPageProps) {
  const [data, setData] = useState<AdminReportsResponse | null>(null);
  const [classId, setClassId] = useState('All');
  const [range, setRange] = useState('nov-dec');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [exportModal, setExportModal] = useState<{
    format: 'CSV' | 'PDF';
    desc: string;
    meta: string;
  } | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<AdminReportsResponse>(
        `/api/admin/reports?classId=${encodeURIComponent(classId)}&range=${encodeURIComponent(range)}`,
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load attendance reports.');
    } finally {
      setLoading(false);
    }
  }, [classId, range]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleExport = useCallback(
    async (format: 'CSV' | 'PDF') => {
      if (!data) return;
      const scopeLabel =
        classId === 'All'
          ? 'All classes'
          : data.classes.find((c) => c.id === classId)?.name || 'Selected class';
      const rangeLabel =
        range === 'nov-dec'
          ? 'Nov 1 – Dec 2, 2026'
          : range === 'nov'
            ? 'November 2026'
            : 'December 2026';

      if (format === 'CSV') {
        const header = ['Class', 'Eligible Sessions', 'Present', 'Late', 'Absent', 'Attendance Rate'];
        const lines = [
          header.join(','),
          ...data.summaries.map((s) =>
            [`"${s.className}"`, s.eligible, s.present, s.late, s.absent, `${s.rate}%`].join(','),
          ),
        ];
        const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `school-sync-attendance-report-${range}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      } else if (format === 'PDF') {
        window.print();
      }

      try {
        const res = await apiFetch<{ generatedAt: string }>('/api/admin/reports/export', {
          method: 'POST',
          body: JSON.stringify({
            format,
            scopeLabel,
            rangeLabel,
            recordCount: data.totalRecords,
          }),
        });
        setExportModal({
          format,
          desc: `Reconciled ${format} export for ${scopeLabel} (${rangeLabel}) logged in audit history.`,
          meta: `Generated: ${res.generatedAt} · ${data.totalRecords.toLocaleString()} records`,
        });
      } catch {
        setExportModal({
          format,
          desc: `Reconciled ${format} export for ${scopeLabel} (${rangeLabel}) completed.`,
          meta: `${data.totalRecords.toLocaleString()} records`,
        });
      }
    },
    [classId, data, range],
  );

  useEffect(() => {
    if (exportTrigger && exportTrigger.seq > 0 && data) {
      handleExport(exportTrigger.format);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exportTrigger?.seq]);

  if (loading) return <TableSkeleton rows={5} />;
  if (error || !data) {
    return <ErrorStateCard message={error || 'Unable to load reports.'} onRetry={loadReports} />;
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-gutter-md bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg no-print">
        <label className="flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm font-semibold text-light-on-surface-variant">
            Class scope
          </span>
          <select
            value={classId}
            onChange={(e) => setClassId(e.target.value)}
            className="rounded border border-light-outline-variant px-gutter-md py-gutter-xs font-label text-label-sm font-semibold text-light-on-surface"
          >
            <option value="All">All classes</option>
            {data.classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm font-semibold text-light-on-surface-variant">
            Date range
          </span>
          <select
            value={range}
            onChange={(e) => setRange(e.target.value)}
            className="rounded border border-light-outline-variant px-gutter-md py-gutter-xs font-label text-label-sm font-semibold text-light-on-surface"
          >
            <option value="nov-dec">Nov 1 – Dec 2, 2026</option>
            <option value="nov">November 2026</option>
            <option value="dec">December 2026</option>
          </select>
        </label>
      </div>

      {data.summaries.length === 0 ? (
        <EmptyStateCard
          title="No attendance records in selected range"
          description="No submitted sessions exist for this class and date range. Pending rosters are not counted as absences."
        />
      ) : (
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                  Class
                </th>
                <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                  Eligible sessions
                </th>
                <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                  Present
                </th>
                <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                  Late
                </th>
                <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                  Absent
                </th>
                <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant text-right">
                  Attendance rate
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-surface-container">
              {data.summaries.map((s) => (
                <tr key={s.classId} className="hover:bg-light-surface-container-low transition-colors duration-100">
                  <td className="px-gutter-lg py-gutter-md font-body text-body-md font-semibold text-light-on-surface">
                    {s.className}
                  </td>
                  <td className="px-gutter-lg py-gutter-md font-mono text-mono-md tabular-nums">
                    {s.eligible}
                  </td>
                  <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-present tabular-nums">
                    {s.present}
                  </td>
                  <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-late tabular-nums">
                    {s.late}
                  </td>
                  <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-absent tabular-nums">
                    {s.absent}
                  </td>
                  <td className="px-gutter-lg py-gutter-md font-mono text-mono-md font-semibold text-right tabular-nums">
                    {s.rate.toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Students Below School Threshold (FR-REP-04) */}
      <section className="flex flex-col gap-gutter-md">
        <div className="flex items-center gap-gutter-sm">
          <AlertTriangle className="w-5 h-5 text-absent shrink-0" aria-hidden="true" />
          <div>
            <h2 className="font-headline text-headline-md font-semibold text-light-on-surface">
              Students below {data.threshold}% attendance threshold
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Rule: Present and Late sessions ÷ total eligible sessions &lt; {data.threshold}% in selected range.
            </p>
          </div>
        </div>

        {data.belowThreshold.length === 0 ? (
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg font-body text-body-md text-present">
            All students in the selected scope meet or exceed the {data.threshold}% attendance threshold.
          </div>
        ) : (
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                    Student ID
                  </th>
                  <th className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                    Student
                  </th>
                  <th className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                    Class
                  </th>
                  <th className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                    Absences
                  </th>
                  <th className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant text-right">
                    Rate
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-surface-container">
                {data.belowThreshold.map((stu) => (
                  <tr key={stu.studentId}>
                    <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-light-on-surface-variant tabular-nums">
                      {stu.studentCode}
                    </td>
                    <td className="px-gutter-lg py-gutter-md font-body text-body-md font-semibold text-light-on-surface">
                      {stu.studentName}
                    </td>
                    <td className="px-gutter-lg py-gutter-md font-body text-body-md text-light-on-surface-variant">
                      {stu.className}
                    </td>
                    <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-absent tabular-nums">
                      {stu.absent} / {stu.eligible}
                    </td>
                    <td className="px-gutter-lg py-gutter-md font-mono text-mono-md font-semibold text-absent text-right tabular-nums">
                      {stu.rate.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Export Preview Modal */}
      {exportModal && (
        <div
          className="fixed inset-0 z-50 bg-light-inverse-surface/40 flex items-center justify-center p-gutter-lg no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="export-title"
        >
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-md w-full p-gutter-xl flex flex-col gap-gutter-md">
            <header className="flex items-center justify-between">
              <h2 id="export-title" className="font-headline text-headline-md font-semibold text-light-on-surface">
                {exportModal.format} report ready
              </h2>
              <button
                type="button"
                onClick={() => setExportModal(null)}
                aria-label="Close modal"
                className="p-gutter-xs rounded text-light-outline hover:text-light-on-surface"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </header>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {exportModal.desc}
            </p>
            <div className="rounded bg-light-surface-container-low p-gutter-md font-mono text-mono-md text-light-on-surface tabular-nums">
              {exportModal.meta}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setExportModal(null)}
                className="px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg font-semibold"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
