import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { apiFetch, formatSchoolDate } from '../../lib/api';
import { EmptyStateCard, ErrorStateCard, TableSkeleton, ToastBanner } from '../../components/StateViews';
import type { AttendanceRecord, AttendanceStatus, ClassSection } from '../../types';

interface TeacherHistoryPageProps {
  initialClassFilter?: string;
}

export function TeacherHistoryPage({ initialClassFilter = 'All' }: TeacherHistoryPageProps) {
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [classes, setClasses] = useState<ClassSection[]>([]);
  const [classFilter, setClassFilter] = useState(initialClassFilter);
  const [dateFilter, setDateFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; variant: 'success' | 'error' } | null>(null);

  const [activeRecord, setActiveRecord] = useState<AttendanceRecord | null>(null);
  const [newStatus, setNewStatus] = useState<AttendanceStatus>('Present');
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setClassFilter(initialClassFilter);
  }, [initialClassFilter]);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (classFilter) params.set('classId', classFilter);
      if (dateFilter) params.set('date', dateFilter);
      const res = await apiFetch<{ records: AttendanceRecord[]; classes: ClassSection[] }>(
        `/api/teacher/history?${params.toString()}`,
      );
      setRecords(res.records);
      setClasses(res.classes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load attendance history.');
    } finally {
      setLoading(false);
    }
  }, [classFilter, dateFilter]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  function openCorrection(rec: AttendanceRecord) {
    setActiveRecord(rec);
    setNewStatus(rec.status);
    setReason('');
    setFormError(null);
  }

  async function handleSaveCorrection(e: FormEvent) {
    e.preventDefault();
    if (!activeRecord) return;
    if (reason.trim().length < 3) {
      setFormError('Please enter a clear reason for this correction (at least 3 characters).');
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const res = await apiFetch<{ record: AttendanceRecord }>(
        `/api/teacher/attendance/${activeRecord.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: newStatus, reason: reason.trim() }),
        },
      );
      setRecords((prev) => prev.map((r) => (r.id === res.record.id ? res.record : r)));
      setToast({
        message: `Updated ${res.record.studentName} to ${newStatus} (${reason.trim()}). Audit event recorded.`,
        variant: 'success',
      });
      setActiveRecord(null);
      setReason('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save correction.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      {toast && (
        <ToastBanner message={toast.message} variant={toast.variant} onDismiss={() => setToast(null)} />
      )}

      {/* Filter Bar */}
      <section className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <select
            aria-label="Filter by assigned class"
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface"
          >
            <option value="All">All assigned classes</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <input
            type="date"
            aria-label="Filter by session date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-mono text-mono-md text-light-on-surface tabular-nums"
          />

          {(classFilter !== 'All' || dateFilter) && (
            <button
              type="button"
              onClick={() => {
                setClassFilter('All');
                setDateFilter('');
              }}
              className="px-gutter-md py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-sm font-semibold text-light-on-surface hover:bg-light-surface-container-low"
            >
              Reset filters
            </button>
          )}
        </div>

        <span className="font-mono text-mono-md text-light-on-surface-variant tabular-nums">
          {records.length} record{records.length === 1 ? '' : 's'}
        </span>
      </section>

      {loading ? (
        <TableSkeleton rows={5} />
      ) : error ? (
        <ErrorStateCard message={error} onRetry={loadHistory} />
      ) : records.length === 0 ? (
        <EmptyStateCard
          title="No submitted records found"
          description="No submitted attendance records match the selected class and date filters."
        />
      ) : (
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                  Date
                </th>
                <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                  Student
                </th>
                <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                  Class
                </th>
                <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                  Status
                </th>
                <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant text-right">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-surface-container">
              {records.map((rec) => {
                const badgeClass =
                  rec.status === 'Present'
                    ? 'bg-present-container text-on-present-container'
                    : rec.status === 'Late'
                      ? 'bg-late-container text-on-late-container'
                      : 'bg-absent-container text-on-absent-container';
                return (
                  <tr key={rec.id} className="hover:bg-light-surface-container-low transition-colors duration-100">
                    <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-light-on-surface tabular-nums whitespace-nowrap">
                      {formatSchoolDate(rec.date)}
                    </td>
                    <td className="px-gutter-lg py-gutter-md font-body text-body-md font-semibold text-light-on-surface">
                      {rec.studentName}
                      <span className="ml-gutter-sm font-mono text-body-sm font-normal text-light-on-surface-variant tabular-nums">
                        {rec.studentCode}
                      </span>
                    </td>
                    <td className="px-gutter-lg py-gutter-md font-body text-body-md text-light-on-surface-variant">
                      {rec.className}
                    </td>
                    <td className="px-gutter-lg py-gutter-md">
                      <div className="flex items-center gap-gutter-sm">
                        <span className={`inline-flex items-center px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm font-semibold ${badgeClass}`}>
                          {rec.status}
                        </span>
                        {rec.correctionCount > 0 && (
                          <span className="font-mono text-body-sm text-light-on-surface-variant">
                            Corrected
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-gutter-lg py-gutter-md text-right">
                      <button
                        type="button"
                        onClick={() => openCorrection(rec)}
                        className="font-label text-label-sm font-semibold text-light-primary hover:underline"
                      >
                        Correct status
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Correction Modal */}
      {activeRecord && (
        <div
          className="fixed inset-0 z-50 bg-light-inverse-surface/40 flex items-center justify-center p-gutter-lg"
          role="dialog"
          aria-modal="true"
          aria-labelledby="corr-title"
        >
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-md w-full p-gutter-xl flex flex-col gap-gutter-md">
            <header className="flex items-center justify-between">
              <h2 id="corr-title" className="font-headline text-headline-md font-semibold text-light-on-surface">
                Correct attendance
              </h2>
              <button
                type="button"
                onClick={() => setActiveRecord(null)}
                aria-label="Close modal"
                className="p-gutter-xs rounded text-light-outline hover:text-light-on-surface"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </header>

            <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
              Student: {activeRecord.studentName} · {formatSchoolDate(activeRecord.date)}
            </p>

            {formError && (
              <div role="alert" className="rounded bg-absent-container text-on-absent-container px-gutter-md py-gutter-sm font-body text-body-sm">
                {formError}
              </div>
            )}

            <form className="flex flex-col gap-gutter-md" onSubmit={handleSaveCorrection}>
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm font-semibold text-light-on-surface">
                  New status
                </span>
                <select
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as AttendanceStatus)}
                  className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface"
                >
                  <option value="Present">Present</option>
                  <option value="Late">Late</option>
                  <option value="Absent">Absent</option>
                </select>
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm font-semibold text-light-on-surface">
                  Reason for correction (required)
                </span>
                <input
                  type="text"
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g., Late arrival note from front office"
                  className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface"
                />
              </label>

              <div className="flex justify-end gap-gutter-sm pt-gutter-sm">
                <button
                  type="button"
                  onClick={() => setActiveRecord(null)}
                  className="px-gutter-lg py-gutter-sm rounded border border-light-outline-variant font-label text-label-lg font-semibold text-light-on-surface hover:bg-light-surface-container-low"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg font-semibold hover:bg-light-primary-container disabled:opacity-60"
                >
                  {saving ? 'Saving…' : 'Save correction'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
