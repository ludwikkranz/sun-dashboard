# random 80/20 split of whole wet spells. A spell = days in a row (gap of up to one day) on which rain qualified anywhere in the day's log.
# 2026 and the Bureau period stay out. A twelfth of the 80% decides when training stops.
import sys,json,datetime as dt;sys.path.insert(0,'s')
from events import H
E=[e for e in json.load(open('events_all.json')) if e[0] in('train','tune')];D=sorted(e[1] for e in E);p=lambda d:dt.datetime.strptime(d,'%Y%m%d');G=[[D[0]]]
for d in D[1:]: (G[-1].append(d) if (p(d)-p(G[-1][-1])).days<=2 else G.append([d]))
S={}
n=0
for g in sorted(G,key=lambda g:H('spell'+g[0])):   # spells in hash order: first 20% of days are the test, next 6% decide when to stop
    k='test' if n<.2*len(D) else 'stop' if n<.26*len(D) else 'fit';n+=len(g)
    for d in g: S[d]=k
json.dump(S,open('split.json','w'));import collections;print('spells',len(G),'longest',max(map(len,G)),collections.Counter(S.values()));print({y:[sum(1 for d,k in S.items() if d[:4]==y and k==q) for q in('fit','stop','test')] for y in sorted({d[:4] for d in S})})
