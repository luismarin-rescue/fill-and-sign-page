// Tiny element builder: h("button", { class: "x", onclick: fn }, "text", child...)
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    const aria = k.startsWith("aria-");
    if (v == null || (v === false && !aria)) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "for") el.htmlFor = v;
    else if (["value", "checked", "disabled", "type", "multiple", "accept", "capture", "href", "src", "alt", "download"].includes(k)) el[k] = v;
    else el.setAttribute(k, v === true && !aria ? "" : String(v));
  }
  el.append(...kids.flat().filter((c) => c != null && c !== false));
  return el;
}
