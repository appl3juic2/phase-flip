/* =====================================================================
   PHASE FLIP — assets/game.js
   위·아래 두 개의 네온 레인 사이를 1탭으로 즉시 중력 반전하며
   레이저 장벽을 피하고 에너지 코어를 모으는 초고속 아케이드 (Canvas 2D, 60fps)

   구조
   - MONETIZATION : 수익화 설정 단일 관리 지점 (쿠팡 파트너스 / AdSense / AdFit)
   - Audio        : Web Audio API 합성 효과음 (전환·코어·피격·음소거 토글)
   - Game         : 상태머신(title → playing → dying → over), 스포너·판정·연출·등급
   ===================================================================== */
(function () {
  'use strict';

  /* ===================================================================
     1. 수익화 설정 — 여기만 고치면 됩니다.
     =================================================================== */
  var MONETIZATION = {
    coupang: {
      enabled: true,
      affiliateId: 'AF7326873',
      // 결과 화면 하단 추천 카드 (여러 개면 매판 무작위로 하나 노출)
      products: [
        {
          title: 'TECNONEXO 무선 블루투스 이어폰',
          desc: '커널형 블루투스 5.4 · 저지연 모드. 소리 켜고 하면 전환 타이밍이 더 잘 잡혀요.',
          thumb: '♫',
          link: 'https://link.coupang.com/a/jdnL8EjeTY'
        }
      ],
      disclosure:
        '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.'
    },
    // Google AdSense: 심사 통과 후 enabled: true, client/slot 입력
    adsense: { enabled: false, client: '', slot: '' },
    // Kakao AdFit: 심사 통과 후 enabled: true, unit 입력
    adfit: { enabled: false, unit: '' }
  };

  /* ===================================================================
     2. 유틸
     =================================================================== */
  var TAU = Math.PI * 2, PI = Math.PI;
  var $ = function (id) { return document.getElementById(id); };
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function fmt(n) { return Math.round(n).toLocaleString('ko-KR'); }
  function fmtMult(m) { return m.toFixed(2).replace(/0+$/, '').replace(/\.$/, ''); }
  function fmtTime(s) { return (Math.round(s * 10) / 10).toFixed(1) + 's'; }
  function rgba(hex, a) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  var reduceMotion = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ===================================================================
     3. 난이도 · 등급
     =================================================================== */
  // 속도(px/s): 화면 너비 기준. 시간이 갈수록 빨라진다 (34초 이후 최고 속도 유지)
  function speedAt(t) { return W * (0.52 + Math.min(34, t) * 0.024); }
  // 장벽 도착 간격(초): 1.35 → 0.60
  function gapAt(t) { return Math.max(0.60, 1.35 - t * 0.0165); }
  // 5콤보마다 +0.25배 (최대 ×5.0)
  function multFor(combo) { return 1 + Math.min(16, Math.floor(combo / 5)) * 0.25; }

  var RANKS = [
    { min: 18000, rank: 'SSS+', note: '중력 따윈 내 손안에' },
    { min: 12000, rank: 'SSS', note: '전설의 반사신경' },
    { min: 8000, rank: 'SS', note: '레인을 지배하는 손' },
    { min: 5200, rank: 'S', note: '이건 재능입니다' },
    { min: 3400, rank: 'A', note: '반사신경 상위권' },
    { min: 2100, rank: 'B', note: '꽤 잘하는데?' },
    { min: 1200, rank: 'C', note: '리듬이 붙고 있어' },
    { min: 650, rank: 'D', note: '감을 잡아가고 있어' },
    { min: 300, rank: 'E', note: '조금만 더!' },
    { min: 0, rank: 'F', note: '첫 플립은 어땠어?' }
  ];

  function rankOf(score) {
    for (var i = 0; i < RANKS.length; i++) {
      if (score >= RANKS[i].min) return RANKS[i];
    }
    return RANKS[RANKS.length - 1];
  }
  function rankProgress(score) {
    for (var i = 0; i < RANKS.length; i++) {
      if (score >= RANKS[i].min) {
        if (i === 0) return 1;
        var cur = RANKS[i], next = RANKS[i - 1];
        return clamp((score - cur.min) / (next.min - cur.min), 0, 1);
      }
    }
    return 0;
  }
  function isTopRank(r) { return r === 'S' || r === 'SS' || r === 'SSS' || r === 'SSS+'; }

  /* ===================================================================
     4. 저장 (최고 기록 · 사운드)
     =================================================================== */
  var STORE = { best: 'phaseflip.best.v1', sound: 'phaseflip.sound.v1' };

  function loadBest() {
    try {
      var raw = localStorage.getItem(STORE.best);
      if (!raw) return null;
      var v = JSON.parse(raw);
      if (v && typeof v.score === 'number' && isFinite(v.score)) return v;
    } catch (e) { /* 저장소를 못 쓰는 환경 */ }
    return null;
  }
  function saveBest(rec) {
    try { localStorage.setItem(STORE.best, JSON.stringify(rec)); } catch (e) {}
  }
  function loadSound() {
    try { return localStorage.getItem(STORE.sound) !== '0'; } catch (e) { return true; }
  }
  function saveSound(on) {
    try { localStorage.setItem(STORE.sound, on ? '1' : '0'); } catch (e) {}
  }

  /* ===================================================================
     5. 오디오 — Web Audio API 합성
     =================================================================== */
  var Audio = {
    ctx: null,
    master: null,
    noiseBuf: null,
    muted: !loadSound(),
    ready: false,
    NOTE: [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98, 1760.0, 2093.0, 2349.32],

    init: function () {
      if (this.ctx) return;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.5;
        this.master.connect(this.ctx.destination);
        var len = Math.floor(this.ctx.sampleRate * 0.5);
        var buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        var d = buf.getChannelData(0);
        for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
        this.noiseBuf = buf;
        this.ready = true;
      } catch (e) { this.ready = false; }
    },

    resume: function () {
      this.init();
      if (this.ctx && this.ctx.state === 'suspended') {
        try { this.ctx.resume(); } catch (e) {}
      }
    },

    setMuted: function (m) {
      this.muted = m;
      saveSound(!m);
      if (this.master && this.ctx) {
        var t = this.ctx.currentTime;
        this.master.gain.cancelScheduledValues(t);
        this.master.gain.setTargetAtTime(m ? 0 : 0.5, t, 0.02);
      }
    },

    tone: function (o) {
      if (!this.ready) return;
      var c = this.ctx, t0 = c.currentTime + (o.when || 0), dur = o.dur || 0.2;
      var osc = c.createOscillator(), g = c.createGain();
      osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(Math.max(20, o.freq), t0);
      if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t0 + dur);
      var vol = o.gain == null ? 0.2 : o.gain;
      var atk = o.attack == null ? 0.006 : o.attack;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + atk);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g); g.connect(this.master);
      osc.start(t0); osc.stop(t0 + dur + 0.05);
      osc.onended = function () { try { g.disconnect(); } catch (e) {} };
    },

    noise: function (o) {
      if (!this.ready || !this.noiseBuf) return;
      var c = this.ctx, t0 = c.currentTime + (o.when || 0), dur = o.dur || 0.3;
      var src = c.createBufferSource(); src.buffer = this.noiseBuf;
      var f = c.createBiquadFilter();
      f.type = o.filter || 'lowpass';
      f.frequency.setValueAtTime(o.freq || 1200, t0);
      if (o.to) f.frequency.exponentialRampToValueAtTime(Math.max(40, o.to), t0 + dur);
      var g = c.createGain();
      var vol = o.gain == null ? 0.15 : o.gain;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start(t0); src.stop(t0 + dur + 0.05);
    },

    start: function () {
      this.resume();
      this.tone({ type: 'triangle', freq: 392, to: 784, dur: 0.16, gain: 0.14 });
      this.tone({ type: 'sine', freq: 784, to: 1175, dur: 0.22, gain: 0.09, when: 0.09 });
    },

    // 중력 반전: 위로 갈 땐 상승 글라이드, 아래로 갈 땐 하강 글라이드 + 바람 소리
    flip: function (up) {
      this.noise({
        dur: 0.1, gain: 0.09, filter: 'bandpass',
        freq: up ? 700 : 2200, to: up ? 2600 : 500
      });
      if (up) this.tone({ type: 'triangle', freq: 440, to: 990, dur: 0.095, gain: 0.11 });
      else this.tone({ type: 'triangle', freq: 740, to: 294, dur: 0.095, gain: 0.11 });
    },

    // 코어 수집: 콤보가 오를수록 펜타토닉 계단 음계로 한 칸씩 상승
    core: function (step) {
      var n = this.NOTE[Math.min(Math.max(0, step), this.NOTE.length - 1)];
      this.tone({ type: 'triangle', freq: n, dur: 0.16, gain: 0.17 });
      this.tone({ type: 'sine', freq: n * 2, dur: 0.24, gain: 0.08, attack: 0.004 });
    },

    dodge: function () {
      this.tone({ type: 'sine', freq: 220, dur: 0.07, gain: 0.05 });
    },

    milestone: function () {
      this.tone({ type: 'sine', freq: 1046.5, dur: 0.14, gain: 0.1, when: 0.05 });
      this.tone({ type: 'sine', freq: 1567.98, dur: 0.24, gain: 0.1, when: 0.12 });
    },

    fail: function () {
      this.tone({ type: 'sawtooth', freq: 260, to: 64, dur: 0.45, gain: 0.2 });
      this.tone({ type: 'square', freq: 110, to: 48, dur: 0.5, gain: 0.08, when: 0.02 });
      this.noise({ dur: 0.34, gain: 0.16, filter: 'lowpass', freq: 1800, to: 180 });
    }
  };

  /* ===================================================================
     6. DOM · 캔버스 · 레이아웃
     =================================================================== */
  var el = {
    app: $('app'), canvas: $('game'), hud: $('hud'),
    hudScore: $('hud-score'), hudRank: $('hud-rank'), hudBest: $('hud-best'),
    hudCombo: $('hud-combo'), hudMult: $('hud-mult'), hudTime: $('hud-time'),
    title: $('screen-title'), over: $('screen-over'),
    bestLine: $('best-line'), bestText: $('best-text'),
    btnStart: $('btn-start'), btnAgain: $('btn-again'), btnShare: $('btn-share'),
    callout: $('callout'), toast: $('toast'),
    rankLetter: $('rank-letter'), rankNote: $('rank-note'), newRecord: $('new-record'),
    overScore: $('over-score'), overTime: $('over-time'), overCombo: $('over-combo'),
    overDetail: $('over-detail'), overReason: $('over-reason'),
    bestCompare: $('best-compare'), overBest: $('over-best'),
    affiliateCard: $('affiliate-card'), affiliateLink: $('affiliate-link'),
    affiliateThumb: $('affiliate-thumb'), affiliateTitle: $('affiliate-title'),
    affiliateDesc: $('affiliate-desc'), affiliateDisclosure: $('affiliate-disclosure'),
    adSlot: $('ad-slot-infeed')
  };

  var cv = el.canvas;
  var ctx = cv.getContext('2d');
  var W = 0, H = 420, dpr = 1;
  var L = {
    cx: 195, cy: 226, fieldTop: 80, fieldMid: 226, fieldBot: 372,
    laneY: [150, 300], px: 90, R: 16, wallW: 10, coreR: 10
  };
  var bgCanvas = null;

  var COLORS = {
    cyan: '#7df9ff',
    magenta: '#ff3d9a',
    amber: '#ffd166',
    danger: '#ff4d6d'
  };

  function resize() {
    W = window.innerWidth || 390;
    H = window.innerHeight || 844;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    cv.style.width = W + 'px';
    cv.style.height = H + 'px';

    var fh = clamp(H * 0.66, 300, 640);
    var cy = H * 0.54;
    L.cx = W / 2;
    L.cy = cy;
    L.fieldTop = cy - fh / 2;
    L.fieldMid = cy;
    L.fieldBot = cy + fh / 2;
    L.laneY = [L.fieldTop + fh * 0.25, L.fieldBot - fh * 0.25];
    L.px = clamp(W * 0.23, 74, 250);
    L.R = clamp(fh * 0.032, 11, 20);
    L.wallW = clamp(W * 0.022, 8, 14);
    L.coreR = clamp(L.R * 0.62, 7, 12);
    buildBg();
    el.callout.style.top = Math.max(96, H * 0.20) + 'px';
  }

  function buildBg() {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(W));
    c.height = Math.max(1, Math.round(H));
    var g = c.getContext('2d');
    g.fillStyle = '#050608';
    g.fillRect(0, 0, W, H);
    var gr = g.createRadialGradient(L.cx, L.cy, 0, L.cx, L.cy, Math.max(W, H) * 0.72);
    gr.addColorStop(0, 'rgba(26,16,30,0.72)');
    gr.addColorStop(0.45, 'rgba(9,12,20,0.5)');
    gr.addColorStop(1, 'rgba(4,5,7,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);

    // 별가루
    var n = Math.round((W * H) / 15000);
    for (var i = 0; i < n; i++) {
      var x = Math.random() * W, y = Math.random() * H;
      var r = Math.random() < 0.86 ? Math.random() * 1.1 + 0.3 : Math.random() * 1.6 + 0.8;
      var a = Math.random() * 0.3 + 0.05;
      g.fillStyle = 'rgba(226,226,244,' + a.toFixed(3) + ')';
      g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    }
    bgCanvas = c;
  }

  /* ===================================================================
     7. 게임 상태
     =================================================================== */
  var G = {
    state: 'title',
    t: 0, scroll: 0,
    score: 0, combo: 0, maxCombo: 0, dodges: 0, coresGot: 0, flips: 0,
    lane: 1,                 // 0 = 위 레인(천장), 1 = 아래 레인(바닥)
    flipAnim: 0, flipFrom: 1,
    walls: [], cores: [], particles: [], texts: [],
    spawnActive: false, nextEventAt: 0.35, lastWallLane: -1, prevKind: 'wall',
    shake: 0, flash: 0, flashColor: COLORS.magenta,
    reason: '', deathT: 0, overAt: 0,
    best: loadBest(),
    lastRun: null,
    dust: []                 // 배경 속도감용 먼지 (좌→우로 흐름)
  };

  /* ===================================================================
     8. HUD · 콜아웃 · 토스트
     =================================================================== */
  var hudCache = { score: '', rank: '', combo: '', mult: '', time: '', best: '' };

  function updateHud(force) {
    if (force) { hudCache = { score: '', rank: '', combo: '', mult: '', time: '', best: '' }; }
    var sc = fmt(G.score);
    if (sc !== hudCache.score) { hudCache.score = sc; el.hudScore.textContent = sc; }
    var rk = rankOf(G.score).rank;
    if (rk !== hudCache.rank) {
      hudCache.rank = rk;
      el.hudRank.textContent = rk;
      el.hudRank.classList.toggle('is-top', isTopRank(rk));
    }
    var cb = String(G.combo);
    if (cb !== hudCache.combo) { hudCache.combo = cb; el.hudCombo.textContent = cb; }
    var mu = '×' + fmtMult(multFor(G.combo));
    if (mu !== hudCache.mult) { hudCache.mult = mu; el.hudMult.textContent = mu; }
    var tm = fmtTime(G.t);
    if (tm !== hudCache.time) { hudCache.time = tm; el.hudTime.textContent = tm; }
    var bs = (G.best && G.best.score > 0) ? fmt(G.best.score) : '—';
    if (bs !== hudCache.best) { hudCache.best = bs; el.hudBest.textContent = bs; }
  }

  function renderTitleBest() {
    if (G.best && G.best.score > 0) {
      el.bestLine.hidden = false;
      el.bestText.textContent = fmt(G.best.score) + ' · ' + G.best.rank +
        (G.best.time ? ' · ' + fmtTime(G.best.time) : '');
    } else {
      el.bestLine.hidden = true;
    }
  }

  function callout(main, sub, kind) {
    var c = el.callout;
    c.className = 'callout';
    c.innerHTML = '<b>' + main + '</b>' + (sub ? '<span>' + sub + '</span>' : '');
    void c.offsetWidth; // 애니메이션 재시작
    c.classList.add('show');
    if (kind) c.classList.add('is-' + kind);
  }

  var toastTimer = null;
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('show'); }, 2200);
  }

  var calloutTimer = null;
  function clearCalloutSoon() {
    clearTimeout(calloutTimer);
    calloutTimer = setTimeout(function () {
      el.callout.className = 'callout';
      el.callout.innerHTML = '';
    }, 1320);
  }

  /* ===================================================================
     9. 게임 흐름
     =================================================================== */
  function startRun() {
    if (G.state !== 'title' && G.state !== 'over') return;
    if (document.activeElement && document.activeElement.blur) {
      try { document.activeElement.blur(); } catch (e) {}
    }
    Audio.resume();
    Audio.start();

    G.state = 'playing';
    G.t = 0; G.scroll = 0;
    G.score = 0; G.combo = 0; G.maxCombo = 0; G.dodges = 0; G.coresGot = 0; G.flips = 0;
    G.lane = 1; G.flipAnim = 0; G.flipFrom = 1;
    G.walls.length = 0; G.cores.length = 0; G.particles.length = 0; G.texts.length = 0;
    G.nextEventAt = 0.35; G.lastWallLane = -1; G.prevKind = 'wall';
    G.shake = 0; G.flash = 0; G.reason = ''; G.deathT = 0;

    el.title.hidden = true;
    el.over.hidden = true;
    el.hud.classList.add('on');
    el.hud.setAttribute('aria-hidden', 'false');
    updateHud(true);
    callout('READY', '장벽이 오면 반대 레인으로 탭', 'ready');
    clearCalloutSoon();
  }

  function addWall(x, lane) {
    G.walls.push({ x: x, lane: lane, w: L.wallW, passed: false, seed: Math.random() * 10 });
  }
  function addCore(x, lane) {
    G.cores.push({ x: x, lane: lane, taken: false, spin: Math.random() * TAU });
  }

  // 이벤트(장벽/코어 무리) 스폰 — 모든 패턴은 반드시 통과 가능하도록 배치
  function spawnDue() {
    var guard = 0;
    while (G.state === 'playing' && G.t >= G.nextEventAt && guard++ < 4) {
      var t = G.t, sp = speedAt(t), x0 = W + 44;
      var gap = gapAt(t);
      var prevKind = G.prevKind;
      var lane, a, quick, i, cl, count, r;

      if (t < 4) {
        // 워밍업: 반드시 번갈아 나오는 단일 장벽 + 안전 레인 코어 2개
        lane = G.lastWallLane < 0 ? 1 : 1 - G.lastWallLane;
        addWall(x0, lane);
        addCore(x0 - sp * 0.42, 1 - lane);
        addCore(x0 - sp * 0.21, 1 - lane);
        G.lastWallLane = lane; G.prevKind = 'wall';
        G.nextEventAt = t + gap;
        continue;
      }

      r = Math.random();
      var pDouble = Math.min(0.34, 0.12 + (t - 4) * 0.008);

      if (r < 0.17) {
        // 코어 러시 (장벽 없음): 한 레인에 3~5개
        cl = Math.random() < 0.5 ? 0 : 1;
        count = 3 + (Math.random() < 0.45 ? 1 : 0) + (t > 22 && Math.random() < 0.45 ? 1 : 0);
        for (i = 0; i < count; i++) addCore(x0 + sp * 0.18 * i, cl);
        G.prevKind = 'core';
        G.nextEventAt = t + Math.max(gap, 0.18 * (count - 1) + 0.46);
      } else if (r < 0.17 + pDouble) {
        // 더블 플립: 장벽 a → 아주 짧은 간격으로 장벽 1-a, 그 사이 안전 레인(a)에 코어
        a = Math.random() < 0.5 ? 0 : 1;
        if (a === G.lastWallLane && t < 12) a = 1 - a;
        addWall(x0, a);
        quick = Math.max(0.40, gap * 0.62);
        addWall(x0 + sp * quick, 1 - a);
        if (Math.random() < 0.6) addCore(x0 + sp * quick * 0.5, a);
        G.lastWallLane = 1 - a; G.prevKind = 'double';
        G.nextEventAt = t + quick + gap;
      } else {
        // 단일 장벽 (+ 앞에 안전 레인으로 유도하는 코어)
        lane = Math.random() < 0.55 ? (1 - G.lastWallLane) : G.lastWallLane;
        if (t < 14 && lane === G.lastWallLane) lane = 1 - lane;
        addWall(x0, lane);
        if (Math.random() < 0.66) {
          if (prevKind === 'core') {
            addCore(x0 - sp * 0.24, 1 - lane);
          } else {
            addCore(x0 - sp * 0.42, 1 - lane);
            addCore(x0 - sp * 0.21, 1 - lane);
          }
        }
        G.lastWallLane = lane; G.prevKind = 'wall';
        G.nextEventAt = t + gap;
      }
    }
  }

  function flip() {
    if (G.state !== 'playing') return;
    Audio.resume();
    G.flipFrom = G.lane;
    G.lane = 1 - G.lane;
    G.flips++;
    G.flipAnim = 1;
    G.shake = Math.max(G.shake, reduceMotion ? 0 : 2.2);
    Audio.flip(G.lane === 0);
    spawnFlipBurst(L.laneY[G.flipFrom], 8);
    spawnFlipBurst(L.laneY[G.lane], 10);
  }

  function checkMilestone() {
    if (G.combo > 0 && G.combo % 10 === 0) {
      Audio.milestone();
      callout('COMBO ' + G.combo, '×' + fmtMult(multFor(G.combo)) + ' 배율', 'combo');
      clearCalloutSoon();
    }
  }

  function onDodge(w) {
    var mult = multFor(G.combo);
    var gain = Math.round(20 * mult);
    G.combo++; G.dodges++; G.maxCombo = Math.max(G.maxCombo, G.combo);
    G.score += gain;
    addFloat(L.px + 34, L.laneY[G.lane] - L.R - 12, '+' + gain, COLORS.cyan, 13);
    Audio.dodge();
    checkMilestone();
  }

  function onCore(c) {
    var mult = multFor(G.combo);
    var gain = Math.round(30 * mult);
    G.combo++; G.coresGot++; G.maxCombo = Math.max(G.maxCombo, G.combo);
    G.score += gain;
    c.taken = true;
    addFloat(c.x, L.laneY[c.lane] - L.coreR - 14, '+' + gain, COLORS.amber, 15);
    spawnCoreBurst(c.x, L.laneY[c.lane]);
    G.flash = Math.max(G.flash, 0.03);
    G.flashColor = COLORS.amber;
    Audio.core(G.combo - 1);
    checkMilestone();
  }

  function crash(w) {
    if (G.state !== 'playing') return;
    G.state = 'dying';
    G.reason = 'wall';
    G.deathT = 0;
    G.shake = reduceMotion ? 0 : 16;
    G.flash = 0.55; G.flashColor = COLORS.magenta;
    Audio.fail();
    spawnCrashBurst(L.px, L.laneY[G.lane]);
    callout('CRASH', '레이저 장벽에 닿았어', 'miss');
    clearCalloutSoon();
  }

  function showOver() {
    G.state = 'over';
    G.overAt = Date.now();

    var sc = Math.round(G.score);
    var rk = rankOf(sc);
    el.rankLetter.textContent = rk.rank;
    el.rankLetter.className = 'rank' + (isTopRank(rk.rank) ? ' is-top' : '');
    el.rankNote.textContent = rk.note;
    el.overReason.textContent = '레이저 장벽에 닿았어요 — 탭으로 반대 레인에 있으면 피할 수 있어요';
    el.overScore.textContent = fmt(sc);
    el.overTime.textContent = fmtTime(G.t);
    el.overCombo.textContent = String(G.maxCombo);
    el.overDetail.innerHTML = '장벽 <b>' + G.dodges + '</b> 회피 · 코어 <b>' + G.coresGot +
      '</b> 수집 · 플립 <b>' + G.flips + '</b>회';

    var prev = G.best;
    var isNew = sc > 0 && (!prev || sc > prev.score);
    el.newRecord.hidden = !isNew;
    if (isNew) {
      G.best = {
        score: sc, combo: G.maxCombo, rank: rk.rank, time: Math.round(G.t * 10) / 10,
        cores: G.coresGot, at: Date.now()
      };
      saveBest(G.best);
    }
    if (prev && prev.score > 0) {
      el.bestCompare.textContent = 'BEST ' + fmt(prev.score) + ' · ' + prev.rank + '  →  ' +
        (isNew ? 'NEW ' + fmt(sc) + ' · ' + rk.rank : fmt(sc) + ' · ' + rk.rank);
    } else {
      el.bestCompare.textContent = sc > 0 ? '첫 기록 등록 완료' : '';
    }
    el.overBest.textContent = (G.best && G.best.score > 0)
      ? fmt(G.best.score) + '점 · ' + G.best.rank
      : '—';

    G.lastRun = {
      score: sc, time: Math.round(G.t * 10) / 10, maxCombo: G.maxCombo,
      dodges: G.dodges, cores: G.coresGot, rank: rk.rank
    };

    renderAffiliate();
    renderAds();

    el.hud.classList.remove('on');
    el.hud.setAttribute('aria-hidden', 'true');
    el.over.hidden = false;
    var scroll = el.over.querySelector('.over-scroll');
    if (scroll) scroll.scrollTop = 0;
    renderTitleBest();
  }

  /* ===================================================================
     10. 연출 효과 (파티클 · 부유 텍스트 · 배경 먼지)
     =================================================================== */
  function addFloat(x, y, text, color, size) {
    G.texts.push({ x: x, y: y, vy: -42, life: 0.7, max: 0.7, text: text, color: color, size: size || 13 });
  }

  function spawnFlipBurst(y, count) {
    for (var i = 0; i < count; i++) {
      var ang = rand(0, TAU), sp = rand(40, 190);
      var maxLife = rand(0.22, 0.5);
      G.particles.push({
        x: L.px + rand(-L.R * 0.5, L.R * 0.5), y: y + rand(-L.R * 0.4, L.R * 0.4),
        vx: Math.cos(ang) * sp - 60, vy: Math.sin(ang) * sp * 0.7,
        life: maxLife, max: maxLife, size: rand(1.2, 2.8),
        color: Math.random() < 0.7 ? COLORS.cyan : '#ffffff'
      });
    }
  }

  function spawnCoreBurst(x, y) {
    for (var i = 0; i < 14; i++) {
      var ang = rand(0, TAU), sp = rand(60, 260);
      var maxLife = rand(0.25, 0.55);
      G.particles.push({
        x: x, y: y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
        life: maxLife, max: maxLife, size: rand(1.3, 3.2),
        color: Math.random() < 0.7 ? COLORS.amber : '#fff3d1'
      });
    }
  }

  function spawnCrashBurst(x, y) {
    var palette = [COLORS.magenta, COLORS.danger, '#ffd1e4', '#ffffff'];
    for (var i = 0; i < 46; i++) {
      var ang = rand(0, TAU), sp = rand(70, 520);
      var maxLife = rand(0.4, 0.95);
      G.particles.push({
        x: x, y: y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
        life: maxLife, max: maxLife, size: rand(1.5, 4.4),
        color: palette[Math.floor(Math.random() * palette.length)]
      });
    }
  }

  /* ===================================================================
     11. 업데이트
     =================================================================== */
  function update(dt) {
    var i, w, c, p, tx;

    if (G.state === 'playing') {
      G.t += dt;
      var sp = speedAt(G.t);
      G.scroll += sp * dt;

      spawnDue();

      // 장벽 이동 · 충돌 · 회피 판정
      for (i = G.walls.length - 1; i >= 0; i--) {
        w = G.walls[i];
        w.x -= sp * dt;
        if (!w.passed) {
          var overlapX = (w.x - w.w / 2 < L.px + L.R) && (w.x + w.w / 2 > L.px - L.R);
          if (overlapX && w.lane === G.lane) {
            crash(w);
            break;
          }
          if (w.x + w.w / 2 < L.px - L.R) {
            w.passed = true;
            onDodge(w);
          }
        }
        if (w.x < -60) G.walls.splice(i, 1);
      }

      // 코어 이동 · 수집 판정
      if (G.state === 'playing') {
        for (i = G.cores.length - 1; i >= 0; i--) {
          c = G.cores[i];
          c.x -= sp * dt;
          c.spin += dt * 4.2;
          if (!c.taken && c.lane === G.lane &&
              Math.abs(c.x - L.px) < L.R + L.coreR * 1.25) {
            onCore(c);
          }
          if (c.x < -40 || c.taken) G.cores.splice(i, 1);
        }
      }

      if (G.state === 'playing') updateHud(false);

      // 플립 잔상 감쇠
      if (G.flipAnim > 0) G.flipAnim = Math.max(0, G.flipAnim - dt / 0.17);
    } else if (G.state === 'dying') {
      G.deathT += dt;
      if (G.flipAnim > 0) G.flipAnim = Math.max(0, G.flipAnim - dt / 0.17);
      if (G.deathT >= 0.85) showOver();
    }

    // 파티클
    for (i = G.particles.length - 1; i >= 0; i--) {
      p = G.particles[i];
      p.life -= dt;
      if (p.life <= 0) { G.particles.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      var drag = Math.exp(-2.6 * dt);
      p.vx *= drag; p.vy *= drag;
    }
    // 부유 텍스트
    for (i = G.texts.length - 1; i >= 0; i--) {
      tx = G.texts[i];
      tx.life -= dt;
      if (tx.life <= 0) { G.texts.splice(i, 1); continue; }
      tx.y += tx.vy * dt;
      tx.vy *= Math.exp(-1.6 * dt);
    }

    if (G.shake > 0.05) G.shake *= Math.exp(-7 * dt); else G.shake = 0;
    if (G.flash > 0.001) G.flash *= Math.exp(-6 * dt); else G.flash = 0;
  }

  /* ===================================================================
     12. 렌더링
     =================================================================== */
  var GRID_STEP = 92, TICK_STEP = 46;

  function drawField(t) {
    var top = L.fieldTop, bot = L.fieldBot, mid = L.fieldMid;

    // 레인 배경 틴트
    var gTop = ctx.createLinearGradient(0, top, 0, mid);
    gTop.addColorStop(0, 'rgba(125,249,255,0.055)');
    gTop.addColorStop(1, 'rgba(125,249,255,0.012)');
    ctx.fillStyle = gTop;
    ctx.fillRect(0, top, W, mid - top);
    var gBot = ctx.createLinearGradient(0, mid, 0, bot);
    gBot.addColorStop(0, 'rgba(255,61,154,0.012)');
    gBot.addColorStop(1, 'rgba(255,61,154,0.055)');
    ctx.fillStyle = gBot;
    ctx.fillRect(0, mid, W, bot - mid);

    // 속도감 있는 수직 그리드
    var off = G.scroll % GRID_STEP;
    ctx.strokeStyle = 'rgba(255,255,255,0.032)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var x = -off; x < W + GRID_STEP; x += GRID_STEP) {
      ctx.moveTo(x + 0.5, top);
      ctx.lineTo(x + 0.5, bot);
    }
    ctx.stroke();

    // 상단 · 하단 레일
    ctx.save();
    ctx.shadowColor = 'rgba(125,249,255,0.55)';
    ctx.shadowBlur = 12;
    ctx.strokeStyle = 'rgba(125,249,255,0.42)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, top); ctx.lineTo(W, top); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,61,154,0.46)';
    ctx.shadowColor = 'rgba(255,61,154,0.55)';
    ctx.beginPath(); ctx.moveTo(0, bot); ctx.lineTo(W, bot); ctx.stroke();
    ctx.restore();

    // 레일 눈금 (스크롤)
    var toff = G.scroll % TICK_STEP;
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var tx = -toff; tx < W + TICK_STEP; tx += TICK_STEP) {
      ctx.moveTo(tx + 0.5, top);
      ctx.lineTo(tx + 0.5, top + 6);
      ctx.moveTo(tx + 0.5, bot);
      ctx.lineTo(tx + 0.5, bot - 6);
    }
    ctx.stroke();

    // 중앙 페이즈 라인 (점선)
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.20)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 13]);
    ctx.lineDashOffset = -G.scroll;
    ctx.beginPath(); ctx.moveTo(0, mid); ctx.lineTo(W, mid); ctx.stroke();
    ctx.restore();

    // 중앙 라인 양 끝 마커
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(W - 22, mid - 1, 14, 2);
    ctx.fillRect(8, mid - 1, 14, 2);
  }

  function drawWall(w, t) {
    var ww = w.w;
    var y0 = w.lane === 0 ? L.fieldTop : L.fieldMid;
    var y1 = w.lane === 0 ? L.fieldMid : L.fieldBot;
    var flicker = 0.86 + 0.14 * Math.sin(t * 22 + w.seed * 7);
    var pulse = 0.9 + 0.1 * Math.sin(t * 9 + w.seed);

    ctx.save();
    // 외곽 글로우
    ctx.fillStyle = 'rgba(255,61,154,' + (0.10 * flicker).toFixed(3) + ')';
    ctx.fillRect(w.x - ww * 2.1, y0, ww * 4.2, y1 - y0);
    // 본체
    ctx.shadowColor = 'rgba(255,61,154,0.95)';
    ctx.shadowBlur = 26;
    ctx.fillStyle = 'rgba(255,61,154,' + (0.92 * flicker).toFixed(3) + ')';
    ctx.fillRect(w.x - ww / 2, y0 + 2, ww, (y1 - y0) - 4);
    // 밝은 심선
    ctx.shadowBlur = 10;
    ctx.fillStyle = 'rgba(255,225,240,' + (0.95 * pulse).toFixed(3) + ')';
    ctx.fillRect(w.x - ww * 0.16, y0 + 4, ww * 0.32, (y1 - y0) - 8);
    ctx.shadowBlur = 0;

    // 상하 캡
    ctx.fillStyle = 'rgba(255,170,210,0.95)';
    ctx.fillRect(w.x - ww * 1.3, y0 - 1.5, ww * 2.6, 3);
    ctx.fillRect(w.x - ww * 1.3, y1 - 1.5, ww * 2.6, 3);

    // 이동 방향 화살표 느낌의 노치 (장벽 안쪽 위/아래)
    ctx.strokeStyle = 'rgba(255,235,245,0.55)';
    ctx.lineWidth = 1.4;
    var cyMid = (y0 + y1) / 2;
    for (var k = -1; k <= 1; k++) {
      var yy = cyMid + k * (y1 - y0) * 0.22;
      ctx.beginPath();
      ctx.moveTo(w.x - ww * 0.90, yy - 4);
      ctx.lineTo(w.x - ww * 1.18, yy);
      ctx.lineTo(w.x - ww * 0.90, yy + 4);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawCore(c, t) {
    var y = L.laneY[c.lane];
    var r = L.coreR;
    var pulse = 0.78 + 0.22 * Math.sin(t * 7 + c.spin);
    var scale = 0.92 + 0.08 * Math.sin(t * 6 + c.spin);

    ctx.save();
    // 할로
    var gr = ctx.createRadialGradient(c.x, y, 0, c.x, y, r * 3.2);
    gr.addColorStop(0, 'rgba(255,209,102,' + (0.38 * pulse).toFixed(3) + ')');
    gr.addColorStop(0.45, 'rgba(255,209,102,' + (0.12 * pulse).toFixed(3) + ')');
    gr.addColorStop(1, 'rgba(255,209,102,0)');
    ctx.fillStyle = gr;
    ctx.beginPath(); ctx.arc(c.x, y, r * 3.2, 0, TAU); ctx.fill();

    // 회전하는 다이아몬드
    ctx.translate(c.x, y);
    ctx.rotate(PI / 4 + Math.sin(c.spin * 0.6) * 0.25);
    ctx.scale(scale, scale);
    ctx.shadowColor = 'rgba(255,209,102,0.9)';
    ctx.shadowBlur = 18;
    ctx.fillStyle = 'rgba(255,209,102,0.96)';
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,248,224,0.98)';
    ctx.fillRect(-r * 0.46, -r * 0.46, r * 0.92, r * 0.92);
    ctx.restore();

    // 궤도 링
    ctx.save();
    ctx.strokeStyle = 'rgba(255,209,102,' + (0.42 * pulse).toFixed(3) + ')';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(c.x, y, r * 1.65, c.spin, c.spin + PI * 1.25); ctx.stroke();
    ctx.restore();
  }

  function drawPlayer(t) {
    var y = L.laneY[G.lane];
    var x = L.px, R = L.R;

    // 플립 잔상: 이전 레인 → 현재 레인 수직 빔 + 이전 위치 고스트
    if (G.flipAnim > 0) {
      var k = G.flipAnim;
      var fromY = L.laneY[G.flipFrom];
      ctx.save();
      ctx.strokeStyle = rgba(COLORS.cyan, (0.42 * k).toFixed(3));
      ctx.lineWidth = R * (0.5 + 1.1 * k);
      ctx.lineCap = 'round';
      ctx.shadowColor = rgba(COLORS.cyan, 0.6);
      ctx.shadowBlur = 18;
      ctx.beginPath(); ctx.moveTo(x, fromY); ctx.lineTo(x, y); ctx.stroke();
      ctx.shadowBlur = 0;

      ctx.fillStyle = rgba(COLORS.cyan, (0.22 * k).toFixed(3));
      ctx.beginPath(); ctx.arc(x, fromY, R * (0.7 + 0.5 * k), 0, TAU); ctx.fill();
      ctx.strokeStyle = rgba(COLORS.cyan, (0.5 * k).toFixed(3));
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, fromY, R * (1.1 + 0.9 * (1 - k)), 0, TAU); ctx.stroke();
      ctx.restore();
    }

    // 수평 잔상 트레일 (왼쪽으로)
    ctx.save();
    for (var i = 1; i <= 7; i++) {
      var f = i / 8;
      ctx.fillStyle = rgba(COLORS.cyan, (0.16 * (1 - f) * (1 - f)).toFixed(3));
      ctx.beginPath();
      ctx.arc(x - i * R * 0.95, y, R * (1 - f * 0.7), 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    // 글로우
    ctx.save();
    var gr = ctx.createRadialGradient(x, y, 0, x, y, R * 3.4);
    gr.addColorStop(0, 'rgba(125,249,255,0.42)');
    gr.addColorStop(0.4, 'rgba(125,249,255,0.14)');
    gr.addColorStop(1, 'rgba(125,249,255,0)');
    ctx.fillStyle = gr;
    ctx.beginPath(); ctx.arc(x, y, R * 3.4, 0, TAU); ctx.fill();

    // 플립 순간 살짝 늘어난 몸체
    var sq = G.flipAnim;
    ctx.translate(x, y);
    ctx.scale(1 - 0.16 * sq, 1 + 0.42 * sq);

    // 외곽 링
    ctx.strokeStyle = 'rgba(125,249,255,0.9)';
    ctx.lineWidth = 2;
    ctx.shadowColor = 'rgba(125,249,255,0.9)';
    ctx.shadowBlur = 18;
    ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.stroke();
    ctx.shadowBlur = 0;

    // 회전 아크
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(0, 0, R * 1.34, t * 3.2, t * 3.2 + PI * 0.7); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, R * 1.34, t * 3.2 + PI, t * 3.2 + PI * 1.7); ctx.stroke();

    // 코어
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(125,249,255,1)';
    ctx.shadowBlur = 16;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.46, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.restore();
  }

  function drawEffects() {
    var i, p, tx;
    for (i = 0; i < G.particles.length; i++) {
      p = G.particles[i];
      var k = Math.max(0, p.life / p.max);
      ctx.globalAlpha = Math.min(1, k * 1.15);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(0.3, p.size * (0.35 + 0.65 * k)), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (i = 0; i < G.texts.length; i++) {
      tx = G.texts[i];
      var a = Math.max(0, tx.life / tx.max);
      ctx.globalAlpha = Math.min(1, a * 1.3);
      ctx.font = '600 ' + tx.size + 'px "IBM Plex Mono", ui-monospace, monospace';
      ctx.fillStyle = tx.color;
      ctx.shadowColor = tx.color;
      ctx.shadowBlur = 10;
      ctx.fillText(tx.text, tx.x, tx.y);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  // 타이틀 화면 뒤에서 도는 데모(어트랙트) 연출
  function drawAttract(t) {
    var demoX = W * 0.62;
    var lane = Math.floor(t / 1.1) % 2;
    var y = L.laneY[lane];
    var prevY = L.laneY[1 - lane];
    // 레인 위 코어 하나
    var cx = demoX - ((t * 140) % (W + 120));
    drawCore({ x: cx, lane: lane, spin: t * 2 }, t);
    // 장벽 하나
    var wx = W - ((t * 140 + W * 0.55) % (W + 120));
    drawWall({ x: wx, lane: 1 - lane, w: L.wallW, seed: 1 }, t);
    // 오비
    var flipK = clamp(1 - ((t % 1.1) / 0.16), 0, 1);
    ctx.save();
    if (flipK > 0) {
      ctx.strokeStyle = rgba(COLORS.cyan, (0.4 * flipK).toFixed(3));
      ctx.lineWidth = L.R * 0.9;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(demoX, prevY); ctx.lineTo(demoX, y); ctx.stroke();
    }
    var gr = ctx.createRadialGradient(demoX, y, 0, demoX, y, L.R * 3.2);
    gr.addColorStop(0, 'rgba(125,249,255,0.4)');
    gr.addColorStop(0.4, 'rgba(125,249,255,0.13)');
    gr.addColorStop(1, 'rgba(125,249,255,0)');
    ctx.fillStyle = gr;
    ctx.beginPath(); ctx.arc(demoX, y, L.R * 3.2, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(125,249,255,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(demoX, y, L.R, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(demoX, y, L.R * 0.46, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function render(t) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (bgCanvas) ctx.drawImage(bgCanvas, 0, 0, W, H);

    ctx.save();
    if (G.shake > 0.1) {
      ctx.translate((Math.random() - 0.5) * G.shake, (Math.random() - 0.5) * G.shake);
    }

    drawField(t);

    if (G.state === 'title') {
      drawAttract(t);
    } else {
      var i;
      for (i = 0; i < G.cores.length; i++) {
        if (!G.cores[i].taken) drawCore(G.cores[i], t);
      }
      for (i = 0; i < G.walls.length; i++) drawWall(G.walls[i], t);

      if (G.state === 'dying') {
        // 피격 직후 오비는 깜빡임
        var blink = (Math.floor(G.deathT * 28) % 2 === 0);
        if (blink) drawPlayer(t);
      } else {
        drawPlayer(t);
      }
      drawEffects();
    }
    ctx.restore();

    if (G.flash > 0.004) {
      ctx.fillStyle = rgba(G.flashColor, Math.min(0.6, G.flash));
      ctx.fillRect(0, 0, W, H);
    }
  }

  var lastTs = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    if (!lastTs) lastTs = ts;
    var dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;
    update(dt);
    render(ts / 1000);
  }

  /* ===================================================================
     13. 공유 · 수익화 렌더
     =================================================================== */
  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(
        function () { return true; },
        function () { return legacyCopy(text); }
      );
    }
    return Promise.resolve(legacyCopy(text));
  }

  function shareText() {
    var r = G.lastRun || {
      score: Math.round(G.score), time: Math.round(G.t * 10) / 10,
      maxCombo: G.maxCombo, cores: G.coresGot, rank: rankOf(G.score).rank
    };
    var url = 'https://appl3juic2.github.io/phase-flip/';
    var line = 'PHASE FLIP — ' + fmtTime(r.time) + ' 생존 · ' + fmt(r.score) + '점 (' + r.rank + ')';
    if (r.maxCombo) line += ' · 최고 콤보 ' + r.maxCombo;
    return line + '! 너도 해봐\n' + url;
  }

  function shareRun() {
    var full = shareText();
    copyText(full).then(function (ok) {
      if (ok) toast('기록을 클립보드에 복사했어요');
      else toast('공유 문구: ' + full);
    });
  }

  function renderAffiliate() {
    var cp = MONETIZATION.coupang;
    if (!cp.enabled || !cp.products || !cp.products.length) {
      el.affiliateCard.hidden = true;
      return;
    }
    var p = cp.products[Math.floor(Math.random() * cp.products.length)];
    el.affiliateLink.href = p.link;
    el.affiliateTitle.textContent = p.title;
    el.affiliateDesc.textContent = p.desc || '';
    el.affiliateThumb.textContent = p.thumb || '◆';
    el.affiliateDisclosure.textContent = cp.disclosure;
    el.affiliateCard.hidden = false;
  }

  function renderAds() {
    var slot = el.adSlot;
    if (!slot || slot.getAttribute('data-loaded') === '1') return;
    var ad = MONETIZATION.adsense, fit = MONETIZATION.adfit;
    if (ad.enabled && ad.client) {
      var ins = document.createElement('ins');
      ins.className = 'adsbygoogle';
      ins.style.display = 'block';
      ins.setAttribute('data-ad-client', ad.client);
      if (ad.slot) ins.setAttribute('data-ad-slot', ad.slot);
      ins.setAttribute('data-ad-format', 'auto');
      ins.setAttribute('data-full-width-responsive', 'true');
      slot.appendChild(ins);
      slot.hidden = false;
      slot.setAttribute('data-loaded', '1');
      var s = document.createElement('script');
      s.async = true;
      s.crossOrigin = 'anonymous';
      s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(ad.client);
      document.head.appendChild(s);
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) {}
      return;
    }
    if (fit.enabled && fit.unit) {
      var d = document.createElement('ins');
      d.className = 'kakao_ad_area';
      d.style.display = 'block';
      d.setAttribute('data-ad-unit', fit.unit);
      d.setAttribute('data-ad-width', '320');
      d.setAttribute('data-ad-height', '100');
      slot.appendChild(d);
      slot.hidden = false;
      slot.setAttribute('data-loaded', '1');
      var s2 = document.createElement('script');
      s2.async = true;
      s2.src = 'https://t1.kakaocdn.net/kas/static/ba.min.js';
      document.head.appendChild(s2);
      return;
    }
    slot.hidden = true;
  }

  /* ===================================================================
     14. 입력 · 사운드 토글
     =================================================================== */
  function syncSoundUI() {
    var btns = document.querySelectorAll('[data-sound]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].setAttribute('aria-pressed', Audio.muted ? 'false' : 'true');
      btns[i].setAttribute('aria-label', Audio.muted ? '소리 켜기' : '소리 끄기');
    }
  }

  function toggleSound() {
    Audio.resume();
    Audio.setMuted(!Audio.muted);
    syncSoundUI();
    if (!Audio.muted) Audio.tone({ type: 'sine', freq: 880, dur: 0.1, gain: 0.12 });
  }

  function bind() {
    var soundBtns = document.querySelectorAll('[data-sound]');
    for (var i = 0; i < soundBtns.length; i++) {
      soundBtns[i].addEventListener('click', function (e) {
        e.stopPropagation();
        toggleSound();
      });
    }

    el.btnStart.addEventListener('click', function (e) {
      e.stopPropagation();
      startRun();
    });

    el.title.addEventListener('pointerdown', function (e) {
      if (e.target && e.target.closest && e.target.closest('button, a')) return;
      if (G.state === 'title') {
        Audio.resume();
        startRun();
      }
    });

    el.btnAgain.addEventListener('click', function () { startRun(); });
    el.btnShare.addEventListener('click', function () { shareRun(); });

    // 게임 표면 1탭 = 중력 반전
    cv.addEventListener('pointerdown', function (e) {
      if (G.state !== 'playing') return;
      if (e.cancelable) e.preventDefault();
      flip();
    });

    window.addEventListener('keydown', function (e) {
      if (e.repeat) return;
      var k = e.code || e.key;

      if (k === 'KeyM') { toggleSound(); return; }

      if (G.state === 'playing') {
        if (k === 'Space' || k === 'Enter' || k === 'NumpadEnter' || k === 'ArrowUp' ||
            k === 'ArrowDown' || k === 'KeyW' || k === 'KeyS' || e.key === ' ') {
          e.preventDefault();
          flip();
        }
        return;
      }

      var isActivate = (k === 'Space' || k === 'Enter' || k === 'NumpadEnter' || e.key === ' ');
      var onBtn = e.target && e.target.tagName === 'BUTTON';

      if (G.state === 'title') {
        if (onBtn && isActivate) return;
        if (isActivate || k === 'KeyR') {
          e.preventDefault();
          startRun();
        }
        return;
      }

      if (G.state === 'over') {
        if (onBtn && isActivate) return;
        if (isActivate || k === 'KeyR') {
          e.preventDefault();
          if (Date.now() - G.overAt < 420) return; // 종료 직후 연타 방지
          startRun();
        }
      }
    });
  }

  /* ===================================================================
     15. 테스트 훅 · 초기화
     =================================================================== */
  window.__PHASEFLIP__ = {
    G: G,
    L: L,
    start: startRun,
    flip: flip,
    state: function () { return G.state; },
    info: function () {
      var nearest = null, minD = Infinity;
      for (var i = 0; i < G.walls.length; i++) {
        var w = G.walls[i];
        var d = w.x - L.px;
        if (d + w.w / 2 > -L.R && d < minD) { minD = d; nearest = w; }
      }
      return {
        state: G.state, t: G.t, score: Math.round(G.score), combo: G.combo,
        maxCombo: G.maxCombo, mult: multFor(G.combo), lane: G.lane,
        dodges: G.dodges, cores: G.coresGot, flips: G.flips,
        walls: G.walls.length, coresOnField: G.cores.length,
        speed: speedAt(G.t), px: L.px, R: L.R, wallW: L.wallW,
        nearestLane: nearest ? nearest.lane : -1,
        nearestDist: nearest ? nearest.x - L.px : 9999,
        reason: G.reason
      };
    }
  };

  function init() {
    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', function () { setTimeout(resize, 120); });
    bind();
    syncSoundUI();
    renderTitleBest();
    G.state = 'title';
    el.title.hidden = false;
    el.over.hidden = true;
    el.hud.classList.remove('on');
    requestAnimationFrame(frame);
  }

  init();
})();
