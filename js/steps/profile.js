// "Set up your profile": first form for a contact (or "Edit my profile"), and the public link start screen.
// Name, email, cell, address; ZIP fills city and state. Fields carry autocomplete names so the phone
// offers its saved contact card. Rules live in profile-rules.js.
import { h } from "../dom.js";
import { t } from "../i18n.js";
import { publicStart } from "../api.js";
import { lookupZip } from "../zip.js";
import { PROFILE_FIELDS, STATES, DEFAULT_STATE, profileError, cleanProfile, capitalize, showCell, cleanZip } from "../profile-rules.js";

/** Fields bound to draft (kept by the caller so EN/ES switches keep what was typed). draft.noMiddle,
 *  draft.cityAuto live on it too. Returns { cards, validate(), serverBad(fields) }. */
function profileFields(draft) {
  draft.state ||= DEFAULT_STATE;
  const shown = draft.shown ??= new Set();
  const cards = {}, inputs = {};

  const check = (key, forced = false) => {
    const e = forced ? "pe_server" : shown.has(key) ? profileError(key, draft[key], { noMiddle: draft.noMiddle }) : null;
    cards[key].err.textContent = e ? t(e) : "";
    cards[key].classList.toggle("invalid", !!e);
    return !e;
  };
  const set = (key, v) => { draft[key] = v; if (inputs[key]) inputs[key].value = v; };

  const tidyOnBlur = {
    first: capitalize, middle: capitalize, last: capitalize, city: capitalize,
    cell: showCell, zip: cleanZip, email: (v) => v.trim().toLowerCase(),
  };

  async function fillFromZip() {
    const hit = await lookupZip(cleanZip(draft.zip));
    if (!hit || (draft.city && !draft.cityAuto)) return;
    set("city", hit.city); set("state", hit.state); draft.cityAuto = true;
    if (shown.has("city")) check("city");
    check("state");
  }

  for (const f of PROFILE_FIELDS) {
    const id = `pf-${f.key}`;
    const err = h("div", { class: "err", role: "alert" });
    let input;
    if (f.select) {
      input = h("select", { id, autocomplete: f.autocomplete, onchange: (e) => { draft.state = e.target.value; shown.add("state"); check("state"); } },
        STATES.map((s) => h("option", { value: s, selected: draft.state === s }, s)));
    } else {
      input = h("input", {
        id, type: f.type ?? "text", value: draft[f.key] ?? "", autocomplete: f.autocomplete, inputmode: f.inputmode,
        maxlength: f.max, autocapitalize: f.key === "email" ? "off" : "words", spellcheck: "false",
        oninput: (e) => {
          draft[f.key] = e.target.value;
          if (f.key === "city") draft.cityAuto = false;
          if (f.key === "zip" && /^\d{5}$/.test(e.target.value.trim())) fillFromZip();
          if (shown.has(f.key)) check(f.key);
        },
        onblur: (e) => {
          if (tidyOnBlur[f.key] && e.target.value.trim()) set(f.key, tidyOnBlur[f.key](e.target.value));
          if (f.key === "zip") fillFromZip();
          shown.add(f.key); check(f.key);
        },
      });
    }
    inputs[f.key] = input;
    const label = h("label", { class: "q", for: id }, t(`p_${f.key}`),
      f.key === "middle" ? null : f.optional ? h("span", { class: "muted small" }, ` ${t("optional")}`) : h("span", { class: "req", "aria-label": t("required") }, " *"));
    const extra = f.key === "middle" ? noMiddleBox() : null;
    const card = h("div", { class: "card" }, label, input, extra, err);
    card.err = err;
    cards[f.key] = card;
  }
  if (draft.noMiddle) inputs.middle.disabled = true;

  function noMiddleBox() {
    const box = h("input", { type: "checkbox", checked: !!draft.noMiddle, onchange: (e) => {
      draft.noMiddle = e.target.checked;
      if (draft.noMiddle) set("middle", "");
      inputs.middle.disabled = draft.noMiddle;
      shown.add("middle"); check("middle");
    } });
    return h("label", { class: "agree small" }, box, h("span", null, t("p_noMiddle")));
  }

  return {
    cards: PROFILE_FIELDS.map((f) => cards[f.key]),
    validate() {
      PROFILE_FIELDS.forEach((f) => shown.add(f.key));
      const ok = PROFILE_FIELDS.map((f) => check(f.key)).every(Boolean);
      if (!ok) Object.values(cards).find((c) => c.classList.contains("invalid"))?.scrollIntoView({ block: "center", behavior: "smooth" });
      return ok;
    },
    serverBad(fields) { fields.forEach((k) => cards[k] && check(k, true)); },
  };
}

/** What setup sends: the cleaned profile (draft keeps screen-only flags). */
export const profilePayload = (draft) => cleanProfile(draft, { noMiddle: draft.noMiddle });

// ---------- step inside a form ----------
export function renderProfile(el, app) {
  const f = profileFields(app.profile);
  app.profileForm = f;
  const first = app.needsProfile;
  el.append(
    h("div", { class: "step-head" }, h("div", { class: "eyebrow" }, t("stepOf", app.i + 1, app.steps.length)),
      h("h1", null, t(first ? "p_setupTitle" : "p_editTitle")), h("p", { class: "muted" }, t(first ? "p_setupHelp" : "p_editHelp"))),
    h("div", { class: "cards" }, f.cards));
}

export const validateProfile = (app) => app.profileForm?.validate() ?? true;

// ---------- public link start (#p=) ----------
const draft = { website: "" }; // kept across EN/ES switches

/** Fills `el` and returns submit() for the footer button. resume: "open" | "done" | null. */
export function renderStart(el, { ptoken, resume, onResume, onStarted, onState }) {
  const f = profileFields(draft);
  const status = h("p", { class: "err", role: "alert" });
  // Bots fill every box; people never see this one.
  const trap = h("input", { class: "hp", type: "text", name: "website", tabindex: "-1", autocomplete: "off", "aria-hidden": true, value: draft.website, oninput: (e) => { draft.website = e.target.value; } });
  const banner = resume ? h("div", { class: "card resume" },
    h("div", { class: "q" }, t(resume === "open" ? "resume_open" : "resume_done")),
    h("button", { type: "button", class: "btn ghost", onclick: onResume }, t(resume === "open" ? "continue" : "viewCopy"))) : null;

  el.append(...[
    h("div", { class: "step-head" }, h("div", { class: "eyebrow" }, t("p_eyebrow")), h("h1", null, t("p_title")), h("p", { class: "muted" }, t("p_help"))),
    banner, h("div", { class: "cards" }, f.cards), trap, status].filter(Boolean));

  let busy = false;
  return async function submit(button) {
    if (busy || !f.validate()) return;
    busy = true; status.textContent = ""; button.disabled = true; button.textContent = t("starting");
    try {
      const data = await publicStart(ptoken, profilePayload(draft), draft.website);
      if (data.state === "open" && data.token) return onStarted(data.token);
      onState(data.state ?? "not_found");
    } catch (e) {
      const fields = e.body?.fields ?? [];
      f.serverBad(fields);
      if (e.state) return onState(e.state);
      status.textContent = e.status === 0 ? t("netError") : e.status === 429 ? t("too_many") : fields.length ? "" : t("serverError");
    } finally {
      busy = false; button.disabled = false; button.textContent = t("start");
    }
  };
}
