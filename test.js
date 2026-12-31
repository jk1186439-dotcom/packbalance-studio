'use strict';
const C = require('./core.js');
let n = 0, fail = 0;
const ok = (cond, msg) => { n++; if (!cond) { fail++; console.error('FAIL', msg); } };
const eq = (a, b, msg) => ok(typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-9 : a === b, `${msg} (${a} vs ${b})`);

// sample analysis
const s = C.sample();
const a = C.analyze(s);
eq(a.bags.length, 3, 'sample bags');
ok(a.warnings.some(w => w.msg.includes('100ml')), 'sample liquid warning');
ok(a.totalKg > 0 && a.packedItems > 0, 'sample totals');
// hand calc: cabin 2.6 + 1.4 + .22 + .35 + 3*.15 = 5.02
eq(a.bags[1].totalKg, 5.02, 'cabin hand calc');
// reserve applies to checked only
eq(a.bags[0].effLimitKg, 20, 'reserve eff limit');
eq(a.bags[1].effLimitKg, 7, 'cabin no reserve');

// placement rules
const bag = (type) => ({ id: 'x', name: 'x', type, limitKg: 10, tareKg: 1 });
ok(C.placementWarning({ tag: 'battery', ml: 0 }, bag('checked')), 'battery checked warn');
ok(!C.placementWarning({ tag: 'battery', ml: 0 }, bag('cabin')), 'battery cabin ok');
ok(C.placementWarning({ tag: 'sharp', ml: 0 }, bag('personal')), 'sharp personal warn');
ok(!C.placementWarning({ tag: 'liquid', ml: 100 }, bag('cabin')), 'liquid 100 ok');
ok(C.placementWarning({ tag: 'liquid', ml: 101 }, bag('cabin')), 'liquid 101 warn');
ok(C.placementWarning({ tag: 'valuable', ml: 0 }, bag('checked')), 'valuable checked warn');

// rebalance solves simple overweight, respects rules
const over = C.sanitizeState({ reserveKg: 0, bags: [
  { id: 'A', name: '托运', type: 'checked', limitKg: 10, tareKg: 2 },
  { id: 'B', name: '登机', type: 'cabin', limitKg: 7, tareKg: 2 },
], items: [
  { id: 'i1', name: '书', bagId: 'A', qty: 2, weightG: 3000, tag: 'normal' },
  { id: 'i2', name: '衣服', bagId: 'A', qty: 1, weightG: 3000, tag: 'normal' },
  { id: 'i3', name: '剪刀', bagId: 'A', qty: 1, weightG: 500, tag: 'sharp' },
]});
ok(C.analyze(over).bags[0].overKg > 0, 'over setup');
const r = C.rebalance(over);
ok(r.moves.length >= 1, 'moves exist');
eq(r.remainingOverKg, 0, 'rebalance solves');
ok(!r.moves.some(m => m.name === '剪刀'), 'sharp never moved to cabin');
eq(C.analyze(r.state).totalKg, C.analyze(over).totalKg, 'weight conserved');

// rebalance impossible when no headroom
const stuck = C.sanitizeState({ bags: [
  { id: 'A', name: '托运', type: 'checked', limitKg: 5, tareKg: 2 },
  { id: 'B', name: '登机', type: 'cabin', limitKg: 3, tareKg: 2.9 },
], items: [{ id: 'i1', name: '书', bagId: 'A', qty: 1, weightG: 4000, tag: 'normal' }] });
const r2 = C.rebalance(stuck);
ok(r2.remainingOverKg > 0, 'stuck reports remaining');

// reserve pushes rebalance earlier
const res = C.sanitizeState({ reserveKg: 5, bags: [
  { id: 'A', name: '托运', type: 'checked', limitKg: 10, tareKg: 2 },
  { id: 'B', name: '登机', type: 'cabin', limitKg: 7, tareKg: 1 },
], items: [{ id: 'i1', name: '衣服', bagId: 'A', qty: 1, weightG: 4000, tag: 'normal' }] });
ok(C.analyze(res).bags[0].overKg === 0 && C.analyze(res).bags[0].overEffKg > 0, 'reserve overEff');
ok(C.rebalance(res).moves.length === 1, 'reserve rebalance moves');

// parse paste variants
const p = C.parsePaste('毛衣 2 450\nT恤 x3\n充电宝10000mAh\n书一本,2,400\n\n- 雨伞折叠', 'A');
eq(p.items.length, 5, 'parse count');
eq(p.items[0].qty, 2, 'parse qty'); eq(p.items[0].weightG, 450, 'parse weight');
eq(p.items[1].qty, 3, 'parse x qty'); eq(p.items[1].weightG, 150, 'catalog weight');
eq(p.items[2].tag, 'battery', 'catalog tag');
eq(p.items[3].weightG, 400, 'csv parse weight');

// sanitize hostile input
const bad = C.sanitizeState({ title: 'x'.repeat(200), reserveKg: 999, bags: [{ id: 'A', name: 'a', type: 'evil', limitKg: -5, tareKg: 'zz' }],
  items: [{ name: '=cmd', bagId: 'nope', qty: 1e9, weightG: -1, tag: 'evil', ml: 1e9 }, { name: '' }, null, 'str'] });
eq(bad.title.length, 60, 'title clamp'); eq(bad.reserveKg, 30, 'reserve clamp');
eq(bad.bags[0].type, 'checked', 'type fallback'); ok(bad.bags[0].limitKg >= 0.5, 'limit clamp');
eq(bad.items.length, 1, 'bad items dropped'); eq(bad.items[0].bagId, 'A', 'bag fallback');
eq(bad.items[0].qty, 99, 'qty clamp');

// CSV injection guard + checklist
const csv = C.toCSV(bad);
ok(csv.includes("'=cmd"), 'csv injection guard');
const txt = C.checklistText(s);
ok(txt.includes('杭州四日游') && txt.includes('☑') && txt.includes('提醒'), 'checklist content');

// fuzz: random states, rebalance never breaks rules or loses weight
let seed = 42; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const tags = Object.keys(C.TAGS);
for (let round = 0; round < 400; round++) {
  const bags = [
    { id: 'A', name: '托运', type: 'checked', limitKg: 10 + rnd() * 15, tareKg: 3 },
    { id: 'B', name: '登机', type: 'cabin', limitKg: 5 + rnd() * 5, tareKg: 2 },
    { id: 'D', name: '随身', type: 'personal', limitKg: 3 + rnd() * 4, tareKg: 0.5 },
  ];
  const items = Array.from({ length: 12 }, (_, i) => ({
    id: 'i' + i, name: '物' + i, bagId: bags[Math.floor(rnd() * 3)].id,
    qty: 1 + Math.floor(rnd() * 3), weightG: 100 + Math.floor(rnd() * 3000),
    tag: tags[Math.floor(rnd() * tags.length)], ml: Math.floor(rnd() * 300), packed: rnd() > .5,
  }));
  const st = C.sanitizeState({ reserveKg: rnd() * 5, bags, items });
  const before = C.analyze(st);
  const rr = C.rebalance(st);
  const after = C.analyze(rr.state);
  eq(after.totalKg, before.totalKg, 'fuzz conserve');
  eq(after.totalItems, before.totalItems, 'fuzz count');
  ok(rr.remainingOverKg <= before.bags.reduce((x, b) => x + b.overEffKg, 0) + 1e-9, 'fuzz not worse');
  for (const m of rr.moves) {
    const it = st.items.find(i => i.id === m.itemId);
    const dest = st.bags.find(b => b.id === m.toId);
    ok(C.allowedIn(it, dest), 'fuzz move legal');
  }
}
console.log(`${n - fail}/${n} assertions passed`);
process.exit(fail ? 1 : 0);
