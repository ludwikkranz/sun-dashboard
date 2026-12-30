# small U-Net on top of the motion forecast: sees the moved pictures (now, 10, 30, 50 min ago), motion, time ahead, ground; gives chances of rain and heavy rain
import sys,json,glob,os,time,numpy as np,torch,torch.nn as nn,torch.nn.functional as Fn
torch.set_num_threads(4);torch.manual_seed(0);rng=np.random.default_rng(0)
G=np.load('terrain320.npz');c2=lambda a:a[32:288,32:288].reshape(128,2,128,2).mean((1,3));GEO=torch.tensor(np.stack([c2(G['elev'])/500,np.clip(c2(G['coast'])/50,-2,2),c2(G['land'])]).astype('f4'))
CL=np.load('clutter.npz')['r']>.01;CLM=torch.tensor(CL[32:288,32:288].reshape(128,2,128,2).max((1,3)));xx=np.arange(-127,128,2.);RR=torch.tensor(np.hypot(*np.meshgrid(xx,xx)))
class Net(nn.Module):
    def __init__(s,ch=14,w=24):
        super().__init__();b=lambda i,o:nn.Sequential(nn.Conv2d(i,o,3,padding=1),nn.GroupNorm(4,o),nn.SiLU(),nn.Conv2d(o,o,3,padding=1),nn.GroupNorm(4,o),nn.SiLU())
        s.a=b(ch,w);s.b=b(w,2*w);s.c=b(2*w,3*w);s.d=b(3*w,4*w);s.e=b(4*w,4*w);s.u3=b(8*w,3*w);s.u2=b(6*w,2*w);s.u1=b(4*w,w);s.u0=b(2*w,w);s.o=nn.Conv2d(w,2,1);nn.init.zeros_(s.o.weight);s.o.bias.data=torch.tensor([-2.5,-4.])
    def forward(s,x):
        a=s.a(x);b=s.b(Fn.avg_pool2d(a,2));c=s.c(Fn.avg_pool2d(b,2));d=s.d(Fn.avg_pool2d(c,2));e=s.e(Fn.avg_pool2d(d,2));up=lambda q:Fn.interpolate(q,scale_factor=2,mode='bilinear',align_corners=False)
        y=s.u3(torch.cat([up(e),d],1));y=s.u2(torch.cat([up(y),c],1));y=s.u1(torch.cat([up(y),b],1));y=s.u0(torch.cat([up(y),a],1));return s.o(y)
def make(I,W,M,k,geo=True):   # one (event, start, lead) -> 14 channels
    z=torch.from_numpy(I[k].astype('f4'));p=z[:4]/4-10;L=M[k]/60;hr=2*np.pi*((M[12]+M[k])/60%24)/24;c=lambda v:torch.full((1,128,128),float(v))
    return torch.cat([p.clamp(0,60)/30,(p[:1]>=20).float(),z[4:5],torch.from_numpy(W.astype('f4')),c(L),c(np.sin(hr)),c(np.cos(hr)),GEO*float(geo and not AUG)])
def load(d): q=np.load(f'cn/{d}.npz');return {k:q[k] for k in q}
def batch(D,ix,aug=False):
    X,Y,V=[],[],[]
    for e,s,k in ix: q=D[e];X.append(make(q['I'][s],q['W'][s],q['M'][s],k));Y.append(torch.from_numpy(q['O'][s,k].astype('f4')/4));V.append((torch.from_numpy(q['I'][s,k,4]==1))&(RR<115)&~CLM)
    return torch.stack(X),torch.stack(Y),torch.stack(V)
def turn(x,y,v):   # random quarter turns and mirror images; the motion arrows turn with the picture. Ground left out
    k=int(rng.integers(4));f=bool(rng.integers(2));x=x.clone();x[:,11:14]=0
    if f: x,y,v=x.flip(-1),y.flip(-1),v.flip(-1);x[:,6]=-x[:,6]
    if k:
        x,y,v=(torch.rot90(q,k,(-2,-1)) for q in (x,y,v))
        for _ in range(k): a=x[:,6].clone();x[:,6]=x[:,7];x[:,7]=-a   # counter-clockwise turn: right becomes up (row axis points down)
    return x,y,v
AUG=len(sys.argv)>3 and sys.argv[3]=='aug'
def loss(o,y,v): l=Fn.binary_cross_entropy_with_logits(o,y,reduction='none')*v[:,None];return (l[:,0].sum()+2*l[:,1].sum())/v.sum()
if __name__=='__main__':
    ev=json.load(open('events.json'));tr=[e[1] for e in ev if e[0]=='train' and os.path.exists(f'cn/{e[1]}.npz')];tr=sorted(tr);va=tr[::8];tr=[d for d in tr if d not in va];mins=float(sys.argv[1]);out=sys.argv[2]
    D={d:load(d) for d in tr+va};A=[(d,s,k) for d in tr for s in range(5) for k in range(12)];w=np.array([np.sqrt((D[d]['O'][s,k,0]>0).mean()+.01) for d,s,k in A]);w/=w.sum()   # wetter pictures drawn more often, weighted back
    VA=[(d,s,k) for d in va for s in (0,2,4) for k in (0,2,4,6,8,11)];net=Net();ema=Net();ema.load_state_dict(net.state_dict());op=torch.optim.AdamW(net.parameters(),2e-3,weight_decay=.05);t0=time.time();step=0;best=9;run=[]
    print('train events',len(tr),'params',sum(p.numel() for p in net.parameters()),flush=True)
    while time.time()-t0<mins*60:
        f=(time.time()-t0)/mins/60;lr=2e-3*min(1,step/200)*(.5+.5*np.cos(np.pi*min(f,1)))+1e-5
        for g in op.param_groups: g['lr']=lr
        j=rng.choice(len(A),12,p=w);x,y,v=batch(D,[A[i] for i in j]);x,y,v=turn(x,y,v) if AUG else (x,y,v);iw=torch.tensor((1/(w[j]*len(A))).astype('f4'))
        o=net(x);l=Fn.binary_cross_entropy_with_logits(o,y,reduction='none')*v[:,None]*iw[:,None,None,None];l=(l[:,0].sum()+2*l[:,1].sum())/v.sum()
        op.zero_grad();l.backward();nn.utils.clip_grad_norm_(net.parameters(),1.);op.step();step+=1;run.append(l.item())
        with torch.no_grad():
            for a,b in zip(ema.parameters(),net.parameters()): a.lerp_(b,min(.01,1) if step>200 else .1)
        if step%400==0:
            with torch.no_grad(): L=[];N=[];[ (lambda x,y,v:(L.append(loss(ema(x),y,v).item()*v.sum().item()),N.append(v.sum().item())))(*batch(D,VA[i:i+16])) for i in range(0,len(VA),16)];q=sum(L)/sum(N)
            if q<best: best=q;torch.save(ema.state_dict(),f'models/{out}.pt')
            print(step,'train',round(np.mean(run[-400:]),4),'held out',round(q,4),'best',round(best,4),int(time.time()-t0),'s',flush=True)
