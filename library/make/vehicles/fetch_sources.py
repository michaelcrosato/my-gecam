# fetch_sources.py : downloads exactly the models this pack uses (about 230 MB, no login) and writes downloads/manifest.json. Python 3 standard library only.
import json,os,urllib.request
from concurrent.futures import ThreadPoolExecutor
HERE=os.path.dirname(os.path.abspath(__file__)); R=os.environ['VEHICLE_WORK'].rstrip('/')+'/'; S=json.load(open(os.path.join(HERE,'sources.json'))); H={'User-Agent':'asset-fetch/1.0'}
def get(u): return urllib.request.urlopen(urllib.request.Request(u,headers=H),timeout=300).read()
def one(k):
    s=S[k]; d=R+'downloads/models/'+k; os.makedirs(d,exist_ok=True)
    if s['path']:
        f=d+'/src.glb'
        if not os.path.exists(f): open(f,'wb').write(get('https://huggingface.co/datasets/allenai/objaverse/resolve/main/'+s['path']))
    elif not os.path.exists(d+'/src.gltf'):
        g=json.loads(get('https://api.polyhaven.com/files/'+s['uid']))['gltf']['1k']['gltf']
        for p,u in [(a,b['url']) for a,b in g['include'].items()]+[('src.gltf',g['url'])]: os.makedirs(os.path.dirname(d+'/'+p),exist_ok=True); open(d+'/'+p,'wb').write(get(u))
    return k
with ThreadPoolExecutor(6) as ex: print(len(list(ex.map(one,S))),'sources ready')
m=R+'downloads/manifest.json'
if not os.path.exists(m): json.dump({k:dict(uid=v['uid'],name=v['name'],author=v['author'],licence=v['licence'],source=v['source']) for k,v in S.items()},open(m,'w'),indent=1)
