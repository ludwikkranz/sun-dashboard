# daily echo-area logs for all years -> lists/<year>.json
import urllib.request,re,json,sys,concurrent.futures as cf,time
B="https://thredds.nci.org.au/thredds/"
def get(u):
    for k in range(4):
        try: return urllib.request.urlopen(u,timeout=30).read().decode()
        except Exception as e: err=e;time.sleep(1+2*k)
    raise err
def one(f):
    d=re.search(r'_(\d{8})_',f).group(1)
    try: r=[l.split(',') for l in get(B+"fileServer/"+f).splitlines() if l.startswith('71_')]
    except Exception as e: return d,None
    out=[]
    for x in r:
        try: out.append((x[0].split('_')[2][:6],float(x[-2]),float(x[-1]),int(x[4])))
        except Exception: pass
    return d,out
for y in sys.argv[1:]:
    t=time.time();F=re.findall(r'urlPath="([^"]+)"',get(B+f"catalog/rq0/71/{y}/list/catalog.xml"))
    with cf.ThreadPoolExecutor(12) as ex: R=dict(ex.map(one,F))
    json.dump(R,open(f'lists/{y}.json','w'));print(y,len(R),'fail',sum(v is None for v in R.values()),'empty',sum(v==[] for v in R.values()),int(time.time()-t),'s',flush=True)
