// Writes tests/demo.pdf (2 pages) for the #demo click-through. Run: node tests/make-demo.js
import { writeFileSync } from "node:fs";
import * as PDFLib from "../vendor/pdf-lib.esm.min.js";

const doc = await PDFLib.PDFDocument.create();
const font = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
const bold = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
const labels = [
  [["Company name", 700], ["Phone", 660], ["Do you carry workers' comp?", 620], ["Policy number", 580], ["Monthly fee", 540], ["Months", 500], ["Total", 460],
    ["Photo of your ID", 380], ["I have read the safety rules", 250], ["Initials", 200], ["Date signed", 150]],
  [["Contractor signature", 700], ["Owner signature", 640]],
];
labels.forEach((rows, i) => {
  const page = doc.addPage([612, 792]);
  page.drawText(`Demo contractor packet, page ${i + 1}`, { x: 50, y: 750, size: 16, font: bold });
  for (const [text, y] of rows) page.drawText(text, { x: 50, y: y + 6, size: 11, font });
});
writeFileSync(new URL("./demo.pdf", import.meta.url), await doc.save());
