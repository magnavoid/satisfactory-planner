(function () {
  'use strict';
  const SVGNS = 'http://www.w3.org/2000/svg';
  const KEY = 'sat-planner-v1';
  let PRESETS = [];
  let D, state, view, lastResult;
  let zoom = 1, dir = 'lr', syncMode = () => {};

  // ---------- helpers ----------
  const $ = id => document.getElementById(id);
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(c));
    return e;
  }
  function s(tag, attrs, ...kids) {
    const e = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v != null) e.setAttribute(k, v);
    for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(c));
    return e;
  }
  const fmt = (n, d = 2) => {
    if (!isFinite(n)) return 'n/a';
    const r = Math.abs(n) >= 100 ? Math.round(n * 10) / 10 : Math.round(n * Math.pow(10, d)) / Math.pow(10, d);
    return r.toLocaleString(undefined, { maximumFractionDigits: Math.abs(n) >= 100 ? 1 : d });
  };
  function dur(min) {
    if (!isFinite(min)) return 'never';
    if (min < 1) return Math.round(min * 60) + ' s';
    if (min < 120) return Math.round(min) + ' min';
    const hrs = min / 60;
    if (hrs < 48) return fmt(hrs, 1) + ' h';
    return fmt(hrs / 24, 1) + ' days';
  }
  const unit = item => (D.items[item] && D.items[item].fluid ? 'm³' : '');
  const mkClass = m => 'mk-' + m.replace(/\s+/g, '-');
  const edited = () => { state.preset = ''; const el = $('preset'); if (el) el.value = ''; };
  const craftable = () => Object.keys(D.items).filter(i => !D.items[i].raw && Solver.candidates(D, i).length).sort();

  // ---------- state ----------
  function defaults() {
    return { targets: [{ item: 'Reinforced Iron Plate', rate: 10 }, { item: 'Rotor', rate: 3 }], choice: {}, preset: 'rip-rotor-overflow', railCollapsed: false, mode: 'whole', miner: 'Miner Mk.2', purity: 'normal', belt: 'Mk.3', pipe: 'Mk.2', container: 'Standard', view: 'flow', tab: 'planner' };
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* storage may be unavailable */ }
    window.claude?.hot?.snapshot?.(() => JSON.parse(JSON.stringify(state)));
  }
  function load(hotData) {
    let st = null;
    if (hotData && hotData.targets) st = hotData;
    else { try { st = JSON.parse(localStorage.getItem(KEY)); } catch (e) { st = null; } }
    state = Object.assign(defaults(), st || {});
    if (st && st.preset === undefined) state.preset = '';
    state.targets = (state.targets || []).filter(t => D.items[t.item]);
    if (!state.targets.length) state.targets = defaults().targets;
  }

  // ---------- targets and options ----------
  function renderTargets() {
    const box = $('targets');
    box.replaceChildren();
    state.targets.forEach((t, i) => {
      box.append(h('div', { class: 'target' },
        h('input', { type: 'text', id: 'tg-item-' + i, list: 'items-list', value: t.item, 'aria-label': 'Item ' + (i + 1), onchange: e => {
          const v = e.target.value.trim();
          if (D.items[v] && !D.items[v].raw) { t.item = v; edited(); update(); } else e.target.value = t.item;
        } }),
        h('input', { type: 'number', id: 'tg-rate-' + i, min: '0', step: 'any', value: t.rate, 'aria-label': 'Items per minute', onchange: e => { t.rate = Math.max(0, parseFloat(e.target.value) || 0); edited(); update(); } }),
        h('button', { class: 'btn icon', type: 'button', 'aria-label': 'Remove ' + t.item, onclick: () => { state.targets.splice(i, 1); edited(); renderTargets(); update(); } }, '×')));
    });
  }
  function bindOptions() {
    const dl = $('items-list');
    craftable().forEach(i => dl.append(h('option', { value: i })));
    const sel = $('preset');
    sel.append(h('option', { value: '' }, 'Choose an example…'));
    [...new Set(PRESETS.map(p => p.group))].forEach(g => sel.append(h('optgroup', { label: g }, PRESETS.filter(p => p.group === g).map(p => h('option', { value: p.id }, p.name)))));
    sel.value = state.preset || '';
    sel.onchange = e => { if (e.target.value) applyPreset(e.target.value); };
    D.belts.forEach(b => $('belt').append(h('option', { value: b.name }, `${b.name} (${b.rate}/min)`)));
    D.pipes.forEach(p => $('pipe').append(h('option', { value: p.name }, `${p.name} (${p.rate} m³/min)`)));
    for (const id of ['miner', 'purity', 'belt', 'pipe', 'container']) {
      $(id).value = state[id];
      $(id).onchange = e => { state[id] = e.target.value; update(); };
    }
    const seg = (id, key) => {
      const root = $(id);
      const sync = () => root.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === state[key])));
      root.querySelectorAll('button').forEach(b => b.onclick = () => { state[key] = b.dataset.v; sync(); update(); });
      sync();
      return sync;
    };
    syncMode = seg('seg-mode', 'mode'); seg('seg-view', 'view');
    $('add-target').onclick = () => { state.targets.push({ item: 'Iron Plate', rate: 30 }); edited(); renderTargets(); update(); };
    $('reset-recipes').onclick = () => { state.choice = {}; edited(); update(); };
    $('copy-plan').onclick = copyPlan;
    $('zoom-in').onclick = () => { zoom = Math.min(1.6, zoom + 0.15); drawFlow(lastResult); };
    $('zoom-out').onclick = () => { zoom = Math.max(0.3, zoom - 0.15); drawFlow(lastResult); };
    $('rail-toggle').onclick = () => { state.railCollapsed = !state.railCollapsed; applyRail(); save(); };
    $('fit-view').onclick = fitView;
    $('reset-view').onclick = resetView;
  }

  function applyRail() {
    const c = !!state.railCollapsed, btn = $('rail-toggle');
    $('planner').classList.toggle('rail-collapsed', c);
    btn.textContent = c ? 'Show settings' : 'Hide settings';
    btn.setAttribute('aria-expanded', String(!c));
  }

  function applyPreset(id) {
    const p = PRESETS.find(x => x.id === id); if (!p) return;
    state.targets = p.targets.map(([item, rate]) => ({ item, rate }));
    state.choice = {};
    for (const [item, name] of Object.entries(p.recipes || {})) {
      const r = D.recipes.find(x => x.name === name);
      if (r) state.choice[item] = r.id;
    }
    state.mode = p.mode || 'whole'; state.preset = id;
    syncMode(); renderTargets(); update();
  }

  // ---------- recompute and render ----------
  function update() {
    save();
    const res = Solver.solve(D, state);
    lastResult = res;
    $('mode-hint').textContent = state.mode === 'whole'
      ? 'Machines are rounded up and run at full speed. Extra output goes to overflow storage.'
      : 'Machines are rounded up and underclocked so output matches demand. Little surplus.';
    const cur = PRESETS.find(x => x.id === state.preset);
    $('preset-note').textContent = cur ? cur.note : '';
    renderSummary(res); renderWarnings(res);
    const flow = state.view === 'flow';
    $('stage').hidden = !flow; $('tables').hidden = flow; $('zoomctl').hidden = !flow; if (!flow) $('legend').hidden = true;
    $('viewhint').textContent = flow ? 'Click a machine to change its recipe. Hover a line to follow a material; click it to show only that material.' : 'Click a recipe name to change it.';
    if (flow) drawFlow(res); else drawTables(res);
  }

  function totals(res) {
    let mw = res.power, minerCount = 0;
    const raws = Object.entries(res.raw).map(([item, rate]) => {
      const ex = Solver.extraction(D, item, rate, state);
      if (ex) { mw += ex.power; minerCount += ex.count; }
      return { item, rate, ex };
    }).sort((a, b) => b.rate - a.rate);
    const machines = Object.values(res.machines).reduce((a, b) => a + b, 0);
    const spill = [];
    for (const n of Object.values(res.nodes)) for (const sp of n.surplus) spill.push({ node: n, item: sp.item, rate: sp.rate, byproduct: sp.byproduct });
    return { mw, raws, machines, minerCount, spill };
  }

  function renderSummary(res) {
    const t = totals(res);
    const tile = (k, v, u) => h('div', { class: 'tile' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v, u ? h('small', null, u) : null));
    $('summary').replaceChildren(
      tile('Production machines', fmt(t.machines, 0)),
      tile('Miners and extractors', fmt(t.minerCount, 0)),
      tile('Power draw', fmt(t.mw, 1), 'MW'),
      tile('Raw inputs', t.raws.length, t.raws.length === 1 ? 'type' : 'types'),
      tile('Overflow streams', t.spill.length));
  }

  function renderWarnings(res) {
    const box = $('warns'); box.replaceChildren();
    res.warnings.forEach(w => box.append(h('p', { class: 'warn bad' }, w)));
    const over = overLimit(res);
    over.forEach(o => box.append(h('p', { class: 'warn' }, `${o.item} carries ${fmt(o.rate)}${unit(o.item) ? ' m³' : ''}/min between ${o.from} and ${o.to}. That is more than ${o.cap.name} (${o.cap.rate}/min). Split the line or use a faster belt.`)));
    if (!Object.keys(res.nodes).length) box.append(h('p', { class: 'warn' }, 'Add a target item with a rate above zero.'));
  }
  function capFor(item) {
    if (D.items[item] && D.items[item].fluid) { const p = D.pipes.find(x => x.name === state.pipe); return { name: 'Pipeline ' + p.name, rate: p.rate }; }
    const b = D.belts.find(x => x.name === state.belt); return { name: 'Conveyor Belt ' + b.name, rate: b.rate };
  }
  function overLimit(res) {
    const list = [];
    for (const e of res.edges) {
      const cap = capFor(e.item);
      // Count one line per machine group; large flows are expected to be split, so only flag a single machine group's output.
      if (e.rate > cap.rate + 1e-6) list.push({ item: e.item, rate: e.rate, from: e.from, to: e.to, cap });
    }
    return list;
  }

  // ---------- flow graph ----------
  const SW = 292, NW = 214, NH = 84, RW = 176, RH = 66, GX = 150, GY = 26, GYL = 112, GA = 24, PAD = 24;

  /** Layers of nodes, counted from the raw resources, plus the overflow list. */
  function graphModel(res) {
    const nodes = res.nodes, items = Object.keys(nodes), level = {};
    const lv = it => {
      if (level[it] != null) return level[it];
      const n = nodes[it]; if (!n) return (level[it] = 0);
      level[it] = 0;
      let m = 0; for (const i of n.inputs) m = Math.max(m, lv(i.item));
      return (level[it] = m + 1);
    };
    items.forEach(lv);
    const layers = [Object.keys(res.raw).map(r => ({ id: 'raw:' + r, item: r, raw: true }))];
    for (const i of items) (layers[level[i]] = layers[level[i]] || []).push({ id: i, item: i, node: nodes[i] });
    return { layers, maxL: Math.max(...items.map(i => level[i])), spills: totals(res).spill };
  }

  /** Node positions for one direction: 'lr' puts layers in columns, 'tb' puts them in rows. */
  function layoutGraph(res, model, dir) {
    const lr = dir === 'lr', nodes = res.nodes;
    const step = lr ? NW + GX : NH + GYL, gap = lr ? GY : GA;
    const size = n => (n.raw ? [RW, RH] : [NW, NH]);
    const centre = p => (lr ? p.y + p.h / 2 : p.x + p.w / 2);
    let pos, lens;
    const place = () => {
      pos = {}; lens = [];
      model.layers.forEach((layer, c) => {
        if (!layer) return;
        layer.forEach(n => {
          const srcs = n.raw ? [] : n.node.inputs.map(i => pos[nodes[i.item] ? i.item : 'raw:' + i.item]).filter(Boolean);
          n.key = srcs.length ? srcs.reduce((a, p) => a + centre(p), 0) / srcs.length : n.key || 0;
        });
        if (c > 0 || layer.some(n => n.sorted)) layer.sort((a, b) => a.key - b.key);
        let a = PAD;
        layer.forEach(n => {
          const [w, hh] = size(n), base = PAD + c * step;
          pos[n.id] = lr ? { x: base + (NW - w) / 2, y: a, w, h: hh } : { x: a, y: base + (NH - hh) / 2, w, h: hh };
          a += (lr ? hh : w) + gap;
        });
        lens[c] = a - gap - PAD;
      });
      const maxLen = Math.max(...lens.filter(Number.isFinite));
      model.layers.forEach((layer, c) => layer && layer.forEach(n => {
        const shift = (maxLen - lens[c]) / 2, p = pos[n.id];
        if (lr) p.y += shift; else p.x += shift;
      }));
    };
    place();
    // second pass: put each raw resource beside the machines that use it, so its lines cross fewer others
    const first = model.layers[0];
    if (first && first.length > 1 && first.every(n => n.raw)) {
      const users = {};
      model.layers.forEach(l => l && l.forEach(n => { if (!n.raw) n.node.inputs.forEach(i => (users[i.item] = users[i.item] || []).push(n.id)); }));
      first.forEach(n => {
        const u = (users[n.item] || []).filter(id => pos[id]);
        n.key = u.length ? u.reduce((a, id) => a + centre(pos[id]), 0) / u.length : 0; n.sorted = true;
      });
      first.sort((a, b) => a.key - b.key);
      place();
    }
    // overflow nodes sit in one more layer, each as close as it can get to its source
    const base = PAD + (model.maxL + 1) * step, spillPos = [];
    let prev = PAD;
    model.spills.map(sp => ({ sp, want: centre(pos[sp.node.item]) })).sort((a, b) => a.want - b.want).forEach(({ sp, want }) => {
      const across = lr ? NH : SW, start = Math.max(prev, want - across / 2);
      spillPos.push({ sp, p: lr ? { x: base, y: start, w: SW, h: NH } : { x: start, y: base, w: SW, h: NH } });
      prev = start + across + gap;
    });
    let W = 0, H = 0;
    const grow = p => { W = Math.max(W, p.x + p.w); H = Math.max(H, p.y + p.h); };
    Object.values(pos).forEach(grow); spillPos.forEach(o => grow(o.p));
    return { pos, spillPos, W: W + PAD, H: H + PAD, dir };
  }

  // ---------- material colors and the per-material view ----------
  const NCOL = 10;
  let trace = '', measureCtx = null;
  /** One color per material in the plan. A name picks its starting color, so Iron Plate keeps
   *  the same one from plan to plan unless two materials in this plan land on the same slot. */
  function materialColors(res) {
    const items = [...new Set(res.edges.map(e => e.from))].sort(), used = Array(NCOL).fill(0), map = {};
    items.forEach(it => {
      let hash = 0; for (const ch of it) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
      let i = hash % NCOL, n = 0;
      while (used[i] && n < NCOL) { i = (i + 1) % NCOL; n++; }
      if (n === NCOL) i = used.indexOf(Math.min(...used));
      used[i]++; map[it] = i;
    });
    return map;
  }
  /** The graph as currently shown: everything, or only the lines that carry the chosen material. */
  function viewData(res) {
    const full = graphModel(res), t = trace && (res.nodes[trace] || res.raw[trace]) ? trace : '';
    if (!t) return { model: full, edges: res.edges, t };
    const edges = res.edges.filter(e => e.from === t), keep = new Set();
    edges.forEach(e => { keep.add(e.raw ? 'raw:' + e.from : e.from); keep.add(e.to); });
    if (res.nodes[t]) keep.add(t);
    if (res.raw[t]) keep.add('raw:' + t);
    const spills = full.spills.filter(sp => sp.item === t);
    spills.forEach(sp => keep.add(sp.node.item));
    const layers = full.layers.map(l => (l || []).filter(n => keep.has(n.id))).filter(l => l.length);
    return { model: { layers, maxL: layers.length - 1, spills }, edges, t };
  }
  function setTrace(item) { trace = trace === item ? '' : item; if (lastResult) drawFlow(lastResult); }
  function textWidth(str, font) {
    measureCtx = measureCtx || document.createElement('canvas').getContext('2d');
    measureCtx.font = font; return measureCtx.measureText(str).width;
  }
  const clip = (str, max, font) => {
    if (textWidth(str, font) <= max) return str;
    while (str.length > 1 && textWidth(str + '…', font) > max) str = str.slice(0, -1);
    return str + '…';
  };

  function drawFlow(res) {
    const stage = $('stage'), legend = $('legend'); stage.replaceChildren(); legend.replaceChildren();
    if (!Object.keys(res.nodes).length) { legend.hidden = true; stage.append(h('div', { class: 'empty' }, 'Nothing to plan yet. Add a target item and a rate per minute.')); return; }
    const { model, edges, t } = viewData(res), colors = materialColors(res);
    const L = layoutGraph(res, model, dir), { pos, spillPos, W, H } = L, lr = dir === 'lr';
    const svg = s('svg', { width: W * zoom, height: H * zoom, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Production flow graph' });
    const eg = s('g'), ng = s('g'), lg = s('g');
    svg.append(eg, ng, lg);
    const over = new Set(overLimit(res).map(o => o.from + '>' + o.to));
    const fluid = it => !!(D.items[it] && D.items[it].fluid);
    const nid = e => (e.raw ? 'raw:' + e.from : e.from);
    const cen = id => (lr ? pos[id].y + pos[id].h / 2 : pos[id].x + pos[id].w / 2);
    // a port is where an edge meets a card; several edges on one side are fanned out, ordered by where they lead
    const outs = {}, ins = {};
    edges.forEach(e => { if (!pos[nid(e)] || !pos[e.to]) return; (outs[nid(e)] = outs[nid(e)] || []).push(e); (ins[e.to] = ins[e.to] || []).push(e); });
    Object.values(outs).forEach(l => l.sort((a, b) => cen(a.to) - cen(b.to)));
    Object.values(ins).forEach(l => l.sort((a, b) => cen(nid(a)) - cen(nid(b))));
    const port = (id, side, k, n) => {
      const p = pos[id], fan = n > 1 ? (k - (n - 1) / 2) * Math.min(lr ? 14 : 18, ((lr ? p.h : p.w) - 22) / (n - 1)) : 0;
      return lr ? [side === 'out' ? p.x + p.w : p.x, p.y + p.h / 2 + fan] : [p.x + p.w / 2 + fan, side === 'out' ? p.y + p.h : p.y];
    };
    const ctrl = ([x1, y1], [x2, y2]) => {
      if (lr) { const d = Math.max(40, (x2 - x1) / 2); return [[x1 + d, y1], [x2 - d, y2]]; }
      const d = Math.max(40, (y2 - y1) / 2); return [[x1, y1 + d], [x2, y2 - d]];
    };
    const curve = (p1, p2) => { const [c1, c2] = ctrl(p1, p2); return `M${p1[0]},${p1[1]} C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p2[0]},${p2[1]}`; };
    const at = (p1, p2, u) => {
      const [c1, c2] = ctrl(p1, p2), m = 1 - u, f = i => m * m * m * p1[i] + 3 * m * m * u * c1[i] + 3 * m * u * u * c2[i] + u * u * u * p2[i];
      return [f(0), f(1)];
    };
    // label boxes avoid the cards and each other
    const taken = Object.values(pos).map(p => ({ x: p.x - 4, y: p.y - 4, w: p.w + 8, h: p.h + 8 }));
    spillPos.forEach(o => taken.push({ x: o.p.x - 4, y: o.p.y - 4, w: o.p.w + 8, h: o.p.h + 8 }));
    const clash = b => taken.some(o => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y);
    const reg = [], nodeEl = {};
    edges.forEach(e => {
      const a = nid(e); if (!pos[a] || !pos[e.to]) return;
      const p1 = port(a, 'out', outs[a].indexOf(e), outs[a].length), p2 = port(e.to, 'in', ins[e.to].indexOf(e), ins[e.to].length);
      const bad = over.has(e.from + '>' + e.to), col = `var(--c${colors[e.from]})`, d = curve(p1, p2), sw = 1.5 + Math.min(4.5, Math.log10(e.rate + 1) * 1.5);
      const nameFont = '600 11px "IBM Plex Sans", system-ui, sans-serif';
      const gapMax = lr ? GX - 16 : 190, name = clip(e.item, gapMax - 14, nameFont), rate = `${fmt(e.rate)}/min`;
      const bw = Math.max(textWidth(name, nameFont), textWidth(rate, '500 11px "IBM Plex Mono", monospace')) + 14, bh = 31;
      let spot = null;
      for (const u of [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78]) {
        const [cx, cy] = at(p1, p2, u), box = { x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh };
        if (!clash(box)) { spot = box; break; }
      }
      const els = [];
      if (bad) { const halo = s('path', { class: 'edge-halo', d, 'stroke-width': sw + 6 }); eg.append(halo); els.push(halo); }
      const path = s('path', { class: 'edge', d, 'stroke-width': sw, style: `stroke:${col}${fluid(e.from) ? ';stroke-dasharray:12 5' : ''}` });
      const hit = s('path', { class: 'edge-hit', d }, s('title', null, `${e.item}: ${fmt(e.rate)}/min from ${e.from} to ${e.to}. Click to show only this material.`));
      eg.append(path, hit); els.push(path);
      const entry = { item: e.from, a, b: e.to, els };
      const wire = el => {
        el.addEventListener('mouseenter', () => lightItem(e.from)); el.addEventListener('mouseleave', dimOff);
        el.addEventListener('click', () => setTrace(e.from));
      };
      wire(hit);
      if (spot) {
        const g = s('g', { class: 'pill' + (bad ? ' over' : ''), transform: `translate(${spot.x},${spot.y})` },
          s('rect', { width: bw, height: bh, rx: 6, style: `stroke:${col}` }),
          s('text', { class: 'pn', x: bw / 2, y: 13, 'text-anchor': 'middle' }, name),
          s('text', { class: 'pr', x: bw / 2, y: 25, 'text-anchor': 'middle' }, rate));
        wire(g); lg.append(g); els.push(g); taken.push(spot);
      }
      reg.push(entry);
    });
    const lightUp = (nodes, entries) => {
      svg.classList.add('dim');
      entries.forEach(r => r.els.forEach(el => el.classList.add('hot')));
      nodes.forEach(id => nodeEl[id] && nodeEl[id].classList.add('hot'));
    };
    function dimOff() { svg.classList.remove('dim'); svg.querySelectorAll('.hot').forEach(x => x.classList.remove('hot')); }
    function lightItem(item) { dimOff(); const m = reg.filter(r => r.item === item); lightUp(m.flatMap(r => [r.a, r.b]), m); }
    function lightNode(id) { dimOff(); const m = reg.filter(r => r.a === id || r.b === id); lightUp([id, ...m.flatMap(r => [r.a, r.b])], m); }
    const watch = (g, id) => {
      nodeEl[id] = g;
      g.addEventListener('mouseenter', () => lightNode(id)); g.addEventListener('mouseleave', dimOff);
      g.addEventListener('focus', () => lightNode(id)); g.addEventListener('blur', dimOff);
    };
    model.layers.forEach(layer => layer && layer.forEach(n => {
      const p = pos[n.id];
      if (n.raw) {
        const rate = res.raw[n.item], ex = Solver.extraction(D, n.item, rate, state);
        const g = s('g', { class: 'node raw', transform: `translate(${p.x},${p.y})` },
          s('title', null, `${n.item}: ${fmt(rate)}${unit(n.item) ? ' m³' : ''}/min needed`),
          s('rect', { class: 'card', width: p.w, height: p.h, rx: 6 }),
          s('rect', { class: 'stripe', width: 6, height: p.h, rx: 2 }),
          s('text', { class: 't1', x: 16, y: 24 }, n.item),
          s('text', { class: 't2', x: 16, y: 43 }, `${fmt(rate)}${unit(n.item) ? ' m³' : ''}/min`),
          s('text', { class: 't3', x: 16, y: 58 }, ex ? `${ex.count}× ${ex.label}` : 'External supply'));
        watch(g, n.id); ng.append(g);
        return;
      }
      const nd = n.node, r = nd.recipe;
      const primary = nd.outputs.find(o => o.item === nd.item).rate;
      const g = s('g', { class: `node ${mkClass(r.machine)}${nd.target ? ' target' : ''}`, transform: `translate(${p.x},${p.y})`, tabindex: 0, role: 'button', 'aria-label': `${nd.item}. Change recipe.` });
      g.addEventListener('click', () => pickRecipe(nd.item));
      g.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pickRecipe(nd.item); } });
      g.append(
        s('title', null, `${r.name} (${r.machine}). Click to change recipe.`),
        s('rect', { class: 'card', width: p.w, height: p.h, rx: 6 }),
        s('rect', { class: 'stripe', width: 6, height: p.h, rx: 2 }),
        s('text', { class: 't1', x: 16, y: 24 }, nd.item),
        s('text', { class: 't2', x: 16, y: 44 }, `${nd.count}× ${r.machine.replace('Particle Accelerator', 'Accelerator')}${nd.clock < 0.9995 ? ' @ ' + fmt(nd.clock * 100, 1) + '%' : ''}`),
        s('text', { class: 't2', x: 16, y: 61 }, `${fmt(primary)}${unit(nd.item) ? ' m³' : ''}/min`),
        s('text', { class: 't3', x: 16, y: 76 }, r.alt ? 'Alt: ' + r.name : fmt(nd.power, 1) + ' MW'));
      if (nd.target) g.append(s('text', { class: 'tag', x: p.w - 10, y: 61, 'text-anchor': 'end', style: 'fill:var(--accent)' }, 'TARGET ' + fmt(nd.target) + '/min'));
      else if (r.alt) g.append(s('text', { class: 'tag', x: p.w - 10, y: 61, 'text-anchor': 'end', style: 'fill:var(--accent)' }, 'ALT'));
      watch(g, n.id); ng.append(g);
    }));
    spillPos.forEach(({ sp, p }, i) => {
      const src = pos[sp.node.item], sid = 'spill:' + i;
      const a = lr ? [src.x + src.w, src.y + src.h / 2] : [src.x + src.w / 2, src.y + src.h];
      const b = lr ? [p.x, p.y + p.h / 2] : [p.x + p.w / 2, p.y];
      const sl = s('path', { class: 'edge spill', d: curve(a, b), 'stroke-width': 2 });
      eg.append(sl); reg.push({ item: sp.item, a: sp.node.item, b: sid, els: [sl], spill: true });
      const st = Solver.storage(D, sp.item, sp.rate, state.container);
      const g = s('g', { class: 'node spill', transform: `translate(${p.x},${p.y})` },
        s('title', null, `${st.name} holds ${st.capacity.toLocaleString()} ${st.unit} of ${sp.item}`),
        s('rect', { class: 'card', width: p.w, height: p.h, rx: 6 }),
        s('text', { class: 'tag', x: 12, y: 18, style: 'fill:var(--warn)' }, sp.byproduct ? 'BYPRODUCT OVERFLOW' : 'OVERFLOW STORAGE'),
        s('text', { class: 't1', x: 12, y: 40 }, `${sp.item} +${fmt(sp.rate)}/min`),
        s('text', { class: 't2', x: 12, y: 58 }, `${st.name} full in ${dur(st.minutesToFill)}`),
        s('text', { class: 't3', x: 12, y: 74 }, `${st.capacity.toLocaleString()} ${st.unit} capacity`));
      watch(g, sid); ng.append(g);
    });
    // legend: one chip per material; hover to follow it, click to show only it
    const mats = [...new Set(res.edges.map(e => e.from))];
    legend.hidden = !mats.length;
    if (mats.length) {
      legend.append(h('span', { class: 'lead' }, t ? `Showing only ${t}.` : 'Materials:'));
      mats.forEach(it => {
        const chip = h('button', { class: 'chip', type: 'button', 'aria-pressed': String(it === t), title: it === t ? 'Show all materials' : `Show only ${it}` },
          h('span', { class: 'sw' + (fluid(it) ? ' fluid' : ''), style: `--c:var(--c${colors[it]})` }), it);
        chip.addEventListener('click', () => setTrace(it));
        chip.addEventListener('mouseenter', () => lightItem(it)); chip.addEventListener('mouseleave', dimOff);
        chip.addEventListener('focus', () => lightItem(it)); chip.addEventListener('blur', dimOff);
        legend.append(chip);
      });
      if (t) { const all = h('button', { class: 'btn', type: 'button' }, 'Show all'); all.addEventListener('click', () => setTrace(t)); legend.append(all); }
    }
    stage.append(svg);
  }

  /** Button action: pick the direction and zoom that make the graph easiest to read in the current window.
   *  If a direction shows the whole graph at 75% or more, use the larger fit. Otherwise fill the window's width
   *  and scroll down, because small text is harder to read than a scrollbar. */
  function fitView() {
    const stage = $('stage'), res = lastResult, note = $('fit-note');
    if (!res || !Object.keys(res.nodes).length || !stage.clientWidth) return;
    const model = viewData(res).model, cw = stage.clientWidth - 16, ch = stage.clientHeight - 16;
    const fits = ['lr', 'tb'].map(d => { const L = layoutGraph(res, model, d); return { d, W: L.W, H: L.H, all: Math.min(cw / L.W, ch / L.H), wide: cw / L.W }; });
    const [lr, tb] = fits;
    let pick, scale;
    if (Math.max(lr.all, tb.all) >= 0.75) {
      pick = tb.all > lr.all * 1.05 ? tb : lr; // keep left to right unless top to bottom is clearly larger
      scale = Math.min(1.6, pick.all);
    } else {
      pick = tb.wide > lr.wide ? tb : lr;
      scale = Math.max(0.5, Math.min(1, pick.wide));
    }
    dir = pick.d;
    zoom = Math.floor(scale * 100) / 100;
    drawFlow(res);
    stage.scrollTo(0, 0);
    const more = pick.W * zoom > cw + 1 ? ' Scroll across for the rest.' : pick.H * zoom > ch + 1 ? ' Scroll down for the rest.' : '';
    note.textContent = `Arranged ${dir === 'lr' ? 'left to right' : 'top to bottom'} at ${Math.round(zoom * 100)}%.` + more;
  }
  function resetView() { dir = 'lr'; zoom = 1; $('fit-note').textContent = ''; if (lastResult) drawFlow(lastResult); }

  // ---------- tables ----------
  function drawTables(res) {
    const t = totals(res), box = $('tables'); box.replaceChildren();
    const rows = res.order.map(i => res.nodes[i]).filter(Boolean).reverse();
    const table = (head, body, cls) => h('div', { class: 'wrap' }, h('table', null, h('thead', null, h('tr', null, head.map((c, i) => h('th', { class: cls && cls[i] ? 'n' : null }, c)))), h('tbody', null, body)));
    box.append(
      h('div', { class: 'sec' }, h('h2', null, 'Machines'),
        table(['Item', 'Recipe', 'Machines', 'Clock', 'Makes /min', 'Needs /min', 'MW'], rows.map(n => {
          const out = n.outputs.find(o => o.item === n.item).rate;
          return h('tr', null,
            h('td', null, h('b', null, n.item), n.target ? h('span', { class: 'pill alt', style: 'margin-left:6px' }, 'target') : null),
            h('td', { class: mkClass(n.recipe.machine) }, h('span', { class: 'dot' }), h('button', { class: 'btn', type: 'button', style: 'padding:2px 8px;font-weight:500', onclick: () => pickRecipe(n.item) }, n.recipe.name), ' ', n.recipe.alt ? h('span', { class: 'pill alt' }, 'ALT') : null, h('div', { class: 'small' }, n.recipe.machine)),
            h('td', { class: 'n' }, n.count), h('td', { class: 'n' }, fmt(n.clock * 100, 1) + '%'),
            h('td', { class: 'n' }, fmt(out)), h('td', { class: 'n' }, n.inputs.map(i => `${fmt(i.rate)} ${i.item}`).join(', ')),
            h('td', { class: 'n' }, fmt(n.power, 1)));
        }), [0, 0, 1, 1, 1, 0, 1])),
      h('div', { class: 'sec' }, h('h2', null, 'Raw inputs'),
        table(['Resource', 'Needs /min', 'Extractors', 'Per extractor', 'MW'], t.raws.map(r => h('tr', null,
          h('td', null, h('b', null, r.item)), h('td', { class: 'n' }, fmt(r.rate) + (unit(r.item) ? ' m³' : '')),
          h('td', { class: 'n' }, r.ex ? `${r.ex.count}× ${r.ex.label}` : 'External supply'),
          h('td', { class: 'n' }, r.ex && r.ex.perMiner ? fmt(r.ex.perMiner) + '/min' : ''), h('td', { class: 'n' }, r.ex ? fmt(r.ex.power, 1) : ''))), [0, 1, 1, 1, 1])),
      h('div', { class: 'sec' }, h('h2', null, 'Overflow storage'),
        t.spill.length ? table(['Surplus item', 'From', '/min', 'Container', 'Fills in', 'Per hour', 'Sink points/min'], t.spill.map(sp => {
          const st = Solver.storage(D, sp.item, sp.rate, state.container), pts = D.items[sp.item] && D.items[sp.item].sink;
          return h('tr', null, h('td', null, h('b', null, sp.item), sp.byproduct ? h('span', { class: 'pill', style: 'margin-left:6px' }, 'byproduct') : null), h('td', null, sp.node.item),
            h('td', { class: 'n' }, fmt(sp.rate)), h('td', null, `${st.name} (${st.capacity.toLocaleString()} ${st.unit})`), h('td', { class: 'n' }, dur(st.minutesToFill)),
            h('td', { class: 'n' }, fmt(sp.rate * 60)), h('td', { class: 'n' }, pts ? fmt(pts * sp.rate) : 'not sinkable'));
        }), [0, 0, 1, 0, 1, 1, 1]) : h('p', { class: 'hint' }, 'No surplus. Every machine output is consumed. Switch to whole machines to see rounding overflow.')));
  }

  // ---------- recipe picker ----------
  function pickRecipe(item) {
    const cands = Solver.candidates(D, item); if (cands.length < 1) return;
    const cur = (state.choice[item] != null ? D.recipes.find(r => r.id === state.choice[item]) : null) || Solver.defaultRecipe(D, item);
    const root = $('modal-root');
    const close = () => { root.replaceChildren(); document.removeEventListener('keydown', esc); };
    const esc = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', esc);
    const list = cands.map(r => {
      const out = r.out.find(o => o[0] === item)[1] * 60 / r.t;
      return h('button', { class: 'opt', type: 'button', role: 'radio', 'aria-checked': String(r.id === cur.id), onclick: () => {
        if (r.id === Solver.defaultRecipe(D, item).id) delete state.choice[item]; else state.choice[item] = r.id;
        edited(); close(); update();
      } },
        h('div', { class: 'top' }, r.name, r.alt ? h('span', { class: 'pill alt' }, 'ALT') : h('span', { class: 'pill' }, 'STANDARD'), h('span', { class: 'pill ' + mkClass(r.machine) }, r.machine)),
        h('div', { class: 'eq' }, `${r.in.map(([i, q]) => q + ' ' + i).join(' + ') || 'no inputs'} → ${r.out.map(([i, q]) => q + ' ' + i).join(' + ')} in ${r.t} s`),
        h('div', { class: 'small' }, `${fmt(out)}/min per machine${r.unlock ? '. ' + r.unlock : ''}`));
    });
    root.replaceChildren(h('div', { class: 'scrim', onclick: e => { if (e.target.classList.contains('scrim')) close(); } },
      h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Recipe for ' + item },
        h('header', null, h('h3', null, 'Recipe for ' + item), h('button', { class: 'btn', type: 'button', onclick: close }, 'Close')),
        h('div', { class: 'body', role: 'radiogroup' }, list))));
    root.querySelector('.opt[aria-checked="true"]')?.focus();
  }

  // ---------- plain-text export ----------
  function copyPlan() {
    const res = lastResult, t = totals(res), L = [];
    L.push('Targets: ' + state.targets.map(x => `${x.item} ${x.rate}/min`).join(', '));
    L.push(`Sizing: ${state.mode === 'whole' ? 'whole machines at 100%' : 'underclocked'}. Power ${fmt(t.mw, 1)} MW.`);
    L.push('', 'Machines');
    res.order.slice().reverse().map(i => res.nodes[i]).filter(Boolean).forEach(n => L.push(`  ${n.count}x ${n.recipe.machine} - ${n.recipe.name}${n.recipe.alt ? ' (alt)' : ''} -> ${fmt(n.outputs.find(o => o.item === n.item).rate)} ${n.item}/min`));
    L.push('', 'Raw inputs');
    t.raws.forEach(r => L.push(`  ${fmt(r.rate)} ${r.item}/min${r.ex ? ` (${r.ex.count}x ${r.ex.label})` : ''}`));
    if (t.spill.length) { L.push('', 'Overflow'); t.spill.forEach(sp => { const st = Solver.storage(D, sp.item, sp.rate, state.container); L.push(`  ${sp.item} +${fmt(sp.rate)}/min, ${st.name} fills in ${dur(st.minutesToFill)}`); }); }
    const text = L.join('\n'), note = $('copy-note');
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => { note.textContent = 'Plan copied.'; }, () => { note.textContent = 'Copy was blocked here. Select the Tables view and copy from there.'; });
  }

  // ---------- reference tab ----------
  function renderReference() {
    const root = $('reference');
    const recipeRow = r => h('tr', null,
      h('td', null, h('b', null, r.name)), h('td', null, r.machine),
      h('td', null, r.in.map(([i, q]) => `${q} ${i}`).join(' + ')), h('td', null, r.out.map(([i, q]) => `${q} ${i}`).join(' + ')),
      h('td', { class: 'n' }, r.t + ' s'), h('td', { class: 'small' }, r.unlock || ''),
      h('td', null, h('button', { class: 'btn', type: 'button', onclick: () => { state.choice[r.out[0][0]] = r.id; state.tab = 'planner'; if (!state.targets.some(t => t.item === r.out[0][0])) state.targets = [{ item: r.out[0][0], rate: 30 }]; edited(); renderTargets(); setTab('planner'); update(); } }, 'Use')));
    const q = h('input', { type: 'text', id: 'alt-search', placeholder: 'Search recipes, items or machines', 'aria-label': 'Search recipes' });
    const only = h('select', { id: 'alt-only', 'aria-label': 'Recipe filter' }, h('option', { value: 'alt' }, 'Alternate recipes'), h('option', { value: 'std' }, 'Standard recipes'), h('option', { value: 'all' }, 'All recipes'));
    const body = h('tbody');
    const draw = () => {
      const term = q.value.trim().toLowerCase();
      const list = D.recipes.filter(r => (only.value === 'all' || (only.value === 'alt') === r.alt) && (!term || (r.name + ' ' + r.machine + ' ' + r.in.map(x => x[0]).join(' ') + ' ' + r.out.map(x => x[0]).join(' ')).toLowerCase().includes(term)));
      body.replaceChildren(...list.slice(0, 300).map(recipeRow));
      count.textContent = `${list.length} recipes${list.length > 300 ? ' (showing 300, narrow the search)' : ''}`;
    };
    const count = h('span', { class: 'small' });
    q.oninput = draw; only.onchange = draw;
    const tiers = D.tiers.map(t => h('details', null, h('summary', null, `Tier ${t.tier}`, h('span', { class: 'small' }, `  ${t.milestones.length} milestones`)),
      t.milestones.map(m => h('div', { class: 'ms' }, h('b', null, m.name), h('div', { class: 'small' }, 'Cost: ' + (m.cost.map(c => `${c.qty} ${c.item}`).join(', ') || 'none')), h('div', { class: 'small' }, 'Unlocks: ' + (m.unlocks.join(', ') || 'none listed'))))));
    const mam = D.mam.map(t => h('details', null, h('summary', null, t.tree, h('span', { class: 'small' }, `  ${t.nodes.length} nodes`)),
      t.nodes.map(n => h('div', { class: 'ms' }, h('b', null, n.name), h('div', { class: 'small' }, 'Cost: ' + ((n.cost || []).map(c => `${c.qty} ${c.item}`).join(', ') || 'see wiki')), n.unlocks && n.unlocks.length ? h('div', { class: 'small' }, 'Unlocks: ' + n.unlocks.join(', ')) : null))));
    const minutes = h('input', { type: 'number', id: 'se-min', value: '60', min: '1', step: '1', style: 'width:90px', 'aria-label': 'Minutes to deliver one phase' });
    const space = D.space.map(p => h('div', { class: 'row', style: 'justify-content:space-between;border-top:1px solid var(--line);padding:8px 0' },
      h('div', null, h('b', null, 'Phase ' + p.phase), h('div', { class: 'small' }, p.parts.map(x => `${x.qty.toLocaleString()} ${x.item}`).join(', '))),
      h('button', { class: 'btn', type: 'button', onclick: () => {
        const m = Math.max(1, parseFloat(minutes.value) || 60);
        state.targets = p.parts.map(x => ({ item: x.item, rate: Math.round(x.qty / m * 100) / 100 })).filter(t => D.items[t.item]);
        state.choice = {}; edited(); renderTargets(); setTab('planner'); update();
      } }, 'Plan this phase')));
    root.replaceChildren(h('div', { class: 'ref-grid' },
      h('div', { class: 'sec' }, h('h2', null, 'Recipe browser'),
        h('p', { class: 'hint' }, 'Standard and alternate recipes with per-craft quantities. "Use" selects the recipe in the planner.'),
        h('div', { class: 'row', style: 'margin:10px 0' }, q, only, count),
        h('div', { class: 'wrap' }, h('table', null, h('thead', null, h('tr', null, ['Recipe', 'Machine', 'Inputs', 'Outputs', 'Time', 'Unlock', ''].map(c => h('th', null, c)))), body))),
      h('div', { class: 'sec' }, h('h2', null, 'Space Elevator'),
        h('div', { class: 'row', style: 'margin-bottom:6px' }, h('label', { for: 'se-min' }, 'Deliver each phase in'), minutes, h('span', null, 'minutes')), space),
      h('div', { class: 'sec' }, h('h2', null, 'Hub tiers and milestones'), tiers),
      h('div', { class: 'sec' }, h('h2', null, 'MAM research'), mam)));
    draw();
  }

  // ---------- tabs ----------
  function setTab(name) {
    state.tab = name;
    $('planner').hidden = name !== 'planner'; $('reference').hidden = name !== 'reference';
    document.querySelectorAll('nav.tabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
    if (location.hash.slice(1) !== name) history.replaceState(null, '', '#' + name);
    if (name === 'reference' && !$('reference').firstChild) renderReference();
    if (name === 'planner' && lastResult) update();
  }

  // ---------- boot ----------
  function start(hotData) {
    Promise.all([fetch('data.json').then(r => r.json()), fetch('presets.json').then(r => r.json()).catch(() => [])]).then(([data, presets]) => {
      D = data; PRESETS = presets;
      load(hotData || {});
      $('datanote').textContent = `${D.recipes.length} recipes · ${D.recipes.filter(r => r.alt).length} alternates`;
      bindOptions(); applyRail(); renderTargets();
      document.querySelectorAll('nav.tabs button').forEach(b => b.onclick = () => setTab(b.dataset.tab));
      window.addEventListener('hashchange', () => { const n = location.hash.slice(1); if (n === 'planner' || n === 'reference') setTab(n); });
      const hashTab = location.hash.slice(1);
      update();
      setTab(hashTab === 'reference' || hashTab === 'planner' ? hashTab : state.tab);
    }).catch(err => { $('planner').replaceChildren(h('p', { class: 'empty' }, 'Could not load recipe data (' + err.message + ').')); });
  }
  if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data ?? {});
})();
