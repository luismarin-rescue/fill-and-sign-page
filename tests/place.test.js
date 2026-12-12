import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import * as PDFLib from "../vendor/pdf-lib.esm.min.js";
import { buildPdf, winAnsi } from "../js/place.js";

// 1x1 red PNG
const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==", "base64"));

async function samplePdf() {
  const doc = await PDFLib.PDFDocument.create();
  const page = doc.addPage([612, 792]);
  const form = doc.getForm();
  form.createTextField("owner").addToPage(page, { x: 50, y: 700, width: 200, height: 20 });
  form.createCheckBox("agree").addToPage(page, { x: 50, y: 660, width: 14, height: 14 });
  const rg = form.createRadioGroup("fin");
  rg.addOptionToPage("Yes", page, { x: 50, y: 620, width: 14, height: 14 });
  rg.addOptionToPage("No", page, { x: 90, y: 620, width: 14, height: 14 });
  return doc.save();
}

const b = (key, type, assignee, x, y, w, h, extra = {}) => ({ key, type, assignee, page: 0, x, y, width: w, height: h, required: true, ...extra });

test("builds a PDF with fields, text, checks, photos, signatures and waiting spots", async () => {
  const boxes = [
    b("Box1", "text", "signer1", 50, 700, 200, 20, { pdf_field_name: "owner" }),
    b("Box2", "checkbox", "signer1", 50, 660, 14, 14, { pdf_field_name: "agree" }),
    b("Box3", "radio", "signer1", 50, 620, 14, 14, { pdf_field_name: "fin", options: [{ en: "Yes" }, { en: "No" }] }),
    b("Box4", "dollar", "me", 300, 700, 100, 20),
    b("Box5", "formula", "signer1", 300, 660, 100, 20, { formula: "=Box4*2" }),
    b("Box6", "text", "signer1", 300, 500, 200, 80),
    b("Box7", "photo", "signer1", 50, 300, 300, 120, { photo_count: 3 }),
    b("Box8", "signature", "signer1", 50, 200, 180, 36),
    b("Box9", "signature", "signer2", 300, 200, 180, 36),
    b("Box10", "date_signed", "signer1", 50, 160, 100, 20),
    b("Box11", "checkbox", "signer1", 400, 620, 14, 14),
    b("Box12", "text", "signer2", 300, 160, 150, 20),
  ];
  const values = { Box1: "José Muñoz", Box2: "Checked", Box3: "Yes", Box4: "1500", Box6: "A long answer ".repeat(20), Box10: "2026-12-11", Box11: "Checked" };
  const out = await buildPdf(PDFLib, {
    pdfBytes: await samplePdf(), boxes, values,
    photos: { Box7: [PNG, PNG] }, images: { signer1: { signature: PNG } },
    waiting: { signer2: "Maria" }, highlight: "signer1",
  });
  assert.ok(out.length > 1000);
  const back = await PDFLib.PDFDocument.load(out);
  assert.equal(back.getForm().getFields().length, 0); // flattened
  if (process.env.SAVE_PDF) writeFileSync(process.env.SAVE_PDF, out);
});

test("final copy (as finish builds it): no waiting text, flattened, blank optional spots", async () => {
  const boxes = [
    b("Box1", "text", "signer1", 50, 700, 200, 20, { pdf_field_name: "owner" }),
    b("Box2", "text", "signer2", 300, 700, 200, 20, { required: false }),
    b("Box3", "photo", "signer1", 50, 300, 300, 120, { photo_count: 1 }),
    b("Box4", "signature", "signer2", 300, 200, 180, 36),
    b("Box5", "initials", "signer1", 50, 200, 60, 30),
  ];
  const out = await buildPdf(PDFLib, {
    pdfBytes: await samplePdf(), boxes, values: { Box1: "Ana López" },
    photos: { Box3: [PNG] }, images: { signer1: { initials: PNG }, signer2: { signature: PNG } },
  });
  const back = await PDFLib.PDFDocument.load(out);
  assert.equal(back.getForm().getFields().length, 0);
  assert.equal(back.getPageCount(), 1);
});

test("winAnsi keeps Spanish letters", () => {
  assert.equal(winAnsi("Sí, señor ¿qué? — 漢"), "Sí, señor ¿qué? — ?");
});

test("attached files become pages after the document, with labels", async () => {
  const doc = await PDFLib.PDFDocument.create();
  doc.addPage([612, 792]);
  const pdfBytes = await doc.save();
  const extra = await PDFLib.PDFDocument.create();
  extra.addPage([612, 792]); extra.addPage([612, 792]);
  const extraBytes = await extra.save();
  const boxes = [
    b("Box1", "file", "signer1", 50, 500, 300, 30, { photo_count: 3 }),
    b("Box2", "file", "signer1", 50, 700, 300, 30),
    b("Box3", "file", "signer2", 50, 300, 300, 30, { required: false }),
  ];
  const files = {
    Box1: [{ name: "COI.pdf", bytes: extraBytes }, { name: "license.png", bytes: PNG }, { name: "broken.pdf", bytes: Uint8Array.from([0x25, 0x50, 0x44, 0x46, 1, 2]) }],
    Box2: [{ name: "W-9.pdf", bytes: extraBytes }],
  };
  const out = await buildPdf(PDFLib, { pdfBytes, boxes, values: { Box1: "[]", Box2: "[]" }, files });
  const done = await PDFLib.PDFDocument.load(out);
  // 1 document page + W-9 (2, its box is higher on the page so it comes first) + COI (2) + photo (1) + unreadable note (1)
  assert.equal(done.getPageCount(), 7);
});
