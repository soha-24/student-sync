import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { apiFetch, formatSchoolDate } from '../../lib/api';
import { EmptyStateCard, ErrorStateCard, TableSkeleton, ToastBanner } from '../../components/StateViews';
import type { AttendanceSession, AttendanceStatus, ClassSection } from '../../types';
import type { TeacherClassCard } from './TeacherDashboardPage';

interface RosterStudentItem {
  studentId: string;
  studentCode: string;
  name: string;
  termRate: number;
  status: AttendanceStatus | null;
  recordId: string | null;
}

interface RosterApiResponse {
  classSection: ClassSection;
  date: string;
  calendarError: string | null;
  submitted: boolean;
  session: AttendanceSession | null;
  roster: RosterStudentItem[];
}

interface TeacherRosterPageProps {
  selectedClassId: string;
  selectedDate: string;
  onClassesLoaded?: (classes: TeacherClassCard[], resolvedClassId: string) => void;
  onGoToHistory: (classId: string) => void;
}

export function TeacherRosterPage({
  selectedClassId,
  selectedDate,
  onClassesLoaded,
  onGoToHistory,
}: TeacherRosterPageProps) {
  const [resolvedClassId, setResolvedClassId] = useState(selectedClassId);
  const [data, setData] = useState<RosterApiResponse | null>(null);
  const [marks, setMarks] = useState<Record<string, AttendanceStatus>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [reviewOpen, setReviewOpen] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [missingIds, setMissingIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [justSubmittedInfo, setJustSubmittedInfo] = useState<{
    className: string;
    date: string;
    savedCount: number;
    idempotent?: boolean;
  } | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => crypto.randomUUID());

  const loadRoster = useCallback(async () => {
    setLoading(true);
    setError(null);
    setSubmitError(null);
    setMissingIds([]);
    setJustSubmittedInfo(null);
    try {
      let targetClassId = selectedClassId;
      if (!targetClassId) {
        const clsRes = await apiFetch<{ classes: TeacherClassCard[] }>('/api/teacher/classes');
        const firstPending = clsRes.classes.find((c) => !c.submitted) || clsRes.classes[0];
        targetClassId = firstPending?.classId || '';
        onClassesLoaded?.(clsRes.classes, targetClassId);
      }

      if (!targetClassId) {
        setResolvedClassId('');
        setData(null);
        setLoading(false);
        return;
      }

      setResolvedClassId(targetClassId);
      const res = await apiFetch<RosterApiResponse>(
        `/api/teacher/roster?classId=${encodeURIComponent(targetClassId)}&date=${encodeURIComponent(selectedDate)}`,
      );
      setData(res);

      const nextMarks: Record<string, AttendanceStatus> = {};
      for (const stu of res.roster) {
        if (stu.status) {
          nextMarks[stu.studentId] = stu.status;
        }
      }
      setMarks(nextMarks);
      setIdempotencyKey(crypto.randomUUID());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load class roster.');
    } finally {
      setLoading(false);
    }
  }, [selectedClassId, selectedDate, onClassesLoaded]);

  useEffect(() => {
    loadRoster();
  }, [loadRoster]);

  function setStudentStatus(studentId: string, status: AttendanceStatus) {
    if (data?.submitted || data?.calendarError) return;
    setMarks((prev) => ({ ...prev, [studentId]: status }));
    setMissingIds((prev) => prev.filter((id) => id !== studentId));
    setSubmitError(null);
    setIdempotencyKey(crypto.randomUUID());
  }

  function handleMarkAllPresent() {
    if (!data || data.submitted || data.calendarError) return;
    const next: Record<string, AttendanceStatus> = {};
    for (const stu of data.roster) {
      next[stu.studentId] = 'Present';
    }
    setMarks(next);
    setMissingIds([]);
    setSubmitError(null);
    setIdempotencyKey(crypto.randomUUID());
  }

  function handleOpenReview() {
    if (!data) return;
    setSubmitError(null);
    const unmarked = data.roster.filter((s) => !marks[s.studentId]).map((s) => s.studentId);
    if (unmarked.length > 0) {
      setMissingIds(unmarked);
      const names = data.roster
        .filter((s) => unmarked.includes(s.studentId))
        .map((s) => s.name)
        .join(', ');
      setSubmitError(`Mark Present, Late, or Absent for all students before submitting (${names}).`);
      return;
    }
    setReviewOpen(true);
  }

  async function handleConfirmSubmit() {
    if (!data || !resolvedClassId || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const entries = data.roster.map((stu) => ({
        studentId: stu.studentId,
        status: marks[stu.studentId],
      }));
      const res = await apiFetch<{
        session: AttendanceSession;
        savedCount: number;
        idempotent?: boolean;
      }>('/api/teacher/attendance', {
        method: 'POST',
        body: JSON.stringify({
          classId: resolvedClassId,
          date: selectedDate,
          idempotencyKey,
          entries,
        }),
      });
      setReviewOpen(false);
      setJustSubmittedInfo({
        className: data.classSection.name,
        date: selectedDate,
        savedCount: res.savedCount,
        idempotent: res.idempotent,
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              submitted: true,
              session: res.session,
            }
          : prev,
      );
    } catch (err) {
      setReviewOpen(false);
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Save status could not be confirmed. Your marks are preserved—retry safely.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex flex-col gap-gutter-xl">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-24 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg animate-pulse"
            />
          ))}
        </div>
        <TableSkeleton rows={6} />
      </div>
    );
  }

  if (error) {
    return <ErrorStateCard message={error} onRetry={loadRoster} />;
  }

  if (!data) {
    return (
      <EmptyStateCard
        title="No class assigned"
        description="You do not have an assigned class roster available. Contact the school administrator."
      />
    );
  }

  const totalCount = data.roster.length;
  const presentCount = data.roster.filter((s) => marks[s.studentId] === 'Present').length;
  const lateCount = data.roster.filter((s) => marks[s.studentId] === 'Late').length;
  const absentCount = data.roster.filter((s) => marks[s.studentId] === 'Absent').length;
  const readOnly = Boolean(data.submitted || data.calendarError);

  return (
    <>
      {/* Live Roster Summary Strip */}
      <section aria-label="Roster counts" className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md items-stretch">
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm font-semibold text-light-on-surface-variant">
            Roster size
          </span>
          <span className="font-headline text-headline-md font-semibold text-light-on-surface tabular-nums">
            {totalCount} students
          </span>
        </article>
        <article className="bg-present-container rounded-md p-gutter-lg flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm font-semibold text-on-present-container">
            Present
          </span>
          <span className="font-headline text-headline-md font-semibold text-on-present-container tabular-nums">
            {presentCount}
          </span>
        </article>
        <article className="bg-late-container rounded-md p-gutter-lg flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm font-semibold text-on-late-container">
            Late
          </span>
          <span className="font-headline text-headline-md font-semibold text-on-late-container tabular-nums">
            {lateCount}
          </span>
        </article>
        <article className="bg-absent-container rounded-md p-gutter-lg flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm font-semibold text-on-absent-container">
            Absent
          </span>
          <span className="font-headline text-headline-md font-semibold text-on-absent-container tabular-nums">
            {absentCount}
          </span>
        </article>
      </section>

      {/* Calendar Policy Error */}
      {data.calendarError && (
        <ToastBanner message={data.calendarError} variant="warning" />
      )}

      {/* Submission Confirmation / Already Submitted Banner */}
      {(justSubmittedInfo || data.submitted) && !data.calendarError && (
        <div className="rounded-md bg-present-container text-on-present-container p-gutter-lg flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-sm">
            <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-label text-label-lg font-semibold">
                Attendance submitted for {data.classSection.name}
              </p>
              <p className="font-body text-body-sm tabular-nums">
                {formatSchoolDate(selectedDate)} · {justSubmittedInfo?.savedCount ?? totalCount} student records saved
                {data.session?.submittedAt ? ` at ${data.session.submittedAt}` : ''}. Linked parents can now view today&apos;s status.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-gutter-md">
            <button
              type="button"
              onClick={() => onGoToHistory(data.classSection.id)}
              className="px-gutter-md py-gutter-xs rounded border border-on-present-container/30 font-label text-label-sm font-semibold hover:bg-on-present-container/10"
            >
              Correct in history
            </button>
            <span className="font-mono text-mono-md font-medium tabular-nums">Saved</span>
          </div>
        </div>
      )}

      {/* Validation / Network Error Banner */}
      {submitError && (
        <div
          role="alert"
          className="rounded-md bg-absent-container text-on-absent-container px-gutter-lg py-gutter-md flex flex-wrap items-center justify-between gap-gutter-md"
        >
          <div className="flex items-center gap-gutter-sm">
            <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span className="font-body text-body-md">{submitError}</span>
          </div>
          {!data.submitted && missingIds.length === 0 && (
            <button
              type="button"
              onClick={handleConfirmSubmit}
              className="font-label text-label-sm font-semibold underline shrink-0"
            >
              Retry submit
            </button>
          )}
        </div>
      )}

      {/* Roster Table */}
      <section className="flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <h2 className="font-headline text-headline-md font-semibold text-light-on-surface">
            Student roster
          </h2>
          <div className="flex items-center gap-gutter-sm">
            <button
              type="button"
              disabled={readOnly || totalCount === 0}
              onClick={handleMarkAllPresent}
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-sm font-semibold hover:bg-light-surface-container-low disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-100"
            >
              Mark all present
            </button>
            <button
              type="button"
              disabled={readOnly || totalCount === 0}
              onClick={handleOpenReview}
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg font-semibold hover:bg-light-primary-container disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-100"
            >
              {data.submitted ? 'Submitted' : 'Review & submit'}
            </button>
          </div>
        </div>

        {totalCount === 0 ? (
          <EmptyStateCard
            title="No active students in this class"
            description="Add or transfer active students into this class from the Admin portal before recording attendance."
          />
        ) : (
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                    Student ID
                  </th>
                  <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                    Student name
                  </th>
                  <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                    Term rate
                  </th>
                  <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant text-right">
                    Attendance status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-surface-container">
                {data.roster.map((stu) => {
                  const status = marks[stu.studentId];
                  const isMissing = missingIds.includes(stu.studentId);
                  return (
                    <tr
                      key={stu.studentId}
                      className={`hover:bg-light-surface-container-low transition-colors duration-100 ${
                        isMissing ? 'bg-absent-container/25' : ''
                      }`}
                    >
                      <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-light-on-surface-variant tabular-nums">
                        {stu.studentCode}
                      </td>
                      <td className="px-gutter-lg py-gutter-md font-body text-body-md font-semibold text-light-on-surface">
                        {stu.name}
                        {isMissing && (
                          <span className="ml-gutter-sm font-label text-label-sm text-absent">
                            Required
                          </span>
                        )}
                      </td>
                      <td
                        className={`px-gutter-lg py-gutter-md font-mono text-mono-md tabular-nums ${
                          stu.termRate < 85 ? 'text-absent font-semibold' : 'text-light-on-surface-variant'
                        }`}
                      >
                        {stu.termRate.toFixed(1)}%
                      </td>
                      <td className="px-gutter-lg py-gutter-md text-right">
                        <div
                          className="inline-flex rounded border border-light-outline-variant p-gutter-xs gap-gutter-xs bg-light-surface-container-low"
                          role="group"
                          aria-label={`Status for ${stu.name}`}
                        >
                          {(['Present', 'Late', 'Absent'] as AttendanceStatus[]).map((option) => {
                            const active = status === option;
                            const activeClass =
                              option === 'Present'
                                ? 'bg-present text-on-present'
                                : option === 'Late'
                                  ? 'bg-late text-on-late'
                                  : 'bg-absent text-on-absent';
                            return (
                              <button
                                key={option}
                                type="button"
                                disabled={readOnly}
                                onClick={() => setStudentStatus(stu.studentId, option)}
                                aria-pressed={active}
                                className={`px-gutter-md py-gutter-xs rounded-sm font-label text-label-sm font-semibold transition-colors duration-100 disabled:cursor-not-allowed ${
                                  active
                                    ? activeClass
                                    : 'text-light-on-surface-variant hover:bg-light-surface-container'
                                }`}
                              >
                                {option}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Review & Confirm Submission Modal (FR-ATT-04) */}
      {reviewOpen && (
        <div
          className="fixed inset-0 z-50 bg-light-inverse-surface/40 flex items-center justify-center p-gutter-lg"
          role="dialog"
          aria-modal="true"
          aria-labelledby="review-submit-title"
        >
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-lg w-full p-gutter-xl flex flex-col gap-gutter-lg max-h-[85vh] overflow-y-auto">
            <header className="flex items-center justify-between gap-gutter-sm">
              <div>
                <h2 id="review-submit-title" className="font-headline text-headline-md font-semibold text-light-on-surface">
                  Review attendance submission
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                  {data.classSection.name} · {formatSchoolDate(selectedDate)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewOpen(false)}
                aria-label="Close review modal"
                className="p-gutter-xs rounded text-light-outline hover:text-light-on-surface"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </header>

            <div className="grid grid-cols-3 gap-gutter-sm">
              <div className="rounded bg-present-container px-gutter-md py-gutter-sm text-on-present-container">
                <p className="font-label text-label-sm font-semibold">Present</p>
                <p className="font-headline text-headline-md font-bold tabular-nums">{presentCount}</p>
              </div>
              <div className="rounded bg-late-container px-gutter-md py-gutter-sm text-on-late-container">
                <p className="font-label text-label-sm font-semibold">Late</p>
                <p className="font-headline text-headline-md font-bold tabular-nums">{lateCount}</p>
              </div>
              <div className="rounded bg-absent-container px-gutter-md py-gutter-sm text-on-absent-container">
                <p className="font-label text-label-sm font-semibold">Absent</p>
                <p className="font-headline text-headline-md font-bold tabular-nums">{absentCount}</p>
              </div>
            </div>

            <div className="border border-light-outline-variant rounded-md divide-y divide-light-surface-container max-h-60 overflow-y-auto">
              {data.roster.map((stu) => {
                const st = marks[stu.studentId];
                const badgeClass =
                  st === 'Present'
                    ? 'bg-present-container text-on-present-container'
                    : st === 'Late'
                      ? 'bg-late-container text-on-late-container'
                      : 'bg-absent-container text-on-absent-container';
                return (
                  <div key={stu.studentId} className="px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-sm">
                    <span className="font-body text-body-md font-semibold text-light-on-surface">
                      {stu.name}
                    </span>
                    <span className={`inline-flex items-center px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm font-semibold ${badgeClass}`}>
                      {st}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end gap-gutter-sm pt-gutter-xs">
              <button
                type="button"
                onClick={() => setReviewOpen(false)}
                className="px-gutter-lg py-gutter-sm rounded border border-light-outline-variant font-label text-label-lg font-semibold text-light-on-surface hover:bg-light-surface-container-low"
              >
                Edit marks
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmSubmit}
                className="px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg font-semibold hover:bg-light-primary-container disabled:opacity-60"
              >
                {submitting ? 'Submitting…' : 'Confirm & submit'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
