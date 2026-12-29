/* مشاركة الرسوم وتضمينها — every chart card gets a share button (link, social, iframe code with a live preview);
   a page opened with ?embed=<chart id> shows only that card, with the department's attribution. */
(function () {
  'use strict';
  var EN = (document.documentElement.lang || 'ar').indexOf('en') === 0;
  function t(ar, en) { return EN ? en : ar; }
  var body = document.body;

  function esc(s) { return String(s).replace(/[<>&"]/g, function (c) { return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]; }); }
  function pageUrl(extra) {
    var u = new URL(location.href);
    u.searchParams.delete('embed'); u.searchParams.delete('h');
    Object.keys(extra || {}).forEach(function (k) { u.searchParams.set(k, extra[k]); });
    return u.toString();
  }
  function cardTitle(card) { var h = card.querySelector('h2, h3'); return h ? h.textContent.trim().replace(/\s+/g, ' ') : document.title; }
  function chartOf(card) { return card.querySelector('.chart[id], [id].chart, .cp-heat[id], .cp-rank[id]'); }

  /* ---------- embed mode ---------- */
  if (body.classList.contains('is-embed')) {
    var id = body.dataset.embed, el = id && document.getElementById(id);
    var card = el && (el.closest('.chart-card') || el.closest('.card-x') || el);
    var root = document.createElement('div');
    root.className = 'embed-root';
    if (card) {
      card.classList.add('embed-card');
      var h = new URL(location.href).searchParams.get('h');
      if (h) card.style.setProperty('--embed-h', Math.max(240, Math.min(1200, +h || 0)) + 'px');
      root.appendChild(card);
    } else {
      root.innerHTML = '<div class="embed-missing">' + t('تعذّر العثور على هذا الرسم.', 'This chart could not be found.') + '</div>';
    }
    var foot = document.createElement('div');
    foot.className = 'embed-foot';
    foot.innerHTML = '<span class="embed-brand"><img src="/static/img/coat-of-arms.png" alt="" width="22" height="22">' +
      '<b>' + t('المصدر: دائرة الموازنة العامة', 'Source: General Budget Department') + '</b><small>' + t('وزارة المالية — المملكة الأردنية الهاشمية', 'Ministry of Finance — Hashemite Kingdom of Jordan') + '</small></span>' +
      '<a href="' + esc(pageUrl()) + '" target="_blank" rel="noopener">' + t('عرض في الموقع', 'View on the site') + ' <i class="bi bi-box-arrow-up-right"></i></a>';
    root.appendChild(foot);
    body.insertBefore(root, body.firstChild);
    /* charts were drawn at their page size: let them fit the frame */
    setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 60);
    return;
  }

  /* ---------- share dialog ---------- */
  var modal, bsModal, cur = null;
  function build() {
    modal = document.createElement('div');
    modal.className = 'modal fade share-modal';
    modal.id = 'shareModal'; modal.tabIndex = -1;
    modal.setAttribute('aria-hidden', 'true'); modal.setAttribute('aria-labelledby', 'shareTitle');
    modal.innerHTML =
      '<div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable"><div class="modal-content">' +
      '<div class="modal-header"><div><h2 class="modal-title" id="shareTitle"><i class="bi bi-share c-teal"></i> ' + t('مشاركة الرسم وتضمينه', 'Share and embed this chart') + '</h2>' +
      '<p class="share-for" id="shareFor"></p></div><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="' + t('إغلاق', 'Close') + '"></button></div>' +
      '<div class="modal-body">' +
      '<div class="share-tabs seg" role="tablist" data-testid="share-tabs">' +
      '<button type="button" class="active" data-pane="link" role="tab"><i class="bi bi-link-45deg"></i> ' + t('رابط', 'Link') + '</button>' +
      '<button type="button" data-pane="embed" role="tab"><i class="bi bi-code-slash"></i> ' + t('تضمين في موقع', 'Embed in a site') + '</button></div>' +
      '<div class="share-pane" data-pane="link">' +
      '<label class="share-l" for="shareLink">' + t('رابط مباشر إلى هذا الرسم', 'Direct link to this chart') + '</label>' +
      '<div class="share-copy"><input id="shareLink" class="form-control" readonly dir="ltr" data-testid="share-link"><button type="button" class="btn btn-primary" data-copy="shareLink"><i class="bi bi-clipboard"></i> ' + t('نسخ', 'Copy') + '</button></div>' +
      '<div class="share-social" id="shareSocial"></div></div>' +
      '<div class="share-pane" data-pane="embed" hidden>' +
      '<div class="share-opts"><label>' + t('العرض', 'Width') + '<select class="form-select form-select-sm" id="shareW"><option value="100%">' + t('كامل عرض الصفحة', 'Full width') + '</option><option value="800">' + t('800 بكسل', '800 px') + '</option><option value="600">' + t('600 بكسل', '600 px') + '</option></select></label>' +
      '<label>' + t('الارتفاع', 'Height') + '<select class="form-select form-select-sm" id="shareH"><option value="480">' + t('480 بكسل', '480 px') + '</option><option value="400">' + t('400 بكسل', '400 px') + '</option><option value="600">' + t('600 بكسل', '600 px') + '</option></select></label></div>' +
      '<label class="share-l" for="shareCode">' + t('انسخ هذا الرمز وألصقه في صفحة موقعك', 'Copy this code into a page of your site') + '</label>' +
      '<div class="share-copy"><textarea id="shareCode" class="form-control" rows="3" readonly dir="ltr" data-testid="share-code"></textarea><button type="button" class="btn btn-primary" data-copy="shareCode"><i class="bi bi-clipboard"></i> ' + t('نسخ', 'Copy') + '</button></div>' +
      '<p class="share-hint"><i class="bi bi-shield-check"></i> ' + t('يعرض الإطار الرسم نفسه بأرقام الموقع الرسمية ويتحدّث تلقائياً، مع نسبته إلى دائرة الموازنة العامة.', 'The frame shows this same chart with the site\'s official figures, updates by itself, and credits the General Budget Department.') + '</p>' +
      '<div class="share-prev-h">' + t('معاينة', 'Preview') + '</div><div class="share-prev" id="sharePrev" data-testid="share-preview"></div></div>' +
      '</div></div></div>';
    body.appendChild(modal);
    bsModal = new bootstrap.Modal(modal);
    modal.querySelector('.share-tabs').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      modal.querySelectorAll('.share-tabs button').forEach(function (x) { x.classList.toggle('active', x === b); });
      modal.querySelectorAll('.share-pane').forEach(function (p) { p.hidden = p.dataset.pane !== b.dataset.pane; });
      if (b.dataset.pane === 'embed') preview();
    });
    modal.addEventListener('click', function (e) {
      var b = e.target.closest('[data-copy]'); if (!b) return;
      var f = document.getElementById(b.dataset.copy); f.select();
      var done = function () { var o = b.innerHTML; b.innerHTML = '<i class="bi bi-check2"></i> ' + t('تم النسخ', 'Copied'); setTimeout(function () { b.innerHTML = o; }, 1600); };
      if (navigator.clipboard) navigator.clipboard.writeText(f.value).then(done, function () { document.execCommand('copy'); done(); });
      else { document.execCommand('copy'); done(); }
    });
    ['shareW', 'shareH'].forEach(function (k) { document.getElementById(k).addEventListener('change', function () { code(); preview(); }); });
    modal.addEventListener('hidden.bs.modal', function () { document.getElementById('sharePrev').innerHTML = ''; });
  }
  function embedUrl() { return pageUrl({ embed: cur.id, h: document.getElementById('shareH').value }) + location.hash; }
  function code() {
    var w = document.getElementById('shareW').value, h = document.getElementById('shareH').value;
    document.getElementById('shareCode').value = '<iframe src="' + embedUrl() + '" width="' + w + '" height="' + h + '" style="border:0;max-width:100%" loading="lazy" title="' +
      esc(cur.title) + ' — ' + t('دائرة الموازنة العامة', 'General Budget Department') + '"></iframe>';
  }
  function preview() {
    var h = document.getElementById('shareH').value;
    document.getElementById('sharePrev').innerHTML = '<iframe src="' + esc(embedUrl()) + '" height="' + h + '" title="' + esc(cur.title) + '"></iframe>';
  }
  function open(card) {
    if (!modal) build();
    var el = chartOf(card);
    cur = { id: el.id, title: cardTitle(card) };
    document.getElementById('shareFor').textContent = cur.title;
    /* page state that lives in the hash (builder, comparison) is kept; otherwise the link points at the chart */
    var link = pageUrl().replace(/#.*$/, '') + (location.hash.length > 1 ? location.hash : '#' + cur.id);
    document.getElementById('shareLink').value = link;
    var txt = encodeURIComponent(cur.title + ' — ' + t('دائرة الموازنة العامة', 'General Budget Department')), u = encodeURIComponent(link);
    document.getElementById('shareSocial').innerHTML = [
      ['x', 'bi-twitter-x', 'X', 'https://twitter.com/intent/tweet?text=' + txt + '&url=' + u],
      ['facebook', 'bi-facebook', 'Facebook', 'https://www.facebook.com/sharer/sharer.php?u=' + u],
      ['linkedin', 'bi-linkedin', 'LinkedIn', 'https://www.linkedin.com/sharing/share-offsite/?url=' + u],
      ['whatsapp', 'bi-whatsapp', 'WhatsApp', 'https://wa.me/?text=' + txt + '%20' + u],
      ['mail', 'bi-envelope', t('البريد', 'Email'), 'mailto:?subject=' + txt + '&body=' + u]
    ].map(function (s) { return '<a class="share-s s-' + s[0] + '" href="' + s[3] + '" target="_blank" rel="noopener"><i class="bi ' + s[1] + '"></i><span>' + s[2] + '</span></a>'; }).join('');
    modal.querySelectorAll('.share-tabs button').forEach(function (x, i) { x.classList.toggle('active', i === 0); });
    modal.querySelectorAll('.share-pane').forEach(function (p) { p.hidden = p.dataset.pane !== 'link'; });
    code();
    bsModal.show();
  }

  /* add a share button to every chart card that has a chart with an id */
  function decorate() {
    document.querySelectorAll('.chart-card').forEach(function (card) {
      if (card.dataset.share) return;
      var el = chartOf(card); if (!el) return;
      card.dataset.share = '1';
      var head = card.querySelector('.ch-head'); if (!head) return;
      var tools = head.querySelector('.ch-tools');
      if (!tools) { tools = document.createElement('div'); tools.className = 'ch-tools'; head.appendChild(tools); }
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'tool-btn tool-share'; b.title = t('مشاركة وتضمين', 'Share and embed');
      b.setAttribute('aria-label', b.title); b.setAttribute('data-testid', 'share-btn');
      b.innerHTML = '<i class="bi bi-share"></i>';
      b.addEventListener('click', function () { open(card); });
      tools.appendChild(b);
    });
  }
  decorate();
  /* cards drawn later by scripts */
  new MutationObserver(function () { clearTimeout(decorate._t); decorate._t = setTimeout(decorate, 150); }).observe(document.querySelector('main') || body, { childList: true, subtree: true });

  /* a shared link with #chart-id scrolls to that chart and marks it briefly */
  if (location.hash.length > 1 && /^#[A-Za-z][\w-]*$/.test(location.hash)) {
    var target = document.getElementById(location.hash.slice(1));
    var tc = target && target.closest('.chart-card');
    if (tc) setTimeout(function () { tc.scrollIntoView({ behavior: 'smooth', block: 'center' }); tc.classList.add('share-hit'); setTimeout(function () { tc.classList.remove('share-hit'); }, 2400); }, 700);
  }
})();
