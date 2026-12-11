/**
 * Publication-Grade Interactive SVG Scientific Chart Engine for DAM Assay
 * - 30-min Sleep & Locomotor Profile (Mean ± SEM ribbon + LD Photoperiod Bar)
 * - Grouped Bar / Box + Individual Fly Scatter + Statistical Significance Brackets
 * - Individual Fly Actogram / Sleepogram Raster
 * - One-click Vector SVG & High-DPI (3x / ~300 DPI) PNG Export
 */
(function (global) {
  'use strict';

  const DEFAULT_PALETTE = [
    '#2563eb', // Royal Blue
    '#e11d48', // Crimson Rose
    '#059669', // Emerald
    '#d97706', // Amber
    '#7c3aed', // Violet
    '#0891b2', // Cyan
    '#db2777', // Pink
    '#475569'  // Slate
  ];

  function escXml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function niceTicks(minVal, maxVal, targetCount) {
    if (!isFinite(minVal) || !isFinite(maxVal)) return [0, 1];
    if (minVal === maxVal) {
      maxVal = minVal === 0 ? 10 : minVal * 1.2;
      minVal = 0;
    }
    const range = maxVal - minVal;
    const roughStep = range / Math.max(2, targetCount || 5);
    const pow10 = Math.pow(10, Math.floor(Math.log10(roughStep)));
    const frac = roughStep / pow10;
    let niceFrac;
    if (frac <= 1.2) niceFrac = 1;
    else if (frac <= 2.2) niceFrac = 2;
    else if (frac <= 2.7) niceFrac = 2.5;
    else if (frac <= 5.5) niceFrac = 5;
    else niceFrac = 10;
    const step = niceFrac * pow10;
    const start = Math.floor(minVal / step) * step;
    const end = Math.ceil(maxVal / step) * step;
    const ticks = [];
    for (let v = start; v <= end + step * 0.001; v += step) {
      ticks.push(Math.round(v * 1e6) / 1e6);
    }
    return ticks;
  }

  function hexToRgba(hex, alpha) {
    const clean = (hex || '#2563eb').replace('#', '');
    const r = parseInt(clean.substring(0, 2), 16) || 37;
    const g = parseInt(clean.substring(2, 4), 16) || 99;
    const b = parseInt(clean.substring(4, 6), 16) || 235;
    return `rgba(${r},${g},${b},${alpha})`;
  }

  // Deterministic pseudo-random jitter in [-1, 1] for reproducible scatter points
  function detJitter(seed) {
    const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
    return (x - Math.floor(x)) * 2 - 1;
  }

  /**
   * Render 30-min (or binned) Profile Curve (Sleep or Locomotor)
   * seriesList: [{ name, color, n, mean: Float64Array, sem: Float64Array, individuals?: Float64Array[] }]
   * binnedLight: Uint8Array (1=day, 0=night)
   */
  function renderProfileChart(container, config) {
    const {
      seriesList,
      binnedLight,
      binMinutes = 30,
      title = '',
      yLabel = 'Sleep (min / 30 min)',
      yFixedMax = null,
      showSEM = true,
      showIndividuals = false,
      width = 860,
      height = 380
    } = config;

    if (!seriesList || seriesList.length === 0 || !seriesList[0].mean || seriesList[0].mean.length === 0) {
      const msg = global.DAMI18n ? global.DAMI18n.t('chartNoData') : 'No plottable group data.';
      container.innerHTML = `<div class="chart-empty">${escXml(msg)}</div>`;
      return;
    }

    const nBins = seriesList[0].mean.length;
    const totalHours = (nBins * binMinutes) / 60;
    const pad = { top: 54, right: 28, bottom: 54, left: 66 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    // Determine Y max
    let yMax = yFixedMax || 0;
    if (!yFixedMax) {
      for (const s of seriesList) {
        for (let i = 0; i < s.mean.length; i++) {
          const top = s.mean[i] + (showSEM && s.sem ? s.sem[i] : 0);
          if (top > yMax) yMax = top;
        }
        if (showIndividuals && s.individuals) {
          for (const ind of s.individuals) {
            for (let i = 0; i < ind.length; i++) if (ind[i] > yMax) yMax = ind[i];
          }
        }
      }
      yMax = yMax <= 0 ? 10 : yMax * 1.12;
    }

    const yTicks = yFixedMax === 30
      ? [0, 5, 10, 15, 20, 25, 30]
      : niceTicks(0, yMax, 5);
    const yAxisMax = yTicks[yTicks.length - 1];

    const xToPx = (binIdx) => pad.left + ((binIdx + 0.5) / nBins) * plotW;
    const hourToPx = (h) => pad.left + (h / totalHours) * plotW;
    const yToPx = (val) => pad.top + plotH - (Math.max(0, val) / yAxisMax) * plotH;

    const parts = [];
    parts.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" height="100%" class="dam-svg-chart" style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; background:#ffffff;">`);

    // 1. Night shading rectangles inside plot area + Photoperiod bar on top
    const barH = 10;
    const barY = pad.top - barH - 4;
    if (binnedLight && binnedLight.length >= nBins) {
      let b = 0;
      while (b < nBins) {
        const isDay = binnedLight[b] === 1;
        let e = b;
        while (e < nBins && (binnedLight[e] === 1) === isDay) e++;
        const x1 = pad.left + (b / nBins) * plotW;
        const x2 = pad.left + (e / nBins) * plotW;
        if (!isDay) {
          parts.push(`<rect x="${x1.toFixed(2)}" y="${pad.top}" width="${(x2 - x1).toFixed(2)}" height="${plotH}" fill="#f1f5f9" />`);
        }
        parts.push(`<rect x="${x1.toFixed(2)}" y="${barY}" width="${(x2 - x1).toFixed(2)}" height="${barH}" fill="${isDay ? '#fef3c7' : '#334155'}" stroke="#475569" stroke-width="0.8" />`);
        b = e;
      }
    }

    // 2. Horizontal gridlines & Y ticks
    for (const tk of yTicks) {
      const y = yToPx(tk);
      parts.push(`<line x1="${pad.left}" y1="${y.toFixed(2)}" x2="${pad.left + plotW}" y2="${y.toFixed(2)}" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="${tk === 0 ? 'none' : '3,3'}" />`);
      parts.push(`<line x1="${pad.left - 5}" y1="${y.toFixed(2)}" x2="${pad.left}" y2="${y.toFixed(2)}" stroke="#475569" stroke-width="1.2" />`);
      parts.push(`<text x="${pad.left - 10}" y="${(y + 4).toFixed(2)}" text-anchor="end" font-size="11.5" fill="#475569">${tk}</text>`);
    }

    // 3. X ticks (every 3 hours or 4 hours depending on duration)
    const xStepH = totalHours <= 24 ? 3 : (totalHours <= 48 ? 6 : 12);
    for (let h = 0; h <= totalHours + 0.01; h += xStepH) {
      const x = hourToPx(Math.min(h, totalHours));
      parts.push(`<line x1="${x.toFixed(2)}" y1="${pad.top + plotH}" x2="${x.toFixed(2)}" y2="${pad.top + plotH + 5}" stroke="#475569" stroke-width="1.2" />`);
      parts.push(`<text x="${x.toFixed(2)}" y="${pad.top + plotH + 20}" text-anchor="middle" font-size="11.5" fill="#475569">${h}</text>`);
    }

    // 4. Axes frame
    parts.push(`<line x1="${pad.left}" y1="${pad.top}" x2="${pad.left}" y2="${pad.top + plotH}" stroke="#334155" stroke-width="1.4" />`);
    parts.push(`<line x1="${pad.left}" y1="${pad.top + plotH}" x2="${pad.left + plotW}" y2="${pad.top + plotH}" stroke="#334155" stroke-width="1.4" />`);

    // 5. Optional individual fly faint traces
    if (showIndividuals) {
      for (const s of seriesList) {
        if (!s.individuals) continue;
        for (const ind of s.individuals) {
          let d = '';
          for (let i = 0; i < nBins; i++) {
            d += `${i === 0 ? 'M' : 'L'}${xToPx(i).toFixed(1)},${yToPx(ind[i]).toFixed(1)}`;
          }
          parts.push(`<path d="${d}" fill="none" stroke="${hexToRgba(s.color, 0.2)}" stroke-width="1" />`);
        }
      }
    }

    // 6. SEM ribbons
    if (showSEM) {
      for (const s of seriesList) {
        if (!s.sem) continue;
        const upper = [];
        const lower = [];
        for (let i = 0; i < nBins; i++) {
          const x = xToPx(i).toFixed(2);
          const hi = Math.min(yAxisMax, s.mean[i] + s.sem[i]);
          const lo = Math.max(0, s.mean[i] - s.sem[i]);
          upper.push(`${x},${yToPx(hi).toFixed(2)}`);
          lower.unshift(`${x},${yToPx(lo).toFixed(2)}`);
        }
        parts.push(`<polygon points="${upper.join(' ')} ${lower.join(' ')}" fill="${hexToRgba(s.color, 0.18)}" stroke="none" />`);
      }
    }

    // 7. Mean lines & data points
    for (const s of seriesList) {
      let d = '';
      for (let i = 0; i < nBins; i++) {
        d += `${i === 0 ? 'M' : 'L'}${xToPx(i).toFixed(2)},${yToPx(s.mean[i]).toFixed(2)}`;
      }
      parts.push(`<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" />`);
      for (let i = 0; i < nBins; i++) {
        parts.push(`<circle cx="${xToPx(i).toFixed(2)}" cy="${yToPx(s.mean[i]).toFixed(2)}" r="2.8" fill="${s.color}" stroke="#ffffff" stroke-width="1" />`);
      }
    }

    // 8. Title & Axis labels
    if (title) {
      parts.push(`<text x="${pad.left}" y="22" font-size="14.5" font-weight="600" fill="#0f172a">${escXml(title)}</text>`);
    }
    parts.push(`<text x="${pad.left + plotW / 2}" y="${height - 10}" text-anchor="middle" font-size="12.5" font-weight="500" fill="#334155">Zeitgeber Time (ZT, hours)</text>`);
    parts.push(`<text x="18" y="${pad.top + plotH / 2}" text-anchor="middle" font-size="12.5" font-weight="500" fill="#334155" transform="rotate(-90 18 ${pad.top + plotH / 2})">${escXml(yLabel)}</text>`);

    // 9. Legend (top right)
    let legX = pad.left + plotW;
    for (let idx = seriesList.length - 1; idx >= 0; idx--) {
      const s = seriesList[idx];
      const lbl = `${s.name} (n=${s.n})`;
      const approxW = lbl.length * 7.2 + 26;
      legX -= approxW;
      parts.push(`<line x1="${legX}" y1="18" x2="${legX + 14}" y2="18" stroke="${s.color}" stroke-width="3" stroke-linecap="round" />`);
      parts.push(`<circle cx="${legX + 7}" cy="18" r="3" fill="${s.color}" />`);
      parts.push(`<text x="${legX + 20}" y="22" font-size="11.5" font-weight="500" fill="#1e293b">${escXml(lbl)}</text>`);
      legX -= 10;
    }

    // 10. Interactive hover overlay columns
    const colW = plotW / nBins;
    parts.push(`<line class="hover-guide" x1="0" y1="${pad.top}" x2="0" y2="${pad.top + plotH}" stroke="#94a3b8" stroke-width="1" stroke-dasharray="3,2" style="display:none; pointer-events:none;" />`);
    for (let i = 0; i < nBins; i++) {
      const x = pad.left + i * colW;
      parts.push(`<rect class="hover-zone" data-bin="${i}" x="${x.toFixed(2)}" y="${pad.top}" width="${colW.toFixed(2)}" height="${plotH}" fill="transparent" style="cursor:crosshair;" />`);
    }

    parts.push(`</svg>`);
    container.innerHTML = parts.join('');

    // Wire interactive tooltip
    const svg = container.querySelector('svg');
    const guide = svg.querySelector('.hover-guide');
    let tip = container.querySelector('.chart-tooltip');
    if (!tip) {
      tip = document.createElement('div');
      tip.className = 'chart-tooltip';
      container.style.position = 'relative';
      container.appendChild(tip);
    }

    svg.addEventListener('mousemove', (e) => {
      const zone = e.target.closest('.hover-zone');
      if (!zone) {
        guide.style.display = 'none';
        tip.style.display = 'none';
        return;
      }
      const bin = parseInt(zone.dataset.bin, 10);
      const cx = xToPx(bin);
      guide.setAttribute('x1', cx);
      guide.setAttribute('x2', cx);
      guide.style.display = '';

      const ztStart = (bin * binMinutes / 60).toFixed(1);
      const ztEnd = ((bin + 1) * binMinutes / 60).toFixed(1);
      const tr = global.DAMI18n ? global.DAMI18n.t : (k) => k;
      const phase = binnedLight && binnedLight[bin] === 1 ? tr('tipDay') : tr('tipNight');
      const rowsHtml = seriesList.map(s => {
        const m = s.mean[bin];
        const se = s.sem ? s.sem[bin] : 0;
        return `<div class="tip-row"><span class="tip-dot" style="background:${s.color}"></span><span>${escXml(s.name)}:</span><strong>${m.toFixed(2)} ± ${se.toFixed(2)}</strong></div>`;
      }).join('');
      tip.innerHTML = `<div class="tip-head">ZT ${ztStart}–${ztEnd} h (${phase})</div>${rowsHtml}`;
      tip.style.display = 'block';

      const rect = container.getBoundingClientRect();
      let left = e.clientX - rect.left + 14;
      let top = e.clientY - rect.top - 10;
      if (left + 210 > rect.width) left = e.clientX - rect.left - 220;
      if (top < 6) top = 6;
      tip.style.left = `${left}px`;
      tip.style.top = `${top}px`;
    });

    svg.addEventListener('mouseleave', () => {
      guide.style.display = 'none';
      tip.style.display = 'none';
    });
  }

  /**
   * Render Grouped Parameter Comparison Chart (Bar Mean±SEM or Boxplot + Individual Flies + Significance Brackets)
   */
  function renderComparisonChart(container, config) {
    const {
      groups, // [{ name, color, values: number[], flyIds: string[] }]
      statResult, // from DAMStats.compareGroups
      metricMeta,
      plotStyle = 'bar', // 'bar' | 'box'
      showBrackets = true,
      width = 720,
      height = 410
    } = config;

    if (!groups || groups.length === 0) {
      const msg = global.DAMI18n ? global.DAMI18n.t('chartNoGroupData') : 'No group data.';
      container.innerHTML = `<div class="chart-empty">${escXml(msg)}</div>`;
      return;
    }

    const statsByGroup = groups.map(g => Object.assign({}, g, { stats: global.DAMStats.summarize(g.values) }));

    // Determine significant pairwise brackets to draw
    const brackets = [];
    if (showBrackets && statResult && statResult.pairwise) {
      const idxMap = {};
      groups.forEach((g, idx) => { idxMap[g.name] = idx; });
      const pairs = statResult.pairwise
        .filter(pw => idxMap[pw.groupA] !== undefined && idxMap[pw.groupB] !== undefined)
        .filter(pw => groups.length === 2 || pw.p < 0.05) // Always show for 2 groups; show significant for >=3 groups
        .sort((a, b) => Math.abs(idxMap[a.groupB] - idxMap[a.groupA]) - Math.abs(idxMap[b.groupB] - idxMap[b.groupA]));
      for (const pw of pairs.slice(0, 6)) {
        const i1 = Math.min(idxMap[pw.groupA], idxMap[pw.groupB]);
        const i2 = Math.max(idxMap[pw.groupA], idxMap[pw.groupB]);
        brackets.push({ i1, i2, p: pw.p, stars: global.DAMStats.pStars(pw.p) });
      }
    }

    // Data max
    let dataMax = 0;
    for (const g of statsByGroup) {
      for (const v of g.values) if (isFinite(v) && v > dataMax) dataMax = v;
      if (isFinite(g.stats.mean + g.stats.sem) && g.stats.mean + g.stats.sem > dataMax) {
        dataMax = g.stats.mean + g.stats.sem;
      }
    }
    if (dataMax <= 0) dataMax = 10;

    const bracketHeadroom = brackets.length > 0 ? (0.12 + brackets.length * 0.11) : 0.10;
    const yTicks = niceTicks(0, dataMax * (1 + bracketHeadroom), 5);
    const yAxisMax = yTicks[yTicks.length - 1];

    const pad = { top: 44, right: 28, bottom: 62, left: 68 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const slotW = plotW / groups.length;
    const barW = Math.min(68, slotW * 0.48);
    const xCenter = (idx) => pad.left + (idx + 0.5) * slotW;
    const yToPx = (val) => pad.top + plotH - (Math.max(0, val) / yAxisMax) * plotH;

    const parts = [];
    parts.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" height="100%" class="dam-svg-chart" style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; background:#ffffff;">`);

    // Gridlines & Y ticks
    for (const tk of yTicks) {
      const y = yToPx(tk);
      parts.push(`<line x1="${pad.left}" y1="${y.toFixed(2)}" x2="${pad.left + plotW}" y2="${y.toFixed(2)}" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="${tk === 0 ? 'none' : '3,3'}" />`);
      parts.push(`<line x1="${pad.left - 5}" y1="${y.toFixed(2)}" x2="${pad.left}" y2="${y.toFixed(2)}" stroke="#475569" stroke-width="1.2" />`);
      parts.push(`<text x="${pad.left - 10}" y="${(y + 4).toFixed(2)}" text-anchor="end" font-size="11.5" fill="#475569">${tk}</text>`);
    }

    // Axes
    parts.push(`<line x1="${pad.left}" y1="${pad.top}" x2="${pad.left}" y2="${pad.top + plotH}" stroke="#334155" stroke-width="1.4" />`);
    parts.push(`<line x1="${pad.left}" y1="${pad.top + plotH}" x2="${pad.left + plotW}" y2="${pad.top + plotH}" stroke="#334155" stroke-width="1.4" />`);

    // Draw each group
    statsByGroup.forEach((g, gIdx) => {
      const cx = xCenter(gIdx);
      const st = g.stats;
      if (st.n > 0) {
        if (plotStyle === 'box') {
          const yQ1 = yToPx(st.q1);
          const yQ3 = yToPx(st.q3);
          const yMed = yToPx(st.median);
          const yMin = yToPx(st.min);
          const yMax = yToPx(st.max);
          // Whiskers
          parts.push(`<line x1="${cx}" y1="${yMax.toFixed(2)}" x2="${cx}" y2="${yQ3.toFixed(2)}" stroke="${g.color}" stroke-width="1.6" />`);
          parts.push(`<line x1="${cx}" y1="${yQ1.toFixed(2)}" x2="${cx}" y2="${yMin.toFixed(2)}" stroke="${g.color}" stroke-width="1.6" />`);
          parts.push(`<line x1="${cx - barW * 0.25}" y1="${yMax.toFixed(2)}" x2="${cx + barW * 0.25}" y2="${yMax.toFixed(2)}" stroke="${g.color}" stroke-width="1.6" />`);
          parts.push(`<line x1="${cx - barW * 0.25}" y1="${yMin.toFixed(2)}" x2="${cx + barW * 0.25}" y2="${yMin.toFixed(2)}" stroke="${g.color}" stroke-width="1.6" />`);
          // Box
          parts.push(`<rect x="${(cx - barW / 2).toFixed(2)}" y="${yQ3.toFixed(2)}" width="${barW.toFixed(2)}" height="${Math.max(1, yQ1 - yQ3).toFixed(2)}" fill="${hexToRgba(g.color, 0.22)}" stroke="${g.color}" stroke-width="2" rx="3" />`);
          // Median line
          parts.push(`<line x1="${(cx - barW / 2).toFixed(2)}" y1="${yMed.toFixed(2)}" x2="${(cx + barW / 2).toFixed(2)}" y2="${yMed.toFixed(2)}" stroke="#0f172a" stroke-width="2.4" />`);
        } else {
          // Bar (Mean) + SEM error bar
          const yMean = yToPx(st.mean);
          const h = Math.max(0, pad.top + plotH - yMean);
          parts.push(`<rect x="${(cx - barW / 2).toFixed(2)}" y="${yMean.toFixed(2)}" width="${barW.toFixed(2)}" height="${h.toFixed(2)}" fill="${hexToRgba(g.color, 0.24)}" stroke="${g.color}" stroke-width="2" rx="3" />`);
          // SEM error bar
          const yHi = yToPx(st.mean + st.sem);
          const yLo = yToPx(Math.max(0, st.mean - st.sem));
          parts.push(`<line x1="${cx}" y1="${yHi.toFixed(2)}" x2="${cx}" y2="${yLo.toFixed(2)}" stroke="#1e293b" stroke-width="1.8" />`);
          parts.push(`<line x1="${(cx - 8).toFixed(2)}" y1="${yHi.toFixed(2)}" x2="${(cx + 8).toFixed(2)}" y2="${yHi.toFixed(2)}" stroke="#1e293b" stroke-width="1.8" />`);
          parts.push(`<line x1="${(cx - 8).toFixed(2)}" y1="${yLo.toFixed(2)}" x2="${(cx + 8).toFixed(2)}" y2="${yLo.toFixed(2)}" stroke="#1e293b" stroke-width="1.8" />`);
        }

        // Individual fly scatter dots
        const jitterSpread = Math.min(20, barW * 0.34);
        g.values.forEach((v, vIdx) => {
          if (!isFinite(v)) return;
          const jx = cx + detJitter(gIdx * 1000 + vIdx * 17 + v) * jitterSpread;
          const jy = yToPx(v);
          const fid = g.flyIds ? g.flyIds[vIdx] : `Fly ${vIdx + 1}`;
          parts.push(`<circle class="fly-dot" data-fly="${escXml(fid)}" data-group="${escXml(g.name)}" data-val="${v.toFixed(2)}" cx="${jx.toFixed(2)}" cy="${jy.toFixed(2)}" r="3.6" fill="${g.color}" fill-opacity="0.82" stroke="#ffffff" stroke-width="0.9" style="cursor:pointer;" />`);
        });
      }

      // X Group label + n
      parts.push(`<text x="${cx.toFixed(2)}" y="${pad.top + plotH + 20}" text-anchor="middle" font-size="12" font-weight="600" fill="#1e293b">${escXml(g.name)}</text>`);
      parts.push(`<text x="${cx.toFixed(2)}" y="${pad.top + plotH + 36}" text-anchor="middle" font-size="10.5" fill="#64748b">n = ${st.n}</text>`);
    });

    // Statistical significance brackets
    if (brackets.length > 0) {
      const baseDataY = yToPx(dataMax);
      const stepPx = Math.min(26, Math.max(18, (baseDataY - pad.top - 10) / (brackets.length + 0.5)));
      brackets.forEach((br, idx) => {
        const y = Math.max(pad.top + 8, baseDataY - 14 - idx * stepPx);
        const x1 = xCenter(br.i1);
        const x2 = xCenter(br.i2);
        parts.push(`<path d="M${x1.toFixed(1)},${(y + 6).toFixed(1)} L${x1.toFixed(1)},${y.toFixed(1)} L${x2.toFixed(1)},${y.toFixed(1)} L${x2.toFixed(1)},${(y + 6).toFixed(1)}" fill="none" stroke="#334155" stroke-width="1.3" />`);
        const pFmt = global.DAMStats.formatP(br.p);
        const pExpr = pFmt.startsWith('<') ? `p ${pFmt}` : `p = ${pFmt}`;
        const label = br.stars === 'ns' ? `ns (${pExpr})` : `${br.stars} (${pExpr})`;
        parts.push(`<text x="${((x1 + x2) / 2).toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="${br.stars === 'ns' ? '400' : '700'}" fill="${br.stars === 'ns' ? '#64748b' : '#0f172a'}">${escXml(label)}</text>`);
      });
    }

    // Title & Y label
    const titleStr = global.DAMI18n ? global.DAMI18n.metricName(metricMeta) : metricMeta.en;
    parts.push(`<text x="${pad.left}" y="22" font-size="14.5" font-weight="600" fill="#0f172a">${escXml(titleStr)}</text>`);
    if (statResult && statResult.test && statResult.test !== '—') {
      const pFmt = global.DAMStats.formatP(statResult.p);
      const sub = `${statResult.test}: ${pFmt.startsWith('<') ? `p ${pFmt}` : `p = ${pFmt}`}`;
      parts.push(`<text x="${pad.left + plotW}" y="22" text-anchor="end" font-size="11" fill="#475569">${escXml(sub)}</text>`);
    }
    parts.push(`<text x="18" y="${pad.top + plotH / 2}" text-anchor="middle" font-size="12.5" font-weight="500" fill="#334155" transform="rotate(-90 18 ${pad.top + plotH / 2})">${escXml(metricMeta.en)} (${escXml(metricMeta.unit)})</text>`);

    parts.push(`</svg>`);
    container.innerHTML = parts.join('');

    // Wire scatter point tooltips
    let tip = container.querySelector('.chart-tooltip');
    if (!tip) {
      tip = document.createElement('div');
      tip.className = 'chart-tooltip';
      container.style.position = 'relative';
      container.appendChild(tip);
    }
    const svg = container.querySelector('svg');
    svg.addEventListener('mousemove', (e) => {
      const dot = e.target.closest('.fly-dot');
      if (!dot) { tip.style.display = 'none'; return; }
      const tr = global.DAMI18n ? global.DAMI18n.t : (k) => k;
      const mShort = global.DAMI18n ? global.DAMI18n.metricShort(metricMeta) : metricMeta.en;
      tip.innerHTML = `<div class="tip-head">${escXml(dot.dataset.fly)}</div><div class="tip-row"><span>${escXml(tr('tipGroupLabel'))}</span><strong>${escXml(dot.dataset.group)}</strong></div><div class="tip-row"><span>${escXml(mShort)}:</span><strong>${dot.dataset.val} ${escXml(metricMeta.unit)}</strong></div>`;
      tip.style.display = 'block';
      const rect = container.getBoundingClientRect();
      let left = e.clientX - rect.left + 12;
      if (left + 190 > rect.width) left = e.clientX - rect.left - 195;
      tip.style.left = `${left}px`;
      tip.style.top = `${Math.max(4, e.clientY - rect.top - 12)}px`;
    });
    svg.addEventListener('mouseleave', () => { tip.style.display = 'none'; });
  }

  /**
   * Render Individual Fly Sleepogram / Actogram Raster (Canvas/SVG hybrid using SVG for clean export)
   */
  function renderRasterChart(container, config) {
    const {
      flies,
      mode = 'sleep', // 'sleep' | 'activity'
      groupColors = {},
      sleepThresholdMin = 5,
      width = 860
    } = config;

    const tr = global.DAMI18n ? global.DAMI18n.t : (k) => k;
    if (!flies || flies.length === 0) {
      container.innerHTML = `<div class="chart-empty">${escXml(tr('chartNoChannelData'))}</div>`;
      return;
    }

    const rowH = 14;
    const pad = { top: 44, right: 24, bottom: 38, left: 130 };
    const plotW = width - pad.left - pad.right;
    const plotH = flies.length * rowH;
    const height = pad.top + plotH + pad.bottom;

    const N = Math.min(...flies.map(f => f.counts.length));
    const totalHours = N / 60;
    const lightFlags = flies[0].lightFlags;

    // Bin into 5-minute blocks for crisp fast SVG rendering (288 blocks per 24h)
    const blockMin = Math.max(1, Math.round(N / 288));
    const nBlocks = Math.ceil(N / blockMin);
    const blockW = plotW / nBlocks;

    const parts = [];
    parts.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; background:#ffffff; display:block;">`);

    parts.push(`<text x="${pad.left}" y="20" font-size="14" font-weight="600" fill="#0f172a">${escXml(mode === 'sleep' ? tr('rasterTitleSleep') : tr('rasterTitleAct'))}</text>`);
    parts.push(`<text x="${pad.left + plotW}" y="20" text-anchor="end" font-size="11" fill="#64748b">${escXml(mode === 'sleep' ? tr('rasterSubSleep', { th: sleepThresholdMin }) : tr('rasterSubAct'))}</text>`);

    // Photoperiod top bar
    if (lightFlags) {
      let b = 0;
      while (b < N) {
        const isDay = lightFlags[b] === 1;
        let e = b;
        while (e < N && (lightFlags[e] === 1) === isDay) e++;
        const x1 = pad.left + (b / N) * plotW;
        const x2 = pad.left + (e / N) * plotW;
        if (!isDay) {
          parts.push(`<rect x="${x1.toFixed(1)}" y="${pad.top}" width="${(x2 - x1).toFixed(1)}" height="${plotH}" fill="#f1f5f9" />`);
        }
        parts.push(`<rect x="${x1.toFixed(1)}" y="${pad.top - 12}" width="${(x2 - x1).toFixed(1)}" height="8" fill="${isDay ? '#fef3c7' : '#334155'}" stroke="#475569" stroke-width="0.6" />`);
        b = e;
      }
    }

    // Rows
    flies.forEach((fly, rIdx) => {
      const y = pad.top + rIdx * rowH;
      const gColor = groupColors[fly.group] || '#2563eb';
      const opacity = fly.excluded ? 0.35 : 1;

      // Group color pill + fly label
      parts.push(`<rect x="8" y="${y + 2}" width="6" height="${rowH - 4}" rx="1.5" fill="${gColor}" opacity="${opacity}" />`);
      const statusMark = fly.excluded ? tr('rasterExcludedMark') : (fly.suspectDead ? ' ⚠' : '');
      parts.push(`<text x="19" y="${y + rowH - 3.5}" font-size="10" fill="${fly.excluded ? '#94a3b8' : '#1e293b'}" text-decoration="${fly.excluded ? 'line-through' : 'none'}">${escXml(fly.flyId + statusMark)}</text>`);
      parts.push(`<line x1="${pad.left}" y1="${y + rowH}" x2="${pad.left + plotW}" y2="${y + rowH}" stroke="#e2e8f0" stroke-width="0.5" />`);

      // Draw blocks (merge consecutive runs for sleep mode for tiny SVG size)
      if (mode === 'sleep') {
        const sFlags = fly.sleepFlags;
        let t = 0;
        while (t < N) {
          if (sFlags[t] === 1) {
            let e = t;
            while (e < N && sFlags[e] === 1) e++;
            const x1 = pad.left + (t / N) * plotW;
            const x2 = pad.left + (e / N) * plotW;
            parts.push(`<rect x="${x1.toFixed(1)}" y="${y + 2}" width="${Math.max(1, x2 - x1).toFixed(1)}" height="${rowH - 4}" fill="${gColor}" opacity="${fly.excluded ? 0.25 : 0.85}" />`);
            t = e;
          } else {
            t++;
          }
        }
      } else {
        const counts = fly.counts;
        for (let blk = 0; blk < nBlocks; blk++) {
          const s = blk * blockMin;
          const e = Math.min(N, s + blockMin);
          let sum = 0;
          for (let t = s; t < e; t++) sum += counts[t];
          if (sum > 0) {
            const intensity = Math.min(1, sum / (blockMin * 12));
            const h = Math.max(2, intensity * (rowH - 3));
            const x = pad.left + blk * blockW;
            parts.push(`<rect x="${x.toFixed(1)}" y="${(y + rowH - 1.5 - h).toFixed(1)}" width="${Math.max(1.2, blockW - 0.3).toFixed(1)}" height="${h.toFixed(1)}" fill="${gColor}" opacity="${fly.excluded ? 0.25 : 0.9}" />`);
          }
        }
      }
    });

    // Frame & X ticks
    parts.push(`<rect x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}" fill="none" stroke="#94a3b8" stroke-width="1" />`);
    const stepH = totalHours <= 24 ? 3 : 6;
    for (let h = 0; h <= totalHours + 0.01; h += stepH) {
      const x = pad.left + (Math.min(h, totalHours) / totalHours) * plotW;
      parts.push(`<line x1="${x.toFixed(1)}" y1="${pad.top + plotH}" x2="${x.toFixed(1)}" y2="${pad.top + plotH + 5}" stroke="#475569" stroke-width="1" />`);
      parts.push(`<text x="${x.toFixed(1)}" y="${pad.top + plotH + 18}" text-anchor="middle" font-size="11" fill="#475569">ZT${h}</text>`);
    }

    parts.push(`</svg>`);
    container.innerHTML = parts.join('');
  }

  /**
   * Export an SVG element inside container to .svg file
   */
  function downloadSVG(container, filename) {
    const svg = container.querySelector('svg');
    if (!svg) return;
    const clone = svg.cloneNode(true);
    // Remove invisible hover helpers from export
    clone.querySelectorAll('.hover-zone, .hover-guide').forEach(el => el.remove());
    const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(clone);
    const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    triggerDownload(blob, filename.endsWith('.svg') ? filename : filename + '.svg');
  }

  /**
   * Export an SVG element inside container to high-DPI PNG (scale = 3 -> ~300 DPI print quality)
   */
  function downloadPNG(container, filename, scale) {
    const svg = container.querySelector('svg');
    if (!svg) return;
    const sc = scale || 3;
    const vb = svg.getAttribute('viewBox').split(/\s+/).map(Number);
    const w = vb[2] || 860;
    const h = vb[3] || 400;

    const clone = svg.cloneNode(true);
    clone.querySelectorAll('.hover-zone, .hover-guide').forEach(el => el.remove());
    clone.setAttribute('width', w);
    clone.setAttribute('height', h);

    const xml = new XMLSerializer().serializeToString(clone);
    const svg64 = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);

    const img = new Image();
    img.onload = function () {
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(w * sc);
      canvas.height = Math.round(h * sc);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(sc, sc);
      ctx.drawImage(img, 0, 0, w, h);
      canvas.toBlob((blob) => {
        if (blob) triggerDownload(blob, filename.endsWith('.png') ? filename : filename + '.png');
      }, 'image/png');
    };
    img.src = svg64;
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 100);
  }

  global.DAMCharts = {
    DEFAULT_PALETTE,
    renderProfileChart,
    renderComparisonChart,
    renderRasterChart,
    downloadSVG,
    downloadPNG,
    triggerDownload
  };
})(typeof window !== 'undefined' ? window : globalThis);
