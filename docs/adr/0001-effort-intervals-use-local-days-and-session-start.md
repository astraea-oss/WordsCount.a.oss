# Effort intervals use local days and session start times

WordsCount stores `database.json` with legacy UTC date keys, while users read totals by their local calendar day. We now compute Effort intervals from each Effort Session's `start` timestamp using local calendar days, rather than trusting the legacy bucket keys. This fixes UTC/local drift and keeps existing data intact; new writes still create local-day bucket keys as a storage index.

## Considered Options

- Continue using the legacy top-level date keys: rejected because old keys are UTC and range queries need local days.
- Rewrite historical buckets on load: rejected as a destructive migration for little benefit when `start` is already stored.
- Attribute a midnight-crossing session to its flush day: rejected because the flush time is incidental and `start` is the only precise timestamp stored with the session.

## Consequences

A single Effort Session that crosses midnight is counted in the local day where it started, even if most of its words were typed after midnight. The top-level `database.json` key is an index, not the source of truth for interval grouping.
