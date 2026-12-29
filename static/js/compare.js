/* Comprehensive comparison: up to five items of one kind (ministries, sectors, functions,
   governorates, revenue items), compared on size, growth, structure, rank and stability —
   with head-to-head cards, eight figures, an indicator matrix, annual table and exports. */
(function () {
  'use strict';
  var X = window.GBX, t = X.t, EN = X.EN, F = window.GBDfmt, RTL = GBD.RTL;
  var root = document.getElementById('cm'); if (!root) return;
  var COL = ['#0f7c7a', '#c9a13b', '#3d6fb6', '#b5443d', '#7a4fa0'];
  var MAX = 5, C, KINDS, S = { k: 'chapters', items: [], from: null, to: null, tr: 'value' };
  var LRM = function (s) { return RTL ? '‎' + s + '‎' : s; };

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function money(v) { return v === null || v === undefined || isNaN(v) ? '—' : (v < 0 ? LRM(F.money(v)) : F.money(v)); }
  function pct(v, d) { return v === null || v === undefined || isNaN(v) ? '—' : LRM(v.toFixed(d === undefined ? 1 : d) + '%'); }
  function sPct(v) { return v === null || v === undefined || isNaN(v) ? '—' : LRM((v >= 0 ? '+' : '') + v.toFixed(1) + '%'); }
  function bdi(x) { return x === '—' ? x : '<bdi dir="ltr">' + String(x).replace(/\u200E/g, '') + '</bdi>'; }
  function hm(v) { return bdi(money(v)); } function hp(v, d) { return bdi(pct(v, d)); } function hs(v) { return bdi(sPct(v)); }
  function isEst(y) { return C.ytype[y] && C.ytype[y] !== 'actual'; }
  function sum(list, y) { return list.reduce(function (a, it) { return a + (it.s[y] || 0); }, 0); }
  function kind() { return KINDS.filter(function (k) { return k.id === S.k; })[0]; }
  function items() { var K = kind(); return S.items.map(function (key, i) { var it = K.list.filter(function (x) { return x.key === key; })[0]; return it ? { it: it, key: key, name: it.name, color: COL[i % COL.length], i: i } : null; }).filter(Boolean); }
  function val(it, y) { var v = it.s[y]; return v === undefined || v === null ? null : v; }
  function years() {
    var K = kind(), sel = items(), ys = K.years.filter(function (y) { return sel.some(function (o) { return val(o.it, y) !== null; }); });
    return ys.length ? ys : K.years;
  }
  function period() { return years().filter(function (y) { return y >= S.from && y <= S.to; }); }
  function axisY(b, fmt) { return GBD.merge(GBD.axisCommon(b), { type: 'value', position: RTL ? 'right' : 'left', axisLabel: { formatter: fmt || function (v) { return GBD.axisMoney(v); } } }); }
  function catX(b, ys) { return GBD.merge(GBD.axisCommon(b), { type: 'category', data: ys.map(String), inverse: RTL, axisLabel: { formatter: function (v) { return isEst(+v) ? v + '*' : v; } } }); }
  function toast(msg) { var d = document.createElement('div'); d.className = 'cm-toast'; d.textContent = msg; document.body.appendChild(d); setTimeout(function () { d.remove(); }, 2600); }

  /* ---------- the kinds of comparison ---------- */
  function buildKinds() {
    var funcTotal = function (y) { return sum(C.funcItems, y); };
    KINDS = [
      { id: 'chapters', icon: 'bi-bank', c: 'c-navy', label: t('الوزارات والدوائر', 'Ministries & departments'), list: C.chapters, years: C.years, mix: true, base: function (y) { return sum(C.chapters, y); }, baseName: t('مجموع النفقات العامة', 'total public spending'), group: function (it) { return (C.sectors[it.sector] || {}).name || t('أخرى', 'Other'); } },
      { id: 'sectors', icon: 'bi-diagram-3', c: 'c-blue', label: t('القطاعات', 'Sectors'), list: C.sectorItems, years: C.years, mix: true, base: function (y) { return sum(C.sectorItems, y); }, baseName: t('مجموع النفقات العامة', 'total public spending') },
      { id: 'functional', icon: 'bi-grid-3x3-gap', c: 'c-purple', label: t('الوظائف', 'Functions'), list: C.funcItems, years: C.fyears, mix: true, base: funcTotal, baseName: t('مجموع النفقات حسب الوظيفة', 'total spending by function') },
      { id: 'governorates', icon: 'bi-geo-alt', c: 'c-red', label: t('المحافظات', 'Governorates'), list: C.governorates, years: C.years.filter(function (y) { return sum(C.governorates, y) > 0; }), base: function (y) { return sum(C.governorates, y); }, baseName: t('مجموع مخصصات المحافظات', 'all governorates') },
      { id: 'revenue', icon: 'bi-cash-coin', c: 'c-green', label: t('بنود الإيرادات', 'Revenue items'), list: C.revenue, years: C.years, base: function (y) { var s = C.summary.total_revenue; return s ? s.s[y] : null; }, baseName: t('الإيرادات العامة', 'total revenue') }
    ];
  }
  function share(o, y) { var b = kind().base(y), v = val(o.it, y); return v !== null && b ? v / b * 100 : null; }
  function rankOf(o, y) {
    var v = val(o.it, y); if (v === null) return null;
    return kind().list.filter(function (x) { return (x.s[y] || 0) > v; }).length + 1;
  }
  function growth(o, y) { var a = val(o.it, y - 1), b = val(o.it, y); return a && b !== null ? (b - a) / Math.abs(a) * 100 : null; }
  function cagr(o) { var ys = period().filter(function (y) { return val(o.it, y) > 0; }); if (ys.length < 2) return null; var a = val(o.it, ys[0]), b = val(o.it, ys[ys.length - 1]); return (Math.pow(b / a, 1 / (ys[ys.length - 1] - ys[0])) - 1) * 100; }
  function capShare(o, y) { var c = o.it.cur && o.it.cur[y], k = o.it.cap && o.it.cap[y]; return (c || k) ? (k || 0) / ((c || 0) + (k || 0)) * 100 : null; }
  function volatility(o) { var g = period().map(function (y) { return growth(o, y); }).filter(function (v) { return v !== null; }); var st = X.stats(g); return st ? st.sd : null; }
  function peak(o) { var best = null; period().forEach(function (y) { var v = val(o.it, y); if (v !== null && (!best || v > best.v)) best = { y: y, v: v }; }); return best; }
  function total(o) { return period().reduce(function (a, y) { return a + (val(o.it, y) || 0); }, 0); }

  /* ---------- set-up controls ---------- */
  function drawKinds() {
    $('cmKinds').innerHTML = KINDS.map(function (k) { return '<button type="button" role="tab" class="cm-kind ' + k.c + (k.id === S.k ? ' active' : '') + '" data-k="' + k.id + '" aria-selected="' + (k.id === S.k) + '"><i class="bi ' + k.icon + '"></i><span>' + k.label + '</span></button>'; }).join('');
  }
  function drawPick() {
    var K = kind(), y = S.to, list = K.list.slice().sort(function (a, b) { return (b.s[y] || 0) - (a.s[y] || 0); });
    var opt = function (it) { return '<option value="' + esc(it.key) + '"' + (S.items.indexOf(it.key) >= 0 ? ' disabled' : '') + '>' + esc(it.name) + (it.s[y] ? ' — ' + F.money(it.s[y]) : '') + '</option>'; };
    var html = '<option value="">' + t('— اختر —', '— choose —') + '</option>';
    if (K.group) {
      var groups = {}; list.forEach(function (it) { var g = K.group(it); (groups[g] = groups[g] || []).push(it); });
      html += Object.keys(groups).map(function (g) { return '<optgroup label="' + esc(g) + '">' + groups[g].map(opt).join('') + '</optgroup>'; }).join('');
    } else html += list.map(opt).join('');
    $('cmpPick').innerHTML = html; $('cmpPick').disabled = S.items.length >= MAX;
  }
  function drawPeriod() {
    var ys = years();
    if (!S.to || ys.indexOf(S.to) < 0) { var cap = +root.dataset.year; S.to = ys.filter(function (y) { return y <= cap; }).pop() || ys[ys.length - 1]; }
    if (!S.from || ys.indexOf(S.from) < 0 || S.from >= S.to) S.from = ys.filter(function (y) { return y <= S.to - 9; }).pop() || ys[0];
    var o = function (sel) { return ys.map(function (y) { return '<option value="' + y + '"' + (y === sel ? ' selected' : '') + '>' + y + (isEst(y) ? ' · ' + t('مقدر', 'est.') : '') + '</option>'; }).join(''); };
    $('cmFrom').innerHTML = o(S.from); $('cmTo').innerHTML = o(S.to);
  }
  function drawChips() {
    $('cmpChips').innerHTML = items().map(function (o) { return '<span class="cm-chip" style="--c:' + o.color + '"><i></i><b>' + esc(o.name) + '</b><button type="button" data-rm="' + esc(o.key) + '" aria-label="' + t('إزالة', 'Remove') + '"><i class="bi bi-x-lg"></i></button></span>'; }).join('') ||
      '<span class="cm-chip-empty">' + t('لم تُضف عناصر بعد', 'No items added yet') + '</span>';
    $('cmNote').textContent = S.items.length + ' / ' + MAX + ' · ' + S.from + ' – ' + S.to;
  }

  /* ---------- 1. head-to-head cards + verdict ---------- */
  function drawCards() {
    var y = S.to, sel = items(), K = kind(), mx = Math.max.apply(null, sel.map(function (o) { return val(o.it, y) || 0; }).concat([1]));
    $('cmYearLbl').textContent = y + (isEst(y) ? ' · ' + t('مقدر', 'estimate') : '');
    $('cmCards').innerHTML = sel.map(function (o) {
      var v = val(o.it, y), g = growth(o, y), c = cagr(o), r = rankOf(o, y), pk = peak(o), cs = K.mix ? capShare(o, y) : null;
      return '<article class="cm-cardx" style="--c:' + o.color + '">' +
        '<header><span class="dot"></span><h3>' + esc(o.name) + '</h3>' + (r ? '<span class="rk">#' + r + '<small>' + t(' من ', ' of ') + K.list.filter(function (x) { return x.s[y]; }).length + '</small></span>' : '') + '</header>' +
        '<div class="big">' + hm(v) + '</div><div class="bar"><span style="width:' + ((v || 0) / mx * 100).toFixed(1) + '%"></span></div>' +
        '<dl>' +
          '<div><dt>' + t('الحصة من ', 'Share of ') + K.baseName + '</dt><dd>' + hp(share(o, y), 2) + '</dd></div>' +
          '<div><dt>' + t('التغير عن ', 'Change on ') + (y - 1) + '</dt><dd class="' + (g > 0 ? 'up' : g < 0 ? 'down' : '') + '">' + hs(g) + '</dd></div>' +
          '<div><dt>' + t('النمو السنوي المركب ', 'CAGR ') + S.from + '–' + S.to + '</dt><dd class="' + (c > 0 ? 'up' : c < 0 ? 'down' : '') + '">' + hs(c) + '</dd></div>' +
          '<div><dt>' + t('أعلى قيمة في الفترة', 'Peak in the period') + '</dt><dd>' + (pk ? hm(pk.v) + ' <small>(' + pk.y + ')</small>' : '—') + '</dd></div>' +
          (K.mix ? '<div class="w"><dt>' + t('جارية / رأسمالية', 'Current / capital') + '</dt><dd><span class="mix"><span style="width:' + (cs === null ? 0 : 100 - cs).toFixed(1) + '%"></span></span><small>' + (cs === null ? '—' : hp(100 - cs, 0) + ' / ' + hp(cs, 0)) + '</small></dd></div>' : '') +
        '</dl></article>';
    }).join('');
    // verdict
    var lines = [];
    if (sel.length >= 2) {
      var byV = sel.slice().sort(function (a, b) { return (val(b.it, y) || 0) - (val(a.it, y) || 0); }), A = byV[0], B = byV[1], va = val(A.it, y), vb = val(B.it, y);
      if (va && vb) lines.push(t('في ', 'In ') + y + t('، تتقدّم ', ', ') + '<b>' + esc(A.name) + '</b>' + t(' بمخصصات ', ' leads with ') + hm(va) + t('، أي ', ', ') + '<b>' + bdi((va / vb).toFixed(1) + '×') + '</b>' + t(' مخصصات ', ' the allocation of ') + '<b>' + esc(B.name) + '</b>' + t(' (فرق ', ' (a gap of ') + hm(va - vb) + ').');
      var byC = sel.filter(function (o) { return cagr(o) !== null; }).sort(function (a, b) { return cagr(b) - cagr(a); });
      if (byC.length >= 2) lines.push(t('الأسرع نمواً خلال ', 'Fastest growth over ') + S.from + '–' + S.to + ': <b>' + esc(byC[0].name) + '</b> (' + hs(cagr(byC[0])) + t(' سنوياً)، والأبطأ ', ' a year); slowest: ') + '<b>' + esc(byC[byC.length - 1].name) + '</b> (' + hs(cagr(byC[byC.length - 1])) + ').');
      var gl = sel.map(function (o) { return { o: o, a: share(o, S.from), b: share(o, S.to) }; }).filter(function (x) { return x.a !== null && x.b !== null; }).sort(function (p, q) { return (q.b - q.a) - (p.b - p.a); });
      if (gl.length) lines.push(t('أكبر تحسّن في الحصة: ', 'Largest gain in share: ') + '<b>' + esc(gl[0].o.name) + '</b> ' + t('من ', 'from ') + hp(gl[0].a, 2) + t(' إلى ', ' to ') + hp(gl[0].b, 2) + '.');
      var vol = sel.map(function (o) { return { o: o, v: volatility(o) }; }).filter(function (x) { return x.v !== null; }).sort(function (p, q) { return p.v - q.v; });
      if (vol.length >= 2) lines.push(t('الأكثر استقراراً في النمو: ', 'Most stable growth: ') + '<b>' + esc(vol[0].o.name) + '</b>' + t('، والأكثر تذبذباً: ', '; most volatile: ') + '<b>' + esc(vol[vol.length - 1].o.name) + '</b>.');
      if (K.mix) { var cps = sel.map(function (o) { return { o: o, c: capShare(o, y) }; }).filter(function (x) { return x.c !== null; }).sort(function (p, q) { return q.c - p.c; }); if (cps.length >= 2) lines.push(t('أعلى حصة للإنفاق الرأسمالي: ', 'Highest capital share: ') + '<b>' + esc(cps[0].o.name) + '</b> (' + hp(cps[0].c, 1) + ').'); }
      if (isEst(y)) lines.push('<span class="muted">' + t('ملاحظة: أرقام ', 'Note: figures for ') + y + t(' مقدرة وقد تتغير.', ' are estimates and may change.') + '</span>');
    }
    $('cmLead').innerHTML = lines.length ? '<i class="bi bi-lightbulb"></i><span>' + lines[0] + '</span><button type="button" data-goto="glance">' + t('القراءة الكاملة', 'Full reading') + '</button>' : '';
    $('cmTabSum').innerHTML = sel.map(function (o) { return '<i style="background:' + o.color + '"></i>'; }).join('') + '<span>' + sel.length + ' ' + t(sel.length === 2 ? 'عنصران' : sel.length <= 10 ? 'عناصر' : 'عنصراً', sel.length === 1 ? 'item' : 'items') + ' · ' + S.from + '–' + S.to + '</span>';
    $('cmVerdict').innerHTML = lines.length ? '<h4><i class="bi bi-clipboard-data"></i> ' + t('قراءة المقارنة', 'Reading the comparison') + '</h4><ul>' + lines.map(function (l) { return '<li>' + l + '</li>'; }).join('') + '</ul>' : '';
  }

  /* ---------- 2. figures ---------- */
  function trendVal(o, y) {
    var v = val(o.it, y); if (v === null) return null;
    if (S.tr === 'share') { var s = share(o, y); return s === null ? null : +s.toFixed(2); }
    if (S.tr === 'index') { var b0 = period().map(function (yy) { return val(o.it, yy); }).filter(function (x) { return x; })[0]; return b0 ? +(v / b0 * 100).toFixed(1) : null; }
    return v;
  }
  function fmtTr(v) { return v === null || v === undefined ? '—' : S.tr === 'share' ? pct(v, 2) : S.tr === 'index' ? v.toFixed(1) : money(v); }
  function drawTrend() {
    var ys = period(), sel = items(), est = ys.filter(isEst);
    $('trSub').textContent = { value: t('بالدينار الأردني', 'JOD'), index: t('سنة الأساس ', 'Base year ') + S.from + ' = 100', share: t('النسبة من ', 'Share of ') + kind().baseName }[S.tr];
    GBD.mount('#cmTrend', function (b) {
      return GBD.merge(b, { legend: { show: true, top: 0, type: 'scroll', textStyle: { color: b._ink2 } }, grid: { top: 44, left: RTL ? 78 : 14, right: RTL ? 14 : 78, bottom: 8, containLabel: true },
        tooltip: { trigger: 'axis', formatter: function (ps) { return '<b>' + ps[0].axisValue + (isEst(+ps[0].axisValue) ? ' · ' + t('مقدر', 'estimate') : '') + '</b>' + ps.map(function (p) { return GBD.tipRow(p.color, p.seriesName, fmtTr(p.value)); }).join(''); } },
        xAxis: catX(b, ys), yAxis: axisY(b, S.tr === 'share' ? function (v) { return v + '%'; } : S.tr === 'index' ? function (v) { return v; } : null),
        series: sel.map(function (o, i) {
          var s = { name: o.name, type: 'line', smooth: .25, symbolSize: 7, lineStyle: { width: 3, color: o.color }, itemStyle: { color: o.color }, data: ys.map(function (y) { return trendVal(o, y); }),
            endLabel: { show: true, formatter: function (p) { return fmtTr(p.value); }, color: o.color, fontWeight: 700, fontSize: 11 },
            label: { show: b._show && ys.length <= 8, position: 'top', fontSize: 10, color: b._ink2, formatter: function (p) { return S.tr === 'value' ? GBD.short(p.value) : S.tr === 'share' ? p.value.toFixed(1) + '%' : p.value.toFixed(0); } },
            labelLayout: { hideOverlap: true } };
          if (i === 0 && est.length) s.markArea = { silent: true, itemStyle: { color: 'rgba(201,161,59,.07)' }, label: { show: true, position: 'insideTop', color: '#a8842a', fontSize: 11 }, data: [[{ name: t('تقديرات', 'Estimates'), xAxis: String(est[0]) }, { xAxis: String(est[est.length - 1]) }]] };
          if (S.tr === 'index' && i === 0) s.markLine = { silent: true, symbol: 'none', lineStyle: { color: b._ink3, type: 'dashed' }, label: { formatter: '100', color: b._ink3 }, data: [{ yAxis: 100 }] };
          return s;
        }) });
    }, { values: false });
  }
  function drawSnap() {
    var y = S.to, sel = items().slice().sort(function (a, b) { return (val(a.it, y) || 0) - (val(b.it, y) || 0); }), mx = Math.max.apply(null, sel.map(function (o) { return val(o.it, y) || 0; }).concat([1]));
    $('snapTitle').textContent = t('المقارنة في ', 'Compared in ') + y;
    GBD.mount('#cmSnap', function (b) {
      return GBD.merge(b, { legend: { show: false }, grid: { top: 8, bottom: 8, left: 10, right: 10, containLabel: true },
        tooltip: { trigger: 'item', formatter: function (p) { var o = sel[p.dataIndex]; return '<b>' + esc(o.name) + '</b>' + GBD.tipRow(o.color, y, money(p.value)) + GBD.tipRow(o.color, t('من الأكبر', 'of the largest'), pct(p.value / mx * 100, 0)); } },
        xAxis: GBD.merge(GBD.axisCommon(b), { type: 'value', inverse: RTL, max: mx * 1.42, axisLabel: { show: false }, splitLine: { show: false } }),
        yAxis: GBD.merge(GBD.axisCommon(b), { type: 'category', position: RTL ? 'right' : 'left', data: sel.map(function (o) { return o.name; }), axisLabel: { width: 150, overflow: 'break', lineHeight: 15, color: b._ink, fontSize: 11 } }),
        series: [{ type: 'bar', barWidth: '50%', barMaxWidth: 46, data: sel.map(function (o) { return { value: val(o.it, y), itemStyle: { color: o.color, borderRadius: RTL ? [6, 0, 0, 6] : [0, 6, 6, 0] } }; }),
          label: { show: true, position: RTL ? 'left' : 'right', color: b._ink, fontWeight: 700, fontSize: 11, formatter: function (p) { return F.money(p.value) + '\n{s|' + (p.value === mx ? t('الأكبر', 'largest') : pct(p.value / mx * 100, 0) + t(' من الأكبر', ' of top')) + '}'; }, rich: { s: { color: b._ink3, fontSize: 10, fontWeight: 400 } } } }] });
    }, { values: false });
  }
  function drawGrowth() {
    var ys = period().slice(1), sel = items();
    GBD.mount('#cmGrowth', function (b) {
      return GBD.merge(b, { legend: { show: true, top: 0, type: 'scroll', textStyle: { color: b._ink2 } }, grid: { top: 40, left: 14, right: 14, bottom: 8, containLabel: true },
        tooltip: { trigger: 'axis', formatter: function (ps) { return '<b>' + ps[0].axisValue + '</b>' + ps.map(function (p) { return GBD.tipRow(p.color, p.seriesName, sPct(p.value)); }).join(''); } },
        xAxis: catX(b, ys), yAxis: axisY(b, function (v) { return v + '%'; }),
        series: sel.map(function (o) { return { name: o.name, type: 'bar', barMaxWidth: 16, itemStyle: { color: o.color, borderRadius: 3 }, data: ys.map(function (y) { var g = growth(o, y); return g === null ? null : +g.toFixed(1); }),
          markLine: { silent: true, symbol: 'none', lineStyle: { color: b._ink3 }, label: { show: false }, data: [{ yAxis: 0 }] } }; }) });
    }, { values: false });
  }
  function drawGap() {
    var sel = items(), ys = period();
    if (sel.length < 2) { GBD.mount('#cmGap', function (b) { return GBD.merge(b, { title: { text: t('أضف عنصراً ثانياً', 'Add a second item'), left: 'center', top: 'middle', textStyle: { color: b._ink3, fontSize: 13, fontWeight: 400 } } }); }, { values: false }); return; }
    var A = sel[0], B = sel[1];
    $('gapTitle').textContent = t('الفجوة: ', 'Gap: ') + A.name + ' − ' + B.name;
    $('gapSub').textContent = t('موجب = الأول أكبر · سالب = الثاني أكبر', 'Positive = first is larger · negative = second is larger');
    GBD.mount('#cmGap', function (b) {
      return GBD.merge(b, { legend: { show: false }, grid: { top: 18, left: 14, right: 14, bottom: 8, containLabel: true },
        tooltip: { trigger: 'axis', formatter: function (ps) { var y = +ps[0].axisValue; return '<b>' + y + '</b>' + GBD.tipRow(A.color, A.name, money(val(A.it, y))) + GBD.tipRow(B.color, B.name, money(val(B.it, y))) + GBD.tipRow(b._ink3, t('الفرق', 'Gap'), money(ps[0].value)); } },
        xAxis: catX(b, ys), yAxis: axisY(b),
        series: [{ type: 'bar', barMaxWidth: 26, data: ys.map(function (y) { var a = val(A.it, y), c = val(B.it, y); var d = a !== null && c !== null ? a - c : null; return { value: d, itemStyle: { color: d >= 0 ? A.color : B.color, borderRadius: d >= 0 ? [4, 4, 0, 0] : [0, 0, 4, 4] } }; }),
          label: { show: b._show && ys.length <= 12, position: 'top', fontSize: 10, color: b._ink2, formatter: function (p) { return p.value === null ? '' : GBD.axisMoney(p.value); } } }] });
    }, { values: false });
  }
  function drawMix() {
    var K = kind(), y = S.to, sel = items();
    $('mixCol').hidden = !K.mix; if (!K.mix) return;
    $('mixSub').textContent = y + ' · ' + t('النسبة من إجمالي كل عنصر', 'Share of each item’s total');
    GBD.mount('#cmMix', function (b) {
      var rows = sel.map(function (o) { var c = o.it.cur && o.it.cur[y] || 0, k = o.it.cap && o.it.cap[y] || 0, tt = c + k; return { o: o, c: tt ? c / tt * 100 : null, k: tt ? k / tt * 100 : null, cv: c, kv: k }; });
      return GBD.merge(b, { legend: { show: true, top: 0, textStyle: { color: b._ink2 } }, grid: { top: 36, left: 10, right: 16, bottom: 8, containLabel: true },
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: function (ps) { var r = rows[ps[0].dataIndex]; return '<b>' + esc(r.o.name) + '</b>' + GBD.tipRow('#3d7ec9', t('جارية', 'Current'), money(r.cv) + ' · ' + pct(r.c, 0)) + GBD.tipRow('#c9a13b', t('رأسمالية', 'Capital'), money(r.kv) + ' · ' + pct(r.k, 0)); } },
        xAxis: GBD.merge(GBD.axisCommon(b), { type: 'value', max: 100, inverse: RTL, axisLabel: { formatter: '{value}%' } }),
        yAxis: GBD.merge(GBD.axisCommon(b), { type: 'category', position: RTL ? 'right' : 'left', inverse: true, data: rows.map(function (r) { return r.o.name; }), axisLabel: { width: 150, overflow: 'break', lineHeight: 15, color: b._ink, fontSize: 11 } }),
        series: [['c', t('جارية', 'Current'), '#3d7ec9'], ['k', t('رأسمالية', 'Capital'), '#c9a13b']].map(function (s) {
          return { name: s[1], type: 'bar', stack: 'm', barWidth: '52%', itemStyle: { color: s[2] }, data: rows.map(function (r) { return r[s[0]] === null ? null : +r[s[0]].toFixed(1); }),
            label: { show: true, color: '#fff', fontWeight: 700, fontSize: 11, textBorderColor: 'rgba(0,0,0,.35)', textBorderWidth: 2, formatter: function (p) { return p.value >= 9 ? p.value.toFixed(0) + '%' : ''; } } }; }) });
    }, { values: false });
  }
  function drawRank() {
    var ys = period(), sel = items(), K = kind(), worst = 1;
    var data = sel.map(function (o) { return ys.map(function (y) { var r = rankOf(o, y); if (r > worst) worst = r; return r; }); });
    $('rankSub').textContent = t('بين جميع ', 'Among all ') + K.label + t(' · 1 = الأكبر', ' · 1 = largest');
    GBD.mount('#cmRank', function (b) {
      return GBD.merge(b, { legend: { show: true, top: 0, type: 'scroll', textStyle: { color: b._ink2 } }, grid: { top: 40, left: RTL ? 40 : 14, right: RTL ? 14 : 40, bottom: 8, containLabel: true },
        tooltip: { trigger: 'axis', formatter: function (ps) { return '<b>' + ps[0].axisValue + '</b>' + ps.map(function (p) { return GBD.tipRow(p.color, p.seriesName, p.value ? '#' + p.value : '—'); }).join(''); } },
        xAxis: catX(b, ys), yAxis: GBD.merge(GBD.axisCommon(b), { type: 'value', inverse: true, min: 1, max: Math.max(worst + 1, 4), minInterval: 1, position: RTL ? 'right' : 'left', axisLabel: { formatter: '#{value}' } }),
        series: sel.map(function (o, i) { return { name: o.name, type: 'line', step: false, smooth: .2, symbolSize: 10, lineStyle: { width: 3, color: o.color }, itemStyle: { color: o.color }, data: data[i],
          endLabel: { show: true, formatter: function (p) { return '#' + p.value; }, color: o.color, fontWeight: 800 } }; }) });
    }, { values: false });
  }
  function drawRadar() {
    var sel = items(), y = S.to, K = kind();
    var ind = [
      { k: 'size', name: t('الحجم', 'Size'), f: function (o) { return val(o.it, y); } },
      { k: 'share', name: t('الحصة', 'Share'), f: function (o) { return share(o, y); } },
      { k: 'yoy', name: t('النمو الأخير', 'Latest growth'), f: function (o) { return growth(o, y); }, shift: true },
      { k: 'cagr', name: t('النمو المركب', 'CAGR'), f: function (o) { return cagr(o); }, shift: true },
      { k: 'stab', name: t('الاستقرار', 'Stability'), f: function (o) { var v = volatility(o); return v === null ? null : 1 / (1 + v); } }
    ];
    if (K.mix) ind.push({ k: 'cap', name: t('الحصة الرأسمالية', 'Capital share'), f: function (o) { return capShare(o, y); } });
    var norm = ind.map(function (d) {
      var vs = sel.map(d.f), ok = vs.filter(function (v) { return v !== null; }), lo = d.shift ? Math.min.apply(null, ok.concat([0])) : 0, hi = Math.max.apply(null, ok.concat([lo + 1e-9]));
      return vs.map(function (v) { return v === null ? 0 : Math.round((v - lo) / ((hi - lo) || 1) * 100); });
    });
    GBD.mount('#cmRadar', function (b) {
      return GBD.merge(b, { legend: { show: true, bottom: 0, type: 'scroll', textStyle: { color: b._ink2 } },
        tooltip: { trigger: 'item', formatter: function (p) { var o = sel[p.dataIndex]; return '<b>' + esc(o.name) + '</b>' + ind.map(function (d, j) { var raw = d.f(o); return GBD.tipRow(o.color, d.name, (d.k === 'size' ? money(raw) : d.k === 'stab' ? (raw === null ? '—' : norm[j][p.dataIndex] + '/100') : d.k === 'share' || d.k === 'cap' ? pct(raw, 1) : sPct(raw))); }).join(''); } },
        radar: { center: ['50%', '48%'], radius: '62%', indicator: ind.map(function (d) { return { name: d.name, max: 100 }; }), axisName: { color: b._ink, fontWeight: 700, fontSize: 11 }, splitLine: { lineStyle: { color: b._line } }, splitArea: { areaStyle: { color: ['transparent'] } }, axisLine: { lineStyle: { color: b._line } } },
        series: [{ type: 'radar', symbolSize: 6, data: sel.map(function (o, i) { return { name: o.name, value: ind.map(function (_, j) { return norm[j][i]; }), lineStyle: { color: o.color, width: 2.5 }, itemStyle: { color: o.color }, areaStyle: { color: o.color, opacity: .12 } }; }) }] });
    }, { values: false });
  }
  function drawCum() {
    var sel = items(), n = period().length;
    $('cumSub').textContent = S.from + ' – ' + S.to + ' · ' + n + t(' سنوات', ' years');
    GBD.mount('#cmCum', function (b) {
      var rows = sel.map(function (o) { var tt = total(o), k = period().filter(function (y) { return val(o.it, y) !== null; }).length; return { o: o, tot: tt, avg: k ? tt / k : null }; });
      return GBD.merge(b, { legend: { show: false }, grid: { top: 46, left: 14, right: 14, bottom: 8, containLabel: true },
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: function (ps) { var r = rows[ps[0].dataIndex]; return '<b>' + esc(r.o.name) + '</b>' + GBD.tipRow(r.o.color, t('المجموع', 'Total'), money(r.tot)) + GBD.tipRow(b._ink3, t('المتوسط السنوي', 'Annual average'), money(r.avg)); } },
        xAxis: GBD.merge(GBD.axisCommon(b), { type: 'category', inverse: RTL, data: rows.map(function (r) { return r.o.name; }), axisLabel: { interval: 0, width: 110, overflow: 'break', color: b._ink, fontSize: 11 } }),
        yAxis: axisY(b),
        series: [{ name: t('المجموع خلال الفترة', 'Total in the period'), type: 'bar', barMaxWidth: 48, data: rows.map(function (r) { return { value: r.tot, itemStyle: { color: r.o.color, borderRadius: [6, 6, 0, 0] } }; }),
            label: { show: true, position: 'top', color: b._ink, fontWeight: 700, fontSize: 12, lineHeight: 17, formatter: function (p) { var r = rows[p.dataIndex]; return F.money(p.value) + '\n{s|' + t('متوسط سنوي ', 'annual avg ') + F.money(r.avg) + '}'; }, rich: { s: { color: b._ink3, fontSize: 10, fontWeight: 400 } } } }] });
    }, { values: false });
  }

  /* ---------- 3. tables ---------- */
  var MATRIX = [];
  function drawMatrix() {
    var y = S.to, sel = items(), K = kind();
    var rows = [
      [t('القيمة في ', 'Value in ') + y, function (o) { return val(o.it, y); }, hm, true],
      [t('الحصة من ', 'Share of ') + K.baseName, function (o) { return share(o, y); }, function (v) { return hp(v, 2); }, true],
      [t('الترتيب بين ', 'Rank among ') + K.label, function (o) { return rankOf(o, y); }, function (v) { return v ? '#' + v : '—'; }, false],
      [t('التغير عن ', 'Change on ') + (y - 1), function (o) { return growth(o, y); }, hs, true],
      [t('النمو السنوي المركب', 'CAGR') + ' ' + S.from + '–' + S.to, cagr, hs, true],
      [t('القيمة في ', 'Value in ') + S.from, function (o) { return val(o.it, S.from); }, hm, true],
      [t('مجموع الفترة', 'Total over the period'), total, hm, true],
      [t('أعلى قيمة', 'Peak value'), function (o) { var p = peak(o); return p ? p.v : null; }, hm, true],
      [t('سنة الذروة', 'Peak year'), function (o) { var p = peak(o); return p ? p.y : null; }, function (v) { return v || '—'; }, null],
      [t('تذبذب النمو (انحراف معياري)', 'Growth volatility (std. dev.)'), volatility, function (v) { return v === null ? '—' : bdi(v.toFixed(1)) + ' ' + t('نقطة', 'pts'); }, false]
    ];
    if (K.mix) rows.push([t('الحصة الرأسمالية', 'Capital share'), function (o) { return capShare(o, y); }, function (v) { return hp(v, 1); }, true]);
    MATRIX = { header: [t('المؤشر', 'Indicator')].concat(sel.map(function (o) { return o.name; })), rows: [] };
    $('cmMatrix').querySelector('thead').innerHTML = '<tr><th><button type="button" tabindex="-1">' + t('المؤشر', 'Indicator') + '</button></th>' + sel.map(function (o) { return '<th class="r"><button type="button" tabindex="-1"><span class="cmp-dot" style="background:' + o.color + '"></span>' + esc(o.name) + '</button></th>'; }).join('') + '</tr>';
    $('cmMatrix').querySelector('tbody').innerHTML = rows.map(function (r) {
      var vs = sel.map(function (o) { return r[1](o); }), ok = vs.filter(function (v) { return v !== null && v !== undefined; });
      var best = r[3] === null || ok.length < 2 ? null : r[3] ? Math.max.apply(null, ok) : Math.min.apply(null, ok);
      MATRIX.rows.push([r[0]].concat(vs.map(function (v) { return v === null || v === undefined ? null : typeof v === 'number' ? +v.toFixed(2) : v; })));
      return '<tr><td class="et-ent"><b>' + r[0] + '</b></td>' + vs.map(function (v) { return '<td class="r' + (best !== null && v === best ? ' best' : '') + '">' + r[2](v) + '</td>'; }).join('') + '</tr>';
    }).join('');
  }
  var ANNUAL = [];
  function drawAnnual() {
    var ys = period(), sel = items();
    document.querySelector('#cmpTable thead').innerHTML = '<tr><th class="cmp-y"><button type="button" tabindex="-1">' + t('السنة', 'Year') + '</button></th>' + sel.map(function (o) { return '<th class="r cmp-h"><button type="button" tabindex="-1"><span class="cmp-dot" style="background:' + o.color + '"></span>' + esc(o.name) + '</button></th>'; }).join('') + '</tr>';
    ANNUAL = { header: [t('السنة', 'Year')].concat(sel.map(function (o) { return o.name; })), rows: [] };
    document.querySelector('#cmpTable tbody').innerHTML = ys.slice().reverse().map(function (y) {
      ANNUAL.rows.push([y + (isEst(y) ? ' *' : '')].concat(sel.map(function (o) { return val(o.it, y); })));
      return '<tr><td class="cmp-y num fw-bold">' + y + (isEst(y) ? ' *' : '') + '</td>' + sel.map(function (o) {
        var v = val(o.it, y), g = growth(o, y);
        return '<td class="r num">' + hm(v) + (g !== null ? ' <small class="chg ' + (g >= 0 ? 'up' : 'down') + '">' + (g >= 0 ? '▲' : '▼') + ' ' + Math.abs(g).toFixed(1) + '%' + '</small>' : '') + '</td>'; }).join('') + '</tr>';
    }).join('');
    ANNUAL.rows.reverse();
    // notes on chapters merged under a new code
    var nb = $('cmpNotes'); nb.innerHTML = '';
    if (S.k === 'chapters') sel.forEach(function (o) { GBD.api('entity/' + o.key).then(function (d) { if (d && d.note) nb.insertAdjacentHTML('beforeend', '<div><i class="bi bi-info-circle"></i> <b>' + esc(o.name) + ':</b> ' + esc(d.note) + '</div>'); }).catch(function () { }); });
  }

  /* ---------- state ---------- */
  function writeUrl() { var u = new URL(location.href); u.searchParams.set('k', S.k); u.searchParams.set('c', S.items.join(',')); u.searchParams.set('from', S.from); u.searchParams.set('to', S.to); u.searchParams.set('v', PANE); history.replaceState(null, '', u); }
  function render() {
    drawKinds(); drawPeriod(); drawPick(); drawChips();
    var has = S.items.length > 0;
    $('cmBody').hidden = !has; $('cmEmpty').hidden = has;
    writeUrl(); if (!has) return;
    drawCards(); drawTrend(); drawSnap(); drawGrowth(); drawGap(); drawMix(); drawRank(); drawRadar(); drawCum(); drawMatrix(); drawAnnual();
  }
  var PANE = 'charts';
  function showPane(p) {
    PANE = p;
    document.querySelectorAll('#cmTabs [data-pane]').forEach(function (b) { var on = b.dataset.pane === p; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); });
    document.querySelectorAll('.cm-pane').forEach(function (el) { el.hidden = el.dataset.pane !== p; });
    if (p === 'charts') setTimeout(function () { document.querySelectorAll('.cm-pane[data-pane="charts"] [_echarts_instance_]').forEach(function (el) { var i = echarts.getInstanceByDom(el); if (i) i.resize(); }); }, 30);
    writeUrl();
  }
  document.addEventListener('gbd:print-prep', function () {
    document.querySelectorAll('.cm-pane').forEach(function (el) { el.hidden = false; });
    document.querySelectorAll('.cm-pane [_echarts_instance_]').forEach(function (el) { var i = echarts.getInstanceByDom(el); if (i) i.resize(); });
  });
  document.addEventListener('gbd:print-done', function () { showPane(PANE); });
  function topN(n) { var y = S.to, K = kind(); S.items = K.list.slice().sort(function (a, b) { return (b.s[y] || 0) - (a.s[y] || 0); }).slice(0, n).map(function (x) { return x.key; }); }
  function bind() {
    $('cmKinds').addEventListener('click', function (e) { var b = e.target.closest('[data-k]'); if (!b || b.dataset.k === S.k) return; S.k = b.dataset.k; S.from = S.to = null; drawPeriod(); topN(3); render(); });
    $('cmpPick').addEventListener('change', function () { var v = this.value; if (v && S.items.indexOf(v) < 0 && S.items.length < MAX) { S.items.push(v); render(); } this.value = ''; });
    $('cmpChips').addEventListener('click', function (e) { var b = e.target.closest('[data-rm]'); if (b) { S.items = S.items.filter(function (k) { return k !== b.dataset.rm; }); render(); } });
    $('cmQuick').addEventListener('click', function (e) { var b = e.target.closest('[data-q]'); if (!b) return; var n = +b.dataset.q; if (n) topN(n); else S.items = []; render(); });
    $('cmFrom').addEventListener('change', function () { S.from = +this.value; if (S.from >= S.to) S.to = years().filter(function (y) { return y > S.from; })[0] || S.from; render(); });
    $('cmTo').addEventListener('change', function () { S.to = +this.value; if (S.from >= S.to) S.from = years().filter(function (y) { return y < S.to; }).pop() || S.to; render(); });
    $('cmTabs').addEventListener('click', function (e) { var b = e.target.closest('[data-pane]'); if (b) showPane(b.dataset.pane); });
    $('trMode').addEventListener('seg:change', function (e) { S.tr = e.detail; drawTrend(); });
    root.addEventListener('click', function (e) { var g = e.target.closest('[data-goto]'); if (g) showPane(g.dataset.goto); });
    root.addEventListener('click', function (e) { var b = e.target.closest('[data-cpng]'); if (b) X.png('#' + b.dataset.cpng, 'gbd-compare-' + b.dataset.cpng.slice(2).toLowerCase()); });
    $('cmXls').addEventListener('click', function () {
      var sel = items(), lbl = kind().label;
      X.xls([
        { name: t('المؤشرات', 'Indicators'), title: t('مقارنة: ', 'Comparison: ') + sel.map(function (o) { return o.name; }).join(' · ') + ' (' + S.from + '–' + S.to + ')', header: MATRIX.header, rows: MATRIX.rows, note: t('المصدر: دائرة الموازنة العامة', 'Source: General Budget Department') },
        { name: t('القيم السنوية', 'Annual values'), title: lbl, header: ANNUAL.header, rows: ANNUAL.rows, note: t('* أرقام مقدرة', '* estimated figures') },
        { name: t('النمو السنوي', 'Annual growth'), header: [t('السنة', 'Year')].concat(sel.map(function (o) { return o.name; })), rows: period().slice(1).map(function (y) { return [y].concat(sel.map(function (o) { var g = growth(o, y); return g === null ? null : +g.toFixed(2); })); }) },
        { name: t('الحصة', 'Share'), header: [t('السنة', 'Year')].concat(sel.map(function (o) { return o.name; })), rows: period().map(function (y) { return [y].concat(sel.map(function (o) { var s = share(o, y); return s === null ? null : +s.toFixed(3); })); }) },
        { name: t('إعدادات المقارنة', 'Settings'), header: [t('البند', 'Item'), t('القيمة', 'Value')], rows: [[t('نوع المقارنة', 'Comparison type'), lbl], [t('الفترة', 'Period'), S.from + ' – ' + S.to], [t('العناصر', 'Items'), sel.map(function (o) { return o.name; }).join(' · ')], [t('الرابط', 'Link'), location.href], [t('تاريخ التصدير', 'Exported on'), new Date().toISOString().slice(0, 10)]] }
      ], 'gbd-compare-' + S.k);
    });
    $('cmCsv').addEventListener('click', function () { X.csv(ANNUAL.header, ANNUAL.rows, 'gbd-compare-' + S.k); });
    $('cmLink').addEventListener('click', function () { (navigator.clipboard ? navigator.clipboard.writeText(location.href) : Promise.reject()).then(function () { toast(t('تم نسخ رابط المقارنة', 'Comparison link copied')); }, function () { prompt(t('انسخ الرابط', 'Copy the link'), location.href); }); });
  }

  X.load().then(function (cube) {
    C = cube; buildKinds();
    var q = new URL(location.href).searchParams;
    if (q.get('k') && KINDS.some(function (k) { return k.id === q.get('k'); })) S.k = q.get('k');
    var K = kind(), keys = K.list.map(function (x) { return x.key; });
    S.items = (q.get('c') || '').split(',').filter(function (k) { return keys.indexOf(k) >= 0; }).slice(0, MAX);
    if (q.get('from')) S.from = +q.get('from'); if (q.get('to')) S.to = +q.get('to');
    drawPeriod();
    if (!q.get('c')) { if (S.k === 'chapters') S.items = ['2503', '2701'].filter(function (k) { return keys.indexOf(k) >= 0; }); else topN(3); }
    if (['charts', 'glance', 'tables'].indexOf(q.get('v')) >= 0) PANE = q.get('v');
    bind(); render(); showPane(PANE); root.classList.add('ready');
  }).catch(function (e) { console.error(e); root.insertAdjacentHTML('afterbegin', '<div class="alert alert-warning">' + t('تعذر تحميل البيانات', 'Could not load the data') + '</div>'); });
})();
