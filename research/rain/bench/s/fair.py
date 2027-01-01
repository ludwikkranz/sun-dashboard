# STEPS with endless members instead of 24: the unbiased ("fair") Brier score takes off p(1-p)/(members-1)
import sys;sys.argv=['x'];import io,contextlib
with contextlib.redirect_stdout(io.StringIO()): exec(open('s/table3.py').read())
j=nm.index('steps');c=np.arange(101)/100;M=24
adj=(S[...,j,0,:]*c*(1-c)).sum(-1)/(M-1);ERR['steps, endless']=ERR['steps']-adj
for t in (0,1):
    for u in (0,1):
        print(('rain','heavy rain')[t],('all squares','dry now')[u],'STEPS 24:',round(1000*bs(ERR['steps'],t,u,o),2),'endless:',round(1000*bs(ERR['steps, endless'],t,u,o),2))
        for m in ('flow+spread','treesAll','netAll','netNoTurn','average','stacked'): print('   ',m,'below endless STEPS',cut(ERR[m],ERR['steps, endless'],t,u))
