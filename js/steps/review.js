// Step 3: check the signing spots and answers, agree (ESIGN consent), then upload photos and files and submit.
import { h } from "../dom.js";
import { t, getLang } from "../i18n.js";
import { submitForm, uploadAll } from "../api.js";
import { signatureSpots, visibleQuestions, submission, display, normalize, optionLabel, questionText } from "../rules.js";
import { exportPads } from "./sign.js";
import { profilePayload } from "./profile.js";
import { fullName, oneLineAddress, showCell } from "../profile-rules.js";

let agreeErr;

export function renderReview(el, app) {
  const spots = signatureSpots(app.boxes, app.role);
  const spotRows = spots.map((b) => h("div", { class: "row-item" },
    h("div", null, h("div", { class: "muted small" }, `${t("pageShort", b.page + 1)} · ${t(b.type)}`),
      app.sigFor(b.type) ? h("img", { class: "sig-img", src: app.sigFor(b.type), alt: "" }) : null),
    h("button", { type: "button", class: "link", onclick: () => app.showBox(b) }, t("showMe"))));
  const qs = visibleQuestions(app.boxes, app.role, app.values);
  const answers = qs.map((b) => {
    const v = app.values[b.key] ?? "";
    const shown = b.type === "photo" ? t("photos", app.files[b.key]?.length ?? 0)
      : b.type === "file" ? (app.files[b.key] ?? []).map((f) => f.file.name).join(", ")
      : b.type === "radio" || b.type === "dropdown" ? optionLabel(b, v, getLang())
      : b.type === "checkbox" ? t(v === "Checked" ? "checked" : "unchecked") : display(b, normalize(b, v));
    return h("div", { class: "answer" }, h("div", { class: "muted small" }, questionText(b, getLang())), h("div", null, shown || t("noAnswer")));
  });
  const agree = h("input", { type: "checkbox", checked: app.agreed, onchange: () => { app.agreed = agree.checked; if (agree.checked) agreeErr.textContent = ""; } });
  agreeErr = h("div", { class: "err", role: "alert" });
  el.append(
    h("div", { class: "step-head" }, h("div", { class: "eyebrow" }, t("stepOf", app.i + 1, app.steps.length)), h("h1", null, t("reviewTitle")),
      spots.length ? h("p", { class: "muted" }, t("reviewHelp", spots.length)) : null),
    spots.length ? h("div", { class: "card list" }, spotRows, app.useSaved("signature") || app.useSaved("initials")
      ? h("button", { type: "button", class: "link", onclick: app.changeSignature }, t("changeSignature")) : null) : null,
    infoCard(app),
    answers.length ? h("div", { class: "card" }, h("div", { class: "card-head" }, h("strong", null, t("yourAnswers")),
      app.steps.includes("questions") ? h("button", { type: "button", class: "link", onclick: () => app.go(app.steps.indexOf("questions")) }, t("edit")) : null), answers) : null,
    h("div", { class: "card" }, h("label", { class: "agree" }, agree, h("span", null, t("agree"))),
      h("details", { class: "consent" }, h("summary", null, t("consentMore")), t("consentFull").map((p) => h("p", null, p))), agreeErr));
}

/** "Your info" from their profile, with Edit (opens "Edit my profile"). */
function infoCard(app) {
  const p = app.profile;
  if (!p?.first || !app.canEditProfile) return null;
  const line = (label, v) => h("div", { class: "answer" }, h("div", { class: "muted small" }, t(label)), h("div", null, v || t("noAnswer")));
  return h("div", { class: "card" },
    h("div", { class: "card-head" }, h("strong", null, t("yourInfo")), h("button", { type: "button", class: "link", onclick: app.editProfile }, t("edit"))),
    line("p_name", fullName(p)), line("p_cell", showCell(p.cell)), line("p_email", p.email), line("p_address", oneLineAddress(p)));
}

export function validateReview(app) {
  if (app.agreed) return true;
  agreeErr.textContent = t("agreeNeeded");
  agreeErr.scrollIntoView({ block: "center", behavior: "smooth" });
  return false;
}

function overlay(text) {
  const msg = h("p", null, text);
  const actions = h("div", { class: "row" });
  const box = h("div", { class: "overlay", role: "alertdialog", "aria-modal": "true" }, h("div", { class: "dialog" }, h("div", { class: "spinner" }), msg, actions));
  document.body.append(box);
  return {
    text: (s) => { msg.textContent = s; },
    close: () => box.remove(),
    ask: (s, buttons) => { box.classList.add("stopped"); msg.textContent = s; actions.replaceChildren(...buttons.map(([label, fn, cls]) => h("button", { type: "button", class: `btn ${cls ?? ""}`, onclick: fn }, label))); },
  };
}

export async function finish(app) {
  if (app.preview) {
    const o = overlay("");
    o.ask(t("previewOnly"), [[t("ok"), o.close, "primary"]]);
    return;
  }
  const o = overlay(t("sending"));
  try {
    await exportPads(app);
    const shown = visibleQuestions(app.boxes, app.role, app.values).filter((b) => app.files[b.key]?.length);
    const pick = (type) => Object.fromEntries(shown.filter((b) => b.type === type).map((b) => [b.key, app.files[b.key]]));
    const up = await uploadAll(app.token, pick("photo"), pick("file"), (a, n, isFile) => o.text(t(isFile ? "uploadingFile" : "uploading", a, n)));
    o.text(t("signing"));
    const res = await submitForm(app.token, { answers: submission(app.boxes, app.role, app.values), photos: up.photos, files: up.files, consent: true,
      ...(app.sig.signature ? { signature: app.sig.signature } : {}), ...(app.sig.initials ? { initials: app.sig.initials } : {}),
      ...(app.editingProfile ? { profile: profilePayload(app.profile) } : {}),
      use_saved: { signature: !app.sig.signature && app.useSaved("signature"), initials: !app.sig.initials && app.useSaved("initials") } });
    o.close();
    app.finished(res.state);
  } catch (e) {
    if (e.status === 409) { o.close(); app.reload(); return; }
    if (e.body?.error === "bad_profile" && app.steps.includes("profile")) {
      o.close(); app.go(app.steps.indexOf("profile")); app.profileForm?.serverBad(e.body.fields ?? []); return;
    }
    o.ask(t(e.status === 0 ? "netError" : "serverError"), [[t("retry"), () => { o.close(); finish(app); }, "primary"], [t("cancel"), o.close]]);
  }
}
