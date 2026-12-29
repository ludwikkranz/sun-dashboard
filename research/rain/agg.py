import json,glob,collections as C
R=[r for f in glob.glob('grid/*.json') for r in json.load(open(f))];ev=sorted({r[0] for r in R});print('events',len(ev),'runs',len({(r[0],r[1]) for r in R}))
M=['still','ours','flow','flow+prob','steps']
for thr in (20,35):
    print(f'\n>= {thr} dBZ  CSI (hit share) by lead; Brier skill vs still');print('lead',*[f'{m:>10}' for m in M],'|',*[f'{m:>10}' for m in M[1:]],'| base rate')
    for k in (10,20,30,40,60,90,120):
        c,b={},{}
        for m in M:
            q=[r for r in R if r[2]==k and r[3]==thr and r[4]==m];h,f,x=(sum(r[i] for r in q) for i in (5,6,7));c[m]=h/max(1,h+f+x);b[m]=sum(r[8] for r in q)/max(1,sum(r[9] for r in q));br=(h+x)/max(1,sum(r[9] for r in q))
        print(f'{k:4}',*[f'{c[m]:10.2f}' for m in M],'|',*[f'{1-b[m]/b["still"]:10.2f}' for m in M[1:]],f'| {br:.3f}')
print('\nevents where ours beats still / flow at 60 min, 20 dBZ:')
def cs(e,m,k=60):
    q=[r for r in R if r[0]==e and r[2]==k and r[3]==20 and r[4]==m];h=sum(r[5] for r in q);return h/max(1,h+sum(r[6]+r[7] for r in q))
for e in ev: print(e,*[f'{m} {cs(e,m):.2f}' for m in M])
