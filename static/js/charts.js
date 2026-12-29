/* دائرة الموازنة العامة — مكتبة الرسوم البيانية (ECharts)
   Chart helpers: identity palette, RTL-aware axes, dark mode, PNG/CSV export. */
(function () {
  'use strict';
  var LANG = document.documentElement.lang || 'ar';
  var RTL = document.documentElement.dir === 'rtl';
  /* chart text is drawn right-to-left in Arabic: keep numbers with their % / unit in reading order (LRM marks) */
  var F = Object.assign({}, window.GBDfmt, {
    pct: function (v, d) { var t = window.GBDfmt.pct(v, d); return RTL && t !== '—' ? '\u200E' + t + '\u200E' : t; }
  });
  var T = {
    ar: { actual: 'فعلي', estimate: 'مقدر', reestimate: 'إعادة تقدير', indicative: 'تأشيري', forecast: 'تقديرات', other: 'أخرى',
          dinar: 'دينار', total: 'المجموع', share: 'الحصة', year: 'السنة', value: 'القيمة', name: 'البند' },
    en: { actual: 'Actual', estimate: 'Estimated', reestimate: 'Re-estimated', indicative: 'Indicative', forecast: 'Estimates', other: 'Other',
          dinar: 'JOD', total: 'Total', share: 'Share', year: 'Year', value: 'Value', name: 'Item' }
  }[LANG];
  var PALETTE = ['#0f7c7a', '#c9a13b', '#1b2a4a', '#2f7fb5', '#b5443d', '#3c8d5a', '#8a5a9e', '#d0763a', '#5f6f94', '#14958f', '#9c7b2a', '#6b5b95'];

  function css(v) { return getComputedStyle(document.documentElement).getPropertyValue(v).trim(); }
  function dark() { return document.documentElement.getAttribute('data-theme') === 'dark'; }
  // navy shades vanish on the dark background: swap them for a lighter blue in dark mode
  function syncPalette() { var d = dark(); PALETTE[2] = d ? '#7d97cf' : '#1b2a4a'; PALETTE[8] = d ? '#9aa6c4' : '#5f6f94'; }
  syncPalette();
  function base() {
    var ink = css('--ink') || '#18233a', ink3 = css('--ink-3') || '#7a869c', line = css('--line') || '#e3e8f0';
    return {
      color: PALETTE,
      textStyle: { fontFamily: css('--font') || 'Tahoma', color: ink },
      grid: { left: 12, right: 12, top: 40, bottom: 10, containLabel: true },
      tooltip: {
        trigger: 'item', confine: true, backgroundColor: dark() ? '#17233f' : '#fff', borderColor: line, borderWidth: 1,
        textStyle: { color: ink, fontFamily: css('--font'), fontSize: 13 }, extraCssText: 'border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.12);direction:' + (RTL ? 'rtl' : 'ltr') + ';text-align:start'
      },
      legend: { textStyle: { color: ink, fontFamily: css('--font'), fontSize: 13 }, icon: 'roundRect', itemWidth: 12, itemHeight: 12, itemGap: 16, top: 0 },
      _ink: ink, _ink2: css('--ink-2') || '#3d4a63', _ink3: ink3, _line: line, _surface: css('--surface') || '#fff', _show: SHOW
    };
  }
  function axisCommon(b) {
    return { axisLine: { lineStyle: { color: b._line } }, axisTick: { show: false }, axisLabel: { color: b._ink2, fontFamily: css('--font'), fontSize: 12, hideOverlap: true },
             splitLine: { lineStyle: { color: b._line, type: 'dashed' } } };
  }
  function merge(a, b) { for (var k in b) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object') merge(a[k], b[k]); else a[k] = b[k]; } return a; }

  /* HTML legend under a chart: every item fully readable (name, value, share) */
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function chips(el, items, total, opt) {
    if (typeof el === 'string') el = document.querySelector(el);
    if (!el) return;
    opt = opt || {};
    var box = el.nextElementSibling && el.nextElementSibling.classList.contains('chart-chips-wrap') ? el.nextElementSibling : null;
    if (!box) { box = document.createElement('div'); box.className = 'chart-chips-wrap'; el.insertAdjacentElement('afterend', box); }
    total = total || items.reduce(function (a, b) { return a + (b.value || 0); }, 0);
    var head = opt.title ? '<div class="chips-head"><span><i style="background:' + opt.color + '"></i>' + esc(opt.title) + '</span><button type="button" class="chips-back"><i class="bi bi-arrow-counterclockwise"></i> ' + (LANG === 'en' ? 'All categories' : 'كل الفئات') + '</button></div>' : '';
    box.innerHTML = head + '<ul class="chart-chips" data-testid="chart-legend">' + items.map(function (it, i) {
      var c = it.color || PALETTE[i % PALETTE.length];
      return '<li' + (opt.onPick ? ' role="button" tabindex="0" data-name="' + esc(it.name) + '"' : '') + '><i style="background:' + c + '"></i><span class="n">' + esc(it.name) + '</span><b>' + F.money(it.value) + '</b><small>' + F.pct(total ? it.value / total * 100 : 0) + '</small></li>';
    }).join('') + '</ul>';
    var back = box.querySelector('.chips-back'); if (back && opt.onBack) back.onclick = opt.onBack;
    if (opt.onPick) box.querySelectorAll('li[data-name]').forEach(function (li) {
      li.onclick = function () { opt.onPick(li.dataset.name); };
      li.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); opt.onPick(li.dataset.name); } };
    });
  }

  var registry = [];
  /* "show values" switch: one remembered preference for every chart on the site */
  var SHOW = (function () { try { return localStorage.getItem('gbd:values2') !== '0'; } catch (e) { return false; } })();
  /* axis ticks: as many decimals as the tick needs (1.5 bn, not "2 bn" twice) */
  function axisMoney(v) {
    var a = Math.abs(v), en = LANG === 'en', t = function (x) { return String(+x.toFixed(2)); };
    if (a >= 1e9) return t(v / 1e9) + (en ? ' bn' : ' مليار');
    if (a >= 1e6) return t(v / 1e6) + (en ? ' m' : ' مليون');
    if (a >= 1e3) return t(v / 1e3) + (en ? ' k' : ' ألف');
    return t(v);
  }
  function short(v, scale) {
    if (v === null || v === undefined || isNaN(v)) return '';
    var a = Math.abs(scale || v);
    if (a >= 1e9) return (v / 1e9).toFixed(Math.abs(v) >= 1e10 ? 1 : 2);
    if (a >= 1e6) return (v / 1e6).toFixed(Math.abs(v) >= 1e8 ? 0 : 1);
    if (a >= 1e3) return (v / 1e3).toFixed(0);
    return String(Math.round(v * 10) / 10);
  }
  function valuesButton(entry) {
    var card = entry.el.closest('.chart-card, .card-x');
    if (!card) return;
    var tools = card.querySelector('.ch-tools');
    if (!tools) {
      var head = card.querySelector('.ch-head');
      if (!head) return;
      tools = document.createElement('div'); tools.className = 'ch-tools'; head.appendChild(tools);
    }
    var btn = tools.querySelector('[data-values]');
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'tool-btn tool-values'; btn.setAttribute('data-values', '');
      btn.setAttribute('data-testid', 'values-toggle');
      btn.title = LANG === 'en' ? 'Show values on the chart' : 'إظهار القيم على الرسم';
      btn.setAttribute('aria-label', btn.title);
      btn.innerHTML = '<i class="bi bi-123"></i>';
      tools.insertBefore(btn, tools.firstChild);
      btn.addEventListener('click', function () {
        SHOW = !SHOW;
        try { localStorage.setItem('gbd:values2', SHOW ? '1' : '0'); } catch (e) {}
        registry.forEach(function (r) { if (r.values) r.inst.setOption(r.build(base()), true); });
        document.querySelectorAll('[data-values]').forEach(function (b) { b.classList.toggle('active', SHOW); b.setAttribute('aria-pressed', SHOW); });
      });
    }
    btn.classList.toggle('active', SHOW); btn.setAttribute('aria-pressed', SHOW);
  }
  function mount(el, build, opt) {
    if (typeof el === 'string') el = document.querySelector(el);
    if (!el || !window.echarts) return null;
    var inst = echarts.getInstanceByDom(el) || echarts.init(el, null, { renderer: 'canvas' });
    var entry = { el: el, inst: inst, build: build, values: !(opt && opt.values === false) };
    registry = registry.filter(function (r) { return r.el !== el; });
    registry.push(entry);
    inst.clear();
    inst.setOption(build(base()), true);
    el.setAttribute('role', 'img');
    if (window.ResizeObserver && !el._ro) {
      var lastW = el.clientWidth, lastH = el.clientHeight, rto;
      el._ro = new ResizeObserver(function () {
        if (el.clientWidth === lastW && el.clientHeight === lastH) return;
        lastW = el.clientWidth; lastH = el.clientHeight; clearTimeout(rto);
        rto = setTimeout(function () { var r = registry.filter(function (x) { return x.el === el; })[0], i = echarts.getInstanceByDom(el); if (!i) return; i.resize(); if (r) i.setOption(r.build(base()), true); }, 120);
      });
      el._ro.observe(el);
    }
    if (entry.values) valuesButton(entry);
    return inst;
  }
  var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { registry.forEach(function (r) { r.inst.setOption(r.build(base()), true); r.inst.resize(); }); }, 150); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { registry.forEach(function (r) { r.inst.setOption(r.build(base()), true); }); });
  document.addEventListener('gbd:theme', function () { syncPalette(); registry.forEach(function (r) { r.inst.clear(); r.inst.setOption(r.build(base()), true); }); });

  function tipRow(color, name, val) {
    return '<div style="display:flex;gap:.5rem;align-items:center;justify-content:space-between;min-width:180px"><span><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:' + color + ';margin-inline-end:6px"></span>' + name + '</span><b>' + val + '</b></div>';
  }

  /* ---------- time drill: year → half-year → quarter → month (wheel, double-click or level chips) ----------
     The budget is approved per year; finer periods show the annual figure spread evenly (an average),
     and say so on screen and in print. */
  var DR = {
    ar: { lv: ['سنوي', 'نصف سنوي', 'ربعي', 'شهري'], avg: ['', 'متوسط نصف سنوي', 'متوسط ربعي', 'متوسط شهري'], h: 'النصف ', q: 'الربع ', day: 'المتوسط اليومي', year: 'السنة كاملة',
      months: ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول'],
      unit: 'وحدة الزمن', prev: 'السنة السابقة', next: 'السنة التالية', zin: 'تكبير', zout: 'تصغير',
      note: 'تُعتمد الموازنة العامة سنوياً؛ قيم الفترات الأقصر متوسطات محسوبة بتوزيع الرقم السنوي بالتساوي، وليست أرقاماً فعلية للفترة.',
      hint: 'مرّر عجلة الفأرة فوق الرسم أو انقر نقراً مزدوجاً للتكبير',
      basis: 'القيم', b: ['اسمية', 'حقيقية', 'لكل مواطن'], bt: ['كما وردت في الموازنة', 'بعد استبعاد أثر التضخم، بأسعار سنة الأساس', 'القيمة مقسومة على عدد السكان'],
      realNote: function (y, src) { return 'القيم الحقيقية بأسعار ' + y + ' الثابتة، محسوبة بمؤشر أسعار المستهلك (' + src + ')؛ السنوات بعد ' + y + ' تبقى بأسعار ' + y + '.'; },
      pcNote: function (y, src) { return 'القيم لكل مواطن بالدينار، مقسومة على عدد السكان (' + src + ')؛ السنوات بعد ' + y + ' مقسومة على سكان ' + y + '.'; } },
    en: { lv: ['Yearly', 'Half-year', 'Quarterly', 'Monthly'], avg: ['', 'half-year average', 'quarterly average', 'monthly average'], h: 'H', q: 'Q', day: 'Daily average', year: 'Full year',
      months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
      unit: 'Time unit', prev: 'Previous year', next: 'Next year', zin: 'Zoom in', zout: 'Zoom out',
      note: 'The general budget is approved per year; shorter periods show averages that spread the annual figure evenly, not actual figures for the period.',
      hint: 'Scroll over the chart or double-click to zoom in',
      basis: 'Values', b: ['Nominal', 'Real', 'Per person'], bt: ['As published in the budget', 'Inflation removed, in base-year prices', 'Value divided by the population'],
      realNote: function (y, src) { return 'Real values in constant ' + y + ' prices, deflated with the consumer price index (' + src + '); years after ' + y + ' stay in ' + y + ' prices.'; },
      pcNote: function (y, src) { return 'Values per person in dinars, divided by the population (' + src + '); years after ' + y + ' use the ' + y + ' population.'; } }
  }[document.documentElement.lang === 'en' ? 'en' : 'ar'];
  var DR_N = [1, 2, 4, 12];
  var REF = null, BASIS = (function () { try { return localStorage.getItem('gbd:basis') || 'nominal'; } catch (e) { return 'nominal'; } })();
  var DRILLS = [];
  fetch('/api/reference?lang=' + (document.documentElement.lang === 'en' ? 'en' : 'ar')).then(function (r) { return r.json(); }).then(function (d) {
    REF = d; if (BASIS !== 'nominal') DRILLS.forEach(function (x) { if (x.redraw) x.redraw(); });
    DRILLS.forEach(function (x) { x.ui && x.ui(); });
  }).catch(function () {});
  function adjust(v, y) {
    if (v === null || v === undefined || BASIS === 'nominal' || !REF) return v;
    if (BASIS === 'real') { var last = REF.cpi_last, yy = Math.min(y, last), c = REF.cpi[yy]; return c ? v * REF.cpi[last] / c : null; }
    if (BASIS === 'pc') { var pl = REF.population_last, p = REF.population[Math.min(y, pl)]; return p ? v / p : null; }
    return v;
  }
  function setBasis(b) {
    BASIS = b; try { localStorage.setItem('gbd:basis', b); } catch (e) {}
    DRILLS.forEach(function (x) { x.ui && x.ui(); if (x.redraw) x.redraw(); });
    document.dispatchEvent(new CustomEvent('gbd:basis', { detail: b }));
  }
  function drill(el, opt) {
    if (typeof el === 'string') el = document.querySelector(el);
    if (!el) return null;
    var d = el._drill;
    var years = opt.years.map(Number);
    if (!d) {
      d = el._drill = { lv: 0, c: null, el: el };
      var bar = document.createElement('div'); bar.className = 'drill-bar'; bar.setAttribute('data-testid', 'drill-bar');
      bar.innerHTML = '<span class="dr-lbl"><i class="bi bi-zoom-in"></i>' + DR.unit + '</span>' +
        '<div class="dr-lv" role="group" aria-label="' + DR.unit + '">' + DR.lv.map(function (t, i) { return '<button type="button" data-lv="' + i + '">' + t + '</button>'; }).join('') + '</div>' +
        '<div class="dr-nav"><button type="button" data-step="-1" title="' + DR.prev + '" aria-label="' + DR.prev + '"><i class="bi bi-chevron-' + (RTL ? 'right' : 'left') + '"></i></button>' +
        '<b class="dr-win"></b><button type="button" data-step="1" title="' + DR.next + '" aria-label="' + DR.next + '"><i class="bi bi-chevron-' + (RTL ? 'left' : 'right') + '"></i></button></div>' +
        '<span class="dr-lbl dr-lbl2"><i class="bi bi-cash-coin"></i>' + DR.basis + '</span>' +
        '<div class="dr-lv dr-basis" role="group" aria-label="' + DR.basis + '">' + ['nominal', 'real', 'pc'].map(function (k, i) { return '<button type="button" data-basis="' + k + '" title="' + DR.bt[i] + '">' + DR.b[i] + '</button>'; }).join('') + '</div>' +
        '<small class="dr-hint">' + DR.hint + '</small>';
      var note = document.createElement('div'); note.className = 'drill-note'; note.hidden = true;
      el.insertAdjacentElement('afterend', bar); bar.insertAdjacentElement('afterend', note);
      d.bar = bar; d.note = note; DRILLS.push(d);
      bar.addEventListener('click', function (e) {
        var b = e.target.closest('button'); if (!b) return;
        if (b.dataset.basis) { setBasis(b.dataset.basis); return; }
        if (b.dataset.lv) { set(+b.dataset.lv, null); return; }
        var st = +b.dataset.step, w0 = d.win().join(), c = d.c;
        do { c += st; } while (d.years.indexOf(c) >= 0 && d.win(c).join() === w0);
        if (d.years.indexOf(c) >= 0) set(d.lv, c);
      });
      // real pointer movement inside the chart arms the wheel, so scrolling the page past a chart never zooms it
      var armed = 0, acc = 0, last = 0;
      el.addEventListener('mousemove', function (e) { if (e.movementX || e.movementY) armed = Date.now(); });
      el.addEventListener('mouseleave', function () { armed = 0; });
      el.addEventListener('wheel', function (e) {
        if (Date.now() - armed > 2500) return;
        var inward = e.deltaY < 0;
        if (inward ? d.lv >= 3 : d.lv <= 0) return;           // at the limit: let the page scroll
        e.preventDefault();
        acc += e.deltaY; if (Math.abs(acc) < 40 || Date.now() - last < 380) return;
        acc = 0; last = Date.now();
        set(d.lv + (inward ? 1 : -1), inward ? yearAt(e) : d.c);
      }, { passive: false });
      el.addEventListener('dblclick', function (e) { if (d.lv < 3) set(d.lv + 1, yearAt(e)); });
    }
    d.years = years; d.redraw = opt.redraw; d.center = opt.center;
    function yearAt(e) {
      var inst = window.echarts && echarts.getInstanceByDom(el), r = el.getBoundingClientRect(), px = [e.clientX - r.left, e.clientY - r.top];
      if (inst && inst.containPixel('grid', px)) {
        var i = Math.round(inst.convertFromPixel({ xAxisIndex: 0 }, px)), c = d.cats()[i];
        if (c) return c.year;
      }
      return d.c;
    }
    function set(lv, c) {
      lv = Math.max(0, Math.min(3, lv));
      if (c === null || c === undefined || isNaN(c)) c = d.c !== null ? d.c : (d.center ? +d.center() : null);
      if (c === null || d.years.indexOf(c) < 0) {
        var now = new Date().getFullYear(), past = d.years.filter(function (y) { return y <= now; });
        c = past.length ? past[past.length - 1] : d.years[d.years.length - 1];
      }
      c = Math.max(d.years[0], Math.min(d.years[d.years.length - 1], c));
      if (lv === d.lv && c === d.c) return;
      d.lv = lv; d.c = c; ui(); if (d.redraw) d.redraw();
    }
    d.set = set;
    d.win = function (cc) {
      if (!d.lv) return d.years.slice();
      var i = d.years.indexOf(cc === undefined ? d.c : cc), span = (el.clientWidth < 600 ? [0, 2, 1, 1] : [0, 3, 2, 1])[d.lv], a = Math.max(0, Math.min(i - Math.floor((span - 1) / 2), d.years.length - span));
      return d.years.slice(a, a + span);
    };
    d.n = function () { return DR_N[d.lv]; };
    d.cats = function () {
      var out = [];
      d.win().forEach(function (y) {
        if (!d.lv) out.push({ label: String(y), year: y, part: 0 });
        else for (var k = 0; k < DR_N[d.lv]; k++) {
          var lab = d.lv === 1 ? DR.h + (k + 1) : d.lv === 2 ? DR.q + (k + 1) : DR.months[k];
          out.push({ label: d.lv === 3 ? (el.clientWidth < 600 ? lab : lab.replace(' ', '\n')) : lab + '\n' + y, year: y, part: k });
        }
      });
      return out;
    };
    d.avgName = function () { return DR.avg[d.lv]; };
    d.dayAvg = function (annual, y) { return annual / (((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0) ? 366 : 365); };
    d.T = DR;
    d.adj = adjust;
    d.basis = function () { return REF ? BASIS : 'nominal'; };
    d.ui = ui;
    function ui() {
      d.bar.querySelectorAll('[data-lv]').forEach(function (b) { var on = +b.dataset.lv === d.lv; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); });
      var w = d.win();
      d.bar.classList.toggle('is-zoomed', d.lv > 0);
      d.bar.querySelector('.dr-win').textContent = d.lv ? (w.length > 1 ? w[0] + '–' + w[w.length - 1] : String(w[0])) : '';
      d.bar.querySelector('[data-step="-1"]').disabled = d.lv === 0 || w[0] === d.years[0];
      d.bar.querySelector('[data-step="1"]').disabled = d.lv === 0 || w[w.length - 1] === d.years[d.years.length - 1];
      d.bar.querySelectorAll('[data-basis]').forEach(function (b) { var on = b.dataset.basis === BASIS; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); b.disabled = !REF && b.dataset.basis !== 'nominal'; });
      var lines = [];
      if (d.lv) lines.push(DR.note);
      if (REF && BASIS === 'real') lines.push(DR.realNote(REF.cpi_last, REF.sources.cpi.name));
      if (REF && BASIS === 'pc') lines.push(DR.pcNote(REF.population_last, REF.sources.population.name));
      d.note.innerHTML = lines.map(function (l) { return '<p><i class="bi bi-info-circle"></i> ' + l + '</p>'; }).join('');
      d.note.hidden = !lines.length;
    }
    if (d.c !== null && years.indexOf(d.c) < 0) { d.lv = 0; d.c = null; }
    ui();
    return d;
  }

  /* ---------- trend: bars/lines over years, estimates shaded ---------- */
  function trend(el, cfg) {
    if (typeof el === 'string') el = document.querySelector(el);
    if (!el) return null;
    var numeric = cfg.years.length > 1 && cfg.years.every(function (y) { return /^\d{4}$/.test(String(y)); });
    if (cfg.drill === false || cfg.percent || cfg.y2 || !numeric) return trendCore(el, cfg);
    var d = drill(el, { years: cfg.years, center: cfg.drillYear ? function () { return cfg.drillYear; } : null, redraw: function () { trendCore(el, expand()); } });
    function expand() {
      var Y = cfg.years.map(Number), basis = d.basis();
      var adjS = function (s) { if (basis === 'nominal') return s; return Object.assign({}, s, { data: s.data.map(function (v, i) {
        if (v === null || v === undefined) return v; return typeof v === 'object' ? Object.assign({}, v, { value: d.adj(v.value, Y[i]) }) : d.adj(v, Y[i]); }) }); };
      var base = Object.assign({}, cfg, { series: cfg.series.map(adjS), perCapita: basis === 'pc' });
      if (!d.lv) return Object.assign(base, { zoom: false });
      var cfg0 = cfg; cfg = base;
      var cats = d.cats(), n = d.n();
      var est = cfg.estimateFrom ? +cfg.estimateFrom : null, estLab = null;
      if (est) for (var i = 0; i < cats.length; i++) if (cats[i].year >= est) { estLab = cats[i].label; break; }
      var out = Object.assign({}, cfg, {
        zoom: false, years: cats.map(function (c) { return c.label; }), estimateFrom: estLab, multicolor: false,
        series: cfg.series.map(function (s) {
          return Object.assign({}, s, { data: cats.map(function (c) {
            var v = s.data[Y.indexOf(c.year)];
            if (v === null || v === undefined) return null;
            return typeof v === 'object' ? { value: v.value === null ? null : v.value / n, type: v.type } : v / n;
          }) });
        }),
        drillInfo: { d: d, cats: cats, annual: function (si, ci) { var v = base.series[si].data[Y.indexOf(cats[ci].year)]; return v && typeof v === 'object' ? v.value : v; } }
      });
      cfg = cfg0; return out;
    }
    return trendCore(el, expand());
  }
  function trendCore(el, cfg) {
    var PC = !!cfg.perCapita, dn = function (v) { return Math.round(v).toLocaleString('en-US') + (LANG === 'en' ? ' JD' : ' دينار'); };
    var M = PC ? dn : F.money;
    return mount(el, function (b) {
      var years = cfg.years.map(String);
      var firstEst = cfg.estimateFrom ? years.indexOf(String(cfg.estimateFrom)) : -1;
      var series = cfg.series.map(function (s, i) {
        var o = {
          name: s.name, type: s.type || 'bar', data: s.data.map(function (d) { return d === null || d === undefined ? null : (typeof d === 'object' ? d.value : d); }),
          barMaxWidth: 26, smooth: true, symbol: 'circle', symbolSize: 7, yAxisIndex: s.yAxis || 0,
          itemStyle: { color: s.color || PALETTE[i % PALETTE.length], borderRadius: s.type === 'line' ? 0 : [6, 6, 0, 0] },
          lineStyle: { width: 3 }, emphasis: { focus: 'series' }, stack: s.stack, areaStyle: s.area ? { opacity: .12 } : undefined
        };
        if (s.data.some(function (d) { return d && d.type; })) {
          o.data = s.data.map(function (d) {
            if (!d) return null;
            var est = d.type && d.type !== 'actual';
            return { value: d.value, type: d.type, itemStyle: est && o.type === 'bar' ? { color: s.color || PALETTE[i], opacity: .55, decal: { symbol: 'rect', dashArrayX: [1, 0], dashArrayY: [3, 3], rotation: -Math.PI / 4, color: 'rgba(255,255,255,.35)' } } : undefined };
          });
        }
        // a single bar series (one measure over years): every bar gets its own colour
        if (cfg.series.length === 1 && o.type === 'bar' && !s.stack && cfg.multicolor !== false) {
          o.data = o.data.map(function (d, j) {
            if (d === null || d === undefined) return null;
            var it = typeof d === 'object' ? d : { value: d };
            it.itemStyle = Object.assign({}, it.itemStyle || {}, { color: PALETTE[j % PALETTE.length] });
            return it;
          });
          o.colorBy = 'data';
        }
        return o;
      });
      if (firstEst >= 0 && series[0]) {
        series[0].markArea = { silent: true, itemStyle: { color: dark() ? 'rgba(201,161,59,.07)' : 'rgba(201,161,59,.08)' },
          label: { show: true, position: cfg.drillInfo ? 'top' : 'insideTop', distance: 2, color: css('--gold-600'), fontSize: 11, formatter: T.forecast },
          data: [[{ xAxis: years[firstEst] }, { xAxis: years[years.length - 1] }]] };
      }
      var pct = cfg.percent;
      var maxAbs = 0; series.forEach(function (o) { o.data.forEach(function (d) { var v = d && typeof d === 'object' ? d.value : d; if (v !== null && v !== undefined) maxAbs = Math.max(maxAbs, Math.abs(v)); }); });
      var crowded = years.length * series.filter(function (o) { return o.type === 'bar' && !o.stack; }).length > 18;
      series.forEach(function (o) {
        var stacked = !!o.stack;
        o.label = { show: b._show, fontFamily: css('--font'), fontSize: crowded ? 10 : 11, fontWeight: 700,
          color: stacked ? '#fff' : b._ink, position: stacked ? 'inside' : 'top', distance: 4,
          rotate: crowded && !stacked && o.type === 'bar' ? 90 : 0, align: crowded && !stacked && o.type === 'bar' ? 'left' : 'center',
          verticalAlign: crowded && !stacked && o.type === 'bar' ? 'middle' : undefined,
          formatter: function (p) { var v = p.value; if (v === null || v === undefined) return ''; return pct ? (+v).toFixed(1) + '%' : PC ? Math.round(v).toLocaleString('en-US') : short(v, maxAbs); } };
        if (o.type === 'line') { o.label.position = 'top'; o.label.rotate = 0; o.label.align = 'center'; o.label.color = b._ink; o.label.backgroundColor = b._surface; o.label.padding = [1, 3]; o.label.borderRadius = 4; o.labelLayout = { hideOverlap: true }; }
        if (stacked) o.labelLayout = { hideOverlap: true };
      });
      return merge(b, {
        legend: { show: cfg.series.length > 1, type: 'scroll' },
        grid: { top: (cfg.series.length > 1 ? 48 : 26) + (b._show ? 14 : 0) + (cfg.drillInfo && firstEst >= 0 ? 16 : 0), left: 18, right: 18, bottom: 6 },
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' },
          formatter: function (ps) {
            var di = cfg.drillInfo, h = '<b>' + String(ps[0].axisValue).replace('\n', ' ') + '</b>' + (di ? ' <small style="opacity:.7">· ' + di.d.avgName() + '</small>' : '');
            ps.forEach(function (p) {
              if (p.value === null || p.value === undefined) return;
              var v = p.data && typeof p.data === 'object' ? p.data.value : p.value;
              var t = p.data && p.data.type ? ' <small style="opacity:.6">(' + (T[p.data.type] || '') + ')</small>' : '';
              h += tipRow(p.color && p.color.colorStops ? PALETTE[0] : p.color, p.seriesName + t, pct ? F.pct(v) : M(v));
              if (di) { var an = di.annual(p.seriesIndex, p.dataIndex), y = di.cats[p.dataIndex].year;
                if (an !== null && an !== undefined) h += '<div style="font-size:11px;opacity:.7;margin:-2px 0 4px;padding-inline-start:16px">' + di.d.T.year + ' ' + y + ': ' + M(an) + ' · ' + di.d.T.day + ': ' + M(di.d.dayAvg(an, y)) + '</div>'; }
            });
            return h;
          } },
        xAxis: merge(axisCommon(b), { type: 'category', data: years, inverse: RTL, splitLine: { show: false }, axisLabel: cfg.drillInfo ? { interval: 0, lineHeight: 14, hideOverlap: true, rotate: years.length >= 12 && el.clientWidth < 600 ? 90 : 0 } : {} }),
        yAxis: [merge(axisCommon(b), { type: 'value', position: RTL ? 'right' : 'left', axisLabel: { formatter: function (v) { return pct ? v + '%' : PC ? dn(v) : axisMoney(v); } } })]
          .concat(cfg.y2 ? [merge(axisCommon(b), { type: 'value', position: RTL ? 'left' : 'right', splitLine: { show: false }, axisLabel: { formatter: function (v) { return v + '%'; } } })] : []),
        dataZoom: cfg.zoom ? [{ type: 'inside' }] : undefined,
        series: series
      });
    });
  }

  /* ---------- donut ---------- */
  function donut(el, items, cfg) {
    cfg = cfg || {};
    var total = items.reduce(function (a, b) { return a + (b.value || 0); }, 0);
    return mount(el, function (b) {
      return merge(b, {
        legend: { show: !!cfg.legend, bottom: 0, top: 'auto', type: 'scroll' },
        tooltip: { formatter: function (p) { return '<b>' + p.name + '</b>' + tipRow(p.color, F.money(p.value), F.pct(p.percent)); } },
        title: cfg.center ? { text: cfg.center[0], subtext: cfg.center[1], left: 'center', top: cfg.legend ? '36%' : '41%',
          textStyle: { fontSize: 22, fontWeight: 700, color: b._ink, fontFamily: css('--font') }, subtextStyle: { color: b._ink3, fontSize: 12, fontFamily: css('--font') } } : undefined,
        series: [{
          type: 'pie', radius: cfg.radius || ['58%', '82%'], center: ['50%', cfg.legend ? '42%' : '50%'], avoidLabelOverlap: true, padAngle: 1.5,
          itemStyle: { borderRadius: 8, borderColor: css('--surface') || '#fff', borderWidth: 2 },
          label: { show: !!cfg.labels || b._show, position: b._show && !cfg.labels ? 'inside' : 'outside', formatter: b._show && !cfg.labels ? '{d}%' : '{b}\n{d}%',
            color: b._show && !cfg.labels ? '#fff' : b._ink, fontSize: 12, fontWeight: 700, fontFamily: css('--font'), textBorderColor: 'rgba(0,0,0,.25)', textBorderWidth: b._show && !cfg.labels ? 2 : 0 },
          labelLayout: { hideOverlap: true },
          emphasis: { scale: true, scaleSize: 6, label: { show: !cfg.center, fontWeight: 700 } },
          data: items.map(function (it, i) { return { name: it.name, value: it.value, itemStyle: { color: it.color || PALETTE[i % PALETTE.length] } }; })
        }]
      });
    });
  }

  /* ---------- horizontal ranking bars ---------- */
  function barh(el, items, cfg) {
    cfg = cfg || {};
    if (typeof el === 'string') el = document.querySelector(el);
    var data = items.slice().reverse(), sum = items.reduce(function (a, b) { return a + (b.value || 0); }, 0);
    return mount(el, function (b) {
      return merge(b, {
        grid: { top: 8, bottom: 8, left: 26, right: 26 },
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: function (ps) { var p = ps[0]; return '<b>' + p.name + '</b>' + tipRow(p.color, T.value, cfg.percent ? F.pct(p.value) : F.money(p.value)); } },
        xAxis: merge(axisCommon(b), { type: 'value', inverse: RTL, max: function (v) { return v.max * ((cfg.share || b._show) ? 1.32 : 1.18); }, axisLabel: { showMaxLabel: false, formatter: function (v) { return cfg.percent ? v + '%' : axisMoney(v); } } }),
        yAxis: merge(axisCommon(b), { type: 'category', position: RTL ? 'right' : 'left', data: data.map(function (d) { return d.name; }),
          axisLabel: { width: Math.min(cfg.labelWidth || 200, Math.max(110, (el.clientWidth || 600) * 0.38)), overflow: 'break', lineHeight: 15, color: b._ink, fontSize: 12.5, hideOverlap: false } }),
        series: [{ type: 'bar', barMaxWidth: 22, data: data.map(function (d, i) {
          var hl = cfg.highlight && d.name === cfg.highlight;
          var rank = data.length - 1 - i;   /* data is reversed: rank 0 = largest */
          var col = d.color || (cfg.highlight ? (hl ? css('--gold-500') : '#7fa9b5') : PALETTE[rank % PALETTE.length]);
          return { value: d.value, url: d.url, itemStyle: { color: col, borderRadius: RTL ? [6, 0, 0, 6] : [0, 6, 6, 0] } };
        }), label: { show: cfg.values !== false || b._show, position: RTL ? 'left' : 'right', color: b._ink, fontSize: 12, fontWeight: 600, distance: 6, formatter: function (p) { return cfg.percent ? F.pct(p.value) : F.money(p.value) + (cfg.share && sum ? '  ·  ' + F.pct(p.value / sum * 100) : ''); } } }]
      });
    });
  }

  /* ---------- balance: two (or more) 100%-wide stacked bars that should add up to the same total ---------- */
  function balance(el, rows) {
    var names = [], seen = {};
    rows.forEach(function (r) { r.items.forEach(function (it) { if (!seen[it.name]) { seen[it.name] = 1; names.push(it); } }); });
    return mount(el, function (b) {
      var tot = rows.map(function (r) { return r.items.reduce(function (a, x) { return a + x.value; }, 0); });
      var series = [];
      rows.forEach(function (r, ri) {
        r.items.forEach(function (it) {
          var d = rows.map(function () { return null; }); d[ri] = it.value;
          series.push({ name: it.name, type: 'bar', stack: 'b', barWidth: 46, data: d, itemStyle: { color: it.color, borderColor: b._surface, borderWidth: 2, borderRadius: 4 },
            label: { show: true, color: '#fff', fontFamily: css('--font'), fontSize: 11.5, fontWeight: 700, textBorderColor: 'rgba(0,0,0,.25)', textBorderWidth: 2,
              formatter: function (p) { return p.value / tot[ri] < 0.09 ? '' : F.money(p.value) + '\n' + F.pct(p.value / tot[ri] * 100, 0); } },
            labelLayout: { hideOverlap: true }, emphasis: { focus: 'series' } });
        });
      });
      return merge(b, {
        legend: { show: false },
        grid: { top: 8, bottom: 30, left: 20, right: 20 },
        tooltip: { trigger: 'item', formatter: function (p) { var ri = p.dataIndex; return '<b>' + p.seriesName + '</b>' + tipRow(p.color, F.money(p.value), F.pct(p.value / tot[ri] * 100)); } },
        xAxis: merge(axisCommon(b), { type: 'value', inverse: RTL, axisLabel: { formatter: function (v) { return axisMoney(v); } } }),
        yAxis: merge(axisCommon(b), { type: 'category', inverse: true, position: RTL ? 'right' : 'left', data: rows.map(function (r, i) { return r.name + '\n' + F.money(tot[i]); }),
          axisLabel: { color: b._ink, fontWeight: 700, fontSize: 13, lineHeight: 18 } }),
        series: series
      });
    });
  }

  /* ---------- treemap (sectors → entities) ---------- */
  function darken(hex, t) {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
    var n = parseInt(hex.slice(1), 16), f = function (c) { return Math.round(c * (1 - t)); };
    return 'rgb(' + f(n >> 16) + ',' + f((n >> 8) & 255) + ',' + f(n & 255) + ')';
  }
  function treemap(el, tree, cfg) {
    cfg = cfg || {};
    var total = tree.reduce(function (a, b) { return a + b.value; }, 0);
    function share(p) { var t = p.treePathInfo || []; var parent = t.length > 1 ? t[t.length - 2].value : total; return parent ? p.value / parent : 0; }
    var inst = mount(el, function (b) {
      return merge(b, {
        legend: { show: false },
        tooltip: { formatter: function (p) { return '<b>' + p.name + '</b>' + tipRow(p.color, F.money(p.value), F.pct(share(p) * 100)); } },
        series: [{
          name: (LANG === 'en' ? '⌂ All sectors' : '⌂ جميع القطاعات'), type: 'treemap', drillDownIcon: '', roam: false, nodeClick: 'zoomToNode', width: '100%', height: '88%', top: 0, leafDepth: cfg.leafDepth || 1,
          squareRatio: 1.2,
          breadcrumb: { show: true, bottom: 0, left: 'center', height: 26, itemStyle: { color: css('--navy-700'), borderColor: 'transparent', textStyle: { color: '#fff', fontFamily: css('--font'), fontSize: 12 } } },
          /* labels only where the tile is big enough to read; the legend below lists everything */
          /* plain multi-line labels (rich text + wrapping scrambles RTL numbers): name / amount / share */
          label: { show: true, fontFamily: css('--font'), color: '#fff', overflow: 'break', padding: [7, 9], fontSize: 12, fontWeight: 700, lineHeight: 18,
            textBorderColor: 'rgba(0,0,0,.3)', textBorderWidth: 2, align: RTL ? 'right' : 'left', verticalAlign: 'top', position: RTL ? 'insideTopRight' : 'insideTopLeft',
            formatter: function (p) { var sh = share(p); if (sh < 0.03) return ''; if (sh < 0.06) return F.pct(sh * 100);
              return p.name + '\n' + F.money(p.value) + '\n' + F.pct(sh * 100); } },
          upperLabel: { show: true, height: 30, color: '#fff', fontWeight: 700, fontSize: 13, fontFamily: css('--font'), padding: [0, 10], overflow: 'truncate', ellipsis: '…',
            formatter: function (p) { return p.name + '   ' + F.money(p.value) + '  (' + F.pct(share(p) * 100) + ')'; }, rich: {} },
          itemStyle: { borderColor: css('--surface') || '#fff', borderWidth: 2, gapWidth: 2, borderRadius: 6 },
          levels: [{ itemStyle: { borderWidth: 0, gapWidth: 4 } }, { itemStyle: { gapWidth: 2 } }],
          /* children: darker shades of the sector colour, so white labels stay readable */
          data: tree.map(function (s, i) { var col = s.color || PALETTE[i % PALETTE.length];
            return { name: s.name, value: s.value, itemStyle: { color: col },
            children: (s.children || []).map(function (c, j) { return { name: c.name, value: c.value, code: c.key, itemStyle: { color: darken(col, [0, .18, .32, .1, .25, .4][j % 6]) } }; }) }; })
        }]
      });
    });
    if (cfg.legend !== false) chips(el, tree, total);
    return inst;
  }

  /* ---------- sunburst ---------- */
  function sunburst(el, tree, cfg) {
    /* Two-ring chart drawn as nested pies so every label stays horizontal:
       inner ring = categories (labels inside), outer ring = items (labels outside
       with leader lines). Slices too thin to label are listed in the legend below. */
    cfg = cfg || {};
    if (typeof el === 'string') el = document.querySelector(el);
    var total = tree.reduce(function (a, b) { return a + (b.value || 0); }, 0);
    var cats = tree.map(function (s, i) { return { name: s.name, value: s.value, color: s.color || PALETTE[i % PALETTE.length], children: s.children || [] }; });
    function shade(hex, t) {
      var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, bl = n & 255;
      return 'rgb(' + Math.round(r + (255 - r) * t) + ',' + Math.round(g + (255 - g) * t) + ',' + Math.round(bl + (255 - bl) * t) + ')';
    }
    var focus = null;
    function outerFor(list) {
    var outer = [];
    list.forEach(function (c) {
      var kids = c.children.filter(function (k) { return k.value > 0; });
      if (!kids.length) kids = [{ name: c.name, value: c.value }];
      kids.forEach(function (k, j) { outer.push({ name: k.name, value: k.value, parent: c.name, itemStyle: { color: shade(c.color, 0.25 + 0.4 * (j % 3) / 2) } }); });
    });
    return outer;
    }
    function build(b) {
      var list = focus ? cats.filter(function (c) { return c.name === focus; }) : cats;
      var outer = outerFor(list);
      var w = el.clientWidth || 600, narrow = w < 560;
      var tip = function (p) { var d = p.data || {}; return '<b>' + p.name + '</b>' + (d.parent ? '<div style="opacity:.7;font-size:12px">' + d.parent + '</div>' : '') + tipRow(p.color, F.money(p.value), F.pct(total ? p.value / total * 100 : 0)); };
      return merge(b, {
        legend: { show: false },
        title: { show: !!focus, text: '↺', left: 'center', top: 'middle', textStyle: { fontSize: 22, color: b._ink3 } },
        tooltip: { formatter: tip },
        series: [
          { type: 'pie', radius: narrow ? ['22%', '52%'] : ['17%', '40%'], center: ['50%', '50%'], sort: null, selectedMode: false, padAngle: 1, z: 3,
            itemStyle: { borderColor: b._surface, borderWidth: 2, borderRadius: 4 },
            /* the percentage sits in the slice; names are in the colour-keyed list below */
            label: { position: 'inside', rotate: 0, color: '#fff', fontFamily: css('--font'), fontSize: narrow ? 11.5 : 13.5, fontWeight: 800,
              textBorderColor: 'rgba(0,0,0,.25)', textBorderWidth: 2, lineHeight: narrow ? 14 : 17, formatter: function (p) { if (!b._show || p.percent < 5) return ''; var sh = focus ? 100 : p.percent; return F.pct(sh) + (p.percent >= (list.length > 4 ? 21 : 9) ? '\n' + F.money(p.value) : ''); } },
            labelLine: { show: false },
            data: list.map(function (c) { return { name: c.name, value: c.value, itemStyle: { color: c.color } }; }) },
          { type: 'pie', radius: narrow ? ['54%', '78%'] : ['42%', '60%'], center: ['50%', '50%'], sort: null, padAngle: .6, minShowLabelAngle: 4,
            itemStyle: { borderColor: b._surface, borderWidth: 1.5, borderRadius: 3 },
            /* wide screens: each sizeable item is named outside with a leader line; narrow: list below names them */
            label: narrow ? { show: b._show, position: 'inside', rotate: 0, color: '#14213d', fontFamily: css('--font'), fontSize: 10, fontWeight: 700, lineHeight: 12,
                textBorderColor: 'rgba(255,255,255,.7)', textBorderWidth: 2,
                formatter: function (p) { var base = focus ? list[0].value : total, sh = base ? p.value / base : 0; if (sh < 0.035) return ''; return F.money(p.value) + '\n' + F.pct(sh * 100); } }
              : { show: b._show, position: 'outside', alignTo: 'edge', edgeDistance: 8, bleedMargin: 4, color: b._ink2, fontFamily: css('--font'), fontSize: 11, lineHeight: 15,
              formatter: function (p) { var base = focus ? list[0].value : total, sh = base ? p.value / base : 0; if (sh < (focus ? 0.02 : 0.025)) return '';
                var n = p.name.length > 24 ? p.name.slice(0, 23) + '…' : p.name; return '{n|' + n + '}\n{v|' + F.money(p.value) + '} {p|' + F.pct(sh * 100) + '}'; },
              rich: { n: { fontSize: 11, fontWeight: 700, color: b._ink, fontFamily: css('--font'), lineHeight: 16 }, v: { fontSize: 10.5, color: b._ink2, fontFamily: css('--font') }, p: { fontSize: 10, color: b._ink3, fontFamily: css('--font') } } },
            labelLine: narrow ? { show: false } : { show: true, length: 10, length2: 8, smooth: .2, lineStyle: { width: 1 } }, labelLayout: { hideOverlap: true, moveOverlap: 'shiftY' },
            emphasis: { scale: true, scaleSize: 5 },
            data: outer.map(function (o) { var base = focus ? list[0].value : total; if (narrow) { delete o.label; delete o.labelLine; } if (!narrow && base && o.value / base < (focus ? 0.02 : 0.025)) { o.label = { show: false }; o.labelLine = { show: false }; } return o; }) }
        ]
      });
    }
    var inst = mount(el, build);
    if (inst) {
      inst.off('click');
      var legend = function () {
        if (cfg.legend === false) return;
        if (!focus) return chips(el, cats, total, { onPick: pick });
        var c = cats.filter(function (x) { return x.name === focus; })[0];
        chips(el, outerFor([c]).map(function (o) { return { name: o.name, value: o.value, color: o.itemStyle.color }; }), total, { title: c.name, color: c.color, onBack: function () { pick(null); } });
      };
      var pick = function (name) { focus = (name && focus !== name) ? name : null; inst.setOption(build(base()), true); legend(); };
      inst.on('click', function (p) { pick(p.seriesIndex === 0 ? p.name : (p.data && p.data.parent)); });
      inst.getZr().off('click');
      inst.getZr().on('click', function (e) { if (!e.target && focus) pick(null); });
      legend();
    }
    return inst;
  }

  /* ---------- sankey (revenues → budget → expenditures) ---------- */
  function sankey(el, nodes, links) {
    if (typeof el === 'string') el = document.querySelector(el);
    return mount(el, function (b) {
      return merge(b, {
        tooltip: { formatter: function (p) { return p.dataType === 'edge' ? '<b>' + p.data.source + ' ← ' + p.data.target + '</b>' + tipRow(p.color, T.value, F.money(p.value)) : '<b>' + p.name + '</b>' + tipRow(p.color, T.value, F.money(p.value)); } },
        series: [{ type: 'sankey', left: 4, right: (el.clientWidth || 900) < 640 ? '34%' : '22%', top: 10, bottom: 10, nodeGap: 14, nodeWidth: 16, draggable: false, layoutIterations: 0,
          orient: 'horizontal', nodeAlign: 'justify',
          /* hover: the hovered path keeps its own colours and the rest fades right back */
          emphasis: { focus: 'adjacency', lineStyle: { opacity: .62 }, itemStyle: { opacity: 1 }, label: { opacity: 1 } },
          blur: { lineStyle: { opacity: .05 }, itemStyle: { opacity: .22 }, label: { opacity: .3 } },
          lineStyle: { curveness: .5, opacity: .34 },
          label: { position: 'right', distance: 8, color: b._ink, fontFamily: css('--font'), fontSize: 12.5, lineHeight: 17,
            backgroundColor: dark() ? 'rgba(13,23,48,.82)' : 'rgba(255,255,255,.86)', padding: [3, 7], borderRadius: 6,
            formatter: function (p) { return '{n|' + p.name + '}\n{v|' + F.money(p.value) + '}'; },
            rich: { n: { fontWeight: 700, fontSize: 12.5, color: b._ink, fontFamily: css('--font') }, v: { fontSize: 12, color: b._ink2, fontFamily: css('--font') } } },
          data: nodes.map(function (n, i) { var o = { name: n.name, itemStyle: { color: n.color || PALETTE[i % PALETTE.length], borderRadius: 3 }, label: n.label }; if (n.depth !== undefined) o.depth = n.depth; return o; }),
          /* a flow takes the colour of where it goes, unless many flows merge there (then of where it comes from) */
          links: links.map(function (l) {
            var col = {}; nodes.forEach(function (n, i) { col[n.name] = n.color || PALETTE[i % PALETTE.length]; });
            var into = links.filter(function (x) { return x.target === l.target; }).length;
            return merge({ lineStyle: { color: into > 1 ? col[l.source] : col[l.target] } }, l);
          }) }]
      });
    });
  }

  /* ---------- Jordan map ---------- */
  var geoReady = null;
  function loadGeo(url) {
    if (!geoReady) geoReady = fetch(url).then(function (r) { return r.json(); }).then(function (g) {
      echarts.registerMap('jordan', g);
      /* bounding-box size of each governorate, to send labels of small ones to callouts */
      var all = [1e9, 1e9, -1e9, -1e9]; g._box = {};
      g.features.forEach(function (f) {
        var bb = [1e9, 1e9, -1e9, -1e9];
        (function walk(c) { if (typeof c[0] === 'number') { bb[0] = Math.min(bb[0], c[0]); bb[1] = Math.min(bb[1], c[1]); bb[2] = Math.max(bb[2], c[0]); bb[3] = Math.max(bb[3], c[1]); } else c.forEach(walk); })(f.geometry.coordinates);
        g._box[f.properties.shapeName] = (bb[2] - bb[0]) * (bb[3] - bb[1]);
        all = [Math.min(all[0], bb[0]), Math.min(all[1], bb[1]), Math.max(all[2], bb[2]), Math.max(all[3], bb[3])];
      });
      g._area = (all[2] - all[0]) * (all[3] - all[1]);
      return g;
    });
    return geoReady;
  }
  function jordanMap(el, rows, cfg) {
    cfg = cfg || {};
    return loadGeo(cfg.geo).then(function (geo) {
      var max = Math.max.apply(null, rows.map(function (r) { return r.value; }));
      var min = Math.min.apply(null, rows.map(function (r) { return r.value; }));
      var byGeo = {}; rows.forEach(function (r) { byGeo[r.geo] = r; });
      var fmt = cfg.fmt || function (v) { return F.money(v); };
      var box = typeof el === 'string' ? document.querySelector(el) : el;
      return mount(el, function (b) {
        /* narrow screens: shrink the map and push it away from the side the callouts go to, hide the colour scale */
        var narrow = box && box.clientWidth < 600;
        return merge(b, {
          legend: { show: false },
          tooltip: { formatter: function (p) { var r = byGeo[p.name]; return r ? '<b>' + r.name + '</b>' + tipRow(p.color, cfg.label || T.value, fmt(r.value)) + (cfg.tipExtra ? cfg.tipExtra(r) : '') : p.name; } },
          visualMap: { show: !narrow, min: min, max: max, orient: 'vertical', left: RTL ? 'auto' : 10, right: RTL ? 10 : 'auto', bottom: 20, calculable: true,
            formatter: function (v) { return fmt(v); }, itemHeight: 130,
            textStyle: { color: b._ink2, fontFamily: css('--font'), fontSize: 12 }, inRange: { color: cfg.colors || ['#d9efec', '#7cc4bd', '#0f7c7a', '#0b4f55'] } },
          series: [{ type: 'map', map: 'jordan', roam: false, selectedMode: cfg.outline ? false : 'single', aspectScale: 0.9, layoutCenter: narrow ? ['62%', '50%'] : ['52%', '50%'], layoutSize: narrow ? '74%' : '92%',
            nameProperty: 'shapeName', showLegendSymbol: false,
            label: { show: true, color: '#0d1730', fontFamily: css('--font'), fontSize: narrow ? 10.5 : 12, fontWeight: 700, textBorderColor: 'rgba(255,255,255,.9)', textBorderWidth: 3,
              formatter: function (p) { var r = byGeo[p.name]; return r ? r.name + (b._show && !narrow ? '\n' + fmt(r.value) : '') : p.name; } },
            /* small northern governorates get a callout with a leader line instead of overlapping */
            labelLine: { show: true, length2: 6, lineStyle: { color: b._ink3, width: 1 } },
            labelLayout: function (p) {
              var name = rows[p.dataIndex] && rows[p.dataIndex].geo;
              if (!name || !geo._box[name] || geo._box[name] / geo._area > 0.035) return { hideOverlap: false };
              return { x: p.rect.x - 14, y: p.labelRect.y + p.labelRect.height / 2, align: 'right', verticalAlign: 'middle', moveOverlap: 'shiftY' };
            },
            itemStyle: { borderColor: '#fff', borderWidth: 1.5, areaColor: '#e3e8f0' },
            emphasis: cfg.outline ? { disabled: true } : { itemStyle: { areaColor: css('--gold-500') }, label: { color: '#0d1730', fontWeight: 800 } },
            select: { itemStyle: { areaColor: css('--gold-500') }, label: { color: '#0d1730' } },
            /* outline mode keeps each area's own colour: the chosen one gets a dark border instead of a fill */
            data: rows.map(function (r) { return cfg.outline && r.geo === cfg.selected ? { name: r.geo, value: r.value, itemStyle: { borderColor: '#14213d', borderWidth: 3 }, label: { fontWeight: 800 } } : { name: r.geo, value: r.value }; }) }]
        });
      });
    });
  }

  /* ---------- gauge ---------- */
  function gauge(el, value, cfg) {
    cfg = cfg || {};
    return mount(el, function (b) {
      return merge(b, { series: [{ type: 'gauge', startAngle: 200, endAngle: -20, min: 0, max: cfg.max || 10, splitNumber: 5, radius: '95%', center: ['50%', '62%'],
        progress: { show: true, width: 16, roundCap: true, itemStyle: { color: cfg.color || css('--gold-500') } },
        axisLine: { roundCap: true, lineStyle: { width: 16, color: [[1, b._line]] } }, pointer: { show: false }, axisTick: { show: false },
        splitLine: { show: false }, axisLabel: { show: false }, anchor: { show: false },
        title: { show: true, offsetCenter: [0, '42%'], color: b._ink3, fontSize: 12, fontFamily: css('--font') },
        detail: { valueAnimation: true, offsetCenter: [0, '-2%'], fontSize: 30, fontWeight: 700, color: b._ink, fontFamily: css('--font'), formatter: function (v) { return v.toFixed(1) + '%'; } },
        data: [{ value: value, name: cfg.label || '' }] }] });
    });
  }

  /* ---------- export ---------- */
  function exportPng(el, name) {
    if (typeof el === 'string') el = document.querySelector(el);
    var inst = el && echarts.getInstanceByDom(el); if (!inst) return;
    var a = document.createElement('a');
    a.href = inst.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: css('--surface') || '#fff' });
    a.download = (name || 'gbd-chart') + '.png'; a.click();
  }
  function exportCsv(rows, name) {
    /* a text cell starting with = + - @ would run as a formula in Excel: prefix an apostrophe */
    var csv = '﻿' + rows.map(function (r) { return r.map(function (c) { var num = typeof c === 'number'; c = c === null || c === undefined ? '' : String(c); if (!num && /^[=+\-@\t\r]/.test(c) && !/^-?\d[\d,.]*$/.test(c)) c = "'" + c; return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(','); }).join('\n');
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = (name || 'gbd-data') + '.csv'; a.click();
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-png]'); if (b) exportPng(b.dataset.png, b.dataset.name);
  });

  function api(path, params) {
    var u = new URL('/api/' + path, location.origin);
    u.searchParams.set('lang', LANG);
    Object.keys(params || {}).forEach(function (k) { if (params[k] !== undefined && params[k] !== null) u.searchParams.set(k, params[k]); });
    return fetch(u).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }

  /* print: re-render every chart without animation, on a light background, and place a crisp image after it */
  function snapshot() {
    syncPalette();
    document.querySelectorAll('img.print-img').forEach(function (i) { i.remove(); });
    registry.forEach(function (r) { var o = r.build(base()); o.animation = false; r.inst.setOption(o, true); });
    document.querySelectorAll('[_echarts_instance_]').forEach(function (el) {
      var inst = echarts.getInstanceByDom(el); if (!inst || !inst.getWidth() || !inst.getHeight()) return; el.classList.add('printed');
      var img = new Image(); img.className = 'print-img'; img.alt = el.getAttribute('aria-label') || '';
      img.src = inst.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: '#ffffff' });
      el.insertAdjacentElement('afterend', img);
    });
  }
  function unsnapshot() {
    document.querySelectorAll('img.print-img').forEach(function (i) { i.remove(); });
    document.querySelectorAll('.printed').forEach(function (e) { e.classList.remove('printed'); });
    registry.forEach(function (r) { r.inst.setOption(r.build(base()), true); });
  }

  window.GBD = { drill: drill, basis: function () { return REF ? BASIS : 'nominal'; }, adjust: adjust, setBasis: setBasis, snapshot: snapshot, unsnapshot: unsnapshot, chips: chips, balance: balance, trend: trend, donut: donut, barh: barh, treemap: treemap, sunburst: sunburst, sankey: sankey, jordanMap: jordanMap,
    gauge: gauge, exportPng: exportPng, exportCsv: exportCsv, api: api, T: T, PALETTE: PALETTE, css: css, RTL: RTL, LANG: LANG,
    mount: mount, merge: merge, axisCommon: axisCommon, axisMoney: axisMoney, short: short, tipRow: tipRow, dark: dark };
})();
