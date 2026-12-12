// ZIP code -> city and state, from the ZIP list built into the page (vendor/zip, ~260 KB over the wire).
// Loaded only when someone types a ZIP; no outside service.
let table = null;

async function load() {
  if (!table) table = fetch(new URL("../vendor/zip/us-zips.json", import.meta.url)).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  return table;
}

/** { city, state } for a 5-digit (or ZIP+4) code, or null. */
export async function lookupZip(zip) {
  const z = /^(\d{5})(-\d{4})?$/.exec(String(zip ?? "").trim())?.[1];
  if (!z) return null;
  const hit = (await load())[z];
  if (!hit) return null;
  const [city, state] = hit.split("|");
  return { city, state };
}
