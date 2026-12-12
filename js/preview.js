// Preview mode (#preview: the Mac app pushes a form in) and the localhost click-through (#demo, #demo-profile).
export const isPreview = () => location.hash === "#preview";
export const isDemo = () => location.hash.startsWith("#demo");

const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Payload from the Mac app -> the same shape open-form returns, plus preview: true. */
export function fromPayload(p) {
  const other = p.role === "signer1" ? "signer2" : "signer1";
  const signers = p.signers ?? [{ role: p.role, name: p.signer?.name ?? "", status: "pending" },
    ...(p.boxes.some((b) => b.assignee === other) ? [{ role: other, name: "Signer 2", status: "pending" }] : [])];
  return { preview: true, state: "open", form: p.form, boxes: p.boxes, role: p.role, answers: p.answers ?? {}, signer: p.signer ?? {}, signers,
    pdfBytes: p.pdf_base64 ? b64(p.pdf_base64) : null };
}

export async function loadDemo() {
  const [json, pdf] = await Promise.all([fetch("tests/demo.json").then((r) => r.json()), fetch("tests/demo.pdf").then((r) => r.arrayBuffer())]);
  const data = fromPayload(json);
  data.pdfBytes = new Uint8Array(pdf);
  if (location.hash === "#demo-profile") { // first form for a contact: profile setup step
    Object.assign(data, { needs_profile: true, can_edit_profile: true,
      profile: { first: "Dana", middle: "", last: "Owner", email: "dana@example.com", cell: "7135551234", address1: "", address2: "", city: "", state: "", zip: "" } });
  }
  return data;
}

/** #demo-state=<kind> shows a state screen without a server (copy, copy_pending, waiting, ...). */
export function demoState() {
  const m = /^#demo-state=([a-z_]+)$/.exec(location.hash);
  if (!m) return null;
  const form = { name: "Demo contractor packet", copies_expire_at: "2027-01-10T00:00:00Z" };
  return { kind: m[1], form, data: { names: "Dana Owner", url: m[1] === "copy" ? "#" : null, until: form.copies_expire_at } };
}
