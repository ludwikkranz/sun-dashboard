import numpy as np,glob,sys,matplotlib;matplotlib.use('Agg')
import matplotlib.pyplot as plt
d=[np.load(f) for f in sorted(glob.glob('sc2/2025*.npz'))];n=list(d[0]['names']);S=sum(x['S'] for x in d)[0,0];x=np.arange(10,130,10);e=lambda m:1000*S[:,n.index(m),2].sum(1)/S[:,0,0].sum(1);print(n,len(d))
plt.rcParams.update({'font.family':'DejaVu Sans','font.size':11,'text.color':'#191919','xtick.color':'#666','ytick.color':'#666'})
f,a=plt.subplots(figsize=(8.6,5),constrained_layout=True)
for m,l,c,dy in (('live','Dashboard today',"#f47230",0),('steps',"STEPS (open version)",'#00b894',3),('trees+net','Our first blend','#257de0',-3)):
    y=e(m);a.plot(x,y,color=c,lw=2,marker='o',ms=5);a.annotate(l,(120,y[-1]),xytext=(8,dy),textcoords='offset points',va='center')
a.axvspan(30,90,color='#f2f2f2',zorder=0);a.text(60,103,'scored range',ha='center',va='top',color='#666');a.set_xlim(5,163);a.set_ylim(0,105);a.set_xticks(x[1::2]);a.set_xlabel('minutes ahead',color='#666');a.set_ylabel('forecast error (Brier × 1000), lower is better',color='#666');a.grid(axis='y',color='#e6e6e6');a.set_axisbelow(True)
for s in ('top','right','left'): a.spines[s].set_visible(False)
a.set_title('Rain or no rain at each square: 50 storms from 2025',loc='left');f.savefig('fig/error-by-lead.png',dpi=150)
