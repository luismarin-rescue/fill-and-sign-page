// Step 2: one card per visible question. Cards are cached per box so typing never loses focus.
import { h } from "../dom.js";
import { t, getLang } from "../i18n.js";
import { MAX_PHOTO_BYTES } from "../api.js";
import { visibleQuestions, answerError, normalize, display, optionLabel, questionText, progress, fileLimit } from "../rules.js";

let cards, list, eyebrow, app;

export const photoCounts = (a) => Object.fromEntries(Object.entries(a.files).map(([k, v]) => [k, v.length]));

export function renderQuestions(el, appRef) {
  app = appRef; cards = new Map();
  eyebrow = h("div", { class: "eyebrow" });
  list = h("div", { class: "cards" });
  el.append(h("div", { class: "step-head" }, eyebrow), list);
  app.refreshQuestions = refresh;
  refresh();
}

function refresh() {
  const vis = visibleQuestions(app.boxes, app.role, app.values);
  const want = vis.map((b) => cardFor(b));
  want.forEach((c, i) => { if (list.children[i] !== c) list.insertBefore(c, list.children[i] ?? null); });
  while (list.children.length > want.length) list.lastChild.remove();
  for (const c of want) showError(c);
  const p = progress(app.boxes, app.role, app.values, photoCounts(app));
  eyebrow.textContent = `${t("stepOf", app.i + 1, app.steps.length)} · ${t("answered", p.done, p.total)}`;
  app.updateProgress();
}

function showError(card) {
  const b = card.box;
  const code = card.extra || ((app.showErrors || app.touched.has(b.key)) ? answerError(b, app.values[b.key], app.files[b.key]?.length ?? 0) : null);
  card.err.textContent = code ? t(card.extra ? code : `err_${code}`) : "";
  card.classList.toggle("invalid", !!code);
}

function touch(b) { app.touched.add(b.key); refresh(); }

function cardFor(b) {
  if (cards.has(b.key)) return cards.get(b.key);
  const q = questionText(b, getLang());
  const err = h("div", { class: "err", role: "alert" });
  const card = h("div", { class: "card", "data-key": b.key },
    h("div", { class: "card-head" },
      h("label", { class: "q", for: `q-${b.key}`, id: `ql-${b.key}` }, q, b.required ? h("span", { class: "req", title: t("required"), "aria-label": t("required") }, " *") : null),
      h("button", { type: "button", class: "link", onclick: () => app.showBox(b) }, t("showWhere"))),
    control(b, q), err);
  card.box = b; card.err = err; card.extra = "";
  cards.set(b.key, card);
  return card;
}

function control(b, q) {
  const id = `q-${b.key}`;
  const set = (v) => { app.values[b.key] = v; };
  const val = () => app.values[b.key] ?? "";
  const common = { id, "aria-labelledby": `ql-${b.key}`, onblur: () => touch(b) };
  switch (b.type) {
    case "checkbox": {
      const row = h("button", { type: "button", id, role: "switch", class: "toggle" }, h("span", { class: "knob" }), h("span", null));
      const paint = () => { const on = val() === "Checked"; row.setAttribute("aria-checked", on); row.lastChild.textContent = t(on ? "checked" : "unchecked"); };
      row.addEventListener("click", () => { set(val() === "Checked" ? "Unchecked" : "Checked"); paint(); touch(b); });
      paint();
      return row;
    }
    case "radio": {
      const btns = (b.options ?? []).map((o) => h("button", { type: "button", role: "radio", class: "opt", onclick: () => { set(o.en); paintR(); touch(b); } }, optionLabel(b, o.en, getLang())));
      const paintR = () => btns.forEach((x, i) => { const on = val() === b.options[i].en; x.setAttribute("aria-checked", on); x.classList.toggle("on", on); });
      paintR();
      return h("div", { class: "opts", role: "radiogroup", "aria-labelledby": `ql-${b.key}` }, btns);
    }
    case "dropdown": {
      const sel = h("select", { ...common, onchange: () => { set(sel.value); touch(b); } }, h("option", { value: "" }, t("choose")),
        (b.options ?? []).map((o) => h("option", { value: o.en }, optionLabel(b, o.en, getLang()))));
      sel.value = val();
      return sel;
    }
    case "photo": return photoControl(b);
    case "file": return fileControl(b);
    default: {
      const fc = b.format_check;
      const attrs = { ...common, type: "text", value: val(), autocomplete: "off", autocapitalize: "sentences" };
      if (b.type === "date" || fc === "date") attrs.type = "date";
      else if (b.type === "number" || b.type === "dollar") attrs.inputmode = "decimal";
      else if (fc === "phone") Object.assign(attrs, { type: "tel", inputmode: "tel", autocomplete: "tel" });
      else if (fc === "email") Object.assign(attrs, { type: "email", inputmode: "email", autocomplete: "email", autocapitalize: "none" });
      else if (fc === "zip") Object.assign(attrs, { inputmode: "numeric", autocomplete: "postal-code" });
      else if (fc === "ssn" || fc === "ein") Object.assign(attrs, { inputmode: "numeric", autocapitalize: "none", spellcheck: "false" });
      const input = h("input", { ...attrs, oninput: () => { set(input.value); refresh(); },
        onblur: () => {
          const n = normalize(b, input.value);
          set(n);
          input.value = b.type === "text" && ["phone", "ssn", "ein"].includes(fc) ? display(b, n) : n;
          touch(b);
        } });
      return b.type === "dollar" ? h("div", { class: "money" }, h("span", null, "$"), input) : input;
    }
  }
}

function photoControl(b) {
  const max = Math.max(1, b.photo_count ?? 1);
  const files = (app.files[b.key] ??= []);
  const thumbs = h("div", { class: "thumbs" });
  const count = h("div", { class: "muted small" });
  const pick = (capture) => {
    const input = h("input", { type: "file", accept: "image/*", multiple: !capture && max > 1, capture: capture ? "environment" : null, class: "hidden", "aria-hidden": "true", tabindex: "-1" });
    input.addEventListener("change", () => { add([...input.files]); input.value = ""; });
    return h("button", { type: "button", class: "btn ghost", onclick: () => input.click() }, t(capture ? "takePhoto" : "choosePhoto"), input);
  };
  const buttons = h("div", { class: "row" }, pick(true), pick(false));
  function add(picked) {
    const card = cards.get(b.key);
    card.extra = "";
    for (const file of picked) {
      if (files.length >= max) break;
      if (file.size > MAX_PHOTO_BYTES) { card.extra = "err_photo_big"; continue; }
      files.push({ file, url: URL.createObjectURL(file) });
    }
    paint(); touch(b);
  }
  function paint() {
    thumbs.replaceChildren(...files.map((f, i) => h("div", { class: "thumb" }, h("img", { src: f.url, alt: "" }),
      h("button", { type: "button", "aria-label": t("removePhoto"), onclick: () => { URL.revokeObjectURL(f.url); files.splice(i, 1); cards.get(b.key).extra = ""; paint(); touch(b); } }, "×"))));
    count.textContent = t("photoCount", files.length, max);
    buttons.classList.toggle("hidden", files.length >= max);
  }
  paint();
  return h("div", { class: "photo", id: `q-${b.key}` }, thumbs, count, buttons);
}

// File upload box (COI, W-9, license): PDFs or photos, listed by name.
const FILE_OK = (f) => f.type === "application/pdf" || f.type.startsWith("image/") || /\.(pdf|heic|heif)$/i.test(f.name);

function fileControl(b) {
  const max = fileLimit(b);
  const files = (app.files[b.key] ??= []);
  const names = h("div", { class: "file-list" });
  const count = h("div", { class: "muted small" });
  const pick = (capture) => {
    const input = h("input", { type: "file", accept: capture ? "image/*" : "application/pdf,image/*", multiple: !capture && max > 1,
      capture: capture ? "environment" : null, class: "hidden", "aria-hidden": "true", tabindex: "-1" });
    input.addEventListener("change", () => { add([...input.files]); input.value = ""; });
    return h("button", { type: "button", class: "btn ghost", onclick: () => input.click() }, t(capture ? "takePhoto" : "chooseFile"), input);
  };
  const buttons = h("div", { class: "row" }, pick(false), pick(true));
  function add(picked) {
    const card = cards.get(b.key);
    card.extra = "";
    for (const file of picked) {
      if (files.length >= max) break;
      if (!FILE_OK(file)) { card.extra = "err_file_type"; continue; }
      if (file.size > MAX_PHOTO_BYTES) { card.extra = "err_file_big"; continue; }
      const pdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
      files.push({ file: pdf && file.type !== "application/pdf" ? new File([file], file.name, { type: "application/pdf" }) : file });
    }
    paint(); touch(b);
  }
  function paint() {
    names.replaceChildren(...files.map((f, i) => h("div", { class: "file-item" },
      h("span", { class: "file-name" }, f.file.name),
      h("button", { type: "button", class: "icon-btn", "aria-label": t("removeFile"), onclick: () => { files.splice(i, 1); cards.get(b.key).extra = ""; paint(); touch(b); } }, "×"))));
    count.textContent = `${t("photoCount", files.length, max)} · ${t("fileTypes")}`;
    buttons.classList.toggle("hidden", files.length >= max);
  }
  paint();
  return h("div", { class: "photo", id: `q-${b.key}` }, names, count, buttons);
}

/** Shows every error and scrolls to the first problem. True when all is good. */
export function validateQuestions(a) {
  app = a; app.showErrors = true; refresh();
  const first = visibleQuestions(app.boxes, app.role, app.values)
    .find((b) => answerError(b, app.values[b.key], app.files[b.key]?.length ?? 0));
  if (!first) return true;
  const card = cards.get(first.key);
  card.scrollIntoView({ block: "center", behavior: "smooth" });
  card.querySelector("input:not([type=file]), select, button")?.focus({ preventScroll: true });
  return false;
}
