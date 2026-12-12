import { test } from "node:test";
import assert from "node:assert/strict";
import * as R from "../js/rules.js";
import * as PDFLib from "../vendor/pdf-lib.esm.min.js";
import { buildPdf } from "../js/place.js";

const b = (key, type, extra = {}) => ({ key, type, assignee: "signer1", required: true, sort_order: 0, page: 0, x: 50, y: 50, width: 100, height: 20, ...extra });

// A W-9 style form: 3a picks a checkbox, LLC asks a letter, SSN or EIN fill split boxes.
const boxes = [
  b("Box1", "dropdown", { question_only: true, options: [
    { en: "Individual", es: "Individuo", spot: "Box2" }, { en: "LLC", es: "LLC", spot: "Box3" }, { en: "Partnership", es: "Sociedad", spot: "Box4" }] }),
  b("Box2", "checkbox", { required: false }), b("Box3", "checkbox", { required: false }), b("Box4", "checkbox", { required: false }),
  b("Box5", "dropdown", { show_when: { box: "Box1", equals: "LLC" }, options: [{ en: "C corporation", es: "Corporación C", code: "C" }, { en: "Partnership", es: "Sociedad", code: "P" }] }),
  b("Box6", "checkbox", { required: false, show_when: { box: "Box1", equals: "LLC", any: ["LLC", "Partnership"] } }),
  b("Box7", "radio", { question_only: true, options: [{ en: "SSN", es: "SSN" }, { en: "EIN", es: "EIN" }] }),
  b("Box8", "text", { format_check: "ssn", show_when: { box: "Box7", equals: "SSN" } }),
  b("Box9", "text", { format_check: "ein", show_when: { box: "Box7", equals: "EIN" } }),
  b("Box10", "formula", { formula: "=MID(Box8,1,3)" }), b("Box11", "formula", { formula: "=MID(Box8,4,2)" }),
  b("Box12", "formula", { formula: "=RIGHT(Box8,4)" }), b("Box13", "formula", { formula: "=LEFT(Box9,2)" }),
];

test("SSN and EIN checks, stored digits, shown with dashes", () => {
  assert.ok(R.checkFormat("ssn", "123-45-6789") && R.checkFormat("ssn", "123 45 6789") && R.checkFormat("ein", "12-3456789"));
  assert.ok(!R.checkFormat("ssn", "12345678") && !R.checkFormat("ein", "12-345678a"));
  assert.equal(R.normalize(boxes[7], " 123-45-6789 "), "123456789");
  assert.equal(R.display(boxes[7], "123456789"), "123-45-6789");
  assert.equal(R.display(boxes[8], "123456789"), "12-3456789");
  assert.equal(R.answerError(boxes[8], "12-34"), "ein");
});

test("linked checkboxes are not questions and follow the choice", () => {
  const keys = R.visibleQuestions(boxes, "signer1", { Box1: "LLC", Box7: "SSN" }).map((x) => x.key);
  assert.deepEqual(keys, ["Box1", "Box5", "Box6", "Box7", "Box8"]);
  const v = R.withFormulas(boxes, { Box1: "LLC" });
  assert.deepEqual([v.Box2, v.Box3, v.Box4], ["Unchecked", "Checked", "Unchecked"]);
  const sub = R.submission(boxes, "signer1", { Box1: "Individual", Box7: "SSN", Box8: "123-45-6789" });
  assert.equal(sub.Box2, "Checked");
  assert.equal(sub.Box3, "Unchecked");
});

test("show-when any of", () => {
  const keys = (v) => R.visibleQuestions(boxes, "signer1", v).map((x) => x.key);
  assert.ok(keys({ Box1: "Partnership" }).includes("Box6"));
  assert.ok(!keys({ Box1: "Individual" }).includes("Box6"));
});

test("split boxes take the cleaned digits; hidden answers don't feed formulas", () => {
  let v = R.withFormulas(boxes, { Box7: "SSN", Box8: "012-34-5678", Box9: "98-7654321" });
  assert.deepEqual([v.Box10, v.Box11, v.Box12, v.Box13], ["012", "34", "5678", ""]);
  v = R.withFormulas(boxes, { Box7: "EIN", Box8: "012-34-5678", Box9: "98-7654321" });
  assert.deepEqual([v.Box10, v.Box13], ["", "98"]);
  const sub = R.submission(boxes, "signer1", { Box1: "Individual", Box7: "EIN", Box8: "012345678", Box9: "987654321" });
  assert.equal(sub.Box8, undefined);
  assert.equal(sub.Box10, undefined);
  assert.equal(sub.Box13, "98");
});

test("choices print their code", () => {
  assert.equal(R.choicePrint(boxes[4], "C corporation"), "C");
  assert.equal(R.choicePrint(boxes[0], "LLC"), "LLC");
});

test("PDF: comb fields, question only, squares, cross out", async () => {
  const doc = await PDFLib.PDFDocument.create();
  const page = doc.addPage([612, 792]);
  const f = doc.getForm().createTextField("ssn1");
  f.setMaxLength(3); f.enableCombing();
  f.addToPage(page, { x: 400, y: 700, width: 45, height: 20 });
  doc.getForm().createCheckBox("llc").addToPage(page, { x: 50, y: 650, width: 8, height: 8 });
  const list = [
    ...boxes.map((x) => x.key === "Box10" ? { ...x, pdf_field_name: "ssn1" } : x.key === "Box3" ? { ...x, pdf_field_name: "llc" } : x),
    b("Box20", "text", { squares: 9, x: 300, y: 600, width: 135 }),
    b("Box21", "checkbox", { width: 300, height: 10, y: 500 }),
  ];
  const out = await buildPdf(PDFLib, { pdfBytes: await doc.save(), boxes: list,
    values: { Box1: "LLC", Box5: "C corporation", Box7: "SSN", Box8: "123456789", Box20: "123-45-6789", Box21: "Checked" } });
  const back = await PDFLib.PDFDocument.load(out);
  assert.equal(back.getForm().getFields().length, 0);
});
