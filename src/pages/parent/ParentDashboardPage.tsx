import { useCallback, useEffect, useState } from 'react';
import { CalendarX2, CheckCircle2, Clock, TrendingUp } from 'lucide-react';
import { apiFetch, formatSchoolDate, formatShortDate } from '../../lib/api';
import { EmptyStateCard, ErrorStateCard, TableSkeleton } from '../../components/StateViews';
import type { AttendanceRecord, AttendanceStatus, NotificationItem } from '../../types';

export interface LinkedStudentSummary {
  id: string;
  name: string;
  studentCode: string;
  className: string;
  shortClass: string;
}

export interface ParentOverviewResponse {
  date: string;
  cutoffTime: string;
  linkedStudents: LinkedStudentSummary[];
  selectedStudent: LinkedStudentSummary | null;
  todayStatus?: {
    status: AttendanceStatus | 'Not yet submitted';
    subtitle: string;
  };
  summary: {
    monthlyRate: number;
    attendedDays: number;
    eligibleDays: number;
    lateArrivals: number;
    absences: number;
  } | null;
  history: AttendanceRecord[];
  notifications: NotificationItem[];
  unreadNotificationsCount: number;
}

interface ParentDashboardPageProps {
  selectedStudentId: string;
  onOverviewLoaded?: (
    linkedStudents: LinkedStudentSummary[],
    resolvedStudentId: string,
    unreadCount: number,
  ) => void;
  onNavigateNotifications: () => void;
}

export function ParentDashboardPage({
  selectedStudentId,
  onOverviewLoaded,
  onNavigateNotifications,
}: ParentDashboardPageProps) {
  const [data, setData] = useState<ParentOverviewResponse | null>(null);
  const [monthFilter, setMonthFilter] = useState<'nov-dec' | 'oct'>('nov-dec');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    // Clear prior child data immediately on switch (FR-PAR-05)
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
      setError(err instanceof Error ? err.message : 'Unable to load child attendance.');
    } finally {
      setLoading(false);
    }
  }, [selectedStudentId, monthFilter, onOverviewLoaded]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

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
        <TableSkeleton rows={4} />
      </div>
    );
  }

  if (error || !data) {
    return <ErrorStateCard message={error || 'Unable to load child dashboard.'} onRetry={loadOverview} />;
  }

  if (data.linkedStudents.length === 0 || !data.selectedStudent || !data.summary || !data.todayStatus) {
    return (
      <EmptyStateCard
        title="No linked students"
        description="Your guardian account is not currently linked to any active student profiles. Please contact the School Sync school office to verify your parent-child link."
      />
    );
  }

  const todayStatus = data.todayStatus.status;
  const todayBadgeClass =
    todayStatus === 'Present'
      ? 'bg-present-container text-on-present-container'
      : todayStatus === 'Absent'
        ? 'bg-absent-container text-on-absent-container'
        : 'bg-late-container text-on-late-container';

  return (
    <>
      {/* Today's Status & Monthly Summary Bento Grid */}
      <section aria-label="Child summary" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-lg items-stretch">
        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-sm">
          <header className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-label text-label-sm font-semibold text-light-on-surface-variant tabular-nums">
              Today · {formatSchoolDate(data.date)}
            </h2>
            {todayStatus === 'Present' ? (
              <CheckCircle2 className="w-5 h-5 text-present" aria-hidden="true" />
            ) : todayStatus === 'Absent' ? (
              <CalendarX2 className="w-5 h-5 text-absent" aria-hidden="true" />
            ) : (
              <Clock className="w-5 h-5 text-late" aria-hidden="true" />
            )}
          </header>
          <div className="flex flex-col gap-gutter-xs">
            <span
              className={`self-start inline-flex items-center px-gutter-md py-gutter-xs rounded-full font-label text-label-lg font-semibold ${todayBadgeClass}`}
            >
              {todayStatus}
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              {data.todayStatus.subtitle}
            </span>
          </div>
        </article>

        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-sm">
          <header className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-label text-label-sm font-semibold text-light-on-surface-variant">
              Monthly rate
            </h2>
            <TrendingUp className="w-5 h-5 text-light-secondary" aria-hidden="true" />
          </header>
          <div className="flex items-baseline gap-gutter-sm">
            <p className="font-headline text-headline-lg font-bold text-light-on-surface tabular-nums">
              {data.summary.monthlyRate.toFixed(1)}%
            </p>
            <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              {data.summary.attendedDays} / {data.summary.eligibleDays} days
            </span>
          </div>
        </article>

        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-sm">
          <header className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-label text-label-sm font-semibold text-light-on-surface-variant">
              Late arrivals
            </h2>
            <Clock className="w-5 h-5 text-late" aria-hidden="true" />
          </header>
          <div className="flex items-baseline gap-gutter-sm">
            <p className="font-headline text-headline-lg font-bold text-light-on-surface tabular-nums">
              {data.summary.lateArrivals}
            </p>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              This period
            </span>
          </div>
        </article>

        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-sm">
          <header className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-label text-label-sm font-semibold text-light-on-surface-variant">
              Absences
            </h2>
            <CalendarX2 className="w-5 h-5 text-absent" aria-hidden="true" />
          </header>
          <div className="flex items-baseline gap-gutter-sm">
            <p className="font-headline text-headline-lg font-bold text-light-on-surface tabular-nums">
              {data.summary.absences}
            </p>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              This period
            </span>
          </div>
        </article>
      </section>

      {/* Date-wise Attendance History & Recent Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-xl items-start">
        <section className="lg:col-span-2 flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-gutter-md">
            <h2 className="font-headline text-headline-md font-semibold text-light-on-surface">
              Date-wise attendance history
            </h2>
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

          {data.history.length === 0 ? (
            <EmptyStateCard
              title="No attendance records in this period"
              description={`No submitted attendance sessions were found for ${data.selectedStudent.name} in the selected period.`}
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
                      Session
                    </th>
                    <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                      Recorded by
                    </th>
                    <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant text-right">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-surface-container">
                  {data.history.slice(0, 8).map((rec) => {
                    const pillClass =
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
                        <td className="px-gutter-lg py-gutter-md font-body text-body-md text-light-on-surface">
                          {rec.sessionName}
                        </td>
                        <td className="px-gutter-lg py-gutter-md font-body text-body-md text-light-on-surface-variant">
                          {rec.recordedByName}
                        </td>
                        <td className="px-gutter-lg py-gutter-md text-right">
                          <span className={`inline-flex items-center px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm font-semibold ${pillClass}`}>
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
        </section>

        <section className="flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-headline text-headline-md font-semibold text-light-on-surface">
              Recent notifications
            </h2>
            <button
              type="button"
              onClick={onNavigateNotifications}
              className="font-label text-label-sm font-semibold text-light-primary hover:underline"
            >
              View all
            </button>
          </div>

          {data.notifications.length === 0 ? (
            <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg">
              <p className="font-body text-body-md text-light-on-surface-variant">
                No absence or attendance update alerts at this time.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-gutter-sm">
              {data.notifications.slice(0, 3).map((notif) => (
                <article
                  key={notif.id}
                  className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-sm"
                >
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <span
                      className={`inline-flex items-center px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm font-semibold ${
                        notif.type === 'ABSENCE_ALERT'
                          ? 'bg-absent-container text-on-absent-container'
                          : 'bg-late-container text-on-late-container'
                      }`}
                    >
                      {notif.title}
                    </span>
                    <span className="font-mono text-mono-md text-light-on-surface-variant tabular-nums">
                      {formatShortDate(notif.date)}
                    </span>
                  </div>
                  <p className="font-body text-body-md text-light-on-surface text-pretty">
                    {notif.message}
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    {notif.guidance}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
