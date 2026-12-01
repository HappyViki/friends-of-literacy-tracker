// Reports and the Excel export count days and months in the organization's time zone (Knoxville:
// America/New_York). Expected values are worked by hand from the clock, not from the SQL:
//   2026-01-16 01:00 UTC = Thu Jan 15, 8:00 PM EST  -> Jan 15
//   2026-02-01 03:30 UTC = Sat Jan 31, 10:30 PM EST -> January
//   2026-07-01 03:30 UTC = Tue Jun 30, 11:30 PM EDT -> June (daylight time, UTC-4)
// A child born February 2020 is 5 on Jan 31, 2026 (birthday month not reached) -> "3-5";
// read in UTC (Feb 1) they'd be 6 -> "6-8".
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { freshDatabase, skipWithoutDb } from "./helpers/localDb.ts";

describe("reports use the organization's time zone", { skip: skipWithoutDb }, () => {
  let pool: import("pg").Pool;
  let reports: typeof import("../src/services/reports.ts");
  let dataExport: typeof import("../src/services/dataExport.ts");

  before(async () => {
    delete process.env.ORG_TIMEZONE; // the default must be Knoxville's zone
    await freshDatabase("org_time");
    ({ pool } = await import("../src/api/db.ts"));
    reports = await import("../src/services/reports.ts");
    dataExport = await import("../src/services/dataExport.ts");

    await pool.query(`insert into locations (id, code, name) values (1, 'MAPL', 'Maple Library')`);
    await pool.query(`insert into households (id, zip_code, home_location_id, created_by, created_at)
                      values ('00000000-0000-4000-8000-000000000001', '37917', 1, 'test', '2025-12-01T15:00:00Z')`);
    await pool.query(`insert into guardians (household_id, first_name, email) values ('00000000-0000-4000-8000-000000000001', 'Ana', 'ana@example.com')`);
    await pool.query(`insert into children (id, household_id, first_name, birth_year, birth_month)
                      values ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-000000000001', 'Luz', 2020, 2)`);
    await pool.query(`insert into books (isbn, title, source, category, category_model) values ('9780000000001', 'Test Book', 'manual', 'Fiction', 'manual')`);
    const visits = ["2026-01-16T01:00:00Z", "2026-02-01T03:30:00Z", "2026-07-01T03:30:00Z"];
    for (const [i, at] of visits.entries()) {
      await pool.query(
        `insert into distributions (id, household_id, location_id, distributed_at, created_by)
         values ($1, '00000000-0000-4000-8000-000000000001', 1, $2, 'test')`,
        [i + 1, at],
      );
      await pool.query(
        `insert into distribution_items (distribution_id, isbn, condition, quantity, child_id)
         values ($1, '9780000000001', 'new', 1, '00000000-0000-4000-8000-0000000000c1')`,
        [i + 1],
      );
    }
  });
  after(async () => pool?.end());

  test("an 8 PM Eastern visit stays on its own day", async () => {
    const jan15 = await reports.summary({ from: "2026-01-15", to: "2026-01-15" });
    assert.equal((jan15.booksGivenAway as Record<string, unknown>).visits, 1);
    const jan16 = await reports.summary({ from: "2026-01-16", to: "2026-01-16" });
    assert.equal((jan16.booksGivenAway as Record<string, unknown>).visits, 0);
  });

  test("late-evening visits are grouped under their local month, in standard and daylight time", async () => {
    const all = await reports.summary({});
    assert.deepEqual(
      all.booksGivenAway.byMonth.map((m: Record<string, unknown>) => [m.month, m.books]),
      [["2026-01", 2], ["2026-06", 1]],
    );
  });

  test("a child's age bracket uses the local date of the visit", async () => {
    const jan31 = await reports.summary({ from: "2026-01-31", to: "2026-01-31" });
    assert.deepEqual(jan31.booksGivenAway.byChildAgeBracket, [{ age_bracket: "3-5", books: 1 }]);
  });

  test("survey coverage counts the visit on its local day", async () => {
    const jan15 = await reports.surveyCoverage({ from: "2026-01-15", to: "2026-01-15" });
    assert.equal(jan15.familiesVisited, 1);
    assert.equal(jan15.visits, 1);
  });

  test("the Excel export and the Reports page agree on the day", async () => {
    const ExcelJS = (await import("exceljs")).default;
    const { buffer } = await dataExport.workbook({ from: "2026-01-15", to: "2026-01-15" });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    const visits = wb.getWorksheet("Visits")!;
    // Excel date cells come back as midnight UTC of the calendar day.
    const dates = visits.getSheetValues().slice(2).map((r) => (r as unknown[])[2]);
    assert.deepEqual(dates.map((d) => (d instanceof Date ? d.toISOString().slice(0, 10) : d)), ["2026-01-15"]);
  });
});
