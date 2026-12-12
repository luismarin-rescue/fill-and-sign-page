// Step 1: signature and initials, drawn with a finger or typed in the Signature font.
import { h } from "../dom.js";
import { t } from "../i18n.js";
import { needsSignature, needsInitials } from "../rules.js";

const INK = "#0B1A33";
const MAX_W = { signature: 600, initials: 300 };

/** Pads this signer needs, created once so a re-render keeps the drawing. Profile setup always asks for
 *  both (they are saved for later forms); otherwise only what the form needs and no saved one covers. */
export function makePads(app) {
  const pads = {};
  const mk = (kind, text) => ({ kind, mode: "draw", text, ink: false, touched: false, canvas: h("canvas", { class: "pad-canvas" }), sized: false });
  const want = (kind, needed) => app.needsProfile || (needed && (app.redraw || !app.savedSig?.[kind]));
  if (want("signature", needsSignature(app.boxes, app.role))) pads.signature = mk("signature", app.typedName());
  if (want("initials", needsInitials(app.boxes, app.role))) pads.initials = mk("initials", app.typedInitials());
  return pads;
}

export function renderSign(el, app) {
  el.append(h("div", { class: "step-head" }, h("div", { class: "eyebrow" }, t("stepOf", app.i + 1, app.steps.length)),
    h("h1", null, t("signTitle")), h("p", { class: "muted" }, t(app.needsProfile || app.canEditProfile ? "signHelpSave" : "signHelp"))));
  for (const pad of Object.values(app.pads)) el.append(padCard(pad, app));
}

function padCard(pad, app) {
  const body = h("div", { class: "pad-body" });
  const err = h("div", { class: "err", role: "alert" });
  const tab = (mode, label) => h("button", { type: "button", class: pad.mode === mode ? "on" : "", "aria-pressed": pad.mode === mode,
    onclick: () => { pad.mode = mode; err.textContent = ""; paint(); } }, label);
  const tabs = h("div", { class: "seg seg-wide" });
  const card = h("div", { class: "card" }, h("div", { class: "card-head" }, h("strong", null, t(pad.kind))), tabs, body, err);
  card.err = err;
  pad.card = card;
  paint();
  return card;

  function paint() {
    tabs.replaceChildren(tab("draw", t("draw")), tab("type", t("typeIt")));
    body.replaceChildren();
    if (pad.mode === "draw") {
      const wrap = h("div", { class: `pad-wrap ${pad.kind}` }, pad.canvas, h("span", { class: "pad-hint" }, t(pad.kind === "signature" ? "drawHere" : "drawInitials")));
      wrap.classList.toggle("inked", pad.ink);
      body.append(wrap, h("button", { type: "button", class: "btn ghost small", onclick: () => { clear(pad); wrap.classList.remove("inked"); } }, t("clear")));
      requestAnimationFrame(() => setupCanvas(pad, wrap));
    } else {
      const sample = h("div", { class: `typed ${pad.kind}` }, pad.text);
      const input = h("input", { type: "text", value: pad.text, placeholder: t("typedPlaceholder"), maxlength: "40", autocomplete: "off",
        "aria-label": t(pad.kind), oninput: () => { pad.touched = true; pad.text = input.value; sample.textContent = pad.text; } });
      body.append(input, sample);
    }
  }
}

function setupCanvas(pad, wrap) {
  const c = pad.canvas;
  const dpr = window.devicePixelRatio || 1;
  if (!pad.sized && c.clientWidth) {
    c.width = Math.round(c.clientWidth * dpr);
    c.height = Math.round(c.clientHeight * dpr);
    pad.sized = true;
  }
  if (c.bound) return;
  c.bound = true;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  let last = null, mid = null;
  const pos = (e) => { const r = c.getBoundingClientRect(); return { x: (e.clientX - r.left) * (c.width / r.width), y: (e.clientY - r.top) * (c.height / r.height) }; };
  const style = () => { ctx.strokeStyle = INK; ctx.fillStyle = INK; ctx.lineWidth = 3.2 * dpr; ctx.lineCap = "round"; ctx.lineJoin = "round"; };
  c.addEventListener("pointerdown", (e) => {
    c.setPointerCapture(e.pointerId);
    last = pos(e); mid = last; style();
    ctx.beginPath(); ctx.arc(last.x, last.y, 1.6 * dpr, 0, Math.PI * 2); ctx.fill();
    pad.ink = true; c.parentElement?.classList.add("inked");
  });
  c.addEventListener("pointermove", (e) => {
    if (!last) return;
    for (const ev of e.getCoalescedEvents?.() ?? [e]) {
      const p = pos(ev), m = { x: (last.x + p.x) / 2, y: (last.y + p.y) / 2 };
      ctx.beginPath(); ctx.moveTo(mid.x, mid.y); ctx.quadraticCurveTo(last.x, last.y, m.x, m.y); ctx.stroke();
      last = p; mid = m;
    }
  });
  const end = () => { last = null; };
  c.addEventListener("pointerup", end);
  c.addEventListener("pointercancel", end);
}

function clear(pad) {
  pad.canvas.getContext("2d").clearRect(0, 0, pad.canvas.width, pad.canvas.height);
  pad.ink = false;
}

/** Transparent PNG data URL trimmed to the ink and scaled down to maxW, or null if empty. */
function trimmed(src, maxW) {
  const { width: w, height: ht } = src;
  const d = src.getContext("2d").getImageData(0, 0, w, ht).data;
  let x0 = w, y0 = ht, x1 = -1, y1 = -1;
  for (let y = 0; y < ht; y++) for (let x = 0; x < w; x++) {
    if (d[(y * w + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return null;
  const pad = 6;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(ht - 1, y1 + pad);
  const cw = x1 - x0 + 1, chh = y1 - y0 + 1, k = Math.min(1, maxW / cw);
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(cw * k)); out.height = Math.max(1, Math.round(chh * k));
  out.getContext("2d").drawImage(src, x0, y0, cw, chh, 0, 0, out.width, out.height);
  return out.toDataURL("image/png");
}

async function typedCanvas(text) {
  await document.fonts.load("120px Signature", text || "A");
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d", { willReadFrequently: true });
  const font = "140px Signature";
  ctx.font = font;
  c.width = Math.ceil(ctx.measureText(text).width) + 120; c.height = 300;
  ctx.font = font; ctx.fillStyle = INK; ctx.textBaseline = "middle";
  ctx.fillText(text, 60, 150);
  return c;
}

/** Fills app.sig.{signature,initials} from the pads (null when empty). */
export async function exportPads(app) {
  for (const [kind, pad] of Object.entries(app.pads)) {
    const src = pad.mode === "draw" ? (pad.ink ? pad.canvas : null) : pad.text.trim() ? await typedCanvas(pad.text.trim()) : null;
    app.sig[kind] = src ? trimmed(src, MAX_W[kind]) : null;
  }
}

export async function validateSign(app) {
  await exportPads(app);
  let ok = true;
  for (const [kind, pad] of Object.entries(app.pads)) {
    const bad = !app.sig[kind];
    pad.card.err.textContent = bad ? t(kind === "signature" ? "signMissing" : "initialsMissing") : "";
    if (bad && ok) pad.card.scrollIntoView({ block: "center", behavior: "smooth" });
    ok = ok && !bad;
  }
  return ok;
}
