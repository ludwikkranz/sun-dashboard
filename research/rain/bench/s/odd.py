# frames that don't look like either neighbour although the neighbours look alike -> wrongly read
import glob,numpy as np,sys
from scipy.ndimage import uniform_filter
odd={}
for f in sorted(glob.glob('polar/2*.npz')):
    d=np.load(f);z=[uniform_filter(np.maximum(q[:,3:200].astype('f4')-64,0),9)[::3,::3].ravel() for q in d['z']];c=lambda a,b:np.corrcoef(a,b)[0,1] if a.std()>0 and b.std()>0 else 1
    o=[i for i in range(1,29) if d['ok'][i] and d['ok'][i-1] and d['ok'][i+1] and c(z[i-1],z[i+1])-max(c(z[i],z[i-1]),c(z[i],z[i+1]))>.15]
    if o: odd[f[-12:-4]]=(str(d['split']),o)
import json;json.dump(odd,open("odd.json","w"));print(len(odd));[print(k,v) for k,v in odd.items()]
