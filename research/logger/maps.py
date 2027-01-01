"""Adds STEPS and the map scores to the newest log file. Runs after log.js, on the maps it left in the work folder.
  python research/logger/maps.py <output folder> <work folder> <keep folder>
STEPS is the open method the Bureau says it uses (pysteps, 24 possible outcomes), set up as in research/rain/bench.
Forecasts wait in the keep folder (a GitHub cache) until the radar pictures they are about have arrived, so each start and
lead time is scored once. Nothing in there is published."""
import sys, os, json, gzip, glob, time, io, contextlib, warnings
import multiprocessing as mp
import numpy as np
warnings.filterwarnings('ignore')
with contextlib.redirect_stdout(io.StringIO()):
    import pysteps  # noqa: F401
    from pysteps import motion, nowcasts
from scipy.ndimage import map_coordinates
N, LEADS, RAIN, LOST = 320, 12, 20, 255
g = np.arange(N) - 159.5
RR = np.hypot(g[None], g[:, None])
Y, X = np.mgrid[0:N, 0:N].astype('f4')

def steps(a):  # 7 pictures, one hour of them (dBZ, -10 = dry) -> 12 maps of chance, 0 to 250; 255 = no answer there
    t, Z = a
    try:
        if (Z[-3:] >= 10).sum(axis=(1, 2)).min() < 50: return t, None, 'hardly any echo'
        with contextlib.redirect_stdout(io.StringIO()):
            V = motion.get_method('lucaskanade')(np.where(Z[-4:] >= 10, Z[-4:], 0.))
            e = nowcasts.get_method('steps')(np.where(Z[-3:] >= 10, Z[-3:], 5.), V, LEADS, n_ens_members=24, n_cascade_levels=6, precip_thr=10., kmperpixel=1.,
                                             timestep=10, noise_method='nonparametric', vel_pert_method='bps', mask_method='incremental', seed=1, num_workers=1)
        ok = np.isfinite(e)
        p = (ok & (np.nan_to_num(e, nan=-99.) >= RAIN)).sum(0) / np.maximum(ok.sum(0), 1)
        return t, np.where(ok.any(0), np.round(250 * p), LOST).astype('u1'), None
    except Exception as x:
        return t, None, f'{type(x).__name__} {x}'[:120]

def fine(c):  # 2 km squares -> 1 km, straight lines in between
    return map_coordinates(c.reshape(160, 160).astype('f4'), [(Y - .5) / 2, (X - .5) / 2], order=1, mode='nearest') / 250

def main(out, work, keep):
    t0 = time.time(); os.makedirs(keep, exist_ok=True)
    file = sorted(glob.glob(f'{out}/*.json.gz'))[-1]; log = json.load(gzip.open(file)); M = json.load(open(f'{work}/maps.json'))
    R = log['radar']; best = M['best']; sites = log['sites']
    pic = {t: np.fromfile(f'{work}/p{t}', 'u1').reshape(N, N) for t in M['pictures']}
    dbz = lambda t: np.where(pic[t] > 0, pic[t] / 3., -10.)
    held = lambda t: f'{keep}/{best}_{t}.npz'
    new = [t for t in M['starts'] if os.path.exists(f'{work}/m{t}') and all(t - 600 * k in pic for k in range(4)) and not os.path.exists(held(t))]
    R['chance']['steps'] = {}; R['scores'] = []
    with mp.get_context('fork').Pool(min(4, os.cpu_count() or 1)) as ex: S = {t: (c, why) for t, c, why in ex.imap(steps, [(t, np.stack([dbz(t - 600 * k) for k in (3, 2, 1, 0)])) for t in new])}
    for t, (c, why) in S.items():
        if c is None:
            if why != 'hardly any echo': log['errors'].append(f'steps {t}: {why}')
        else:
            f = {}
            for s, (la, lo) in sites.items():
                la0, lo0 = sites['maroubra']; x = np.radians(lo - lo0) * 6371 * np.cos(np.radians(la)); y = np.radians(la0 - la) * 6371
                d = np.hypot(g[None] - x, g[:, None] - y); i, j = int(y + 160), int(x + 160)
                mean = lambda q, m: round(float(q[m & (q < LOST)].mean()) / 2.5, 1) if (m & (q < LOST)).any() else None
                f[s] = [[mean(q[i:i + 1, j:j + 1], np.array([[True]])), mean(q, d <= 5), mean(q, d <= 15)] for q in c]
            R['chance']['steps'][str(t)] = f
        np.savez_compressed(held(t), left=np.arange(1, LEADS + 1), now=np.packbits(pic[t] >= RAIN * 3), best=np.fromfile(f'{work}/b{t}', 'u1').reshape(LEADS, -1),
                            moved=np.packbits(np.fromfile(f'{work}/m{t}', 'u1') >= RAIN * 3), steps=np.zeros(0, 'u1') if c is None else c)
    # Score what the new pictures can settle: every 1 km square within 100 km of Maroubra where all forecasts have an answer.
    for h in sorted(glob.glob(f'{keep}/*.npz')):
        name, t = os.path.basename(h)[:-4].rsplit('_', 1); t = int(t); q = dict(np.load(h)); left = []
        now = np.unpackbits(q['now']).reshape(N, N); moved = np.unpackbits(q['moved']).reshape(LEADS, N, N)
        for k in q['left']:
            k = int(k)
            if t + 600 * k not in pic: left.append(k); continue
            y = (pic[t + 600 * k] >= RAIN * 3).astype('f4'); m = RR <= 100; st = None
            if q['steps'].size: st = q['steps'][k - 1]; m = m & (st < LOST)
            n = int(m.sum())
            if not n: continue
            err = lambda p: round(1e4 * float(((p - y)[m] ** 2).mean()), 2)
            e = {name: err(fine(q['best'][k - 1])), 'moved': err(moved[k - 1].astype('f4')), 'still': err(now.astype('f4'))}
            if st is not None: p = st / 250.; e['steps'] = err(p); e['steps-endless'] = round(e['steps'] - 1e4 * float((p * (1 - p))[m].mean()) / 23, 2)
            R['scores'].append({'from': t, 'min': 10 * k, 'squares': n, 'wet': round(1e4 * float(y[m].mean()), 1), 'error': e})
        if left and t > max(pic) - 4 * 3600: q['left'] = np.array(left); np.savez_compressed(h, **q)
        else: os.remove(h)
    with gzip.open(file, 'wt', compresslevel=9) as f: json.dump(log, f, separators=(',', ':'))
    print(f'{file}: {os.path.getsize(file) / 1024:.1f} KB | STEPS {len(R["chance"]["steps"])}/{len(new)} | map scores {len(R["scores"])} | waiting {len(glob.glob(keep + "/*.npz"))} | {time.time() - t0:.0f} s')
    for e in log['errors']:
        if e.startswith('steps'): print('::warning::' + e)
if __name__ == '__main__': main(*sys.argv[1:4])
