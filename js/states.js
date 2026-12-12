// Full-page messages: done, waiting, canceled, expired, not found, closed (public link off), copy, copy expired, no connection.
import { h } from "./dom.js";
import { t, getLang } from "./i18n.js";

const ICON = { done: "✓", waiting: "…", copy: "✓", copy_pending: "…" };

/** kind: done | waiting | canceled | expired | not_found | closed | copy | copy_pending | copy_expired | error */
export function stateView(app, kind, data = {}) {
  const body = h("p", { class: "muted" });
  const actions = h("div", { class: "state-actions" });
  const title = t(`${kind}_title`);
  switch (kind) {
    case "waiting": body.textContent = t("waiting_body", data.names ?? ""); break;
    case "copy":
      body.textContent = t("copy_body");
      actions.append(h("button", { type: "button", class: "btn primary", onclick: () => app.downloadCopy(data.url) }, t("download")));
      break;
    case "copy_pending": body.textContent = t("copy_pending_body"); actions.append(h("button", { type: "button", class: "btn primary", onclick: () => app.reload() }, t("refresh"))); break;
    case "error": body.textContent = t("error_body"); actions.append(h("button", { type: "button", class: "btn primary", onclick: () => app.reload() }, t("retry"))); break;
    default: body.textContent = t(`${kind}_body`);
  }
  const card = h("div", { class: "state" }, h("div", { class: `state-icon ${kind}` }, ICON[kind] ?? "!"), h("h1", null, title), body, actions);
  if (kind === "copy" && data.until) card.insertBefore(h("p", { class: "muted small" }, t("copy_until", new Date(data.until).toLocaleDateString(getLang(), { year: "numeric", month: "long", day: "numeric" }))), actions);
  return card;
}
