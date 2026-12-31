export const PULSE_PLATFORMS = ['Amazon', 'Flipkart', 'Meesho', 'Myntra'] as const;
export type PulsePlatform = typeof PULSE_PLATFORMS[number];
export type PulseRow = { platform: PulsePlatform; units: number | null };

type Entry = {
  accountId?: string;
  platform?: string;
  summary?: { orders?: { totalOrders?: number } } | null;
};

/** Reconciliation's totalOrders is SUM(quantity), not a count of distinct order IDs.
 * Keep missing combinations unknown, rather than manufacturing a zero or a leader. */
export function getPulseRows(accountIds: readonly string[], entries: readonly Entry[]): PulseRow[] {
  const accounts = Array.from(new Set(accountIds.filter(Boolean)));
  return PULSE_PLATFORMS.map((platform) => {
    if (!accounts.length) return { platform, units: null };
    let units = 0;
    for (const accountId of accounts) {
      const matches = entries.filter((entry) => entry.accountId === accountId && entry.platform === platform);
      const count = matches[0]?.summary?.orders?.totalOrders;
      if (matches.length !== 1 || typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) {
        return { platform, units: null };
      }
      units += count;
    }
    return { platform, units: Number.isSafeInteger(units) ? units : null };
  });
}

export function summarizePulse(rows: readonly PulseRow[]) {
  const valid = rows.length === PULSE_PLATFORMS.length && PULSE_PLATFORMS.every((platform) =>
    rows.filter((row) => row.platform === platform && row.units !== null &&
      Number.isSafeInteger(row.units) && row.units >= 0).length === 1
  );
  const ranked = [...rows].sort((a, b) => (b.units ?? -1) - (a.units ?? -1));
  const sum = valid ? ranked.reduce((n, row) => n + (row.units ?? 0), 0) : null;
  const total = sum !== null && Number.isSafeInteger(sum) ? sum : null;
  const leaders = total !== null && total > 0 ? ranked.filter((r) => r.units === ranked[0].units) : [];
  return { total, ranked, leaders };
}

export function pulseShare(units: number | null, total: number | null) {
  return units === null || total === null ? null : total > 0 ? (units / total) * 100 : 0;
}
