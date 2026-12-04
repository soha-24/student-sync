import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api';
import { EmptyStateCard, ErrorStateCard } from '../../components/StateViews';

export interface TeacherClassCard {
  classId: string;
  className: string;
  subject: string;
  scheduleTime: string;
  studentCount: number;
  submitted: boolean;
  submittedAt: string | null;
  counts: {
    present: number;
    late: number;
    absent: number;
  };
}

interface TeacherDashboardPageProps {
  onSelectRoster: (classId: string) => void;
  onOpenHistory: (classId: string) => void;
  onClassesLoaded?: (classes: TeacherClassCard[]) => void;
}

export function TeacherDashboardPage({
  onSelectRoster,
  onOpenHistory,
  onClassesLoaded,
}: TeacherDashboardPageProps) {
  const [classes, setClasses] = useState<TeacherClassCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadClasses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ classes: TeacherClassCard[] }>('/api/teacher/classes');
      setClasses(res.classes);
      onClassesLoaded?.(res.classes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load assigned classes.');
    } finally {
      setLoading(false);
    }
  }, [onClassesLoaded]);

  useEffect(() => {
    loadClasses();
  }, [loadClasses]);

  if (loading) {
    return (
      <section className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-44 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg animate-pulse"
          />
        ))}
      </section>
    );
  }

  if (error) {
    return <ErrorStateCard message={error} onRetry={loadClasses} />;
  }

  if (classes.length === 0) {
    return (
      <EmptyStateCard
        title="No assigned classes"
        description="No active classes are currently assigned to your account. Contact the school administrator to configure your class roster."
      />
    );
  }

  return (
    <section className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch">
      {classes.map((cls) => (
        <article
          key={cls.classId}
          className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-lg"
        >
          <header className="flex items-start justify-between gap-gutter-sm">
            <div>
              <h2 className="font-title text-title-md font-semibold text-light-on-surface">
                {cls.className}
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                {cls.subject} · {cls.studentCount} students
              </p>
            </div>
            {cls.submitted ? (
              <span className="inline-flex items-center px-gutter-sm py-gutter-xs rounded-full bg-present-container text-on-present-container font-label text-label-sm font-semibold shrink-0">
                Submitted
              </span>
            ) : (
              <span className="inline-flex items-center px-gutter-sm py-gutter-xs rounded-full bg-late-container text-on-late-container font-label text-label-sm font-semibold shrink-0">
                Pending
              </span>
            )}
          </header>

          {cls.submitted ? (
            <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
              Submitted at {cls.submittedAt || '08:48 AM'} · {cls.counts.present} Present,{' '}
              {cls.counts.late} Late
              {cls.counts.absent > 0 ? `, ${cls.counts.absent} Absent` : ''}
            </p>
          ) : (
            <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
              Session starts at {cls.scheduleTime}. Roster ready to mark.
            </p>
          )}

          <footer className="pt-gutter-sm border-t border-light-surface-container flex items-center justify-end gap-gutter-sm">
            {cls.submitted ? (
              <button
                type="button"
                onClick={() => onOpenHistory(cls.classId)}
                className="px-gutter-md py-gutter-xs rounded border border-light-outline-variant font-label text-label-sm font-semibold text-light-on-surface hover:bg-light-surface-container-low transition-colors duration-100"
              >
                View &amp; correct
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onSelectRoster(cls.classId)}
                className="px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-sm font-semibold hover:bg-light-primary-container transition-colors duration-100"
              >
                Mark attendance
              </button>
            )}
          </footer>
        </article>
      ))}
    </section>
  );
}
