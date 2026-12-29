import numpy as np,json,subprocess,sys,glob,warnings,io,contextlib,time
warnings.filterwarnings('ignore')
with contextlib.redirect_stdout(io.StringIO()):
    from pysteps import motion,nowcasts
from scipy.ndimage import map_coordinates,zoom,uniform_filter
d=sys.argv[1];Z=np.load(d)['z'];Z=np.where(np.isfinite(Z),Z,-10);Z=np.maximum(Z,-10);Y,X=np.mgrid[0:256,0:256].astype(float)
S=[4,7,10,13];L=range(1,13);res=[];t0=time.time()
co=lambda z:np.where((c:=z.reshape(128,2,128,2).max((1,3)))>=8,np.clip(c*3,0,255),0).astype(int)
q=[[co(Z[i]).ravel().tolist() for i in range(s-4,s+1)] for s in S]
O=json.loads(subprocess.run(['node','mine.js'],input=json.dumps(q),capture_output=True,text=True).stdout)
rs=lambda z,fx,fy:map_coordinates(z,[fy,fx],order=1,cval=np.nan)
for s,o in zip(S,O):
    now=Z[s];H=np.where(Z[s-3:s+1]>=15,Z[s-3:s+1],10.)
    V=motion.get_method('lucaskanade')(H);lk=nowcasts.get_method('extrapolation')(now,V,12)
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            en=nowcasts.get_method('steps')(H[-3:],V,12,n_ens_members=16,n_cascade_levels=6,precip_thr=15.,kmperpixel=1.,timestep=10,noise_method='nonparametric',vel_pert_method='bps',mask_method='incremental',seed=1,num_workers=1)
    except Exception as e: print('steps',repr(e)[:100],file=sys.stderr);en=None
    for k in L:
        ob=Z[s+k]
        if o: g=np.array(o[k-1]).reshape(17,17,2);u=map_coordinates(g[...,0],[Y/16,X/16],order=1)*2;v=map_coordinates(g[...,1],[Y/16,X/16],order=1)*2;me=rs(now,u,v)
        else: me=now.copy()
        ok=np.isfinite(me)&np.isfinite(lk[k-1])&(np.hypot(X-128,Y-128)<100)
        if en is not None: ok&=np.isfinite(en[:,k-1]).all(0)
        for thr in (20,35):
            b=ob>=thr;r=int(round(2+k*10*.15));f=lk[k-1]>=thr
            nb=uniform_filter(np.nan_to_num(np.where(f,1.,0.)),2*r+1)
            P={'still':now>=thr,'ours':me>=thr,'flow':f,'flow+prob':nb,'clim':np.full(b.shape,np.nan)}
            if en is not None: P['steps']=(en[:,k-1]>=thr).mean(0)
            for m,p in P.items():
                if m=='clim':continue
                p=p[ok].astype(float);bb=b[ok];y=p>=.5 if m!='steps' else p>=.4;y=p>=.35 if m=='flow+prob' else y
                res.append([d[-12:-4],s,k*10,thr,m,int((y&bb).sum()),int((y&~bb).sum()),int((~y&bb).sum()),float(((p-bb)**2).sum()),int(ok.sum())])
json.dump(res,open(d.replace('.npz','.json'),'w'));print(d,len(res),int(time.time()-t0),'s')
