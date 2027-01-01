# why STOMPS beats STEPS: how well each sorts wet from dry, and how well each foresees growth of the wet area. Needs ev/
import numpy as np,glob,json
SP=json.load(open('split.json'));F=[f for f in sorted(glob.glob('ev/2*.npz')) if SP.get(f[-12:-4])=='test'];D=[f[-12:-4] for f in F]
d=[np.load(f) for f in F];nm=[str(x) for x in d[0]['names']];S=np.stack([x['S'] for x in d]);c=np.arange(101)/100
T=S[:,0,0] # storm,lead,model,3,101
n=T[:,:,0,0].sum(-1);y=T[:,:,0,1].sum(-1)
ob=y.sum(0)/n.sum(0)
print('Murphy decomposition pooled, x1000: REL RES UNC err')
for m in('live','flow','flow+spread','steps','treesAll','netAll','average','stacked'):
    j=nm.index(m);r=[]
    for l in range(2,9):
        N=T[:,l,j,0].sum(0);Y=T[:,l,j,1].sum(0);o=Y/np.maximum(N,1);b=Y.sum()/N.sum();r.append([ (N*(c-o)**2).sum()/N.sum(),(N*(o-b)**2).sum()/N.sum(),b*(1-b),T[:,l,j,2].sum()/N.sum(), (N*c*(1-c)).sum()/N.sum()])
    print(m,np.round(1000*np.mean(r,0),2))
# spread of chances: share of squares by chance bin at 60
for m in('steps','stacked','netAll'):
    N=T[:,5,nm.index(m),0].sum(0);print(m,'share of squares said 0-5%,5-20,20-50,50-80,80+',[round(100*N[a:b].sum()/N.sum(),2) for a,b in((0,5),(5,20),(20,50),(50,80),(80,101))], 'where it rained:',[round(100*T[:,5,nm.index(m),1].sum(0)[a:b].sum()/T[:,5,nm.index(m),1].sum(),1) for a,b in((0,5),(5,20),(20,50),(50,80),(80,101))])
# area change
st=T[:,:,nm.index('still'),0,100]/n
print('lead: observed mean%, still, flow, steps, net, stacked')
mf=lambda m:(T[:,:,nm.index(m),0]*c).sum(-1)/n
for l in (0,2,5,8,11): print((l+1)*10,np.round(100*np.array([x[:,l].mean() for x in(y/n,st,mf('flow'),mf('steps'),mf('netAll'),mf('stacked'))]),2))
ok=(st[:,5]>.03);print('storms >3% wet',ok.sum())
for l in(5,8,11):
    do=(y/n-st)[:,l]
    for m in('flow','flow+spread','steps','treesAll','netAll','stacked'):
        dm=mf(m)[:,l]-st[:,l];print((l+1)*10,m,'corr change',np.round(np.corrcoef(do[ok],dm[ok])[0,1],2),'mean abs err of area',round(100*np.abs(do-dm)[ok].mean(),2),'bias',round(100*(dm-do)[ok].mean(),2))
# by category: shrinking / steady / growing at 60 min
j=nm.index;q=(y/n/np.maximum(st,1e-9))[:,5];e=T[...,2,:].sum(-1)
fl=mf('flow')[:,5];g=(y/n)[:,5]/np.maximum(fl,1e-9)
for name,w in(('shrank >25%',ok&(g<.75)),('75-125',ok&(g>=.75)&(g<=1.25)),('grew >25%',ok&(g>1.25))):
    a=lambda m:np.mean(e[w][:,2:9,j(m)].sum(0)/n[w][:,2:9].sum(0))
    print(name,w.sum(),'obs/carried',round(np.mean(g[w]),2),'steps',round(1000*a('steps'),1),'stacked',round(1000*a('stacked'),1),'gain %',round(100*(1-a('stacked')/a('steps')),1),'f+s gain',round(100*(1-a('flow+spread')/a('steps')),1))
# wins
E=lambda m:(e[:,2:9,j(m)]/n[:,2:9]).mean(1)
print('wins',(E('stacked')<E('steps')).sum(),len(F)); 
for x in('20171026','20200329'): print(x, x in D and [round(1000*E(m)[D.index(x)],1) for m in('steps','stacked')])
# share of error by where: dry-now vs wet-now
for u in('all','dry'):pass
A=S[:,0,0,2:9,:,2].sum((0,1,-1));B=S[:,0,1,2:9,:,2].sum((0,1,-1));
for nme,z in(('dry now',B),('wet now',A-B)): print(nme,'share of STEPS error',round(z[j('steps')]/A[j('steps')],2),'gain',round(100*(1-z[j('stacked')]/z[j('steps')]),1),'share of the gain',round((z[j('steps')]-z[j('stacked')])/(A[j('steps')]-A[j('stacked')]),2))
for l in(0,2,5,8,11):print(l,'gain by lead',round(100*(1-e[:,l,j('stacked')].sum()/e[:,l,j('steps')].sum()),1))
