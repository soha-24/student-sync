import type { ReactNode } from 'react';
import { GraduationCap, LogOut } from 'lucide-react';
import type { UserAccount } from '../types';

export interface NavItem {
  id: string;
  label: string;
  icon: ReactNode;
  badgeCount?: number;
}

interface ShellLayoutProps {
  user: UserAccount;
  panelTitle: string;
  panelAccentClass?: string;
  navItems: NavItem[];
  activeRoute: string;
  onNavigate: (route: string) => void;
  onSignOut: () => void;
  headerTitle: string;
  headerSubtitle: string;
  headerActions?: ReactNode;
  children: ReactNode;
}

export function ShellLayout({
  user,
  panelTitle,
  panelAccentClass = 'text-light-primary',
  navItems,
  activeRoute,
  onNavigate,
  onSignOut,
  headerTitle,
  headerSubtitle,
  headerActions,
  children,
}: ShellLayoutProps) {
  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-light-surface text-light-on-surface">
      {/* Left Compact Navigation Rail */}
      <aside className="lg:w-60 shrink-0 bg-light-surface-container-low border-b lg:border-b-0 lg:border-r border-light-outline-variant flex flex-col justify-between p-gutter-lg min-h-0 lg:min-h-screen">
        <div className="flex flex-col gap-gutter-xl">
          <div className="flex items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm">
              <div className="w-8 h-8 rounded bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
                <GraduationCap className="w-[18px] h-[18px]" aria-hidden="true" />
              </div>
              <div>
                <p className="font-headline text-title-md text-light-on-surface font-semibold leading-tight">
                  School Sync
                </p>
                <p className={`font-label text-label-sm font-semibold ${panelAccentClass}`}>
                  {panelTitle}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              className="lg:hidden p-gutter-xs rounded text-light-on-surface-variant hover:bg-light-surface-container hover:text-light-on-surface"
            >
              <LogOut className="w-[18px] h-[18px]" aria-hidden="true" />
            </button>
          </div>

          <nav aria-label={`${panelTitle} navigation`} className="flex lg:flex-col gap-gutter-xs overflow-x-auto pb-gutter-xs lg:pb-0">
            {navItems.map((item) => {
              const isActive = activeRoute === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex items-center justify-between gap-gutter-sm px-gutter-md py-gutter-sm rounded font-label text-label-lg font-semibold shrink-0 whitespace-nowrap transition-colors duration-100 text-left ${
                    isActive
                      ? 'bg-light-primary text-light-on-primary'
                      : 'text-light-on-surface-variant hover:bg-light-surface-container hover:text-light-on-surface'
                  }`}
                >
                  <span className="flex items-center gap-gutter-sm">
                    <span className="shrink-0" aria-hidden="true">
                      {item.icon}
                    </span>
                    <span>{item.label}</span>
                  </span>
                  {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                    <span
                      className={`px-gutter-sm py-0.5 rounded-full font-mono text-mono-md tabular-nums ${
                        isActive
                          ? 'bg-light-on-primary text-light-primary'
                          : 'bg-light-primary-container text-light-on-primary-container'
                      }`}
                    >
                      {item.badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="hidden lg:flex items-center justify-between gap-gutter-sm pt-gutter-lg border-t border-light-outline-variant">
          <div className="flex items-center gap-gutter-sm min-w-0">
            <div
              className={`w-8 h-8 rounded-full flex items-center justify-center font-label text-label-sm font-semibold shrink-0 ${
                user.role === 'teacher'
                  ? 'bg-light-surface-variant text-light-on-surface-variant'
                  : 'bg-light-secondary-container text-light-on-secondary-container'
              }`}
            >
              {user.initials}
            </div>
            <div className="min-w-0">
              <p className="font-label text-label-sm font-semibold text-light-on-surface truncate">
                {user.name}
              </p>
              <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                {user.subtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out"
            title="Sign out"
            className="p-gutter-xs rounded text-light-on-surface-variant hover:bg-light-surface-container hover:text-light-on-surface transition-colors duration-100"
          >
            <LogOut className="w-[18px] h-[18px]" aria-hidden="true" />
          </button>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-light-surface-container-lowest border-b border-light-outline-variant px-gutter-xl py-gutter-lg flex flex-wrap items-center justify-between gap-gutter-md">
          <div>
            <h1 className="font-headline text-headline-lg font-bold text-light-on-surface">
              {headerTitle}
            </h1>
            <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              {headerSubtitle}
            </p>
          </div>
          {headerActions && (
            <div className="flex flex-wrap items-center gap-gutter-sm shrink-0">
              {headerActions}
            </div>
          )}
        </header>

        <main className="flex-1 p-gutter-xl flex flex-col gap-gutter-xl max-w-6xl w-full">
          {children}
        </main>
      </div>
    </div>
  );
}
