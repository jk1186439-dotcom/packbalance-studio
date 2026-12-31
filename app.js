'use strict';
const $ = (id) => document.getElementById(id);
const KEY = 'packbalance-v1';
let state = load();
let pendingMoves = null;

function load() {
  try { const raw = localStorage.getItem(KEY); if (raw) return PackCore.sanitizeState(JSON.parse(raw)); } catch (e) {}
  return PackCore.sanitizeState({ title: '', reserveKg: 0, bags: [
    { name: '托运箱', type: 'checked', limitKg: 23, tareKg: 3.5 },
    { name: '登机箱', type: 'cabin', limitKg: 7, tareKg: 2.5 },
    { name: '随身包', type: 'personal', limitKg: 5, tareKg: 0.6 },
  ], items: [] });
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }
const esc = (t) => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const kg = (v) => v.toFixed(2) + ' kg';

function bagOptions(sel) {
  return state.bags.map(b => `<option value="${esc(b.id)}"${b.id === sel ? ' selected' : ''}>${esc(b.name)}</option>`).join('');
}

function render() {
  const a = PackCore.analyze(state);
  state = a.state;
  $('mTitle').value = state.title;
  $('mReserve').value = state.reserveKg;
  $('stats').innerHTML = [
    [kg(a.totalKg), '全部行李总重'],
    [a.totalLimitKg + ' kg', '限额合计'],
    [a.overBags ? a.overBags + ' 箱' : '无', '超重箱子', a.overBags > 0],
    [`${a.packedItems}/${a.totalItems}`, '已装箱件数'],
    [kg(a.bags.filter(b => b.type === 'checked').reduce((x, b) => x + b.headroomEffKg, 0)), '托运可用余量(含预留后)'],
  ].map(([b, s, hot]) => `<div class="stat${hot ? ' hot' : ''}"><b>${esc(b)}</b><span>${esc(s)}</span></div>`).join('');
  $('verdict').textContent = a.ready
    ? '✅ 全部装箱、无超重、无错放提醒，可以出发了（请再核对航司限额）。'
    : a.totalItems === 0 ? '先添加物品，或载入虚构示例看看效果。'
    : `还差 ${a.totalItems - a.packedItems} 件未装箱${a.overBags ? `，${a.overBags} 个箱子超重` : ''}${a.warnings.length ? `，${a.warnings.length} 条提醒` : ''}。`;
  $('warnings').innerHTML = a.warnings.length
    ? `<div class="warnbox"><b>⚠ 出发前处理：</b><br>${a.warnings.map(w => `· ${esc(w.name)}（在${esc(w.bagName)}）：${esc(w.msg)}`).join('<br>')}</div>` : '';

  $('bags').innerHTML = a.bags.map(b => `
    <div class="bag">
      <div class="baghead"><b>${esc(b.name)} <span class="hint">${esc(PackCore.BAG_TYPES[b.type])}</span></b>
      <span class="kg${b.overKg > 0 ? ' over' : ''}">${kg(b.totalKg)} / ${b.limitKg} kg${b.overKg > 0 ? ' · 超重 ' + kg(b.overKg) : ' · 还可装 ' + kg(b.headroomKg)}${b.reserveKg ? `（已预留购物 ${b.reserveKg}kg，可用余量 ${kg(b.headroomEffKg)}）` : ''}</span></div>
      <div class="bar"><i class="${b.overKg > 0 ? 'over' : ''}" style="width:${Math.min(100, b.pct * 100).toFixed(1)}%"></i></div>
      <div class="bagedit">
        <label>箱名<input data-bag="${esc(b.id)}" data-f="name" value="${esc(b.name)}" maxlength="30"></label>
        <label>类型<select data-bag="${esc(b.id)}" data-f="type">${Object.entries(PackCore.BAG_TYPES).map(([v, t]) => `<option value="${v}"${v === b.type ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
        <label>限额 kg<input data-bag="${esc(b.id)}" data-f="limitKg" type="number" min="0.5" max="60" step="0.5" value="${b.limitKg}"></label>
        <label>箱体自重 kg<input data-bag="${esc(b.id)}" data-f="tareKg" type="number" min="0" max="15" step="0.1" value="${b.tareKg}"></label>
        <label>&nbsp;<button class="ghost danger" data-delbag="${esc(b.id)}" ${state.bags.length <= 1 ? 'disabled' : ''}>删除此箱</button></label>
      </div>
    </div>`).join('');

  $('fBag').innerHTML = bagOptions($('fBag').value);
  $('pasteBag').innerHTML = bagOptions($('pasteBag').value);

  $('items').innerHTML = a.bags.map(b => `
    <h3>${esc(b.name)} <span class="hint">${b.items.length} 件 · ${kg(b.totalKg)}</span></h3>
    ${b.items.length ? b.items.map(it => {
      const w = PackCore.placementWarning(it, b);
      return `<div class="item${it.packed ? ' done' : ''}">
        <label class="check"><input type="checkbox" data-pack="${esc(it.id)}" ${it.packed ? 'checked' : ''}>已装</label>
        <span class="nm">${esc(it.name)}</span>
        <span class="meta">×${it.qty} · ${it.weightG}g/件 · 共 ${kg(PackCore.itemG(it) / 1000)}${it.ml ? ' · ' + it.ml + 'ml' : ''}</span>
        ${it.tag !== 'normal' ? `<span class="tagchip">${esc(PackCore.TAGS[it.tag])}</span>` : ''}
        ${w ? `<span class="meta" style="color:var(--warn)">⚠ ${esc(w)}</span>` : ''}
        <span class="sp"></span>
        <select data-move="${esc(it.id)}" aria-label="移动到">${bagOptions(it.bagId)}</select>
        <button class="del" data-del="${esc(it.id)}">删除</button>
      </div>`;
    }).join('') : '<p class="hint">这个箱子还是空的。</p>'}`).join('');
  save();
}

function initForm() {
  $('fPreset').innerHTML = '<option value="">— 手动填写 —</option>' + PackCore.CATALOG.map((c, i) => `<option value="${i}">${esc(c.name)}（约${c.g}g）</option>`).join('');
  $('fTag').innerHTML = Object.entries(PackCore.TAGS).map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
  $('fPreset').addEventListener('change', () => {
    const c = PackCore.CATALOG[Number($('fPreset').value)];
    if (!c) return;
    $('fName').value = c.name; $('fWeight').value = c.g; $('fTag').value = c.tag;
    const m = c.name.match(/(\d+)\s*ml/i); $('fMl').value = m ? m[1] : 0;
  });
}

$('mTitle').addEventListener('input', e => { state.title = e.target.value; save(); });
$('mReserve').addEventListener('change', e => { state.reserveKg = Number(e.target.value) || 0; pendingMoves = null; $('moves').innerHTML = ''; render(); });
$('btnSample').addEventListener('click', () => { state = PackCore.sample(); pendingMoves = null; $('moves').innerHTML = ''; render(); });
$('btnReset').addEventListener('click', () => { if (confirm('清空全部箱子与物品？')) { localStorage.removeItem(KEY); state = load(); pendingMoves = null; $('moves').innerHTML = ''; render(); } });
$('btnAddBag').addEventListener('click', () => {
  if (state.bags.length >= 12) return;
  state.bags.push(PackCore.sanitizeBag({ name: '箱子' + (state.bags.length + 1), type: 'checked' }));
  render();
});
$('btnAdd').addEventListener('click', () => {
  const name = $('fName').value.trim();
  if (!name) { $('addHint').textContent = '先填物品名，或从常用物品里选。'; return; }
  const it = PackCore.sanitizeItem({ name, bagId: $('fBag').value, qty: $('fQty').value, weightG: $('fWeight').value, tag: $('fTag').value, ml: $('fMl').value }, state.bags.map(b => b.id));
  state.items.push(it);
  const bag = state.bags.find(b => b.id === it.bagId);
  const w = PackCore.placementWarning(it, bag);
  $('addHint').textContent = w ? `已加入，但提醒：${w}` : `已加入「${bag.name}」。`;
  $('fName').value = ''; $('fPreset').value = '';
  render();
});
$('btnPaste').addEventListener('click', () => {
  const { items, skipped } = PackCore.parsePaste($('paste').value, $('pasteBag').value);
  state.items.push(...items);
  $('pasteHint').textContent = `导入 ${items.length} 件${skipped ? `，跳过 ${skipped} 行` : ''}。`;
  $('paste').value = '';
  render();
});
$('btnRebalance').addEventListener('click', () => {
  const r = PackCore.rebalance(state);
  if (!r.moves.length) {
    $('moves').innerHTML = `<div class="${r.remainingOverKg > 0 ? 'warnbox' : 'okbox'}">${r.remainingOverKg > 0
      ? `没有合规的挪箱方案能完全解超重（还超 ${kg(r.remainingOverKg)}）：其他箱子余量不足或受禁带规则限制。建议减少物品、加购行李额，或把重物穿在身上。`
      : '当前没有超重（含回程预留后），不用挪箱。'}</div>`;
    pendingMoves = null; return;
  }
  pendingMoves = r;
  $('moves').innerHTML = `<div class="okbox"><b>挪箱方案（${r.moves.length} 步）：</b><br>
    ${r.moves.map((m, i) => `<span class="move">${i + 1}. 把「${esc(m.name)}」×${m.qty}（${kg(m.kg)}）从「${esc(m.from)}」挪到「${esc(m.to)}」</span>`).join('<br>')}
    <br>${r.remainingOverKg > 0 ? `执行后仍超 ${kg(r.remainingOverKg)}，还需减重或加购行李额。` : '执行后全部箱子都在限额内（含回程预留）。'}
    <div class="row wrap"><button id="btnApplyMoves" class="primary">按方案挪箱</button></div></div>`;
  $('btnApplyMoves').addEventListener('click', () => {
    if (!pendingMoves) return;
    state = pendingMoves.state; pendingMoves = null;
    $('moves').innerHTML = '<div class="okbox">已按方案挪箱，请对照清单实际搬动物品。</div>';
    render();
  });
});

document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.pack) { const it = state.items.find(i => i.id === t.dataset.pack); if (it) it.packed = t.checked; render(); }
  else if (t.dataset.move) { const it = state.items.find(i => i.id === t.dataset.move); if (it) it.bagId = t.value; render(); }
  else if (t.dataset.bag) {
    const b = state.bags.find(x => x.id === t.dataset.bag); if (!b) return;
    b[t.dataset.f] = t.dataset.f === 'name' || t.dataset.f === 'type' ? t.value : Number(t.value);
    state = PackCore.sanitizeState(state); render();
  }
});
document.addEventListener('click', (e) => {
  const t = e.target;
  if (t.dataset.del) { state.items = state.items.filter(i => i.id !== t.dataset.del); render(); }
  else if (t.dataset.delbag) {
    if (state.bags.length <= 1) return;
    const rest = state.bags.filter(b => b.id !== t.dataset.delbag);
    state.items.forEach(i => { if (i.bagId === t.dataset.delbag) i.bagId = rest[0].id; });
    state.bags = rest; render();
  }
});

function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
$('btnCopy').addEventListener('click', async () => {
  const text = PackCore.checklistText(state);
  try { await navigator.clipboard.writeText(text); $('exportHint').textContent = '清单已复制，可粘贴发给同行人。'; }
  catch (e) { download('行李清单.txt', text, 'text/plain;charset=utf-8'); $('exportHint').textContent = '剪贴板不可用，已改为下载清单文本。'; }
});
$('btnCsv').addEventListener('click', () => download('packbalance.csv', PackCore.toCSV(state), 'text/csv;charset=utf-8'));
$('btnJson').addEventListener('click', () => download('packbalance-backup.json', JSON.stringify(state, null, 2), 'application/json'));
$('fileJson').addEventListener('change', async (e) => {
  const f = e.target.files[0]; if (!f) return;
  try { state = PackCore.sanitizeState(JSON.parse(await f.text())); $('exportHint').textContent = '备份已恢复。'; render(); }
  catch (err) { $('exportHint').textContent = '恢复失败：文件不是有效的备份 JSON。'; }
  e.target.value = '';
});
$('btnPrint').addEventListener('click', () => window.print());

initForm();
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
