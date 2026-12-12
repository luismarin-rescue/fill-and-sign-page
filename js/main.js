// Start-up, routing and the page shell (top bar, progress, step area, Back / Next), plus public links (#p=)
// and the Mac engine mode (#engine, engine.js).
import { h } from "./dom.js";
import { t, getLang, setLang, initLang } from "./i18n.js";
import { openForm, publicInfo } from "./api.js";
import { isQuestion, progress, needsSignature, needsInitials } from "./rules.js";
import { makePads, renderSign, validateSign, exportPads } from "./steps/sign.js";
import { renderQuestions, validateQuestions, photoCounts } from "./steps/questions.js";
import { renderReview, validateReview, finish } from "./steps/review.js";
import { renderStart, renderProfile, validateProfile } from "./steps/profile.js";
import { autoFromProfile, initialsOf } from "./profile-rules.js";
import { openViewer } from "./viewer.js";
import { stateView } from "./states.js";
import { isPreview, isDemo, fromPayload, loadDemo, demoState } from "./preview.js";

const root = document.getElementById("app");
const app = { data: null, form: {}, steps: [], i: 0 };
let main, bar, current = () => render();

app.updateProgress = () => {
  if (!bar) return;
  const step = app.steps[app.i];
  const p = progress(app.boxes, app.role, app.values, photoCounts(app));
  const pct = step === "review" ? 100 : p.total && step === "questions" ? (p.done / p.total) * 100 : (app.i / app.steps.length) * 100;
  bar.style.width = `${Math.round(pct)}%`;
};
app.showBox = (box) => openViewer(app, { box });
app.syncSignature = () => exportPads(app);
/** Signature or initials to show for this signer: newly drawn, else their saved one (unless redrawing). */
app.sigFor = (kind) => app.sig[kind] ?? (app.useSaved(kind) ? app.savedSig[kind] : null);
app.typedName = () => (app.profile?.first ? `${app.profile.first} ${app.profile.last}`.trim() : app.signer?.name ?? "");
app.typedInitials = () => initialsOf(app.profile?.first ? app.profile : { first: app.signer?.name ?? "" });
app.useSaved = (kind) => !app.redraw && !app.needsProfile && !!app.savedSig?.[kind];
app.editProfile = () => { app.editingProfile = true; buildSteps(); app.go(app.steps.indexOf("profile")); };
app.changeSignature = () => { app.redraw = true; app.pads = makePads(app); buildSteps(); app.go(app.steps.indexOf("sign")); };
app.go = (i) => { app.i = i; render(); };
app.reload = () => boot();
app.finished = (state) => (state === "copy" ? boot() : showState("done"));
let pendingChecks = 0;

/** Download PDF: ask for a fresh 10-minute link on each tap (the page may have sat open a while). */
app.downloadCopy = async (demoUrl) => {
  if (!app.token) { if (demoUrl) location.href = demoUrl; return; }
  try {
    const data = await openForm(app.token);
    if (data.state === "copy" && data.final_pdf_url) location.href = data.final_pdf_url;
    else route(data);
  } catch { showState("error"); }
};

function langSwitch() {
  return h("div", { class: "seg", role: "group", "aria-label": t("langLabel") }, ["en", "es"].map((l) =>
    h("button", { type: "button", class: getLang() === l ? "on" : "", "aria-pressed": getLang() === l, onclick: () => { setLang(l); current(); } }, l.toUpperCase())));
}

function topRow() {
  return h("div", { class: "top-row" }, h("div", { class: "form-name" }, h("span", { class: "name" }, app.form?.name ?? ""), app.preview ? h("span", { class: "pill" }, t("preview")) : null), langSwitch());
}

function showState(kind, data) {
  current = () => showState(kind, data);
  document.title = app.form?.name ?? "";
  root.replaceChildren(h("header", { class: "top" }, topRow()), h("main", { class: "scroll" }, stateView(app, kind, data)));
}

function render() {
  current = render;
  document.title = app.form?.name ?? "";
  const last = app.i === app.steps.length - 1;
  bar = h("div", { class: "bar-fill" });
  main = h("main", { class: "scroll", id: "main" });
  const step = app.steps[app.i];
  if (step === "profile") renderProfile(main, app);
  else if (step === "sign") renderSign(main, app);
  else if (step === "questions") renderQuestions(main, app);
  else renderReview(main, app);
  root.replaceChildren(
    h("header", { class: "top" }, topRow(),
      h("div", { class: "top-row" }, h("div", { class: "bar", role: "progressbar" }, bar),
        h("button", { type: "button", class: "link", onclick: () => openViewer(app) }, t("viewDocument")))),
    main,
    h("footer", { class: "bottom" },
      h("button", { type: "button", class: "btn back", disabled: app.i === 0, onclick: () => { app.i--; render(); } }, t("back")),
      h("button", { type: "button", class: "btn primary grow", onclick: next }, t(last ? "finish" : "next"))));
  app.updateProgress();
}

async function next() {
  const step = app.steps[app.i];
  if (step === "profile") {
    if (!validateProfile(app)) return;
    Object.assign(app.answers, autoFromProfile(app.boxes, app.role, app.profile));
    for (const pad of Object.values(app.pads)) if (!pad.touched) pad.text = pad.kind === "signature" ? app.typedName() : app.typedInitials();
  }
  if (step === "sign" && !(await validateSign(app))) return;
  if (step === "questions" && !validateQuestions(app)) return;
  if (step === "review") { if (validateReview(app)) finish(app); return; }
  app.i++;
  render();
}

/** Steps for this signer: profile setup (first form or "Edit my profile"), signature (unless saved ones
 *  cover it), questions, review. */
function buildSteps() {
  const sig = needsSignature(app.boxes, app.role), ini = needsInitials(app.boxes, app.role);
  const sign = app.needsProfile || app.redraw || (sig && !app.savedSig.signature) || (ini && !app.savedSig.initials);
  app.steps = [...(app.editingProfile ? ["profile"] : []), ...(sign && Object.keys(app.pads).length ? ["sign"] : []),
    ...(app.boxes.some((b) => b.assignee === app.role && isQuestion(b)) ? ["questions"] : []), "review"];
}

/** Saved signature/initials as data URLs (their links last 10 minutes; the page may sit open longer). */
async function loadSaved(urls) {
  const out = {};
  for (const [kind, url] of Object.entries(urls ?? {})) {
    try {
      const blob = await (await fetch(url, { referrerPolicy: "no-referrer" })).blob();
      out[kind] = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
    } catch { /* fall back to drawing it */ }
  }
  return out;
}

async function start(data) {
  Object.assign(app, { data, form: data.form, boxes: data.boxes, role: data.role ?? data.signer.role, signer: data.signer, signers: data.signers ?? [],
    answers: data.answers ?? {}, values: {}, files: {}, sig: {}, touched: new Set(), showErrors: false, agreed: false, i: 0,
    preview: !!data.preview, token: data.token, documentUrl: data.document_url, photoUrls: data.photo_urls, imageUrls: data.images, pdfBytes: data.pdfBytes ?? null });
  for (const b of app.boxes) if (b.assignee === app.role && isQuestion(b)) app.values[b.key] = app.answers[b.key] ?? b.default_value ?? "";
  const p = data.profile ?? null;
  Object.assign(app, { needsProfile: !!data.needs_profile, canEditProfile: !!data.can_edit_profile, redraw: false,
    profile: p ? { ...p, noMiddle: !data.needs_profile && !p.middle ? true : undefined } : null, savedSig: await loadSaved(data.saved) });
  app.editingProfile = app.needsProfile;
  app.pads = makePads(app);
  buildSteps();
  render();
}

function route(data) {
  app.form = data.form ?? app.form;
  const others = (data.signers ?? []).filter((s) => s.role !== data.signer?.role && s.status !== "completed").map((s) => s.name).join(", ");
  switch (data.state) {
    case "open": return start(data);
    case "submitted": return showState("waiting", { names: others });
    case "copy":
      // The final PDF takes a few seconds to build: check again by itself for about a minute.
      if (!data.final_pdf_url && app.token && pendingChecks++ < 12) setTimeout(boot, 5000);
      return showState(data.final_pdf_url ? "copy" : "copy_pending", { url: data.final_pdf_url, until: data.form?.copies_expire_at });
    case "canceled": case "expired": case "copy_expired": return showState(data.state);
    default: return showState("not_found");
  }
}

// ---------- public link (#p=<token>) ----------
const RESUME = "fas-public:"; // this phone's own form per public link, so reopening the link resumes it

function remembered(ptoken) {
  try { return localStorage.getItem(RESUME + ptoken.slice(0, 16)); } catch { return null; }
}
function remember(ptoken, token) {
  try { localStorage.setItem(RESUME + ptoken.slice(0, 16), token); } catch { /* private mode: no resume */ }
}

/** Switch to the person's own link and run the normal form. */
function openLink(token) {
  history.replaceState(null, "", `#t=${token}`);
  pendingChecks = 0;
  boot();
}

async function resumeFor(ptoken) {
  const token = remembered(ptoken);
  if (!token) return null;
  const data = await openForm(token).catch(() => null);
  if (data?.state === "open") return { token, kind: "open" };
  if (data?.state === "submitted" || data?.state === "copy") return { token, kind: "done" };
  return null;
}

async function bootPublic(ptoken) {
  const [info, resume] = await Promise.all([publicInfo(ptoken), resumeFor(ptoken)]);
  app.form = info.form ?? {};
  if (info.state === "open") return showStart(ptoken, resume);
  if (info.state === "closed") return resume ? openLink(resume.token) : showState("closed"); // started forms can still finish
  return showState("not_found");
}

function showStart(ptoken, resume) {
  current = () => showStart(ptoken, resume);
  document.title = app.form?.name ?? "";
  const body = h("main", { class: "scroll" });
  const submit = renderStart(body, {
    ptoken, resume: resume?.kind,
    onResume: () => openLink(resume.token),
    onStarted: (token) => { remember(ptoken, token); openLink(token); },
    onState: (state) => showState(state === "closed" ? "closed" : "not_found"),
  });
  const button = h("button", { type: "button", class: "btn primary grow", onclick: () => submit(button) }, t("start"));
  root.replaceChildren(h("header", { class: "top" }, topRow()), body, h("footer", { class: "bottom" }, button));
}

async function boot() {
  initLang();
  if (location.hash === "#engine") { // the Mac app draws PDFs with this page's code (engine.js)
    const { installEngine } = await import("./engine.js");
    return installEngine();
  }
  if (isPreview()) {
    window.fillAndSignPreview = (payload) => start(fromPayload(payload));
    return;
  }
  if (isDemo()) {
    const demo = demoState();
    if (demo) { app.form = demo.form; return showState(demo.kind, demo.data); }
    return start(await loadDemo());
  }
  const ptoken = /^#p=([A-Za-z0-9_-]{43})$/.exec(location.hash)?.[1];
  if (ptoken) {
    try { return await bootPublic(ptoken); } catch { return showState("error"); }
  }
  const token = /^#t=([A-Za-z0-9_-]{16,})$/.exec(location.hash)?.[1];
  if (!token) return showState("not_found");
  try {
    const data = await openForm(token);
    app.token = token;
    data.token = token;
    route(data);
  } catch { showState("error"); }
}

boot();
