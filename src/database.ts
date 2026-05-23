export interface SessionData {
  schemaVersion: number;
  session: string;
  start: string;
  type: string;
  metrics: {
    wordCount: number;
    duration: number;
  };
}

export interface DatabaseSchema {
  [date: string]: SessionData[];
}

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNonNegativeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isValidDateKey(date: string): boolean {
  if (!DATE_KEY_PATTERN.test(date)) return false;

  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return false;

  return parsed.toISOString().startsWith(date);
}

export function isDatabaseSchema(value: unknown): value is DatabaseSchema {
  if (!isPlainObject(value)) return false;

  for (const [date, sessions] of Object.entries(value)) {
    if (!isValidDateKey(date) || !Array.isArray(sessions)) return false;

    for (const session of sessions) {
      if (!isPlainObject(session)) return false;

      const metrics = session.metrics;
      if (!isPlainObject(metrics)) return false;

      if (session.schemaVersion !== 1) return false;
      if (typeof session.session !== "string" || session.session.length === 0) {
        return false;
      }
      if (typeof session.start !== "string" || Number.isNaN(Date.parse(session.start))) {
        return false;
      }
      if (session.type !== "count") return false;
      if (!isFiniteNonNegativeNumber(metrics.wordCount)) return false;
      if (!isFiniteNonNegativeNumber(metrics.duration)) return false;
    }
  }

  return true;
}

export function parseDatabaseJson(text: string): DatabaseSchema {
  const parsed: unknown = JSON.parse(text);
  if (!isDatabaseSchema(parsed)) {
    throw new Error("Invalid WordsCount database schema");
  }

  return parsed;
}
