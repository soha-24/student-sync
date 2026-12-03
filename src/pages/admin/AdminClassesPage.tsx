import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { ErrorStateCard, TableSkeleton, ToastBanner } from '../../components/StateViews';
import type { ClassSection, UserAccount } from '../../types';

interface ClassCardItem extends ClassSection {
  studentCount: number;
}

interface AdminClassesPageProps {
  openModalTrigger?: number;
  onViewClassRoster: (className: string) => void;
}

export function AdminClassesPage({
  openModalTrigger = 0,
  onViewClassRoster,
}: AdminClassesPageProps) {
  const [classes, setClasses] = useState<ClassCardItem[]>([]);
  const [teachers, setTeachers] = useState<UserAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; variant: 'success' | 'error' } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [homeroomTeacherName, setHomeroomTeacherName] = useState('');
  const [sessionType, setSessionType] = useState('Morning Homeroom');
  const [cutoffTime, setCutoffTime] = useState('09:30 AM');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadClasses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ classes: ClassCardItem[]; teachers: UserAccount[] }>('/api/admin/classes');
      setClasses(res.classes);
      setTeachers(res.teachers);
      if (res.teachers.length > 0) {
        setHomeroomTeacherName((prev) => prev || res.teachers[0].name);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load classes.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadClasses();
  }, [loadClasses]);

  useEffect(() => {
    if (openModalTrigger > 0) {
      setFormError(null);
      setModalOpen(true);
    }
  }, [openModalTrigger]);

  async function toggleClassActive(cls: ClassCardItem) {
    const nextActive = !cls.active;
    try {
      await apiFetch(`/api/admin/classes/${cls.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: nextActive }),
      });
      setClasses((prev) => prev.map((c) => (c.id === cls.id ? { ...c, active: nextActive } : c)));
      setToast({
        message: `${cls.name} marked ${nextActive ? 'Active' : 'Inactive'}.`,
        variant: 'success',
      });
    } catch (err) {
      setToast({ message: err instanceof Error ? err.message : 'Failed to update class.', variant: 'error' });
    }
  }

  async function handleCreateClass(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      await apiFetch('/api/admin/classes', {
        method: 'POST',
        body: JSON.stringify({ name, homeroomTeacherName, sessionType, cutoffTime }),
      });
      setModalOpen(false);
      setName('');
      setToast({
        message: `${name} created for Academic Year 2026–2027.`,
        variant: 'success',
      });
      await loadClasses();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to create class.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <TableSkeleton rows={4} />;
  if (error) return <ErrorStateCard message={error} onRetry={loadClasses} />;

  return (
    <>
      {toast && (
        <ToastBanner
          message={toast.message}
          variant={toast.variant}
          onDismiss={() => setToast(null)}
        />
      )}

      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-lg items-stretch">
        {classes.map((cls) => (
          <article
            key={cls.id}
            className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-lg"
          >
            <header className="flex items-start justify-between gap-gutter-sm">
              <div>
                <h2 className="font-title text-title-md font-semibold text-light-on-surface">
                  {cls.name}
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {cls.sessionType} · {cls.homeroomTeacherName}
                </p>
              </div>
              <span
                className={`inline-flex items-center px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm font-semibold shrink-0 ${
                  cls.active
                    ? 'bg-present-container text-on-present-container'
                    : 'bg-light-surface-container text-light-on-surface-variant'
                }`}
              >
                {cls.active ? 'Active' : 'Inactive'}
              </span>
            </header>

            <div className="flex items-center justify-between font-mono text-mono-md text-light-on-surface-variant tabular-nums">
              <span>{cls.studentCount} students</span>
              <span>Cutoff {cls.cutoffTime}</span>
            </div>

            <footer className="pt-gutter-sm border-t border-light-surface-container flex items-center justify-between">
              <button
                type="button"
                onClick={() => onViewClassRoster(cls.name)}
                className="font-label text-label-sm font-semibold text-light-secondary hover:underline"
              >
                View roster
              </button>
              <button
                type="button"
                onClick={() => toggleClassActive(cls)}
                className="font-label text-label-sm font-semibold text-light-primary hover:underline"
              >
                {cls.active ? 'Deactivate' : 'Activate'}
              </button>
            </footer>
          </article>
        ))}
      </section>

      {/* Create Class Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-light-inverse-surface/40 flex items-center justify-center p-gutter-lg"
          role="dialog"
          aria-modal="true"
          aria-labelledby="class-modal-title"
        >
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-md w-full p-gutter-xl flex flex-col gap-gutter-lg">
            <header className="flex items-center justify-between">
              <h2 id="class-modal-title" className="font-headline text-headline-md font-semibold text-light-on-surface">
                Create class &amp; section
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="p-gutter-xs rounded text-light-outline hover:text-light-on-surface"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </header>

            {formError && (
              <div role="alert" className="rounded bg-absent-container text-on-absent-container px-gutter-md py-gutter-sm font-body text-body-sm">
                {formError}
              </div>
            )}

            <form className="flex flex-col gap-gutter-md" onSubmit={handleCreateClass}>
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm font-semibold text-light-on-surface">
                  Class name
                </span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Grade 4 — Section A"
                  className="rounded border border-light-outline-variant px-gutter-md py-gutter-sm font-body text-body-md"
                />
              </label>
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm font-semibold text-light-on-surface">
                  Homeroom teacher
                </span>
                <select
                  value={homeroomTeacherName}
                  onChange={(e) => setHomeroomTeacherName(e.target.value)}
                  className="rounded border border-light-outline-variant px-gutter-md py-gutter-sm font-body text-body-md"
                >
                  {teachers.map((t) => (
                    <option key={t.id} value={t.name}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-gutter-md">
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-sm font-semibold text-light-on-surface">
                    Session type
                  </span>
                  <input
                    type="text"
                    required
                    value={sessionType}
                    onChange={(e) => setSessionType(e.target.value)}
                    className="rounded border border-light-outline-variant px-gutter-md py-gutter-sm font-body text-body-md"
                  />
                </label>
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-sm font-semibold text-light-on-surface">
                    Cutoff time
                  </span>
                  <input
                    type="text"
                    required
                    value={cutoffTime}
                    onChange={(e) => setCutoffTime(e.target.value)}
                    className="rounded border border-light-outline-variant px-gutter-md py-gutter-sm font-mono text-mono-md"
                  />
                </label>
              </div>
              <div className="flex items-center justify-end gap-gutter-sm pt-gutter-sm">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-gutter-lg py-gutter-sm rounded border border-light-outline-variant font-label text-label-lg font-semibold text-light-on-surface hover:bg-light-surface-container-low"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg font-semibold hover:bg-light-primary-container disabled:opacity-60"
                >
                  {saving ? 'Creating…' : 'Create class'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
