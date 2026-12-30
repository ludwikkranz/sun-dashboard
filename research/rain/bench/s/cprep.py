# inputs for the small neural net: last pictures carried along the motion to each forecast time, 2 km, 256 km wide -> cn/<day>.npz
import sys;sys.path.insert(0,'s')
from common import *
import glob,concurrent.futures as cf
c2=lambda a:a[32:288,32:288].reshape(128,2,128,2)
def run(f):
    day=f[-12:-4];g=f'cn/{day}.npz'
    if os.path.exists(g): return
    try:
        Z,T,ok=load(f)
        if not ok.all(): return day,'incomplete'
        I=np.zeros((5,12,5,128,128),'u1');O=np.zeros((5,12,2,128,128),'u1');M=np.zeros((5,14),'f4');W=np.zeros((5,2,128,128),'f2')
        for i,s in enumerate(STARTS):
            V=velocity(Z,T,s);W[i]=np.stack([c2(v).mean((1,3)) for v in V])
            for k in range(1,13):
                fx,fy,_=back(V,T[s+k]-T[s])
                for q,j in enumerate((0,1,3,5)):
                    if j: gx,gy,_=back(V,T[s]-T[s-j]);w=smp(Z[s-j],gx,gy,-10) if k==1 else H_[q]
                    else: w=Z[s]
                    if k==1: H_=([None]*4 if q==0 else H_);H_[q]=w
                    a=smp(w,fx,fy);b=np.nan_to_num(a,nan=-10);I[i,k-1,q]=np.clip((c2(b).mean((1,3))+10)*4,0,255)
                    if q==0: I[i,k-1,4]=c2(np.isfinite(a).astype('f4')).min((1,3))
                o=c2(Z[s+k]);O[i,k-1,0]=(o>=20).sum((1,3));O[i,k-1,1]=(o>=35).sum((1,3))
            M[i,:12]=T[s+1:s+13]-T[s];M[i,12]=T[s];
        np.savez_compressed(g,I=I,O=O,M=M,W=W);return day,'ok'
    except Exception as e: return day,'FAIL',repr(e)[:200]
if __name__=='__main__':
    D={e[1] for e in json.load(open('events.json')) if e[0] in sys.argv[2].split(',')}
    with cf.ProcessPoolExecutor(int(sys.argv[1])) as ex:
        for r in ex.map(run,[f for f in sorted(glob.glob('polar/*.npz')) if f[-12:-4] in D]):
            if r and r[1]!='ok': print(*r,flush=True)
