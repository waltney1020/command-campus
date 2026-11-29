(function () {
  var store = CCStore();
  var $app = document.getElementById('app'), $modal = document.getElementById('modal');
  var STATUS = { working: 'Working', idle: 'Idle', needs: 'Needs you' };
  var ORDER = ['working', 'idle', 'needs'];
  var PLAT = { codex: 'Codex', grok: 'Grok', claude: 'Claude' };
  var AVATARS = { golden: 'Golden', polyclone: 'Lavender', james: 'Hoodie', bmo: 'Robot', oplockin: 'Hooded', eng: 'Team', studio: 'Artist', life: 'Helper' };
  var filter = localStorage.getItem('cc_filter') || 'all';
  var lastSig = '', swapT = null, swapNow = false;
  var usageTimer = null;
  var THEMES = { current: 'Current', clean: 'Clean Pro', campus: 'Campus Map', campus3d: 'Campus 3D' };
  var TORDER = ['current', 'clean', 'campus', 'campus3d'];
  var selClean = null;
  function theme() { var t = null; try { t = localStorage.getItem('cc_theme'); } catch (e) {} return THEMES[t] ? t : 'current'; }
  function applyTheme() { document.documentElement.setAttribute('data-theme', theme()); }
  function setTheme(t) { if (!THEMES[t]) t = 'current'; try { localStorage.setItem('cc_theme', t); } catch (e) {} applyTheme(); render(true); }
  applyTheme();

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function agentsOf(p) { return (store.agentsOf ? store.agentsOf(p) : (p && p.agents) || []).slice(); }
  function shortOf(p) { return (window.CCMap && CCMap.shortName(p.name, p.short_name, 12)) || (p.short_name || p.name || ''); }
  function rel(ms) {
    if (!ms) return 'never';
    var m = Math.max(0, Math.round((Date.now() - ms) / 60000));
    if (m < 1) return 'just now'; if (m < 60) return m + 'm ago';
    var h = Math.round(m / 60); if (h < 24) return h + 'h ago'; return Math.round(h / 24) + 'd ago';
  }
  function clock(ms) {
    var d = new Date(ms), t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return dayLabel(ms) + ', ' + t;
  }
  function dayLabel(ms) {
    var d = new Date(ms), n = new Date(), y = new Date(Date.now() - 864e5);
    if (d.toDateString() === n.toDateString()) return 'Today';
    if (d.toDateString() === y.toDateString()) return 'Yesterday';
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }
  function openCount(id) { return store.notes(id).filter(function (n) { return !n.done; }).length; }
  function currentId() { return route() || (theme() === 'clean' ? cleanSel() : null); }
  function route() { var m = location.hash.match(/^#\/p\/(.+)$/); return m ? decodeURIComponent(m[1]) : null; }
  function badge(p, cls) { return '<img class="badge ' + (cls || '') + '" src="assets/badge_' + esc(p) + '.png" alt="' + esc(PLAT[p] || p) + '" title="' + esc(PLAT[p] || p) + '">'; }
  function syncPill() {
    var i = store.info, pend = store.pending();
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return '<span class="sync err" title="Changes are saved on this device and will upload when you are back online.">● Offline, will sync</span>';
    if (i.mode === 'local') return '<span class="sync local" title="Saved on this device only. Open Settings to turn on sync.">● This device only</span>';
    if (!i.ok) return '<span class="sync err" title="' + esc(i.error) + '">● Sync problem</span>';
    return '<span class="sync ok">● Synced across devices' + (pend ? ' (saving…)' : '') + '</span>';
  }
  function disp(p) { return store.display(p); }
  function themeBtn() { return '<button class="btn ghost thm" data-theme-cycle title="Switch theme">◐ <span>' + esc(THEMES[theme()]) + '</span></button>'; }
  function usagePct(u) {
    var used = String(u.used || '').trim(), lim = String(u.limit || '').trim();
    if (/%\s*$/.test(used)) return Math.min(100, Math.max(0, parseFloat(used) || 0));
    var a = parseFloat(used), b = parseFloat(lim);
    if (!isNaN(a) && !isNaN(b) && b > 0) return Math.min(100, Math.max(0, a / b * 100));
    return null;
  }
  function usageShown(u) {
    var pct = usagePct(u);
    if (pct != null) return Math.round(pct) + '%';
    var used = String(u.used || '').trim();
    return used || '—';
  }
  function barTone(pct) { return pct >= 90 ? 'hot' : pct >= 70 ? 'warm' : 'ok'; }

  /* ---------- board ---------- */
  function usageHTML() {
    return '<section class="usage-sec"><h2>Usage</h2><p class="hint">Claude and Codex update from this PC every 15 minutes when the collector is installed. Grok is still pasted by hand.</p><div class="usage-grid">' +
      store.usageList.map(function (u) {
        var pct = usagePct(u), href = u.url || '#';
        return '<article class="ucard" data-usage="' + esc(u.id) + '">' +
          '<div class="uhead">' + badge(u.platform) + '<h3>' + esc(PLAT[u.platform]) + '</h3>' +
          '<a class="btn ghost openpg" href="' + esc(href) + '" target="_blank" rel="noopener">Open usage page</a></div>' +
          '<label>Plan <input name="plan" value="' + esc(u.plan) + '" placeholder="Plus, Pro, Max…"></label>' +
          '<div class="row2"><label>Used <input name="used" value="' + esc(u.used) + '" placeholder="40 or 40%"></label>' +
          '<label>Limit <input name="limit" value="' + esc(u.limit) + '" placeholder="100 or credits"></label></div>' +
          '<div class="bar ' + barTone(pct || 0) + '" title="' + esc(usageShown(u)) + '"><i style="width:' + (pct || 0) + '%"></i></div>' +
          '<label>Resets <input name="reset_date" value="' + esc(u.reset_date) + '" placeholder="e.g. Dec 3 or Friday 5 PM"></label>' +
          '<label>Note <input name="note" value="' + esc(u.note) + '" placeholder="Optional"></label>' +
          '<label>Usage page URL <input name="url" value="' + esc(u.url) + '"></label>' +
          '<div class="umeta">Last updated ' + rel(u.updated_at) + '</div></article>';
      }).join('') + '</div></section>';
  }
  function boardHTML() {
    var all = store.projects, c = { working: 0, idle: 0, needs: 0 };
    all.forEach(function (p) { var s = disp(p).status; c[s] = (c[s] || 0) + 1; });
    var rk = rankedItems().filter(function (x) { return matchesFilter(x.card); });
    var shown = rk.filter(function (x) { return !x.stale; }).map(function (x) { return x.card; });
    var olderL = rk.filter(function (x) { return x.stale; }).map(function (x) { return x.card; });
    var chips = ['all', 'codex', 'grok', 'claude'].map(function (f) {
      return '<button class="chip' + (filter === f ? ' on' : '') + '" data-filter="' + f + '">' + (f === 'all' ? 'All' : badge(f, 'tiny') + PLAT[f]) + '</button>';
    }).join('');
    function cardHTML(p) {
      var ag = agentsOf(p).length, d = disp(p);
      return '<article class="card s-' + d.status + '" data-open="' + esc(p.id) + '">' +
        '<div class="art"><img src="assets/av_' + esc(p.avatar || 'golden') + '.jpg" alt="">' + badge(p.platform, 'corner') + '</div>' +
        '<div class="body"><h3>' + esc(p.name) + '</h3>' +
        '<div class="statrow">' +
        '<button class="status s-' + d.status + '" data-cycle="' + esc(p.id) + '" title="' + (p.status_mode === 'auto' ? 'Tap to override Auto and set status by hand' : 'Tap to change status') + '"><i></i>' + STATUS[d.status] + '</button>' +
        '<button class="auto-tog' + (p.status_mode === 'auto' ? ' on' : '') + '" data-auto="' + esc(p.id) + '" title="Auto: status from agent heartbeats">' + (p.status_mode === 'auto' ? 'Auto' : 'Manual') + '</button>' +
        '</div>' +
        '<div class="meta"><span>Last update ' + rel(p.updated_at) + '</span><span><b>' + openCount(p.id) + '</b> open</span></div>' +
        (ag ? '<div class="meta dim">' + ag + ' agents</div>' : '') +
        (p.status_mode === 'auto' && d.stale ? '<div class="meta dim">No heartbeat in ' + (p.heartbeat_minutes || 10) + 'm</div>' : '') +
        '</div><button class="edit" data-edit="' + esc(p.id) + '" title="Edit">✎</button>' +
        '<button class="connect" data-connect="' + esc(p.id) + '" title="Connect heartbeat">⌁</button></article>';
    }
    var cards = shown.map(cardHTML).join('');
    var olderHTML = olderL.length ? '<section class="older"><button type="button" class="older-tog" data-older aria-expanded="' + olderOpen + '">Older · ' + olderL.length + ' <span>' + (olderOpen ? '▾' : '▸') + '</span></button>' + (olderOpen ? '<main class="grid older-grid">' + olderL.map(cardHTML).join('') + '</main>' : '') + '</section>' : '';
    return '<header class="top"><div class="brand"><span class="logo">C</span><h1>Command Campus</h1></div>' +
      '<div class="pills"><span class="pill g"><i></i>' + c.working + ' Working</span><span class="pill r"><i></i>' + c.idle + ' Idle</span><span class="pill a"><i></i>' + c.needs + ' Need you</span></div>' +
      '<div class="tools"><button class="btn" data-add>+ Add</button>' + themeBtn() + '<button class="btn ghost" data-settings>⚙ Settings</button></div></header>' +
      '<div class="filters">' + chips + '</div>' +
      '<main class="grid">' + (cards || '<p class="empty">No recent cards here.' + (olderL.length ? '' : ' Tap + Add.') + '</p>') + '</main>' + olderHTML +
      usageHTML() +
      '<footer class="foot">' + syncPill() + '</footer>';
  }

  /* ---------- detail ---------- */
  function threadHTML(p) {
    var ns = store.notes(p.id), out = '', lastDay = '';
    ns.forEach(function (n) {
      var d = dayLabel(n.created_at);
      if (d !== lastDay) { out += '<div class="day"><span>' + esc(d) + '</span></div>'; lastDay = d; }
      out += '<div class="msg' + (n.done ? ' done' : '') + '"><div class="bubble"><div class="txt">' + esc(n.text) + '</div>' +
        '<div class="mf"><span class="ts">' + esc(clock(n.created_at)) + '</span>' +
        '<button class="dchip' + (n.done ? ' on' : '') + '" data-done="' + esc(n.id) + '">' + (n.done ? '✓ Done' : '○ Done') + '</button>' +
        '<button class="x" data-delnote="' + esc(n.id) + '" title="Delete message">✕</button></div></div></div>';
    });
    return out || '<p class="empty">Paste what the agent said below, then hit Send.</p>';
  }
  function detailHTML(p) {
    var ag = agentsOf(p), d = disp(p);
    var agents = '<div class="agent self"><img src="assets/av_' + esc(p.avatar) + '.jpg" alt=""><div><b>' + esc(p.name) + '</b><button class="status s-' + d.status + '" data-cycle="' + esc(p.id) + '"><i></i>' + STATUS[d.status] + '</button></div></div>' +
      ag.map(function (a, i) {
        return '<div class="agent"><span class="dot s-' + a.status + '"></span><div><b>' + esc(a.name) + '</b><button class="status sm s-' + a.status + '" data-agent="' + i + '"><i></i>' + STATUS[a.status] + '</button></div></div>';
      }).join('');
    return '<header class="top det"><button class="btn ghost" data-back>‹ Board</button><h1>' + esc(p.name) + '</h1>' +
      '<button class="status s-' + d.status + '" data-cycle="' + esc(p.id) + '"><i></i>' + STATUS[d.status] + '</button>' +
      '<button class="auto-tog' + (p.status_mode === 'auto' ? ' on' : '') + '" data-auto="' + esc(p.id) + '">' + (p.status_mode === 'auto' ? 'Auto' : 'Manual') + '</button>' +
      badge(p.platform, 'tiny') +
      '<span class="grow"></span>' + syncPill() +
      themeBtn() +
      '<button class="btn ghost" data-connect="' + esc(p.id) + '">Connect</button>' +
      '<button class="btn ghost" data-edit="' + esc(p.id) + '">✎ Edit</button></header>' +
      '<div class="split"><aside class="agents"><h2>' + (ag.length ? 'Agents' : 'Agent') + '</h2>' + agents + '</aside>' +
      '<section class="notes"><h2>Notes <small>' + openCount(p.id) + ' open</small></h2><div class="thread" id="thread">' + threadHTML(p) + '</div>' +
      '<form class="composer" id="composer"><textarea id="msg" rows="1" placeholder="Paste agent update…"></textarea>' +
      '<button type="button" class="btn ghost" data-paste>Paste</button><button type="submit" class="btn send">Send</button></form></section></div>';
  }

  /* ---------- theme: Clean Pro ---------- */
  function counts(all) { var c = { working: 0, idle: 0, needs: 0 }; all.forEach(function (p) { var s = disp(p).status; c[s] = (c[s] || 0) + 1; }); return c; }
  function pillsHTML(c) { return '<span class="pill g"><i></i>' + c.working + ' Working</span><span class="pill r"><i></i>' + c.idle + ' Idle</span><span class="pill a"><i></i>' + c.needs + ' Need you</span>'; }
  function chipsHTML() {
    return ['all', 'codex', 'grok', 'claude'].map(function (f) {
      return '<button class="chip' + (filter === f ? ' on' : '') + '" data-filter="' + f + '">' + (f === 'all' ? 'All' : badge(f, 'tiny') + PLAT[f]) + '</button>';
    }).join('');
  }
  function usageStrip(cls) {
    return '<button type="button" class="' + cls + '" data-usage-open title="Open usage details">' +
      '<span class="ul">Usage</span>' + store.usageList.map(function (u) {
        var pct = usagePct(u) || 0;
        return '<span class="ub"><b>' + esc(PLAT[u.platform] || u.platform) + '</b><span class="bar ' + barTone(pct) + '"><i style="width:' + pct + '%"></i></span><em>' + esc(usageShown(u)) + '</em></span>';
      }).join('') + '</button>';
  }
  /* ---------- recency ranking (all themes) ---------- */
  var STALE_MS = 7 * 864e5, RERANK_MS = 3 * 60 * 1000, campusSnap = null, olderOpen = false;
  function noteAt(id) { var m = 0; store.notes(id).forEach(function (n) { m = Math.max(m, Number(n.created_at) || 0, Number(n.done_at) || 0); }); return m; }
  function rankedItems() {
    return CCMap.rank(store.projects, { now: Date.now(), staleMs: STALE_MS, disp: disp, noteAt: noteAt, beatAt: function (id) { return CCMap.beatTime(store.latestBeat(id)); } });
  }
  function matchesFilter(x) { return filter === 'all' || x.platform === filter; }
  /* Campus 2D/3D: lots follow a snapshot of the ranking, refreshed on load, after the first sync, when cards are
     added or removed, and at most every few minutes, so buildings never shuffle constantly. */
  /* A map of id -> display status. Recency changes among the same statuses do not count. */
  function statusSig() {
    return store.projects.map(function (p) { return p.id + ':' + (disp(p).status || 'idle'); }).sort().join('|');
  }
  function campusProjects(force) {
    var ids = store.projects.map(function (p) { return p.id; }).sort().join('|'), now = Date.now();
    var cap = window.CC_RERANK_MS || RERANK_MS, synced = !!(store.info && store.info.ok);
    var st = statusSig();
    var statusChanged = !!(campusSnap && campusSnap.st && campusSnap.st !== st);
    // Don't shuffle lots while a thread is open, except when a chat starts or finishes work.
    var hold = !!route() && campusSnap && campusSnap.set === ids && !statusChanged;
    if (!campusSnap || force || campusSnap.set !== ids || statusChanged || (!hold && (now - campusSnap.t >= cap || (synced && !campusSnap.synced)))) {
      campusSnap = { set: ids, t: now, synced: synced, st: st, order: rankedItems().map(function (x) { return x.card.id; }) };
    }
    return campusSnap.order.map(function (id) { return store.project(id); }).filter(Boolean);
  }
  window.CCRank = {
    live: function () { return rankedItems().map(function (x) { return { id: x.card.id, status: x.status, at: x.at, stale: x.stale }; }); },
    campus: function () { return campusProjects().map(function (p) { return p.id; }); },
    force: function () { campusProjects(true); render(true); }
  };
  function cleanOrder() {
    var items = rankedItems();
    var grp = items.filter(function (x) { return matchesFilter(x.card) && !x.stale; }).map(function (x) { return x.card; });
    var rest = filter === 'all' ? [] : items.filter(function (x) { return !matchesFilter(x.card) && !x.stale; }).map(function (x) { return x.card; });
    var older = items.filter(function (x) { return x.stale; }).map(function (x) { return x.card; });
    return { grp: grp, rest: rest, older: older };
  }
  function cleanSel() {
    if (selClean && store.project(selClean)) return selClean;
    var o = cleanOrder();
    return (o.grp[0] || o.rest[0] || o.older[0] || {}).id || null;
  }
  function cleanHTML() {
    var all = store.projects, c = counts(all), rid = route();
    if (rid) selClean = rid;
    var sel = cleanSel(), p = sel && store.project(sel);
    var ord = cleanOrder();
    function itemHTML(x) {
      var d = disp(x);
      return '<div class="cp-item s-' + d.status + (x.id === sel ? ' sel' : '') + '" data-open="' + esc(x.id) + '" role="button" tabindex="0">' +
        '<img class="cp-av" src="assets/av_' + esc(x.avatar || 'golden') + '.jpg" alt="">' +
        '<div class="cp-nm"><b>' + esc(x.name) + '</b><button class="cps s-' + d.status + '" data-cycle="' + esc(x.id) + '" title="Tap to change status"><i></i>' + STATUS[d.status] + '</button></div>' +
        '<div class="cp-pl">' + badge(x.platform, 'cpb') + '<span class="ptag p-' + esc(x.platform) + '">' + esc(PLAT[x.platform] || x.platform) + '</span>' +
        (openCount(x.id) ? '<span class="cnt" title="Open notes">' + openCount(x.id) + '</span>' : '') + '</div></div>';
    }
    var items = ord.grp.map(itemHTML).join('') || '<p class="empty">No agents here.</p>';
    if (ord.rest.length) items += '<div class="cp-sep">Other agents</div>' + ord.rest.map(itemHTML).join('');
    if (ord.older.length) {
      var oo = olderOpen || ord.older.some(function (x) { return x.id === sel; });
      items += '<button type="button" class="older-tog" data-older aria-expanded="' + oo + '">Older · ' + ord.older.length + ' <span>' + (oo ? '▾' : '▸') + '</span></button>' + (oo ? ord.older.map(itemHTML).join('') : '');
    }
    var thread = '<p class="empty">Add a card to start a notes thread.</p>';
    if (p) {
      var d = disp(p), ag = agentsOf(p);
      thread = '<div class="cp-thead"><button class="btn ghost cp-back" data-back title="Back to list">‹</button>' +
        '<img class="cp-av" src="assets/av_' + esc(p.avatar || 'golden') + '.jpg" alt=""><h2>' + esc(p.name) + '</h2>' +
        '<button class="status s-' + d.status + '" data-cycle="' + esc(p.id) + '"><i></i>' + STATUS[d.status] + '</button>' +
        '<button class="auto-tog' + (p.status_mode === 'auto' ? ' on' : '') + '" data-auto="' + esc(p.id) + '">' + (p.status_mode === 'auto' ? 'Auto' : 'Manual') + '</button>' +
        badge(p.platform, 'tiny') + '<span class="grow"></span>' +
        '<button class="btn ghost" data-connect="' + esc(p.id) + '">Connect</button><button class="btn ghost" data-edit="' + esc(p.id) + '">✎ Edit</button></div>' +
        (ag.length ? '<div class="cp-ag">' + ag.map(function (a, i) { return '<button class="status sm s-' + a.status + '" data-agent="' + i + '"><i></i>' + esc(a.name) + ' · ' + STATUS[a.status] + '</button>'; }).join('') + '</div>' : '') +
        '<div class="thread" id="thread">' + threadHTML(p) + '</div>' +
        '<form class="composer" id="composer"><textarea id="msg" rows="1" placeholder="Paste agent update…"></textarea>' +
        '<button type="button" class="btn ghost" data-paste>Paste</button><button type="submit" class="btn send">Send</button></form>';
    }
    return '<header class="cp-top"><div class="brand"><span class="logo">C</span><h1>Command Campus</h1></div>' +
      '<div class="cp-chips">' + chipsHTML() + '</div><div class="pills">' + pillsHTML(c) + '</div>' +
      '<div class="tools"><button class="btn" data-add>+ Add</button>' + themeBtn() + '<button class="btn ghost" data-settings title="Settings">⚙<span class="lbl"> Settings</span></button></div></header>' +
      usageStrip('cp-usage') +
      '<div class="cp' + (rid ? ' open' : '') + '"><aside class="cp-list">' + items + '</aside><section class="cp-main notes">' + thread + '</section></div>' +
      '<footer class="foot">' + syncPill() + '</footer>';
  }

  /* ---------- theme: Campus Map ---------- */
  var SPOTS = [[37, 35], [52.5, 37], [76, 41], [18, 47], [29, 62], [46, 74], [84, 64], [68, 82]];
  var BSTAT = { working: 'g', idle: 'r', needs: 'a' };
  function bIndex(p) {
    var m = String(p.id).match(/(\d+)$/); if (m) return (+m[1]) % 4;
    var h = 0, i; for (i = 0; i < p.id.length; i++) h = (h * 31 + p.id.charCodeAt(i)) >>> 0; return h % 4;
  }
  function bImg(p, st) { return 'assets/bld_' + 'abcd'.charAt(bIndex(p)) + '_' + BSTAT[st] + '.webp'; }
  function dimmed(p) { return !(filter === 'all' || p.platform === filter); }
  function tileHTML(p) {
    var d = disp(p), n = openCount(p.id);
    return '<article class="cm-tile s-' + d.status + (dimmed(p) ? ' dim' : '') + '" data-open="' + esc(p.id) + '">' +
      '<img class="bimg" src="' + bImg(p, d.status) + '" alt="">' +
      '<div class="tn">' + badge(p.platform, 'tiny') + '<b>' + esc(p.name) + '</b>' + (n ? '<span class="cnt">' + n + '</span>' : '') + '</div>' +
      '<div class="statrow"><button class="status sm s-' + d.status + '" data-cycle="' + esc(p.id) + '"><i></i>' + STATUS[d.status] + '</button>' +
      (p.status_mode === 'auto' ? '<span class="auto-tog on">Auto</span>' : '') + '</div></article>';
  }
  var feed = [];
  function bLayers(p, st, di, mir) {
    var L = function (c) { return '<img class="L L-' + c + (BSTAT[st] === c ? ' on' : '') + '" src="assets/bld_' + di + '_' + c + '.webp" alt="" draggable="false">'; };
    return L('r') + L('g') + L('a') + '<span class="sweep" style="-webkit-mask-image:url(assets/bld_' + di + '_g.webp);mask-image:url(assets/bld_' + di + '_g.webp)"></span>';
  }
  function campusStruct(is3) {
    var l = campusProjects().map(function (p) { return [p.id, p.name, p.platform]; });
    if (is3) l.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });   // 3D re-slots buildings in place, so order is not structural
    return JSON.stringify(l);
  }
  function campusSet() { return store.projects.map(function (p) { return p.id + '|' + p.name + '|' + p.platform; }).sort().join('\n'); }
  function bdHTML(p, i) {
    var d = disp(p), n = openCount(p.id), sp = SPOTS[i], di = 'abcd'.charAt(bIndex(p)), mir = sp[0] < 48;
    return '<div class="bd b-' + di + (mir ? ' mir' : '') + ' s-' + d.status + (dimmed(p) ? ' dim' : '') + '" data-open="' + esc(p.id) + '" data-st="' + d.status + '" data-d="' + di + '" data-x="' + sp[0] + '" data-y="' + sp[1] + '" style="left:' + sp[0] + '%;top:' + sp[1] + '%;z-index:' + Math.round(sp[1] * 10) + '" title="' + esc(p.name) + ' · ' + STATUS[d.status] + '">' +
      '<span class="glow"></span><div class="bd-sq"><div class="bd-mir">' + bLayers(p, d.status, di, mir) + '</div>' +
      CCCampusFX.smokeHTML(di, mir) + '<span class="door" style="left:' + (mir ? 78 : 22) + '%;top:96%"><img src="assets/fx_flare_w.webp" alt="" draggable="false"></span>' +
      '<img class="ring" src="assets/fx_flare_' + BSTAT[d.status] + '.webp" alt="" draggable="false"></div>' +
      '<div class="bl">' + badge(p.platform, 'tiny') + '<b>' + esc(p.name) + '</b>' +
      '<button class="bdot s-' + d.status + '" data-cycle="' + esc(p.id) + '" title="' + STATUS[d.status] + ' (tap to change)"><i></i></button>' +
      '<span class="cnt" title="Open notes"' + (n ? '' : ' hidden') + '>' + n + '</span></div></div>';
  }
  window.CCFeedReset = function () { feed = []; var fe = document.querySelector('.cm-feed'); if (fe) fe.innerHTML = ''; };
  function feedHTML() { return feed.slice(0, 4).map(function (f) { return '<div class="fi"><i class="fd s-' + f.st + '"></i><b>' + esc(f.name) + '</b> ' + esc(f.text) + '</div>'; }).join(''); }
  function campusHTML() {
    var all = rankedItems().map(function (x) { return x.card; }), c = counts(all), camp = campusProjects();
    var onMap = camp.slice(0, SPOTS.length), extra = camp.slice(SPOTS.length);
    var bds = onMap.map(bdHTML).join('');
    return '<div class="cm"><div class="cm-stage" data-struct="' + esc(campusStruct(false)) + '" data-set="' + esc(campusSet()) + '">' +
      '<div class="cm-cam"><img class="cm-bgimg l-bg" src="assets/campus_bg.jpg" alt="" draggable="false"><div class="cm-lamps l-mid"></div><div class="cm-fount l-mid"></div>' +
      '<div class="cm-world l-mid">' + bds + '</div><div class="cm-ff l-mid"></div>' +
      '<div class="cm-fogw l-fog"><div class="fogstrip"><img src="assets/fx_fog.webp" alt=""><img src="assets/fx_fog.webp" alt=""><img src="assets/fx_fog.webp" alt=""><img src="assets/fx_fog.webp" alt=""></div>' +
      '<div class="fogstrip f2"><img src="assets/fx_fog.webp" alt=""><img src="assets/fx_fog.webp" alt=""><img src="assets/fx_fog.webp" alt=""><img src="assets/fx_fog.webp" alt=""></div></div></div>' +
      '<header class="cm-top"><div class="cm-l"><div class="brand"><h1>Command Campus</h1></div><div class="cm-chips">' + chipsHTML() + '</div></div>' +
      '<div class="cm-r"><div class="pills">' + pillsHTML(c) + '</div><div class="tools"><button class="btn" data-add>+ Add</button>' + themeBtn() + '<button class="btn ghost" data-settings title="Settings">⚙<span class="lbl"> Settings</span></button></div></div></header>' +
      usageStrip('cm-usage') + '<div class="cm-feed">' + feedHTML() + '</div>' +
      '<main class="cm-grid">' + (all.map(tileHTML).join('') || '<p class="empty">No cards. Tap + Add.</p>') + '</main>' +
      '<footer class="cm-foot">' + syncPill() + '</footer></div>' +
      (extra.length ? '<section class="cm-annex"><h3>Annex · ' + extra.length + ' more</h3><div class="annex-row">' + extra.map(tileHTML).join('') + '</div></section>' : '') + '</div>';
  }
  /* in-place update so building animations keep running (no DOM rebuild) */
  function campusPatch(stage) {
    var all = rankedItems().map(function (x) { return x.card; }), camp = campusProjects(), c = counts(all), $ = function (s) { return stage.parentNode.querySelector(s); };
    $('.cm-chips').innerHTML = chipsHTML();
    $('.cm-r .pills').innerHTML = pillsHTML(c);
    $('.cm-foot').innerHTML = syncPill();
    var u = $('.cm-usage'), t = document.createElement('div'); t.innerHTML = usageStrip('cm-usage'); u.parentNode.replaceChild(t.firstChild, u);
    $('.cm-grid').innerHTML = all.map(tileHTML).join('') || '<p class="empty">No cards. Tap + Add.</p>';
    var ar = stage.parentNode.querySelector('.annex-row'); if (ar) ar.innerHTML = camp.slice(SPOTS.length).map(tileHTML).join('');
    camp.slice(0, SPOTS.length).forEach(function (p) {
      var el = stage.querySelector('.bd[data-open="' + p.id + '"]'); if (!el) return;
      var d = disp(p), n = openCount(p.id);
      if (CCCampus.setState(el, d.status)) {
        feed.unshift({ st: d.status, name: p.name, text: '→ ' + STATUS[d.status] + (d.source === 'auto' ? ' · heartbeat' : ' · manual'), t: Date.now() });
        feed = feed.slice(0, 6); var fe = stage.querySelector('.cm-feed'); if (fe) fe.innerHTML = feedHTML();
        el.title = p.name + ' · ' + STATUS[d.status];
        var dot = el.querySelector('.bdot'); dot.className = 'bdot s-' + d.status; dot.title = STATUS[d.status] + ' (tap to change)';
      }
      el.classList.toggle('dim', dimmed(p));
      var cn = el.querySelector('.bl .cnt'); cn.textContent = n; cn.hidden = !n;
    });
  }
  /* ---------- theme: Campus 3D (three.js; phones fall back to the 2D building tiles) ---------- */
  var c3dPromise = null, c3dPrev = {};
  function c3d() { return window.CC3D && window.CC3D.ready ? window.CC3D : null; }
  function isPhone() { return !!(window.matchMedia && matchMedia('(max-width:800px)').matches); }
  function c3dList() {
    var now = Date.now();
    return campusProjects().map(function (p) {
      var d = disp(p), since = d.beat ? CCMap.beatTime(d.beat) : (Number(p.idle_since) || Number(p.updated_at) || now);
      return { id: p.id, bi: store.projects.indexOf(p), name: p.name, short: shortOf(p), platform: p.platform, status: d.status, open: openCount(p.id), dim: dimmed(p), dark: d.status === 'idle' && now - since > 864e5 };
    });
  }
  function campus3dHTML() {
    var all = rankedItems().map(function (x) { return x.card; }), c = counts(all);
    return '<div class="cm c3"><div class="cm-stage" data-struct="' + esc(campusStruct(true)) + '" data-set="' + esc(campusSet()) + '">' +
      '<div class="cm-cam"><div class="c3-host"></div></div>' +
      '<header class="cm-top"><div class="cm-l"><div class="brand"><h1>Command Campus</h1></div><div class="cm-chips">' + chipsHTML() + '</div></div>' +
      '<div class="cm-r"><div class="pills">' + pillsHTML(c) + '</div><div class="tools"><button class="btn" data-add>+ Add</button>' + themeBtn() + '<button class="btn ghost" data-settings title="Settings">⚙<span class="lbl"> Settings</span></button></div></div></header>' +
      usageStrip('cm-usage') + '<div class="cm-feed">' + feedHTML() + '</div>' +
      '<main class="cm-grid">' + (all.map(tileHTML).join('') || '<p class="empty">No cards. Tap + Add.</p>') + '</main>' +
      '<footer class="cm-foot">' + syncPill() + '</footer></div></div>';
  }
  function c3dMount(stage, focusId) {
    if (isPhone()) return;
    var host = stage.querySelector('.c3-host');
    c3dPromise = c3dPromise || import('./campus3d.js');
    c3dPromise.then(function (m) {
      var E = m.default; if (!host.isConnected) return;
      E.onPick = function (id) { location.hash = '#/p/' + encodeURIComponent(id); };
      var list = c3dList(); c3dPrev = {}; list.forEach(function (x) { c3dPrev[x.id] = x.status; });
      E.mount(host, list, { manual: !!window.CC3D_MANUAL }).then(function (ok) {
        if (!ok) { stage.parentNode.classList.add('c3-fail'); return; }
        var id = route(); if (id) E.focusProject(id);
      });
    }, function () { stage.parentNode.classList.add('c3-fail'); });
  }
  function campus3dPatch(stage) {
    var all = rankedItems().map(function (x) { return x.card; }), c = counts(all), $ = function (s) { return stage.parentNode.querySelector(s); };
    $('.cm-chips').innerHTML = chipsHTML(); $('.cm-r .pills').innerHTML = pillsHTML(c); $('.cm-foot').innerHTML = syncPill();
    var u = $('.cm-usage'), t = document.createElement('div'); t.innerHTML = usageStrip('cm-usage'); u.parentNode.replaceChild(t.firstChild, u);
    $('.cm-grid').innerHTML = all.map(tileHTML).join('') || '<p class="empty">No cards. Tap + Add.</p>';
    var list = c3dList(), E = c3d();
    list.forEach(function (x) {
      if (c3dPrev[x.id] && c3dPrev[x.id] !== x.status) {
        var p = store.project(x.id), d = disp(p);
        feed.unshift({ st: x.status, name: x.name, text: '→ ' + STATUS[x.status] + (d.source === 'auto' ? ' · heartbeat' : ' · manual'), t: Date.now() });
      }
      c3dPrev[x.id] = x.status;
    });
    feed = feed.slice(0, 6); var fe = stage.querySelector('.cm-feed'); if (fe) fe.innerHTML = feedHTML();
    if (E) E.sync(list);
  }
  function campusThread(p, force, atBottom, prevTop) {
    var host = $app.querySelector('.cm'), sh = host && host.querySelector('.cm-thread');
    if (!host) return;
    if (!p) {
      if (sh && !sh.classList.contains('closing')) { sh.classList.add('closing'); setTimeout(function () { if (sh.parentNode) sh.remove(); }, 320); }
      if (sh) { if (theme() === 'campus3d') { if (c3d()) c3d().focusProject(null); } else CCCampus.focus(null); }
      return;
    }
    var d = disp(p);
    var head = '<button class="ct-x" data-back title="Back to campus (Esc)">‹</button><img class="ct-av" src="assets/av_' + esc(p.avatar) + '.jpg" alt="">' +
      '<div class="ct-who"><b>' + esc(p.name) + '</b><span>' + esc(PLAT[p.platform] || p.platform) + ' · ' + openCount(p.id) + ' open</span></div>' +
      '<button class="status sm s-' + d.status + '" data-cycle="' + esc(p.id) + '"><i></i>' + STATUS[d.status] + '</button>' +
      '<button class="auto-tog' + (p.status_mode === 'auto' ? ' on' : '') + '" data-auto="' + esc(p.id) + '">' + (p.status_mode === 'auto' ? 'Auto' : 'Manual') + '</button>';
    var fresh = !sh || sh.dataset.id !== p.id || sh.classList.contains('closing');
    if (fresh) {
      if (sh) sh.remove();
      sh = document.createElement('aside'); sh.className = 'cm-thread'; sh.dataset.id = p.id;
      sh.innerHTML = '<div class="ct-phone"><header class="ct-head"></header><div class="thread" id="thread"></div>' +
        '<form class="composer" id="composer"><textarea id="msg" rows="1" placeholder="Paste agent update…"></textarea>' +
        '<button type="button" class="btn ghost" data-paste>Paste</button><button type="submit" class="btn send">Send</button></form></div>';
      host.appendChild(sh);
      if (theme() === 'campus3d') { if (c3d()) c3d().focusProject(p.id); }
      else { var el = host.querySelector('.bd[data-open="' + p.id + '"]'); if (el) CCCampus.focus([parseFloat(el.dataset.x), parseFloat(el.dataset.y) - 9], 1.85, 0.33); }
    }
    sh.querySelector('.ct-head').innerHTML = head;
    var t = sh.querySelector('#thread'), html = threadHTML(p);
    if (t.innerHTML !== html) t.innerHTML = html;
    if (fresh || force || atBottom) t.scrollTop = t.scrollHeight; else t.scrollTop = prevTop;
    if (fresh) { var m = sh.querySelector('#msg'); setTimeout(function () { m.focus({ preventScroll: true }); }, 450); }
  }
  function usageModal() {
    $modal.innerHTML = '<div class="sheet wide">' + usageHTML() + '<div class="actions"><span class="grow"></span><button type="button" class="btn send" data-cancel>Close</button></div></div>';
    $modal.classList.remove('hidden');
    $modal.onclick = function (e) { if (e.target === $modal || e.target.closest('[data-cancel]')) closeModal(); };
  }

  /* ---------- render ---------- */
  function render(force) {
    var ae = document.activeElement;
    if (!force && ae && ae.closest && ae.closest('.ucard, .sheet')) return;
    var id = route(), p = id && store.project(id);
    var th0 = theme(); var sig = JSON.stringify([th0, selClean, id, filter, store.projects, id ? store.notes(id) : 0, store.usageList, store.heartbeats(), store.info.mode, store.info.ok, store.pending(),
      store.projects.map(function (x) { return disp(x); })]);
    sig += Math.floor(Date.now() / 60000);
    if (!force && sig === lastSig) return; lastSig = sig;
    var keep = document.getElementById('msg'), draft = keep ? keep.value : '', hadFocus = keep && ae === keep;
    var th = document.getElementById('thread'), atBottom = !th || th.scrollHeight - th.scrollTop - th.clientHeight < 80;
    var prevTop = th ? th.scrollTop : 0;
    if (id && !p) { location.hash = '#/'; return; }
    // Campus (desktop): a project's notes open as a phone-style thread over the live scene, camera flies to its building
    var isCampus = th0 === 'campus' || th0 === 'campus3d';
    var campusWide = isCampus && !isPhone();
    if (isCampus && (!p || campusWide)) {
      var stg = $app.querySelector('.cm-stage'), is3 = th0 === 'campus3d';
      var sameMode = !!(stg && stg.parentNode.classList.contains('c3') === is3);
      if (stg && sameMode && stg.dataset.struct === campusStruct(is3)) { if (is3) campus3dPatch(stg); else campusPatch(stg); }
      else if (stg && sameMode && !is3 && !swapNow && stg.dataset.set === campusSet()) {
        // 2D map: same cards, new ranking. Fade the old arrangement out, then rebuild with the new lots fading in.
        if (!swapT) { stg.classList.add('cm-swapout'); swapT = setTimeout(function () { swapT = null; swapNow = true; render(true); swapNow = false; var st = $app.querySelector('.cm-stage'); if (st) st.classList.remove('cm-swapout'); }, 450); }
        campusPatch(stg);
      }
      else {
        CCCampus.unmount(); if (window.CC3D) window.CC3D.unmount();
        $app.className = 'view-campus t-' + th0; $app.innerHTML = is3 ? campus3dHTML() : campusHTML();
        if (swapNow) { $app.classList.add('cm-swapin'); setTimeout(function () { $app.classList.remove('cm-swapin'); }, 1200); }
        if (is3) c3dMount($app.querySelector('.cm-stage')); else CCCampus.mount($app.querySelector('.cm-stage'));
      }
      campusThread(p, force, atBottom, prevTop);
      return;
    }
    CCCampus.unmount(); if (window.CC3D) window.CC3D.unmount();
    var hasThread = !!p || th0 === 'clean';
    $app.className = (th0 === 'clean' ? 'view-clean' : p ? 'view-detail' : th0 === 'campus' ? 'view-campus' : 'view-board') + (th0 === 'clean' && id ? ' cl-open' : '') + ' t-' + th0;
    $app.innerHTML = th0 === 'clean' ? cleanHTML() : p ? detailHTML(p) : th0 === 'campus' ? campusHTML() : boardHTML();
    if (th0 === 'campus' && !p) CCCampus.mount($app.querySelector('.cm-stage'));
    if (hasThread) {
      var m = document.getElementById('msg'); if (m) { m.value = draft; autosize(m); if (hadFocus) m.focus(); }
      var t = document.getElementById('thread');
      if (t) { if (force || atBottom || !th) t.scrollTop = t.scrollHeight; else t.scrollTop = prevTop; }
    }
  }
  function autosize(t) { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 140) + 'px'; }

  /* ---------- connect / heartbeat commands (placeholders only, never real keys) ---------- */
  function heartbeatCmds(cardId, status, message) {
    var body = '{"card_id":"' + cardId + '","status":"' + status + '","message":"' + message + '"}';
    var curl = 'curl -sS -X POST "YOUR_PROJECT_URL/rest/v1/heartbeats" \\\n  -H "apikey: YOUR_ANON_KEY" \\\n  -H "Authorization: Bearer YOUR_ANON_KEY" \\\n  -H "Content-Type: application/json" \\\n  -H "Prefer: return=minimal" \\\n  -d \'' + body + '\'';
    var ps = 'Invoke-RestMethod -Method Post -Uri "YOUR_PROJECT_URL/rest/v1/heartbeats" -Headers @{apikey="YOUR_ANON_KEY"; Authorization="Bearer YOUR_ANON_KEY"; Prefer="return=minimal"} -ContentType "application/json" -Body \'' + body + '\'';
    return { curl: curl, ps: ps };
  }
  function connectModal(id) {
    var p = store.project(id); if (!p) return;
    var w = heartbeatCmds(p.id, 'working', 'started');
    var i = heartbeatCmds(p.id, 'idle', 'finished');
    var n = heartbeatCmds(p.id, 'needs_you', 'needs Waltney');
    var instruct = 'Paste this to your Codex, Grok or Claude agent: When you start work, run the working heartbeat. When you finish, run the idle heartbeat. If you need Waltney, run the needs_you heartbeat. Use the Project URL and anon key from Command Campus Settings in place of the placeholders. Never put the real key in a chat or a public file.';
    function block(title, cmd, kind) {
      return '<h3>' + title + '</h3><pre class="cmd">' + esc(cmd) + '</pre><button type="button" class="btn ghost" data-copy="' + kind + '">Copy</button>';
    }
    $modal.innerHTML = '<div class="sheet wide"><h2>Connect · ' + esc(p.name) + '</h2>' +
      '<p class="hint">Card id: <code>' + esc(p.id) + '</code>. Auto window: ' + (p.heartbeat_minutes || 10) + ' minutes. Placeholders only — YOUR_PROJECT_URL and YOUR_ANON_KEY, never a real key.</p>' +
      '<label>Instruction to paste to an agent</label><textarea class="instruct" id="instruct" readonly>' + esc(instruct) + '</textarea>' +
      '<button type="button" class="btn ghost" data-copy="instruct">Copy instruction</button>' +
      block('Working (curl)', w.curl, 'cw') +
      block('Idle (curl)', i.curl, 'ci') +
      block('Needs you (curl)', n.curl, 'cn') +
      block('Working (PowerShell one-liner)', w.ps, 'pw') +
      block('Idle (PowerShell one-liner)', i.ps, 'pi') +
      block('Needs you (PowerShell one-liner)', n.ps, 'pn') +
      '<div class="actions"><span class="grow"></span><button type="button" class="btn send" data-cancel>Close</button></div></div>';
    $modal.classList.remove('hidden');
    var cmds = { cw: w.curl, ci: i.curl, cn: n.curl, pw: w.ps, pi: i.ps, pn: n.ps, instruct: instruct };
    $modal.onclick = function (e) {
      if (e.target === $modal || e.target.closest('[data-cancel]')) return closeModal();
      var b = e.target.closest('[data-copy]');
      if (b) {
        var txt = cmds[b.dataset.copy];
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt);
        b.textContent = 'Copied'; setTimeout(function () { b.textContent = b.dataset.copy === 'instruct' ? 'Copy instruction' : 'Copy'; }, 1200);
      }
    };
  }

  /* ---------- modals ---------- */
  function closeModal() { $modal.classList.add('hidden'); $modal.innerHTML = ''; }
  function editModal(id) {
    var p = id ? Object.assign({}, store.project(id)) : { id: '', name: '', platform: 'codex', status: 'idle', avatar: 'golden', agents: [], status_mode: 'auto', heartbeat_minutes: 45, short_name: '' };
    if (p.status_mode == null) p.status_mode = 'auto';
    if (p.heartbeat_minutes == null) p.heartbeat_minutes = 45;
    var plats = Object.keys(PLAT).map(function (k) { return '<option value="' + k + '"' + (p.platform === k ? ' selected' : '') + '>' + PLAT[k] + '</option>'; }).join('');
    var avs = Object.keys(AVATARS).map(function (k) { return '<button type="button" class="av' + (p.avatar === k ? ' on' : '') + '" data-av="' + k + '"><img src="assets/av_' + k + '.jpg" alt="' + AVATARS[k] + '"></button>'; }).join('');
    var sts = ORDER.map(function (k) { return '<option value="' + k + '"' + (p.status === k ? ' selected' : '') + '>' + STATUS[k] + '</option>'; }).join('');
    $modal.innerHTML = '<div class="sheet"><h2>' + (id ? 'Edit card' : 'Add card') + '</h2><form id="editform">' +
      '<label>Name<input name="name" required maxlength="60" value="' + esc(p.name) + '"></label>' +
      '<label>Map name <span class="hint-inline">(optional, up to 12 characters on the 3D campus)</span><input name="short_name" maxlength="12" value="' + esc(p.short_name || '') + '" placeholder="" autocomplete="off"><span class="short-hint hint"></span></label>' +
      '<div class="row2"><label>Platform<select name="platform">' + plats + '</select></label><label>Status<select name="status">' + sts + '</select></label></div>' +
      '<label class="chk"><input type="checkbox" name="auto"' + (p.status_mode === 'auto' ? ' checked' : '') + '> Auto status from heartbeats</label>' +
      '<label>Idle after (minutes)<input name="heartbeat_minutes" type="number" min="1" max="1440" value="' + esc(p.heartbeat_minutes || 10) + '"></label>' +
      '<label>Agents (optional, comma separated)<input name="agents" placeholder="Eng Builder, Eng Tester" value="' + esc(agentsOf(p).map(function (a) { return a.name; }).join(', ')) + '"></label>' +
      '<label>Avatar</label><div class="avs">' + avs + '</div><input type="hidden" name="avatar" value="' + esc(p.avatar) + '">' +
      '<div class="actions">' + (id ? '<button type="button" class="btn danger" data-del>Delete</button><button type="button" class="btn ghost" data-openconnect>Connect</button>' : '') +
      '<span class="grow"></span><button type="button" class="btn ghost" data-cancel>Cancel</button><button class="btn send">Save</button></div></form></div>';
    $modal.classList.remove('hidden');
    $modal.querySelector('[name=name]').focus();
    (function bindShort() {
      var f = document.getElementById('editform'), hint = f.querySelector('.short-hint');
      function upd() { var auto = shortOf({ name: f.name.value, short_name: '' }); f.short_name.placeholder = auto ? 'Auto: ' + auto : 'Auto from the name'; hint.textContent = f.short_name.value.trim() ? 'On the map: ' + shortOf({ name: f.name.value, short_name: f.short_name.value }) : (auto ? 'On the map: ' + auto : ''); }
      f.name.addEventListener('input', upd); f.short_name.addEventListener('input', upd); upd();
    })();
    $modal.onclick = function (e) {
      var t = e.target;
      if (t === $modal || t.closest('[data-cancel]')) return closeModal();
      var av = t.closest('[data-av]');
      if (av) { $modal.querySelector('[name=avatar]').value = av.dataset.av; [].forEach.call($modal.querySelectorAll('.av'), function (b) { b.classList.toggle('on', b === av); }); }
      if (t.closest('[data-openconnect]')) { closeModal(); return connectModal(id); }
      if (t.closest('[data-del]') && confirm('Delete "' + p.name + '" and all its notes?')) { store.deleteProject(id); closeModal(); location.hash = '#/'; render(true); }
    };
    document.getElementById('editform').onsubmit = function (e) {
      e.preventDefault(); var f = e.target, old = agentsOf(p);
      var names = f.agents.value.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      p.name = f.name.value.trim(); p.short_name = (f.short_name.value || '').trim().slice(0, 12); p.platform = f.platform.value; p.status = f.status.value; p.avatar = f.avatar.value;
      p.status_mode = f.auto.checked ? 'auto' : 'manual';
      p.heartbeat_minutes = Math.max(1, parseInt(f.heartbeat_minutes.value, 10) || 10);
      p.agents = names.map(function (n) { var o = old.filter(function (a) { return a.name === n; })[0]; return o || { name: n, status: 'idle' }; });
      if (!p.id) p.id = store.uid();
      store.saveProject(p); closeModal(); render(true);
    };
  }
  function settingsModal() {
    var c = store.getConfig();
    var thm = '<h2>Settings</h2><h3 class="sethead">Theme</h3><p class="hint">Saved on this device only. Your data is the same in every theme.</p><div class="themes">' +
      TORDER.map(function (k) { return '<button type="button" class="thm-opt' + (theme() === k ? ' on' : '') + '" data-theme-set="' + k + '"><img src="assets/theme_' + k + '.jpg" alt=""><span>' + THEMES[k] + '</span></button>'; }).join('') + '</div><h3 class="sethead">Sync</h3>';
    thm += '<h3 class="sethead">Auto status</h3><p class="hint">Cards on Auto follow the heartbeats your agents send, so you do not have to tap anything. Working fades to Idle after 45 minutes with no heartbeat; Needs you stays lit until the next one. Manual cards stay as you set them.</p><div class="actions"><button type="button" class="btn" data-allauto>Set every card to Auto</button><span id="automsg" class="hint"></span></div>';
    $modal.innerHTML = '<div class="sheet">' + thm + '<p class="hint">Without these, notes stay on this device only. To share between PC, laptop and phone, paste your Supabase Project URL and anon key, or import the keys file from your connect pack.</p>' +
      '<form id="setform"><label>Supabase URL<input name="url" placeholder="https://xxxx.supabase.co" value="' + esc(c.url) + '"></label>' +
      '<label>Supabase anon key<input name="key" placeholder="eyJ..." value="' + esc(c.key) + '"></label>' +
      '<label class="import">Import connection file <input type="file" id="importkeys" accept=".txt,.json,.js,.local"></label>' +
      '<p id="setmsg" class="hint"></p>' +
      '<div class="actions"><button type="button" class="btn ghost" data-clear>Turn sync off</button><span class="grow"></span><button type="button" class="btn ghost" data-cancel>Close</button><button class="btn send">Test &amp; save</button></div></form></div>';
    $modal.classList.remove('hidden');
    var msg = document.getElementById('setmsg');
    $modal.onclick = function (e) {
      if (e.target === $modal || e.target.closest('[data-cancel]')) return closeModal();
      if (e.target.closest('[data-clear]')) { store.setConfig('', ''); closeModal(); render(true); }
    };
    var fi = document.getElementById('importkeys');
    if (fi) fi.onchange = function (ev) {
      var file = ev.target.files && ev.target.files[0]; if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        var parsed = parseConnectFile(String(reader.result || ''));
        if (!parsed.url || !parsed.key) { msg.textContent = 'Could not find a Project URL and anon key in that file.'; return; }
        $modal.querySelector('#setform [name=url]').value = parsed.url;
        $modal.querySelector('#setform [name=key]').value = parsed.key;
        msg.textContent = 'Imported. Click Test & save to connect.';
      };
      reader.readAsText(file);
    };
    document.getElementById('setform').onsubmit = function (e) {
      e.preventDefault(); var f = e.target; msg.textContent = 'Testing…';
      store.testConnection(f.url.value, f.key.value).then(function () {
        msg.textContent = 'Connected. Syncing…'; return store.setConfig(f.url.value, f.key.value);
      }).then(function () { closeModal(); render(true); }, function (err) { msg.textContent = 'Could not connect: ' + err.message + ' (did you run the SQL in SETUP_SYNC.md?)'; });
    };
  }

  /* ---------- events ---------- */
  function readUsageCard(card) {
    var id = card.dataset.usage, u = Object.assign({}, store.usage(id) || { id: id, platform: id });
    ['plan', 'used', 'limit', 'reset_date', 'note', 'url'].forEach(function (k) {
      var inp = card.querySelector('[name=' + k + ']'); if (inp) u[k] = inp.value;
    });
    return u;
  }
  function saveUsageCard(card) { store.saveUsage(readUsageCard(card)); }
  function sendNote() {
    var id = currentId(), m = document.getElementById('msg'), text = m.value.replace(/\s+$/, '');
    if (!text.trim()) return;
    m.value = ''; autosize(m);
    store.saveNote({ id: store.uid(), project_id: id, text: text, created_at: Date.now(), done: false, done_at: null });
    render(true);
  }
  function toggleAuto(id) {
    var p = Object.assign({}, store.project(id));
    if (p.status_mode === 'auto') {
      p.status = disp(p).status;
      p.status_mode = 'manual';
    } else {
      p.status_mode = 'auto';
    }
    store.saveProject(p);
  }
  document.addEventListener('click', function (e) {
    var t = e.target, el;
    if ((el = t.closest('[data-cycle]'))) {
      e.stopPropagation();
      var p = Object.assign({}, store.project(el.dataset.cycle));
      var cur = p.status_mode === 'auto' ? disp(p).status : p.status;
      p.status = ORDER[(ORDER.indexOf(cur) + 1) % 3];
      p.status_mode = 'manual';
      store.saveProject(p); return;
    }
    if ((el = t.closest('[data-theme-cycle]'))) { e.stopPropagation(); return setTheme(TORDER[(TORDER.indexOf(theme()) + 1) % TORDER.length]); }
    if ((el = t.closest('[data-theme-set]'))) {
      setTheme(el.dataset.themeSet);
      [].forEach.call($modal.querySelectorAll('[data-theme-set]'), function (b) { b.classList.toggle('on', b.dataset.themeSet === theme()); });
      return;
    }
    if (t.closest('[data-allauto]')) {
      var n0 = 0; store.projects.slice().forEach(function (pp) { if (pp.status_mode !== 'auto') { var q = Object.assign({}, pp); q.status_mode = 'auto'; if (!q.heartbeat_minutes || q.heartbeat_minutes === 10) q.heartbeat_minutes = 45; store.saveProject(q); n0++; } });
      var am = document.getElementById('automsg'); if (am) am.textContent = n0 ? 'Done. ' + n0 + ' card' + (n0 === 1 ? '' : 's') + ' switched to Auto.' : 'Every card is already on Auto.'; return;
    }
    if (t.closest('[data-older]')) { olderOpen = !olderOpen; return render(true); }
    if (t.closest('[data-usage-open]')) return usageModal();
    if ((el = t.closest('[data-auto]'))) { e.stopPropagation(); return toggleAuto(el.dataset.auto); }
    if ((el = t.closest('[data-connect]'))) { e.stopPropagation(); return connectModal(el.dataset.connect); }
    if ((el = t.closest('[data-agent]'))) { var pr = store.project(currentId()), a = pr.agents[+el.dataset.agent]; a.status = ORDER[(ORDER.indexOf(a.status) + 1) % 3]; store.saveProject(Object.assign({}, pr)); return; }
    if ((el = t.closest('[data-edit]'))) { e.stopPropagation(); return editModal(el.dataset.edit); }
    if ((el = t.closest('[data-filter]'))) { filter = el.dataset.filter; localStorage.setItem('cc_filter', filter); return render(true); }
    if (t.closest('[data-add]')) return editModal(null);
    if (t.closest('[data-settings]')) return settingsModal();
    if (t.closest('[data-back]')) { location.hash = '#/'; return; }
    if ((el = t.closest('[data-done]'))) { var n = store.allNotes().filter(function (x) { return x.id === el.dataset.done; })[0]; n = Object.assign({}, n); n.done = !n.done; n.done_at = n.done ? Date.now() : null; store.saveNote(n); return; }
    if ((el = t.closest('[data-delnote]'))) { if (confirm('Delete this message?')) store.deleteNote(el.dataset.delnote); return; }
    if (t.closest('[data-paste]')) {
      var m = document.getElementById('msg');
      if (navigator.clipboard && navigator.clipboard.readText) navigator.clipboard.readText().then(function (s) { m.value += s; autosize(m); m.focus(); }, function () { m.focus(); });
      else m.focus(); return;
    }
    if (t.closest('.openpg')) return;
    if ((el = t.closest('[data-open]'))) { location.hash = '#/p/' + encodeURIComponent(el.dataset.open); }
  });
  document.addEventListener('input', function (e) {
    if (e.target.id === 'msg') autosize(e.target);
    var card = e.target.closest && e.target.closest('.ucard');
    if (card) {
      if (e.target.name === 'url') {
        var a = card.querySelector('.openpg'); if (a) a.href = e.target.value || '#';
      }
      var bar = card.querySelector('.bar i'), wrap = card.querySelector('.bar');
      if (bar) { var u = readUsageCard(card), pct = usagePct(u) || 0; bar.style.width = pct + '%'; wrap.className = 'bar ' + barTone(pct); wrap.title = usageShown(u); }
      clearTimeout(usageTimer);
      usageTimer = setTimeout(function () { saveUsageCard(card); }, 400);
    }
  });
  document.addEventListener('focusout', function (e) {
    var card = e.target.closest && e.target.closest('.ucard');
    if (card && (!e.relatedTarget || !card.contains(e.relatedTarget))) {
      clearTimeout(usageTimer); saveUsageCard(card);
    }
  });
  document.addEventListener('submit', function (e) { if (e.target.id === 'composer') { e.preventDefault(); sendNote(); } });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && (theme() === 'campus' || theme() === 'campus3d') && route() && document.querySelector('.cm-thread') && $modal.classList.contains('hidden')) { location.hash = '#/'; return; }
    if (e.target.id === 'msg' && e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)) { e.preventDefault(); sendNote(); }
    if (e.key === 'Escape') closeModal();
    if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('cp-item')) location.hash = '#/p/' + encodeURIComponent(e.target.dataset.open);
  });
  function parseConnectFile(text) {
    var url = '', key = '';
    String(text || '').split(/\r?\n/).forEach(function (line) {
      var t = line.trim(); if (!t || t.charAt(0) === '#') return;
      var m = t.match(/^(?:PROJECT_URL|SUPABASE_URL|url)\s*[=:]\s*(.+)$/i); if (m) url = m[1].trim().replace(/^["']|["']$/g, '');
      m = t.match(/^(?:ANON_KEY|PUBLISHABLE_KEY|SUPABASE_ANON_KEY|key)\s*[=:]\s*(.+)$/i); if (m && (!key || /^ANON_KEY/i.test(t))) key = m[1].trim().replace(/^["']|["']$/g, '');
      m = t.match(/url:\s*['"]([^'"]+)['"]/); if (m) url = m[1];
      m = t.match(/key:\s*['"]([^'"]+)['"]/); if (m) key = m[1];
    });
    if (!url) { var u = text.match(/https:\/\/[a-z0-9-]+\.supabase\.co/i); if (u) url = u[0]; }
    return { url: url, key: key };
  }
  function applyPrefill() {
    var p = window.CC_PREFILL; if (!p || !p.url || !p.key) return;
    var c = store.getConfig(); if (c.url && c.key) return;
    store.setConfig(p.url, p.key);
  }
  function loadPrefill() {
    if (window.CC_PREFILL) { applyPrefill(); return; }
    /* hosted copies (e.g. GitHub Pages) never ship keys, so don't probe for cc-connect.js there */
    if (/^https?:$/.test(location.protocol) && !/^(localhost|127\.|\[::1\])/.test(location.hostname)) return;
    var el = document.createElement('script');
    el.src = 'cc-connect.js';
    el.onload = applyPrefill;
    el.onerror = function () {};
    document.head.appendChild(el);
  }
  window.addEventListener('hashchange', function () { render(true); });
  window.addEventListener('online', function () { render(true); store.sync(); });
  window.addEventListener('offline', function () { render(true); });
  store.onChange(function () { render(false); });
  setInterval(function () { render(false); }, 15000);
  window.__cc = store;
  window.parseConnectFile = parseConnectFile;
  render(true); loadPrefill(); store.sync();
})();
