# Bureau ACCESS-C Sydney 1.5 km rain for the 'bureau' events: newest run at least 5 h old at each whole hour -> acc/<day>.npz
import urllib.request,json,numpy as np,datetime as dt,time,concurrent.futures as cf,os
B="https://thredds.nci.org.au/thredds/dodsC/wr45/ops_aps3/access-sy/1/"
def dods(u):
    for k in range(3):
        try: return urllib.request.urlopen(u.replace('[','%5B').replace(']','%5D'),timeout=100).read()
        except Exception as e: err=e;time.sleep(3)
    raise err
def arr(b,ty):   # one plain array in a DAP2 binary answer
    d=b[b.index(b'Data:\n')+6:];n=int.from_bytes(d[:4],'big');k=(len(d)-8)//n;ty=ty if ty[2]==str(k) else '>'+ty[1]+str(k);return np.frombuffer(d[8:],ty,count=n)
def run(e):
    _,d,T=e;g=f'acc/{d}.npz'
    if os.path.exists(g): return
    out=[];meta=[]
    try:
        for i,t in enumerate(T):
            if i<5 or i+12>=len(T) or t[2:4]!='00': continue
            t0=dt.datetime.strptime(d+t[:4],'%Y%m%d%H%M');r=t0-dt.timedelta(hours=5);r=r.replace(hour=r.hour//6*6)
            u=B+r.strftime('%Y%m%d/%H00')+'/fc/sfc/accum_prcp.nc';la=arr(dods(u+'.dods?lat'),'>f8');lo=arr(dods(u+'.dods?lon'),'>f8');tm=arr(dods(u+'.dods?time'),'>i4')/3600
            y=np.nonzero(abs(la+33.70)<1.05)[0];x=np.nonzero(abs(lo-151.21)<1.25)[0];L=int((t0-r).total_seconds()/3600);j=np.nonzero(np.isclose(tm,L))[0][0]
            a=arr(dods(u+f'.dods?accum_prcp.accum_prcp[{j}:1:{j+2}][{y[0]}:1:{y[-1]}][{x[0]}:1:{x[-1]}]'),'>f4').reshape(3,len(y),len(x));out.append(a.astype('f4'));meta.append((i,L,tm[j],tm[j+2]))
        np.savez(g,a=np.array(out),m=np.array(meta),lat=la[y],lon=lo[x]);return d,'ok',len(out)
    except Exception as x: return d,'FAIL',repr(x)[:120]
if __name__=='__main__':
    E=[e for e in json.load(open('events_all.json'))+json.load(open('events_oldfmt.json')) if e[0].startswith('bureau')]
    with cf.ThreadPoolExecutor(4) as ex:
        for r in ex.map(run,E):
            if r: print(*r,flush=True)
