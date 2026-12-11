/**
 * DAM Assay Analyzer — Main Application Controller (Bilingual EN/ZH, defaults to EN)
 */
(function () {
  'use strict';

  const PALETTE = window.DAMCharts.DEFAULT_PALETTE;
  const I18n = window.DAMI18n;
  const t = (k, p) => I18n.t(k, p);

  // ---- Application State ----
  const state = {
    monitors: [],
    groups: [
      { name: 'WT', color: PALETTE[0] },
      { name: 'Mutant', color: PALETTE[1] }
    ],
    activeBrushGroup: 'WT',
    channelMeta: {},
    options: {
      groupByFile: true,
      sliceMode: 'day',
      selectedDayIndex: 0,
      selectedDayIndices: [0],
      manualStartIndex: 0,
      durationHours: 24,
      lightMode: 'auto',
      dayDurationHours: 12,
      sleepThresholdMin: 5,
      profileBinMin: 30,
      customWindowStartH: 0,
      customWindowEndH: 1,
      autoExcludeDead: true,
      deadFlyMinActivity: 10,
      deadFlyTailHours: 12
    },
    ui: {
      activeTab: 'profiles',
      statMode: 'parametric',
      compareMetric: 'totalSleep',
      plotStyle: 'bar',
      showSEM: true,
      showIndividuals: false,
      showBrackets: true,
      rasterMode: 'sleep',
      tableGroupFilter: '__ALL__',
      tableOnlyActive: false,
      tableSortKey: 'channel',
      tableSortDir: 1
    },
    computed: {
      monitorAnalyses: [],
      allFlies: [],
      activeFlies: [],
      activeGroupNames: []
    }
  };

  // ---- DOM Helpers ----
  const $ = (id) => document.getElementById(id);

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  function copyToClipboard(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast(successMsg)).catch(() => fallbackCopy(text, successMsg));
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function fallbackCopy(text, successMsg) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); showToast(successMsg); } catch (e) { showToast(t('toastCopyFail')); }
    document.body.removeChild(ta);
  }

  function getGroupColor(groupName) {
    const found = state.groups.find(g => g.name === groupName);
    return found ? found.color : '#64748b';
  }

  function getGroupColorMap() {
    const map = {};
    state.groups.forEach(g => { map[g.name] = g.color; });
    return map;
  }

  // ---- Language Switcher ----
  function switchLanguage(lang) {
    I18n.setLang(lang);
    $('langToggle').querySelectorAll('.lang-opt').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.lang === I18n.getLang());
    });
    // Refresh dynamic dropdowns and views
    populateCompareMetricSelect();
    if (state.monitors.length > 0) {
      syncSlicingControlsFromMonitor(true);
      recomputeAndRender();
    } else {
      $('topbarStatus').innerHTML = `<span class="status-pill">${escHtml(t('noData'))}</span>`;
    }
  }

  function populateCompareMetricSelect() {
    const sel = $('selCompareMetric');
    const catalog = window.DAMEngine.METRIC_CATALOG;
    sel.innerHTML = '';
    catalog.forEach(m => {
      const opt = document.createElement('option');
      opt.value = m.key;
      opt.textContent = I18n.metricName(m);
      sel.appendChild(opt);
    });
    sel.value = state.ui.compareMetric;
  }

  // ---- Demo Data Generator (Realistic 2-day Drosophila LD recording for a single cohort) ----
  function generateSingleCohortDemoText(phenotype, seedStart) {
    const lines = [];
    const startTs = new Date(2024, 6, 12, 18, 0, 0).getTime();
    const totalMins = 3600;
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    let seed = seedStart || 4219;
    function rand() {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    }

    const isDrug = phenotype === 'drug';
    const restLeft = new Int32Array(32);

    for (let i = 0; i < totalMins; i++) {
      const dt = new Date(startTs + i * 60000);
      const dd = String(dt.getDate()).padStart(2, '0');
      const mon = monthNames[dt.getMonth()];
      const yy = String(dt.getFullYear()).slice(-2);
      const hh = dt.getHours();
      const mm = dt.getMinutes();
      const timeStr = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00`;
      const light = (hh >= 10 && hh < 22) ? 1 : 0;
      const zt = (hh - 10 + 24) % 24 + mm / 60;

      const mPeak = Math.exp(-Math.pow((zt - 0.8) / 1.4, 2));
      const ePeak = Math.exp(-Math.pow((zt - 11.2) / 1.5, 2));
      const siesta = Math.exp(-Math.pow((zt - 6.2) / 2.2, 2));

      const counts = new Array(32);
      for (let c = 0; c < 32; c++) {
        if (c === 31) { counts[c] = 0; continue; } // empty tube
        if (!isDrug && c === 30 && i > 1500) { counts[c] = 0; continue; } // died mid-assay

        if (restLeft[c] > 0) {
          restLeft[c]--;
          counts[c] = 0;
          continue;
        }

        let pSleepStart;
        if (light === 1) {
          pSleepStart = isDrug ? (0.014 + 0.028 * siesta) : (0.032 + 0.095 * siesta);
        } else {
          pSleepStart = isDrug ? 0.088 : 0.245;
        }
        if (rand() < pSleepStart * (1 - 0.65 * Math.max(mPeak, ePeak))) {
          const baseLen = light === 0 ? (isDrug ? 14 : 38) : (isDrug ? 8 : 16);
          restLeft[c] = Math.max(5, Math.round(baseLen * (0.5 + rand() * 1.3)));
          counts[c] = 0;
          continue;
        }

        const actRate = light === 1
          ? (isDrug ? 5.6 : 3.7) * (0.4 + 1.4 * Math.max(mPeak, ePeak))
          : (isDrug ? 2.5 : 0.9);
        counts[c] = rand() < 0.55 ? Math.round(rand() * actRate * 2.5) : 0;
      }

      lines.push(`${10001 + i}\t${dd} ${mon} ${yy}\t${timeStr}\t1\t0\t0\t0\t0\t0\t${light}\t${counts.join('\t')}`);
    }
    return lines.join('\n');
  }

  // ---- File Ingestion ----
  async function handleFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    let added = 0;
    for (const file of files) {
      try {
        const text = await file.text();
        addParsedMonitor(text, file.name);
        added++;
      } catch (err) {
        showToast(t('toastImportFail', { msg: err.message }));
      }
    }
    if (added > 0) {
      syncSlicingControlsFromMonitor(false);
      recomputeAndRender();
      showToast(t('toastImportOk', { n: added }));
    }
  }

  function ensureGroup(name, preferredColor) {
    let g = state.groups.find(item => item.name === name);
    if (!g) {
      const usedColors = new Set(state.groups.map(item => item.color.toLowerCase()));
      const nextColor = preferredColor || PALETTE.find(c => !usedColors.has(c.toLowerCase())) || PALETTE[state.groups.length % PALETTE.length];
      g = { name, color: nextColor };
      state.groups.push(g);
    }
    return g;
  }

  function pruneUnusedGroups() {
    if (state.monitors.length === 0) return;
    const used = new Set();
    state.monitors.forEach(m => {
      for (let ch = 1; ch <= 32; ch++) {
        const meta = state.channelMeta[`${m.id}_ch${ch}`];
        if (meta && meta.group) used.add(meta.group);
      }
    });
    const kept = state.groups.filter(g => used.has(g.name));
    if (kept.length > 0) {
      state.groups = kept;
      if (!state.groups.some(g => g.name === state.activeBrushGroup)) {
        state.activeBrushGroup = state.groups[0].name;
      }
    }
  }

  function makeUniqueMonitorName(baseName) {
    const existing = new Set(state.monitors.map(m => m.customName));
    if (!existing.has(baseName)) return baseName;
    let k = 2;
    while (existing.has(`${baseName}_${k}`)) k++;
    return `${baseName}_${k}`;
  }

  function addParsedMonitor(text, fileName, forcedGroupName) {
    const mon = window.DAMEngine.parseMonitorText(text, fileName);
    const desiredName = forcedGroupName || makeUniqueMonitorName(mon.monitorName);
    mon.customName = desiredName;
    state.monitors.push(mon);

    if (state.options.groupByFile || forcedGroupName) {
      ensureGroup(desiredName);
      for (let ch = 1; ch <= 32; ch++) {
        state.channelMeta[`${mon.id}_ch${ch}`] = {
          group: desiredName,
          excluded: false,
          note: ''
        };
      }
      pruneUnusedGroups();
      state.activeBrushGroup = desiredName;
    } else {
      const defaultG1 = state.groups[0] ? state.groups[0].name : 'Group 1';
      for (let ch = 1; ch <= 32; ch++) {
        const key = `${mon.id}_ch${ch}`;
        if (!state.channelMeta[key]) {
          state.channelMeta[key] = { group: defaultG1, excluded: false, note: '' };
        }
      }
    }
  }

  function renameMonitorDataset(monIdx, newNameRaw) {
    const mon = state.monitors[monIdx];
    if (!mon) return;
    const newName = (newNameRaw || '').trim();
    if (!newName || newName === mon.customName) {
      renderFileList();
      return;
    }
    const oldName = mon.customName;
    const oldGroupObj = state.groups.find(g => g.name === oldName);
    const oldColor = oldGroupObj ? oldGroupObj.color : undefined;
    mon.customName = newName;

    if (state.options.groupByFile) {
      // Check if any OTHER monitor still uses oldName
      const otherUsesOld = state.monitors.some((m, idx) => idx !== monIdx && m.customName === oldName);
      const existingTarget = state.groups.find(g => g.name === newName);

      if (!existingTarget) {
        if (!otherUsesOld && oldGroupObj) {
          // Rename in-place to preserve group order and color
          oldGroupObj.name = newName;
        } else {
          ensureGroup(newName, otherUsesOld ? undefined : oldColor);
        }
      }

      // Assign all 32 channels of this monitor to newName
      for (let ch = 1; ch <= 32; ch++) {
        const key = `${mon.id}_ch${ch}`;
        if (!state.channelMeta[key]) state.channelMeta[key] = { group: newName, excluded: false, note: '' };
        else state.channelMeta[key].group = newName;
      }
      if (state.activeBrushGroup === oldName) state.activeBrushGroup = newName;
      pruneUnusedGroups();
    }

    recomputeAndRender();
    showToast(t('toastGroupRenamed', { name: newName }));
  }

  function applyGroupByFileToAll() {
    state.monitors.forEach(m => {
      const grp = (m.customName && m.customName.trim()) ? m.customName.trim() : m.monitorName;
      ensureGroup(grp);
      for (let ch = 1; ch <= 32; ch++) {
        const k = `${m.id}_ch${ch}`;
        if (!state.channelMeta[k]) state.channelMeta[k] = { group: grp, excluded: false, note: '' };
        else state.channelMeta[k].group = grp;
      }
    });
    pruneUnusedGroups();
  }

  function syncSlicingControlsFromMonitor(preserveSelection) {
    const refMon = state.monitors[0];
    if (!refMon) return;

    const selDay = $('selDayIndex');
    selDay.innerHTML = '';
    refMon.detectedDays.forEach((d, idx) => {
      const opt = document.createElement('option');
      opt.value = idx;
      opt.textContent = d.label;
      selDay.appendChild(opt);
    });
    if (state.options.selectedDayIndex >= refMon.detectedDays.length) {
      state.options.selectedDayIndex = 0;
    }
    selDay.value = state.options.selectedDayIndex;

    const avgBox = $('avgDayCheckboxes');
    const prevSelected = preserveSelection ? new Set(state.options.selectedDayIndices) : null;
    avgBox.innerHTML = '';
    if (!preserveSelection) {
      state.options.selectedDayIndices = refMon.detectedDays.map((_, i) => i);
    }
    refMon.detectedDays.forEach((d, idx) => {
      const checked = prevSelected ? prevSelected.has(idx) : true;
      const lbl = document.createElement('label');
      lbl.className = 'checkbox-row';
      lbl.innerHTML = `<input type="checkbox" value="${idx}" ${checked ? 'checked' : ''} /><span>${escHtml(d.label)}</span>`;
      lbl.querySelector('input').addEventListener('change', () => {
        const list = Array.from(avgBox.querySelectorAll('input:checked')).map(el => parseInt(el.value, 10));
        state.options.selectedDayIndices = list.length > 0 ? list : [0];
        recomputeAndRender();
      });
      avgBox.appendChild(lbl);
    });

    const selManual = $('selManualStart');
    selManual.innerHTML = '';
    const candidateIndices = new Set([0]);
    refMon.lightTransitions.forEach(tr => candidateIndices.add(tr.rowIndex));
    for (let i = 0; i < refMon.rows.length; i += 30) candidateIndices.add(i);
    const sortedIdx = Array.from(candidateIndices).sort((a, b) => a - b);
    const transMap = {};
    refMon.lightTransitions.forEach(tr => { transMap[tr.rowIndex] = tr.type; });

    for (const idx of sortedIdx) {
      const r = refMon.rows[idx];
      const tag = transMap[idx] ? (transMap[idx] === 'ON' ? t('lightOnTag') : t('lightOffTag')) : '';
      const opt = document.createElement('option');
      opt.value = idx;
      opt.textContent = `#${idx + 1} | ${window.DAMEngine.formatShortTime(r.timestamp)} (Light=${r.light})${tag}`;
      selManual.appendChild(opt);
    }
    if (!preserveSelection && refMon.detectedDays.length > 0) {
      state.options.manualStartIndex = refMon.detectedDays[0].startIndex;
    }
    selManual.value = state.options.manualStartIndex;

    renderLightTimeline(refMon);
  }

  function renderLightTimeline(mon) {
    const box = $('lightTimelineBox');
    const bar = $('lightTimeline');
    const legend = $('lightTimelineLegend');
    if (!mon || !mon.rows.length) { box.style.display = 'none'; return; }
    box.style.display = 'block';

    const N = mon.rows.length;
    const segments = [];
    let i = 0;
    while (i < N) {
      const l = mon.rows[i].light;
      let j = i;
      while (j < N && mon.rows[j].light === l) j++;
      const pct = ((j - i) / N) * 100;
      const bg = l === 1 ? '#fde68a' : '#334155';
      const title = `${l === 1 ? t('lightSegOn') : t('lightSegOff')}: ${window.DAMEngine.formatShortTime(mon.rows[i].timestamp)} → ${window.DAMEngine.formatShortTime(mon.rows[j - 1].timestamp)} (${((j - i) * mon.binMinutes / 60).toFixed(1)}h)`;
      segments.push(`<div style="width:${pct}%; background:${bg};" title="${escHtml(title)}"></div>`);
      i = j;
    }
    bar.innerHTML = segments.join('');
    legend.innerHTML = `<span>${window.DAMEngine.formatShortTime(mon.startTime)}</span><span>${escHtml(t('detectedDaysLegend', { n: mon.detectedDays.length }))}</span><span>${window.DAMEngine.formatShortTime(mon.endTime)}</span>`;
  }

  // ---- Core Recompute Pipeline ----
  function recomputeAndRender() {
    const hasData = state.monitors.length > 0;
    $('welcomeView').style.display = hasData ? 'none' : 'block';
    $('workspaceView').style.display = hasData ? 'flex' : 'none';
    $('btnExportExcel').disabled = !hasData;
    $('btnExportPrism').disabled = !hasData;

    renderFileList();
    if (!hasData) {
      $('topbarStatus').innerHTML = `<span class="status-pill">${escHtml(t('noData'))}</span>`;
      return;
    }

    const monitorAnalyses = state.monitors.map(mon =>
      window.DAMEngine.analyzeMonitor(mon, state.channelMeta, state.options)
    );
    const allFlies = monitorAnalyses.flatMap(ma => ma.flies);
    const activeFlies = allFlies.filter(f => !f.excluded);

    const presentSet = new Set(activeFlies.map(f => f.group));
    const activeGroupNames = state.groups.map(g => g.name).filter(n => presentSet.has(n));
    for (const f of activeFlies) {
      if (!activeGroupNames.includes(f.group)) activeGroupNames.push(f.group);
    }

    state.computed = { monitorAnalyses, allFlies, activeFlies, activeGroupNames };

    renderTopStatus();
    renderKPIs();
    renderProfilesTab();
    renderStatsTab();
    renderChannelsTab();
    renderTableTab();
  }

  function renderFileList() {
    const el = $('fileList');
    const footer = $('fileListFooter');
    if (state.monitors.length === 0) {
      el.innerHTML = '';
      if (footer) footer.style.display = 'none';
      return;
    }
    if (footer) footer.style.display = 'block';

    el.innerHTML = state.monitors.map((m, idx) => {
      const col = getGroupColor(m.customName);
      const dayOpts = m.detectedDays.length > 1
        ? `<select class="file-day-select" data-mon-day="${idx}" title="Per-file day selection">
             <option value="global" ${m.dayOverride === 'global' ? 'selected' : ''}>${escHtml(t('fileDayGlobal'))}</option>
             ${m.detectedDays.map((d, di) => `<option value="${di}" ${m.dayOverride === di ? 'selected' : ''}>${escHtml(t('fileDayOption', { n: d.dayNumber }))}</option>`).join('')}
           </select>`
        : '';
      return `
        <div class="file-item">
          <div class="file-item-top">
            <input type="color" class="file-color-input" value="${col}" data-mon-color="${idx}" title="${escHtml(t('fileColorTitle'))}" />
            <input type="text" class="file-name-input" value="${escHtml(m.customName)}" data-mon-rename="${idx}" placeholder="${escHtml(t('phGroupName'))}" />
            <button class="btn btn-xs btn-danger-outline" data-remove-mon="${idx}" title="${escHtml(t('removeFileTitle'))}">✕</button>
          </div>
          <div class="file-item-bottom">
            <div class="file-item-meta" title="${escHtml(m.fileName)}">${escHtml(m.fileName)} · ${escHtml(t('fileMeta', { rows: m.rows.length, days: m.detectedDays.length }))}</div>
            ${dayOpts}
          </div>
        </div>
      `;
    }).join('');

    el.querySelectorAll('[data-mon-rename]').forEach(inp => {
      const idx = parseInt(inp.dataset.monRename, 10);
      inp.addEventListener('change', () => renameMonitorDataset(idx, inp.value));
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { inp.blur(); }
      });
    });

    el.querySelectorAll('[data-mon-color]').forEach(inp => {
      const idx = parseInt(inp.dataset.monColor, 10);
      inp.addEventListener('input', (e) => {
        const mon = state.monitors[idx];
        if (!mon) return;
        const g = ensureGroup(mon.customName);
        g.color = e.target.value;
        renderTopStatus();
        renderProfilesTab();
        renderStatsTab();
        renderChannelsTab();
        renderTableTab();
      });
    });

    el.querySelectorAll('[data-mon-day]').forEach(sel => {
      const idx = parseInt(sel.dataset.monDay, 10);
      sel.addEventListener('change', (e) => {
        const mon = state.monitors[idx];
        if (!mon) return;
        mon.dayOverride = e.target.value === 'global' ? 'global' : parseInt(e.target.value, 10);
        recomputeAndRender();
      });
    });

    el.querySelectorAll('[data-remove-mon]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.removeMon, 10);
        const removed = state.monitors[idx];
        state.monitors.splice(idx, 1);
        if (removed) {
          for (let ch = 1; ch <= 32; ch++) delete state.channelMeta[`${removed.id}_ch${ch}`];
        }
        pruneUnusedGroups();
        if (state.monitors.length > 0) syncSlicingControlsFromMonitor(true);
        recomputeAndRender();
      });
    });
  }

  function renderTopStatus() {
    const { allFlies, activeFlies, activeGroupNames } = state.computed;
    const deadCount = allFlies.filter(f => f.suspectDead).length;
    const exclCount = allFlies.length - activeFlies.length;
    $('topbarStatus').innerHTML = `
      <span class="status-pill">${escHtml(t('statusMonitors', { n: state.monitors.length }))}</span>
      <span class="status-pill good">${escHtml(t('statusActive', { active: activeFlies.length, total: allFlies.length }))}</span>
      <span class="status-pill">${escHtml(t('statusGroups', { n: activeGroupNames.length }))}</span>
      ${deadCount > 0 ? `<span class="status-pill warn">${escHtml(t('statusDead', { dead: deadCount, excl: exclCount }))}</span>` : ''}
    `;
  }

  function renderKPIs() {
    const { monitorAnalyses, allFlies, activeFlies, activeGroupNames } = state.computed;
    const sliceLabel = monitorAnalyses[0] ? monitorAnalyses[0].sliceLabel : '—';
    const dayH = monitorAnalyses[0] ? (monitorAnalyses[0].lightFlags.reduce((a, b) => a + b, 0) / 60).toFixed(1) : '—';
    const nightH = monitorAnalyses[0] ? ((monitorAnalyses[0].lightFlags.length - monitorAnalyses[0].lightFlags.reduce((a, b) => a + b, 0)) / 60).toFixed(1) : '—';

    const sleepSum = window.DAMStats.summarize(activeFlies.map(f => f.metrics.totalSleep));
    const actSum = window.DAMStats.summarize(activeFlies.map(f => f.metrics.totalActivity));

    $('kpiGrid').innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">${escHtml(t('kpiSlice'))}</div>
        <div class="kpi-val" style="font-size:15.5px; margin-top:6px;">${escHtml(sliceLabel)}</div>
        <div class="kpi-sub">${escHtml(t('kpiDayNight', { day: dayH, night: nightH }))}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${escHtml(t('kpiActiveN'))}</div>
        <div class="kpi-val">${activeFlies.length} <span style="font-size:13px; color:var(--text-muted); font-weight:500;">/ ${allFlies.length}</span></div>
        <div class="kpi-sub">${activeGroupNames.map(g => `${escHtml(g)}: ${activeFlies.filter(f => f.group === g).length}`).join(' · ') || escHtml(t('none'))}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${escHtml(t('kpiAvgSleep'))}</div>
        <div class="kpi-val">${isNaN(sleepSum.mean) ? '—' : sleepSum.mean.toFixed(1)} <span style="font-size:13px; font-weight:500;">min</span></div>
        <div class="kpi-sub">${escHtml(t('kpiSleepSub', { sem: isNaN(sleepSum.sem) ? '—' : sleepSum.sem.toFixed(1), th: state.options.sleepThresholdMin }))}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${escHtml(t('kpiAvgAct'))}</div>
        <div class="kpi-val">${isNaN(actSum.mean) ? '—' : actSum.mean.toFixed(0)} <span style="font-size:13px; font-weight:500;">counts</span></div>
        <div class="kpi-sub">${escHtml(t('kpiActSub', { sem: isNaN(actSum.sem) ? '—' : actSum.sem.toFixed(1) }))}</div>
      </div>
    `;
  }

  // ---- Tab 1: 30-min Sleep & Locomotor Profile Charts ----
  function buildProfileSeries(field) {
    const { activeFlies, activeGroupNames } = state.computed;
    if (!activeFlies.length) return { seriesList: [], binnedLight: null };

    const nBins = Math.min(...activeFlies.map(f => f[field].length));
    const binnedLight = activeFlies[0].binnedLight;
    const seriesList = activeGroupNames.map(gn => {
      const flies = activeFlies.filter(f => f.group === gn);
      const mean = new Float64Array(nBins);
      const sem = new Float64Array(nBins);
      for (let b = 0; b < nBins; b++) {
        const vals = flies.map(f => f[field][b]);
        const s = window.DAMStats.summarize(vals);
        mean[b] = isNaN(s.mean) ? 0 : s.mean;
        sem[b] = isNaN(s.sem) ? 0 : s.sem;
      }
      return {
        name: gn,
        color: getGroupColor(gn),
        n: flies.length,
        mean,
        sem,
        individuals: flies.map(f => f[field])
      };
    });
    return { seriesList, binnedLight };
  }

  function renderProfilesTab() {
    const binMin = state.options.profileBinMin;
    const sleepData = buildProfileSeries('binnedSleep');
    window.DAMCharts.renderProfileChart($('sleepProfileChart'), {
      seriesList: sleepData.seriesList,
      binnedLight: sleepData.binnedLight,
      binMinutes: binMin,
      title: `Sleep Profile (${binMin}-min bins, Mean ± SEM)`,
      yLabel: `Sleep (min / ${binMin} min)`,
      yFixedMax: binMin,
      showSEM: state.ui.showSEM,
      showIndividuals: state.ui.showIndividuals
    });

    const locoData = buildProfileSeries('binnedLocomotor');
    window.DAMCharts.renderProfileChart($('locoProfileChart'), {
      seriesList: locoData.seriesList,
      binnedLight: locoData.binnedLight,
      binMinutes: binMin,
      title: `Locomotor Activity Profile (${binMin}-min bins, Mean ± SEM)`,
      yLabel: `Activity (counts / ${binMin} min)`,
      yFixedMax: null,
      showSEM: state.ui.showSEM,
      showIndividuals: state.ui.showIndividuals
    });
  }

  // ---- Tab 2: Parameter Comparison & Statistical Tests ----
  function renderStatsTab() {
    const { activeFlies, activeGroupNames } = state.computed;
    const catalog = window.DAMEngine.METRIC_CATALOG;

    if ($('selCompareMetric').options.length === 0) {
      populateCompareMetricSelect();
    }
    $('selCompareMetric').value = state.ui.compareMetric;

    const metricMeta = catalog.find(m => m.key === state.ui.compareMetric) || catalog[0];
    const groupsData = activeGroupNames.map(gn => {
      const flies = activeFlies.filter(f => f.group === gn);
      return {
        name: gn,
        color: getGroupColor(gn),
        values: flies.map(f => f.metrics[metricMeta.key]),
        flyIds: flies.map(f => f.flyId)
      };
    });

    const statRes = window.DAMStats.compareGroups(groupsData, state.ui.statMode);

    window.DAMCharts.renderComparisonChart($('comparisonChart'), {
      groups: groupsData,
      statResult: statRes,
      metricMeta,
      plotStyle: state.ui.plotStyle,
      showBrackets: state.ui.showBrackets
    });

    const statPanel = $('statDetailsPanel');
    const overallStars = window.DAMStats.pStars(statRes.p);
    const overallSigClass = (statRes.p < 0.05) ? 'sig' : 'ns';
    const statValStr = isFinite(statRes.stat)
      ? `${statRes.test.includes('ANOVA') ? 'F' : (statRes.test.includes('Kruskal') ? 'H' : (statRes.test.includes('Mann') ? 'U' : 't'))} = ${statRes.stat.toFixed(3)}`
      : '';

    const pFmtOverall = window.DAMStats.formatP(statRes.p);
    const pOverallText = pFmtOverall.startsWith('<') ? `Overall p ${pFmtOverall}` : `Overall p = ${pFmtOverall}`;
    let html = `
      <div class="stat-banner">
        <div>
          <div style="font-weight:700; color:var(--text);">${escHtml(statRes.test)}</div>
          <div style="font-size:11.5px; color:var(--text-secondary);">${statRes.note ? escHtml(statRes.note) : `${statValStr} · ${pOverallText}`}</div>
        </div>
        ${overallStars ? `<span class="sig-badge ${overallSigClass}">${overallStars}</span>` : ''}
      </div>

      <div style="font-weight:700; font-size:12px; color:var(--text-secondary); margin-bottom:6px;">${escHtml(t('statDescHeader', { unit: metricMeta.unit }))}</div>
      <div class="table-wrap" style="margin-bottom:14px;">
        <table class="data-table">
          <thead><tr><th>${escHtml(t('thGroup'))}</th><th class="num">N</th><th class="num">Mean ± SEM</th><th class="num">SD</th><th class="num">Median (IQR)</th></tr></thead>
          <tbody>
            ${groupsData.map(g => {
              const s = window.DAMStats.summarize(g.values);
              return `<tr>
                <td><span class="tip-dot" style="background:${g.color}"></span><strong>${escHtml(g.name)}</strong></td>
                <td class="num">${s.n}</td>
                <td class="num">${isNaN(s.mean) ? '—' : `${s.mean.toFixed(metricMeta.digits)} ± ${s.sem.toFixed(metricMeta.digits)}`}</td>
                <td class="num">${isNaN(s.sd) ? '—' : s.sd.toFixed(metricMeta.digits)}</td>
                <td class="num">${isNaN(s.median) ? '—' : `${s.median.toFixed(metricMeta.digits)} (${(s.q3 - s.q1).toFixed(metricMeta.digits)})`}</td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;

    if (statRes.pairwise && statRes.pairwise.length > 0) {
      html += `
        <div style="font-weight:700; font-size:12px; color:var(--text-secondary); margin-bottom:6px;">${escHtml(t('statPairwiseHeader', { method: statRes.pairwise[0].method }))}</div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>${escHtml(t('thPair'))}</th><th class="num">${escHtml(t('thAdjP'))}</th><th class="num">${escHtml(t('thSig'))}</th></tr></thead>
            <tbody>
              ${statRes.pairwise.map(pw => {
                const st = window.DAMStats.pStars(pw.p);
                return `<tr>
                  <td>${escHtml(pw.groupA)} vs ${escHtml(pw.groupB)}</td>
                  <td class="num">${window.DAMStats.formatP(pw.p)}</td>
                  <td class="num"><span class="sig-badge ${pw.p < 0.05 ? 'sig' : 'ns'}">${st}</span></td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;
    }
    statPanel.innerHTML = html;

    const isZh = I18n.getLang() === 'zh';
    const sumRowsHtml = catalog.map(m => {
      const gD = activeGroupNames.map(gn => ({
        name: gn,
        values: activeFlies.filter(f => f.group === gn).map(f => f.metrics[m.key])
      }));
      const cmp = window.DAMStats.compareGroups(gD, state.ui.statMode);
      const st = window.DAMStats.pStars(cmp.p);
      const isSelected = m.key === state.ui.compareMetric;
      const metricCell = isZh
        ? `${escHtml(m.label)} <span style="color:var(--text-muted); font-size:11px;">${escHtml(m.en)}</span>`
        : `${escHtml(m.en)}`;
      return `<tr class="clickable" data-pick-metric="${m.key}" style="${isSelected ? 'background:#eff6ff; font-weight:600;' : ''}">
        <td>${metricCell}</td>
        <td>${escHtml(m.unit)}</td>
        ${gD.map(g => {
          const s = window.DAMStats.summarize(g.values);
          return `<td class="num">${isNaN(s.mean) ? '—' : `${s.mean.toFixed(m.digits)} ± ${s.sem.toFixed(m.digits)}`}</td>`;
        }).join('')}
        <td class="num">${window.DAMStats.formatP(cmp.p)}</td>
        <td class="num">${st ? `<span class="sig-badge ${cmp.p < 0.05 ? 'sig' : 'ns'}">${st}</span>` : '—'}</td>
      </tr>`;
    }).join('');

    $('allMetricsSummaryWrap').innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>${escHtml(t('thMetric'))}</th>
            <th>${escHtml(t('thUnit'))}</th>
            ${activeGroupNames.map(gn => `<th class="num"><span class="tip-dot" style="background:${getGroupColor(gn)}"></span>${escHtml(gn)}</th>`).join('')}
            <th class="num">Overall p</th>
            <th class="num">${escHtml(t('thSig'))}</th>
          </tr>
        </thead>
        <tbody>${sumRowsHtml}</tbody>
      </table>
    `;

    $('allMetricsSummaryWrap').querySelectorAll('[data-pick-metric]').forEach(tr => {
      tr.addEventListener('click', () => {
        state.ui.compareMetric = tr.dataset.pickMetric;
        renderStatsTab();
      });
    });
  }

  // ---- Tab 3: Channel Grouping & QC ----
  function renderChannelsTab() {
    const gBar = $('groupsBar');
    gBar.innerHTML = state.groups.map((g, idx) => {
      const count = state.computed.activeFlies.filter(f => f.group === g.name).length;
      const isActive = state.activeBrushGroup === g.name;
      return `
        <div class="group-chip ${isActive ? 'active-brush' : ''}" data-select-brush="${escHtml(g.name)}">
          <input type="color" value="${g.color}" data-group-color="${idx}" style="width:16px; height:16px; border:none; padding:0; background:none; cursor:pointer;" title="${escHtml(t('editColorTitle'))}" />
          <span>${escHtml(g.name)}</span>
          <span style="color:var(--text-muted); font-size:11px;">(n=${count})</span>
          ${state.groups.length > 1 ? `<span data-del-group="${idx}" style="color:var(--text-muted); margin-left:2px; padding:0 3px;" title="${escHtml(t('delGroupTitle'))}">×</span>` : ''}
        </div>
      `;
    }).join('');

    gBar.querySelectorAll('[data-select-brush]').forEach(el => {
      el.addEventListener('click', (e) => {
        if (e.target.tagName === 'INPUT' || e.target.dataset.delGroup !== undefined) return;
        state.activeBrushGroup = el.dataset.selectBrush;
        renderChannelsTab();
      });
    });

    gBar.querySelectorAll('[data-group-color]').forEach(inp => {
      inp.addEventListener('input', (e) => {
        const idx = parseInt(inp.dataset.groupColor, 10);
        state.groups[idx].color = e.target.value;
        recomputeAndRender();
      });
    });

    gBar.querySelectorAll('[data-del-group]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const idx = parseInt(btn.dataset.delGroup, 10);
        const removed = state.groups[idx].name;
        state.groups.splice(idx, 1);
        const fallback = state.groups[0].name;
        Object.keys(state.channelMeta).forEach(k => {
          if (state.channelMeta[k].group === removed) state.channelMeta[k].group = fallback;
        });
        if (state.activeBrushGroup === removed) state.activeBrushGroup = fallback;
        recomputeAndRender();
      });
    });

    const container = $('channelMatricesContainer');
    container.innerHTML = state.computed.monitorAnalyses.map(ma => `
      <div style="margin-bottom:18px;">
        <div style="font-weight:700; font-size:13px; margin-bottom:8px; display:flex; align-items:center; justify-content:space-between;">
          <span>${escHtml(ma.monitorName)} (${escHtml(ma.sliceLabel)})</span>
          <span style="font-size:11.5px; color:var(--text-muted);">${escHtml(t('matrixActiveCount', { active: ma.flies.filter(f => !f.excluded).length }))}</span>
        </div>
        <div class="channel-grid">
          ${ma.flies.map(f => {
            const gCol = getGroupColor(f.group);
            return `
              <div class="ch-card ${f.excluded ? 'excluded' : ''} ${f.suspectDead ? 'suspect-dead' : ''}" data-ch-key="${f.key}" title="${escHtml(f.deadReason || t('chCardTooltip'))}">
                <div class="ch-head">
                  <span class="ch-id">${f.channelLabel}</span>
                  <span class="ch-group-tag" style="background:${gCol}">${escHtml(f.group)}</span>
                </div>
                <div class="ch-stats">
                  <span>${escHtml(t('chSleepShort', { v: f.metrics.totalSleep.toFixed(0) }))}</span>
                  <span>${escHtml(t('chActShort', { v: f.metrics.totalActivity.toFixed(0) }))}</span>
                </div>
                ${f.suspectDead ? `<div class="ch-badge-dead">${escHtml(t('chBadgeDead'))}</div>` : ''}
                <div class="ch-actions">
                  <button class="btn btn-xs" data-toggle-excl="${f.key}" style="padding:1.5px 6px; font-size:10.5px;">${escHtml(f.excluded ? t('btnRestore') : t('btnExclude'))}</button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `).join('');

    container.querySelectorAll('.ch-card').forEach(card => {
      const key = card.dataset.chKey;
      card.addEventListener('click', (e) => {
        if (e.target.dataset.toggleExcl) return;
        if (!state.channelMeta[key]) state.channelMeta[key] = { group: state.activeBrushGroup, excluded: false };
        state.channelMeta[key].group = state.activeBrushGroup;
        recomputeAndRender();
      });
      card.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        toggleChannelExclusion(key);
      });
    });

    container.querySelectorAll('[data-toggle-excl]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleChannelExclusion(btn.dataset.toggleExcl);
      });
    });

    window.DAMCharts.renderRasterChart($('rasterChart'), {
      flies: state.computed.allFlies,
      mode: state.ui.rasterMode,
      groupColors: getGroupColorMap(),
      sleepThresholdMin: state.options.sleepThresholdMin
    });
  }

  function toggleChannelExclusion(key) {
    const fly = state.computed.allFlies.find(f => f.key === key);
    if (!state.channelMeta[key]) state.channelMeta[key] = { group: state.groups[0].name, excluded: false };
    if (fly && fly.autoExcluded && !state.channelMeta[key].excluded) {
      showToast(t('toastAutoExclHint'));
      return;
    }
    state.channelMeta[key].excluded = !state.channelMeta[key].excluded;
    recomputeAndRender();
  }

  // ---- Tab 4: Fly-level Detailed Table ----
  function renderTableTab() {
    const { allFlies } = state.computed;
    const sel = $('selTableGroupFilter');
    const prev = state.ui.tableGroupFilter;
    sel.innerHTML = `<option value="__ALL__">${escHtml(t('optAllGroups'))}</option>` +
      state.groups.map(g => `<option value="${escHtml(g.name)}">${escHtml(g.name)}</option>`).join('');
    sel.value = (prev === '__ALL__' || state.groups.some(g => g.name === prev)) ? prev : '__ALL__';

    let rows = allFlies.slice();
    if (state.ui.tableOnlyActive) rows = rows.filter(f => !f.excluded);
    if (sel.value !== '__ALL__') rows = rows.filter(f => f.group === sel.value);

    const sk = state.ui.tableSortKey;
    const sd = state.ui.tableSortDir;
    rows.sort((a, b) => {
      let va, vb;
      if (sk === 'flyId') { va = a.flyId; vb = b.flyId; return va.localeCompare(vb) * sd; }
      if (sk === 'group') { va = a.group; vb = b.group; return va.localeCompare(vb) * sd; }
      if (sk === 'channel') { va = a.channel; vb = b.channel; }
      else { va = a.metrics[sk]; vb = b.metrics[sk]; }
      const na = (va === null || isNaN(va)) ? -Infinity : va;
      const nb = (vb === null || isNaN(vb)) ? -Infinity : vb;
      return (na - nb) * sd;
    });

    const cols = [
      { key: 'totalSleep', tKey: 'colTotalSleep', digits: 0 },
      { key: 'daySleep', tKey: 'colDaySleep', digits: 0 },
      { key: 'nightSleep', tKey: 'colNightSleep', digits: 0 },
      { key: 'latency1stSleep', tKey: 'colLat1st', digits: 0 },
      { key: 'nightLatency', tKey: 'colLatNight', digits: 0 },
      { key: 'numEpisodes', tKey: 'colBouts', digits: 0 },
      { key: 'dayEpisodes', tKey: 'colDayBouts', digits: 0 },
      { key: 'nightEpisodes', tKey: 'colNightBouts', digits: 0 },
      { key: 'meanBoutDuration', tKey: 'colMeanBout', digits: 1 },
      { key: 'maxBoutDuration', tKey: 'colMaxBout', digits: 0 },
      { key: 'first1hSleep', tKey: 'colFirst1h', digits: 0 },
      { key: 'first3hSleep', tKey: 'colFirst3h', digits: 0 },
      { key: 'totalActivity', tKey: 'colTotalAct', digits: 0 },
      { key: 'dayActivity', tKey: 'colDayAct', digits: 0 },
      { key: 'nightActivity', tKey: 'colNightAct', digits: 0 },
      { key: 'wakingActivity', tKey: 'colWakingAct', digits: 2 },
      { key: 'customWindowActivity', tKey: 'colCustomAct', digits: 0 }
    ];

    const arrow = (k) => sk === k ? (sd === 1 ? ' ▲' : ' ▼') : '';
    const html = `
      <table class="data-table">
        <thead>
          <tr>
            <th class="sortable" data-sort="flyId">${escHtml(t('thFlyId'))}${arrow('flyId')}</th>
            <th class="sortable" data-sort="group">${escHtml(t('thGroup'))}${arrow('group')}</th>
            <th>${escHtml(t('thStatus'))}</th>
            ${cols.map(c => `<th class="num sortable" data-sort="${c.key}">${escHtml(t(c.tKey))}${arrow(c.key)}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${rows.map(f => `
            <tr class="${f.excluded ? 'row-excluded' : ''}">
              <td><strong>${escHtml(f.flyId)}</strong></td>
              <td><span class="tip-dot" style="background:${getGroupColor(f.group)}"></span>${escHtml(f.group)}</td>
              <td>${escHtml(f.excluded ? t('stExcluded') : (f.suspectDead ? t('stSuspect') : t('stActive')))}</td>
              ${cols.map(c => {
                const v = f.metrics[c.key];
                return `<td class="num">${(v === null || v === undefined || isNaN(v)) ? '—' : v.toFixed(c.digits)}</td>`;
              }).join('')}
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
    $('flyTableWrap').innerHTML = html;

    $('flyTableWrap').querySelectorAll('th.sortable').forEach(th => {
      th.addEventListener('click', () => {
        const k = th.dataset.sort;
        if (state.ui.tableSortKey === k) state.ui.tableSortDir *= -1;
        else { state.ui.tableSortKey = k; state.ui.tableSortDir = 1; }
        renderTableTab();
      });
    });
  }

  // ---- Event Wiring ----
  function initEvents() {
    // Initialize default language = English ('en')
    I18n.setLang('en');

    // Language toggle buttons
    $('langToggle').querySelectorAll('.lang-opt').forEach(btn => {
      btn.addEventListener('click', () => {
        if (btn.dataset.lang !== I18n.getLang()) {
          switchLanguage(btn.dataset.lang);
        }
      });
    });

    // File input & dropzone
    const openPicker = () => $('fileInput').click();
    $('btnImport').addEventListener('click', openPicker);
    $('btnWelcomeImport').addEventListener('click', openPicker);
    $('btnAddMoreFiles').addEventListener('click', openPicker);
    $('dropzone').addEventListener('click', openPicker);
    $('fileInput').addEventListener('change', (e) => {
      handleFiles(e.target.files);
      e.target.value = '';
    });

    $('chkGroupByFile').addEventListener('change', (e) => {
      state.options.groupByFile = e.target.checked;
      if (state.options.groupByFile && state.monitors.length > 0) {
        applyGroupByFileToAll();
        recomputeAndRender();
      }
    });

    // Global drag-and-drop
    let dragDepth = 0;
    window.addEventListener('dragenter', (e) => {
      e.preventDefault();
      dragDepth++;
      $('dragOverlay').classList.add('visible');
    });
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('dragleave', () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) $('dragOverlay').classList.remove('visible');
    });
    window.addEventListener('drop', (e) => {
      e.preventDefault();
      dragDepth = 0;
      $('dragOverlay').classList.remove('visible');
      if (e.dataTransfer && e.dataTransfer.files) handleFiles(e.dataTransfer.files);
    });

    // Demo loader (2 separate Monitor files: Control vs Drug 10mM)
    const loadDemo = () => {
      state.monitors = [];
      state.channelMeta = {};
      state.groups = [
        { name: 'Control', color: PALETTE[0] },
        { name: 'Drug 10mM', color: PALETTE[1] }
      ];
      state.options.groupByFile = true;
      $('chkGroupByFile').checked = true;
      addParsedMonitor(generateSingleCohortDemoText('control', 4219), 'Monitor1_Control.txt', 'Control');
      addParsedMonitor(generateSingleCohortDemoText('drug', 8821), 'Monitor2_Drug10mM.txt', 'Drug 10mM');
      syncSlicingControlsFromMonitor(false);
      recomputeAndRender();
      showToast(t('toastDemoLoaded'));
    };
    $('btnLoadDemo').addEventListener('click', loadDemo);
    $('btnWelcomeDemo').addEventListener('click', loadDemo);

    // Slice mode segmented control
    $('sliceModeControl').querySelectorAll('.seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.mode;
        state.options.sliceMode = mode;
        $('sliceModeControl').querySelectorAll('.seg-btn').forEach(b => b.classList.toggle('active', b === btn));
        $('sliceDayPanel').style.display = mode === 'day' ? 'block' : 'none';
        $('sliceAvgPanel').style.display = mode === 'avg_days' ? 'block' : 'none';
        $('sliceManualPanel').style.display = mode === 'manual' ? 'block' : 'none';
        recomputeAndRender();
      });
    });

    $('selDayIndex').addEventListener('change', (e) => {
      state.options.selectedDayIndex = parseInt(e.target.value, 10) || 0;
      recomputeAndRender();
    });
    $('selManualStart').addEventListener('change', (e) => {
      state.options.manualStartIndex = parseInt(e.target.value, 10) || 0;
      recomputeAndRender();
    });
    $('inpManualDuration').addEventListener('change', (e) => {
      state.options.durationHours = Math.max(1, parseFloat(e.target.value) || 24);
      recomputeAndRender();
    });
    $('selLightMode').addEventListener('change', (e) => {
      state.options.lightMode = e.target.value;
      $('fixedDayHoursRow').style.display = e.target.value === 'fixed' ? 'block' : 'none';
      recomputeAndRender();
    });
    $('inpDayHours').addEventListener('change', (e) => {
      state.options.dayDurationHours = Math.max(1, Math.min(23, parseFloat(e.target.value) || 12));
      recomputeAndRender();
    });

    // Analysis parameter inputs
    $('inpSleepThresh').addEventListener('change', (e) => {
      state.options.sleepThresholdMin = Math.max(1, parseInt(e.target.value, 10) || 5);
      recomputeAndRender();
    });
    $('selBinMin').addEventListener('change', (e) => {
      state.options.profileBinMin = parseInt(e.target.value, 10) || 30;
      recomputeAndRender();
    });
    $('inpCustomStart').addEventListener('change', (e) => {
      state.options.customWindowStartH = Math.max(0, parseFloat(e.target.value) || 0);
      recomputeAndRender();
    });
    $('inpCustomEnd').addEventListener('change', (e) => {
      state.options.customWindowEndH = Math.max(0.5, parseFloat(e.target.value) || 1);
      recomputeAndRender();
    });
    $('chkAutoExcludeDead').addEventListener('change', (e) => {
      state.options.autoExcludeDead = e.target.checked;
      recomputeAndRender();
    });
    $('inpDeadMinAct').addEventListener('change', (e) => {
      state.options.deadFlyMinActivity = Math.max(0, parseInt(e.target.value, 10) || 0);
      recomputeAndRender();
    });
    $('inpDeadTailH').addEventListener('change', (e) => {
      state.options.deadFlyTailHours = Math.max(0, parseInt(e.target.value, 10) || 0);
      recomputeAndRender();
    });
    $('selStatMode').addEventListener('change', (e) => {
      state.ui.statMode = e.target.value;
      renderStatsTab();
    });

    // Main Tabs
    $('tabsBar').querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab;
        state.ui.activeTab = tab;
        $('tabsBar').querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b === btn));
        document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === `tab-${tab}`));
      });
    });

    // Chart options & exports
    $('chkShowSEM').addEventListener('change', (e) => { state.ui.showSEM = e.target.checked; renderProfilesTab(); });
    $('chkShowInd').addEventListener('change', (e) => { state.ui.showIndividuals = e.target.checked; renderProfilesTab(); });
    $('btnSleepSVG').addEventListener('click', () => window.DAMCharts.downloadSVG($('sleepProfileChart'), 'DAM_Sleep_Profile.svg'));
    $('btnSleepPNG').addEventListener('click', () => window.DAMCharts.downloadPNG($('sleepProfileChart'), 'DAM_Sleep_Profile_300dpi.png', 3));
    $('btnLocoSVG').addEventListener('click', () => window.DAMCharts.downloadSVG($('locoProfileChart'), 'DAM_Locomotor_Profile.svg'));
    $('btnLocoPNG').addEventListener('click', () => window.DAMCharts.downloadPNG($('locoProfileChart'), 'DAM_Locomotor_Profile_300dpi.png', 3));

    $('selCompareMetric').addEventListener('change', (e) => { state.ui.compareMetric = e.target.value; renderStatsTab(); });
    $('selPlotStyle').addEventListener('change', (e) => { state.ui.plotStyle = e.target.value; renderStatsTab(); });
    $('chkShowBrackets').addEventListener('change', (e) => { state.ui.showBrackets = e.target.checked; renderStatsTab(); });
    $('btnCompSVG').addEventListener('click', () => window.DAMCharts.downloadSVG($('comparisonChart'), `DAM_${state.ui.compareMetric}.svg`));
    $('btnCompPNG').addEventListener('click', () => window.DAMCharts.downloadPNG($('comparisonChart'), `DAM_${state.ui.compareMetric}_300dpi.png`, 3));

    $('selRasterMode').addEventListener('change', (e) => { state.ui.rasterMode = e.target.value; renderChannelsTab(); });
    $('btnRasterSVG').addEventListener('click', () => window.DAMCharts.downloadSVG($('rasterChart'), `DAM_${state.ui.rasterMode}_Raster.svg`));
    $('btnRasterPNG').addEventListener('click', () => window.DAMCharts.downloadPNG($('rasterChart'), `DAM_${state.ui.rasterMode}_Raster.png`, 2));

    // Prism Clipboard copies
    $('btnCopySleepPrism').addEventListener('click', () => {
      const tsv = window.DAMExporters.buildPrismProfileTSV(state.computed.activeFlies, state.computed.activeGroupNames, 'binnedSleep', state.options.profileBinMin);
      copyToClipboard(tsv, t('toastCopiedSleepPrism'));
    });
    $('btnCopyLocoPrism').addEventListener('click', () => {
      const tsv = window.DAMExporters.buildPrismProfileTSV(state.computed.activeFlies, state.computed.activeGroupNames, 'binnedLocomotor', state.options.profileBinMin);
      copyToClipboard(tsv, t('toastCopiedLocoPrism'));
    });
    $('btnCopyMetricPrism').addEventListener('click', () => {
      const tsv = window.DAMExporters.buildPrismParameterTSV(state.computed.activeFlies, state.computed.activeGroupNames, state.ui.compareMetric);
      copyToClipboard(tsv, t('toastCopiedMetricPrism'));
    });

    // Group management & presets
    $('btnAddGroup').addEventListener('click', () => {
      const name = $('inpNewGroup').value.trim();
      if (!name) return;
      if (state.groups.some(g => g.name === name)) { showToast(t('toastGroupExists')); return; }
      const color = PALETTE[state.groups.length % PALETTE.length];
      state.groups.push({ name, color });
      state.activeBrushGroup = name;
      $('inpNewGroup').value = '';
      renderChannelsTab();
    });

    $('btnPresetSplit2').addEventListener('click', () => {
      while (state.groups.length < 2) {
        state.groups.push({ name: `Group ${state.groups.length + 1}`, color: PALETTE[state.groups.length % PALETTE.length] });
      }
      state.monitors.forEach(m => {
        for (let ch = 1; ch <= 32; ch++) {
          const k = `${m.id}_ch${ch}`;
          if (!state.channelMeta[k]) state.channelMeta[k] = { excluded: false };
          state.channelMeta[k].group = ch <= 16 ? state.groups[0].name : state.groups[1].name;
        }
      });
      recomputeAndRender();
      showToast(t('toastPresetSplit2', { g1: state.groups[0].name, g2: state.groups[1].name }));
    });

    $('btnPresetSplit4').addEventListener('click', () => {
      while (state.groups.length < 4) {
        state.groups.push({ name: `Group ${state.groups.length + 1}`, color: PALETTE[state.groups.length % PALETTE.length] });
      }
      state.monitors.forEach(m => {
        for (let ch = 1; ch <= 32; ch++) {
          const k = `${m.id}_ch${ch}`;
          if (!state.channelMeta[k]) state.channelMeta[k] = { excluded: false };
          state.channelMeta[k].group = state.groups[Math.floor((ch - 1) / 8)].name;
        }
      });
      recomputeAndRender();
      showToast(t('toastPresetSplit4'));
    });

    $('btnPresetAllG1').addEventListener('click', () => {
      const g1 = state.groups[0].name;
      state.monitors.forEach(m => {
        for (let ch = 1; ch <= 32; ch++) {
          const k = `${m.id}_ch${ch}`;
          if (!state.channelMeta[k]) state.channelMeta[k] = { excluded: false };
          state.channelMeta[k].group = g1;
        }
      });
      recomputeAndRender();
      showToast(t('toastPresetAllG1', { g1 }));
    });

    $('btnResetExclusions').addEventListener('click', () => {
      Object.keys(state.channelMeta).forEach(k => { state.channelMeta[k].excluded = false; });
      recomputeAndRender();
      showToast(t('toastResetExcl'));
    });

    // Save / Load Group Template JSON
    $('btnSaveConfig').addEventListener('click', () => {
      const perChannel = {};
      if (state.monitors[0]) {
        const mId = state.monitors[0].id;
        for (let ch = 1; ch <= 32; ch++) {
          const meta = state.channelMeta[`${mId}_ch${ch}`];
          if (meta) perChannel[ch] = { group: meta.group, excluded: meta.excluded };
        }
      }
      const payload = JSON.stringify({ groups: state.groups, channelTemplate: perChannel }, null, 2);
      const blob = new Blob([payload], { type: 'application/json' });
      window.DAMCharts.triggerDownload(blob, 'DAM_Group_Template.json');
      showToast(t('toastConfigSaved'));
    });

    $('btnLoadConfig').addEventListener('click', () => $('configInput').click());
    $('configInput').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try {
        const cfg = JSON.parse(await f.text());
        if (Array.isArray(cfg.groups) && cfg.groups.length > 0) {
          state.groups = cfg.groups;
          state.activeBrushGroup = cfg.groups[0].name;
        }
        if (cfg.channelTemplate) {
          state.monitors.forEach(m => {
            for (let ch = 1; ch <= 32; ch++) {
              if (cfg.channelTemplate[ch]) {
                state.channelMeta[`${m.id}_ch${ch}`] = Object.assign({}, cfg.channelTemplate[ch]);
              }
            }
          });
        }
        recomputeAndRender();
        showToast(t('toastConfigLoaded'));
      } catch (err) {
        showToast(t('toastConfigInvalid'));
      }
      e.target.value = '';
    });

    // Table filters & copy
    $('selTableGroupFilter').addEventListener('change', (e) => {
      state.ui.tableGroupFilter = e.target.value;
      renderTableTab();
    });
    $('chkTableOnlyActive').addEventListener('change', (e) => {
      state.ui.tableOnlyActive = e.target.checked;
      renderTableTab();
    });
    $('btnCopyTableTSV').addEventListener('click', () => {
      const catalog = window.DAMEngine.METRIC_CATALOG;
      const header = ['Fly_ID', 'Group', 'Included', ...catalog.map(m => m.en)];
      const lines = [header.join('\t')];
      for (const f of state.computed.allFlies) {
        if (state.ui.tableOnlyActive && f.excluded) continue;
        lines.push([f.flyId, f.group, f.excluded ? 'No' : 'Yes', ...catalog.map(m => {
          const v = f.metrics[m.key];
          return (v === null || v === undefined || isNaN(v)) ? '' : v.toFixed(m.digits);
        })].join('\t'));
      }
      copyToClipboard(lines.join('\n'), t('toastCopiedTable'));
    });

    // Topbar Excel / Prism Export buttons
    const getExportCtx = () => ({
      activeFlies: state.computed.activeFlies,
      allFlies: state.computed.allFlies,
      groupNames: state.computed.activeGroupNames,
      options: state.options,
      statMode: state.ui.statMode,
      monitorAnalyses: state.computed.monitorAnalyses
    });

    $('btnExportExcel').addEventListener('click', () => {
      window.DAMExporters.exportStandardExcel(getExportCtx());
      showToast(t('toastExportExcel'));
    });
    $('btnExportPrism').addEventListener('click', () => {
      window.DAMExporters.exportPrismExcel(getExportCtx());
      showToast(t('toastExportPrism'));
    });
  }

  document.addEventListener('DOMContentLoaded', initEvents);
})();
