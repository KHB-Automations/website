/* KHB website: layout, the page drawing and the animations.
   The page is one long drawing. A lattice walk starts at "You are here",
   tangles through the problems, is magnified in Detail A, straightens through
   the five steps, then becomes the logo's three stripes. Everything is measured
   from the real layout, so it redraws itself to fit any screen. */
(function () {
  'use strict';

  var doc = document, html = doc.documentElement;
  var K = window.KHBWalk;
  var REDUCE = html.classList.contains('reduce');
  var HAS = !!(window.gsap && window.ScrollTrigger);
  var ANIM = HAS && !REDUCE;
  var NS = 'http://www.w3.org/2000/svg';
  var SEED = 1919;          // the year the Bauhaus opened
  var PEN_LINE = 0.62;      // the pen follows this line, as a share of the screen height

  if (!ANIM) html.classList.remove('anim');
  if (HAS) {
    gsap.registerPlugin.apply(gsap, [window.ScrollTrigger, window.SplitText, window.ScrambleTextPlugin, window.DrawSVGPlugin].filter(Boolean));
  }
  var CAN_SPLIT = ANIM && !!window.SplitText;
  var CAN_SCRAMBLE = ANIM && !!window.ScrambleTextPlugin;
  var CAN_DRAW = ANIM && !!window.DrawSVGPlugin;

  /* ---------- helpers ---------- */
  function $(s, r) { return (r || doc).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || doc).querySelectorAll(s)); }
  function el(tag, attrs, parent) {
    var e = doc.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  // Page position from layout offsets, so running animations don't skew it.
  function box(e) {
    var x = 0, y = 0, n = e;
    while (n) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
    var w = e.offsetWidth, h = e.offsetHeight;
    return { x: x, y: y, w: w, h: h, r: x + w, b: y + h, cx: x + w / 2, cy: y + h / 2 };
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function sign3(n) {
    var s = String(Math.abs(n));
    while (s.length < 3) s = '0' + s;
    return (n < 0 ? '−' : '+') + s;
  }
  function f1(v) { return (Math.round(v * 10) / 10).toString(); }
  function debounce(fn, ms) { var t; return function () { clearTimeout(t); t = setTimeout(fn, ms); }; }
  function isDesk() { return window.matchMedia('(min-width: 900px)').matches; }

  /* ---------- state ---------- */
  var S = {
    L: null, walk: null, ribbon: null, marks: [], map: null, route: null, stage: null,
    s: 0, f: 0, introDone: !ANIM, built: false, sheet: null, lastXY: '', penOn: false, finaleTop: 1
  };
  var layer = $('#layer');
  var gMarks = $('.l-marks', layer), gWalk = $('.l-walk', layer), gRibbon = $('.l-ribbon', layer), gNodes = $('.l-nodes', layer);
  var pen = $('.pen'), penT = $('.pen-t'), mhN = $('.mh-n'), mhT = $('.mh-t'), mhXY = $('.mh-xy');

  /* ---------- fixed decoration ---------- */
  function decorate() {
    var t = $('.g-ticks');
    if (t && !t.firstChild) {
      for (var x = -224; x <= 224; x += 16) {
        if (!x) continue;
        var big = x % 64 === 0;
        el('path', { d: 'M' + x + ' ' + (big ? -7 : -3.5) + 'V' + (big ? 7 : 3.5) }, t);
      }
    }
    var lt = $('.lp-ticks');
    if (lt && !lt.firstChild) {
      for (var a = 0; a < 360; a += 3) {
        var r1 = a % 30 === 0 ? 197 : a % 15 === 0 ? 192 : 188;
        var c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180);
        el('line', { x1: f1(184 * c), y1: f1(184 * s), x2: f1(r1 * c), y2: f1(r1 * s) }, lt);
      }
    }
  }

  /* ---------- measure the layout ---------- */
  function measure() {
    var desk = isDesk();
    var o = box($('#origin'));
    var L = {
      desk: desk, u: desk ? 16 : 8, vw: html.clientWidth,
      O: { x: o.cx, y: o.cy },
      T: box($('.track--tangle')),
      callouts: $$('.callout').map(function (c) {
        return { el: c, li: box(c), n: box($('.co-n', c)), feature: c.getAttribute('data-feature') };
      }),
      closing: box($('.closing')),
      D: box($('.track--detail')),
      loupe: box($('.loupe-box')),
      nodes: $$('.step .node').map(box),
      steps: $$('.step'),
      secDetail: box($('#one-thing')),
      secSteps: box($('#how')),
      gains: box($('.gain-list')),
      gainsGrid: box($('.gains-grid')),
      finale: box($('#book')),
      stageTrack: box($('.stage-track')),
      mainH: $('main').offsetHeight
    };
    L.gap = parseFloat(getComputedStyle($('.gains-grid')).columnGap) || 0;
    return L;
  }

  /* ---------- plan the route through the page ---------- */
  function plan(L) {
    var legs = [], T = L.T, D = L.D, u = L.u, spineX = L.nodes[0].cx;
    if (L.desk) {
      // From "You are here" down into the tangle.
      legs.push({ x: T.x + T.w * 0.66, y: T.y + u, tau: 0.5, mi: 3, mj: 1 });
      // The five things the copy names, each at the height of its line.
      var prevY = T.y + u;
      L.callouts.forEach(function (c, k) {
        // Two loose waypoints before each scene, so the path wanders like the real thing.
        var r = K.rng(SEED + k * 31);
        for (var q = 1; q <= 2; q++) {
          legs.push({ x: T.x + T.w * (0.12 + r() * 0.76), y: prevY + (c.n.cy - prevY) * q / 3, tau: 0.95, rect: T });
        }
        prevY = c.n.cy;
        legs.push({
          x: T.x + T.w * (k % 2 ? 0.74 : 0.3), y: c.n.cy, tau: 0.9, rect: T,
          feature: c.feature, key: k, size: c.feature === 'knot' ? 2 : 3, trips: 7,
          prefer: c.feature === 'deadend' ? -1 : 0
        });
      });
      legs.push({ x: T.x + T.w * 0.5, y: L.closing.b, tau: 0.75, rect: T });
      // Across to Detail A, into the knot, and out the bottom.
      legs.push({ x: D.cx, y: L.secDetail.y + u * 3, tau: 0.45, mi: 1, mj: 1 });
      legs.push({ x: D.cx, y: L.loupe.cy, tau: 0.6, rect: D, feature: 'knot', key: 'detail', size: 3, trips: 10 });
      legs.push({ x: D.cx, y: D.b, tau: 0.45, rect: D });
      // Across the gap to the spine of the five steps.
      var gy = L.secSteps.y - Math.min(90, (L.secSteps.y - D.b) / 2);
      legs.push({ x: D.cx, y: gy, tau: 0.3, mi: 1, mj: 0 });
      legs.push({ x: spineX, y: gy, tau: 0.35, mi: 0, mj: 2 });
    } else {
      // Phones: the walk runs down the left gutter and tangles inside one figure.
      legs.push({ x: spineX, y: T.y - u * 3, tau: 0.45, mi: 1, mj: 1 });
      legs.push({ x: T.x + u * 3, y: T.y + u * 3, tau: 0.35, mi: 0, mj: 1 });
      var n = L.callouts.length;
      L.callouts.forEach(function (c, k) {
        legs.push({
          x: T.x + T.w * (k % 2 ? 0.72 : 0.3), y: T.y + T.h * (k + 0.75) / (n + 0.5), tau: 0.82, rect: T,
          feature: c.feature, key: k, size: 2, trips: 6
        });
      });
      legs.push({ x: T.x + u * 3, y: T.b - u * 3, tau: 0.7, rect: T });
      legs.push({ x: spineX, y: T.b - u * 3, tau: 0.25, mi: 0, mj: 1 });
      legs.push({ x: spineX, y: L.loupe.cy, tau: 0.5, rect: D, feature: 'knot', key: 'detail', size: 2, trips: 10 });
    }
    // The five steps: each leg a little straighter than the last.
    var taus = [0.62, 0.46, 0.3, 0.15, 0];
    L.nodes.forEach(function (nd, k) {
      legs.push({ x: spineX, y: nd.cy, tau: taus[k], band: 2, node: k, straight: k === L.nodes.length - 1 });
    });
    return legs;
  }

  function runWalk(L, legs) {
    var u = L.u, O = L.O;
    function I(x) { return Math.round((x - O.x) / u); }
    function J(y) { return Math.round((y - O.y) / u); }
    var w = new K.Walker(SEED, 0, 0), marks = {}, nodes = [];
    legs.forEach(function (g) {
      var ti = I(g.x), tj = J(g.y);
      var mi = g.mi == null ? 2 : g.mi, mj = g.mj == null ? 1 : g.mj;
      var b = { i0: Math.min(w.i, ti) - mi, i1: Math.max(w.i, ti) + mi, j0: Math.min(w.j, tj) - mj, j1: Math.max(w.j, tj) + mj };
      if (g.rect) {
        var r = g.rect;
        b = {
          i0: Math.min(I(r.x) + 1, w.i, ti), i1: Math.max(I(r.r) - 1, w.i, ti),
          j0: Math.min(J(r.y), w.j, tj), j1: Math.max(J(r.b), w.j, tj)
        };
      }
      if (g.band != null) { b.i0 = Math.min(w.i, ti) - g.band; b.i1 = Math.max(w.i, ti) + g.band; }
      if (g.straight) w.straight(ti, tj); else w.to(ti, tj, { tau: g.tau, box: b });
      if (g.feature) {
        var left = w.i - b.i0, right = b.i1 - w.i, side = right >= left ? 1 : -1;
        if (g.prefer && (g.prefer < 0 ? left : right) > (g.size || 3) * 2 + 1) side = g.prefer;
        marks[g.key] = w.feature(g.feature, side, g.size, g.trips, b);
      }
      if (g.node != null) nodes[g.node] = { i: w.i, j: w.j, idx: w.pts.length - 1 };
    });
    return { w: w, marks: marks, nodes: nodes };
  }

  /* ---------- draw it ---------- */
  function renderWalk(L, R) {
    var u = L.u, O = L.O, pts = R.w.pts;
    layer.setAttribute('width', L.vw);
    layer.setAttribute('height', L.mainH);
    layer.setAttribute('viewBox', '0 0 ' + L.vw + ' ' + L.mainH);
    gWalk.textContent = '';
    var px = pts.map(function (p) { return [O.x + p[0] * u, O.y + p[1] * u]; });
    var track = new K.Track(px), chunks = [], CH = 90;
    for (var a = 0; a < pts.length - 1; a += CH) {
      var b = Math.min(a + CH, pts.length - 1), len = (b - a) * u;
      var p = el('path', { d: K.latticePath(pts, u, O.x, O.y, a, b), id: 'wk-' + chunks.length, fill: 'none', stroke: 'currentColor', 'stroke-linecap': 'square' }, gWalk);
      p.style.strokeDasharray = len + ' ' + (len + 20);
      p.style.strokeDashoffset = String(len);
      p.style.visibility = 'hidden';
      var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (var k = a; k <= b; k++) {
        var q = px[k];
        if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0];
        if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1];
      }
      chunks.push({ el: p, s0: a * u, len: len, drawn: -1, bb: [x0, y0, x1, y1] });
    }
    return { track: track, chunks: chunks, total: track.total, lastS: -1 };
  }

  function renderMarks(L, R, walk) {
    gMarks.textContent = '';
    gNodes.textContent = '';
    var u = L.u, O = L.O, out = [];
    function P(m) { return [O.x + m.i * u, O.y + m.j * u]; }

    // Numbered rings on the knot, dead end, loop, detour and fork.
    L.callouts.forEach(function (c, k) {
      var m = R.marks[k];
      if (!m) return;
      var A = P(m);
      var r = (m.type === 'knot' ? 3.3 : m.type === 'detour' ? 2.2 : m.type === 'loop' ? 2.7 : 2.4) * u;
      if (!L.desk) r = Math.max(r, 15);
      var g = el('g', { class: 'mk' }, gMarks);
      var ring = el('circle', { class: 'mk-ring', cx: f1(A[0]), cy: f1(A[1]), r: f1(r) }, g);
      var lead = null, dot = null;
      if (L.desk) {
        var S0 = [c.li.r + 12, c.n.cy];
        var dx = A[0] - S0[0], dy = A[1] - S0[1], dd = Math.sqrt(dx * dx + dy * dy) || 1;
        var E = [A[0] - dx / dd * (r + 3), A[1] - dy / dd * (r + 3)];
        lead = el('path', { class: 'mk-lead', d: 'M' + f1(S0[0]) + ' ' + f1(S0[1]) + 'L' + f1(E[0]) + ' ' + f1(E[1]) }, g);
        dot = el('circle', { class: 'mk-dot', cx: f1(S0[0]), cy: f1(S0[1]), r: 2.5 }, g);
      }
      var tag = el('g', { class: 'mk-tag', transform: 'translate(' + f1(A[0] + r * 0.72) + ' ' + f1(A[1] - r * 0.72) + ')' }, g);
      el('circle', { r: 9 }, tag);
      var tx = el('text', { y: 3.6 }, tag);
      tx.textContent = String(k + 1);
      out.push({ s: walk.track.s[m.from] + u * 2, el: c.el, ring: ring, lead: lead, dot: dot, tag: tag, on: null });
    });

    // Detail A: a dashed circle on the page and a cone out to the magnifier.
    var dm = R.marks.detail;
    if (dm) {
      var Kp = P(dm), lb = L.loupe, sc = lb.w / 440;
      var LC = [lb.x + lb.w / 2, lb.y + lb.h / 2], lr = 181 * sc, r1 = 176 / 3;
      var g2 = el('g', { class: 'src' }, gMarks);
      var ring2 = el('circle', { class: 'src-ring', cx: f1(Kp[0]), cy: f1(Kp[1]), r: f1(r1) }, g2);
      var cones = K.tangents(Kp, r1, LC, lr).map(function (t) {
        return el('path', { class: 'src-cone', d: 'M' + f1(t[0][0]) + ' ' + f1(t[0][1]) + 'L' + f1(t[1][0]) + ' ' + f1(t[1][1]) }, g2);
      });
      var lbl = el('text', { class: 'src-tag', x: f1(Kp[0] - r1 * 0.78), y: f1(Kp[1] - r1 * 0.78 - 6), 'text-anchor': 'end' }, g2);
      lbl.textContent = 'A';
      zoomLoupe(Kp, walk, r1);
      out.push({ s: walk.track.s[dm.from], src: true, ring: ring2, cones: cones, lbl: lbl, on: null });
    }

    // The five stations.
    R.nodes.forEach(function (n, k) {
      var p = P(n), last = k === R.nodes.length - 1;
      var c = el('circle', { class: 'nd-ring', cx: f1(p[0]), cy: f1(p[1]), r: last ? (L.desk ? 14 : 9) : (L.desk ? 7 : 5) }, gNodes);
      out.push({ node: true, s: walk.track.s[n.idx] - 1, ring: c, el: L.steps[k], on: null });
    });
    return out;
  }

  // The magnifier shows the same drawing, three times larger. Only the pieces
  // near the knot are referenced, to keep it light.
  function zoomLoupe(Kp, walk, r1) {
    var z = $('.lp-zoom');
    z.textContent = '';
    z.setAttribute('transform', 'scale(3) translate(' + f1(-Kp[0]) + ' ' + f1(-Kp[1]) + ')');
    var pad = r1 + 24;
    walk.chunks.forEach(function (ch, k) {
      var b = ch.bb;
      if (b[2] < Kp[0] - pad || b[0] > Kp[0] + pad || b[3] < Kp[1] - pad || b[1] > Kp[1] + pad) return;
      el('use', { href: '#wk-' + k }, z);
    });
  }

  // The three stripes: from the last station, round the "What you get back"
  // panel, down the spine and out across the top of the last sheet.
  function renderRibbon(L, R) {
    gRibbon.textContent = '';
    var u = L.u, O = L.O, last = R.nodes[R.nodes.length - 1];
    var sx = O.x + last.i * u, sy = O.y + last.j * u;
    var desk = L.desk, rad = desk ? 56 : 22, sw = desk ? 6 : 3.4, g = desk ? 8.5 : 4.8;
    var G = L.gains, GG = L.gainsGrid, colW = (GG.w - 11 * L.gap) / 12;
    var rx = desk ? GG.r - colW / 2 : L.vw - 10;
    var pad = desk ? 56 : 32, top = G.y - pad, bot = G.b + pad;
    var by = L.finale.y + (desk ? 70 : 46);
    var V = K.cleanRoute([[sx, sy], [sx, top], [rx, top], [rx, bot], [sx, bot], [sx, by], [L.vw + 60, by]]);
    var names = ['rust', 'orange', 'amber'], offs = [g, 0, -g];
    var paths = offs.map(function (o, k) {
      var p = el('path', { class: 'rb rb-' + names[k], d: K.ribbonPath(V, rad, o) }, gRibbon);
      p.style.strokeWidth = sw;
      var len = p.getTotalLength();
      p.style.strokeDasharray = len + ' ' + (len + 20);
      p.style.strokeDashoffset = String(len);
      p.style.visibility = 'hidden';
      return { el: p, len: len };
    });
    return { track: new K.Track(V), paths: paths, f: -1 };
  }

  /* ---------- the journey map (route rail and finale) ---------- */
  function buildMap() {
    var w = new K.Walker(4207, 4, 0), B = { i0: 0, i1: 8, j0: 0, j1: 64 };
    var legs = [[1, 6, 0.9], [7, 12, 0.9, 'knot'], [2, 19, 0.9, 'loop'], [7, 26, 0.85, 'deadend'], [1, 33, 0.85],
      [7, 40, 0.85, 'detour'], [3, 47, 0.8, 'fork'], [7, 54, 0.7], [3, 59, 0.6]];
    legs.forEach(function (g) {
      w.to(g[0], g[1], { tau: g[2], box: B });
      if (g[3]) w.feature(g[3], (B.i1 - w.i) >= (w.i - B.i0) ? 1 : -1, 2, 6, B);
    });
    w.to(4, 64, { tau: 0.25, box: B });
    var lerw = K.loopErase(w.pts);
    return { pts: w.pts, lerw: lerw, track: new K.Track(w.pts), lerwTrack: new K.Track(lerw) };
  }

  var MAP_VB = '-1.5 -1.5 11 67';

  function renderRoute(M) {
    var r = $('#route-svg');
    r.textContent = '';
    r.setAttribute('viewBox', MAP_VB);
    var d = K.latticePath(M.pts, 1, 0, 0);
    el('path', { class: 'map-ghost', d: d }, r);
    var ink = el('path', { class: 'map-ink', d: d }, r);
    var len = M.track.total;
    ink.style.strokeDasharray = len + ' ' + (len + 2);
    ink.style.strokeDashoffset = String(len);
    el('circle', { class: 'map-dot', cx: 4, cy: 0, r: 0.6 }, r);
    el('path', { class: 'map-x', d: 'M3.3 63.3L4.7 64.7M4.7 63.3L3.3 64.7' }, r);
    var here = el('circle', { class: 'map-here', cx: 4, cy: 0, r: 0.55 }, r);
    return { ink: ink, len: len, here: here, pct: $('.route-pct'), p: -1 };
  }

  function renderStage(M) {
    var s = $('#stage-map');
    s.textContent = '';
    s.setAttribute('viewBox', MAP_VB);
    var walk = el('path', { class: 'st-walk', d: K.latticePath(M.pts, 1, 0, 0) }, s);
    var lerw = el('path', { class: 'st-lerw', d: K.polyPath(M.lerw) }, s);
    var lerwLen = M.lerwTrack.total;
    lerw.style.strokeDasharray = lerwLen + ' ' + (lerwLen + 2);
    lerw.style.strokeDashoffset = String(lerwLen);
    // The logo's three bars, in the logo's own proportions.
    var H = 64, bw = H * 0.1332, gap = H * 0.0412, cx = 4;
    var xs = [cx - bw * 1.5 - gap, cx - bw / 2, cx + bw / 2 + gap];
    var bars = xs.map(function (x, k) {
      return el('rect', { class: 'st-bar st-bar-' + (k + 1), x: cx - 0.18, y: 0, width: 0.36, height: H, opacity: 0 }, s);
    });
    var dot = el('circle', { class: 'st-dot', cx: 4, cy: 0, r: 0.75 }, s);
    var X = el('path', { class: 'st-x', d: 'M3.2 63.2L4.8 64.8M4.8 63.2L3.2 64.8' }, s);
    var l1 = el('text', { class: 'st-lbl', x: -1.6, y: 0.4, 'text-anchor': 'end' }, s);
    l1.textContent = 'You are here';
    var l2 = el('text', { class: 'st-lbl', x: -1.6, y: 64.4, 'text-anchor': 'end' }, s);
    l2.textContent = 'Where you want to be';
    return { walk: walk, lerw: lerw, lerwLen: lerwLen, bars: bars, xs: xs, bw: bw, dot: dot, X: X, labels: [l1, l2] };
  }

  // Pull the loop-erased path tight: every point slides toward a straight line.
  function setTaut(t) {
    var M = S.map, P = M.lerw, n = P.length, s = M.lerwTrack.s, tot = M.lerwTrack.total, pts = new Array(n);
    for (var k = 0; k < n; k++) {
      var ty = 64 * (s[k] / tot);
      pts[k] = [P[k][0] + (4 - P[k][0]) * t, P[k][1] + (ty - P[k][1]) * t];
    }
    S.stage.lerw.setAttribute('d', K.polyPath(pts));
  }

  /* ---------- build (and rebuild on resize) ---------- */
  function build() {
    var L = measure();
    S.L = L;
    var R = runWalk(L, plan(L));
    S.walk = renderWalk(L, R);
    S.marks = renderMarks(L, R, S.walk);
    S.ribbon = renderRibbon(L, R);
    S.finaleTop = Math.max(1, L.stageTrack.y);
    $$('.callout, .step').forEach(function (n) { n.classList.remove('on'); });
    if (CAN_DRAW) hideMarks();
    S.built = true;
    if (!ANIM) {
      S.s = S.walk.total; S.f = 1; S.introDone = true;
      drawWalk(S.s); drawRibbon(1); updateMarks(S.s);
      return;
    }
    var line = window.scrollY + window.innerHeight * PEN_LINE;
    S.s = S.introDone ? S.walk.track.lengthAtY(line) : 0;
    S.f = S.s >= S.walk.total - 0.5 ? S.ribbon.track.lengthAtY(line) / S.ribbon.track.total : 0;
    drawWalk(S.s); drawRibbon(S.f); updateMarks(S.s);
  }

  function hideMarks() {
    S.marks.forEach(function (m) {
      m.on = false;
      if (m.node) return;
      if (m.src) {
        gsap.set(m.ring, { autoAlpha: 0 });
        gsap.set(m.cones, { drawSVG: '0% 0%' });
        gsap.set(m.lbl, { autoAlpha: 0 });
        return;
      }
      gsap.set(m.ring, { drawSVG: '0% 0%' });
      if (m.lead) gsap.set(m.lead, { drawSVG: '0% 0%' });
      if (m.dot) gsap.set(m.dot, { autoAlpha: 0 });
      gsap.set(m.tag, { scale: 0, transformOrigin: '50% 50%' });
    });
  }

  /* ---------- every frame ---------- */
  function drawWalk(s) {
    var W = S.walk;
    if (Math.abs(s - W.lastS) < 0.05) return;
    W.lastS = s;
    for (var c = 0; c < W.chunks.length; c++) {
      var ch = W.chunks[c], d = clamp(s - ch.s0, 0, ch.len);
      if (Math.abs(d - ch.drawn) < 0.05) continue;
      ch.drawn = d;
      ch.el.style.visibility = d > 0 ? 'visible' : 'hidden';
      ch.el.style.strokeDashoffset = (ch.len - d).toFixed(1);
    }
  }

  function drawRibbon(f) {
    var R = S.ribbon;
    if (Math.abs(f - R.f) < 0.0002) return;
    R.f = f;
    for (var k = 0; k < R.paths.length; k++) {
      var p = R.paths[k];
      p.el.style.visibility = f > 0 ? 'visible' : 'hidden';
      p.el.style.strokeDashoffset = (p.len * (1 - f)).toFixed(1);
    }
  }

  function updateMarks(s) {
    for (var k = 0; k < S.marks.length; k++) {
      var m = S.marks[k], on = s >= m.s;
      if (on === m.on) continue;
      m.on = on;
      showMark(m, on);
    }
  }

  function showMark(m, on) {
    if (m.node) { m.ring.classList.toggle('on', on); m.el.classList.toggle('on', on); return; }
    if (m.el) m.el.classList.toggle('on', on);
    if (!CAN_DRAW) return;
    if (m.src) {
      gsap.to(m.ring, { autoAlpha: on ? 1 : 0, duration: 0.6, ease: 'power2.out', overwrite: true });
      gsap.to(m.cones, { drawSVG: on ? '0% 100%' : '0% 0%', duration: 1, ease: 'power2.inOut', overwrite: true });
      gsap.to(m.lbl, { autoAlpha: on ? 1 : 0, duration: 0.4, overwrite: true });
      return;
    }
    gsap.to(m.ring, { drawSVG: on ? '0% 100%' : '0% 0%', duration: 0.8, ease: 'power2.inOut', overwrite: true });
    if (m.lead) gsap.to(m.lead, { drawSVG: on ? '0% 100%' : '0% 0%', duration: 0.7, delay: on ? 0.15 : 0, ease: 'power2.inOut', overwrite: true });
    if (m.dot) gsap.to(m.dot, { autoAlpha: on ? 1 : 0, duration: 0.3, overwrite: true });
    gsap.to(m.tag, { scale: on ? 1 : 0, duration: 0.5, ease: on ? 'back.out(2.2)' : 'power2.in', overwrite: true });
  }

  function updatePen() {
    var W = S.walk, R = S.ribbon, p, active;
    if (S.s < W.total - 0.5) { p = W.track.pointAt(S.s); active = S.introDone; }
    else { p = R.track.pointAt(S.f * R.track.total); active = S.f < 0.998; }
    pen.style.transform = 'translate3d(' + p[0].toFixed(1) + 'px,' + p[1].toFixed(1) + 'px,0)';
    if (active !== S.penOn) { S.penOn = active; pen.classList.toggle('on', active); }
    var L = S.L, gx = Math.round((p[0] - L.O.x) / L.u), gy = Math.round((p[1] - L.O.y) / L.u);
    var key = gx + ',' + gy;
    if (key !== S.lastXY) {
      S.lastXY = key;
      var t = 'x ' + sign3(gx) + ' y ' + sign3(gy);
      penT.textContent = t;
      mhXY.textContent = t;
    }
  }

  function updateRoute(sy) {
    var R = S.route;
    if (!R) return;
    var p = clamp(sy / S.finaleTop, 0, 1);
    if (Math.abs(p - R.p) < 0.0004) return;
    R.p = p;
    R.ink.style.strokeDashoffset = (R.len * (1 - p)).toFixed(3);
    var pt = S.map.track.pointAt(p * R.len);
    R.here.setAttribute('cx', pt[0].toFixed(2));
    R.here.setAttribute('cy', pt[1].toFixed(2));
    var pc = String(Math.round(p * 100));
    while (pc.length < 3) pc = '0' + pc;
    R.pct.textContent = pc + '%';
  }

  function frame(dt) {
    if (!S.built) return;
    var sy = window.scrollY, line = sy + window.innerHeight * PEN_LINE;
    var k = 1 - Math.pow(0.86, (dt || 16.7) / 16.7);
    var W = S.walk, R = S.ribbon;
    var tS = S.introDone ? W.track.lengthAtY(line) : 0;
    S.s += (tS - S.s) * k;
    if (Math.abs(tS - S.s) < 0.3) S.s = tS;
    var tF = S.s >= W.total - 0.5 ? R.track.lengthAtY(line) / R.track.total : 0;
    S.f += (tF - S.f) * k;
    if (Math.abs(tF - S.f) < 0.0004) S.f = tF;
    drawWalk(S.s);
    drawRibbon(S.f);
    updateMarks(S.s);
    updatePen();
    updateRoute(sy);
  }

  /* ---------- the masthead's sheet label ---------- */
  function setSheet(sec) {
    if (S.sheet === sec) return;
    S.sheet = sec;
    mhN.textContent = sec.getAttribute('data-sheet');
    var t = sec.getAttribute('data-title');
    if (CAN_SCRAMBLE) gsap.to(mhT, { duration: 0.7, scrambleText: { text: t, chars: '0123456789+/', speed: 0.7 }, overwrite: true });
    else mhT.textContent = t;
  }

  function sections() {
    $$('.sheet').forEach(function (sec) {
      ScrollTrigger.create({
        trigger: sec, start: 'top 55%', end: 'bottom 55%',
        onToggle: function (self) { if (self.isActive) setSheet(sec); }
      });
    });
  }

  /* ---------- reveals ---------- */
  function scramble(node, delay) {
    var text = node.getAttribute('data-text') || node.textContent;
    if (!CAN_SCRAMBLE) { gsap.set(node, { visibility: 'visible' }); return; }
    node.textContent = '';
    gsap.set(node, { visibility: 'visible' });
    gsap.to(node, {
      duration: Math.min(1.4, 0.45 + text.length * 0.028), delay: delay || 0, ease: 'none',
      scrambleText: { text: text, chars: '0123456789+/', speed: 0.55, revealDelay: 0.12 }
    });
  }

  function staggerIn(selector, trigger, opts) {
    var items = $$(selector);
    if (!items.length) return;
    gsap.fromTo(items, { autoAlpha: 0, y: (opts && opts.y) || 18 }, {
      autoAlpha: 1, y: 0, duration: 1, ease: 'expo.out', stagger: (opts && opts.stagger) || 0.08,
      scrollTrigger: { trigger: trigger || items[0], start: 'top 86%', once: true }
    });
  }

  function reveals() {
    $$('[data-lines]').forEach(function (h) {
      if (h.classList.contains('hero-title')) return;
      if (!CAN_SPLIT) {
        gsap.fromTo(h, { autoAlpha: 0, y: 30 }, { autoAlpha: 1, y: 0, duration: 1.1, ease: 'expo.out', scrollTrigger: { trigger: h, start: 'top 86%', once: true } });
        return;
      }
      SplitText.create(h, {
        type: 'lines', mask: 'lines', autoSplit: true,
        onSplit: function (self) {
          gsap.set(h, { visibility: 'visible' });
          return gsap.from(self.lines, {
            yPercent: 110, duration: 1.2, ease: 'expo.out', stagger: 0.09,
            scrollTrigger: { trigger: h, start: 'top 86%', once: true }
          });
        }
      });
    });
    $$('[data-fade]').forEach(function (n) {
      if (n.closest('.hero')) return;
      gsap.fromTo(n, { autoAlpha: 0, y: 26 }, {
        autoAlpha: 1, y: 0, duration: 1.1, ease: 'expo.out',
        scrollTrigger: { trigger: n, start: 'top 88%', once: true }
      });
    });
    $$('[data-scramble]').forEach(function (n) {
      if (n.closest('.hero')) return;
      ScrollTrigger.create({ trigger: n, start: 'top 90%', once: true, onEnter: function () { scramble(n); } });
    });
    $$('.rule').forEach(function (n) {
      gsap.to(n, { scaleX: 1, duration: 1.6, ease: 'power3.inOut', scrollTrigger: { trigger: n, start: 'top 94%', once: true } });
    });
    if (CAN_DRAW) {
      $$('[data-draw]').forEach(function (svgEl) {
        gsap.from($$('path, line, circle, rect', svgEl), {
          drawSVG: '0%', duration: 1.3, ease: 'power2.inOut', stagger: 0.08,
          scrollTrigger: { trigger: svgEl, start: 'top 88%', once: true }
        });
      });
      $$('.fit-col').forEach(function (col) {
        gsap.from($$('.mark path', col), {
          drawSVG: '0%', duration: 0.7, ease: 'power2.out', stagger: 0.12,
          scrollTrigger: { trigger: col, start: 'top 82%', once: true }
        });
      });
    }
    staggerIn('.gain h3', '.gain-list', { stagger: 0.1 });
    staggerIn('.includes li', '.includes ul', { stagger: 0.06 });
    staggerIn('.own-row', '.own-table', { stagger: 0.08 });
    staggerIn('.qa', '.qa-list', { stagger: 0.05, y: 12 });
    staggerIn('.pt-row', '.pt', { stagger: 0.09 });
    // Starting prices count up like a meter.
    $$('[data-count]').forEach(function (n) {
      var v = +n.getAttribute('data-count'), o = { v: 0 };
      gsap.to(o, {
        v: v, duration: 1.8, ease: 'power3.out',
        scrollTrigger: { trigger: '.pt', start: 'top 86%', once: true },
        onUpdate: function () { n.textContent = (Math.round(o.v / 50) * 50).toLocaleString('en-US'); }
      });
    });
    // FAQ answers slide open.
    $$('.qa').forEach(function (d) {
      d.addEventListener('toggle', function () {
        if (d.open) gsap.fromTo($('.qa-a', d), { autoAlpha: 0, y: -8 }, { autoAlpha: 1, y: 0, duration: 0.6, ease: 'expo.out' });
      });
    });
  }

  /* ---------- the opening ---------- */
  function intro() {
    var tl = gsap.timeline({ defaults: { ease: 'expo.out' } });
    tl.to('.guides i', { scaleY: 1, duration: 1.7, ease: 'power3.inOut', stagger: 0.045 }, 0);
    tl.set('.brand', { visibility: 'visible' }, 0.15);
    tl.from('.brand .bar', { scaleY: 0, transformOrigin: '50% 100%', duration: 0.9, stagger: 0.09, ease: 'power3.out' }, 0.15);
    tl.from('.brand-word', { autoAlpha: 0, x: -8, duration: 0.9 }, 0.45);
    tl.from('.brand-sub path', { autoAlpha: 0, y: 2, duration: 0.45, stagger: 0.022, ease: 'power2.out' }, 0.75);
    tl.fromTo('.nav', { autoAlpha: 0, y: -10 }, { autoAlpha: 1, y: 0, duration: 0.9 }, 0.5);
    tl.fromTo('.mh-sheet', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.8 }, 0.75);
    tl.add(function () { scramble($('.hero-tag')); }, 0.3);
    var h1 = $('.hero-title');
    if (CAN_SPLIT) {
      var first = true;
      SplitText.create(h1, {
        type: 'lines', mask: 'lines', autoSplit: true,
        onSplit: function (self) {
          gsap.set(h1, { visibility: 'visible' });
          var a = gsap.from(self.lines, { yPercent: 112, duration: 1.4, ease: 'expo.out', stagger: 0.1, delay: first ? 0.45 : 0 });
          first = false;
          return a;
        }
      });
    } else {
      tl.fromTo(h1, { autoAlpha: 0, y: 40 }, { autoAlpha: 1, y: 0, duration: 1.2 }, 0.45);
    }
    tl.set('.origin-wrap', { visibility: 'visible' }, 0.85);
    tl.from('.origin', { scale: 0, duration: 1.2, ease: 'elastic.out(1, 0.45)' }, 0.9);
    if (CAN_DRAW) {
      tl.from('.g-ring', { drawSVG: '0%', duration: 1.6, ease: 'power2.inOut', stagger: 0.12 }, 0.85);
      tl.from('.g-axis', { drawSVG: '50% 50%', duration: 1.5, ease: 'power3.inOut' }, 0.95);
      tl.from('.g-arc', { drawSVG: '0%', duration: 1.3, ease: 'power3.inOut' }, 1.45);
    }
    tl.from('.g-ticks path', { autoAlpha: 0, duration: 0.3, stagger: { each: 0.018, from: 'center' } }, 1.2);
    tl.from('.origin-label, .origin-xy', { autoAlpha: 0, x: -6, duration: 0.8, stagger: 0.12 }, 1.5);
    tl.fromTo('.hero [data-fade]', { autoAlpha: 0, y: 26 }, { autoAlpha: 1, y: 0, duration: 1.2, stagger: 0.14 }, 1.05);
    tl.fromTo('.cue', { autoAlpha: 0 }, { autoAlpha: 1, duration: 1 }, 2.1);
    tl.add(function () { S.introDone = true; }, 1.65);
  }

  /* ---------- the finale: the whole route, simplified ---------- */
  function setPhase(k) {
    $$('.phases li').forEach(function (li, i) {
      li.classList.toggle('on', i === k);
      li.classList.toggle('done', i < k);
    });
  }

  // Where the stage map sits when stuck, as a move from the route rail.
  function flip() {
    var hud = $('.route-box').getBoundingClientRect(), bx = $('.stage-map-box'), stage = $('.stage');
    var x = 0, y = 0, n = bx;
    while (n && n !== stage) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
    var s = hud.height / (bx.offsetHeight || 1);
    return { x: hud.left - x + (hud.width - bx.offsetWidth * s) / 2, y: hud.top - y, s: s };
  }

  function finaleTimeline(desk, rail) {
    var st = S.stage, proxy = { t: 0 }, phase = -1;
    var tl = gsap.timeline({
      paused: true, defaults: { ease: 'none' },
      onUpdate: function () {
        var t = tl.time(), k = t < 3.3 ? 0 : t < 4.6 ? 1 : t < 6.6 ? 2 : t < 7.9 ? 3 : 4;
        if (k !== phase) { phase = k; setPhase(k); }
      }
    });
    gsap.set(st.labels, { autoAlpha: 0 });
    if (rail) {
      gsap.set('.stage-map-box', { autoAlpha: 0 });
      tl.set('.stage-map-box', { autoAlpha: 1 }, 0.001);
      tl.set('.route', { autoAlpha: 0 }, 0.001);
      tl.fromTo('.stage-map-box',
        { x: function () { return flip().x; }, y: function () { return flip().y; }, scale: function () { return flip().s; } },
        { x: 0, y: 0, scale: 1, duration: 1.4, ease: 'power2.inOut' }, 0);
    } else if (CAN_DRAW) {
      tl.from(st.walk, { drawSVG: '0%', duration: 1.4, ease: 'power1.inOut' }, 0);
    }
    tl.to(st.labels, { autoAlpha: 1, duration: 0.4 }, 1.2);
    tl.to(st.lerw, { strokeDashoffset: 0, duration: 1.8 }, 1.4);
    tl.to(st.walk, { opacity: 0.45, duration: 1.2 }, 1.6);
    tl.to(st.walk, { opacity: 0, duration: 1.2 }, 3.3);
    tl.to(proxy, { t: 1, duration: 1.9, ease: 'power3.inOut', onUpdate: function () { setTaut(proxy.t); } }, 4.6);
    tl.set(st.bars, { opacity: 1 }, 6.6);
    tl.to(st.lerw, { opacity: 0, duration: 0.15 }, 6.62);
    st.bars.forEach(function (b, k) {
      tl.to(b, { attr: { x: st.xs[k], width: st.bw }, duration: 1.3, ease: 'expo.inOut' }, 6.6 + k * 0.07);
    });
    tl.to([st.dot, st.X].concat(st.labels), { autoAlpha: 0, duration: 0.4 }, 6.7);
    tl.fromTo('.stage-title', { autoAlpha: 0, y: 36, clipPath: 'inset(0% 0% 100% 0%)' },
      { autoAlpha: 1, y: 0, clipPath: 'inset(0% 0% 0% 0%)', duration: 1, ease: 'power3.out' }, 7.9);
    tl.fromTo(['.stage-lede', '.stage-btn'], { autoAlpha: 0, y: 22 },
      { autoAlpha: 1, y: 0, duration: 0.8, stagger: 0.15, ease: 'power3.out' }, 8.4);
    tl.to({}, { duration: 0.9 }, 9.4);
    return tl;
  }

  // Without motion: show where the finale ends.
  function finaleEnd() {
    var st = S.stage;
    st.walk.style.opacity = 0;
    st.lerw.style.opacity = 0;
    [st.dot, st.X].concat(st.labels).forEach(function (n) { n.style.opacity = 0; });
    st.bars.forEach(function (b, k) { b.setAttribute('x', st.xs[k]); b.setAttribute('width', st.bw); b.setAttribute('opacity', 1); });
    setPhase(4);
  }

  function finale() {
    if (!ANIM) { finaleEnd(); return; }
    var mm = gsap.matchMedia();
    mm.add({ desk: '(min-width: 900px)', rail: '(min-width: 1100px)', phone: '(max-width: 899px)' }, function (ctx) {
      var c = ctx.conditions;
      var tl = finaleTimeline(c.desk, c.rail);
      if (c.desk) {
        ScrollTrigger.create({ trigger: '.stage-track', start: 'top top', end: 'bottom bottom', scrub: 0.7, animation: tl, invalidateOnRefresh: true });
      } else {
        ScrollTrigger.create({ trigger: '.stage', start: 'top 70%', once: true, onEnter: function () { tl.timeScale(1.6).play(); } });
      }
      return function () {
        setTaut(0);
        S.stage.bars.forEach(function (b) { b.setAttribute('x', 3.82); b.setAttribute('width', 0.36); b.setAttribute('opacity', 0); });
      };
    });
  }

  /* ---------- smooth scrolling ---------- */
  function smooth() {
    if (!ANIM || !window.Lenis) return null;
    var lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 0.95, smoothWheel: true });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add(function (t) { lenis.raf(t * 1000); });
    gsap.ticker.lagSmoothing(0);
    doc.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href^="#"]');
      if (!a) return;
      var id = a.getAttribute('href');
      var t = id.length > 1 ? doc.getElementById(id.slice(1)) : null;
      if (!t) return;
      e.preventDefault();
      lenis.scrollTo(t, {
        offset: -76, duration: 1.9,
        easing: function (x) { return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }
      });
    });
    return lenis;
  }

  /* ---------- the drafting crosshair ---------- */
  function crosshair() {
    if (!ANIM || !window.matchMedia('(pointer: fine)').matches) return;
    var ch = $('.crosshair'), H = $('.ch-h'), V = $('.ch-v'), T = $('.ch-t');
    var mx = 0, my = 0, cx = 0, cy = 0, live = false, last = '';
    window.addEventListener('pointermove', function (e) {
      mx = e.clientX; my = e.clientY;
      if (!live) { live = true; cx = mx; cy = my; ch.classList.add('on'); }
    }, { passive: true });
    html.addEventListener('mouseleave', function () { live = false; ch.classList.remove('on'); });
    gsap.ticker.add(function () {
      if (!live) return;
      cx += (mx - cx) * 0.32; cy += (my - cy) * 0.32;
      H.style.transform = 'translate3d(0,' + cy.toFixed(1) + 'px,0)';
      V.style.transform = 'translate3d(' + cx.toFixed(1) + 'px,0,0)';
      T.style.transform = 'translate3d(' + (cx + 12).toFixed(1) + 'px,' + (cy + 12).toFixed(1) + 'px,0)';
      if (S.L) {
        var gx = Math.round((cx + window.scrollX - S.L.O.x) / S.L.u), gy = Math.round((cy + window.scrollY - S.L.O.y) / S.L.u);
        var t = sign3(gx) + ' · ' + sign3(gy);
        if (t !== last) { last = t; T.textContent = t; }
      }
    });
  }

  /* ---------- the booking form (a local preview: nothing is sent) ---------- */
  function form() {
    var f = $('.book');
    if (!f) return;
    var fit = $('.result--fit'), notyet = $('.result--notyet'), err = $('.form-error', f);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var bad = [];
      $$('.bad', f).forEach(function (n) { n.classList.remove('bad'); });
      ['name', 'email'].forEach(function (n) {
        var i = f.elements[n];
        if (!i.value.trim() || !i.checkValidity()) bad.push(i.closest('.field'));
      });
      ['revenue', 'profitable', 'sops'].forEach(function (n) {
        if (!f.elements[n].value) bad.push(f.querySelector('input[name="' + n + '"]').closest('.q'));
      });
      if (!f.elements.slowing.value.trim()) bad.push(f.elements.slowing.closest('.field'));
      if (bad.length) {
        bad.forEach(function (b) { b.classList.add('bad'); });
        err.hidden = false;
        var first = bad[0].querySelector('input, textarea');
        if (first) first.focus();
        return;
      }
      err.hidden = true;
      // $500K and up, and profitable: the calendar. Otherwise the kind "not yet".
      var ok = f.elements.revenue.value !== 'under-500k' && f.elements.profitable.value === 'yes';
      var show = ok ? fit : notyet;
      if (ok) $('.r-name', fit).textContent = ', ' + f.elements.name.value.trim().split(/\s+/)[0];
      f.hidden = true;
      show.hidden = false;
      show.focus({ preventScroll: true });
      if (ANIM) gsap.fromTo(show, { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 0.9, ease: 'expo.out' });
      if (HAS) ScrollTrigger.refresh();
    });
    $$('[data-reset]').forEach(function (b) {
      b.addEventListener('click', function () {
        fit.hidden = true; notyet.hidden = true; f.hidden = false; f.reset();
        var i = f.querySelector('input');
        if (i) i.focus();
        if (HAS) ScrollTrigger.refresh();
      });
    });
  }

  /* ---------- start ---------- */
  function init() {
    $$('[data-scramble]').forEach(function (n) { n.setAttribute('data-text', n.textContent); });
    decorate();
    S.map = buildMap();
    S.route = renderRoute(S.map);
    S.stage = renderStage(S.map);
    build();
    if (HAS) {
      smooth();
      sections();
      if (ANIM) {
        gsap.ticker.add(function (t, dt) { frame(dt); });
        intro();
        reveals();
        crosshair();
      } else {
        updateRoute(1e9);
      }
      finale();
      ScrollTrigger.refresh();
    } else {
      // No animation library: the walk still draws as you scroll.
      S.introDone = true;
      (function loop() { frame(16.7); requestAnimationFrame(loop); })();
      finaleEnd();
    }
    form();
    var lastW = window.innerWidth;
    window.addEventListener('resize', debounce(function () {
      if (window.innerWidth === lastW) return;
      lastW = window.innerWidth;
      build();
      if (HAS) ScrollTrigger.refresh();
    }, 220));
    window.__khbReady = true;
  }

  function go() {
    try { init(); }
    catch (err) {
      html.classList.remove('anim');
      if (window.console) console.error('KHB site:', err);
    }
  }
  if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(go, go); else window.addEventListener('load', go);
})();
