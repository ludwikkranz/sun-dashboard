import sys;sys.path.insert(0,'s')
import numpy as np,glob,matplotlib;matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.colors import LinearSegmentedColormap,TwoSlopeNorm
from scipy.ndimage import gaussian_filter
from common import load,RR
G=np.load('terrain320.npz');el,co=G['elev'],G['coast'];x=np.arange(-159.5,160)
plt.rcParams.update({'font.family':'DejaVu Sans','font.size':10,'text.color':'#191919','axes.labelcolor':'#666','xtick.color':'#666','ytick.color':'#666','axes.edgecolor':'#ccc'})
land=LinearSegmentedColormap.from_list('l',['#f4f2ee','#8c8477'])
fig,ax=plt.subplots(1,2,figsize=(13,6.6),constrained_layout=True)
def ground(a):
    a.imshow(np.where(co>0,el,np.nan),extent=(-160,160,-160,160),cmap=land,vmin=0,vmax=1200,alpha=.9);a.set_facecolor('#eaf0f6');a.contour(x,-x,co,[0],colors='#333',linewidths=1);a.set_xlim(-105,105);a.set_ylim(-105,105);a.set_aspect('equal');a.set_xlabel('km east of the Terrey Hills radar')
    for n,px,py in (('Maroubra',4.5,-27.7),('Katoomba',-83,-1),('Richmond',-42,10),('Camden',-48,-37),('Gosford',12,31)): a.plot(px,py,'o',ms=4,color='#191919');a.annotate(n,(px,py),xytext=(5,4),textcoords='offset points',fontsize=9)
day,i=sys.argv[1],int(sys.argv[2]);Z,T,ok=load(f'polar/{day}.npz');z=np.where((Z[i]>=15)&(RR<105),np.clip(Z[i],15,50),np.nan)
ground(ax[0]);ax[0].set_ylabel('km north');m=ax[0].imshow(z,extent=(-160,160,-160,160),cmap=LinearSegmentedColormap.from_list('b',['#a9cdf5','#257de0','#0b2f63']),vmin=15,vmax=50,alpha=.85);ax[0].set_title(f'One storm over the ground, {day[6:]}/{day[4:6]}/{day[:4]} {int(T[i]//60):02d}:{int(T[i]%60):02d} UTC',loc='left');fig.colorbar(m,ax=ax[0],shrink=.6,label='radar echo, dBZ (20 = light rain, 35 = heavy)')
D=np.stack([np.load(f)['R'] for f in sorted(glob.glob('grow/*.npz'))]);Q=D[:,[5,6,7]].sum((0,1));s=lambda a:gaussian_filter(a,4);A,B=s(Q[0]),s(Q[1]);r=100*(B/np.maximum(A,1e-6)-1);X=np.arange(-159,160,2.);R=np.hypot(*np.meshgrid(X,X));r=np.where((R<100)&(R>8)&(A>.02*A.max()),r,np.nan)
ground(ax[1]);m=ax[1].imshow(r,extent=(-160,160,-160,160),cmap=LinearSegmentedColormap.from_list('d',['#f47230','#f0f0f0','#257de0']),vmin=-40,vmax=40,alpha=.75);ax[1].contour(x,-x,gaussian_filter(el,2),[300,600,900],colors='#555',linewidths=.6);n=int((D[:,[5,6,7],0].sum((1,2,3))>0).sum());ax[1].set_title(f'Onshore rain: grew or faded in 30 min ({n} storms, 2012-2020)',loc='left');fig.colorbar(m,ax=ax[1],shrink=.6,label='% more (blue) or less (orange) rain area than motion alone predicts')
fig.savefig('fig/terrain-radar.png',dpi=150)
