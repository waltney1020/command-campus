(function () {
  var store = CCStore();
  var $app = document.getElementById('app'), $modal = document.getElementById('modal');
  var STATUS = { working: 'Working', idle: 'Idle', needs: 'Needs you' };
  var ORDER = ['working', 'idle', 'needs'];
  var PLAT = { codex: 'Codex', grok: 'Grok', claude: 'Claude' };
  var AVATARS = { golden: 'Golden', polyclone: 'Lavender', james: 'Hoodie', bmo: 'Robot', oplockin: 'Hooded', eng: 'Team', studio: 'Artist', life: 'Helper' };
  var filter = localStorage.getItem('cc_filter') || 'all';
  var lastSig = '';
  var usageTimer = null;
  var THEMES = { dark: 'Clean Pro', light: 'Clean Pro Light', current: 'Current' };
  var TORDER = ['dark', 'light', 'current'];
  var THEME_NOTE = { dark: 'Dark navy. The default.', light: 'Cream and white.', current: 'Original single-page board.' };
  var selClean = null, actSt = 'all';
  function isClean(t) { return t === 'dark' || t === 'light'; }
  /* Academy (campus, campus3d) is gone. Those saved choices, and the old light 'clean' value, land on dark Clean Pro, the default. */
  function theme() { var t = null; try { t = localStorage.getItem('cc_theme');
      /* one-time reset (theme v2): every device lands on dark Clean Pro once; after that its own choice sticks */
      if (localStorage.getItem('cc_theme_v') !== '2') { localStorage.setItem('cc_theme_v', '2'); t = 'dark'; localStorage.setItem('cc_theme', 'dark'); }
      else if (t === 'campus' || t === 'campus3d' || t === 'clean') { t = 'dark'; localStorage.setItem('cc_theme', 'dark'); } } catch (e) {}
    return THEMES[t] ? t : 'dark'; }
  function applyTheme() { var t = theme(), h = document.documentElement; h.setAttribute('data-theme', t); h.classList.toggle('vc', isClean(t)); }
  function setTheme(t) { if (!THEMES[t]) t = 'dark'; try { localStorage.setItem('cc_theme', t); } catch (e) {} applyTheme(); render(true); }
  applyTheme();

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function agentsOf(p) { return (store.agentsOf ? store.agentsOf(p) : (p && p.agents) || []).slice(); }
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
  function currentId() { return route() || (isClean(theme()) ? cleanSel() : null); }
  function route() { var m = location.hash.match(/^#\/(?:p|board)\/(.+)$/); return m ? decodeURIComponent(m[1]) : null; }
  var NAV = [['board', 'Board'], ['decisions', 'Decisions'], ['activity', 'Activity'], ['history', 'History'], ['analytics', 'Analytics'], ['settings', 'Settings']];
  /* hash routes: #/board (and legacy #/p/<card id>), #/decisions, #/activity, #/history, #/analytics, #/settings */
  function page() { var m = location.hash.match(/^#\/(decisions|activity|history|analytics|settings)(?:\/|$)/); return m ? m[1] : 'board'; }
  function badge(p, cls) { return '<img class="badge ' + (cls || '') + '" src="assets/badge_' + esc(p) + '.png" alt="' + esc(PLAT[p] || p) + '" title="' + esc(PLAT[p] || p) + '">'; }
  function syncPill() {
    var i = store.info, pend = store.pending();
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return '<span class="sync err" title="Changes are saved on this device and will upload when you are back online.">● Offline, will sync</span>';
    if (i.mode === 'local') return '<span class="sync local" title="Saved on this device only. Open Settings to turn on sync.">● This device only</span>';
    if (!i.ok) return '<span class="sync err" title="' + esc(i.error) + '">● Sync problem</span>';
    return '<span class="sync ok">● Synced across devices' + (pend ? ' (saving…)' : '') + '</span>';
  }
  function disp(p) { return store.display(p); }
  function themeBtn() { return '<button class="btn ghost thm" data-theme-cycle title="Switch theme (now: ' + esc(THEMES[theme()]) + ')">◐ <span>' + esc(theme() === 'light' ? 'Light' : THEMES[theme()]) + '</span></button>'; }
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
  var STALE_MS = 7 * 864e5, olderOpen = false;
  function noteAt(id) { var m = 0; store.notes(id).forEach(function (n) { m = Math.max(m, Number(n.created_at) || 0, Number(n.done_at) || 0); }); return m; }
  function rankedItems() {
    return CCMap.rank(store.projects, { now: Date.now(), staleMs: STALE_MS, disp: disp, noteAt: noteAt, beatAt: function (id) { return CCMap.beatTime(store.latestBeat(id)); } });
  }
  function matchesFilter(x) { return filter === 'all' || x.platform === filter; }
  window.CCRank = {
    live: function () { return rankedItems().map(function (x) { return { id: x.card.id, status: x.status, at: x.at, stale: x.stale }; }); }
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
  function boardPage() {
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
    return '<div class="sh-sub"><div class="cp-chips">' + chipsHTML() + '</div></div>' +
      usageStrip('cp-usage') +
      '<div class="cp' + (rid ? ' open' : '') + '"><aside class="cp-list">' + items + '</aside><section class="cp-main notes">' + thread + '</section></div>';
  }
  /* ---------- multi-page shell (Clean Pro dark + light) ---------- */
  var DESK = 'http://127.0.0.1:8765';
  function ago(ms) { var m = Math.max(1, Math.round((Date.now() - ms) / 60000)); return m < 60 ? m + 'm' : m < 1440 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : Math.floor(m / 1440) + 'd'; }
  function nodata(title, text) { return '<div class="sh-nodata"><div><b>' + esc(title) + '</b>' + esc(text || 'No live data yet; connects when the feed is added.') + '</div></div>'; }
  function tile(cls, k, v, s) { return '<div class="sh-tile ' + cls + '"><div class="k">' + k + '</div><div class="v">' + v + '</div><div class="s">' + s + '</div></div>'; }
  function phead(t, sub) { return '<div class="sh-phead"><h2>' + t + '</h2><p>' + sub + '</p></div>'; }
  function cardOf(id) { return store.project(id); }
  function beatsList() {
    return (store.heartbeats() || []).map(function (b) { return { card_id: b.card_id, status: CCMap.fromHeartbeatStatus(b.status), message: b.message || '', at: CCMap.beatTime(b) }; })
      .filter(function (b) { return b.at; }).sort(function (a, b) { return b.at - a.at; });
  }
  function waitingCards() {
    return store.projects.map(function (p) { var d = disp(p); return { p: p, d: d, at: Math.max(CCMap.beatTime(d.beat), Number(p.activity_at != null ? p.activity_at : p.updated_at) || 0) }; })
      .filter(function (x) { return x.d.status === 'needs'; }).sort(function (a, b) { return a.at - b.at; });
  }
  function shellHTML(pg) {
    var c = counts(store.projects), nw = c.needs;
    var nav = NAV.map(function (n) { return '<a href="#/' + n[0] + '" class="' + (pg === n[0] ? 'on' : '') + '"' + (pg === n[0] ? ' aria-current="page"' : '') + '>' + n[1] + (n[0] === 'decisions' && nw ? '<span class="nb">' + nw + '</span>' : '') + '</a>'; }).join('');
    var body = pg === 'decisions' ? decisionsPage() : pg === 'activity' ? activityPage() : pg === 'history' ? historyPage() : pg === 'analytics' ? analyticsPage() : pg === 'settings' ? settingsPage() : boardPage();
    return '<header class="sh-top"><a class="brand" href="#/board"><span class="logo">C</span><h1>Command Campus</h1></a>' +
      '<nav class="sh-nav" aria-label="Pages">' + nav + '</nav><div class="pills">' + pillsHTML(c) + '</div>' +
      '<div class="tools"><button class="btn" data-add>+ Add</button>' + themeBtn() + '</div></header>' +
      (pg === 'board' ? body : '<main class="sh-page">' + body + '</main>') + '<footer class="foot">' + syncPill() + '</footer>';
  }
  function decisionsPage() {
    var w = waitingCards();
    var rows = w.map(function (x) {
      return '<div class="sh-row"><img class="av2" src="assets/av_' + esc(x.p.avatar || 'golden') + '.jpg" alt=""><div class="nm"><b>' + esc(x.p.name) + '</b><small><span class="ptag p-' + esc(x.p.platform) + '">' + esc(PLAT[x.p.platform] || x.p.platform) + '</span></small></div>' +
        '<span class="when">waiting ' + (x.at ? ago(x.at) : 'unknown') + '</span><a href="#/p/' + encodeURIComponent(x.p.id) + '">Open card</a></div>';
    }).join('');
    return phead('Decisions', 'What is waiting on you. Campus only shows the count and the age. You approve on the Agent desk, never here.') +
      '<div class="sh-tiles">' + tile(w.length ? 'a' : '', 'Cards waiting on you', w.length, w.length ? 'oldest ' + ago(w[0].at || Date.now()) : 'nothing needs you right now') + tile('', 'Waiting on the manager', '–', 'no live data yet') + '</div>' +
      '<section class="sh-panel"><h3>Cards waiting on you</h3><p class="sub">From each card\'s latest heartbeat (status needs_you). Newest status wins, so a card clears itself when its bot reports again.</p>' +
      (rows || '<div class="sh-nodata"><div><b>Nothing waiting on you.</b>Every card is working or idle.</div></div>') + '</section>' +
      '<section class="sh-panel"><h3>Approval requests</h3><p class="sub">Individual requests, their risk, who approved (Auto, Manager or you) and how long they have waited.</p>' + nodata('Approval requests') +
      '<p class="hint" style="margin:10px 0 0">Approve or deny on the Agent desk at <code>' + DESK + '</code> (your computer only). Campus has no approve buttons.</p></section>';
  }
  function activityPage() {
    var all = beatsList(), shown = all.filter(function (b) { return actSt === 'all' || b.status === actSt; }).slice(0, 60);
    var seg = [['all', 'All'], ['working', 'Working'], ['idle', 'Idle'], ['needs', 'Needs you']].map(function (x) { return '<button class="' + (actSt === x[0] ? 'on' : '') + '" data-actst="' + x[0] + '">' + x[1] + '</button>'; }).join('');
    var rows = shown.map(function (b) {
      var p = cardOf(b.card_id), nm = p ? p.name : b.card_id;
      return '<div class="sh-row"><img class="av2" src="assets/av_' + esc((p && p.avatar) || 'golden') + '.jpg" alt=""><div class="nm"><b>' + esc(nm) + '</b><small>' + esc(b.message || 'heartbeat') + '</small></div>' +
        '<span class="status sm s-' + b.status + '"><i></i>' + STATUS[b.status] + '</span><span class="when" title="' + esc(new Date(b.at).toLocaleString()) + '">' + rel(b.at) + '</span></div>';
    }).join('');
    return phead('Activity', 'Live event stream: every heartbeat your bots send, newest first.') +
      '<div class="sh-grid2 wide"><section class="sh-panel"><div style="display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-bottom:8px"><h3 style="margin:0">Heartbeats <small style="color:var(--dim);font-weight:500">' + all.length + ' received</small></h3><div class="sh-seg">' + seg + '</div></div>' +
      (rows || nodata('No heartbeats yet', store.info.mode === 'local' ? 'This device is not synced, so there is no heartbeat feed. Turn sync on in Settings.' : 'No heartbeats in this filter yet. They appear as soon as a bot reports in.')) + '</section>' +
      '<section class="sh-panel"><h3>Conversation</h3><p class="sub">Who handed what to whom, with the time.</p>' + nodata('Handoffs') + '</section></div>';
  }
  function historyPage() {
    var done = store.allNotes().filter(function (n) { return n.done; }).sort(function (a, b) { return (Number(b.done_at) || Number(b.created_at) || 0) - (Number(a.done_at) || Number(a.created_at) || 0); });
    var rows = done.slice(0, 100).map(function (n) {
      var p = cardOf(n.project_id), at = Number(n.done_at) || Number(n.created_at) || 0, t = String(n.text || '');
      return '<div class="sh-row"><img class="av2" src="assets/av_' + esc((p && p.avatar) || 'golden') + '.jpg" alt=""><div class="nm"><b>' + esc(t.length > 140 ? t.slice(0, 140) + '…' : t) + '</b><small>' + esc(p ? p.name : 'Deleted card') + '</small></div><span class="when">' + esc(at ? clock(at) : '') + '</span></div>';
    }).join('');
    return phead('History', 'Finished work. Notes you ticked Done on each card.') +
      '<div class="sh-tiles">' + tile('g', 'Done notes', done.length, 'all cards') + tile('', 'Finished tasks with approver and cost', '–', 'no live data yet') + '</div>' +
      '<section class="sh-panel"><h3>Done notes</h3><p class="sub">Newest first' + (done.length > 100 ? ', showing 100 of ' + done.length : '') + '.</p>' + (rows || nodata('No done notes yet', 'Tick Done on a note in any card and it shows up here.')) + '</section>' +
      '<section class="sh-panel"><h3>Completed tasks</h3><p class="sub">Level, who approved (Auto, Manager or you), time and cost per finished task.</p>' + nodata('Completed tasks') + '</section>';
  }
  function barsHTML(items, fmt) {
    var mx = Math.max.apply(null, items.map(function (i) { return i.v; }).concat([1]));
    return '<div class="sh-bars">' + items.map(function (i) { return '<div class="br"><b title="' + esc(i.k) + '">' + esc(i.k) + '</b><div class="tr"><i style="width:' + Math.round(i.v / mx * 100) + '%"></i></div><em>' + (fmt ? fmt(i.v) : i.v) + '</em></div>'; }).join('') + '</div>';
  }
  function analyticsPage() {
    var c = counts(store.projects), n = store.projects.length, beats = beatsList(), now = Date.now();
    var b24 = beats.filter(function (b) { return now - b.at < 864e5; }).length;
    var days = [], i;
    for (i = 13; i >= 0; i--) { var d0 = new Date(); d0.setHours(0, 0, 0, 0); d0.setDate(d0.getDate() - i); days.push({ t: d0.getTime(), v: 0 }); }
    beats.forEach(function (b) { for (var k = days.length - 1; k >= 0; k--) if (b.at >= days[k].t) { days[k].v++; break; } });
    var mxd = Math.max.apply(null, days.map(function (d) { return d.v; }).concat([1])), W = 560, H = 170, bw = W / days.length;
    var svg = '<svg class="sh-chart" viewBox="0 0 ' + W + ' ' + (H + 22) + '" preserveAspectRatio="none" role="img" aria-label="Heartbeats per day, last 14 days">' + days.map(function (d, k) {
      var h = Math.round(d.v / mxd * (H - 10)); return '<rect x="' + (k * bw + 4) + '" y="' + (H - h) + '" width="' + (bw - 8) + '" height="' + h + '" rx="3" fill="var(--blue)"><title>' + new Date(d.t).toLocaleDateString() + ': ' + d.v + '</title></rect>' + (k % 3 === 0 ? '<text x="' + (k * bw + bw / 2) + '" y="' + (H + 16) + '" text-anchor="middle">' + (new Date(d.t).getMonth() + 1) + '/' + new Date(d.t).getDate() + '</text>' : ''); }).join('') + '</svg>';
    var byCard = {}; beats.filter(function (b) { return now - b.at < 7 * 864e5; }).forEach(function (b) { byCard[b.card_id] = (byCard[b.card_id] || 0) + 1; });
    var cardBars = Object.keys(byCard).map(function (k) { var p = cardOf(k); return { k: p ? p.name : k, v: byCard[k] }; }).sort(function (a, b) { return b.v - a.v; }).slice(0, 8);
    var openN = store.allNotes().filter(function (x) { return !x.done; }).length;
    var seg = [['working', c.working, 'var(--g)', 'Working'], ['needs', c.needs, 'var(--a)', 'Waiting on you'], ['idle', c.idle, 'var(--r)', 'Idle']];
    var stack = n ? '<div class="sh-stack">' + seg.map(function (s) { return s[1] ? '<i style="width:' + (s[1] / n * 100) + '%;background:' + s[2] + '" title="' + s[3] + ' ' + s[1] + '"></i>' : ''; }).join('') + '</div><div class="sh-leg">' + seg.map(function (s) { return '<span style="--c:' + s[2] + '">' + s[3] + ' <b>' + s[1] + '</b></span>'; }).join('') + '</div>' : nodata('No cards yet', 'Add a card to see who is working and idle.');
    var usage = store.usageList.map(function (u) { var p = usagePct(u); return { k: PLAT[u.platform] || u.platform, v: p == null ? 0 : p, raw: usageShown(u), has: p != null }; });
    return phead('Analytics', 'Real numbers from your cards, heartbeats and usage. Spend and waste show up when their feed is added.') +
      '<div class="sh-tiles">' + tile('', 'Cards', n, 'on the board') + tile('g', 'Working now', c.working, 'live from heartbeats') + tile('r', 'Idle now', c.idle, 'no recent work') + tile(c.needs ? 'a' : '', 'Waiting on you', c.needs, 'cards') + tile('', 'Heartbeats (24h)', b24, beats.length + ' total received') + tile('', 'Open notes', openN, 'across all cards') + '</div>' +
      '<div class="sh-grid2"><section class="sh-panel"><h3>Usage</h3><p class="sub">Percent of plan used, as entered or collected on the Board.</p>' +
      (usage.some(function (u) { return u.has; }) ? barsHTML(usage, function (v) { return Math.round(v) + '%'; }) : nodata('No usage entered yet', 'Add Used and Limit on the Board usage strip, or install the collector.')) + '</section>' +
      '<section class="sh-panel"><h3>Working vs idle right now</h3><p class="sub">Status of every card.</p>' + stack + '</section></div>' +
      '<div class="sh-grid2"><section class="sh-panel"><h3>Heartbeats per day</h3><p class="sub">Last 14 days.</p>' + (beats.length ? svg : nodata('No heartbeats yet', 'This fills in as your bots report.')) + '</section>' +
      '<section class="sh-panel"><h3>Most active cards</h3><p class="sub">Heartbeats in the last 7 days.</p>' + (cardBars.length ? barsHTML(cardBars) : nodata('No heartbeats in the last 7 days', '')) + '</section></div>' +
      '<div class="sh-grid2"><section class="sh-panel"><h3>Spend and waste</h3><p class="sub">Cost per model, wasted spend, who is using what.</p>' + nodata('Spend and waste') + '</section>' +
      '<section class="sh-panel"><h3>Idle reasons</h3><p class="sub">Done, waiting on you, blocked, wandered, out of quota.</p>' + nodata('Idle reasons') + '</section></div>';
  }
  function settingsPage() {
    var th = TORDER.map(function (k) { return '<button type="button" class="sh-th' + (theme() === k ? ' on' : '') + '" data-theme-set="' + k + '"><span class="sw sw-' + k + '"></span>' + esc(THEMES[k]) + '<small>' + esc(THEME_NOTE[k]) + '</small></button>'; }).join('');
    var cfg = store.getConfig();
    return phead('Settings', 'Saved on this device only. Your data is the same in every theme.') +
      '<section class="sh-panel"><h3>Theme</h3><p class="sub">Clean Pro is the default. Current is the original single-page board.</p><div class="sh-themes">' + th + '</div></section>' +
      '<div class="sh-grid2"><section class="sh-panel"><h3>Connect devices</h3><p class="sub">Share cards, notes and usage between your PC, laptop and phone.</p><p>' + syncPill() + '</p>' +
      '<div class="actions"><button type="button" class="btn" data-settings>' + (cfg.url ? 'Edit connection' : 'Set up sync') + '</button></div></section>' +
      '<section class="sh-panel"><h3>Auto status</h3><p class="sub">Cards on Auto follow your bots\' heartbeats. Working fades to Idle after the card\'s window with no heartbeat; Needs you stays lit until the next one.</p>' +
      '<div class="actions"><button type="button" class="btn" data-allauto>Set every card to Auto</button><span id="automsg" class="hint"></span></div></section></div>' +
      '<section class="sh-panel"><h3>Auto-approve levels</h3><p class="sub">How far each bot may go without asking (light or heavy coding).</p>' +
      '<div class="sh-nodata"><div><b>Set in the vault, not here.</b>Campus cannot change approvals. Money, trading, deploy and delete always wait for you. Connects when the feed is added.</div></div></section>';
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
    var th0 = theme(), pg0 = page(); var sig = JSON.stringify([th0, pg0, actSt, selClean, id, filter, store.projects, id ? store.notes(id) : 0, store.usageList, store.heartbeats(), store.info.mode, store.info.ok, store.pending(),
      store.projects.map(function (x) { return disp(x); })]);
    sig += Math.floor(Date.now() / 60000);
    if (!force && sig === lastSig) return; lastSig = sig;
    var keep = document.getElementById('msg'), draft = keep ? keep.value : '', hadFocus = keep && ae === keep;
    var th = document.getElementById('thread'), atBottom = !th || th.scrollHeight - th.scrollTop - th.clientHeight < 80;
    var prevTop = th ? th.scrollTop : 0;
    if (id && !p) { location.hash = '#/board'; return; }
    var cl = isClean(th0), hasThread = !!p || (cl && pg0 === 'board');
    $app.className = (cl ? 'view-clean pg-' + pg0 : p ? 'view-detail' : 'view-board') + (cl && pg0 === 'board' && id ? ' cl-open' : '') + ' t-' + th0;
    $app.innerHTML = cl ? shellHTML(pg0) : p ? detailHTML(p) : boardHTML();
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
      '<div class="row2"><label>Platform<select name="platform">' + plats + '</select></label><label>Status<select name="status">' + sts + '</select></label></div>' +
      '<label class="chk"><input type="checkbox" name="auto"' + (p.status_mode === 'auto' ? ' checked' : '') + '> Auto status from heartbeats</label>' +
      '<label>Idle after (minutes)<input name="heartbeat_minutes" type="number" min="1" max="1440" value="' + esc(p.heartbeat_minutes || 10) + '"></label>' +
      '<label>Agents (optional, comma separated)<input name="agents" placeholder="Eng Builder, Eng Tester" value="' + esc(agentsOf(p).map(function (a) { return a.name; }).join(', ')) + '"></label>' +
      '<label>Avatar</label><div class="avs">' + avs + '</div><input type="hidden" name="avatar" value="' + esc(p.avatar) + '">' +
      '<div class="actions">' + (id ? '<button type="button" class="btn danger" data-del>Delete</button><button type="button" class="btn ghost" data-openconnect>Connect</button>' : '') +
      '<span class="grow"></span><button type="button" class="btn ghost" data-cancel>Cancel</button><button class="btn send">Save</button></div></form></div>';
    $modal.classList.remove('hidden');
    $modal.querySelector('[name=name]').focus();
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
      p.name = f.name.value.trim(); p.platform = f.platform.value; p.status = f.status.value; p.avatar = f.avatar.value;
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
      TORDER.map(function (k) { return '<button type="button" class="thm-opt' + (theme() === k ? ' on' : '') + '" data-theme-set="' + k + '"><span class="sw sw-' + k + '" style="display:block;height:44px;border-radius:8px;margin-bottom:6px"></span><span>' + THEMES[k] + '</span></button>'; }).join('') + '</div><h3 class="sethead">Sync</h3>';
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
    if ((el = t.closest('[data-actst]'))) { actSt = el.dataset.actst; return render(true); }
    if (t.closest('[data-older]')) { olderOpen = !olderOpen; return render(true); }
    if (t.closest('[data-usage-open]')) return usageModal();
    if ((el = t.closest('[data-auto]'))) { e.stopPropagation(); return toggleAuto(el.dataset.auto); }
    if ((el = t.closest('[data-connect]'))) { e.stopPropagation(); return connectModal(el.dataset.connect); }
    if ((el = t.closest('[data-agent]'))) { var pr = store.project(currentId()), a = pr.agents[+el.dataset.agent]; a.status = ORDER[(ORDER.indexOf(a.status) + 1) % 3]; store.saveProject(Object.assign({}, pr)); return; }
    if ((el = t.closest('[data-edit]'))) { e.stopPropagation(); return editModal(el.dataset.edit); }
    if ((el = t.closest('[data-filter]'))) { filter = el.dataset.filter; localStorage.setItem('cc_filter', filter); return render(true); }
    if (t.closest('[data-add]')) return editModal(null);
    if (t.closest('[data-settings]')) return settingsModal();
    if (t.closest('[data-back]')) { location.hash = '#/board'; return; }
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
