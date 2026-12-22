// Generates presets.json. Notes quote numbers computed by the solver, never typed by hand.
const fs = require('fs');
const P = require('path').join(__dirname, '..') + '/';
const D = JSON.parse(fs.readFileSync(P + 'data.json'));
const S = require(P + 'solver.js');
const byName = n => D.recipes.find(r => r.name === n);
const toChoice = rec => { const c = {}; for (const [item, name] of Object.entries(rec || {})) { const r = byName(name); if (!r) throw new Error('missing recipe ' + name); c[item] = r.id; } return c; };
const run = p => S.solve(D, { targets: p.targets.map(([item, rate]) => ({ item, rate })), choice: toChoice(p.recipes), mode: p.mode || 'whole' });
const f = (n, d = 0) => (Math.round(n * 10 ** d) / 10 ** d).toLocaleString('en-US', { maximumFractionDigits: d });
const ore = r => (r.raw['Iron Ore'] || 0);

// {key} placeholders are filled from a run of the preset; `vs` names a baseline preset for comparisons.
const defs = [
  // ---------------- early game ----------------
  { id: 'iron-basics', group: 'Early game', name: 'Iron plates and rods', targets: [['Iron Plate', 40], ['Iron Rod', 30]], mode: 'whole',
    note: 'One ingot supply feeds a Constructor row each for plates and rods. The plan needs {ore} ore/min, which one Mk.1 miner on a pure node (120/min) covers.' },
  { id: 'rip-rotor-overflow', group: 'Early game', name: 'Reinforced plates and rotors with overflow', targets: [['Reinforced Iron Plate', 10], ['Rotor', 3]], mode: 'whole',
    note: 'Whole machines overbuild the rotor, screw and rod lines, and the surplus goes to overflow storage: {spill}. Switch to Underclock to see it disappear.' },
  { id: 'modular-frame', group: 'Early game', name: 'Modular frames', targets: [['Modular Frame', 6]], mode: 'whole',
    note: 'Modular Frames go into most mid-game parts. 3 Reinforced Iron Plate and 12 Iron Rod make 2 frames, so 6 frames/min takes {ore} ore/min.' },
  { id: 'copper-basics', group: 'Early game', name: 'Wire, cable and copper sheet', targets: [['Wire', 120], ['Cable', 30], ['Copper Sheet', 30]], mode: 'whole',
    note: 'Copper ore goes into one ingot line that splits three ways. Cable is made from wire, so the Wire machines serve both the wire target and the cable line.' },
  { id: 'concrete-steel', group: 'Early game', name: 'Steel beams and pipes', targets: [['Steel Beam', 30], ['Steel Pipe', 30]], mode: 'whole',
    note: 'Both parts come from one Steel Ingot line, which needs iron ore and coal: {steel} ingots/min feed the beam and pipe Constructors.' },
  // ---------------- mid game ----------------
  { id: 'encased-beam', group: 'Mid game', name: 'Encased industrial beams', targets: [['Encased Industrial Beam', 12]], mode: 'whole',
    note: 'An Assembler combines Steel Beam and Concrete. Raw inputs: {raws}.' },
  { id: 'computers', group: 'Mid game', name: 'Computers', targets: [['Computer', 5]], mode: 'exact',
    note: 'Circuit boards, cable and plastic, with no iron at all: crude oil and copper ore are the only raw inputs. Plastic makes Heavy Oil Residue as a byproduct, and it lands in overflow.' },
  { id: 'plastic-rubber', group: 'Mid game', name: 'Plastic and rubber from oil', targets: [['Plastic', 60], ['Rubber', 60]], mode: 'whole',
    note: 'Both recipes also make Heavy Oil Residue, which the plan shows as a byproduct stream. It can go to fuel production or storage. Crude oil needed: {oil} m³/min.' },
  { id: 'heavy-modular-frame', group: 'Mid game', name: 'Heavy modular frames', targets: [['Heavy Modular Frame', 4]], mode: 'exact',
    note: 'Each frame takes 5 Modular Frames, 20 steel pipes, 5 encased beams and 120 screws in a Manufacturer. The machine count is large, so check it before picking a build site.' },
  // ---------------- late game ----------------
  { id: 'aluminum', group: 'Late game', name: 'Aluminum casings and sheets', targets: [['Alclad Aluminum Sheet', 60], ['Aluminum Casing', 60]], mode: 'exact',
    note: 'Bauxite becomes alumina solution, then scrap, then ingots, with water running through the plan. Surplus: {spill}.' },
  { id: 'batteries', group: 'Late game', name: 'Batteries', targets: [['Battery', 20]], mode: 'exact',
    note: 'A Blender recipe that takes sulfuric acid, alumina solution and aluminum casing, so it needs a fluid network as well as belts.' },
  { id: 'turbo-motor', group: 'Late game', name: 'Turbo motors', targets: [['Turbo Motor', 2]], mode: 'exact',
    note: 'Each Turbo Motor takes 4 Cooling Systems, 2 Radio Control Units, 4 Motors and 24 Rubber. The chain reaches {rawn} raw resources, so check the machine count before you build.' },
  { id: 'supercomputer', group: 'Late game', name: 'Supercomputers', targets: [['Supercomputer', 2]], mode: 'exact',
    note: 'Each Supercomputer takes 4 Computers, 2 AI Limiters, 3 High-Speed Connectors and 28 Plastic in a Manufacturer.' },
  { id: 'nuclear-pasta', group: 'Late game', name: 'Nuclear pasta', targets: [['Nuclear Pasta', 2]], mode: 'exact',
    note: 'Each Nuclear Pasta takes 200 Copper Powder and 1 Pressure Conversion Cube in a Particle Accelerator. The plan draws about {mw} MW, and the accelerator power figure is an estimate.' },
  { id: 'space-elevator-2', group: 'Late game', name: 'Space Elevator phase 2 in one hour', targets: [['Smart Plating', 16.67], ['Versatile Framework', 16.67], ['Automated Wiring', 1.67]], mode: 'exact',
    note: 'Phase 2 needs 1,000 Smart Plating, 1,000 Versatile Framework and 100 Automated Wiring. These rates deliver it in 60 minutes of steady production.' },
  // ---------------- alternate recipe showcases ----------------
  { id: 'rip-standard', group: 'Alternate recipes', name: 'Reinforced plates, standard recipes', targets: [['Reinforced Iron Plate', 10]], mode: 'exact', recipes: {},
    note: 'The baseline for the next two plans: {ore} iron ore/min for 10 plates/min with no alternates, underclocked so nothing is wasted.' },
  { id: 'rip-bolted', group: 'Alternate recipes', name: 'Reinforced plates with Bolted Iron Plate', targets: [['Reinforced Iron Plate', 10]], mode: 'exact', recipes: { 'Reinforced Iron Plate': 'Bolted Iron Plate' }, vs: 'rip-standard',
    note: 'Bolted Iron Plate makes 3 plates per cycle (15/min per assembler against 5), so it needs fewer assemblers, but it costs more screws: {ore} ore/min against {vsore} for the standard recipe ({delta}). The saving is in machines, and ore use goes up.' },
  { id: 'rip-pure', group: 'Alternate recipes', name: 'Reinforced plates, ore-efficient chain', targets: [['Reinforced Iron Plate', 10]], mode: 'exact', recipes: { 'Reinforced Iron Plate': 'Bolted Iron Plate', 'Iron Ingot': 'Pure Iron Ingot', 'Screw': 'Cast Screw' }, vs: 'rip-standard',
    note: 'Combined with Bolted Iron Plate, Pure Iron Ingot (adds water) and Cast Screw (skips the rod stage) bring the plan to {ore} ore/min against {vsore} ({delta}). The cost is a refinery and a water supply.' },
  { id: 'rotor-steel', group: 'Alternate recipes', name: 'Rotors without screws', targets: [['Rotor', 8]], mode: 'exact', recipes: { 'Rotor': 'Steel Rotor' }, vs: 'rotor-standard',
    note: 'Steel Rotor uses steel pipe and wire in place of rods and screws. It needs {ore} iron ore/min against {vsore} for standard rotors, plus coal for the steel.' },
  { id: 'rotor-standard', group: 'Alternate recipes', name: 'Rotors, standard recipe', targets: [['Rotor', 8]], mode: 'exact',
    note: 'Baseline for the Steel Rotor plan: {ore} iron ore/min for 8 rotors/min, and a lot of screws.' },
  { id: 'steel-solid', group: 'Alternate recipes', name: 'Steel ingots, Solid Steel recipe', targets: [['Steel Ingot', 60]], mode: 'exact', recipes: { 'Steel Ingot': 'Solid Steel Ingot' }, vs: 'steel-standard',
    note: 'Solid Steel Ingot melts iron ingots with coal. It uses {ore} ore/min and {coal} coal/min for 60 steel against {vsore} ore and {vscoal} coal for the standard recipe.' },
  { id: 'steel-standard', group: 'Alternate recipes', name: 'Steel ingots, standard recipe', targets: [['Steel Ingot', 60]], mode: 'exact',
    note: 'Baseline for the Solid Steel plan: {ore} ore/min and {coal} coal/min for 60 steel ingots/min.' },
  { id: 'wire-fused', group: 'Alternate recipes', name: 'Wire from Fused Wire', targets: [['Wire', 150]], mode: 'exact', recipes: { 'Wire': 'Fused Wire' }, vs: 'wire-standard',
    note: 'Fused Wire adds caterium ingots to cut copper use: {cu} copper ore/min against {vscu} for the standard recipe. It only pays off with caterium nearby.' },
  { id: 'wire-standard', group: 'Alternate recipes', name: 'Wire, standard recipe', targets: [['Wire', 150]], mode: 'exact',
    note: 'Baseline for the Fused Wire plan: {cu} copper ore/min for 150 wire/min.' },
];

const meta = {};
const out = defs.map(d => {
  const r = run(d); meta[d.id] = { ore: ore(r), cu: r.raw['Copper Ore'] || 0, coal: r.raw['Coal'] || 0, r };
  return d;
});
for (const d of out) {
  const m = meta[d.id], r = m.r, v = d.vs ? meta[d.vs] : null;
  const raws = Object.entries(r.raw).filter(([k]) => !D.items[k].fluid).map(([k, x]) => `${f(x)} ${k}`).join(', ');
  const spill = Object.entries(r.surplus).map(([k, x]) => `${f(x, 1)} ${k}/min`).join(', ') || 'nothing';
  const steel = r.nodes['Steel Ingot'] ? f(r.nodes['Steel Ingot'].outputs[0].rate) : '0';
  const miners = Math.ceil(m.ore / 120);
  const vars = { rawn: Object.keys(r.raw).length, ore: f(m.ore), cu: f(m.cu), coal: f(m.coal), miners, spill, raws, steel, oil: f(r.raw['Crude Oil'] || 0), mw: f(r.power), vsore: v ? f(v.ore) : '', vscu: v ? f(v.cu) : '', vscoal: v ? f(v.coal) : '' };
  if (v) { const key = d.id.startsWith('wire') ? 'cu' : 'ore'; const dl = 1 - m[key] / v[key]; vars.delta = (dl >= 0 ? f(dl * 100) + '% less' : f(-dl * 100) + '% more'); }
  d.note = d.note.replace(/\{(\w+)\}/g, (_, k) => { if (!(k in vars)) throw new Error('bad placeholder ' + k + ' in ' + d.id); return vars[k]; });
  d._diag = `${d.id.padEnd(22)} machines ${String(Object.values(r.machines).reduce((a, b) => a + b, 0)).padStart(3)}  MW ${f(r.power).padStart(6)}  warn ${r.warnings.length}  spill ${Object.keys(r.surplus).length}  raw ${Object.keys(r.raw).join('/')}`;
}
out.forEach(d => { console.log(d._diag); console.log('   ' + d.note); });
fs.writeFileSync(P + 'presets.json', JSON.stringify(out.map(({ _diag, vs, ...d }) => d), null, 1));
console.log('\nwrote', out.length, 'presets');
