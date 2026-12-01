// Editing and removing adults and children, through the real API app (staff auth included).
// Neon Auth is replaced by a local signing key served as a JWKS; the database is a throwaway local
// Postgres (see helpers/localDb.ts).
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { after, before, describe, test } from "node:test";
import { SignJWT, exportJWK, generateKeyPair } from "jose";
import { freshDatabase, skipWithoutDb } from "./helpers/localDb.ts";

const FAMILY = "00000000-0000-4000-8000-0000000000f1";
const OTHER_FAMILY = "00000000-0000-4000-8000-0000000000f2";
const ANA = "00000000-0000-4000-8000-0000000000a1";
const BEN = "00000000-0000-4000-8000-0000000000a2";
const OLGA = "00000000-0000-4000-8000-0000000000a3"; // other family
const LUZ = "00000000-0000-4000-8000-0000000000c1"; // has books
const MATEO = "00000000-0000-4000-8000-0000000000c2"; // no books

describe("edit or remove an adult or child", { skip: skipWithoutDb }, () => {
  let server: Server;
  let pool: import("pg").Pool;
  let app: typeof import("../src/api/index.ts").default;
  let sign: (email: string, verified?: boolean) => Promise<string>;

  before(async () => {
    const { publicKey, privateKey } = await generateKeyPair("RS256");
    const jwk = { ...(await exportJWK(publicKey)), kid: "test", alg: "RS256" };
    server = createServer((_, res) => res.end(JSON.stringify({ keys: [jwk] })));
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    process.env.NEON_AUTH_JWKS_URL = `${origin}/jwks`;
    process.env.NEON_AUTH_BASE_URL = `${origin}/auth`;
    sign = (email, verified = true) =>
      new SignJWT({ email, emailVerified: verified })
        .setProtectedHeader({ alg: "RS256", kid: "test" })
        .setSubject(`user-${email}`)
        .setIssuer(origin)
        .setExpirationTime("5m")
        .sign(privateKey);

    await freshDatabase("families");
    ({ pool } = await import("../src/api/db.ts"));
    app = (await import("../src/api/index.ts")).default;

    await pool.query(`insert into staff_members (email, role, added_by) values ('staff@example.org', 'staff', 'test')`);
    await pool.query(`insert into staff_members (email, role, active, added_by) values ('gone@example.org', 'staff', false, 'test')`);
    await pool.query(`insert into locations (id, code, name) values (1, 'MAPL', 'Maple Library')`);
    for (const h of [FAMILY, OTHER_FAMILY]) {
      await pool.query(`insert into households (id, zip_code, home_location_id, created_by) values ($1, '37917', 1, 'test')`, [h]);
    }
    await pool.query(
      `insert into guardians (id, household_id, first_name, email, phone) values
         ($1, $4, 'Ana', 'ana@example.com', null), ($2, $4, 'Ben', null, '+18655550101'), ($3, $5, 'Olga', 'olga@example.com', null)`,
      [ANA, BEN, OLGA, FAMILY, OTHER_FAMILY],
    );
    await pool.query(
      `insert into children (id, household_id, first_name, birth_year) values ($1, $3, 'Luz', 2019), ($2, $3, 'Mateo', 2021)`,
      [LUZ, MATEO, FAMILY],
    );
    await pool.query(`insert into books (isbn, title, source, category, category_model) values ('9780000000001', 'Test Book', 'manual', 'Fiction', 'manual')`);
    await pool.query(`insert into distributions (id, household_id, location_id, created_by) values (1, $1, 1, 'test')`, [FAMILY]);
    await pool.query(`insert into distribution_items (distribution_id, isbn, condition, child_id) values (1, '9780000000001', 'new', $1)`, [LUZ]);
  });
  after(async () => {
    await pool?.end();
    server?.close();
  });

  async function call(method: string, path: string, opts: { as?: string | null; json?: unknown; verified?: boolean } = {}) {
    const as = opts.as === undefined ? "staff@example.org" : opts.as;
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (as) headers.Authorization = `Bearer ${await sign(as, opts.verified)}`;
    const res = await app.request(`/api${path}`, { method, headers, body: opts.json === undefined ? undefined : JSON.stringify(opts.json) });
    return { status: res.status, body: (await res.json()) as Record<string, any> };
  }
  const adultBody = { firstName: "Ana", lastName: "Ruiz", email: "ana.ruiz@example.com", phone: null, contactConsent: true };

  describe("only staff can use the new routes", () => {
    const routes: [string, string, unknown?][] = [
      ["PATCH", `/households/${FAMILY}/guardians/${ANA}`, adultBody],
      ["DELETE", `/households/${FAMILY}/guardians/${BEN}`],
      ["PATCH", `/households/${FAMILY}/children/${MATEO}`, { firstName: "Mateo", birthYear: 2021 }],
      ["DELETE", `/households/${FAMILY}/children/${MATEO}`],
    ];
    for (const [method, path, json] of routes) {
      test(`${method} ${path.replace(/[0-9a-f-]{36}/g, ":id")}`, async () => {
        assert.equal((await call(method, path, { as: null, json })).status, 401, "no sign-in");
        assert.equal((await call(method, path, { as: "stranger@example.org", json })).status, 403, "not on the staff list");
        assert.equal((await call(method, path, { as: "gone@example.org", json })).status, 403, "access removed");
        assert.equal((await call(method, path, { verified: false, json })).status, 403, "email not verified");
      });
    }
    test("nothing changed", async () => {
      const { rows } = await pool.query(`select count(*)::int as n from guardians where household_id = $1`, [FAMILY]);
      assert.equal(rows[0].n, 2);
      const kids = await pool.query(`select count(*)::int as n from children where household_id = $1`, [FAMILY]);
      assert.equal(kids.rows[0].n, 2);
    });
  });

  test("staff correct an adult's details", async () => {
    const { status, body } = await call("PATCH", `/households/${FAMILY}/guardians/${ANA}`, { json: adultBody });
    assert.equal(status, 200);
    const ana = body.guardians.find((g: { id: string }) => g.id === ANA);
    assert.deepEqual([ana.lastName, ana.email, ana.contactConsent], ["Ruiz", "ana.ruiz@example.com", true]);
  });

  test("an adult can't take another family's email", async () => {
    const { status, body } = await call("PATCH", `/households/${FAMILY}/guardians/${ANA}`, { json: { ...adultBody, email: "OLGA@example.com" } });
    assert.equal(status, 409);
    assert.match(body.error, /another family/);
  });

  test("an adult needs an email or a phone", async () => {
    const { status } = await call("PATCH", `/households/${FAMILY}/guardians/${ANA}`, { json: { ...adultBody, email: null } });
    assert.equal(status, 400);
  });

  test("an adult from another family is not found through this family", async () => {
    const { status } = await call("DELETE", `/households/${FAMILY}/guardians/${OLGA}`);
    assert.equal(status, 404);
    const { rows } = await pool.query(`select 1 from guardians where id = $1`, [OLGA]);
    assert.equal(rows.length, 1);
  });

  test("removing an adult works while another adult remains, but never the last one", async () => {
    const first = await call("DELETE", `/households/${FAMILY}/guardians/${BEN}`);
    assert.equal(first.status, 200);
    assert.deepEqual(first.body.guardians.map((g: { id: string }) => g.id), [ANA]);
    const last = await call("DELETE", `/households/${FAMILY}/guardians/${ANA}`);
    assert.equal(last.status, 409);
    assert.equal(last.body.details.code, "last_adult");
    const { rows } = await pool.query(`select 1 from guardians where id = $1`, [ANA]);
    assert.equal(rows.length, 1);
  });

  test("a child who received books can't be removed, and keeps their books", async () => {
    const { status, body } = await call("DELETE", `/households/${FAMILY}/children/${LUZ}`);
    assert.equal(status, 409);
    assert.equal(body.details.code, "child_has_books");
    const { rows } = await pool.query(`select child_id from distribution_items where distribution_id = 1`);
    assert.equal(rows[0].child_id, LUZ);
  });

  test("a child with books can still be corrected", async () => {
    const { status, body } = await call("PATCH", `/households/${FAMILY}/children/${LUZ}`, { json: { firstName: "Lucía", birthYear: 2019, birthMonth: 4 } });
    assert.equal(status, 200);
    const luz = body.children.find((c: { id: string }) => c.id === LUZ);
    assert.deepEqual([luz.firstName, luz.birthYear, luz.birthMonth], ["Lucía", 2019, 4]);
  });

  test("a child added by mistake (no books) can be removed", async () => {
    const { status, body } = await call("DELETE", `/households/${FAMILY}/children/${MATEO}`);
    assert.equal(status, 200);
    assert.deepEqual(body.children.map((c: { id: string }) => c.id), [LUZ]);
  });

  test("a malformed id is a plain 404", async () => {
    const { status, body } = await call("DELETE", `/households/${FAMILY}/children/not-a-child`);
    assert.equal(status, 404);
    assert.equal(body.error, "That child isn't in this family");
  });
});
