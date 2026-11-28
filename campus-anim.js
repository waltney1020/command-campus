/* Campus Map animation engine.
   Everything visual is rendered image art (buildings, characters, smoke, flares, fog, balloon).
   Code only animates transform / opacity / clip-path on those images and moves characters along the road graph. */
(function (root) {
  var GRAPH = {"nodes":{"T0":[42.9,12.2],"T1":[49.0,18.5],"T2":[56.2,20.4],"T3":[63.5,21.3],"T4":[69.3,22.6],"T5":[77.1,23.7],"T6":[84.4,28.7],"R0":[89.6,34.3],"R1":[84.9,45.4],"R2":[77.1,53.7],"R3":[70.8,60.2],"X":[66.7,63.0],"SE1":[72.9,67.6],"SE2":[81.2,74.1],"B1":[61.5,71.3],"B2":[56.2,77.8],"B3":[51.6,82.4],"B4":[43.8,83.3],"B5":[34.4,81.5],"B6":[26.0,77.8],"B7":[21.4,73.1],"L1":[15.6,71.3],"L2":[13.0,62.0],"L3":[11.5,55.2],"L4":[7.3,48.5],"U1":[21.4,48.5],"U2":[29.2,39.8],"J":[35.9,34.8],"U3":[41.7,28.1],"U4":[46.4,23.5],"JS":[30.2,31.5],"JS2":[25.0,28.7],"N1":[57.8,38.0],"N2":[61.5,33.3],"N3":[65.6,27.8],"S1":[34.4,66.1],"S2":[30.2,69.8],"SE_a":[59.9,58.3],"SE_b":[63.3,61.7],"PW":[40.1,48.5],"PNW":[42.2,39.8],"PN":[49.0,36.5],"PNE":[56.8,39.8],"PE":[58.5,49.1],"PSE":[56.8,56.5],"PS":[49.0,58.9],"PSW":[41.1,56.5]},"chains":[["T0","T1","T2","T3","T4","T5","T6","R0","R1","R2","R3","X","B1","B2","B3","B4","B5","B6","B7","L1","L2","L3","L4"],["L3","U1","U2","J","U3","U4","T1"],["J","JS","JS2"],["PNE","N1","N2","N3","T4"],["PNW","J"],["PSW","S1","S2","B6"],["PSE","SE_a","SE_b","X"],["X","SE1","SE2"],["PNW","PN","PNE","PE","PSE","PS","PSW","PW","PNW"]]};   // traced on the raw campus_bg art (percent of image); mapped to stage coords by ZS in buildGraph
  var LAMPS = [[15.7,50.4],[17.1,70.6],[24.4,78],[24.6,27.5],[37.9,39.7],[38.7,47.3],[42.7,10.1],[46.1,33.5],[48.8,79.6],[51.5,52.4],[52.9,15.2],[58.9,39.5],[59.2,44.7],[69,24],[69.4,15.4],[72.9,56.9],[81.3,44],[86.8,30.4]];
  var FOUNT = [49, 45.5];
  var BW = { a: 11.5, b: 12.5, c: 11, d: 9 };
  var ANCH = { a: [.5, .12], b: [.5, .14], c: [.55, .04], d: [.58, .03] };   // roof anchor (smoke / beacon / balloon)
  var CODE = { working: 'g', idle: 'r', needs: 'a' };
  var CHARS = 8, CAP = 2;
  var ZS = 1.07;                                           // bg layer is scaled 1.07 about the centre
  var SPR = { 1: [172, 238], 2: [162, 238], 3: [184, 238], 5: [148, 238], 6: [176, 238] };   // walk sheets: 9 cols x 2 rows (cols 0-7 walk cycle, col 8 stand; row 0 = SE-facing, row 1 = NE-facing; mirrored for SW/NW)
  var SPR_IDS = [1, 2, 3, 5, 6, 1, 2, 3], TWIN = [0, 0, 0, 0, 0, 78, -62, 40], FRAMES = 8, FBASE = 232, INSTEP = 3.0;
  var S = null;           // active instance
  var pend = null;        // focus requested before mount
  var reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function dist(a, b) { var dx = (a[0] - b[0]) * 1.778, dy = a[1] - b[1]; return Math.sqrt(dx * dx + dy * dy); }   // percent units, x scaled to 16:9 so distances are isotropic

  /* ---------- road graph ---------- */
  function buildGraph(doors) {
    var nodes = {}, adj = {}, edges = [];
    Object.keys(GRAPH.nodes).forEach(function (k) { var p = GRAPH.nodes[k]; nodes[k] = [50 + (p[0] - 50) * ZS, 50 + (p[1] - 50) * ZS]; adj[k] = []; });
    function link(a, b) { var d = dist(nodes[a], nodes[b]); adj[a].push([b, d]); adj[b].push([a, d]); }
    function unlink(a, b) { adj[a] = adj[a].filter(function (e) { return e[0] !== b; }); adj[b] = adj[b].filter(function (e) { return e[0] !== a; }); }
    GRAPH.chains.forEach(function (c) { for (var i = 0; i < c.length - 1; i++) { edges.push([c[i], c[i + 1]]); link(c[i], c[i + 1]); } });
    Object.keys(doors).forEach(function (id) {
      var d = doors[id], best = null, bd = 1e9, bq = null, bt = 0;
      edges.forEach(function (e, ei) {
        var A = nodes[e[0]], B = nodes[e[1]], ax = A[0] * 1.778, ay = A[1], bx = B[0] * 1.778, by = B[1], px = d[0] * 1.778, py = d[1];
        var vx = bx - ax, vy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy || 1)));
        var qx = ax + vx * t, qy = ay + vy * t, dd = Math.sqrt((px - qx) * (px - qx) + (py - qy) * (py - qy));
        if (dd < bd) { bd = dd; best = ei; bq = [qx / 1.778, qy]; bt = t; }
      });
      var e = edges[best], dp = 'dp:' + id, dk = 'door:' + id;
      nodes[dp] = bq; adj[dp] = []; unlink(e[0], e[1]); edges.splice(best, 1, [e[0], dp], [dp, e[1]]); link(e[0], dp); link(dp, e[1]);
      nodes[dk] = d; adj[dk] = []; link(dk, dp);
    });
    return { nodes: nodes, adj: adj, edges: edges };
  }
  function nearestNode(g, p) {
    var best = null, bd = 1e9;
    Object.keys(g.nodes).forEach(function (k) { if (k.indexOf('door:') === 0) return; var d = dist(g.nodes[k], p); if (d < bd) { bd = d; best = k; } });
    return best;
  }
  function route(g, from, toKey) {
    var s = nearestNode(g, from), dst = {}, prev = {}, done = {}, k;
    Object.keys(g.nodes).forEach(function (n) { dst[n] = 1e9; }); dst[s] = 0;
    for (;;) {
      var u = null, bu = 1e9;
      for (k in dst) if (!done[k] && dst[k] < bu) { bu = dst[k]; u = k; }
      if (u === null || u === toKey) break; done[u] = 1;
      g.adj[u].forEach(function (e) { var nd = dst[u] + e[1]; if (nd < dst[e[0]]) { dst[e[0]] = nd; prev[e[0]] = u; } });
    }
    var pts = [], c = toKey;
    while (c) { pts.unshift(g.nodes[c].slice()); c = prev[c]; if (c === s) { pts.unshift(g.nodes[c].slice()); break; } }
    pts.unshift(from.slice());
    return pts;
  }

  /* ---------- buildings ---------- */
  function readBuildings(stage) {
    var list = [];
    [].forEach.call(stage.querySelectorAll('.bd'), function (el) {
      var d = el.dataset.d || 'a', x = parseFloat(el.dataset.x), y = parseFloat(el.dataset.y), mir = el.classList.contains('mir');
      var rel = mir ? 0.78 : 0.22, w = BW[d] || 11;
      list.push({ id: el.dataset.open, el: el, d: d, x: x, y: y, mir: mir, door: [x + (rel - 0.5) * w, y - 0.4], occ: 0, inc: 0 });
    });
    return list;
  }
  function stOf(b) { return b.el.dataset.st; }

  function smokeHTML(d, mir) {
    var a = ANCH[d], ax = mir ? 1 - a[0] : a[0];
    var h = '<span class="fxa" style="left:' + (ax * 100) + '%;top:' + (a[1] * 100) + '%">';
    for (var i = 1; i <= 3; i++) h += '<img class="smk smk' + i + '" src="assets/fx_smoke_' + ((i + (d.charCodeAt(0) % 3)) % 4 + 1) + '.webp" alt="" draggable="false">';
    h += '<img class="bcn" src="assets/fx_flare_g.webp" alt="" draggable="false"><img class="balloon" src="assets/fx_balloon.webp" alt="" draggable="false"></span>';
    return h;
  }
  root.CCCampusFX = { smokeHTML: smokeHTML };

  function setLayers(el, st, animate, prev) {
    var code = CODE[st], layers = el.querySelectorAll('.L'), nl = el.querySelector('.L-' + code), sq = el.querySelector('.bd-sq');
    el.dataset.st = st;
    el.classList.remove('s-working', 's-idle', 's-needs'); el.classList.add('s-' + st);
    var bcn = el.querySelector('.bcn');
    if (bcn) bcn.src = 'assets/fx_flare_' + (st === 'needs' ? 'a' : st === 'idle' ? 'r' : 'g') + '.webp';
    if (!animate) {
      [].forEach.call(layers, function (l) { l.classList.remove('reveal', 'fade'); l.classList.toggle('on', l === nl); l.style.zIndex = ''; });
      return;
    }
    el._z = (el._z || 1) + 1; nl.style.zIndex = el._z;
    nl.classList.remove('reveal', 'fade', 'on'); void nl.offsetWidth;
    var dark = st === 'idle';
    nl.classList.add(dark ? 'fade' : 'reveal');
    clearTimeout(el._lt);
    el._lt = setTimeout(function () {
      [].forEach.call(layers, function (l) { l.classList.remove('reveal', 'fade'); l.classList.toggle('on', l === nl); if (l !== nl) l.style.zIndex = ''; });
    }, dark ? 2700 : 1400);
    // flourish: squash bounce, ground shock ring, light sweep
    if (sq) { sq.classList.remove('pop'); void sq.offsetWidth; sq.classList.add('pop'); }
    var ring = el.querySelector('.ring');
    if (ring) { ring.src = 'assets/fx_flare_' + code + '.webp'; ring.classList.remove('go'); void ring.offsetWidth; ring.classList.add('go'); }
    var sw = el.querySelector('.sweep');
    if (sw && st !== 'idle') { sw.classList.remove('go'); void sw.offsetWidth; sw.classList.add('go'); }
  }

  /* ---------- characters: rendered walk-cycle sprite sheets ---------- */
  function mkChar(i, world) {
    var id = SPR_IDS[i % SPR_IDS.length], m = SPR[id], cw = m[0], fh = m[1], el = document.createElement('div'); el.className = 'ch';
    var sp = 'position:absolute;left:' + (-cw / 2) + 'px;top:' + (-(fh - 3)) + 'px;width:' + cw + 'px;height:' + fh + 'px;background:url(assets/walk_' + id + '.webp) 0 0/' + (cw * (FRAMES + 1)) + 'px ' + (fh * 2) + 'px no-repeat;opacity:0';
    el.innerHTML = '<div class="cs"></div><div class="cb"' + (TWIN[i % TWIN.length] ? ' style="--hue:' + TWIN[i % TWIN.length] + 'deg"' : '') + '><div class="sp" style="' + sp + '"></div><div class="sp" style="' + sp + '"></div></div>';
    world.appendChild(el);
    var c = { el: el, i: i, x: 50, y: 50, state: 'idle', route: [], ri: 0, target: null, dwell: rnd(0, 3), speed: rnd(.9, 1.1), cw: cw, fh: fh, cs: el.firstChild, sp: [el.lastChild.firstChild, el.lastChild.lastChild],
      ox: rnd(-.9, .9), oy: rnd(-.45, .45), act: 0, dir: -1, frame: -1, row: 0, mir: i % 2, phase: rnd(0, 1), op: 1, scl: 1, prog: 0 };
    c.sp[0].style.opacity = 1; c.dir = 0; setSprite(c, 0, c.mir, FRAMES, true);
    return c;
  }
  // show frame f of row (0 = facing SE/SW, 1 = facing NE/NW); a direction change cross-fades two sprite layers (blended turn)
  function setSprite(c, row, mir, f, force) {
    var d = row * 2 + mir;
    if (d !== c.dir || force) {
      var old = c.sp[c.act]; c.act ^= 1; var nw = c.sp[c.act];
      nw.style.transform = mir ? 'scaleX(-1)' : ''; nw.style.opacity = 1; if (old !== nw) old.style.opacity = 0; c.dir = d; c.frame = -1;
    }
    if (f !== c.frame) {
      c.frame = f; c.sp[c.act].style.backgroundPosition = (-f * c.cw) + 'px ' + (-row * c.fh) + 'px';
      // contact shadow breathes with the gait (widest at the stride, narrowest at passing)
      var w = f >= FRAMES ? 1 : 1 + .16 * Math.cos(f * Math.PI / 2); c.cs.style.transform = 'scaleX(' + w.toFixed(2) + ')';
    }
  }
  function hpx(c, H) { return (0.058 + 0.05 * c.y / 100) * H; }
  function place(c, W, H) {
    var s = hpx(c, H) / FBASE * c.scl;
    c.el.style.transform = 'translate3d(' + (c.x * W / 100).toFixed(1) + 'px,' + (c.y * H / 100).toFixed(1) + 'px,0) scale(' + s.toFixed(3) + ')';
    c.el.style.zIndex = c.z || (Math.round(c.y * 10) + 5);
    if (c.op !== c.opW) { c.opW = c.op; c.el.style.opacity = c.op; }
  }
  // advance toward (tx,ty) (percent) by up to stp px; phase is driven by distance walked so feet don't slide
  function stepTo(c, S, tx, ty, stp) {
    var W = S.W, H = S.H, dxp = (tx - c.x) * W / 100, dyp = (ty - c.y) * H / 100, dpx = Math.sqrt(dxp * dxp + dyp * dyp), arrived = false;
    if (dpx <= stp || dpx < 0.01) { c.x = tx; c.y = ty; arrived = true; stp = dpx; }
    else { c.x += dxp / dpx * stp * 100 / W; c.y += dyp / dpx * stp * 100 / H; }
    if (dpx > 0.01) {
      if (Math.abs(dyp) > .2 * Math.abs(dxp)) c.row = dyp > 0 ? 0 : 1;      // hysteresis: near-flat moves keep the current front/back set
      if (Math.abs(dxp) > .3) c.mir = dxp < 0 ? 1 : 0;
      var cyc = FBASE ? hpx(c, H) * (1.0 - .14 * Math.abs(dyp) / (Math.abs(dxp) + Math.abs(dyp) + 1e-6)) : 50;
      c.phase += stp / cyc; c.phase -= Math.floor(c.phase);
      setSprite(c, c.row, c.mir, Math.min(FRAMES - 1, Math.floor(c.phase * FRAMES)));
    }
    return arrived;
  }
  function stand(c) { setSprite(c, 0, c.mir, FRAMES); }
  function fx(b, cls) { var d = b.el.querySelector('.door'); if (d) { d.classList.remove('go'); void d.offsetWidth; d.classList.add('go'); } }
  function sink(c, p) {                       // p 0..1 through the doorway: fade, shrink a touch, cut from the feet up
    var f = p < .3 ? 0 : (p - .3) / .7; c.op = 1 - f * f * (3 - 2 * f); c.scl = 1 - .1 * p;
    var cl = 'inset(0 0 ' + (p * 38).toFixed(1) + '% 0)'; c.sp[c.act].style.clipPath = p > 0.001 ? cl : '';
  }
  function goTo(c, S, b) {
    c.target = b ? b.id : null;
    var dst = b ? 'door:' + b.id : null;
    if (!dst) { var spots = ['PS', 'PE', 'PN', 'PW', 'PSW', 'PNE']; dst = pick(spots); }
    c.route = route(S.graph, [c.x, c.y], dst); c.ri = 1; c.state = 'walk'; c.z = 0;
    if (b) b.inc++;
  }
  function startIn(c, S, b) { c.state = 'in'; c.inb = b; c.prog = 0; c.z = Math.round(b.y * 10) + 3; c.tx0 = b.door[0]; c.ty0 = b.door[1]; c.row = 1; }
  function enter(c, S, b) {
    c.state = 'inside'; c.inside = b; b.inc = Math.max(0, b.inc - 1); b.occ++; c.sp[c.act].style.clipPath = '';
    c.el.classList.add('gone'); c.op = 0; c.stay = 0; c.shift = rnd(9, 20);
  }
  function leave(c, S) {
    var b = c.inside; if (!b) { c.state = 'idle'; return; }
    b.occ = Math.max(0, b.occ - 1); c.x = b.door[0]; c.y = b.door[1] - INSTEP; c.inb = b; c.z = Math.round(b.y * 10) + 3; c.prog = 1; c.row = 0; c.scl = .9;
    c.inside = null; c.el.classList.remove('gone'); c.op = 0; c.state = 'out'; c.target = null; fx(b);
  }
  function working(S) { return S.bs.filter(function (b) { return stOf(b) === 'working'; }); }
  function tick(S, dt) {
    var W = S.W, H = S.H, w = working(S);
    S.chars.forEach(function (c) {
      if (c.state === 'inside') {
        c.stay += dt;
        if (stOf(c.inside) !== 'working') leave(c, S);
        else if (c.stay > c.shift) leave(c, S);   // long shifts: step out for air, then get re-dispatched
        return;
      }
      if (c.state === 'idle') {
        stand(c); c.dwell -= dt;
        if (c.dwell <= 0) {
          var free = w.filter(function (b) { return b.occ + b.inc < CAP; });
          if (free.length) goTo(c, S, pick(free));
          else { goTo(c, S, Math.random() < .55 ? null : pick(S.bs)); }
        }
        return;
      }
      if (c.state === 'in') {                      // last few steps through the door, fading into the doorway glow
        var b = c.inb, tot = INSTEP * H / 100, rem = Math.abs((c.y - (c.ty0 - INSTEP)) * H / 100);
        var done = stepTo(c, S, c.tx0, c.ty0 - INSTEP, W * 0.018 * c.speed * dt);
        c.prog = Math.max(0, Math.min(1, 1 - rem / tot)); sink(c, c.prog);
        if (c.prog > .45 && !c.fxd) { c.fxd = 1; fx(b); }
        if (done) { c.fxd = 0; enter(c, S, b); }
        return;
      }
      if (c.state === 'out') {                     // step out of the door and fade in
        var b2 = c.inb, tot2 = INSTEP * H / 100, rem2 = Math.abs((c.y - b2.door[1]) * H / 100);
        var done2 = stepTo(c, S, b2.door[0], b2.door[1], W * 0.018 * c.speed * dt);
        c.prog = Math.max(0, Math.min(1, rem2 / tot2)); sink(c, c.prog);
        if (done2) { c.scl = 1; c.op = 1; c.z = 0; c.sp[c.act].style.clipPath = ''; c.state = 'idle'; c.dwell = rnd(.2, .8); c.target = null; }
        return;
      }
      if (c.state === 'walk') {
        // re-evaluate if target stopped working mid-walk
        var tb = c.target && S.byId[c.target];
        if (tb && stOf(tb) !== 'working' && !c.wander) { tb.inc = Math.max(0, tb.inc - 1); c.target = null; c.wander = true; }
        var p = c.route[c.ri]; if (c.ri < c.route.length - 1) p = [p[0] + c.ox, p[1] + c.oy];   // each walker keeps its own lane on the road
        if (stepTo(c, S, p[0], p[1], W * 0.04 * c.speed * dt)) { c.ri++; if (c.ri >= c.route.length) {
            var bb = c.target && S.byId[c.target];
            if (bb && stOf(bb) === 'working') startIn(c, S, bb);
            else { if (bb) bb.inc = Math.max(0, bb.inc - 1); c.state = 'idle'; c.dwell = rnd(1.5, 5); c.target = null; c.wander = false; }
          } }
      }
    });
    // dispatch: working buildings with spare capacity pull the nearest non-committed character
    S.dispatchT = (S.dispatchT || 0) - dt;
    if (S.dispatchT <= 0) {
      S.dispatchT = .6;
      w.forEach(function (b) {
        if (b.occ + b.inc >= CAP) return;
        var cand = S.chars.filter(function (c) { return (c.state === 'idle') || (c.state === 'walk' && (!c.target || c.wander)); })
          .sort(function (a, z) { return dist([a.x, a.y], b.door) - dist([z.x, z.y], b.door); })[0];
        if (cand) { if (cand.target && S.byId[cand.target]) S.byId[cand.target].inc = Math.max(0, S.byId[cand.target].inc - 1); cand.wander = false; goTo(cand, S, b); }
      });
    }
    S.chars.forEach(function (c) { place(c, W, H); });
  }

  /* ---------- ambient ---------- */
  function ambient(stage, S) {
    var lamps = stage.querySelector('.cm-lamps'), ff = stage.querySelector('.cm-ff'), fo = stage.querySelector('.cm-fount');
    LAMPS.forEach(function (p, i) {
      var im = document.createElement('img'); im.src = 'assets/fx_flare_w.webp'; im.alt = ''; im.draggable = false;
      im.className = 'lamp l' + (i % 4); im.style.left = p[0] + '%'; im.style.top = (p[1] - 1.2) + '%'; im.style.animationDelay = (-rnd(0, 4)) + 's'; lamps.appendChild(im);
    });
    for (var i = 0; i < 16; i++) {
      var f = document.createElement('img'); f.src = 'assets/fx_flare_' + (i % 3 === 0 ? 'g' : 'w') + '.webp'; f.alt = ''; f.draggable = false; f.className = 'ffly';
      var x = rnd(12, 88), y = rnd(30, 86);
      f.style.cssText = 'left:' + x + '%;top:' + y + '%;--dx:' + rnd(-40, 40).toFixed(0) + 'px;--dy:' + rnd(-30, 30).toFixed(0) + 'px;--dx2:' + rnd(-40, 40).toFixed(0) + 'px;--dy2:' + rnd(-30, 30).toFixed(0) + 'px;animation-duration:' + rnd(7, 14).toFixed(1) + 's,' + rnd(1.6, 3.6).toFixed(1) + 's;animation-delay:' + (-rnd(0, 8)).toFixed(1) + 's,' + (-rnd(0, 3)).toFixed(1) + 's';
      ff.appendChild(f);
    }
    for (var j = 0; j < 7; j++) {
      var s = document.createElement('img'); s.src = 'assets/fx_flare_w.webp'; s.alt = ''; s.draggable = false; s.className = 'spark';
      var a = rnd(0, 6.28), r = rnd(1.5, 5.5);
      s.style.cssText = 'left:' + (FOUNT[0] + Math.cos(a) * r * 1.5) + '%;top:' + (FOUNT[1] + Math.sin(a) * r * .55 - 1) + '%;animation-delay:' + (-rnd(0, 3)).toFixed(2) + 's;animation-duration:' + rnd(1.2, 2.6).toFixed(2) + 's';
      fo.appendChild(s);
    }
  }

  /* ---------- camera / parallax ---------- */
  function camLoop(S, t) {
    var k = 0.06;
    S.cx += (S.tx - S.cx) * k; S.cy += (S.ty - S.cy) * k;
    var sx = S.cx + Math.sin(t / 5200) * 0.18, sy = S.cy + Math.cos(t / 6400) * 0.14;   // gentle sway even with no mouse
    S.stage.style.setProperty('--px', sx.toFixed(3)); S.stage.style.setProperty('--py', sy.toFixed(3));
    // close-up camera: smoothly zooms to follow one character (used for the walk showcase)
    var W = S.W, H = S.H, c = S.follow != null ? S.chars[S.follow] : null;
    S.z += (S.zt - S.z) * 0.045;
    if (c) { S.ftx = c.x; S.fty = c.y - 3.5; } else if (S.fpt) { S.ftx = S.fpt[0]; S.fty = S.fpt[1]; } else { S.ftx = 50; S.fty = 50; }
    S.ax += ((S.fpt && !c ? S.fax : .5) - S.ax) * 0.06;
    S.fx += (S.ftx - S.fx) * 0.07; S.fy += (S.fty - S.fy) * 0.07;
    var z = S.z, tx = W * S.ax - S.fx * W / 100 * z, ty = H * .56 - S.fy * H / 100 * z;
    tx = Math.min(0, Math.max(W * (1 - z), tx)); ty = Math.min(0, Math.max(H * (1 - z), ty));
    var tf = z > 1.003 ? 'translate3d(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px,0) scale(' + z.toFixed(3) + ')' : '';
    if (tf !== S.tf) { S.tf = tf; S.zoomEl.style.transform = tf; S.stage.classList.toggle('cm-zoomed', z > 1.5); }
  }

  /* ---------- lifecycle ---------- */
  var api = {
    mount: function (stage, opts) {
      api.unmount();
      if (!stage || (typeof matchMedia !== 'undefined' && matchMedia('(max-width:800px)').matches)) return;
      var world = stage.querySelector('.cm-world'); if (!world) return;
      var cam = stage.querySelector('.cm-cam'), zoomEl = cam && cam.querySelector('.cm-zoom');
      if (cam && !zoomEl) { zoomEl = document.createElement('div'); zoomEl.className = 'cm-zoom'; while (cam.firstChild) zoomEl.appendChild(cam.firstChild); cam.appendChild(zoomEl); }
      var bs = readBuildings(stage), doors = {}, byId = {};
      bs.forEach(function (b) { doors[b.id] = b.door; byId[b.id] = b; setLayers(b.el, b.el.dataset.st, false); });
      S = { zoomEl: zoomEl || stage, stage: stage, bs: bs, byId: byId, graph: buildGraph(doors), chars: [], W: stage.clientWidth, H: stage.clientHeight, cx: 0, cy: 0, tx: 0, ty: 0, z: 1, zt: 1, fx: 50, fy: 50, ax: .5, fpt: null, fax: .5, follow: null, raf: 0, last: performance.now(), on: true };
      ambient(stage, S);
      if (!reduce) {
        for (var i = 0; i < CHARS; i++) {
          var c = mkChar(i, world), b = bs.length ? bs[(i * 3) % bs.length] : null;
          // start spread along roads
          var ks = Object.keys(GRAPH.nodes), k = ks[(i * 7) % ks.length]; c.x = S.graph.nodes[k][0]; c.y = S.graph.nodes[k][1]; c.dwell = i * .35; S.chars.push(c);
        }
      }
      stage.addEventListener('mousemove', S.mm = function (e) {
        var r = stage.getBoundingClientRect(); S.tx = ((e.clientX - r.left) / r.width - .5) * 2; S.ty = ((e.clientY - r.top) / r.height - .5) * 2;
      });
      stage.addEventListener('mouseleave', S.ml = function () { S.tx = 0; S.ty = 0; });
      S.ro = function () { S.W = stage.clientWidth; S.H = stage.clientHeight; };
      window.addEventListener('resize', S.ro);
      var T = S;
      (function loop(now) {
        if (!T.on) return;
        var dt = Math.max(0, Math.min(.05, (now - T.last) / 1000)); T.last = now;
        if (!document.hidden) { tick(T, dt); camLoop(T, now); }
        T.raf = requestAnimationFrame(loop);
      })(performance.now());
      api.S = S;
      if (pend) { var q = pend; pend = null; api.focus(q[0], q[1], q[2]); }
    },
    unmount: function () {
      if (!S) return; S.on = false; cancelAnimationFrame(S.raf);
      S.stage.removeEventListener('mousemove', S.mm); S.stage.removeEventListener('mouseleave', S.ml); window.removeEventListener('resize', S.ro);
      S = null; api.S = null;
    },
    focus: function (pt, z, ax) {   // fly the camera to a point (building); pt null returns to the wide view
      if (!S) { pend = pt ? [pt, z, ax] : null; return; }
      S.follow = null; S.fpt = pt; S.fax = ax || .5; S.zt = pt ? (z || 1.8) : 1;
    },
    follow: function (i, z) { if (!S) return; S.follow = (i == null ? null : i); S.zt = i == null ? 1 : (z || 2.2); },
    debug: function (on) {
      if (!S) return; var o = S.zoomEl.querySelector('.cc-dbg'); if (o) o.remove(); if (!on) return;
      var g = S.graph, svg = '<svg class="cc-dbg" viewBox="0 0 100 100" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;z-index:60;pointer-events:none">';
      g.edges.forEach(function (e) { svg += '<line x1="' + g.nodes[e[0]][0] + '" y1="' + g.nodes[e[0]][1] + '" x2="' + g.nodes[e[1]][0] + '" y2="' + g.nodes[e[1]][1] + '" stroke="#ff0" stroke-width=".25"/>'; });
      Object.keys(g.nodes).forEach(function (k) { svg += '<circle cx="' + g.nodes[k][0] + '" cy="' + g.nodes[k][1] + '" r=".35" fill="' + (k.indexOf('door') === 0 ? '#0ff' : '#f33') + '"/>'; });
      S.zoomEl.insertAdjacentHTML('beforeend', svg + '</svg>');
    },
    setState: function (el, st) { if (el.dataset.st === st) return false; setLayers(el, st, true); return true; },
    stats: function () { return S ? { chars: S.chars.map(function (c) { return { i: c.i, s: c.state, x: +c.x.toFixed(1), y: +c.y.toFixed(1), t: c.target }; }), occ: S.bs.map(function (b) { return [b.id, b.occ, b.inc, stOf(b)]; }) } : null; }
  };
  root.CCCampus = api;
})(window);
