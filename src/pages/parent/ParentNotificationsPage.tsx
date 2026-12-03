import { useCallback, useEffect, useState } from 'react';
import { Bell, Check } from 'lucide-react';
import { apiFetch, formatSchoolDate } from '../../lib/api';
import { EmptyStateCard, ErrorStateCard, TableSkeleton, ToastBanner } from '../../components/StateViews';
import type { NotificationItem } from '../../types';

interface ParentNotificationsPageProps {
  onUnreadChange?: (unreadCount: number) => void;
  markAllTrigger?: number;
}

export function ParentNotificationsPage({
  onUnreadChange,
  markAllTrigger = 0,
}: ParentNotificationsPageProps) {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ notifications: NotificationItem[]; unreadCount: number }>(
        '/api/parent/notifications',
      );
      setNotifications(res.notifications);
      onUnreadChange?.(res.unreadCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load notifications.');
    } finally {
      setLoading(false);
    }
  }, [onUnreadChange]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const handleMarkAllRead = useCallback(async () => {
    try {
      await apiFetch('/api/parent/notifications/read-all', { method: 'POST' });
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      onUnreadChange?.(0);
      setToast('All notifications marked as read.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to mark notifications as read.');
    }
  }, [onUnreadChange]);

  useEffect(() => {
    if (markAllTrigger > 0) {
      handleMarkAllRead();
    }
  }, [markAllTrigger, handleMarkAllRead]);

  async function handleMarkRead(id: string) {
    try {
      await apiFetch(`/api/parent/notifications/${id}/read`, { method: 'PATCH' });
      setNotifications((prev) => {
        const updated = prev.map((n) => (n.id === id ? { ...n, read: true } : n));
        onUnreadChange?.(updated.filter((n) => !n.read).length);
        return updated;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update notification.');
    }
  }

  if (loading) return <TableSkeleton rows={4} />;
  if (error) return <ErrorStateCard message={error} onRetry={loadNotifications} />;

  return (
    <div className="flex flex-col gap-gutter-md">
      {toast && <ToastBanner message={toast} variant="success" onDismiss={() => setToast(null)} />}

      {notifications.length === 0 ? (
        <EmptyStateCard
          title="No attendance notifications"
          description="School-issued absence alerts and attendance updates for your linked children will appear here."
        />
      ) : (
        <div className="flex flex-col gap-gutter-md">
          {notifications.map((notif) => {
            const badgeClass =
              notif.type === 'ABSENCE_ALERT'
                ? 'bg-absent-container text-on-absent-container'
                : 'bg-late-container text-on-late-container';
            return (
              <article
                key={notif.id}
                className={`bg-light-surface-container-lowest border rounded-md p-gutter-lg flex flex-col gap-gutter-sm ${
                  notif.read ? 'border-light-outline-variant' : 'border-light-primary'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                  <div className="flex items-center gap-gutter-sm">
                    <span className={`inline-flex items-center px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm font-semibold ${badgeClass}`}>
                      {notif.title}
                    </span>
                    <span className="font-label text-label-sm font-semibold text-light-on-surface">
                      {notif.studentName}
                    </span>
                    <span className="font-body text-body-sm text-light-on-surface-variant">
                      {notif.className}
                    </span>
                  </div>

                  <div className="flex items-center gap-gutter-md">
                    <span className="font-mono text-mono-md text-light-on-surface-variant tabular-nums">
                      {formatSchoolDate(notif.date)}
                    </span>
                    {!notif.read ? (
                      <button
                        type="button"
                        onClick={() => handleMarkRead(notif.id)}
                        className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded border border-light-outline-variant font-label text-label-sm font-semibold text-light-primary hover:bg-light-surface-container-low"
                      >
                        <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Mark as read</span>
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-gutter-xs font-label text-label-sm text-light-on-surface-variant">
                        <Check className="w-3.5 h-3.5 text-present" aria-hidden="true" />
                        <span>Read</span>
                      </span>
                    )}
                  </div>
                </div>

                <p className="font-body text-body-md text-light-on-surface">
                  {notif.message}
                </p>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {notif.guidance}
                </p>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
