import assert from "node:assert/strict";
import { test } from "node:test";

// A fresh copy of the module per test (it reads ORG_TIMEZONE once, when loaded).
const load = (tag: string) => import(`../src/services/orgTime.ts?${tag}`) as Promise<typeof import("../src/services/orgTime.ts")>;

test("the organization's time zone defaults to Knoxville's (America/New_York)", async () => {
  delete process.env.ORG_TIMEZONE;
  const { ORG_TIMEZONE } = await load("default");
  assert.equal(ORG_TIMEZONE, "America/New_York");
});

test("a misspelled ORG_TIMEZONE fails loudly instead of silently using UTC", async () => {
  process.env.ORG_TIMEZONE = "America/Knoxvile";
  await assert.rejects(load("typo"), /not a time zone/);
  delete process.env.ORG_TIMEZONE;
});
