import { useCallback, useEffect, useState } from 'react';
import { apiFetch, formatAuditTimestamp } from '../../lib/api';
import { EmptyStateCard, ErrorStateCard, TableSkeleton } from '../../components/StateViews';
import type { AuditEvent } from '../../types';

interface AdminAuditPageProps {
  actionFilter: string;
}

export function AdminAuditPage({ actionFilter }: AdminAuditPageProps) {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAudit = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ events: AuditEvent[] }>('/api/admin/audit');
      setEvents(res.events);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load audit trail.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAudit();
  }, [loadAudit]);

  if (loading) return <TableSkeleton rows={5} />;
  if (error) return <ErrorStateCard message={error} onRetry={loadAudit} />;

  const filtered = events.filter((ev) => !actionFilter || ev.action === actionFilter);

  if (filtered.length === 0) {
    return (
      <EmptyStateCard
        title="No matching audit events"
        description="No operational audit events match the selected event type filter."
      />
    );
  }

  function badgeClass(action: string): string {
    if (action === 'ATTENDANCE_CORRECTED') {
      return 'bg-late-container text-on-late-container';
    }
    if (action === 'GUARDIAN_LINK_CREATED' || action === 'ATTENDANCE_SUBMITTED') {
      return 'bg-present-container text-on-present-container';
    }
    if (action === 'GUARDIAN_LINK_REVOKED' || action === 'AUTHORIZATION_DENIED' || action === 'USER_LOGIN_FAILURE') {
      return 'bg-absent-container text-on-absent-container';
    }
    return 'bg-light-surface-container text-light-on-surface';
  }

  return (
    <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-x-auto">
      <table className="w-full text-left border-collapse">
        <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
          <tr>
            <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
              Timestamp
            </th>
            <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
              Event
            </th>
            <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
              Actor
            </th>
            <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-sm font-semibold text-light-on-surface-variant">
              Target &amp; reason
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-light-surface-container">
          {filtered.map((ev) => (
            <tr key={ev.id} className="hover:bg-light-surface-container-low transition-colors duration-100">
              <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-light-on-surface-variant tabular-nums whitespace-nowrap">
                {formatAuditTimestamp(ev.timestamp)}
              </td>
              <td className="px-gutter-lg py-gutter-md">
                <span className={`px-gutter-sm py-gutter-xs rounded font-mono text-mono-md whitespace-nowrap ${badgeClass(ev.action)}`}>
                  {ev.action}
                </span>
              </td>
              <td className="px-gutter-lg py-gutter-md font-body text-body-md text-light-on-surface whitespace-nowrap">
                {ev.actorName} ({ev.actorRole})
              </td>
              <td className="px-gutter-lg py-gutter-md font-body text-body-md text-light-on-surface-variant">
                {ev.summary}
                {ev.reason ? ` · ${ev.reason}` : ''}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
