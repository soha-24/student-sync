import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api';
import { EmptyStateCard, ErrorStateCard, TableSkeleton } from '../../components/StateViews';
import type { ClassSection } from '../../types';

interface TeacherReportRow {
  studentId: string;
  studentCode: string;
  studentName: string;
  present: number;
  late: number;
  absent: number;
  total: number;
  termRate: number;
}

interface TeacherReportsResponse {
  classes: ClassSection[];
  selectedClassId: string;
  rows: TeacherReportRow[];
  threshold: number;
}

interface TeacherReportsPageProps {
  selectedClassId: string;
  onClassesLoaded?: (classes: ClassSection[], resolvedClassId: string) => void;
}

export function TeacherReportsPage({
  selectedClassId,
  onClassesLoaded,
}: TeacherReportsPageProps) {
  const [data, setData] = useState<TeacherReportsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = selectedClassId ? `?classId=${encodeURIComponent(selectedClassId)}` : '';
      const res = await apiFetch<TeacherReportsResponse>(`/api/teacher/reports${qs}`);
      setData(res);
      onClassesLoaded?.(res.classes, res.selectedClassId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load class report.');
    } finally {
      setLoading(false);
    }
  }, [selectedClassId, onClassesLoaded]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  if (loading) return <TableSkeleton rows={5} />;
  if (error || !data) {
    return <ErrorStateCard message={error || 'Unable to load class report.'} onRetry={loadReports} />;
  }

  if (data.classes.length === 0) {
    return (
      <EmptyStateCard
        title="No assigned classes"
        description="Assigned class reports will appear here once an administrator assigns classes to your account."
      />
    );
  }

  if (data.rows.length === 0) {
    return (
      <EmptyStateCard
        title="No students in class"
        description="There are no active students enrolled in this assigned class."
      />
    );
  }

  return (
    <div className="flex flex-col gap-gutter-md">
      <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
            <tr>
              <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                Student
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
                Term rate
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-surface-container">
            {data.rows.map((row) => (
              <tr key={row.studentId} className="hover:bg-light-surface-container-low transition-colors duration-100">
                <td className="px-gutter-lg py-gutter-md font-body text-body-md font-semibold text-light-on-surface">
                  {row.studentName}
                  <span className="ml-gutter-sm font-mono text-body-sm font-normal text-light-on-surface-variant tabular-nums">
                    {row.studentCode}
                  </span>
                </td>
                <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-present tabular-nums">
                  {row.present}
                </td>
                <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-late tabular-nums">
                  {row.late}
                </td>
                <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-absent tabular-nums">
                  {row.absent}
                </td>
                <td
                  className={`px-gutter-lg py-gutter-md font-mono text-mono-md font-semibold text-right tabular-nums ${
                    row.termRate < data.threshold ? 'text-absent' : 'text-light-on-surface'
                  }`}
                >
                  {row.termRate.toFixed(1)}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
        Term attendance rate includes Present and Late sessions over eligible recorded sessions. Students below {data.threshold}% are highlighted.
      </p>
    </div>
  );
}
