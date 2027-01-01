# U-Net that rides with the rain: one look gives 10..120 min at once, carried to the ground by the measured motion.
# usage: lnet.py <minutes> <name> [n=<storms>] [w=<width>] [turn=0|1] [seed=] [init=]
import sys,json,os,time,numpy as np,torch,torch.nn as nn,torch.nn.functional as F
torch.set_num_threads(int(os.environ.get('NT','4')));N=160
CLM=np.load('clutter.npz')['r']>.01;xx=np.arange(-159,160,2.);OKM=torch.tensor((~CLM.reshape(N,2,N,2).max((1,3)))&(np.hypot(*np.meshgrid(xx,xx))<104))
class Net(nn.Module):
    def __init__(s,w=32,ch=12):
        super().__init__();b=lambda i,o:nn.Sequential(nn.Conv2d(i,o,3,padding=1),nn.GroupNorm(8,o),nn.SiLU(),nn.Conv2d(o,o,3,padding=1),nn.GroupNorm(8,o),nn.SiLU());W=[w,2*w,3*w,4*w,4*w]
        s.d=nn.ModuleList([b(ch,W[0])]+[b(W[i],W[i+1]) for i in range(4)]);s.u=nn.ModuleList([b(W[i+1]+W[i],W[i]) for i in range(4)]);s.o=nn.Conv2d(w,24,1);nn.init.zeros_(s.o.weight);s.o.bias.data=torch.tensor([-2.5]*12+[-4.]*12)
    def forward(s,x):
        h=[];
        for i,l in enumerate(s.d): x=l(F.avg_pool2d(x,2) if i else x);h.append(x)
        for i in (3,2,1,0): x=s.u[i](torch.cat([F.interpolate(x,scale_factor=2,mode='bilinear',align_corners=False),h[i]],1))
        return s.o(x)   # [B,24,160,160]: 12 times rain, 12 times heavy
def load(d): q=np.load(f'lg/{d}.npz');return {k:q[k] for k in q}
def inputs(q,i,day):
    s=5+i;z=torch.from_numpy(np.concatenate([q['Q'][s:s+1],q['P'][i]]).astype('f4'))/4-10;c=lambda v:torch.full((1,N,N),float(v));h=2*np.pi*(q['T'][s]/60%24)/24;y=2*np.pi*(int(day[4:6])*30.4+int(day[6:]))/365
    V=F.interpolate(torch.from_numpy(q['V'][i].astype('f4'))[None],size=(N,N),mode='bilinear',align_corners=False)[0]
    return torch.cat([z.clamp(0,60)/30,(z[:1]>=20).float(),(z[:1]>=35).float(),V,c(np.sin(h)),c(np.cos(h)),c(np.sin(y)),c(np.cos(y))])
def targets(q,i): s=5+i;return torch.from_numpy(q['O'][s+1:s+13].astype('f4')/4).transpose(0,1)   # [2,12,160,160]
def turned(net,x,k,f):   # look at a turned / mirrored copy, then turn the answer back
    if f: x=x.flip(-1);x=torch.cat([x[:,:6],-x[:,6:7],x[:,7:]],1)
    if k:
        x=torch.rot90(x,k,(-2,-1))
        for _ in range(k): x=torch.cat([x[:,:6],x[:,7:8],-x[:,6:7],x[:,8:]],1)
    with torch.autocast('cpu',torch.bfloat16): o=net(x.contiguous(memory_format=torch.channels_last))
    o=o.float()
    if k: o=torch.rot90(o,-k,(-2,-1))
    return o.flip(-1) if f else o
def carry(o,B):   # o in the moving frame -> on the ground. returns logits [b,2,12,160,160] and where valid
    b=o.shape[0];g=F.interpolate(B.reshape(b*12,2,20,20),size=(N,N),mode='bilinear',align_corners=False);g=((g+.5)/160-1).permute(0,2,3,1)
    p=o.reshape(b,2,12,N,N).transpose(1,2).reshape(b*12,2,N,N);r=F.grid_sample(p,g,mode='bilinear',padding_mode='border',align_corners=False).reshape(b,12,2,N,N).transpose(1,2);return r,(g.abs().amax(-1)<.99).reshape(b,12,N,N)
def bce(l,y,m): e=F.binary_cross_entropy_with_logits(l,y,reduction='none')*m[:,None];return e.sum((3,4))/m.sum((2,3)).clamp(min=1)[:,None]   # [b,2,12]
if __name__=='__main__':
    a=dict(x.split('=') for x in sys.argv[3:]);mins=float(sys.argv[1]);name=sys.argv[2];seed=int(a.get('seed',0));torch.manual_seed(seed);rng=np.random.default_rng(seed);sys.path.insert(0,'s')
    from events import H
    S=json.load(open('split.json'));have=lambda k:sorted((d for d,v in S.items() if v==k and os.path.exists(f'lg/{d}.npz')),key=H);fit=have('fit')[:int(a.get('n',10**6))];stop=have('stop')
    D={d:load(d) for d in fit+stop};net=Net(int(a.get('w',32))).to(memory_format=torch.channels_last);ema=Net(int(a.get('w',32)))
    if 'init' in a: net.load_state_dict(torch.load(f"models/{a['init']}.pt"))
    ema.load_state_dict(net.state_dict());op=torch.optim.AdamW(net.parameters(),2e-3,weight_decay=.05);A=[(d,i) for d in fit for i in range(13)];w=np.array([np.sqrt((D[d]['O'][5+i+3:5+i+12:4,0]>0).mean()+.01) for d,i in A]);w/=w.sum()
    print('storms',len(fit),'stop',len(stop),'params',sum(p.numel() for p in net.parameters()),flush=True);t0=time.time();step=0;best=9;R=[];turn=int(a.get('turn',1));VA=[(d,i) for d in stop for i in (0,6,12)];C=slice(2,9)
    def get(ix): return (torch.stack([inputs(D[d],i,d) for d,i in ix]),torch.stack([targets(D[d],i) for d,i in ix]),torch.from_numpy(np.stack([D[d]['B'][i] for d,i in ix]).astype('f4')))
    while time.time()-t0<mins*60:
        f=(time.time()-t0)/mins/60;lr=2e-3*min(1,(step+1)/200)*(.5+.5*np.cos(np.pi*min(f,1)))+1e-5
        for g in op.param_groups: g['lr']=lr
        j=rng.choice(len(A),8,p=w);x,y,B=get([A[k] for k in j]);o=turned(net,x,int(rng.integers(4)),bool(rng.integers(2))) if turn else turned(net,x,0,False);l,v=carry(o,B);e=bce(l,y,v&OKM);iw=torch.tensor((1/(w[j]*len(A))).astype('f4'))
        L=((e[:,0].mean(1)+2*e[:,1].mean(1))*iw).mean();op.zero_grad();L.backward();nn.utils.clip_grad_norm_(net.parameters(),1.);op.step();step+=1;R.append(L.item())
        with torch.no_grad():
            for p,q in zip(ema.parameters(),net.parameters()): p.lerp_(q,.005 if step>400 else .1)
            if step%500==0:
                Z=torch.zeros(2);n=0
                for k in range(0,len(VA),16): x,y,B=get(VA[k:k+16]);l,v=carry(turned(ema,x,0,False),B);m=(v&OKM)[:,None];p=torch.sigmoid(l);Z+=((((p-y)**2)*m)[:,:,C]).sum((0,2,3,4));n+=m[:,:,C].sum().item()
                q=Z/n;sc=float(q[0]+q[1]);
                if sc<best: best=sc;torch.save(ema.state_dict(),f'models/{name}.pt')
                print(step,'train',round(np.mean(R[-500:]),4),'stop-set error x1000 rain',round(1000*q[0].item(),2),'heavy',round(1000*q[1].item(),2),'*' if sc==best else '',int(time.time()-t0),'s',flush=True)
