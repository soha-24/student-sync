import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { ErrorStateCard, TableSkeleton, ToastBanner } from '../../components/StateViews';
import type { ClassSection, UserAccount } from '../../types';

interface TeacherRow extends UserAccount {
  assignments: Array<{
    assignmentId: string;
    classId: string;
    className: string;
    subject: string;
  }>;
}

interface AdminTeachersPageProps {
  openModalTrigger?: number;
}

export function AdminTeachersPage({ openModalTrigger = 0 }: AdminTeachersPageProps) {
  const [teachers, setTeachers] = useState<TeacherRow[]>([]);
  const [classes, setClasses] = useState<ClassSection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; variant: 'success' | 'error' } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [classId, setClassId] = useState('');
  const [subject, setSubject] = useState('Homeroom');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadTeachers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ teachers: TeacherRow[]; classes: ClassSection[] }>('/api/admin/teachers');
      setTeachers(res.teachers);
      setClasses(res.classes);
      if (res.classes.length > 0) {
        setClassId((prev) => prev || res.classes[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load teachers.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTeachers();
  }, [loadTeachers]);

  useEffect(() => {
    if (openModalTrigger > 0) {
      setFormError(null);
      setModalOpen(true);
    }
  }, [openModalTrigger]);

  async function toggleTeacherStatus(teacher: TeacherRow) {
    const nextActive = !teacher.active;
    try {
      await apiFetch(`/api/admin/teachers/${teacher.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: nextActive }),
      });
      setTeachers((prev) => prev.map((t) => (t.id === teacher.id ? { ...t, active: nextActive } : t)));
      setToast({
        message: `${teacher.name}'s account status updated to ${nextActive ? 'Active' : 'Inactive'}.`,
        variant: 'success',
      });
    } catch (err) {
      setToast({ message: err instanceof Error ? err.message : 'Failed to update teacher.', variant: 'error' });
    }
  }

  async function handleAddTeacher(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      await apiFetch('/api/admin/teachers', {
        method: 'POST',
        body: JSON.stringify({ name, email, classId, subject }),
      });
      const cls = classes.find((c) => c.id === classId);
      setModalOpen(false);
      setName('');
      setEmail('');
      setToast({
        message: `Teacher ${name} provisioned and assigned to ${cls?.name || 'class'}.`,
        variant: 'success',
      });
      await loadTeachers();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to create teacher.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <TableSkeleton rows={5} />;
  if (error) return <ErrorStateCard message={error} onRetry={loadTeachers} />;

  return (
    <>
      {toast && (
        <ToastBanner
          message={toast.message}
          variant={toast.variant}
          onDismiss={() => setToast(null)}
        />
      )}

      <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
            <tr>
              <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                Teacher
              </th>
              <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                Email
              </th>
              <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                Assigned classes
              </th>
              <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                Status
              </th>
              <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant text-right">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-surface-container">
            {teachers.map((t) => (
              <tr key={t.id} className="hover:bg-light-surface-container-low transition-colors duration-100">
                <td className="px-gutter-lg py-gutter-md font-body text-body-md font-semibold text-light-on-surface">
                  {t.name}
                </td>
                <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-light-on-surface-variant">
                  {t.email}
                </td>
                <td className="px-gutter-lg py-gutter-md font-body text-body-md text-light-on-surface">
                  {t.assignments.length > 0
                    ? t.assignments
                        .map((a) => `${a.className.replace('Grade ', '').replace(' — Section ', '')} (${a.subject})`)
                        .join(', ')
                    : 'No active assignments'}
                </td>
                <td className="px-gutter-lg py-gutter-md">
                  <span
                    className={`inline-flex items-center px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm font-semibold ${
                      t.active
                        ? 'bg-present-container text-on-present-container'
                        : 'bg-light-surface-container text-light-on-surface-variant'
                    }`}
                  >
                    {t.active ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td className="px-gutter-lg py-gutter-md text-right">
                  <button
                    type="button"
                    onClick={() => toggleTeacherStatus(t)}
                    className="font-label text-label-sm font-semibold text-light-primary hover:underline"
                  >
                    {t.active ? 'Deactivate' : 'Activate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Add Teacher Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-light-inverse-surface/40 flex items-center justify-center p-gutter-lg"
          role="dialog"
          aria-modal="true"
          aria-labelledby="teacher-modal-title"
        >
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-md w-full p-gutter-xl flex flex-col gap-gutter-lg">
            <header className="flex items-center justify-between">
              <h2 id="teacher-modal-title" className="font-headline text-headline-md font-semibold text-light-on-surface">
                Add teacher account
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

            <form className="flex flex-col gap-gutter-md" onSubmit={handleAddTeacher}>
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm font-semibold text-light-on-surface">
                  Full name
                </span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Elena Brooks"
                  className="rounded border border-light-outline-variant px-gutter-md py-gutter-sm font-body text-body-md"
                />
              </label>
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm font-semibold text-light-on-surface">
                  School email
                </span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="e.brooks@schoolsync.edu"
                  className="rounded border border-light-outline-variant px-gutter-md py-gutter-sm font-body text-body-md"
                />
              </label>
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm font-semibold text-light-on-surface">
                  Assign class
                </span>
                <select
                  value={classId}
                  onChange={(e) => setClassId(e.target.value)}
                  className="rounded border border-light-outline-variant px-gutter-md py-gutter-sm font-body text-body-md"
                >
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm font-semibold text-light-on-surface">
                  Subject / assignment
                </span>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Homeroom"
                  className="rounded border border-light-outline-variant px-gutter-md py-gutter-sm font-body text-body-md"
                />
              </label>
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
                  {saving ? 'Creating…' : 'Create & assign'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
