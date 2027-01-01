# STOMPS (two nets) on RainViewer pictures against STEPS and simple motion. usage: rvtest.py <workers> [glob]
import sys;sys.path.insert(0,'s')
import eval3 as e,lnet,torch
from common import *
from lprep import tr,c2,u8,CX,CY,KX,KY
import glob,concurrent.futures as cf,datetime as dt
si=lambda x:1/(1+np.exp(-x))
def load_rv(fs):   # join fetches of one place
    D={}
    for f in fs:
        q=np.load(f)
        for t,z in zip(q['T'],q['Z']): D[int(t)]=z
        la,lo=float(q['la']),float(q['lo'])
    T=sorted(D);Z=np.stack([D[t] for t in T])/4.;Z=np.where(Z<=0,-10,Z).astype('f4');return Z,np.array(T),la,lo
def inp(Z,T,s,la,lo,shift=0):   # same as lprep.run + lnet.inputs for one start
    z=np.where(Z>-10,np.maximum(Z+shift,-10),-10);V=velocity(z,T,s);Qf=c2(z).mean((2,4));P=[]
    for b in (1,3,5): x,y=tr(V,CX,CY,T[s]-T[s-b]);P.append(map_coordinates(Qf[s-b],[(y-.5)/2,(x-.5)/2],order=1,cval=-10))
    W=np.stack([map_coordinates(v,[KY,KX],order=1) for v in V]);B=np.stack([np.stack(tr(V,KX,KY,T[s+k]-T[s] if s+k<len(T) else 10.*k)) for k in range(1,13)])
    return V,W,B,np.stack([Qf[s]]+P)
def netp(Z,T,Tu,s,la,lo,names=('netAll','netNoTurn'),shift=0):
    V,W,B,F=inp(Z,T,s,la,lo,shift);t=dt.datetime.fromtimestamp(int(Tu[s]),dt.timezone.utc);h=2*np.pi*(((t.hour+t.minute/60)+(lo-151.2)/15)%24)/24;y=2*np.pi*((t.month*30.4+t.day)/365+(0 if la<0 else .5));c=lambda v:torch.full((1,160,160),float(v));f=torch.from_numpy(np.round(np.clip((F+10)*4,0,255))/4-10).float()
    x=torch.cat([f.clamp(0,60)/30,(f[:1]>=20).float(),(f[:1]>=35).float(),torch.nn.functional.interpolate(torch.from_numpy(W.astype('f4'))[None],size=(160,160),mode='bilinear',align_corners=False)[0],c(np.sin(h)),c(np.cos(h)),c(np.sin(y)),c(np.cos(y))])[None];o=0
    with torch.no_grad():
        for n in names: m=lnet.Net(32);m.load_state_dict(torch.load(f'models/{n}.pt'));m.eval();o=o+m(x)/len(names)
        l,_=lnet.carry(o,torch.from_numpy(B[None].astype('f4')))
    return si(l[0].numpy()),V
def one(a):
    try: return one_(a)
    except np.linalg.LinAlgError: print('repeated pictures, skipped',a[0][0],a[1],flush=True)
def one_(a):
    fs,s,sh=a;torch.set_num_threads(1);Z,Tu,la,lo=load_rv(fs);T=(Tu-Tu[0])/60.;K=min(12,len(T)-1-s);p,V=netp(Z,T,Tu,s,la,lo);ps,_=netp(Z,T,Tu,s,la,lo,shift=-sh)
    h=np.where(Z[s-2:s+1]>=10,Z[s-2:s+1],5.)
    with contextlib.redirect_stdout(io.StringIO()): en=nowcasts.get_method('steps')(h,V*10,K,n_ens_members=24,n_cascade_levels=6,precip_thr=10.,kmperpixel=1.,timestep=10,noise_method='nonparametric',vel_pert_method='bps',mask_method='incremental',seed=1,num_workers=1)
    r=[]
    for k in range(1,K+1):
        fx,fy,_=back(V,T[s+k]-T[s]);fl=smp(Z[s],fx,fy);bad=~np.isfinite(en[:,k-1]);S_=((en[:,k-1]>=20)&~bad).sum(0)/np.maximum((~bad).sum(0),1);g=np.isfinite(fl)&~bad.all(0);up=lambda q:map_coordinates(q,[(Y-.5)/2,(X-.5)/2],order=1,mode='nearest')
        for j,(a0,a1) in enumerate(((0,100),(100,140))):
            m=g&(RR>=a0)&(RR<a1);y=(Z[s+k]>=20)[m]*1.;n=m.sum();q=up(p[0,k-1])[m];y2=(Z[s+k]>=20+sh)[m]*1.;q2=up(ps[0,k-1])[m];fs2=((en[:,k-1]>=20+sh)&~bad).sum(0)/np.maximum((~bad).sum(0),1)
            r.append((k,j,n,y.sum(),((q-y)**2).sum(),((S_[m]-y)**2).sum(),(((fl[m]>=20)-y)**2).sum(),((q2-y2)**2).sum(),((fs2[m]-y2)**2).sum(),(S_[m]*(1-S_[m])).sum()/23,q.sum()))
    return fs[0][14:-4].split('_',1)[1],s,np.array(r)
if __name__=='__main__':
    G={}
    for f in sorted(glob.glob('rv/17*.npz')): G.setdefault(f.split('/')[1].split('_',1)[1],[]).append(f)
    J=[]
    for fs in G.values():
        Z,T,_,_=load_rv(fs);assert (np.diff(T)==600).all(),fs
        if (Z[:,RR<100]>=20).mean()<.02: continue
        J+=[(fs,s,4) for s in range(5,max(6,len(T)-12),3)]
    import multiprocessing as mp
    with mp.get_context('fork').Pool(int(sys.argv[1])) as ex: R=[r for r in ex.imap(one,J) if r]
    import pickle;pickle.dump(R,open('rv/test.pkl','wb'));t=sum(x[2][:,2:][(x[2][:,0]>=3)&(x[2][:,0]<=9)&(x[2][:,1]==0)].sum(0) for x in R)
    for n,s,r in R: m=(r[:,0]>=3)&(r[:,0]<=9)&(r[:,1]==0);a=r[m].sum(0);print(f'{n:22}{s} wet {100*a[3]/a[2]:4.0f}%  STOMPS {1000*a[4]/a[2]:6.1f} STEPS {1000*a[5]/a[2]:6.1f} moved {1000*a[6]/a[2]:6.1f}  less {100*(1-a[4]/a[5]):5.1f}%')
    def tot(j):
        m=[r[(r[:,0]>=3)&(r[:,0]<=9)&(r[:,1]==j)] for _,_,r in R];E=np.array([(x[:,2:]/x[:,2:3]).mean(0) for x in m]).mean(0);print(['inside 100 km','100-140 km'][j],'wet %.3f said %.3f'%(E[1],E[8+0]),'STOMPS less than STEPS %.1f%%, than endless STEPS %.1f%%, than moved %.1f%%; with 4 dB taken off, scored at 24: %.1f%%'%(100*(1-E[2]/E[3]),100*(1-E[2]/(E[3]-E[7])),100*(1-E[2]/E[4]),100*(1-E[5]/E[6])))
    tot(0);tot(1)
