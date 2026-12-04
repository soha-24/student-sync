import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  Calendar,
  CheckSquare,
  ClipboardCheck,
  Download,
  History,
  LayoutDashboard,
  Plus,
  Printer,
  UserCheck,
  Users,
  UsersRound,
} from 'lucide-react';
import { apiFetch, setOnUnauthorized, setStoredToken } from './lib/api';
import { ShellLayout, type NavItem } from './components/ShellLayout';
import { SignInPage } from './pages/SignInPage';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { AdminStudentsPage } from './pages/admin/AdminStudentsPage';
import { AdminParentsPage } from './pages/admin/AdminParentsPage';
import { AdminTeachersPage } from './pages/admin/AdminTeachersPage';
import { AdminClassesPage } from './pages/admin/AdminClassesPage';
import { AdminReportsPage } from './pages/admin/AdminReportsPage';
import { AdminAuditPage } from './pages/admin/AdminAuditPage';
import { TeacherDashboardPage, type TeacherClassCard } from './pages/teacher/TeacherDashboardPage';
import { TeacherRosterPage } from './pages/teacher/TeacherRosterPage';
import { TeacherHistoryPage } from './pages/teacher/TeacherHistoryPage';
import { TeacherReportsPage } from './pages/teacher/TeacherReportsPage';
import { ParentDashboardPage, type LinkedStudentSummary } from './pages/parent/ParentDashboardPage';
import { ParentHistoryPage } from './pages/parent/ParentHistoryPage';
import { ParentNotificationsPage } from './pages/parent/ParentNotificationsPage';
import type { ClassSection, UserAccount } from './types';

const DEFAULT_SCHOOL_DATE = '2026-12-02';

export default function App() {
  const [user, setUser] = useState<UserAccount | null>(null);
  const [bootstrapping, setBootstrapping] = useState(true);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [route, setRoute] = useState<string>('dashboard');

  // Admin shared UI triggers
  const [studentClassFilter, setStudentClassFilter] = useState('');
  const [openAddStudent, setOpenAddStudent] = useState(false);
  const [preselectedGuardianStudentId, setPreselectedGuardianStudentId] = useState<string | null>(null);
  const [parentModalTrigger, setParentModalTrigger] = useState(0);
  const [teacherModalTrigger, setTeacherModalTrigger] = useState(0);
  const [classModalTrigger, setClassModalTrigger] = useState(0);
  const [reportExportTrigger, setReportExportTrigger] = useState<{ format: 'CSV' | 'PDF'; seq: number } | null>(null);
  const [auditFilter, setAuditFilter] = useState('');

  // Teacher shared state
  const [teacherClasses, setTeacherClasses] = useState<Array<{ id: string; name: string; subtitle?: string }>>([]);
  const [teacherClassId, setTeacherClassId] = useState('');
  const [teacherDate, setTeacherDate] = useState(DEFAULT_SCHOOL_DATE);
  const [teacherHistoryClassFilter, setTeacherHistoryClassFilter] = useState('All');

  // Parent shared state
  const [linkedStudents, setLinkedStudents] = useState<LinkedStudentSummary[]>([]);
  const [selectedChildId, setSelectedChildId] = useState('');
  const [parentStatusFilter, setParentStatusFilter] = useState('');
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);
  const [markAllNotifTrigger, setMarkAllNotifTrigger] = useState(0);

  const resetRoleState = useCallback(() => {
    setRoute('dashboard');
    setStudentClassFilter('');
    setOpenAddStudent(false);
    setPreselectedGuardianStudentId(null);
    setAuditFilter('');
    setTeacherClasses([]);
    setTeacherClassId('');
    setTeacherDate(DEFAULT_SCHOOL_DATE);
    setTeacherHistoryClassFilter('All');
    setLinkedStudents([]);
    setSelectedChildId('');
    setParentStatusFilter('');
    setUnreadNotificationsCount(0);
  }, []);

  useEffect(() => {
    setOnUnauthorized(() => {
      setStoredToken(null);
      setUser(null);
      resetRoleState();
      setSessionNotice('Your session expired or was revoked. Please sign in again.');
    });
  }, [resetRoleState]);

  useEffect(() => {
    let cancelled = false;
    async function restoreSession() {
      try {
        const res = await apiFetch<{ user: UserAccount }>('/api/auth/me');
        if (!cancelled) {
          setUser(res.user);
        }
      } catch {
        if (!cancelled) {
          setStoredToken(null);
          setUser(null);
        }
      } finally {
        if (!cancelled) {
          setBootstrapping(false);
        }
      }
    }
    restoreSession();
    return () => {
      cancelled = true;
    };
  }, []);

  // Preload teacher classes or parent unread count when authenticated
  useEffect(() => {
    if (!user) return;
    if (user.role === 'teacher') {
      apiFetch<{ classes: TeacherClassCard[] }>('/api/teacher/classes')
        .then((res) => {
          setTeacherClasses(
            res.classes.map((c) => ({
              id: c.classId,
              name: `${c.className} (${c.subject})`,
            })),
          );
          if (res.classes.length > 0) {
            const firstPending = res.classes.find((c) => !c.submitted) || res.classes[0];
            setTeacherClassId((prev) => prev || firstPending.classId);
          }
        })
        .catch(() => {
          // handled by view
        });
    } else if (user.role === 'parent') {
      apiFetch<{ unreadCount: number }>('/api/parent/notifications')
        .then((res) => setUnreadNotificationsCount(res.unreadCount))
        .catch(() => {
          // handled by view
        });
    }
  }, [user]);

  function handleSignInSuccess(loggedInUser: UserAccount) {
    resetRoleState();
    setSessionNotice(null);
    setUser(loggedInUser);
  }

  async function handleSignOut() {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore network error on sign out
    }
    setStoredToken(null);
    setUser(null);
    resetRoleState();
  }

  const handleTeacherClassesFromDashboard = useCallback((cards: TeacherClassCard[]) => {
    setTeacherClasses(
      cards.map((c) => ({
        id: c.classId,
        name: `${c.className} (${c.subject})`,
      })),
    );
    if (cards.length > 0) {
      const firstPending = cards.find((c) => !c.submitted) || cards[0];
      setTeacherClassId((prev) => prev || firstPending.classId);
    }
  }, []);

  const handleTeacherClassesFromRoster = useCallback(
    (cards: TeacherClassCard[], resolvedId: string) => {
      setTeacherClasses(
        cards.map((c) => ({
          id: c.classId,
          name: `${c.className} (${c.subject})`,
        })),
      );
      if (resolvedId) {
        setTeacherClassId(resolvedId);
      }
    },
    [],
  );

  const handleTeacherClassesFromReports = useCallback(
    (classes: ClassSection[], resolvedId: string) => {
      setTeacherClasses(
        classes.map((c) => ({
          id: c.id,
          name: c.name,
        })),
      );
      if (resolvedId) {
        setTeacherClassId(resolvedId);
      }
    },
    [],
  );

  const handleParentOverviewLoaded = useCallback(
    (students: LinkedStudentSummary[], resolvedStudentId: string, unreadCount: number) => {
      setLinkedStudents(students);
      if (resolvedStudentId) {
        setSelectedChildId(resolvedStudentId);
      }
      setUnreadNotificationsCount(unreadCount);
    },
    [],
  );

  const navItems: NavItem[] = useMemo(() => {
    if (!user) return [];
    if (user.role === 'admin') {
      return [
        { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-[18px] h-[18px]" /> },
        { id: 'students', label: 'Students', icon: <Users className="w-[18px] h-[18px]" /> },
        { id: 'parents', label: 'Parents & Guardians', icon: <UsersRound className="w-[18px] h-[18px]" /> },
        { id: 'teachers', label: 'Teachers', icon: <UserCheck className="w-[18px] h-[18px]" /> },
        { id: 'classes', label: 'Classes & Sections', icon: <BookOpen className="w-[18px] h-[18px]" /> },
        { id: 'reports', label: 'Attendance reports', icon: <BarChart3 className="w-[18px] h-[18px]" /> },
        { id: 'audit', label: 'Audit history', icon: <History className="w-[18px] h-[18px]" /> },
      ];
    }
    if (user.role === 'teacher') {
      return [
        { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-[18px] h-[18px]" /> },
        { id: 'roster', label: 'Mark attendance', icon: <CheckSquare className="w-[18px] h-[18px]" /> },
        { id: 'history', label: 'Attendance history', icon: <History className="w-[18px] h-[18px]" /> },
        { id: 'reports', label: 'Class reports', icon: <BarChart3 className="w-[18px] h-[18px]" /> },
      ];
    }
    return [
      { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-[18px] h-[18px]" /> },
      { id: 'history', label: 'Attendance history', icon: <Calendar className="w-[18px] h-[18px]" /> },
      {
        id: 'notifications',
        label: 'Notifications',
        icon: <Bell className="w-[18px] h-[18px]" />,
        badgeCount: unreadNotificationsCount,
      },
    ];
  }, [user, unreadNotificationsCount]);

  if (bootstrapping) {
    return (
      <div className="min-h-screen bg-light-surface flex items-center justify-center p-gutter-xl">
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md px-gutter-xl py-gutter-lg font-label text-label-lg text-light-on-surface-variant">
          Verifying School Sync session…
        </div>
      </div>
    );
  }

  if (!user) {
    return <SignInPage onSuccess={handleSignInSuccess} sessionNotice={sessionNotice} />;
  }

  const panelTitle =
    user.role === 'admin' ? 'Admin panel' : user.role === 'teacher' ? 'Teacher panel' : 'Parent portal';
  const panelAccentClass = user.role === 'admin' ? 'text-light-primary' : 'text-light-secondary';

  // Header metadata & controls per role + active route
  let headerTitle = '';
  let headerSubtitle = '';
  let headerActions: React.ReactNode = null;

  if (user.role === 'admin') {
    switch (route) {
      case 'students':
        headerTitle = 'Students';
        headerSubtitle = 'Create, search, filter, and deactivate School Sync student records.';
        headerActions = (
          <button
            type="button"
            onClick={() => setOpenAddStudent(true)}
            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg font-semibold hover:bg-light-primary-container transition-colors duration-100"
          >
            <Plus className="w-[18px] h-[18px]" aria-hidden="true" />
            <span>Add student</span>
          </button>
        );
        break;
      case 'parents':
        headerTitle = 'Parents & Guardians';
        headerSubtitle = 'Verify guardian identities and manage strict parent-to-student links.';
        headerActions = (
          <button
            type="button"
            onClick={() => setParentModalTrigger((n) => n + 1)}
            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg font-semibold hover:bg-light-primary-container transition-colors duration-100"
          >
            <Plus className="w-[18px] h-[18px]" aria-hidden="true" />
            <span>Link guardian</span>
          </button>
        );
        break;
      case 'teachers':
        headerTitle = 'Teachers';
        headerSubtitle = 'Create teacher accounts, assign classes, and control active access.';
        headerActions = (
          <button
            type="button"
            onClick={() => setTeacherModalTrigger((n) => n + 1)}
            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg font-semibold hover:bg-light-primary-container transition-colors duration-100"
          >
            <Plus className="w-[18px] h-[18px]" aria-hidden="true" />
            <span>Add teacher</span>
          </button>
        );
        break;
      case 'classes':
        headerTitle = 'Classes & Sections';
        headerSubtitle = 'Maintain active grade sections for the 2026–2027 academic year.';
        headerActions = (
          <button
            type="button"
            onClick={() => setClassModalTrigger((n) => n + 1)}
            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg font-semibold hover:bg-light-primary-container transition-colors duration-100"
          >
            <Plus className="w-[18px] h-[18px]" aria-hidden="true" />
            <span>New class</span>
          </button>
        );
        break;
      case 'reports':
        headerTitle = 'Attendance reports';
        headerSubtitle = 'Reconciled attendance totals, threshold alerts, and authorized exports.';
        headerActions = (
          <div className="flex items-center gap-gutter-sm no-print">
            <button
              type="button"
              onClick={() => setReportExportTrigger((prev) => ({ format: 'CSV', seq: (prev?.seq ?? 0) + 1 }))}
              className="inline-flex items-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-light-secondary text-light-on-secondary font-label text-label-lg font-semibold hover:bg-light-tertiary transition-colors duration-100"
            >
              <Download className="w-[18px] h-[18px]" aria-hidden="true" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => setReportExportTrigger((prev) => ({ format: 'PDF', seq: (prev?.seq ?? 0) + 1 }))}
              className="inline-flex items-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-lg font-semibold text-light-on-surface hover:bg-light-surface-container-low transition-colors duration-100"
            >
              <Printer className="w-[18px] h-[18px]" aria-hidden="true" />
              <span>Print / PDF</span>
            </button>
          </div>
        );
        break;
      case 'audit':
        headerTitle = 'Audit history';
        headerSubtitle = 'Append-only operational trail of attendance corrections, guardian links, and account changes.';
        headerActions = (
          <select
            aria-label="Filter audit action"
            value={auditFilter}
            onChange={(e) => setAuditFilter(e.target.value)}
            className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface"
          >
            <option value="">All events</option>
            <option value="ATTENDANCE_CORRECTED">ATTENDANCE_CORRECTED</option>
            <option value="ATTENDANCE_SUBMITTED">ATTENDANCE_SUBMITTED</option>
            <option value="GUARDIAN_LINK_CREATED">GUARDIAN_LINK_CREATED</option>
            <option value="GUARDIAN_LINK_REVOKED">GUARDIAN_LINK_REVOKED</option>
            <option value="REPORT_EXPORTED">REPORT_EXPORTED</option>
            <option value="STUDENT_CREATED">STUDENT_CREATED</option>
            <option value="TEACHER_PROVISIONED">TEACHER_PROVISIONED</option>
            <option value="USER_LOGIN_SUCCESS">USER_LOGIN_SUCCESS</option>
          </select>
        );
        break;
      default:
        headerTitle = 'School attendance overview';
        headerSubtitle = 'Wednesday, Dec 2, 2026 · Morning cutoff 09:30 AM';
        headerActions = (
          <div className="flex items-center gap-gutter-sm">
            <button
              type="button"
              onClick={() => {
                setRoute('reports');
                setReportExportTrigger((prev) => ({ format: 'CSV', seq: (prev?.seq ?? 0) + 1 }));
              }}
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-light-secondary text-light-on-secondary font-label text-label-lg font-semibold hover:bg-light-tertiary transition-colors duration-100"
            >
              <Download className="w-[18px] h-[18px]" aria-hidden="true" />
              <span>Export CSV report</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setStudentClassFilter('');
                setOpenAddStudent(true);
                setRoute('students');
              }}
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg font-semibold hover:bg-light-primary-container transition-colors duration-100"
            >
              <span>Add student</span>
            </button>
          </div>
        );
        break;
    }
  } else if (user.role === 'teacher') {
    switch (route) {
      case 'roster':
        headerTitle = 'Mark attendance';
        headerSubtitle = 'Select an assigned class and session date, mark every student, then review and submit.';
        headerActions = (
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <select
              aria-label="Select assigned class"
              value={teacherClassId}
              onChange={(e) => setTeacherClassId(e.target.value)}
              className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface"
            >
              {teacherClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <input
              type="date"
              aria-label="Attendance date"
              value={teacherDate}
              onChange={(e) => setTeacherDate(e.target.value)}
              className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-mono text-mono-md text-light-on-surface tabular-nums"
            />
          </div>
        );
        break;
      case 'history':
        headerTitle = 'Attendance history & corrections';
        headerSubtitle = 'Review submitted rosters and submit audited corrections with a required reason.';
        break;
      case 'reports':
        headerTitle = 'Assigned class reports';
        headerSubtitle = 'Term attendance summaries scoped to your assigned classes.';
        headerActions =
          teacherClasses.length > 0 ? (
            <select
              aria-label="Select assigned class"
              value={teacherClassId}
              onChange={(e) => setTeacherClassId(e.target.value)}
              className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface"
            >
              {teacherClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          ) : null;
        break;
      default:
        headerTitle = 'My assigned classes';
        headerSubtitle = 'Wednesday, Dec 2, 2026 · Daily cutoff 09:30 AM';
        headerActions = (
          <button
            type="button"
            onClick={() => {
              setTeacherDate(DEFAULT_SCHOOL_DATE);
              setRoute('roster');
            }}
            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg font-semibold hover:bg-light-primary-container transition-colors duration-100"
          >
            <ClipboardCheck className="w-[18px] h-[18px]" aria-hidden="true" />
            <span>Open today&apos;s roster</span>
          </button>
        );
        break;
    }
  } else {
    switch (route) {
      case 'history':
        headerTitle = 'Attendance history';
        headerSubtitle = 'Full date-wise attendance log for your linked children.';
        headerActions = (
          <div className="flex flex-wrap items-center gap-gutter-sm">
            {linkedStudents.length > 0 && (
              <select
                aria-label="Select child"
                value={selectedChildId}
                onChange={(e) => setSelectedChildId(e.target.value)}
                className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface"
              >
                {linkedStudents.map((stu) => (
                  <option key={stu.id} value={stu.id}>
                    {stu.name} · {stu.shortClass}
                  </option>
                ))}
              </select>
            )}
            <select
              aria-label="Filter status"
              value={parentStatusFilter}
              onChange={(e) => setParentStatusFilter(e.target.value)}
              className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface"
            >
              <option value="">All statuses</option>
              <option value="Present">Present</option>
              <option value="Late">Late</option>
              <option value="Absent">Absent</option>
            </select>
          </div>
        );
        break;
      case 'notifications':
        headerTitle = 'Notifications';
        headerSubtitle = 'School-issued absence alerts and attendance corrections for your linked children.';
        headerActions =
          unreadNotificationsCount > 0 ? (
            <button
              type="button"
              onClick={() => setMarkAllNotifTrigger((n) => n + 1)}
              className="px-gutter-lg py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-sm font-semibold text-light-on-surface hover:bg-light-surface-container-low"
            >
              Mark all read
            </button>
          ) : null;
        break;
      default:
        headerTitle = 'Child attendance';
        headerSubtitle = "View today's attendance status, monthly rate, and date-wise history.";
        headerActions =
          linkedStudents.length > 0 ? (
            <div
              className="inline-flex rounded border border-light-outline-variant bg-light-surface-container-low p-gutter-xs gap-gutter-xs"
              role="tablist"
              aria-label="Select linked child"
            >
              {linkedStudents.map((stu) => {
                const isSelected = stu.id === selectedChildId;
                return (
                  <button
                    key={stu.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setSelectedChildId(stu.id)}
                    className={`px-gutter-md py-gutter-xs rounded-sm font-label text-label-sm font-semibold transition-colors duration-100 ${
                      isSelected
                        ? 'bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant'
                        : 'text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    {stu.name} · {stu.shortClass}
                  </button>
                );
              })}
            </div>
          ) : null;
        break;
    }
  }

  function renderPanelBody() {
    if (!user) return null;

    if (user.role === 'admin') {
      switch (route) {
        case 'students':
          return (
            <AdminStudentsPage
              initialClassFilter={studentClassFilter}
              openAddOnMount={openAddStudent}
              onConsumeOpenAdd={() => setOpenAddStudent(false)}
              onAssignGuardian={(stuId) => {
                setPreselectedGuardianStudentId(stuId);
                setParentModalTrigger((n) => n + 1);
                setRoute('parents');
              }}
            />
          );
        case 'parents':
          return (
            <AdminParentsPage
              preselectedStudentId={preselectedGuardianStudentId}
              openModalTrigger={parentModalTrigger}
              onConsumePreselect={() => setPreselectedGuardianStudentId(null)}
            />
          );
        case 'teachers':
          return <AdminTeachersPage openModalTrigger={teacherModalTrigger} />;
        case 'classes':
          return (
            <AdminClassesPage
              openModalTrigger={classModalTrigger}
              onViewClassRoster={(className) => {
                setStudentClassFilter(className);
                setRoute('students');
              }}
            />
          );
        case 'reports':
          return <AdminReportsPage exportTrigger={reportExportTrigger} />;
        case 'audit':
          return <AdminAuditPage actionFilter={auditFilter} />;
        default:
          return <AdminDashboardPage onNavigate={(nextRoute) => setRoute(nextRoute)} />;
      }
    }

    if (user.role === 'teacher') {
      switch (route) {
        case 'roster':
          return (
            <TeacherRosterPage
              selectedClassId={teacherClassId}
              selectedDate={teacherDate}
              onClassesLoaded={handleTeacherClassesFromRoster}
              onGoToHistory={(clsId) => {
                setTeacherHistoryClassFilter(clsId);
                setRoute('history');
              }}
            />
          );
        case 'history':
          return <TeacherHistoryPage initialClassFilter={teacherHistoryClassFilter} />;
        case 'reports':
          return (
            <TeacherReportsPage
              selectedClassId={teacherClassId}
              onClassesLoaded={handleTeacherClassesFromReports}
            />
          );
        default:
          return (
            <TeacherDashboardPage
              onSelectRoster={(clsId) => {
                setTeacherClassId(clsId);
                setTeacherDate(DEFAULT_SCHOOL_DATE);
                setRoute('roster');
              }}
              onOpenHistory={(clsId) => {
                setTeacherHistoryClassFilter(clsId);
                setRoute('history');
              }}
              onClassesLoaded={handleTeacherClassesFromDashboard}
            />
          );
      }
    }

    switch (route) {
      case 'history':
        return (
          <ParentHistoryPage
            selectedStudentId={selectedChildId}
            statusFilter={parentStatusFilter}
            onOverviewLoaded={handleParentOverviewLoaded}
          />
        );
      case 'notifications':
        return (
          <ParentNotificationsPage
            onUnreadChange={setUnreadNotificationsCount}
            markAllTrigger={markAllNotifTrigger}
          />
        );
      default:
        return (
          <ParentDashboardPage
            selectedStudentId={selectedChildId}
            onOverviewLoaded={handleParentOverviewLoaded}
            onNavigateNotifications={() => setRoute('notifications')}
          />
        );
    }
  }

  return (
    <ShellLayout
      user={user}
      panelTitle={panelTitle}
      panelAccentClass={panelAccentClass}
      navItems={navItems}
      activeRoute={route}
      onNavigate={(next) => {
        if (next === 'students') {
          setStudentClassFilter('');
        }
        setRoute(next);
      }}
      onSignOut={handleSignOut}
      headerTitle={headerTitle}
      headerSubtitle={headerSubtitle}
      headerActions={headerActions}
    >
      {renderPanelBody()}
    </ShellLayout>
  );
}
