/* Scripture lookup, sound effects and snowfall. */

/* ───────── Scripture: the verse behind each answer, in the player's translation ─────────
   The King James text ships with the game (js/verses.js). Every other translation is
   read live from the bolls.life Bible API and falls back to KJV if it cannot load.
   The NIV is the exception: see the note in get(). */
window.BQScripture = (function () {
  "use strict";
  const TRANSLATIONS = [
    { id: "KJV", name: "King James Version (KJV)" },
    { id: "NKJV", name: "New King James Version (NKJV)" },
    { id: "NIV", name: "New International Version (NIV)" },
    { id: "ESV", name: "English Standard Version (ESV)" },
    { id: "NLT", name: "New Living Translation (NLT)" },
    { id: "NASB", name: "New American Standard Bible (NASB)" },
    { id: "CSB17", name: "Christian Standard Bible (CSB)", short: "CSB" },
    { id: "ERV", name: "Easy-to-Read Version (ERV)" },
    { id: "BSB", name: "Berean Standard Bible (BSB)" },
    { id: "WEB", name: "World English Bible (WEB)" },
    { id: "HEB", name: "Hebrew (עברית)", short: "Hebrew" }
  ];
  /* Hebrew Bibles number a few chapters one verse differently from English ones */
  const HEBREW_SHIFT = { "Isaiah 9": -1, "Micah 5": -1 };
  const chapters = new Map();

  function clean(s) {
    return String(s).replace(/<S>\d+<\/S>/g, "").replace(/<sup>.*?<\/sup>/g, "").replace(/<[^>]+>/g, " ")
      .replace(/\[\s*\d+\s*\]/g, "").replace(/[\u24B6-\u24E9]/g, "").replace(/\[ /g, "[")
      .replace(/\s+/g, " ").replace(/ ([,.;:!?])/g, "$1").trim();
  }

  function chapter(code, book, ch) {
    const key = code + "/" + book + "/" + ch;
    if (!chapters.has(key)) {
      const ctl = new AbortController();
      const timer = setTimeout(function () { ctl.abort(); }, 7000);
      const p = fetch("https://bolls.life/get-text/" + code + "/" + book + "/" + ch + "/", { signal: ctl.signal })
        .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        .finally(function () { clearTimeout(timer); });
      p.catch(function () { chapters.delete(key); });
      chapters.set(key, p);
    }
    return chapters.get(key);
  }

  function short(id) {
    const t = TRANSLATIONS.find(function (x) { return x.id === id; });
    return t ? (t.short || t.id) : id;
  }

  /* resolves to {text, label, rtl, fallback?}; never rejects */
  function get(ref, id) {
    const kjv = { text: (window.BQ_KJV || {})[ref] || "", label: "KJV", rtl: false };
    if (!id || id === "KJV") return Promise.resolve(kjv);
    const p = BQ.parseRef(ref);
    if (!p) return Promise.resolve(kjv);
    if (id === "NIV") {
      /* The NIV's publisher does not license its text to free apps, so the game shows
         the KJV and links to the verse on Bible Gateway, which is licensed to show it. */
      return Promise.resolve(Object.assign({
        link: "https://www.biblegateway.com/passage/?search=" + encodeURIComponent(ref) + "&version=NIV",
        linkText: "Read " + ref + " in the NIV"
      }, kjv));
    }
    let code = id, from = p.from, to = p.to, rtl = false;
    if (id === "HEB") {
      rtl = true;
      code = p.book <= 39 ? "WLC" : "DHNT";
      const shift = p.book <= 39 ? (HEBREW_SHIFT[p.name + " " + p.ch] || 0) : 0;
      from += shift; to += shift;
    }
    return chapter(code, p.book, p.ch).then(function (verses) {
      const picked = verses.filter(function (v) { return v.verse >= from && v.verse <= to; });
      const text = picked.map(function (v) { return clean(v.text); }).join(" ");
      if (!text) throw new Error("empty");
      return { text: text, label: short(id), rtl: rtl };
    }).catch(function () {
      return Object.assign({ fallback: short(id) }, kjv);
    });
  }

  return { TRANSLATIONS: TRANSLATIONS, get: get, short: short };
})();

/* ───────── Sound: small bell-like tones made in the browser, no audio files ───────── */
window.BQSound = (function () {
  "use strict";
  let ctx = null, enabled = true;

  function ac() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch (e) { return null; }
    }
    if (ctx.state === "suspended") ctx.resume().catch(function () { /* waits for a tap */ });
    return ctx;
  }

  function bell(freq, at, len, vol, type) {
    const c = ac();
    if (!c || !enabled) return;
    const t = c.currentTime + (at || 0);
    [[1, 1], [2.76, 0.22], [5.4, 0.08]].forEach(function (partial) {
      const o = c.createOscillator(), g = c.createGain();
      o.type = type || "sine";
      o.frequency.value = freq * partial[0];
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime((vol || 0.16) * partial[1], t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (len || 0.6));
      o.connect(g); g.connect(c.destination);
      o.start(t); o.stop(t + (len || 0.6) + 0.05);
    });
  }

  return {
    set: function (on) { enabled = !!on; },
    unlock: function () { ac(); },
    tap: function () { bell(880, 0, 0.12, 0.08); },
    join: function () { bell(1175, 0, 0.3, 0.1); },
    tick: function () { bell(1568, 0, 0.09, 0.05); },
    question: function () { bell(659, 0, 0.5, 0.1); bell(988, 0.12, 0.6, 0.1); },
    correct: function () { bell(784, 0, 0.5); bell(988, 0.1, 0.5); bell(1319, 0.2, 0.9); },
    wrong: function () { bell(196, 0, 0.5, 0.14, "triangle"); bell(165, 0.14, 0.6, 0.14, "triangle"); },
    gift: function () { bell(1047, 0, 0.3); bell(1568, 0.08, 0.7); },
    win: function () { [784, 988, 1175, 1568, 1175, 1568, 1976].forEach(function (f, i) { bell(f, i * 0.14, 0.9, 0.14); }); }
  };
})();

/* ───────── Snow: layered flakes on a canvas behind the game ───────── */
window.BQSnow = (function () {
  "use strict";
  const DENSITY = { off: 0, gentle: 1, heavy: 2.6 };
  let canvas, g, flakes = [], level = "gentle", w = 0, h = 0, dpr = 1, running = false, last = 0;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth; h = window.innerHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    seed();
  }
  function seed() {
    const want = Math.round(Math.min(260, (w * h) / 9000) * DENSITY[level]);
    flakes = [];
    for (let i = 0; i < want; i++) flakes.push(flake(true));
  }
  function flake(anywhere) {
    const depth = Math.random();
    return {
      x: Math.random() * w, y: anywhere ? Math.random() * h : -8,
      r: 0.8 + depth * 2.6, v: 14 + depth * 46, sway: 8 + Math.random() * 22,
      phase: Math.random() * 6.28, a: 0.35 + depth * 0.6
    };
  }
  function draw(now) {
    if (!running) return;
    requestAnimationFrame(draw);
    const dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    g.clearRect(0, 0, w, h);
    g.fillStyle = "#fff";
    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      f.y += f.v * dt;
      f.phase += dt * 0.9;
      const x = f.x + Math.sin(f.phase) * f.sway;
      if (f.y > h + 8) flakes[i] = flake(false);
      g.globalAlpha = f.a;
      g.beginPath();
      g.arc(x, f.y, f.r, 0, 6.2832);
      g.fill();
    }
    g.globalAlpha = 1;
  }
  function refresh() {
    const calm = document.documentElement.dataset.calm === "1";
    const should = level !== "off" && !document.hidden;
    seed();
    if (calm) {            /* a still scattering instead of falling snow */
      running = false;
      g.clearRect(0, 0, w, h);
      g.fillStyle = "#fff";
      flakes.forEach(function (f) { g.globalAlpha = f.a * 0.7; g.beginPath(); g.arc(f.x, f.y, f.r, 0, 6.2832); g.fill(); });
      g.globalAlpha = 1;
      return;
    }
    if (should && !running) { running = true; last = performance.now(); requestAnimationFrame(draw); }
    if (!should) { running = false; g.clearRect(0, 0, w, h); }
  }
  return {
    init: function (el) {
      canvas = el; g = canvas.getContext("2d");
      resize();
      window.addEventListener("resize", function () { resize(); refresh(); });
      document.addEventListener("visibilitychange", refresh);
      refresh();
    },
    set: function (lv) { level = DENSITY[lv] == null ? "gentle" : lv; if (canvas) refresh(); }
  };
})();
