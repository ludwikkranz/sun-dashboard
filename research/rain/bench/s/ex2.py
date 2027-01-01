# example storms -> pictures and numbers for the page. usage: ex2.py <workers> <outdir>
import sys;sys.path.insert(0,'s')
from ex1 import *
from PIL import Image
import datetime as dt
from zoneinfo import ZoneInfo
LA0,LO0=-33.7008,151.209;BD=(-35.14,149.48,-32.26,152.94);mer=lambda a:np.log(np.tan(np.pi/4+np.radians(a)/2))
def grid(n):   # n x n mercator picture -> where each pixel sits on the 1 km grid
    w=mer(BD[2])-(np.arange(n)+.5)/n*(mer(BD[2])-mer(BD[0]));la=np.degrees(2*np.arctan(np.exp(w))-np.pi/2);lo=BD[1]+(np.arange(n)+.5)/n*(BD[3]-BD[1]);la,lo=np.meshgrid(la,lo,indexing='ij')
    return 159.5-np.radians(la-LA0)*6371,159.5+np.radians(lo-LO0)*6371*np.cos(np.radians(la))
FM=distance_transform_edt(~GM,return_distances=False,return_indices=True)
MR,MC=159.5+np.radians(33.950-33.7008)*6371,159.5+np.radians(151.257-LO0)*6371*np.cos(np.radians(33.95))
def one(a):
    d,i,out=a;Z,T,ok=load(f'polar/{d}.npz');s=ALL[i];V=velocity(Z,T,s);h=np.where(Z[s-2:s+1]>=10,Z[s-2:s+1],5.)
    with contextlib.redirect_stdout(io.StringIO()): e=nowcasts.get_method('steps')(h,V*10,12,n_ens_members=24,n_cascade_levels=6,precip_thr=10.,kmperpixel=1.,timestep=10,noise_method='nonparametric',vel_pert_method='bps',mask_method='incremental',seed=1,num_workers=1)
    bad=~np.isfinite(e);S_=((e>=20)&~bad).sum(0)/np.maximum((~bad).sum(0),1);b=np.load(f'base/{d}.npz');q=b['s20'][i].astype('f4');dif=np.nanmax(np.abs(q-np.where(bad.all(0),np.nan,S_)[:,PY,PX]))
    M=np.zeros((12,N,N),'f4');M[:,QY,QX]=np.load(f'ex/{d}_{i}.npz')['p'][0];G={'stomps':M[:,FM[0],FM[1]],'steps':np.where(GM,S_,0)[:,FM[0],FM[1]]}   # both on the same 2 km squares
    y=(b['ob'][i]>=20).astype('f4');v=np.isfinite(q)&np.isfinite(b['flow'][i]);r=G['stomps'][:,PY,PX]
    er=lambda x:[round(1000*float(((x[k]-y[k])[v[k]]**2).mean()),1) for k in range(12)];gy,gx=grid(160);hy,hx=grid(320)
    at=lambda F:[round(100*float(map_coordinates(f,[[MR],[MC]],order=1)[0])) for f in F]
    R=np.stack([np.clip(np.round(map_coordinates(z,[hy,hx],order=1,cval=-10)),0,63) for z in Z[s-5:s+13]]).astype('u1')*4;Image.fromarray(R.reshape(-1,320)).save(f'{out}/{d}-radar.png',optimize=True)
    for k,F in G.items(): Image.fromarray(np.concatenate([np.round(250*np.clip(map_coordinates(f,[gy,gx],order=1,mode='nearest'),0,1)) for f in F]).astype('u1')).save(f'{out}/{d}-{k}.png',optimize=True)
    t0=dt.datetime.strptime(d,'%Y%m%d').replace(tzinfo=dt.timezone.utc)+dt.timedelta(minutes=float(T[s]));t0=t0.astimezone(ZoneInfo('Australia/Sydney'))
    near=Z[s-5:s+13][:,int(MR)-1:int(MR)+3,int(MC)-1:int(MC)+3]
    return dict(id=d,when=t0.strftime('%-d %b %Y, %-I:%M %p').replace('AM','am').replace('PM','pm'),mins=[round(float(x-T[s])) for x in T[s-5:s+13]],err=dict(stomps=er(r),steps=er(q)),here=dict(stomps=at(G['stomps']),steps=at(G['steps']),real=[int(z[int(round(MR)),int(round(MC))]>=20) for z in Z[s-5:s+13]]),check=float(dif))
if __name__=='__main__':
    o=sys.argv[2];os.makedirs(o,exist_ok=True);C=[('20200329',2),('20160604',1),('20251213',1),('20160508',2),('20171026',0)]
    with cf.ProcessPoolExecutor(int(sys.argv[1]),max_tasks_per_child=1) as ex: R=list(ex.map(one,[(*c,o) for c in C]))
    json.dump(dict(bounds=BD,storms=R),open(o+'/storms.json','w'),separators=(',',':'))
    for r in R: m=lambda k:np.mean(r['err'][k][2:9]);print(r['id'],r['when'],r['mins'],'same STEPS',r['check'],round(m('steps'),1),round(m('stomps'),1),'%.1f%%'%(100*(1-m('stomps')/m('steps'))),r['here'])
