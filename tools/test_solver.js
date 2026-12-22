const fs=require('fs');
const data=JSON.parse(fs.readFileSync(__dirname+'/../data.json'));
const S=require(__dirname+'/../solver.js');
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) process.exitCode=1;};
const near=(a,b)=>Math.abs(a-b)<1e-6;
// 1) 10 RIP/min standard: 2 assemblers (5/min each), 60 plates, 120 screws consumed
let r=S.solve(data,{targets:[{item:'Reinforced Iron Plate',rate:10}],mode:'whole'});
ok(r.nodes['Reinforced Iron Plate'].count===2,'RIP: 2 assemblers');
ok(near(r.nodes['Screw'].demand,120),'RIP: 120 screws/min demanded');
ok(near(r.nodes['Iron Plate'].demand,60),'RIP: 60 plates/min demanded');
// screws: 4 per 6s = 40/min per constructor -> 3 constructors => 120/min exactly, no surplus
ok(r.nodes['Screw'].count===3 && !(r.surplus['Screw']>1e-6),'Screws: 3 constructors, no surplus');
// 2) rotors + RIP combined, whole machines -> surplus appears
r=S.solve(data,{targets:[{item:'Reinforced Iron Plate',rate:5},{item:'Rotor',rate:4}],mode:'whole'});
console.log('surplus (whole):',JSON.stringify(r.surplus),'raw:',JSON.stringify(r.raw),'MW',r.power.toFixed(1));
let e=S.solve(data,{targets:[{item:'Reinforced Iron Plate',rate:5},{item:'Rotor',rate:4}],mode:'exact'});
console.log('surplus (exact):',JSON.stringify(e.surplus),'MW',e.power.toFixed(1));
ok(r.power>=e.power,'whole-machine power >= underclocked power');
// 3) iron ore conservation: ore -> ingot 1:1 smelter
ok(near(r.raw['Iron Ore'], r.nodes['Iron Ingot'].inputs[0].rate),'ore demand equals smelter intake');
// 4) alt recipe swap: Pure Iron Ingot changes ore need
const pure=data.recipes.find(x=>x.name==='Pure Iron Ingot');
const a=S.solve(data,{targets:[{item:'Iron Ingot',rate:120}],mode:'exact'});
const b=S.solve(data,{targets:[{item:'Iron Ingot',rate:120}],mode:'exact',choice:{'Iron Ingot':pure.id}});
console.log('ore std',a.raw['Iron Ore'],'ore pure',b.raw['Iron Ore'],'water',b.raw['Water']);
ok(b.raw['Iron Ore']<a.raw['Iron Ore'],'Pure Iron Ingot uses less ore');
// 5) cycle safety
const rr=data.recipes.find(x=>x.name==='Recycled Rubber'), rp=data.recipes.find(x=>x.name==='Recycled Plastic');
if(rr&&rp){const c=S.solve(data,{targets:[{item:'Plastic',rate:60}],choice:{Plastic:rp.id,Rubber:rr.id}});ok(true,'cycle solve terminates, warnings: '+c.warnings.length)}
// 6) every craftable item solves without throwing
let bad=[];for(const it of Object.keys(data.items)){if(data.items[it].raw)continue;try{const x=S.solve(data,{targets:[{item:it,rate:10}]});if(!isFinite(x.power))bad.push(it)}catch(er){bad.push(it+':'+er.message)}}
ok(bad.length===0,'all items solve ('+bad.join(',')+')');
// 7) miners
const m=S.extraction(data,'Iron Ore',480,{miner:'Miner Mk.2',purity:'normal'});
ok(m.count===4,'480 ore/min normal on Mk.2 = 4 miners');
const st=S.storage(data,'Screw',60,'Storage Container');
ok(st.capacity===12000&&near(st.minutesToFill,200),'screw container: 12,000 items, 200 min at 60/min');
