# hide one kind of input at a time from the big net, without retraining it. Error on 60 test storms, 30 to 90 min
# needs pts.npz (from pts.py), sample.json (a list of test days), lg/, base/ and models/netAll.pt
import sys;sys.path.insert(0,'s')
import numpy as np,torch,json,lnet,concurrent.futures as cf
from scipy.ndimage import map_coordinates
q=np.load('pts.npz');PY,PX=q['y'],q['x'];ST=(5,8,11,14,17);D=json.load(open('sample.json'));V=['full','history','clock','wind','all three']
def run(a):
    d,d2=a;torch.set_num_threads(1);n=lnet.Net(32);n.load_state_dict(torch.load('models/netAll.pt'));n.eval();L=lnet.load(d);b=np.load(f'base/{d}.npz');b={k:b[k].astype('f4') for k in('ob','s20','flow','live')};E=np.zeros((len(V)+1,12));A=np.zeros((len(V)+3,12));C=0
    L2=lnet.load(d2)
    for i,s in enumerate(ST):
        x=lnet.inputs(L,s-5,d);c=lnet.inputs(L2,s-5,d2)[8:]
        X=[x.clone() for _ in V]
        for j in(1,4): X[j][1:4]=x[:1]
        for j in(2,4): X[j][8:]=c
        for j in(3,4): X[j][6:8]=0
        with torch.no_grad(): o=lnet.turned(n,torch.stack(X),0,False);l,_=lnet.carry(o,torch.from_numpy(np.repeat(L['B'][s-5:s-4].astype('f4'),len(V),0)))
        p=torch.sigmoid(l[:,0]).numpy()
        for k in range(12):
            m=np.isfinite(b['flow'][i,k])&np.isfinite(b['live'][i,k])&np.isfinite(b['s20'][i,k]);y=(b['ob'][i,k]>=20)[m]*1.
            P=[map_coordinates(p[v,k],[(PY-.5)/2,(PX-.5)/2],order=1,mode='nearest')[m] for v in range(len(V))]+[b['s20'][i,k][m]]
            for v,z in enumerate(P): E[v,k]+=((z-y)**2).sum();A[v,k]+=z.sum()
            A[-1,k]+=y.sum();A[-2,k]+=0;C=C+np.eye(12)[k]*m.sum()
    return d,E,A,C
if __name__=='__main__':
    r=np.random.default_rng(1);o=r.permutation(len(D));pairs=[(D[o[i]],D[o[(i+1)%len(D)]]) for i in range(len(D))]
    with cf.ProcessPoolExecutor(4) as ex: R=list(ex.map(run,pairs))
    E=np.stack([x[1] for x in R]);C=np.stack([x[3] for x in R]);np.savez('hide.npz',E=E,C=C)
    L=slice(2,9);e=lambda w:((w@E.reshape(len(R),-1)).reshape(-1,12)/(w@C))[:,L].mean(1)
    f=e(np.ones(len(R)));B=np.array([e(np.bincount(r.integers(0,len(R),len(R)),minlength=len(R)).astype(float)) for _ in range(1000)]);G=100*(1-B[:,:-1]/B[:,-1:])
    for v,z in enumerate(V+['STEPS']): print(z,round(1000*f[v],2),'gain on STEPS',round(100*(1-f[v]/f[-1]),1),np.percentile(G[:,v],[2.5,97.5]).round(1) if v<len(V) else '', 'worse than full',round(100*(f[v]/f[0]-1),1),np.percentile(100*(B[:,v]/B[:,0]-1),[2.5,97.5]).round(1))
