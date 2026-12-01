// Validation errors are shown to staff as they are, so they must read as plain sentences.
import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { HttpError, parse } from "../src/api/errors.ts";

const message = (schema: z.ZodType, input: unknown) => {
  try {
    parse(schema, input);
  } catch (e) {
    assert.ok(e instanceof HttpError);
    assert.equal(e.status, 400);
    return e.message;
  }
  assert.fail("expected a validation error");
};

test("missing and empty fields say they're required, with the field's everyday name", () => {
  const schema = z.object({ firstName: z.string().trim().min(1), zipCode: z.string() });
  assert.equal(message(schema, { firstName: " " }), "First name is required. ZIP code is required.");
});

test("a field inside a list names which one (counting from 1)", () => {
  const schema = z.object({ guardians: z.array(z.object({ email: z.string() })) });
  assert.equal(message(schema, { guardians: [{ email: "a@b.co" }, {}] }), "Adult 2, email is required.");
});

test("messages written for staff are kept as they are", () => {
  const schema = z.object({ zipCode: z.string().regex(/^\d{5}$/, "must be a 5-digit ZIP code") });
  assert.equal(message(schema, { zipCode: "379" }), "ZIP code must be a 5-digit ZIP code.");
});

test("limits, choices and formats in plain words", () => {
  assert.equal(message(z.object({ birthMonth: z.number().max(12) }), { birthMonth: 13 }), "Birth month must be at most 12.");
  assert.equal(message(z.object({ guardians: z.array(z.string()).max(4) }), { guardians: ["a", "b", "c", "d", "e"] }), "Adult can have at most 4.");
  assert.equal(message(z.object({ reason: z.enum(["lost", "replaced"]) }), { reason: "stolen" }), "Reason isn't one of the choices.");
  assert.equal(message(z.object({ from: z.iso.date() }), { from: "yesterday" }), "From isn't in the right format.");
  assert.equal(message(z.object({ quantity: z.number() }), { quantity: "two" }), "Quantity isn't the right kind of answer.");
});
