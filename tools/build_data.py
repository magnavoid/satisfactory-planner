import json, os
S=os.path.dirname(os.path.abspath(__file__))+os.sep
R=S+'research/'
rec=json.load(open(S+'recipes_merged.json'))
# data fixes found by audit: duplicate (name, machine) rows and mis-flagged alternates
_seen=set(); _rec=[]
for r in rec:
    k=(r['name'],r['machine'])
    if k in _seen: continue
    _seen.add(k); _rec.append(r)
rec=_rec
for r in rec:
    if r['name'] in ('Residual Fuel','Residual Plastic','Residual Rubber','Polyester Fabric'): r['alt']=True
res=json.load(open(R+'resources.json'))
RAW=sorted({x['name'] for x in res['resources']}|{'Leaves','Wood','Mycelia','Flower Petals','Hog Remains','Spitter Remains','Hatcher Remains','Stinger Remains','Blue Power Slug','Yellow Power Slug','Purple Power Slug','Uranium Waste','Plutonium Waste'})
FLUID={'Water','Crude Oil','Heavy Oil Residue','Fuel','Liquid Biofuel','Turbofuel','Alumina Solution','Sulfuric Acid','Nitric Acid','Nitrogen Gas','Rocket Fuel','Ionized Fuel','Dark-Ion Fuel','Dissolved Silica','Excited Photonic Matter','Dark Matter Residue'}
# base power at 100% clock (MW). PA / QE / Converter vary by recipe: midpoint, flagged approximate.
MACH={'Smelter':4,'Foundry':16,'Constructor':4,'Assembler':15,'Manufacturer':55,'Refinery':30,'Blender':75,'Packager':10,'Converter':400,'Particle Accelerator':500,'Quantum Encoder':1000}
APPROX=['Converter','Particle Accelerator','Quantum Encoder']
STACK={'Iron Ore':100,'Copper Ore':100,'Limestone':100,'Coal':100,'Caterium Ore':100,'Raw Quartz':100,'Sulfur':100,'Bauxite':100,'Uranium':100,
'Iron Ingot':100,'Copper Ingot':100,'Caterium Ingot':100,'Steel Ingot':100,'Aluminum Ingot':100,'Iron Plate':200,'Iron Rod':200,'Screw':500,'Wire':500,'Cable':200,'Concrete':500,
'Copper Sheet':200,'Steel Beam':200,'Steel Pipe':200,'Quickwire':500,'Plastic':200,'Rubber':200,'Silica':500,'Quartz Crystal':200,'Reinforced Iron Plate':100,'Rotor':100,
'Modular Frame':50,'Encased Industrial Beam':100,'Stator':100,'Motor':50,'Circuit Board':200,'Computer':50,'Heavy Modular Frame':50,'Smart Plating':50,'Versatile Framework':50,
'Automated Wiring':50,'AI Limiter':100,'Crystal Oscillator':100,'High-Speed Connector':100,'Battery':200,'Alclad Aluminum Sheet':200,'Aluminum Casing':200,'Aluminum Scrap':500,
'Petroleum Coke':200,'Polymer Resin':200,'Compacted Coal':100,'Black Powder':200,'Nobelisk':50,'Fabric':100,'Biomass':200,'Solid Biofuel':200,'Empty Canister':100,'Packaged Water':100,'Packaged Fuel':100,'Packaged Oil':100}
STACKNOTE='Stack sizes are best-effort; items not listed default to 100.'
items={}
def item(n):
    if n not in items:
        items[n]={'raw':n in RAW,'fluid':n in FLUID or n.endswith(' Solution'),'stack':STACK.get(n,100),'sink':res['sink_points'].get(n)}
    return items[n]
out=[]
for i,r in enumerate(rec):
    if not r['inputs'] and not r['outputs']: continue
    for x in r['inputs']+r['outputs']: item(x['item'])
    out.append({'id':i,'name':r['name'],'machine':r['machine'],'alt':bool(r['alt']),'in':[[x['item'],x['qty']] for x in r['inputs']],'out':[[x['item'],x['qty']] for x in r['outputs']],'t':r['time_sec'],'unlock':r.get('unlock','')})
for k,v in res['sink_points'].items():
    k={'Screws':'Screw'}.get(k,k); item(k)['sink']=v
miners={'Miner Mk.1':{'mw':5,'mult':1},'Miner Mk.2':{'mw':15,'mult':2},'Miner Mk.3':{'mw':45,'mult':4}}
extract={'Water Extractor':{'mw':20,'rate':120},'Oil Extractor':{'mw':40,'rate':{'impure':60,'normal':120,'pure':240}}}
data={'items':items,'recipes':out,'machines':{k:{'mw':v,'approx':k in APPROX} for k,v in MACH.items()},
 'miners':miners,'extractors':extract,'purity':{'impure':0.5,'normal':1,'pure':2},'minerBase':60,
 'belts':[{'name':b['name'].replace('Conveyor Belt ',''),'rate':b['items_per_min']} for b in res['belts']],
 'pipes':[{'name':p['name'].replace('Pipeline ',''),'rate':p['m3_per_min']} for p in res['pipes']],
 'storage':{'Storage Container':{'slots':24},'Industrial Storage':{'slots':48},'Fluid Buffer':{'m3':400},'Industrial Fluid Buffer':{'m3':2400}},
 'tiers':json.load(open(R+'tiers.json')),'mam':json.load(open(R+'mam.json')),'space':json.load(open(R+'space_elevator.json')),
 'generators':json.load(open(R+'power.json'))['generators']}
json.dump(data,open(S+'../data.json','w'),separators=(',',':'))
print(len(out),'recipes',len(items),'items',len(RAW),'raw')
