/* خريطة الإنفاق الرأسمالي — governorate allocations from the budget law on a map, per resident, and as change on the
   previous year; one selected governorate drives the profile charts. Projects come from what staff enter in the admin. */
(function () {
  var X = window.GBX, t = X.t, EN = X.EN, F = window.GBDfmt, RTL = GBD.RTL;
  var $ = function (id) { return document.getElementById(id); };
  var LRM = '‎';
  var root = $('cp'), C, REF, YEARS = [], Y, M = 'total', SEL = null, PROJ = [];

  function bdi(s) { return '<bdi dir="ltr">' + s + '</bdi>'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) { return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]; }); }
  function dinars(v) { return Math.round(v).toLocaleString(EN ? 'en-US' : 'ar-JO-u-nu-latn') + (EN ? ' JD' : ' دينار'); }
  function pct(v) { if (v === null || v === undefined || !isFinite(v)) return '—'; var s = (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + '%'; return RTL ? LRM + s + LRM : s; }
  function pop(g) { var p = REF && REF.gov_population[g.key]; if (!p) return null; var ys = Object.keys(p).map(Number).sort(); return p[ys[ys.length - 1]]; }
  function popYear() { return REF && REF.gov_population_last; }
  function val(g, y) { var v = g.s[y]; return v === undefined ? null : v; }
  function metric(g, y) {
    var v = val(g, y); if (v === null) return null;
    if (M === 'pc') { var p = pop(g); return p ? v / p : null; }
    if (M === 'chg') { var v0 = val(g, y - 1); return v0 ? (v / v0 - 1) * 100 : null; }
    return v;
  }
  function fmt(v) { if (v === null || v === undefined) return '—'; return M === 'pc' ? dinars(v) : M === 'chg' ? pct(v) : F.money(v); }
  function total(y) { return C.governorates.reduce(function (s, g) { return s + (val(g, y) || 0); }, 0); }
  function isEst(y) { return C.ytype[y] && C.ytype[y] !== 'actual'; }
  function yLabel(y) { return y + (isEst(y) ? t(' (مقدّر)', ' (estimate)') : ''); }
  var LABEL = { total: t('المخصص', 'Allocation'), pc: t('لكل مواطن', 'Per resident'), chg: t('التغير عن السنة السابقة', 'Change on previous year') };

  /* ---------- KPIs ---------- */
  function kpis() {
    root.dataset.total = total(Y); root.dataset.y = Y;   /* read by the e2e tests */
    var tot = total(Y), prev = total(Y - 1), rows = C.governorates.filter(function (g) { return val(g, Y); });
    var top = rows.slice().sort(function (a, b) { return val(b, Y) - val(a, Y); })[0];
    var totPop = C.governorates.reduce(function (s, g) { return s + (pop(g) || 0); }, 0);
    var pcs = rows.map(function (g) { var p = pop(g); return p ? { g: g, v: val(g, Y) / p } : null; }).filter(Boolean).sort(function (a, b) { return b.v - a.v; });
    var card = function (ic, cls, label, v, sub) { return '<div class="sm-kpi ' + cls + '"><span class="sm-kpi-ic"><i class="bi ' + ic + '"></i></span><small>' + label + '</small><b>' + v + '</b><em>' + sub + '</em></div>'; };
    var chg = prev ? (tot / prev - 1) * 100 : null;
    $('cpKpis').innerHTML =
      card('bi-cash-stack', 'c-teal', t('مجموع مخصصات المحافظات', 'Total for all governorates'), bdi(F.money(tot)), yLabel(Y)) +
      card('bi-arrow-left-right', chg >= 0 ? 'c-green' : 'c-red', t('التغير عن ', 'Change on ') + (Y - 1), bdi(pct(chg)), prev ? t('في ', 'In ') + (Y - 1) + ': ' + bdi(F.money(prev)) : '—') +
      card('bi-trophy', 'c-gold', t('أكبر مخصص', 'Largest allocation'), top ? esc(top.name) : '—', top ? bdi(F.money(val(top, Y))) + ' · ' + bdi(F.pct(val(top, Y) / tot * 100)) : '') +
      card('bi-person', 'c-purple', t('متوسط حصة المواطن', 'Average per resident'), totPop ? bdi(dinars(tot / totPop)) : '—',
        pcs.length ? t('الأعلى: ', 'Highest: ') + esc(pcs[0].g.name) + ' ' + bdi(dinars(pcs[0].v)) : '');
  }

  /* ---------- map ---------- */
  function drawMap() {
    var rows = C.governorates.map(function (g) { return { key: g.key, name: g.name, geo: g.geo, value: metric(g, Y) }; }).filter(function (r) { return r.value !== null; });
    $('cpMapT').textContent = LABEL[M] + t(' حسب المحافظة · ', ' by governorate · ') + Y;
    $('cpMapS').textContent = M === 'pc' ? t('المخصص مقسوماً على سكان المحافظة في نهاية ', 'Allocation divided by the governorate population at the end of ') + popYear()
      : M === 'chg' ? t('مقارنةً بمخصص ', 'Compared with the allocation for ') + (Y - 1) : t('بحسب قانون الموازنة العامة', 'As set in the General Budget Law');
    var colors = M === 'chg' ? ['#b5443d', '#f1c9c4', '#f4f6f8', '#bfe0cb', '#2f7d4c'] : M === 'pc' ? ['#efe6f6', '#c2a5dc', '#8a5fb0', '#4f2f74'] : null;
    var cfg = { geo: root.dataset.geo, outline: true, selected: (byKey(SEL) || {}).geo, fmt: fmt, label: LABEL[M], colors: colors,
      tipExtra: function (r) { var g = byKey(r.key); return M !== 'total' ? '<div class="text-ink-3">' + t('المخصص: ', 'Allocation: ') + F.money(val(g, Y)) + '</div>' : ''; } };
    if (M === 'chg') { var a = Math.max.apply(null, rows.map(function (r) { return Math.abs(r.value); })) || 1; rows.push({ geo: '__min', value: -a }, { geo: '__max', value: a }); }
    GBD.jordanMap('#cpMap', rows, cfg).then(function (inst) {
      if (!inst) return;
      inst.off('click'); inst.on('click', function (p) { var g = C.governorates.find(function (x) { return x.geo === p.name; }); if (g) select(g.key, true); });
    });
  }
  function byKey(k) { return C.governorates.find(function (g) { return g.key === k; }); }

  /* ---------- ranking ---------- */
  function drawRank() {
    var rows = C.governorates.map(function (g) { return { g: g, v: metric(g, Y) }; }).filter(function (r) { return r.v !== null; }).sort(function (a, b) { return b.v - a.v; });
    var max = Math.max.apply(null, rows.map(function (r) { return Math.abs(r.v); })) || 1;
    $('cpRankT').textContent = t('ترتيب المحافظات: ', 'Governorates ranked: ') + LABEL[M];
    $('cpRank').innerHTML = rows.map(function (r, i) {
      var w = Math.max(2, Math.abs(r.v) / max * 100), neg = r.v < 0;
      return '<button type="button" class="cp-row' + (r.g.key === SEL ? ' active' : '') + '" data-k="' + r.g.key + '" data-testid="cp-row" style="--bar:' + (M === 'chg' ? (neg ? '#b5443d' : '#2f7d4c') : r.g.color) + '">' +
        '<span class="cp-rn">' + (i + 1) + '</span><span class="cp-nm">' + esc(r.g.name) + '</span><span class="cp-v num">' + bdi(fmt(r.v)) + '</span>' +
        '<span class="cp-tr"><span style="width:' + w.toFixed(1) + '%"></span></span></button>';
    }).join('');
  }

  /* ---------- profile of the selected governorate ---------- */
  function drawProfile() {
    var g = byKey(SEL); if (!g) return;
    var ys = YEARS.filter(function (y) { return val(g, y) !== null; });
    var v = val(g, Y), tot = total(Y), rank = C.governorates.filter(function (x) { return (val(x, Y) || 0) > (v || 0); }).length + 1;
    $('cpDot').style.background = g.color;
    $('cpGovName').textContent = g.name;
    var p = pop(g);
    $('cpGovLead').innerHTML = t('مخصص ', 'Allocation for ') + Y + ': <b>' + bdi(F.money(v || 0)) + '</b> · ' + t('الترتيب ', 'rank ') + bdi(rank + ' / ' + C.governorates.length) +
      ' · ' + t('الحصة ', 'share ') + bdi(F.pct(tot ? v / tot * 100 : 0)) + (p ? ' · ' + t('لكل مواطن ', 'per resident ') + bdi(dinars(v / p)) : '');
    var fe = ys.find(isEst);
    GBD.trend('#cpTrend', { years: ys, estimateFrom: fe, drill: false, series: [{ name: g.name, color: g.color, data: ys.map(function (y) { return val(g, y); }) }] });
    var shares = ys.map(function (y) { var tt = total(y); return tt ? +(val(g, y) / tt * 100).toFixed(2) : null; });
    GBD.trend('#cpShare', { years: ys, estimateFrom: fe, percent: true, type: 'line', drill: false, series: [{ name: t('الحصة من المجموع', 'Share of total'), color: '#c9a13b', data: shares, type: 'line' }] });
  }

  /* ---------- heat table ---------- */
  function drawHeat() {
    var ys = YEARS.slice(), all = [];
    var rows = C.governorates.slice().sort(function (a, b) { return (val(b, Y) || 0) - (val(a, Y) || 0); });
    rows.forEach(function (g) { ys.forEach(function (y) { var m = metric(g, y); if (m !== null) all.push(m); }); });
    var hi = Math.max.apply(null, all.map(Math.abs)) || 1;
    /* colour by rank (percentile), so one unusually large year does not wash out every other cell */
    var sorted = all.slice().sort(function (a, b) { return a - b; });
    var rankOf = function (m) { var lo = 0, h = sorted.length; while (lo < h) { var mid = (lo + h) >> 1; if (sorted[mid] < m) lo = mid + 1; else h = mid; } return sorted.length > 1 ? lo / (sorted.length - 1) : 1; };
    var neg = all.filter(function (v) { return v < 0; }).map(Math.abs).sort(function (a, b) { return a - b; }), pos = all.filter(function (v) { return v >= 0; }).sort(function (a, b) { return a - b; });
    var rankIn = function (arr, m) { var i = 0; while (i < arr.length && arr[i] < m) i++; return arr.length > 1 ? i / (arr.length - 1) : 1; };
    $('cpHeatS').textContent = LABEL[M] + t(' — كلما كانت القيمة أكبر بين كل القيم كان لون الخلية أغمق', ' — the larger a value is among all values, the darker its cell') + (M === 'chg' ? t('؛ الأخضر زيادة والأحمر انخفاض', '; green is an increase, red a decrease') : '');
    var n = ys.length, tail = function (i) { return n - i <= 4 ? '' : n - i <= 7 ? ' cp-hm' : ' cp-hs'; };
    var cell = function (m) {
      if (m === null) return '<td class="cp-h0">—</td>';
      var a, bg, fg;
      if (M === 'chg') { a = m >= 0 ? rankIn(pos, m) : rankIn(neg, Math.abs(m)); bg = m >= 0 ? 'rgba(47,125,76,' + (0.12 + a * .78).toFixed(2) + ')' : 'rgba(181,68,61,' + (0.12 + a * .78).toFixed(2) + ')'; fg = a > .5 ? '#fff' : '#14213d'; }
      else { a = rankOf(m); bg = M === 'pc' ? 'rgba(138,95,176,' + (0.1 + a * .85).toFixed(2) + ')' : 'rgba(15,124,122,' + (0.1 + a * .85).toFixed(2) + ')'; fg = a > .55 ? '#fff' : '#14213d'; }
      return '<td style="background:' + bg + ';color:' + fg + '">' + bdi(M === 'total' ? F.money(m, 1).replace(/\s*(مليون|مليار|million|billion|m|bn)$/i, '') : fmt(m).replace(/\s*(دينار|JD)$/, '')) + '</td>';
    };
    var unit = M === 'total' ? t('القيم بالمليون دينار', 'Values in JD million') : M === 'pc' ? t('القيم بالدينار', 'Values in JD') : t('القيم نسب مئوية', 'Values in percent');
    $('cpHeat').innerHTML = '<table class="cp-heat-t"><caption>' + unit + '</caption><thead><tr><th>' + t('المحافظة', 'Governorate') + '</th>' +
      ys.map(function (y, i) { return '<th class="' + (y === Y ? 'cur' : '') + tail(i) + '">' + y + (isEst(y) ? '<small>' + t('مقدّر', 'est.') + '</small>' : '') + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (g) { return '<tr class="' + (g.key === SEL ? 'sel' : '') + '"><th><span class="cp-sw" style="background:' + g.color + '"></span>' + esc(g.name) + '</th>' +
        ys.map(function (y, i) { return cell(metric(g, y)).replace('<td', '<td class="' + (y === Y ? 'cur' : '') + tail(i) + '"'); }).join('') + '</tr>'; }).join('') + '</tbody></table>';
  }

  /* ---------- projects ---------- */
  function drawProjects() {
    var g = byKey(SEL), list = PROJ.filter(function (p) { return p.year === Y && (!SEL || p.gov === SEL); });
    $('cpProjT').textContent = t('المشاريع الرأسمالية في ', 'Capital projects in ') + (g ? g.name : '') + ' · ' + Y;
    if (!list.length) {
      $('cpProjects').innerHTML = '<div class="cp-empty" data-testid="cp-projects-empty"><i class="bi bi-clipboard-data"></i><div><b>' +
        t('لم تُدخَل مشاريع لهذه المحافظة في هذه السنة بعد', 'No projects have been entered for this governorate and year yet') + '</b><p>' +
        t('ينشر قانون الموازنة مجموع مخصص كل محافظة. أما قائمة المشاريع فتُدخلها الدائرة من لوحة الإدارة (المشاريع الرأسمالية حسب المحافظة)، أو تُستورد من ملف Excel لملحق المشاريع، فتظهر هنا مباشرة.',
          'The budget law publishes the total for each governorate. The project list is entered by the department in the admin (Capital projects by governorate), or imported from an Excel file of the projects annex, and then appears here.') + '</p></div></div>';
      return;
    }
    var sum = list.reduce(function (s, p) { return s + p.amount; }, 0);
    $('cpProjects').innerHTML = '<table class="table-x cp-proj-t"><thead><tr><th>' + t('المشروع', 'Project') + '</th><th>' + t('الجهة', 'Body') + '</th><th>' + t('الحالة', 'Status') + '</th><th class="num">' + t('المخصص', 'Allocation') + '</th></tr></thead><tbody>' +
      list.map(function (p) { return '<tr><td>' + esc(p.name) + '</td><td>' + esc(p.entity || '—') + '</td><td>' + (p.status ? '<span class="cp-st">' + esc(p.status) + '</span>' : '—') + '</td><td class="num">' + bdi(F.money(p.amount)) + '</td></tr>'; }).join('') +
      '</tbody><tfoot><tr><th colspan="3">' + t('المجموع', 'Total') + '</th><th class="num">' + bdi(F.money(sum)) + '</th></tr></tfoot></table>';
  }

  function select(k, scroll) {
    SEL = k;
    drawMap(); drawRank(); drawProfile(); drawHeat(); drawProjects();
    if (scroll && window.innerWidth < 992) $('cpProfile').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function drawAll() { kpis(); drawMap(); drawRank(); drawProfile(); drawHeat(); drawProjects(); }

  function exportXls() {
    var head = [t('المحافظة', 'Governorate')].concat(YEARS.map(String));
    X.xls([
      { name: t('المخصصات', 'Allocations'), title: t('مخصصات المحافظات (دينار)', 'Governorate allocations (JD)'), header: head,
        rows: C.governorates.map(function (g) { return [g.name].concat(YEARS.map(function (y) { return val(g, y); })); }) },
      { name: t('لكل مواطن', 'Per resident'), title: t('المخصص لكل مواطن (دينار) — سكان نهاية ', 'Allocation per resident (JD) — population at end of ') + popYear(), header: head,
        rows: C.governorates.map(function (g) { var p = pop(g); return [g.name].concat(YEARS.map(function (y) { var v = val(g, y); return p && v !== null ? Math.round(v / p) : null; })); }) }
    ], 'gbd-capital-map');
  }

  Promise.all([X.load(), GBD.api('reference').catch(function () { return null; }), GBD.api('projects').catch(function () { return { items: [] }; })]).then(function (r) {
    C = r[0]; REF = r[1]; PROJ = (r[2] && r[2].items) || [];
    var ys = {}; C.governorates.forEach(function (g) { Object.keys(g.s).forEach(function (y) { ys[y] = 1; }); });
    YEARS = Object.keys(ys).map(Number).sort(function (a, b) { return a - b; });
    var want = +root.dataset.year;
    Y = YEARS.indexOf(want) >= 0 ? want : (YEARS.filter(function (y) { return y <= new Date().getFullYear() + 1; }).pop() || YEARS[YEARS.length - 1]);
    $('cpYear').innerHTML = YEARS.slice().reverse().map(function (y) { return '<option value="' + y + '"' + (y === Y ? ' selected' : '') + '>' + yLabel(y) + '</option>'; }).join('');
    $('cpYear').addEventListener('change', function () { Y = +this.value; drawAll(); });
    var first = C.governorates.slice().sort(function (a, b) { return (val(b, Y) || 0) - (val(a, Y) || 0); })[0];
    SEL = first && first.key;
    $('cpRank').addEventListener('click', function (e) { var b = e.target.closest('.cp-row'); if (b) select(b.dataset.k, true); });
    $('cpMetric').addEventListener('seg:change', function (e) { M = e.detail; drawAll(); });
    $('cpXls').addEventListener('click', exportXls);
    $('cpPopNote').textContent = REF && REF.sources && REF.sources.gov_population ? t('حصة المواطن محسوبة بقسمة المخصص على سكان المحافظة في نهاية ', 'Per-resident figures divide the allocation by the governorate population at the end of ') + popYear() +
      t(' لجميع السنوات. المصدر: ', ' for every year. Source: ') + REF.sources.gov_population.name + '.' : '';
    drawAll();
  });
})();
