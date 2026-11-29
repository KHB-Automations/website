/* KHB website: the walk engine.
   A lattice random walk (the complex path), loop erasure (the simplified path),
   and the helpers that turn both into SVG and map scroll position to drawn length.
   Pure functions, no DOM. Seeded, so the same layout always draws the same path. */
(function (root) {
  'use strict';

  // Small, fast, seedable random numbers (mulberry32).
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Screen directions: 0 down, 1 right, 2 up, 3 left (y grows downward).
  var DIRS = [[0, 1], [1, 0], [0, -1], [-1, 0]];

  function Walker(seed, i, j) {
    this.rand = rng(seed);
    this.i = i; this.j = j; this.h = 0;
    this.pts = [[i, j]];
    this.marks = [];
  }
  var W = Walker.prototype;

  W.step = function (d) {
    this.i += DIRS[d][0]; this.j += DIRS[d][1]; this.h = d;
    this.pts.push([this.i, this.j]);
    return this;
  };

  W.run = function (d, n) { for (var k = 0; k < n; k++) this.step(d); return this; };

  W.pick = function (w) {
    var sum = w[0] + w[1] + w[2] + w[3];
    if (!(sum > 0)) return -1;
    var r = this.rand() * sum;
    for (var d = 0; d < 3; d++) { r -= w[d]; if (r < 0) return d; }
    return 3;
  };

  // Walk to (ti, tj). tau: 0 = nearly straight, 1 = wanders and doubles back.
  // box {i0, i1, j0, j1} keeps the walk inside a region. max is a step budget.
  W.to = function (ti, tj, o) {
    o = o || {};
    var tau = o.tau == null ? 0.5 : o.tau, box = o.box, max = o.max || 3000;
    var pull = 0.28 + (1 - tau) * 3.4, back = 0.16 * tau, n = 0, w = [0, 0, 0, 0];
    while ((this.i !== ti || this.j !== tj) && n++ < max) {
      var dx = ti - this.i, dy = tj - this.j, dist = Math.sqrt(dx * dx + dy * dy);
      for (var d = 0; d < 4; d++) {
        var ni = this.i + DIRS[d][0], nj = this.j + DIRS[d][1];
        if (box && (ni < box.i0 || ni > box.i1 || nj < box.j0 || nj > box.j1)) { w[d] = 0; continue; }
        var rel = (d - this.h + 4) % 4;
        var base = rel === 0 ? 0.46 : rel === 2 ? back : 0.22;
        w[d] = base * Math.exp(pull * (DIRS[d][0] * dx + DIRS[d][1] * dy) / dist);
      }
      var p = this.pick(w);
      if (p < 0) break;
      this.step(p);
    }
    return this.straight(ti, tj);
  };

  // Straight there: vertical first, then across.
  W.straight = function (ti, tj) {
    while (this.j !== tj) this.step(this.j < tj ? 0 : 2);
    while (this.i !== ti) this.step(this.i < ti ? 1 : 3);
    return this;
  };

  W.mark = function (type, i, j, from) {
    var m = { type: type, i: i, j: j, from: from, to: this.pts.length - 1 };
    this.marks.push(m);
    return m;
  };

  // How many steps fit to one side before leaving the box.
  W.room = function (side, box) {
    if (!box) return 99;
    return side > 0 ? box.i1 - this.i : this.i - box.i0;
  };

  // The little scenes the copy points at. side: 1 = right, -1 = left.
  W.feature = function (type, side, size, trips, box) {
    size = size || 3;
    var out = side > 0 ? 1 : 3, home = side > 0 ? 3 : 1;
    var from = this.pts.length - 1, i0 = this.i, j0 = this.j, k, n;
    if (type === 'knot') {
      // Everything keeps coming back through one point.
      var kb = { i0: i0 - size, i1: i0 + size, j0: j0 - size, j1: j0 + size };
      if (box) {
        kb.i0 = Math.max(kb.i0, box.i0); kb.i1 = Math.min(kb.i1, box.i1);
        kb.j0 = Math.max(kb.j0, box.j0); kb.j1 = Math.min(kb.j1, box.j1);
      }
      for (k = 0; k < (trips || 8); k++) {
        var ti = i0 + Math.round((this.rand() * 2 - 1) * size);
        var tj = j0 + Math.round((this.rand() * 2 - 1) * size);
        this.to(ti, tj, { tau: 1, box: kb, max: 22 });
        this.to(i0, j0, { tau: 0.55, box: kb, max: 22 });
      }
      return this.mark(type, i0, j0, from);
    }
    if (type === 'deadend') {
      // Out to nothing, and straight back.
      n = Math.max(2, Math.min(size * 2, this.room(side, box) - 1));
      this.run(out, n);
      var m = this.mark(type, this.i, this.j, from);
      this.run(home, n);
      return m;
    }
    if (type === 'loop') {
      // Round the same block, twice.
      n = Math.max(2, Math.min(size, this.room(side, box) - 1));
      for (k = 0; k < 2; k++) this.run(out, n).run(0, n).run(home, n).run(2, n);
      return this.mark(type, i0 + side * n / 2, j0 + n / 2, from);
    }
    if (type === 'detour') {
      // The long way round.
      n = Math.max(3, Math.min(size * 3, this.room(side, box) - 1));
      var depth = Math.max(2, size + 1);
      this.run(out, n).run(0, depth).run(home, n);
      return this.mark(type, i0 + side * n, j0 + depth / 2, from);
    }
    if (type === 'fork') {
      // A crossroads: which way?
      this.run(0, 2);
      var ci = this.i, cj = this.j;
      n = Math.max(2, Math.min(size + 1, this.room(1, box) - 1, this.room(-1, box) - 1));
      this.run(out, n).run(home, n).run(home, n).run(out, n);
      return this.mark(type, ci, cj, from);
    }
    return null;
  };

  // Chronological loop erasure: whenever the walk returns to a point it has
  // visited, cut out everything since. What is left is a simple path.
  function loopErase(pts) {
    var out = [], at = new Map();
    for (var k = 0; k < pts.length; k++) {
      var key = pts[k][0] + ',' + pts[k][1];
      if (at.has(key)) {
        var keep = at.get(key);
        for (var m = out.length - 1; m > keep; m--) at.delete(out[m][0] + ',' + out[m][1]);
        out.length = keep + 1;
      } else {
        at.set(key, out.length);
        out.push(pts[k]);
      }
    }
    return out;
  }

  function fx(v) { return Math.round(v * 100) / 100; }

  // Lattice points to SVG path data, merging straight runs into one segment.
  function latticePath(pts, u, ox, oy, a, b) {
    a = a || 0; b = b == null ? pts.length - 1 : b;
    var d = 'M' + fx(ox + pts[a][0] * u) + ' ' + fx(oy + pts[a][1] * u);
    for (var k = a + 1; k <= b; k++) {
      var p = pts[k - 1], q = pts[k], r = k < b ? pts[k + 1] : null;
      if (r && r[0] - q[0] === q[0] - p[0] && r[1] - q[1] === q[1] - p[1]) continue;
      d += q[0] !== p[0] ? 'H' + fx(ox + q[0] * u) : 'V' + fx(oy + q[1] * u);
    }
    return d;
  }

  function polyPath(pts) {
    var d = 'M' + fx(pts[0][0]) + ' ' + fx(pts[0][1]);
    for (var k = 1; k < pts.length; k++) d += 'L' + fx(pts[k][0]) + ' ' + fx(pts[k][1]);
    return d;
  }

  // A drawn path, measured. lengthAtY answers: when the pen line is at page
  // height y, how much of the path is drawn? Everything up to the first moment
  // the path reaches y. Loops above the line therefore draw in one quick burst.
  function Track(pts) {
    var n = pts.length, s = new Float64Array(n), top = new Float64Array(n), m = -Infinity;
    for (var k = 0; k < n; k++) {
      if (k) {
        var dx = pts[k][0] - pts[k - 1][0], dy = pts[k][1] - pts[k - 1][1];
        s[k] = s[k - 1] + Math.sqrt(dx * dx + dy * dy);
      }
      if (pts[k][1] > m) m = pts[k][1];
      top[k] = m;
    }
    this.pts = pts; this.s = s; this.top = top; this.n = n; this.total = s[n - 1];
  }

  Track.prototype.lengthAtY = function (y) {
    var top = this.top, n = this.n;
    if (n < 2 || y <= top[0]) return 0;
    if (y >= top[n - 1]) return this.total;
    var lo = 1, hi = n - 1;
    while (lo < hi) { var mid = (lo + hi) >> 1; if (top[mid] >= y) hi = mid; else lo = mid + 1; }
    var a = this.pts[lo - 1], b = this.pts[lo];
    var f = b[1] === a[1] ? 1 : (y - a[1]) / (b[1] - a[1]);
    f = f < 0 ? 0 : f > 1 ? 1 : f;
    return this.s[lo - 1] + f * (this.s[lo] - this.s[lo - 1]);
  };

  Track.prototype.pointAt = function (len) {
    var s = this.s, n = this.n;
    if (len <= 0) return [this.pts[0][0], this.pts[0][1]];
    if (len >= this.total) return [this.pts[n - 1][0], this.pts[n - 1][1]];
    var lo = 1, hi = n - 1;
    while (lo < hi) { var mid = (lo + hi) >> 1; if (s[mid] >= len) hi = mid; else lo = mid + 1; }
    var a = this.pts[lo - 1], b = this.pts[lo], f = (len - s[lo - 1]) / ((s[lo] - s[lo - 1]) || 1);
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  };

  // Drop repeated points and points in the middle of a straight run.
  function cleanRoute(V) {
    var out = [];
    for (var k = 0; k < V.length; k++) {
      var p = V[k], last = out[out.length - 1];
      if (last && Math.abs(last[0] - p[0]) < 0.5 && Math.abs(last[1] - p[1]) < 0.5) continue;
      out.push(p);
    }
    for (k = out.length - 2; k > 0; k--) {
      var a = out[k - 1], b = out[k], c = out[k + 1];
      var cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      if (Math.abs(cross) < 0.5) out.splice(k, 1);
    }
    return out;
  }

  // An orthogonal route with rounded corners, moved sideways by o px.
  // Three of these at -g, 0, +g make concentric parallel stripes.
  function ribbonPath(V, R, o) {
    var n = V.length, segs = [], k;
    for (k = 0; k < n - 1; k++) {
      var dx = V[k + 1][0] - V[k][0], dy = V[k + 1][1] - V[k][1], L = Math.sqrt(dx * dx + dy * dy) || 1;
      segs.push([dx / L, dy / L, L]);
    }
    var a = segs[0];
    var d = 'M' + fx(V[0][0] - o * a[1]) + ' ' + fx(V[0][1] + o * a[0]);
    for (k = 1; k < n - 1; k++) {
      var p = segs[k - 1], q = segs[k];
      var np0 = -p[1], np1 = p[0], nq0 = -q[1], nq1 = q[0];
      var r = Math.min(R, p[2] / 2, q[2] / 2);
      var cx = V[k][0] + o * (np0 + nq0), cy = V[k][1] + o * (np1 + nq1);
      var rr = Math.max(0.5, r - o * (np0 * q[0] + np1 * q[1]));
      var cross = p[0] * q[1] - p[1] * q[0];
      d += 'L' + fx(cx - rr * p[0]) + ' ' + fx(cy - rr * p[1]) +
        'A' + fx(rr) + ' ' + fx(rr) + ' 0 0 ' + (cross > 0 ? 1 : 0) + ' ' +
        fx(cx + rr * q[0]) + ' ' + fx(cy + rr * q[1]);
    }
    var z = segs[n - 2];
    d += 'L' + fx(V[n - 1][0] - o * z[1]) + ' ' + fx(V[n - 1][1] + o * z[0]);
    return d;
  }

  // The two outer tangent lines between two circles (a magnifier's cone).
  function tangents(c1, r1, c2, r2) {
    var dx = c2[0] - c1[0], dy = c2[1] - c1[1], d = Math.sqrt(dx * dx + dy * dy);
    if (d <= Math.abs(r2 - r1)) return [];
    var ex = dx / d, ey = dy / d, c = (r2 - r1) / d, h = Math.sqrt(Math.max(0, 1 - c * c));
    return [1, -1].map(function (sg) {
      var nx = c * ex - sg * h * ey, ny = c * ey + sg * h * ex;
      return [[c1[0] - r1 * nx, c1[1] - r1 * ny], [c2[0] - r2 * nx, c2[1] - r2 * ny]];
    });
  }

  root.KHBWalk = {
    rng: rng, Walker: Walker, loopErase: loopErase, latticePath: latticePath,
    polyPath: polyPath, Track: Track, cleanRoute: cleanRoute, ribbonPath: ribbonPath,
    tangents: tangents
  };
})(window);
