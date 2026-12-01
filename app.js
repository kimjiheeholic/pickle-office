/* ===================================================================
   Pickle Office · 츄츄포포 × 오이지 합동 비서실
   Firebase Realtime Database(pickleOffice/<room>) 호환 · 단일 파일 앱
   =================================================================== */
(function () {
  'use strict';

  var CFG_KEY = 'pickleOffice.cfg.v1';
  var LOCAL_KEY = 'pickleOffice.state.v1';
  var DB_NS = 'pickleOffice';
  var DEMO_KEY = 'pickleOffice.demo.v1';
  var ROOM_KEY = 'pickleOffice.stateRoom.v1';

  var CHARS = {
    chuchupopo: { id: 'chuchupopo', name: '츄츄포포', avatar: 'char-chuchupopo.png' },
    oiji: { id: 'oiji', name: '오이지', avatar: 'char-oiji.png' }
  };
  var CHAR_IDS = ['chuchupopo', 'oiji'];
  var OWNERS = { chuchupopo: '츄츄포포', oiji: '오이지', both: '공동' };
  var STATE_LABEL = { todo: '예정', doing: '진행', wait: '대기', done: '완료' };
  var PRESENCE_LABEL = { busy: '일하는 중', meeting: '상의 중', searching: '자료 찾는 중', rest: '잠깐 쉼' };
  var CARD_ORDER = ['briefing', 'giveaway', 'business', 'idea'];
  var DEFAULT_CARDS = {
    briefing: { title: '오늘 브리핑·챙길 일', icon: '📌', owner: 'both' },
    giveaway: { title: '경품·체험단 현황', icon: '🎁', owner: 'both' },
    business: { title: '부업·Etsy·스레드', icon: '🧺', owner: 'both' },
    idea: { title: '메모·아이디어', icon: '💡', owner: 'both' }
  };

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function now() { return Date.now(); }
  function tsOf(o) { return (o && (o.updatedAt || o.at)) || 0; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function isoDay(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function todayISO() { return isoDay(new Date()); }
  var WEEK = ['일', '월', '화', '수', '목', '금', '토'];
  function dayLabel(iso) {
    var p = String(iso).split('-');
    if (p.length !== 3) return iso;
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    return Number(p[1]) + '월 ' + Number(p[2]) + '일 (' + WEEK[d.getDay()] + ')';
  }
  function dday(iso) {
    var t = new Date(todayISO() + 'T00:00:00');
    var p = String(iso).split('-');
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    var diff = Math.round((d - t) / 86400000);
    if (isNaN(diff)) return '';
    if (diff === 0) return '오늘';
    if (diff === 1) return '내일';
    if (diff > 1) return 'D-' + diff;
    return 'D+' + (-diff);
  }
  function relTime(ts) {
    if (!ts) return '';
    var diff = Date.now() - ts;
    if (diff < 0) diff = 0;
    if (diff < 60000) return '방금';
    if (diff < 3600000) return Math.floor(diff / 60000) + '분 전';
    if (diff < 86400000) return Math.floor(diff / 3600000) + '시간 전';
    if (diff < 172800000) return '어제';
    var d = new Date(ts);
    return (d.getMonth() + 1) + '/' + d.getDate();
  }

  /* ---------------- 잠금 화면 ---------------- */
  /* 입장 비밀번호는 평문으로 두지 않고, 소금을 붙인 SHA-256 해시만 비교합니다.
     (비밀번호를 바꾸려면 아래 LOCK_HASH 값을 새 해시로 바꾸면 됩니다.) */
  var LOCK_KEY = 'pickleOffice.lock.v1';
  var LOCK_SALT = 'pickle-office.v1:';
  var LOCK_HASH = 'cd76687b03d2e1c2589ca6c3284d5680a02f1af737eef40bb66b11028c1cef2e';
  var LOCK_MAX_FAILS = 5;
  var lockFails = 0, lockBusy = false, appStarted = false;

  function lockEl(id) { return document.getElementById(id); }
  function lockStoreGet() { try { return localStorage.getItem(LOCK_KEY); } catch (e) { return null; } }
  function isUnlocked() { return lockStoreGet() === LOCK_HASH; }
  function rememberUnlock(on) {
    try { if (on) localStorage.setItem(LOCK_KEY, LOCK_HASH); else localStorage.removeItem(LOCK_KEY); } catch (e) {}
  }

  function toHex(buf) {
    var b = new Uint8Array(buf), s = '';
    for (var i = 0; i < b.length; i++) s += ('0' + b[i].toString(16)).slice(-2);
    return s;
  }
  /* https가 아닌 곳(file://)에서는 crypto.subtle이 없어서 같은 결과를 내는 구현을 둡니다. */
  function sha256Fallback(str) {
    function rot(x, n) { return (x >>> n) | (x << (32 - n)); }
    var K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var bytes = [], i, c;
    for (i = 0; i < str.length; i++) {
      c = str.charCodeAt(i);
      if (c < 0x80) bytes.push(c);
      else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    var bits = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    var hi = Math.floor(bits / 4294967296), lo = bits >>> 0;
    bytes.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255,
      (lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
    var w = new Array(64);
    for (var off = 0; off < bytes.length; off += 64) {
      for (var t = 0; t < 16; t++) {
        w[t] = (bytes[off + t * 4] << 24) | (bytes[off + t * 4 + 1] << 16) | (bytes[off + t * 4 + 2] << 8) | bytes[off + t * 4 + 3];
      }
      for (t = 16; t < 64; t++) {
        var s0 = rot(w[t - 15], 7) ^ rot(w[t - 15], 18) ^ (w[t - 15] >>> 3);
        var s1 = rot(w[t - 2], 17) ^ rot(w[t - 2], 19) ^ (w[t - 2] >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], cc = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (t = 0; t < 64; t++) {
        var S1 = rot(e, 6) ^ rot(e, 11) ^ rot(e, 25);
        var ch = (e & f) ^ (~e & g);
        var t1 = (h + S1 + ch + K[t] + w[t]) | 0;
        var S0 = rot(a, 2) ^ rot(a, 13) ^ rot(a, 22);
        var mj = (a & b) ^ (a & cc) ^ (b & cc);
        var t2 = (S0 + mj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = cc; cc = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + cc) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    return H.map(function (x) { return ('00000000' + (x >>> 0).toString(16)).slice(-8); }).join('');
  }
  function sha256Hex(str) {
    var text = LOCK_SALT + str;
    try {
      if (window.crypto && crypto.subtle && crypto.subtle.digest && window.TextEncoder) {
        return crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)).then(toHex);
      }
    } catch (e) {}
    try { return Promise.resolve(sha256Fallback(text)); } catch (e) {}
    return { then: function () { return this; } };
  }

  function setLockMsg(msg) {
    var m = lockEl('lockMsg');
    if (m) m.textContent = msg || '';
  }
  function shakeLock() {
    var box = lockEl('lockCard');
    if (!box) return;
    box.classList.remove('shake');
    void box.offsetWidth;
    box.classList.add('shake');
  }

  function tryUnlock(pin) {
    if (lockBusy) return;
    var v = String(pin || '').replace(/[^0-9a-zA-Z]/g, '');
    var inp = lockEl('lockPin'), go = lockEl('lockGo');
    if (!v) { setLockMsg('비밀번호를 입력해 주세요'); if (inp) inp.focus(); return; }
    lockBusy = true;
    if (go) go.disabled = true;
    setLockMsg('확인 중…');
    sha256Hex(v).then(function (h) {
      lockBusy = false;
      if (go) go.disabled = false;
      if (h === LOCK_HASH) {
        setLockMsg('');
        if (inp) inp.value = '';
        rememberUnlock(true);
        revealApp();
        return;
      }
      lockFails++;
      shakeLock();
      if (inp) inp.value = '';
      if (lockFails >= LOCK_MAX_FAILS) {
        setLockMsg('잠시 뒤에 다시 시도해 주세요');
        if (inp) inp.disabled = true;
        setTimeout(function () {
          lockFails = 0;
          if (inp) { inp.disabled = false; inp.focus(); }
          setLockMsg('');
        }, 5000);
      } else {
        setLockMsg('비밀번호가 맞지 않아요 (' + lockFails + '/' + LOCK_MAX_FAILS + ')');
        if (inp) inp.focus();
      }
    }, function () {
      lockBusy = false;
      if (go) go.disabled = false;
      setLockMsg('확인하지 못했어요. 새로고침 후 다시 시도해 주세요');
    });
  }

  function showLockScreen() {
    document.body.classList.add('locked');
    setLockMsg('');
    var inp = lockEl('lockPin');
    if (inp) { inp.value = ''; inp.disabled = false; }
    setTimeout(function () { if (inp) inp.focus(); }, 140);
  }
  function revealApp() {
    document.body.classList.remove('locked');
    startApp();
  }
  function lockNow() {
    rememberUnlock(false);
    showLockScreen();
    setTimeout(function () { location.reload(); }, 40);
  }

  function bindLock() {
    var form = lockEl('lockForm'), inp = lockEl('lockPin');
    if (form) form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      tryUnlock(inp ? inp.value : '');
    });
    if (inp) inp.addEventListener('input', function () {
      inp.value = inp.value.replace(/[^0-9a-zA-Z]/g, '').slice(0, 8);
      if (inp.disabled) inp.value = '';
    });
    var lb = lockEl('lockBtn');
    if (lb) lb.addEventListener('click', lockNow);
    var ls = lockEl('lockNowSettings');
    if (ls) ls.addEventListener('click', lockNow);
  }

  /* ---------------- config ---------------- */
  var cfg = loadCfg();
  function loadCfg() {
    var c = { dbUrl: '', roomCode: '', me: 'chuchupopo', filter: 'all', motion: true };
    try {
      var raw = localStorage.getItem(CFG_KEY);
      if (raw) {
        var p = JSON.parse(raw);
        Object.keys(c).forEach(function (k) { if (p && p[k] !== undefined && p[k] !== null) c[k] = p[k]; });
      }
    } catch (e) {}
    // 링크로 넘어온 방 코드 (?room=... / #room=...)
    try {
      var q = new URLSearchParams(location.search).get('room');
      var h = location.hash ? new URLSearchParams(location.hash.replace(/^#/, '')).get('room') : null;
      if (q) c.roomCode = q.trim();
      else if (h) c.roomCode = h.trim();
      var qd = new URLSearchParams(location.search).get('db');
      if (qd) c.dbUrl = qd.trim();
    } catch (e) {}
    return c;
  }
  function saveCfg() {
    try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) {}
  }

  /* ---------------- state ---------------- */
  var state = emptyState();
  function emptyState() { return { presence: {}, tasks: {}, messages: {}, notes: {}, dashboard: {} }; }
  function normalize(s) {
    var o = (s && typeof s === 'object' && !Array.isArray(s)) ? s : {};
    return {
      presence: (o.presence && typeof o.presence === 'object') ? o.presence : {},
      tasks: (o.tasks && typeof o.tasks === 'object') ? o.tasks : {},
      messages: (o.messages && typeof o.messages === 'object') ? o.messages : {},
      notes: (o.notes && typeof o.notes === 'object') ? o.notes : {},
      dashboard: (o.dashboard && typeof o.dashboard === 'object') ? o.dashboard : {}
    };
  }
  function mergeState(local, remote) {
    var out = normalize(local), r = normalize(remote);
    ['presence', 'tasks', 'messages', 'notes'].forEach(function (kind) {
      var merged = {};
      Object.keys(out[kind]).forEach(function (id) { merged[id] = out[kind][id]; });
      Object.keys(r[kind]).forEach(function (id) {
        var rv = r[kind][id], lv = merged[id];
        if (!lv || tsOf(rv) >= tsOf(lv)) merged[id] = rv;
      });
      out[kind] = merged;
    });
    var ld = out.dashboard || {}, rd = r.dashboard || {};
    out.dashboard = (tsOf(rd) >= tsOf(ld)) ? rd : ld;
    return out;
  }
  function isDemo() { try { return localStorage.getItem(DEMO_KEY) === 'demo'; } catch (e) { return false; } }
  function localRoom() { try { return localStorage.getItem(ROOM_KEY) || 'local'; } catch (e) { return 'local'; } }
  function setLocalRoom(room) { try { localStorage.setItem(ROOM_KEY, room || 'local'); } catch (e) {} }
  function markUser() { try { localStorage.setItem(DEMO_KEY, 'user'); } catch (e) {} }
  function loadState() {
    try {
      var raw = localStorage.getItem(LOCAL_KEY);
      if (raw) { var p = JSON.parse(raw); if (p && typeof p === 'object') return normalize(p); }
    } catch (e) {}
    return null;
  }
  function persist() {
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify(state)); } catch (e) {}
  }

  function seedDemo() {
    var t = now();
    return normalize({
      presence: {
        chuchupopo: { status: 'busy', speech: '작업실에서 정리 중이야!', at: t - 120000 },
        oiji: { status: 'searching', speech: '자료 찾는 중~', at: t - 300000 }
      },
      tasks: {
        ex1: { title: '예시) 오늘 챙길 일 정리하기', owner: 'chuchupopo', status: 'todo', at: t, updatedAt: t },
        ex2: { title: '예시) 같이 볼 안건 3개 뽑기', owner: 'both', status: 'doing', at: t, updatedAt: t }
      },
      messages: {},
      notes: {},
      dashboard: {
        updatedAt: t,
        cards: {
          briefing: { title: DEFAULT_CARDS.briefing.title, icon: '📌', owner: 'both', items: {} },
          giveaway: { title: DEFAULT_CARDS.giveaway.title, icon: '🎁', owner: 'both', items: {} },
          business: { title: DEFAULT_CARDS.business.title, icon: '🧺', owner: 'both', items: {} },
          idea: { title: DEFAULT_CARDS.idea.title, icon: '💡', owner: 'both', items: {} }
        },
        events: {}
      }
    });
  }

  /* ---------------- sync ---------------- */
  var remote = false, connecting = false, es = null, pollTimer = null;
  var rootUrl = function () {
    var base = String(cfg.dbUrl || '').replace(/\/+$/, '');
    return base + '/' + DB_NS + '/' + encodeURIComponent(cfg.roomCode || 'room');
  };
  function setConnUI() {
    var btn = $('#connBtn'), txt = $('#connText'), badge = $('#connState');
    if (btn) btn.classList.remove('live');
    if (connecting) {
      if (txt) txt.textContent = '연결 중';
      if (badge) badge.textContent = '연결 중';
    } else if (remote && cfg.dbUrl) {
      if (btn) btn.classList.add('live');
      if (txt) txt.textContent = '실시간';
      if (badge) badge.textContent = '실시간';
    } else {
      if (txt) txt.textContent = '로컬';
      if (badge) badge.textContent = '로컬';
    }
  }
  function showStatus(kind, msg) {
    var box = $('#connStatus');
    if (!box) return;
    box.className = 'status-line' + (msg ? ' show ' + kind : '');
    box.textContent = msg || '';
  }
  function push(path, value, method) {
    if (!remote || !cfg.dbUrl) return Promise.resolve(false);
    var m = method || 'PUT';
    var opts = { method: m, headers: { 'Content-Type': 'application/json' }, cache: 'no-store' };
    if (m !== 'DELETE') opts.body = JSON.stringify(value === undefined ? null : value);
    return fetch(rootUrl() + path + '.json', opts).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      setSync(now());
      return true;
    }).catch(function (err) {
      console.warn('[office] 저장 실패', path, err);
      showStatus('err', '동기화에 실패했어요 (' + err.message + ')');
      toast('저장이 잠시 안 됐어요');
      return false;
    });
  }
  function setSync(ts) {
    var el = $('#dSync');
    if (el) el.textContent = ts ? relTime(ts) : '—';
  }

  function connectDb() {
    var url = ($('#cfgDb') ? $('#cfgDb').value : '').trim().replace(/\/+$/, '');
    var room = ($('#cfgRoom') ? $('#cfgRoom').value : '').trim();
    var me = ($('#cfgMe') ? $('#cfgMe').value : cfg.me) || 'chuchupopo';
    if (!/^https?:\/\//i.test(url)) { showStatus('err', 'https:// 로 시작하는 주소를 넣어 주세요.'); return; }
    if (!/firebaseio\.com|firebasedatabase\.app/i.test(url)) { showStatus('err', 'Firebase Realtime Database 주소가 아니에요.'); return; }
    if (!room) { showStatus('err', '방 코드를 넣어 주세요.'); return; }
    cfg.dbUrl = url; cfg.roomCode = room; cfg.me = me;
    saveCfg();
    connecting = true; setConnUI(); showStatus('', '');
    fetch(rootUrl() + '.json', { cache: 'no-store' }).then(function (r) {
      if (r.status === 401 || r.status === 403) throw new Error('권한 없음(규칙 확인)');
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (data) {
      connecting = false; remote = true;
      if (data && typeof data === 'object') {
        var sameRoom = (localRoom() === cfg.roomCode) && !isDemo();
        state = sameRoom ? mergeState(state, normalize(data)) : normalize(data);
        setLocalRoom(cfg.roomCode);
        if (!state.dashboard || !state.dashboard.cards) state.dashboard = state.dashboard || {};
        persist(); markUser(); renderAll(); setConnUI();
        showStatus('ok', '연결됐어요. 이제 두 기기가 같은 비서실을 봐요.');
        startStream();
        toast('실시간 연결 완료');
      } else {
        // 빈 방: 예시 데이터는 올리지 않고 상태만 등록
        state = emptyState();
        CHAR_IDS.forEach(function (id) { state.presence[id] = { status: 'busy', speech: '', at: now(), room: 'work' }; });
        setLocalRoom(cfg.roomCode);
        Object.keys(state.presence).forEach(function (id) { push('/presence/' + id, state.presence[id]); });
        persist(); markUser(); renderAll(); setConnUI();
        showStatus('ok', '새 방이에요. 같은 방 코드를 상대에게 알려 주세요.');
        startStream();
        toast('새 비서실을 열었어요');
      }
    }).catch(function (err) {
      connecting = false; remote = false; setConnUI();
      showStatus('err', '연결하지 못했어요: ' + err.message);
    });
  }
  function disconnectDb() {
    remote = false; stopStream(); cfg.dbUrl = ''; saveCfg(); setLocalRoom('local'); setConnUI();
    showStatus('ok', '로컬 모드로 돌아왔어요. 이 기기에만 저장돼요.');
    toast('로컬 모드');
  }
  function startStream() {
    stopStream();
    if (!remote || !window.EventSource) return;
    try {
      es = new EventSource(rootUrl() + '.json');
      es.addEventListener('put', function (ev) { var p; try { p = JSON.parse(ev.data); } catch (e) { return; } applyPut(p.path || '/', p.data); });
      es.addEventListener('patch', function (ev) {
        var p; try { p = JSON.parse(ev.data); } catch (e) { return; }
        var base = p.path || '/';
        Object.keys(p.data || {}).forEach(function (k) { applyPut((base === '/' ? '' : base) + '/' + k, p.data[k]); });
      });
      es.addEventListener('error', function () { if (es && es.readyState === 2) startPolling(); });
    } catch (e) { startPolling(); }
  }
  function stopStream() { if (es) { try { es.close(); } catch (e) {} es = null; } stopPolling(); }
  function startPolling() { if (pollTimer) return; pollTimer = setInterval(pollOnce, 8000); pollOnce(); }
  function stopPolling() { if (pollTimer) { clearInterval(pollTimer); pollTimer = null; } }
  function pollOnce() {
    if (!remote || !cfg.dbUrl) return;
    fetch(rootUrl() + '.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) { if (data && typeof data === 'object') { state = normalize(data); persist(); setSync(now()); renderAll(); } })
      .catch(function () {});
  }
  function applyPut(path, data) {
    if (!path || path === '/') {
      state = normalize(data);
    } else {
      var parts = String(path).split('/').filter(Boolean), node = state;
      for (var i = 0; i < parts.length - 1; i++) {
        if (!node[parts[i]] || typeof node[parts[i]] !== 'object') node[parts[i]] = {};
        node = node[parts[i]];
      }
      var last = parts[parts.length - 1];
      if (data === null) delete node[last]; else node[last] = data;
    }
    persist(); setSync(now()); renderAll();
  }

  /* ---------------- helpers: owners ---------------- */
  function ownerOf(o) { return (o && OWNERS[o]) ? o : 'both'; }
  function matchFilter(owner) {
    if (cfg.filter === 'all') return true;
    return owner === cfg.filter || owner === 'both';
  }
  function ownerBadge(owner) {
    var o = ownerOf(owner);
    var img = o === 'both' ? 'char-chuchupopo.png' : CHARS[o].avatar;
    return '<span class="obadge ' + o + '"><img src="' + img + '" alt="">' + OWNERS[o] + '</span>';
  }
  function filterBar(el, mode) {
    if (!el) return;
    var opts = [{ id: 'all', label: '전체' }, { id: 'chuchupopo', label: '츄츄포포' }, { id: 'oiji', label: '오이지' }];
    el.innerHTML = opts.map(function (o) {
      var img = o.id === 'all' ? '' : '<img src="' + CHARS[o.id].avatar + '" alt="">';
      return '<button type="button" class="chip' + (cfg.filter === o.id ? ' on' : '') + '" data-filter="' + o.id + '">' + img + o.label + '</button>';
    }).join('');
  }

  /* ---------------- data views ---------------- */
  function taskList() {
    return Object.keys(state.tasks).map(function (id) {
      var t = state.tasks[id];
      if (!t || !t.title) return null;
      return { id: id, title: String(t.title), owner: ownerOf(t.owner), status: STATE_LABEL[t.status] ? t.status : 'todo', at: t.at || 0, updated: tsOf(t) };
    }).filter(Boolean);
  }
  function cardsOf() {
    var d = state.dashboard || {};
    var cards = d.cards || {};
    return CARD_ORDER.map(function (k) {
      var c = cards[k] || {};
      var meta = DEFAULT_CARDS[k];
      return {
        key: k,
        title: c.title || meta.title,
        icon: c.icon || meta.icon,
        owner: ownerOf(c.owner || 'both'),
        items: Object.keys(c.items || {}).map(function (id) {
          var it = c.items[id] || {};
          return { id: id, text: String(it.text || ''), state: STATE_LABEL[it.state] ? it.state : 'todo', owner: ownerOf(it.owner), at: tsOf(it) };
        }).filter(function (i) { return i.text; })
      };
    });
  }
  function eventsOf() {
    var ev = (state.dashboard || {}).events || {};
    return Object.keys(ev).map(function (id) {
      var e = ev[id] || {};
      return {
        id: id, date: String(e.date || ''), time: String(e.time || ''),
        title: String(e.title || ''), kind: KINDS_SAFE(e.kind), owner: ownerOf(e.owner),
        done: !!e.done, at: tsOf(e)
      };
    }).filter(function (e) { return e.title && e.date; })
      .sort(function (a, b) { return (a.date + ' ' + (a.time || '99:99')).localeCompare(b.date + ' ' + (b.time || '99:99')); });
  }
  function KINDS_SAFE(k) { return ['일정', '마감', '발표', '준비'].indexOf(k) >= 0 ? k : '일정'; }

  function metrics() {
    var tasks = taskList().filter(function (t) { return matchFilter(t.owner); });
    var events = eventsOf().filter(function (e) { return matchFilter(e.owner); });
    var cards = cardsOf().filter(function (c) { return matchFilter(c.owner); });
    var items = [];
    cards.forEach(function (c) { c.items.forEach(function (i) { if (matchFilter(i.owner)) items.push({ card: c, item: i }); }); });
    var today = todayISO();
    var m = { today: 0, doing: 0, wait: 0, done: 0 };
    tasks.forEach(function (t) {
      if (t.status === 'todo') m.today++;
      else if (t.status === 'doing') m.doing++;
      else if (t.status === 'wait') m.wait++;
      else if (t.status === 'done' && isoDay(new Date(t.updated)) === today) m.done++;
    });
    items.forEach(function (x) {
      if (x.item.state === 'doing') m.doing++;
      else if (x.item.state === 'wait') m.wait++;
      else if (x.item.state === 'done') m.done++;
      else m.today++;
    });
    events.forEach(function (e) {
      if (e.date === today && !e.done) m.today++;
      if (e.date === today && e.done) m.done++;
    });
    return m;
  }

  /* ---------------- renderers ---------------- */
  function renderHello() {
    var d = new Date();
    var elD = $('#helloDate'), elT = $('#helloTitle'), elS = $('#helloSub');
    if (elD) elD.textContent = dayLabel(todayISO()) + (remote ? ' · 실시간' : ' · 로컬 모드');
    var a = presence('chuchupopo'), b = presence('oiji');
    var busy = ['busy', 'searching', 'meeting'];
    var aAct = busy.indexOf(a.status) >= 0, bAct = busy.indexOf(b.status) >= 0;
    if (elT) elT.textContent = (aAct && bAct) ? '둘 다 일하는 중이에요'
      : (aAct || bAct) ? '한 명은 일하는 중, 한 명은 쉬는 중이에요'
      : '지금은 둘 다 잠깐 쉬는 중이에요';
    if (elS) {
      elS.textContent = '츄츄포포 ' + (PRESENCE_LABEL[a.status] || '대기') + ' · 오이지 ' + (PRESENCE_LABEL[b.status] || '대기') +
        (remote ? ' · 방금 동기화됐어요' : ' · 방을 연결하면 실제 요약이 떠요');
    }
  }

  function renderChips() {
    var a = presence('chuchupopo'), b = presence('oiji');
    var ca = $('#chipChuchu'), cb = $('#chipOiji');
    if (ca) ca.innerHTML = '<img src="char-chuchupopo.png" alt="">츄츄포포 <em>' + esc(PRESENCE_LABEL[a.status] || '대기') + '</em>';
    if (cb) cb.innerHTML = '<img src="char-oiji.png" alt="">오이지 <em>' + esc(PRESENCE_LABEL[b.status] || '대기') + '</em>';
  }
  function bindChips() {
    ['chuchupopo', 'oiji'].forEach(function (id) {
      var el = $('#chip' + (id === 'oiji' ? 'Oiji' : 'Chuchu'));
      if (el) el.addEventListener('click', function () { openChar(id); });
    });
  }

  function renderStats() {
    var m = metrics();
    if ($('#stToday')) $('#stToday').textContent = m.today;
    if ($('#stDoing')) $('#stDoing').textContent = m.doing;
    if ($('#stWait')) $('#stWait').textContent = m.wait;
    if ($('#stDone')) $('#stDone').textContent = m.done;
  }

  function renderCards() {
    var box = $('#homeCards');
    if (!box) return;
    var cards = cardsOf().filter(function (c) { return matchFilter(c.owner); });
    if (!cards.length) {
      box.innerHTML = '<div class="empty" style="grid-column:1/-1">이 담당의 카드가 아직 없어요.</div>';
      return;
    }
    box.innerHTML = cards.map(function (c) {
      var live = c.items.filter(function (i) { return i.state !== 'done'; });
      var preview = (live.length ? live : c.items).slice(0, 3);
      return '<button type="button" class="dcard" data-card="' + c.key + '">' +
        '<span class="top"><span class="ico">' + c.icon + '</span><span><b class="ctitle">' + esc(c.title) + '</b>' +
        '<span class="sum">' + c.items.filter(function (i) { return i.state !== 'done'; }).length + '개 남음 · ' + c.items.length + '개</span></span></span>' +
        '<ul>' + (preview.length
          ? preview.map(function (i) {
            return '<li class="lt-' + i.state + '"><span class="b"></span><span>' + esc(i.text) + '</span></li>';
          }).join('')
          : '<li style="color:var(--sub)">항목을 추가해 보세요</li>') + '</ul>' +
        '<span class="more">열어서 관리 ›</span></button>';
    }).join('');
  }

  function taskRow(t, opts) {
    var st = t.status;
    return '<div class="titem' + (st === 'done' ? ' done' : '') + '" data-task="' + t.id + '">' +
      '<button type="button" class="tcheck" data-ttoggle="' + t.id + '" aria-label="완료 전환">' + (st === 'done' ? '✓' : '') + '</button>' +
      '<div class="body"><div class="title">' + esc(t.title) + '</div>' +
      '<div class="meta">' + ownerBadge(t.owner) + '<span class="state s-' + st + '">' + STATE_LABEL[st] + '</span><span>' + relTime(t.at) + '</span></div></div>' +
      ((opts && opts.del) ? '<button type="button" class="tdel" data-tdel="' + t.id + '" aria-label="삭제">✕</button>' : '') +
      '</div>';
  }

  function renderHomeTasks() {
    var box = $('#homeTasks');
    if (!box) return;
    var all = taskList().filter(function (t) { return matchFilter(t.owner); });
    var today = todayISO();
    var open = all.filter(function (t) { return t.status !== 'done'; })
      .sort(function (a, b) { return b.updated - a.updated; });
    var doneToday = all.filter(function (t) { return t.status === 'done' && isoDay(new Date(t.updated)) === today; })
      .sort(function (a, b) { return b.updated - a.updated; });
    if (!doneToday.length) {
      doneToday = all.filter(function (t) { return t.status === 'done'; })
        .sort(function (a, b) { return b.updated - a.updated; }).slice(0, 3);
    }
    var list = open.concat(doneToday);
    if ($('#taskCnt')) { $('#taskCnt').textContent = open.length; $('#taskCnt').style.display = open.length ? '' : 'none'; }
    if ($('#taskHead')) $('#taskHead').textContent = (!open.length && list.length) ? '✅ 최근 완료한 카드' : '📋 작업실 할 일';
    if (!list.length) {
      box.innerHTML = '<div class="empty">할 일이 아직 없어요.<br>아래에 한 줄 적어 두면 둘 다 볼 수 있어요.</div>';
      return;
    }
    box.innerHTML = list.slice(0, 8).map(function (t) { return taskRow(t, { del: true }); }).join('');
  }

  function renderFeed() {
    var box = $('#feed');
    if (!box) return;
    var items = [];
    Object.keys(state.messages).forEach(function (id) {
      var m = state.messages[id];
      if (!m || !CHARS[m.char]) return;
      items.push({ at: m.at || 0, kind: 'msg', char: m.char, text: String(m.text || '') });
    });
    Object.keys(state.notes).forEach(function (id) {
      var n = state.notes[id];
      if (!n || !n.text) return;
      items.push({ at: n.at || 0, kind: 'note', char: ownerOf(n.author), text: String(n.text) });
    });
    items.sort(function (a, b) { return b.at - a.at; });
    if ($('#feedCnt')) $('#feedCnt').textContent = items.length;
    if (!items.length) {
      box.innerHTML = '<div class="empty">아직 오간 소식이 없어요.</div>';
      return;
    }
    box.innerHTML = items.slice(0, 6).map(function (i) {
      var av = i.char === 'both' ? 'char-chuchupopo.png' : CHARS[i.char].avatar;
      var who = i.kind === 'note' ? '메모' : (OWNERS[i.char] || '공동');
      return '<div class="fitem"><img class="av" src="' + av + '" alt=""><span><b>' + who + '</b> ' + esc(i.text).slice(0, 90) + '</span><span class="when">' + relTime(i.at) + '</span></div>';
    }).join('');
  }

  function renderWork() {
    var board = $('#board');
    if (!board) return;
    var list = taskList().filter(function (t) { return matchFilter(t.owner); });
    if ($('#workCnt')) $('#workCnt').textContent = list.length;
    var groups = { todo: [], doing: [], wait: [], done: [] };
    list.forEach(function (t) { (groups[t.status] || groups.todo).push(t); });
    Object.keys(groups).forEach(function (k) { groups[k].sort(function (a, b) { return b.at - a.at; }); });
    var labels = { todo: '🗓️ 예정', doing: '🔥 진행', wait: '⏳ 대기', done: '✅ 완료' };
    board.innerHTML = Object.keys(groups).map(function (k) {
      return '<section class="col"><div class="col-head"><h3>' + labels[k] + '</h3><span class="n">' + groups[k].length + '</span></div>' +
        (groups[k].length ? groups[k].map(function (t) {
          return '<article class="tcard' + (k === 'done' ? ' done' : '') + '">' +
            '<div class="title">' + esc(t.title) + '</div>' +
            '<div class="row2">' + ownerBadge(t.owner) + '<span style="font-size:9px;color:var(--sub)">' + relTime(t.at) + '</span></div>' +
            '<div class="acts">' + ['todo', 'doing', 'wait', 'done'].filter(function (s) { return s !== k; }).map(function (s) {
              return '<button type="button" class="mini" data-tstat="' + s + '" data-id="' + t.id + '">' + STATE_LABEL[s] + '</button>';
            }).join('') + '<button type="button" class="mini del" data-tdel="' + t.id + '">삭제</button></div>' +
            '</article>';
        }).join('') : '<div class="empty" style="padding:10px 4px">없어요</div>') +
        '</section>';
    }).join('');
  }

  function renderCalendar() {
    var box = $('#calList');
    if (!box) return;
    var list = eventsOf().filter(function (e) { return matchFilter(e.owner); });
    if ($('#calCnt')) $('#calCnt').textContent = list.filter(function (e) { return !e.done; }).length;
    if (!list.length) {
      box.innerHTML = '<div class="empty">등록된 일정이 없어요.<br>아래에서 추가할 수 있어요.</div>';
      return;
    }
    var byDate = {};
    list.forEach(function (e) { (byDate[e.date] = byDate[e.date] || []).push(e); });
    var dates = Object.keys(byDate).sort();
    box.innerHTML = dates.map(function (d) {
      return '<div class="daygroup"><div class="dayhead"><span class="d">' + dayLabel(d) + '</span>' +
        '<span class="dday' + (d === todayISO() ? ' now' : '') + '">' + dday(d) + '</span></div>' +
        byDate[d].map(function (e) {
          return '<div class="ev' + (e.done ? ' done' : '') + '">' +
            '<span class="time">' + (e.time || '—') + '</span>' +
            '<div class="body"><div class="title">' + esc(e.title) + '</div>' +
            '<div class="meta"><span class="kind k-' + e.kind + '">' + e.kind + '</span>' + ownerBadge(e.owner) +
            '<button type="button" class="mini" data-etoggle="' + e.id + '">' + (e.done ? '되돌리기' : '완료') + '</button>' +
            '<button type="button" class="mini del" data-edel="' + e.id + '">삭제</button></div></div></div>';
        }).join('') + '</div>';
    }).join('');
  }

  function renderMemo() {
    var box = $('#notes');
    if (!box) return;
    var arr = Object.keys(state.notes).map(function (id) {
      var n = state.notes[id] || {};
      return { id: id, text: String(n.text || ''), author: ownerOf(n.author), at: tsOf(n) };
    }).filter(function (n) { return n.text && matchFilter(n.author); })
      .sort(function (a, b) { return b.at - a.at; });
    if ($('#memoCnt')) $('#memoCnt').textContent = arr.length;
    if (!arr.length) {
      box.innerHTML = '<div class="empty" style="grid-column:1/-1">아직 메모가 없어요. 첫 메모를 붙여 보세요.</div>';
      return;
    }
    box.innerHTML = arr.map(function (n) {
      var av = n.author === 'both' ? 'char-chuchupopo.png' : CHARS[n.author].avatar;
      return '<article class="note"><div class="txt">' + esc(n.text) + '</div>' +
        '<div class="foot"><img src="' + av + '" alt="">' + OWNERS[n.author] + ' · ' + relTime(n.at) +
        '<button type="button" class="del" data-ndel="' + n.id + '">삭제</button></div></article>';
    }).join('');
  }

  function renderSettings() {
    ['#dTasks', '#dEvents', '#dNotes', '#dMsgs'].forEach(function (s, i) {
      var el = $(s);
      if (!el) return;
      var v = [Object.keys(state.tasks).length, Object.keys((state.dashboard || {}).events || {}).length,
        Object.keys(state.notes).length, Object.keys(state.messages).length][i];
      el.textContent = v;
    });
  }

  function renderAll() {
    renderHello(); renderChips(); renderStats(); renderCards(); renderHomeTasks(); renderFeed();
    renderWork(); renderCalendar(); renderMemo(); renderSettings();
    filterBar($('#homeFilter')); filterBar($('#workFilter')); filterBar($('#calFilter')); filterBar($('#memoFilter'));
    setConnUI();
  }

  /* ---------------- presence ---------------- */
  function presence(id) {
    var p = state.presence[id];
    if (!p || typeof p !== 'object') p = {};
    var st = PRESENCE_LABEL[p.status] ? p.status : 'busy';
    return { status: st, speech: p.speech || '', at: p.at || 0 };
  }
  function setPresence(id, patch) {
    if (!CHARS[id]) return;
    var cur = state.presence[id] || {};
    var next = {
      room: cur.room || 'work',
      status: patch.status || cur.status || 'busy',
      speech: patch.speech !== undefined ? patch.speech : (cur.speech || ''),
      at: now()
    };
    state.presence[id] = next;
    markUser(); persist(); renderAll();
    push('/presence/' + id, next);
  }

  /* ---------------- mutators ---------------- */
  function addTask(title, owner, status) {
    title = String(title || '').trim();
    if (!title) return false;
    var id = 'k' + uid();
    state.tasks[id] = { title: title.slice(0, 80), owner: ownerOf(owner), status: STATE_LABEL[status] ? status : 'todo', at: now(), updatedAt: now() };
    markUser(); persist(); renderAll();
    push('/tasks/' + id, state.tasks[id]);
    return true;
  }
  function setTask(id, patch) {
    var t = state.tasks[id];
    if (!t) return;
    Object.keys(patch).forEach(function (k) { t[k] = patch[k]; });
    t.updatedAt = now();
    markUser(); persist(); renderAll();
    push('/tasks/' + id, t);
  }
  function delTask(id) {
    if (!state.tasks[id]) return;
    delete state.tasks[id];
    markUser(); persist(); renderAll();
    push('/tasks/' + id, null, 'DELETE');
  }
  function addMessage(char, text) {
    text = String(text || '').trim();
    if (!text || !CHARS[char]) return false;
    var id = 'm' + uid();
    state.messages[id] = { char: char, room: 'work', text: text.slice(0, 240), at: now() };
    markUser(); persist(); renderAll();
    push('/messages/' + id, state.messages[id]);
    return true;
  }
  function addNote(author, text) {
    text = String(text || '').trim();
    if (!text) return false;
    var id = 'n' + uid();
    state.notes[id] = { author: ownerOf(author), text: text.slice(0, 500), at: now() };
    markUser(); persist(); renderAll();
    push('/notes/' + id, state.notes[id]);
    return true;
  }
  function delNote(id) {
    if (!state.notes[id]) return;
    delete state.notes[id];
    markUser(); persist(); renderAll();
    push('/notes/' + id, null, 'DELETE');
  }

  /* dashboard card / event mutators */
  function dash() {
    if (!state.dashboard || typeof state.dashboard !== 'object') state.dashboard = {};
    if (!state.dashboard.cards) state.dashboard.cards = {};
    return state.dashboard;
  }
  function ensureCard(key) {
    var d = dash();
    if (!d.cards[key]) d.cards[key] = { title: DEFAULT_CARDS[key].title, icon: DEFAULT_CARDS[key].icon, owner: 'both', items: {} };
    if (!d.cards[key].items) d.cards[key].items = {};
    return d.cards[key];
  }
  function addCardItem(key, text, owner) {
    text = String(text || '').trim();
    if (!text) return false;
    var c = ensureCard(key);
    var id = 'i' + uid();
    c.items[id] = { text: text.slice(0, 90), state: 'todo', owner: ownerOf(owner), at: now() };
    markUser(); persist(); renderAll(); openCard(key);
    push('/dashboard/cards/' + key + '/items/' + id, c.items[id]);
    push('/dashboard/updatedAt', now());
    return true;
  }
  function setCardItem(key, id, patch) {
    var c = ensureCard(key);
    var it = c.items[id];
    if (!it) return;
    Object.keys(patch).forEach(function (k) { it[k] = patch[k]; });
    it.at = now();
    markUser(); persist(); renderAll(); openCard(key);
    push('/dashboard/cards/' + key + '/items/' + id, it);
    push('/dashboard/updatedAt', now());
  }
  function delCardItem(key, id) {
    var c = ensureCard(key);
    if (!c.items[id]) return;
    delete c.items[id];
    markUser(); persist(); renderAll(); openCard(key);
    push('/dashboard/cards/' + key + '/items/' + id, null, 'DELETE');
    push('/dashboard/updatedAt', now());
  }
  function addEvent(ev) {
    var d = dash();
    if (!d.events) d.events = {};
    var id = 'e' + uid();
    d.events[id] = { date: ev.date, time: ev.time || '', title: String(ev.title).slice(0, 70), kind: KINDS_SAFE(ev.kind), owner: ownerOf(ev.owner), done: false, at: now() };
    markUser(); persist(); renderAll();
    push('/dashboard/events/' + id, d.events[id]);
    push('/dashboard/updatedAt', now());
  }
  function setEvent(id, patch) {
    var d = dash();
    var e = (d.events || {})[id];
    if (!e) return;
    Object.keys(patch).forEach(function (k) { e[k] = patch[k]; });
    e.at = now();
    markUser(); persist(); renderAll();
    push('/dashboard/events/' + id, e);
    push('/dashboard/updatedAt', now());
  }
  function delEvent(id) {
    var d = dash();
    if (!(d.events || {})[id]) return;
    delete d.events[id];
    markUser(); persist(); renderAll();
    push('/dashboard/events/' + id, null, 'DELETE');
    push('/dashboard/updatedAt', now());
  }

  /* ---------------- sheets ---------------- */
  var openCardKey = null;
  function openSheet(id) { var el = document.getElementById(id); if (el) el.classList.add('open'); }
  function closeSheet(id) { var el = document.getElementById(id); if (el) el.classList.remove('open'); }
  function openCard(key) {
    var card = cardsOf().filter(function (c) { return c.key === key; })[0];
    if (!card) return;
    openCardKey = key;
    var addForm = $('#cardAdd');
    if (addForm) addForm.style.display = '';
    if ($('#cardSheetTitle')) $('#cardSheetTitle').innerHTML = card.icon + ' ' + esc(card.title);
    var body = $('#cardSheetBody');
    if (body) {
      body.innerHTML = card.items.length ? card.items.map(function (i) {
        return '<div class="titem' + (i.state === 'done' ? ' done' : '') + '">' +
          '<button type="button" class="tcheck" data-cdone="' + i.id + '">' + (i.state === 'done' ? '✓' : '') + '</button>' +
          '<div class="body"><div class="title">' + esc(i.text) + '</div>' +
          '<div class="meta">' + ownerBadge(i.owner) +
          '<button type="button" class="mini" data-cstate="' + i.id + '">' + STATE_LABEL[i.state] + '</button>' +
          '<button type="button" class="mini del" data-cdel="' + i.id + '">삭제</button></div></div></div>';
      }).join('') : '<div class="empty">아직 항목이 없어요. 아래에서 추가해 보세요.</div>';
    }
    openSheet('cardSheet');
  }
  function openChar(who) {
    var id = (who && CHARS[who]) ? who : cfg.me;
    var own = (id === cfg.me);
    var p = presence(id);
    var mine = taskList().filter(function (t) { return t.status !== 'done' && (t.owner === id || t.owner === 'both'); });
    var body = $('#charSheetBody');
    if ($('#charSheetTitle')) $('#charSheetTitle').innerHTML = '<img src="' + CHARS[id].avatar + '" alt="" style="width:22px;height:22px;border-radius:50%;object-fit:cover">' + CHARS[id].name + ' 상태';
    if (body) {
      body.innerHTML =
        '<div class="hintbox" style="margin-top:0">지금: <b>' + esc(PRESENCE_LABEL[p.status]) + '</b>' + (p.speech ? ' · “' + esc(p.speech) + '”' : '') + '</div>' +
        (own
          ? '<div class="row-btns" style="margin-bottom:10px">' + Object.keys(PRESENCE_LABEL).map(function (s) {
            return '<button type="button" class="btn sm' + (p.status === s ? ' primary' : '') + '" data-pstatus="' + s + '">' + PRESENCE_LABEL[s] + '</button>';
          }).join('') + '</div>' +
            '<div class="field"><label for="charSpeech">한마디</label><input id="charSpeech" type="text" maxlength="60" value="' + esc(p.speech) + '" placeholder="예: 오늘 응모부터 돌릴게"></div>' +
            '<div class="row-btns" style="margin-bottom:12px"><button class="btn primary sm" type="button" id="charSay">말풍선 남기기</button></div>'
          : '<div class="row-btns" style="margin-bottom:10px"><button class="btn sm" type="button" data-setme="' + id + '">이 캐릭터로 조종하기</button></div>') +
        '<div class="hintbox">' + (mine.length ? '맡은 일 ' + mine.length + '개 · ' + mine.slice(0, 3).map(function (t) { return esc(t.title); }).join(' / ') : '지금 맡은 일은 없어요') + '</div>';
    }
    openSheet('charSheet');
  }
  function openStat(stat) {
    var rows = [];
    var tasks = taskList().filter(function (t) { return matchFilter(t.owner); });
    var cards = cardsOf().filter(function (c) { return matchFilter(c.owner); });
    var events = eventsOf().filter(function (e) { return matchFilter(e.owner); });
    var today = todayISO();
    if (stat === 'today') {
      tasks.filter(function (t) { return t.status === 'todo'; }).forEach(function (t) { rows.push({ who: t.owner, text: t.title, tag: '할 일' }); });
      cards.forEach(function (c) { c.items.forEach(function (i) { if (i.state === 'todo') rows.push({ who: i.owner, text: i.text, tag: c.title }); }); });
      events.filter(function (e) { return e.date === today && !e.done; }).forEach(function (e) { rows.push({ who: e.owner, text: (e.time || '') + ' ' + e.title, tag: e.kind }); });
    } else if (stat === 'doing') {
      tasks.filter(function (t) { return t.status === 'doing'; }).forEach(function (t) { rows.push({ who: t.owner, text: t.title, tag: '할 일' }); });
      cards.forEach(function (c) { c.items.forEach(function (i) { if (i.state === 'doing') rows.push({ who: i.owner, text: i.text, tag: c.title }); }); });
    } else if (stat === 'wait') {
      tasks.filter(function (t) { return t.status === 'wait'; }).forEach(function (t) { rows.push({ who: t.owner, text: t.title, tag: '할 일' }); });
      cards.forEach(function (c) { c.items.forEach(function (i) { if (i.state === 'wait') rows.push({ who: i.owner, text: i.text, tag: c.title }); }); });
    } else {
      tasks.filter(function (t) { return t.status === 'done'; }).forEach(function (t) { rows.push({ who: t.owner, text: t.title, tag: '완료' }); });
      cards.forEach(function (c) { c.items.forEach(function (i) { if (i.state === 'done') rows.push({ who: i.owner, text: i.text, tag: c.title }); }); });
      events.filter(function (e) { return e.date === today && e.done; }).forEach(function (e) { rows.push({ who: e.owner, text: e.title, tag: e.kind }); });
    }
    var titles = { today: '📌 오늘 할 일', doing: '🎁 진행 중', wait: '⏳ 대기·확인 필요', done: '✅ 오늘 완료' };
    if ($('#cardSheetTitle')) $('#cardSheetTitle').textContent = titles[stat] || '목록';
    var body = $('#cardSheetBody');
    if (body) {
      body.innerHTML = rows.length ? rows.map(function (r) {
        return '<div class="titem"><div class="body"><div class="title">' + esc(r.text) + '</div>' +
          '<div class="meta">' + ownerBadge(r.who) + '<span>' + esc(r.tag) + '</span></div></div></div>';
      }).join('') : '<div class="empty">해당하는 항목이 없어요.</div>';
    }
    openCardKey = null;
    var addForm = $('#cardAdd');
    if (addForm) addForm.style.display = 'none';
    openSheet('cardSheet');
  }

  /* ---------------- toast ---------------- */
  function toast(msg, ms) {
    var host = $('#toastHost');
    if (!host) return;
    var el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    host.appendChild(el);
    setTimeout(function () { el.classList.add('out'); }, ms || 2400);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, (ms || 2400) + 400);
  }

  /* ---------------- navigation ---------------- */
  function setView(name) {
    if (!$('#view-' + name)) name = 'home';
    $$('.tab').forEach(function (t) {
      var on = t.getAttribute('data-view') === name;
      t.classList.toggle('on', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $$('.view').forEach(function (v) { v.classList.toggle('active', v.id === 'view-' + name); });
    try { history.replaceState(null, '', '#' + name); } catch (e) {}
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------------- events ---------------- */
  function bind() {
    $$('.tab').forEach(function (t) {
      t.addEventListener('click', function () { setView(t.getAttribute('data-view')); });
    });

    document.addEventListener('click', function (ev) {
      var t = ev.target;
      var go = t.closest('[data-goto]');
      if (go) {
        var v = go.getAttribute('data-goto');
        if (v.indexOf('card:') === 0) openCard(v.slice(5));
        else if (v === 'work') setView('work');
        else setView(v);
        return;
      }
      var fb = t.closest('[data-filter]');
      if (fb) { cfg.filter = fb.getAttribute('data-filter'); saveCfg(); renderAll(); return; }

      var card = t.closest('[data-card]');
      if (card) { openCard(card.getAttribute('data-card')); return; }

      var st = t.closest('[data-stat]');
      if (st) { openStat(st.getAttribute('data-stat')); return; }

      var cc = t.closest('[data-close]');
      if (cc) { closeSheet(cc.getAttribute('data-close')); return; }

      var tg = t.closest('[data-ttoggle]');
      if (tg) {
        var id = tg.getAttribute('data-ttoggle');
        var cur = state.tasks[id] ? state.tasks[id].status : 'todo';
        setTask(id, { status: cur === 'done' ? 'todo' : 'done' });
        return;
      }
      var tdel = t.closest('[data-tdel]');
      if (tdel) { delTask(tdel.getAttribute('data-tdel')); toast('할 일을 지웠어요'); return; }
      var tstat = t.closest('[data-tstat]');
      if (tstat) { setTask(tstat.getAttribute('data-id'), { status: tstat.getAttribute('data-tstat') }); return; }

      var et = t.closest('[data-etoggle]');
      if (et) {
        var eid = et.getAttribute('data-etoggle');
        var e = ((state.dashboard || {}).events || {})[eid];
        setEvent(eid, { done: !(e && e.done) });
        return;
      }
      var ed = t.closest('[data-edel]');
      if (ed) { delEvent(ed.getAttribute('data-edel')); toast('일정을 지웠어요'); return; }

      var nd = t.closest('[data-ndel]');
      if (nd) { delNote(nd.getAttribute('data-ndel')); toast('메모를 지웠어요'); return; }

      // card sheet
      var cd = t.closest('[data-cdone]');
      if (cd && openCardKey) {
        var iid = cd.getAttribute('data-cdone');
        var item = ((dash().cards[openCardKey] || {}).items || {})[iid];
        setCardItem(openCardKey, iid, { state: (item && item.state === 'done') ? 'todo' : 'done' });
        return;
      }
      var cs = t.closest('[data-cstate]');
      if (cs && openCardKey) {
        var cid = cs.getAttribute('data-cstate');
        var it = ((dash().cards[openCardKey] || {}).items || {})[cid];
        var order = ['todo', 'doing', 'wait', 'done'];
        var next = order[(order.indexOf(it && it.state) + 1) % order.length];
        setCardItem(openCardKey, cid, { state: next });
        return;
      }
      var cdel = t.closest('[data-cdel]');
      if (cdel && openCardKey) { delCardItem(openCardKey, cdel.getAttribute('data-cdel')); return; }

      var sm = t.closest('[data-setme]');
      if (sm) {
        cfg.me = sm.getAttribute('data-setme'); saveCfg();
        if ($('#msgWho')) $('#msgWho').value = cfg.me;
        if ($('#memoAuthor')) $('#memoAuthor').value = cfg.me;
        if ($('#quickOwner')) $('#quickOwner').value = cfg.me;
        renderAll(); openChar(cfg.me); toast('이제 ' + CHARS[cfg.me].name + '을 조종해요');
        return;
      }
      var ps = t.closest('[data-pstatus]');
      if (ps) { setPresence(cfg.me, { status: ps.getAttribute('data-pstatus') }); openChar(cfg.me); return; }

      if (t.classList && t.classList.contains('overlay')) t.classList.remove('open');
    });

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') $$('.overlay.open').forEach(function (o) { o.classList.remove('open'); });
    });

    // forms
    var quick = $('#quickAdd');
    if (quick) quick.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var inp = $('#quickTitle');
      if (addTask(inp.value, $('#quickOwner').value, 'todo')) { inp.value = ''; toast('할 일을 추가했어요'); }
      else toast('내용을 적어 주세요');
    });
    var work = $('#workAdd');
    if (work) work.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var inp = $('#workTitle');
      if (addTask(inp.value, $('#workOwner').value, $('#workState').value)) { inp.value = ''; toast('추가했어요'); }
      else toast('내용을 적어 주세요');
    });
    var msg = $('#msgForm');
    if (msg) msg.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var inp = $('#msgText');
      if (addMessage($('#msgWho').value, inp.value)) { inp.value = ''; toast('남겼어요'); }
      else toast('한 줄 적어 주세요');
    });
    var memo = $('#memoForm');
    if (memo) memo.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var ta = $('#memoText');
      if (addNote($('#memoAuthor').value, ta.value)) { ta.value = ''; toast('메모를 붙였어요'); }
      else toast('내용을 적어 주세요');
    });
    var cal = $('#calForm');
    if (cal) cal.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var date = $('#calDate').value || todayISO();
      var title = $('#calTitle').value;
      if (!String(title).trim()) { toast('일정 제목을 적어 주세요'); return; }
      addEvent({ date: date, time: $('#calTime').value, title: title, kind: $('#calKind').value, owner: $('#calOwner').value });
      $('#calTitle').value = ''; $('#calTime').value = '';
      toast('일정을 추가했어요');
    });
    var cardAdd = $('#cardAdd');
    if (cardAdd) cardAdd.addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (!openCardKey) return;
      var inp = $('#cardAddText');
      if (addCardItem(openCardKey, inp.value, $('#cardAddOwner').value)) { inp.value = ''; toast('항목을 추가했어요'); }
      else toast('내용을 적어 주세요');
    });

    // settings
    var connBtn = $('#connBtn');
    if (connBtn) connBtn.addEventListener('click', function () {
      prefillCfg();
      setView('settings');
      setTimeout(function () { var el = $('#view-settings'); if (el) el.scrollIntoView({ behavior: 'smooth' }); }, 60);
    });
    var bc = $('#btnConnect');
    if (bc) bc.addEventListener('click', connectDb);
    var bl = $('#btnLocal');
    if (bl) bl.addEventListener('click', disconnectDb);
    var br = $('#btnReload');
    if (br) br.addEventListener('click', function () { if (remote) connectDb(); else toast('먼저 방을 연결해 주세요'); });
    var cp = $('#btnCopyLink');
    if (cp) cp.addEventListener('click', copyLink);
    var ol = $('#btnOpenLink');
    if (ol) ol.addEventListener('click', function () { var u = linkUrl(); if (u) { location.href = u; } });
    var mo = $('#btnMotion');
    if (mo) mo.addEventListener('click', function () {
      cfg.motion = !cfg.motion; saveCfg();
      document.body.classList.toggle('no-motion', !cfg.motion);
      toast(cfg.motion ? '움직임 ON' : '움직임 OFF');
    });
    var ch = $('#btnChar');
    if (ch) ch.addEventListener('click', function () { openChar(cfg.me); });
    bindChips();

    var say = document.getElementById('charSay');
    document.addEventListener('click', function (ev) {
      if (ev.target && ev.target.id === 'charSay') {
        var inp = $('#charSpeech');
        setPresence(cfg.me, { speech: inp ? inp.value.slice(0, 60) : '' });
        closeSheet('charSheet');
        toast('말풍선을 남겼어요');
      }
    });
  }

  function prefillCfg() {
    if ($('#cfgDb')) $('#cfgDb').value = cfg.dbUrl || '';
    if ($('#cfgRoom')) $('#cfgRoom').value = cfg.roomCode || '';
    if ($('#cfgMe')) $('#cfgMe').value = cfg.me || 'chuchupopo';
  }
  function linkUrl() {
    if (!cfg.roomCode) return '';
    var base = location.origin + location.pathname;
    var u = base + '?room=' + encodeURIComponent(cfg.roomCode);
    if (cfg.dbUrl) u += '&db=' + encodeURIComponent(cfg.dbUrl);
    return u;
  }
  function copyLink() {
    var u = linkUrl();
    if (!u) { toast('방 코드를 먼저 입력해 주세요'); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(u).then(function () { toast('연결 링크를 복사했어요'); },
        function () { toast('복사가 막혔어요. 주소창에서 복사해 주세요'); });
    } else {
      toast('주소: ' + u, 5000);
    }
  }

  /* ---------------- init ---------------- */
  function init() {
    var saved = loadState();
    if (saved && (Object.keys(saved.tasks).length || Object.keys(saved.messages).length || (saved.dashboard && Object.keys(saved.dashboard).length))) {
      state = saved;
    } else {
      state = state && Object.keys(state.dashboard || {}).length ? state : demoState();
      try { if (!localStorage.getItem(DEMO_KEY)) localStorage.setItem(DEMO_KEY, 'demo'); } catch (e) {}
    }
    CHAR_IDS.forEach(function (id) { if (!state.presence[id]) state.presence[id] = { status: 'busy', speech: '', at: 0, room: 'work' }; });
    if ($('#calDate')) $('#calDate').value = todayISO();
    if ($('#msgWho')) $('#msgWho').value = cfg.me;
    if ($('#memoAuthor')) $('#memoAuthor').value = cfg.me;
    if ($('#quickOwner')) $('#quickOwner').value = cfg.me;
    saveCfg();
    document.body.classList.toggle('no-motion', !cfg.motion);
    bind();
    renderAll();
    prefillCfg();
    setConnUI();

    var hash = (location.hash || '').replace('#', '');
    if (['home', 'work', 'calendar', 'memo', 'settings'].indexOf(hash) >= 0) setView(hash);

    if (cfg.dbUrl && cfg.roomCode) {
      connecting = true; setConnUI(); connectDb();
    } else {
      setTimeout(function () {
        toast('로컬 모드예요 · 설정에서 방을 연결하면 둘이 실시간으로 함께 써요', 4200);
      }, 800);
    }

    setInterval(function () {
      renderHello(); renderStats(); renderFeed();
    }, 60000);
  }

  function demoState() {
    var t = now();
    return normalize({
      presence: {
        chuchupopo: { status: 'busy', speech: '오늘 할 일부터 정리해 둘게!', at: t - 120000 },
        oiji: { status: 'searching', speech: '자료 찾는 중이야~', at: t - 300000 }
      },
      tasks: {
        ex1: { title: '예시) 오늘 챙길 일 정리하기', owner: 'chuchupopo', status: 'todo', at: t, updatedAt: t },
        ex2: { title: '예시) 같이 볼 안건 3개 뽑기', owner: 'both', status: 'doing', at: t, updatedAt: t }
      },
      messages: {
        exm: { char: 'chuchupopo', room: 'work', text: '방을 연결하면 실제 대화가 여기에 떠요.', at: t }
      },
      notes: {},
      dashboard: {
        updatedAt: t,
        cards: {
          briefing: { title: DEFAULT_CARDS.briefing.title, icon: '📌', owner: 'both', items: {} },
          giveaway: { title: DEFAULT_CARDS.giveaway.title, icon: '🎁', owner: 'both', items: {} },
          business: { title: DEFAULT_CARDS.business.title, icon: '🧺', owner: 'both', items: {} },
          idea: { title: DEFAULT_CARDS.idea.title, icon: '💡', owner: 'both', items: {} }
        },
        events: {}
      }
    });
  }

  function startApp() {
    if (appStarted) return;
    appStarted = true;
    init();
  }
  function start() {
    bindLock();
    if (isUnlocked()) {
      document.body.classList.remove('locked');
      startApp();
    } else {
      showLockScreen();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
