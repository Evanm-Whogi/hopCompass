// Shared by the scheduler process and the app, so the footer's "next import" matches what the scheduler does.
export function nextWeeklySync(now) {
  const next = new Date(now);
  next.setUTCHours(3, 0, 0, 0);
  next.setUTCDate(next.getUTCDate() + ((8 - next.getUTCDay()) % 7));
  if (next <= now) next.setUTCDate(next.getUTCDate() + 7);
  return next;
}

// True when no import has run since the most recent Monday 03:00 UTC slot, so a restart only imports if the weekly one was missed.
export function weeklySyncDue(lastImportAt, now) {
  if (!lastImportAt) return true;
  const lastSlot = nextWeeklySync(now).getTime() - 7 * 86_400_000;
  return new Date(lastImportAt).getTime() < lastSlot;
}
