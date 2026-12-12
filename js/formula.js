// Sheets-style formulas for formula boxes, e.g. =SUM(Box1, Box2) * 1.08
// Own small parser (never eval). No DOM: also used by place.js and by finish (Phase 6).
//
// Supports: numbers, "text", TRUE/FALSE, Box keys, ranges (Box1:Box4),
// + - * / ^ & = <> < > <= >=, unary minus, parentheses, and the functions below.
// Blank answers count as 0 in math (like Sheets). A checkbox counts as TRUE/FALSE.

export class FormulaError extends Error {}

const FUNCS = {
  SUM: (args) => flat(args).reduce((s, v) => s + num(v), 0),
  AVERAGE: (args) => {
    const xs = flat(args).filter((v) => v !== "");
    if (!xs.length) throw new FormulaError("#DIV/0!");
    return xs.reduce((s, v) => s + num(v), 0) / xs.length;
  },
  MIN: (args) => { const xs = flat(args).filter((v) => v !== "").map(num); return xs.length ? Math.min(...xs) : 0; },
  MAX: (args) => { const xs = flat(args).filter((v) => v !== "").map(num); return xs.length ? Math.max(...xs) : 0; },
  COUNT: (args) => flat(args).filter((v) => v !== "" && Number.isFinite(toNumber(v))).length,
  ROUND: ([v, d = 0]) => roundTo(num(v), num(d), Math.round),
  ROUNDUP: ([v, d = 0]) => roundTo(num(v), num(d), (x) => Math.sign(x) * Math.ceil(Math.abs(x))),
  ROUNDDOWN: ([v, d = 0]) => roundTo(num(v), num(d), Math.trunc),
  ABS: ([v]) => Math.abs(num(v)),
  IF: ([c, a = true, b = false]) => (bool(c) ? a : b),
  AND: (args) => flat(args).every(bool),
  OR: (args) => flat(args).some(bool),
  NOT: ([v]) => !bool(v),
  // Text, like Sheets: =MID(Box14, 4, 2) gives the 4th and 5th characters.
  LEFT: ([v, n = 1]) => text(one(v)).slice(0, count(n)),
  RIGHT: ([v, n = 1]) => { const s = text(one(v)), c = count(n); return c ? s.slice(-c) : ""; },
  MID: ([v, start, n]) => {
    const st = num(start);
    if (st < 1) throw new FormulaError("#VALUE!");
    return text(one(v)).substr(Math.floor(st) - 1, count(n));
  },
  LEN: ([v]) => text(one(v)).length,
};
const ARITY = { ROUND: [1, 2], ROUNDUP: [1, 2], ROUNDDOWN: [1, 2], ABS: [1, 1], IF: [2, 3], NOT: [1, 1],
  LEFT: [1, 2], RIGHT: [1, 2], MID: [3, 3], LEN: [1, 1] };

// ---------- tokenizer ----------
const TOKEN = /\s*(?:(\d+(?:\.\d*)?|\.\d+)|("(?:[^"]|"")*")|([A-Za-z_][A-Za-z0-9_]*)|(<=|>=|<>|[-+*/^&=<>(),:]))/y;

function tokenize(src) {
  const out = [];
  TOKEN.lastIndex = 0;
  let i = 0;
  while (i < src.length) {
    if (/^\s*$/.test(src.slice(i))) break;
    TOKEN.lastIndex = i;
    const m = TOKEN.exec(src);
    if (!m) throw new FormulaError(`Can't read "${src.slice(i).trim().slice(0, 10)}"`);
    i = TOKEN.lastIndex;
    if (m[1] !== undefined) out.push({ t: "num", v: parseFloat(m[1]) });
    else if (m[2] !== undefined) out.push({ t: "str", v: m[2].slice(1, -1).replace(/""/g, '"') });
    else if (m[3] !== undefined) out.push({ t: "id", v: m[3] });
    else out.push({ t: "op", v: m[4] });
  }
  return out;
}

// ---------- parser (precedence climbing) ----------
const BINARY = { "=": 1, "<>": 1, "<": 1, ">": 1, "<=": 1, ">=": 1, "&": 2, "+": 3, "-": 3, "*": 4, "/": 4, "^": 5 };

export function compileFormula(source) {
  const src = String(source ?? "").trim().replace(/^=/, "");
  if (!src) throw new FormulaError("Empty formula");
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const isOp = (v) => peek()?.t === "op" && peek().v === v;
  const expect = (v) => { if (!isOp(v)) throw new FormulaError(`Expected "${v}"`); p++; };

  function expr(minPrec = 1) {
    let left = unary();
    for (;;) {
      const tk = peek();
      const prec = tk?.t === "op" ? BINARY[tk.v] : undefined;
      if (!prec || prec < minPrec) return left;
      p++;
      const right = expr(tk.v === "^" ? prec : prec + 1); // ^ is right-associative
      left = { k: "bin", op: tk.v, a: left, b: right };
    }
  }
  function unary() {
    if (isOp("-")) { p++; return { k: "neg", a: unary() }; }
    if (isOp("+")) { p++; return unary(); }
    return primary();
  }
  function primary() {
    const tk = peek();
    if (!tk) throw new FormulaError("Formula ends too soon");
    p++;
    if (tk.t === "num") return { k: "lit", v: tk.v };
    if (tk.t === "str") return { k: "lit", v: tk.v };
    if (tk.t === "op" && tk.v === "(") { const e = expr(); expect(")"); return e; }
    if (tk.t === "id") {
      const name = tk.v.toUpperCase();
      if (isOp("(")) {
        p++;
        if (!FUNCS[name]) throw new FormulaError(`Unknown function ${tk.v}`);
        const args = [];
        if (!isOp(")")) { do { args.push(expr()); } while (isOp(",") && ++p); }
        expect(")");
        const [lo, hi] = ARITY[name] ?? [1, Infinity];
        if (args.length < lo || args.length > hi) throw new FormulaError(`Wrong number of values in ${name}`);
        return { k: "call", f: name, args };
      }
      if (name === "TRUE" || name === "FALSE") return { k: "lit", v: name === "TRUE" };
      if (isOp(":")) {
        p++;
        const end = peek();
        if (end?.t !== "id") throw new FormulaError("Bad range");
        p++;
        return { k: "range", keys: expandRange(tk.v, end.v) };
      }
      return { k: "ref", key: tk.v };
    }
    throw new FormulaError(`Unexpected "${tk.v}"`);
  }

  const ast = expr();
  if (p < toks.length) throw new FormulaError(`Unexpected "${toks[p].v}"`);
  return ast;
}

function expandRange(a, b) {
  const ma = /^(.*?)(\d+)$/.exec(a), mb = /^(.*?)(\d+)$/.exec(b);
  if (!ma || !mb || ma[1].toLowerCase() !== mb[1].toLowerCase()) throw new FormulaError(`Bad range ${a}:${b}`);
  let [lo, hi] = [Number(ma[2]), Number(mb[2])];
  if (lo > hi) [lo, hi] = [hi, lo];
  if (hi - lo > 500) throw new FormulaError("Range too big");
  const keys = [];
  for (let n = lo; n <= hi; n++) keys.push(ma[1] + n);
  return keys;
}

/** Box keys a compiled formula reads. */
export function formulaRefs(ast, out = new Set()) {
  if (ast.k === "ref") out.add(ast.key);
  else if (ast.k === "range") ast.keys.forEach((k) => out.add(k));
  else if (ast.k === "neg") formulaRefs(ast.a, out);
  else if (ast.k === "bin") { formulaRefs(ast.a, out); formulaRefs(ast.b, out); }
  else if (ast.k === "call") ast.args.forEach((a) => formulaRefs(a, out));
  return out;
}

// ---------- evaluator ----------
/** lookup(key) returns number | string | boolean | "" (blank). Unknown keys give "". */
export function evaluate(ast, lookup) {
  switch (ast.k) {
    case "lit": return ast.v;
    case "ref": return lookup(ast.key) ?? "";
    case "range": return ast.keys.map((k) => lookup(k) ?? "");
    case "neg": return -num(evaluate(ast.a, lookup));
    case "call": return FUNCS[ast.f](ast.args.map((a) => evaluate(a, lookup)));
    case "bin": {
      const a = evaluate(ast.a, lookup), b = evaluate(ast.b, lookup);
      switch (ast.op) {
        case "+": return num(a) + num(b);
        case "-": return num(a) - num(b);
        case "*": return num(a) * num(b);
        case "/": { const d = num(b); if (d === 0) throw new FormulaError("#DIV/0!"); return num(a) / d; }
        case "^": return Math.pow(num(a), num(b));
        case "&": return text(a) + text(b);
        default: return compare(ast.op, a, b);
      }
    }
  }
  throw new FormulaError("Bad formula");
}

function compare(op, a, b) {
  const na = toNumber(a), nb = toNumber(b);
  let c;
  if (Number.isFinite(na) && Number.isFinite(nb)) c = na - nb;
  else { const x = text(a).toLowerCase(), y = text(b).toLowerCase(); c = x < y ? -1 : x > y ? 1 : 0; }
  return { "=": c === 0, "<>": c !== 0, "<": c < 0, ">": c > 0, "<=": c <= 0, ">=": c >= 0 }[op];
}

// ---------- value helpers ----------
function flat(args) { return args.flat(Infinity); }
function toNumber(v) {
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (v === "" || v == null) return 0;
  const n = Number(String(v).replace(/[$,\s]/g, ""));
  return Number.isFinite(n) ? n : NaN;
}
function num(v) {
  if (Array.isArray(v)) throw new FormulaError("A range can only go inside a function");
  const n = toNumber(v);
  if (!Number.isFinite(n)) throw new FormulaError("#VALUE!");
  return n;
}
function bool(v) {
  if (typeof v === "boolean") return v;
  if (typeof v === "string" && /^(true|false)$/i.test(v)) return /^true$/i.test(v);
  return num(v) !== 0;
}
function one(v) { if (Array.isArray(v)) throw new FormulaError("A range can only go inside a function"); return v; }
function count(n) { const c = Math.floor(num(n)); if (c < 0) throw new FormulaError("#VALUE!"); return c; }
function text(v) {
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (typeof v === "number") return String(clean(v));
  return String(v ?? "");
}
function roundTo(v, d, fn) { const f = Math.pow(10, d); return fn(v * f) / f; }
function clean(n) { return Math.round(n * 1e10) / 1e10; }

// ---------- whole-form computation ----------
/**
 * Computes every formula box from the current values, formulas reading formulas in order.
 * boxes: box rows; values: { BoxKey: string }.
 * Returns { BoxKey: { value: string, error?: string } } for each formula box.
 */
export function computeFormulas(boxes, values) {
  const byKey = new Map(boxes.map((b) => [b.key, b]));
  const results = {};
  const compiled = {};
  for (const b of boxes) {
    if (b.type !== "formula") continue;
    try { compiled[b.key] = compileFormula(b.formula); }
    catch (e) { results[b.key] = { value: "", error: e.message }; }
  }
  const visiting = new Set();

  function valueOf(key) {
    const box = byKey.get(key);
    if (!box) return "";
    if (box.type === "formula") {
      const r = run(key);
      if (r.error) throw new FormulaError(r.error); // errors carry through, like Sheets
      return r.raw ?? "";
    }
    const v = values[key];
    if (box.type === "checkbox") return v === "Checked";
    if (v == null || v === "") return "";
    if (["number", "dollar"].includes(box.type)) { const n = toNumber(v); return Number.isFinite(n) ? n : v; }
    return v;
  }
  function run(key) {
    if (results[key]?.done || results[key]?.error) return results[key];
    if (visiting.has(key)) return (results[key] = { value: "", error: "Formula refers to itself" });
    visiting.add(key);
    let r;
    try {
      const raw = evaluate(compiled[key], valueOf);
      if (Array.isArray(raw)) throw new FormulaError("A range can only go inside a function");
      r = { raw, value: formatResult(raw, compiled[key], byKey, results), done: true };
    } catch (e) {
      r = { value: "", error: e instanceof FormulaError ? e.message : "Bad formula" };
    }
    visiting.delete(key);
    return (results[key] = r);
  }

  for (const key of Object.keys(compiled)) run(key);
  const out = {};
  for (const [k, r] of Object.entries(results)) out[k] = r.error ? { value: "", error: r.error } : { value: r.value };
  return out;
}

// Number results keep up to 2 decimals; a result built from dollar boxes (or dollar formulas) is stored as dollars ("$1,234.50").
function formatResult(raw, ast, byKey, results) {
  if (typeof raw === "boolean") return raw ? "TRUE" : "FALSE";
  if (typeof raw !== "number") return String(raw);
  if (!Number.isFinite(raw)) throw new FormulaError("#NUM!");
  const usesDollars = [...formulaRefs(ast)].some((k) => byKey.get(k)?.type === "dollar"
    || (byKey.get(k)?.type === "formula" && /^-?\$/.test(results[k]?.value ?? "")));
  if (!usesDollars) return String(Math.round(raw * 100) / 100);
  const v = clean(raw);
  return (v < 0 ? "-$" : "$") + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
