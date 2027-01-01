# the page's own code (js/stomps.js, node) on the same RainViewer cases as rvtest.py. usage: rvjs.py
import sys;sys.path.insert(0,'s')
from rvtest import *
import subprocess,pickle
JS=os.environ.get('JS','../../../js');G={}
for f in sorted(glob.glob('rv/17*.npz')): G.setdefault(f.split('/')[1].split('_',1)[1],[]).append(f)
os.makedirs('/tmp/rvj',exist_ok=True);J=[]
for nme,fs in G.items():
    Z,T,la,lo=load_rv(fs)
    if (Z[:,RR<100]>=20).mean()<.02: continue
    D={}
    for f in fs:
        q=np.load(f);org=q['org'].tolist()
        for t,r in zip(q['T'],q['raw']): D[int(t)]=r
    A=np.stack([D[t] for t in sorted(D)]);A=np.pad(A,((0,0),(0,1536-A.shape[1]),(0,1536-A.shape[2])))
    A.tofile(f'/tmp/rvj/{nme}.bin')
    for s in range(5,max(6,len(T)-12),3): J.append(dict(name=nme,s=s,la=la,lo=lo,org=org,times=[int(x) for x in T],frames=len(T)))
json.dump(J,open('/tmp/rvj/jobs.json','w'))
print(subprocess.run(['node','s/rvjs.js',JS],capture_output=True,text=True))
R0={(n,s):r for n,s,r in pickle.load(open('rv/test.pkl','rb'))};out=[]
for j in J:
    k0=(j['name'].split('_',1)[1][:-4],j['s']);r=next((v for (n,s),v in R0.items() if s==j['s'] and j['name'][:-4].endswith(n) ),None)
    if r is None: continue
    Z,Tu,la,lo=load_rv(G[j['name']]);T=(Tu-Tu[0])/60.;s=j['s'];p=np.fromfile(f"/tmp/rvj/{j['name']}_{s}.out",'u1').reshape(12,160,160)/250.;q,V=netp(Z,T,Tu,s,la,lo);e=[]
    for k in range(3,min(10,len(T)-s)):
        fx,fy,_=back(V,T[s+k]-T[s]);m=np.isfinite(smp(Z[s],fx,fy))&(RR<100);y=(Z[s+k]>=20)[m]*1.;u=lambda a:map_coordinates(a,[(Y-.5)/2,(X-.5)/2],order=1,mode='nearest')[m];e.append((((u(p[k-1])-y)**2).mean(),((u(q[0,k-1])-y)**2).mean(),abs(u(p[k-1])-u(q[0,k-1])).mean()))
    a=r[(r[:,0]>=3)&(r[:,0]<=9)&(r[:,1]==0)];st=(a[:,5]/a[:,2]).mean();e=np.mean(e,0);out.append((e[0],e[1],st,(a[:,6]/a[:,2]).mean()));print(j['name'][:-4],s,'page %.1f python %.1f STEPS %.1f  mean gap %.3f'%(1000*e[0],1000*e[1],1000*st,e[2]),open(f"/tmp/rvj/{j['name']}_{s}.json").read()[:70])
o=np.mean(out,0);print('cases',len(out),'page below STEPS %.1f%%, python %.1f%%; page below moved rain %.1f%%'%(100*(1-o[0]/o[2]),100*(1-o[1]/o[2]),100*(1-o[0]/o[3])))
