// Server calls (Supabase Edge Functions: open-form, submit, public-form) and photo uploads. The token is only ever sent in a POST body.
const BASE = "https://lhwewacfuctnwgokcsto.supabase.co/functions/v1/";
export const MAX_PHOTO_BYTES = 25 * 1024 * 1024;

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error ?? "error");
    this.status = status; // 0 = no network
    this.state = body?.state;
    this.body = body;
  }
}

async function post(fn, body) {
  let res;
  try {
    res = await fetch(BASE + fn, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), referrerPolicy: "no-referrer" });
  } catch { throw new ApiError(0, null); }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

export async function openForm(token) {
  try { return await post("open-form", { token }); } catch (e) {
    if (e.state) return { state: e.state };
    throw e;
  }
}

/** Public link: { state: open | closed | not_found, form } */
export async function publicInfo(ptoken) {
  try { return await post("public-form", { ptoken, action: "info" }); } catch (e) {
    if (e.state) return { state: e.state };
    throw e;
  }
}

/** Public link: starts this person's own form. Returns { state: "open", token }; throws ApiError (body.fields, 429). */
export const publicStart = (ptoken, p) => post("public-form", {
  ptoken, action: "start", first: p.first, last: p.last, cell: p.cell, email: p.email, website: p.website,
});

export async function fetchBytes(url) {
  let res;
  try { res = await fetch(url, { referrerPolicy: "no-referrer" }); } catch { throw new ApiError(0, null); }
  if (!res.ok) throw new ApiError(res.status, null);
  return new Uint8Array(await res.arrayBuffer());
}

/** JPEG/PNG go up untouched; HEIC/WebP etc. are re-encoded at full size as JPEG 0.92. Cached on the entry. */
export async function uploadBlob(entry) {
  if (entry.blob) return entry.blob;
  const { file } = entry;
  if (file.type === "image/jpeg" || file.type === "image/png") return (entry.blob = file);
  const img = new Image();
  img.src = URL.createObjectURL(file);
  try { await img.decode(); } finally { URL.revokeObjectURL(img.src); }
  const c = document.createElement("canvas");
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  c.getContext("2d").drawImage(img, 0, 0);
  entry.blob = await new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("encode"))), "image/jpeg", 0.92));
  return entry.blob;
}

/** files: { BoxKey: [{file}] } -> { BoxKey: [storage path] } */
export async function uploadPhotos(token, files, onProgress) {
  const keys = Object.keys(files).filter((k) => files[k].length);
  if (!keys.length) return {};
  const counts = Object.fromEntries(keys.map((k) => [k, files[k].length]));
  const { uploads } = await post("submit", { token, action: "photo_urls", photos: counts });
  const total = keys.reduce((n, k) => n + counts[k], 0);
  let done = 0;
  const paths = {};
  for (const k of keys) {
    paths[k] = [];
    for (let i = 0; i < counts[k]; i++) {
      const blob = await uploadBlob(files[k][i]);
      const slot = uploads[k][i];
      let res;
      try {
        res = await fetch(slot.url, { method: "PUT", headers: { "Content-Type": blob.type, "x-upsert": "true" }, body: blob });
      } catch { throw new ApiError(0, null); }
      if (!res.ok) throw new ApiError(res.status, null);
      paths[k].push(slot.path);
      onProgress?.(++done, total);
    }
  }
  return paths;
}

export const submitForm = (token, payload) => post("submit", { token, action: "submit", ...payload });
