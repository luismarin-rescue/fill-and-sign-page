import { test } from "node:test";
import assert from "node:assert/strict";
import { compileFormula, evaluate, computeFormulas, formulaRefs } from "../js/formula.js";

const run = (f, vals = {}) => evaluate(compileFormula(f), (k) => vals[k] ?? "");

test("math and precedence", () => {
  assert.equal(run("=1+2*3"), 7);
  assert.equal(run("=(1+2)*3"), 9);
  assert.equal(run("=2^3^2"), 512);
  assert.equal(run("=-2^2"), 4); // Sheets: unary minus binds tighter
  assert.equal(run("=10/4"), 2.5);
});

test("functions", () => {
  const v = { Box1: 10, Box2: 20, Box3: "", Box4: 5 };
  assert.equal(run("=SUM(Box1, Box2)", v), 30);
  assert.equal(run("=sum(Box1:Box4)", v), 35);
  assert.equal(run("=AVERAGE(Box1:Box4)", v), 35 / 3); // blanks skipped
  assert.equal(run("=MIN(Box1,Box4)", v), 5);
  assert.equal(run("=MAX(Box1:Box4)", v), 20);
  assert.equal(run("=ROUND(2.345, 2)", v), 2.35);
  assert.equal(run("=ROUNDDOWN(2.349, 2)", v), 2.34);
  assert.equal(run("=ROUNDUP(2.341, 2)", v), 2.35);
  assert.equal(run('=IF(Box1>5, "big", "small")', v), "big");
  assert.equal(run("=IF(AND(Box1>5, Box4<10), 1, 0)", v), 1);
  assert.equal(run('="Total: "&Box1', v), "Total: 10");
  assert.equal(run("=COUNT(Box1:Box4)", v), 3);
});

test("blanks count as zero", () => assert.equal(run("=Box1+Box9", { Box1: 3 }), 3));

test("errors", () => {
  assert.throws(() => run("=1/0"));
  assert.throws(() => compileFormula("=SUM(1,"));
  assert.throws(() => compileFormula("=FOO(1)"));
  assert.throws(() => compileFormula("=1 2"));
  assert.throws(() => compileFormula("=Box1:Other3"));
  assert.throws(() => run("=Box1*2", { Box1: "abc" }));
});

test("refs", () => assert.deepEqual([...formulaRefs(compileFormula("=SUM(Box1:Box3)+Box7"))], ["Box1", "Box2", "Box3", "Box7"]));

test("whole form: chains, dollars, checkbox, loops", () => {
  const boxes = [
    { key: "Box1", type: "dollar" }, { key: "Box2", type: "dollar" },
    { key: "Box3", type: "formula", formula: "=SUM(Box1, Box2)" },
    { key: "Box4", type: "formula", formula: "=Box3*2" },
    { key: "Box5", type: "number" }, { key: "Box6", type: "formula", formula: "=Box5/3" },
    { key: "Box7", type: "checkbox" }, { key: "Box8", type: "formula", formula: '=IF(Box7, "Yes", "No")' },
    { key: "Box9", type: "formula", formula: "=Box10+1" }, { key: "Box10", type: "formula", formula: "=Box9+1" },
    { key: "Box11", type: "formula", formula: "=SUM(" },
  ];
  const r = computeFormulas(boxes, { Box1: "1000.50", Box2: "234.00", Box5: "10", Box7: "Checked" });
  assert.equal(r.Box3.value, "$1,234.50");
  assert.equal(r.Box4.value, "$2,469.00");
  assert.equal(r.Box6.value, "3.33");
  assert.equal(r.Box8.value, "Yes");
  assert.ok(r.Box9.error && r.Box10.error);
  assert.ok(r.Box11.error);
});

test("text functions", () => {
  assert.equal(run('=LEFT("12345",2)'), "12");
  assert.equal(run('=RIGHT("12345",3)'), "345");
  assert.equal(run('=MID("123456789",4,2)'), "45");
  assert.equal(run('=MID(Box1,1,3)', { Box1: "012345678" }), "012");
  assert.equal(run('=LEN("abc")'), 3);
  assert.equal(run('=LEFT("C corporation")'), "C");
  assert.throws(() => run('=MID("abc",0,1)'));
  assert.throws(() => compileFormula("=MID(1,2)"));
});
