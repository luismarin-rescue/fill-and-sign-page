// Form rules for the signer's page: format checks, show-when, required, what to submit.
// The only copy of this logic (the Mac app's Preview runs this same page). No DOM.
//
// Stored answer values (answers.value, always strings):
//   text           as typed            number   "1234.5"        dollar  "1234.50"
//   date           "YYYY-MM-DD"        checkbox "Checked" / "Unchecked"
//   radio/dropdown the option's English text   phone check "7135551234"
//   ssn / ein check  "123456789" (9 digits; shown as 123-45-6789 / 12-3456789)
//   checkbox linked from a choice (option.spot): computed here, "Checked" when that option is picked
//   photo          value empty, files in answers.photo_paths
//   file           JSON list of the file names (set by the server), files in answers.photo_paths
//   formula        computed by formula.js ("$1,234.50" when built from dollar boxes)

import { computeFormulas } from "./formula.js";

export const QUESTION_TYPES = ["text", "number", "dollar", "date", "checkbox", "radio", "dropdown", "photo", "file"];
/** Question boxes answered with uploads (photos or attached files) instead of a typed value. */
export const UPLOAD_TYPES = ["photo", "file"];
export const MAX_FILES = 5; // per file upload box (the server allows the same)
export const fileLimit = (box) => Math.min(MAX_FILES, Math.max(1, box.photo_count ?? 1));
export const AUTO_TYPES = ["name", "email", "phone", "date_signed", "full_name", "address", "city", "state", "zip", "full_address"];
export const SIGN_TYPES = ["signature", "initials"];

export const isQuestion = (b) => b.assignee !== "me" && QUESTION_TYPES.includes(b.type);

/** Keys of checkboxes that a Pick one / Dropdown choice checks (option.spot). They are not questions. */
export function spotKeys(boxes) {
  const out = new Set();
  for (const b of boxes) if (b.type === "radio" || b.type === "dropdown") for (const o of b.options ?? []) if (o.spot) out.add(o.spot);
  return out;
}

// ---------- format checks ----------
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ZIP = /^\d{5}(-\d{4})?$/;

/** Digits of a US phone number (10), or null. Accepts (713) 555-1234, 713.555.1234, +1 713 555 1234. */
export function phoneDigits(v) {
  let d = String(v ?? "").replace(/\D/g, "");
  if (d.length === 11 && d[0] === "1") d = d.slice(1);
  return d.length === 10 && !/^[01]/.test(d) ? d : null;
}

/** "YYYY-MM-DD" from "YYYY-MM-DD" or "M/D/YYYY", or null if not a real date. */
export function isoDate(v) {
  const s = String(v ?? "").trim();
  let y, m, d, r;
  if ((r = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) [, y, m, d] = r;
  else if ((r = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s))) [, m, d, y] = r;
  else return null;
  [y, m, d] = [Number(y), Number(m), Number(d)];
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (y < 1900 || y > 2200 || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** The 9 digits of an SSN or EIN ("123-45-6789", "12 3456789"), or null. */
export function tinDigits(v) {
  const s = String(v ?? "").trim();
  if (!/^[\d\s-]+$/.test(s)) return null;
  const d = s.replace(/\D/g, "");
  return d.length === 9 ? d : null;
}

/** Number from "1,234.50", "$1,234.50", "-3", or null. */
export function parseNumber(v) {
  const s = String(v ?? "").trim().replace(/[$,\s]/g, "");
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  return Number(s);
}

export function checkFormat(kind, value) {
  const v = String(value ?? "").trim();
  switch (kind) {
    case "phone": return phoneDigits(v) !== null;
    case "email": return EMAIL.test(v);
    case "zip": return ZIP.test(v);
    case "date": return isoDate(v) !== null;
    case "ssn": case "ein": return tinDigits(v) !== null;
    default: return true;
  }
}

// ---------- values ----------
/** Turns what the person typed into the stored form (see top). Leaves bad input as is so the check can flag it. */
export function normalize(box, raw) {
  const v = typeof raw === "string" ? raw.trim() : raw ?? "";
  if (v === "") return "";
  switch (box.type) {
    case "number": { const n = parseNumber(v); return n === null ? v : String(n); }
    case "dollar": { const n = parseNumber(v); return n === null ? v : n.toFixed(2); }
    case "date": return isoDate(v) ?? v;
    case "checkbox": return v === true || v === "Checked" ? "Checked" : "Unchecked";
    case "text":
      if (box.format_check === "phone") return phoneDigits(v) ?? v;
      if (box.format_check === "date") return isoDate(v) ?? v;
      if (box.format_check === "email") return v.toLowerCase();
      if (box.format_check === "ssn" || box.format_check === "ein") return tinDigits(v) ?? v;
      return v;
    default: return v;
  }
}

/** The answer as it should print on the PDF (and show on review). */
export function display(box, value) {
  const v = value ?? "";
  if (v === "") return "";
  switch (box.type) {
    case "dollar": { const n = parseNumber(v); return n === null ? v : formatDollars(n); }
    case "number": { const n = parseNumber(v); return n === null ? v : n.toLocaleString("en-US", { maximumFractionDigits: 6 }); }
    case "date": case "date_signed": return usDate(v);
    case "phone": return usPhone(v);
    case "text":
      if (box.format_check === "phone") return usPhone(v);
      if (box.format_check === "date") return usDate(v);
      if (box.format_check === "ssn" || box.format_check === "ein") return tin(box.format_check, v);
      return v;
    default: return v;
  }
}
export function formatDollars(n) {
  return (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function usDate(v) { const iso = isoDate(v); if (!iso) return v; const [y, m, d] = iso.split("-"); return `${m}/${d}/${y}`; }
function tin(kind, v) {
  const d = tinDigits(v);
  if (!d) return v;
  return kind === "ssn" ? `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}` : `${d.slice(0, 2)}-${d.slice(2)}`;
}
function usPhone(v) { const d = phoneDigits(v); return d ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : v; }

/** File names stored for a file box (JSON list), or []. */
export function fileNames(value) {
  try { const v = JSON.parse(value || "[]"); return Array.isArray(v) ? v.map(String) : []; } catch { return []; }
}

/** Option label in the signer's language; the stored value stays English. */
export function optionLabel(box, value, lang) {
  const o = (box.options ?? []).find((x) => x.en === value);
  return o ? (lang === "es" && o.es ? o.es : o.en) : value;
}
/** What a picked choice prints on the PDF: its short code (option.code, e.g. "C") if set, else the answer. */
export function choicePrint(box, value) {
  const o = (box.options ?? []).find((x) => x.en === value);
  return o?.code?.trim() || value;
}
export function questionText(box, lang) {
  return (lang === "es" && box.question_es?.trim()) || box.question_en?.trim() || box.key;
}

// ---------- show-when ----------
/** Is this box shown, given the answers? Follows chains (A shows B shows C); a hidden parent hides its children. */
export function isVisible(box, byKey, values, seen = new Set()) {
  const sw = box.show_when;
  if (!sw || !sw.box) return true;
  if (seen.has(box.key)) return false; // loop in show-when settings: hide rather than hang
  seen.add(box.key);
  const parent = byKey.get(sw.box);
  if (!parent) return true; // parent was deleted: show the question
  if (!isVisible(parent, byKey, values, seen)) return false;
  let v = values[parent.key] ?? "";
  if (parent.type === "checkbox" && v === "") v = "Unchecked";
  return Array.isArray(sw.any) && sw.any.length ? sw.any.includes(v) : v === sw.equals;
}

export const keyMap = (boxes) => new Map(boxes.map((b) => [b.key, b]));
const bySort = (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.key.localeCompare(b.key, "en", { numeric: true });

/** This signer's question cards that show right now, in my drag order. */
export function visibleQuestions(boxes, role, values) {
  const byKey = keyMap(boxes);
  const spots = spotKeys(boxes);
  return boxes.filter((b) => b.assignee === role && isQuestion(b) && !spots.has(b.key) && isVisible(b, byKey, values)).sort(bySort);
}

/** This signer's signature and initials spots, top of page 1 first. */
export function signatureSpots(boxes, role) {
  return boxes.filter((b) => b.assignee === role && SIGN_TYPES.includes(b.type))
    .sort((a, b) => a.page - b.page || (b.y + b.height) - (a.y + a.height) || a.x - b.x);
}

export const needsSignature = (boxes, role) => boxes.some((b) => b.assignee === role && b.type === "signature");
export const needsInitials = (boxes, role) => boxes.some((b) => b.assignee === role && b.type === "initials");

// ---------- checks ----------
/**
 * Problem with one answer, or null. Codes (labels live in i18n.js):
 *   required, phone, email, zip, date, ssn, ein, number, dollar, choice, photos_min
 * photoCount: photos or files added for a photo or file box.
 */
export function answerError(box, value, photoCount = 0) {
  const v = String(value ?? "").trim();
  if (UPLOAD_TYPES.includes(box.type)) {
    if (box.required && photoCount < 1) return "required";
    return null;
  }
  if (box.type === "checkbox") return box.required && v !== "Checked" ? "required" : null;
  if (v === "") return box.required ? "required" : null;
  switch (box.type) {
    case "number": return parseNumber(v) === null ? "number" : null;
    case "dollar": return parseNumber(v) === null ? "dollar" : null;
    case "date": return isoDate(v) ? null : "date";
    case "radio": case "dropdown":
      return (box.options ?? []).some((o) => o.en === v) ? null : "choice";
    case "text":
      return box.format_check && !checkFormat(box.format_check, v) ? box.format_check : null;
    default: return null;
  }
}

/** { BoxKey: code } for every shown question of this signer that isn't ready. */
export function formErrors(boxes, role, values, photoCounts = {}) {
  const errs = {};
  for (const b of visibleQuestions(boxes, role, values)) {
    const e = answerError(b, values[b.key], photoCounts[b.key] ?? 0);
    if (e) errs[b.key] = e;
  }
  return errs;
}

// ---------- formulas + submit ----------
/**
 * All values ready to print: answers to hidden questions dropped, typed answers cleaned up
 * (SSN digits, dates...), checkboxes linked from choices set, then formulas computed (errors print blank).
 */
export function withFormulas(boxes, values) {
  const byKey = keyMap(boxes);
  const out = {};
  for (const [k, v] of Object.entries(values)) {
    const b = byKey.get(k);
    if (b && !isVisible(b, byKey, values)) continue;
    out[k] = b && typeof v === "string" && QUESTION_TYPES.includes(b.type) && !UPLOAD_TYPES.includes(b.type) ? normalize(b, v) : v;
  }
  for (const b of boxes) {
    if (b.type !== "radio" && b.type !== "dropdown") continue;
    for (const o of b.options ?? []) if (o.spot && byKey.has(o.spot)) out[o.spot] = out[b.key] === o.en ? "Checked" : "Unchecked";
  }
  for (const [k, r] of Object.entries(computeFormulas(boxes, out))) out[k] = r.value;
  return out;
}

/**
 * What this signer sends to submit: { BoxKey: value } for their shown questions and their
 * formula boxes. Answers to questions that got hidden (show-when changed) are dropped.
 * Photos go separately (paths after upload). Auto boxes are filled by the server.
 */
export function submission(boxes, role, values) {
  const out = {};
  for (const b of visibleQuestions(boxes, role, values)) {
    if (UPLOAD_TYPES.includes(b.type)) continue;
    let v = normalize(b, values[b.key]);
    if (b.type === "checkbox") v = v || "Unchecked";
    if (v !== "") out[b.key] = v;
  }
  const all = withFormulas(boxes, values);
  const spots = spotKeys(boxes);
  for (const b of boxes) {
    if (b.assignee !== role || all[b.key] === undefined || all[b.key] === "") continue;
    if (b.type === "formula" || spots.has(b.key)) out[b.key] = all[b.key];
  }
  return out;
}

/** Progress for the bar: shown questions answered / shown questions. */
export function progress(boxes, role, values, photoCounts = {}) {
  const qs = visibleQuestions(boxes, role, values);
  const done = qs.filter((b) => UPLOAD_TYPES.includes(b.type) ? (photoCounts[b.key] ?? 0) > 0
    : b.type === "checkbox" ? values[b.key] === "Checked" || !b.required
    : String(values[b.key] ?? "").trim() !== "").length;
  return { done, total: qs.length };
}
