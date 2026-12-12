// Puts answers, signatures, checkmarks and photos onto the PDF with pdf-lib.
// No DOM: the signer's page uses it for View document, and finish (Phase 6) can import it
// in Deno to build the final flattened PDF the same way.
//
//   const bytes = await buildPdf(PDFLib, { pdfBytes, boxes, values, photos, images, files, waiting, highlight, labels })
//
// pdfBytes  original document (Uint8Array / ArrayBuffer)
// boxes     box rows (PDF points, origin bottom-left, page 0-based)
// values    { BoxKey: stored value } for every answered box, auto boxes included; formulas are recomputed here
// photos    { BoxKey: [bytes, ...] } JPEG or PNG
// images    { signer1: { signature: pngBytes, initials: pngBytes }, signer2: {...} }
// files     { BoxKey: [{ name, bytes }, ...] } attached PDFs or photos: added as pages after the document,
//           and the box says "Attached: name (page N)"
// waiting   { signer2: "Maria" }: that signer's empty spots show "Waiting on Maria" (View document only)
// highlight "signer1": tint that signer's empty spots yellow (View document only)
// labels    { waiting: (name) => "Waiting on " + name, attached: (list) => "Attached: " + list,
//             page: (n) => "page " + n, unreadable: (name) => "..." }

import { display, withFormulas, SIGN_TYPES } from "./rules.js";

const TEAL = [0x1d / 255, 0x64 / 255, 0x69 / 255];
const ORANGE = [1, 0x56 / 255, 0x32 / 255];
const YELLOW = [1, 0.93, 0.55];
const INK = [0.05, 0.1, 0.2];

export async function buildPdf(PDFLib, opts) {
  const { PDFDocument, StandardFonts, rgb } = PDFLib;
  const { pdfBytes, boxes, photos = {}, images = {}, files = {}, waiting = {}, highlight = null } = opts;
  const labels = { waiting: (n) => `Waiting on ${n}`, attached: (list) => `Attached: ${list}`, page: (n) => `page ${n}`,
    unreadable: (name) => `${name} couldn't be added to this PDF (it may be password protected).`, ...opts.labels };
  const values = withFormulas(boxes, opts.values ?? {});

  const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const color = (c) => rgb(c[0], c[1], c[2]);
  const form = safeForm(doc);
  const embedded = new Map(); // bytes -> PDFImage, so one signature image is embedded once
  const attachedAt = await appendFiles(); // BoxKey -> [first page number of each file]

  async function embed(bytes) {
    if (!bytes) return null;
    if (embedded.has(bytes)) return embedded.get(bytes);
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const isPng = u8[0] === 0x89 && u8[1] === 0x50;
    const img = await (isPng ? doc.embedPng(u8) : doc.embedJpg(u8));
    embedded.set(bytes, img);
    return img;
  }

  for (const box of boxes) {
    const page = pages[box.page];
    if (!page) continue;
    const r = { x: box.x, y: box.y, w: box.width, h: box.height };
    const value = values[box.key] ?? "";

    if (SIGN_TYPES.includes(box.type)) {
      const img = await embed(images[box.assignee]?.[box.type]);
      if (img) drawContained(page, img, r, 1);
      else marker(box, r);
      continue;
    }
    if (box.type === "file") {
      const list = files[box.key] ?? [];
      if (list.length) {
        const where = list.map((f, i) => `${f.name} (${labels.page(attachedAt[box.key][i])})`).join(", ");
        drawText(page, labels.attached(where), r);
      } else marker(box, r);
      continue;
    }
    if (box.type === "photo") {
      const list = photos[box.key] ?? [];
      if (list.length) await drawPhotos(page, list, r, Math.max(1, box.photo_count ?? 1));
      else marker(box, r);
      continue;
    }
    if (value === "" || (box.type === "checkbox" && value !== "Checked")) {
      if (!(box.type === "checkbox" && value === "Unchecked")) marker(box, r);
      continue;
    }
    if (box.pdf_field_name && form && fillField(PDFLib, form, box, value, font)) continue;
    if (box.type === "checkbox") drawCheck(page, r);
    else drawText(page, display(box, value), r);
  }

  if (form) {
    try { form.updateFieldAppearances(font); } catch { /* keep going: flatten still bakes what it can */ }
    try { form.flatten(); } catch { removeAllFields(form); }
  }
  return doc.save();

  // --- drawing helpers (closures over doc/font) ---

  // Attached files go after the document in box order (page, then top to bottom): PDF pages copied
  // as they are, photos fitted uncropped on a letter page turned to match the photo.
  async function appendFiles() {
    const at = {};
    const order = boxes.filter((b) => b.type === "file" && files[b.key]?.length)
      .sort((a, b) => a.page - b.page || (b.y + b.height) - (a.y + a.height) || a.x - b.x);
    for (const box of order) {
      at[box.key] = [];
      for (const f of files[box.key]) {
        at[box.key].push(doc.getPageCount() + 1);
        const u8 = f.bytes instanceof Uint8Array ? f.bytes : new Uint8Array(f.bytes);
        try {
          if (isPdf(u8)) {
            const src = await PDFDocument.load(u8, { ignoreEncryption: true });
            if (src.isEncrypted) throw new Error("encrypted"); // its pages would copy as garbage
            for (const pg of await doc.copyPages(src, src.getPageIndices())) doc.addPage(pg);
          } else {
            const img = await embed(u8);
            const wide = img.width > img.height;
            const pg = doc.addPage(wide ? [792, 612] : [612, 792]);
            drawContained(pg, img, { x: 36, y: 36, w: pg.getWidth() - 72, h: pg.getHeight() - 72 });
          }
        } catch {
          const pg = doc.addPage([612, 792]);
          drawText(pg, labels.unreadable(f.name), { x: 54, y: 680, w: 504, h: 60 });
        }
      }
    }
    return at;
  }

  function marker(box, r) {
    const name = waiting[box.assignee];
    if (name) {
      const c = box.assignee === "signer2" ? ORANGE : TEAL;
      pageOf(box).drawRectangle({ x: r.x, y: r.y, width: r.w, height: r.h, color: color(c), opacity: 0.08,
        borderColor: color(c), borderWidth: 0.75, borderOpacity: 0.6, borderDashArray: [3, 2] });
      drawText(pageOf(box), labels.waiting(name), r, { size: Math.min(8, r.h * 0.6), color: c, italic: true });
    } else if (highlight && box.assignee === highlight) {
      pageOf(box).drawRectangle({ x: r.x, y: r.y, width: r.w, height: r.h, color: color(YELLOW), opacity: 0.45 });
    }
  }
  function pageOf(box) { return pages[box.page]; }

  function drawText(pg, raw, r, o = {}) {
    const str = winAnsi(String(raw));
    if (!str) return;
    const pad = Math.min(2, r.h * 0.1);
    const maxW = Math.max(1, r.w - pad * 2);
    let size = o.size ?? clamp(r.h * 0.7, 6, 12);
    const lineH = (s) => s * 1.15;
    // Tall boxes wrap onto several lines; short boxes shrink to one line.
    let lines = [str];
    if (!o.size && r.h >= lineH(size) * 2) {
      lines = wrap(str, size, maxW);
      while (lines.length * lineH(size) > r.h - pad * 2 && size > 6) { size -= 0.5; lines = wrap(str, size, maxW); }
    } else {
      while (font.widthOfTextAtSize(str, size) > maxW && size > 5) size -= 0.5;
      lines = [fit(str, size, maxW)];
    }
    const blockH = lines.length * lineH(size);
    let y = lines.length === 1 ? r.y + (r.h - size * 0.72) / 2 : r.y + r.h - pad - size * 0.9;
    if (lines.length > 1 && blockH < r.h) y = Math.min(y, r.y + r.h - pad - size * 0.9);
    for (const line of lines) {
      pg.drawText(line, { x: r.x + pad, y, size, font, color: color(o.color ?? INK), opacity: o.italic ? 0.85 : 1 });
      y -= lineH(size);
    }
  }
  function wrap(str, size, maxW) {
    const out = [];
    for (const para of str.split(/\r?\n/)) {
      let line = "";
      for (const word of para.split(/\s+/)) {
        const next = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(next, size) <= maxW || !line) line = next;
        else { out.push(fit(line, size, maxW)); line = word; }
      }
      out.push(fit(line, size, maxW));
    }
    return out;
  }
  function fit(str, size, maxW) {
    if (font.widthOfTextAtSize(str, size) <= maxW) return str;
    let s = str;
    while (s.length > 1 && font.widthOfTextAtSize(s + "…", size) > maxW) s = s.slice(0, -1);
    return s + "…";
  }

  function drawCheck(pg, r) {
    const s = Math.min(r.w, r.h), x = r.x + (r.w - s) / 2, y = r.y + (r.h - s) / 2;
    const t = Math.max(1, s * 0.12);
    pg.drawLine({ start: { x: x + s * 0.18, y: y + s * 0.52 }, end: { x: x + s * 0.42, y: y + s * 0.25 }, thickness: t, color: color(INK) });
    pg.drawLine({ start: { x: x + s * 0.42, y: y + s * 0.25 }, end: { x: x + s * 0.85, y: y + s * 0.8 }, thickness: t, color: color(INK) });
  }

  function drawContained(pg, img, r, pad = 0) {
    const w = r.w - pad * 2, h = r.h - pad * 2;
    if (w <= 0 || h <= 0) return;
    const scale = Math.min(w / img.width, h / img.height);
    const dw = img.width * scale, dh = img.height * scale;
    pg.drawImage(img, { x: r.x + pad + (w - dw) / 2, y: r.y + pad + (h - dh) / 2, width: dw, height: dh });
  }

  // Several photos split the box evenly along its longer side, each fitted without cropping.
  async function drawPhotos(pg, list, r, count) {
    const n = Math.max(count, list.length);
    const across = r.w >= r.h;
    const gap = n > 1 ? 2 : 0;
    const cellW = across ? (r.w - gap * (n - 1)) / n : r.w;
    const cellH = across ? r.h : (r.h - gap * (n - 1)) / n;
    for (let i = 0; i < list.length; i++) {
      const img = await embed(list[i]);
      const cell = across
        ? { x: r.x + i * (cellW + gap), y: r.y, w: cellW, h: cellH }
        : { x: r.x, y: r.y + r.h - (i + 1) * cellH - i * gap, w: cellW, h: cellH };
      drawContained(pg, img, cell);
    }
  }
}

// --- form fields (imported PDFs keep their real fields) ---

const isPdf = (u8) => u8[0] === 0x25 && u8[1] === 0x50 && u8[2] === 0x44 && u8[3] === 0x46; // %PDF

function safeForm(doc) {
  try { const f = doc.getForm(); return f.getFields().length ? f : null; } catch { return null; }
}

// instanceof, not class names: the minified pdf-lib renames its classes.
function fillField(PDFLib, form, box, value, font) {
  const { PDFTextField, PDFCheckBox, PDFRadioGroup, PDFDropdown, PDFOptionList } = PDFLib;
  try {
    const field = form.getField(box.pdf_field_name);
    if (field instanceof PDFTextField) field.setText(winAnsi(display(box, value)));
    else if (field instanceof PDFCheckBox) value === "Checked" ? field.check() : field.uncheck();
    else if (field instanceof PDFRadioGroup) field.select(value);
    else if (field instanceof PDFDropdown || field instanceof PDFOptionList) field.select(value);
    else return false;
    try { field.defaultUpdateAppearances?.(font); } catch { /* updateFieldAppearances runs later */ }
    return true;
  } catch {
    return false; // name not found or value not allowed: draw it on the page instead
  }
}

function removeAllFields(form) {
  for (const f of form.getFields()) { try { form.removeField(f); } catch { /* ignore */ } }
}

// --- text helpers ---

// Helvetica (WinAnsi) covers English and Spanish letters; anything else becomes "?".
const WIN_ANSI_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
export function winAnsi(s) {
  return s.replace(/[\t ]/g, " ").replace(/[^\n\x20-\x7e\xa1-\xff]/g, (c) => (WIN_ANSI_EXTRA.includes(c) ? c : "?"));
}
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
