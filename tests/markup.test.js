import { test } from "node:test";
import assert from "node:assert/strict";
import * as PDFLib from "../vendor/pdf-lib.esm.min.js";
import { drawMarkups, frame } from "../js/markup.js";

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";

test("draws every markup kind, keeps form fields", async () => {
  const doc = await PDFLib.PDFDocument.create();
  const page = doc.addPage([612, 792]);
  doc.getForm().createTextField("name").addToPage(page, { x: 50, y: 700, width: 200, height: 20 });
  const rot = doc.addPage([612, 792]);
  rot.setRotation(PDFLib.degrees(90));
  const base = { page: 0, x: 100, y: 400, width: 120, height: 40, color: [0.1, 0.2, 0.6], line_width: 2 };
  const markups = ["whiteout", "blackout", "highlight", "rect", "ellipse", "check", "cross"].map((kind) => ({ ...base, kind }));
  markups.push({ ...base, kind: "text", text: "José Muñoz\nline two ✓", font_size: 11 });
  markups.push({ ...base, kind: "image", image_base64: PNG });
  markups.push({ ...base, kind: "draw", points: [[10, 10], [20, 30], [40, 35]] });
  markups.push({ ...base, kind: "arrow", points: [[300, 300], [400, 350]] });
  markups.push({ ...base, kind: "line", points: [[300, 200], [400, 200]] });
  markups.push({ ...base, page: 1, kind: "text", text: "Rotated page" });
  markups.push({ ...base, page: 7, kind: "text", text: "no such page" }, { ...base, kind: "bogus" });
  await drawMarkups(PDFLib, doc, markups);
  const again = await PDFLib.PDFDocument.load(await doc.save());
  assert.equal(again.getPageCount(), 2);
  assert.equal(again.getForm().getFields().length, 1);
});

test("frame maps what you see to page points for each rotation", () => {
  const r = { x: 100, y: 200, w: 50, h: 20 };
  assert.deepEqual(frame(r, 0).at(0, 0), [100, 220]);
  assert.deepEqual(frame(r, 0).at(1, 1), [150, 200]);
  const f90 = frame(r, 90);
  assert.deepEqual([f90.W, f90.H], [20, 50]);
  assert.deepEqual(f90.at(0, 0), [100, 200]);
  assert.deepEqual(f90.at(1, 1), [150, 220]);
  assert.deepEqual(frame(r, 180).at(0, 0), [150, 200]);
  assert.deepEqual(frame(r, 270).at(0, 0), [150, 220]);
  assert.deepEqual(frame(r, 270).at(1, 1), [100, 200]);
});
