/* GBX — shared data layer for the interactive dashboard and the report builder.
   One request (/api/explorer) returns every year of every classification; all filtering,
   aggregation and exporting then happens here, from the same consistent numbers. */
(function () {
  'use strict';
  var EN = (document.documentElement.lang || 'ar').indexOf('en') === 0;
  function t(ar, en) { return EN ? en : ar; }
  var PAL = ['#0f7c7a', '#c9a13b', '#3d7ec9', '#c44d4d', '#3f9a63', '#8a5fb0', '#d9734a', '#4fb3d9', '#c9658f', '#6f86b8', '#9aa63a', '#b8913f', '#2f6f9f', '#a45a8a', '#5b8f3a', '#d45f5f'];
  var cube = null, ready = null;

  function num(o) { var m = {}; for (var y in o) { var v = o[y]; m[+y] = Array.isArray(v) ? v[0] : v; } return m; }
  function types(o) { var m = {}; for (var y in o) { var v = o[y]; if (Array.isArray(v)) m[+y] = v[1]; } return m; }

  function load() {
    if (ready) return ready;
    ready = fetch('/api/explorer?lang=' + (EN ? 'en' : 'ar')).then(function (r) { return r.json(); }).then(function (d) {
      var years = d.years.map(Number).sort(function (a, b) { return a - b; });
      var ytype = types(d.summary.total_exp);
      var sectors = {}, order = 0;
      Object.keys(d.sectors).forEach(function (k) { var s = d.sectors[k]; sectors[k] = { key: k, name: s.name, color: s.color, icon: s.icon, order: order++ }; });
      var chapters = d.chapters.map(function (c) { return { key: c.key, name: c.name, sector: c.sector, s: num(c.t), cur: num(c.cur), cap: num(c.cap), color: (sectors[c.sector] || {}).color || '#8a94a6' }; });
      /* sectors = sum of their chapters, per year (current / capital too) */
      var secItems = Object.keys(sectors).map(function (k) {
        var s = {}, cur = {}, cap = {}, kids = chapters.filter(function (c) { return c.sector === k; });
        kids.forEach(function (c) {
          for (var y in c.s) s[y] = (s[y] || 0) + c.s[y];
          for (var y2 in c.cur) cur[y2] = (cur[y2] || 0) + c.cur[y2];
          for (var y3 in c.cap) cap[y3] = (cap[y3] || 0) + c.cap[y3];
        });
        return { key: k, name: sectors[k].name, color: sectors[k].color, icon: sectors[k].icon, s: s, cur: cur, cap: cap, n: kids.length };
      }).filter(function (s) { return Object.keys(s.s).length; });
      function flat(list, colorFrom) { return list.map(function (r, i) { return { key: r.key, name: r.name, group: r.parent_name || '', s: num(r.s), color: PAL[(colorFrom + i) % PAL.length] }; }); }
      var functional = {}, fyears = Object.keys(d.functional).map(Number).sort(function (a, b) { return a - b; });
      fyears.forEach(function (y) { functional[y] = d.functional[y]; });
      var funcItems = {};
      fyears.forEach(function (y) { functional[y].forEach(function (sec, i) {
        var f = funcItems[sec.key] = funcItems[sec.key] || { key: sec.key, name: sec.name, icon: sec.icon, s: {}, cur: {}, cap: {}, color: PAL[Object.keys(funcItems).length % PAL.length] };
        f.s[y] = sec.total; f.cur[y] = sec.current; f.cap[y] = sec.capital; }); });
      var summary = {};
      Object.keys(d.summary).forEach(function (k) { summary[k] = { key: k, name: d.summary_names[k], s: num(d.summary[k]), types: types(d.summary[k]) }; });
      cube = {
        years: years, ytype: ytype, typeNames: d.types, sectors: sectors, chapters: chapters, sectorItems: secItems,
        revenue: flat(d.revenue, 0), econCurrent: flat(d.econ_current, 2), econCapital: flat(d.econ_capital, 5),
        functional: functional, fyears: fyears, funcItems: Object.keys(funcItems).map(function (k) { return funcItems[k]; }),
        governorates: d.governorates.map(function (g, i) { return { key: g.key, name: g.name, geo: g.geo, s: num(g.s), color: GOV[g.key] || PAL[i % PAL.length] }; }),
        summary: summary
      };
      cube.latestActual = years.filter(function (y) { return ytype[y] === 'actual'; }).pop() || years[0];
      return cube;
    });
    return ready;
  }
  var GOV = { amman: '#14958f', irbid: '#3d7ec9', zarqa: '#c9a13b', balqa: '#3f9a63', mafraq: '#8a5fb0', jerash: '#d9734a', ajloun: '#4fb3d9', madaba: '#c9658f', karak: '#c44d4d', tafilah: '#9aa63a', maan: '#6f86b8', aqaba: '#b8913f' };

  /* ---------- datasets the builder can pick from ---------- */
  var SUM_GROUPS = {
    rev: ['total_revenue', 'domestic_revenue', 'tax_revenue', 'nontax_revenue', 'grants'],
    exp: ['total_exp', 'current_exp', 'capital_exp', 'interest', 'pensions', 'civil', 'military', 'security', 'subsidies', 'cash_aid', 'other_exp'],
    bal: ['deficit_after', 'deficit_before'], pct: ['deficit_after_gdp', 'deficit_before_gdp']
  };
  function datasets(c) {
    function sum(keys, from) { return keys.filter(function (k) { return c.summary[k]; }).map(function (k, i) { var s = c.summary[k]; return { key: k, name: s.name, s: s.s, color: PAL[(from + i) % PAL.length] }; }); }
    return [
      { id: 'summary', icon: 'bi-speedometer2', color: 'teal', label: t('المؤشرات الرئيسية للموازنة', 'Main budget indicators'), hint: t('الإيرادات والنفقات والعجز', 'Revenue, spending and deficit'), items: sum(SUM_GROUPS.rev, 0).concat(sum(SUM_GROUPS.exp, 5)).concat(sum(SUM_GROUPS.bal, 3)) },
      { id: 'ratios', icon: 'bi-percent', color: 'red', label: t('العجز كنسبة من الناتج', 'Deficit as % of GDP'), hint: t('نسب مئوية', 'Percentages'), percent: true, items: sum(SUM_GROUPS.pct, 3) },
      { id: 'sectors', icon: 'bi-diagram-3', color: 'blue', label: t('النفقات حسب القطاع', 'Spending by sector'), hint: t('مجموع فصول كل قطاع', 'Sum of each sector\'s chapters'), items: c.sectorItems, hier: true },
      { id: 'chapters', icon: 'bi-bank', color: 'navy', label: t('النفقات حسب الوزارة والدائرة', 'Spending by ministry & department'), hint: t('الفصول في قانون الموازنة', 'Chapters of the budget law'), items: c.chapters, grouped: true },
      { id: 'revenue', icon: 'bi-cash-coin', color: 'green', label: t('الإيرادات حسب البند', 'Revenue by item'), hint: t('الضرائب وغير الضريبية والمنح', 'Taxes, non-tax and grants'), items: c.revenue },
      { id: 'econCurrent', icon: 'bi-wallet2', color: 'gold', label: t('النفقات الجارية حسب البند الاقتصادي', 'Current spending by economic item'), hint: t('رواتب، فوائد، دعم…', 'Salaries, interest, subsidies…'), items: c.econCurrent },
      { id: 'econCapital', icon: 'bi-building-gear', color: 'orange', label: t('النفقات الرأسمالية حسب البند', 'Capital spending by item'), hint: t('أشغال، مباني، صيانة…', 'Works, buildings, maintenance…'), items: c.econCapital },
      { id: 'functional', icon: 'bi-grid-3x3-gap', color: 'purple', label: t('النفقات حسب الوظيفة', 'Spending by function'), hint: t('التعليم، الصحة، الدفاع…', 'Education, health, defence…'), items: c.funcItems },
      { id: 'governorates', icon: 'bi-geo-alt', color: 'red', label: t('المحافظات', 'Governorates'), hint: t('مخصصات المحافظات', 'Governorate allocations'), items: c.governorates }
    ];
  }

  /* ---------- maths ---------- */
  function val(it, y) { var v = it.s[y]; return v === undefined ? null : v; }
  function growth(it, y) { var a = val(it, y - 1), b = val(it, y); return (a && b !== null) ? (b - a) / Math.abs(a) * 100 : null; }
  function cagr(it, y0, y1) { var a = val(it, y0), b = val(it, y1); return (a > 0 && b > 0 && y1 > y0) ? (Math.pow(b / a, 1 / (y1 - y0)) - 1) * 100 : null; }
  function stats(vals) {
    var v = vals.filter(function (x) { return x !== null && x !== undefined && !isNaN(x); });
    if (!v.length) return null;
    var s = v.reduce(function (a, b) { return a + b; }, 0), mean = s / v.length;
    var sd = Math.sqrt(v.reduce(function (a, b) { return a + (b - mean) * (b - mean); }, 0) / v.length);
    return { n: v.length, sum: s, mean: mean, min: Math.min.apply(null, v), max: Math.max.apply(null, v), sd: sd };
  }

  /* ---------- exports ---------- */
  function download(blob, name) { var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
  function csv(header, rows, name) {
    var all = [header].concat(rows);
    var txt = '﻿' + all.map(function (r) { return r.map(function (c) { var num = typeof c === 'number'; c = c === null || c === undefined ? '' : String(c); if (!num && /^[=+\-@\t\r]/.test(c) && !/^-?\d[\d,.]*$/.test(c)) c = "'" + c; return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(','); }).join('\r\n');
    download(new Blob([txt], { type: 'text/csv;charset=utf-8' }), (name || 'gbd-data') + '.csv');
  }
  function xmlEsc(s) { return String(s).replace(/[<>&"]/g, function (c) { return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]; }); }
  /* Excel workbook (SpreadsheetML) with one sheet per table: opens directly in Excel, keeps Arabic and numbers */
  function xls(sheets, name) {
    var rtl = !EN, out = ['<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?>',
      '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">',
      '<Styles><Style ss:ID="h"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#14213D" ss:Pattern="Solid"/></Style><Style ss:ID="n"><NumberFormat ss:Format="#,##0"/></Style><Style ss:ID="d"><NumberFormat ss:Format="0.0"/></Style><Style ss:ID="t"><Font ss:Bold="1" ss:Size="13"/></Style></Styles>'];
    var used = {};
    sheets.forEach(function (sh) {
      var nm = String(sh.name || 'Sheet').replace(/[\\\/\?\*\[\]:]/g, ' ').slice(0, 28), base = nm, i = 2;
      while (used[nm]) nm = base.slice(0, 25) + ' ' + (i++); used[nm] = 1;
      out.push('<Worksheet ss:Name="' + xmlEsc(nm) + '"><Table>');
      if (sh.title) out.push('<Row><Cell ss:StyleID="t"><Data ss:Type="String">' + xmlEsc(sh.title) + '</Data></Cell></Row><Row></Row>');
      out.push('<Row>' + sh.header.map(function (h) { return '<Cell ss:StyleID="h"><Data ss:Type="String">' + xmlEsc(h) + '</Data></Cell>'; }).join('') + '</Row>');
      sh.rows.forEach(function (r) {
        out.push('<Row>' + r.map(function (c) {
          if (c === null || c === undefined || c === '') return '<Cell/>';
          if (typeof c === 'number' && isFinite(c)) return '<Cell ss:StyleID="' + (Math.abs(c) < 1000 && c % 1 ? 'd' : 'n') + '"><Data ss:Type="Number">' + c + '</Data></Cell>';
          return '<Cell><Data ss:Type="String">' + xmlEsc(c) + '</Data></Cell>';
        }).join('') + '</Row>');
      });
      if (sh.note) out.push('<Row></Row><Row><Cell><Data ss:Type="String">' + xmlEsc(sh.note) + '</Data></Cell></Row>');
      out.push('</Table><WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel">' + (rtl ? '<DisplayRightToLeft/>' : '') + '<FreezePanes/><SplitHorizontal>' + (sh.title ? 3 : 1) + '</SplitHorizontal><TopRowBottomPane>' + (sh.title ? 3 : 1) + '</TopRowBottomPane></WorksheetOptions></Worksheet>');
    });
    out.push('</Workbook>');
    download(new Blob([out.join('')], { type: 'application/vnd.ms-excel' }), (name || 'gbd-report') + '.xls');
  }
  function png(el, name) {
    if (typeof el === 'string') el = document.querySelector(el);
    var inst = el && window.echarts && echarts.getInstanceByDom(el); if (!inst) return;
    var a = document.createElement('a');
    a.href = inst.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: getComputedStyle(document.documentElement).getPropertyValue('--surface').trim() || '#fff' });
    a.download = (name || 'gbd-chart') + '.png'; a.click();
  }
  function json(obj, name) { download(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }), (name || 'gbd-data') + '.json'); }

  window.GBX = { load: load, datasets: datasets, val: val, growth: growth, cagr: cagr, stats: stats, csv: csv, xls: xls, png: png, json: json, PAL: PAL, EN: EN, t: t };
})();
