/* أين تذهب ضرائبي — an illustrative household tax estimate, spread over the budget's functional classification.
   The rules (brackets, exemptions, rates) come from /api/tax, which the department maintains in the admin. */
(function () {
  var X = window.GBX, t = X.t, EN = X.EN, F = window.GBDfmt, RTL = GBD.RTL;
  var $ = function (id) { return document.getElementById(id); };
  var TAX, C, PER = 'm', FAM = 'single';
  var nf = function (v) { return Math.round(v).toLocaleString('en-US'); };
  var jd = function (v) { return '<bdi dir="ltr">' + nf(v) + '</bdi> ' + t('دينار', 'JD'); };
  var pc = function (v) { return '<bdi dir="ltr">' + v.toFixed(1) + '%</bdi>'; };

  document.getElementById('txForm').addEventListener('submit', function (e) { e.preventDefault(); });
  function inputs() {
    var inc = Math.max(0, +$('txIncome').value || 0);
    return { annual: PER === 'm' ? inc * 12 : inc, married: FAM === 'married', kids: Math.max(0, Math.min(15, parseInt($('txKids').value, 10) || 0)),
             bills: $('txBills').checked, spend: +$('txSpend').value, year: +$('txYear').value };
  }

  function compute(I) {
    var ex = [], E = 0;
    var add = function (label, v) { if (v > 0) { ex.push([label, v]); E += v; } };
    add(t('إعفاء المكلف', 'Personal exemption'), TAX.personal);
    if (I.married || I.kids > 0) add(t('إعفاء المعالين', 'Dependants exemption'), TAX.dependants);
    if (I.bills && TAX.extra_per_person) {
      add(t('فواتير المكلف', 'Your bills'), TAX.extra_per_person);
      if (I.married) add(t('فواتير الزوج/الزوجة', 'Spouse\'s bills'), TAX.extra_per_person);
      if (I.kids) add(t('فواتير الأبناء', 'Children\'s bills'), Math.min(TAX.extra_children_cap || Infinity, TAX.extra_per_person * I.kids));
    }
    if (TAX.family_cap && E > TAX.family_cap) { ex.push([t('سقف الإعفاءات للأسرة', 'Family exemption cap'), TAX.family_cap - E]); E = TAX.family_cap; }
    var taxable = Math.max(0, I.annual - E), rest = taxable, lower = 0, rows = [], it = 0;
    TAX.brackets.forEach(function (b) {
      if (rest <= 0) return;
      var width = b.upper === null ? Infinity : b.upper - lower, part = Math.min(rest, width), tx = part * b.rate / 100;
      rows.push({ from: lower, to: b.upper, rate: b.rate, part: part, tax: tx }); it += tx; rest -= part; lower = b.upper || lower;
    });
    var nc = TAX.nc_threshold && taxable > TAX.nc_threshold ? (taxable - TAX.nc_threshold) * TAX.nc_rate / 100 : 0;
    var spend = I.annual * I.spend / 100, gst = spend * TAX.gst / (100 + TAX.gst);
    return { I: I, ex: ex, E: E, taxable: taxable, rows: rows, it: it, nc: nc, gst: gst, total: it + nc + gst };
  }

  function draw() {
    if (!TAX || !C) return;
    var R = compute(inputs()), I = R.I, eff = I.annual ? R.total / I.annual * 100 : 0;
    $('tx').dataset.it = R.it; $('tx').dataset.gst = R.gst;   /* read by the e2e tests */
    /* printed report: the inputs as a plain list instead of form controls */
    $('txPrintIn').innerHTML = '<h3>' + t('بيانات الحساب', 'Inputs used') + '</h3><dl>' +
      [[t('الدخل السنوي', 'Yearly income'), jd(I.annual)], [t('الحالة', 'Status'), I.married ? t('متزوج / متزوجة', 'Married') : t('أعزب / عزباء', 'Single')],
       [t('الأبناء المعالون', 'Dependent children'), String(I.kids)], [t('فواتير الإعفاء الإضافي', 'Extra-exemption bills'), I.bills ? t('نعم', 'Yes') : t('لا', 'No')],
       [t('حصة الإنفاق على السلع والخدمات', 'Share spent on goods and services'), I.spend + '%'], [t('توزيع الضرائب حسب موازنة', 'Taxes split by the budget of'), String(I.year)]]
      .map(function (r) { return '<div><dt>' + r[0] + '</dt><dd>' + r[1] + '</dd></div>'; }).join('') + '</dl>';
    var k = function (cls, ic, label, val, sub) { return '<div class="sm-kpi ' + cls + '"><span class="sm-kpi-ic"><i class="bi ' + ic + '"></i></span><small>' + label + '</small><b>' + val + '</b><em>' + sub + '</em></div>'; };
    $('txKpis').innerHTML =
      k('c-teal', 'bi-person-badge', t('ضريبة الدخل', 'Income tax'), jd(R.it + R.nc), R.nc ? t('منها مساهمة وطنية ', 'incl. national contribution ') + jd(R.nc) : t('سنوياً', 'per year')) +
      k('c-gold', 'bi-cart3', t('ضريبة المبيعات (تقدير)', 'Sales tax (estimate)'), jd(R.gst), t('ضمن مشترياتك سنوياً', 'in your purchases, per year')) +
      k('c-blue', 'bi-wallet2', t('مجموع ضرائبك', 'Your total taxes'), jd(R.total), jd(R.total / 12) + t(' شهرياً', ' a month')) +
      k('c-purple', 'bi-percent', t('العبء الضريبي الفعلي', 'Effective tax rate'), pc(eff), t('من دخلك السنوي ', 'of your yearly income ') + jd(I.annual));

    // income-tax steps
    var h = '<ol class="tx-steps"><li><span>' + t('الدخل السنوي', 'Yearly income') + '</span><b>' + jd(I.annual) + '</b></li>';
    R.ex.forEach(function (e) { h += '<li class="minus"><span>' + e[0] + '</span><b>' + (e[1] < 0 ? '+' : '−') + jd(Math.abs(e[1])) + '</b></li>'; });
    h += '<li class="sum"><span>' + t('الدخل الخاضع للضريبة', 'Taxable income') + '</span><b>' + jd(R.taxable) + '</b></li></ol>';
    if (R.rows.length) {
      h += '<table class="table-x tx-br"><thead><tr><th>' + t('الشريحة', 'Bracket') + '</th><th>' + t('النسبة', 'Rate') + '</th><th>' + t('الضريبة', 'Tax') + '</th></tr></thead><tbody>' +
        R.rows.map(function (r) { return '<tr><td>' + jd(r.part) + '<small>' + (r.to === null ? t('ما يزيد على ', 'above ') + '<bdi dir="ltr">' + nf(r.from) + '</bdi>' : '<bdi dir="ltr">' + nf(r.from) + '–' + nf(r.to) + '</bdi>') + '</small></td><td>' + pc(r.rate) + '</td><td>' + jd(r.tax) + '</td></tr>'; }).join('') +
        '</tbody><tfoot><tr><th colspan="2">' + t('ضريبة الدخل', 'Income tax') + '</th><th>' + jd(R.it) + '</th></tr>' + (R.nc ? '<tr><th colspan="2">' + t('المساهمة الوطنية', 'National contribution') + '</th><th>' + jd(R.nc) + '</th></tr>' : '') + '</tfoot></table>';
    } else h += '<p class="tx-zero"><i class="bi bi-check-circle-fill"></i> ' + t('دخلك ضمن حد الإعفاء، فلا تستحق عليه ضريبة دخل.', 'Your income is within the exemption, so no income tax is due.') + '</p>';
    $('txSteps').innerHTML = h;

    // where it goes: the year's functional shares
    var items = C.funcItems.map(function (f) { return { name: f.name, icon: f.icon, v: f.s[I.year] || 0 }; }).filter(function (f) { return f.v > 0; }).sort(function (a, b) { return b.v - a.v; });
    var tot = items.reduce(function (a, f) { return a + f.v; }, 0);
    var COLORS = ['#0f7c7a', '#c9a13b', '#3d6fb6', '#b5443d', '#7a4fa0', '#2f7d4c', '#c4622a', '#1d8fb0', '#8a6d3b', '#5c7a29'];
    var rows = items.map(function (f, i) { return { name: f.name, icon: f.icon, share: f.v / tot, amt: R.total * f.v / tot, color: COLORS[i % COLORS.length] }; });
    $('txGoSub').textContent = t('حصة كل وظيفة من ضرائبك، بحسب توزيع نفقات موازنة ', 'Your taxes split the way the ') + I.year + t('', ' budget spends');
    var box = $('txGo'); box.style.height = Math.max(300, rows.length * 40 + 30) + 'px';
    GBD.mount(box, function (b) {
      var data = rows.slice().reverse();
      return GBD.merge(b, { legend: { show: false }, grid: { top: 6, bottom: 6, left: RTL ? 96 : 8, right: RTL ? 8 : 96, containLabel: true },
        tooltip: { trigger: 'item', formatter: function (p) { var r = data[p.dataIndex]; return '<b>' + r.name + '</b>' + GBD.tipRow(r.color, nf(r.amt) + t(' دينار', ' JD'), (r.share * 100).toFixed(1) + '%'); } },
        xAxis: GBD.merge(GBD.axisCommon(b), { type: 'value', inverse: RTL, show: false }),
        yAxis: GBD.merge(GBD.axisCommon(b), { type: 'category', position: RTL ? 'right' : 'left', data: data.map(function (r) { return r.name; }), axisLine: { show: false }, axisTick: { show: false }, axisLabel: { width: 165, overflow: 'break', lineHeight: 15, color: b._ink } }),
        series: [{ type: 'bar', barMaxWidth: 20, data: data.map(function (r) { return { value: r.amt, itemStyle: { color: r.color, borderRadius: 5 } }; }),
          label: { show: true, position: RTL ? 'left' : 'right', distance: 6, fontSize: 11.5, fontWeight: 800, color: b._ink, formatter: function (p) { var r = data[p.dataIndex]; return (RTL ? '{s|' + (r.share * 100).toFixed(1) + '%}  ·  ' + nf(r.amt) + ' دينار' : nf(r.amt) + ' JD  ·  {s|' + (r.share * 100).toFixed(1) + '%}'); }, rich: { s: { color: b._ink3, fontSize: 10.5, fontWeight: 600 } } } }] });
    }, { values: false });

    // per-day line for the largest uses
    var top = rows.slice(0, 3);
    $('txDaily').innerHTML = R.total > 0 ? '<i class="bi bi-calendar-heart"></i> ' + t('كل يوم تساهم بنحو ', 'Every day you contribute about ') + jd(R.total / 365) + t(' في تمويل الخدمات العامة، منها ', ' to public services, including ') +
      top.map(function (r) { return '<b>' + '<bdi dir="ltr">' + (r.amt / 365).toFixed(2) + '</bdi> ' + t('دينار', 'JD') + '</b> ' + t('على ', 'on ') + r.name; }).join(t('، و', ', ')) + '.' : '';
  }

  function sources() {
    $('txSrc').innerHTML = '<i class="bi bi-info-circle"></i><span>' + t('تقدير توضيحي وليس احتساباً رسمياً للضريبة المستحقة؛ يعتمد على قواعد ', 'An illustrative estimate, not an official tax assessment; it uses ') + TAX.law +
      t('. تقدير ضريبة المبيعات يفترض النسبة العامة ', '. The sales tax estimate assumes the general rate of ') + '<bdi dir="ltr">' + TAX.gst + '%</bdi>' + t(' على كل المشتريات، بينما بعض السلع معفاة أو بنسب مخفضة. توزيع ضرائبك يتبع توزيع نفقات الموازنة حسب الوظيفة، علماً بأن الموازنة تُموَّل أيضاً من إيرادات أخرى والمنح والاقتراض.',
        ' on all purchases, although some goods are exempt or reduced. Your taxes are spread the way the budget spends by function; the budget is also funded by other revenue, grants and borrowing.') +
      (TAX.source_url ? ' <a href="' + TAX.source_url + '" target="_blank" rel="noopener">' + t('مصدر القواعد', 'Source of the rules') + '</a>.' : '') + '</span>';
    if (!TAX.verified) { var w = $('txWarn'); w.hidden = false; w.innerHTML = '<i class="bi bi-exclamation-triangle-fill"></i> ' + t('قواعد الضريبة في هذه الحاسبة بانتظار مراجعة واعتماد الجهة المختصة، فاستخدم النتائج للاسترشاد فقط.', 'The tax rules in this calculator are awaiting official review, so use the results as guidance only.'); }
  }

  Promise.all([fetch('/api/tax?lang=' + (EN ? 'en' : 'ar')).then(function (r) { return r.json(); }), X.load()]).then(function (res) {
    TAX = res[0]; C = res[1];
    if (!TAX.available) { $('txKpis').innerHTML = '<div class="xp-empty">' + t('لم تُدخل قواعد الضريبة بعد.', 'Tax rules have not been entered yet.') + '</div>'; return; }
    var ys = C.fyears.slice().reverse(), dy = +$('tx').dataset.year;
    $('txYear').innerHTML = ys.map(function (y) { return '<option value="' + y + '"' + (y === (ys.indexOf(dy) >= 0 ? dy : ys[0]) ? ' selected' : '') + '>' + y + '</option>'; }).join('');
    $('txPer').addEventListener('seg:change', function (e) { var v = +$('txIncome').value || 0; $('txIncome').value = e.detail === 'y' && PER === 'm' ? v * 12 : e.detail === 'm' && PER === 'y' ? Math.round(v / 12) : v; PER = e.detail; draw(); });
    $('txFam').addEventListener('seg:change', function (e) { FAM = e.detail; draw(); });
    ['txIncome', 'txKids', 'txBills', 'txYear'].forEach(function (id) { $(id).addEventListener('input', draw); $(id).addEventListener('change', draw); });
    $('txSpend').addEventListener('input', function () { $('txSpendV').textContent = this.value + '%'; draw(); });
    sources(); draw();
  });
})();
