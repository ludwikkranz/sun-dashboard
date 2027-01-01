# trained nets (models/<name>.pt) -> ../../js/stomps.bin: 3 x 3 weights as 8-bit whole numbers with one scale per output channel, the rest as 32-bit floats.
# usage: export.py <models folder> <out file> <name> [<name> ...]   (several nets are averaged by the page)
import sys,numpy as np,torch
def layout(s):   # in the order net.c reads them: [tensor, squeeze to 8 bits?]
    for p in [f'd.{i}' for i in range(5)]+[f'u.{i}' for i in (3,2,1,0)]:
        for c,g in ((0,1),(3,4)): yield s[f'{p}.{c}.weight'],True;yield s[f'{p}.{c}.bias'],False;yield s[f'{p}.{g}.weight'],False;yield s[f'{p}.{g}.bias'],False
    yield s['o.weight'],False;yield s['o.bias'],False
out=b''
for n in sys.argv[3:]:
    for t,q in layout(torch.load(f'{sys.argv[1]}/{n}.pt',map_location='cpu')):
        a=t.numpy().astype('<f4')
        if q: s=np.abs(a).max((1,2,3)).clip(1e-9)/127;b=np.round(a/s[:,None,None,None]).astype('i1').tobytes();b+=b'\0'*(-len(b)%4);out+=s.astype('<f4').tobytes()+b
        else: out+=a.tobytes()
open(sys.argv[2],'wb').write(out);print(len(out))
