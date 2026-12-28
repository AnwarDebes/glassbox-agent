# packs the ranker's rows once for rb.py: python prep.py <folder with <name>.json and <name>.bin> <new folder> [name=rank] [src=m2w+test_task+...] [bin=<file> when it lies elsewhere]
# writes <new folder>/pages.npz (pages, examples, folds) and facts.npy (n x 4 or n x 8 64-bit words, facts numbered from the rarest to the most frequent; up to 512 facts)
# Pages may carry `src` (where they come from; without it: m2w). Folds are made of the websites of m2w; a page of another source is never trained on when its company or its task is in the fold that is tested.
import json, numpy as np, sys, re
from pathlib import Path
IN,OUT=Path(sys.argv[1]),Path(sys.argv[2]); opt=dict(x.split('=') for x in sys.argv[3:]); name=opt.get('name','rank'); OUT.mkdir(parents=True,exist_ok=True)
j=json.loads((IN/f'{name}.json').read_text(encoding='utf-8')); raw=np.memmap(opt.get('bin',IN/f'{name}.bin'),dtype=np.uint8,mode='r'); n=j['rows']; F=len(j['facts']); FW=4 if F<=256 else 8; assert F<=512
off=np.array(raw[:4*(n+1)]).view(np.uint32).astype(np.int64); flat=raw[4*(n+1):]
GEN={'new','www','sports','info','com','org','us','store','fm','gov','last','net','co','uk'}
def company(p):
    if p.get('sub') and p.get('src')=='wc': return p['sub']
    w=[x for x in p['site'].lower().split('.') if x not in GEN]; return w[-1] if w else p['site']
def fold(site): return (sum((i+1)*ord(c) for i,c in enumerate(site))*2654435761%2**32)%10
src=set(opt['src'].split('+')) if 'src' in opt else None; P=[p for p in j['pages'] if p['n'] and (src is None or p.get('src','m2w') in src) and p.get('foreign',0)<=.3]
home=[p.get('src','m2w')=='m2w' for p in P]; f=np.array([fold(p['site']) if h else 99 for p,h in zip(P,home)]); co={}; task={}
for p,h,k in zip(P,home,f):
    if h: co.setdefault(company(p),set()).add(int(k)); task.setdefault(p.get('id'),set()).add(int(k))
out=np.array([1<<int(k) if h else sum(1<<x for x in (co.get(company(p),set())|(task.get(p.get('id'),set()) if p.get('id') else set()))) for p,h,k in zip(P,home,f)],dtype=np.int32)
a=np.array([p['a'] for p in P]); m=np.array([p['n'] for p in P]); keep=np.zeros(n,bool)
for x,y in zip(a,m): keep[x:x+y]=True
new=np.cumsum(keep)-1; cnt=np.zeros(F,dtype=np.int64); B=200000
fl=lambda i,e: np.array(flat[2*off[i]:2*off[e]]).view(np.uint16)
for i in range(0,n,B): e=min(n,i+B); cnt+=np.bincount(fl(i,e)[np.repeat(keep[i:e],np.diff(off[i:e+1]))],minlength=F)
inv=np.empty(F,dtype=np.int64); inv[np.argsort(cnt,kind='stable')]=np.arange(F); w=np.lib.format.open_memmap(OUT/'facts.npy',mode='w+',dtype=np.uint64,shape=(int(keep.sum()),FW))
for i in range(0,n,B):
    e=min(n,i+B); r=np.repeat(np.arange(e-i),np.diff(off[i:e+1])); q=inv[fl(i,e)]; z=np.zeros((e-i,FW*8),dtype=np.uint8); np.bitwise_or.at(z,(r,q>>3),(1<<(q&7)).astype(np.uint8)); k=keep[i:e]
    if k.any(): w[new[i:e][k]]=z[k].view(np.uint64)
w.flush(); a=new[a]; N=len(w); ex=[]; skip=np.zeros(N,dtype=np.uint8); used=np.zeros(N,dtype=np.uint8); later=np.zeros(N,dtype=np.uint8)
for i,(p,x) in enumerate(zip(P,a)):
    for y in p['y']: ex.append((i,y)); used[x+y]=1; skip[x+y]=1
    for y in p.get('same') or []: skip[x+y]=1
    for y in p.get('later') or []: later[x+y]=1
np.savez(OUT/'pages.npz',a=a,m=m,fold=f,out=out,ex=np.array(ex),skip=skip,used=used,later=later,cnt=cnt,facts=np.array(j['facts']),site=np.array([p['site'] for p in P]))
print(len(P),'pages',N,'controls',F,'facts',f'{cnt.sum()/N:.1f} per control;',len(ex),'used controls;',len({company(p) for p in P}),'companies;','training pages for folds 0, 1, 2:',[int(((out>>k&1)==0).sum()) for k in range(3)],'test pages',[int((f==k).sum()) for k in range(3)])
