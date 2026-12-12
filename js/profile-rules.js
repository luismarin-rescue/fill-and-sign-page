// Profile rules for the signer's page ("Set up your profile" and public link start): which fields,
// how each is checked and cleaned. The server checks the same rules again (functions/_shared/profile.ts). No DOM.

export const STATES = [
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "DC", "FL", "GA", "HI", "ID", "IL", "IN", "IA", "KS", "KY",
  "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM", "NY", "NC", "ND", "OH",
  "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY", "PR", "VI", "GU",
];
export const DEFAULT_STATE = "TX";

/** Fields in screen order. autocomplete lets the phone offer its saved contact card. */
export const PROFILE_FIELDS = [
  { key: "first", autocomplete: "given-name", max: 60 },
  { key: "middle", autocomplete: "additional-name", max: 60, optional: true },
  { key: "last", autocomplete: "family-name", max: 60 },
  { key: "email", autocomplete: "email", type: "email", inputmode: "email", max: 120 },
  { key: "cell", autocomplete: "tel-national", type: "tel", inputmode: "tel", max: 20 },
  { key: "address1", autocomplete: "address-line1", max: 100 },
  { key: "address2", autocomplete: "address-line2", max: 40, optional: true },
  { key: "zip", autocomplete: "postal-code", inputmode: "numeric", max: 10 },
  { key: "city", autocomplete: "address-level2", max: 60 },
  { key: "state", autocomplete: "address-level1", select: true },
];
export const PROFILE_KEYS = PROFILE_FIELDS.map((f) => f.key);

const NAME = /^\p{L}[\p{L}\p{M} .'\-]*$/u;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ZIP = /^\d{5}(-\d{4})?$/;

const tidy = (v) => String(v ?? "").trim().replace(/\s+/g, " ");
/** First letter of each word capitalized; the rest kept as typed (McDonald stays McDonald). */
export const capitalize = (v) => String(v ?? "").replace(/(^|[\s\-'])(\p{Ll})/gu, (_, sep, c) => sep + c.toUpperCase());

/** 10 digits of a US cell, or null (same as the server: a leading 1 is dropped). */
export function cellDigits(v) {
  let d = String(v ?? "").replace(/\D/g, "");
  if (d.length === 11 && d[0] === "1") d = d.slice(1);
  return d.length === 10 ? d : null;
}
export const showCell = (v) => { const d = cellDigits(v); return d ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : String(v ?? ""); };

/** "12345" or "12345-6789" from what was typed ("123456789" gets its dash). */
export function cleanZip(v) {
  const s = tidy(v);
  const d = s.replace(/\D/g, "");
  return /^\d{9}$/.test(s) ? `${d.slice(0, 5)}-${d.slice(5)}` : s;
}

/** Error key for one field (i18n "pe_<key>" or "err_required"), or null when fine. noMiddle: "I don't have a middle name". */
export function profileError(key, value, { noMiddle = false } = {}) {
  const v = tidy(value);
  switch (key) {
    case "first": case "last":
      return !v ? "err_required" : v.length > 60 || !NAME.test(v) ? "pe_name" : null;
    case "middle":
      if (noMiddle) return null;
      return !v ? "pe_middle" : v.length > 60 || !NAME.test(v) ? "pe_name" : null;
    case "email": return EMAIL.test(v) && v.length <= 120 ? null : "err_email";
    case "cell": return cellDigits(v) ? null : "err_phone";
    case "address1": return !v ? "err_required" : v.length > 100 ? "pe_long" : null;
    case "address2": return v.length > 40 ? "pe_long" : null;
    case "city": return !v ? "err_required" : v.length > 60 ? "pe_long" : null;
    case "state": return STATES.includes(v.toUpperCase()) ? null : "pe_state";
    case "zip": return ZIP.test(cleanZip(v)) ? null : "pe_zip";
    default: return null;
  }
}

/** Every field's error: { key: errorKey } (empty object = all good). */
export function profileErrors(p, opts) {
  const out = {};
  for (const k of PROFILE_KEYS) { const e = profileError(k, p[k], opts); if (e) out[k] = e; }
  return out;
}

/** What goes to the server: trimmed, names capitalized, email lowercase, cell as 10 digits. */
export function cleanProfile(p, { noMiddle = false } = {}) {
  return {
    first: capitalize(tidy(p.first)), middle: noMiddle ? "" : capitalize(tidy(p.middle)), last: capitalize(tidy(p.last)),
    email: tidy(p.email).toLowerCase(), cell: cellDigits(p.cell) ?? tidy(p.cell),
    address1: tidy(p.address1), address2: tidy(p.address2), city: capitalize(tidy(p.city)),
    state: tidy(p.state).toUpperCase(), zip: cleanZip(p.zip),
  };
}

/** Initials from a profile: first, middle, last letters ("Luis D Marin" -> "LDM"). */
export const initialsOf = (p) => [p?.first, p?.middle, p?.last].map((s) => tidy(s)[0] ?? "").join("").toUpperCase();
export const fullName = (p) => [p?.first, p?.middle, p?.last].map(tidy).filter(Boolean).join(" ");
/** "123 Main St, Apt 4, Houston, TX 77036" */
export const oneLineAddress = (p) => p?.address1
  ? `${[p.address1, p.address2].map(tidy).filter(Boolean).join(", ")}, ${tidy(p.city)}, ${tidy(p.state)} ${tidy(p.zip)}` : "";

/** Auto box values from a profile, so "View document" shows them right after setup. The server fills the
 *  stored values the same way (functions/_shared/send.ts autoValues). */
export function autoFromProfile(boxes, role, p) {
  const out = {};
  if (!p?.first) return out;
  const c = cleanProfile(p, { noMiddle: p.noMiddle });
  const v = {
    name: `${c.first} ${c.last}`, full_name: fullName(c), email: c.email, phone: c.cell,
    address: [c.address1, c.address2].filter(Boolean).join(", "), city: c.city, state: c.state, zip: c.zip, full_address: oneLineAddress(c),
  };
  for (const b of boxes) if (b.assignee === role && v[b.type]) out[b.key] = v[b.type];
  return out;
}
