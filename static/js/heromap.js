/* Home hero: governorates map — own colour per governorate, labels with callouts for the small northern ones,
   draw-in entrance and a spotlight that cycles through the governorates by allocation. */
(function () {
  var fig = document.getElementById('heroMap'), dataEl = document.getElementById('govMapData');
  if (!fig || !dataEl || !window.fetch) return;
  var rows = JSON.parse(dataEl.textContent || '[]'); if (!rows.length) return;
  var EN = document.documentElement.lang.indexOf('en') === 0, RTL = document.documentElement.dir === 'rtl';
  var money = (window.GBDfmt && GBDfmt.money) || function (v) { return String(v); };
  var COLORS = { amman: '#14958f', irbid: '#3d7ec9', zarqa: '#c9a13b', balqa: '#3f9a63', mafraq: '#8a5fb0', jerash: '#d9734a',
    ajloun: '#4fb3d9', madaba: '#c9658f', karak: '#c44d4d', tafilah: '#9aa63a', maan: '#6f86b8', aqaba: '#d8b36a' };
  var byGeo = {}, total = 0, max = 0;
  rows.forEach(function (r, i) { r.rank = i + 1; r.color = COLORS[r.key] || '#14958f'; byGeo[r.geo] = r; total += r.value; max = Math.max(max, r.value); });
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var NS = 'http://www.w3.org/2000/svg';

  fetch(fig.dataset.geo).then(function (r) { return r.json(); }).then(draw).catch(function () { });

  function draw(geo) {
    // equirectangular projection corrected for latitude (Jordan ≈ 31.3°N)
    var k = Math.cos(31.3 * Math.PI / 180), minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    var feats = geo.features.map(function (f) {
      var ring = f.geometry.type === 'Polygon' ? f.geometry.coordinates[0] : f.geometry.coordinates[0][0];
      var pts = ring.map(function (c) { var x = c[0] * k, y = -c[1]; minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); return [x, y]; });
      return { name: f.properties.shapeName, pts: pts };
    });
    var W = 300, s = W / (maxX - minX), H = (maxY - minY) * s, LEFT = 128, PAD = 12;
    var VW = LEFT + W + PAD, VH = H + PAD * 2;
    feats.forEach(function (f) {
      f.pts = f.pts.map(function (p) { return [LEFT + (p[0] - minX) * s, PAD + (p[1] - minY) * s]; });
      var a = 0, cx = 0, cy = 0;
      for (var i = 0, n = f.pts.length; i < n; i++) {
        var p = f.pts[i], q = f.pts[(i + 1) % n], c = p[0] * q[1] - q[0] * p[1];
        a += c; cx += (p[0] + q[0]) * c; cy += (p[1] + q[1]) * c;
      }
      a /= 2; f.area = Math.abs(a); f.cx = cx / (6 * a); f.cy = cy / (6 * a);
      f.d = 'M' + f.pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join('L') + 'Z';
      f.row = byGeo[f.name];
    });
    var big = W * H;

    var stage = fig.querySelector('.gm-stage');
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + VW.toFixed(0) + ' ' + VH.toFixed(0));
    svg.setAttribute('aria-hidden', 'true');
    var gLines = document.createElementNS(NS, 'g'), gShapes = document.createElementNS(NS, 'g'), gFx = document.createElementNS(NS, 'g');
    svg.appendChild(gShapes); svg.appendChild(gLines); svg.appendChild(gFx);
    stage.appendChild(svg);

    // biggest first so small shapes sit on top
    feats.sort(function (a, b) { return b.area - a.area; }).forEach(function (f, i) {
      var p = document.createElementNS(NS, 'path');
      p.setAttribute('d', f.d); p.setAttribute('pathLength', '1'); p.setAttribute('class', 'gm-p');
      p.style.setProperty('--c', f.row ? f.row.color : '#5b6b8c'); p.style.setProperty('--i', i);
      p.dataset.geo = f.name; f.el = p; gShapes.appendChild(p);
    });

    // labels: interior pill for the large governorates, a callout column on the west for the small ones
    var small = feats.filter(function (f) { return f.area / big < 0.03; }).sort(function (a, b) { return a.cy - b.cy; });
    var inner = feats.filter(function (f) { return small.indexOf(f) < 0; });
    var gap = 26, mean = small.reduce(function (t, f) { return t + f.cy; }, 0) / (small.length || 1);
    var y0 = Math.max(PAD + 10, mean - (small.length - 1) * gap / 2);
    small.forEach(function (f, i) {
      f.lx = LEFT - 14; f.ly = y0 + i * gap;
      var l = document.createElementNS(NS, 'polyline');
      l.setAttribute('points', [f.cx, f.cy, LEFT - 2, f.ly, f.lx + 3, f.ly].map(function (v) { return v.toFixed(1); }).join(' ').replace(/(\S+) (\S+)/g, '$1,$2'));
      l.setAttribute('class', 'gm-line'); l.style.setProperty('--c', f.row ? f.row.color : '#fff'); l.style.setProperty('--i', i);
      gLines.appendChild(l); f.line = l;
      var dot = document.createElementNS(NS, 'circle'); dot.setAttribute('cx', f.cx.toFixed(1)); dot.setAttribute('cy', f.cy.toFixed(1)); dot.setAttribute('r', '2.4');
      dot.setAttribute('class', 'gm-dot'); gLines.appendChild(dot);
    });
    // the capital: star marker with a pulsing ring
    var amman = feats.filter(function (f) { return f.name === 'Amman'; })[0];
    if (amman) {
      var ring = document.createElementNS(NS, 'circle'); ring.setAttribute('class', 'gm-ring');
      ring.setAttribute('cx', amman.cx.toFixed(1)); ring.setAttribute('cy', amman.cy.toFixed(1)); ring.setAttribute('r', '5'); gFx.appendChild(ring);
    }
    var halo = document.createElementNS(NS, 'circle'); halo.setAttribute('class', 'gm-halo'); halo.setAttribute('r', '7'); gFx.appendChild(halo);

    function pct(x, y) { return 'left:' + (x / VW * 100).toFixed(2) + '%;top:' + (y / VH * 100).toFixed(2) + '%'; }
    var labels = document.createElement('div'); labels.className = 'gm-labels'; stage.appendChild(labels);
    feats.forEach(function (f, i) {
      if (!f.row) return;
      var el = document.createElement('a'); el.href = fig.dataset.href; el.dataset.geo = f.name;
      el.style.cssText = small.indexOf(f) >= 0 ? pct(f.lx, f.ly) : pct(f.cx, f.cy);
      el.className = 'gm-lab ' + (small.indexOf(f) >= 0 ? 'out' : 'in');
      el.style.setProperty('--c', f.row.color); el.style.setProperty('--i', i);
      el.innerHTML = '<i></i><span class="n">' + f.row.name + '</span>' + (small.indexOf(f) < 0 ? '<span class="v">' + money(f.row.value) + '</span>' : '');
      labels.appendChild(el); f.lab = el;
    });

    // spotlight card
    var spot = fig.querySelector('.gm-spot');
    var order = feats.filter(function (f) { return f.row; }).sort(function (a, b) { return a.row.rank - b.row.rank; });
    var cur = -1, timer = null, hoverT = null, visible = true;
    function show(f) {
      feats.forEach(function (g) { var on = g === f; g.el.classList.toggle('on', on); g.el.classList.toggle('dim', !on);
        if (g.lab) { g.lab.classList.toggle('on', on); g.lab.classList.toggle('dim', !on); } if (g.line) g.line.classList.toggle('on', on); });
      gShapes.appendChild(f.el);
      halo.setAttribute('cx', f.cx.toFixed(1)); halo.setAttribute('cy', f.cy.toFixed(1)); halo.style.setProperty('--c', f.row.color);
      halo.classList.remove('go'); void halo.getBBox(); halo.classList.add('go');
      var r = f.row, share = r.value / total * 100;
      spot.style.setProperty('--c', r.color);
      spot.innerHTML = '<span class="rk">#' + r.rank + '</span><div class="bd"><b>' + r.name + '</b><span class="am">' + money(r.value) + (EN ? ' JOD' : ' دينار') + '</span>' +
        '<span class="bar"><i style="width:' + (r.value / max * 100).toFixed(1) + '%"></i></span><small>' + share.toFixed(1) + '% ' +
        (EN ? 'of governorate capital allocations ' : 'من المخصصات الرأسمالية للمحافظات ') + fig.dataset.year + '</small></div>';
      spot.classList.remove('swap'); void spot.offsetWidth; spot.classList.add('swap', 'shown');
    }
    function clearSpot() { feats.forEach(function (g) { g.el.classList.remove('on', 'dim'); if (g.lab) g.lab.classList.remove('on', 'dim'); if (g.line) g.line.classList.remove('on'); }); }
    function next() { cur = (cur + 1) % order.length; show(order[cur]); }
    function play() { stop(); if (reduce || !visible || document.hidden) return; timer = setInterval(next, 2800); }
    function stop() { if (timer) { clearInterval(timer); timer = null; } }

    function hover(name) {
      var f = feats.filter(function (g) { return g.name === name && g.row; })[0]; if (!f) return;
      stop(); clearTimeout(hoverT); cur = order.indexOf(f); show(f);
    }
    function leave() { clearTimeout(hoverT); hoverT = setTimeout(play, 1600); }
    stage.addEventListener('mouseover', function (e) { var t = e.target.closest('[data-geo]'); if (t) hover(t.dataset.geo); });
    stage.addEventListener('mouseleave', leave);
    svg.addEventListener('click', function (e) { if (e.target.closest('[data-geo]')) location.href = fig.dataset.href; });
    document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else play(); });
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { visible = es[0].isIntersecting; if (visible) play(); else stop(); }).observe(fig);

    fig.classList.add('ready');
    // let the draw-in finish, then start the spotlight with the largest allocation
    setTimeout(function () { next(); play(); }, reduce ? 0 : 2300);
    window.addEventListener('beforeprint', function () { stop(); clearSpot(); });
  }
})();
