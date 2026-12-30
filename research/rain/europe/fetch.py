import urllib.request,json,time,concurrent.futures as cf
S={'YSSY':(-33.9465,151.1731),'YBBN':(-27.384,153.117),'YMML':(-37.673,144.843),'YPPH':(-31.940,115.967),
'EGLL':(51.478,-0.461),'EHAM':(52.309,4.764),'EDDF':(50.033,8.571),'LSZH':(47.458,8.548),'LFPG':(49.013,2.55),'EKCH':(55.618,12.656),'LIRF':(41.804,12.251),'LEMD':(40.472,-3.561),'EIDW':(53.421,-6.27),'LPPT':(38.774,-9.134)}
M=['ecmwf_ifs']
def get(u,f):
    for k in range(4):
        try:
            open(f,'wb').write(urllib.request.urlopen(u,timeout=50).read());return f,'ok'
        except Exception as e: err=str(e);time.sleep(4)
    return f,err
J=[(f"https://previous-runs-api.open-meteo.com/v1/forecast?latitude={a}&longitude={o}&hourly=precipitation,precipitation_previous_day1&start_date=2026-02-01&end_date=2026-12-27&models={m}",f'{s}_{m}.json') for s,(a,o) in S.items() for m in M]
K=[(f"https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?station={s}&data=metar&year1=2026&month1=2&day1=1&year2=2026&month2=12&day2=28&tz=Etc/UTC&format=onlycomma&latlon=no&missing=M&trace=T&direct=no&report_type=3&report_type=4",f'{s}.csv') for s in S]

# One request at a time: a full run in parallel used up Open-Meteo's free daily limit on 30 Dec 2026.
import os
for u,f in J+K:
    if not os.path.exists(f): print(get(u,f));time.sleep(8)
