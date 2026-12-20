/* Bible Quiz game engine.
   One HostGame runs on the party leader's device (or alone, for a solo run). It owns the
   rules: which questions, the timer, checking answers, scoring and every game mode.
   It turns its private state into a public "snapshot" that every phone draws from. */
window.BQEngine = (function () {
  "use strict";
  const BANK = BQ.bank;

  const MODES = {
    classic: { name: "Classic", blurb: "Everyone answers the same question. Faster correct answers score more." },
    gifts: { name: "Gift Grab", blurb: "Answer right, then pick a wrapped gift. It might be gold. It might be coal." },
    race: { name: "Road to Bethlehem", blurb: "Each right answer moves you along the road. First to the manger wins." },
    candles: { name: "Last Light", blurb: "Three candles each. A wrong answer blows one out. Be the last one lit." },
    teams: { name: "Shepherds vs Wise Men", blurb: "Two teams. Your points help your whole team." }
  };

  const GIFTS = [
    { k: "gold", name: "Gold", text: "+500 points", w: 22 },
    { k: "frank", name: "Frankincense", text: "+350 points", w: 22 },
    { k: "myrrh", name: "Myrrh", text: "+200 points", w: 20 },
    { k: "star", name: "Star of Bethlehem", text: "This question's points are doubled", w: 12 },
    { k: "share", name: "Generous Heart", text: "You and the player in last place each get +250", w: 10 },
    { k: "sleigh", name: "Sleigh Ride", text: "You swap scores with the player just ahead of you", w: 8 },
    { k: "coal", name: "Lump of Coal", text: "You lose 150 points", w: 6 }
  ];
  const GIFT_BY_KEY = {};
  GIFTS.forEach(function (g) { GIFT_BY_KEY[g.k] = g; });

  const DEFAULT_CFG = { mode: "classic", count: 10, diff: "mixed", time: 20, hostPlays: true, typing: true, auto: false, custom: null };
  const DIFF_LETTER = { easy: "e", normal: "n", hard: "h" };
  const MAX_PLAYERS = 60;
  const AUTO_MS = 12000;

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* ---- typed answers: forgiving about capitals, spaces and small spelling slips ---- */
  function norm(s) {
    return String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]/g, "").replace(/^\s*the\s+/, "").replace(/\s+/g, "");
  }
  function lev(a, b) {
    const m = a.length, n = b.length;
    let prev = [];
    for (let j = 0; j <= n; j++) prev[j] = j;
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[n];
  }
  function typedOk(input, accepted) {
    const x = norm(input);
    if (!x) return false;
    return accepted.some(function (t) {
      const y = norm(t);
      if (x === y) return true;
      const tol = y.length >= 10 ? 2 : y.length >= 7 ? 1 : 0;
      return tol > 0 && Math.abs(x.length - y.length) <= tol && lev(x, y) <= tol;
    });
  }

  function poolFor(cfg) {
    return BANK.filter(function (q) {
      return (cfg.diff === "mixed" || q.d === DIFF_LETTER[cfg.diff]) && (cfg.typing || !q.typed);
    });
  }

  function pickQuestions(cfg) {
    if (cfg.custom && cfg.custom.length) {
      return shuffle(cfg.custom.filter(function (id) { return !!BANK[id]; }).slice());
    }
    const pool = shuffle(poolFor(cfg));
    const n = cfg.count > 0 ? Math.min(cfg.count, pool.length) : pool.length;
    let chosen;
    if (cfg.diff === "mixed" && cfg.count > 0) {
      /* a mixed match warms up: easy first, then normal, then hard */
      const by = { e: [], n: [], h: [] };
      pool.forEach(function (q) { by[q.d].push(q); });
      const nh = Math.round(n * 0.2), nn = Math.round(n * 0.4), ne = n - nh - nn;
      chosen = by.e.slice(0, ne).concat(by.n.slice(0, nn), by.h.slice(0, nh));
    } else {
      chosen = pool.slice(0, n);
    }
    return chosen.map(function (q) { return q.id; });
  }

  function newPlayer(id, n, av) {
    return { id: id, n: n, av: av, s: 0, st: 0, ok: 0, l: 0, pos: 0, tm: 0, out: 0, seen: Date.now(), gone: false, ans: null, r: null };
  }

  class HostGame {
    constructor(o) {
      this.onState = o.onState;
      if (o.restore) {
        const d = o.restore;
        Object.assign(this, d);
        this.P = new Map(d.P.map(function (p) { p.seen = Date.now(); return [p.id, p]; }));
        this.kicked = new Set(d.kicked);
      } else {
        this.code = o.code || "";
        this.hostId = o.hostId;
        this.solo = !!o.solo;
        this.cfg = Object.assign({}, DEFAULT_CFG, o.cfg);
        this.P = new Map();
        this.kicked = new Set();
        this.ph = "lobby";
        this.seq = 0;
        this.qi = -1;
        this.list = [];
        this.ord = [];
        this.qStart = 0;
        this.revStart = 0;
        this.rev = null;
        this.ep = Date.now();
        this.goal = 0;
      }
      this.closeAt = 0;
      const self = this;
      this.iv = setInterval(function () { self.tick(); }, 200);
    }

    /* everything needed to carry on after the leader's page reloads */
    dump() {
      return {
        code: this.code, hostId: this.hostId, solo: this.solo, cfg: this.cfg, P: Array.from(this.P.values()),
        kicked: Array.from(this.kicked), ph: this.ph, seq: this.seq, qi: this.qi, list: this.list, ord: this.ord,
        qStart: this.qStart, revStart: this.revStart, rev: this.rev, ep: this.ep, goal: this.goal
      };
    }
    stop() { clearInterval(this.iv); }

    lead() { return this.solo ? 1500 : 3500; }
    dur() { return (this.cfg.time || 0) * 1000; }
    grace() { return this.solo ? 150 : 1200; }

    snap() {
      const now = Date.now(), self = this, showR = this.ph === "rev" || this.ph === "end";
      const c = this.cfg;
      const s = {
        v: 1, bank: BQ.version, h: this.hostId, code: this.code, ts: now, ep: this.ep, seq: ++this.seq,
        ph: this.ph, solo: this.solo ? 1 : 0, qi: this.qi, qn: this.list.length, goal: this.goal,
        cfg: { mode: c.mode, count: c.count, diff: c.diff, time: c.time, hostPlays: c.hostPlays, typing: c.typing, auto: c.auto, customN: c.custom ? c.custom.length : 0 },
        kick: Array.from(this.kicked),
        P: Array.from(this.P.values()).map(function (p) {
          const o = {
            id: p.id, n: p.n, av: p.av, s: p.s, st: p.st, ok: p.ok, l: p.l, pos: p.pos, tm: p.tm, out: p.out,
            on: self.solo || p.id === self.hostId || (!p.gone && now - p.seen < 15000) ? 1 : 0,
            a: p.ans ? 1 : 0
          };
          if (showR && p.r) o.r = p.r;
          return o;
        })
      };
      if (this.ph === "q" || this.ph === "rev") {
        s.qid = this.list[this.qi];
        s.ord = this.ord;
        s.lead = this.lead();
        s.dur = this.dur();
        s.el = now - this.qStart;
      }
      if (this.ph === "rev") {
        s.rev = this.rev;
        if (c.auto) s.autoIn = Math.max(0, AUTO_MS - (now - this.revStart));
      }
      return s;
    }
    emit() { if (this.onState) this.onState(this.snap()); }

    setCfg(patch) {
      if (this.ph !== "lobby") return;
      Object.assign(this.cfg, patch);
      this.emit();
    }

    handle(a) {
      if (!a || typeof a !== "object" || typeof a.id !== "string") return;
      const now = Date.now();
      let p = this.P.get(a.id);
      if (a.t === "join") {
        if (this.kicked.has(a.id)) return;
        const name = this.cleanName(a.n, a.id);
        const av = typeof a.av === "string" ? a.av.slice(0, 8) : "⭐";
        if (!p) {
          if (this.P.size >= MAX_PLAYERS) return;
          p = newPlayer(a.id, name, av);
          if (this.ph !== "lobby") this.seatLate(p);
          this.P.set(a.id, p);
          this.emit();
        } else {
          p.seen = now;
          const back = p.gone;
          p.gone = false;
          if (back || (this.ph === "lobby" && (p.n !== name || p.av !== av))) {
            if (this.ph === "lobby") { p.n = name; p.av = av; }
            this.emit();
          }
        }
        return;
      }
      if (!p) return;
      p.seen = now;
      if (a.t === "leave") {
        if (this.ph === "lobby") this.P.delete(a.id); else p.gone = true;
        this.emit();
        this.maybeCloseEarly();
      } else if (a.t === "ans") {
        if (this.ph !== "q" || a.qi !== this.qi || p.ans || p.out) return;
        const hostMs = now - this.qStart - this.lead();
        if (hostMs < -400) return;
        const q = BANK[this.list[this.qi]];
        const d = this.dur();
        let ms = Math.max(0, hostMs);
        if (typeof a.ms === "number" && isFinite(a.ms)) ms = Math.min(Math.max(a.ms, ms - 3000, 0), ms);
        if (d > 0) ms = Math.min(ms, d);
        const ans = { c: null, txt: "", ms: ms, ok: false };
        if (q.typed) {
          ans.txt = String(a.txt || "").slice(0, 60);
          ans.ok = typedOk(ans.txt, q.t);
        } else {
          ans.c = a.c === 0 || a.c === 1 || a.c === 2 || a.c === 3 ? a.c : -1;
          ans.ok = ans.c === 0;
        }
        p.ans = ans;
        this.emit();
        this.maybeCloseEarly();
      } else if (a.t === "gift") {
        if (this.ph !== "rev" || a.qi !== this.qi || !p.r || p.r.g !== 1) return;
        this.gift(p, a.pick === 1 || a.pick === 2 ? a.pick : 0);
        this.emit();
      }
    }

    cleanName(n, id) {
      let name = String(n || "").replace(/\s+/g, " ").trim().slice(0, 16) || "Player";
      const taken = new Set();
      this.P.forEach(function (p) { if (p.id !== id) taken.add(p.n.toLowerCase()); });
      let out = name, k = 2;
      while (taken.has(out.toLowerCase())) out = name.slice(0, 14) + " " + k++;
      return out;
    }

    seatLate(p) {
      if (this.cfg.mode === "candles") p.l = 3;
      if (this.cfg.mode === "teams") {
        let a = 0, b = 0;
        this.P.forEach(function (x) { if (x.tm === 0) a++; else b++; });
        p.tm = a <= b ? 0 : 1;
      }
    }

    kick(id) {
      if (id === this.hostId || !this.P.has(id)) return;
      this.P.delete(id);
      this.kicked.add(id);
      this.emit();
      this.maybeCloseEarly();
    }

    /* the leader joins or leaves the player list when "Leader plays too" is switched */
    setHostPlayer(on, n, av) {
      if (this.ph !== "lobby") return;
      if (on) { if (!this.P.has(this.hostId)) this.P.set(this.hostId, newPlayer(this.hostId, this.cleanName(n, this.hostId), av)); }
      else this.P.delete(this.hostId);
      this.cfg.hostPlays = !!on;
      this.emit();
    }

    start() {
      if (this.ph !== "lobby" || !this.P.size) return false;
      const list = pickQuestions(this.cfg);
      if (!list.length) return false;
      this.list = list;
      const mode = this.cfg.mode;
      const order = shuffle(Array.from(this.P.values()));
      order.forEach(function (p, i) {
        p.s = 0; p.st = 0; p.ok = 0; p.pos = 0; p.out = 0; p.ans = null; p.r = null;
        p.l = mode === "candles" ? 3 : 0;
        p.tm = mode === "teams" ? i % 2 : 0;
      });
      this.goal = mode === "race" ? list.length * 2 : 0;
      this.beginQ(0);
      return true;
    }

    beginQ(i) {
      this.qi = i;
      const q = BANK[this.list[i]];
      this.ord = q.typed ? [] : shuffle([0, 1, 2, 3]);
      this.P.forEach(function (p) { p.ans = null; p.r = null; });
      this.ph = "q";
      this.qStart = Date.now();
      this.rev = null;
      this.closeAt = 0;
      this.emit();
    }

    /* once every connected player has answered there is nothing left to wait for */
    maybeCloseEarly() {
      if (this.ph !== "q" || this.closeAt) return;
      const now = Date.now(), self = this;
      let waiting = 0, active = 0;
      this.P.forEach(function (p) {
        if (p.out) return;
        const on = self.solo || p.id === self.hostId || (!p.gone && now - p.seen < 15000);
        if (!on) return;
        active++;
        if (!p.ans) waiting++;
      });
      if (active > 0 && waiting === 0) this.closeAt = now + (this.solo ? 250 : 700);
    }

    tick() {
      const now = Date.now();
      if (this.ph === "q") {
        if (this.closeAt && now >= this.closeAt) return this.close();
        const d = this.dur();
        if (d > 0 && now - this.qStart - this.lead() >= d + this.grace()) return this.close();
      } else if (this.ph === "rev" && this.cfg.auto && now - this.revStart >= AUTO_MS) {
        this.next();
      }
    }

    close() {
      if (this.ph !== "q") return;
      const q = BANK[this.list[this.qi]], d = this.dur(), mode = this.cfg.mode, self = this;
      const dist = [0, 0, 0, 0];
      let okN = 0, n = 0;
      this.P.forEach(function (p) {
        if (p.out) { p.r = null; return; }
        n++;
        const a = p.ans, ok = !!(a && a.ok);
        if (a && a.c != null && a.c >= 0) dist[a.c]++;
        let pts = 0, steps = 0, lost = 0;
        if (ok) {
          okN++; p.ok++; p.st++;
          const frac = d > 0 ? Math.min(1, a.ms / d) : 0;
          pts = Math.round(1000 * (1 - frac / 2)) + Math.min(p.st - 1, 5) * 100;
          if (mode === "race") {
            steps = d > 0 ? (frac < 1 / 3 ? 3 : frac < 2 / 3 ? 2 : 1) : 2;
            p.pos = Math.min(self.goal, p.pos + steps);
          }
        } else {
          p.st = 0;
          if (mode === "candles") {
            p.l = Math.max(0, p.l - 1); lost = 1;
            if (p.l === 0) p.out = self.qi + 1;
          }
        }
        p.s += pts;
        p.r = { ok: ok ? 1 : 0, pts: pts, c: a ? (a.c != null ? a.c : -1) : -2, txt: a ? a.txt : "", steps: steps, lost: lost, st: p.st, g: mode === "gifts" && ok ? 1 : 0 };
      });
      this.rev = { ci: q.typed ? -1 : 0, ans: q.typed ? q.t[0] : q.a[0], dist: dist, okN: okN, n: n };
      this.ph = "rev";
      this.revStart = Date.now();
      this.emit();
    }

    gift(p, pick) {
      let roll = Math.random() * GIFTS.reduce(function (t, g) { return t + g.w; }, 0), g = GIFTS[0];
      for (let i = 0; i < GIFTS.length; i++) { roll -= GIFTS[i].w; if (roll <= 0) { g = GIFTS[i]; break; } }
      const others = Array.from(this.P.values()).filter(function (x) { return x.id !== p.id; });
      let d = 0, note = "";
      if (g.k === "gold") d = 500;
      else if (g.k === "frank") d = 350;
      else if (g.k === "myrrh") d = 200;
      else if (g.k === "star") d = p.r.pts;
      else if (g.k === "coal") d = -Math.min(150, p.s);
      else if (g.k === "share") {
        d = 250;
        const last = others.sort(function (a, b) { return a.s - b.s; })[0];
        if (last && last.s <= p.s) { last.s += 250; note = last.n; }
      } else if (g.k === "sleigh") {
        const ahead = others.filter(function (x) { return x.s > p.s; }).sort(function (a, b) { return a.s - b.s; })[0];
        if (ahead) { d = ahead.s - p.s; ahead.s = p.s; note = ahead.n; }
        else d = 300;
      }
      p.s += d;
      p.r.g = { k: g.k, d: d, pick: pick, note: note };
    }

    next() {
      if (this.ph !== "rev") return;
      const self = this, mode = this.cfg.mode;
      this.P.forEach(function (p) { if (p.r && p.r.g === 1) self.gift(p, Math.floor(Math.random() * 3)); });
      const ps = Array.from(this.P.values());
      let done = this.qi + 1 >= this.list.length;
      if (mode === "race" && ps.some(function (p) { return p.pos >= self.goal; })) done = true;
      if (mode === "candles") {
        const alive = ps.filter(function (p) { return !p.out; }).length;
        if (alive === 0 || (ps.length > 1 && alive <= 1)) done = true;
      }
      if (done) this.end(); else this.beginQ(this.qi + 1);
    }

    skip() { if (this.ph === "q") this.close(); }
    end() { this.ph = "end"; this.emit(); }

    toLobby() {
      const self = this;
      Array.from(this.P.values()).forEach(function (p) {
        if (p.gone) { self.P.delete(p.id); return; }
        p.s = 0; p.st = 0; p.ok = 0; p.pos = 0; p.out = 0; p.l = 0; p.ans = null; p.r = null;
      });
      this.ph = "lobby"; this.qi = -1; this.list = []; this.rev = null;
      this.emit();
    }
  }

  /* ---- shared by every phone: turn a snapshot into standings ---- */
  function rank(S) {
    const mode = S.cfg.mode, P = S.P.slice();
    P.sort(function (a, b) {
      if (mode === "race") return (b.pos - a.pos) || (b.s - a.s);
      if (mode === "candles") return ((b.out || 1e9) - (a.out || 1e9)) || (b.l - a.l) || (b.s - a.s);
      return b.s - a.s;
    });
    return P;
  }
  function teams(S) {
    return [0, 1].map(function (tm) {
      const m = S.P.filter(function (p) { return p.tm === tm; });
      const total = m.reduce(function (t, p) { return t + p.s; }, 0);
      return { tm: tm, name: tm === 0 ? "Shepherds" : "Wise Men", av: tm === 0 ? "🐑" : "👑", n: m.length, avg: m.length ? Math.round(total / m.length) : 0 };
    });
  }

  return { HostGame: HostGame, MODES: MODES, GIFTS: GIFT_BY_KEY, DEFAULT_CFG: DEFAULT_CFG, rank: rank, teams: teams, poolFor: poolFor, typedOk: typedOk };
})();
