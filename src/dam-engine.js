/**
 * DAM Assay Core Analysis Engine
 * Parses TriKinetics Drosophila Activity Monitor (DAM) files,
 * detects LD light cycles, slices analysis windows, and computes
 * sleep & locomotor metrics matching the lab's Excel workflow plus extensions.
 */
(function (global) {
  'use strict';

  const MONTHS = {
    jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
    jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11
  };

  /**
   * Parse TriKinetics date + time strings like "12 Jul 24" + "17:48:00"
   * or "2024-07-12" + "17:48:00"
   */
  function parseDamDateTime(dateStr, timeStr) {
    const tParts = (timeStr || '00:00:00').trim().split(':').map(Number);
    const hh = tParts[0] || 0;
    const mm = tParts[1] || 0;
    const ss = tParts[2] || 0;

    const d = (dateStr || '').trim();
    // Format: "12 Jul 24" or "12 Jul 2024"
    const m1 = d.match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{2,4})$/);
    if (m1) {
      const day = parseInt(m1[1], 10);
      const mon = MONTHS[m1[2].toLowerCase()];
      let yr = parseInt(m1[3], 10);
      if (yr < 100) yr += 2000;
      if (mon !== undefined) {
        return new Date(yr, mon, day, hh, mm, ss);
      }
    }
    // Format: YYYY-MM-DD or YYYY/MM/DD
    const m2 = d.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
    if (m2) {
      return new Date(parseInt(m2[1], 10), parseInt(m2[2], 10) - 1, parseInt(m2[3], 10), hh, mm, ss);
    }
    const fallback = new Date(`${d} ${timeStr}`);
    return isNaN(fallback.getTime()) ? new Date(2024, 0, 1, hh, mm, ss) : fallback;
  }

  function formatDateTime(dt) {
    if (!dt || isNaN(dt.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
  }

  function formatShortTime(dt) {
    if (!dt || isNaN(dt.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(dt.getMonth() + 1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
  }

  function formatTimeOnly(dt) {
    if (!dt || isNaN(dt.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
  }

  /**
   * Parse a TriKinetics Monitor*.txt raw file (tab or whitespace separated, 42 cols).
   * Also tolerates simple 33-col monitor tables (light + ch1..ch32).
   */
  function parseMonitorText(text, fileName) {
    const rawLines = text.split(/\r?\n/);
    const rows = [];
    let numChannels = 32;
    let format = 'trikinetics';

    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i].trim();
      if (!line) continue;
      const parts = line.split('\t');
      if (parts.length >= 42) {
        const idx = parseInt(parts[0], 10);
        if (isNaN(idx)) continue; // skip possible header
        const dateStr = parts[1].trim();
        const timeStr = parts[2].trim();
        const status = parseInt(parts[3], 10);
        const light = parseInt(parts[9], 10) > 0 ? 1 : 0;
        const dt = parseDamDateTime(dateStr, timeStr);
        const ch = new Int32Array(32);
        for (let c = 0; c < 32; c++) {
          const v = parseInt(parts[10 + c], 10);
          ch[c] = isNaN(v) ? 0 : v;
        }
        rows.push({
          index: idx,
          dateStr,
          timeStr,
          timestamp: dt,
          tsMs: dt.getTime(),
          status: isNaN(status) ? 1 : status,
          light,
          channels: ch
        });
      } else if (parts.length >= 33) {
        // Fallback: light + ch1..ch32 (like exported monitor sheet)
        const firstVal = Number(parts[0]);
        if (isNaN(firstVal)) continue;
        format = 'simple';
        const light = firstVal > 0 ? 1 : 0;
        const baseTs = new Date(2024, 0, 1, 10, 0, 0).getTime() + rows.length * 60000;
        const dt = new Date(baseTs);
        const ch = new Int32Array(32);
        for (let c = 0; c < 32; c++) {
          const v = parseInt(parts[1 + c], 10);
          ch[c] = isNaN(v) ? 0 : v;
        }
        rows.push({
          index: rows.length + 1,
          dateStr: 'Day 1',
          timeStr: formatTimeOnly(dt),
          timestamp: dt,
          tsMs: baseTs,
          status: 1,
          light,
          channels: ch
        });
      }
    }

    if (rows.length === 0) {
      const msg = global.DAMI18n
        ? global.DAMI18n.t('parseError', { file: fileName })
        : `No valid DAM rows found in "${fileName}".`;
      throw new Error(msg);
    }

    // Detect bin interval in minutes (usually 1 min)
    let binMinutes = 1;
    if (rows.length >= 2) {
      const diffMin = Math.round((rows[1].tsMs - rows[0].tsMs) / 60000);
      if (diffMin > 0 && diffMin <= 60) binMinutes = diffMin;
    }

    // Detect Light transitions
    const lightTransitions = detectLightTransitions(rows);
    const detectedDays = detectLDCycles(rows, lightTransitions, binMinutes);

    // Clean monitor label from filename
    const monitorName = fileName.replace(/\.[^.]+$/, '');

    return {
      id: monitorName + '_' + Math.random().toString(36).slice(2, 7),
      fileName,
      monitorName,
      customName: monitorName,
      dayOverride: 'global', // 'global' or 0-based detectedDays index
      format,
      numChannels,
      binMinutes,
      rows,
      startTime: rows[0].timestamp,
      endTime: rows[rows.length - 1].timestamp,
      totalMinutes: rows.length * binMinutes,
      lightTransitions,
      detectedDays
    };
  }

  /**
   * Detect 0->1 (Lights ON / Dawn) and 1->0 (Lights OFF / Dusk) transitions
   */
  function detectLightTransitions(rows) {
    const transitions = [];
    if (!rows.length) return transitions;
    for (let i = 1; i < rows.length; i++) {
      if (rows[i].light !== rows[i - 1].light) {
        transitions.push({
          rowIndex: i,
          from: rows[i - 1].light,
          to: rows[i].light,
          type: rows[i].light === 1 ? 'ON' : 'OFF',
          timestamp: rows[i].timestamp,
          label: `${rows[i].light === 1 ? 'Lights ON (ZT0)' : 'Lights OFF (ZT12)'} @ ${formatShortTime(rows[i].timestamp)}`
        });
      }
    }
    return transitions;
  }

  /**
   * Propose full 24h LD days starting at each Lights-ON (0->1) transition.
   * Also handles recordings that start already in light or have no transitions.
   */
  function detectLDCycles(rows, transitions, binMinutes) {
    const binsPerDay = Math.round(1440 / binMinutes);
    const days = [];
    const onIndices = transitions.filter(t => t.type === 'ON').map(t => t.rowIndex);

    for (let k = 0; k < onIndices.length; k++) {
      const startIdx = onIndices[k];
      // Check if we have a full 24h window (or at least 95% of 24h)
      const endIdx = Math.min(startIdx + binsPerDay, rows.length);
      const length = endIdx - startIdx;
      if (length >= binsPerDay) {
        days.push({
          dayNumber: days.length + 1,
          startIndex: startIdx,
          endIndex: startIdx + binsPerDay,
          isComplete: true,
          startTime: rows[startIdx].timestamp,
          endTime: rows[startIdx + binsPerDay - 1].timestamp,
          label: `Day ${days.length + 1} (${formatShortTime(rows[startIdx].timestamp)} → ${formatShortTime(rows[startIdx + binsPerDay - 1].timestamp)})`
        });
      }
    }

    // Fallback: if no complete LD day starting at 0->1, check if recording >= 1440 mins
    if (days.length === 0) {
      let startIdx = onIndices.length > 0 && (rows.length - onIndices[0]) >= Math.round(binsPerDay * 0.5)
        ? onIndices[0]
        : 0;
      const totalPossible = Math.max(1, Math.floor((rows.length - startIdx) / binsPerDay));
      for (let d = 0; d < totalPossible; d++) {
        const s = startIdx + d * binsPerDay;
        const e = Math.min(s + binsPerDay, rows.length);
        if (e - s >= 60) {
          days.push({
            dayNumber: d + 1,
            startIndex: s,
            endIndex: e,
            isComplete: (e - s) >= binsPerDay,
            startTime: rows[s].timestamp,
            endTime: rows[e - 1].timestamp,
            label: `Day ${d + 1} (${formatShortTime(rows[s].timestamp)} → ${formatShortTime(rows[e - 1].timestamp)}${(e - s) < binsPerDay ? (global.DAMI18n ? global.DAMI18n.t('incompleteDay') : ', <24h') : ''})`
          });
        }
      }
    }

    return days;
  }

  /**
   * Core Drosophila Sleep & Locomotor Computation for a single channel over a time slice.
   * Matches DAM_Example_File_Kofan_(2).xlsx definitions exactly:
   * - Sleep = contiguous immobility (count === 0) of >= sleepThresholdMin minutes (default 5)
   * - Every minute inside a >=5 min immobile run is marked sleep[t] = 1
   * - Latency of 1st sleep episode = 1-based minute index of first sleep bout start (or null if no sleep)
   * - Episode count = number of sleep bouts starting in the window (total / day / night)
   * - Total / Day / Night sleep & activity
   * - 1st 1h sleep, 1st 3h sleep, custom window sleep & activity
   * - Extra publication metrics: Mean/Max bout duration (total/day/night), Night sleep latency, Waking activity
   * - Binned 30-min (or custom bin size) sleep & locomotor arrays
   */
  function analyzeChannelSlice(counts, lightFlags, options) {
    const N = counts.length;
    const sleepThreshold = Math.max(1, options.sleepThresholdMin || 5);
    const binSize = options.profileBinMin || 30;
    const customStartMin = Math.max(0, Math.round((options.customWindowStartH || 0) * 60));
    const customEndMin = Math.min(N, Math.round((options.customWindowEndH || 1) * 60));

    // 1. Identify contiguous zero-activity bouts of length >= sleepThreshold
    const sleepFlags = new Uint8Array(N);
    const bouts = []; // { start (0-based), end (exclusive), duration, startMin1Based, phase: 'day'|'night' }

    let i = 0;
    while (i < N) {
      if (counts[i] === 0) {
        let j = i;
        while (j < N && counts[j] === 0) j++;
        const len = j - i;
        if (len >= sleepThreshold) {
          for (let k = i; k < j; k++) sleepFlags[k] = 1;
          bouts.push({
            start: i,
            end: j,
            startMin1Based: i + 1,
            duration: len,
            phase: lightFlags[i] === 1 ? 'day' : 'night'
          });
        }
        i = j;
      } else {
        i++;
      }
    }

    // 2. Compute minute-level sums (Day vs Night determined by lightFlags)
    let totalSleep = 0, daySleep = 0, nightSleep = 0;
    let totalActivity = 0, dayActivity = 0, nightActivity = 0;
    let dayMinutes = 0, nightMinutes = 0;
    let first1hSleep = 0, first3hSleep = 0;
    let first1hActivity = 0, first3hActivity = 0;
    let customWindowSleep = 0, customWindowActivity = 0;
    let firstNightIdx = -1;

    for (let t = 0; t < N; t++) {
      const c = counts[t];
      const s = sleepFlags[t];
      const isDay = lightFlags[t] === 1;

      totalActivity += c;
      totalSleep += s;

      if (isDay) {
        dayMinutes++;
        dayActivity += c;
        daySleep += s;
      } else {
        if (firstNightIdx === -1) firstNightIdx = t;
        nightMinutes++;
        nightActivity += c;
        nightSleep += s;
      }

      if (t < 60) {
        first1hSleep += s;
        first1hActivity += c;
      }
      if (t < 180) {
        first3hSleep += s;
        first3hActivity += c;
      }
      if (t >= customStartMin && t < customEndMin) {
        customWindowSleep += s;
        customWindowActivity += c;
      }
    }

    // 3. Bout metrics
    const numEpisodes = bouts.length;
    let dayEpisodes = 0, nightEpisodes = 0;
    let maxBoutDuration = 0, dayMaxBout = 0, nightMaxBout = 0;
    let totalBoutDurSum = 0, dayBoutDurSum = 0, nightBoutDurSum = 0;
    let nightLatency = null;

    for (let b = 0; b < bouts.length; b++) {
      const bt = bouts[b];
      totalBoutDurSum += bt.duration;
      if (bt.duration > maxBoutDuration) maxBoutDuration = bt.duration;

      if (bt.phase === 'day') {
        dayEpisodes++;
        dayBoutDurSum += bt.duration;
        if (bt.duration > dayMaxBout) dayMaxBout = bt.duration;
      } else {
        nightEpisodes++;
        nightBoutDurSum += bt.duration;
        if (bt.duration > nightMaxBout) nightMaxBout = bt.duration;
        if (nightLatency === null && firstNightIdx >= 0) {
          nightLatency = (bt.start - firstNightIdx) + 1;
        }
      }
    }

    const latency1stSleep = bouts.length > 0 ? bouts[0].startMin1Based : null;
    const meanBoutDuration = numEpisodes > 0 ? totalBoutDurSum / numEpisodes : 0;
    const dayMeanBoutDuration = dayEpisodes > 0 ? dayBoutDurSum / dayEpisodes : 0;
    const nightMeanBoutDuration = nightEpisodes > 0 ? nightBoutDurSum / nightEpisodes : 0;

    // Waking activity: beam breaks per waking minute (standard DAM metric)
    const wakingMinutes = N - totalSleep;
    const wakingActivity = wakingMinutes > 0 ? totalActivity / wakingMinutes : 0;

    // 4. Binned profiles (default 30 min -> 48 bins per 24h)
    const numBins = Math.ceil(N / binSize);
    const binnedSleep = new Float64Array(numBins);
    const binnedLocomotor = new Float64Array(numBins);
    const binnedLight = new Uint8Array(numBins);

    for (let bin = 0; bin < numBins; bin++) {
      const sIdx = bin * binSize;
      const eIdx = Math.min(sIdx + binSize, N);
      let sumS = 0, sumA = 0, sumL = 0;
      for (let t = sIdx; t < eIdx; t++) {
        sumS += sleepFlags[t];
        sumA += counts[t];
        sumL += lightFlags[t];
      }
      binnedSleep[bin] = sumS;
      binnedLocomotor[bin] = sumA;
      binnedLight[bin] = sumL >= (eIdx - sIdx) / 2 ? 1 : 0;
    }

    // 5. Dead-fly heuristic check
    // Check trailing inactivity (e.g. zero activity in last 12 hours or total activity == 0)
    const deadTailMinutes = Math.min(N, (options.deadFlyTailHours || 12) * 60);
    let tailActivity = 0;
    for (let t = N - deadTailMinutes; t < N; t++) tailActivity += counts[t];
    const minTotalAct = options.deadFlyMinActivity !== undefined ? options.deadFlyMinActivity : 10;

    let suspectDead = false;
    let deadReason = '';
    const tr = global.DAMI18n ? global.DAMI18n.t : (k) => k;
    if (totalActivity === 0) {
      suspectDead = true;
      deadReason = tr('deadZero');
    } else if (totalActivity < minTotalAct) {
      suspectDead = true;
      deadReason = tr('deadLow', { act: totalActivity, min: minTotalAct });
    } else if (deadTailMinutes >= 360 && tailActivity === 0) {
      suspectDead = true;
      deadReason = tr('deadTail', { h: Math.round(deadTailMinutes / 60) });
    }

    return {
      metrics: {
        totalSleep,
        daySleep,
        nightSleep,
        latency1stSleep,
        nightLatency,
        numEpisodes,
        dayEpisodes,
        nightEpisodes,
        meanBoutDuration,
        dayMeanBoutDuration,
        nightMeanBoutDuration,
        maxBoutDuration,
        first1hSleep,
        first3hSleep,
        customWindowSleep,
        totalActivity,
        dayActivity,
        nightActivity,
        wakingActivity,
        first1hActivity,
        customWindowActivity
      },
      sleepFlags,
      counts,
      lightFlags,
      bouts,
      binnedSleep,
      binnedLocomotor,
      binnedLight,
      dayMinutes,
      nightMinutes,
      suspectDead,
      deadReason
    };
  }

  /**
   * Build light flags array for a slice according to user settings:
   * - 'auto': use Monitor file's light column (0/1)
   * - 'fixed': first `dayDurationHours` hours are Day (1), remainder Night (0)
   */
  function buildLightFlags(rowsSlice, options) {
    const N = rowsSlice.length;
    const flags = new Uint8Array(N);
    if (options.lightMode === 'fixed') {
      const dayBins = Math.round((options.dayDurationHours || 12) * 60);
      for (let t = 0; t < N; t++) {
        flags[t] = (t % 1440) < dayBins ? 1 : 0;
      }
    } else {
      for (let t = 0; t < N; t++) {
        flags[t] = rowsSlice[t].light ? 1 : 0;
      }
    }
    return flags;
  }

  /**
   * Slice a monitor according to analysis config and analyze all 32 channels
   * Supports: single selected day, multi-day average, or custom start index + duration
   */
  function analyzeMonitor(monitor, channelMetaMap, options) {
    const binsPerDay = Math.round(1440 / (monitor.binMinutes || 1));
    const sliceMode = options.sliceMode || 'day'; // 'day' | 'avg_days' | 'manual'
    const daySlices = [];
    const displayName = (monitor.customName && monitor.customName.trim()) ? monitor.customName.trim() : monitor.monitorName;

    if (monitor.dayOverride !== undefined && monitor.dayOverride !== 'global' && monitor.detectedDays[monitor.dayOverride]) {
      const d = monitor.detectedDays[monitor.dayOverride];
      daySlices.push({
        label: `Day ${d.dayNumber}`,
        rows: monitor.rows.slice(d.startIndex, d.endIndex)
      });
    } else if (sliceMode === 'manual') {
      const startIdx = Math.max(0, Math.min(monitor.rows.length - 1, options.manualStartIndex || 0));
      const len = Math.max(60, Math.min(monitor.rows.length - startIdx, Math.round((options.durationHours || 24) * 60 / monitor.binMinutes)));
      daySlices.push({
        label: `Custom (${formatShortTime(monitor.rows[startIdx].timestamp)})`,
        rows: monitor.rows.slice(startIdx, startIdx + len)
      });
    } else if (sliceMode === 'avg_days') {
      const selectedDays = (options.selectedDayIndices && options.selectedDayIndices.length > 0)
        ? options.selectedDayIndices
        : monitor.detectedDays.map((_, idx) => idx);
      for (const dIdx of selectedDays) {
        const d = monitor.detectedDays[dIdx];
        if (d) {
          daySlices.push({
            label: `Day ${d.dayNumber}`,
            rows: monitor.rows.slice(d.startIndex, d.endIndex)
          });
        }
      }
    } else {
      // Single day
      const dIdx = Math.min(options.selectedDayIndex || 0, Math.max(0, monitor.detectedDays.length - 1));
      const d = monitor.detectedDays[dIdx];
      if (d) {
        daySlices.push({
          label: `Day ${d.dayNumber}`,
          rows: monitor.rows.slice(d.startIndex, d.endIndex)
        });
      }
    }

    if (daySlices.length === 0) {
      const end = Math.min(binsPerDay, monitor.rows.length);
      daySlices.push({ label: 'Slice 1', rows: monitor.rows.slice(0, end) });
    }

    const flyResults = [];

    for (let chIdx = 0; chIdx < 32; chIdx++) {
      const chNum = chIdx + 1;
      const metaKey = `${monitor.id}_ch${chNum}`;
      const meta = channelMetaMap[metaKey] || { group: 'Group 1', excluded: false, note: '' };

      // Analyze each day slice for this channel
      const perDay = daySlices.map(sl => {
        const counts = new Int32Array(sl.rows.length);
        for (let t = 0; t < sl.rows.length; t++) counts[t] = sl.rows[t].channels[chIdx];
        const lightFlags = buildLightFlags(sl.rows, options);
        return analyzeChannelSlice(counts, lightFlags, options);
      });

      // Combine across days (if single day, exact result; if multi-day average, average metrics & bins)
      let combined;
      if (perDay.length === 1) {
        combined = perDay[0];
      } else {
        const first = perDay[0];
        const metricKeys = Object.keys(first.metrics);
        const avgMetrics = {};
        for (const k of metricKeys) {
          const vals = perDay.map(p => p.metrics[k]).filter(v => v !== null && !isNaN(v));
          avgMetrics[k] = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
        }
        const nBins = Math.min(...perDay.map(p => p.binnedSleep.length));
        const avgBinSleep = new Float64Array(nBins);
        const avgBinLoco = new Float64Array(nBins);
        for (let b = 0; b < nBins; b++) {
          let sSum = 0, aSum = 0;
          for (const p of perDay) {
            sSum += p.binnedSleep[b];
            aSum += p.binnedLocomotor[b];
          }
          avgBinSleep[b] = sSum / perDay.length;
          avgBinLoco[b] = aSum / perDay.length;
        }
        const lastDay = perDay[perDay.length - 1];
        combined = {
          metrics: avgMetrics,
          sleepFlags: first.sleepFlags,
          counts: first.counts,
          lightFlags: first.lightFlags,
          bouts: first.bouts,
          binnedSleep: avgBinSleep,
          binnedLocomotor: avgBinLoco,
          binnedLight: first.binnedLight.slice(0, nBins),
          dayMinutes: first.dayMinutes,
          nightMinutes: first.nightMinutes,
          suspectDead: lastDay.suspectDead,
          deadReason: lastDay.deadReason
        };
      }

      const autoExcluded = options.autoExcludeDead && combined.suspectDead;

      flyResults.push({
        key: metaKey,
        monitorId: monitor.id,
        monitorName: displayName,
        rawMonitorName: monitor.monitorName,
        channel: chNum,
        channelLabel: `ch${chNum}`,
        flyId: `${displayName}-ch${chNum}`,
        group: meta.group || 'Group 1',
        excluded: Boolean(meta.excluded) || autoExcluded,
        manualExcluded: Boolean(meta.excluded),
        autoExcluded,
        suspectDead: combined.suspectDead,
        deadReason: combined.deadReason,
        note: meta.note || '',
        daysAveraged: perDay.length,
        metrics: combined.metrics,
        binnedSleep: combined.binnedSleep,
        binnedLocomotor: combined.binnedLocomotor,
        binnedLight: combined.binnedLight,
        sleepFlags: combined.sleepFlags,
        counts: combined.counts,
        lightFlags: combined.lightFlags
      });
    }

    return {
      monitorId: monitor.id,
      monitorName: displayName,
      rawFileName: monitor.fileName,
      sliceLabel: daySlices.map(s => s.label).join(' + '),
      sliceRows: daySlices[0].rows,
      lightFlags: buildLightFlags(daySlices[0].rows, options),
      flies: flyResults
    };
  }

  /**
   * Metric catalog with labels, units, and precision
   */
  const METRIC_CATALOG = [
    { key: 'totalSleep', label: '总睡眠时长', en: 'Total Sleep', unit: 'min', digits: 1, category: 'sleep', inTemplate: true },
    { key: 'daySleep', label: '白天睡眠', en: 'Day Sleep', unit: 'min', digits: 1, category: 'sleep', inTemplate: true },
    { key: 'nightSleep', label: '夜间睡眠', en: 'Night Sleep', unit: 'min', digits: 1, category: 'sleep', inTemplate: true },
    { key: 'latency1stSleep', label: '首次睡眠潜伏期', en: '1st Sleep Latency', unit: 'min', digits: 1, category: 'sleep', inTemplate: true },
    { key: 'nightLatency', label: '夜间入睡潜伏期', en: 'Night Sleep Latency', unit: 'min', digits: 1, category: 'sleep', inTemplate: false },
    { key: 'numEpisodes', label: '总睡眠片段数', en: 'Total Sleep Bouts', unit: 'bouts', digits: 1, category: 'bout', inTemplate: true },
    { key: 'dayEpisodes', label: '白天睡眠片段数', en: 'Day Sleep Bouts', unit: 'bouts', digits: 1, category: 'bout', inTemplate: true },
    { key: 'nightEpisodes', label: '夜间睡眠片段数', en: 'Night Sleep Bouts', unit: 'bouts', digits: 1, category: 'bout', inTemplate: true },
    { key: 'meanBoutDuration', label: '平均睡眠片段时长', en: 'Mean Bout Length', unit: 'min', digits: 1, category: 'bout', inTemplate: false },
    { key: 'dayMeanBoutDuration', label: '白天平均片段时长', en: 'Day Mean Bout Length', unit: 'min', digits: 1, category: 'bout', inTemplate: false },
    { key: 'nightMeanBoutDuration', label: '夜间平均片段时长', en: 'Night Mean Bout Length', unit: 'min', digits: 1, category: 'bout', inTemplate: false },
    { key: 'maxBoutDuration', label: '最长睡眠片段', en: 'Max Bout Length', unit: 'min', digits: 1, category: 'bout', inTemplate: false },
    { key: 'first1hSleep', label: '前 1h 睡眠', en: '1st 1h Sleep', unit: 'min', digits: 1, category: 'window', inTemplate: true },
    { key: 'first3hSleep', label: '前 3h 睡眠', en: '1st 3h Sleep', unit: 'min', digits: 1, category: 'window', inTemplate: true },
    { key: 'customWindowSleep', label: '自定义窗口睡眠', en: 'Custom Window Sleep', unit: 'min', digits: 1, category: 'window', inTemplate: false },
    { key: 'totalActivity', label: '总活动量', en: 'Total Activity', unit: 'counts', digits: 1, category: 'locomotor', inTemplate: true },
    { key: 'dayActivity', label: '白天活动量', en: 'Day Activity', unit: 'counts', digits: 1, category: 'locomotor', inTemplate: true },
    { key: 'nightActivity', label: '夜间活动量', en: 'Night Activity', unit: 'counts', digits: 1, category: 'locomotor', inTemplate: true },
    { key: 'wakingActivity', label: '清醒期活动率', en: 'Waking Activity', unit: 'counts/min', digits: 2, category: 'locomotor', inTemplate: false },
    { key: 'customWindowActivity', label: '自定义窗口活动量', en: 'Custom Window Activity', unit: 'counts', digits: 1, category: 'locomotor', inTemplate: true }
  ];

  global.DAMEngine = {
    parseDamDateTime,
    formatDateTime,
    formatShortTime,
    formatTimeOnly,
    parseMonitorText,
    detectLightTransitions,
    detectLDCycles,
    analyzeChannelSlice,
    analyzeMonitor,
    METRIC_CATALOG
  };
})(typeof window !== 'undefined' ? window : globalThis);
