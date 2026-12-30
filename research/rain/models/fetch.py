import urllib.request,json,time,concurrent.futures as cf
M="ecmwf_ifs025,ecmwf_ifs,ecmwf_aifs025_single,gfs_global,icon_global,ukmo_global_deterministic_10km,gem_global,meteofrance_arpege_world,jma_gsm,cma_grapes_global,ncep_aigfs025".split(',')
def g(m):
    for k in range(5):
        try:
            d=json.load(urllib.request.urlopen(f"https://previous-runs-api.open-meteo.com/v1/forecast?latitude=-33.9465&longitude=151.1731&hourly=precipitation,precipitation_previous_day1&start_date=2026-02-01&end_date=2026-12-27&models={m}",timeout=40))
            json.dump(d,open(f'{m}.json','w'));return m,'ok'
        except Exception as e: err=getattr(e,'read',lambda:str(e).encode())()[:120];time.sleep(3)
    return m,err
with cf.ThreadPoolExecutor(2) as ex:
    for r in ex.map(g,M):print(r)
