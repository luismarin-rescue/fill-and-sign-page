// Markups from the Mac template editor (and "Fill a PDF myself"), drawn into the PDF with pdf-lib so
// they become part of the page. Adds to the page; existing text and form fields stay as they are.
// No DOM: the Mac app runs this through the page's engine mode (engine.js).
//
//   await drawMarkups(PDFLib, doc, markups)
//
// A markup (PDF points, origin bottom-left, page 0-based, same as boxes):
//   { kind, page, x, y, width, height, color: [r, g, b] (0-1), line_width, font_size, text,
//     points: [[x, y], ...] (draw: the stroke; line/arrow: [start, end]), image_base64 }
// kinds: text, check, cross, image, whiteout, blackout, highlight, draw, rect, ellipse, line, arrow
// On a page with a /Rotate flag, text, images and check marks are turned to read upright on screen.

import { winAnsi } from "./place.js";

export const MARKUP_KINDS = ["text", "check", "cross", "image", "whiteout", "blackout", "highlight", "draw", "rect", "ellipse", "line", "arrow"];

export async function drawMarkups(PDFLib, doc, markups) {
  const { StandardFonts, rgb, degrees, BlendMode, LineCapStyle } = PDFLib;
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const color = (c, fallback = [0, 0, 0]) => { const v = Array.isArray(c) && c.length === 3 ? c : fallback; return rgb(v[0], v[1], v[2]); };

  for (const m of markups ?? []) {
    const page = pages[m.page];
    if (!page || !MARKUP_KINDS.includes(m.kind)) continue;
    const r = { x: m.x, y: m.y, w: Math.max(0, m.width), h: Math.max(0, m.height) };
    const f = frame(r, page.getRotation().angle);
    const lw = Math.max(0.25, m.line_width ?? 2);
    const ink = color(m.color);
    const line = (a, b, t = lw) => page.drawLine({ start: { x: a[0], y: a[1] }, end: { x: b[0], y: b[1] }, thickness: t, color: ink, lineCap: LineCapStyle.Round });

    switch (m.kind) {
      case "whiteout":
        page.drawRectangle({ x: r.x, y: r.y, width: r.w, height: r.h, color: rgb(1, 1, 1) });
        break;
      case "blackout":
        page.drawRectangle({ x: r.x, y: r.y, width: r.w, height: r.h, color: rgb(0, 0, 0) });
        break;
      case "highlight":
        page.drawRectangle({ x: r.x, y: r.y, width: r.w, height: r.h, color: color(m.color, [1, 0.9, 0.2]), opacity: 0.4, blendMode: BlendMode.Multiply });
        break;
      case "rect":
        page.drawRectangle({ x: r.x, y: r.y, width: r.w, height: r.h, borderColor: ink, borderWidth: lw });
        break;
      case "ellipse":
        page.drawEllipse({ x: r.x + r.w / 2, y: r.y + r.h / 2, xScale: r.w / 2, yScale: r.h / 2, borderColor: ink, borderWidth: lw });
        break;
      case "line": case "arrow": {
        const [a, b] = m.points ?? [];
        if (!a || !b) break;
        line(a, b);
        if (m.kind === "arrow") {
          const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), len = Math.max(8, lw * 4);
          for (const side of [-1, 1]) {
            const t = ang + Math.PI - side * 0.45;
            line(b, [b[0] + len * Math.cos(t), b[1] + len * Math.sin(t)]);
          }
        }
        break;
      }
      case "draw": {
        const pts = m.points ?? [];
        for (let i = 1; i < pts.length; i++) line(pts[i - 1], pts[i]);
        if (pts.length === 1) line(pts[0], pts[0]);
        break;
      }
      case "check": {
        const s = Math.min(f.W, f.H), u = (f.W - s) / 2 / f.W, v = (f.H - s) / 2 / f.H;
        const p = (a, b) => f.at(u + (a * s) / f.W, v + (b * s) / f.H);
        const t = Math.max(1, s * 0.12);
        line(p(0.15, 0.5), p(0.4, 0.78), t);
        line(p(0.4, 0.78), p(0.88, 0.15), t);
        break;
      }
      case "cross": {
        const s = Math.min(f.W, f.H), u = (f.W - s) / 2 / f.W, v = (f.H - s) / 2 / f.H;
        const p = (a, b) => f.at(u + (a * s) / f.W, v + (b * s) / f.H);
        const t = Math.max(1, s * 0.12);
        line(p(0.18, 0.18), p(0.82, 0.82), t);
        line(p(0.82, 0.18), p(0.18, 0.82), t);
        break;
      }
      case "image": {
        if (!m.image_base64) break;
        const bytes = b64(m.image_base64);
        const img = await (bytes[0] === 0x89 ? doc.embedPng(bytes) : doc.embedJpg(bytes));
        const s = Math.min(f.W / img.width, f.H / img.height);
        const dw = img.width * s, dh = img.height * s;
        const o = f.at((f.W - dw) / 2 / f.W, ((f.H - dh) / 2 + dh) / f.H); // bottom-left of the fitted image
        page.drawImage(img, { x: o[0], y: o[1], width: dw, height: dh, rotate: degrees(f.angle) });
        break;
      }
      case "text": {
        const size = Math.max(4, m.font_size ?? 12), lineH = size * 1.2, pad = 1;
        let i = 0;
        for (const raw of String(m.text ?? "").split(/\r?\n/)) {
          const str = winAnsi(raw);
          const o = f.at(pad / f.W, (pad + size * 0.88 + i * lineH) / f.H);
          if (str) page.drawText(str, { x: o[0], y: o[1], size, font, color: ink, rotate: degrees(f.angle) });
          i++;
        }
        break;
      }
    }
  }
}

/** How the rect looks on screen for a page turned by /Rotate (0, 90, 180, 270 clockwise):
 *  W and H as seen, the text angle, and at(u, v): page point for (u across, v down) in 0-1. */
export function frame(r, angle) {
  const a = (((Math.round((angle ?? 0) / 90) * 90) % 360) + 360) % 360;
  // top-left corner as seen, the page direction of "right" and of "down"
  const [tl, R, D] = a === 90 ? [[r.x, r.y], [0, 1], [1, 0]]
    : a === 180 ? [[r.x + r.w, r.y], [-1, 0], [0, 1]]
    : a === 270 ? [[r.x + r.w, r.y + r.h], [0, -1], [-1, 0]]
    : [[r.x, r.y + r.h], [1, 0], [0, -1]];
  const [W, H] = a === 90 || a === 270 ? [r.h, r.w] : [r.w, r.h];
  return { W, H, angle: a, at: (u, v) => [tl[0] + R[0] * u * W + D[0] * v * H, tl[1] + R[1] * u * W + D[1] * v * H] };
}

function b64(s) {
  if (typeof atob === "function") return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  return Uint8Array.from(Buffer.from(s, "base64"));
}
