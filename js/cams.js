/*
 * Beach cam feed. The Randwick council cams publish a live JPEG snapshot (~every 60 s) on a CORS-open CDN.
 * The council's HLS video is restricted to their own site, so we use the snapshots.
 *
 * Reliability:
 *  - polls with cache-busting, timeout and exponential backoff
 *  - frozen detection: the snapshot's Last-Modified hasn't advanced for camFrozenAfterMs
 *  - after repeated failures or a freeze, falls back to the next cam in the list
 *  - keeps probing the preferred cam and returns to it once it is healthy again
 *  - revokes object URLs so a 24/7 page doesn't leak image memory
 */
(function () {
  'use strict';
  const SD = window.SD;

  class CamFeed {
    /**
     * @param {HTMLElement} root  element containing  img.cam-a, img.cam-b (cross-fade pair) and [data-cam-label], [data-cam-status]
     * @param {string[]} list     cam ids in preference order
     * @param {object} opts       { rotateMs: 0 = no rotation; otherwise cycles through healthy cams,
     *                            refreshMs: () => ms between polls, onImage: (id, img) => called with each new picture }
     */
    constructor(root, list, opts = {}) {
      this.root = root;
      this.list = list.filter((id) => SD.CAMS[id]);
      this.opts = opts;
      this.imgs = [root.querySelector('.cam-a'), root.querySelector('.cam-b')];
      this.front = 0;
      this.urls = [null, null];
      this.idx = 0; // currently shown cam
      this.health = {}; // id -> { fails, lastImageTime, lastChange, frozen, lastOk }
      this.list.forEach((id) => (this.health[id] = { fails: 0, lastImageTime: 0, lastChange: 0, frozen: false, lastOk: 0 }));
      this.timer = null;
      this.lastRotate = Date.now();
      this.poll = this.poll.bind(this);
    }

    start() { this.poll(); return this; }
    get current() { return this.list[this.idx]; }

    async fetchSnapshot(id) {
      const res = await SD.fetchWithTimeout(SD.camUrl(id) + '?t=' + Date.now(), {}, 20000);
      const type = res.headers.get('Content-Type') || '';
      const lm = Date.parse(res.headers.get('Last-Modified') || '') || 0;
      const blob = await res.blob();
      if (!/image/.test(type) || blob.size < 5000) throw new Error('not an image (' + blob.size + ' bytes)');
      return { blob, lm };
    }

    async show(blob) {
      const url = URL.createObjectURL(blob);
      const back = 1 - this.front;
      const img = this.imgs[back];
      img.src = url;
      try { await img.decode(); } catch (e) { URL.revokeObjectURL(url); throw new Error('decode failed'); }
      img.classList.add('on');
      this.imgs[this.front].classList.remove('on');
      // Revoke the old image a bit after the fade finishes.
      const old = this.urls[this.front];
      setTimeout(() => { if (old) URL.revokeObjectURL(old); }, 2000);
      this.urls[back] = url;
      this.front = back;
    }

    healthy(id) {
      const h = this.health[id];
      return h.fails < 3 && !h.frozen;
    }

    async probe(id) {
      const h = this.health[id];
      const snap = await this.fetchSnapshot(id);
      const now = Date.now();
      h.fails = 0;
      h.lastOk = now;
      const imageTime = snap.lm || now;
      if (imageTime > h.lastImageTime) { h.lastImageTime = imageTime; h.lastChange = now; }
      // Different CDN edges serve slightly different ages; we only care whether it ever advances.
      h.frozen = now - h.lastImageTime > SD.config.camFrozenAfterMs && now - h.lastChange > SD.config.camFrozenAfterMs;
      return snap;
    }

    // One poll at a time, so an extra kick (cam brought on screen) can't start a second timer chain.
    async poll() {
      if (this.polling) return;
      this.polling = true;
      try { await this.pollOnce(); } finally { this.polling = false; }
    }

    // Working right now: used to decide whether to leave this cam on screen.
    ok() { const h = this.health[this.current]; return h.lastOk > 0 && !h.frozen && h.fails < 3 && !this.allDown; }

    async pollOnce() {
      clearTimeout(this.timer);
      let delay = this.opts.refreshMs ? this.opts.refreshMs() : SD.config.camRefreshMs;
      const id = this.current;
      const h = this.health[id];
      try {
        // Rotation mode: move on to the next healthy cam every rotateMs.
        if (this.opts.rotateMs && Date.now() - this.lastRotate > this.opts.rotateMs) {
          this.lastRotate = Date.now();
          const next = this.nextHealthy(this.idx);
          if (next >= 0 && next !== this.idx) { this.idx = next; return this.pollOnce(); }
        }
        // Not rotating and not on the preferred cam: check whether the preferred one recovered (every ~5 min).
        if (!this.opts.rotateMs && this.idx !== 0 && Date.now() - (this.lastPreferredProbe || 0) > 5 * 60e3) {
          this.lastPreferredProbe = Date.now();
          try {
            const snap = await this.probe(this.list[0]);
            if (!this.health[this.list[0]].frozen) { this.idx = 0; await this.show(snap.blob); this.render(); this.timer = setTimeout(this.poll, delay); return; }
          } catch (e) { this.health[this.list[0]].fails++; }
        }
        const snap = await this.probe(id);
        if (h.frozen) throw new Error('frozen');
        await this.show(snap.blob);
        this.allDown = 0;
        if (this.opts.onImage) { try { this.opts.onImage(id, this.imgs[this.front]); } catch (e) { SD.health.error(e, 'crowd ' + id); } }
      } catch (e) {
        if (e.message !== 'frozen') h.fails++;
        SD.health.error(e, 'cam ' + id);
        if (!this.healthy(id)) {
          const next = this.nextHealthy(this.idx);
          if (next >= 0) { this.idx = next; delay = 500; this.allDown = 0; }
          else {
            // Every cam is failing: stay put, try the next cam on each slow retry (30 s → 5 min).
            this.allDown = (this.allDown || 0) + 1;
            delay = Math.min(5 * 60e3, 15e3 * 2 ** Math.min(this.allDown, 5));
            this.idx = (this.idx + 1) % this.list.length;
            this.health[this.current].fails = 2; // one more failure marks it unhealthy again
          }
        } else {
          delay = 10e3 * h.fails;
        }
      }
      this.render();
      this.timer = setTimeout(this.poll, delay);
    }

    // Index of the next healthy cam after `from`, or -1 if none is healthy.
    nextHealthy(from) {
      for (let k = 1; k <= this.list.length; k++) {
        const i = (from + k) % this.list.length;
        if (this.healthy(this.list[i])) return i;
      }
      return -1;
    }

    render() {
      const id = this.current, h = this.health[id];
      const label = this.root.querySelector('[data-cam-label]');
      const status = this.root.querySelector('[data-cam-status]');
      if (label) label.textContent = SD.CAMS[id] + (this.idx !== 0 && !this.opts.rotateMs ? ' (backup)' : '');
      const age = h.lastImageTime ? Date.now() - h.lastImageTime : Infinity;
      let text, cls;
      if (!h.lastOk) { text = h.fails ? 'cam offline · retrying' : 'connecting…'; cls = 'bad'; }
      else if (h.frozen) { text = 'frozen · ' + SD.fmtAge(age); cls = 'bad'; }
      else if (h.fails) { text = 'reconnecting · ' + SD.fmtAge(age); cls = 'warn'; }
      else if (age > 3 * 60e3) { text = 'image ' + SD.fmtAge(age); cls = 'warn'; }
      else { text = 'live · ' + SD.fmtTime(h.lastImageTime); cls = 'ok'; }
      if (status) { status.textContent = text; status.className = 'cam-status ' + cls; }
      this.root.classList.toggle('cam-down', !h.lastOk || h.frozen);
    }
  }

  SD.CamFeed = CamFeed;
  // Re-render cam status text on the global tick so "image 4 min ago" keeps counting.
  SD.camFeeds = [];
  SD.addCam = (root, list, opts) => { const f = new CamFeed(root, list, opts).start(); SD.camFeeds.push(f); return f; };
  SD.onTick(() => SD.camFeeds.forEach((f) => f.render()));
})();
