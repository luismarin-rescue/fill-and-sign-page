// Full-screen document sheet: builds the PDF with this signer's answers (place.js), draws it with pdf.js.
import * as PDFLib from "../vendor/pdf-lib.esm.min.js";
import * as pdfjs from "../vendor/pdfjs/pdf.min.mjs";
import { buildPdf } from "./place.js";
import { h } from "./dom.js";
import { t, getLang } from "./i18n.js";
import { fetchBytes, uploadBlob, fileBlob } from "./api.js";
import { submission, visibleQuestions, fileNames } from "./rules.js";

pdfjs.GlobalWorkerOptions.workerSrc = new URL("../vendor/pdfjs/pdf.worker.min.mjs", import.meta.url).href;

let cache = null; // { key, doc, pages, ... } of the last build, reused if nothing changed
let other = null; // other signers' photos, attached files and images, fetched once

const dataBytes = async (url) => new Uint8Array(await (await fetch(url)).arrayBuffer());

async function otherAssets(app) {
  if (other) return other;
  const photos = {}, images = {}, files = {};
  const fileKeys = new Set(app.boxes.filter((b) => b.type === "file").map((b) => b.key));
  for (const [k, urls] of Object.entries(app.photoUrls ?? {})) {
    const bytes = await Promise.all(urls.map(fetchBytes));
    if (!fileKeys.has(k)) { photos[k] = bytes; continue; }
    const names = fileNames(app.answers[k]);
    files[k] = bytes.map((b, i) => ({ name: names[i] ?? `${i + 1}`, bytes: b }));
  }
  for (const [role, kinds] of Object.entries(app.imageUrls ?? {}))
    for (const [kind, url] of Object.entries(kinds ?? {})) if (url) (images[role] ??= {})[kind] = await fetchBytes(url);
  return (other = { photos, images, files });
}

async function buildBytes(app) {
  await app.syncSignature();
  app.pdfBytes ??= await fetchBytes(app.documentUrl);
  const o = await otherAssets(app);
  const visible = visibleQuestions(app.boxes, app.role, app.values);
  const photos = { ...o.photos };
  for (const b of visible) if (b.type === "photo" && app.files[b.key]?.length)
    photos[b.key] = await Promise.all(app.files[b.key].map(async (f) => new Uint8Array(await (await uploadBlob(f)).arrayBuffer())));
  const files = { ...o.files };
  for (const b of visible) if (b.type === "file" && app.files[b.key]?.length)
    files[b.key] = await Promise.all(app.files[b.key].map(async (f) => ({ name: f.file.name, bytes: new Uint8Array(await (await fileBlob(f)).arrayBuffer()) })));
  const images = { ...o.images, [app.role]: { ...o.images[app.role] } };
  for (const kind of ["signature", "initials"]) if (app.sigFor(kind)) images[app.role][kind] = await dataBytes(app.sigFor(kind));
  const waiting = {};
  for (const s of app.signers) if (s.role !== app.role && s.status !== "completed") waiting[s.role] = s.name;
  const values = { ...app.answers, ...submission(app.boxes, app.role, app.values) };
  const today = new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD, local date
  for (const b of app.boxes) if (b.assignee === app.role && b.type === "date_signed" && !values[b.key]) values[b.key] = today;
  return buildPdf(PDFLib, { pdfBytes: app.pdfBytes, boxes: app.boxes, values, photos, images, files, waiting, highlight: app.role,
    labels: { waiting: (n) => t("waitingOn", n), attached: (l) => t("attached", l), page: (n) => t("pageLower", n), unreadable: (n) => t("unreadable", n) } });
}

const stamp = (app) => JSON.stringify([getLang(), submission(app.boxes, app.role, app.values),
  Object.entries(app.files).map(([k, v]) => [k, v.map((f) => [f.file.name, f.file.size, f.file.lastModified])]), app.sigFor("signature"), app.sigFor("initials"), app.answers]);

export async function openViewer(app, { box } = {}) {
  const scroller = h("div", { class: "vscroll" });
  const status = h("div", { class: "vstatus" }, h("div", { class: "spinner" }), t("loading"));
  const zoomBtn = (label, sign, text) => h("button", { type: "button", class: "icon-btn", "aria-label": label, onclick: () => zoom(sign) }, text);
  const sheet = h("div", { class: "sheet", role: "dialog", "aria-modal": "true", "aria-label": t("viewDocument") },
    h("div", { class: "sheet-bar" }, h("strong", null, t("viewDocument")), h("div", { class: "row" }, zoomBtn(t("zoomOut"), -1, "−"), zoomBtn(t("zoomIn"), 1, "+"),
      h("button", { type: "button", class: "btn small", onclick: () => { sheet.remove(); document.body.classList.remove("noscroll"); } }, t("close")))),
    scroller, status);
  document.body.append(sheet);
  document.body.classList.add("noscroll");
  let state;
  try {
    await app.syncSignature();
    const key = stamp(app);
    if (!cache || cache.key !== key) {
      const bytes = await buildBytes(app);
      cache?.doc.destroy();
      cache = { key, doc: await pdfjs.getDocument({ data: bytes.slice() }).promise, zoom: 1 };
      cache.pages = null;
    }
    state = cache;
    state.zoom = 1;
    await layout(state, app, scroller);
    status.remove();
    if (box) highlight(state, box);
  } catch {
    status.replaceChildren(t("buildFailed"));
  }

  function zoom(dir) { if (state) setZoom(state, scroller, Math.min(4, Math.max(1, state.zoom * (dir > 0 ? 1.4 : 1 / 1.4)))); }
  bindPinch(scroller, () => state, (z) => setZoom(state, scroller, z));
}

async function layout(state, app, scroller) {
  state.io?.disconnect();
  const inner = h("div", { class: "vpages" });
  scroller.replaceChildren(inner);
  state.inner = inner;
  state.pages = [];
  state.io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { const p = e.target.page; draw(state, p, scroller); }
  }, { root: scroller, rootMargin: "100% 0px" });
  for (let n = 1; n <= state.doc.numPages; n++) {
    const page = await state.doc.getPage(n);
    const vp = page.getViewport({ scale: 1 });
    const holder = h("div", { class: "vcanvas" }, h("span", { class: "vlabel" }, t("page", n, state.doc.numPages)));
    holder.style.aspectRatio = `${vp.width} / ${vp.height}`;
    const p = { n, page, vp, holder, scale: 0 };
    holder.page = p;
    state.pages.push(p);
    inner.append(holder);
    state.io.observe(holder);
  }
}

async function draw(state, p, scroller) {
  const dpr = window.devicePixelRatio || 1;
  let scale = (scroller.clientWidth * state.zoom * dpr) / p.vp.width;
  scale = Math.min(scale, Math.sqrt(12e6 / (p.vp.width * p.vp.height)));
  if (Math.abs(scale - p.scale) < 0.01) return;
  p.scale = scale;
  const viewport = p.page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(viewport.width); canvas.height = Math.floor(viewport.height);
  await p.page.render({ canvas, viewport, annotationMode: pdfjs.AnnotationMode.DISABLE }).promise;
  p.holder.querySelector("canvas")?.remove();
  p.holder.prepend(canvas);
}

function setZoom(state, scroller, z) {
  const ratio = z / state.zoom;
  const cx = scroller.scrollLeft + scroller.clientWidth / 2, cy = scroller.scrollTop + scroller.clientHeight / 2;
  state.zoom = z;
  state.inner.style.width = `${z * 100}%`;
  scroller.scrollLeft = cx * ratio - scroller.clientWidth / 2;
  scroller.scrollTop = cy * ratio - scroller.clientHeight / 2;
  for (const p of state.pages) { state.io.unobserve(p.holder); state.io.observe(p.holder); }
}

function bindPinch(scroller, getState, apply) {
  let d0 = 0, z0 = 1;
  const dist = (e) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
  scroller.addEventListener("touchstart", (e) => { if (e.touches.length === 2 && getState()) { d0 = dist(e); z0 = getState().zoom; } }, { passive: true });
  scroller.addEventListener("touchmove", (e) => {
    if (e.touches.length !== 2 || !d0) return;
    e.preventDefault();
    apply(Math.min(4, Math.max(1, z0 * dist(e) / d0)));
  }, { passive: false });
  scroller.addEventListener("touchend", () => { d0 = 0; });
}

function highlight(state, box) {
  const p = state.pages[box.page];
  if (!p) return;
  const [x1, y1] = p.vp.convertToViewportPoint(box.x, box.y), [x2, y2] = p.vp.convertToViewportPoint(box.x + box.width, box.y + box.height);
  const mark = h("div", { class: `vbox ${box.assignee === "signer2" ? "s2" : ""}` });
  for (const [k, v] of Object.entries({ left: Math.min(x1, x2) / p.vp.width, top: Math.min(y1, y2) / p.vp.height, width: Math.abs(x2 - x1) / p.vp.width, height: Math.abs(y2 - y1) / p.vp.height }))
    mark.style[k] = `${v * 100}%`;
  p.holder.append(mark);
  mark.scrollIntoView({ block: "center", inline: "center" });
}
