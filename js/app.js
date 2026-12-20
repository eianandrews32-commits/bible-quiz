/* Bible Quiz screens and flow.
   Every screen is drawn from the latest game snapshot (see engine.js). The leader's
   device and a solo run make their own snapshots; players receive them over net.js. */
(function () {
  "use strict";
  const E = BQEngine, Sound = BQSound, Scripture = BQScripture, BANK = BQ.bank;
  const AVATARS = ["⭐", "🎄", "🔔", "🕯️", "🐑", "🐪", "🎁", "❄️", "👑", "🕊️", "⛄", "🦌", "🧣", "🍪", "🎺", "🌙"];
  const SHAPES = [
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l2.9 6.6 7.1.7-5.4 4.8 1.6 7L12 17.4 5.8 21.1l1.6-7L2 9.3l7.1-.7z"/></svg>',
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l5 7h-3l4 6h-4l4 5H6l4-5H6l4-6H7z"/></svg>',
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22a2.5 2.5 0 0 0 2.4-2H9.6A2.5 2.5 0 0 0 12 22zm7-5v1H5v-1l2-2v-5a5 5 0 0 1 4-4.9V4a1 1 0 0 1 2 0v1.1A5 5 0 0 1 17 10v5z"/></svg>',
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l10 10-10 10L2 12z"/></svg>'
  ];
  const GIFT_ICON = { gold: "🪙", frank: "🏺", myrrh: "🌿", star: "🌟", share: "💛", sleigh: "🛷", coal: "🪨" };
  const COUNTS = [5, 10, 15, 20, 25, 30];
  const TIMES = [10, 15, 20, 30, 45];
  const DIFFS = [["easy", "Easy"], ["normal", "Normal"], ["hard", "Hard"], ["mixed", "Mixed"]];

  /* ───────── small helpers ───────── */
  function h(tag, attrs) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v == null || v === false) continue;
        if (k === "class") el.className = v;
        else if (k === "html") el.innerHTML = v;            /* only ever our own SVG strings */
        else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), v);
        else if (typeof v !== "string" && k in el) el[k] = v;
        else el.setAttribute(k, v === true ? "" : v);
      }
    }
    for (let i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, kid) {
    if (kid == null || kid === false) return;
    if (Array.isArray(kid)) { kid.forEach(function (k) { add(el, k); }); return; }
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  function box(storage) {
    return {
      get: function (k, d) { try { const v = storage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
      set: function (k, v) { try { storage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
      del: function (k) { try { storage.removeItem(k); } catch (e) { /* private mode */ } }
    };
  }
  let local, session;
  try { local = box(window.localStorage); session = box(window.sessionStorage); }
  catch (e) { const none = { getItem: function () { return null; }, setItem: function () {}, removeItem: function () {} }; local = box(none); session = box(none); }

  const fmt = function (n) { return Number(n || 0).toLocaleString("en-US"); };
  const fmtCode = function (s) { const d = String(s || "").replace(/\D/g, "").slice(0, 6); return d.length > 3 ? d.slice(0, 3) + " " + d.slice(3) : d; };
  const ordinal = function (n) { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
  const plural = function (n, word) { return n + " " + word + (n === 1 ? "" : "s"); };

  function profile() { return Object.assign({ name: "", av: AVATARS[0] }, local.get("bq.profile", {})); }
  function saveProfile(patch) { local.set("bq.profile", Object.assign(profile(), patch)); }
  function settings() { return Object.assign({ trans: "KJV", sound: true, snow: "gentle", big: false, calm: false }, local.get("bq.settings", {})); }
  function saveSettings(patch) { local.set("bq.settings", Object.assign(settings(), patch)); applySettings(); }
  function applySettings() {
    const s = settings(), root = document.documentElement;
    root.dataset.big = s.big ? "1" : "0";
    root.dataset.calm = s.calm ? "1" : "0";
    Sound.set(s.sound);
    BQSnow.set(s.snow);
  }
  function pid() {
    let id = session.get("bq.pid", null);
    if (!id) { id = "p" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); session.set("bq.pid", id); }
    return id;
  }

  let toastTimer = 0;
  function toast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("show"); }, 4200);
  }

  /* ───────── modal ───────── */
  function openModal(title, body, opts) {
    closeModal();
    const rootEl = document.getElementById("modal-root");
    const dialog = h("div", { class: "modal" + (opts && opts.wide ? " wide" : ""), role: "dialog", "aria-modal": "true", "aria-label": title },
      h("header", { class: "modal-head" }, h("h2", null, title), h("button", { class: "btn ghost small", type: "button", onclick: closeModal }, "Close")),
      h("div", { class: "modal-body" }, body),
      opts && opts.foot ? h("footer", { class: "modal-foot" }, opts.foot) : null);
    const shade = h("div", { class: "shade", onclick: function (e) { if (e.target === shade) closeModal(); } }, dialog);
    rootEl.append(shade);
    const first = dialog.querySelector("input, select, button.primary");
    if (first && !(opts && opts.noFocus)) first.focus();
  }
  function closeModal() { document.getElementById("modal-root").replaceChildren(); }
  function confirmBox(title, text, yes, onYes) {
    openModal(title, h("p", null, text), {
      foot: [h("button", { class: "btn ghost", type: "button", onclick: closeModal }, "Stay"),
        h("button", { class: "btn berry", type: "button", onclick: function () { closeModal(); onYes(); } }, yes)]
    });
  }

  /* ───────── controls ───────── */
  function setPressed(row, v) {
    row.querySelectorAll("[data-v]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === String(v))); });
  }
  function seg(label, opts, value, onPick) {
    const row = h("div", { class: "seg", role: "group", "aria-label": label });
    opts.forEach(function (o) {
      row.append(h("button", { type: "button", class: "seg-btn", "data-v": String(o[0]), "aria-pressed": String(o[0] === value),
        onclick: function () { setPressed(row, o[0]); Sound.tap(); onPick(o[0]); } }, o[1]));
    });
    const wrap = h("div", { class: "field" }, h("span", { class: "field-label" }, label), row);
    wrap.set = function (v) { setPressed(row, v); };
    return wrap;
  }
  function modeCards(keys, value, onPick) {
    const row = h("div", { class: "modes", role: "group", "aria-label": "Game mode" });
    keys.forEach(function (k) {
      const m = k[1];
      row.append(h("button", { type: "button", class: "mode", "data-v": k[0], "aria-pressed": String(k[0] === value),
        onclick: function () { setPressed(row, k[0]); Sound.tap(); onPick(k[0]); } }, h("b", null, m.name), h("small", null, m.blurb)));
    });
    row.set = function (v) { setPressed(row, v); };
    return row;
  }
  let uidN = 0;
  function toggle(label, hint, value, onChange) {
    const input = h("input", { type: "checkbox", id: "tg-" + (++uidN), checked: !!value, onchange: function () { Sound.tap(); onChange(input.checked); } });
    const el = h("label", { class: "toggle" }, input, h("span", { class: "toggle-track", "aria-hidden": "true" }),
      h("span", { class: "toggle-text" }, h("b", null, label), hint ? h("small", null, hint) : null));
    el.set = function (v) { input.checked = !!v; };
    return el;
  }

  /* ───────── app state ───────── */
  const A = {
    role: null,            /* null (home) | "solo" | "host" | "player" */
    S: null, me: null, code: "", game: null, net: null,
    local: { key: "" }, history: [], ui: {}, viewKey: "", homeView: "main",
    live: false, firstSeen: null, joinStarted: 0, lastStateAt: 0, lastHb: 0, probeUntil: 0, lobbyCount: 0,
    prefill: "", warnedBank: false, wake: null,
    soloCfg: Object.assign({ kind: "classic", diff: "easy", count: 10, time: 20, typing: true }, local.get("bq.solo", {}))
  };
  const meP = function () { return A.S ? A.S.P.find(function (p) { return p.id === A.me; }) : null; };
  const isLeader = function () { return A.role === "host" || A.role === "solo"; };

  /* ───────── starting and leaving games ───────── */
  function cleanup() {
    if (A.game) A.game.stop();
    if (A.net) A.net.close();
    A.game = null; A.net = null; A.S = null; A.role = null; A.code = "";
    A.local = { key: "" }; A.history = []; A.live = false; A.firstSeen = null; A.warnedBank = false;
    session.del("bq.host"); session.del("bq.player");
    document.getElementById("net-banner").hidden = true;
    if (A.wake) { try { A.wake.release(); } catch (e) { /* already released */ } A.wake = null; }
  }
  function goHome(view) { cleanup(); A.homeView = view || "main"; render(); }

  function keepAwake() {
    if (!navigator.wakeLock || A.wake) return;
    navigator.wakeLock.request("screen").then(function (w) {
      A.wake = w;
      w.addEventListener("release", function () { A.wake = null; });
    }).catch(function () { /* not allowed here; the game still works */ });
  }

  function startSolo() {
    const c = A.soloCfg;
    local.set("bq.solo", c);
    cleanup();
    A.role = "solo"; A.me = "solo";
    const cfg = {
      mode: c.kind === "candles" ? "candles" : "classic", count: c.kind === "candles" ? 0 : c.count, diff: c.diff,
      time: c.kind === "practice" ? 0 : c.time, typing: c.typing, hostPlays: true, auto: false, custom: null
    };
    A.game = new E.HostGame({ solo: true, hostId: "solo", cfg: cfg, onState: onState });
    A.game.handle({ t: "join", id: "solo", n: profile().name || "You", av: profile().av });
    if (!A.game.start()) { goHome("solo"); toast("There are no questions for those choices."); return; }
    keepAwake();
  }

  function hostOnState(S) {
    if (A.net && Date.now() >= A.probeUntil) A.net.sendState(S);
    session.set("bq.host", { at: Date.now(), d: A.game.dump() });
    onState(S);
  }
  function hostNet(code) {
    A.net = new BQNet.Net(code, "host", {
      action: function (a) { if (A.game) A.game.handle(a); },
      state: function (m) {
        /* another leader already using this code: quietly take a different one */
        if (A.role === "host" && m.h !== A.me && m.ph && m.ph !== "closed" && Date.now() < A.probeUntil && Math.abs(Date.now() - m.ts) < 15000) {
          const cfg = A.game.cfg;
          cleanup();
          hostParty(cfg);
        }
      }
    });
    A.net.open();
  }
  function hostParty(keepCfg) {
    if (!BQNet.available()) { toast("Party play needs the internet. Check your connection and reload the page."); return; }
    cleanup();
    A.role = "host"; A.me = pid();
    A.code = String(100000 + Math.floor(Math.random() * 900000));
    const cfg = Object.assign({}, local.get("bq.hostcfg", {}), keepCfg && keepCfg.mode ? keepCfg : {}, { custom: null });
    A.game = new E.HostGame({ code: A.code, hostId: A.me, cfg: cfg, onState: hostOnState });
    A.probeUntil = Date.now() + 2500;
    hostNet(A.code);
    if (A.game.cfg.hostPlays) A.game.handle({ t: "join", id: A.me, n: profile().name || "Leader", av: profile().av });
    else A.game.emit();
    keepAwake();
  }
  function resumeHost(d) {
    A.role = "host"; A.me = d.hostId; A.code = d.code;
    session.set("bq.pid", d.hostId);
    A.game = new E.HostGame({ restore: d, onState: hostOnState });
    A.probeUntil = 0;
    hostNet(A.code);
    A.game.emit();
  }

  function joinMsg() { const p = profile(); return { t: "join", id: A.me, n: p.name || "Player", av: p.av }; }
  function joinParty(code) {
    if (!BQNet.available()) { toast("Party play needs the internet. Check your connection and reload the page."); return; }
    cleanup();
    A.role = "player"; A.me = pid(); A.code = code; A.joinStarted = Date.now();
    session.set("bq.player", { code: code });
    A.net = new BQNet.Net(code, "player", { state: onNetState });
    A.net.open();
    render();
    keepAwake();
  }
  function onNetState(m) {
    if (A.role !== "player") return;
    if (m.ph === "closed") { if (A.S && m.h === A.S.h) { goHome(); toast("The leader ended the party."); } return; }
    if (m.code !== A.code || !Array.isArray(m.P)) return;
    if (A.S && m.ep === A.S.ep && m.seq <= A.S.seq) return;          /* a copy from the second relay */
    if (A.S && m.ep !== A.S.ep && m.ts < A.S.ts) return;
    if (!A.live) {
      /* a stored snapshot might be from a party that ended long ago: wait for proof it is alive */
      const fresh = Math.abs(Date.now() - m.ts) < 20000;
      const moved = A.firstSeen && A.firstSeen.ep === m.ep && m.seq > A.firstSeen.seq;
      if (!fresh && !moved) { A.firstSeen = { ep: m.ep, seq: m.seq }; return; }
      A.live = true;
    }
    onState(m);
  }
  function leave() {
    if (A.role === "player" && A.net) {
      const net = A.net; A.net = null;
      net.sendAction({ t: "leave", id: A.me });
      setTimeout(function () { net.close(); }, 400);
    } else if (A.role === "host" && A.net) {
      const net2 = A.net; A.net = null;
      net2.close({ ph: "closed", h: A.me, code: A.code, ts: Date.now() });
    }
    goHome();
  }

  /* once a second: keep a player's join, heartbeat and unconfirmed taps flowing */
  function pump() {
    const now = Date.now(), banner = document.getElementById("net-banner");
    if (A.role === "host" && A.net) {
      const down = A.net.up() === 0 && now > A.probeUntil + 3000;
      banner.hidden = !down;
      if (down) banner.textContent = "Reconnecting to the internet. Players can't hear this device right now.";
      return;
    }
    if (A.role !== "player" || !A.net) { banner.hidden = true; return; }
    if (!A.live) {
      A.net.sendAction(joinMsg());
      if (now - A.joinStarted > 10000) {
        const connected = A.net.up() > 0, code = A.code;
        goHome();
        toast(connected ? "No party found with code " + fmtCode(code) + ". Check the code and try again." : "Couldn't connect. Check your internet and try again.");
      }
      return;
    }
    const S = A.S, me = meP();
    if (!me) A.net.sendAction(joinMsg());
    else {
      if (now - A.lastHb > 5000) { A.net.sendAction({ t: "hb", id: A.me }); A.lastHb = now; }
      if (S.ph === "q" && A.local.sent && !me.a) A.net.sendAction(ansMsg());
      if (S.ph === "rev" && A.local.gift != null && me.r && me.r.g === 1) A.net.sendAction({ t: "gift", id: A.me, qi: S.qi, pick: A.local.gift });
    }
    const stale = now - A.lastStateAt > 9000;
    banner.hidden = !stale;
    if (stale) banner.textContent = "Waiting to hear from the leader's device…";
  }

  /* ───────── snapshot arrives ───────── */
  function onState(S) {
    A.S = S; A.lastStateAt = Date.now();
    if (A.role === "player" && S.kick && S.kick.indexOf(A.me) >= 0) { goHome(); toast("The leader removed you from the party."); return; }
    if (S.bank !== BQ.version && !A.warnedBank) { A.warnedBank = true; toast("This party has newer questions. Reload the page to match."); }
    const key = S.ep + ":" + S.qi, me = meP();
    if (S.ph === "lobby") {
      A.local = { key: "" };
      if (A.role === "host" && S.P.length > A.lobbyCount) Sound.join();
      A.lobbyCount = S.P.length;
    } else if (S.ph === "q") {
      const t0 = performance.now() - S.el;
      if (A.local.key !== key) {
        A.local = { key: key, t0: t0, sent: null, gift: null, revDone: false, endDone: false };
        if (S.qi === 0) A.history = [];
        Sound.question();
        Scripture.get(BANK[S.qid].ref, settings().trans);          /* warm the verse for the reveal */
      } else A.local.t0 = Math.min(A.local.t0, t0);
    } else if (S.ph === "rev") {
      if (A.local.key !== key) A.local = { key: key, t0: 0, sent: null, gift: null, revDone: false, endDone: false };
      if (!A.local.revDone) {
        A.local.revDone = true;
        if (me && me.r) {
          A.history.push({ qid: S.qid, ok: me.r.ok });
          if (me.r.ok) Sound.correct(); else Sound.wrong();
        }
      }
    } else if (S.ph === "end" && !A.local.endDone) {
      A.local.endDone = true;
      Sound.win();
      if (S.solo && me) {
        const best = local.get("bq.best", {}), k = A.soloCfg.kind, score = k === "candles" ? me.ok : me.s;
        A.local.best = best[k] || 0;
        if (score > (best[k] || 0)) { best[k] = score; local.set("bq.best", best); A.local.newBest = true; }
      }
    }
    render();
  }

  /* ───────── player actions ───────── */
  function canAnswer() {
    const me = meP();
    return !!me && !me.out;
  }
  function ansMsg() {
    const s = A.local.sent;
    return { t: "ans", id: A.me, qi: A.S.qi, c: s.c, txt: s.txt, ms: s.ms };
  }
  function sendAnswer(part) {
    const S = A.S, q = A.ui.q;
    if (!S || S.ph !== "q" || !q || q.stage !== "go" || A.local.sent || !canAnswer()) return;
    const t = performance.now() - A.local.t0 - S.lead;
    A.local.sent = Object.assign({ c: null, txt: "", ms: Math.max(0, Math.round(t)) }, part);
    Sound.tap();
    if (isLeader()) A.game.handle(ansMsg()); else A.net.sendAction(ansMsg());
    markSent();
  }
  function markSent() {
    const q = A.ui.q, s = A.local.sent;
    if (!q || !s) return;
    if (q.btns) q.btns.forEach(function (b) { b.classList.toggle("picked", +b.dataset.c === s.c); });
  }
  function pickGift(i) {
    const S = A.S, me = meP();
    if (!S || S.ph !== "rev" || !me || !me.r || me.r.g !== 1 || A.local.gift != null) return;
    A.local.gift = i;
    Sound.gift();
    const msg = { t: "gift", id: A.me, qi: S.qi, pick: i };
    if (isLeader()) A.game.handle(msg); else A.net.sendAction(msg);
    render();
  }

  /* ───────── drawing ───────── */
  function mount(node) {
    const app = document.getElementById("app");
    app.replaceChildren(node);
    window.scrollTo(0, 0);
  }
  function syncTopbar() {
    const leaveBtn = document.getElementById("btn-leave");
    leaveBtn.hidden = !A.role && A.homeView === "main";
    leaveBtn.textContent = !A.role ? "Back" : A.role === "solo" ? "Quit" : A.role === "host" ? "End party" : "Leave";
    document.getElementById("brand").hidden = !A.role && A.homeView === "main";
  }
  function render() {
    const S = A.S;
    let key;
    if (!A.role) key = "home:" + A.homeView;
    else if (!S || (S.solo && S.ph === "lobby")) key = "wait";
    else key = S.ph + ":" + S.ep + ":" + S.qi;
    if (key !== A.viewKey) {
      A.viewKey = key; A.ui = {};
      let node;
      if (!A.role) node = A.homeView === "solo" ? buildSolo() : buildHome();
      else if (key === "wait") node = buildWait();
      else if (S.ph === "lobby") node = buildLobby();
      else if (S.ph === "q") node = buildQuestion();
      else if (S.ph === "rev") node = buildReveal();
      else node = buildEnd();
      mount(node);
      syncTopbar();
    }
    if (A.role && S) {
      if (S.ph === "lobby" && !S.solo) patchLobby();
      else if (S.ph === "q") patchQuestion();
      else if (S.ph === "rev") patchReveal();
    }
  }

  /* ── home ── */
  function buildHome() {
    const prof = profile();
    const code = h("input", { id: "join-code", class: "code-input", inputmode: "numeric", autocomplete: "off", maxlength: "7", placeholder: "000 000", "aria-label": "Party code" });
    code.value = fmtCode(A.prefill);
    code.addEventListener("input", function () { code.value = fmtCode(code.value); });
    const name = h("input", { id: "join-name", maxlength: "16", placeholder: "Your name", autocomplete: "off", "aria-label": "Your name" });
    name.value = prof.name;
    name.addEventListener("input", function () { saveProfile({ name: name.value.trim() }); });
    const av = h("button", {
      class: "avatar-btn", type: "button", title: "Tap to change your picture", "aria-label": "Change your picture",
      onclick: function () { const next = AVATARS[(AVATARS.indexOf(profile().av) + 1) % AVATARS.length]; saveProfile({ av: next }); av.textContent = next; Sound.tap(); }
    }, prof.av);
    const form = h("form", {
      class: "card join", onsubmit: function (e) {
        e.preventDefault();
        Sound.unlock();
        const digits = code.value.replace(/\D/g, "");
        if (digits.length !== 6) { toast("Party codes are 6 numbers long."); code.focus(); return; }
        if (!name.value.trim()) { toast("Type your name so everyone knows who you are."); name.focus(); return; }
        joinParty(digits);
      }
    },
      h("h2", null, "Join a party"),
      h("p", { class: "hint" }, "Type the code your party leader shows you."),
      code, h("div", { class: "name-row" }, av, name),
      h("button", { class: "btn primary", type: "submit" }, "Join"));
    return h("section", { class: "screen home" },
      h("div", { class: "hero" },
        h("p", { class: "eyebrow" }, "A Christmas quiz party"),
        h("h1", { class: "logo" }, "Bible Quiz"),
        h("p", { class: "tag" }, "250 questions on the first Christmas and the life of Jesus. Every answer comes with its Bible verse.")),
      form,
      h("div", { class: "home-actions" },
        h("button", { class: "btn berry big", type: "button", onclick: function () { Sound.unlock(); hostParty(); } },
          h("span", { class: "btn-title" }, "Host a party"), h("span", { class: "btn-sub" }, "Get a code and invite everyone")),
        h("button", { class: "btn pine big", type: "button", onclick: function () { Sound.unlock(); A.homeView = "solo"; render(); } },
          h("span", { class: "btn-title" }, "Play solo"), h("span", { class: "btn-sub" }, "A run by yourself"))));
  }

  function buildSolo() {
    const c = A.soloCfg, best = local.get("bq.best", {});
    const kinds = [
      ["classic", { name: "Classic run", blurb: "Beat the clock. Faster answers score more." + (best.classic ? " Your best: " + fmt(best.classic) + "." : "") }],
      ["candles", { name: "Last Light", blurb: "Three candles. Keep going until they are all out." + (best.candles ? " Your best: " + best.candles + " right." : "") }],
      ["practice", { name: "Practice", blurb: "No timer. Take your time and read each verse." }]
    ];
    const count = seg("How many questions", COUNTS.map(function (n) { return [n, String(n)]; }), c.count, function (v) { c.count = v; });
    const time = seg("Seconds for each question", TIMES.map(function (n) { return [n, String(n)]; }), c.time, function (v) { c.time = v; });
    const sync = function () { count.hidden = c.kind === "candles"; time.hidden = c.kind === "practice"; };
    sync();
    return h("section", { class: "screen setup" },
      h("h1", { class: "title" }, "Play solo"),
      h("div", { class: "card" },
        modeCards(kinds, c.kind, function (v) { c.kind = v; sync(); }),
        seg("Difficulty", DIFFS, c.diff, function (v) { c.diff = v; }),
        count, time,
        toggle("Typing questions", "Some hard questions ask you to type the answer.", c.typing, function (v) { c.typing = v; })),
      h("button", { class: "btn primary wide", type: "button", onclick: function () { Sound.unlock(); startSolo(); } }, "Start"));
  }

  function buildWait() {
    return h("section", { class: "screen wait" },
      h("div", { class: "card center" },
        h("div", { class: "spinner", "aria-hidden": "true" }),
        h("h2", null, A.role === "player" ? "Looking for party " + fmtCode(A.code) + "…" : "Getting ready…"),
        h("p", { class: "hint" }, "This takes a few seconds.")));
  }

  /* ── lobby ── */
  function describe(c) {
    const parts = [E.MODES[c.mode].name];
    parts.push(c.customN ? plural(c.customN, "hand-picked question") : plural(c.count, "question"));
    if (!c.customN) parts.push(c.diff === "mixed" ? "mixed difficulty" : c.diff);
    parts.push(c.time + " seconds each");
    return parts.join(" · ");
  }
  function inviteLink() { return location.origin + location.pathname + "?code=" + A.code; }
  function copyLink() {
    const link = inviteLink();
    const done = function () { toast("Invite link copied. Paste it in a message to your friends."); };
    const fail = function () { openModal("Invite link", h("div", null, h("p", null, "Copy this link and send it to your friends:"), h("input", { id: "invite-link", readonly: true, value: link, onfocus: function (e) { e.target.select(); } }))); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(link).then(done, fail); else fail();
  }

  function buildLobby() {
    const S = A.S, host = A.role === "host", ui = A.ui;
    ui.count = h("h2", { class: "section-title" });
    ui.players = h("div", { class: "players" });
    const root = h("section", { class: "screen lobby" },
      h("div", { class: "card code-card" },
        h("p", { class: "eyebrow" }, "Party code"),
        h("div", { class: "big-code" }, fmtCode(S.code)),
        h("p", { class: "hint" }, host ? "Friends open this page on their phones and type this code." : "You're in. The game starts when the leader is ready."),
        host ? h("button", { class: "btn ghost small", type: "button", onclick: copyLink }, "Copy invite link") : null),
      ui.count, ui.players);
    if (!host) {
      ui.summary = h("p", { class: "summary" });
      root.append(h("div", { class: "card" }, h("p", { class: "eyebrow" }, "This match"), ui.summary));
      return root;
    }
    const g = A.game, c = g.cfg;
    const save = function (patch) { g.setCfg(patch); const k = Object.assign({}, g.cfg); delete k.custom; local.set("bq.hostcfg", k); };
    ui.mode = modeCards(Object.keys(E.MODES).map(function (k) { return [k, E.MODES[k]]; }), c.mode, function (v) { save({ mode: v }); });
    ui.diff = seg("Difficulty", DIFFS, c.diff, function (v) { save({ diff: v }); });
    ui.countSeg = seg("Questions in the match", COUNTS.map(function (n) { return [n, String(n)]; }), c.count, function (v) { save({ count: v }); });
    ui.time = seg("Seconds to answer", TIMES.map(function (n) { return [n, String(n)]; }), c.time, function (v) { save({ time: v }); });
    ui.plays = toggle("Leader plays too", "Off: this device only shows the questions and runs the game.", c.hostPlays, function (v) {
      g.setHostPlayer(v, profile().name || "Leader", profile().av);
      const k = Object.assign({}, g.cfg); delete k.custom; local.set("bq.hostcfg", k);
    });
    ui.typing = toggle("Typing questions", "Some hard questions ask players to type the answer.", c.typing, function (v) { save({ typing: v }); });
    ui.auto = toggle("Move on automatically", "Go to the next question 12 seconds after each answer is shown.", c.auto, function (v) { save({ auto: v }); });
    ui.pickInfo = h("span", { class: "pick-info" });
    ui.start = h("button", { class: "btn primary wide", type: "button", onclick: function () {
      Sound.unlock();
      if (!A.game.start()) toast(A.S.P.length ? "There are no questions for those choices. Try another difficulty." : "Wait for at least one player to join.");
    } }, "Start the game");
    ui.startHint = h("p", { class: "hint center" });
    root.append(
      h("h2", { class: "section-title" }, "Game mode"),
      h("div", { class: "card" }, ui.mode),
      h("h2", { class: "section-title" }, "Match settings"),
      h("div", { class: "card" }, ui.diff, ui.countSeg, ui.time,
        h("div", { class: "pick-row-host" },
          h("button", { class: "btn ghost small", type: "button", onclick: openPicker }, "Pick the questions myself"), ui.pickInfo),
        ui.plays, ui.typing, ui.auto),
      ui.start, ui.startHint);
    return root;
  }

  function patchLobby() {
    const S = A.S, ui = A.ui, host = A.role === "host";
    const sig = S.P.map(function (p) { return p.id + p.n + p.av + p.on; }).join("|");
    if (sig !== ui.sig) {
      ui.sig = sig;
      ui.count.textContent = S.P.length ? plural(S.P.length, "player") + " in the party" : "Waiting for players…";
      ui.players.replaceChildren.apply(ui.players, S.P.map(function (p) {
        const mine = p.id === A.me;
        return h("div", { class: "chip" + (mine ? " me" : "") + (p.on ? "" : " off") },
          h("span", { class: "chip-av" }, p.av), h("span", { class: "chip-name" }, p.n), mine ? h("span", { class: "you" }, "you") : null,
          host && !mine ? h("button", { class: "chip-x", type: "button", "aria-label": "Remove " + p.n, title: "Remove from party", onclick: function () { A.game.kick(p.id); } }, "✕") : null);
      }));
    }
    if (!host) { ui.summary.textContent = describe(S.cfg); return; }
    const c = S.cfg;
    ui.mode.set(c.mode); ui.diff.set(c.diff); ui.countSeg.set(c.count); ui.time.set(c.time);
    ui.plays.set(c.hostPlays); ui.typing.set(c.typing); ui.auto.set(c.auto);
    ui.diff.hidden = ui.countSeg.hidden = !!c.customN;
    ui.pickInfo.textContent = c.customN ? "Using your " + plural(c.customN, "picked question") + "." : "Or let the game choose at random.";
    ui.start.disabled = S.P.length === 0;
    ui.startHint.textContent = S.P.length === 0 ? "Waiting for someone to join." : describe(c);
  }

  function openPicker() {
    const chosen = new Set(A.game.cfg.custom || []);
    let filter = "all", term = "";
    const countEl = h("b", null, "");
    const rows = BANK.map(function (q) {
      const cb = h("input", { type: "checkbox", id: "pick-" + q.id, checked: chosen.has(q.id), onchange: function () {
        if (cb.checked) chosen.add(q.id); else chosen.delete(q.id);
        upd();
      } });
      const row = h("label", { class: "pick-row" }, cb,
        h("span", { class: "pick-q" }, q.q, h("small", null, BQ.diffName[q.d] + (q.typed ? " · typing" : "") + " · " + q.ref + " · " + (q.typed ? q.t[0] : q.a[0]))));
      row.q = q;
      return row;
    });
    function apply() {
      rows.forEach(function (r) {
        const q = r.q;
        const inFilter = filter === "all" || q.d === filter || (filter === "picked" && chosen.has(q.id));
        const text = (q.q + " " + q.ref + " " + (q.typed ? q.t[0] : q.a[0])).toLowerCase();
        r.hidden = !(inFilter && (!term || text.indexOf(term) >= 0));
      });
    }
    function upd() { countEl.textContent = chosen.size + " picked"; }
    upd();
    const search = h("input", { id: "pick-search", type: "search", placeholder: "Search questions, answers or verses", "aria-label": "Search questions", oninput: function () { term = search.value.trim().toLowerCase(); apply(); } });
    const filters = seg("Show", [["all", "All"], ["e", "Easy"], ["n", "Normal"], ["h", "Hard"], ["picked", "Picked"]], "all", function (v) { filter = v; apply(); });
    openModal("Pick the questions", h("div", { class: "picker" }, search, filters, h("div", { class: "pick-list" }, rows)), {
      wide: true,
      foot: [countEl,
        h("button", { class: "btn ghost small", type: "button", onclick: function () { chosen.clear(); rows.forEach(function (r) { r.querySelector("input").checked = false; }); upd(); apply(); } }, "Clear"),
        h("button", { class: "btn primary", type: "button", onclick: function () {
          A.game.setCfg({ custom: chosen.size ? Array.from(chosen) : null });
          closeModal();
        } }, "Done")]
    });
  }

  /* ── question ── */
  function headBar(S, q) {
    const me = meP(), mode = S.cfg.mode;
    let stat = "";
    if (me) stat = mode === "race" ? me.pos + " of " + S.goal + " steps" : mode === "candles" ? "🕯️".repeat(me.l) || "out" : fmt(me.s) + " pts";
    const endless = S.solo && S.cfg.count === 0;
    return h("header", { class: "qbar" },
      h("span", { class: "qcount" }, "Question " + (S.qi + 1) + (endless ? "" : " of " + S.qn)),
      h("span", { class: "pill d-" + q.d }, BQ.diffName[q.d]),
      h("span", { class: "qstat" }, stat));
  }
  function hostBar(kids) { return h("div", { class: "hostbar" }, kids); }

  function buildQuestion() {
    const S = A.S, q = BANK[S.qid], u = A.ui.q = { stage: "", sec: -1 };
    const root = u.root = h("section", { class: "screen play", "data-stage": "read" });
    u.num = h("span", { class: "timer-num" }, "");
    u.fill = h("div", { class: "timer-fill" });
    root.append(headBar(S, q),
      h("div", { class: "timer" }, u.num, h("div", { class: "timer-track" }, u.fill)),
      h("h2", { class: "qtext" }, q.q));
    if (q.typed) {
      u.input = h("input", { id: "type-answer", class: "type-input", autocomplete: "off", autocapitalize: "off", spellcheck: false, maxlength: "40", placeholder: "Type your answer", "aria-label": "Your answer", disabled: true });
      u.send = h("button", { class: "btn primary", type: "submit", disabled: true }, "Lock in");
      root.append(h("form", { class: "typebox", onsubmit: function (e) {
        e.preventDefault();
        if (!u.input.value.trim()) return;
        sendAnswer({ txt: u.input.value.trim() });
      } }, u.input, u.send));
    } else {
      u.btns = S.ord.map(function (orig, i) {
        return h("button", { class: "ans a" + i, type: "button", "data-c": String(orig), disabled: true, onclick: function () { sendAnswer({ c: orig }); } },
          h("span", { class: "shape", html: SHAPES[i] }), h("span", { class: "ans-text" }, q.a[orig]));
      });
      root.append(h("div", { class: "answers" }, u.btns));
    }
    u.status = h("p", { class: "status", "aria-live": "polite" });
    u.count = h("p", { class: "answered" });
    root.append(u.status, u.count);
    if (A.role === "host") root.append(hostBar(h("button", { class: "btn ghost", type: "button", onclick: function () { A.game.skip(); } }, "Show the answer now")));
    return root;
  }
  function patchQuestion() {
    const S = A.S, u = A.ui.q;
    if (!u) return;
    if (!S.solo) {
      const active = S.P.filter(function (p) { return !p.out; });
      u.count.textContent = active.filter(function (p) { return p.a; }).length + " of " + active.length + " answered";
    }
    if (A.local.sent) markSent();
  }
  function stageControls(u, stage) {
    const S = A.S, me = meP(), open = stage === "go" && canAnswer();
    if (u.btns) u.btns.forEach(function (b) { b.disabled = !open; });
    if (u.input) {
      u.input.disabled = !open; u.send.disabled = !open;
      if (open) u.input.focus();
    }
    let text = "";
    if (stage === "read") text = "Read the question. Answers open in a moment.";
    else if (stage === "sent") text = S.solo ? "Locked in." : "Locked in. Waiting for everyone else…";
    else if (stage === "up") text = "Time's up!";
    else if (!me) text = "Players are answering on their phones.";
    else if (me.out) text = "Your candles are out. Watch along and cheer.";
    u.status.textContent = text;
  }
  /* runs every animation frame, and on a slow timer too, so a phone whose browser
     pauses animation (a background tab) still opens and closes the answers on time */
  function tick() {
    const S = A.S, u = A.ui.q;
    if (!S || S.ph !== "q" || !u) return;
    const t = performance.now() - A.local.t0;
    let stage;
    if (t < S.lead) {
      stage = "read";
      u.num.textContent = String(Math.ceil((S.lead - t) / 1000));
      u.fill.style.transform = "scaleX(1)";
    } else if (!S.dur) {
      stage = "go";
      u.num.textContent = "∞";
    } else {
      const rem = S.dur - (t - S.lead);
      if (rem > 0) {
        stage = "go";
        const sec = Math.ceil(rem / 1000);
        if (sec !== u.sec) {
          u.sec = sec;
          u.num.textContent = String(sec);
          if (sec <= 5 && !A.local.sent && canAnswer()) Sound.tick();
        }
        u.fill.style.transform = "scaleX(" + (rem / S.dur).toFixed(4) + ")";
      } else {
        stage = "up";
        u.num.textContent = "0";
        u.fill.style.transform = "scaleX(0)";
      }
    }
    if (A.local.sent && stage !== "read") stage = "sent";
    if (stage !== u.stage) {
      u.stage = stage;
      u.root.dataset.stage = stage;
      stageControls(u, stage);
    }
  }

  /* ── reveal ── */
  function verseCard(ref) {
    const text = h("p", { class: "verse-text" }, (window.BQ_KJV || {})[ref] || "…");
    const foot = h("footer", { class: "verse-ref" }, ref + " · KJV");
    const card = h("article", { class: "verse" }, h("span", { class: "verse-label" }, "Where the Bible says it"), text, foot);
    const key = A.viewKey;
    Scripture.get(ref, settings().trans).then(function (v) {
      if (A.viewKey !== key || !v.text) return;
      text.textContent = v.text;
      if (v.rtl) { text.dir = "rtl"; text.lang = "he"; text.classList.add("hebrew"); }
      foot.textContent = ref + " · " + v.label;
      if (v.fallback) card.append(h("p", { class: "verse-note" }, "The " + v.fallback + " would not load just now, so this is the King James Version."));
      if (v.link) card.append(h("p", { class: "verse-note" }, "The NIV can't be shown inside this game, so this is the King James Version. ",
        h("a", { href: v.link, target: "_blank", rel: "noopener" }, v.linkText + " on Bible Gateway")));
    });
    return card;
  }

  function resultBanner(S) {
    const me = meP(), r = me && me.r, mode = S.cfg.mode;
    if (!me) return h("div", { class: "result host" }, h("b", null, S.rev.okN + " of " + S.rev.n + " got it right"));
    if (!r) return h("div", { class: "result none" }, h("b", null, "Watching"), h("span", null, "Your candles are out."));
    if (r.ok) {
      const extra = mode === "race" ? "+" + plural(r.steps, "step") + " toward Bethlehem" : "+" + fmt(r.pts) + " points";
      return h("div", { class: "result ok" }, h("b", null, "Correct!"), h("span", null, extra), r.st >= 2 ? h("span", { class: "streak" }, r.st + " in a row") : null);
    }
    return h("div", { class: "result no" }, h("b", null, r.c === -2 ? "Out of time" : "Not this time"),
      mode === "candles" ? h("span", null, me.l ? "One candle went out. " + plural(me.l, "candle") + " left." : "Your last candle went out.") : null);
  }

  function standings(S, limit) {
    const R = E.rank(S), mode = S.cfg.mode, wrap = h("div", { class: "standings" });
    if (mode === "teams") {
      const T = E.teams(S), me = meP(), top = Math.max(1, T[0].avg, T[1].avg);
      wrap.append(h("div", { class: "teams" }, T.map(function (t) {
        return h("div", { class: "team" + (me && me.tm === t.tm ? " mine" : "") },
          h("span", { class: "team-name" }, t.av + " " + t.name + " (" + t.n + ")"),
          h("div", { class: "bar" }, h("div", { class: "bar-fill t" + t.tm, style: "width:" + Math.round(100 * t.avg / top) + "%" })),
          h("span", { class: "team-score" }, fmt(t.avg)));
      })));
    }
    let shown = R.slice(0, limit);
    const myAt = R.findIndex(function (p) { return p.id === A.me; });
    if (myAt >= limit) shown = shown.concat([R[myAt]]);
    shown.forEach(function (p) {
      const place = R.indexOf(p) + 1;
      let stat;
      if (mode === "race") {
        stat = h("div", { class: "road" }, h("div", { class: "road-fill", style: "width:" + Math.round(100 * p.pos / Math.max(1, S.goal)) + "%" }), h("span", { class: "road-num" }, p.pos + "/" + S.goal));
      } else if (mode === "candles") {
        stat = h("span", { class: "candles" }, p.out ? "out" : "🕯️".repeat(p.l));
      } else stat = h("span", { class: "score" }, fmt(p.s));
      wrap.append(h("div", { class: "rank-row" + (p.id === A.me ? " me" : "") + (p.out ? " out" : "") + (p.on ? "" : " off") },
        h("span", { class: "place" }, String(place)), h("span", { class: "rank-av" }, p.av),
        h("span", { class: "rank-name" }, p.n + (mode === "teams" ? (p.tm ? " 👑" : " 🐑") : "")), stat));
    });
    return wrap;
  }

  function giftPanel(S) {
    const me = meP(), r = me && me.r;
    if (S.cfg.mode !== "gifts" || !r || !r.g) return null;
    if (r.g === 1) {
      const waiting = A.local.gift != null;
      return h("div", { class: "card gifts" }, h("h3", null, waiting ? "Opening…" : "You earned a gift. Pick one!"),
        h("div", { class: "gift-row" }, [0, 1, 2].map(function (i) {
          return h("button", { class: "gift g" + i + (A.local.gift === i ? " picked" : ""), type: "button", disabled: waiting, "aria-label": "Gift " + (i + 1), onclick: function () { pickGift(i); } }, "🎁");
        })));
    }
    const g = E.GIFTS[r.g.k];
    let text = g.text;
    if (r.g.k === "share") text = r.g.note ? "You and " + r.g.note + " each get +250." : "You get +250.";
    if (r.g.k === "sleigh") text = r.g.note ? "You swapped scores with " + r.g.note + "." : "Nobody is ahead of you, so you get +300.";
    return h("div", { class: "card gifts opened" + (r.g.d < 0 ? " bad" : "") },
      h("div", { class: "gift-icon" }, GIFT_ICON[r.g.k]), h("h3", null, g.name),
      h("p", null, text), h("p", { class: "gift-delta" }, (r.g.d >= 0 ? "+" : "−") + fmt(Math.abs(r.g.d)) + " points"));
  }

  function buildReveal() {
    const S = A.S, q = BANK[S.qid], me = meP(), r = me && me.r, ui = A.ui;
    const root = h("section", { class: "screen reveal" }, headBar(S, q), resultBanner(S), h("h2", { class: "qtext small" }, q.q));
    if (q.typed) {
      root.append(h("div", { class: "typed-answer" }, h("span", null, "Answer"), h("b", null, S.rev.ans),
        r && r.c !== -2 && r.txt ? h("small", null, "You typed: " + r.txt) : null));
    } else {
      root.append(h("div", { class: "answers revealed" }, S.ord.map(function (orig, i) {
        const right = orig === S.rev.ci, mine = r && r.c === orig;
        return h("div", { class: "ans a" + i + (right ? " right" : " dim") + (mine ? " picked" : "") },
          h("span", { class: "shape", html: SHAPES[i] }), h("span", { class: "ans-text" }, q.a[orig]),
          h("span", { class: "ans-meta" }, (right ? "✓ " : "") + (S.solo ? "" : S.rev.dist[orig])));
      })));
    }
    root.append(verseCard(q.ref));
    ui.dyn = h("div", { class: "dyn" });
    root.append(ui.dyn);
    if (isLeader()) {
      ui.next = h("button", { class: "btn primary wide", type: "button", onclick: function () { A.game.next(); } },
        S.qi + 1 >= S.qn ? "See the results" : "Next question");
      ui.auto = h("span", { class: "hint" });
      root.append(hostBar([ui.next, ui.auto]));
    } else root.append(h("p", { class: "status" }, "The leader will move to the next question."));
    return root;
  }
  function patchReveal() {
    const S = A.S, ui = A.ui;
    if (!ui.dyn) return;
    const sig = S.P.map(function (p) { return p.id + ":" + p.s + ":" + p.on + ":" + (p.r && p.r.g ? (p.r.g.k || "?") : ""); }).join("|") + "#" + A.local.gift;
    if (sig !== ui.sig) {
      ui.sig = sig;
      const kids = [giftPanel(S)];
      if (!S.solo) kids.push(h("h3", { class: "section-title" }, "Standings"), standings(S, 5));
      ui.dyn.replaceChildren.apply(ui.dyn, kids.filter(Boolean));
    }
    if (ui.auto) ui.auto.textContent = S.cfg.auto && S.autoIn != null ? "Moving on in " + Math.ceil(S.autoIn / 1000) + "s" : "";
  }

  /* ── end ── */
  function buildEnd() {
    const S = A.S, R = E.rank(S), me = meP(), mode = S.cfg.mode, asked = S.qi + 1;
    const root = h("section", { class: "screen end" });
    if (S.solo) {
      const kind = A.soloCfg.kind, score = kind === "candles" ? me.ok : me.s;
      root.append(h("div", { class: "card final" },
        h("p", { class: "eyebrow" }, kind === "candles" ? "Last Light" : kind === "practice" ? "Practice" : "Classic run"),
        h("h1", { class: "title" }, kind === "candles" ? "Your light lasted " + plural(asked, "question") : "Run complete"),
        h("div", { class: "final-score" }, kind === "candles" ? plural(me.ok, "right answer") : fmt(me.s) + " points"),
        h("p", null, me.ok + " of " + asked + " correct"),
        kind !== "practice" ? h("p", { class: "hint" }, A.local.newBest ? "That is your new best!" : "Your best: " + fmt(Math.max(A.local.best || 0, score))) : null));
    } else {
      let headline;
      if (mode === "teams") {
        const T = E.teams(S);
        headline = T[0].avg === T[1].avg ? "It's a tie!" : (T[0].avg > T[1].avg ? T[0] : T[1]).av + " " + (T[0].avg > T[1].avg ? T[0] : T[1]).name + " win!";
      } else headline = R.length ? R[0].av + " " + R[0].n + " wins!" : "Game over";
      const myPlace = R.findIndex(function (p) { return p.id === A.me; }) + 1;
      root.append(h("div", { class: "card final" },
        h("p", { class: "eyebrow" }, E.MODES[mode].name),
        h("h1", { class: "title" }, headline),
        h("div", { class: "podium" }, R.slice(0, 3).map(function (p, i) {
          return h("div", { class: "pod p" + (i + 1) }, h("span", { class: "pod-av" }, p.av), h("b", null, p.n),
            h("small", null, mode === "race" ? p.pos + " steps" : mode === "candles" ? (p.out ? "out" : plural(p.l, "candle")) : fmt(p.s)), h("span", { class: "pod-step" }, ordinal(i + 1)));
        })),
        myPlace ? h("p", null, "You finished " + ordinal(myPlace) + " of " + R.length + " with " + me.ok + " of " + asked + " correct.") : null),
        h("h3", { class: "section-title" }, "Final standings"), standings(S, 60));
    }
    if (A.history.length) {
      root.append(h("details", { class: "card review" }, h("summary", null, "Review your answers"),
        A.history.map(function (it) {
          const q = BANK[it.qid];
          return h("div", { class: "review-row " + (it.ok ? "ok" : "no") },
            h("span", { class: "mark" }, it.ok ? "✓" : "✗"),
            h("div", null, h("p", null, q.q), h("small", null, (q.typed ? q.t[0] : q.a[0]) + " · " + q.ref)));
        })));
    }
    const actions = h("div", { class: "end-actions" });
    if (A.role === "solo") actions.append(h("button", { class: "btn primary", type: "button", onclick: startSolo }, "Play again"), h("button", { class: "btn ghost", type: "button", onclick: function () { goHome(); } }, "Home"));
    else if (A.role === "host") actions.append(h("button", { class: "btn primary", type: "button", onclick: function () { A.game.toLobby(); } }, "Play again with this party"), h("button", { class: "btn ghost", type: "button", onclick: leave }, "End party"));
    else actions.append(h("p", { class: "status" }, "Stay here if the leader starts another game."), h("button", { class: "btn ghost", type: "button", onclick: leave }, "Leave"));
    root.append(actions);
    return root;
  }

  /* ───────── settings and help ───────── */
  function openSettings() {
    const s = settings(), prof = profile();
    const name = h("input", { id: "set-name", maxlength: "16", placeholder: "Your name", autocomplete: "off" });
    name.value = prof.name;
    name.addEventListener("input", function () { saveProfile({ name: name.value.trim() }); const j = document.getElementById("join-name"); if (j) j.value = name.value; });
    const avs = h("div", { class: "av-grid", role: "group", "aria-label": "Your picture" }, AVATARS.map(function (a) {
      return h("button", { type: "button", class: "av", "data-v": a, "aria-pressed": String(a === prof.av), onclick: function () {
        saveProfile({ av: a }); setPressed(avs, a);
        const b = document.querySelector(".avatar-btn"); if (b) b.textContent = a;
      } }, a);
    }));
    const trans = h("select", { id: "set-trans", onchange: function () { saveSettings({ trans: trans.value }); } },
      Scripture.TRANSLATIONS.map(function (t) { return h("option", { value: t.id, selected: t.id === s.trans }, t.name); }));
    openModal("Settings", h("div", { class: "settings" },
      h("label", { class: "field", for: "set-name" }, h("span", { class: "field-label" }, "Your name"), name),
      h("div", { class: "field" }, h("span", { class: "field-label" }, "Your picture"), avs),
      h("label", { class: "field", for: "set-trans" }, h("span", { class: "field-label" }, "Bible translation for the verses"), trans,
        h("small", { class: "hint" }, "The King James Version is built in. Other translations load from the internet (bolls.life). The NIV's publisher does not allow it inside free games, so that choice gives a link to each verse instead.")),
      toggle("Sound effects", "Bells for right answers, a tick when time is short.", s.sound, function (v) { saveSettings({ sound: v }); }),
      seg("Snow", [["off", "Off"], ["gentle", "Gentle"], ["heavy", "Blizzard"]], s.snow, function (v) { saveSettings({ snow: v }); }),
      toggle("Bigger text", "Easier to read on small phones.", s.big, function (v) { saveSettings({ big: v }); }),
      toggle("Calm mode", "Stops the falling snow and other movement.", s.calm, function (v) { saveSettings({ calm: v }); })),
      { noFocus: true });
  }
  function openHelp() {
    const item = function (t, d) { return h("li", null, h("b", null, t), " ", d); };
    openModal("How to play", h("div", { class: "help" },
      h("h3", null, "Party"),
      h("ol", null,
        item("One person hosts.", "They tap Host a party and get a 6-number code."),
        item("Everyone else joins.", "Open this same page, type the code and a name."),
        item("The leader picks the match.", "Game mode, easy to hard, how many questions, and whether the leader plays too."),
        item("Everyone gets the same question.", "Answer before the timer ends. Faster right answers score more, and streaks add a bonus."),
        item("Then comes the verse.", "After each question you see the answer and the Bible verse it comes from.")),
      h("h3", null, "Game modes"),
      h("ul", null, Object.keys(E.MODES).map(function (k) { return item(E.MODES[k].name + ".", E.MODES[k].blurb); })),
      h("h3", null, "Good to know"),
      h("ul", null,
        h("li", null, "The leader's device runs the game, so keep that screen open until the end."),
        h("li", null, "Typing questions forgive capitals and small spelling slips."),
        h("li", null, "Change the Bible translation any time in Settings."))),
      { noFocus: true });
  }

  /* ───────── boot ───────── */
  function boot() {
    BQSnow.init(document.getElementById("snow"));
    applySettings();
    document.getElementById("btn-settings").addEventListener("click", openSettings);
    document.getElementById("btn-how").addEventListener("click", openHelp);
    document.getElementById("btn-leave").addEventListener("click", function () {
      if (!A.role) { goHome(); return; }
      const S = A.S;
      if (!S || S.ph === "end" || (A.role === "player" && S.ph === "lobby")) { leave(); return; }
      if (A.role === "solo") confirmBox("Quit this run?", "Your score so far will be lost.", "Quit", function () { goHome(); });
      else if (A.role === "host") confirmBox("End the party?", "The game stops for everyone.", "End party", leave);
      else confirmBox("Leave the party?", "You can join again with the same code.", "Leave", leave);
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeModal(); });
    document.addEventListener("visibilitychange", function () { if (!document.hidden && A.role) keepAwake(); });

    A.prefill = (new URLSearchParams(location.search).get("code") || "").replace(/\D/g, "").slice(0, 6);
    setInterval(pump, 1000);
    setInterval(function () { if (A.role === "host" && A.game) A.game.emit(); }, 2500);
    (function loop() { requestAnimationFrame(loop); tick(); })();
    setInterval(tick, 300);

    const savedHost = session.get("bq.host", null), savedPlayer = session.get("bq.player", null);
    if (savedHost && savedHost.d && Date.now() - savedHost.at < 30 * 60000 && BQNet.available()) resumeHost(savedHost.d);
    else if (savedPlayer && savedPlayer.code && BQNet.available()) joinParty(savedPlayer.code);
    else render();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
