# adds the rest of 2025 and of the Bureau period to the download list
import sys,json;sys.path.insert(0,'s')
import events as V
W={'tune':([2025],10**6),'bureau':([2021,2022,2023],10**6)};have={e[1] for e in json.load(open('events.json'))};M=json.load(open('events_more.json'));have|={e[1] for e in M}
A=sorted((e for e in V.pick(W) if e[1] not in have),key=lambda e:V.H(e[1]))
O=[]
for y in (2020,2021):
    for d,r in json.load(open(f'lists/{y}.json')).items():
        if r and '20200925'<=d<'20211001' and d not in have:
            w=V.windows(r,tol=3)
            if w: O.append(['bureau_old',d,w[V.H(d+'w')%len(w)]])
json.dump(sorted(O,key=lambda e:V.H(e[1])),open('events_oldfmt.json','w'));M+=[list(e) for e in A];json.dump(M,open('events_more.json','w'));json.dump(json.load(open('events.json'))+M,open('events_all.json','w'))
import collections;print(collections.Counter(e[0] for e in M),len(O))
