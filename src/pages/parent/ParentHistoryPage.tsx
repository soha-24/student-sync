import { useCallback, useEffect, useState } from 'react';
import { apiFetch, formatSchoolDate } from '../../lib/api';
import { EmptyStateCard, ErrorStateCard, TableSkeleton } from '../../components/StateViews';
import type { LinkedStudentSummary, ParentOverviewResponse } from './ParentDashboardPage';

interface ParentHistoryPageProps {
  selectedStudentId: string;
  statusFilter: string;
  onOverviewLoaded?: (
    linkedStudents: LinkedStudentSummary[],
    resolvedStudentId: string,
    unreadCount: number,
  ) => void;
}

export function ParentHistoryPage({
  selectedStudentId,
  statusFilter,
  onOverviewLoaded,
}: ParentHistoryPageProps) {
  const [data, setData] = useState<ParentOverviewResponse | null>(null);
  const [monthFilter, setMonthFilter] = useState<'nov-dec' | 'oct'>('nov-dec');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    setData(null);
    try {
      const params = new URLSearchParams();
      if (selectedStudentId) params.set('studentId', selectedStudentId);
      params.set('month', monthFilter);
      const res = await apiFetch<ParentOverviewResponse>(`/api/parent/overview?${params.toString()}`);
      setData(res);
      onOverviewLoaded?.(
        res.linkedStudents,
        res.selectedStudent?.id || '',
        res.unreadNotificationsCount,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load attendance history.');
    } finally {
      setLoading(false);
    }
  }, [selectedStudentId, monthFilter, onOverviewLoaded]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  if (loading) return <TableSkeleton rows={5} />;
  if (error || !data) {
    return <ErrorStateCard message={error || 'Unable to load attendance history.'} onRetry={loadHistory} />;
  }

  if (data.linkedStudents.length === 0 || !data.selectedStudent) {
    return (
      <EmptyStateCard
        title="No linked students"
        description="Contact the school office to link a student profile to your guardian account."
      />
    );
  }

  const rows = data.history.filter((rec) => !statusFilter || rec.status === statusFilter);
  const shortClass = data.selectedStudent.shortClass;

  return (
    <div className="flex flex-col gap-gutter-md">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <span className="font-mono text-mono-md text-light-on-surface-variant tabular-nums">
          {rows.length} session{rows.length === 1 ? '' : 's'} for {data.selectedStudent.name}
        </span>
        <select
          aria-label="Filter month"
          value={monthFilter}
          onChange={(e) => setMonthFilter(e.target.value as 'nov-dec' | 'oct')}
          className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-xs font-label text-label-sm text-light-on-surface"
        >
          <option value="nov-dec">Nov – Dec 2026</option>
          <option value="oct">October 2026</option>
        </select>
      </div>

      {rows.length === 0 ? (
        <EmptyStateCard
          title="No matching attendance entries"
          description="No recorded attendance sessions match the selected child, month, and status filter."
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
                  Session
                </th>
                <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant text-right">
                  Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-surface-container">
              {rows.map((rec) => {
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
                    </td>
                    <td className="px-gutter-lg py-gutter-md font-body text-body-md text-light-on-surface-variant">
                      {rec.sessionName} ({shortClass})
                    </td>
                    <td className="px-gutter-lg py-gutter-md text-right">
                      <span className={`inline-flex items-center px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm font-semibold ${badgeClass}`}>
                        {rec.status}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
