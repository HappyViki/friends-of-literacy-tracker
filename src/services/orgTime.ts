// The organization's calendar. Reports and the Excel export count days and months in the
// organization's time zone, so an 8 PM visit in Knoxville stays on its own day instead of moving
// to the next one (the database clock is UTC).
//
// The SQL fragments use a `:tz` placeholder; pass ORG_TIMEZONE for it.

/** IANA time zone, e.g. "America/New_York". Set ORG_TIMEZONE to change it. */
export const ORG_TIMEZONE = checkTimeZone(process.env.ORG_TIMEZONE || "America/New_York");

function checkTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
  } catch {
    throw new Error(`ORG_TIMEZONE "${tz}" is not a time zone. Use a name like America/New_York.`);
  }
  return tz;
}

/** The local calendar day of a timestamptz column, as a date. */
export const localDay = (col: string) => `(${col} at time zone :tz)::date`;

/** "YYYY-MM" of a timestamptz column, in local time. */
export const localMonth = (col: string) => `to_char(${col} at time zone :tz, 'YYYY-MM')`;

/** Before the end of the local day :to (no limit when :to is null). */
export const beforeEndOf = (col: string) => `(:to::date is null or ${col} < ((:to::date + 1)::timestamp at time zone :tz))`;

/**
 * Between local midnight on :from and the end of the local day :to, both inclusive and optional.
 * Compares the raw column so its indexes still apply.
 */
export const inLocalRange = (col: string) =>
  `(:from::date is null or ${col} >= (:from::date::timestamp at time zone :tz)) and ${beforeEndOf(col)}`;

/**
 * The same instant shifted so its UTC clock shows the local clock time. For SQL functions that read
 * the date in UTC, such as child_age_bracket(): pass localWallClock(col) to get the local date.
 */
export const localWallClock = (col: string) => `((${col} at time zone :tz) at time zone 'UTC')`;
