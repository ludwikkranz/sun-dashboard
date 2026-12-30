# adds the neural net and blends to the scores -> sc2/<day>.npz.   usage: evalc.py split model.pt[,model2.pt]
import sys;sys.path.insert(0,'s')
from common import *
import glob,torch,cnn
torch.set_num_threads(4);BINS=100;sp=sys.argv[1];nets=[]
for m in sys.argv[2].split(','): n=cnn.Net();n.load_state_dict(torch.load(f'models/{m}.pt'));n.eval();nets.append(n)
D=[e[1] for e in json.load(open('events.json')) if e[0]==sp and os.path.exists(f'sc/{e[1]}.npz')];lo=lambda p:np.log(np.clip(p,1e-4,1-1e-4)/(1-np.clip(p,1e-4,1-1e-4)));si=lambda x:1/(1+np.exp(-x))
for d in sorted(D):
    q=cnn.load(d);o=np.load(f'sc/{d}.npz');b={k:v.astype('f4') for k,v in np.load(f'base/{d}.npz').items()};P=np.load(f'pred/{d}.npz')['P'].astype('f4');new=['net','trees+net','trees+net+steps'];S=np.zeros((2,2,12,3,3,BINS+1))
    for s in range(5):
        x=torch.stack([cnn.make(q['I'][s],q['W'][s],q['M'][s],k) for k in range(12)])
        with torch.no_grad(): L=sum(n(x) for n in nets).numpy()/len(nets)
        dry=b['still'][s,0]<20
        for k in range(12):
            good=np.isfinite(b['flow'][s,k])&np.isfinite(b['live'][s,k])&np.isfinite(b['s20'][s,k])
            for ti,t in enumerate((20,35)):
                n=map_coordinates(L[k,ti],[(PY-32.5)/2,(PX-32.5)/2],order=1,mode='nearest');g=lo(np.nan_to_num(P[s,k,:,ti]));st=lo(np.clip(b[f's{t}'][s,k],.01,.99));y=(b['ob'][s,k]>=t).astype('f8')
                for j,p in enumerate((si(n),si((n+g)/2),si(.4*n+.4*g+.2*st))):
                    for u,m in enumerate((good,good&dry)): h=np.round(p[m]*BINS).astype(int);S[ti,u,k,j,0]+=np.bincount(h,minlength=BINS+1);S[ti,u,k,j,1]+=np.bincount(h,y[m],minlength=BINS+1);S[ti,u,k,j,2]+=np.bincount(h,(p[m]-y[m])**2,minlength=BINS+1)
    np.savez_compressed(f'sc2/{d}.npz',S=np.concatenate([o['S'],S],3),names=np.array(list(o['names'])+new))
