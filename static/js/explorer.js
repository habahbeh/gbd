/* Interactive budget dashboard: one selection state, every figure redrawn from it.
   state.year  — chosen on the timeline or the year box (affects everything)
   state.sector / state.chapter — spending side (sector filters ministries; a ministry implies its sector)
   state.rev / state.func / state.gov — revenue item, function, governorate
   state.focus — the last thing clicked: drives the "selected item" trend, facts and table */
(function () {
  'use strict';
  var X = window.GBX, t = X.t, EN = X.EN, F = window.GBDfmt, RTL = GBD.RTL;
  var root = document.getElementById('xp'); if (!root) return;
  var C, S = { year: +root.dataset.year, sector: null, chapter: null, rev: null, func: null, gov: null, focus: null };
  var FADE = 0.28;

  function $(id) { return document.getElementById(id); }
  function money(v) { return v === null || v === undefined ? '—' : F.money(v); }
  function pct(v, d) { return v === null || v === undefined || isNaN(v) ? '—' : F.pct(v, d); }
  function signPct(v) { return v === null || v === undefined || isNaN(v) ? '—' : (RTL ? '\u200E' : '') + (v >= 0 ? '+' : '') + v.toFixed(1) + '%' + (RTL ? '\u200E' : ''); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function sv(key, y) { var s = C.summary[key]; return s ? (s.s[y] === undefined ? null : s.s[y]) : null; }
  function isEst(y) { return C.ytype[y] && C.ytype[y] !== 'actual'; }
  function typeName(y) { return C.typeNames[C.ytype[y]] || ''; }
  function nearest(list, y) { return list.indexOf(y) >= 0 ? y : list.reduce(function (a, b) { return Math.abs(b - y) < Math.abs(a - y) ? b : a; }, list[0]); }
  function sectorOf(k) { return C.sectorItems.filter(function (s) { return s.key === k; })[0]; }
  function chapterOf(k) { return C.chapters.filter(function (c) { return c.key === k; })[0]; }
  function byKey(list, k) { return list.filter(function (x) { return x.key === k; })[0]; }
  function totalExp(y) { return sv('total_exp', y) || C.chapters.reduce(function (a, c) { return a + (c.s[y] || 0); }, 0); }
  function chapSum(y) { return C.chapters.reduce(function (a, c) { return a + (c.s[y] || 0); }, 0); }

  /* the thing the "focus" figures describe */
  function focusItem() {
    var f = S.focus;
    if (f === 'chapter' && S.chapter) { var c = chapterOf(S.chapter); return { kind: 'chapter', label: t('الوزارة / الدائرة', 'Ministry / department'), item: c, color: c.color, base: chapSum, baseName: t('مجموع نفقات الوزارات', 'all ministries') }; }
    if (f === 'sector' && S.sector) { var s = sectorOf(S.sector); return { kind: 'sector', label: t('القطاع', 'Sector'), item: s, color: s.color, base: chapSum, baseName: t('مجموع نفقات القطاعات', 'all sectors') }; }
    if (f === 'rev' && S.rev) { var r = byKey(C.revenue, S.rev); return { kind: 'rev', label: t('بند الإيرادات', 'Revenue item'), item: r, color: r.color, base: function (y) { return sv('total_revenue', y); }, baseName: t('الإيرادات العامة', 'total revenue') }; }
    if (f === 'func' && S.func) { var fn = byKey(C.funcItems, S.func); return { kind: 'func', label: t('الوظيفة', 'Function'), item: fn, color: fn.color, base: function (y) { var l = C.functional[y]; return l ? l.reduce(function (a, b) { return a + b.total; }, 0) : null; }, baseName: t('مجموع النفقات حسب الوظيفة', 'functional total') }; }
    if (f === 'gov' && S.gov) { var g = byKey(C.governorates, S.gov); return { kind: 'gov', label: t('المحافظة', 'Governorate'), item: g, color: g.color, base: function (y) { return C.governorates.reduce(function (a, b) { return a + (b.s[y] || 0); }, 0); }, baseName: t('مجموع المحافظات', 'all governorates') }; }
    return { kind: 'total', label: t('الموازنة العامة', 'General budget'), item: { name: t('النفقات العامة', 'Total spending'), s: C.summary.total_exp.s }, color: '#0f7c7a', base: null };
  }

  /* ---------- selection bar + story ---------- */
  function chip(kind, name, color, icon) {
    return '<span class="xp-chip" style="--c:' + color + '" data-kind="' + kind + '"><i class="bi ' + icon + '"></i><b>' + esc(name) + '</b><button type="button" data-clear="' + kind + '" aria-label="' + t('إزالة', 'Remove') + '"><i class="bi bi-x-lg"></i></button></span>';
  }
  function drawBar() {
    var h = '';
    if (S.sector) { var s = sectorOf(S.sector); h += chip('sector', s.name, s.color, s.icon || 'bi-diagram-3'); }
    if (S.chapter) { var c = chapterOf(S.chapter); h += chip('chapter', c.name, c.color, 'bi-bank'); }
    if (S.rev) { var r = byKey(C.revenue, S.rev); h += chip('rev', r.name, r.color, 'bi-cash-coin'); }
    if (S.func) { var f = byKey(C.funcItems, S.func); h += chip('func', f.name, f.color, f.icon || 'bi-grid-3x3-gap'); }
    if (S.gov) { var g = byKey(C.governorates, S.gov); h += chip('gov', g.name, g.color, 'bi-geo-alt'); }
    $('xpChips').innerHTML = h || '<span class="xp-none"><i class="bi bi-hand-index"></i> ' + t('لا يوجد اختيار — تعرض اللوحة الموازنة كاملة', 'Nothing selected — showing the whole budget') + '</span>';
    $('xpYear').value = S.year;
    var y = S.year, fi = focusItem(), v = X.val(fi.item, y), g2 = X.growth(fi.item, y);
    var txt = '<b>' + y + '</b>' + (isEst(y) ? ' <span class="xp-tag">' + typeName(y) + '</span>' : '') + ' · ';
    if (fi.kind === 'total') {
      var rv = sv('total_revenue', y), ex = sv('total_exp', y), df = sv('deficit_after', y);
      txt += t('بلغت النفقات العامة ', 'Total spending was ') + '<b>' + money(ex) + '</b>' + t(' مقابل إيرادات ', ' against revenue of ') + '<b>' + money(rv) + '</b>' +
        t('، أي أن الإيرادات تغطي ', ', so revenue covers ') + '<b>' + pct(rv && ex ? rv / ex * 100 : null) + '</b>' + t(' من النفقات، بعجز ', ' of spending, with a deficit of ') + '<b>' + money(df === null ? null : Math.abs(df)) + '</b>.';
    } else {
      var b = fi.base ? fi.base(y) : null;
      txt += fi.label + ' <b style="color:' + fi.color + '">' + esc(fi.item.name) + '</b>: <b>' + money(v) + '</b>' +
        (b && v !== null ? t(' — تمثل ', ' — ') + '<b>' + pct(v / b * 100) + '</b>' + t(' من ', ' of ') + fi.baseName : '') +
        (g2 !== null ? t('، بتغير ', ', ') + '<b class="' + (g2 >= 0 ? 'up' : 'down') + '">' + signPct(g2) + '</b>' + t(' عن ', ' vs ') + (y - 1) : '') + '.';
    }
    $('xpStory').innerHTML = txt;
  }

  /* ---------- KPI tiles with sparklines ---------- */
  function spark(series, color) {
    var ys = C.years.filter(function (y) { return series[y] !== undefined && series[y] !== null; });
    if (ys.length < 2) return '';
    var vs = ys.map(function (y) { return series[y]; }), mn = Math.min.apply(null, vs), mx = Math.max.apply(null, vs), W = 120, H = 30;
    var pts = ys.map(function (y, i) { var x = RTL ? W - i / (ys.length - 1) * W : i / (ys.length - 1) * W; return x.toFixed(1) + ',' + (H - 2 - (mx === mn ? .5 : (series[y] - mn) / (mx - mn)) * (H - 6)).toFixed(1); });
    var i = ys.indexOf(S.year), dot = i >= 0 ? pts[i].split(',') : null;
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="xp-spark" aria-hidden="true"><polyline fill="none" stroke="' + color + '" stroke-width="2" stroke-linejoin="round" points="' + pts.join(' ') + '"/>' + (dot ? '<circle cx="' + dot[0] + '" cy="' + dot[1] + '" r="3.5" fill="' + color + '" stroke="#fff" stroke-width="1.5"/>' : '') + '</svg>';
  }
  function drawKpis() {
    var y = S.year, defs = [
      ['total_revenue', 'bi-cash-stack', '#2f7d4c'], ['total_exp', 'bi-wallet2', '#c4622a'], ['deficit_after', 'bi-graph-down-arrow', '#b5443d'],
      ['deficit_after_gdp', 'bi-percent', '#8a5fb0', true], ['grants', 'bi-gift', '#3d7ec9'], ['capital_exp', 'bi-building-gear', '#0f7c7a']];
    var h = defs.map(function (d) {
      var it = C.summary[d[0]]; if (!it) return '';
      var v = it.s[y], pv = it.s[y - 1], ch = (v !== undefined && pv) ? (v - pv) / Math.abs(pv) * 100 : null;
      var shown = d[3] ? (v === undefined ? '—' : Math.abs(v).toFixed(1) + '%') : money(d[0] === 'deficit_after' && v !== undefined ? Math.abs(v) : v);
      return '<div class="xp-kpi" style="--c:' + d[2] + '"><span class="ic"><i class="bi ' + d[1] + '"></i></span><div class="tx"><small>' + esc(it.name) + '</small><b>' + shown + '</b>' +
        (ch !== null && !d[3] ? '<span class="d ' + (ch >= 0 ? 'up' : 'down') + '" dir="ltr">' + (ch >= 0 ? '▲ ' : '▼ ') + signPct(ch) + '</span>' : '<span class="d"></span>') + '</div>' + spark(it.s, d[2]) + '</div>';
    }).join('');
    var fi = focusItem();
    if (fi.kind !== 'total') {
      var v = X.val(fi.item, y), b = fi.base ? fi.base(y) : null, g = X.growth(fi.item, y);
      h += '<div class="xp-kpi sel" style="--c:' + fi.color + '"><span class="ic"><i class="bi bi-bullseye"></i></span><div class="tx"><small>' + esc(fi.item.name) + '</small><b>' + money(v) + '</b><span class="d">' +
        (b && v !== null ? pct(v / b * 100) + ' ' + t('من', 'of') + ' ' + fi.baseName : '') + (g !== null ? ' · <span class="' + (g >= 0 ? 'up' : 'down') + '" dir="ltr">' + signPct(g) + '</span>' : '') + '</span></div>' + spark(fi.item.s, fi.color) + '</div>';
    }
    $('xpKpis').innerHTML = h;
  }

  /* ---------- shared chart bits ---------- */
  function catX(b, data) { return GBD.merge(GBD.axisCommon(b), { type: 'category', inverse: RTL, data: data }); }
  function valY(b, o) { return GBD.merge(GBD.axisCommon(b), GBD.merge({ type: 'value', position: RTL ? 'right' : 'left', axisLabel: { formatter: GBD.axisMoney } }, o || {})); }
  function on(inst, fn) { if (!inst) return; inst.off('click'); inst.on('click', fn); }
  function yearMark(years) { var i = years.indexOf(S.year); return i < 0 ? { silent: true, data: [] } : { silent: true, itemStyle: { color: 'rgba(201,161,59,.13)' }, data: [[{ xAxis: String(S.year) }, { xAxis: String(S.year) }]] }; }
  function hbar(el, rows, opt) {
    /* rows: [{key,name,value,color,sel}] — horizontal ranked bars, value + share labels, selection highlighted */
    opt = opt || {};
    var any = rows.some(function (r) { return r.sel; }), tot = opt.total || rows.reduce(function (a, r) { return a + (r.value || 0); }, 0);
    var data = rows.slice().reverse();
    var inst = GBD.mount(el, function (b) {
      return GBD.merge(b, { legend: { show: false }, grid: { top: 6, bottom: 6, left: RTL ? 96 : 8, right: RTL ? 8 : 96, containLabel: true },
        tooltip: { trigger: 'item', formatter: function (p) { var r = data[p.dataIndex]; return '<b>' + esc(r.name) + '</b>' + GBD.tipRow(r.color, money(r.value), pct(tot ? r.value / tot * 100 : null)) + (opt.hint ? '<div style="opacity:.65;font-size:11px;margin-top:4px">' + opt.hint + '</div>' : ''); } },
        xAxis: { type: 'value', show: false, inverse: RTL, max: function (v) { return v.max * 1.02; } },
        yAxis: { type: 'category', position: RTL ? 'right' : 'left', data: data.map(function (r) { return r.name; }), axisLine: { show: false }, axisTick: { show: false },
          axisLabel: { color: b._ink2, fontSize: 11.5, width: opt.labelWidth || 170, overflow: 'truncate', ellipsis: '…', fontFamily: GBD.css('--font'),
            formatter: function (n, i) { var r = data[i]; return r && r.sel ? '{s|' + n + '}' : n; }, rich: { s: { fontWeight: 800, color: b._ink, fontSize: 12 } } } },
        series: [{ type: 'bar', barMaxWidth: 22, barCategoryGap: '28%', cursor: 'pointer',
          data: data.map(function (r) { return { value: r.value, itemStyle: { color: r.color, opacity: any && !r.sel ? FADE : 1, borderRadius: RTL ? [5, 0, 0, 5] : [0, 5, 5, 0], borderColor: r.sel ? b._ink : 'transparent', borderWidth: r.sel ? 1.5 : 0 } }; }),
          label: { show: true, position: RTL ? 'left' : 'right', distance: 6, fontSize: 11, color: b._ink, fontFamily: GBD.css('--font'),
            formatter: function (p) { var r = data[p.dataIndex]; return '{v|' + money(r.value) + '}  {p|' + pct(tot ? r.value / tot * 100 : null) + '}'; },
            rich: { v: { fontWeight: 700, color: b._ink, fontSize: 11.5 }, p: { color: b._ink3, fontSize: 10.5 } } } }] });
    }, { values: false });
    on(inst, function (p) { var r = data[p.dataIndex]; if (r && opt.onPick) opt.onPick(r.key); });
    return inst;
  }

  /* ---------- 1. timeline ---------- */
  function drawTimeline() {
    var ys = C.years, fi = focusItem();
    // time unit: year / half-year / quarter / month (finer units = averages of the approved annual figure)
    var D = GBD.drill('#xpTimeline', { years: ys, center: function () { return S.year; }, redraw: drawTimeline });
    var cats = D.cats(), n = D.n(), Y = cats.map(function (c) { return c.label; }), CY = cats.map(function (c) { return c.year; });
    var selIdx = CY.map(function (y, i) { return y === S.year ? i : -1; }).filter(function (i) { return i >= 0; });
    var PC = D.basis() === 'pc', dn = function (v) { return Math.round(v).toLocaleString('en-US') + (EN ? ' JD' : ' دينار'); };
    var mf = PC ? dn : money, sh = PC ? function (v) { return Math.round(v).toLocaleString('en-US'); } : GBD.short;
    var dv = function (v, y) { return v === null || v === undefined ? null : D.adj(v, y) / n; };
    var ys0 = ys; ys = CY;
    var inst = GBD.mount('#xpTimeline', function (b) {
      var series;
      if (fi.kind === 'total') {
        series = [
          { name: C.summary.total_revenue.name, type: 'bar', barGap: '8%', itemStyle: { color: '#2f7d4c' }, data: ys.map(function (y) { return { value: dv(sv('total_revenue', y), y), itemStyle: { color: '#2f7d4c', opacity: y === S.year ? 1 : .55 } }; }) },
          { name: C.summary.total_exp.name, type: 'bar', itemStyle: { color: '#c4622a' }, data: ys.map(function (y) { return { value: dv(sv('total_exp', y), y), itemStyle: { color: '#c4622a', opacity: y === S.year ? 1 : .55 } }; }) },
          { name: C.summary.deficit_after.name, type: 'line', smooth: .25, symbolSize: 7, data: ys.map(function (y) { var v = sv('deficit_after', y); return v === null ? null : D.adj(Math.abs(v), y) / n; }), lineStyle: { color: '#b5443d', width: 2.5 }, itemStyle: { color: '#b5443d' },
            label: { show: b._show, position: 'top', fontSize: 10, color: '#b5443d', formatter: function (p) { return (n === 1 ? p.dataIndex === ys.indexOf(S.year) : p.dataIndex === selIdx[0] && $('xpTimeline').clientWidth >= 600) ? mf(p.value) : ''; } } }];
        var nar = $('xpTimeline').clientWidth < 600;
        series[0].label = series[1].label = { show: b._show, position: 'top', fontSize: 10, color: b._ink2, rotate: nar ? 90 : 0, align: nar ? 'left' : 'center', verticalAlign: 'middle', distance: nar ? 4 : 5, formatter: function (p) { return (n === 1 ? p.dataIndex === ys.indexOf(S.year) : selIdx.length <= 4 && selIdx.indexOf(p.dataIndex) >= 0) ? sh(p.value) : ''; } };
        if (n === 12) series[0].label.formatter = series[1].label.formatter = function (p) { return p.dataIndex === 0 || p.dataIndex === 11 ? sh(p.value) : ''; };
      } else {
        var base = fi.base;
        series = [
          { name: fi.item.name, type: 'bar', barMaxWidth: 30, itemStyle: { color: fi.color }, data: ys.map(function (y) { var v = dv(X.val(fi.item, y), y); return { value: v, itemStyle: { color: fi.color, opacity: y === S.year ? 1 : .55, borderRadius: [5, 5, 0, 0] } }; }),
            label: { show: b._show, position: 'top', fontSize: 10, color: b._ink2, formatter: function (p) { return p.value ? sh(p.value) : ''; } } },
          { name: t('الحصة من ', 'Share of ') + fi.baseName, type: 'line', yAxisIndex: 1, smooth: .25, symbolSize: 6, data: ys.map(function (y) { var v = X.val(fi.item, y), bb = base ? base(y) : null; return v !== null && bb ? +(v / bb * 100).toFixed(2) : null; }), lineStyle: { color: '#c9a13b', width: 2, type: [6, 4] }, itemStyle: { color: '#c9a13b' } }];
      }
      var nw = $('xpTimeline').clientWidth < 600;
      return GBD.merge(b, { legend: nw ? { show: true, top: 'auto', bottom: 0, itemGap: 10, textStyle: { color: b._ink2, fontSize: 11 } } : { show: true, top: 0, textStyle: { color: b._ink2 } }, grid: { top: (nw ? 64 : 40) + (n > 1 ? 16 : 0), left: 16, right: 16, bottom: nw ? 52 : 6, containLabel: true },
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: function (ps) { var y = CY[ps[0].dataIndex]; return '<b>' + String(ps[0].axisValue).replace('\n', ' ') + '</b>' + (n > 1 ? ' <small style="opacity:.7">· ' + D.avgName() + '</small>' : '') + (isEst(y) ? ' <small>(' + typeName(y) + ')</small>' : '') + ps.map(function (p) { var isShare = p.seriesIndex === 1 && fi.kind !== 'total'; var r = GBD.tipRow(p.color, p.seriesName, isShare ? pct(p.value) : mf(p.value)); if (n > 1 && !isShare && p.value !== null && p.value !== undefined) { var an = p.value * n; r += '<div style="font-size:11px;opacity:.7;margin:-2px 0 4px;padding-inline-start:16px">' + D.T.year + ' ' + y + ': ' + mf(an) + ' · ' + D.T.day + ': ' + mf(D.dayAvg(an, y)) + '</div>'; } return r; }).join('') + '<div style="opacity:.6;font-size:11px;margin-top:4px">' + t('اضغط لاختيار السنة', 'Click to select the year') + '</div>'; } },
        xAxis: GBD.merge(catX(b, Y), n > 1 ? { axisLabel: { interval: 0, lineHeight: 14, hideOverlap: true, rotate: n === 12 && nw ? 90 : 0 } } : {}), yAxis: fi.kind === 'total' ? valY(b, PC ? { axisLabel: { formatter: dn } } : undefined) : [valY(b, PC ? { axisLabel: { formatter: dn } } : undefined), GBD.merge(GBD.axisCommon(b), { type: 'value', position: RTL ? 'left' : 'right', splitLine: { show: false }, axisLabel: { formatter: '{value}%' } })],
        series: series.map(function (s, i) { if (i === 0) { s.markArea = selIdx.length ? { silent: true, itemStyle: { color: 'rgba(201,161,59,.13)' }, data: n > 1 && selIdx.length === cats.length ? [] : [[{ xAxis: Y[selIdx[0]] }, { xAxis: Y[selIdx[selIdx.length - 1]] }]] } : { silent: true, data: [] }; var e0 = ys.filter(isEst)[0]; if (e0 && i === 0) s.markArea.data = (s.markArea.data || []).concat([[{ xAxis: Y[ys.indexOf(e0)], itemStyle: { color: 'rgba(201,161,59,.06)' }, label: { show: true, position: n > 1 ? 'top' : 'insideTop', distance: 2, formatter: t('تقديرات', 'Estimates'), color: '#a8842a', fontSize: 11 } }, { xAxis: Y[Y.length - 1] }]]); } return s; }) });
    });
    on(inst, function (p) { var y = CY[p.dataIndex]; if (y && y !== S.year) setState({ year: y }); });
    if (inst) { inst.getZr().off('click'); inst.getZr().on('click', function (e) { if (e.target) return; var pt = [e.offsetX, e.offsetY]; if (!inst.containPixel('grid', pt)) return; var i = inst.convertFromPixel({ seriesIndex: 0 }, pt)[0]; var y = CY[Math.round(i)]; if (y && y !== S.year) setState({ year: y }); }); }
    ys = ys0;
    $('tlTitle').textContent = fi.kind === 'total' ? t('الإيرادات والنفقات والعجز عبر السنوات', 'Revenue, spending and deficit over the years') : fi.item.name + t(' عبر السنوات', ' over the years');
  }

  /* ---------- 2. current vs capital for the selection ---------- */
  function splitOf(y) {
    if (S.chapter) { var c = chapterOf(S.chapter); return { name: c.name, cur: c.cur[y], cap: c.cap[y], src: c }; }
    if (S.sector) { var s = sectorOf(S.sector); return { name: s.name, cur: s.cur[y], cap: s.cap[y], src: s }; }
    return { name: t('الموازنة العامة', 'General budget'), cur: sv('current_exp', y), cap: sv('capital_exp', y), src: { cur: C.summary.current_exp.s, cap: C.summary.capital_exp.s } };
  }
  function drawSplit() {
    var y = S.year, sp = splitOf(y), cur = sp.cur || 0, cap = sp.cap || 0, tot = cur + cap;
    $('splitSub').textContent = sp.name + ' · ' + y;
    $('xpSplit').innerHTML = tot ? '<div class="xp-split-bar"><span class="cur" style="width:' + (cur / tot * 100).toFixed(1) + '%"></span><span class="cap" style="width:' + (cap / tot * 100).toFixed(1) + '%"></span></div>' +
      '<div class="xp-split-leg"><div class="cur"><i></i><small>' + t('نفقات جارية', 'Current') + '</small><b>' + money(cur) + '</b><em>' + pct(cur / tot * 100) + '</em></div><div class="cap"><i></i><small>' + t('نفقات رأسمالية', 'Capital') + '</small><b>' + money(cap) + '</b><em>' + pct(cap / tot * 100) + '</em></div></div>'
      : '<div class="xp-empty">' + t('لا يتوفر تقسيم جاري/رأسمالي لهذه السنة', 'No current/capital split for this year') + '</div>';
    var ys = C.years.filter(function (yy) { return (sp.src.cur[yy] || 0) + (sp.src.cap[yy] || 0) > 0; });
    var inst = GBD.mount('#xpSplitYears', function (b) {
      return GBD.merge(b, { legend: { show: false }, grid: { top: 24, left: 10, right: 10, bottom: 4, containLabel: true },
        tooltip: { trigger: 'axis', formatter: function (ps) { return '<b>' + ps[0].axisValue + '</b>' + ps.map(function (p) { return GBD.tipRow(p.color, p.seriesName, pct(p.value)); }).join(''); } },
        xAxis: catX(b, ys.map(String)), yAxis: GBD.merge(GBD.axisCommon(b), { type: 'value', max: 100, position: RTL ? 'right' : 'left', axisLabel: { formatter: '{value}%' } }),
        series: [['cur', t('جارية', 'Current'), '#3d7ec9'], ['cap', t('رأسمالية', 'Capital'), '#c9a13b']].map(function (k) {
          return { name: k[1], type: 'bar', stack: 's', barWidth: '62%', itemStyle: { color: k[2] }, data: ys.map(function (yy) { var a = sp.src.cur[yy] || 0, c2 = sp.src.cap[yy] || 0, v = k[0] === 'cur' ? a : c2; return { value: +(v / (a + c2) * 100).toFixed(1), itemStyle: { color: k[2], opacity: yy === y ? 1 : .5 } }; }),
            label: { show: b._show && k[0] === 'cap', position: 'top', fontSize: 9.5, color: b._ink3, formatter: function (p) { return ys[p.dataIndex] === y ? p.value + '%' : ''; } } }; }) });
    }, { values: false });
    on(inst, function (p) { var yy = +p.name; if (yy) setState({ year: yy }); });
  }

  /* ---------- 3. sectors & 4. ministries ---------- */
  function drawSectors() {
    var y = S.year, rows = C.sectorItems.map(function (s) { return { key: s.key, name: s.name, value: s.s[y] || 0, color: s.color, sel: s.key === S.sector }; })
      .filter(function (r) { return r.value > 0; }).sort(function (a, b) { return b.value - a.value; });
    hbar('#xpSectors', rows, { total: chapSum(y), onPick: function (k) { setState(S.sector === k ? { sector: null, chapter: null, focus: null } : { sector: k, chapter: (S.chapter && chapterOf(S.chapter).sector === k) ? S.chapter : null, focus: 'sector' }); } });
  }
  function drawChapters() {
    var y = S.year, list = C.chapters.filter(function (c) { return (c.s[y] || 0) > 0 && (!S.sector || c.sector === S.sector); })
      .sort(function (a, b) { return (b.s[y] || 0) - (a.s[y] || 0); });
    var top = list.slice(0, 14), sel = S.chapter && chapterOf(S.chapter);
    if (sel && top.indexOf(sel) < 0 && (sel.s[y] || 0) > 0) top.push(sel);
    var rows = top.map(function (c) { return { key: c.key, name: c.name, value: c.s[y] || 0, color: c.color, sel: c.key === S.chapter }; });
    $('chTitle').textContent = S.sector ? t('وزارات ودوائر ', 'Ministries in ') + sectorOf(S.sector).name + ' (' + list.length + ')' : t('أكبر 14 وزارة ودائرة', 'The 14 largest ministries & departments');
    hbar('#xpChapters', rows, { total: chapSum(y), labelWidth: 190, onPick: function (k) { var c = chapterOf(k); setState(S.chapter === k ? { chapter: null, focus: S.sector ? 'sector' : null } : { chapter: k, sector: c.sector, focus: 'chapter' }); } });
  }

  /* ---------- 5. focus: value + annual growth, facts ---------- */
  function drawFocus() {
    var fi = focusItem(), it = fi.item, ys = C.years.filter(function (y) { return X.val(it, y) !== null; });
    $('fcTitle').textContent = it.name;
    $('fcSub').textContent = fi.label + ' · ' + t('القيمة والنمو السنوي', 'value and annual growth');
    var y = S.year, v = X.val(it, y), st = X.stats(ys.map(function (yy) { return X.val(it, yy); }));
    var maxY = ys.filter(function (yy) { return X.val(it, yy) === (st && st.max); })[0], first = ys[0], last = ys[ys.length - 1];
    var cg = X.cagr(it, first, C.latestActual >= first ? Math.min(C.latestActual, last) : last);
    function fact(ic, c, l, val, sub) { return '<div class="xp-fact" style="--c:' + c + '"><i class="bi ' + ic + '"></i><div><small>' + l + '</small><b>' + val + '</b>' + (sub ? '<span>' + sub + '</span>' : '') + '</div></div>'; }
    $('xpFacts').innerHTML = fact('bi-calendar-check', fi.color, t('القيمة في ', 'Value in ') + y, money(v), typeName(y)) +
      fact('bi-graph-up', '#2f7d4c', t('النمو السنوي', 'Annual growth'), signPct(X.growth(it, y)), t('عن ', 'vs ') + (y - 1)) +
      fact('bi-arrow-repeat', '#8a5fb0', t('متوسط النمو السنوي المركب', 'Compound annual growth'), signPct(cg), first + '–' + Math.min(C.latestActual, last)) +
      fact('bi-trophy', '#c9a13b', t('أعلى قيمة', 'Highest'), money(st && st.max), maxY || '');
    var inst = GBD.mount('#xpFocus', function (b) {
      return GBD.merge(b, { legend: { show: true, top: 0, textStyle: { color: b._ink2 } }, grid: { top: 36, left: 16, right: 16, bottom: 6, containLabel: true },
        tooltip: { trigger: 'axis', formatter: function (ps) { return '<b>' + ps[0].axisValue + '</b>' + ps.map(function (p) { return GBD.tipRow(p.color, p.seriesName, p.seriesIndex === 1 ? signPct(p.value) : money(p.value)); }).join(''); } },
        xAxis: catX(b, ys.map(String)),
        yAxis: [valY(b), GBD.merge(GBD.axisCommon(b), { type: 'value', position: RTL ? 'left' : 'right', splitLine: { show: false }, axisLabel: { formatter: '{value}%' } })],
        series: [{ name: t('القيمة', 'Value'), type: 'line', smooth: .25, symbolSize: 7, data: ys.map(function (yy) { return X.val(it, yy); }), lineStyle: { color: fi.color, width: 3 }, itemStyle: { color: fi.color }, areaStyle: { color: fi.color, opacity: .1 },
            label: { show: b._show, position: 'top', fontSize: 10, color: b._ink, backgroundColor: b._surface, padding: [1, 3], borderRadius: 3, formatter: function (p) { return GBD.short(p.value); } }, labelLayout: { hideOverlap: true },
            markLine: ys.indexOf(y) >= 0 ? { silent: true, symbol: 'none', lineStyle: { color: '#c9a13b', type: 'solid', width: 1.5 }, label: { formatter: String(y), color: '#a8842a' }, data: [{ xAxis: String(y) }] } : undefined },
          { name: t('النمو السنوي %', 'Annual growth %'), type: 'bar', yAxisIndex: 1, barMaxWidth: 14, itemStyle: { color: 'rgba(47,125,76,.55)' }, data: ys.map(function (yy) { var g = X.growth(it, yy); return g === null ? null : { value: +g.toFixed(1), itemStyle: { color: g >= 0 ? 'rgba(47,125,76,.55)' : 'rgba(181,68,61,.55)', borderRadius: 3 } }; }) }] });
    });
    on(inst, function (p) { var yy = +p.name; if (yy) setState({ year: yy }); });
  }

  /* ---------- 6. economic (current) ---------- */
  function drawEcon() {
    var y = S.year, rows = C.econCurrent.map(function (r) { return { key: r.key, name: r.name, value: r.s[y] || 0, color: r.color }; }).filter(function (r) { return r.value > 0; }).sort(function (a, b) { return b.value - a.value; }).slice(0, 14);
    hbar('#xpEcon', rows, { labelWidth: 150, hint: t('يتبع السنة المختارة', 'Follows the selected year') });
  }

  /* ---------- 7. revenue items + 8. mix / item trend ---------- */
  function drawRevenue() {
    var y = S.year, rows = C.revenue.map(function (r) { return { key: r.key, name: r.name, value: r.s[y] || 0, color: r.color, sel: r.key === S.rev }; }).filter(function (r) { return r.value > 0; }).sort(function (a, b) { return b.value - a.value; });
    hbar('#xpRevenue', rows, { total: sv('total_revenue', y), labelWidth: 170, onPick: function (k) { setState(S.rev === k ? { rev: null, focus: null } : { rev: k, focus: 'rev' }); } });
  }
  function drawRevMix() {
    var groups = [['tax_revenue', t('ضريبية', 'Tax'), '#0f7c7a'], ['nontax_revenue', t('غير ضريبية', 'Non-tax'), '#c9a13b'], ['grants', t('منح', 'Grants'), '#3d7ec9']];
    var ys = C.years.filter(function (y) { return sv('total_revenue', y); }), sel = S.rev && byKey(C.revenue, S.rev);
    $('rmTitle').textContent = sel ? sel.name + t(' — حصته من الإيرادات', ' — share of revenue') : t('مزيج الإيرادات عبر السنوات', 'Revenue mix over the years');
    $('rmSub').textContent = sel ? t('القيمة والحصة من الإيرادات العامة', 'Value and share of total revenue') : t('حصة كل مصدر من الإيرادات العامة', 'Each source\'s share of total revenue');
    var inst = GBD.mount('#xpRevMix', function (b) {
      var series = sel ? [
        { name: sel.name, type: 'bar', barMaxWidth: 26, itemStyle: { color: sel.color }, data: ys.map(function (y) { return { value: sel.s[y] || null, itemStyle: { color: sel.color, opacity: y === S.year ? 1 : .55, borderRadius: [4, 4, 0, 0] } }; }), label: { show: b._show, position: 'top', fontSize: 9.5, color: b._ink2, formatter: function (p) { return p.value ? GBD.short(p.value) : ''; } } },
        { name: t('الحصة %', 'Share %'), type: 'line', yAxisIndex: 1, smooth: .25, symbolSize: 6, data: ys.map(function (y) { var v = sel.s[y], tt = sv('total_revenue', y); return v && tt ? +(v / tt * 100).toFixed(1) : null; }), lineStyle: { color: '#14213d', width: 2 }, itemStyle: { color: '#14213d' } }]
        : groups.map(function (g) { return { name: g[1], type: 'bar', stack: 'm', barWidth: '64%', itemStyle: { color: g[2] }, data: ys.map(function (y) { var tt = sv('total_revenue', y), v = sv(g[0], y); return { value: tt && v !== null ? +(v / tt * 100).toFixed(1) : null, itemStyle: { color: g[2], opacity: y === S.year ? 1 : .6 } }; }),
          label: { show: b._show, position: 'inside', fontSize: 9.5, color: '#fff', rich: { p: { backgroundColor: 'rgba(20,33,61,.78)', color: '#fff', padding: [1, 4], borderRadius: 3, fontWeight: 700, fontSize: 9.5 } }, formatter: function (p) { return p.value >= 8 ? '{p|' + Math.round(p.value) + '%}' : ''; } } }; });
      return GBD.merge(b, { legend: { show: true, top: 0, textStyle: { color: b._ink2 } }, grid: { top: 36, left: 14, right: 14, bottom: 6, containLabel: true },
        tooltip: { trigger: 'axis', formatter: function (ps) { return '<b>' + ps[0].axisValue + '</b>' + ps.map(function (p) { return GBD.tipRow(p.color, p.seriesName, (sel && p.seriesIndex === 0) ? money(p.value) : pct(p.value)); }).join(''); } },
        xAxis: catX(b, ys.map(String)),
        yAxis: sel ? [valY(b), GBD.merge(GBD.axisCommon(b), { type: 'value', position: RTL ? 'left' : 'right', splitLine: { show: false }, axisLabel: { formatter: '{value}%' } })] : GBD.merge(GBD.axisCommon(b), { type: 'value', max: 100, position: RTL ? 'right' : 'left', axisLabel: { formatter: '{value}%' } }),
        series: series });
    }, { values: false });
    on(inst, function (p) { var yy = +p.name; if (yy) setState({ year: yy }); });
  }

  /* ---------- 9. functional (sections, or the chosen section's sub-functions) ---------- */
  function drawFunc() {
    var fy = nearest(C.fyears, S.year), list = C.functional[fy] || [];
    $('fnSub').innerHTML = (fy !== S.year ? '<span class="xp-tag">' + t('أقرب سنة متاحة: ', 'Nearest available year: ') + fy + '</span> ' : fy + ' · ') + (S.func ? t('البنود الفرعية للوظيفة المختارة', 'Sub-functions of the chosen function') : t('اضغط على وظيفة لعرض بنودها الفرعية', 'Click a function to see its sub-functions'));
    var sec = S.func && list.filter(function (s) { return s.key === S.func; })[0];
    $('fnTitle').textContent = sec ? sec.name : t('النفقات حسب الوظيفة', 'Spending by function');
    var rows;
    if (sec) { var col = byKey(C.funcItems, sec.key).color; rows = sec.children.filter(function (c) { return c.total > 0; }).sort(function (a, b) { return b.total - a.total; }).map(function (c) { return { key: sec.key, name: c.name, value: c.total, color: col }; }); }
    else rows = list.map(function (s) { var fi = byKey(C.funcItems, s.key); return { key: s.key, name: s.name, value: s.total, color: fi ? fi.color : '#0f7c7a', sel: false }; });
    hbar('#xpFunc', rows, { total: sec ? sec.total : undefined, labelWidth: 170, onPick: function (k) { setState(S.func === k ? { func: null, focus: null } : { func: k, focus: 'func' }); } });
  }

  /* ---------- 10. governorates ---------- */
  function drawGov() {
    var gys = C.years.filter(function (y) { return C.governorates.some(function (g) { return g.s[y]; }); }), gy = nearest(gys, S.year);
    $('gvSub').innerHTML = (gy !== S.year ? '<span class="xp-tag">' + t('أقرب سنة متاحة: ', 'Nearest available year: ') + gy + '</span> ' : gy + ' · ') + t('اضغط على محافظة لعرض تطورها', 'Click a governorate to see its trend');
    var rows = C.governorates.map(function (g) { return { key: g.key, name: g.name, value: g.s[gy] || 0, color: g.color, sel: g.key === S.gov }; }).filter(function (r) { return r.value > 0; }).sort(function (a, b) { return b.value - a.value; });
    hbar('#xpGov', rows, { labelWidth: 110, onPick: function (k) { setState(S.gov === k ? { gov: null, focus: null } : { gov: k, focus: 'gov' }); } });
  }

  /* ---------- 11. detail table (follows the selection) ---------- */
  var TABLE = { header: [], rows: [], title: '' };
  function drawTable() {
    var y = S.year, py = y - 1, fi = focusItem(), H, rows, title, sub;
    function chg(a, b) { return a && b !== null && b !== undefined ? (b - a) / Math.abs(a) * 100 : null; }
    if (fi.kind === 'rev' || (!S.sector && !S.chapter && S.rev)) {
      title = t('بنود الإيرادات', 'Revenue items'); var tr = sv('total_revenue', y);
      H = [t('البند', 'Item'), String(y), String(py), t('التغير %', 'Change %'), t('الحصة %', 'Share %')];
      rows = C.revenue.filter(function (r) { return r.s[y] || r.s[py]; }).sort(function (a, b) { return (b.s[y] || 0) - (a.s[y] || 0); }).map(function (r) { return { key: r.key, sel: r.key === S.rev, color: r.color, cells: [r.name, r.s[y], r.s[py], chg(r.s[py], r.s[y]), tr && r.s[y] ? r.s[y] / tr * 100 : null] }; });
    } else if (fi.kind === 'gov') {
      title = t('المحافظات', 'Governorates');
      H = [t('المحافظة', 'Governorate'), String(y), String(py), t('التغير %', 'Change %')];
      rows = C.governorates.slice().sort(function (a, b) { return (b.s[y] || 0) - (a.s[y] || 0); }).map(function (g) { return { key: g.key, sel: g.key === S.gov, color: g.color, cells: [g.name, g.s[y] || null, g.s[py] || null, chg(g.s[py], g.s[y])] }; });
    } else if (fi.kind === 'func') {
      var fy = nearest(C.fyears, y), sec = (C.functional[fy] || []).filter(function (s) { return s.key === S.func; })[0];
      title = sec ? sec.name : t('الوظائف', 'Functions');
      H = [t('البند', 'Item'), t('جارية', 'Current'), t('رأسمالية', 'Capital'), t('المجموع', 'Total') + ' ' + fy];
      rows = (sec ? sec.children : []).slice().sort(function (a, b) { return b.total - a.total; }).map(function (c) { return { key: c.key, color: byKey(C.funcItems, sec.key).color, cells: [c.name, c.current, c.capital, c.total] }; });
    } else {
      var list = C.chapters.filter(function (c) { return (c.s[y] || c.s[py]) && (!S.sector || c.sector === S.sector); }).sort(function (a, b) { return (b.s[y] || 0) - (a.s[y] || 0); });
      title = S.sector ? sectorOf(S.sector).name : t('جميع الوزارات والدوائر', 'All ministries & departments');
      var tot = chapSum(y);
      H = [t('الجهة', 'Entity'), t('الفصل', 'Chapter'), String(y), String(py), t('التغير %', 'Change %'), t('الحصة %', 'Share %'), t('جارية', 'Current'), t('رأسمالية', 'Capital')];
      rows = list.map(function (c) { return { key: c.key, sel: c.key === S.chapter, color: c.color, link: '/' + (EN ? 'en' : 'ar') + '/budget/entity/' + c.key, cells: [c.name, c.key, c.s[y] || null, c.s[py] || null, chg(c.s[py], c.s[y]), c.s[y] ? c.s[y] / tot * 100 : null, c.cur[y] || null, c.cap[y] || null] }; });
    }
    sub = rows.length + ' ' + t('صف', 'rows') + ' · ' + t('السنة', 'year') + ' ' + y;
    $('tbTitle').textContent = t('تفاصيل: ', 'Details: ') + title; $('tbSub').textContent = sub;
    $('xpThead').innerHTML = '<tr>' + H.map(function (h, i) { return '<th' + (i ? ' class="r"' : '') + '><button type="button" tabindex="-1">' + esc(h) + '</button></th>'; }).join('') + '</tr>';
    $('xpTbody').innerHTML = rows.map(function (r) {
      return '<tr style="--sc:' + r.color + '"' + (r.sel ? ' class="table-active"' : '') + ' data-key="' + r.key + '">' + r.cells.map(function (c, i) {
        if (i === 0) return '<td class="et-ent">' + (r.link ? '<a class="et-link" href="' + r.link + '">' : '<span class="et-link">') + '<span class="xp-dot"></span><span class="et-nm"><b>' + esc(c) + '</b></span>' + (r.link ? '</a>' : '</span>') + '</td>';
        var hdr = H[i];
        if (typeof c !== 'number') return '<td class="r">' + (c === null || c === undefined ? '—' : esc(c)) + '</td>';
        if (/%/.test(hdr)) return '<td class="r">' + (/التغير|Change/.test(hdr) ? '<span class="et-delta ' + (c >= 0 ? 'up' : 'down') + '" dir="ltr">' + signPct(c) + '</span>' : pct(c)) + '</td>';
        return '<td class="r">' + money(c) + '</td>';
      }).join('') + '</tr>';
    }).join('') || '<tr><td colspan="' + H.length + '"><div class="xp-empty">' + t('لا توجد بيانات', 'No data') + '</div></td></tr>';
    TABLE = { header: H, rows: rows.map(function (r) { return r.cells.map(function (c) { return typeof c === 'number' ? Math.round(c * 100) / 100 : c; }); }), title: title + ' — ' + y };
  }

  /* ---------- per-card export tools ---------- */
  function cardData(id) {
    var y = S.year, fi = focusItem();
    switch (id) {
      case 'timeline': return fi.kind === 'total' ? { header: [t('السنة', 'Year'), C.summary.total_revenue.name, C.summary.total_exp.name, C.summary.deficit_after.name, t('نوع الرقم', 'Figure type')], rows: C.years.map(function (yy) { return [yy, sv('total_revenue', yy), sv('total_exp', yy), sv('deficit_after', yy), typeName(yy)]; }) }
        : { header: [t('السنة', 'Year'), fi.item.name, t('الحصة %', 'Share %')], rows: C.years.map(function (yy) { var v = X.val(fi.item, yy), b = fi.base ? fi.base(yy) : null; return [yy, v, v !== null && b ? +(v / b * 100).toFixed(2) : null]; }) };
      case 'split': var sp = splitOf(y); return { header: [t('السنة', 'Year'), t('جارية', 'Current'), t('رأسمالية', 'Capital')], rows: C.years.map(function (yy) { return [yy, sp.src.cur[yy] || null, sp.src.cap[yy] || null]; }) };
      case 'sectors': return { header: [t('القطاع', 'Sector'), String(y)], rows: C.sectorItems.map(function (s) { return [s.name, s.s[y] || 0]; }) };
      case 'chapters': return { header: [t('الجهة', 'Entity'), t('الفصل', 'Chapter'), String(y)], rows: C.chapters.filter(function (c) { return !S.sector || c.sector === S.sector; }).map(function (c) { return [c.name, c.key, c.s[y] || null]; }) };
      case 'focus': return { header: [t('السنة', 'Year'), fi.item.name, t('النمو السنوي %', 'Annual growth %')], rows: C.years.map(function (yy) { var g = X.growth(fi.item, yy); return [yy, X.val(fi.item, yy), g === null ? null : +g.toFixed(2)]; }) };
      case 'econ': return { header: [t('البند', 'Item'), t('المجموعة', 'Group'), String(y)], rows: C.econCurrent.map(function (r) { return [r.name, r.group, r.s[y] || null]; }) };
      case 'revenue': return { header: [t('البند', 'Item'), String(y)], rows: C.revenue.map(function (r) { return [r.name, r.s[y] || null]; }) };
      case 'revmix': return { header: [t('السنة', 'Year')].concat(C.revenue.map(function (r) { return r.name; })), rows: C.years.map(function (yy) { return [yy].concat(C.revenue.map(function (r) { return r.s[yy] || null; })); }) };
      case 'functional': var fy = nearest(C.fyears, y); return { header: [t('الوظيفة', 'Function'), t('البند', 'Item'), t('جارية', 'Current'), t('رأسمالية', 'Capital'), t('المجموع', 'Total')], rows: [].concat.apply([], (C.functional[fy] || []).map(function (s) { return s.children.map(function (c) { return [s.name, c.name, c.current, c.capital, c.total]; }); })) };
      case 'governorates': return { header: [t('المحافظة', 'Governorate')].concat(C.years.map(String)), rows: C.governorates.map(function (g) { return [g.name].concat(C.years.map(function (yy) { return g.s[yy] || null; })); }) };
      case 'table': return TABLE;
    }
  }
  function addTools() {
    document.querySelectorAll('.xp-card[data-card]').forEach(function (card) {
      var head = card.querySelector('.ch-head'), id = card.dataset.card, chart = card.querySelector('.chart');
      var tools = head.querySelector('.ch-tools'); if (!tools) { tools = document.createElement('div'); tools.className = 'ch-tools'; head.appendChild(tools); }
      tools.insertAdjacentHTML('beforeend', (chart ? '<button type="button" class="tool-btn" data-x="png" title="PNG"><i class="bi bi-image"></i></button>' : '') +
        '<button type="button" class="tool-btn" data-x="csv" title="CSV"><i class="bi bi-filetype-csv"></i></button><button type="button" class="tool-btn" data-x="xls" title="Excel"><i class="bi bi-file-earmark-excel"></i></button>');
      tools.addEventListener('click', function (e) {
        var b = e.target.closest('[data-x]'); if (!b) return;
        var name = 'gbd-' + id + '-' + S.year, title = card.querySelector('h3').textContent;
        if (b.dataset.x === 'png') return X.png(chart, name);
        var d = cardData(id); if (!d) return;
        if (b.dataset.x === 'csv') X.csv(d.header, d.rows, name);
        else X.xls([{ name: title, title: title + ' — ' + t('دائرة الموازنة العامة', 'General Budget Department'), header: d.header, rows: d.rows, note: t('المصدر: بوابة دائرة الموازنة العامة', 'Source: General Budget Department portal') }], name);
      });
    });
    $('xpExport').addEventListener('click', function () {
      var sheets = [{ name: t('ملخص الاختيار', 'Selection'), title: t('لوحة الموازنة التفاعلية — ', 'Interactive budget dashboard — ') + S.year, header: [t('البند', 'Field'), t('القيمة', 'Value')],
        rows: [[t('السنة', 'Year'), S.year], [t('القطاع', 'Sector'), S.sector ? sectorOf(S.sector).name : '—'], [t('الجهة', 'Entity'), S.chapter ? chapterOf(S.chapter).name : '—'], [t('بند الإيرادات', 'Revenue item'), S.rev ? byKey(C.revenue, S.rev).name : '—'], [t('الوظيفة', 'Function'), S.func ? byKey(C.funcItems, S.func).name : '—'], [t('المحافظة', 'Governorate'), S.gov ? byKey(C.governorates, S.gov).name : '—'], [t('الوصف', 'Summary'), $('xpStory').textContent]] }];
      document.querySelectorAll('.xp-card[data-card]').forEach(function (card) { var d = cardData(card.dataset.card); if (d) sheets.push({ name: card.querySelector('h3').textContent, title: card.querySelector('h3').textContent, header: d.header, rows: d.rows }); });
      X.xls(sheets, 'gbd-dashboard-' + S.year);
    });
  }

  /* ---------- state ---------- */
  function hashOut() { var p = []; ['year', 'sector', 'chapter', 'rev', 'func', 'gov', 'focus'].forEach(function (k) { if (S[k]) p.push(k + '=' + encodeURIComponent(S[k])); }); history.replaceState(null, '', '#' + p.join('&')); }
  function hashIn() { location.hash.slice(1).split('&').forEach(function (kv) { var a = kv.split('='); if (a[0] in S && a[1]) S[a[0]] = a[0] === 'year' ? +a[1] : decodeURIComponent(a[1]); }); }
  function setState(p) {
    for (var k in p) S[k] = p[k];
    if (S.focus && !S[S.focus]) S.focus = S.chapter ? 'chapter' : S.sector ? 'sector' : S.rev ? 'rev' : S.func ? 'func' : S.gov ? 'gov' : null;
    render(); hashOut();
  }
  function render() { drawBar(); drawKpis(); drawTimeline(); drawSplit(); drawSectors(); drawChapters(); drawFocus(); drawEcon(); drawRevenue(); drawRevMix(); drawFunc(); drawGov(); drawTable(); }

  X.load().then(function (cube) {
    C = cube; hashIn();
    if (C.years.indexOf(S.year) < 0) S.year = C.latestActual;
    $('xpYear').innerHTML = C.years.slice().reverse().map(function (y) { return '<option value="' + y + '">' + y + (isEst(y) ? ' · ' + typeName(y) : '') + '</option>'; }).join('');
    $('xpYear').addEventListener('change', function () { setState({ year: +this.value }); });
    $('xpChips').addEventListener('click', function (e) {
      var b = e.target.closest('[data-clear]'); if (!b) return; var k = b.dataset.clear, p = {}; p[k] = null;
      if (k === 'sector') p.chapter = null; setState(p);
    });
    $('xpReset').addEventListener('click', function () { setState({ sector: null, chapter: null, rev: null, func: null, gov: null, focus: null }); });
    addTools(); render();
    root.classList.add('ready');
  }).catch(function (e) { root.insertAdjacentHTML('afterbegin', '<div class="alert alert-warning">' + t('تعذر تحميل البيانات', 'Could not load the data') + '</div>'); console.error(e); });
})();
