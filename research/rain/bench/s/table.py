import numpy as np,glob,sys,json
sp=sys.argv[1];D={e[1] for e in json.load(open('events.json')) if e[0]==sp};F=[f for f in sorted(glob.glob((sys.argv[2] if len(sys.argv)>2 else 'sc')+'/*.npz')) if f[-12:-4] in D];d=[np.load(f) for f in F];nm=list(d[0]['names']);S=np.stack([x['S'] for x in d]);E=len(F);print('events',E)
rng=np.random.default_rng(0);W=np.stack([np.bincount(rng.integers(0,E,E),minlength=E) for _ in range(1000)])
def recal(S,j):   # opponent recalibrated on the other half of the events: returns squared error sums [E,thr,sub,lead]
    out=np.zeros(S.shape[:4]);
    from sklearn.isotonic import IsotonicRegression
    c=np.arange(S.shape[-1])/(S.shape[-1]-1)
    for t in range(2):
        for l in range(12):
            for h in (0,1):
                a=np.arange(E)%2==h;n=S[~a,t,0,l,j,0].sum(0);y=S[~a,t,0,l,j,1].sum(0);k=n>0
                p=IsotonicRegression(out_of_bounds='clip').fit(c[k],y[k]/n[k],sample_weight=n[k]).predict(c)
                for u in range(2): q=S[a,t,u,l,j];out[a,t,u,l]=(q[:,0]*p**2-2*p*q[:,1]+q[:,1]).sum(-1)
    return out
n=S[:,:,:,:,0,0].sum(-1);ERR={m:S[:,:,:,:,j,2].sum(-1) for j,m in enumerate(nm)};ERR['steps, recalibrated']=recal(S,nm.index('steps'));ERR['flow+spread, recal.']=recal(S,nm.index('flow+spread'))
y=S[:,:,:,:,0,1].sum(-1);L=slice(2,9);lead=np.arange(10,130,10)
def bs(e,t,u,w=None):
    w=np.ones(E) if w is None else w;return np.mean((w@e[:,t,u,L])/(w@n[:,t,u,L]))
for t,tn in enumerate(('rain (20 dBZ)','heavy rain (35 dBZ)')):
    for u,un in enumerate(('all squares','squares dry now')):
        print(f'\n{tn}, {un}: Brier error x1000, 30-90 min; base rate {y[:,t,u,L].sum()/n[:,t,u,L].sum():.3f}');ref=ERR['steps'];rc=ERR['steps, recalibrated']
        for m,e in ERR.items():
            b=bs(e,t,u);r=[100*(1-bs(e,t,u,w)/bs(ref,t,u,w)) for w in W];q=[100*(1-bs(e,t,u,w)/bs(rc,t,u,w)) for w in W]
            print(f'{m:22} {1000*b:7.2f}  below STEPS {100*(1-b/bs(ref,t,u)):6.1f}% [{np.percentile(r,2.5):.1f},{np.percentile(r,97.5):.1f}]  below recal. STEPS {100*(1-b/bs(rc,t,u)):6.1f}% [{np.percentile(q,2.5):.1f},{np.percentile(q,97.5):.1f}]')
print('\nBrier x1000 by lead, all squares, rain');print(' '*22,*[f'{x:6}' for x in lead])
for m,e in ERR.items(): print(f'{m:22}',*[f'{1000*a:6.1f}' for a in e[:,0,0].sum(0)/n[:,0,0].sum(0)])
print('\nhit share (CSI), best cut per lead, all squares, rain')
for j,m in enumerate(nm):
    h=S[:,0,0,:,j,1].sum(0)[:,::-1].cumsum(1);c=S[:,0,0,:,j,0].sum(0)[:,::-1].cumsum(1);N=y[:,0,0].sum(0)[:,None];print(f'{m:22}',*[f'{a:6.2f}' for a in (h/(c+N-h)).max(1)])
print('\nreliability at 60 min, rain: said -> happened')
for m in ('steps','flow+spread','full','net','trees+net'):
    if m in nm: q=S[:,0,0,5,nm.index(m)].sum(0);ed=[0,5,15,25,35,45,55,65,75,85,95,101];print(f'{m:14}',*[f'{(np.arange(a,b)*q[0,a:b]).sum()/max(q[0,a:b].sum(),1):.0f}->{100*q[1,a:b].sum()/max(q[0,a:b].sum(),1):.0f}' for a,b in zip(ed,ed[1:])])
