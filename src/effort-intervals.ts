export type Clock = () => Date;

export const systemClock: Clock = () => new Date();

export type EffortRange =
  | "hour"
  | "day"
  | "week"
  | "month"
  | "quarter"
  | "year"
  | "total"
  | "last24h"
  | "last7d"
  | "last30d"
  | "last90d"
  | "last365d";

export type EffortIntervalUnit =
  | "minute"
  | "hour"
  | "day"
  | "week"
  | "month"
  | "year";

export interface EffortRangeBounds {
  startDate: Date;
  endDate: Date;
}

function pad(value: number, length = 2): string {
  return String(value).padStart(length, "0");
}

export function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}`;
}

export function startOfLocalDay(date: Date): Date {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  return start;
}

export function isDifferentLocalDay(a: Date, b: Date): boolean {
  return localDateKey(a) !== localDateKey(b);
}

export function startOfLocalWeek(date: Date): Date {
  const start = startOfLocalDay(date);
  start.setDate(start.getDate() - start.getDay());
  return start;
}

export function startOfLocalMonth(date: Date): Date {
  const start = startOfLocalDay(date);
  start.setDate(1);
  return start;
}

export function startOfLocalQuarter(date: Date): Date {
  const start = startOfLocalMonth(date);
  start.setMonth(Math.floor(start.getMonth() / 3) * 3);
  return start;
}

export function startOfLocalYear(date: Date): Date {
  const start = startOfLocalMonth(date);
  start.setMonth(0);
  return start;
}

export function startOfEffortInterval(
  date: Date,
  interval: EffortIntervalUnit
): Date {
  switch (interval) {
    case "minute": {
      const start = new Date(date);
      start.setSeconds(0, 0);
      return start;
    }
    case "hour": {
      const start = new Date(date);
      start.setMinutes(0, 0, 0);
      return start;
    }
    case "day":
      return startOfLocalDay(date);
    case "week":
      return startOfLocalWeek(date);
    case "month":
      return startOfLocalMonth(date);
    case "year":
      return startOfLocalYear(date);
  }
}

export function effortIntervalKey(
  date: Date,
  interval: EffortIntervalUnit
): string {
  switch (interval) {
    case "minute": {
      const start = startOfEffortInterval(date, interval);
      return `${localDateKey(start)}T${pad(start.getHours())}:${pad(
        start.getMinutes()
      )}`;
    }
    case "hour": {
      const start = startOfEffortInterval(date, interval);
      return `${localDateKey(start)}T${pad(start.getHours())}`;
    }
    case "day":
      return localDateKey(date);
    case "week":
      return localDateKey(startOfLocalWeek(date));
    case "month": {
      const start = startOfLocalMonth(date);
      return `${start.getFullYear()}-${pad(start.getMonth() + 1)}`;
    }
    case "year":
      return String(startOfLocalYear(date).getFullYear());
  }
}

export function effortRangeBounds(
  range: EffortRange,
  clock: Clock
): EffortRangeBounds {
  const now = clock();
  const endDate = new Date(now);
  let startDate = new Date(now);

  switch (range) {
    case "hour":
      startDate.setHours(startDate.getHours() - 1);
      break;
    case "day":
      startDate = startOfLocalDay(now);
      break;
    case "week":
      startDate = startOfLocalWeek(now);
      break;
    case "month":
      startDate = startOfLocalMonth(now);
      break;
    case "quarter":
      startDate = startOfLocalQuarter(now);
      break;
    case "year":
      startDate = startOfLocalYear(now);
      break;
    case "last24h":
      startDate = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      break;
    case "last7d":
      startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      break;
    case "last30d":
      startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      break;
    case "last90d":
      startDate = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
      break;
    case "last365d":
      startDate = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
      break;
    case "total":
      startDate = new Date(0);
      break;
  }

  return { startDate, endDate };
}

export interface EffortSessionLike {
  start: string;
  metrics: {
    wordCount: number;
  };
}

export function collectEffortSessions<Session extends EffortSessionLike>(
  database: Record<string, Session[]>,
  range: EffortRange,
  clock: Clock
): Session[] {
  const { startDate, endDate } = effortRangeBounds(range, clock);
  return collectEffortSessionsBetween(database, startDate, endDate);
}

export function collectEffortSessionsBetween<Session extends EffortSessionLike>(
  database: Record<string, Session[]>,
  startDate: Date,
  endDate: Date
): Session[] {
  const sessions: Session[] = [];

  for (const bucket of Object.values(database)) {
    for (const session of bucket) {
      const start = new Date(session.start);
      if (start >= startDate && start <= endDate) {
        sessions.push(session);
      }
    }
  }

  return sessions;
}

export function effortSessionTotal(
  sessions: EffortSessionLike[],
  pendingEffort = 0
): number {
  return (
    sessions.reduce((sum, session) => sum + session.metrics.wordCount, 0) +
    pendingEffort
  );
}

export function highestEffortDay<Session extends EffortSessionLike>(
  database: Record<string, Session[]>,
  range: EffortRange,
  clock: Clock
): { date: string; count: number } | null {
  const { startDate, endDate } = effortRangeBounds(range, clock);
  const totals = new Map<string, number>();

  for (const bucket of Object.values(database)) {
    for (const session of bucket) {
      const start = new Date(session.start);
      if (start < startDate || start > endDate) continue;

      const key = localDateKey(start);
      totals.set(key, (totals.get(key) ?? 0) + session.metrics.wordCount);
    }
  }

  let highest: { date: string; count: number } | null = null;
  for (const [date, count] of totals) {
    if (!highest || count > highest.count) {
      highest = { date, count };
    }
  }

  return highest;
}
