# The list of clauses that is grown by gradient, one condition at a time.   RB=<data> python grown.py folds | folds=3,4,7 | all [rounds=1600]
# folds: prints the quality after 100, 400, 800 ... clauses on held-out websites;  all: every website -> <data>/ranker_grown.json for rankrun.js (votes 100 x logit)
from rb import *
from final import write
R=int(sys.argv[2]) if len(sys.argv)>2 else 1600
if sys.argv[1]=='all':
    d,E=sub(np.arange(len(a)),128,0); inc,lf,w,_=grow(d,E,R); u,i=np.unique(inc,axis=0,return_inverse=True); v=np.round(np.bincount(i.ravel(),w)*100).astype(np.float32); print(len(E),'examples',write(DATA/'ranker_grown.json',(u,np.ones(len(u),dtype=np.int32),v)),'clauses')
else:
    al={}; FO=[int(x) for x in sys.argv[1].split('=')[1].split(',')] if '=' in sys.argv[1] else [0,1,2]
    for k in FO:
        d,E=sub(trainpages(k),128,0); t=time.process_time(); inc,lf,w,loss=grow(d,E,R); t=time.process_time()-t; D=devset(k); np.savez(DATA/f'final_grown_{k}.npz',inc=inc,lf=lf,w=w)
        for s in [x for x in (100,400,800,1600,3200) if x<=len(w)]: z=scores(D,inc[:s],lf[:s],w[:s]); r=ranks(z,D); al.setdefault(s,[]).append(r); print('fold',k,s,'clauses',show(r),f'needed {needed(z,D).mean():.3f} loss {loss[s-1]:.3f} | {t:.0f}s cpu for {R}',flush=True)
    for s,l in al.items(): print('all folds',s,'clauses',show(np.concatenate(l)),flush=True)
