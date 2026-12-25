/**
 * Safe target achievement calculation.
 * Never returns NaN or Infinity; zero targets evaluate cleanly to 0%.
 */
export function calculateAchievementPct(actual: number, target: number): number {
  if (!Number.isFinite(actual) || !Number.isFinite(target) || target <= 0) {
    return 0;
  }
  return Math.round((actual / target) * 1000) / 10;
}

export function calculateRemaining(actual: number, target: number): number {
  if (!Number.isFinite(target) || target <= 0) return 0;
  return Math.max(0, target - (Number.isFinite(actual) ? actual : 0));
}

export function calculateConversionRate(issuedCount: number, totalLeads: number): number {
  if (!Number.isFinite(issuedCount) || !Number.isFinite(totalLeads) || totalLeads <= 0) {
    return 0;
  }
  return Math.round((issuedCount / totalLeads) * 1000) / 10;
}

export function formatCurrency(value: number | null | undefined): string {
  const num = Number.isFinite(value as number) ? Number(value) : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(num);
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getMonthLabel(month: number, year: number): string {
  const d = new Date(year, month - 1, 1);
  return d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
}

export function isSameMonthYear(iso: string | null | undefined, month: number, year: number): boolean {
  if (!iso) return false;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  return d.getMonth() + 1 === month && d.getFullYear() === year;
}
