import numpy as np,glob,sys
G=np.load('terrain320.npz');a=lambda q:q.reshape(160,2,160,2).mean((1,3));el,co=a(G['elev']),a(G['coast']);x=np.arange(-159,160,2.);X,Y=np.meshgrid(x,-x);R=np.hypot(X,Y)
F=sorted(glob.glob('grow/*.npz'));D=np.stack([np.load(f)['R'] for f in F]);E=len(F);print('events',E,'with rain',int((D.sum((1,2,3,4))>0).sum()))
rng=np.random.default_rng(0);W=np.stack([np.bincount(rng.integers(0,E,E),minlength=E) for _ in range(1000)])
Z={'sea, over 40 km out':(co<-40),'sea, 15-40 km out':(co<-15)&(co>=-40),'sea, 0-15 km out':(co<0)&(co>=-15),'coast, 0-15 km in':(co>=0)&(co<15),'inland 15-40 km, below 200 m':(co>=15)&(co<40)&(el<200),'inland 40 km+, below 200 m':(co>=40)&(el<200),'hills 200-600 m':(el>=200)&(el<600),'mountains above 600 m':(el>=600)}
ring=(R>20)&(R<100);H={'all':range(8),'onshore (towards NW-SW)':(5,6,7),'offshore (towards NE-SE)':(1,2,3),'northward':(0,),'southward':(4,)}
for h,ds in H.items():
    Q=D[:,list(ds)].sum(1);T=[Q[:,i][:,ring].sum(1) for i in range(4)];print(f'\n{h}: rainy events {int((T[0]>0).sum())}, whole ring kept {T[1].sum()/T[0].sum():.2f}')
    for n,m in Z.items():
        m=m&ring;q=[Q[:,i][:,m].sum(1) for i in range(4)]
        f=lambda w,i:((w@q[i+1])/(w@q[i]))/((w@T[i+1])/(w@T[i]))
        o=[]
        for i in (0,2): b=[f(w,i) for w in W];o.append(f'{100*(f(np.ones(E),i)-1):+5.0f}% [{100*(np.nanpercentile(b,2.5)-1):+.0f},{100*(np.nanpercentile(b,97.5)-1):+.0f}]')
        print(f'  {n:30} share {q[0].sum()/T[0].sum():.2f}  rain area {o[0]:24} rain amount {o[1]}')
