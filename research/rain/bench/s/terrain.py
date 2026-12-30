# Elevation and coast on the radar grid (1 km, 320 x 320, Terrey Hills in the middle), from AWS Terrain Tiles.
import numpy as np,urllib.request,io,concurrent.futures as cf
from PIL import Image
from scipy.ndimage import gaussian_filter,distance_transform_edt,label

la0,lo0=-33.700801849365234,151.20899963378906  # Terrey Hills, from the radar files
s=4;x=np.arange(-160+.125,160,.25);X,Y=np.meshgrid(x,-x);R=6371.;c=np.hypot(X,Y)/R;b=np.arctan2(X,Y);p=np.radians(la0)
la=np.arcsin(np.sin(p)*np.cos(c)+np.cos(p)*np.sin(c)*np.cos(b));lo=np.radians(lo0)+np.arctan2(np.sin(b)*np.sin(c)*np.cos(p),np.cos(c)-np.sin(p)*np.sin(la));z=9;n=2**z*256
px=(np.degrees(lo)+180)/360*n;py=(1-np.arcsinh(np.tan(la))/np.pi)/2*n;T={(int(a),int(b)) for a,b in zip((px//256).ravel(),(py//256).ravel())}
def g(t): a=np.asarray(Image.open(io.BytesIO(urllib.request.urlopen(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{t[0]}/{t[1]}.png',timeout=60).read())).convert('RGB')).astype(float);return t,a[...,0]*256+a[...,1]+a[...,2]/256-32768
with cf.ThreadPoolExecutor(8) as ex: D=dict(ex.map(g,T))
E=np.zeros(X.shape)
for t,a in D.items(): m=(px//256==t[0])&(py//256==t[1]);E[m]=a[(py[m]%256).astype(int),(px[m]%256).astype(int)]
sea=E<=0;L,k=label(sea);big=np.bincount(L.ravel());big[0]=0;ocean=L==big.argmax();h=np.where(ocean,0,np.maximum(E,0))
a=lambda q:q.reshape(320,4,320,4).mean((1,3));elev=a(h);land=1-a(ocean.astype(float));L1=land>.5
coast=np.where(L1,distance_transform_edt(L1),-distance_transform_edt(~L1))   # km inland (+) or out to sea (-)
np.savez('terrain320.npz',elev=elev.astype('f4'),land=land.astype('f4'),coast=coast.astype('f4'),lat=la[2::4,2::4],lon=lo[2::4,2::4]);print('max',elev.max(),'land',land.mean())
def at(a,o): i=np.unravel_index(np.argmin((np.degrees(la)-a)**2+(np.degrees(lo)-o)**2),la.shape);return i[0]//4,i[1]//4
for n_,a_,o_ in (('Maroubra',-33.950,151.257),('Katoomba',-33.71,150.31),('Airport',-33.95,151.17)): i=at(a_,o_);print(n_,i,elev[i],land[i],coast[i])
