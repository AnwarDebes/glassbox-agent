# The whole recipe for the ranker, clauses only.   python final.py folds | folds=3,4,5 | all [l1 ...]
#   1  twelve machines of 1,000 clauses with different settings (T-gated feedback on pairs of the same page), their own votes thrown away
#   2  two lists: the machines' clauses + single facts, and every pair of facts that holds often (on one row in 2,400) + single facts; the votes of each list are
#      fitted on their own (softmax over the page, convex), twice with other random numbers, and averaged
#   3  the long list: both together, every vote halved
#   4  the short list: L1 on the votes of the long list, target 0.9 x what the long list says + 0.1 x the used control; survivors fitted again;
#      votes as whole numbers (x 100)
# folds: trains without and tests on the websites of folds 0, 1, 2;  all: trains on every website and writes <data>/ranker_long.json and ranker_<l1>.json for rankrun.js
# The data folder (prep.py) comes from the environment: RB=<folder> python final.py folds 3e-3
import json
from rb import *
MIX=[dict(cap=2,s=150.),dict(cap=3,s=40.,T=50),dict(cap=4,s=400.),dict(cap=6,s=150.,T=800),dict(cap=4,s=150.,keep=.3),dict(cap=4,s=150.,keep=.1),
     dict(cap=5,s=80.,keep=.5),dict(cap=3,s=150.),dict(cap=4,s=150.,keep=.2),dict(cap=8,s=300.,keep=.3),dict(cap=3,s=80.,keep=.15),dict(cap=4,s=150.,T=50)]
def soft(d,z):   # softmax over every page, up to a factor
    out=np.empty_like(z)
    for i,k in zip(d.a,d.m): q=z[i:i+k]; out[i:i+k]=np.exp(q-q.max())
    return out
def join(A,B):   # both lists as one, votes halved
    m={}
    for inc,lf,w in (A,B):
        for i,v in zip(inc,w): m.setdefault(i.tobytes(),[i,0.])[1]+=v/2
    v=list(m.values()); return np.array([x[0] for x in v]),np.ones(len(v),dtype=np.int32),np.array([x[1] for x in v],dtype=np.float32)
def fit(d,E,l1s,say=print):
    t=time.process_time(); M=[TM(**{**dict(C=1000,T=200,s=150.,cap=4,seed=1+j),**kw}).fit(d,E,3).clauses() for j,kw in enumerate(MIX)]; say(f'  machines {time.process_time()-t:.0f}s cpu')
    lists=[]
    for p in (pool(*M,singles()),pool(pairs(d,least=len(d.rows)//2400),singles())): on=support(d,p[0],p[1])[0]>0; p=[x[on] for x in p]; lists.append((p[0],p[1],np.mean([refit(d,*p,E,seed=s)[0] for s in (1,2)],0)))
    long=join(*lists); say(f'  lists {len(lists[0][2])} + {len(lists[1][2])} = {len(long[2])} clauses, {time.process_time()-t:.0f}s cpu'); T=soft(d,scores(d,*long)); short={}
    for l1 in l1s:
        w,_=refit(d,*long,E,epochs=6,l1=l1,l2=1e-4,soft=T,lam=.9); on=np.abs(w)>2e-3; inc=long[0][on]; w,_=refit(d,inc,long[1][on],w[on],E,epochs=6,l2=1e-4,drop=.1,soft=T,lam=.9); w=np.round(w*100); short[l1]=(inc[w!=0],long[1][on][w!=0],w[w!=0].astype(np.float32)); say(f'  short list, l1 {l1:g}: {len(short[l1][2])} clauses, {time.process_time()-t:.0f}s cpu')
    return {'machines':lists[0],'pairs':lists[1],'long':long,**{f'short {k:g}':v for k,v in short.items()}}
def write(path,p):   # facts are numbered from the rarest on; votes are whole numbers
    b=lambda i: np.flatnonzero(np.unpackbits(i.view(np.uint8),bitorder='little')); 
    p=[x[p[2]!=0] for x in p]; o=np.argsort(-np.abs(p[2]),kind='stable'); c=[{'p':[int(j) for j in b(p[0][q]) if j<B],'n':[int(j-B) for j in b(p[0][q]) if j>=B],'v':int(p[2][q])} for q in o]; Path(path).write_text(json.dumps({'facts':names,'clauses':c},ensure_ascii=False,separators=(',',':')),encoding='utf-8'); return len(c)
if __name__=='__main__':
    l1s=[float(x) for x in sys.argv[2:]] or [3e-3,1e-2]; flush=lambda s: print(s,flush=True)
    if sys.argv[1]=='all': d,E=sub(np.arange(len(a)),128,0); R=fit(d,E,l1s,flush); [print(k,write(DATA/f"ranker_{k.split()[-1]}.json",(v[0],v[1],v[2] if k.startswith('short') else np.round(v[2]*100))),'clauses') for k,v in R.items() if k.startswith('short') or k=='long']
    else:
        out={}; FO=[int(x) for x in sys.argv[1].split('=')[1].split(',')] if '=' in sys.argv[1] else [0,1,2]; tag='' if FO==[0,1,2] else '_f'+''.join(map(str,FO))
        for k in FO:
            d,E=sub(trainpages(k),128,0); D=devset(k); R=fit(d,E,l1s,flush)
            for n_,p in R.items(): r=ranks(scores(D,*p),D); out.setdefault(n_,[]).append((r,len(p[2]))); flush(f'fold {k} {n_:12s} {len(p[2]):6d} clauses {show(r)}'); np.savez(DATA/f'final_{n_.replace(" ","_")}_{k}.npz',inc=p[0],lf=p[1],w=p[2])
        for n_,v in out.items(): r=np.concatenate([x[0] for x in v]); np.save(DATA/f"r_final_{n_.replace(' ','_')}{tag}.npy",r); flush(f'all folds {n_:12s} {np.mean([x[1] for x in v]):.0f} clauses {show(r)}')
