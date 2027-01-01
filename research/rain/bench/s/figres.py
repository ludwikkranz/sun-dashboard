import numpy as np,glob,json,matplotlib;matplotlib.use('Agg')
import matplotlib.pyplot as plt
SP=json.load(open('split.json'));d=[np.load(f) for f in sorted(glob.glob('ev/2*.npz')) if SP.get(f[-12:-4])=='test'];n=list(d[0]['names']);S=sum(x['S'] for x in d)[0,0];x=np.arange(10,130,10);e=lambda m:1000*S[:,n.index(m),2].sum(1)/S[:,0,0].sum(1)
plt.rcParams.update({'font.family':'DejaVu Sans','font.size':11,'text.color':'#191919','xtick.color':'#666','ytick.color':'#666','axes.labelcolor':'#666','axes.titlesize':12})
OR,GR,BL,GY='#f47230','#00b894','#257de0','#9a9a9a'
f,(a,b)=plt.subplots(1,2,figsize=(13,5.2),constrained_layout=True,width_ratios=[1.25,1])
for m,l,c,dy in (('live','Dashboard today',OR,0),('steps','STEPS',GR,5),('stacked','Our final mix',BL,-5)):
    y=e(m);a.plot(x,y,color=c,lw=2,marker='o',ms=5);a.annotate(l,(120,y[-1]),xytext=(8,dy),textcoords='offset points',va='center')
a.axvspan(30,90,color='#f2f2f2',zorder=0);a.text(60,92,'scored range',ha='center',va='top',color='#666');a.set_xlim(5,158);a.set_ylim(0,95);a.set_xticks(x[1::2]);a.set_xlabel('minutes ahead');a.set_ylabel('forecast error (Brier × 1000), lower is better');a.set_title(f'Rain or no rain at each square: {len(d)} unseen storms',loc='left')
V=json.load(open('bureau3.json'));
for j,(m,l,c) in enumerate((('Bureau ACCESS-C',"Bureau's weather model",GY),('STEPS','STEPS',GR),('AI blend','Our final mix',BL))):
    for h in (0,1):
        v=V[m][h];b.bar(h+(j-1)*.27,v,.25,color=c,label=l if h==0 else None);b.text(h+(j-1)*.27,v+2,f'{v:.0f}',ha='center')
b.set_xticks([0,1],['first hour','second hour']);b.set_ylim(0,142);b.legend(frameon=False,loc='upper left',ncols=3,fontsize=10,handlelength=1,columnspacing=1.2);b.set_title('0.2 mm or more in the hour: 420 Bureau-period storms',loc='left')
for q in (a,b):
    q.grid(axis='y',color='#e6e6e6');q.set_axisbelow(True)
    for s in ('top','right','left'): q.spines[s].set_visible(False)
f.savefig('fig/results-all.png',dpi=150)
