// Engine mode (#engine): the Mac app loads this page in a hidden web view and calls these to draw
// PDFs with the same code the signers' page and the server use. Nothing is shown and nothing is sent.
//
//   await window.fillAndSignEngine.build({ pdf_base64, boxes, values, images, photos, markups })
//       -> base64 PDF: answers, signatures, photos and formulas drawn (place.js), then markups.
//          images: { signer1: { signature: b64, initials: b64 }, ... }  photos: { BoxKey: [b64] }
//   await window.fillAndSignEngine.markup({ pdf_base64, markups })
//       -> base64 PDF with the markups printed into the pages (markup.js).
import * as PDFLib from "../vendor/pdf-lib.esm.min.js";
import { buildPdf } from "./place.js";
import { drawMarkups } from "./markup.js";

const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function toB64(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}

async function withMarkups(bytes, markups) {
  if (!markups?.length) return bytes;
  const doc = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true });
  await drawMarkups(PDFLib, doc, markups);
  return doc.save();
}

export function installEngine() {
  window.fillAndSignEngine = {
    async build(p) {
      const images = {};
      for (const [role, kinds] of Object.entries(p.images ?? {}))
        for (const [kind, s] of Object.entries(kinds ?? {})) if (s) (images[role] ??= {})[kind] = fromB64(s);
      const photos = Object.fromEntries(Object.entries(p.photos ?? {}).map(([k, list]) => [k, list.map(fromB64)]));
      const bytes = await buildPdf(PDFLib, { pdfBytes: fromB64(p.pdf_base64), boxes: p.boxes ?? [], values: p.values ?? {}, photos, images });
      return toB64(await withMarkups(bytes, p.markups));
    },
    async markup(p) {
      return toB64(await withMarkups(fromB64(p.pdf_base64), p.markups));
    },
  };
  document.title = "engine";
}
