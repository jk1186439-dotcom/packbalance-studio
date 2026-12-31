'use strict';
/* 衡行囊 PackBalance core — pure logic, no DOM. Weights in grams internally. */
const PackCore = (() => {
  const BAG_TYPES = { checked: '托运行李', cabin: '登机箱', personal: '随身包' };
  const TAGS = { normal: '普通', battery: '锂电池/充电宝', liquid: '液体', sharp: '利器', fragile: '易碎', valuable: '贵重/证件' };
  // Common-item reference weights (grams). Estimates only — users can override.
  const CATALOG = [
    ['T恤', 150, 'normal'], ['衬衫', 200, 'normal'], ['牛仔裤', 600, 'normal'], ['连衣裙', 300, 'normal'],
    ['羽绒服', 700, 'normal'], ['毛衣', 450, 'normal'], ['内衣裤一套', 120, 'normal'], ['睡衣', 300, 'normal'],
    ['运动鞋', 800, 'normal'], ['皮鞋', 900, 'normal'], ['拖鞋', 250, 'normal'], ['袜子一双', 50, 'normal'],
    ['笔记本电脑', 1400, 'battery'], ['平板电脑', 500, 'battery'], ['充电宝10000mAh', 220, 'battery'],
    ['手机充电器+线', 120, 'normal'], ['相机微单', 650, 'battery'], ['镜头', 400, 'fragile'],
    ['洗发水200ml', 220, 'liquid'], ['护肤品套装', 350, 'liquid'], ['牙膏100g', 120, 'liquid'],
    ['香水50ml', 150, 'liquid'], ['电动牙刷', 130, 'battery'], ['剃须刀电动', 180, 'battery'],
    ['指甲剪', 40, 'sharp'], ['小剪刀', 60, 'sharp'], ['雨伞折叠', 300, 'normal'],
    ['水杯空', 250, 'normal'], ['书一本', 400, 'normal'], ['护照证件包', 150, 'valuable'],
    ['钱包', 200, 'valuable'], ['首饰盒', 200, 'valuable'], ['药品包', 200, 'normal'],
    ['毛巾', 200, 'normal'], ['浴巾', 450, 'normal'], ['泳衣', 150, 'normal'], ['帽子', 100, 'normal'],
    ['围巾', 180, 'normal'], ['手套', 80, 'normal'], ['零食一包', 200, 'normal'], ['茶叶一盒', 300, 'fragile'],
  ].map(([name, g, tag]) => ({ name, g, tag }));

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
  let seq = 1;
  const uid = (p) => p + (seq++) + '_' + Math.random().toString(36).slice(2, 7);

  function sanitizeBag(b) {
    if (!b || typeof b !== 'object') return null;
    const type = BAG_TYPES[b.type] ? b.type : 'checked';
    return {
      id: String(b.id || uid('bag')).slice(0, 40),
      name: String(b.name || BAG_TYPES[type]).slice(0, 30),
      type,
      limitKg: clamp(num(b.limitKg, type === 'checked' ? 23 : type === 'cabin' ? 7 : 5), 0.5, 60),
      tareKg: clamp(num(b.tareKg, type === 'checked' ? 3.5 : type === 'cabin' ? 2.5 : 0.6), 0, 15),
    };
  }
  function sanitizeItem(it, bagIds) {
    if (!it || typeof it !== 'object') return null;
    const name = String(it.name || '').trim().slice(0, 40);
    if (!name) return null;
    return {
      id: String(it.id || uid('it')).slice(0, 40),
      name,
      bagId: bagIds.includes(it.bagId) ? it.bagId : bagIds[0],
      qty: Math.round(clamp(num(it.qty, 1), 1, 99)),
      weightG: Math.round(clamp(num(it.weightG, 200), 1, 60000)),
      tag: TAGS[it.tag] ? it.tag : 'normal',
      ml: Math.round(clamp(num(it.ml, 0), 0, 5000)),
      packed: !!it.packed,
    };
  }
  function sanitizeState(s) {
    const out = { title: '', reserveKg: 0, bags: [], items: [] };
    if (!s || typeof s !== 'object') return out;
    out.title = String(s.title || '').slice(0, 60);
    out.reserveKg = clamp(num(s.reserveKg, 0), 0, 30);
    out.bags = (Array.isArray(s.bags) ? s.bags : []).map(sanitizeBag).filter(Boolean).slice(0, 12);
    if (!out.bags.length) out.bags = [sanitizeBag({ name: '托运箱', type: 'checked' }), sanitizeBag({ name: '登机箱', type: 'cabin' })];
    const ids = out.bags.map(b => b.id);
    out.items = (Array.isArray(s.items) ? s.items : []).map(it => sanitizeItem(it, ids)).filter(Boolean).slice(0, 600);
    return out;
  }

  const itemG = (it) => it.qty * it.weightG;

  /* Placement rules (general airline guidance; always defer to the carrier):
     battery -> never checked; sharp -> checked only; liquid >100ml -> checked only;
     valuable -> never checked. Returns warning string or null. */
  function placementWarning(it, bag) {
    if (!bag) return null;
    if (it.tag === 'battery' && bag.type === 'checked') return '锂电池/充电宝禁止托运，应随身携带';
    if (it.tag === 'sharp' && bag.type !== 'checked') return '利器不能登机，应放托运行李';
    if (it.tag === 'liquid' && it.ml > 100 && bag.type !== 'checked') return '单瓶液体超过100ml不能登机，应托运或分装';
    if (it.tag === 'valuable' && bag.type === 'checked') return '贵重物品/证件不建议托运，应随身携带';
    return null;
  }
  function allowedIn(it, bag) { return !placementWarning(it, bag); }

  function analyze(state) {
    const s = sanitizeState(state);
    const bags = s.bags.map(b => {
      const items = s.items.filter(i => i.bagId === b.id);
      const loadG = items.reduce((a, i) => a + itemG(i), 0);
      const totalKg = b.tareKg + loadG / 1000;
      const reserve = b.type === 'checked' ? s.reserveKg : 0;
      const effLimit = Math.max(0, b.limitKg - reserve);
      return {
        ...b, items, loadG, totalKg,
        overKg: Math.max(0, totalKg - b.limitKg),
        overEffKg: Math.max(0, totalKg - effLimit),
        headroomKg: Math.max(0, b.limitKg - totalKg),
        headroomEffKg: Math.max(0, effLimit - totalKg),
        effLimitKg: effLimit, reserveKg: reserve,
        pct: b.limitKg ? totalKg / b.limitKg : 0,
        packedCount: items.filter(i => i.packed).length,
      };
    });
    const warnings = [];
    for (const it of s.items) {
      const bag = s.bags.find(b => b.id === it.bagId);
      const w = placementWarning(it, bag);
      if (w) warnings.push({ itemId: it.id, name: it.name, bagName: bag ? bag.name : '', msg: w });
    }
    for (const b of bags) if (b.overKg > 0) warnings.push({ itemId: '', name: b.name, bagName: b.name, msg: `超重 ${b.overKg.toFixed(2)} kg` });
    const totalItems = s.items.length;
    const packedItems = s.items.filter(i => i.packed).length;
    return {
      state: s, bags, warnings,
      totalKg: bags.reduce((a, b) => a + b.totalKg, 0),
      totalLimitKg: bags.reduce((a, b) => a + b.limitKg, 0),
      overBags: bags.filter(b => b.overKg > 0).length,
      totalItems, packedItems,
      unpacked: s.items.filter(i => !i.packed),
      ready: totalItems > 0 && packedItems === totalItems && warnings.length === 0,
    };
  }

  /* Greedy rebalance: move whole item lines from over-limit bags to bags with
     effective headroom, respecting placement rules. Prefers moves that fix
     overage with least overshoot. Returns {moves, remainingOverKg}. */
  function rebalance(state) {
    const s = sanitizeState(state);
    const work = JSON.parse(JSON.stringify(s));
    const moves = [];
    for (let guard = 0; guard < 200; guard++) {
      const a = analyze(work);
      const over = a.bags.filter(b => b.overEffKg > 0.001).sort((x, y) => y.overEffKg - x.overEffKg)[0];
      if (!over) break;
      let best = null;
      for (const it of over.items) {
        for (const dest of a.bags) {
          if (dest.id === over.id || dest.headroomEffKg <= 0.001) continue;
          if (!allowedIn(it, dest)) continue;
          const g = itemG(it) / 1000;
          if (g > dest.headroomEffKg + 0.001) continue;
          // score: prefer covering the overage exactly, then heavier items
          const score = Math.abs(g - over.overEffKg) - g * 0.01;
          if (!best || score < best.score) best = { it, dest, g, score };
        }
      }
      if (!best) break;
      const target = work.items.find(i => i.id === best.it.id);
      moves.push({ itemId: best.it.id, name: best.it.name, qty: best.it.qty, kg: best.g, from: over.name, to: best.dest.name, toId: best.dest.id });
      target.bagId = best.dest.id;
    }
    const after = analyze(work);
    return { moves, state: work, remainingOverKg: after.bags.reduce((x, b) => x + b.overEffKg, 0), analysis: after };
  }

  /* Parse pasted lines: "名称 数量 单重g" or "名称 x2 300" or "名称,2,300" or just "名称".
     Catalog name match fills weight/tag when weight omitted. */
  function parsePaste(text, defaultBagId) {
    const items = []; let skipped = 0;
    for (const raw of String(text || '').split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      if (items.length >= 300) { skipped++; continue; }
      const parts = line.split(/[,，\t]|\s{2,}/).map(p => p.trim()).filter(Boolean);
      let name = '', qty = 1, weightG = 0;
      if (parts.length >= 2 && /^[\d.]+$/.test(parts[parts.length - 1])) {
        weightG = num(parts.pop());
        if (parts.length >= 2 && /^\d+$/.test(parts[parts.length - 1])) qty = num(parts.pop(), 1);
        name = parts.join(' ');
      } else {
        const two = line.match(/^(.*\S)\s+(\d+)\s+(\d+(?:\.\d+)?)\s*(kg|g|克|千克)?$/i);
        if (two) {
          name = two[1].trim(); qty = num(two[2], 1); weightG = num(two[3]);
          if (/kg|千克/i.test(two[4] || '')) weightG *= 1000;
        } else {
          const m = line.match(/^(.*?)(?:\s*[x×*]\s*(\d+))?(?:\s+(\d+(?:\.\d+)?)\s*(kg|g|克|千克)?)?$/i);
          name = (m[1] || '').trim(); qty = num(m[2], 1);
          if (m[3]) { weightG = num(m[3]); if (/kg|千克/i.test(m[4] || '')) weightG *= 1000; }
        }
      }
      name = name.replace(/^[-•·]\s*/, '').trim().slice(0, 40);
      if (!name) { skipped++; continue; }
      const cat = CATALOG.find(c => c.name === name) || CATALOG.find(c => name.includes(c.name.replace(/一.*$/, '')) && c.name.length >= 2);
      items.push(sanitizeItem({
        name, qty, bagId: defaultBagId,
        weightG: weightG > 0 ? weightG : (cat ? cat.g : 200),
        tag: cat ? cat.tag : 'normal',
      }, [defaultBagId]));
    }
    return { items: items.filter(Boolean), skipped };
  }

  const csvCell = (v) => {
    let t = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
    return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  };
  function toCSV(state) {
    const a = analyze(state);
    const rows = [['箱子', '类型', '物品', '数量', '单重g', '小计g', '类别', '已装箱']];
    for (const b of a.bags) for (const it of b.items)
      rows.push([b.name, BAG_TYPES[b.type], it.name, it.qty, it.weightG, itemG(it), TAGS[it.tag], it.packed ? '是' : '否']);
    rows.push([]);
    for (const b of a.bags) rows.push([b.name, '合计kg(含箱重)', b.totalKg.toFixed(2), '限额kg', b.limitKg, '余量kg', b.headroomKg.toFixed(2)]);
    return '\ufeff' + rows.map(r => r.map(csvCell).join(',')).join('\n');
  }
  function checklistText(state) {
    const a = analyze(state);
    const lines = [`【${a.state.title || '行李清单'}】共 ${a.totalKg.toFixed(2)}kg / 限额 ${a.totalLimitKg}kg`];
    for (const b of a.bags) {
      lines.push(`\n■ ${b.name}（${BAG_TYPES[b.type]}）${b.totalKg.toFixed(2)}/${b.limitKg}kg${b.overKg > 0 ? ' ⚠超重' + b.overKg.toFixed(2) + 'kg' : '，还可装' + b.headroomKg.toFixed(2) + 'kg'}`);
      for (const it of b.items) lines.push(`${it.packed ? '☑' : '☐'} ${it.name} ×${it.qty}（${(itemG(it) / 1000).toFixed(2)}kg）`);
    }
    if (a.warnings.length) { lines.push('\n⚠ 提醒：'); for (const w of a.warnings) lines.push('- ' + w.name + '：' + w.msg); }
    lines.push('\n重量为估算，请以机场秤与航司规定为准。— 衡行囊 PackBalance');
    return lines.join('\n');
  }

  function sample() {
    const bags = [
      { id: 'bagA', name: '大托运箱', type: 'checked', limitKg: 23, tareKg: 3.8 },
      { id: 'bagB', name: '登机箱', type: 'cabin', limitKg: 7, tareKg: 2.6 },
      { id: 'bagC', name: '随身包', type: 'personal', limitKg: 5, tareKg: 0.6 },
    ];
    const mk = (name, bagId, qty, weightG, tag, ml, packed) => ({ id: uid('it'), name, bagId, qty, weightG, tag: tag || 'normal', ml: ml || 0, packed: !!packed });
    return sanitizeState({
      title: '虚构示例 · 杭州四日游', reserveKg: 3, bags,
      items: [
        mk('羽绒服', 'bagA', 1, 700), mk('毛衣', 'bagA', 2, 450), mk('牛仔裤', 'bagA', 2, 600),
        mk('运动鞋', 'bagA', 1, 800), mk('洗发水200ml', 'bagA', 1, 220, 'liquid', 200, true),
        mk('指甲剪', 'bagA', 1, 40, 'sharp', 0, true), mk('茶叶一盒', 'bagA', 2, 300, 'fragile'),
        mk('书一本', 'bagA', 2, 400), mk('浴巾', 'bagA', 1, 450),
        mk('笔记本电脑', 'bagB', 1, 1400, 'battery', 0, true), mk('充电宝10000mAh', 'bagB', 1, 220, 'battery'),
        mk('护肤品套装', 'bagB', 1, 350, 'liquid', 150), mk('T恤', 'bagB', 3, 150),
        mk('护照证件包', 'bagC', 1, 150, 'valuable', 0, true), mk('钱包', 'bagC', 1, 200, 'valuable', 0, true),
        mk('手机充电器+线', 'bagC', 1, 120), mk('药品包', 'bagC', 1, 200),
      ],
    });
  }

  return { BAG_TYPES, TAGS, CATALOG, sanitizeState, sanitizeBag, sanitizeItem, analyze, rebalance, parsePaste, toCSV, checklistText, placementWarning, allowedIn, itemG, sample, uid };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = PackCore;
