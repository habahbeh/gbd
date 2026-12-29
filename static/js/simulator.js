/* وازِن الموازنة بنفسك — budget simulator.
   Levers: tax / non-tax revenue and grants, and spending per sector (percent change on the budget-law figure).
   The scenario keeps the official deficit as its anchor: new deficit = official deficit + Δrevenue − Δspending. */
(function () {
  var X = window.GBX, t = X.t, EN = X.EN, F = window.GBDfmt, RTL = GBD.RTL;
  var $ = function (id) { return document.getElementById(id); };
  var LRM = '‎';
  var C, Y, REV = [], EXP = [], S = {};          // S: lever key -> percent change
  var REV_KEYS = [['tax_revenue', 'bi-receipt', '#0f7c7a', -30, 30], ['nontax_revenue', 'bi-bank', '#c9a13b', -30, 30], ['grants', 'bi-globe2', '#3d6fb6', -100, 50]];

  function sv(k, y) { var s = C.summary[k]; return s && s.s[y] !== undefined ? s.s[y] : null; }
  function money(v) { return F.money(v); }
  function signed(v, fmt) { if (v === null || v === undefined) return '—'; var s = (v > 0 ? '+' : v < 0 ? '−' : '') + fmt(Math.abs(v)); return RTL ? LRM + s + LRM : s; }
  function pctTxt(p) { return signed(p, function (x) { return (+x).toFixed(Math.abs(p) % 1 ? 1 : 0) + '%'; }); }
  function bdi(s) { return '<bdi dir="ltr">' + s + '</bdi>'; }

  /* ---------- levers ---------- */
  function build() {
    REV = REV_KEYS.map(function (r) { return { key: 'r:' + r[0], k: r[0], name: C.summary[r[0]].name, icon: r[1], color: r[2], min: r[3], max: r[4], base: sv(r[0], Y) || 0, kind: 'rev' }; }).filter(function (r) { return r.base; });
    EXP = C.sectorItems.map(function (s) { return { key: 's:' + s.key, name: s.name.replace(/^قطاع\s*/, ''), icon: s.icon || 'bi-building', color: s.color, min: -30, max: 30, base: s.s[Y] || 0, kind: 'exp' }; })
      .filter(function (s) { return s.base > 0; }).sort(function (a, b) { return b.base - a.base; });
    $('smRev').innerHTML = REV.map(row).join('');
    $('smExp').innerHTML = EXP.map(row).join('');
    document.querySelectorAll('.sm-lever input').forEach(function (inp) {
      inp.addEventListener('input', function () { S[inp.dataset.k] = +inp.value; update(); });
    });
  }
  function row(l) {
    var v = S[l.key] || 0;
    return '<div class="sm-lever" style="--c:' + l.color + '" data-k="' + l.key + '">' +
      '<div class="sm-lv-h"><span class="sm-ic"><i class="bi ' + l.icon + '"></i></span><b>' + l.name + '</b><span class="sm-pct" data-pct>' + bdi(pctTxt(v)) + '</span></div>' +
      '<input type="range" class="form-range" min="' + l.min + '" max="' + l.max + '" step="1" value="' + v + '" data-k="' + l.key + '" aria-label="' + l.name + '">' +
      '<div class="sm-lv-f"><small>' + t('في القانون: ', 'In the law: ') + bdi(money(l.base)) + '</small><small data-new></small></div></div>';
  }

  /* ---------- scenario ---------- */
  function calc() {
    var dRev = 0, dDom = 0, dExp = 0, parts = [];
    REV.forEach(function (l) { var d = l.base * (S[l.key] || 0) / 100; dRev += d; if (l.k !== 'grants') dDom += d; if (d) parts.push({ l: l, d: d, eff: d }); });
    EXP.forEach(function (l) { var d = l.base * (S[l.key] || 0) / 100; dExp += d; if (d) parts.push({ l: l, d: d, eff: -d }); });
    var rev0 = sv('total_revenue', Y), exp0 = sv('total_exp', Y), def0 = sv('deficit_after', Y), defb0 = sv('deficit_before', Y), r0 = sv('deficit_after_gdp', Y);
    if (def0 === null && rev0 !== null && exp0 !== null) def0 = rev0 - exp0;
    var gdp = (r0 && def0) ? def0 / (r0 / 100) : null;
    var def1 = def0 + dRev - dExp, defb1 = defb0 === null ? null : defb0 + dDom - dExp;
    return { rev0: rev0, exp0: exp0, def0: def0, rev1: rev0 + dRev, exp1: exp0 + dExp, def1: def1, defb0: defb0, defb1: defb1, gdp: gdp,
             r0: gdp ? def0 / gdp * 100 : null, r1: gdp ? def1 / gdp * 100 : null, dRev: dRev, dExp: dExp, parts: parts };
  }

  function update() {
    var R = calc();
    document.querySelectorAll('.sm-lever').forEach(function (el) {
      var l = REV.concat(EXP).filter(function (x) { return x.key === el.dataset.k; })[0], p = S[l.key] || 0;
      el.querySelector('[data-pct]').innerHTML = bdi(pctTxt(p));
      el.classList.toggle('changed', !!p);
      el.querySelector('[data-new]').innerHTML = p ? t('في سيناريوك: ', 'Your scenario: ') + bdi(money(l.base * (1 + p / 100))) : '';
      el.querySelector('input').value = p;
    });
    kpis(R); verdict(R); charts(R); table(R); hash();
    var rt = $('sm').dataset; rt.def0 = R.def0; rt.def1 = R.def1; rt.exp0 = R.exp0; rt.exp1 = R.exp1; rt.rev0 = R.rev0; rt.rev1 = R.rev1;   /* read by the e2e tests */
    var d = R.def1 - R.def0;
    $('smMini').innerHTML = '<span><small>' + t('العجز بعد المنح', 'Deficit after grants') + '</small><b>' + bdi((R.def1 >= 0 ? t('فائض ', 'surplus ') : '') + money(Math.abs(R.def1))) + '</b></span>' +
      '<span class="' + (d > 0 ? 'up' : d < 0 ? 'down' : '') + '">' + (d ? bdi(signed(d, money)) : t('دون تغيير', 'unchanged')) + '</span><i class="bi bi-arrow-down-circle"></i>';
  }

  function kpis(R) {
    var card = function (ic, cls, label, v0, v1, fmt, good) {
      var d = v1 - v0, tone = !d ? '' : (good(d) ? 'up' : 'down');
      return '<div class="sm-kpi ' + cls + '"><span class="sm-kpi-ic"><i class="bi ' + ic + '"></i></span><small>' + label + '</small>' +
        '<b>' + bdi(fmt(v1)) + '</b><span class="sm-kpi-d ' + tone + '">' + (d ? bdi(signed(d, fmt)) : t('دون تغيير', 'unchanged')) + '</span>' +
        '<em>' + t('في القانون: ', 'In the law: ') + bdi(fmt(v0)) + '</em></div>';
    };
    var pf = function (v) { return v === null ? '—' : (RTL && v < 0 ? LRM : '') + v.toFixed(1) + '%' + (RTL && v < 0 ? LRM : ''); };
    var mf = function (v) { return (v < 0 ? '−' : '') + money(Math.abs(v)); };
    $('smKpis').innerHTML =
      card('bi-cash-stack', 'c-green', t('الإيرادات العامة', 'Total revenue'), R.rev0, R.rev1, money, function (d) { return d > 0; }) +
      card('bi-wallet2', 'c-orange', t('النفقات العامة', 'Total spending'), R.exp0, R.exp1, money, function (d) { return d < 0; }) +
      card('bi-graph-down-arrow', 'c-red', t('العجز بعد المنح', 'Deficit after grants'), R.def0, R.def1, mf, function (d) { return d > 0; }) +
      (R.gdp ? card('bi-percent', 'c-purple', t('العجز إلى الناتج المحلي', 'Deficit to GDP'), R.r0, R.r1, pf, function (d) { return d > 0; }) :
        card('bi-graph-down', 'c-purple', t('العجز قبل المنح', 'Deficit before grants'), R.defb0, R.defb1, mf, function (d) { return d > 0; }));
  }

  function verdict(R) {
    var d = R.def1 - R.def0, el = $('smVerdict');
    if (!R.parts.length) { el.className = 'sm-verdict'; el.innerHTML = '<i class="bi bi-lightbulb"></i> <span class="d-print-none">' + t('حرّك المؤشرات لترى كيف يتغير العجز. ', 'Move the sliders to see the deficit change. ') + '</span>' + t('العجز في قانون موازنة ', 'The deficit in the ') + Y + t(' هو ', ' budget law is ') + bdi(money(Math.abs(R.def0))) + (R.r0 !== null ? ' (' + bdi(Math.abs(R.r0).toFixed(1) + '%') + t(' من الناتج المحلي', ' of GDP') + ')' : '') + '.'; return; }
    var balanced = R.def1 >= 0;
    el.className = 'sm-verdict ' + (balanced ? 'ok' : d > 0 ? 'good' : 'bad');
    var s = balanced ? t('أحسنت! سيناريوك يحقق ', 'Well done! Your scenario reaches ') + (R.def1 > 0 ? t('فائضاً قدره ', 'a surplus of ') + bdi(money(R.def1)) : t('توازناً تاماً', 'a balanced budget')) + '. '
      : (d > 0 ? t('سيناريوك يخفض العجز بمقدار ', 'Your scenario cuts the deficit by ') : t('سيناريوك يزيد العجز بمقدار ', 'Your scenario raises the deficit by ')) + bdi(money(Math.abs(d))) +
        ' (' + bdi(Math.abs(d / R.def0 * 100).toFixed(1) + '%') + ')' + t('، ليصبح ', ', to ') + bdi(money(Math.abs(R.def1))) + (R.r1 !== null ? t(' أي ', ', or ') + bdi(Math.abs(R.r1).toFixed(1) + '%') + t(' من الناتج المحلي', ' of GDP') : '') + '. ';
    if (!balanced) s += t('لموازنة الموازنة تحتاج إلى ', 'To balance the budget you need another ') + bdi(money(Math.abs(R.def1))) + t(' إضافية من خفض الإنفاق أو زيادة الإيرادات.', ' from spending cuts or revenue increases.');
    el.innerHTML = '<i class="bi ' + (balanced ? 'bi-patch-check-fill' : d > 0 ? 'bi-arrow-down-circle-fill' : 'bi-exclamation-circle-fill') + '"></i> ' + s;
  }

  function charts(R) {
    var nm = [t('الإيرادات', 'Revenue'), t('النفقات', 'Spending'), t('العجز بعد المنح', 'Deficit after grants')];
    GBD.mount('#smBalance', function (b) {
      var lab = function (p) { return b._show ? GBD.short(Math.abs(p.value)) : ''; };
      return GBD.merge(b, { legend: { show: true, top: 0, textStyle: { color: b._ink2 } }, grid: { top: 40, left: 12, right: 12, bottom: 6, containLabel: true },
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: function (ps) { return '<b>' + ps[0].axisValue + '</b>' + ps.map(function (p) { return GBD.tipRow(p.color, p.seriesName, money(Math.abs(p.value))); }).join(''); } },
        xAxis: GBD.merge(GBD.axisCommon(b), { type: 'category', data: nm, inverse: RTL }),
        yAxis: GBD.merge(GBD.axisCommon(b), { type: 'value', position: RTL ? 'right' : 'left', axisLabel: { formatter: GBD.axisMoney } }),
        series: [
          { name: t('قانون الموازنة ', 'Budget law ') + Y, type: 'bar', barMaxWidth: 46, itemStyle: { color: '#c3ccd8' }, data: [R.rev0, R.exp0, Math.abs(R.def0)].map(function (v, i) { return { value: v, itemStyle: { color: ['#9cc9b4', '#e8b896', '#e3a5a0'][i], borderRadius: [6, 6, 0, 0] } }; }),
            label: { show: true, position: 'top', fontSize: 11, fontWeight: 700, color: b._ink2, formatter: lab } },
          { name: t('سيناريوك', 'Your scenario'), type: 'bar', barMaxWidth: 46, itemStyle: { color: '#14213d' }, data: [R.rev1, R.exp1, Math.abs(R.def1)].map(function (v, i) { return { value: v, itemStyle: { color: ['#2f7d4c', '#c4622a', R.def1 >= 0 ? '#2f7d4c' : '#b5443d'][i], borderRadius: [6, 6, 0, 0] } }; }),
            label: { show: true, position: 'top', fontSize: 11, fontWeight: 800, color: b._ink, formatter: lab } }] });
    });
    var parts = R.parts.slice().sort(function (a, b) { return Math.abs(b.eff) - Math.abs(a.eff); }).slice(0, 12).reverse();
    var box = $('smChanges');
    box.style.height = Math.max(180, 46 + parts.length * 34) + 'px';
    if (!parts.length) { var i0 = echarts.getInstanceByDom(box); if (i0) i0.dispose(); box.innerHTML = '<div class="sm-empty empty"><i class="bi bi-sliders"></i>' + t('لم تغيّر أي بند بعد', 'You have not changed anything yet') + '</div>'; return; }
    if (box.querySelector('.sm-empty')) box.innerHTML = '';
    GBD.mount(box, function (b) {
      return GBD.merge(b, { legend: { show: false }, grid: { top: 8, bottom: 8, left: 12, right: 12, containLabel: true },
        tooltip: { trigger: 'item', formatter: function (p) { var x = parts[p.dataIndex]; return '<b>' + x.l.name + '</b>' + GBD.tipRow(p.color, pctTxt(S[x.l.key]), (x.eff > 0 ? t('يخفض العجز ', 'Cuts the deficit by ') : t('يزيد العجز ', 'Raises the deficit by ')) + money(Math.abs(x.eff))); } },
        xAxis: GBD.merge(GBD.axisCommon(b), { type: 'value', inverse: RTL, axisLabel: { formatter: function (v) { return (v < 0 ? '−' : v > 0 ? '+' : '') + GBD.axisMoney(Math.abs(v)); } } }),
        yAxis: GBD.merge(GBD.axisCommon(b), { type: 'category', position: RTL ? 'right' : 'left', data: parts.map(function (x) { return x.l.name; }), axisLabel: { width: 170, overflow: 'truncate' } }),
        series: [{ type: 'bar', barMaxWidth: 22, data: parts.map(function (x) { return { value: x.eff, itemStyle: { color: x.eff > 0 ? '#2f7d4c' : '#b5443d', borderRadius: 4 } }; }),
          label: { show: b._show, position: RTL ? 'left' : 'right', fontSize: 11, fontWeight: 700, color: b._ink2, formatter: function (p) { return (p.value > 0 ? '+' : '−') + GBD.short(Math.abs(p.value)); } } }] });
    }, { values: false });
  }

  function table(R) {
    var rows = REV.concat(EXP).filter(function (l) { return S[l.key]; });
    var h = '<thead><tr><th>' + t('البند', 'Item') + '</th><th>' + t('في القانون', 'In the law') + '</th><th>' + t('التغيير', 'Change') + '</th><th>' + t('في السيناريو', 'Scenario') + '</th><th>' + t('الأثر على العجز', 'Effect on deficit') + '</th></tr></thead><tbody>';
    if (!rows.length) h += '<tr><td colspan="5" class="text-center text-ink-3">' + t('لا توجد تغييرات — السيناريو يطابق قانون الموازنة', 'No changes — the scenario matches the budget law') + '</td></tr>';
    rows.forEach(function (l) { var p = S[l.key], d = l.base * p / 100, eff = l.kind === 'rev' ? d : -d;
      h += '<tr><td><i class="dot" style="background:' + l.color + '"></i>' + l.name + '</td><td>' + bdi(money(l.base)) + '</td><td>' + bdi(pctTxt(p)) + '</td><td>' + bdi(money(l.base + d)) + '</td><td class="' + (eff > 0 ? 'pos' : 'neg') + '">' + bdi(signed(eff, money)) + '</td></tr>'; });
    h += '</tbody><tfoot><tr><th>' + t('العجز بعد المنح', 'Deficit after grants') + '</th><th>' + bdi(money(Math.abs(R.def0))) + '</th><th></th><th>' + bdi((R.def1 >= 0 ? t('فائض ', 'surplus ') : '') + money(Math.abs(R.def1))) + '</th><th>' + bdi(signed(R.def1 - R.def0, money)) + '</th></tr></tfoot>';
    $('smTable').innerHTML = h;
  }

  /* ---------- presets, link, export ---------- */
  var PRESETS = [
    { id: 'balance', icon: 'bi-magic', label: t('وازِن تلقائياً', 'Auto-balance'), run: function () {
        var R = calc(), need = -R.def1; if (need <= 0) return;
        var tot = EXP.reduce(function (a, l) { return a + l.base; }, 0), p = Math.max(-30, -Math.ceil(need / tot * 100));
        EXP.forEach(function (l) { S[l.key] = Math.max(l.min, (S[l.key] || 0) + p); }); } },
    { id: 'austerity', icon: 'bi-scissors', label: t('ترشيد 5% في كل القطاعات', '5% cut in every sector'), run: function () { EXP.forEach(function (l) { S[l.key] = -5; }); } },
    { id: 'services', icon: 'bi-heart-pulse', label: t('أولوية التعليم والصحة +10%', 'Education & health +10%'), run: function () { EXP.forEach(function (l) { if (/التعليم|الصحة|Educ|Health/i.test(l.name)) S[l.key] = 10; }); } },
    { id: 'tax', icon: 'bi-receipt', label: t('إيرادات ضريبية +5%', 'Tax revenue +5%'), run: function () { S['r:tax_revenue'] = 5; } },
    { id: 'nogrants', icon: 'bi-globe2', label: t('موازنة دون منح', 'No grants'), run: function () { S['r:grants'] = -100; } }
  ];
  function presets() {
    $('smPresets').innerHTML = '<span class="sm-pre-h"><i class="bi bi-lightning-charge"></i>' + t('جرّب:', 'Try:') + '</span>' + PRESETS.map(function (p) { return '<button type="button" class="sm-pre" data-p="' + p.id + '"><i class="bi ' + p.icon + '"></i>' + p.label + '</button>'; }).join('');
    $('smPresets').addEventListener('click', function (e) { var b = e.target.closest('[data-p]'); if (!b) return; PRESETS.filter(function (p) { return p.id === b.dataset.p; })[0].run(); update(); });
  }
  function hash() {
    var parts = Object.keys(S).filter(function (k) { return S[k]; }).map(function (k) { return k + ':' + S[k]; });
    history.replaceState(null, '', '#y=' + Y + (parts.length ? '&c=' + parts.join(',') : ''));
  }
  function readHash() {
    var q = new URLSearchParams(location.hash.slice(1)); S = {};
    (q.get('c') || '').split(',').filter(Boolean).forEach(function (p) { var i = p.lastIndexOf(':'); var v = +p.slice(i + 1); if (!isNaN(v)) S[p.slice(0, i)] = v; });
    return +q.get('y') || null;
  }
  function exportXls() {
    var R = calc(), rows = REV.concat(EXP).map(function (l) { var p = S[l.key] || 0, d = l.base * p / 100; return [l.name, Math.round(l.base), p, Math.round(l.base + d), Math.round(l.kind === 'rev' ? d : -d)]; });
    X.xls([{ name: t('السيناريو', 'Scenario'), title: t('سيناريو موازنة ', 'Budget scenario ') + Y, header: [t('البند', 'Item'), t('في القانون', 'In the law'), t('التغيير %', 'Change %'), t('في السيناريو', 'Scenario'), t('الأثر على العجز', 'Effect on deficit')], rows: rows,
             note: t('محاكاة توضيحية — المصدر: قانون الموازنة العامة', 'Illustrative simulation — source: General Budget Law') },
           { name: t('الخلاصة', 'Summary'), header: [t('المؤشر', 'Indicator'), t('في القانون', 'In the law'), t('في السيناريو', 'Scenario')],
             rows: [[t('الإيرادات العامة', 'Total revenue'), Math.round(R.rev0), Math.round(R.rev1)], [t('النفقات العامة', 'Total spending'), Math.round(R.exp0), Math.round(R.exp1)],
                    [t('العجز بعد المنح', 'Deficit after grants'), Math.round(R.def0), Math.round(R.def1)], [t('العجز إلى الناتج المحلي %', 'Deficit to GDP %'), R.r0 === null ? null : +R.r0.toFixed(2), R.r1 === null ? null : +R.r1.toFixed(2)]] }], 'gbd-simulator-' + Y);
  }
  function toast(msg) { var d = document.createElement('div'); d.className = 'cm-toast'; d.textContent = msg; document.body.appendChild(d); setTimeout(function () { d.remove(); }, 2200); }

  X.load().then(function (cube) {
    C = cube;
    var ys = C.years.filter(function (y) { return sv('total_exp', y) && sv('total_revenue', y) && C.sectorItems.some(function (s) { return s.s[y]; }); });
    var hy = readHash(), dy = +$('sm').dataset.year;
    Y = ys.indexOf(hy) >= 0 ? hy : ys.indexOf(dy) >= 0 ? dy : ys[ys.length - 1];
    $('smYear').innerHTML = ys.slice().reverse().map(function (y) { return '<option value="' + y + '"' + (y === Y ? ' selected' : '') + '>' + y + (C.ytype[y] && C.ytype[y] !== 'actual' ? ' (' + C.typeNames[C.ytype[y]] + ')' : '') + '</option>'; }).join('');
    $('smYear').addEventListener('change', function () { Y = +this.value; build(); update(); });
    presets(); build(); update();
    $('smReset').addEventListener('click', function () { S = {}; update(); });
    $('smLink').addEventListener('click', function () { (navigator.clipboard ? navigator.clipboard.writeText(location.href) : Promise.reject()).then(function () { toast(t('تم نسخ رابط السيناريو', 'Scenario link copied')); }, function () { prompt('', location.href); }); });
    $('smXls').addEventListener('click', exportXls);
    document.querySelectorAll('[data-all]').forEach(function (b) { b.addEventListener('click', function () { var st = +b.dataset.all; EXP.forEach(function (l) { S[l.key] = Math.max(l.min, Math.min(l.max, (S[l.key] || 0) + st)); }); update(); }); });
  });
})();
