import numpy as np,json,os,contextlib,io,warnings
warnings.filterwarnings('ignore')
with contextlib.redirect_stdout(io.StringIO()):
    import pysteps
    from pysteps import motion,nowcasts
from scipy.ndimage import map_coordinates,uniform_filter,gaussian_filter,maximum_filter
N=320;H=N/2
xx,yy=np.meshgrid(np.arange(-H+.5,H),np.arange(H-.5,-H,-1));RR=np.hypot(xx,yy);AZ=np.degrees(np.arctan2(xx,yy))%360
gi=np.floor(AZ).astype(int)%360;gj=RR.astype(int);Y,X=np.mgrid[0:N,0:N].astype('f4')
# scored squares: every second 1 km square, 5 to 100 km from the radar
# ground echo: squares that keep showing 'rain' with dry surroundings. Filled from the nearest clean square, never scored.
from scipy.ndimage import binary_dilation,distance_transform_edt
CL=binary_dilation(np.load('clutter.npz')['r']>.01) if os.path.exists('clutter.npz') else np.zeros((N,N),bool);FI=distance_transform_edt(CL,return_distances=False,return_indices=True)
SC=(RR<=100)&(RR>=5)&~CL&(np.mgrid[0:N,0:N][0]%2==0)&(np.mgrid[0:N,0:N][1]%2==0);PY,PX=np.nonzero(SC)
def load(f):
    d=np.load(f);z=d['z'].astype('f4')*.5-32;z[d['z']==0]=-10;g=np.maximum(z[:,gi,np.minimum(gj,299)],-10)[:,FI[0],FI[1]]
    t=[int(x[:2])*60+int(x[2:4])+int(x[4:])/60 for x in d['t'].astype(str)];return g,np.array(t),d['ok']
def velocity(Z,T,s):   # km per minute, x to the east, y down the grid
    F=np.where(Z[s-3:s+1]>=10,Z[s-3:s+1],0.)
    with contextlib.redirect_stdout(io.StringIO()): V=motion.get_method('lucaskanade')(F)
    return V/((T[s]-T[s-3])/3)
def back(V,mins,step=10.):   # where the air now over each square was, mins ago (and the path)
    fx,fy=X.copy(),Y.copy();n=max(1,int(np.ceil(mins/step)));h=mins/n;P=[]
    for _ in range(n):
        u=map_coordinates(V[0],[fy,fx],order=1,mode='nearest');v=map_coordinates(V[1],[fy,fx],order=1,mode='nearest')
        mx,my=fx-u*h/2,fy-v*h/2;u=map_coordinates(V[0],[my,mx],order=1,mode='nearest');v=map_coordinates(V[1],[my,mx],order=1,mode='nearest')
        fx,fy=fx-u*h,fy-v*h;P.append((fx,fy))
    return fx,fy,P
smp=lambda a,fx,fy,c=np.nan:map_coordinates(a,[fy,fx],order=1,mode='constant',cval=c)
import cv2;cv2.setNumThreads(1)
STARTS=(5,8,11,14,17)
