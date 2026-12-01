import type { ZodType } from "zod";

/** An error with an HTTP status and a message safe to show staff. */
export class HttpError extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409 | 502,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export function parse<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new HttpError(400, result.error.issues.map(plainIssue).join(" "), result.error.issues);
}

// Field names as staff know them. Anything not listed is split from camelCase ("birthYear" -> "birth year").
const FIELD: Record<string, string> = {
  zipCode: "ZIP code",
  locationId: "location",
  fromLocationId: "from location",
  toLocationId: "to location",
  preferredLanguage: "preferred language",
  isbn: "ISBN",
  guardians: "adult",
  children: "child",
  languages: "language",
};
const field = (key: string) => FIELD[key] ?? key.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();

type Issue = { code: string; path: PropertyKey[]; message: string; origin?: string; minimum?: unknown; maximum?: unknown };

/**
 * One validation problem as a sentence staff can act on, e.g. "Adult 2: email is not a valid email
 * address." Our own messages (written for staff) are kept; Zod's built-in wording is replaced.
 */
export function plainIssue(issue: Issue): string {
  const words: string[] = [];
  for (const [i, key] of issue.path.entries()) {
    if (typeof key === "number") continue;
    const next = issue.path[i + 1];
    words.push(typeof next === "number" ? `${field(String(key))} ${next + 1}` : field(String(key)));
  }
  const what = words.join(", ");
  const builtIn = /^(Too (small|big)|Invalid)/.test(issue.message);
  let problem = issue.message;
  if (builtIn) {
    const n = issue.minimum ?? issue.maximum;
    switch (issue.code) {
      case "too_small":
        problem =
          issue.origin === "string"
            ? n === 1 ? "is required" : `needs at least ${n} characters`
            : issue.origin === "array" ? `needs at least ${n}` : `must be at least ${n}`;
        break;
      case "too_big":
        problem = issue.origin === "string" ? `can be at most ${n} characters` : issue.origin === "array" ? `can have at most ${n}` : `must be at most ${n}`;
        break;
      case "invalid_type":
        // Zod doesn't include the input itself; its message ends "received undefined" when it's missing.
        problem = /received (undefined|null)$/.test(issue.message) ? "is required" : "isn't the right kind of answer";
        break;
      case "invalid_value":
        problem = "isn't one of the choices";
        break;
      case "invalid_format":
        problem = "isn't in the right format";
        break;
      default:
        problem = "isn't valid";
    }
  }
  const sentence = what ? `${what} ${problem}` : problem;
  return sentence[0].toUpperCase() + sentence.slice(1) + (/[.!?]$/.test(sentence) ? "" : ".");
}

/** Postgres error code, when the error came from the database. */
export function pgCode(err: unknown): string | undefined {
  const e = err as { code?: unknown; cause?: { code?: unknown } };
  const code = e?.code ?? e?.cause?.code;
  return typeof code === "string" ? code : undefined;
}
