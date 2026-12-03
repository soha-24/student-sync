import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { EmptyStateCard, ErrorStateCard, TableSkeleton, ToastBanner } from '../../components/StateViews';
import type { GuardianLink, StudentRecord } from '../../types';

interface AdminParentsPageProps {
  preselectedStudentId?: string | null;
  openModalTrigger?: number;
  onConsumePreselect?: () => void;
}

export function AdminParentsPage({
  preselectedStudentId,
  openModalTrigger = 0,
  onConsumePreselect,
}: AdminParentsPageProps) {
  const [links, setLinks] = useState<GuardianLink[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; variant: 'success' | 'error' } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [guardianName, setGuardianName] = useState('');
  const [guardianEmail, setGuardianEmail] = useState('');
  const [studentId, setStudentId] = useState('');
  const [relationship, setRelationship] = useState('Guardian');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadParents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ links: GuardianLink[]; students: StudentRecord[] }>('/api/admin/parents');
      setLinks(res.links);
      setStudents(res.students);
      if (res.students.length > 0) {
        setStudentId((prev) => prev || res.students[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load guardian links.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadParents();
  }, [loadParents]);

  useEffect(() => {
    if (preselectedStudentId) {
      setStudentId(preselectedStudentId);
      setModalOpen(true);
      onConsumePreselect?.();
    }
  }, [preselectedStudentId, onConsumePreselect]);

  useEffect(() => {
    if (openModalTrigger > 0) {
      setFormError(null);
      setModalOpen(true);
    }
  }, [openModalTrigger]);

  async function handleVerify(link: GuardianLink) {
    try {
      await apiFetch(`/api/admin/parents/link/${link.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ action: 'verify' }),
      });
      setToast({
        message: `Guardian ${link.guardianName} verified and linked to ${link.studentName}.`,
        variant: 'success',
      });
      await loadParents();
    } catch (err) {
      setToast({ message: err instanceof Error ? err.message : 'Failed to verify link.', variant: 'error' });
    }
  }

  async function handleRevoke(link: GuardianLink) {
    try {
      await apiFetch(`/api/admin/parents/link/${link.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ action: 'revoke' }),
      });
      setToast({
        message: `Guardian link revoked for ${link.guardianName} ↔ ${link.studentName}. Access removed immediately.`,
        variant: 'success',
      });
      await loadParents();
    } catch (err) {
      setToast({ message: err instanceof Error ? err.message : 'Failed to revoke link.', variant: 'error' });
    }
  }

  async function handleAddLink(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      await apiFetch('/api/admin/parents/link', {
        method: 'POST',
        body: JSON.stringify({ guardianName, guardianEmail, studentId, relationship }),
      });
      const stu = students.find((s) => s.id === studentId);
      setModalOpen(false);
      setGuardianName('');
      setGuardianEmail('');
      setToast({
        message: `${guardianName} linked to ${stu ? `${stu.name} (${stu.className})` : 'student'}. Recorded in audit log.`,
        variant: 'success',
      });
      await loadParents();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to link guardian.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <TableSkeleton rows={5} />;
  if (error) return <ErrorStateCard message={error} onRetry={loadParents} />;

  return (
    <>
      {toast && (
        <ToastBanner
          message={toast.message}
          variant={toast.variant}
          onDismiss={() => setToast(null)}
        />
      )}

      {links.length === 0 ? (
        <EmptyStateCard
          title="No guardian links recorded"
          description="Link an authorized parent or guardian to a student record so they can view attendance."
          action={
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-sm font-semibold"
            >
              Link guardian
            </button>
          }
        />
      ) : (
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                  Guardian
                </th>
                <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                  Email
                </th>
                <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                  Linked student
                </th>
                <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                  Account
                </th>
                <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant text-right">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-surface-container">
              {links.map((link) => {
                const shortClass = link.className.replace('Grade ', '').replace(' — Section ', '');
                const pillClass =
                  link.status === 'Activated'
                    ? 'bg-present-container text-on-present-container'
                    : link.status === 'Invited'
                      ? 'bg-late-container text-on-late-container'
                      : 'bg-light-surface-container text-light-on-surface-variant';
                return (
                  <tr key={link.id} className="hover:bg-light-surface-container-low transition-colors duration-100">
                    <td className="px-gutter-lg py-gutter-md font-body text-body-md font-semibold text-light-on-surface">
                      {link.guardianName}
                    </td>
                    <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-light-on-surface-variant">
                      {link.guardianEmail}
                    </td>
                    <td className="px-gutter-lg py-gutter-md font-body text-body-md text-light-on-surface">
                      {link.status === 'Invited'
                        ? `Pending verification (${link.studentName})`
                        : link.status === 'Revoked'
                          ? `Unlinked (${link.studentName})`
                          : `${link.studentName} (${shortClass})`}
                    </td>
                    <td className="px-gutter-lg py-gutter-md">
                      <span className={`inline-flex items-center px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm font-semibold ${pillClass}`}>
                        {link.status}
                      </span>
                    </td>
                    <td className="px-gutter-lg py-gutter-md text-right">
                      {link.status === 'Invited' ? (
                        <button
                          type="button"
                          onClick={() => handleVerify(link)}
                          className="font-label text-label-sm font-semibold text-light-primary hover:underline"
                        >
                          Verify &amp; link
                        </button>
                      ) : link.status === 'Activated' ? (
                        <button
                          type="button"
                          onClick={() => handleRevoke(link)}
                          className="font-label text-label-sm font-semibold text-absent hover:underline"
                        >
                          Revoke link
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleVerify(link)}
                          className="font-label text-label-sm font-semibold text-light-secondary hover:underline"
                        >
                          Restore link
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Link Guardian Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-light-inverse-surface/40 flex items-center justify-center p-gutter-lg"
          role="dialog"
          aria-modal="true"
          aria-labelledby="link-modal-title"
        >
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-md w-full p-gutter-xl flex flex-col gap-gutter-lg">
            <header className="flex items-center justify-between">
              <h2 id="link-modal-title" className="font-headline text-headline-md font-semibold text-light-on-surface">
                Link guardian to student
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

            <form className="flex flex-col gap-gutter-md" onSubmit={handleAddLink}>
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm font-semibold text-light-on-surface">
                  Guardian name
                </span>
                <input
                  type="text"
                  required
                  value={guardianName}
                  onChange={(e) => setGuardianName(e.target.value)}
                  placeholder="e.g., Carlos Alvarez"
                  className="rounded border border-light-outline-variant px-gutter-md py-gutter-sm font-body text-body-md"
                />
              </label>
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm font-semibold text-light-on-surface">
                  Guardian email
                </span>
                <input
                  type="email"
                  required
                  value={guardianEmail}
                  onChange={(e) => setGuardianEmail(e.target.value)}
                  placeholder="c.alvarez@schoolsync-family.org"
                  className="rounded border border-light-outline-variant px-gutter-md py-gutter-sm font-body text-body-md"
                />
              </label>
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm font-semibold text-light-on-surface">
                  Relationship
                </span>
                <select
                  value={relationship}
                  onChange={(e) => setRelationship(e.target.value)}
                  className="rounded border border-light-outline-variant px-gutter-md py-gutter-sm font-body text-body-md"
                >
                  <option value="Mother">Mother</option>
                  <option value="Father">Father</option>
                  <option value="Guardian">Legal Guardian</option>
                </select>
              </label>
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm font-semibold text-light-on-surface">
                  Student to link
                </span>
                <select
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                  className="rounded border border-light-outline-variant px-gutter-md py-gutter-sm font-body text-body-md"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.className.replace('Grade ', '').replace(' — Section ', '')})
                    </option>
                  ))}
                </select>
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
                  {saving ? 'Linking…' : 'Confirm link'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
