import type {
  Clock,
  EffortIntervalUnit,
  EffortRange,
} from "./effort-intervals.ts";
import {
  collectEffortSessions,
  collectEffortSessionsBetween,
  effortIntervalKey,
  effortRangeBounds,
  effortSessionTotal,
  highestEffortDay,
} from "./effort-intervals.ts";
import type { EffortSessionLike } from "./effort-intervals.ts";

export type AverageIntervalUnit = EffortIntervalUnit | "session";

export function formatEffortNumber(value: number): string {
  if (value < 1000) return value.toString();
  if (value < 10000) return (value / 1000).toFixed(1) + "k";
  if (value < 1000000) return Math.round(value / 1000) + "k";
  return (value / 1000000).toFixed(1) + "m";
}

export function formatEffortNumberWithCommas(value: number): string {
  return value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function totalEffort<Session extends EffortSessionLike>(
  sessions: Session[],
  pendingEffort = 0
): number {
  return effortSessionTotal(sessions, pendingEffort);
}

export function activeEffortAverage<
  Session extends EffortSessionLike & { session: string },
>(
  sessions: Session[],
  options: {
    pendingEffort?: number;
    averageInterval: AverageIntervalUnit;
    clock: Clock;
    currentSessionId?: string;
  }
): number {
  const pendingEffort = options.pendingEffort ?? 0;
  const totalWords = effortSessionTotal(sessions, pendingEffort);
  const activeIntervals = new Set<string>();
  const averageInterval = options.averageInterval;

  if (averageInterval === "session") {
    for (const session of sessions) {
      activeIntervals.add(session.session);
    }
  } else {
    for (const session of sessions) {
      activeIntervals.add(
        effortIntervalKey(new Date(session.start), averageInterval)
      );
    }
  }

  if (pendingEffort > 0) {
    if (averageInterval === "session") {
      activeIntervals.add(
        options.currentSessionId ?? `pending:${options.clock().getTime()}`
      );
    } else {
      activeIntervals.add(effortIntervalKey(options.clock(), averageInterval));
    }
  }

  const count = activeIntervals.size || 1;
  return Math.round(totalWords / count);
}

export function effortPace<Session extends EffortSessionLike>(
  database: Record<string, Session[]>,
  range: EffortRange,
  options: {
    pendingEffort?: number;
    clock: Clock;
  }
): number {
  const pendingEffort = options.pendingEffort ?? 0;
  const { startDate } = effortRangeBounds(range, options.clock);

  const previousBounds = effortRangeBounds(
    range,
    () => new Date(startDate.getTime() - 1)
  );
  const currentSessions = collectEffortSessions(
    database,
    range,
    options.clock
  );
  const previousSessions = collectEffortSessionsBetween(
    database,
    previousBounds.startDate,
    previousBounds.endDate
  );

  const currentTotal = effortSessionTotal(currentSessions, pendingEffort);
  const previousTotal = effortSessionTotal(previousSessions);

  if (previousTotal === 0) {
    return currentTotal;
  }

  return currentTotal - previousTotal;
}

export function highestEffortDayInDatabase<Session extends EffortSessionLike>(
  database: Record<string, Session[]>,
  range: EffortRange,
  clock: Clock
): { date: string; count: number } | null {
  return highestEffortDay(database, range, clock);
}
