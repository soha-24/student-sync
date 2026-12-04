import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Search, X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { EmptyStateCard, ErrorStateCard, TableSkeleton, ToastBanner } from '../../components/StateViews';
import type { ClassSection, StudentRecord } from '../../types';

interface StudentRow extends StudentRecord {
  guardianDisplay: string | null;
}

interface AdminStudentsPageProps {
  initialClassFilter?: string;
  openAddOnMount?: boolean;
  onConsumeOpenAdd?: () => void;
  onAssignGuardian: (studentId: string) => void;
}

export function AdminStudentsPage({
  initialClassFilter = '',
  openAddOnMount = false,
  onConsumeOpenAdd,
  onAssignGuardian,
}: AdminStudentsPageProps) {
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [classes, setClasses] = useState<ClassSection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState(initialClassFilter);
  const [statusFilter, setStatusFilter] = useState('');

  const [toast, setToast] = useState<{ message: string; variant: 'success' | 'error' } | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<StudentRow | null>(null);

  const [studentCode, setStudentCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [assignedClassId, setAssignedClassId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadStudents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ students: StudentRow[]; classes: ClassSection[] }>('/api/admin/students');
      setStudents(res.students);
      setClasses(res.classes);
      if (res.classes.length > 0) {
        setAssignedClassId((prev) => prev || res.classes[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load students.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStudents();
  }, [loadStudents]);

  useEffect(() => {
    if (initialClassFilter) {
      setClassFilter(initialClassFilter);
    }
  }, [initialClassFilter]);

  useEffect(() => {
    if (openAddOnMount && classes.length > 0) {
      openCreateModal();
      onConsumeOpenAdd?.();
    }
  }, [openAddOnMount, classes.length, onConsumeOpenAdd]);

  function openCreateModal() {
    setEditingStudent(null);
    setStudentCode('');
    setFullName('');
    setAssignedClassId(classes[0]?.id || '');
    setFormError(null);
    setModalOpen(true);
  }

  function openEditModal(student: StudentRow) {
    setEditingStudent(student);
    setStudentCode(student.studentCode);
    setFullName(student.name);
    setAssignedClassId(student.classId);
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSaveStudent(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      if (editingStudent) {
        await apiFetch(`/api/admin/students/${editingStudent.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ name: fullName, classId: assignedClassId }),
        });
        setToast({ message: `Student ${fullName} (${editingStudent.studentCode}) updated.`, variant: 'success' });
      } else {
        await apiFetch('/api/admin/students', {
          method: 'POST',
          body: JSON.stringify({ studentCode, name: fullName, classId: assignedClassId }),
        });
        setToast({ message: `Student ${fullName} (${studentCode.toUpperCase()}) created.`, variant: 'success' });
      }
      setModalOpen(false);
      await loadStudents();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save student record.');
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(student: StudentRow) {
    const nextStatus = student.status === 'Active' ? 'Inactive' : 'Active';
    try {
      await apiFetch(`/api/admin/students/${student.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setStudents((prev) =>
        prev.map((s) => (s.id === student.id ? { ...s, status: nextStatus } : s)),
      );
      setToast({
        message: `${student.name} marked ${nextStatus}. Historical attendance records remain preserved.`,
        variant: 'success',
      });
    } catch (err) {
      setToast({
        message: err instanceof Error ? err.message : 'Unable to update status.',
        variant: 'error',
      });
    }
  }

  const filtered = students.filter((s) => {
    const q = search.trim().toLowerCase();
    const matchQ = !q || s.name.toLowerCase().includes(q) || s.studentCode.toLowerCase().includes(q);
    const matchC = !classFilter || s.className === classFilter;
    const matchS = !statusFilter || s.status === statusFilter;
    return matchQ && matchC && matchS;
  });

  if (loading) return <TableSkeleton rows={6} />;
  if (error) return <ErrorStateCard message={error} onRetry={loadStudents} />;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="relative flex items-center w-full sm:w-72">
          <Search
            aria-hidden="true"
            className="w-[18px] h-[18px] text-light-outline absolute left-gutter-md pointer-events-none"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or student ID"
            aria-label="Search students"
            className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest pl-10 pr-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            aria-label="Filter by class"
            className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-label text-label-sm font-semibold text-light-on-surface"
          >
            <option value="">All classes</option>
            {classes.map((cls) => (
              <option key={cls.id} value={cls.name}>
                {cls.name}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-label text-label-sm font-semibold text-light-on-surface"
          >
            <option value="">All statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
        </div>
      </div>

      {toast && (
        <ToastBanner
          message={toast.message}
          variant={toast.variant}
          onDismiss={() => setToast(null)}
        />
      )}

      {filtered.length === 0 ? (
        <EmptyStateCard
          title="No matching students"
          description="Try clearing your search or class filter, or add a new student record to the directory."
          action={
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setClassFilter('');
                setStatusFilter('');
              }}
              className="px-gutter-lg py-gutter-sm rounded border border-light-outline-variant font-label text-label-sm font-semibold text-light-on-surface hover:bg-light-surface-container-low"
            >
              Reset filters
            </button>
          }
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
                  Full name
                </th>
                <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                  Class
                </th>
                <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
                  Linked guardian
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
              {filtered.map((s) => (
                <tr key={s.id} className="hover:bg-light-surface-container-low transition-colors duration-100">
                  <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-light-on-surface-variant tabular-nums">
                    {s.studentCode}
                  </td>
                  <td className="px-gutter-lg py-gutter-md font-body text-body-md font-semibold text-light-on-surface">
                    {s.name}
                  </td>
                  <td className="px-gutter-lg py-gutter-md font-body text-body-md text-light-on-surface-variant">
                    {s.className}
                  </td>
                  <td className="px-gutter-lg py-gutter-md font-body text-body-md">
                    {s.guardianDisplay ? (
                      <span className="text-light-on-surface-variant">{s.guardianDisplay}</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onAssignGuardian(s.id)}
                        className="text-absent hover:underline font-medium"
                      >
                        Unlinked — Assign
                      </button>
                    )}
                  </td>
                  <td className="px-gutter-lg py-gutter-md">
                    <span
                      className={`inline-flex items-center px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm font-semibold ${
                        s.status === 'Active'
                          ? 'bg-present-container text-on-present-container'
                          : 'bg-light-surface-container text-light-on-surface-variant'
                      }`}
                    >
                      {s.status}
                    </span>
                  </td>
                  <td className="px-gutter-lg py-gutter-md text-right space-x-gutter-md whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openEditModal(s)}
                      className="font-label text-label-sm font-semibold text-light-secondary hover:underline"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleStatus(s)}
                      className="font-label text-label-sm font-semibold text-light-primary hover:underline"
                    >
                      {s.status === 'Active' ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add / Edit Student Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-light-inverse-surface/40 flex items-center justify-center p-gutter-lg"
          role="dialog"
          aria-modal="true"
          aria-labelledby="student-modal-title"
        >
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-md w-full p-gutter-xl flex flex-col gap-gutter-lg">
            <header className="flex items-center justify-between">
              <h2 id="student-modal-title" className="font-headline text-headline-md font-semibold text-light-on-surface">
                {editingStudent ? 'Update student record' : 'Add student record'}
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

            <form className="flex flex-col gap-gutter-md" onSubmit={handleSaveStudent}>
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm font-semibold text-light-on-surface">
                  Student ID
                </span>
                <input
                  type="text"
                  required
                  disabled={Boolean(editingStudent)}
                  value={studentCode}
                  onChange={(e) => setStudentCode(e.target.value)}
                  placeholder="OAK-1290"
                  className="rounded border border-light-outline-variant px-gutter-md py-gutter-sm font-mono text-mono-md disabled:bg-light-surface-container-low"
                />
              </label>
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm font-semibold text-light-on-surface">
                  Full name
                </span>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g., Jordan Patel"
                  className="rounded border border-light-outline-variant px-gutter-md py-gutter-sm font-body text-body-md"
                />
              </label>
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm font-semibold text-light-on-surface">
                  Assigned class
                </span>
                <select
                  value={assignedClassId}
                  onChange={(e) => setAssignedClassId(e.target.value)}
                  className="rounded border border-light-outline-variant px-gutter-md py-gutter-sm font-body text-body-md"
                >
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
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
                  {saving ? 'Saving…' : 'Save student'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
