# driver of rankbits.c: data, training on at most 128 controls of every page, fitting of the votes, and the folds with whole pages
# The folder with the data (prep.py) and the compiled code (train_rank.py) is taken from the environment: RB=<folder> python final.py folds 3e-3
import ctypes as ct, numpy as np, time, sys, os
from pathlib import Path
HERE=Path(__file__).resolve().parent; DATA=Path(os.environ.get('RB',HERE/'data'))
Z=np.load(DATA/'pages.npz'); facts=Z['facts']; F=len(facts); order=np.argsort(Z['cnt'],kind='stable'); names=[str(facts[i]) for i in order]   # rarest fact first
bits=np.load(DATA/'facts.npy',mmap_mode='r'); FW=bits.shape[1]; B=64*FW   # literal j < B: fact j, B + j: not fact j
a=Z['a'].astype(np.int64); m=Z['m'].astype(np.int32); fold=Z['fold']; ex=Z['ex'].astype(np.int32); skip=Z['skip'].astype(np.uint8); used=Z['used']; later=Z['later']; n=len(bits)
trainpages=lambda k: np.flatnonzero((Z_out>>k&1)==0)   # pages that may be trained on when fold k is tested
Z_out=Z['out']
P=lambda x: x.ctypes.data_as(ct.c_void_p) if x is not None else None; L={}
for k in (2,8): L[k]=ct.CDLL(str(DATA/f"rb{k}_{FW}.{'dll' if os.name=='nt' else 'so'}")); L[k].rb_data.restype=ct.c_void_p; L[k].rb_refit.restype=ct.c_double; L[k].rb_grow.restype=ct.c_int
def aligned(shape,dtype,fill=0):
    k=int(np.prod(shape))*np.dtype(dtype).itemsize; raw=np.empty(k+64,dtype=np.uint8); o=(-raw.ctypes.data)%64; x=raw[o:o+k].view(dtype).reshape(shape); x[...]=fill; return x
class Pages:
    def __init__(s,bits,skip,a,m,nw): s.nw=nw; s.a=np.ascontiguousarray(a,dtype=np.int64); s.m=np.ascontiguousarray(m,dtype=np.int32); s.n=len(bits); s.h=ct.c_void_p(L[nw].rb_data(P(np.ascontiguousarray(bits)),P(np.ascontiguousarray(skip)),P(s.a),P(s.m),len(a),ct.c_int64(len(bits)),F))
    def __del__(s): L[s.nw].rb_free(s.h)
def sub(pages,most=128,seed=0,top=3):   # every page with its used controls and others drawn at random, at most `most` rows; examples in the new numbering
    rng=np.random.default_rng(seed); rows,na,nm,E=[],[],[],[]; at=0; by={}
    for i,y in ex: by.setdefault(int(i),[]).append(int(y))
    for q,i in enumerate(pages):
        ys=np.array(by[int(i)][:top]); o=np.flatnonzero(skip[a[i]:a[i]+m[i]]==0); k=most-len(ys); o=rng.choice(o,k,replace=False) if len(o)>k else o; r=np.r_[ys,o]; rows.append(r+a[i]); na.append(at); nm.append(len(r)); at+=len(r); E+=[(q,j) for j in range(len(ys))] if len(o) else []
    r=np.concatenate(rows); d=Pages(bits[r],skip[r],na,nm,2); d.rows=r; return d,np.array(E,dtype=np.int32)
class TM:
    def __init__(s_,C=500,T=200,tau=20.,s=15.,cap=14,neg=1,lf=1,wmin=1,mode=0,tries=8,gain=1.,keep=1.,seed=1):
        s_.__dict__.update(C=C,T=T,tau=tau,s=s,cap=cap,neg=neg,lf=lf,wmin=wmin,mode=mode,tries=tries,gain=gain,keep=keep,seed=seed); s_.state=aligned((C,2*B),np.uint8,127); s_.w=np.ones(C,dtype=np.int32); s_.e=0
    def fit(s_,d,E,epochs,base=None):
        log=np.zeros(2*epochs); L[d.nw].rb_fit(d.h,P(s_.state),P(s_.w),s_.C,P(E),len(E),s_.T,ct.c_double(s_.tau),ct.c_double(s_.s),s_.cap,s_.neg,s_.lf,s_.wmin,s_.mode,s_.tries,ct.c_double(s_.gain),ct.c_double(s_.keep),P(base),epochs,ct.c_uint64(s_.seed*1000+s_.e),P(log)); s_.e+=epochs; s_.log=log.reshape(-1,2); return s_
    def clauses(s_):
        inc=np.zeros((s_.C,2*FW),dtype=np.uint64); L[8].rb_masks(P(s_.state),s_.C,P(inc)); live=inc.any(1); return inc[live], np.full(live.sum(),s_.lf,dtype=np.int32), (s_.w*np.where(np.arange(s_.C)%2==0,1,-1))[live].astype(np.float32)
def scores(d,inc,lfs,w,pages=None):
    out=np.zeros(d.n,dtype=np.float32); pg=np.arange(len(d.a),dtype=np.int32) if pages is None else np.ascontiguousarray(pages,dtype=np.int32); inc=np.ascontiguousarray(inc); w=np.ascontiguousarray(w,dtype=np.float32); lfs=np.ascontiguousarray(lfs,dtype=np.int32); L[d.nw].rb_scores(d.h,P(inc),P(lfs),P(w),len(w),P(pg),len(pg),P(out)); return out
def refit(d,inc,lfs,w,E,epochs=8,batch=24,lr=.02,l2=1e-3,l1=0.,drop=.3,seed=1,soft=None,lam=0.,eps=1e-6):
    w=np.array(w,dtype=np.float32); inc=np.ascontiguousarray(inc); lfs=np.ascontiguousarray(lfs,dtype=np.int32); L[d.nw].rb_eps(ct.c_double(eps)); q=L[d.nw].rb_refit(d.h,P(inc),P(lfs),P(w),len(w),P(E),len(E),epochs,batch,ct.c_double(lr),ct.c_double(l2),ct.c_double(l1),ct.c_double(drop),ct.c_uint64(seed),P(soft),ct.c_double(lam)); return w,q
def support(d,inc,lfs):   # rows and pages on which each clause holds
    inc=np.ascontiguousarray(inc); lfs=np.ascontiguousarray(lfs,dtype=np.int32); r=np.zeros(len(inc),dtype=np.int64); p=np.zeros(len(inc),dtype=np.int64); L[d.nw].rb_support(d.h,P(inc),P(lfs),len(inc),P(r),P(p)); return r,p
def pairs(d,least=300,most=.97):   # every two facts that hold together on at least `least` rows of d, unless the pair is nearly the same as one of the two
    G=np.zeros((F,F))
    for r in np.array_split(d.rows,max(1,len(d.rows)//100000)): x=np.unpackbits(np.ascontiguousarray(bits[r]).view(np.uint8).reshape(-1,8*FW),axis=1,bitorder='little')[:,:F].astype(np.float32); G+=x.T@x
    c=np.diag(G); i,j=np.triu_indices(F,1); g=G[i,j]; ok=(g>=least)&(g<most*np.minimum(c[i],c[j])); i,j=i[ok],j[ok]
    inc=np.zeros((len(i),2*FW),dtype=np.uint64); r=np.arange(len(i)); inc[r,i//64]|=np.uint64(1)<<(i%64).astype(np.uint64); inc[r,j//64]|=np.uint64(1)<<(j%64).astype(np.uint64); return inc,np.ones(len(i),dtype=np.int32),np.zeros(len(i),dtype=np.float32)
def grow(d,E,rounds=1600,most=5,nu=.1,lam=5.,minh=3.,sub=.6,hmin=1e-4,seed=1,z0=None):   # clauses found one after the other with the gradient of the softmax over the page (d with nw=2); votes in logits
    cp=np.zeros(rounds+1,dtype=np.int32); ci=np.zeros(rounds*most,dtype=np.int32); w=np.zeros(rounds); loss=np.zeros(rounds); q=ct.c_double
    k=L[2].rb_grow(d.h,P(E),len(E),rounds,most,q(nu),q(lam),q(minh),q(sub),q(hmin),ct.c_uint64(seed),P(z0),P(cp),P(ci),P(w),P(loss)); inc=np.zeros((k,2*FW),dtype=np.uint64); j=ci[:cp[k]]
    np.bitwise_or.at(inc,(np.repeat(np.arange(k),np.diff(cp[:k+1])),j>>6),np.uint64(1)<<(j&63).astype(np.uint64)); return inc,np.ones(k,dtype=np.int32),w[:k].astype(np.float32),loss
def singles():   # every fact alone as a clause
    inc=np.zeros((F,2*FW),dtype=np.uint64); inc[np.arange(F),np.arange(F)//64]=np.uint64(1)<<(np.arange(F)%64).astype(np.uint64); return inc,np.ones(F,dtype=np.int32),np.zeros(F,dtype=np.float32)
def pool(*M):   # clauses of several machines together, each once, weights 0
    inc=np.concatenate([x[0] for x in M]); lf=np.concatenate([x[1] for x in M]); _,i=np.unique(np.concatenate([inc,lf[:,None].astype(np.uint64)],1),axis=0,return_index=True); return inc[i],lf[i],np.zeros(len(i),dtype=np.float32)
_dev={}
def devset(k):   # whole pages of the sites of fold k
    if k not in _dev: pg=np.flatnonzero(fold==k); r=np.concatenate([np.arange(a[i],a[i]+m[i]) for i in pg]); na=np.cumsum(np.r_[0,m[pg][:-1]]); d=Pages(bits[r],skip[r],na,m[pg],8); d.used=used[r]; d.good=(used|skip|later)[r]; _dev[k]=d
    return _dev[k]
def ranks(sc,d):
    out=np.empty(len(d.a))
    for q,(i,k) in enumerate(zip(d.a,d.m)): s=sc[i:i+k]; b=s[d.used[i:i+k]==1].max(); out[q]=(s>b).sum()+((s==b).sum()-1)/2
    return out
def needed(sc,d): return np.array([d.good[i+int(np.argmax(sc[i:i+k]))] for i,k in zip(d.a,d.m)])   # is the first choice used now or later in the task?
def stats(r): return np.array([(r<.5).mean(),(r<3).mean(),(r<10).mean(),(r<50).mean(),(1/(1+r)).mean()])
def show(r): return ' '.join(f'{x:.3f}' for x in stats(r))
def lits(inc): return [names[j] if j<B else 'not '+names[j-B] for j in np.flatnonzero(np.unpackbits(np.ascontiguousarray(inc).view(np.uint8),bitorder='little'))]
