# features + truth per event -> feat/<day>.npz
import sys;sys.path.insert(0,'s')
from common import *
import glob,datetime as dt,concurrent.futures as cf,time
G=np.load('terrain320.npz');EL,CO,LA=G['elev'],G['coast'],G['land'];EL10=gaussian_filter(EL,6);gy,gx=np.gradient(EL10)
NAMES=['lead','z0','z_s2','z_s5','z_s12','z_s25','f20_2','f20_5','f20_10','f20_20','f20_40','f35_3','f35_8','f35_20','max5','max15','old10_s5','old30_s5','old30_s12','old50_s12','oldf30_10','oldf30_30','here_s3','heref_10','u','v','speed','wet','range','div',
 'hour_s','hour_c','seas_s','seas_c', 'px','py','elev','elev10','coast','coast0','elev0','upslope','upslope_path','land_path','rise']
def feats(Z,T,s,day,pts,leads):
    V=velocity(Z,T,s);z=Z[s];zz=np.maximum(z,0)
    adv=lambda j:(lambda b:smp(Z[j],b[0],b[1],-10))(back(V,T[s]-T[j]))
    a10,a30,a50=adv(s-1),adv(s-3),adv(s-5);P=lambda a:np.maximum(a,0);bx=lambda a,r:uniform_filter(a.astype('f4'),2*r+1,mode='nearest')
    F=[z]+[gaussian_filter(zz,q) for q in (2,5,12,25)]+[bx(z>=20,r) for r in (2,5,10,20,40)]+[bx(z>=35,r) for r in (3,8,20)]+[maximum_filter(z,11),maximum_filter(z,31)]
    F+=[gaussian_filter(P(a10),5),gaussian_filter(P(a30),5),gaussian_filter(P(a30),12),gaussian_filter(P(a50),12),bx(a30>=20,10),bx(a30>=20,30)]
    e1,e2=gaussian_filter(zz,3),bx(z>=20,10);sp=np.hypot(*V);div=gaussian_filter(np.gradient(V[0],axis=1)+np.gradient(V[1],axis=0),8);wet=(z[RR<150]>=20).mean()
    d=dt.datetime.strptime(day,'%Y%m%d');out=[];obs=[];n=len(pts[0]);py,px=pts
    ups=V[0]*gx+V[1]*gy
    for k in leads:
        L=T[s+k]-T[s];fx,fy,path=back(V,L);ox,oy=fx[py,px],fy[py,px];o=lambda a,c=np.nan:map_coordinates(a,[oy,ox],order=1,mode='constant',cval=c)
        hr=2*np.pi*((T[s+k]/60)%24)/24;se=2*np.pi*d.timetuple().tm_yday/365.25;c=lambda q:np.full(n,q,'f4')
        pa=[(p[0][py,px],p[1][py,px]) for p in path];m=lambda a:np.mean([map_coordinates(a,[q[1],q[0]],order=1,mode='nearest') for q in pa],0)
        e0=map_coordinates(EL,[oy,ox],order=1,mode='nearest')
        out.append(np.stack([c(L)]+[o(a) for a in F]+[e1[py,px],e2[py,px],V[0][py,px],V[1][py,px],sp[py,px],c(wet),RR[py,px],div[py,px],c(np.sin(hr)),c(np.cos(hr)),c(np.sin(se)),c(np.cos(se)),
          xx[py,px],yy[py,px],EL[py,px],EL10[py,px],CO[py,px],map_coordinates(CO,[oy,ox],order=1,mode='nearest'),e0,ups[py,px],m(ups),m(LA),EL10[py,px]-map_coordinates(EL10,[oy,ox],order=1,mode='nearest')],1).astype('f2'))
        obs.append(Z[s+k][py,px].astype('f2'))
    return np.array(out),np.array(obs),V
def run(f):
    day=f[-12:-4];g=f'feat/{day}.npz'
    if os.path.exists(g): return
    try:
        Z,T,ok=load(f)
        if not ok.all(): return day,'incomplete'
        t=time.time();r=np.random.default_rng(int(day));Fs,O,I=[],[],[]
        for s in STARTS:
            q=r.choice(len(PY),500,replace=False);a,b,V=feats(Z,T,s,day,(PY[q],PX[q]),range(1,13));Fs.append(a);O.append(b);I.append(q)
        np.savez(g,x=np.array(Fs),o=np.array(O),i=np.array(I));return day,'ok',round(time.time()-t,1)
    except Exception as e: return day,'FAIL',repr(e)[:150]
if __name__=='__main__':
    D={e[1] for e in json.load(open(os.environ.get('EVENTS','events.json'))) if e[0] in ('train','tune')}
    with cf.ProcessPoolExecutor(int(sys.argv[1])) as ex:
        for r in ex.map(run,[f for f in sorted(glob.glob('polar/2*.npz')) if f[-12:-4] in D]):
            if r: print(*r,flush=True)
