import { env } from '../config/env.ts';

export function formatTime12h(date: Date, timeZone = 'America/Los_Angeles'): string {
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone,
  });
}

export function isValidIsoDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function isWeekend(dateStr: string): boolean {
  const d = new Date(`${dateStr}T12:00:00Z`);
  const day = d.getUTCDay();
  return day === 0 || day === 6;
}

export function validateAttendanceDate(dateStr: string, maxDate = env.schoolDateMax): string | null {
  if (!isValidIsoDate(dateStr)) {
    return 'Attendance date must be a valid YYYY-MM-DD date.';
  }
  if (dateStr > maxDate) {
    return 'Attendance cannot be submitted for future dates.';
  }
  if (isWeekend(dateStr)) {
    return 'Selected date is a school weekend/holiday. Select a scheduled school day.';
  }
  return null;
}

export function calculateAttendanceRate(attended: number, eligible: number): number {
  if (eligible <= 0) return 100;
  return Math.round((attended / eligible) * 1000) / 10;
}
