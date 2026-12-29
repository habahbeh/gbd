/* Report & chart builder: choose data → items → period → measure → chart → options.
   Everything is computed in the browser from the explorer cube; every view exports. */
(function () {
  'use strict';
  var X = window.GBX, t = X.t, EN = X.EN, F = window.GBDfmt, RTL = GBD.RTL, PAL = X.PAL;
  var root = document.getElementById('bd'); if (!root) return;
  var C, DS, B = { mode: 'simple', ds: 'sectors', items: [], from: null, to: null, m: 'value', c: 'rank', v: true, l: true, s: 'desc', u: 'auto', title: '' };
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  var CHARTS = [
    { id: 'rank', icon: 'bi-bar-chart-steps', ar: 'ترتيب (أعمدة أفقية)', en: 'Ranking (horizontal bars)', kind: 'snap' },
    { id: 'bar', icon: 'bi-bar-chart', ar: 'أعمدة عبر السنوات', en: 'Bars over the years', kind: 'time' },
    { id: 'line', icon: 'bi-graph-up', ar: 'اتجاه (خطي)', en: 'Trend (line)', kind: 'time' },
    { id: 'area', icon: 'bi-layers', ar: 'مساحي مكدس', en: 'Stacked area', kind: 'time' },
    { id: 'stack', icon: 'bi-bar-chart-line', ar: 'أعمدة مكدسة', en: 'Stacked bars', kind: 'time' },
    { id: 'stack100', icon: 'bi-percent', ar: 'تركيب نسبي 100%', en: '100% composition', kind: 'time', pro: true },
    { id: 'treemap', icon: 'bi-grid-1x2', ar: 'مربعات الحجم', en: 'Treemap', kind: 'snap' },
    { id: 'tree', icon: 'bi-diagram-3', ar: 'شجرة التفكيك', en: 'Decomposition tree', kind: 'snap' },
    { id: 'waterfall', icon: 'bi-bar-chart-steps', ar: 'شلال التغير', en: 'Change waterfall', kind: 'pair' },
    { id: 'dumbbell', icon: 'bi-arrow-left-right', ar: 'مقارنة سنتين', en: 'Two-year comparison', kind: 'pair' },
    { id: 'heatmap', icon: 'bi-grid-3x3', ar: 'خريطة حرارية', en: 'Heatmap', kind: 'time', pro: true },
    { id: 'scatter', icon: 'bi-bullseye', ar: 'الحجم مقابل النمو', en: 'Size vs growth', kind: 'pair', pro: true },
    { id: 'table', icon: 'bi-table', ar: 'جدول', en: 'Table', kind: 'time' }
  ];
  var TEMPLATES = [
    { icon: 'bi-pie-chart', c: '#0f7c7a', ar: 'أين تذهب أموال الموازنة؟', en: 'Where does the money go?', s: { ds: 'sectors', items: [], c: 'treemap', m: 'value', range: 'last' } },
    { icon: 'bi-cash-coin', c: '#2f7d4c', ar: 'من أين تأتي الإيرادات؟', en: 'Where does revenue come from?', s: { ds: 'revenue', items: [], c: 'stack100', m: 'value', range: 'all', mode: 'pro' } },
    { icon: 'bi-graph-down-arrow', c: '#b5443d', ar: 'كيف تغيّر العجز عبر السنوات؟', en: 'How has the deficit changed?', s: { ds: 'summary', items: ['deficit_after', 'deficit_before'], c: 'line', m: 'value', range: 'all' } },
    { icon: 'bi-bar-chart-steps', c: '#c9a13b', ar: 'ما الذي حرّك نمو النفقات؟', en: 'What drove spending growth?', s: { ds: 'sectors', items: [], c: 'waterfall', m: 'value', range: '5' } },
    { icon: 'bi-diagram-3', c: '#3d7ec9', ar: 'شجرة الموازنة من الأعلى للتفاصيل', en: 'The budget tree, top to detail', s: { ds: 'chapters', items: [], c: 'tree', m: 'value', range: 'last' } },
    { icon: 'bi-arrow-left-right', c: '#8a5fb0', ar: 'قارن وزارتين عبر الزمن', en: 'Compare two ministries over time', s: { ds: 'chapters', items: ['2701', '2503'], c: 'line', m: 'value', range: 'all' } },
    { icon: 'bi-lightning-charge', c: '#d9734a', ar: 'أسرع الوزارات نمواً', en: 'Fastest-growing ministries', s: { ds: 'chapters', items: [], c: 'scatter', m: 'value', range: '5', mode: 'pro' } },
    { icon: 'bi-grid-3x3', c: '#14213d', ar: 'القطاعات عبر السنوات (خريطة حرارية)', en: 'Sectors across the years (heatmap)', s: { ds: 'sectors', items: [], c: 'heatmap', m: 'growth', range: 'all', mode: 'pro' } }
  ];

  /* ---------- what may be combined: a chart or measure that would mislead is not offered ---------- */
  var TIME_ONLY_MEASURES = ['growth', 'index', 'diff'];
  function measureBlock(m) {
    var d = ds();
    if (d.percent && (m === 'share' || m === 'growth' || m === 'index')) return t('هذه البيانات نسب مئوية بالفعل؛ استخدم القيمة أو الفرق بالنقاط.', 'These figures are already percentages; use value or the change in points.');
    if (d.id === 'summary' && m === 'share') return t('المؤشرات الرئيسية مختلفة الطبيعة (إيرادات ونفقات وعجز) ولا يصح حساب حصصها من مجموع واحد.', 'The main indicators differ in kind (revenue, spending, deficit), so shares of one total are meaningless.');
    return '';
  }
  function chartBlock(c) {
    var d = ds(), def = CHARTS.filter(function (x) { return x.id === c; })[0];
    if (B.mode !== 'pro' && def.pro) return t('متاح في الوضع المتقدم', 'Available in advanced mode');
    var additive = !d.percent && d.id !== 'summary';
    if (!additive && ['area', 'stack', 'stack100', 'treemap', 'waterfall'].indexOf(c) >= 0) return d.percent ? t('النسب المئوية لا تُجمع فوق بعضها؛ استخدم الخطي أو الأعمدة.', 'Percentages cannot be stacked or summed; use line or bars.') : t('المؤشرات الرئيسية لا تُجمع فوق بعضها (الإيرادات والنفقات والعجز ليست أجزاء من كل واحد).', 'The main indicators are not parts of one whole, so they cannot be stacked.');
    if (d.percent && (c === 'tree' || c === 'scatter')) return t('غير مناسب للنسب المئوية.', 'Not suitable for percentages.');
    if (TIME_ONLY_MEASURES.indexOf(B.m) >= 0 && def.kind !== 'time' && c !== 'rank') return t('المقياس المختار يُعرض عبر الزمن؛ اختر «القيمة» لهذا الشكل.', 'The chosen measure works over time; choose “Value” for this chart.');
    if (B.m === 'share' && (c === 'stack100' || c === 'treemap')) return t('هذا الشكل يعرض الحصص بنفسه؛ اختر «القيمة».', 'This chart already shows shares; choose “Value”.');
    return '';
  }
  function enforce() {
    var note = '';
    if (measureBlock(B.m)) { B.m = 'value'; note = t('تم التحويل إلى «القيمة» لأن المقياس السابق لا يناسب هذه البيانات.', 'Switched to “Value”: the previous measure does not suit this data.'); }
    if (chartBlock(B.c)) { var prev = B.c, alt = ['line', 'bar', 'rank', 'table'].filter(function (c) { return !chartBlock(c); })[0] || 'table'; B.c = alt; note = (note ? note + ' ' : '') + t('تم تغيير الشكل إلى «', 'Chart changed to “') + (EN ? chartDef().en : chartDef().ar) + t('» لأن الشكل السابق لا يناسب هذا الاختيار.', '” because the previous one does not suit this choice.'); }
    return note;
  }

  /* ---------- helpers ---------- */
  function ds() { return DS.filter(function (d) { return d.id === B.ds; })[0] || DS[0]; }
  function yearsWithData(d) { return C.years.filter(function (y) { return d.items.some(function (it) { return it.s[y] !== undefined && it.s[y] !== null; }); }); }
  function rangeYears() { var d = ds(), ys = yearsWithData(d); return ys.filter(function (y) { return y >= B.from && y <= B.to; }); }
  function isEst(y) { return C.ytype[y] && C.ytype[y] !== 'actual'; }
  function chartDef() { return CHARTS.filter(function (c) { return c.id === B.c; })[0]; }
  function pctMeasure() { return B.m === 'share' || B.m === 'growth' || ds().percent; }
  function colorOf(i) { return PAL[i % PAL.length]; }
  function selected() {
    var d = ds(), y = B.to, list = d.items.filter(function (it) { return B.items.indexOf(it.key) >= 0; });
    if (!list.length) list = d.items.filter(function (it) { return (it.s[y] || 0) !== 0; }).sort(function (a, b) { return Math.abs(b.s[y] || 0) - Math.abs(a.s[y] || 0); }).slice(0, d.id === 'summary' ? 3 : (d.items.length > 12 ? 8 : 12));
    var sorted = list.slice();
    if (B.s === 'name') sorted.sort(function (a, b) { return a.name.localeCompare(b.name, document.documentElement.lang); });
    else sorted.sort(function (a, b) { return (B.s === 'asc' ? 1 : -1) * ((a.s[y] || 0) - (b.s[y] || 0)); });
    return sorted.map(function (it, i) { return { key: it.key, name: it.name, s: it.s, cur: it.cur, cap: it.cap, sector: it.sector, group: it.group, color: colorOf(i), raw: it }; });
  }
  function base(y, sel) {
    var d = ds();
    if (d.id === 'summary' || d.percent) return sel.reduce(function (a, it) { return a + Math.abs(it.s[y] || 0); }, 0);
    return d.items.reduce(function (a, it) { return a + (it.s[y] || 0); }, 0);
  }
  function firstIn(it, ys) { for (var i = 0; i < ys.length; i++) if (it.s[ys[i]] !== undefined && it.s[ys[i]] !== null) return it.s[ys[i]]; return null; }
  function M(it, y, sel, ys) {
    var v = it.s[y]; if (v === undefined || v === null) return null;
    switch (B.m) {
      case 'share': var b = base(y, sel); return b ? v / b * 100 : null;
      case 'growth': return X.growth(it, y);
      case 'index': var f = firstIn(it, ys); return f ? v / f * 100 : null;
      case 'diff': var f2 = firstIn(it, ys); return f2 === null ? null : v - f2;
      default: return v;
    }
  }
  var UNIT_NAME = { '1': t('دينار', 'JOD'), '1e3': t('ألف', 'k'), '1e6': t('مليون', 'm'), '1e9': t('مليار', 'bn') };
  function fmt(v, measure) {
    if (v === null || v === undefined || isNaN(v)) return '—';
    var m = measure || B.m;
    if (ds().percent && m === 'diff') return LRM((v > 0 ? '+' : '') + v.toFixed(1) + ' ' + t('نقطة', 'pp'));
    if (m === 'share' || m === 'growth' || ds().percent) return LRM((m === 'growth' && v > 0 ? '+' : '') + v.toFixed(1) + '%');
    if (m === 'index') return v.toFixed(1);
    if (B.u === 'auto') { var mt = (m === 'diff' && v > 0 ? '+' : '') + F.money(v); return v < 0 || m === 'diff' ? LRM(mt) : mt; }
    var u = +B.u; return (m === 'diff' && v > 0 ? '+' : '') + (v / u).toLocaleString(EN ? 'en-US' : 'ar-JO-u-nu-latn', { maximumFractionDigits: u === 1 ? 0 : 2 }) + ' ' + UNIT_NAME[B.u];
  }
  function LRM(x) { return RTL ? '\u200E' + x + '\u200E' : x; }
  function axisFmt(v) { if (pctMeasure()) return LRM(v + '%'); if (B.m === 'index') return v; return GBD.axisMoney(v); }
  function measureName() { return { value: t('القيمة', 'Value'), share: t('الحصة من المجموع %', 'Share of total %'), growth: t('النمو السنوي %', 'Annual growth %'), index: t('مؤشر (سنة البداية = 100)', 'Index (start year = 100)'), diff: t('الفرق عن سنة البداية', 'Change since start year') }[B.m]; }
  function pairYears() { var ys = rangeYears(); var a = ys[0], b = ys[ys.length - 1]; if (a === b) { var all = yearsWithData(ds()), i = all.indexOf(b); a = all[Math.max(0, i - 1)]; } return [a, b]; }

  /* ---------- controls ---------- */
  function drawDatasets() {
    $('bdDatasets').innerHTML = DS.map(function (d) {
      return '<button type="button" role="radio" class="bd-ds-item c-' + d.color + (d.id === B.ds ? ' active' : '') + '" data-ds="' + d.id + '" aria-checked="' + (d.id === B.ds) + '"><i class="bi ' + d.icon + '"></i><span><b>' + esc(d.label) + '</b><small>' + esc(d.hint) + '</small></span></button>';
    }).join('');
  }
  function drawItems() {
    var d = ds(), q = ($('bdItemSearch').value || '').trim().toLowerCase(), y = B.to, sel = selected().map(function (s) { return s.key; });
    var explicit = B.items.length > 0, list = d.items.slice().sort(function (a, b) { return Math.abs(b.s[y] || 0) - Math.abs(a.s[y] || 0); });
    if (q) list = list.filter(function (it) { return it.name.toLowerCase().indexOf(q) >= 0 || String(it.key).indexOf(q) >= 0; });
    var html = '', lastG = null;
    if (d.grouped && !q) list.sort(function (a, b) { var sa = C.sectors[a.sector] || {}, sb = C.sectors[b.sector] || {}; return (sa.order || 0) - (sb.order || 0) || (b.s[y] || 0) - (a.s[y] || 0); });
    list.forEach(function (it) {
      if (d.grouped && !q && it.sector !== lastG) { lastG = it.sector; var sm = C.sectors[it.sector] || {}; html += '<div class="bd-grp" style="--c:' + (sm.color || '#8a94a6') + '"><i class="bi ' + (sm.icon || 'bi-diagram-3') + '"></i>' + esc(sm.name || '') + '</div>'; }
      var on = sel.indexOf(it.key) >= 0, idx = sel.indexOf(it.key);
      html += '<label class="bd-item' + (on ? ' on' : '') + '"><input type="checkbox" value="' + esc(it.key) + '"' + (on && explicit ? ' checked' : '') + '><span class="dot" style="background:' + (on ? colorOf(idx) : 'var(--line)') + '"></span><span class="nm">' + esc(it.name) + '</span><span class="v">' + (it.s[y] !== undefined ? fmt(it.s[y], 'value') : '—') + '</span></label>';
    });
    $('bdItems').innerHTML = html || '<div class="bd-hint p-2">' + t('لا توجد عناصر مطابقة', 'No matching items') + '</div>';
    $('bdItemCount').textContent = explicit ? B.items.length + ' ' + t('مختار', 'selected') : t('تلقائي: ', 'Auto: ') + sel.length;
  }
  function drawYears() {
    var ys = yearsWithData(ds());
    if (ys.indexOf(B.from) < 0) B.from = ys[Math.max(0, ys.length - 6)];
    if (ys.indexOf(B.to) < 0) B.to = ys.filter(function (y) { return y <= (+root.dataset.year || 9999); }).pop() || ys[ys.length - 1];
    if (B.from > B.to) B.from = B.to;
    var opts = function (cur) { return ys.map(function (y) { return '<option value="' + y + '"' + (y === cur ? ' selected' : '') + '>' + y + (isEst(y) ? ' · ' + (C.typeNames[C.ytype[y]] || '') : '') + '</option>'; }).join(''); };
    $('bdFrom').innerHTML = opts(B.from); $('bdTo').innerHTML = opts(B.to);
    var kd = chartDef().kind;
    $('bdYearHint').innerHTML = (kd === 'snap' ? '<i class="bi bi-info-circle"></i> ' + t('هذا الشكل يعرض سنة واحدة: سنة «إلى» (' + B.to + ')', 'This chart shows one year: the “To” year (' + B.to + ')') : kd === 'pair' ? '<i class="bi bi-info-circle"></i> ' + t('يقارن هذا الشكل بين سنتي «من» و«إلى»', 'This chart compares the “From” and “To” years') : '') +
      (ys.length < C.years.length ? '<br><i class="bi bi-calendar-range"></i> ' + t('السنوات المتاحة لهذه البيانات: ', 'Years available for this data: ') + ys[0] + '–' + ys[ys.length - 1] + (ds().id === 'functional' ? t(' (التصنيف الوظيفي يُنشر لسنة القانون فقط)', ' (functional data is published for the law year only)') : '') : '');
  }
  function drawCharts() {
    $('bdCharts').innerHTML = CHARTS.filter(function (c) { return B.mode === 'pro' || !c.pro; }).map(function (c) {
      var why = chartBlock(c.id);
      return '<button type="button" class="bd-ct' + (c.id === B.c ? ' active' : '') + (why ? ' off' : '') + '" data-c="' + c.id + '" data-testid="bd-chart-' + c.id + '"' + (why ? ' aria-disabled="true" title="' + esc(why) + '"' : '') + '><i class="bi ' + c.icon + '"></i><span>' + (EN ? c.en : c.ar) + '</span></button>';
    }).join('');
  }
  function drawTemplates() {
    $('bdTplGrid').innerHTML = TEMPLATES.map(function (tp, i) { return '<button type="button" class="bd-tpl" style="--c:' + tp.c + '" data-tpl="' + i + '"><i class="bi ' + tp.icon + '"></i><span>' + (EN ? tp.en : tp.ar) + '</span><i class="bi bi-arrow-' + (RTL ? 'left' : 'right') + '-short go"></i></button>'; }).join('');
  }
  function syncControls() {
    root.classList.toggle('is-pro', B.mode === 'pro');
    document.querySelectorAll('.bd-mode button').forEach(function (b) { b.classList.toggle('active', b.dataset.mode === B.mode); b.setAttribute('aria-pressed', b.dataset.mode === B.mode); });
    document.querySelectorAll('#bdMeasure button').forEach(function (b) { var why = measureBlock(b.dataset.m); b.classList.toggle('active', b.dataset.m === B.m); b.classList.toggle('off', !!why); if (why) { b.title = why; b.setAttribute('aria-disabled', 'true'); } else { b.removeAttribute('title'); b.removeAttribute('aria-disabled'); } });
    document.querySelectorAll('.bd-step .n[data-n-simple], #bdTabs .n[data-n-simple]').forEach(function (n) { n.textContent = B.mode === 'pro' ? (+n.dataset.nSimple + 1) : n.dataset.nSimple; });
    $('bdValues').checked = B.v; $('bdLegend').checked = B.l; $('bdSort').value = B.s; $('bdUnit').value = B.u; if (document.activeElement !== $('bdTitle')) $('bdTitle').value = B.title;
  }

  /* ---------- charts ---------- */
  function estBand(ys, quiet) { var e = ys.filter(isEst); if (!e.length) return undefined; return { silent: true, itemStyle: { color: 'rgba(201,161,59,.07)' }, label: { show: !quiet, position: 'insideTop', color: '#a8842a', fontSize: 11, formatter: t('تقديرات', 'Estimates') }, data: [[{ xAxis: String(e[0]) }, { xAxis: String(e[e.length - 1]) }]] }; }
  function timeChart(b, sel, ys) {
    var type = B.c, stack = type === 'area' || type === 'stack' || type === 'stack100';
    var cells = sel.length * ys.length, showAll = B.v && cells <= 48, rot = B.v && (type === 'bar') && sel.length * ys.length > 24;
    var series = sel.map(function (it, i) {
      var data = ys.map(function (y) {
        if (type === 'stack100') { var tot = sel.reduce(function (a, o) { return a + Math.max(0, M(o, y, sel, ys) || 0); }, 0), v = M(it, y, sel, ys); return v === null || !tot ? null : +(Math.max(0, v) / tot * 100).toFixed(2); }
        var mv = M(it, y, sel, ys); return mv === null ? null : +mv.toFixed(B.m === 'value' || B.m === 'diff' ? 0 : 2);
      });
      var o = { name: it.name, type: type === 'line' || type === 'area' ? 'line' : 'bar', data: data, itemStyle: { color: it.color }, emphasis: { focus: 'series' } };
      if (o.type === 'line') { o.smooth = .25; o.symbolSize = 7; o.lineStyle = { width: 2.6, color: it.color }; if (type === 'area') o.areaStyle = { opacity: .55 }; }
      else { o.barMaxWidth = 34; o.itemStyle.borderRadius = stack ? 0 : [4, 4, 0, 0]; }
      if (stack) o.stack = 'all';
      var lastIdx = data.length - 1;
      o.label = { show: B.v, position: stack ? 'inside' : 'top', rotate: rot ? 90 : 0, align: rot ? 'left' : 'center', verticalAlign: rot ? 'middle' : undefined, distance: 4, fontSize: 10.5, fontWeight: 700,
        color: stack ? '#fff' : b._ink, textBorderWidth: 0,
        rich: { p: { backgroundColor: 'rgba(20,33,61,.82)', color: '#fff', padding: [2, 5], borderRadius: 4, fontWeight: 700, fontSize: 10.5 } },
        formatter: function (p) { if (p.value === null || p.value === undefined) return ''; if (!showAll && o.type === 'line' && p.dataIndex !== lastIdx) return ''; if (stack && type === 'stack100') return p.value >= 6 ? '{p|' + p.value.toFixed(0) + '%}' : '';
          if (stack && Math.abs(p.value) < (sel.reduce(function (a, s2) { return a + Math.abs(s2.s[ys[p.dataIndex]] || 0); }, 0)) * 0.06 && B.m === 'value') return '';
          if (stack && (B.m === 'value' || B.m === 'diff') && !ds().percent) return '{p|' + LRM(GBD.axisMoney(p.value)) + '}';
          return type === 'stack100' ? p.value + '%' : (B.m === 'value' || B.m === 'diff') && B.u === 'auto' && !ds().percent ? LRM(GBD.short(p.value)) : fmt(p.value); } };
      if (o.type === 'line') { o.label.backgroundColor = b._surface; o.label.padding = [1, 3]; o.label.borderRadius = 3; o.labelLayout = { hideOverlap: true }; }
      if (i === 0) o.markArea = estBand(ys, stack || o.type === 'bar');
      return o;
    });
    return GBD.merge(b, { legend: { show: B.l, top: 0, type: 'scroll', textStyle: { color: b._ink2 } }, grid: { top: B.l ? 44 : 20, left: 16, right: 16, bottom: 8, containLabel: true },
      tooltip: { trigger: 'axis', axisPointer: { type: type === 'line' ? 'line' : 'shadow' }, formatter: function (ps) { var y = +ps[0].axisValue; return '<b>' + y + '</b>' + (isEst(y) ? ' <small>(' + C.typeNames[C.ytype[y]] + ')</small>' : '') + ps.filter(function (p) { return p.value !== null && p.value !== undefined; }).map(function (p) { return GBD.tipRow(p.color, p.seriesName, type === 'stack100' ? p.value + '%' : fmt(p.value)); }).join(''); } },
      xAxis: GBD.merge(GBD.axisCommon(b), { type: 'category', inverse: RTL, data: ys.map(String), boundaryGap: type !== 'line' && type !== 'area' }),
      yAxis: GBD.merge(GBD.axisCommon(b), { type: 'value', position: RTL ? 'right' : 'left', max: type === 'stack100' ? 100 : null, axisLabel: { formatter: type === 'stack100' ? '{value}%' : axisFmt } }),
      series: series });
  }
  function rankChart(b, sel, ys) {
    var y = B.to, rows = sel.map(function (it) { return { name: it.name, value: M(it, y, sel, ys), color: it.color, raw: it.s[y] }; }).filter(function (r) { return r.value !== null; });
    var data = rows.slice().reverse(), tot = base(y, sel);
    return GBD.merge(b, { legend: { show: false }, grid: { top: 8, bottom: 8, left: RTL ? 120 : 8, right: RTL ? 8 : 120, containLabel: true },
      tooltip: { formatter: function (p) { var r = data[p.dataIndex]; return '<b>' + esc(r.name) + '</b>' + GBD.tipRow(r.color, String(y), fmt(r.value)) + (B.m === 'value' && tot ? GBD.tipRow(r.color, t('الحصة', 'Share'), (r.raw / tot * 100).toFixed(1) + '%') : ''); } },
      xAxis: { type: 'value', show: false, inverse: RTL }, yAxis: { type: 'category', position: RTL ? 'right' : 'left', data: data.map(function (r) { return r.name; }), axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: b._ink, fontSize: 12, width: 220, overflow: 'truncate', ellipsis: '…' } },
      series: [{ type: 'bar', barMaxWidth: 26, barCategoryGap: '30%', data: data.map(function (r) { return { value: r.value, itemStyle: { color: r.color, borderRadius: RTL ? [5, 0, 0, 5] : [0, 5, 5, 0] } }; }),
        label: { show: B.v, position: RTL ? 'left' : 'right', distance: 6, fontSize: 11.5, color: b._ink, formatter: function (p) { var r = data[p.dataIndex]; return '{v|' + fmt(r.value) + '}' + (B.m === 'value' && tot && r.raw > 0 && !ds().percent ? '  {p|' + (r.raw / tot * 100).toFixed(1) + '%}' : ''); }, rich: { v: { fontWeight: 800, color: b._ink, fontSize: 12 }, p: { color: b._ink3, fontSize: 10.5 } } } }] });
  }
  function treemapChart(b, sel, ys) {
    var y = B.to, tot = sel.reduce(function (a, it) { return a + Math.max(0, it.s[y] || 0); }, 0);
    return GBD.merge(b, { tooltip: { formatter: function (p) { return '<b>' + esc(p.name) + '</b>' + GBD.tipRow(p.color, fmt(p.value, 'value'), tot ? (p.value / tot * 100).toFixed(1) + '%' : ''); } },
      series: [{ type: 'treemap', roam: false, nodeClick: false, breadcrumb: { show: false }, width: '100%', height: '100%', top: 0, squareRatio: 1.1,
        itemStyle: { borderColor: b._surface, borderWidth: 2, gapWidth: 2, borderRadius: 6 },
        label: { show: true, color: '#fff', fontSize: 12, fontWeight: 700, lineHeight: 18, padding: [7, 9], overflow: 'break', textBorderColor: 'rgba(0,0,0,.3)', textBorderWidth: 2, position: RTL ? 'insideTopRight' : 'insideTopLeft', align: RTL ? 'right' : 'left',
          formatter: function (p) { var sh = tot ? p.value / tot : 0; if (sh < 0.025) return ''; if (sh < 0.05) return (sh * 100).toFixed(1) + '%'; return p.name + (B.v ? '\n' + fmt(p.value, 'value') + '\n' + (sh * 100).toFixed(1) + '%' : ''); } },
        data: sel.filter(function (it) { return (it.s[y] || 0) > 0; }).map(function (it) { return { name: it.name, value: it.s[y], itemStyle: { color: it.color } }; }) }] });
  }
  /* decomposition tree: from the total down to the detail, per dataset */
  function treeData(sel) {
    var d = ds(), y = B.to, keys = sel.map(function (s) { return s.key; });
    function node(name, value, color, children, tot) { return { name: name, value: value, itemStyle: { color: color, borderColor: color }, lineStyle: { color: color }, children: children, _tot: tot }; }
    if (d.id === 'chapters' || d.id === 'sectors') {
      var secKeys = d.id === 'sectors' ? keys : C.sectorItems.map(function (s) { return s.key; });
      var total = C.chapters.reduce(function (a, c) { return a + (c.s[y] || 0); }, 0);
      var kids = C.sectorItems.filter(function (s) { return secKeys.indexOf(s.key) >= 0 && (s.s[y] || 0) > 0; }).sort(function (a, b) { return b.s[y] - a.s[y]; }).map(function (s) {
        var ch = C.chapters.filter(function (c) { return c.sector === s.key && (c.s[y] || 0) > 0 && (d.id !== 'chapters' || !B.items.length || keys.indexOf(c.key) >= 0); }).sort(function (a, b) { return b.s[y] - a.s[y]; });
        var top = ch.slice(0, 6), rest = ch.slice(6).reduce(function (a, c) { return a + c.s[y]; }, 0);
        var cn = top.map(function (c) { return node(c.name, c.s[y], s.color, [node(t('جارية', 'Current'), c.cur[y] || 0, '#3d7ec9'), node(t('رأسمالية', 'Capital'), c.cap[y] || 0, '#c9a13b')].filter(function (n) { return n.value > 0; }), s.s[y]); });
        if (rest > 0) cn.push(node(t('جهات أخرى', 'Other entities') + ' (' + (ch.length - 6) + ')', rest, s.color, undefined, s.s[y]));
        return node(s.name, s.s[y], s.color, cn, total);
      });
      return node(t('النفقات العامة ', 'Total spending ') + y, total, '#14213d', kids, total);
    }
    if (d.id === 'summary') {
      var g = function (k) { return C.summary[k] ? (C.summary[k].s[y] || 0) : 0; }, rv = g('total_revenue'), ex = g('total_exp');
      return node(t('الموازنة العامة ', 'General budget ') + y, rv + ex, '#14213d', [
        node(C.summary.total_revenue.name, rv, '#2f7d4c', [node(C.summary.tax_revenue.name, g('tax_revenue'), '#2f7d4c', undefined, rv), node(C.summary.nontax_revenue.name, g('nontax_revenue'), '#3f9a63', undefined, rv), node(C.summary.grants.name, g('grants'), '#4fb3d9', undefined, rv)], rv + ex),
        node(C.summary.total_exp.name, ex, '#c4622a', [node(C.summary.current_exp.name, g('current_exp'), '#3d7ec9', ['interest', 'pensions', 'civil', 'military', 'security', 'subsidies'].filter(function (k) { return C.summary[k]; }).map(function (k, i) { return node(C.summary[k].name, g(k), PAL[(i + 2) % PAL.length], undefined, g('current_exp')); }), ex), node(C.summary.capital_exp.name, g('capital_exp'), '#c9a13b', undefined, ex)], rv + ex),
        node(t('العجز بعد المنح', 'Deficit after grants'), Math.abs(g('deficit_after')), '#b5443d', undefined, rv + ex)]);
    }
    if (d.id === 'functional') {
      var fy = C.fyears.indexOf(y) >= 0 ? y : C.fyears.reduce(function (a, b2) { return Math.abs(b2 - y) < Math.abs(a - y) ? b2 : a; }, C.fyears[0]);
      var list = (C.functional[fy] || []).filter(function (s) { return !B.items.length || keys.indexOf(s.key) >= 0; }), tot = list.reduce(function (a, s) { return a + s.total; }, 0);
      return node(t('النفقات حسب الوظيفة ', 'Spending by function ') + fy, tot, '#14213d', list.map(function (s, i) { var col = PAL[i % PAL.length]; return node(s.name, s.total, col, s.children.filter(function (c) { return c.total > 0; }).sort(function (a, b) { return b.total - a.total; }).slice(0, 8).map(function (c) { return node(c.name, c.total, col, undefined, s.total); }), tot); }));
    }
    var groupsOf = function (it) {
      if (d.id === 'revenue') { var p = String(it.key).slice(0, 2); return { '11': t('الإيرادات الضريبية', 'Tax revenue'), '12': t('المساهمات الاجتماعية', 'Social contributions'), '13': t('المنح', 'Grants'), '14': t('إيرادات أخرى', 'Other revenue') }[p] || t('أخرى', 'Other'); }
      return it.group || '';
    };
    var totAll = sel.reduce(function (a, it) { return a + Math.max(0, it.s[y] || 0); }, 0), groups = {}, order = [];
    sel.forEach(function (it) { var gname = groupsOf(it); if (!groups[gname]) { groups[gname] = []; order.push(gname); } groups[gname].push(it); });
    var rootName = d.label + ' ' + y;
    if (order.length <= 1) return node(rootName, totAll, '#14213d', sel.filter(function (it) { return (it.s[y] || 0) > 0; }).map(function (it) { return node(it.name, it.s[y], it.color, undefined, totAll); }));
    return node(rootName, totAll, '#14213d', order.map(function (gname, i) { var col = PAL[i % PAL.length], items = groups[gname], gs = items.reduce(function (a, it) { return a + Math.max(0, it.s[y] || 0); }, 0);
      return node(gname || t('أخرى', 'Other'), gs, col, items.filter(function (it) { return (it.s[y] || 0) > 0; }).map(function (it) { return node(it.name, it.s[y], col, undefined, gs); }), totAll); }));
  }
  function treeChart(b, sel) {
    var data = treeData(sel), w = $('bdChart').clientWidth;
    function leaves(n) { return n.children && n.children.length ? n.children.reduce(function (a, c) { return a + leaves(c); }, 0) : 1; }
    var h = Math.max(520, Math.min(1600, leaves({ children: data.children.map(function (c) { return { children: c.children }; }) }) * 30));
    $('bdChart').style.height = h + 'px';
    data.label = { position: 'top', align: 'center', distance: 12 };
    return GBD.merge(b, { tooltip: { trigger: 'item', formatter: function (p) { var d = p.data; return '<b>' + esc(d.name) + '</b>' + GBD.tipRow(d.itemStyle.color, fmt(d.value, 'value'), d._tot ? (d.value / d._tot * 100).toFixed(1) + '% ' + t('من المستوى الأعلى', 'of the level above') : ''); } },
      series: [{ type: 'tree', data: [data], orient: RTL ? 'RL' : 'LR', top: 30, bottom: 16, left: RTL ? '27%' : '15%', right: RTL ? '15%' : '27%', initialTreeDepth: 2, expandAndCollapse: true, roam: false,
        symbol: 'circle', symbolSize: function (v, p) { var tt = data.value || 1; return Math.max(8, Math.min(30, Math.sqrt(Math.abs(v) / tt) * 34)); },
        edgeShape: 'curve', lineStyle: { width: 1.6, curveness: .5 }, emphasis: { focus: 'descendant' }, animationDuration: 500,
        label: { position: RTL ? 'right' : 'left', verticalAlign: 'middle', align: RTL ? 'left' : 'right', distance: 8, fontSize: 12, color: b._ink, backgroundColor: b._surface, padding: [3, 6], borderRadius: 6, borderColor: b._line, borderWidth: 1,
          formatter: function (p) { var d = p.data; return '{n|' + d.name + '}' + (B.v ? '\n{v|' + fmt(d.value, 'value') + '}' + (d._tot ? ' {p|' + (d.value / d._tot * 100).toFixed(1) + '%}' : '') : ''); },
          rich: { n: { fontWeight: 700, fontSize: 12, color: b._ink, lineHeight: 17 }, v: { fontSize: 11, color: b._ink2, fontWeight: 600 }, p: { fontSize: 10.5, color: b._ink3 } } },
        leaves: { label: { position: RTL ? 'left' : 'right', align: RTL ? 'right' : 'left', width: 185, overflow: 'truncate', ellipsis: '…' } } }] });
  }
  function waterfallChart(b, sel) {
    var py = pairYears(), A = py[0], Bv = py[1];
    var rows = sel.map(function (it) { var a = it.s[A] || 0, bb = it.s[Bv] || 0; return { name: it.name, d: bb - a, color: it.color }; }).sort(function (x, y) { return Math.abs(y.d) - Math.abs(x.d); });
    if (rows.length > 12) { var rest = rows.slice(11).reduce(function (a, r) { return a + r.d; }, 0); rows = rows.slice(0, 11).concat([{ name: t('بنود أخرى', 'Other items'), d: rest, color: '#8a94a6' }]); }
    var startV = sel.reduce(function (a, it) { return a + (it.s[A] || 0); }, 0), endV = sel.reduce(function (a, it) { return a + (it.s[Bv] || 0); }, 0);
    var cats = [t('المجموع ', 'Total ') + A].concat(rows.map(function (r) { return r.name; })).concat([t('المجموع ', 'Total ') + Bv]);
    var helper = [0], bars = [{ value: startV, itemStyle: { color: '#14213d' }, _v: startV }], run = startV;
    rows.forEach(function (r) { var lo = r.d >= 0 ? run : run + r.d; helper.push(lo); bars.push({ value: Math.abs(r.d), itemStyle: { color: r.d >= 0 ? '#2f7d4c' : '#b5443d' }, _v: r.d }); run += r.d; });
    helper.push(0); bars.push({ value: endV, itemStyle: { color: '#0f7c7a' }, _v: endV });
    var lows = helper.slice(1, -1).concat([startV, endV]), lo = Math.min.apply(null, lows), floorV = lo > 0 ? lo * 0.82 : 0;
    var many = cats.length > 7;
    /* start the value axis near the data so the steps are visible: the two total bars become "from the axis" bars */
    helper = helper.map(function (h, i) { return (i === 0 || i === helper.length - 1) ? floorV : h; });
    bars = bars.map(function (d, i) { if (i === 0 || i === bars.length - 1) d.value = d._v - floorV; return d; });
    $('bdChart').style.height = '';
    return GBD.merge(b, { legend: { show: false }, grid: { top: many ? 90 : 30, left: 24, right: 24, bottom: 16, containLabel: true },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: function (ps) { var p = ps[1] || ps[0], d = bars[p.dataIndex]; var i = p.dataIndex, isEnd = i === 0 || i === bars.length - 1; return '<b>' + esc(cats[i]) + '</b>' + GBD.tipRow(d.itemStyle.color, isEnd ? t('المجموع', 'Total') : t('التغير', 'Change'), (isEnd ? '' : (d._v >= 0 ? '+' : '')) + F.money(d._v)) + (!isEnd && startV ? GBD.tipRow(d.itemStyle.color, t('المساهمة في التغير', 'Contribution'), (d._v / startV * 100).toFixed(2) + ' ' + t('نقطة مئوية', 'pp')) : ''); } },
      xAxis: GBD.merge(GBD.axisCommon(b), { type: 'category', inverse: RTL, data: cats, axisLabel: { interval: 0, rotate: cats.length > 6 ? 40 : 0, width: 130, overflow: 'truncate', ellipsis: '…', margin: 10 } }),
      yAxis: GBD.merge(GBD.axisCommon(b), { type: 'value', min: floorV, position: RTL ? 'right' : 'left', axisLabel: { formatter: GBD.axisMoney } }),
      series: [{ type: 'bar', stack: 'w', silent: true, itemStyle: { color: 'transparent' }, data: helper },
        { type: 'bar', stack: 'w', barMaxWidth: 40, data: bars.map(function (d) { d.itemStyle.borderRadius = 4; return d; }),
          label: { show: B.v, position: 'top', distance: 6, rotate: many ? 90 : 0, align: many ? 'left' : 'center', verticalAlign: 'middle', fontSize: 10.5, fontWeight: 700, color: b._ink, formatter: function (p) { var d = bars[p.dataIndex], i = p.dataIndex; return (i === 0 || i === bars.length - 1) ? F.money(d._v) : LRM((d._v >= 0 ? '+' : '−') + F.money(Math.abs(d._v))); } } }] });
  }
  function dumbbellChart(b, sel) {
    var py = pairYears(), A = py[0], Bv = py[1], rows = sel.slice().reverse();
    function v(it, y) { var x = it.s[y]; return x === undefined ? null : x; }
    $('bdChart').style.height = Math.max(380, rows.length * 44 + 80) + 'px';
    return GBD.merge(b, { legend: { show: true, top: 0, data: [String(A), String(Bv)], textStyle: { color: b._ink2 } }, grid: { top: 40, left: RTL ? 230 : 20, right: RTL ? 20 : 230, bottom: 10, containLabel: true },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: function (ps) { var it = rows[ps[0].dataIndex], a = v(it, A), c = v(it, Bv); return '<b>' + esc(it.name) + '</b>' + GBD.tipRow('#9aa5b8', String(A), fmt(a, 'value')) + GBD.tipRow(it.color, String(Bv), fmt(c, 'value')) + (a ? GBD.tipRow(it.color, t('التغير', 'Change'), ((c - a) / Math.abs(a) * 100).toFixed(1) + '%') : ''); } },
      xAxis: GBD.merge(GBD.axisCommon(b), { type: 'value', inverse: RTL, axisLabel: { formatter: GBD.axisMoney } }),
      yAxis: { type: 'category', position: RTL ? 'right' : 'left', data: rows.map(function (r) { return r.name; }), axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: b._ink, fontSize: 12, width: 200, overflow: 'truncate', ellipsis: '…' } },
      series: [
        { type: 'bar', stack: 'd', silent: true, itemStyle: { color: 'transparent' }, data: rows.map(function (it) { var a = v(it, A), c = v(it, Bv); return a === null || c === null ? null : Math.min(a, c); }) },
        { type: 'bar', stack: 'd', barWidth: 6, silent: true, data: rows.map(function (it) { var a = v(it, A), c = v(it, Bv); return a === null || c === null ? null : { value: Math.abs(c - a), itemStyle: { color: c >= a ? 'rgba(47,125,76,.45)' : 'rgba(181,68,61,.45)', borderRadius: 3 } }; }) },
        { name: String(A), type: 'scatter', symbolSize: 13, itemStyle: { color: '#9aa5b8', borderColor: '#fff', borderWidth: 2 }, z: 5, data: rows.map(function (it, i) { return [v(it, A), i]; }),
          label: { show: false } },
        { name: String(Bv), type: 'scatter', symbolSize: 15, z: 6, itemStyle: { color: '#14213d' }, data: rows.map(function (it, i) { return { value: [v(it, Bv), i], itemStyle: { color: it.color, borderColor: '#fff', borderWidth: 2 } }; }),
          label: { show: B.v, position: RTL ? 'left' : 'right', distance: 9, fontSize: 11, fontWeight: 800, color: b._ink, formatter: function (p) { var it = rows[p.dataIndex], a = v(it, A); var g = a ? (p.value[0] - a) / Math.abs(a) * 100 : null; return F.money(p.value[0]) + (g !== null ? '  {' + (g >= 0 ? 'u' : 'd') + '|' + LRM((g >= 0 ? '▲ ' : '▼ ') + Math.abs(g).toFixed(1) + '%') + '}  {f|' + t('من ', 'from ') + F.money(a) + '}' : ''); },
            rich: { u: { fontSize: 10.5, color: '#1e7b45', fontWeight: 800 }, d: { fontSize: 10.5, color: '#b5443d', fontWeight: 800 }, f: { fontSize: 10, color: b._ink3 } } } }] });
  }
  function heatChart(b, sel, ys) {
    var vals = [], data = [];
    sel.forEach(function (it, i) { ys.forEach(function (y, j) { var v = M(it, y, sel, ys); if (v !== null) { vals.push(v); data.push([j, i, +v.toFixed(2)]); } }); });
    var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals), div = mn < 0 && mx > 0;
    var pieces = div ? [{ lt: -10, color: '#b5443d' }, { gte: -10, lt: -3, color: '#e08a80' }, { gte: -3, lt: 0, color: '#f5d0cb' }, { gte: 0, lt: 3, color: '#d6ece0' }, { gte: 3, lt: 10, color: '#7fbf98' }, { gte: 10, color: '#2f7d4c' }]
      : (function () { var st = (mx - mn) / 6, cols = ['#e3f3f1', '#b9e1dd', '#86c9c3', '#4fa9a2', '#1f8580', '#0b5c5a']; return cols.map(function (c, k) { return k === 5 ? { gte: mn + st * k, color: c } : { gte: mn + st * k, lt: mn + st * (k + 1), color: c }; }); })();
    pieces.forEach(function (p) { p.label = (p.gte !== undefined ? fmt(p.gte) : '') + (p.lt !== undefined ? ' – ' + fmt(p.lt) : '+'); });
    $('bdChart').style.height = Math.max(380, sel.length * 38 + 140) + 'px';
    return GBD.merge(b, { tooltip: { formatter: function (p) { return '<b>' + esc(sel[p.value[1]].name) + '</b>' + GBD.tipRow(p.color, ys[p.value[0]], fmt(p.value[2])); } },
      grid: { top: 10, left: 10, right: 10, bottom: 70, containLabel: true },
      xAxis: { type: 'category', inverse: RTL, data: ys.map(String), splitArea: { show: false }, axisLabel: { color: b._ink2 }, axisTick: { show: false }, axisLine: { show: false } },
      yAxis: { type: 'category', position: RTL ? 'right' : 'left', data: sel.map(function (s) { return s.name; }), axisLabel: { color: b._ink, width: 190, overflow: 'truncate', ellipsis: '…' }, axisTick: { show: false }, axisLine: { show: false } },
      visualMap: { type: 'piecewise', pieces: pieces, orient: 'horizontal', left: 'center', bottom: 0, textStyle: { color: b._ink2, fontSize: 11 }, itemWidth: 16, itemHeight: 12 },
      series: [{ type: 'heatmap', data: data, itemStyle: { borderColor: b._surface, borderWidth: 2, borderRadius: 4 },
        label: { show: B.v && ys.length * sel.length <= 160, fontSize: 10, fontWeight: 700, color: b._ink, formatter: function (p) { var v = p.value[2]; return pctMeasure() ? LRM(v.toFixed(0) + '%') : B.m === 'index' ? v.toFixed(0) : GBD.short(v); } } }] });
  }
  function scatterChart(b, sel) {
    var py = pairYears(), A = py[0], Bv = py[1];
    var pts = sel.map(function (it) { var a = it.s[A], c = it.s[Bv]; var g = (a > 0 && c > 0 && Bv > A) ? (Math.pow(c / a, 1 / (Bv - A)) - 1) * 100 : null; return { it: it, x: c, y: g }; }).filter(function (p) { return p.x > 0 && p.y !== null; });
    var mx = Math.max.apply(null, pts.map(function (p) { return p.x; }));
    var med = pts.map(function (p) { return p.y; }).sort(function (a, b2) { return a - b2; })[Math.floor(pts.length / 2)] || 0;
    $('bdChart').style.height = '520px';
    return GBD.merge(b, { legend: { show: false }, grid: { top: 30, left: 40, right: 40, bottom: 30, containLabel: true },
      tooltip: { formatter: function (p) { var q = pts[p.dataIndex]; return '<b>' + esc(q.it.name) + '</b>' + GBD.tipRow(q.it.color, String(Bv), F.money(q.x)) + GBD.tipRow(q.it.color, t('النمو السنوي المركب ', 'CAGR ') + A + '–' + Bv, q.y.toFixed(1) + '%'); } },
      xAxis: GBD.merge(GBD.axisCommon(b), { type: 'log', inverse: RTL, name: t('الحجم في ', 'Size in ') + Bv + t(' (مقياس لوغاريتمي)', ' (log scale)'), nameLocation: 'middle', nameGap: 26, nameTextStyle: { color: b._ink3 }, axisLabel: { formatter: GBD.axisMoney } }),
      yAxis: GBD.merge(GBD.axisCommon(b), { type: 'value', position: RTL ? 'right' : 'left', name: t('متوسط النمو السنوي %', 'Average annual growth %'), nameTextStyle: { color: b._ink3 }, axisLabel: { formatter: '{value}%' } }),
      series: [{ type: 'scatter', data: pts.map(function (p) { return { value: [p.x, +p.y.toFixed(2)], itemStyle: { color: p.it.color, opacity: .85, borderColor: '#fff', borderWidth: 1.5 } }; }),
        symbolSize: function (v) { return Math.max(10, Math.sqrt(v[0] / mx) * 60); },
        label: { show: B.v, position: 'right', fontSize: 10.5, color: b._ink, backgroundColor: b._surface, padding: [1, 4], borderRadius: 4, formatter: function (p) { var n = pts[p.dataIndex].it.name; return n.length > 22 ? n.slice(0, 21) + '…' : n; } }, labelLayout: { hideOverlap: true },
        markLine: { silent: true, symbol: 'none', lineStyle: { color: b._ink3, type: 'dashed' }, label: { formatter: t('الوسيط ', 'Median ') + med.toFixed(1) + '%', color: b._ink3, position: 'insideEndTop' }, data: [{ yAxis: +med.toFixed(2) }, { yAxis: 0, lineStyle: { color: b._line, type: 'solid' }, label: { show: false } }] } }] });
  }

  /* ---------- output: title, chart, stats, insights, table ---------- */
  var LAST = { header: [], rows: [] };

  /* ---------- printed report: an A4 document built from the current report ---------- */
  function printDoc() {
    var old = document.getElementById('bdPrintDoc'); if (old) old.remove();
    var cd = chartDef() || {}, d = ds(), now = new Date();
    var title = $('bdOutTitle').textContent, sub = $('bdOutSub').textContent, kick = $('bdKicker').textContent;
    var per = B.from === B.to ? String(B.to) : (B.from + ' – ' + B.to);
    var unitSel = $('bdUnit'), unit = d.percent ? t('نسبة مئوية', 'Percent') : B.m === 'share' || B.m === 'growth' ? t('نسبة مئوية', 'Percent') : B.m === 'index' ? t('مؤشر (سنة الأساس = 100)', 'Index (base year = 100)') : B.u === 'auto' ? t('دينار أردني (مليون / مليار تلقائياً)', 'Jordanian dinar (million / billion, automatic)') : t('دينار أردني — ', 'Jordanian dinar — ') + (unitSel ? unitSel.options[unitSel.selectedIndex].text : '');
    var meta = [[t('البيانات', 'Data'), d.label], [t('العناصر', 'Items'), (function (n) { return EN ? n + (n === 1 ? ' item' : ' items') : n + (n === 1 ? ' عنصر' : n === 2 ? ' عنصران' : n <= 10 ? ' عناصر' : ' عنصراً'); })($('bdTbody').querySelectorAll('tr:not(.bd-total)').length)], [t('الفترة', 'Period'), per],
      [t('المقياس', 'Measure'), measureName()], [t('نوع الشكل', 'Chart'), EN ? cd.en : cd.ar], [t('وحدة العرض', 'Unit'), unit],
      [t('تاريخ الإعداد', 'Prepared on'), now.toLocaleDateString(EN ? 'en-GB' : 'ar-JO-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' })]];
    var img = '';
    var el = $('bdChart'), inst = el && !el.hidden && window.echarts ? echarts.getInstanceByDom(el) : null;
    if (inst) {
      var w0 = el.clientWidth, h0 = el.clientHeight, W = 1100, H = Math.max(680, Math.min(1250, Math.round(h0 * W / Math.max(w0, 1))));
      inst.setOption({ animation: false, legend: { type: 'plain' } });
      inst.resize({ width: W, height: H });
      img = '<figure class="pd-fig"><img alt="' + esc(title) + '" src="' + inst.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: '#ffffff' }) + '"></figure>';
      inst.resize({ width: w0, height: h0 }); inst.setOption({ legend: { type: 'scroll' } });
    }
    // data table, split into blocks of years that fit an A4 page width
    var hr = [].slice.call($('bdThead').querySelectorAll('th')).map(function (th) { return th.textContent.trim(); });
    var rows = [].slice.call($('bdTbody').querySelectorAll('tr')).map(function (tr) { return { total: tr.classList.contains('bd-total'), color: tr.style.getPropertyValue('--sc'), c: [].slice.call(tr.children).map(function (td) { return td.textContent.trim(); }) }; });
    var tables = '';
    if (hr.length > 1 && rows.length && rows[0].c.length === hr.length) {
      var yearCols = [], extra = [];
      hr.forEach(function (h, i) { if (!i) return; (/^\d{4}/.test(h) ? yearCols : extra).push(i); });
      var PER = 6, chunks = [];
      for (var k = 0; k < yearCols.length; k += PER) chunks.push(yearCols.slice(k, k + PER));
      if (!chunks.length) chunks.push([]);
      chunks[chunks.length - 1] = chunks[chunks.length - 1].concat(extra);
      if (chunks[chunks.length - 1].length > PER + 1 && extra.length) { chunks[chunks.length - 1] = chunks[chunks.length - 1].slice(0, -extra.length); chunks.push(extra); }
      tables = chunks.map(function (cols, ci) {
        var yc = cols.filter(function (i) { return /^\d{4}/.test(hr[i]); });
        var cap = chunks.length > 1 ? '<caption>' + (yc.length ? hr[yc[0]].replace(/\s*\*$/, '') + (yc.length > 1 ? ' – ' + hr[yc[yc.length - 1]].replace(/\s*\*$/, '') : '') : t('مؤشرات إضافية', 'Additional indicators')) + ' · ' + t('الجزء ', 'Part ') + (ci + 1) + t(' من ', ' of ') + chunks.length + '</caption>' : '';
        return '<table class="pd-table">' + cap + '<thead><tr><th>' + esc(hr[0]) + '</th>' + cols.map(function (i) { return '<th>' + esc(hr[i]) + '</th>'; }).join('') + '</tr></thead><tbody>' +
          rows.map(function (r) { return '<tr' + (r.total ? ' class="tot"' : '') + '><td><i style="background:' + (r.color || 'transparent') + '"></i>' + esc(r.c[0]) + '</td>' + cols.map(function (i) { return '<td>' + esc(r.c[i]) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>';
      }).join('');
    }
    var stats = $('bdStats').innerHTML, ins = $('bdInsights').innerHTML, warn = $('bdWarn').hidden ? '' : $('bdWarn').textContent;
    var doc = document.createElement('div'); doc.id = 'bdPrintDoc'; doc.className = 'bd-pdoc';
    doc.innerHTML =
      '<header class="pd-head"><span class="pd-kicker">' + esc(t('تقرير من منشئ التقارير', 'Report from the report builder')) + (kick ? ' · ' + esc(kick) : '') + '</span>' +
        '<h1 data-print-title>' + esc(title) + '</h1>' + (sub ? '<p class="pd-sub">' + esc(sub) + '</p>' : '') +
        '<dl class="pd-meta">' + meta.map(function (m) { return '<div><dt>' + esc(m[0]) + '</dt><dd>' + esc(m[1]) + '</dd></div>'; }).join('') + '</dl></header>' +
      (warn ? '<p class="pd-warn">' + esc(warn) + '</p>' : '') +
      (img ? '<section class="pd-sec pd-chart"><h2><span>1</span>' + esc(t('الشكل', 'Chart')) + '</h2>' + img + '</section>' : '') +
      (stats ? '<section class="pd-sec pd-stats-sec"><h2><span>' + (img ? 2 : 1) + '</span>' + esc(t('أبرز الأرقام', 'Key figures')) + '</h2><div class="pd-stats">' + stats + '</div>' + (ins ? '<div class="pd-ins">' + ins + '</div>' : '') + '</section>' : '') +
      (tables ? '<section class="pd-sec pd-data"><h2><span>' + ((img ? 1 : 0) + (stats ? 1 : 0) + 1) + '</span>' + esc(t('بيانات التقرير', 'Report data')) + ' <small>' + esc($('bdDataSub').textContent) + '</small></h2>' + tables + '</section>' : '') +
      '<footer class="pd-end"><p><b>' + esc(t('المصدر: ', 'Source: ')) + '</b>' + esc(t('قوانين الموازنة العامة وبياناتها المنشورة — دائرة الموازنة العامة. السنوات المعلّمة بـ * أرقام مقدرة أو معاد تقديرها أو تأشيرية.', 'General budget laws and their published data — General Budget Department. Years marked * are estimated, re-estimated or indicative.')) + '</p>' +
        '<p class="pd-link"><b>' + esc(t('رابط التقرير: ', 'Report link: ')) + '</b><span dir="ltr">' + esc(location.href.replace(/^https?:\/\//, '')) + '</span></p></footer>';
    root.insertBefore(doc, root.firstChild);
    if (window.GBDprint && GBDprint.rules) GBDprint.rules();
  }
  window.addEventListener('beforeprint', printDoc);
  if (window.matchMedia) { var pmq = matchMedia('print'); (pmq.addEventListener ? pmq.addEventListener.bind(pmq, 'change') : pmq.addListener.bind(pmq))(function (e) { if (e.matches && !document.getElementById('bdPrintDoc')) printDoc(); }); }
  window.addEventListener('afterprint', function () { var o = document.getElementById('bdPrintDoc'); if (o) o.remove(); if (window.GBDprint && GBDprint.rules) GBDprint.rules(); });

  /* ---------- small screens: a button that jumps to the report ---------- */
  (function () {
    var out = document.getElementById('bdOut'); if (!out || !('IntersectionObserver' in window)) return;
    var b = document.createElement('button'); b.type = 'button'; b.className = 'bd-goto';
    b.innerHTML = '<i class="bi bi-bar-chart-line"></i>' + t('عرض التقرير', 'View report');
    b.addEventListener('click', function () { out.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    document.body.appendChild(b);
    new IntersectionObserver(function (es) { b.classList.toggle('show', !es[0].isIntersecting && out.getBoundingClientRect().top > 0); }).observe(out);
  })();
  function render() {
    var fixNote = enforce();
    var d = ds(), sel = selected(), ys = rangeYears(), cd = chartDef();
    drawYears(); drawItems(); drawCharts(); syncControls();
    var warn = fixNote;
    if (!sel.length) warn = t('اختر عنصراً واحداً على الأقل.', 'Pick at least one item.');
    else if (cd.kind === 'time' && ys.length < 2 && B.c !== 'table' && B.c !== 'heatmap') {
      /* one year chosen for a time chart: widen the period automatically instead of drawing a single point */
      var all = yearsWithData(d), i = all.indexOf(B.to); B.from = all[Math.max(0, i - 5)]; ys = rangeYears(); drawYears();
      warn = t('الشكل الزمني يحتاج عدة سنوات، فتم توسيع الفترة إلى ', 'A time chart needs several years, so the period was widened to ') + B.from + '–' + B.to + '.';
    }
    $('bdWarn').hidden = !warn; $('bdWarn').innerHTML = warn ? '<i class="bi bi-info-circle"></i> ' + warn : '';
    var kicker = d.label, sub = (cd.kind === 'snap' ? String(B.to) : cd.kind === 'pair' ? pairYears().join(' → ') : (ys[0] + '–' + ys[ys.length - 1])) + ' · ' + measureName() + ' · ' + sel.length + ' ' + t('عنصر', 'items');
    var auto = (EN ? cd.en : cd.ar) + ': ' + d.label;
    $('bdKicker').innerHTML = '<i class="bi ' + d.icon + '"></i> ' + esc(kicker); $('bdOutTitle').textContent = B.title || auto; $('bdOutSub').textContent = sub;
    var el = $('bdChart'), tv = $('bdTableView');
    var keepMeasure = B.m; if (cd.kind !== 'time' && B.c !== 'rank') B.m = 'value';
    if (B.c === 'table' || !sel.length) { el.hidden = true; tv.hidden = false; var inst0 = echarts.getInstanceByDom(el); if (inst0) inst0.clear(); }
    else {
      el.hidden = false; tv.hidden = true;
      if (['tree', 'dumbbell', 'heatmap', 'scatter'].indexOf(B.c) < 0) el.style.height = '';
      var builder = { bar: timeChart, line: timeChart, area: timeChart, stack: timeChart, stack100: timeChart, rank: rankChart, treemap: treemapChart, tree: treeChart, waterfall: waterfallChart, dumbbell: dumbbellChart, heatmap: heatChart, scatter: scatterChart }[B.c];
      var inst = echarts.getInstanceByDom(el); if (inst) { inst.dispose(); }
      var mi = GBD.mount(el, function (b) { return builder(b, sel, ys); }, { values: false });
      if (mi) mi.resize();   /* some charts set their own height while building */
    }
    drawStats(sel, ys); drawTable(sel, ys);
    B.m = keepMeasure;
    writeHash();
  }
  function drawStats(sel, ys) {
    var y1 = ys[ys.length - 1] || B.to, y0 = ys[0] || B.to, d = ds();
    if (!sel.length) { $('bdStats').innerHTML = ''; $('bdInsights').innerHTML = ''; return; }
    var tot1 = sel.reduce(function (a, it) { return a + (it.s[y1] || 0); }, 0), tot0 = sel.reduce(function (a, it) { return a + (it.s[y0] || 0); }, 0);
    var ch = tot0 ? (tot1 - tot0) / Math.abs(tot0) * 100 : null, cg = (tot0 > 0 && tot1 > 0 && y1 > y0) ? (Math.pow(tot1 / tot0, 1 / (y1 - y0)) - 1) * 100 : null;
    var big = sel.slice().sort(function (a, b) { return (b.s[y1] || 0) - (a.s[y1] || 0); })[0];
    var grow = sel.map(function (it) { return { it: it, g: X.cagr(it, y0, y1) }; }).filter(function (x) { return x.g !== null; }).sort(function (a, b) { return b.g - a.g; });
    var all = base(y1, sel), conc = tot1 && big ? (big.s[y1] || 0) / tot1 * 100 : null;
    var st = X.stats(sel.map(function (it) { return it.s[y1]; }));
    function tile(ic, c, l, v, s) { return '<div class="bd-stat" style="--c:' + c + '"><span class="ic"><i class="bi ' + ic + '"></i></span><div><small>' + l + '</small><b>' + v + '</b>' + (s ? '<span>' + s + '</span>' : '') + '</div></div>'; }
    var pc = d.percent;
    if (pc || d.id === 'summary') {
      /* indicators of different kinds (or percentages) are not added up: one tile per indicator */
      var tiles = sel.slice(0, 6).map(function (it) {
        var a = it.s[y0], c = it.s[y1], dv = (a !== undefined && c !== undefined && y1 !== y0) ? (pc ? c - a : (a ? (c - a) / Math.abs(a) * 100 : null)) : null;
        var sub = dv === null ? (y1 === y0 ? String(y1) : '—') : t('التغير منذ ', 'Change since ') + y0 + ': ' + LRM((dv >= 0 ? '+' : '') + dv.toFixed(1) + (pc ? ' ' + t('نقطة', 'pp') : '%'));
        return tile(pc ? 'bi-percent' : 'bi-graph-up', it.color, esc(it.name) + ' · ' + y1, c === undefined ? '—' : (pc ? LRM(c.toFixed(1) + '%') : F.money(c)), sub);
      });
      $('bdStats').innerHTML = tiles.join('');
      var ins2 = sel.slice(0, 4).map(function (it) {
        var ysd = ys.filter(function (yy) { return it.s[yy] !== undefined; }); if (ysd.length < 2) return '';
        var vals = ysd.map(function (yy) { return it.s[yy]; }), hi = Math.max.apply(null, vals), lo = Math.min.apply(null, vals);
        var f = function (v) { return pc ? LRM(v.toFixed(1) + '%') : F.money(v); };
        return '<b>' + esc(it.name) + '</b>: ' + t('بين ', 'ranged from ') + f(lo) + ' (' + ysd[vals.indexOf(lo)] + ')' + t(' و', ' to ') + f(hi) + ' (' + ysd[vals.indexOf(hi)] + ')' + t(' خلال الفترة.', ' over the period.');
      }).filter(Boolean);
      var est2 = ys.filter(isEst); if (est2.length) ins2.push('<span class="bd-note">' + t('ملاحظة: أرقام السنوات ', 'Note: figures for ') + est2[0] + (est2.length > 1 ? '–' + est2[est2.length - 1] : '') + t(' مقدرة أو معاد تقديرها وقد تتغير.', ' are estimates or re-estimates and may change.') + '</span>');
      $('bdInsights').innerHTML = ins2.length ? '<h4><i class="bi bi-lightbulb"></i> ' + t('قراءة سريعة', 'Quick reading') + '</h4><ul>' + ins2.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>' : '';
      return;
    }
    if (y0 === y1) {
      var small = sel.slice().sort(function (a, b) { return (a.s[y1] || 0) - (b.s[y1] || 0); }).filter(function (it) { return it.s[y1] !== undefined; })[0];
      var vals = sel.map(function (it) { return it.s[y1]; }).filter(function (v) { return v !== undefined && v !== null; }).sort(function (a, b) { return a - b; }), med = vals.length ? vals[Math.floor(vals.length / 2)] : null;
      $('bdStats').innerHTML =
        tile('bi-calculator', '#0f7c7a', pc ? t('المتوسط في ', 'Average in ') + y1 : t('مجموع المختار في ', 'Selected total in ') + y1, pc ? (st ? LRM(st.mean.toFixed(1) + '%') : '—') : F.money(tot1), !pc && all && d.id !== 'summary' ? LRM((tot1 / all * 100).toFixed(1) + '%') + t(' من مجموع البيانات', ' of the dataset total') : '') +
        tile('bi-list-ol', '#3d7ec9', t('عدد العناصر', 'Items'), String(sel.length), t('متوسط العنصر: ', 'Average item: ') + (st ? (pc ? LRM(st.mean.toFixed(1) + '%') : F.money(st.mean)) : '—')) +
        tile('bi-distribute-vertical', '#8a5fb0', t('الوسيط', 'Median'), med === null ? '—' : (pc ? LRM(med.toFixed(1) + '%') : F.money(med)), st ? t('الانحراف المعياري: ', 'Std. dev.: ') + (pc ? LRM(st.sd.toFixed(1) + '%') : F.money(st.sd)) : '') +
        tile('bi-trophy', '#c9a13b', t('الأكبر في ', 'Largest in ') + y1, big ? esc(big.name) : '—', big ? (pc ? LRM((big.s[y1] || 0).toFixed(1) + '%') : F.money(big.s[y1] || 0)) : '') +
        tile('bi-arrow-down-circle', '#d9734a', t('الأصغر في ', 'Smallest in ') + y1, small ? esc(small.name) : '—', small ? (pc ? LRM((small.s[y1] || 0).toFixed(1) + '%') : F.money(small.s[y1] || 0)) : '') +
        tile('bi-bullseye', '#2f7d4c', t('تركّز (حصة الأكبر)', 'Concentration (top share)'), conc === null || pc ? '—' : LRM(conc.toFixed(1) + '%'), t('اختر فترة لعرض النمو', 'Choose a period to see growth'));
      var ins1 = [];
      if (big && !pc) ins1.push(t('أكبر عنصر في ', 'The largest item in ') + y1 + t(' هو ', ' is ') + '<b>' + esc(big.name) + '</b> (' + F.money(big.s[y1] || 0) + (tot1 ? t('، أي ', ', ') + LRM((big.s[y1] / tot1 * 100).toFixed(1) + '%') + t(' من المختار', ' of the selection') : '') + ').');
      if (sel.length > 2 && !pc) { var top3 = sel.slice().sort(function (a, b) { return (b.s[y1] || 0) - (a.s[y1] || 0); }).slice(0, 3), s3 = top3.reduce(function (a, it) { return a + (it.s[y1] || 0); }, 0); ins1.push(t('أكبر ثلاثة عناصر تستحوذ على ', 'The three largest items account for ') + '<b>' + LRM((s3 / tot1 * 100).toFixed(1) + '%') + '</b>' + t(' من مجموع المختار.', ' of the selection.')); }
      if (isEst(y1)) ins1.push('<span class="bd-note">' + t('ملاحظة: أرقام ', 'Note: ') + y1 + t(' مقدرة وقد تتغير.', ' figures are estimates and may change.') + '</span>');
      $('bdInsights').innerHTML = ins1.length ? '<h4><i class="bi bi-lightbulb"></i> ' + t('قراءة سريعة', 'Quick reading') + '</h4><ul>' + ins1.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>' : '';
      return;
    }
    $('bdStats').innerHTML =
      tile('bi-calculator', '#0f7c7a', pc ? t('المتوسط في ', 'Average in ') + y1 : t('مجموع المختار في ', 'Selected total in ') + y1, pc ? (st ? st.mean.toFixed(1) + '%' : '—') : F.money(tot1), !pc && all && d.id !== 'summary' ? LRM((tot1 / all * 100).toFixed(1) + '%') + t(' من مجموع البيانات', ' of the dataset total') : '') +
      tile('bi-arrow-left-right', ch === null ? '#8a94a6' : ch >= 0 ? '#2f7d4c' : '#b5443d', t('التغير منذ ', 'Change since ') + y0, ch === null ? '—' : LRM((ch >= 0 ? '+' : '') + ch.toFixed(1) + '%'), pc ? '' : LRM((tot1 - tot0 >= 0 ? '+' : '') + F.money(tot1 - tot0))) +
      tile('bi-arrow-repeat', '#8a5fb0', t('متوسط النمو السنوي المركب', 'Compound annual growth'), cg === null ? '—' : LRM((cg >= 0 ? '+' : '') + cg.toFixed(1) + '%'), y0 + '–' + y1) +
      tile('bi-trophy', '#c9a13b', t('الأكبر في ', 'Largest in ') + y1, big ? esc(big.name) : '—', big ? (pc ? (big.s[y1] || 0).toFixed(1) + '%' : F.money(big.s[y1] || 0)) : '') +
      tile('bi-lightning-charge', '#d9734a', t('الأسرع نمواً', 'Fastest growing'), grow[0] ? esc(grow[0].it.name) : '—', grow[0] ? LRM((grow[0].g >= 0 ? '+' : '') + grow[0].g.toFixed(1) + '%') + t(' سنوياً', ' a year') : '') +
      tile('bi-bullseye', '#3d7ec9', t('تركّز (حصة الأكبر)', 'Concentration (top share)'), conc === null || pc ? '—' : LRM(conc.toFixed(1) + '%'), st ? t('الانحراف المعياري: ', 'Std. dev.: ') + (pc ? st.sd.toFixed(1) + '%' : F.money(st.sd)) : '');
    var ins = [];
    if (big && !pc) ins.push(t('أكبر عنصر في ', 'The largest item in ') + y1 + t(' هو ', ' is ') + '<b>' + esc(big.name) + '</b> (' + F.money(big.s[y1] || 0) + (tot1 ? t('، أي ', ', ') + LRM((big.s[y1] / tot1 * 100).toFixed(1) + '%') + t(' من المختار', ' of the selection') : '') + ').');
    if (ch !== null) ins.push(t('تغيّر مجموع العناصر المختارة بنسبة ', 'The selected items changed by ') + '<b class="' + (ch >= 0 ? 'up' : 'down') + '">' + LRM((ch >= 0 ? '+' : '') + ch.toFixed(1) + '%') + '</b>' + t(' بين ', ' between ') + y0 + t(' و', ' and ') + y1 + (cg !== null ? t('، بمتوسط نمو سنوي ', ', an average of ') + LRM(cg.toFixed(1) + '%') + t('.', ' a year.') : '.'));
    if (grow.length > 1) ins.push(t('الأسرع نمواً: ', 'Fastest growing: ') + '<b>' + esc(grow[0].it.name) + '</b> (' + grow[0].g.toFixed(1) + t('% سنوياً)، والأبطأ: ', '% a year); slowest: ') + '<b>' + esc(grow[grow.length - 1].it.name) + '</b> (' + grow[grow.length - 1].g.toFixed(1) + t('% سنوياً).', '% a year).'));
    var est = ys.filter(isEst); if (est.length) ins.push('<span class="bd-note">' + t('ملاحظة: أرقام السنوات ', 'Note: figures for ') + est[0] + (est.length > 1 ? '–' + est[est.length - 1] : '') + t(' مقدرة أو معاد تقديرها وقد تتغير.', ' are estimates or re-estimates and may change.') + '</span>');
    $('bdInsights').innerHTML = ins.length ? '<h4><i class="bi bi-lightbulb"></i> ' + t('قراءة سريعة', 'Quick reading') + '</h4><ul>' + ins.map(function (s) { return '<li>' + s + '</li>'; }).join('') + '</ul>' : '';
  }
  function drawTable(sel, ys) {
    var cd = chartDef(), cols = cd.kind === 'snap' ? [B.to] : cd.kind === 'pair' ? pairYears() : ys;
    var H = [t('العنصر', 'Item')].concat(cols.map(String));
    var showCagr = cols.length > 1 && B.m === 'value' && !ds().percent; var PCT = {}, CAGRI = -1; if (showCagr) { CAGRI = H.length; PCT[CAGRI] = 1; H.push(t('النمو السنوي المركب %', 'CAGR %')); }
    var tot = base(B.to, sel), showShare = B.m === 'value' && !ds().percent && ds().id !== 'summary'; if (showShare) { PCT[H.length] = 1; H.push(t('الحصة في ', 'Share in ') + B.to + ' %'); }
    var rows = sel.map(function (it) {
      var r = [it.name].concat(cols.map(function (y) { var v = M(it, y, sel, ys); return v === null ? null : Math.round(v * 100) / 100; }));
      if (showCagr) { var g = X.cagr(it, cols[0], cols[cols.length - 1]); r.push(g === null ? null : +g.toFixed(2)); }
      if (showShare) r.push(tot && it.s[B.to] ? +(it.s[B.to] / tot * 100).toFixed(2) : null);
      return { it: it, r: r };
    });
    var totRow = null;
    if (B.m === 'value' && !ds().percent && sel.length > 1 && ds().id !== 'summary') { totRow = [t('المجموع', 'Total')].concat(cols.map(function (y) { return sel.reduce(function (a, it) { return a + (it.s[y] || 0); }, 0); })); if (showCagr) { var a0 = totRow[1], a1 = totRow[cols.length]; totRow.push(a0 > 0 && a1 > 0 ? +((Math.pow(a1 / a0, 1 / (cols[cols.length - 1] - cols[0])) - 1) * 100).toFixed(2) : null); } if (showShare) totRow.push(tot ? +(totRow[cols.length] / tot * 100).toFixed(2) : null); }
    function cell(v, i) { if (i === 0) return v; if (v === null || v === undefined) return '—'; if (PCT[i]) { var o = (i === CAGRI && v >= 0 ? '+' : '') + v.toFixed(1) + '%'; return (RTL && (v < 0 || i === CAGRI)) ? '\u200E' + o + '\u200E' : o; } return fmt(v); }
    var head = '<tr>' + H.map(function (h, i) { return '<th' + (i ? ' class="r"' : '') + '><button type="button" tabindex="-1">' + esc(h) + (i && cols[i - 1] && isEst(cols[i - 1]) ? ' *' : '') + '</button></th>'; }).join('') + '</tr>';
    var body = rows.map(function (o) { return '<tr style="--sc:' + o.it.color + '">' + o.r.map(function (v, i) { return i === 0 ? '<td class="et-ent"><span class="et-link"><span class="xp-dot"></span><span class="et-nm"><b>' + esc(v) + '</b></span></span></td>' : '<td class="r">' + cell(v, i) + '</td>'; }).join('') + '</tr>'; }).join('');
    if (totRow) body += '<tr class="bd-total">' + totRow.map(function (v, i) { return i === 0 ? '<td><b>' + esc(v) + '</b></td>' : '<td class="r"><b>' + cell(v, i) + '</b></td>'; }).join('') + '</tr>';
    $('bdThead').innerHTML = head; $('bdTbody').innerHTML = body || '<tr><td><div class="xp-empty">' + t('لا توجد بيانات', 'No data') + '</div></td></tr>';
    $('bdDataSub').textContent = measureName() + (cols.some(isEst) ? ' · * ' + t('أرقام مقدرة', 'estimated figures') : '');
    $('bdTableView').innerHTML = '<div class="et-table-wrap"><table class="et-table bd-table"><thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>';
    LAST = { header: H, rows: rows.map(function (o) { return o.r; }).concat(totRow ? [totRow] : []) };
  }

  /* ---------- state: hash, saved reports ---------- */
  var KEYS = ['mode', 'ds', 'items', 'from', 'to', 'm', 'c', 'v', 'l', 's', 'u', 'title'];
  function writeHash() { var p = new URLSearchParams(); KEYS.forEach(function (k) { var v = B[k]; if (k === 'items') v = B.items.join(','); if (typeof v === 'boolean') v = v ? 1 : 0; if (v !== '' && v !== null && v !== undefined) p.set(k, v); }); history.replaceState(null, '', '#' + p.toString()); }
  function readHash() { var p = new URLSearchParams(location.hash.slice(1)); KEYS.forEach(function (k) { if (!p.has(k)) return; var v = p.get(k); if (k === 'items') B.items = v ? v.split(',') : []; else if (k === 'from' || k === 'to') B[k] = +v; else if (k === 'v' || k === 'l') B[k] = v === '1'; else B[k] = v; }); }
  function saved() { try { return JSON.parse(localStorage.getItem('gbd:reports') || '[]'); } catch (e) { return []; } }
  function drawSaved() {
    var list = saved();
    $('bdSavedList').innerHTML = list.length ? list.map(function (r, i) { return '<li class="d-flex align-items-center"><a class="dropdown-item" href="#' + r.h + '" data-load="' + i + '"><i class="bi bi-file-earmark-bar-graph"></i> ' + esc(r.name) + '</a><button class="btn btn-sm text-danger" data-del="' + i + '" aria-label="' + t('حذف', 'Delete') + '"><i class="bi bi-trash"></i></button></li>'; }).join('')
      : '<li><span class="dropdown-item-text text-ink-3 small">' + t('لا توجد تقارير محفوظة بعد', 'No saved reports yet') + '</span></li>';
  }
  function applyTemplate(tp) {
    var s = tp.s; B.ds = s.ds; B.items = s.items.slice(); B.c = s.c; B.m = s.m; B.title = EN ? tp.en : tp.ar; if (s.mode) B.mode = s.mode;
    var ys = yearsWithData(ds()), last = ys.filter(function (y) { return y <= +root.dataset.year; }).pop() || ys[ys.length - 1];
    B.to = last; B.from = s.range === 'last' ? last : s.range === '5' ? ys[Math.max(0, ys.indexOf(last) - 5)] : ys[0];
    drawDatasets(); drawCharts(); render();
    $('bdOut').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ---------- exports ---------- */
  function exportAll(kind) {
    var name = 'gbd-report-' + B.ds + '-' + B.to, title = $('bdOutTitle').textContent;
    if (kind === 'png') { if (B.c === 'table') return X.xls([{ name: title, title: title, header: LAST.header, rows: LAST.rows }], name); return X.png($('bdChart'), name); }
    if (kind === 'csv') return X.csv(LAST.header, LAST.rows, name);
    if (kind === 'json') return X.json({ title: title, subtitle: $('bdOutSub').textContent, settings: B, header: LAST.header, rows: LAST.rows, source: t('دائرة الموازنة العامة', 'General Budget Department') }, name);
    var stats = [].slice.call(document.querySelectorAll('#bdStats .bd-stat')).map(function (s) { return [s.querySelector('small').textContent, s.querySelector('b').textContent, (s.querySelector('div > span') || {}).textContent || '']; });
    var ins = [].slice.call(document.querySelectorAll('#bdInsights li')).map(function (li) { return [li.textContent]; });
    X.xls([{ name: t('البيانات', 'Data'), title: title + ' — ' + $('bdOutSub').textContent, header: LAST.header, rows: LAST.rows, note: t('المصدر: دائرة الموازنة العامة', 'Source: General Budget Department') },
      { name: t('الإحصاءات', 'Statistics'), title: title, header: [t('المؤشر', 'Indicator'), t('القيمة', 'Value'), t('ملاحظة', 'Note')], rows: stats.concat([['', '', '']]).concat(ins.map(function (r) { return [t('قراءة', 'Insight'), r[0], '']; })) },
      { name: t('إعدادات التقرير', 'Report settings'), header: [t('الإعداد', 'Setting'), t('القيمة', 'Value')], rows: [[t('البيانات', 'Data'), ds().label], [t('العناصر', 'Items'), selected().map(function (s) { return s.name; }).join(' | ')], [t('الفترة', 'Period'), B.from + '–' + B.to], [t('المقياس', 'Measure'), measureName()], [t('الشكل', 'Chart'), EN ? chartDef().en : chartDef().ar], [t('الرابط', 'Link'), location.href]] }], name);
  }

  /* ---------- events ---------- */
  function bind() {
    $('bdDatasets').addEventListener('click', function (e) { var b = e.target.closest('[data-ds]'); if (!b || b.dataset.ds === B.ds) return; B.ds = b.dataset.ds; B.items = []; $('bdItemSearch').value = ''; drawDatasets(); render(); });
    $('bdItems').addEventListener('change', function (e) {
      var cb = e.target.closest('input[type=checkbox]'); if (!cb) return;
      if (!B.items.length) B.items = [];
      var k = cb.value, i = B.items.indexOf(k); if (cb.checked && i < 0) B.items.push(k); if (!cb.checked && i >= 0) B.items.splice(i, 1); render();
    });
    $('bdItemSearch').addEventListener('input', drawItems);
    $('bdQuick').addEventListener('click', function (e) {
      var b = e.target.closest('[data-q]'); if (!b) return; var d = ds(), y = B.to, srt = d.items.filter(function (it) { return it.s[y] !== undefined; }).sort(function (a, c) { return Math.abs(c.s[y] || 0) - Math.abs(a.s[y] || 0); });
      B.items = b.dataset.q === 'top5' ? srt.slice(0, 5).map(function (x) { return x.key; }) : b.dataset.q === 'top10' ? srt.slice(0, 10).map(function (x) { return x.key; }) : b.dataset.q === 'all' ? srt.map(function (x) { return x.key; }) : [];
      render();
    });
    $('bdFrom').addEventListener('change', function () { B.from = +this.value; if (B.from > B.to) B.to = B.from; render(); });
    $('bdTo').addEventListener('change', function () { B.to = +this.value; if (B.from > B.to) B.from = B.to; render(); });
    $('bdYearPresets').addEventListener('click', function (e) {
      var b = e.target.closest('[data-p]'); if (!b) return; var ys = yearsWithData(ds()), last = ys.filter(function (y) { return y <= +root.dataset.year; }).pop() || ys[ys.length - 1];
      if (b.dataset.p === 'last') { B.from = B.to = last; } else if (b.dataset.p === '5') { B.to = last; B.from = ys[Math.max(0, ys.indexOf(last) - 4)]; }
      else if (b.dataset.p === 'actual') { var act = ys.filter(function (y) { return C.ytype[y] === 'actual'; }); B.from = act[0]; B.to = act[act.length - 1]; } else { B.from = ys[0]; B.to = ys[ys.length - 1]; }
      render();
    });
    $('bdMeasure').addEventListener('click', function (e) { var b = e.target.closest('[data-m]'); if (!b) return; var why = measureBlock(b.dataset.m); if (why) return toast(why); B.m = b.dataset.m; render(); });
    $('bdCharts').addEventListener('click', function (e) {
      var b = e.target.closest('[data-c]'); if (!b) return; var why = chartBlock(b.dataset.c); if (why) return toast(why); B.c = b.dataset.c; var cd = chartDef();
      var ys = yearsWithData(ds());
      if (cd.kind !== 'snap' && B.from === B.to) { B.from = ys[Math.max(0, ys.indexOf(B.to) - 5)]; }
      drawCharts(); render();
    });
    $('bdValues').addEventListener('change', function () { B.v = this.checked; render(); });
    $('bdLegend').addEventListener('change', function () { B.l = this.checked; render(); });
    $('bdSort').addEventListener('change', function () { B.s = this.value; render(); });
    $('bdUnit').addEventListener('change', function () { B.u = this.value; render(); });
    $('bdTitle').addEventListener('input', function () { B.title = this.value; $('bdOutTitle').textContent = this.value || $('bdOutTitle').textContent; writeHash(); });
    $('bdTitle').addEventListener('change', render);
    document.querySelector('.bd-mode').addEventListener('click', function (e) { var b = e.target.closest('[data-mode]'); if (!b) return; B.mode = b.dataset.mode; if (B.mode === 'simple') { B.m = 'value'; var cd = chartDef(); if (cd.pro) B.c = 'bar'; } drawCharts(); render(); });
    $('bdTplGrid').addEventListener('click', function (e) { var b = e.target.closest('[data-tpl]'); if (b) applyTemplate(TEMPLATES[+b.dataset.tpl]); });
    document.querySelector('.bd-export').addEventListener('click', function (e) { var b = e.target.closest('[data-e]'); if (b) exportAll(b.dataset.e); });
    $('bdSave').addEventListener('click', function () {
      var name = prompt(t('اسم التقرير:', 'Report name:'), $('bdOutTitle').textContent); if (!name) return;
      var list = saved(); list.unshift({ name: name, h: location.hash.slice(1) }); try { localStorage.setItem('gbd:reports', JSON.stringify(list.slice(0, 30))); } catch (e2) {} drawSaved(); toast(t('تم حفظ التقرير في هذا المتصفح', 'Report saved in this browser'));
    });
    $('bdSavedList').addEventListener('click', function (e) {
      var del = e.target.closest('[data-del]'); if (del) { e.preventDefault(); e.stopPropagation(); var l = saved(); l.splice(+del.dataset.del, 1); localStorage.setItem('gbd:reports', JSON.stringify(l)); drawSaved(); return; }
      var a = e.target.closest('[data-load]'); if (a) { e.preventDefault(); location.hash = saved()[+a.dataset.load].h; readHash(); drawDatasets(); drawCharts(); render(); }
    });
    $('bdLink').addEventListener('click', function () { var u = location.href; (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { toast(t('تم نسخ رابط التقرير', 'Report link copied')); }, function () { prompt(t('انسخ الرابط:', 'Copy the link:'), u); }); });
  }
  function toast(msg) { var d = document.createElement('div'); d.className = 'bd-toast'; d.textContent = msg; document.body.appendChild(d); setTimeout(function () { d.classList.add('on'); }, 10); setTimeout(function () { d.remove(); }, 2600); }

  X.load().then(function (cube) {
    C = cube; DS = X.datasets(C);
    B.to = +root.dataset.year; B.from = B.to;
    readHash();
    if (!location.hash) { var ys = yearsWithData(ds()); B.to = ys.filter(function (y) { return y <= +root.dataset.year; }).pop() || ys[ys.length - 1]; B.from = B.to; }
    drawTemplates(); drawDatasets(); drawCharts(); drawSaved(); bind(); render();
    root.classList.add('ready');
  }).catch(function (e) { root.insertAdjacentHTML('afterbegin', '<div class="alert alert-warning">' + t('تعذر تحميل البيانات', 'Could not load the data') + '</div>'); console.error(e); });
})();

/* ---------- builder steps as tabs: one step at a time, each tab shows the current choice ---------- */
(function () {
  var panel = document.getElementById('bdPanel'), tabsBox = document.getElementById('bdTabs');
  if (!panel || !tabsBox) return;
  var steps = [].slice.call(panel.querySelectorAll(':scope > .bd-step')), tabs = [].slice.call(tabsBox.querySelectorAll('[data-step]'));
  var KEY = 'gbd:bdstep', cur = +(sessionStorage.getItem(KEY) || 0);
  var RTL = document.documentElement.dir === 'rtl', EN = (document.documentElement.lang || '').slice(0, 2) === 'en';
  function txt(sel) { var e = panel.querySelector(sel); return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; }
  function visible(i) { return tabs[i] && getComputedStyle(tabs[i]).display !== 'none'; }
  function vis() { return tabs.map(function (_, i) { return i; }).filter(visible); }
  function summaries() {
    var opts = ['bdValues', 'bdLegend'].filter(function (id) { var e = document.getElementById(id); return e && e.checked && getComputedStyle(e.closest('label')).display !== 'none'; }).length;
    var f = document.getElementById('bdFrom'), t = document.getElementById('bdTo');
    var per = f && t && f.value ? (f.value === t.value ? f.value : (RTL ? t.value + '–' + f.value : f.value + '–' + t.value)) : '';
    var s = [txt('#bdDatasets .active b'), txt('#bdItemCount'), per,
      txt('#bdMeasure .active'), txt('#bdCharts .active span'),
      opts + (EN ? ' on' : ' مفعّلة')];
    tabs.forEach(function (tb, i) { var sm = tb.querySelector('[data-sum]'); var v = s[i] || '—'; if (sm && sm.textContent !== v) { sm.textContent = v; sm.title = v; } });
  }
  function show(i, focus) {
    var v = vis(); if (v.indexOf(i) < 0) i = v[0];
    cur = i; sessionStorage.setItem(KEY, i);
    steps.forEach(function (st, k) { st.hidden = k !== i; });
    tabs.forEach(function (tb, k) { var on = k === i; tb.classList.toggle('active', on); tb.setAttribute('aria-selected', on); tb.tabIndex = on ? 0 : -1; });
    var pos = v.indexOf(i), nav = document.getElementById('bdStepNav');
    nav.querySelector('[data-go="-1"]').disabled = pos <= 0;
    var nx = nav.querySelector('[data-go="1"]'); nx.disabled = pos >= v.length - 1;
    nav.querySelector('.bd-step-dots').innerHTML = v.map(function (k) { return '<i class="' + (k === i ? 'on' : '') + '"></i>'; }).join('');
    if (focus) tabs[i].focus();
    summaries();
  }
  tabs.forEach(function (tb, k) { tb.setAttribute('aria-controls', steps[k].id || (steps[k].id = 'bdStep' + k)); steps[k].setAttribute('role', 'tabpanel'); tb.addEventListener('click', function () { show(k); }); });
  tabsBox.addEventListener('keydown', function (e) {
    var v = vis(), pos = v.indexOf(cur), d = { ArrowRight: RTL ? -1 : 1, ArrowLeft: RTL ? 1 : -1, Home: -99, End: 99 }[e.key];
    if (d === undefined) return; e.preventDefault();
    show(v[Math.max(0, Math.min(v.length - 1, Math.abs(d) === 99 ? (d < 0 ? 0 : v.length - 1) : pos + d))], true);
  });
  document.getElementById('bdStepNav').addEventListener('click', function (e) {
    var b = e.target.closest('[data-go]'); if (!b) return; var v = vis(); show(v[v.indexOf(cur) + +b.dataset.go] ?? cur);
  });
  var t0; function later() { clearTimeout(t0); t0 = setTimeout(function () { if (!visible(cur)) show(cur); else summaries(); }, 60); }
  document.addEventListener('click', later); document.addEventListener('change', later); document.addEventListener('input', later);
  new MutationObserver(later).observe(panel, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  show(cur);
})();
