import { test } from "node:test";
import assert from "node:assert/strict";
import * as R from "../js/rules.js";

const q = (key, extra) => ({ key, type: "text", assignee: "signer1", required: true, sort_order: 0, page: 0, x: 0, y: 0, width: 10, height: 10, ...extra });

test("format checks", () => {
  assert.ok(R.checkFormat("phone", "(713) 555-1234"));
  assert.ok(R.checkFormat("phone", "+1 713.555.1234"));
  assert.ok(!R.checkFormat("phone", "555-1234"));
  assert.ok(!R.checkFormat("phone", "(013) 555-1234"));
  assert.ok(R.checkFormat("email", "a.b@rescue.net"));
  assert.ok(!R.checkFormat("email", "a@b"));
  assert.ok(R.checkFormat("zip", "77002") && R.checkFormat("zip", "77002-1234"));
  assert.ok(!R.checkFormat("zip", "7700"));
  assert.ok(R.checkFormat("date", "2/29/2028") && R.checkFormat("date", "2026-12-11"));
  assert.ok(!R.checkFormat("date", "2/30/2026"));
});

test("normalize and display", () => {
  assert.equal(R.normalize({ type: "dollar" }, "$1,234.5"), "1234.50");
  assert.equal(R.display({ type: "dollar" }, "1234.50"), "$1,234.50");
  assert.equal(R.normalize({ type: "text", format_check: "phone" }, "713 555 1234"), "7135551234");
  assert.equal(R.display({ type: "text", format_check: "phone" }, "7135551234"), "(713) 555-1234");
  assert.equal(R.normalize({ type: "date" }, "1/5/2027"), "2027-01-05");
  assert.equal(R.display({ type: "date" }, "2027-01-05"), "01/05/2027");
  assert.equal(R.display({ type: "date_signed" }, "2026-12-11"), "12/11/2026");
});

test("show-when chains and checkbox default", () => {
  const boxes = [
    q("Box1", { type: "radio", options: [{ en: "Yes", es: "Sí" }, { en: "No", es: "No" }], sort_order: 0 }),
    q("Box2", { show_when: { box: "Box1", equals: "Yes" }, sort_order: 1 }),
    q("Box3", { type: "checkbox", show_when: { box: "Box1", equals: "Yes" }, sort_order: 2, required: false }),
    q("Box4", { show_when: { box: "Box3", equals: "Checked" }, sort_order: 3 }),
    q("Box5", { show_when: { box: "Box3", equals: "Unchecked" }, sort_order: 4 }),
    q("Box6", { assignee: "signer2" }),
    q("Box7", { assignee: "me" }),
    q("Box8", { type: "signature" }),
  ];
  const keys = (v) => R.visibleQuestions(boxes, "signer1", v).map((b) => b.key);
  assert.deepEqual(keys({}), ["Box1"]);
  assert.deepEqual(keys({ Box1: "Yes" }), ["Box1", "Box2", "Box3", "Box5"]);
  assert.deepEqual(keys({ Box1: "Yes", Box3: "Checked" }), ["Box1", "Box2", "Box3", "Box4"]);
  assert.deepEqual(keys({ Box1: "No", Box3: "Checked" }), ["Box1"]); // hidden parent hides child
});

test("show-when loop does not hang", () => {
  const boxes = [q("Box1", { show_when: { box: "Box2", equals: "x" } }), q("Box2", { show_when: { box: "Box1", equals: "x" } })];
  assert.deepEqual(R.visibleQuestions(boxes, "signer1", {}), []);
});

test("errors and submission", () => {
  const boxes = [
    q("Box1", { type: "radio", options: [{ en: "Yes", es: "Sí" }, { en: "No", es: "No" }] }),
    q("Box2", { show_when: { box: "Box1", equals: "Yes" } }),
    q("Box3", { format_check: "email", required: false, sort_order: 2 }),
    q("Box4", { type: "dollar", sort_order: 3 }),
    q("Box5", { type: "photo", sort_order: 4 }),
    q("Box6", { type: "formula", formula: "=Box4*2" }),
    q("Box7", { type: "checkbox", required: false, sort_order: 5 }),
  ];
  assert.deepEqual(R.formErrors(boxes, "signer1", { Box1: "Yes", Box3: "bad", Box4: "x" }),
    { Box2: "required", Box3: "email", Box4: "dollar", Box5: "required" });
  assert.deepEqual(R.formErrors(boxes, "signer1", { Box1: "No", Box4: "10" }, { Box5: 1 }), {});
  assert.deepEqual(R.submission(boxes, "signer1", { Box1: "No", Box2: "stale", Box4: "$10" }),
    { Box1: "No", Box4: "10.00", Box6: "$20.00", Box7: "Unchecked" });
  assert.deepEqual(R.progress(boxes, "signer1", { Box1: "No", Box4: "10" }, {}), { done: 3, total: 5 });
});

test("labels by language", () => {
  const b = q("Box1", { type: "radio", question_en: "Financing?", question_es: "¿Financiamiento?", options: [{ en: "Yes", es: "Sí" }] });
  assert.equal(R.questionText(b, "es"), "¿Financiamiento?");
  assert.equal(R.optionLabel(b, "Yes", "es"), "Sí");
  assert.equal(R.questionText({ ...b, question_es: "" }, "es"), "Financing?");
});

test("file boxes count uploads, are never submitted as values", async () => {
  const { answerError, submission, progress, fileNames, fileLimit } = await import("../js/rules.js");
  const f = { key: "Box20", type: "file", assignee: "signer1", required: true, page: 0, photo_count: 9 };
  assert.equal(answerError(f, "", 0), "required");
  assert.equal(answerError(f, "", 1), null);
  assert.deepEqual(submission([f], "signer1", { Box20: "x" }), {});
  assert.deepEqual(progress([f], "signer1", {}, { Box20: 2 }), { done: 1, total: 1 });
  assert.deepEqual(fileNames('["a.pdf","b.jpg"]'), ["a.pdf", "b.jpg"]);
  assert.deepEqual(fileNames("nope"), []);
  assert.equal(fileLimit(f), 5);
});
