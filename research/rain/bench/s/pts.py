# finds the scored squares (pts.npz) from the saved base/ files, for when the clutter map can't be rebuilt exactly
import sys;sys.path.insert(0,'s')
import numpy as np,os,json,glob
import common as c
SP=json.load(open('split.json'));D=[d for d,k in SP.items() if k=='test' and os.path.exists(f'base/{d}.npz') and os.path.exists(f'polar/{d}.npz')];print('test storms here',len(D))
cy,cx=np.nonzero((c.RR<=100)&(c.RR>=5)&(np.mgrid[0:320,0:320][0]%2==0)&(np.mgrid[0:320,0:320][1]%2==0));A=[];B=[]
for d in D[:14]:
    z=np.load(f'polar/{d}.npz')['z'].astype('f4')*.5-32;q=np.load(f'polar/{d}.npz')['z'];z[q==0]=-10;Z=np.maximum(z[:,c.gi,np.minimum(c.gj,299)],-10)
    b=np.load(f'base/{d}.npz')['ob']
    for i,s in enumerate(c.STARTS): A.append(Z[s+1:s+13][:,cy,cx]);B.append(b[i])
A=np.concatenate(A).astype('f4').T;B=np.concatenate(B).astype('f4').T
h={a.tobytes():i for i,a in enumerate(A)};m=[h.get(b.tobytes(),-1) for b in B];m=np.array(m);print(len(m),'unmatched',(m<0).sum(),'unique',len(set(m)),'sorted',(np.diff(m)>0).all())
np.savez('pts.npz',y=cy[m],x=cx[m]);print('mine',c.SC.sum(),'overlap',c.SC[cy[m],cx[m]].sum() if os.path.exists('clutter.npz') else '')
