/* Satisfactory production solver.
 * Pure functions, no DOM. Runs in the browser (window.Solver) and in Node (module.exports) for testing.
 *
 * Model
 *  - Demand flows from the targets down to raw resources. Every item has exactly one chosen recipe.
 *  - mode 'whole': machine counts round up and run at 100%. Extra output is surplus (overflow storage).
 *    Machines consume inputs at full capacity, so surplus cascades down the chain.
 *  - mode 'exact': the same machine count, underclocked so output equals demand.
 *  - Secondary recipe outputs (byproducts) are always surplus.
 */
(function (root) {
  const EXP = 1.321928; // power = base * clock^EXP
  const EPS = 1e-6;

  function index(data) {
    if (data._ix) return data._ix;
    const byOut = {};
    for (const r of data.recipes) for (const [it] of r.out) (byOut[it] = byOut[it] || []).push(r);
    const ix = { byOut, byId: Object.fromEntries(data.recipes.map(r => [r.id, r])) };
    Object.defineProperty(data, '_ix', { value: ix, enumerable: false });
    return ix;
  }

  /** Recipes that can make `item`, primary products first, standard before alternate. */
  function candidates(data, item) {
    if (data.items[item] && data.items[item].raw) return [];
    const list = (index(data).byOut[item] || []).slice();
    const rank = r => (r.out[0][0] === item ? 0 : 2) + (r.alt ? 1 : 0) + (/^Unpackage/.test(r.name) ? 4 : 0);
    return list.sort((a, b) => rank(a) - rank(b) || a.id - b.id);
  }

  function defaultRecipe(data, item) {
    const c = candidates(data, item);
    return c.length ? c[0] : null;
  }

  function solve(data, state) {
    const ix = index(data);
    const mode = state.mode === 'exact' ? 'exact' : 'whole';
    const choice = state.choice || {};
    const warnings = [];
    const recipeOf = item => {
      const id = choice[item];
      return (id != null && ix.byId[id]) || defaultRecipe(data, item);
    };

    const targets = {};
    for (const t of state.targets || []) {
      if (t.item && t.rate > 0 && data.items[t.item]) targets[t.item] = (targets[t.item] || 0) + t.rate;
    }

    // Depth-first post-order, breaking cycles by treating the re-entered item as a raw input.
    const order = [], seen = new Set(), stack = new Set(), cyc = new Set();
    const roots = Object.keys(targets);
    const visitAll = item => {
      const go = it => {
        if (seen.has(it)) return;
        const r = recipeOf(it);
        if (!r) { seen.add(it); return; }
        stack.add(it);
        for (const [inp] of r.in) {
          if (stack.has(inp)) { cyc.add(inp); continue; }
          go(inp);
        }
        stack.delete(it);
        seen.add(it);
        order.push(it);
      };
      go(item);
    };
    roots.forEach(visitAll);
    cyc.forEach(i => warnings.push(`Recipe loop at ${i}: it is treated as an external input.`));

    const demand = Object.assign({}, targets);
    const nodes = {}, raw = {}, surplus = {};
    const rev = order.slice().reverse(); // consumers before their producers

    for (const item of rev) {
      const r = recipeOf(item);
      if (!r) continue;
      if (cyc.has(item) && !targets[item] && !(demand[item] > 0)) continue;
      const d = demand[item] || 0;
      const perCycle = r.out.find(o => o[0] === item)[1];
      const perMachine = perCycle * 60 / r.t;
      const need = d / perMachine;
      const count = Math.max(1, Math.ceil(need - 1e-9));
      const clock = mode === 'exact' ? need / count : 1;
      const cycles = count * clock * 60 / r.t; // cycles per minute across all machines
      const base = (data.machines[r.machine] || { mw: 0 }).mw;
      const node = {
        item, recipe: r, demand: d, need, count, clock,
        power: count * base * Math.pow(clock, EXP),
        inputs: r.in.map(([it, q]) => ({ item: it, rate: q * cycles })),
        outputs: r.out.map(([it, q]) => ({ item: it, rate: q * cycles })),
        target: targets[item] || 0,
        surplus: [],
      };
      for (const o of node.outputs) {
        if (o.item === item) {
          const s = o.rate - d;
          if (s > EPS) { node.surplus.push({ item, rate: s, byproduct: false }); surplus[item] = (surplus[item] || 0) + s; }
        } else if (o.rate > EPS) {
          node.surplus.push({ item: o.item, rate: o.rate, byproduct: true });
          surplus[o.item] = (surplus[o.item] || 0) + o.rate;
        }
      }
      nodes[item] = node;
      for (const inp of node.inputs) demand[inp.item] = (demand[inp.item] || 0) + inp.rate;
    }

    // Anything demanded that has no node is a raw input.
    for (const item of Object.keys(demand)) if (!nodes[item]) raw[item] = demand[item];

    // Edges: producer -> consumer for each input, raw sources included.
    const edges = [];
    for (const n of Object.values(nodes))
      for (const inp of n.inputs) edges.push({ from: inp.item, to: n.item, item: inp.item, rate: inp.rate, raw: !nodes[inp.item] });

    // Surplus that the plan also consumes elsewhere is not wasted; tell the user.
    const power = Object.values(nodes).reduce((s, n) => s + n.power, 0);
    const machines = {};
    for (const n of Object.values(nodes)) machines[n.recipe.machine] = (machines[n.recipe.machine] || 0) + n.count;
    return { nodes, raw, edges, surplus, power, machines, warnings, order: rev, mode };
  }

  /** Miners / extractors needed for a raw item at a given purity and tier. */
  function extraction(data, item, rate, opts) {
    const purity = data.purity[(opts && opts.purity) || 'normal'];
    const f = data.items[item] || {};
    if (item === 'Water') {
      const n = Math.ceil(rate / data.extractors['Water Extractor'].rate - 1e-9);
      return { label: 'Water Extractor', count: n, power: n * data.extractors['Water Extractor'].mw };
    }
    if (item === 'Crude Oil') {
      const per = 120 * purity;
      const n = Math.ceil(rate / per - 1e-9);
      return { label: 'Oil Extractor', count: n, power: n * data.extractors['Oil Extractor'].mw };
    }
    if (f.fluid || !/^(Iron Ore|Copper Ore|Limestone|Coal|Caterium Ore|Raw Quartz|Sulfur|Bauxite|Uranium|SAM)$/.test(item)) return null;
    const mk = (opts && opts.miner) || 'Miner Mk.2';
    const m = data.miners[mk];
    const perMiner = data.minerBase * m.mult * purity; // Mk.1 on a normal node mines 60/min
    const n = Math.ceil(rate / perMiner - 1e-9);
    return { label: mk, count: n, power: n * m.mw, perMiner };
  }

  /** Overflow storage planning for a surplus rate (items or m3 per minute). */
  function storage(data, item, rate, container) {
    const f = data.items[item] || { stack: 100 };
    if (f.fluid) {
      const cap = container === 'Industrial' ? data.storage['Industrial Fluid Buffer'].m3 : data.storage['Fluid Buffer'].m3;
      return { capacity: cap, unit: 'm³', minutesToFill: cap / rate, name: container === 'Industrial' ? 'Industrial Fluid Buffer' : 'Fluid Buffer' };
    }
    const slots = container === 'Industrial' ? data.storage['Industrial Storage'].slots : data.storage['Storage Container'].slots;
    const cap = slots * f.stack;
    return { capacity: cap, unit: 'items', minutesToFill: cap / rate, name: container === 'Industrial' ? 'Industrial Storage' : 'Storage Container', slots, stack: f.stack };
  }

  const api = { solve, candidates, defaultRecipe, extraction, storage, EXP };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Solver = api;
})(typeof window !== 'undefined' ? window : globalThis);
