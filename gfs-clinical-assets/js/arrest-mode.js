window.ArrestModeConfig = {
  roscTarget: '[data-arrest-rosc-target]',
  storageKey: 'gfs_arrest_mode_v1',
  onChange: function () {
    if (typeof window._gfsOnArrestModeChange === 'function') {
      window._gfsOnArrestModeChange();
    }
  },
  onROSC: function () {
    if (typeof window._gfsOnRosc === 'function') {
      return window._gfsOnRosc();
    }
    return false;
  }
};

(function () {
  'use strict';

  var DEFAULTS = {
    storageKey: 'arrestMode.v1',
    onChange: null,
    onROSC: null,
    roscTarget: '[data-arrest-rosc-target]',
    duplicateGuardMs: 2000
  };
  var CYCLE_MS = 120000;
  var SOON_MS = 105000;
  var CLINICAL = { cpr_start: 1, pads: 1, analysis: 1, shock: 1, adrenaline: 1, rearrest: 1 };
  var STATUS = {
    idle: ['Not started', 'am-chip am-s-idle'],
    cpr: ['CPR IN PROGRESS', 'am-chip am-s-cpr'],
    stopped: ['CPR STOPPED / HANDOVER', 'am-chip am-s-stop'],
    rosc: ['ROSC', 'am-chip am-s-rosc']
  };
  var SUMMARY_FIELDS = [
    ['cprStart', 'CPR start'],
    ['padsAttached', 'AED / pads attached'],
    ['firstShock', 'First shock'],
    ['timeToFirstShock', 'Time to first shock'],
    ['totalShocks', 'Total shocks'],
    ['totalAdrenaline', 'Adrenaline doses'],
    ['firstAdrenaline', 'First adrenaline'],
    ['roscTimes', 'ROSC time'],
    ['rearrestTimes', 'Re-arrest time'],
    ['totalCprDuration', 'Total CPR duration'],
    ['cycles', 'Cycles'],
    ['activeRatio', 'Active ratio'],
    ['airway', 'Airway'],
    ['ventilation', 'Ventilation']
  ];

  var opts = extend({}, DEFAULTS);
  extend(opts, window.ArrestModeConfig || {});
  var root = null, S = null, refs = {}, groups = [], tickId = null, toastId = null;
  var listeners = [], modalEl = null, storageWarned = false;

  function extend(a, b) { for (var k in b) { if (Object.prototype.hasOwnProperty.call(b, k)) a[k] = b[k]; } return a; }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function hhmm(ts) { var d = new Date(ts); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function ymd(ts) { var d = new Date(ts); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function fmtDur(ms) {
    var s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return (h ? h + ':' + pad2(m) : pad2(m)) + ':' + pad2(x);
  }
  function parseHHMM(s) {
    var m = /^\s*(\d{1,2})\s*[:.]?\s*(\d{2})\s*$/.exec(String(s || ''));
    if (!m) return null;
    var h = +m[1], mi = +m[2];
    if (h > 23 || mi > 59) return null;
    return { h: h, m: mi, str: pad2(h) + ':' + pad2(mi) };
  }
  function addMinutesHHMM(s, minsToAdd) {
    var p = parseHHMM(s);
    if (!p) return '';
    var total = ((p.h * 60 + p.m + minsToAdd) % 1440 + 1440) % 1440;
    return pad2(Math.floor(total / 60)) + ':' + pad2(total % 60);
  }
  function applyHHMM(origTs, h, m) {
    var base = new Date(origTs), best = origTs, bestD = Infinity;
    for (var off = -1; off <= 1; off++) {
      var t = new Date(base.getFullYear(), base.getMonth(), base.getDate() + off, h, m, 0, 0).getTime();
      var diff = Math.abs(t - origTs);
      if (diff < bestD) { bestD = diff; best = t; }
    }
    return best;
  }
  function tsFromHHMM(hhmmStr, refTs) {
    var p = parseHHMM(hhmmStr);
    if (!p) return Date.now();
    return applyHHMM(refTs || Date.now(), p.h, p.m);
  }
  function el(tag, props, kids) {
    var n = document.createElement(tag);
    if (props) {
      for (var k in props) {
        if (k === 'text') n.textContent = props[k];
        else if (k === 'attrs') { for (var a in props.attrs) n.setAttribute(a, props.attrs[a]); }
        else n[k] = props[k];
      }
    }
    (kids || []).forEach(function (c) { if (c) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function setText(n, t) { if (n && n.textContent !== t) n.textContent = t; }
  function fmtSum(v) {
    if (v === null || v === undefined || (Array.isArray(v) && !v.length)) return '\u2014';
    return Array.isArray(v) ? v.join(', ') : String(v);
  }
  function ratioLabel(r) { return r === 'continuous' ? 'Continuous' : '30:2'; }
  function formatTrackMeta(meta) {
    var m = meta || (S && S.ctrl) || { ratio: '30:2', airway: '', vent: '' };
    var parts = ['Ratio: ' + ratioLabel(m.ratio)];
    if (m.airway) parts.push('Airway: ' + m.airway);
    if (m.vent) parts.push('Vent: ' + m.vent);
    return parts.join(' · ');
  }

  /* ---------- state ---------- */
  function blank() {
    return {
      v: 1,
      mode: 'live',
      nextId: 1,
      events: [],
      ctrl: { ratio: '30:2', airway: '', vent: '' },
      trackMeta: {},
      retro: {
        arrestTime: '',
        padsTime: '',
        cycleTime: '',
        rhythm: 'noshock',
        shockGiven: false,
        adrGiven: false,
        note: '',
        endTime: '',
        needsReviewPrompt: false
      },
      pre: { witnessed: '', bystander: '', collapse: '' },
      fallbackOpen: false
    };
  }
  function load() {
    var s = blank();
    try {
      var raw = window.localStorage.getItem(opts.storageKey);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && o.v === 1 && Array.isArray(o.events)) {
          var evs = o.events.filter(function (e) {
            return e && typeof e.type === 'string' && typeof e.ts === 'number' && isFinite(e.ts) &&
                   e.type !== 'airway' && e.type !== 'bvm' && e.type !== 'ratio';
          });
          var maxId = 0;
          evs.forEach(function (e) { if (isFinite(+e.id) && +e.id > maxId) maxId = +e.id; });
          s.events = evs.map(function (e) {
            var id = isFinite(+e.id) && +e.id > 0 ? +e.id : ++maxId;
            return { id: id, type: e.type, val: e.val || '', note: e.note || '', ts: e.ts, at: +e.at || 0, edited: !!e.edited };
          });
          s.nextId = Math.max(+o.nextId || 1, maxId + 1);
          if (o.mode === 'retro' || o.mode === 'live') s.mode = o.mode;
          if (o.ctrl && typeof o.ctrl === 'object') {
            var vClean = (o.ctrl.vent === 'BVM' || o.ctrl.vent === 'Ventilator') ? o.ctrl.vent : '';
            s.ctrl = {
              ratio: o.ctrl.ratio === 'continuous' ? 'continuous' : '30:2',
              airway: o.ctrl.airway || '',
              vent: vClean
            };
          }
          if (o.trackMeta && typeof o.trackMeta === 'object') {
            s.trackMeta = o.trackMeta;
          }
          if (o.retro && typeof o.retro === 'object') {
            s.retro = {
              arrestTime: o.retro.arrestTime || '',
              padsTime: o.retro.padsTime || '',
              cycleTime: o.retro.cycleTime || '',
              rhythm: o.retro.rhythm === 'shock' ? 'shock' : 'noshock',
              shockGiven: !!o.retro.shockGiven,
              adrGiven: !!o.retro.adrGiven,
              note: o.retro.note || '',
              endTime: o.retro.endTime || '',
              needsReviewPrompt: !!o.retro.needsReviewPrompt
            };
          }
          if (o.pre) s.pre = { witnessed: o.pre.witnessed || '', bystander: o.pre.bystander || '', collapse: o.pre.collapse || '' };
          s.fallbackOpen = !!o.fallbackOpen;
        }
      }
    } catch (e) { /* ignore corrupt storage */ }
    return s;
  }
  function save() {
    try { window.localStorage.setItem(opts.storageKey, JSON.stringify(S)); }
    catch (e) {
      if (!storageWarned) { storageWarned = true; toast('Storage unavailable: log will not survive a reload'); }
    }
  }
  function sorted() { return S.events.slice().sort(function (a, b) { return (a.ts - b.ts) || (a.id - b.id); }); }

  function activeTrackKey() {
    var ev = sorted();
    var lastAnalysis = null;
    for (var i = 0; i < ev.length; i++) {
      if (ev[i].type === 'analysis') lastAnalysis = ev[i];
    }
    return lastAnalysis ? ('ev_' + lastAnalysis.id) : 'pre';
  }

  function syncCurrentTrackMeta() {
    if (!S.trackMeta) S.trackMeta = {};
    var k = activeTrackKey();
    S.trackMeta[k] = {
      ratio: S.ctrl.ratio,
      airway: S.ctrl.airway,
      vent: S.ctrl.vent
    };
  }

  /* ---------- derived data ---------- */
  function derive(now) {
    var ev = sorted();
    var I = {
      ev: ev, status: 'idle', statusTs: null, hasPads: false, padsTs: null,
      analysisCount: 0, analysedSinceRearrest: false, shockCount: 0, adrenalineCount: 0,
      firstAdrenaline: null, lastAdrenalineTs: null, numbering: {},
      pendingShock: false, ratio: S.ctrl.ratio || '30:2',
      airway: S.ctrl.airway || '', vent: S.ctrl.vent || '',
      firstCpr: null, firstShock: null, roscTimes: [], rearrestTimes: [],
      cprMs: 0, cycles: 0, clockStart: null, clockEnd: now, elapsed: 0, lastReset: null,
      cycleRunning: false, cycleElapsed: 0
    };
    var inCpr = false, seg = 0;
    function closeSeg(ts) { if (inCpr) { I.cprMs += Math.max(0, ts - seg); inCpr = false; } }
    ev.forEach(function (e) {
      if (CLINICAL[e.type] && I.clockStart === null) I.clockStart = e.ts;
      switch (e.type) {
        case 'cpr_start':
        case 'rearrest':
          if (e.type === 'cpr_start' && !I.firstCpr) I.firstCpr = e;
          if (e.type === 'rearrest') { I.rearrestTimes.push(e.ts); I.pendingShock = false; I.analysedSinceRearrest = false; }
          if (!inCpr) { inCpr = true; seg = e.ts; }
          I.status = 'cpr'; I.statusTs = e.ts; I.lastReset = e; I.cycles++;
          break;
        case 'pads':
          if (!I.hasPads) { I.hasPads = true; I.padsTs = e.ts; }
          break;
        case 'analysis':
          I.analysisCount++; I.analysedSinceRearrest = true; I.lastReset = e;
          I.pendingShock = (e.val === 'shock');
          if (I.status === 'cpr') I.cycles++;
          break;
        case 'shock':
          I.shockCount++; I.numbering[e.id] = I.shockCount;
          if (!I.firstShock) I.firstShock = e;
          I.lastReset = e; I.pendingShock = false;
          break;
        case 'adrenaline':
          I.adrenalineCount++; I.numbering[e.id] = I.adrenalineCount;
          if (!I.firstAdrenaline) I.firstAdrenaline = e;
          I.lastAdrenalineTs = e.ts;
          break;
        case 'rosc':
          closeSeg(e.ts); I.status = 'rosc'; I.statusTs = e.ts; I.roscTimes.push(e.ts); I.pendingShock = false;
          break;
        case 'cpr_stop':
          closeSeg(e.ts); I.status = 'stopped'; I.statusTs = e.ts;
          break;
      }
    });
    if (inCpr) {
      if (S.mode === 'retro') {
        var retroEnd = I.lastReset ? (I.lastReset.ts + CYCLE_MS) : seg;
        I.cprMs += Math.max(0, retroEnd - seg);
      } else {
        I.cprMs += Math.max(0, now - seg);
      }
    }
    if (I.status === 'rosc' || I.status === 'stopped') I.clockEnd = I.statusTs;
    I.elapsed = I.clockStart === null ? 0 : Math.max(0, I.clockEnd - I.clockStart);
    if (I.lastReset && (I.status === 'cpr' || I.status === 'idle') && S.mode !== 'retro') {
      I.cycleRunning = true;
      I.cycleElapsed = Math.max(0, now - I.lastReset.ts);
    }
    return I;
  }

  function suggest(I) {
    if (I.status === 'rosc') return 'stop';
    if (I.status === 'stopped') return null;
    if (I.status === 'idle') return 'start';
    if (!I.hasPads) return 'pads';
    if (I.pendingShock) return 'shock';
    if (!I.analysedSinceRearrest || (I.cycleRunning && I.cycleElapsed >= SOON_MS)) return 'analysis';
    return null;
  }

  function shockJoulesFor(n) {
    if (n <= 1) return '200J';
    if (n === 2) return '300J';
    return '360J';
  }
  function labelFor(e, num) {
    switch (e.type) {
      case 'cpr_start': return 'CPR started';
      case 'pads': return 'AED / pads attached';
      case 'analysis': return 'Rhythm analysed: ' + (e.val === 'shock' ? 'Shock advised' : 'No shock advised');
      case 'shock': {
        var sn = num[e.id] || 1;
        var j = e.val || shockJoulesFor(sn);
        return 'Shock delivered #' + sn + ' (' + j + ')';
      }
      case 'adrenaline': return 'Adrenaline 1:10000 1mg IV #' + (num[e.id] || '?');
      case 'rosc': return 'ROSC';
      case 'rearrest': return 'Re-arrest';
      case 'cpr_stop': return 'CPR stopped / handover';
      case 'vitals': return 'Post-ROSC vitals';
      default: return e.type;
    }
  }

  /* ---------- report ---------- */
  function summaryFrom(I) {
    var cprTs = I.firstCpr ? I.firstCpr.ts : null;
    var ttf = (cprTs !== null && I.firstShock) ? Math.max(0, I.firstShock.ts - cprTs) : null;
    return {
      cprStart: cprTs !== null ? hhmm(cprTs) : null,
      padsAttached: I.padsTs !== null ? hhmm(I.padsTs) : null,
      firstShock: I.firstShock ? hhmm(I.firstShock.ts) : null,
      timeToFirstShock: ttf !== null ? fmtDur(ttf) : null,
      timeToFirstShockSeconds: ttf !== null ? Math.round(ttf / 1000) : null,
      totalShocks: I.shockCount,
      totalAdrenaline: I.adrenalineCount,
      firstAdrenaline: I.firstAdrenaline ? hhmm(I.firstAdrenaline.ts) : null,
      roscTimes: I.roscTimes.map(hhmm),
      rearrestTimes: I.rearrestTimes.map(hhmm),
      totalCprDuration: fmtDur(I.cprMs),
      totalCprSeconds: Math.round(I.cprMs / 1000),
      cycles: I.cycles,
      activeRatio: ratioLabel(I.ratio),
      airway: I.airway || 'None',
      ventilation: I.vent || 'Not set',
      status: I.status
    };
  }

  function buildTracks(evList, numbering) {
    var tracks = [];
    var current = null;
    var analysisNum = 0;
    var metaMap = (S && S.trackMeta) ? S.trackMeta : {};

    evList.forEach(function (e, i) {
      var itemObj = {
        n: i + 1,
        id: e.id,
        time: hhmm(e.ts),
        timestamp: e.ts,
        type: e.type,
        event: labelFor(e, numbering),
        note: e.note || '',
        edited: !!e.edited
      };

      if (e.type === 'analysis') {
        analysisNum++;
        var tKey = 'ev_' + e.id;
        var m = metaMap[tKey] || S.ctrl;
        current = {
          trackNo: analysisNum,
          title: '2-Min Cycle #' + analysisNum,
          metaText: formatTrackMeta(m),
          mainEvent: itemObj,
          items: []
        };
        tracks.push(current);
      } else {
        if (!current) {
          var preM = metaMap['pre'] || S.ctrl;
          current = {
            trackNo: 0,
            title: 'Initial CPR / Pre-Analysis',
            metaText: formatTrackMeta(preM),
            mainEvent: null,
            items: []
          };
          tracks.push(current);
        }
        current.items.push(itemObj);
      }
    });
    return tracks;
  }

  function getReport() {
    if (!S) return null;
    var now = Date.now(), I = derive(now);
    var flatEvents = I.ev.map(function (e, i) {
      return {
        n: i + 1, id: e.id, time: hhmm(e.ts), timestamp: e.ts, type: e.type,
        event: labelFor(e, I.numbering), note: e.note || '', edited: !!e.edited
      };
    });
    var rep = {
      generatedAt: new Date(now).toISOString(),
      date: ymd(I.ev.length ? I.ev[0].ts : now),
      generatedTime: hhmm(now),
      summary: summaryFrom(I),
      events: flatEvents,
      tracks: buildTracks(I.ev, I.numbering)
    };
    rep.text = reportText(rep);
    return rep;
  }

  function reportText(r) {
    var L = [];
    L.push('BLS CARDIAC ARREST EVENT LOG');
    L.push('Date: ' + r.date + '   Generated: ' + r.generatedTime);
    L.push('');
    L.push('SUMMARY');
    SUMMARY_FIELDS.forEach(function (f) { L.push(f[1] + ': ' + fmtSum(r.summary[f[0]])); });
    L.push('');
    L.push('2-MINUTE RHYTHM ANALYSIS LOG');
    if (!r.tracks || !r.tracks.length) L.push('(no events)');
    (r.tracks || []).forEach(function (tr) {
      var metaSuffix = tr.metaText ? ' [' + tr.metaText + ']' : '';
      if (tr.mainEvent) {
        var m = tr.mainEvent;
        L.push('[' + tr.title + '] ' + m.time + ' | ' + m.event + metaSuffix + (m.note ? ' | ' + m.note : '') + (m.edited ? ' [time edited]' : ''));
      } else {
        L.push('[' + tr.title + ']' + metaSuffix);
      }
      tr.items.forEach(function (e) {
        L.push('   -> ' + e.time + ' | ' + e.event + (e.note ? ' | ' + e.note : '') + (e.edited ? ' [time edited]' : ''));
      });
    });
    return L.join('\n');
  }

  function fireChange() {
    if (!root) return;
    var rep = getReport();
    try { if (typeof opts.onChange === 'function') opts.onChange(rep); }
    catch (e) { if (window.console) console.error('[ArrestMode] onChange error', e); }
    try { root.dispatchEvent(new CustomEvent('arrestmode:change', { bubbles: true, detail: rep })); } catch (e2) { /* old browser */ }
  }

  /* ---------- mutations ---------- */
  function commit() { save(); render(); fireChange(); }
  function addEvent(type, val, note, ts) {
    var now = Date.now();
    var e = { id: S.nextId++, type: type, val: val || '', note: note || '', ts: ts || now, at: now, edited: false };
    S.events.push(e);
    if (type === 'analysis') {
      if (!S.trackMeta) S.trackMeta = {};
      S.trackMeta['ev_' + e.id] = {
        ratio: S.ctrl.ratio,
        airway: S.ctrl.airway,
        vent: S.ctrl.vent
      };
    } else if (S.events.length === 1) {
      syncCurrentTrackMeta();
    }
    commit();
    return e;
  }
  function removeEvent(id) {
    S.events = S.events.filter(function (e) { return e.id !== id; });
    if (S.trackMeta && S.trackMeta['ev_' + id]) delete S.trackMeta['ev_' + id];
    commit();
  }
  function isDuplicate(type, val) {
    var now = Date.now();
    return S.events.some(function (e) { return e.type === type && e.val === (val || '') && e.at && (now - e.at) < opts.duplicateGuardMs; });
  }
  function act(name, val) {
    var I = derive(Date.now());
    var map = { start: 'cpr_start', pads: 'pads', analysis: 'analysis', shock: 'shock', adrenaline: 'adrenaline', rosc: 'rosc', rearrest: 'rearrest', stop: 'cpr_stop' };
    var type = map[name];
    if (!type) return;
    if (name === 'start' && I.status === 'cpr') { toast('CPR already running'); return; }
    if (name === 'rearrest' && I.status === 'cpr') { toast('CPR already running'); return; }
    if (name === 'rosc' && I.status === 'rosc') { toast('ROSC already logged'); return; }
    if (isDuplicate(type, val)) { toast('Duplicate tap ignored (use Undo to correct)'); return; }
    if (name === 'rearrest') S.fallbackOpen = false;
    if (name === 'shock' && !val) val = shockJoulesFor(I.shockCount + 1);
    addEvent(type, val || '');
    if (name === 'rosc') handleROSC();
  }
  function setMode(m) {
    S.mode = (m === 'retro') ? 'retro' : 'live';
    if (S.mode === 'retro' && !S.retro.arrestTime) {
      var I = derive(Date.now());
      if (I.firstCpr) {
        S.retro.arrestTime = hhmm(I.firstCpr.ts);
        if (!S.retro.cycleTime) S.retro.cycleTime = addMinutesHHMM(S.retro.arrestTime, 2);
      }
    }
    commit();
  }
  function setRatio(r) {
    S.ctrl.ratio = r === 'continuous' ? 'continuous' : '30:2';
    syncCurrentTrackMeta();
    commit();
  }
  function setAirwayCtrl(val) {
    S.ctrl.airway = (S.ctrl.airway === val) ? '' : val;
    syncCurrentTrackMeta();
    commit();
  }
  function setVentCtrl(val) {
    S.ctrl.vent = (S.ctrl.vent === val) ? '' : val;
    syncCurrentTrackMeta();
    commit();
  }
  function logRetroCycle() {
    var r = S.retro;
    var pCycle = parseHHMM(r.cycleTime);
    if (!pCycle) {
      toast('Please select the Cycle Time (HH:MM) first');
      return;
    }

    var I = derive(Date.now());
    var baseTs = I.ev.length ? I.ev[0].ts : Date.now();

    // Auto-log Arrest / CPR Start if Arrest Time is entered and not yet logged
    var pArr = parseHHMM(r.arrestTime);
    if (pArr && !I.firstCpr) {
      var arrTs = applyHHMM(baseTs, pArr.h, pArr.m);
      S.events.push({ id: S.nextId++, type: 'cpr_start', val: '', note: '', ts: arrTs, at: Date.now(), edited: false });
      baseTs = arrTs;
      if (!S.trackMeta) S.trackMeta = {};
      S.trackMeta['pre'] = { ratio: S.ctrl.ratio, airway: S.ctrl.airway, vent: S.ctrl.vent };
    }

    // Auto-log AED / Pads Attached if entered and not yet logged
    var pPads = parseHHMM(r.padsTime);
    if (pPads && !I.hasPads) {
      var padsTs = applyHHMM(baseTs, pPads.h, pPads.m);
      S.events.push({ id: S.nextId++, type: 'pads', val: '', note: '', ts: padsTs, at: Date.now(), edited: false });
    }

    var cycTs = applyHHMM(baseTs, pCycle.h, pCycle.m);
    var noteStr = (r.note || '').trim();
    var analysisEv = {
      id: S.nextId++,
      type: 'analysis',
      val: r.rhythm === 'shock' ? 'shock' : 'noshock',
      note: noteStr,
      ts: cycTs,
      at: Date.now(),
      edited: false
    };
    S.events.push(analysisEv);

    if (!S.trackMeta) S.trackMeta = {};
    S.trackMeta['ev_' + analysisEv.id] = {
      ratio: S.ctrl.ratio,
      airway: S.ctrl.airway,
      vent: S.ctrl.vent
    };

    if (r.shockGiven) {
      var currentShocks = derive(Date.now()).shockCount;
      S.events.push({
        id: S.nextId++,
        type: 'shock',
        val: shockJoulesFor(currentShocks + 1),
        note: '',
        ts: cycTs,
        at: Date.now(),
        edited: false
      });
    }

    if (r.adrGiven) {
      S.events.push({
        id: S.nextId++,
        type: 'adrenaline',
        val: '',
        note: '',
        ts: cycTs,
        at: Date.now(),
        edited: false
      });
    }

    // Automatically advance cycle time by +2 mins and prompt for any update in Ratio / Airway / Ventilation
    var nextCycTime = addMinutesHHMM(pCycle.str, 2);
    r.cycleTime = nextCycTime;
    r.endTime = nextCycTime;
    r.shockGiven = false;
    r.adrGiven = false;
    r.note = '';
    r.needsReviewPrompt = true;

    commit();
    var cycNo = derive(Date.now()).analysisCount;
    toast('Cycle #' + cycNo + ' logged · Next cycle set to ' + nextCycTime + ' (+2 min)');
  }

  function logRetroOutcome(actionName) {
    var r = S.retro;
    var tStr = (r.endTime || '').trim() || (r.cycleTime || '').trim();
    var p = parseHHMM(tStr);
    if (!p) {
      toast('Please select Outcome Time (HH:MM) first');
      return;
    }
    var I = derive(Date.now());
    var baseTs = I.ev.length ? I.ev[0].ts : Date.now();
    var evTs = applyHHMM(baseTs, p.h, p.m);
    var map = { rosc: 'rosc', rearrest: 'rearrest', stop: 'cpr_stop' };
    var type = map[actionName];
    if (!type) return;

    S.events.push({
      id: S.nextId++,
      type: type,
      val: '',
      note: '',
      ts: evTs,
      at: Date.now(),
      edited: false
    });
    r.needsReviewPrompt = false;
    commit();
    if (actionName === 'rosc') {
      handleROSC();
    } else {
      toast((actionName === 'rearrest' ? 'Re-arrest' : 'CPR stopped') + ' logged at ' + p.str);
    }
  }

  function undo() {
    var last = null;
    S.events.forEach(function (e) { if (!last || e.id > last.id) last = e; });
    if (!last) { toast('Nothing to undo'); return; }
    var lbl = labelFor(last, derive(Date.now()).numbering);
    removeEvent(last.id);
    toast('Undid: ' + lbl);
  }
  function resetAll(force) {
    function doReset() {
      S = blank();
      try { window.localStorage.removeItem(opts.storageKey); } catch (e) { /* ignore */ }
      Array.prototype.forEach.call(root.querySelectorAll('[data-vit]'), function (i) { i.value = ''; });
      render(); fireChange(); toast('Log reset');
    }
    if (force === true) { doReset(); return; }
    modal('Reset arrest log?', [el('p', { text: 'This permanently erases all events and notes stored on this device. It cannot be undone.' })], [
      { label: 'Cancel', focus: true },
      { label: 'Yes, reset everything', cls: 'am-c-danger', fn: doReset }
    ]);
  }

  /* ---------- ROSC hook ---------- */
  function handleROSC() {
    var rep = getReport(), handled = false;
    try { root.dispatchEvent(new CustomEvent('arrestmode:rosc', { bubbles: true, detail: rep })); } catch (e) { /* ignore */ }
    if (typeof opts.onROSC === 'function') {
      try { handled = opts.onROSC(rep) !== false; }
      catch (err) { handled = false; if (window.console) console.error('[ArrestMode] onROSC error', err); }
    }
    if (!handled && opts.roscTarget) {
      var t = null;
      try { t = typeof opts.roscTarget === 'string' ? document.querySelector(opts.roscTarget) : opts.roscTarget; } catch (e2) { t = null; }
      if (t && !root.contains(t)) {
        try { t.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e3) { t.scrollIntoView(); }
        var f = /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(t.tagName) ? t : t.querySelector('input,select,textarea,button,[tabindex]');
        if (f && f.focus) { try { f.focus({ preventScroll: true }); } catch (e4) { f.focus(); } }
        handled = true;
      }
    }
    S.fallbackOpen = !handled;
    save(); render();
    if (!handled) { try { refs.fallback.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e5) { /* ignore */ } }
  }

  /* ---------- UI: rendering ---------- */
  function updateLive(I, now) {
    setText(refs.now, 'Clock ' + hhmm(now));
    var st = STATUS[I.status];
    setText(refs.status, st[0]);
    if (refs.status.className !== st[1]) refs.status.className = st[1];

    var due = false, soon = false;
    if (I.cycleRunning) {
      var rem = CYCLE_MS - I.cycleElapsed;
      if (rem > 0) {
        soon = rem <= 10000;
        setText(refs.cycle, fmtDur(Math.ceil(rem / 1000) * 1000));
        setText(refs.cycleSub, soon ? 'Prepare to re-analyse' : 'Resets on analysis / shock / start');
      } else {
        due = true;
        setText(refs.cycle, '00:00');
        setText(refs.cycleSub, 'OVERDUE +' + fmtDur(-rem));
      }
    } else {
      setText(refs.cycle, '02:00');
      setText(refs.cycleSub, S.mode === 'retro' ? 'Retrospective mode active'
        : (I.status === 'idle' ? 'Starts with CPR / analysis / shock'
        : 'Paused (' + (I.status === 'rosc' ? 'ROSC' : 'CPR stopped') + ')'));
    }
    if (refs.timerTile) {
      refs.timerTile.classList.toggle('am-due', due);
      refs.timerTile.classList.toggle('am-soon', soon);
    }
    if (refs.banner) refs.banner.hidden = !due;

    setText(refs.shocks, String(I.shockCount));
    setText(refs.cycles, String(I.cycles));
    setText(refs.ratioTxt, ratioLabel(I.ratio));
    setText(refs.cprTime, fmtDur(I.cprMs));
    var nextSn = I.shockCount + 1;
    var nextJ = shockJoulesFor(nextSn);
    setText(refs.shockNext, '(next #' + nextSn + ' · ' + nextJ + ')');
    if (refs.shockAdvNext) setText(refs.shockAdvNext, nextJ);
    if (refs.adrNext) {
      var adrBtn = refs.adrNext.closest('button');
      var adrCard = refs.adrNext.closest('.am-card');
      var adrSoon = false, adrDue = false;
      var adrSub = '(next #' + (I.adrenalineCount + 1);
      if (I.lastAdrenalineTs !== null && (I.status === 'cpr' || I.status === 'idle') && S.mode !== 'retro') {
        var adrElapsed = Math.max(0, now - I.lastAdrenalineTs);
        adrSub += ' · ' + fmtDur(adrElapsed);
        if (adrElapsed >= 300000) {
          adrDue = true;
          adrSub += ' · DUE NOW';
        } else if (adrElapsed >= 180000) {
          adrSoon = true;
          adrSub += ' · 3–5m window';
        }
      }
      adrSub += ')';
      setText(refs.adrNext, adrSub);
      if (adrBtn) {
        adrBtn.classList.toggle('am-adr-soon', adrSoon);
        adrBtn.classList.toggle('am-adr-due', adrDue);
      }
      if (adrCard && adrDue) {
        adrCard.classList.add('am-suggest');
      }
    }

    var sug = suggest(I);
    groups.forEach(function (g) { g.classList.toggle('am-suggest', g.getAttribute('data-group') === sug); });

    var sm = summaryFrom(I);
    SUMMARY_FIELDS.forEach(function (f) { setText(refs.sumCells[f[0]], fmtSum(sm[f[0]])); });
  }

  function updateStatic(I) {
    var last = null;
    S.events.forEach(function (e) { if (!last || e.id > last.id) last = e; });
    refs.undo.disabled = !last;
    var u = last ? labelFor(last, I.numbering) : '';
    setText(refs.undo, last ? '\u21B6 Undo: ' + (u.length > 24 ? u.slice(0, 23) + '\u2026' : u) : '\u21B6 Undo last');

    var isRetro = S.mode === 'retro';
    if (refs.liveSection) refs.liveSection.hidden = isRetro;
    if (refs.retroSection) refs.retroSection.hidden = !isRetro;

    var hasCpr = Boolean(I.firstCpr);
    var hasPads = Boolean(I.hasPads);
    var bothInitDone = hasCpr && hasPads;
    if (refs.initStrip) {
      refs.initStrip.hidden = !bothInitDone;
      if (bothInitDone) {
        setText(refs.initCprPill, '\u2713 CPR ' + hhmm(I.firstCpr.ts));
        setText(refs.initPadsPill, '\u2713 Pads ' + hhmm(I.padsTs));
      }
    }
    if (refs.startCard) refs.startCard.hidden = bothInitDone;
    if (refs.padsCard) refs.padsCard.hidden = bothInitDone;
    if (refs.startBtn) {
      refs.startBtn.classList.toggle('am-init-done', hasCpr && !bothInitDone);
      refs.startBtn.disabled = hasCpr;
      setText(refs.startBtn, hasCpr ? '\u2713 CPR ' + hhmm(I.firstCpr.ts) : 'Start CPR');
    }
    if (refs.padsBtn) {
      refs.padsBtn.classList.toggle('am-init-done', hasPads && !bothInitDone);
      refs.padsBtn.disabled = hasPads;
      setText(refs.padsBtn, hasPads ? '\u2713 Pads ' + hhmm(I.padsTs) : 'AED / Pads');
    }

    Array.prototype.forEach.call(root.querySelectorAll('[data-am-mode]'), function (b) {
      var on = b.getAttribute('data-am-mode') === S.mode;
      b.classList.toggle('am-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    Array.prototype.forEach.call(root.querySelectorAll('[data-ratio]'), function (b) {
      var on = b.getAttribute('data-ratio') === S.ctrl.ratio;
      b.classList.toggle('am-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-airway-ctrl]'), function (b) {
      var on = b.getAttribute('data-airway-ctrl') === S.ctrl.airway;
      b.classList.toggle('am-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-vent-ctrl]'), function (b) {
      var on = b.getAttribute('data-vent-ctrl') === S.ctrl.vent;
      b.classList.toggle('am-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    // Retrospective UI sync
    var r = S.retro;
    var nextCycNo = I.analysisCount + 1;
    setText(refs.retroCycTitle, '2-Min Cycle #' + nextCycNo + ' Analysis');
    setText(refs.retroAddBtn, '➕ Log Cycle #' + nextCycNo + ' & Advance (+2 min)');
    if (refs.retroPrompt) {
      refs.retroPrompt.hidden = !r.needsReviewPrompt;
      if (r.needsReviewPrompt) {
        setText(refs.retroPrompt, '🔄 Cycle #' + nextCycNo + ' (+2 min auto-added) — Any update in Ratio, Airway, or Ventilation? (Currently: ' + formatTrackMeta(S.ctrl) + ')');
      }
    }
    if (refs.retroArrestTime && document.activeElement !== refs.retroArrestTime) refs.retroArrestTime.value = r.arrestTime || '';
    if (refs.retroPadsTime && document.activeElement !== refs.retroPadsTime) refs.retroPadsTime.value = r.padsTime || '';
    if (refs.retroCycleTime && document.activeElement !== refs.retroCycleTime) refs.retroCycleTime.value = r.cycleTime || '';
    if (refs.retroEndTime && document.activeElement !== refs.retroEndTime) refs.retroEndTime.value = r.endTime || '';
    if (refs.retroNote && document.activeElement !== refs.retroNote) refs.retroNote.value = r.note || '';

    Array.prototype.forEach.call(root.querySelectorAll('[data-retro-rhythm]'), function (b) {
      var v = b.getAttribute('data-retro-rhythm');
      var on = r.rhythm === v;
      b.className = 'am-retro-chip' + (on ? (v === 'shock' ? ' am-on-warn' : ' am-on-ok') : '');
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-retro-shock]'), function (b) {
      var v = b.getAttribute('data-retro-shock') === 'yes';
      var on = r.shockGiven === v;
      b.className = 'am-retro-chip' + (on ? (v ? ' am-on-warn' : ' am-on') : '');
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-retro-adr]'), function (b) {
      var v = b.getAttribute('data-retro-adr') === 'yes';
      var on = r.adrGiven === v;
      b.className = 'am-retro-chip' + (on ? (v ? ' am-on-warn' : ' am-on') : '');
    });

    refs.fallback.hidden = !S.fallbackOpen;
    refs.empty.hidden = I.ev.length > 0;
  }

  function renderTable(I) {
    var tb = refs.tbody;
    tb.textContent = '';
    var tracks = buildTracks(I.ev, I.numbering);

    function appendEventRow(itemObj, isTrackHeader, trackTitle, trackMetaText) {
      var tr = el('tr', {
        className: (itemObj.edited ? 'am-edited ' : '') + (isTrackHeader ? 'am-track-hdr' : 'am-track-sub')
      });
      tr.setAttribute('data-id', itemObj.id);
      var ti = el('input', {
        type: 'text',
        value: itemObj.time,
        readOnly: true,
        className: 'am-time',
        attrs: { 'data-field': 'time', inputmode: 'none', maxlength: '5', placeholder: 'HH:MM', 'aria-label': 'Time HH:MM' }
      });
      var ni = el('input', {
        type: 'text',
        value: itemObj.note || '',
        attrs: { 'data-field': 'note', maxlength: '300', 'aria-label': 'Note', placeholder: 'Note' }
      });
      var evCell = el('td', null, []);
      if (isTrackHeader) {
        evCell.appendChild(el('span', { className: 'am-track-badge', text: trackTitle }));
      }
      evCell.appendChild(document.createTextNode(itemObj.event));
      if (isTrackHeader && trackMetaText) {
        evCell.appendChild(el('span', { className: 'am-track-meta', text: trackMetaText }));
      }
      if (itemObj.edited) evCell.appendChild(el('span', { className: 'am-tag', text: 'time edited' }));

      var del = el('button', {
        type: 'button',
        className: 'am-btn am-del',
        text: '\u2715',
        attrs: { 'data-cmd': 'del', 'aria-label': 'Delete event' }
      });

      tr.appendChild(el('td', { className: 'am-n', text: isTrackHeader ? '★' : '↳' }));
      tr.appendChild(el('td', null, [ti]));
      tr.appendChild(evCell);
      tr.appendChild(el('td', null, [ni]));
      tr.appendChild(el('td', null, [del]));
      tb.appendChild(tr);
    }

    tracks.forEach(function (tr) {
      if (tr.mainEvent) {
        appendEventRow(tr.mainEvent, true, tr.title, tr.metaText);
      } else {
        var hdr = el('tr', { className: 'am-track-hdr' });
        var td = el('td', { attrs: { colspan: '5' } }, [
          el('span', { className: 'am-track-badge pre', text: 'PRE-ANALYSIS' }),
          document.createTextNode(tr.title),
          tr.metaText ? el('span', { className: 'am-track-meta', text: tr.metaText }) : null
        ]);
        hdr.appendChild(td);
        tb.appendChild(hdr);
      }
      tr.items.forEach(function (subItem) {
        appendEventRow(subItem, false, '', '');
      });
    });
  }
  function render(skipTable) {
    if (!root || !S) return;
    var now = Date.now(), I = derive(now);
    updateLive(I, now);
    updateStatic(I);
    if (!skipTable) renderTable(I);
  }
  function tick() {
    if (!root || !S) return;
    var now = Date.now();
    updateLive(derive(now), now);
  }

  /* ---------- UI: toast / modal / copy ---------- */
  function toast(msg) {
    if (!refs.toast) return;
    refs.toast.textContent = msg;
    refs.toast.classList.add('am-show');
    clearTimeout(toastId);
    toastId = setTimeout(function () { refs.toast.classList.remove('am-show'); }, 2600);
  }
  function closeModal() { if (modalEl && modalEl.parentNode) modalEl.parentNode.removeChild(modalEl); modalEl = null; }
  function modal(title, nodes, buttons) {
    closeModal();
    var back = el('div', { className: 'am-modal-back' });
    var box = el('div', { className: 'am-modal', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': title } });
    box.appendChild(el('h3', { text: title }));
    nodes.forEach(function (n) { box.appendChild(n); });
    var row = el('div', { className: 'am-row' });
    buttons.forEach(function (b) {
      var btn = el('button', { type: 'button', className: 'am-btn ' + (b.cls || 'am-c-grey'), text: b.label });
      btn.addEventListener('click', function () { closeModal(); if (b.fn) b.fn(); });
      row.appendChild(btn);
      if (b.focus) setTimeout(function () { btn.focus(); }, 0);
    });
    box.appendChild(row);
    back.appendChild(box);
    back.addEventListener('click', function (ev) { if (ev.target === back) closeModal(); });
    root.appendChild(back);
    modalEl = back;
  }
  function copyText(t) {
    function legacy() {
      return new Promise(function (res, rej) {
        var ta = el('textarea', { value: t, readOnly: true });
        ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0';
        root.appendChild(ta);
        ta.focus(); ta.select();
        try { ta.setSelectionRange(0, t.length); } catch (e) { /* ignore */ }
        var ok = false;
        try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
        root.removeChild(ta);
        ok ? res() : rej(new Error('copy failed'));
      });
    }
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t).catch(legacy);
    return legacy();
  }
  function copyReport() {
    var t = getReport().text;
    copyText(t).then(function () { toast('Summary + table copied'); }, function () {
      var ta = el('textarea', { value: t, readOnly: true, className: 'am-copybox' });
      modal('Copy manually', [el('p', { text: 'Automatic copy was blocked. Select all and copy:' }), ta], [{ label: 'Close', focus: false }]);
      setTimeout(function () { ta.focus(); ta.select(); }, 50);
    });
  }

  /* ---------- UI: events ---------- */
  function onClick(ev) {
    var timeInp = ev.target && ev.target.closest ? ev.target.closest('[data-field="time"], [data-retro-time]') : null;
    if (timeInp && root.contains(timeInp) && typeof window._gfsOpenTimeWheel === 'function') {
      if (!timeInp.id) timeInp.id = 'am_time_' + Math.random().toString(36).slice(2, 8);
      window._gfsOpenTimeWheel(timeInp.id, function (newVal) {
        timeInp.value = newVal;
        if (timeInp.hasAttribute('data-retro-time')) {
          var rk = timeInp.getAttribute('data-retro-time');
          S.retro[rk] = newVal;
          if (rk === 'arrestTime' && newVal && !S.retro.cycleTime) {
            S.retro.cycleTime = addMinutesHHMM(newVal, 2);
          }
          if (rk === 'cycleTime' && newVal) {
            S.retro.endTime = newVal;
          }
          save(); render(true);
        } else {
          handleChange({ target: timeInp });
        }
      });
      return;
    }

    var t = ev.target.closest ? ev.target.closest('[data-am-mode],[data-act],[data-ratio],[data-airway-ctrl],[data-vent-ctrl],[data-retro-rhythm],[data-retro-shock],[data-retro-adr],[data-retro-cmd],[data-cmd]') : null;
    if (!t || !root.contains(t) || (modalEl && modalEl.contains(t))) return;

    if (t.hasAttribute('data-am-mode')) { setMode(t.getAttribute('data-am-mode')); return; }
    if (t.hasAttribute('data-act')) { act(t.getAttribute('data-act'), t.getAttribute('data-val')); return; }
    if (t.hasAttribute('data-ratio')) { setRatio(t.getAttribute('data-ratio')); return; }
    if (t.hasAttribute('data-airway-ctrl')) { setAirwayCtrl(t.getAttribute('data-airway-ctrl')); return; }
    if (t.hasAttribute('data-vent-ctrl')) { setVentCtrl(t.getAttribute('data-vent-ctrl')); return; }

    if (t.hasAttribute('data-retro-rhythm')) {
      S.retro.rhythm = t.getAttribute('data-retro-rhythm');
      if (S.retro.rhythm === 'noshock') S.retro.shockGiven = false;
      save(); render(true);
      return;
    }
    if (t.hasAttribute('data-retro-shock')) {
      S.retro.shockGiven = t.getAttribute('data-retro-shock') === 'yes';
      if (S.retro.shockGiven) S.retro.rhythm = 'shock';
      save(); render(true);
      return;
    }
    if (t.hasAttribute('data-retro-adr')) {
      S.retro.adrGiven = t.getAttribute('data-retro-adr') === 'yes';
      save(); render(true);
      return;
    }
    if (t.hasAttribute('data-retro-cmd')) {
      var rcmd = t.getAttribute('data-retro-cmd');
      if (rcmd === 'pads-same') {
        if (!S.retro.arrestTime) { toast('Set Arrest Time first'); return; }
        S.retro.padsTime = S.retro.arrestTime;
        save(); render(true);
      } else if (rcmd === 'cyc-plus2') {
        var base = S.retro.cycleTime || S.retro.arrestTime;
        if (!base) { toast('Set Arrest Time first'); return; }
        S.retro.cycleTime = addMinutesHHMM(base, 2);
        S.retro.endTime = S.retro.cycleTime;
        save(); render(true);
      } else if (rcmd === 'add-cycle') {
        logRetroCycle();
      } else if (rcmd === 'rosc' || rcmd === 'rearrest' || rcmd === 'stop') {
        logRetroOutcome(rcmd);
      }
      return;
    }

    switch (t.getAttribute('data-cmd')) {
      case 'undo': undo(); break;
      case 'reset': resetAll(); break;
      case 'copy': copyReport(); break;
      case 'closeFallback': S.fallbackOpen = false; save(); render(true); break;
      case 'saveVitals': saveVitals(); break;
      case 'del': {
        var tr = t.closest('tr'), id = tr ? +tr.getAttribute('data-id') : 0;
        var e = S.events.filter(function (x) { return x.id === id; })[0];
        if (!e) break;
        var lbl = hhmm(e.ts) + ' ' + labelFor(e, derive(Date.now()).numbering);
        modal('Delete this event?', [el('p', { text: lbl })], [
          { label: 'Cancel', focus: true },
          { label: 'Delete', cls: 'am-c-danger', fn: function () { removeEvent(id); } }
        ]);
        break;
      }
    }
  }
  function handleChange(ev) {
    var t = ev.target;
    if (t === refs.retroNote) {
      S.retro.note = t.value.trim();
      save();
      return;
    }
    var field = t.getAttribute && t.getAttribute('data-field');
    if (!field) return;
    var tr = t.closest('tr'), id = tr ? +tr.getAttribute('data-id') : 0;
    var e = S.events.filter(function (x) { return x.id === id; })[0];
    if (!e) return;
    if (field === 'note') { e.note = t.value.trim(); save(); fireChange(); return; }
    if (field === 'time') {
      var p2 = parseHHMM(t.value);
      if (!p2) { toast('Time must be HH:MM (24 h)'); t.value = hhmm(e.ts); return; }
      t.value = p2.str;
      if (p2.str === hhmm(e.ts)) return;
      var before = sorted().map(function (x) { return x.id; }).join(',');
      e.ts = applyHHMM(e.ts, p2.h, p2.m); e.edited = true;
      save();
      var after = sorted().map(function (x) { return x.id; }).join(',');
      render(before === after);
      if (before === after) tr.classList.add('am-edited');
      fireChange();
      toast('Time updated: summary recalculated');
    }
  }
  function saveVitals() {
    var parts = [], inputs = root.querySelectorAll('[data-vit]');
    Array.prototype.forEach.call(inputs, function (i) {
      var v = i.value.trim();
      if (v) parts.push(i.getAttribute('data-vit') + ' ' + v + (i.getAttribute('data-unit') || ''));
    });
    if (!parts.length) { toast('Enter at least one value'); return; }
    Array.prototype.forEach.call(inputs, function (i) { i.value = ''; });
    S.fallbackOpen = false;
    addEvent('vitals', '', parts.join(' \u00B7 '));
    toast('Vitals added to log');
  }

  /* ---------- template ---------- */
  var TEMPLATE = [
    '<div class="am-head am-compact-head">',
    '  <div class="am-head-left">',
    '    <span class="am-chip am-s-idle" data-ref="status">Not started</span>',
    '    <span class="am-now" data-ref="now"></span>',
    '  </div>',
    '  <div class="am-head-btns">',
    '    <button type="button" class="am-btn am-mini am-c-undo" data-cmd="undo" data-ref="undo">\u21B6 Undo</button>',
    '    <button type="button" class="am-btn am-mini am-c-reset" data-cmd="reset">Reset</button>',
    '  </div>',
    '</div>',

    '<!-- Mode Selector: Live Timer vs Retrospective Entry -->',
    '<div class="am-mode-bar am-compact-mode" role="tablist" aria-label="Arrest logging mode">',
    '  <button type="button" class="am-mode-tab am-on" data-am-mode="live" aria-pressed="true">⏱️ Live Timer</button>',
    '  <button type="button" class="am-mode-tab" data-am-mode="retro" aria-pressed="false">📝 Retrospective</button>',
    '</div>',

    '<!-- ================= LIVE TIMER MODE (SINGLE-SCREEN iPAD COCKPIT) ================= -->',
    '<div data-ref="liveSection" class="am-live-cockpit">',
    '  <div class="am-dash-hero am-hero-focus">',
    '    <div class="am-tile am-timer" data-ref="timerTile"><div class="am-tlabel">2-Min Cycle Countdown</div><div class="am-big" data-ref="cycle">02:00</div><div class="am-sub" data-ref="cycleSub">Starts with CPR</div></div>',
    '  </div>',
    '  <div class="am-banner" data-ref="banner" role="alert" hidden>RE-ANALYSE \u00B7 SWAP COMPRESSOR</div>',
    '  <div class="am-stats am-compact-stats">',
    '    <div class="am-stat"><span>Shocks</span><b data-ref="shocks">0</b></div>',
    '    <div class="am-stat"><span>Cycle</span><b data-ref="cycles">0</b></div>',
    '    <div class="am-stat"><span>Ratio</span><b data-ref="ratioTxt">30:2</b></div>',
    '    <div class="am-stat"><span>CPR time</span><b data-ref="cprTime">00:00</b></div>',
    '  </div>',
    '  <div class="am-init-strip" data-ref="initStrip" hidden>',
    '    <span class="am-init-pill am-init-cpr" data-ref="initCprPill"></span>',
    '    <span class="am-init-pill am-init-pads" data-ref="initPadsPill"></span>',
    '  </div>',

    '  <div class="am-cockpit-grid">',
    '    <div class="am-card" data-group="start" data-ref="startCard"><button type="button" class="am-btn am-c-start" data-act="start" data-ref="startBtn">Start CPR</button></div>',
    '    <div class="am-card" data-group="pads" data-ref="padsCard"><button type="button" class="am-btn am-c-pads" data-act="pads" data-ref="padsBtn">AED / Pads</button></div>',
    '    <div class="am-card am-wide" data-group="analysis">',
    '      <div class="am-two"><button type="button" class="am-btn am-c-shockadv" data-act="analysis" data-val="shock">Shock Advised<small data-ref="shockAdvNext">200J</small></button>',
    '      <button type="button" class="am-btn am-c-noshock" data-act="analysis" data-val="noshock">No Shock Advised</button></div>',
    '    </div>',
    '    <div class="am-card" data-group="shock"><button type="button" class="am-btn am-c-shock" data-act="shock">Shock Delivered<small data-ref="shockNext">(next #1 · 200J)</small></button></div>',
    '    <div class="am-card" data-group="adrenaline"><button type="button" class="am-btn am-c-adrenaline" data-act="adrenaline">Adrenaline 1mg<small data-ref="adrNext">(next #1)</small></button></div>',
    '  </div>',

    '  <div class="am-support-strip">',
    '    <div class="am-sup-row">',
    '      <span class="am-sup-lbl">Ratio</span>',
    '      <div class="am-two">',
    '        <button type="button" class="am-btn am-sup-btn am-seg am-on" data-ratio="30:2" aria-pressed="true">30:2</button>',
    '        <button type="button" class="am-btn am-sup-btn am-seg" data-ratio="continuous" aria-pressed="false">Continuous</button>',
    '      </div>',
    '      <span class="am-sup-lbl">Vent</span>',
    '      <div class="am-two">',
    '        <button type="button" class="am-btn am-sup-btn am-c-vent" data-vent-ctrl="BVM" aria-pressed="false">BVM</button>',
    '        <button type="button" class="am-btn am-sup-btn am-c-vent" data-vent-ctrl="Ventilator" aria-pressed="false">Vent</button>',
    '      </div>',
    '    </div>',
    '    <div class="am-sup-row am-sup-airway">',
    '      <span class="am-sup-lbl">Airway</span>',
    '      <div class="am-four">',
    '        <button type="button" class="am-btn am-sup-btn am-c-airway" data-airway-ctrl="OPA" aria-pressed="false">OPA</button>',
    '        <button type="button" class="am-btn am-sup-btn am-c-airway" data-airway-ctrl="NPA" aria-pressed="false">NPA</button>',
    '        <button type="button" class="am-btn am-sup-btn am-c-airway" data-airway-ctrl="i-gel" aria-pressed="false">i-gel</button>',
    '        <button type="button" class="am-btn am-sup-btn am-c-airway" data-airway-ctrl="ET-Tube" aria-pressed="false">ET-Tube</button>',
    '      </div>',
    '    </div>',
    '  </div>',
    '  <div class="am-card am-result-bar" data-group="result">',
    '    <div class="am-three">',
    '      <button type="button" class="am-btn am-c-rosc" data-act="rosc">ROSC</button>',
    '      <button type="button" class="am-btn am-c-rearrest" data-act="rearrest">Re-arrest</button>',
    '      <button type="button" class="am-btn am-c-stop" data-act="stop">CPR Stopped</button>',
    '    </div>',
    '  </div>',
    '</div>',

    '<!-- ================= RETROSPECTIVE MODE ================= -->',
    '<div class="am-retro-box" data-ref="retroSection" hidden>',
    '  <div class="am-retro-sec">',
    '    <div class="am-retro-hdr"><span>1. Initial Arrest &amp; First Cycle Time</span></div>',
    '    <div class="am-retro-time-grid">',
    '      <label>Arrest / CPR Start (HH:MM)',
    '        <div class="am-retro-time-row">',
    '          <input type="text" readonly inputmode="none" placeholder="HH:MM" data-retro-time="arrestTime" data-ref="retroArrestTime">',
    '        </div>',
    '      </label>',
    '      <label>AED / Pads Attached (Optional)',
    '        <div class="am-retro-time-row">',
    '          <input type="text" readonly inputmode="none" placeholder="HH:MM" data-retro-time="padsTime" data-ref="retroPadsTime">',
    '          <button type="button" class="am-retro-qbtn" data-retro-cmd="pads-same">Same</button>',
    '        </div>',
    '      </label>',
    '    </div>',
    '  </div>',

    '  <div class="am-retro-sec">',
    '    <div class="am-retro-hdr"><span data-ref="retroCycTitle">2-Min Cycle #1 Analysis</span></div>',
    '    <div class="am-retro-prompt" data-ref="retroPrompt" hidden></div>',

    '    <div style="margin-bottom:9px;">',
    '      <label>Cycle Analysis Time (HH:MM — auto +2 min each cycle)',
    '        <div class="am-retro-time-row">',
    '          <input type="text" readonly inputmode="none" placeholder="HH:MM" data-retro-time="cycleTime" data-ref="retroCycleTime">',
    '          <button type="button" class="am-retro-qbtn" data-retro-cmd="cyc-plus2">+2 min</button>',
    '        </div>',
    '      </label>',
    '    </div>',

    '    <div style="margin-bottom:9px;">',
    '      <span style="font-size:0.82rem;color:var(--am-mute);font-weight:700;">Compression Ratio</span>',
    '      <div class="am-retro-opt-grid">',
    '        <button type="button" class="am-retro-chip am-on" data-ratio="30:2">30:2</button>',
    '        <button type="button" class="am-retro-chip" data-ratio="continuous">Continuous</button>',
    '      </div>',
    '    </div>',

    '    <div style="margin-bottom:9px;">',
    '      <span style="font-size:0.82rem;color:var(--am-mute);font-weight:700;">Airway Adjunct (Tap again to clear)</span>',
    '      <div class="am-retro-opt-grid">',
    '        <button type="button" class="am-retro-chip" data-airway-ctrl="OPA">OPA</button>',
    '        <button type="button" class="am-retro-chip" data-airway-ctrl="NPA">NPA</button>',
    '        <button type="button" class="am-retro-chip" data-airway-ctrl="i-gel">i-gel</button>',
    '        <button type="button" class="am-retro-chip" data-airway-ctrl="ET-Tube">ET-Tube</button>',
    '      </div>',
    '    </div>',

    '    <div style="margin-bottom:9px;">',
    '      <span style="font-size:0.82rem;color:var(--am-mute);font-weight:700;">Ventilation</span>',
    '      <div class="am-retro-opt-grid">',
    '        <button type="button" class="am-retro-chip" data-vent-ctrl="BVM">BVM</button>',
    '        <button type="button" class="am-retro-chip" data-vent-ctrl="Ventilator">Ventilator</button>',
    '      </div>',
    '    </div>',

    '    <div style="margin-bottom:9px;">',
    '      <span style="font-size:0.82rem;color:var(--am-mute);font-weight:700;">Rhythm Analysis Result</span>',
    '      <div class="am-retro-opt-grid">',
    '        <button type="button" class="am-retro-chip" data-retro-rhythm="shock">Shock advised</button>',
    '        <button type="button" class="am-retro-chip am-on-ok" data-retro-rhythm="noshock">No shock advised</button>',
    '      </div>',
    '    </div>',

    '    <div class="am-two" style="margin-bottom:9px;">',
    '      <div>',
    '        <span style="font-size:0.82rem;color:var(--am-mute);font-weight:700;">Shock Delivered?</span>',
    '        <div class="am-retro-opt-grid">',
    '          <button type="button" class="am-retro-chip am-on" data-retro-shock="no">No</button>',
    '          <button type="button" class="am-retro-chip" data-retro-shock="yes">Yes</button>',
    '        </div>',
    '      </div>',
    '      <div>',
    '        <span style="font-size:0.82rem;color:var(--am-mute);font-weight:700;">Adrenaline 1mg IV?</span>',
    '        <div class="am-retro-opt-grid">',
    '          <button type="button" class="am-retro-chip am-on" data-retro-adr="no">No</button>',
    '          <button type="button" class="am-retro-chip" data-retro-adr="yes">Yes</button>',
    '        </div>',
    '      </div>',
    '    </div>',

    '    <label style="margin-bottom:8px;">Cycle Note (optional)<input type="text" placeholder="e.g. Compressor swapped, ETCO2..." data-ref="retroNote" autocomplete="off"></label>',

    '    <button type="button" class="am-btn am-retro-add-btn" data-retro-cmd="add-cycle" data-ref="retroAddBtn">➕ Log Cycle #1 &amp; Advance (+2 min)</button>',
    '  </div>',

    '  <div class="am-retro-sec" style="margin-bottom:0;">',
    '    <div class="am-retro-hdr"><span>3. Outcome / End of Arrest</span></div>',
    '    <label style="margin-bottom:8px;">Outcome Time (HH:MM)',
    '      <div class="am-retro-time-row">',
    '        <input type="text" readonly inputmode="none" placeholder="HH:MM" data-retro-time="endTime" data-ref="retroEndTime">',
    '      </div>',
    '    </label>',
    '    <div class="am-three">',
    '      <button type="button" class="am-btn am-mini am-c-rosc" data-retro-cmd="rosc">ROSC</button>',
    '      <button type="button" class="am-btn am-mini am-c-rearrest" data-retro-cmd="rearrest">Re-arrest</button>',
    '      <button type="button" class="am-btn am-mini am-c-stop" data-retro-cmd="stop">CPR Stopped</button>',
    '    </div>',
    '  </div>',
    '</div>',

    '<section class="am-panel am-fallback" data-ref="fallback" hidden>',
    '  <h3>Post-ROSC vital signs</h3>',
    '  <p class="am-hint">Record post-ROSC vital signs below or in Part 2 (Vital Signs).</p>',
    '  <div class="am-fields">',
    '    <label>HR (bpm)<input type="text" inputmode="numeric" data-vit="HR" data-unit=" bpm" autocomplete="off"></label>',
    '    <label>RR (/min)<input type="text" inputmode="numeric" data-vit="RR" data-unit="/min" autocomplete="off"></label>',
    '    <label>SpO\u2082 (%)<input type="text" inputmode="numeric" data-vit="SpO\u2082" data-unit="%" autocomplete="off"></label>',
    '    <label>BP (sys/dia)<input type="text" data-vit="BP" data-unit=" mmHg" autocomplete="off"></label>',
    '    <label>GCS / AVPU<input type="text" data-vit="GCS/AVPU" data-unit="" autocomplete="off"></label>',
    '    <label>Glucose (mmol/L)<input type="text" inputmode="decimal" data-vit="BGL" data-unit=" mmol/L" autocomplete="off"></label>',
    '  </div>',
    '  <div class="am-row"><button type="button" class="am-btn am-c-ok" data-cmd="saveVitals">Save vitals to log</button>',
    '  <button type="button" class="am-btn am-c-grey" data-cmd="closeFallback">Close</button></div>',
    '</section>',
    '<details class="am-panel am-log-drawer"><summary>📋 Summary &amp; 2-Min Cycle Log (tap to expand / edit)</summary>',
    '  <div style="margin-top:8px;">',
    '    <dl class="am-sum" data-ref="summary" style="margin-bottom:10px;"></dl>',
    '    <div class="am-tablewrap"><table class="am-table"><thead><tr><th>#</th><th>Time</th><th>Rhythm / Event &amp; Support</th><th>Note</th><th></th></tr></thead><tbody data-ref="tbody"></tbody></table></div>',
    '    <p class="am-empty" data-ref="empty">No events yet.</p>',
    '  </div>',
    '</details>',
    '<div class="am-toast" data-ref="toast" role="status" aria-live="polite"></div>'
  ].join('\n');

  /* ---------- lifecycle ---------- */
  function on(target, type, fn) { target.addEventListener(type, fn); listeners.push([target, type, fn]); }

  function init(rootEl, o) {
    if (root) destroy();
    extend(opts, window.ArrestModeConfig || {});
    extend(opts, o || {});
    root = rootEl || document.querySelector('.arrest-mode-root');
    if (!root) return null;
    root.innerHTML = TEMPLATE;
    refs = { sumCells: {} };
    Array.prototype.forEach.call(root.querySelectorAll('[data-ref]'), function (n) { refs[n.getAttribute('data-ref')] = n; });
    groups = Array.prototype.slice.call(root.querySelectorAll('[data-group]'));
    SUMMARY_FIELDS.forEach(function (f) {
      var dd = el('dd', { text: '\u2014' });
      refs.summary.appendChild(el('dt', { text: f[1] }));
      refs.summary.appendChild(dd);
      refs.sumCells[f[0]] = dd;
    });
    S = load();
    on(root, 'click', onClick);
    on(root, 'change', handleChange);
    on(document, 'visibilitychange', tick);
    on(window, 'pageshow', tick);
    on(window, 'focus', tick);
    on(document, 'resume', tick);
    on(document, 'keydown', function (e) { if (e.key === 'Escape') closeModal(); });
    on(window, 'storage', function (e) {
      if (e.key === opts.storageKey) { S = load(); render(); }
    });
    render();
    tickId = setInterval(tick, 250);
    return API;
  }
  function destroy() {
    clearInterval(tickId); tickId = null;
    listeners.forEach(function (l) { l[0].removeEventListener(l[1], l[2]); });
    listeners = [];
    closeModal();
    if (root) root.innerHTML = '';
    root = null; S = null; refs = {}; groups = [];
  }

  var API = {
    init: init,
    destroy: destroy,
    configure: function (o) { extend(opts, o || {}); },
    getReport: getReport,
    getReportText: function () { var r = getReport(); return r ? r.text : ''; },
    copy: function () { if (S) copyReport(); },
    undo: function () { if (S) undo(); },
    reset: function (force) { if (S) resetAll(force === true); }
  };
  window.ArrestMode = API;

  if (!(window.ArrestModeConfig && window.ArrestModeConfig.autoInit === false)) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { if (!root) init(); });
    else init();
  }
})();
