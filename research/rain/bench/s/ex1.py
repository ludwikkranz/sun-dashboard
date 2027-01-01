# STOMPS (the stacked mix) as full maps for example storms -> ex/<day>_<i>.npz. usage: ex1.py <workers>
import sys;sys.path.insert(0,'s')
import eval3 as e
from eval3 import *
GM=(RR<=100)&(np.mgrid[0:N,0:N][0]%2==0)&(np.mgrid[0:N,0:N][1]%2==0);QY,QX=np.nonzero(GM);SCQ=SC[QY,QX]
ALL=STARTS
def run(a):
    d,i=a;g=f'ex/{d}_{i}.npz'
    if os.path.exists(g): z=np.load(g);return d,i,float(z['bs']),float(z['bm'])
    Z,T,ok=load(f'polar/{d}.npz');s=ALL[i];e.PY,e.PX,e.STARTS=QY,QX,(s,);P={m:v[:1] for m,v in e.treeprob(d,['treesAll'],Z,T).items()}
    for n,w in (('netAll',32),('netNoTurn',32)): P[n]=e.netprob(d,n,w,[s-5])
    ST=pickle.load(open('models/stack.pkl','rb'));p=np.array([[ST[t].predict_proba(stackx([P[m][0,t,k] for m in CF['best']],k+1))[:,1] for k in range(12)] for t in (0,1)],'f4')
    b=np.load(f'base/{d}.npz');q=b['s20'][i].astype('f4');y=(b['ob'][i]>=20).astype('f4');v=np.isfinite(q)&np.isfinite(b['flow'][i]);r=p[0][:,SCQ]
    f=lambda x:np.mean([((x[k]-y[k])[v[k]]**2).mean() for k in range(2,9)])
    np.savez(g,p=p,bs=f(q),bm=f(r));return d,i,f(q),f(r)
if __name__=='__main__':
    os.makedirs('ex',exist_ok=True);C=[tuple(x) for x in json.load(open('excand.json'))]
    with cf.ProcessPoolExecutor(int(sys.argv[1])) as ex:
        for r in ex.map(run,C): print(r[0],r[1],'STEPS %.1f STOMPS %.1f  %.1f%%'%(1000*r[2],1000*r[3],100*(1-r[3]/r[2])),flush=True)
