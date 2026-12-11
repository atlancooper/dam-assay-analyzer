/**
 * Zero-Dependency Pure-JS Native .xlsx (OpenXML) & GraphPad Prism Exporter
 * Generates genuine, clean, styled multi-sheet Excel workbooks completely offline
 * (no external CDN, no SheetJS bloat, works over file://).
 */
(function (global) {
  'use strict';

  // ---- CRC32 & Pure-JS ZIP Writer (Store method, 100% compatible with Excel/WPS/Numbers) ----

  const CRC_TABLE = (() => {
    const tbl = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      }
      tbl[n] = c >>> 0;
    }
    return tbl;
  })();

  function crc32(bytes) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  const encoder = new TextEncoder();

  function buildZip(files) {
    // files: [{ name: string, data: string | Uint8Array }]
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const file of files) {
      const nameBytes = encoder.encode(file.name);
      const dataBytes = typeof file.data === 'string' ? encoder.encode(file.data) : file.data;
      const crc = crc32(dataBytes);
      const size = dataBytes.length;

      // Local file header (30 bytes + name)
      const lh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true); // version needed
      lv.setUint16(6, 0x0800, true); // UTF-8 flag
      lv.setUint16(8, 0, true); // compression: store
      lv.setUint16(10, 0, true); // mod time
      lv.setUint16(12, 0x5421, true); // mod date
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);

      localParts.push(lh, dataBytes);

      // Central directory header (46 bytes + name)
      const ch = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0x5421, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);

      centralParts.push(ch);
      offset += lh.length + dataBytes.length;
    }

    const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...localParts, ...centralParts, eocd], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
  }

  // ---- OpenXML SpreadsheetML Builder ----

  function xmlEscape(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function colLetters(idx0) {
    let n = idx0 + 1;
    let s = '';
    while (n > 0) {
      const rem = (n - 1) % 26;
      s = String.fromCharCode(65 + rem) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function sanitizeSheetName(name) {
    return String(name || 'Sheet')
      .replace(/[\\/*?:\[\]]/g, '_')
      .slice(0, 31);
  }

  function buildSheetXml(rows, options) {
    const freezeTop = options && options.freezeTop !== false;
    const headerRows = (options && options.headerRows) || 1;

    // Estimate column widths
    const colWidths = [];
    const sampleLimit = Math.min(rows.length, 80);
    for (let r = 0; r < sampleLimit; r++) {
      const row = rows[r];
      if (!row) continue;
      for (let c = 0; c < row.length; c++) {
        const v = row[c];
        const len = v == null ? 0 : String(v).length;
        colWidths[c] = Math.max(colWidths[c] || 9, Math.min(32, len + 3));
      }
    }

    const colsXml = colWidths.length > 0
      ? `<cols>${colWidths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
      : '';

    const sheetViews = freezeTop
      ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${headerRows}" topLeftCell="A${headerRows + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
      : `<sheetViews><sheetView workbookViewId="0"/></sheetViews>`;

    const rowChunks = [];
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      if (!row || row.length === 0) continue;
      const rNum = r + 1;
      const isHeader = r < headerRows;
      const cells = [];
      for (let c = 0; c < row.length; c++) {
        const val = row[c];
        if (val === null || val === undefined || val === '') continue;
        const ref = colLetters(c) + rNum;
        if (typeof val === 'number' && isFinite(val)) {
          const styleAttr = isHeader ? ' s="1"' : '';
          cells.push(`<c r="${ref}"${styleAttr}><v>${val}</v></c>`);
        } else {
          const styleAttr = isHeader ? ' s="1"' : '';
          cells.push(`<c r="${ref}" t="inlineStr"${styleAttr}><is><t>${xmlEscape(val)}</t></is></c>`);
        }
      }
      if (cells.length > 0) {
        rowChunks.push(`<row r="${rNum}">${cells.join('')}</row>`);
      }
    }

    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      sheetViews +
      colsXml +
      `<sheetData>${rowChunks.join('')}</sheetData>` +
      `</worksheet>`;
  }

  function buildXlsxBlob(sheets) {
    // sheets: [{ name, rows, headerRows?, freezeTop? }]
    const usedNames = new Set();
    const safeSheets = sheets.map((sh, i) => {
      let nm = sanitizeSheetName(sh.name || `Sheet${i + 1}`);
      let k = 2;
      while (usedNames.has(nm.toLowerCase())) {
        nm = sanitizeSheetName(sh.name.slice(0, 28) + '_' + k++);
      }
      usedNames.add(nm.toLowerCase());
      return Object.assign({}, sh, { safeName: nm });
    });

    const contentTypes =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
      `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
      safeSheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') +
      `</Types>`;

    const rootRels =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
      `</Relationships>`;

    const wbXml =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
      `<sheets>` +
      safeSheets.map((sh, i) => `<sheet name="${xmlEscape(sh.safeName)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
      `</sheets></workbook>`;

    const wbRels =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      safeSheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
      `<Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
      `</Relationships>`;

    // Clean styles: style 0 = default, style 1 = bold slate header with soft blue fill
    const stylesXml =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      `<fonts count="2">` +
      `<font><sz val="10"/><name val="Calibri"/></font>` +
      `<font><b/><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>` +
      `</fonts>` +
      `<fills count="3">` +
      `<fill><patternFill patternType="none"/></fill>` +
      `<fill><patternFill patternType="gray125"/></fill>` +
      `<fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/><bgColor indexed="64"/></patternFill></fill>` +
      `</fills>` +
      `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
      `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
      `<cellXfs count="2">` +
      `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
      `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
      `</cellXfs></styleSheet>`;

    const zipEntries = [
      { name: '[Content_Types].xml', data: contentTypes },
      { name: '_rels/.rels', data: rootRels },
      { name: 'xl/workbook.xml', data: wbXml },
      { name: 'xl/_rels/workbook.xml.rels', data: wbRels },
      { name: 'xl/styles.xml', data: stylesXml }
    ];

    safeSheets.forEach((sh, i) => {
      zipEntries.push({
        name: `xl/worksheets/sheet${i + 1}.xml`,
        data: buildSheetXml(sh.rows, { headerRows: sh.headerRows, freezeTop: sh.freezeTop })
      });
    });

    return buildZip(zipEntries);
  }

  function roundVal(v, digits) {
    if (v === null || v === undefined || isNaN(v) || !isFinite(v)) return '';
    const f = Math.pow(10, digits === undefined ? 2 : digits);
    return Math.round(v * f) / f;
  }

  // ---- Export 1: Comprehensive Clean Analysis Excel Workbook (.xlsx) ----

  function exportStandardExcel(context) {
    const { activeFlies, allFlies, groupNames, options, statMode, monitorAnalyses } = context;
    const metrics = global.DAMEngine.METRIC_CATALOG;
    const binMin = options.profileBinMin || 30;

    // Sheet 1: Summary_By_Group
    const summaryRows = [
      ['Metric (CN)', 'Metric (EN)', 'Unit', 'Statistical Test', 'Overall p-value', ...groupNames.flatMap(g => [`${g} Mean`, `${g} SEM`, `${g} SD`, `${g} N`])]
    ];
    for (const m of metrics) {
      const gData = groupNames.map(gn => ({
        name: gn,
        values: activeFlies.filter(f => f.group === gn).map(f => f.metrics[m.key])
      }));
      const cmp = global.DAMStats.compareGroups(gData, statMode);
      const row = [
        m.label,
        m.en,
        m.unit,
        cmp.test,
        isNaN(cmp.p) ? '' : roundVal(cmp.p, 5)
      ];
      for (const gd of gData) {
        const s = global.DAMStats.summarize(gd.values);
        row.push(roundVal(s.mean, 2), roundVal(s.sem, 2), roundVal(s.sd, 2), s.n);
      }
      summaryRows.push(row);
    }

    // Sheet 2: Fly_Parameters (all flies with Included/Excluded status)
    const flyHeader = [
      'Fly_ID', 'Monitor', 'Channel', 'Group', 'Included', 'Suspect_Dead', 'Dead_Reason',
      ...metrics.map(m => `${m.en} (${m.unit})`)
    ];
    const flyRows = [flyHeader];
    for (const f of allFlies) {
      flyRows.push([
        f.flyId,
        f.monitorName,
        f.channelLabel,
        f.group,
        f.excluded ? 'No' : 'Yes',
        f.suspectDead ? 'Yes' : 'No',
        f.deadReason || '',
        ...metrics.map(m => roundVal(f.metrics[m.key], m.digits))
      ]);
    }

    // Sheet 3 & 4: 30min Sleep & Locomotor Profiles (Group Mean/SEM + Individual Active Flies)
    function buildProfileSheetRows(field) {
      if (activeFlies.length === 0) return [['No active flies']];
      const nBins = Math.min(...activeFlies.map(f => f[field].length));
      const lightArr = activeFlies[0].binnedLight;
      const header = [
        'Bin_Index', 'ZT_Start_h', 'ZT_End_h', 'Light',
        ...groupNames.flatMap(g => [`${g}_Mean`, `${g}_SEM`]),
        ...activeFlies.map(f => `${f.flyId} [${f.group}]`)
      ];
      const rows = [header];
      for (let b = 0; b < nBins; b++) {
        const ztS = roundVal((b * binMin) / 60, 2);
        const ztE = roundVal(((b + 1) * binMin) / 60, 2);
        const row = [b + 1, ztS, ztE, lightArr ? lightArr[b] : ''];
        for (const gn of groupNames) {
          const vals = activeFlies.filter(f => f.group === gn).map(f => f[field][b]);
          const s = global.DAMStats.summarize(vals);
          row.push(roundVal(s.mean, 3), roundVal(s.sem, 3));
        }
        for (const f of activeFlies) {
          row.push(roundVal(f[field][b], 2));
        }
        rows.push(row);
      }
      return rows;
    }

    // Sheet 5+: Clean Raw 1-min Monitor Slices (one compact sheet per monitor, strictly trimmed)
    const rawSheets = [];
    if (monitorAnalyses && monitorAnalyses.length > 0) {
      monitorAnalyses.forEach((ma, idx) => {
        const rawHeader = ['Minute', 'Date', 'Time', 'Light', ...Array.from({ length: 32 }, (_, i) => `ch${i + 1}`)];
        const rawRows = [rawHeader];
        ma.sliceRows.forEach((r, rIdx) => {
          const line = [rIdx + 1, r.dateStr, r.timeStr, ma.lightFlags[rIdx]];
          for (let c = 0; c < 32; c++) line.push(r.channels[c]);
          rawRows.push(line);
        });
        const baseName = monitorAnalyses.length === 1 ? 'Raw_1min_Slice' : `Raw_${ma.monitorName || ('M' + (idx + 1))}`;
        rawSheets.push({ name: baseName, rows: rawRows });
      });
    }

    const blob = buildXlsxBlob([
      { name: 'Summary_Stats', rows: summaryRows },
      { name: 'Fly_Parameters', rows: flyRows },
      { name: `${binMin}min_Sleep`, rows: buildProfileSheetRows('binnedSleep') },
      { name: `${binMin}min_Locomotor`, rows: buildProfileSheetRows('binnedLocomotor') },
      ...rawSheets
    ]);

    const stamp = new Date().toISOString().slice(0, 10);
    global.DAMCharts.triggerDownload(blob, `DAM_Analysis_${stamp}.xlsx`);
  }

  // ---- Export 2: GraphPad Prism-Friendly Workbook (.xlsx) ----
  // Column tables for parameters (columns = groups, rows = replicates)
  // XY Grouped tables for 30-min profiles (X = ZT hours, subcolumns = replicates per group)

  function exportPrismExcel(context) {
    const { activeFlies, groupNames, options } = context;
    const binMin = options.profileBinMin || 30;
    const sheets = [];

    const keyMetrics = [
      { key: 'totalSleep', sheet: 'Prism_TotalSleep' },
      { key: 'daySleep', sheet: 'Prism_DaySleep' },
      { key: 'nightSleep', sheet: 'Prism_NightSleep' },
      { key: 'latency1stSleep', sheet: 'Prism_Latency' },
      { key: 'numEpisodes', sheet: 'Prism_Bouts' },
      { key: 'meanBoutDuration', sheet: 'Prism_BoutLength' },
      { key: 'first1hSleep', sheet: 'Prism_1st1hSleep' },
      { key: 'first3hSleep', sheet: 'Prism_1st3hSleep' },
      { key: 'totalActivity', sheet: 'Prism_TotalAct' },
      { key: 'wakingActivity', sheet: 'Prism_WakingAct' }
    ];

    // Combined Column Table index sheet + individual sheets
    for (const km of keyMetrics) {
      const cols = groupNames.map(gn =>
        activeFlies.filter(f => f.group === gn).map(f => f.metrics[km.key]).filter(v => v !== null && !isNaN(v))
      );
      const maxLen = Math.max(1, ...cols.map(c => c.length));
      const rows = [groupNames.slice()];
      for (let r = 0; r < maxLen; r++) {
        rows.push(cols.map(c => (r < c.length ? roundVal(c[r], 3) : '')));
      }
      sheets.push({ name: km.sheet, rows });
    }

    // XY Replicate Tables for 30-min Sleep & Locomotor (paste directly into Prism XY table with replicate subcolumns!)
    function buildPrismXY(field) {
      if (activeFlies.length === 0) return [['No active flies']];
      const nBins = Math.min(...activeFlies.map(f => f[field].length));
      const groupedFlies = groupNames.map(gn => activeFlies.filter(f => f.group === gn));
      const maxN = Math.max(1, ...groupedFlies.map(arr => arr.length));

      // Header Row 1: Group titles repeated across replicate subcolumns
      const h1 = ['ZT (hours)'];
      const h2 = [''];
      groupNames.forEach((gn, gIdx) => {
        const flies = groupedFlies[gIdx];
        for (let k = 0; k < maxN; k++) {
          h1.push(k === 0 ? gn : '');
          h2.push(flies[k] ? flies[k].flyId : '');
        }
      });

      const rows = [h1, h2];
      for (let b = 0; b < nBins; b++) {
        const zt = roundVal(((b + 0.5) * binMin) / 60, 2);
        const row = [zt];
        groupedFlies.forEach(flies => {
          for (let k = 0; k < maxN; k++) {
            row.push(flies[k] ? roundVal(flies[k][field][b], 3) : '');
          }
        });
        rows.push(row);
      }
      return rows;
    }

    sheets.unshift(
      { name: `Prism_${binMin}m_Sleep_XY`, rows: buildPrismXY('binnedSleep'), headerRows: 2 },
      { name: `Prism_${binMin}m_Loco_XY`, rows: buildPrismXY('binnedLocomotor'), headerRows: 2 }
    );

    const blob = buildXlsxBlob(sheets);
    const stamp = new Date().toISOString().slice(0, 10);
    global.DAMCharts.triggerDownload(blob, `DAM_Prism_Ready_${stamp}.xlsx`);
  }

  /**
   * Build TSV string for instant copy-paste into GraphPad Prism or Excel
   */
  function buildPrismParameterTSV(activeFlies, groupNames, metricKey) {
    const cols = groupNames.map(gn =>
      activeFlies.filter(f => f.group === gn).map(f => f.metrics[metricKey]).filter(v => v !== null && !isNaN(v))
    );
    const maxLen = Math.max(0, ...cols.map(c => c.length));
    const lines = [groupNames.join('\t')];
    for (let r = 0; r < maxLen; r++) {
      lines.push(cols.map(c => (r < c.length ? roundVal(c[r], 3) : '')).join('\t'));
    }
    return lines.join('\n');
  }

  function buildPrismProfileTSV(activeFlies, groupNames, field, binMin) {
    if (!activeFlies.length) return '';
    const nBins = Math.min(...activeFlies.map(f => f[field].length));
    const groupedFlies = groupNames.map(gn => activeFlies.filter(f => f.group === gn));
    const maxN = Math.max(1, ...groupedFlies.map(arr => arr.length));
    const header = ['ZT_h'];
    groupNames.forEach(gn => {
      for (let k = 0; k < maxN; k++) header.push(`${gn}_${k + 1}`);
    });
    const lines = [header.join('\t')];
    for (let b = 0; b < nBins; b++) {
      const zt = roundVal(((b + 0.5) * binMin) / 60, 2);
      const row = [zt];
      groupedFlies.forEach(flies => {
        for (let k = 0; k < maxN; k++) {
          row.push(flies[k] ? roundVal(flies[k][field][b], 3) : '');
        }
      });
      lines.push(row.join('\t'));
    }
    return lines.join('\n');
  }

  global.DAMExporters = {
    buildXlsxBlob,
    exportStandardExcel,
    exportPrismExcel,
    buildPrismParameterTSV,
    buildPrismProfileTSV
  };
})(typeof window !== 'undefined' ? window : globalThis);
