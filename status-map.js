/* Mapping layer: heartbeats + card settings -> display status and light color.
   A physical light can call CCMap.lights(cards, beatsByCard) or read the same
   `heartbeats` table (latest row per card_id) and run CCMap.derive. Colors are
   working=green, idle=red (flash), needs/needs_you=amber. */
(function (root) {
  function beatTime(b) {
    if (!b) return 0;
    var t = b.updated_at;
    if (typeof t === 'number') return t;
    var p = Date.parse(t);
    return isNaN(p) ? 0 : p;
  }
  var COLORS = { working: 'green', idle: 'red', needs: 'amber' };
  var Map = {
    colors: COLORS,
    beatTime: beatTime,
    fromHeartbeatStatus: function (s) {
      if (s === 'needs_you' || s === 'needs') return 'needs';
      if (s === 'working') return 'working';
      return 'idle';
    },
    toHeartbeatStatus: function (s) {
      return s === 'needs' ? 'needs_you' : (s === 'working' ? 'working' : 'idle');
    },
    // Short map label, max 12 chars. A custom short_name wins; otherwise derive a clean abbreviation.
    shortName: function (name, custom, max) {
      max = max || 12;
      if (custom && String(custom).trim()) {
        var c = String(custom).trim();
        return c.length <= max ? c : c.slice(0, max).replace(/[-\s]+$/, '');
      }
      name = String(name || '').replace(/\s+/g, ' ').trim();
      if (!name) return '';
      if (name.length <= max) return name;
      var FILL = /^(the|a|an|of|and|for|to|team|group|project)$/i;
      var ABBR = { engineering: 'Eng', engineer: 'Eng', operations: 'Ops', operation: 'Ops', checklist: 'Check', library: 'Lib', management: 'Mgmt', manager: 'Mgr', research: 'Rsch', review: 'Rev', department: 'Dept', documents: 'Docs', document: 'Doc', weekly: 'Wkly' };
      var words = name.split(' ').filter(function (w) { return w && !FILL.test(w); }).map(function (w) { return ABBR[w.toLowerCase()] || w; });
      var out = words.join(' ');
      if (out.length <= max) return out;
      while (out.length > max && words.length) {
        var head = words.slice(0, -1).join(' ');
        var room = max - head.length - (head ? 1 : 0);
        if (room >= 3) { words[words.length - 1] = words[words.length - 1].slice(0, room); out = words.join(' '); break; }
        words.pop(); out = words.join(' ');
      }
      if (out.length > max) out = out.slice(0, max);
      return out.replace(/[-\s]+$/, '');
    },
    // Recency ranking used by every theme: working, then needs_you, then most recent activity (newest first).
    // ctx: { now, staleMs, disp(card)->{status}, beatAt(id)->ms, noteAt(id)->ms }
    // Activity = latest of the card's activity_at (last real status change; falls back to updated_at), newest heartbeat and newest note.
    // A card idle for more than staleMs (7 days) is "stale" (goes to Older). A "working" card with no activity
    // for that long is ranked as idle too, so an abandoned manual status can never hold a top spot.
    rank: function (cards, ctx) {
      ctx = ctx || {};
      var now = ctx.now || Date.now(), stale = ctx.staleMs || 7 * 864e5, RS = { working: 0, needs: 1, idle: 2 };
      var items = (cards || []).map(function (c, i) {
        var d = ctx.disp ? ctx.disp(c) : { status: c.status };
        var st = Map.fromHeartbeatStatus(d.status || 'idle');
        var at = Math.max(Number(c.activity_at != null ? c.activity_at : c.updated_at) || 0, ctx.beatAt ? Number(ctx.beatAt(c.id)) || 0 : 0, ctx.noteAt ? Number(ctx.noteAt(c.id)) || 0 : 0);
        var old = now - at > stale, eff = (st === 'working' && old) ? 'idle' : st;
        return { card: c, status: st, eff: eff, at: at, stale: eff === 'idle' && old, i: i };
      });
      items.sort(function (a, b) {
        return (RS[a.eff] - RS[b.eff]) || (b.at - a.at) || ((a.card.sort || 0) - (b.card.sort || 0)) || (a.i - b.i);
      });
      return items;
    },
    latestByCard: function (beats) {
      var m = {};
      (beats || []).forEach(function (b) {
        if (!b || !b.card_id) return;
        if (!m[b.card_id] || beatTime(b) >= beatTime(m[b.card_id])) m[b.card_id] = b;
      });
      return m;
    },
    derive: function (card, lastBeat, now) {
      now = now || Date.now();
      if (!card || card.status_mode !== 'auto') {
        var st = Map.fromHeartbeatStatus((card && card.status) || 'idle');
        return { status: st, source: 'manual', color: COLORS[st] || 'red', beat: lastBeat || null, stale: false };
      }
      var n = Math.max(1, Number(card.heartbeat_minutes) || 10) * 60000;
      if (!lastBeat) return { status: 'idle', source: 'auto', color: 'red', beat: null, stale: true };
      var age = now - beatTime(lastBeat);
      var s = Map.fromHeartbeatStatus(lastBeat.status);
      // "working" fades to idle when the heartbeats stop; "needs you" stays lit (up to 12h) until a newer beat replaces it
      if (age > (s === 'needs' ? Math.max(n, 12 * 3600000) : n)) return { status: 'idle', source: 'auto', color: 'red', beat: lastBeat, stale: true };
      return { status: s, source: 'auto', color: COLORS[s], beat: lastBeat, stale: false };
    },
    lights: function (cards, beats, now) {
      var by = Array.isArray(beats) ? Map.latestByCard(beats) : (beats || {});
      return (cards || []).map(function (c) {
        var d = Map.derive(c, by[c.id], now);
        return { card_id: c.id, name: c.name, status: d.status, color: d.color, source: d.source, stale: d.stale, updated_at: d.beat ? beatTime(d.beat) : (c.updated_at || 0) };
      });
    }
  };
  root.CCMap = Map;
  if (typeof module !== 'undefined') module.exports = Map;
})(typeof window !== 'undefined' ? window : globalThis);
