import json, os, collections
HERE = os.path.dirname(os.path.abspath(__file__))
R = os.path.join(HERE, 'research') + os.sep
files = ['smelting','constructor','assembler_a','assembler_b','manufacturer','fluids','endgame']
NM={'Screws':'Screw','Cast Screws':'Cast Screw','Steel Screws':'Steel Screw'}
def norm(r):
    r['name']=NM.get(r['name'],r['name'])
    for l in ('inputs','outputs'):
        for x in r[l]: x['item']=NM.get(x['item'],x['item']) if x['item']=='Screws' else x['item']
recipes, seen, dups = [], {}, []
for f in files:
    p = R + f + '.json'
    if not os.path.exists(p):
        print('MISSING', f); continue
    for r in json.load(open(p)):
        key = (r['name'], r['machine'])
        if key in seen:
            dups.append(key); continue
        seen[key] = 1
        r['src'] = f
        norm(r)
        recipes.append(r)
# fill from master alternates list: anything not already present by name
have = {r['name'] for r in recipes}
added = []
for r in json.load(open(R + 'alternates_all.json')):
    if r['name'] not in have:
        norm(r); r['alt'] = True; r['src'] = 'alternates_all'; r.setdefault('unlock', '')
        recipes.append(r); added.append(r['name'])
print('recipes', len(recipes), 'dups', len(dups), 'added from master', len(added))
print('added:', added)
produced = {o['item'] for r in recipes for o in r['outputs']}
raw = {x['name'] for x in json.load(open(R + 'resources.json'))['resources']}
missing = collections.Counter(i['item'] for r in recipes for i in r['inputs'] if i['item'] not in produced and i['item'] not in raw)
print('inputs never produced/raw:', dict(missing))
bad = [r['name'] for r in recipes if not r.get('time_sec') or not r['inputs'] or not r['outputs']]
print('malformed:', bad)
json.dump(recipes, open(os.path.join(HERE, 'recipes_merged.json'), 'w'))
