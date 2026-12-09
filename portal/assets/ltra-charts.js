'use strict';
/**
 * LTRA Pure-SVG Interactive Chart Engine
 * Zero third-party dependencies, strict CSP compliant, responsive vector SVG,
 * cursor-tracked floating tooltips, and one-click SVG download.
 */
window.LTRACharts = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const PALETTE = ['#144a43', '#b34a28', '#2563eb', '#b45309', '#6d28d9', '#0f766e', '#be185d', '#475569'];

  function svgEl(tag, attrs = {}, text) {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== undefined && v !== null) el.setAttribute(k, String(v));
    }
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function makeSvg(w, h) {
    return svgEl('svg', {
      viewBox: `0 0 ${w} ${h}`,
      width: w,
      height: h,
      role: 'img',
      style: 'font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;'
    });
  }

  function tooltipNode() {
    return document.getElementById('chart-tooltip');
  }

  function bindTip(el, htmlFn) {
    el.style.cursor = 'pointer';
    el.addEventListener('mouseenter', e => {
      const tip = tooltipNode();
      if (!tip) return;
      tip.innerHTML = htmlFn();
      tip.hidden = false;
      moveTip(e);
    });
    el.addEventListener('mousemove', moveTip);
    el.addEventListener('mouseleave', () => {
      const tip = tooltipNode();
      if (tip) tip.hidden = true;
    });
  }

  function moveTip(e) {
    const tip = tooltipNode();
    if (!tip || tip.hidden) return;
    const pad = 14;
    const rect = tip.getBoundingClientRect();
    let x = e.clientX + pad;
    let y = e.clientY + pad;
    if (x + rect.width > window.innerWidth - 10) x = e.clientX - rect.width - pad;
    if (y + rect.height > window.innerHeight - 10) y = e.clientY - rect.height - pad;
    tip.style.left = Math.max(8, x) + 'px';
    tip.style.top = Math.max(8, y) + 'px';
  }

  function escHtml(s) {
    return String(s ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  }

  function downloadSvg(svg, filename) {
    if (!svg) return;
    const clone = svg.cloneNode(true);
    clone.setAttribute('xmlns', NS);
    const bg = svgEl('rect', { x: 0, y: 0, width: clone.getAttribute('width'), height: clone.getAttribute('height'), fill: '#ffffff' });
    clone.insertBefore(bg, clone.firstChild);
    const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(clone);
    const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }

  function niceTicks(minV, maxV, count = 5) {
    if (!Number.isFinite(minV) || !Number.isFinite(maxV)) return [0, 1];
    if (maxV <= minV) return [minV, minV + 1];
    const span = maxV - minV;
    const rough = span / Math.max(1, count - 1);
    const pow10 = 10 ** Math.floor(Math.log10(rough));
    const norm = rough / pow10;
    const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * pow10;
    const start = Math.floor(minV / step) * step;
    const end = Math.ceil(maxV / step) * step;
    const ticks = [];
    for (let v = start; v <= end + step * 0.001; v += step) ticks.push(Number(v.toFixed(6)));
    return ticks;
  }

  function trunc(s, n) {
    const str = String(s ?? '');
    return str.length > n ? str.slice(0, n - 1) + '…' : str;
  }

  function labelPx(s, fontSize = 11) {
    let w = 0;
    for (const ch of String(s ?? '')) {
      w += ch.charCodeAt(0) > 255 ? fontSize * 1.05 : fontSize * 0.58;
    }
    return w;
  }

  function fmtPWithPrefix(p) {
    const s = window.LTRAStats.fmtP(p);
    return s.startsWith('<') ? `p ${s}` : `p = ${s}`;
  }

  // 1. Horizontal Stacked / Simple Bar Chart
  function horizontalStackedBar({ rows, series, width = 620, leftPad = 195, rightPad = 78, rowH = 26, maxVal, valueFmt, onClick }) {
    const topPad = series.length > 1 ? 30 : 12;
    const botPad = 24;
    const h = topPad + rows.length * rowH + botPad;
    const svg = makeSvg(width, h);
    const plotW = Math.max(120, width - leftPad - rightPad);
    const maxTotal = maxVal || Math.max(1, ...rows.map(r => series.reduce((s, k) => s + (r[k.key] || 0), 0)));

    // Legend (CJK-aware spacing)
    if (series.length > 1) {
      let lx = leftPad;
      for (const s of series) {
        svg.append(svgEl('rect', { x: lx, y: 7, width: 11, height: 11, rx: 2, fill: s.color }));
        svg.append(svgEl('text', { x: lx + 16, y: 16, fill: '#324a47', 'font-size': 11, 'font-weight': 600 }, s.label));
        lx += Math.max(84, labelPx(s.label, 11) + 32);
      }
    }

    // Vertical gridlines
    const ticks = niceTicks(0, maxTotal, 4);
    for (const tk of ticks) {
      if (tk > maxTotal * 1.05) continue;
      const x = leftPad + (tk / maxTotal) * plotW;
      svg.append(svgEl('line', { x1: x, y1: topPad - 2, x2: x, y2: h - botPad, stroke: '#e5ece8', 'stroke-width': 1 }));
      svg.append(svgEl('text', { x, y: h - 7, 'text-anchor': 'middle', fill: '#5b726e', 'font-size': 10.5 }, valueFmt ? valueFmt(tk) : tk));
    }

    rows.forEach((row, i) => {
      const y = topPad + i * rowH;
      const barY = y + 4;
      const barH = rowH - 8;
      svg.append(svgEl('text', {
        x: leftPad - 9, y: barY + barH * 0.72, 'text-anchor': 'end', fill: '#1e3532', 'font-size': 11.2, 'font-weight': 500
      }, trunc(row.label, 25)));

      let curX = leftPad;
      const total = series.reduce((s, k) => s + (row[k.key] || 0), 0);
      for (const s of series) {
        const val = row[s.key] || 0;
        if (val <= 0) continue;
        const bw = (val / maxTotal) * plotW;
        const rect = svgEl('rect', { x: curX, y: barY, width: Math.max(1.5, bw), height: barH, rx: 2, fill: s.color });
        bindTip(rect, () => {
          const lines = series.map(k => `${escHtml(k.label)}: ${row[k.key] || 0}`).join('<br>');
          return `<strong>${escHtml(row.label)}</strong>${row.note ? escHtml(row.note) + '<br>' : ''}${lines}`;
        });
        if (onClick) rect.addEventListener('click', () => onClick(row));
        svg.append(rect);
        curX += bw;
      }

      const endText = row.endLabel || (valueFmt ? valueFmt(total) : String(total));
      svg.append(svgEl('text', {
        x: curX + 6, y: barY + barH * 0.72, fill: '#144a43', 'font-size': 11, 'font-weight': 700
      }, endText));
    });

    return svg;
  }

  // 2. Temporal Stacked Bar Chart (2002-2026)
  function temporalStackedBar({ years, series, width = 620, height = 270, markerYear = 2021, markerLabel = '' }) {
    const svg = makeSvg(width, height);
    const pad = { l: 42, r: 18, t: 34, b: 36 };
    const pw = width - pad.l - pad.r;
    const ph = height - pad.t - pad.b;
    const maxY = Math.max(5, ...years.map(d => series.reduce((s, k) => s + (d[k.key] || 0), 0)));
    const yTicks = niceTicks(0, maxY, 5);
    const yTop = yTicks[yTicks.length - 1];

    // Legend (CJK-aware spacing)
    let lx = pad.l;
    for (const s of series) {
      svg.append(svgEl('rect', { x: lx, y: 8, width: 11, height: 11, rx: 2, fill: s.color }));
      svg.append(svgEl('text', { x: lx + 15, y: 17, fill: '#324a47', 'font-size': 11, 'font-weight': 600 }, s.label));
      lx += Math.max(86, labelPx(s.label, 11) + 32);
    }

    for (const tk of yTicks) {
      const y = pad.t + ph - (tk / yTop) * ph;
      svg.append(svgEl('line', { x1: pad.l, y1: y, x2: width - pad.r, y2: y, stroke: '#e6ede9', 'stroke-width': 1 }));
      svg.append(svgEl('text', { x: pad.l - 7, y: y + 4, 'text-anchor': 'end', fill: '#5b726e', 'font-size': 10.5 }, tk));
    }

    const step = pw / Math.max(1, years.length);
    const bw = Math.max(4, step * 0.72);

    years.forEach((d, i) => {
      const x = pad.l + i * step + (step - bw) / 2;
      if (d.year === markerYear) {
        const mx = pad.l + i * step;
        svg.append(svgEl('line', { x1: mx, y1: pad.t, x2: mx, y2: pad.t + ph, stroke: '#b45309', 'stroke-dasharray': '4 3', 'stroke-width': 1.4 }));
        if (markerLabel) {
          svg.append(svgEl('text', { x: mx + 5, y: pad.t + 12, fill: '#92400e', 'font-size': 10.5, 'font-weight': 700 }, markerLabel));
        }
      }
      let curY = pad.t + ph;
      for (const s of series) {
        const val = d[s.key] || 0;
        if (val <= 0) continue;
        const bh = (val / yTop) * ph;
        curY -= bh;
        const rect = svgEl('rect', { x, y: curY, width: bw, height: bh, fill: s.color, rx: 1 });
        bindTip(rect, () => `<strong>${d.year}</strong>` + series.map(k => `${escHtml(k.label)}: ${d[k.key] || 0}`).join('<br>'));
        svg.append(rect);
      }
      const showYr = d.year === markerYear || i === years.length - 1 || (i % 4 === 0 && Math.abs(d.year - markerYear) > 1 && i < years.length - 2);
      if (showYr) {
        svg.append(svgEl('text', { x: x + bw / 2, y: height - 12, 'text-anchor': 'middle', fill: d.year === markerYear ? '#92400e' : '#4b6561', 'font-size': 10, 'font-weight': d.year === markerYear ? 700 : 400 }, d.year));
      }
    });
    svg.append(svgEl('line', { x1: pad.l, y1: pad.t + ph, x2: width - pad.r, y2: pad.t + ph, stroke: '#b6c6bd' }));
    return svg;
  }

  // 3. Interactive Matrix Heatmap (Co-occurrence, 12x12 MSK Overlap, Contingency)
  function heatmapMatrix({ rowLabels, colLabels, matrix, width = 620, leftPad = 155, topPad = 92, cellH = 26, maxVal, colorMode = 'teal', valueFmt, tipFn, onClick }) {
    const rotate = colLabels.length > 5;
    const rightPad = rotate ? 92 : 24;
    const botPad = 24;
    const plotW = Math.max(180, width - leftPad - rightPad);
    const cellW = plotW / Math.max(1, colLabels.length);
    const h = topPad + rowLabels.length * cellH + botPad;
    const svg = makeSvg(width, h);
    const mx = maxVal || Math.max(1, ...matrix.flat().map(v => (typeof v === 'object' && v ? v.val : v) || 0));

    function fillCol(ratio) {
      if (ratio <= 0) return '#f6f8f5';
      const r = Math.min(1, Math.max(0, ratio));
      if (colorMode === 'amber') {
        const R = Math.round(254 - r * 74);
        const G = Math.round(243 - r * 165);
        const B = Math.round(199 - r * 185);
        return `rgb(${R},${G},${B})`;
      }
      // Botanical teal ramp
      const R = Math.round(234 - r * 214);
      const G = Math.round(244 - r * 170);
      const B = Math.round(240 - r * 173);
      return `rgb(${R},${G},${B})`;
    }

    // Column headers (angled cleanly if many columns)
    colLabels.forEach((lbl, j) => {
      const cx = leftPad + j * cellW + cellW / 2;
      if (rotate) {
        svg.append(svgEl('text', {
          x: cx, y: topPad - 8, transform: `rotate(-38 ${cx} ${topPad - 8})`,
          'text-anchor': 'start', fill: '#1e3532', 'font-size': 10.2, 'font-weight': 600
        }, trunc(lbl, 18)));
      } else {
        svg.append(svgEl('text', {
          x: cx, y: topPad - 10, 'text-anchor': 'middle', fill: '#1e3532', 'font-size': 11, 'font-weight': 650
        }, trunc(lbl, 16)));
      }
    });

    rowLabels.forEach((rl, i) => {
      const y = topPad + i * cellH;
      svg.append(svgEl('text', {
        x: leftPad - 8, y: y + cellH * 0.68, 'text-anchor': 'end', fill: '#1e3532', 'font-size': 10.8, 'font-weight': 550
      }, trunc(rl, 24)));

      colLabels.forEach((cl, j) => {
        const cell = matrix[i][j];
        const val = (typeof cell === 'object' && cell !== null) ? cell.val : cell;
        const isDiag = (typeof cell === 'object' && cell !== null && cell.diag);
        const ratio = isDiag ? 0 : (val || 0) / mx;
        const x = leftPad + j * cellW;
        const rect = svgEl('rect', {
          x: x + 1, y: y + 1, width: Math.max(4, cellW - 2), height: Math.max(4, cellH - 2),
          rx: 2, fill: isDiag ? '#e6ede9' : fillCol(ratio), stroke: '#ffffff', 'stroke-width': 1
        });
        bindTip(rect, () => tipFn ? tipFn(i, j, cell) : `<strong>${escHtml(rl)} × ${escHtml(cl)}</strong>Value: ${val ?? 0}`);
        if (onClick && !isDiag) rect.addEventListener('click', () => onClick(i, j, cell));
        svg.append(rect);

        const disp = isDiag ? '—' : (valueFmt ? valueFmt(val, cell) : (val > 0 ? String(val) : '0'));
        if (cellW >= 26) {
          svg.append(svgEl('text', {
            x: x + cellW / 2, y: y + cellH * 0.66, 'text-anchor': 'middle',
            fill: isDiag ? '#768c88' : (ratio > 0.55 ? '#ffffff' : '#1b312e'),
            'font-size': cellW < 36 ? 9.2 : 10.5, 'font-weight': val > 0 ? 650 : 400,
            'pointer-events': 'none'
          }, disp));
        }
      });
    });

    return svg;
  }

  // 4. Boxplot + Jittered Individual Sample Strip Plot
  function boxplot({ groups, yLabel = 'Expression', title = '', pText = '', width = 660, height = 340 }) {
    const svg = makeSvg(width, height);
    const pad = { l: 58, r: 22, t: 38, b: 64 };
    const pw = width - pad.l - pad.r;
    const ph = height - pad.t - pad.b;

    const allVals = groups.flatMap(g => g.values).filter(Number.isFinite);
    if (!allVals.length) {
      svg.append(svgEl('text', { x: width / 2, y: height / 2, 'text-anchor': 'middle', fill: '#4b6561' }, 'No finite values for selected strata'));
      return svg;
    }
    const minV = Math.min(...allVals), maxV = Math.max(...allVals);
    const span = (maxV - minV) || 1;
    const yTicks = niceTicks(minV - span * 0.06, maxV + span * 0.08, 5);
    const yLo = yTicks[0], yHi = yTicks[yTicks.length - 1];
    const yPos = v => pad.t + ph - ((v - yLo) / (yHi - yLo)) * ph;

    // Header title + p-value badge
    if (title) svg.append(svgEl('text', { x: pad.l, y: 20, fill: '#162a28', 'font-size': 13, 'font-weight': 700 }, title));
    if (pText) svg.append(svgEl('text', { x: width - pad.r, y: 20, 'text-anchor': 'end', fill: '#144a43', 'font-size': 12, 'font-weight': 700 }, pText));

    for (const tk of yTicks) {
      const y = yPos(tk);
      svg.append(svgEl('line', { x1: pad.l, y1: y, x2: width - pad.r, y2: y, stroke: '#e8efeb' }));
      svg.append(svgEl('text', { x: pad.l - 8, y: y + 4, 'text-anchor': 'end', fill: '#5b726e', 'font-size': 10.5 }, tk.toFixed(Math.abs(tk) < 10 ? 1 : 0)));
    }
    svg.append(svgEl('text', {
      x: 16, y: pad.t + ph / 2, transform: `rotate(-90 16 ${pad.t + ph / 2})`,
      'text-anchor': 'middle', fill: '#324a47', 'font-size': 11, 'font-weight': 600
    }, yLabel));

    const step = pw / Math.max(1, groups.length);
    const boxW = Math.min(54, step * 0.42);

    groups.forEach((g, idx) => {
      const vals = g.values.filter(Number.isFinite).sort((a, b) => a - b);
      const cx = pad.l + idx * step + step / 2;
      const col = PALETTE[idx % PALETTE.length];
      if (!vals.length) return;

      const q1 = window.LTRAStats.quantile(vals, 0.25);
      const med = window.LTRAStats.quantile(vals, 0.5);
      const q3 = window.LTRAStats.quantile(vals, 0.75);
      const iqr = q3 - q1;
      const wLo = vals.find(v => v >= q1 - 1.5 * iqr) ?? vals[0];
      const wHi = [...vals].reverse().find(v => v <= q3 + 1.5 * iqr) ?? vals[vals.length - 1];

      // Whiskers
      svg.append(svgEl('line', { x1: cx, y1: yPos(wHi), x2: cx, y2: yPos(wLo), stroke: col, 'stroke-width': 1.5 }));
      svg.append(svgEl('line', { x1: cx - boxW * 0.3, y1: yPos(wHi), x2: cx + boxW * 0.3, y2: yPos(wHi), stroke: col, 'stroke-width': 1.5 }));
      svg.append(svgEl('line', { x1: cx - boxW * 0.3, y1: yPos(wLo), x2: cx + boxW * 0.3, y2: yPos(wLo), stroke: col, 'stroke-width': 1.5 }));

      // Box
      const box = svgEl('rect', {
        x: cx - boxW / 2, y: yPos(q3), width: boxW, height: Math.max(2, yPos(q1) - yPos(q3)),
        fill: col, 'fill-opacity': 0.16, stroke: col, 'stroke-width': 1.8, rx: 2
      });
      bindTip(box, () => `<strong>${escHtml(g.label)} (n = ${vals.length})</strong>Median: ${med.toFixed(3)}<br>IQR: ${q1.toFixed(3)} – ${q3.toFixed(3)}<br>Range: ${vals[0].toFixed(3)} – ${vals[vals.length - 1].toFixed(3)}`);
      svg.append(box);
      svg.append(svgEl('line', { x1: cx - boxW / 2, y1: yPos(med), x2: cx + boxW / 2, y2: yPos(med), stroke: col, 'stroke-width': 2.6 }));

      // Deterministic jitter points
      const maxPts = 180;
      const stride = Math.max(1, Math.floor(g.items.length / maxPts));
      g.items.forEach((item, k) => {
        if (k % stride !== 0 || !Number.isFinite(item.v)) return;
        const hash = ((k * 2654435761) % 1000) / 1000 - 0.5;
        const px = cx + hash * boxW * 0.72;
        const py = yPos(item.v);
        const dot = svgEl('circle', { cx: px, cy: py, r: 2.7, fill: col, 'fill-opacity': 0.62, stroke: '#ffffff', 'stroke-width': 0.5 });
        bindTip(dot, () => `<strong>${escHtml(item.gsm)}</strong>Group: ${escHtml(g.label)}<br>Value: ${item.v.toFixed(3)}`);
        svg.append(dot);
      });

      // X-axis label + n
      svg.append(svgEl('text', { x: cx, y: pad.t + ph + 18, 'text-anchor': 'middle', fill: '#162a28', 'font-size': 11, 'font-weight': 600 }, trunc(g.label, 22)));
      svg.append(svgEl('text', { x: cx, y: pad.t + ph + 33, 'text-anchor': 'middle', fill: '#5b726e', 'font-size': 10.2 }, `n = ${vals.length}`));
    });

    svg.append(svgEl('line', { x1: pad.l, y1: pad.t + ph, x2: width - pad.r, y2: pad.t + ph, stroke: '#b6c6bd' }));
    return svg;
  }

  // 5. Kaplan-Meier Survival Curve + Number-at-Risk Table
  function kaplanMeier({ curves, logRank, cox, xLabel = 'Time', title = '', width = 680 }) {
    const nGroups = curves.length;
    const pad = { l: 132, r: 24, t: 42, b: 36 };
    const plotH = 250;
    const riskRowH = 20;
    const riskTop = pad.t + plotH + 44;
    const height = riskTop + nGroups * riskRowH + 18;
    const svg = makeSvg(width, height);
    const pw = width - pad.l - pad.r;

    const maxT = Math.max(1, ...curves.flatMap(c => c.km.points.map(p => p.t)));
    const xTicks = niceTicks(0, maxT, 6);
    const xHi = xTicks[xTicks.length - 1];
    const xPos = t => pad.l + (t / xHi) * pw;
    const yPos = s => pad.t + (1 - s) * plotH;

    if (title) svg.append(svgEl('text', { x: pad.l, y: 20, fill: '#162a28', 'font-size': 13, 'font-weight': 700 }, title));

    // Grid & Y-axis (0.0 to 1.0)
    for (const s of [0, 0.25, 0.5, 0.75, 1.0]) {
      const y = yPos(s);
      svg.append(svgEl('line', { x1: pad.l, y1: y, x2: width - pad.r, y2: y, stroke: s === 0.5 ? '#d4ded7' : '#edf2ee', 'stroke-dasharray': s === 0.5 ? '3 3' : null }));
      svg.append(svgEl('text', { x: pad.l - 9, y: y + 4, 'text-anchor': 'end', fill: '#5b726e', 'font-size': 10.5 }, s.toFixed(2)));
    }
    svg.append(svgEl('text', {
      x: 18, y: pad.t + plotH / 2, transform: `rotate(-90 18 ${pad.t + plotH / 2})`,
      'text-anchor': 'middle', fill: '#324a47', 'font-size': 11, 'font-weight': 600
    }, 'Survival probability'));

    for (const tk of xTicks) {
      const x = xPos(tk);
      svg.append(svgEl('line', { x1: x, y1: pad.t + plotH, x2: x, y2: pad.t + plotH + 5, stroke: '#9ab0a8' }));
      svg.append(svgEl('text', { x, y: pad.t + plotH + 18, 'text-anchor': 'middle', fill: '#4b6561', 'font-size': 10.5 }, tk));
    }
    svg.append(svgEl('text', { x: pad.l + pw / 2, y: pad.t + plotH + 34, 'text-anchor': 'middle', fill: '#324a47', 'font-size': 11, 'font-weight': 600 }, xLabel));

    // Curves + Censor ticks
    curves.forEach((c, idx) => {
      const col = PALETTE[idx % PALETTE.length];
      const pts = c.km.points;
      if (!pts.length) return;
      let d = `M ${xPos(pts[0].t)} ${yPos(pts[0].s)}`;
      for (let i = 1; i < pts.length; i++) {
        d += ` H ${xPos(pts[i].t)} V ${yPos(pts[i].s)}`;
      }
      const path = svgEl('path', { d, fill: 'none', stroke: col, 'stroke-width': 2.2 });
      bindTip(path, () => `<strong>${escHtml(c.label)}</strong>n = ${c.km.n}, events = ${c.km.events}<br>Median: ${c.km.median != null ? c.km.median.toFixed(2) : 'Not reached'}`);
      svg.append(path);

      // Censor tick marks
      for (const cen of c.km.censors) {
        const cx = xPos(cen.t), cy = yPos(cen.s);
        svg.append(svgEl('line', { x1: cx, y1: cy - 3.5, x2: cx, y2: cy + 3.5, stroke: col, 'stroke-width': 1.2, 'stroke-opacity': 0.8 }));
      }
    });

    // Stats callout box (bottom-left inside plot)
    const statLines = [];
    if (logRank && Number.isFinite(logRank.p)) statLines.push(`Log-rank ${fmtPWithPrefix(logRank.p)}`);
    if (cox && Number.isFinite(cox.hr)) statLines.push(`Cox HR = ${cox.hr.toFixed(2)} (95% CI ${cox.lo.toFixed(2)}–${cox.hi.toFixed(2)})`);
    if (statLines.length) {
      const boxH = statLines.length * 16 + 10;
      const bx = pad.l + 10, by = pad.t + plotH - boxH - 10;
      svg.append(svgEl('rect', { x: bx, y: by, width: 238, height: boxH, rx: 4, fill: 'rgba(255,255,255,0.92)', stroke: '#d4ded7' }));
      statLines.forEach((ln, i) => {
        svg.append(svgEl('text', { x: bx + 8, y: by + 16 + i * 16, fill: '#144a43', 'font-size': 11, 'font-weight': 700 }, ln));
      });
    }

    // Legend (top-right inside plot)
    const legW = 225, legH = curves.length * 18 + 10;
    const lx = width - pad.r - legW - 4, ly = pad.t + 6;
    svg.append(svgEl('rect', { x: lx, y: ly, width: legW, height: legH, rx: 4, fill: 'rgba(255,255,255,0.92)', stroke: '#d4ded7' }));
    curves.forEach((c, idx) => {
      const col = PALETTE[idx % PALETTE.length];
      const ry = ly + 15 + idx * 18;
      svg.append(svgEl('line', { x1: lx + 8, y1: ry - 4, x2: lx + 24, y2: ry - 4, stroke: col, 'stroke-width': 2.5 }));
      svg.append(svgEl('text', { x: lx + 30, y: ry, fill: '#162a28', 'font-size': 10.5, 'font-weight': 600 }, `${trunc(c.label, 20)} (n=${c.km.n})`));
    });

    // Number at risk table underneath
    svg.append(svgEl('text', { x: pad.l - 9, y: riskTop - 6, 'text-anchor': 'end', fill: '#324a47', 'font-size': 10.5, 'font-weight': 700 }, 'At risk'));
    svg.append(svgEl('line', { x1: pad.l, y1: riskTop - 12, x2: width - pad.r, y2: riskTop - 12, stroke: '#d4ded7' }));
    curves.forEach((c, idx) => {
      const col = PALETTE[idx % PALETTE.length];
      const ry = riskTop + idx * riskRowH + 10;
      svg.append(svgEl('text', { x: pad.l - 9, y: ry, 'text-anchor': 'end', fill: col, 'font-size': 10.3, 'font-weight': 650 }, trunc(c.label, 18)));
      for (const tk of xTicks) {
        svg.append(svgEl('text', { x: xPos(tk), y: ry, 'text-anchor': 'middle', fill: '#324a47', 'font-size': 10.3 }, c.km.atRiskAt(tk)));
      }
    });

    svg.append(svgEl('line', { x1: pad.l, y1: pad.t, x2: pad.l, y2: pad.t + plotH, stroke: '#9ab0a8' }));
    svg.append(svgEl('line', { x1: pad.l, y1: pad.t + plotH, x2: width - pad.r, y2: pad.t + plotH, stroke: '#9ab0a8' }));
    return svg;
  }

  // 6. Differential Expression Volcano Plot
  function volcano({ points, title = '', xLabel = 'Mean expression difference (Group A − Group B)', width = 620, height = 340, onClick }) {
    const svg = makeSvg(width, height);
    const pad = { l: 54, r: 22, t: 36, b: 44 };
    const pw = width - pad.l - pad.r;
    const ph = height - pad.t - pad.b;

    const clean = points.filter(p => Number.isFinite(p.diff) && Number.isFinite(p.p));
    if (!clean.length) return svg;
    const maxAbsX = Math.max(0.5, ...clean.map(p => Math.abs(p.diff))) * 1.12;
    const yVals = clean.map(p => -Math.log10(Math.max(1e-16, p.p)));
    const maxY = Math.max(2, ...yVals) * 1.12;
    const xPos = v => pad.l + ((v + maxAbsX) / (2 * maxAbsX)) * pw;
    const yPos = v => pad.t + ph - (v / maxY) * ph;

    if (title) svg.append(svgEl('text', { x: pad.l, y: 20, fill: '#162a28', 'font-size': 12.5, 'font-weight': 700 }, title));

    const yTicks = niceTicks(0, maxY, 5);
    for (const tk of yTicks) {
      if (tk > maxY) continue;
      const y = yPos(tk);
      svg.append(svgEl('line', { x1: pad.l, y1: y, x2: width - pad.r, y2: y, stroke: '#edf2ee' }));
      svg.append(svgEl('text', { x: pad.l - 7, y: y + 4, 'text-anchor': 'end', fill: '#5b726e', 'font-size': 10.5 }, tk));
    }
    svg.append(svgEl('line', { x1: xPos(0), y1: pad.t, x2: xPos(0), y2: pad.t + ph, stroke: '#cbd5d1', 'stroke-dasharray': '3 3' }));
    const p05Y = yPos(-Math.log10(0.05));
    if (p05Y >= pad.t && p05Y <= pad.t + ph) {
      svg.append(svgEl('line', { x1: pad.l, y1: p05Y, x2: width - pad.r, y2: p05Y, stroke: '#b45309', 'stroke-dasharray': '4 3', 'stroke-width': 1.2 }));
      svg.append(svgEl('text', { x: width - pad.r - 4, y: p05Y - 4, 'text-anchor': 'end', fill: '#92400e', 'font-size': 9.8 }, 'p = 0.05'));
    }

    const xTicks = niceTicks(-maxAbsX, maxAbsX, 5);
    for (const tk of xTicks) {
      if (Math.abs(tk) > maxAbsX) continue;
      const x = xPos(tk);
      svg.append(svgEl('text', { x, y: pad.t + ph + 16, 'text-anchor': 'middle', fill: '#5b726e', 'font-size': 10.5 }, tk.toFixed(1)));
    }
    svg.append(svgEl('text', { x: pad.l + pw / 2, y: height - 8, 'text-anchor': 'middle', fill: '#324a47', 'font-size': 11, 'font-weight': 600 }, xLabel));
    svg.append(svgEl('text', { x: 16, y: pad.t + ph / 2, transform: `rotate(-90 16 ${pad.t + ph / 2})`, 'text-anchor': 'middle', fill: '#324a47', 'font-size': 11, 'font-weight': 600 }, '−log10(p)'));

    const ranked = [...clean].sort((a, b) => a.p - b.p);
    const labelSet = new Set(ranked.slice(0, 8).filter(p => p.p < 0.05).map(p => p.gene));

    const placedLabels = [];
    for (const p of clean) {
      const yv = -Math.log10(Math.max(1e-16, p.p));
      const cx = xPos(p.diff), cy = yPos(yv);
      const sig = p.q < 0.05;
      const col = sig ? (p.diff > 0 ? '#b33a2b' : '#144a43') : (p.p < 0.05 ? '#b45309' : '#94a8a3');
      const dot = svgEl('circle', { cx, cy, r: sig ? 5 : 3.8, fill: col, 'fill-opacity': sig ? 0.9 : 0.65, stroke: '#ffffff', 'stroke-width': 0.8 });
      bindTip(dot, () => `<strong>${escHtml(p.gene)}</strong>Diff: ${p.diff.toFixed(3)}<br>Welch ${fmtPWithPrefix(p.p)}<br>BH-FDR q ${window.LTRAStats.fmtP(p.q).startsWith('<') ? window.LTRAStats.fmtP(p.q) : '= ' + window.LTRAStats.fmtP(p.q)}`);
      if (onClick) dot.addEventListener('click', () => onClick(p));
      svg.append(dot);

      if (labelSet.has(p.gene)) {
        const flipLeft = cx > pad.l + pw * 0.72;
        const lx = flipLeft ? cx - 7 : cx + 7;
        let ly = cy + 3;
        for (const prev of placedLabels) {
          if (Math.abs(prev.x - lx) < 46 && Math.abs(prev.y - ly) < 12) ly += 12;
        }
        placedLabels.push({ x: lx, y: ly });
        svg.append(svgEl('text', {
          x: lx, y: ly, 'text-anchor': flipLeft ? 'end' : 'start',
          fill: '#162a28', 'font-size': 10, 'font-weight': 700, 'pointer-events': 'none'
        }, p.gene));
      }
    }

    svg.append(svgEl('line', { x1: pad.l, y1: pad.t + ph, x2: width - pad.r, y2: pad.t + ph, stroke: '#9ab0a8' }));
    return svg;
  }

  // 7. Multi-Gene Z-Score Expression Heatmap with Clinical Annotation Track
  function expressionHeatmap({ genes, samples, zMatrix, groupValues, width = 660 }) {
    const leftPad = 86, rightPad = 24, topPad = 46, trackH = 14, rowH = 15, botPad = 24;
    const h = topPad + trackH + 6 + genes.length * rowH + botPad;
    const svg = makeSvg(width, h);
    const pw = Math.max(200, width - leftPad - rightPad);
    const cw = pw / Math.max(1, samples.length);

    const uniqGrps = [...new Set(groupValues)];
    const grpColor = Object.fromEntries(uniqGrps.map((g, i) => [g, PALETTE[i % PALETTE.length]]));

    // Group Legend (CJK-aware spacing)
    let lx = leftPad;
    for (const g of uniqGrps.slice(0, 6)) {
      const lbl = trunc(g, 18);
      svg.append(svgEl('rect', { x: lx, y: 10, width: 10, height: 10, rx: 2, fill: grpColor[g] }));
      svg.append(svgEl('text', { x: lx + 14, y: 19, fill: '#1e3532', 'font-size': 10.5, 'font-weight': 600 }, lbl));
      lx += Math.max(82, labelPx(lbl, 10.5) + 28);
    }

    // Clinical Group Track
    svg.append(svgEl('text', { x: leftPad - 6, y: topPad + 10, 'text-anchor': 'end', fill: '#4b6561', 'font-size': 9.8, 'font-weight': 700 }, 'Group'));
    samples.forEach((s, j) => {
      const x = leftPad + j * cw;
      const r = svgEl('rect', { x, y: topPad, width: Math.max(1, cw + 0.3), height: trackH, fill: grpColor[groupValues[j]] || '#cbd5d1' });
      bindTip(r, () => `<strong>${escHtml(s.gsm)}</strong>Group: ${escHtml(groupValues[j])}`);
      svg.append(r);
    });

    function zColor(z) {
      if (!Number.isFinite(z)) return '#eef2f0';
      const v = Math.max(-2.5, Math.min(2.5, z)) / 2.5;
      if (v >= 0) {
        const R = Math.round(248 - v * 68);
        const G = Math.round(248 - v * 190);
        const B = Math.round(246 - v * 202);
        return `rgb(${R},${G},${B})`;
      }
      const a = -v;
      const R = Math.round(248 - a * 228);
      const G = Math.round(248 - a * 174);
      const B = Math.round(246 - a * 179);
      return `rgb(${R},${G},${B})`;
    }

    const startY = topPad + trackH + 6;
    genes.forEach((g, i) => {
      const y = startY + i * rowH;
      svg.append(svgEl('text', { x: leftPad - 6, y: y + rowH * 0.78, 'text-anchor': 'end', fill: '#162a28', 'font-size': 10.2, 'font-weight': 600 }, g));
      samples.forEach((s, j) => {
        const z = zMatrix[i][j];
        const rect = svgEl('rect', { x: leftPad + j * cw, y, width: Math.max(1, cw + 0.3), height: rowH - 0.8, fill: zColor(z) });
        bindTip(rect, () => `<strong>${escHtml(g)} · ${escHtml(s.gsm)}</strong>Group: ${escHtml(groupValues[j])}<br>Row z-score: ${Number.isFinite(z) ? z.toFixed(2) : 'NA'}`);
        svg.append(rect);
      });
    });

    // Color scale note
    svg.append(svgEl('text', { x: leftPad, y: h - 7, fill: '#5b726e', 'font-size': 10 }, 'Row-standardized z-score: −2.5 (teal, lower) → 0 (neutral) → +2.5 (crimson, higher)'));
    return svg;
  }

  // 8. Cross-Cohort Gene-Metadata Dot / Forest Plot (LOSTdb Fig. 4B counterpart)
  function crossCohortDot({ items, title = '', xLabel = 'Effect Size', width = 660, height = 330, onClick }) {
    const svg = makeSvg(width, height);
    const pad = { l: 60, r: 28, t: 38, b: 46 };
    const pw = width - pad.l - pad.r;
    const ph = height - pad.t - pad.b;

    const clean = items.filter(it => Number.isFinite(it.effect) && Number.isFinite(it.p));
    if (!clean.length) {
      svg.append(svgEl('text', { x: width / 2, y: height / 2, 'text-anchor': 'middle', fill: '#4b6561' }, 'No evaluable cohorts for this gene & contrast'));
      return svg;
    }

    const maxAbsX = Math.max(0.5, ...clean.map(it => Math.abs(it.effect))) * 1.25;
    const yVals = clean.map(it => -Math.log10(Math.max(1e-12, it.p)));
    const maxY = Math.max(2, ...yVals) * 1.18;
    const xPos = v => pad.l + ((v + maxAbsX) / (2 * maxAbsX)) * pw;
    const yPos = v => pad.t + ph - (v / maxY) * ph;

    if (title) svg.append(svgEl('text', { x: pad.l, y: 20, fill: '#162a28', 'font-size': 12.8, 'font-weight': 700 }, title));

    const yTicks = niceTicks(0, maxY, 5);
    for (const tk of yTicks) {
      if (tk > maxY) continue;
      const y = yPos(tk);
      svg.append(svgEl('line', { x1: pad.l, y1: y, x2: width - pad.r, y2: y, stroke: '#edf2ee' }));
      svg.append(svgEl('text', { x: pad.l - 8, y: y + 4, 'text-anchor': 'end', fill: '#5b726e', 'font-size': 10.5 }, tk));
    }
    svg.append(svgEl('line', { x1: xPos(0), y1: pad.t, x2: xPos(0), y2: pad.t + ph, stroke: '#b6c6bd', 'stroke-dasharray': '3 3' }));

    const p05Y = yPos(-Math.log10(0.05));
    if (p05Y >= pad.t && p05Y <= pad.t + ph) {
      svg.append(svgEl('line', { x1: pad.l, y1: p05Y, x2: width - pad.r, y2: p05Y, stroke: '#b45309', 'stroke-dasharray': '4 3', 'stroke-width': 1.3 }));
      svg.append(svgEl('text', { x: width - pad.r - 4, y: p05Y - 4, 'text-anchor': 'end', fill: '#92400e', 'font-size': 10 }, 'p = 0.05'));
    }

    const xTicks = niceTicks(-maxAbsX, maxAbsX, 5);
    for (const tk of xTicks) {
      if (Math.abs(tk) > maxAbsX) continue;
      svg.append(svgEl('text', { x: xPos(tk), y: pad.t + ph + 17, 'text-anchor': 'middle', fill: '#5b726e', 'font-size': 10.5 }, tk.toFixed(2)));
    }
    svg.append(svgEl('text', { x: pad.l + pw / 2, y: height - 8, 'text-anchor': 'middle', fill: '#324a47', 'font-size': 11, 'font-weight': 600 }, xLabel));
    svg.append(svgEl('text', { x: 16, y: pad.t + ph / 2, transform: `rotate(-90 16 ${pad.t + ph / 2})`, 'text-anchor': 'middle', fill: '#324a47', 'font-size': 11, 'font-weight': 600 }, '−log10(p)'));

    clean.forEach((it, idx) => {
      const cx = xPos(it.effect);
      const cy = yPos(-Math.log10(Math.max(1e-12, it.p)));
      const r = Math.min(13, Math.max(5.5, Math.sqrt(it.n) * 0.65));
      const col = PALETTE[idx % PALETTE.length];
      const dot = svgEl('circle', { cx, cy, r, fill: col, 'fill-opacity': 0.82, stroke: '#ffffff', 'stroke-width': 1.4 });
      bindTip(dot, () => `<strong>${escHtml(it.acc)} (${escHtml(it.contrast)})</strong>n = ${it.n}<br>${escHtml(it.effectLabel)}<br>${fmtPWithPrefix(it.p)}<br><em>Click to open cohort view</em>`);
      if (onClick) dot.addEventListener('click', () => onClick(it));
      svg.append(dot);
      const flipLeft = cx > pad.l + pw * 0.62;
      svg.append(svgEl('text', {
        x: flipLeft ? cx - r - 6 : cx + r + 5, y: cy + 3.5,
        'text-anchor': flipLeft ? 'end' : 'start',
        fill: '#162a28', 'font-size': 10.8, 'font-weight': 650, 'pointer-events': 'none'
      }, `${it.acc} (n=${it.n})`));
    });

    svg.append(svgEl('line', { x1: pad.l, y1: pad.t + ph, x2: width - pad.r, y2: pad.t + ph, stroke: '#9ab0a8' }));
    return svg;
  }

  return {
    PALETTE, downloadSvg,
    horizontalStackedBar, temporalStackedBar, heatmapMatrix,
    boxplot, kaplanMeier, volcano, expressionHeatmap, crossCohortDot
  };
})();
