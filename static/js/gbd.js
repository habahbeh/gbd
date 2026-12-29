/* دائرة الموازنة العامة — تفاعل الواجهة العامة
   Site-wide behaviour: preferences, mega menu, search, reveal, counters. */
(function () {
  'use strict';
  var root = document.documentElement;
  var LANG = root.lang || 'ar';
  var store = {
    get: function (k, d) { try { return localStorage.getItem('gbd.' + k) || d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('gbd.' + k, v); } catch (e) { } }
  };

  /* ---------- preferences: theme, contrast, font size ---------- */
  function applyPrefs() {
    root.setAttribute('data-theme', store.get('theme', 'light'));
    root.setAttribute('data-contrast', store.get('contrast', 'normal'));
    root.style.setProperty('--fs-scale', store.get('fs', '1'));
  }
  applyPrefs();
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-pref]');
    if (!b) return;
    var p = b.dataset.pref;
    if (p === 'theme') store.set('theme', store.get('theme', 'light') === 'dark' ? 'light' : 'dark');
    if (p === 'contrast') store.set('contrast', store.get('contrast', 'normal') === 'high' ? 'normal' : 'high');
    if (p === 'fs+' || p === 'fs-' || p === 'fs0') {
      var v = parseFloat(store.get('fs', '1'));
      v = p === 'fs0' ? 1 : Math.min(1.3, Math.max(0.85, v + (p === 'fs+' ? 0.075 : -0.075)));
      store.set('fs', v.toFixed(3));
    }
    applyPrefs();
    document.dispatchEvent(new CustomEvent('gbd:theme'));
  });

  /* ---------- header shadow on scroll + back to top ---------- */
  var header = document.querySelector('.site-header');
  var backTop = document.querySelector('.back-top');
  function onScroll() {
    var y = window.scrollY;
    if (header) header.classList.toggle('scrolled', y > 10);
    if (backTop) backTop.classList.toggle('show', y > 600);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  if (backTop) backTop.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });

  /* ---------- mega menu: hover on desktop, click/keyboard everywhere ---------- */
  var items = document.querySelectorAll('.main-nav > .nav-item.has-mega');
  var closeTimer;
  function closeAll(except) {
    items.forEach(function (it) {
      if (it !== except) { it.classList.remove('open'); var l = it.querySelector('.nav-link'); if (l) l.setAttribute('aria-expanded', 'false'); }
    });
  }
  items.forEach(function (it) {
    var link = it.querySelector('.nav-link');
    it.addEventListener('mouseenter', function () { if (window.innerWidth < 992) return; clearTimeout(closeTimer); closeAll(it); it.classList.add('open'); link.setAttribute('aria-expanded', 'true'); });
    it.addEventListener('mouseleave', function () { if (window.innerWidth < 992) return; closeTimer = setTimeout(function () { it.classList.remove('open'); link.setAttribute('aria-expanded', 'false'); }, 160); });
    link.addEventListener('click', function (e) {
      e.preventDefault();
      var open = !it.classList.contains('open');
      closeAll(it); it.classList.toggle('open', open); link.setAttribute('aria-expanded', String(open));
    });
  });
  document.addEventListener('click', function (e) { if (!e.target.closest('.main-nav')) closeAll(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closeAll(); closeSearch(); } });

  /* ---------- search overlay (Ctrl+K or "/") ---------- */
  var overlay = document.getElementById('searchOverlay');
  function openSearch() { if (!overlay) return; overlay.classList.add('show'); setTimeout(function () { var i = overlay.querySelector('input'); if (i) i.focus(); }, 50); }
  function closeSearch() { if (overlay) overlay.classList.remove('show'); }
  document.querySelectorAll('[data-open-search]').forEach(function (b) { b.addEventListener('click', function (e) { e.preventDefault(); openSearch(); }); });
  if (overlay) overlay.addEventListener('click', function (e) { if (e.target === overlay) closeSearch(); });
  document.addEventListener('keydown', function (e) {
    var tag = (document.activeElement && document.activeElement.tagName) || '';
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); }
    else if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(tag)) { e.preventDefault(); openSearch(); }
  });
  document.querySelectorAll('[data-search-mode]').forEach(function (b) {
    b.addEventListener('click', function () {
      var form = overlay.querySelector('form');
      overlay.querySelectorAll('[data-search-mode]').forEach(function (x) { x.classList.remove('active'); });
      b.classList.add('active');
      form.action = b.dataset.searchMode;
      form.querySelector('input').placeholder = b.dataset.ph;
      form.querySelector('input').focus();
    });
  });


  /* ---------- fold the main menu when it does not fit ---------- */
  function fitNav() {
    var root = document.documentElement, c = document.querySelector('.site-header .container');
    if (!c) return;
    root.classList.remove('nav-collapsed');
    if (c.scrollWidth > c.clientWidth + 1) root.classList.add('nav-collapsed');
  }
  fitNav();
  window.addEventListener('resize', fitNav);
  document.addEventListener('gbd:theme', fitNav);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitNav);

  /* ---------- number formatting ---------- */
  var nf0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
  window.GBDfmt = {
    money: function (v, digits) {
      if (v === null || v === undefined || isNaN(v)) return '—';
      var a = Math.abs(v), en = LANG === 'en';
      if (a >= 1e9) return (v / 1e9).toFixed(digits === undefined ? 2 : digits) + (en ? ' bn' : ' مليار');
      if (a >= 1e6) return (v / 1e6).toFixed(digits === undefined ? 1 : digits) + (en ? ' m' : ' مليون');
      if (a >= 1e3) return (v / 1e3).toFixed(0) + (en ? ' k' : ' ألف');
      return nf0.format(v);
    },
    full: function (v) { return v === null || v === undefined ? '—' : nf0.format(Math.round(v)); },
    pct: function (v, d) { if (v === null || v === undefined || isNaN(v)) return '—'; d = d === undefined ? 1 : d; var m = Math.pow(10, -d), o = (v > 0 && v < m) ? '<' + m.toFixed(d) + '%' : v.toFixed(d) + '%'; return (v < 0 && document.documentElement.dir === 'rtl') ? '\u200E' + o + '\u200E' : o; }
  };

  /* ---------- counters and reveal ---------- */
  function countUp(el) {
    var target = parseFloat(el.dataset.count), dec = parseInt(el.dataset.dec || '0', 10), dur = 1400, t0 = null;
    if (isNaN(target)) return;
    function step(ts) {
      if (!t0) t0 = ts;
      var p = Math.min(1, (ts - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      el.textContent = (target * e).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (ents) {
    ents.forEach(function (en) {
      if (!en.isIntersecting) return;
      var el = en.target;
      el.classList.add('in');
      if (el.dataset.count !== undefined) countUp(el);
      el.querySelectorAll('[data-count]').forEach(countUp);
      el.querySelectorAll('.track span[data-w]').forEach(function (s) { s.style.width = s.dataset.w + '%'; });
      io.unobserve(el);
    });
  }, { threshold: 0.12 }) : null;
  function observe(scope) {
    (scope || document).querySelectorAll('.reveal, [data-count].solo, .bars-animate').forEach(function (el) {
      if (io) io.observe(el); else { el.classList.add('in'); }
    });
  }
  observe();
  window.GBDobserve = observe;
  // if something is already on screen when JS starts, reveal immediately
  setTimeout(function () { document.querySelectorAll('.reveal').forEach(function (el) { var r = el.getBoundingClientRect(); if (r.top < innerHeight) el.classList.add('in'); }); }, 60);

  /* ---------- year selector & segmented controls ---------- */
  document.querySelectorAll('select[data-year-nav]').forEach(function (s) {
    s.addEventListener('change', function () { var u = new URL(location.href); u.searchParams.set('year', s.value); location.href = u.toString(); });
  });
  document.querySelectorAll('.seg[data-group]').forEach(function (g) {
    g.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      g.querySelectorAll('button').forEach(function (x) { x.classList.remove('active'); x.setAttribute('aria-pressed', 'false'); });
      b.classList.add('active'); b.setAttribute('aria-pressed', 'true');
      g.dispatchEvent(new CustomEvent('seg:change', { detail: b.dataset.value }));
    });
  });

  /* ---------- share & print ---------- */
  document.querySelectorAll('[data-share]').forEach(function (b) {
    b.addEventListener('click', function () {
      if (navigator.share) navigator.share({ title: document.title, url: location.href }).catch(function () { });
      else if (navigator.clipboard) { navigator.clipboard.writeText(location.href); b.innerHTML = '<i class="bi bi-check2"></i>'; }
    });
  });
  document.querySelectorAll('[data-print]').forEach(function (b) { b.addEventListener('click', function () { window.print(); }); });
})();

/* ---------- document lists: list / cards / by year / table (remembered per browser) ---------- */
(function () {
  document.querySelectorAll('.view-switch[data-default]').forEach(function (sw) {
    var box = sw.closest('[data-views-scope]') || sw.parentElement, KEY = sw.dataset.key || 'gbd:docview';
    function show(v) {
      box.querySelectorAll('.doc-view').forEach(function (d) { d.hidden = d.dataset.v !== v; });
      sw.querySelectorAll('button').forEach(function (b) { var on = b.dataset.view === v; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); });
    }
    var saved; try { saved = localStorage.getItem(KEY); } catch (e) {}
    show(saved && sw.querySelector('[data-view="' + saved + '"]') ? saved : sw.dataset.default);
    sw.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-view]'); if (!b) return;
      show(b.dataset.view); try { localStorage.setItem(KEY, b.dataset.view); } catch (e2) {}
    });
  });
})();

/* ---------- printing: letterhead, running header/footer with page numbers, light theme, charts as images ---------- */
(function () {
  var root = document.documentElement, prevTheme = null, en = (root.lang || '').indexOf('en') === 0;
  function q(s) { return String(s || '').replace(/\s+/g, ' ').trim().replace(/["\\]/g, '').slice(0, 90); }
  function pageRules() {
    var h1 = document.querySelector('main [data-print-title]') || document.querySelector('main h1');
    var title = q(h1 ? (h1.getAttribute('data-print-title') || h1.textContent) : document.title.split('|')[0]);
    var org = q((document.querySelector('.print-head .ph-org b') || {}).textContent);
    var st = document.getElementById('gbdPrintPage');
    if (!st) { st = document.createElement('style'); st.id = 'gbdPrintPage'; document.head.appendChild(st); }
    var start = root.dir === 'rtl' ? 'right' : 'left', end = root.dir === 'rtl' ? 'left' : 'right';
    var box = 'font-family:Cairo,"Segoe UI",Tahoma,sans-serif;font-size:7.5pt;color:#5b6678;';
    var pg = en ? '"Page " counter(page) " of " counter(pages)' : '"صفحة " counter(page) " من " counter(pages)';
    st.textContent = '@page{margin:17mm 13mm 16mm 13mm;' +
      '@top-' + start + '{content:"' + org + '";' + box + 'font-weight:700;color:#14213d;vertical-align:bottom;padding-bottom:3mm}' +
      '@top-' + end + '{content:"' + title + '";' + box + 'vertical-align:bottom;padding-bottom:3mm}' +
      '@bottom-' + start + '{content:"www.gbd.gov.jo";' + box + 'vertical-align:top;padding-top:3mm}' +
      '@bottom-center{content:' + pg + ';' + box + 'vertical-align:top;padding-top:3mm}' +
      '@bottom-' + end + '{content:"' + (en ? 'General Budget Department · Ministry of Finance' : 'دائرة الموازنة العامة · وزارة المالية') + '";' + box + 'vertical-align:top;padding-top:3mm}' +
      '}@page:first{@top-' + start + '{content:none}@top-' + end + '{content:none}}';
  }
  /* An official printout carries no on-screen instructions ("click…", "hover…", "choose…"):
     strip those phrases before printing and put them back afterwards. */
  var HINT = /(^|[\s·—–:،,(])((?:اضغط|انقر|مرّر|مرر|اسحب|اختر|حدّد|Click|click|Tap|tap|Hover|hover|Drag|drag|Choose|choose|Select|select)(?=\s)[^.·—–\n]*[.،]?)/g;
  var cleaned = [];
  function stripHints() {
    var main = document.querySelector('main'); if (!main) return;
    var w = document.createTreeWalker(main, NodeFilter.SHOW_TEXT, { acceptNode: function (n) {
      var p = n.parentElement; if (!p || p.closest('script,style,option,select,textarea,.pd-meta,[data-keep-print]')) return NodeFilter.FILTER_REJECT;
      HINT.lastIndex = 0; return HINT.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT; } });
    var list = []; while (w.nextNode()) list.push(w.currentNode);
    list.forEach(function (n) {
      var v = n.nodeValue, nv = v.replace(HINT, function (m, pre) { return pre === '(' ? '(' : ''; }).replace(/\s*[—–·:،,(]\s*$/, '').replace(/\(\s*\)/g, '');
      if (nv === v) return;
      cleaned.push([n, v]); n.nodeValue = nv;
      var box = n.parentElement;
      while (box && box !== main && !box.textContent.replace(/[\s.·—–:،,()]/g, '') && !box.querySelector('img,canvas,svg,table')) {
        box.classList.add('print-gone'); cleaned.push([box]); box = box.parentElement;
        if (box && /^(DIV|SECTION|ARTICLE|LI|TD)$/.test(box.tagName) && box.children.length > 1) break;
      }
    });
  }
  function restoreHints() { cleaned.forEach(function (c) { if (c.length === 2) c[0].nodeValue = c[1]; else c[0].classList.remove('print-gone'); }); cleaned = []; }
  function prep() {
    if (root.dataset.printing) return; root.dataset.printing = '1';
    document.dispatchEvent(new Event('gbd:print-prep'));
    stripHints();
    pageRules();
    if (root.getAttribute('data-theme') === 'dark') { prevTheme = 'dark'; root.setAttribute('data-theme', 'light'); }
    document.querySelectorAll('.reveal').forEach(function (el) { el.classList.add('in'); });
    document.querySelectorAll('[data-count]').forEach(function (el) {
      var t = parseFloat(el.dataset.count), d = parseInt(el.dataset.dec || '0', 10);
      if (!isNaN(t)) el.textContent = t.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
    });
    document.querySelectorAll('.track span[data-w]').forEach(function (s) { s.style.width = s.dataset.w + '%'; });
    if (window.GBD && GBD.snapshot) GBD.snapshot();
  }
  function done() {
    if (!root.dataset.printing) return; delete root.dataset.printing;
    restoreHints();
    document.dispatchEvent(new Event('gbd:print-done'));
    if (prevTheme) { root.setAttribute('data-theme', prevTheme); prevTheme = null; }
    if (window.GBD && GBD.unsnapshot) GBD.unsnapshot();
  }
  pageRules();
  window.addEventListener('beforeprint', prep);
  window.addEventListener('afterprint', done);
  if (window.matchMedia) { var mq = matchMedia('print'); (mq.addEventListener ? mq.addEventListener.bind(mq, 'change') : mq.addListener.bind(mq))(function (e) { if (e.matches) prep(); }); }
  window.GBDprint = { prep: prep, done: done, rules: pageRules };
})();

/* ---------- long content pages: sections organised as tabs (any page with 4+ designed sections) ---------- */
(function () {
  var art = document.querySelector('article.prose'); if (!art) return;
  var secs = Array.prototype.filter.call(art.children, function (n) { return n.classList && n.classList.contains('pz-sec'); });
  if (secs.length < 6) return;
  var EN = (document.documentElement.lang || '').indexOf('en') === 0;
  var mode = localStorage.getItem('gbd:secmode') || 'tabs', cur = 0;
  var wrap = document.createElement('div'); wrap.className = 'pz-tabs-wrap'; wrap.setAttribute('data-testid', 'section-tabs');
  wrap.innerHTML = '<div class="pz-tabs-top"><span class="pz-tabs-count"></span><div class="seg seg-sm pz-mode" role="group">' +
    '<button type="button" data-m="tabs"><i class="bi bi-segmented-nav"></i> ' + (EN ? 'Tabs' : 'تبويبات') + '</button>' +
    '<button type="button" data-m="all"><i class="bi bi-list-ul"></i> ' + (EN ? 'Show all' : 'عرض الكل') + '</button></div></div>' +
    '<div class="pz-cats" role="tablist" hidden></div><div class="pz-tabs" role="tablist" aria-label="' + (EN ? 'Sections' : 'الأقسام') + '"></div>';
  var bar = wrap.querySelector('.pz-tabs');
  secs.forEach(function (s, i) {
    var h = s.querySelector('h2'), ico = s.querySelector('.pz-ico i'), c = (s.className.match(/\bc-[a-z]+\b/) || ['c-teal'])[0];
    var t = document.createElement('button'); t.type = 'button'; t.className = 'pz-tab ' + c; t.setAttribute('role', 'tab');
    t.id = 'tab-' + (s.id || i); s.setAttribute('role', 'tabpanel'); s.setAttribute('aria-labelledby', t.id);
    t.innerHTML = '<span class="ti"><i class="bi ' + (ico ? ico.className.replace(/\bbi\b/, '').trim() : 'bi-dot') + '"></i></span><span class="tt">' + (h ? h.textContent : i + 1) + '</span>';
    t.addEventListener('click', function () { show(i, true); });
    bar.appendChild(t);
  });
  /* main tabs → sub-tabs: many sections are grouped by theme (keywords in their titles); "all" keeps the full list */
  var CATS = [
    { k: 'reform', ar: 'التطوير المؤسسي', en: 'Institutional development', ic: 'bi-gear-wide-connected', c: 'c-purple',
      re: /حوسبة|لامركزي|أداء|الأداء|رقابة|الشؤون الإدارية|تعاون|digit|decentral|performance|audit|administrative|cooperation/i },
    { k: 'open', ar: 'الشفافية والمساءلة', en: 'Transparency & accountability', ic: 'bi-eye', c: 'c-teal',
      re: /شفافي|مشاركة|حقوق|النوع|التقرير السنوي|transparen|participat|rights|gender|annual report/i },
    { k: 'law', ar: 'الموازنة والتشريعات', en: 'Budget & legislation', ic: 'bi-journal-text', c: 'c-gold', re: /./ }];
  var catOf = secs.map(function (sct) { var t = (sct.querySelector('h2') || {}).textContent || ''; for (var j = 0; j < CATS.length; j++) if (CATS[j].re.test(t)) return CATS[j].k; });
  var used = CATS.filter(function (c) { return catOf.indexOf(c.k) >= 0; });
  var cat = 'all', cats = wrap.querySelector('.pz-cats');
  if (secs.length >= 8 && used.length >= 2) {
    cats.hidden = false;
    var order = ['law', 'open', 'reform'], list = [{ k: 'all', ar: 'الكل', en: 'All', ic: 'bi-grid-3x3-gap', c: 'c-navy' }].concat(order.map(function (k) { return CATS.filter(function (c) { return c.k === k; })[0]; }).filter(function (c) { return used.indexOf(c) >= 0; }));
    cats.innerHTML = list.map(function (c) { var n = c.k === 'all' ? secs.length : catOf.filter(function (x) { return x === c.k; }).length;
      return '<button type="button" role="tab" class="pz-cat ' + c.c + '" data-cat="' + c.k + '"><i class="bi ' + c.ic + '"></i><span>' + (EN ? c.en : c.ar) + '</span><b>' + n + '</b></button>'; }).join('');
    bar.querySelectorAll('.pz-tab').forEach(function (t, k) { t.dataset.cat = catOf[k]; });
    cats.addEventListener('click', function (e) { var b = e.target.closest('[data-cat]'); if (!b) return; cat = b.dataset.cat; paintCats();
      var first = cat === 'all' ? 0 : catOf.indexOf(cat); show(first, false); });
  }
  function paintCats() {
    cats.querySelectorAll('.pz-cat').forEach(function (b) { var on = b.dataset.cat === cat; b.classList.toggle('active', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
    bar.querySelectorAll('.pz-tab').forEach(function (t) { t.hidden = cat !== 'all' && t.dataset.cat !== cat; });
  }
  var pager = document.createElement('div'); pager.className = 'pz-pager';
  pager.innerHTML = '<button type="button" class="btn btn-soft btn-sm" data-go="-1"><i class="bi bi-arrow-' + (EN ? 'left' : 'right') + '"></i> ' + (EN ? 'Previous' : 'السابق') + '</button>' +
    '<span class="pz-dots"></span><button type="button" class="btn btn-soft btn-sm" data-go="1">' + (EN ? 'Next' : 'التالي') + ' <i class="bi bi-arrow-' + (EN ? 'right' : 'left') + '"></i></button>';
  art.insertBefore(wrap, secs[0]);
  secs[secs.length - 1].insertAdjacentElement('afterend', pager);
  pager.addEventListener('click', function (e) { var b = e.target.closest('[data-go]'); if (b) show(Math.max(0, Math.min(secs.length - 1, cur + +b.dataset.go)), true); });
  wrap.querySelector('.pz-mode').addEventListener('click', function (e) { var b = e.target.closest('[data-m]'); if (b) { mode = b.dataset.m; localStorage.setItem('gbd:secmode', mode); apply(); } });
  function show(i, scroll) {
    cur = i;
    if (cats && !cats.hidden && cat !== 'all' && catOf[i] !== cat) { cat = catOf[i]; paintCats(); }
    secs.forEach(function (s, k) { s.hidden = mode === 'tabs' && k !== i; });
    bar.querySelectorAll('.pz-tab').forEach(function (t, k) { var on = k === i; t.classList.toggle('active', on); t.setAttribute('aria-selected', on ? 'true' : 'false'); t.tabIndex = on ? 0 : -1; });
    wrap.querySelector('.pz-tabs-count').innerHTML = mode === 'tabs' ? '<b>' + (i + 1) + '</b> / ' + secs.length : secs.length + (EN ? ' sections' : ' قسماً');
    pager.querySelector('[data-go="-1"]').disabled = i === 0; pager.querySelector('[data-go="1"]').disabled = i === secs.length - 1;
    pager.querySelector('.pz-dots').textContent = (i + 1) + ' / ' + secs.length;
    document.querySelectorAll('.pz-toc a').forEach(function (a, k) { a.classList.toggle('active', mode === 'tabs' && k === i); });
    if (mode === 'tabs' && secs[i].id && history.replaceState) history.replaceState(null, '', '#' + secs[i].id);
    if (scroll) { var at = bar.querySelector('.pz-tab.active'); if (at && at.scrollIntoView) at.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      var top = wrap.getBoundingClientRect().top + scrollY - 110; if (scrollY > top) scrollTo({ top: top, behavior: 'smooth' }); }
    if (window.GBDobserve) GBDobserve(secs[i]);
  }
  function apply() {
    wrap.classList.toggle('mode-all', mode === 'all'); pager.hidden = mode === 'all';
    document.querySelectorAll('.pz-toc').forEach(function (t) { t.hidden = mode === 'tabs'; });
    if (cats && !cats.hidden) paintCats();
    wrap.querySelectorAll('[data-m]').forEach(function (b) { b.classList.toggle('active', b.dataset.m === mode); b.setAttribute('aria-pressed', b.dataset.m === mode ? 'true' : 'false'); });
    show(cur, false);
  }
  // keyboard: arrows move between tabs
  bar.addEventListener('keydown', function (e) {
    var k = { ArrowLeft: EN ? -1 : 1, ArrowRight: EN ? 1 : -1, Home: -99, End: 99 }[e.key]; if (k === undefined) return;
    e.preventDefault(); show(Math.max(0, Math.min(secs.length - 1, k === -99 ? 0 : k === 99 ? secs.length - 1 : cur + k)), false); bar.querySelector('.pz-tab.active').focus();
  });
  // the side "On this page" links and #hash open the matching tab
  function fromHash() { var id = location.hash.slice(1), i = secs.findIndex(function (s) { return s.id === id; }); return i; }
  document.querySelectorAll('.pz-toc a').forEach(function (a, k) { a.addEventListener('click', function (e) { if (mode !== 'tabs') return; e.preventDefault(); show(k, true); }); });
  window.addEventListener('hashchange', function () { var i = fromHash(); if (i >= 0) show(i, true); });
  var h = fromHash(); if (h >= 0) cur = h;
  if (cats && !cats.hidden && catOf[cur]) cat = catOf[cur];
  apply();
  window.addEventListener('beforeprint', function () { secs.forEach(function (s) { s.hidden = false; }); });
  window.addEventListener('afterprint', function () { apply(); });
})();

/* ---------- "On this page" list: each entry takes the colour of its section ---------- */
(function () {
  document.querySelectorAll('.pz-toc a[href^="#"]').forEach(function (a) {
    var sec = document.getElementById(decodeURIComponent(a.getAttribute('href').slice(1)));
    var c = sec && (sec.className.match(/\bc-[a-z]+\b/) || [])[0];
    var ic = sec && sec.querySelector('.pz-ico i, .pz-sec-h i');
    if (c) a.classList.add(c);
    if (ic && !a.querySelector('.ti')) { var t = document.createElement('span'); t.className = 'ti'; t.innerHTML = '<i class="' + ic.className + '"></i>'; a.appendChild(t); }
  });
})();

/* ---------- dashboard menu on small screens: bring the current page's tab into view ---------- */
(function () {
  var box = document.querySelector('.dash-nav .dn-links'), a = box && box.querySelector('a.active');
  if (!box || !a || box.scrollWidth <= box.clientWidth) return;
  var br = box.getBoundingClientRect(), ar = a.getBoundingClientRect();
  box.scrollLeft += (ar.left + ar.width / 2) - (br.left + br.width / 2);
})();
