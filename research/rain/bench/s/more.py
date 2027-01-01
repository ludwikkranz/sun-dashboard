# every remaining qualifying day in the training years, in the same hash order -> events_more.json
import sys,json;sys.path.insert(0,'s')
from events import pick
have={e[1] for e in json.load(open('events.json'))}
A=pick({'train:old':(range(2012,2020),10**6),'train:new':([2020,2023,2024],10**6)});seen=set();O=[]
from events import H
for e in sorted(A,key=lambda e:H(e[1])):
    if e[1] not in have and e[1] not in seen: seen.add(e[1]);O.append(e)
json.dump(O,open('events_more.json','w'));import collections;print(len(O),sorted(collections.Counter(e[1][:4] for e in O).items()))
