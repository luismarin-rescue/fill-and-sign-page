// Public link (#p=<token>): asks first name, last name, cell and email, then starts this person's own
// form (public-form "start"). The page then switches to their #t= link and runs the normal steps.
import { h } from "../dom.js";
import { t } from "../i18n.js";
import { publicStart } from "../api.js";
import { checkFormat, phoneDigits } from "../rules.js";

const FIELDS = [
  { key: "first", type: "text", autocomplete: "given-name", err: "err_required" },
  { key: "last", type: "text", autocomplete: "family-name", err: "err_required" },
  { key: "cell", type: "tel", autocomplete: "tel", inputmode: "tel", err: "err_phone" },
  { key: "email", type: "email", autocomplete: "email", inputmode: "email", err: "err_email" },
];
const draft = { first: "", last: "", cell: "", email: "", website: "" }; // kept across EN/ES switches
const ok = {
  first: (v) => v.trim().length > 0 && v.trim().length <= 60,
  last: (v) => v.trim().length > 0 && v.trim().length <= 60,
  cell: (v) => phoneDigits(v) !== null,
  email: (v) => v.trim().length <= 120 && checkFormat("email", v),
};

/** Fills `el` and returns submit() for the footer button. resume: "open" | "done" | null. */
export function renderStart(el, { ptoken, resume, onResume, onStarted, onState }) {
  const cards = {};
  const shown = new Set();
  const status = h("p", { class: "err", role: "alert" });

  const check = (key, serverBad = false) => {
    const bad = serverBad || (shown.has(key) && !ok[key](draft[key]));
    cards[key].err.textContent = bad ? t(FIELDS.find((f) => f.key === key).err) : "";
    cards[key].classList.toggle("invalid", bad);
    return !bad;
  };

  for (const f of FIELDS) {
    const id = `p-${f.key}`;
    const err = h("div", { class: "err", role: "alert" });
    const input = h("input", {
      id, type: f.type, value: draft[f.key], autocomplete: f.autocomplete, inputmode: f.inputmode, maxlength: f.key === "email" ? 120 : 60,
      oninput: (e) => { draft[f.key] = e.target.value; if (shown.has(f.key)) check(f.key); },
      onblur: () => { shown.add(f.key); check(f.key); },
    });
    const card = h("div", { class: "card" }, h("label", { class: "q", for: id }, t(`p_${f.key}`), h("span", { class: "req", "aria-label": t("required") }, " *")), input, err);
    card.err = err;
    cards[f.key] = card;
  }
  // Bots fill every box; people never see this one.
  const trap = h("input", { class: "hp", type: "text", name: "website", tabindex: "-1", autocomplete: "off", "aria-hidden": true, value: draft.website, oninput: (e) => { draft.website = e.target.value; } });

  const banner = resume ? h("div", { class: "card resume" },
    h("div", { class: "q" }, t(resume === "open" ? "resume_open" : "resume_done")),
    h("button", { type: "button", class: "btn ghost", onclick: onResume }, t(resume === "open" ? "continue" : "viewCopy"))) : null;

  el.append(...[
    h("div", { class: "step-head" }, h("div", { class: "eyebrow" }, t("p_eyebrow")), h("h1", null, t("p_title")), h("p", { class: "muted" }, t("p_help"))),
    banner, h("div", { class: "cards" }, FIELDS.map((f) => cards[f.key])), trap, status].filter(Boolean));

  let busy = false;
  return async function submit(button) {
    if (busy) return;
    FIELDS.forEach((f) => shown.add(f.key));
    const good = FIELDS.map((f) => check(f.key)).every(Boolean);
    if (!good) { el.querySelector(".invalid input")?.focus(); return; }
    busy = true; status.textContent = ""; button.disabled = true; button.textContent = t("starting");
    try {
      const data = await publicStart(ptoken, draft);
      if (data.state === "open" && data.token) return onStarted(data.token);
      onState(data.state ?? "not_found");
    } catch (e) {
      const fields = e.body?.fields ?? [];
      fields.forEach((k) => cards[k] && check(k, true));
      if (e.state) return onState(e.state);
      status.textContent = e.status === 0 ? t("netError") : e.status === 429 ? t("too_many") : fields.length ? "" : t("serverError");
    } finally {
      busy = false; button.disabled = false; button.textContent = t("start");
    }
  };
}
