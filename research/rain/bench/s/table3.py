# scoring table for the random 20% test storms. Ranges come from redrawing whole wet spells. usage: table3.py [folder] [year]
import numpy as np,glob,sys,json,datetime as dt
from sklearn.isotonic import IsotonicRegression
SP=json.load(open('split.json'));fold=sys.argv[1] if len(sys.argv)>1 else 'ev';yr=sys.argv[2] if len(sys.argv)>2 else ''
F=[f for f in sorted(glob.glob(fold+'/2*.npz')) if SP.get(f[-12:-4])=='test' and f[-12:-4].startswith(yr)];days=[f[-12:-4] for f in F];d=[np.load(f) for f in F];nm=[str(x) for x in d[0]['names']];S=np.stack([x['S'] for x in d]);E=len(F)
p=lambda x:dt.datetime.strptime(x,'%Y%m%d');A=sorted(SP);sid={A[0]:0}
for a,b in zip(A,A[1:]): sid[b]=sid[a]+((p(b)-p(a)).days>2)
sp=np.unique([sid[x] for x in days],return_inverse=True)[1];K=sp.max()+1;print('storms',E,'wet spells',K)
rng=np.random.default_rng(0);W=np.stack([np.bincount(rng.integers(0,K,K),minlength=K) for _ in range(2000)])[:,sp].astype(float)
def recal(j):   # percentages corrected with the other half of the spells
    out=np.zeros(S.shape[:4]);c=np.arange(101)/100
    for t in range(2):
        for l in range(12):
            for h in (0,1):
                a=sp%2==h;n=S[~a,t,0,l,j,0].sum(0);y=S[~a,t,0,l,j,1].sum(0);k=n>0;q=IsotonicRegression(out_of_bounds='clip').fit(c[k],y[k]/n[k],sample_weight=n[k]).predict(c)
                for u in range(2): z=S[a,t,u,l,j];out[a,t,u,l]=(z[:,0]*q**2-2*q*z[:,1]+z[:,1]).sum(-1)
    return out
n=S[...,0,0,:].sum(-1);y=S[...,0,1,:].sum(-1);ERR={m:S[...,j,2,:].sum(-1) for j,m in enumerate(nm)};ERR['steps, corrected']=recal(nm.index('steps'));L=slice(2,9)
def bs(e,t,u,w): return np.mean((w@e[:,t,u,L])/(w@n[:,t,u,L]),-1)
o=np.ones(E)
def cut(a,b,t,u): r=100*(1-bs(a,t,u,W)/bs(b,t,u,W));return f'{100*(1-bs(a,t,u,o)/bs(b,t,u,o)):6.1f}% [{np.percentile(r,2.5):.1f}, {np.percentile(r,97.5):.1f}]'
for t,tn in enumerate(('rain (20 dBZ)','heavy rain (35 dBZ)')):
    for u,un in enumerate(('all squares','squares dry now')):
        print(f'\n{tn}, {un}: error x1000, 30-90 min; happens {100*y[:,t,u,L].sum()/n[:,t,u,L].sum():.1f}% of the time')
        for m,e in ERR.items(): print(f'{m:18}{1000*bs(e,t,u,o):7.2f}  below STEPS {cut(e,ERR["steps"],t,u):24}  below corrected STEPS {cut(e,ERR["steps, corrected"],t,u)}')
print('\nhead to head, rain, all squares: how much lower the first one\'s error is')
new=[m for m in nm if m not in('still','live','flow','flow+spread','steps')]
for i,a in enumerate(new):
    for b in new[:i]: print(f'{a:12} vs {b:14}{cut(ERR[a],ERR[b],0,0)}')
print('\nerror x1000 by minutes ahead, rain');print(' '*18,*[f'{x:6}' for x in range(10,130,10)])
for m,e in ERR.items(): print(f'{m:18}',*[f'{1000*a:6.1f}' for a in e[:,0,0].sum(0)/n[:,0,0].sum(0)])
print('\nhit share (CSI), best cut at each time, rain')
for j,m in enumerate(nm):
    h=S[:,0,0,:,j,1].sum(0)[:,::-1].cumsum(1);c=S[:,0,0,:,j,0].sum(0)[:,::-1].cumsum(1);N=y[:,0,0].sum(0)[:,None];print(f'{m:18}',*[f'{a:6.2f}' for a in (h/(c+N-h)).max(1)])
print('\nsaid -> happened at 60 min, rain')
ed=[0,5,15,25,35,45,55,65,75,85,95,101]
for m in ['steps']+new: q=S[:,0,0,5,nm.index(m)].sum(0);print(f'{m:18}',*[f'{(np.arange(a,b)*q[0,a:b]).sum()/max(q[0,a:b].sum(),1):.0f}->{100*q[1,a:b].sum()/max(q[0,a:b].sum(),1):.0f}' for a,b in zip(ed,ed[1:])])
print('\nby year, last model vs STEPS, rain')
for Y in sorted({x[:4] for x in days}): w=np.array([x[:4]==Y for x in days],float);print(Y,int(w.sum()),f'{100*(1-bs(ERR[nm[-1]],0,0,w)/bs(ERR["steps"],0,0,w)):.1f}%')
