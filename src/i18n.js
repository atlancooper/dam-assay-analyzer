/**
 * Bilingual Internationalization (EN / ZH) for DAM Assay Analyzer
 * Defaults to English ('en') on open.
 */
(function (global) {
  'use strict';

  let currentLang = 'en';

  const DICT = {
    en: {
      pageTitle: 'DAM Assay Analyzer — Drosophila Sleep & Locomotor Workstation',
      dragOverlay: 'Drop Monitor*.txt files to import',
      brandSub: 'Drosophila Sleep & Circadian Workstation · Zero-Install Offline',
      noData: 'No data loaded',
      btnImport: 'Import Monitor*.txt',
      btnExportExcel: 'Export Excel (.xlsx)',
      btnExportPrism: 'Export Prism (.xlsx)',

      secFiles: '1. Data Files (Monitors)',
      btnDemo: 'Demo (2 Files)',
      btnAddMoreFiles: '+ Add More Files',
      dropTitle: 'Drag & drop or click to add Monitor*.txt',
      dropSub: 'Add multiple files — each file can be named as its own group (e.g. Control, Drug)',
      chkGroupByFile: '1 File = 1 Group (rename file below to set group)',
      phGroupName: 'Group name (e.g. Control, Drug)',
      fileDayGlobal: 'Day: Follow global',
      fileDayOption: 'Day {n}',
      fileColorTitle: 'Group color',
      fileRenameHint: 'Tip: Give two files the same name to pool them into one group (e.g. n=64).',

      secSlicing: '2. Photoperiod & Time Slicing',
      lightTimelineLabel: 'Light Cycle Timeline (Light Column)',
      lblSliceMode: 'Slice Mode',
      modeDay: 'Single Day (LD)',
      modeAvg: 'Multi-Day Avg',
      modeManual: 'Manual Slice',
      lblSelectDay: 'Select Analysis Day (Auto-aligned to Lights ON / ZT0)',
      lblAvgDays: 'Select Days to Average',
      lblManualStart: 'Start Time (ZT0)',
      lblManualDur: 'Analysis Duration (hours)',
      lblLightMode: 'Day / Night Split Rule',
      optLightAuto: 'Auto from Light column (1 = Day / 0 = Night)',
      optLightFixed: 'Fixed duration (First N hours = Day)',
      lblDayHours: 'Daytime Duration (hours, default 12h)',

      secParams: '3. Sleep & QC Parameters',
      lblSleepThresh: 'Sleep Threshold (min)',
      lblBinMin: 'Profile Bin (min)',
      optBin30: '30 min (Standard)',
      optBin60: '60 min',
      optBin15: '15 min',
      lblCustomStart: 'Custom Window Start (ZT h)',
      lblCustomEnd: 'Custom Window End (ZT h)',
      chkAutoDead: 'Auto-exclude dead / empty channels',
      lblDeadMinAct: 'Min Total Activity',
      lblDeadTailH: 'Trailing Zero (h)',
      lblStatMode: 'Statistical Test',
      optStatParam: "Parametric (Welch's t / One-way ANOVA)",
      optStatStudent: "Parametric (Student's t / One-way ANOVA)",
      optStatNonparam: 'Non-parametric (Mann-Whitney U / Kruskal-Wallis)',

      welcomeTitle: 'Welcome to DAM Assay Analyzer',
      welcomeDesc: 'Drop TriKinetics raw Monitor*.txt files here to automatically detect LD light cycles, compute comprehensive Drosophila sleep and locomotor metrics, generate publication-ready figures, and export clean Excel / GraphPad Prism files.',
      wf1Title: '100% Excel Template Parity & Fast',
      wf1Desc: 'Standard ≥5 min immobility sleep scoring, day/night sleep, latency, bout counts/duration, 1st 1h/3h & custom windows—no bloated spreadsheets.',
      wf2Title: 'Publication Charts & Built-in Stats',
      wf2Desc: '30-min Sleep/Activity Mean ± SEM profiles, bar/box scatter plots with significance brackets, and 1-click vector SVG & 300 DPI PNG export.',
      wf3Title: 'Channel QC & Direct Prism Export',
      wf3Desc: 'Interactive 32-channel genotype assignment, automatic dead/empty tube flagging, and ready-to-paste GraphPad Prism Column & XY tables.',
      btnWelcomeImport: 'Select Monitor*.txt Files',
      btnWelcomeDemo: 'Load Demo Dataset',

      tabProfiles: '30-min Sleep & Activity Profiles',
      tabStats: 'Group Comparison & Stats',
      tabChannels: 'Channels & QC (ch1–32)',
      tabTable: 'Individual Fly Table',

      cardSleepProfile: 'Sleep Profile (Mean ± SEM)',
      cardLocoProfile: 'Locomotor Activity Profile (Mean ± SEM)',
      chkShowSEM: 'SEM Ribbon',
      chkShowInd: 'Individual Traces',
      btnCopyPrismXY: 'Copy Prism XY',
      btnCopyPrismCol: 'Copy Prism Column',

      cardComparison: 'Group Parameter Comparison & Hypothesis Testing',
      optPlotBar: 'Bar + Scatter',
      optPlotBox: 'Box Plot + Scatter',
      chkBrackets: 'Sig. Brackets',
      cardAllMetrics: 'All-Metrics Summary (Click any row to plot above)',
      fmtMeanSem: 'Format: Mean ± SEM',

      cardGroupMgr: 'Experimental Groups (Genotypes / Treatments)',
      phNewGroup: 'New group name (e.g. Mutant)',
      btnAddGroup: '+ Add Group',
      btnSaveConfig: 'Save Group Template',
      btnLoadConfig: 'Load Template',
      groupMgrHint: 'Select a group pill below as your brush, then click any channel card to assign it; or use the quick presets.',

      cardMatrix: '32-Channel Matrix & QC (Left-click to assign group, Right-click or button to exclude/restore)',
      btnPresetSplit2: 'Split 1–16 / 17–32',
      btnPresetSplit4: '4 Groups (8 ch each)',
      btnPresetAllG1: 'All to Group 1',
      btnResetExcl: 'Reset Manual Exclusions',

      cardRaster: 'Individual Fly Activity / Sleep Raster (QC Inspection)',
      optRasterSleep: 'Sleepogram (Sleep Bouts)',
      optRasterAct: 'Actogram (Activity)',

      cardFlyTable: 'Individual Fly Parameters Table',
      optAllGroups: 'All Groups',
      chkOnlyActive: 'Active channels only',
      btnCopyTSV: 'Copy Table (TSV)',

      // Dynamic UI strings
      statusMonitors: '{n} Monitor(s)',
      statusActive: 'Active {active} / {total}',
      statusGroups: '{n} Group(s)',
      statusDead: 'Suspect Dead/Empty {dead} (Excluded {excl})',
      fileMeta: '{rows} rows · {days} full day(s) · 32 ch',
      removeFileTitle: 'Remove file',
      detectedDaysLegend: '{n} full LD cycle(s) detected',
      lightOnTag: ' ★Lights ON (ZT0)',
      lightOffTag: ' ☾Lights OFF',
      lightSegOn: 'Light ON (Day)',
      lightSegOff: 'Light OFF (Night)',
      incompleteDay: ', <24h',

      kpiSlice: 'Analysis Window',
      kpiDayNight: 'Day {day}h / Night {night}h',
      kpiActiveN: 'Active Flies (N)',
      kpiAvgSleep: 'Overall Mean Total Sleep',
      kpiSleepSub: 'SEM ± {sem} min (Threshold ≥{th}m)',
      kpiAvgAct: 'Overall Mean Activity',
      kpiActSub: 'SEM ± {sem} counts',
      none: 'None',

      statDescHeader: 'Descriptive Statistics ({unit})',
      thGroup: 'Group',
      thPair: 'Comparison',
      thAdjP: 'Adjusted p-value',
      thSig: 'Sig.',
      statPairwiseHeader: 'Pairwise Post-Hoc Comparisons ({method})',
      thMetric: 'Metric',
      thUnit: 'Unit',
      statNeed2Groups: 'At least 2 valid groups (N ≥ 2 each) are required for statistical testing.',

      matrixActiveCount: 'Active {active} / 32',
      chCardTooltip: 'Left-click to assign active brush group; Right-click to exclude/restore',
      chSleepShort: 'Slp {v}m',
      chActShort: 'Act {v}',
      chBadgeDead: '⚠ Suspect',
      btnExclude: 'Exclude',
      btnRestore: 'Restore',
      editColorTitle: 'Change group color',
      delGroupTitle: 'Delete group',

      thFlyId: 'Fly ID',
      thStatus: 'Status',
      stActive: 'Active',
      stExcluded: 'Excluded',
      stSuspect: '⚠ Suspect',

      // Table column headers
      colTotalSleep: 'Total Sleep (m)',
      colDaySleep: 'Day Sleep',
      colNightSleep: 'Night Sleep',
      colLat1st: '1st Latency',
      colLatNight: 'Night Latency',
      colBouts: 'Total Bouts',
      colDayBouts: 'Day Bouts',
      colNightBouts: 'Night Bouts',
      colMeanBout: 'Mean Bout (m)',
      colMaxBout: 'Max Bout',
      colFirst1h: '1st 1h Sleep',
      colFirst3h: '1st 3h Sleep',
      colTotalAct: 'Total Act.',
      colDayAct: 'Day Act.',
      colNightAct: 'Night Act.',
      colWakingAct: 'Waking Act.',
      colCustomAct: 'Custom Win. Act.',

      // Charts
      chartNoData: 'No plottable group data. Load a Monitor file and ensure active channels exist.',
      chartNoGroupData: 'No group data available.',
      chartNoChannelData: 'No channel data available.',
      tipDay: '☀ Day',
      tipNight: '🌙 Night',
      tipGroupLabel: 'Group:',
      rasterTitleSleep: 'Individual Fly Sleepogram',
      rasterTitleAct: 'Individual Fly Actogram',
      rasterSubSleep: 'Colored bars = Sleep (≥{th} min immobility) | Shaded = Dark phase',
      rasterSubAct: 'Vertical bars = Activity counts | Shaded = Dark phase',
      rasterExcludedMark: ' [Excl]',

      // Dead reasons
      deadZero: 'Zero activity throughout (empty tube / dead)',
      deadLow: 'Very low total activity ({act} < {min})',
      deadTail: 'Zero activity in last {h}h (suspected mid-assay death)',
      parseError: 'No valid DAM rows found in "{file}" (standard TriKinetics Monitor files have 42 tab-separated columns).',

      // Toasts
      toastImportFail: 'Import failed: {msg}',
      toastImportOk: 'Imported {n} Monitor file(s)',
      toastDemoLoaded: 'Loaded 2-file demo (Control vs Drug 10mM) — rename or compare directly in all panels!',
      toastGroupRenamed: 'Updated group name to "{name}"',
      toastAutoExclHint: 'This channel is filtered by "Auto-exclude dead/empty channels". Uncheck that option on the left to keep it.',
      toastCopyFail: 'Copy failed — please check browser clipboard permissions',
      toastCopiedSleepPrism: 'Copied 30-min sleep profile — paste directly into a GraphPad Prism XY table!',
      toastCopiedLocoPrism: 'Copied 30-min locomotor profile — paste directly into a GraphPad Prism XY table!',
      toastCopiedMetricPrism: 'Copied grouped parameter data — paste directly into a GraphPad Prism Column table!',
      toastCopiedTable: 'Copied individual fly parameters table (TSV)',
      toastGroupExists: 'Group name already exists',
      toastPresetSplit2: 'Assigned ch1–16 ({g1}) and ch17–32 ({g2})',
      toastPresetSplit4: 'Assigned 4 groups (8 channels each)',
      toastPresetAllG1: 'Assigned all channels to {g1}',
      toastResetExcl: 'Cleared all manual exclusions',
      toastConfigSaved: 'Saved group template as JSON',
      toastConfigLoaded: 'Loaded group template',
      toastConfigInvalid: 'Invalid template JSON file',
      toastExportExcel: 'Exported multi-sheet Excel workbook (.xlsx)',
      toastExportPrism: 'Exported GraphPad Prism-ready workbook (.xlsx)'
    },

    zh: {
      pageTitle: 'DAM Assay Analyzer — 果蝇睡眠与活动数据分析工作站',
      dragOverlay: '释放鼠标以导入 Monitor*.txt 数据文件',
      brandSub: '果蝇睡眠与节律数据分析工作站 · 零安装离线版',
      noData: '未加载数据',
      btnImport: '导入 Monitor*.txt',
      btnExportExcel: '导出 Excel (.xlsx)',
      btnExportPrism: '导出 Prism (.xlsx)',

      secFiles: '1. 数据文件 (Monitors)',
      btnDemo: '双文件示例',
      btnAddMoreFiles: '+ 继续添加文件',
      dropTitle: '拖拽或点击添加 Monitor*.txt',
      dropSub: '支持添加多个文件，每个文件可自主命名为一个实验组（如 Control、Drug）',
      chkGroupByFile: '按文件自动分组（每个文件为一组，下方改名即改组名）',
      phGroupName: '输入组名 (如 Control、给药组)',
      fileDayGlobal: '天数: 跟随全局',
      fileDayOption: '第 {n} 天',
      fileColorTitle: '修改该组颜色',
      fileRenameHint: '提示：两个文件改成相同组名时会自动合并为同一组（例如合并 2 块板 n=64）。',

      secSlicing: '2. 昼夜与时间截取',
      lightTimelineLabel: '光照周期时间轴 (Light 列)',
      lblSliceMode: '截取模式',
      modeDay: '单天 (LD)',
      modeAvg: '多天平均',
      modeManual: '手动截取',
      lblSelectDay: '选择分析天数（自动按开灯 ZT0 对齐）',
      lblAvgDays: '勾选参与平均的天数',
      lblManualStart: '起始时间点 (ZT0)',
      lblManualDur: '分析总时长 (小时)',
      lblLightMode: '昼/夜 (Day/Night) 划分依据',
      optLightAuto: '自动识别光照列 (Light = 1 昼 / 0 夜)',
      optLightFixed: '固定时长划分 (前 N 小时为昼)',
      lblDayHours: '白天时长 (小时，默认 12h)',

      secParams: '3. 睡眠与质控参数',
      lblSleepThresh: '睡眠阈值 (min)',
      lblBinMin: '曲线步长 (min)',
      optBin30: '30 min (标准)',
      optBin60: '60 min',
      optBin15: '15 min',
      lblCustomStart: '自定义窗口起 (ZT h)',
      lblCustomEnd: '自定义窗口止 (ZT h)',
      chkAutoDead: '自动剔除疑似死亡/空管通道',
      lblDeadMinAct: '最低总活动量',
      lblDeadTailH: '末尾静止判死 (h)',
      lblStatMode: '统计检验方法',
      optStatParam: "参数检验 (Welch's t / One-way ANOVA)",
      optStatStudent: "参数检验 (Student's t / One-way ANOVA)",
      optStatNonparam: '非参数检验 (Mann-Whitney U / Kruskal-Wallis)',

      welcomeTitle: '欢迎使用 DAM Assay Analyzer',
      welcomeDesc: '将 TriKinetics 导出的 Monitor*.txt 原始文件拖入此窗口，即可自动识别昼夜光照周期、计算全套果蝇睡眠与活动指标、生成发表级科研图表并一键导出 Excel / GraphPad Prism 格式。',
      wf1Title: '100% 复现 Excel 模板并提速',
      wf1Desc: '自动 5 min 静止睡眠判定、昼夜睡眠、潜伏期、Bout 次数/时长、前 1h/3h 与自定义窗口，彻底告别卡顿大表格。',
      wf2Title: '发表级图表与内置统计',
      wf2Desc: '30 min 睡眠/活动 Mean±SEM 曲线、柱状/箱线散点图、自动显著性标注，一键导出矢量 SVG 与 300 DPI PNG。',
      wf3Title: '分组质控 & Prism 直出',
      wf3Desc: '可视化 32 通道矩阵分组、自动标出空管/死亡果蝇、一键复制或导出 GraphPad Prism 专用格式。',
      btnWelcomeImport: '选择 Monitor*.txt 文件',
      btnWelcomeDemo: '载入模拟数据先体验',

      tabProfiles: '30min 睡眠与活动曲线',
      tabStats: '指标对比与统计检验',
      tabChannels: '通道分组与质控 (ch1–32)',
      tabTable: '单只果蝇明细表',

      cardSleepProfile: '睡眠时间曲线 (Sleep Profile, Mean ± SEM)',
      cardLocoProfile: '运动活动曲线 (Locomotor Activity Profile, Mean ± SEM)',
      chkShowSEM: 'SEM 误差带',
      chkShowInd: '单只轨迹',
      btnCopyPrismXY: '复制 Prism XY',
      btnCopyPrismCol: '复制 Prism 列',

      cardComparison: '分组参数对比与假设检验',
      optPlotBar: '柱状图 + 散点',
      optPlotBox: '箱线图 + 散点',
      chkBrackets: '显著性括号',
      cardAllMetrics: '全指标汇总表 (点击任意行切换上方对比图)',
      fmtMeanSem: '格式：Mean ± SEM',

      cardGroupMgr: '实验分组管理 (Genotypes / Treatments)',
      phNewGroup: '新分组名称 (如 Mutant)',
      btnAddGroup: '+ 添加分组',
      btnSaveConfig: '保存分组模板',
      btnLoadConfig: '载入模板',
      groupMgrHint: '点击下方分组选中“画笔”，再点击通道卡片即可快速分配；或点击右侧快捷预设按钮。',

      cardMatrix: '32 通道矩阵与质控 (左键涂色分配分组，右键或点按钮剔除/恢复)',
      btnPresetSplit2: '快速前16 / 后16分两组',
      btnPresetSplit4: '每8通道一组 (4组)',
      btnPresetAllG1: '全部归为第1组',
      btnResetExcl: '重置手动剔除',

      cardRaster: '单只果蝇行为图谱 (辅助排查异常/死亡个体)',
      optRasterSleep: '睡眠图谱 (Sleepogram)',
      optRasterAct: '活动图谱 (Actogram)',

      cardFlyTable: '单只果蝇全部参数明细表',
      optAllGroups: '全部分组',
      chkOnlyActive: '仅显示有效通道',
      btnCopyTSV: '复制表格 (TSV)',

      statusMonitors: '{n} 个 Monitor',
      statusActive: '有效通道 {active} / {total}',
      statusGroups: '{n} 个分组',
      statusDead: '疑似死亡/空管 {dead} (已剔除 {excl})',
      fileMeta: '{rows} 行 · {days} 个完整天 · 32 ch',
      removeFileTitle: '移除文件',
      detectedDaysLegend: '检测到 {n} 个完整 LD 周期',
      lightOnTag: ' ★开灯(ZT0)',
      lightOffTag: ' ☾关灯',
      lightSegOn: 'Light ON (昼)',
      lightSegOff: 'Light OFF (夜)',
      incompleteDay: ', 不足24h',

      kpiSlice: '当前分析时间窗',
      kpiDayNight: '白天 {day}h / 夜间 {night}h',
      kpiActiveN: '有效果蝇数 (Active N)',
      kpiAvgSleep: '全体平均总睡眠',
      kpiSleepSub: 'SEM ± {sem} min (阈值 ≥{th}m)',
      kpiAvgAct: '全体平均总活动量',
      kpiActSub: 'SEM ± {sem} counts',
      none: '无',

      statDescHeader: '各组描述性统计 ({unit})',
      thGroup: '分组',
      thPair: '比较组对',
      thAdjP: '校正后 p 值',
      thSig: '显著性',
      statPairwiseHeader: '两两多重比较 ({method})',
      thMetric: '指标名称',
      thUnit: '单位',
      statNeed2Groups: '至少需要 2 个有效分组（每组 N ≥ 2）才能进行统计检验',

      matrixActiveCount: '有效 {active} / 32',
      chCardTooltip: '左键分配到当前画笔分组，右键剔除/恢复',
      chSleepShort: '睡 {v}m',
      chActShort: '动 {v}',
      chBadgeDead: '⚠ 疑似异常',
      btnExclude: '剔除',
      btnRestore: '恢复',
      editColorTitle: '修改分组颜色',
      delGroupTitle: '删除分组',

      thFlyId: '通道 ID',
      thStatus: '状态',
      stActive: '有效',
      stExcluded: '已剔除',
      stSuspect: '⚠ 异常',

      colTotalSleep: '总睡眠(m)',
      colDaySleep: '白天睡眠',
      colNightSleep: '夜间睡眠',
      colLat1st: '首睡潜伏期',
      colLatNight: '夜间潜伏期',
      colBouts: '总Bout数',
      colDayBouts: '昼Bout',
      colNightBouts: '夜Bout',
      colMeanBout: '平均Bout(m)',
      colMaxBout: '最长Bout',
      colFirst1h: '前1h睡眠',
      colFirst3h: '前3h睡眠',
      colTotalAct: '总活动量',
      colDayAct: '昼活动',
      colNightAct: '夜活动',
      colWakingAct: '清醒活动率',
      colCustomAct: '自定窗活动',

      chartNoData: '暂无可绘制的分组数据，请先加载 Monitor 文件并确保有未剔除的通道。',
      chartNoGroupData: '暂无分组数据。',
      chartNoChannelData: '暂无通道数据。',
      tipDay: '☀ 白天 (Day)',
      tipNight: '🌙 夜间 (Night)',
      tipGroupLabel: '分组:',
      rasterTitleSleep: '单只果蝇睡眠图谱 (Sleepogram)',
      rasterTitleAct: '单只果蝇活动图谱 (Actogram)',
      rasterSubSleep: '彩色块 = 睡眠状态 (≥{th} min 静止) | 灰色底 = 黑暗期',
      rasterSubAct: '竖条 = 活动计数 | 灰色底 = 黑暗期',
      rasterExcludedMark: ' [剔除]',

      deadZero: '全程无活动 (空管/已死亡)',
      deadLow: '总活动量极低 ({act} < {min})',
      deadTail: '最后 {h}h 持续无活动 (疑似中途死亡)',
      parseError: '文件 "{file}" 未识别到有效的 DAM 数据行（标准 TriKinetics Monitor 文件应包含 42 列制表符分隔数据）。',

      toastImportFail: '导入失败: {msg}',
      toastImportOk: '已成功导入 {n} 个 Monitor 文件',
      toastDemoLoaded: '已载入双文件对比示例 (Control vs Drug 10mM)，可直接查看各面板对比结果！',
      toastGroupRenamed: '已更新组名为 "{name}"',
      toastAutoExclHint: '该通道由“自动剔除疑似死亡”规则屏蔽；如需保留，请取消左侧该勾选框。',
      toastCopyFail: '复制失败，请检查浏览器权限',
      toastCopiedSleepPrism: '已复制 30min 睡眠曲线数据，可直接粘贴至 GraphPad Prism XY 表！',
      toastCopiedLocoPrism: '已复制 30min 活动曲线数据，可直接粘贴至 GraphPad Prism XY 表！',
      toastCopiedMetricPrism: '已复制当前指标按组排列数据，可直接粘贴至 GraphPad Prism Column 表！',
      toastCopiedTable: '已复制全部单只参数明细表 (TSV)',
      toastGroupExists: '该分组名称已存在',
      toastPresetSplit2: '已按 ch1–16 ({g1}) / ch17–32 ({g2}) 分组',
      toastPresetSplit4: '已按每 8 个通道一组快速分配为 4 组',
      toastPresetAllG1: '已将所有通道归入 {g1}',
      toastResetExcl: '已重置所有手动剔除标记',
      toastConfigSaved: '分组模板已保存为 JSON',
      toastConfigLoaded: '已成功载入分组模板',
      toastConfigInvalid: '模板 JSON 格式无效',
      toastExportExcel: '已导出完整多工作表 Excel (.xlsx)',
      toastExportPrism: '已导出 GraphPad Prism 专用格式 (.xlsx)'
    }
  };

  function getLang() {
    return currentLang;
  }

  function setLang(lang) {
    currentLang = (lang === 'zh') ? 'zh' : 'en';
    if (typeof document !== 'undefined') {
      document.documentElement.lang = currentLang === 'zh' ? 'zh-CN' : 'en';
      document.title = t('pageTitle');
      applyDomTranslations();
    }
    return currentLang;
  }

  function t(key, params) {
    const table = DICT[currentLang] || DICT.en;
    let str = table[key] !== undefined ? table[key] : (DICT.en[key] !== undefined ? DICT.en[key] : key);
    if (params) {
      Object.keys(params).forEach(k => {
        str = str.replace(new RegExp(`\\{${k}\\}`, 'g'), String(params[k]));
      });
    }
    return str;
  }

  function metricName(metricMeta) {
    if (!metricMeta) return '';
    return currentLang === 'zh' ? `${metricMeta.label} (${metricMeta.en})` : metricMeta.en;
  }

  function metricShort(metricMeta) {
    if (!metricMeta) return '';
    return currentLang === 'zh' ? metricMeta.label : metricMeta.en;
  }

  function applyDomTranslations() {
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const key = el.getAttribute('data-i18n');
      if (key) el.textContent = t(key);
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
      const key = el.getAttribute('data-i18n-placeholder');
      if (key) el.setAttribute('placeholder', t(key));
    });
    document.querySelectorAll('[data-i18n-title]').forEach(el => {
      const key = el.getAttribute('data-i18n-title');
      if (key) el.setAttribute('title', t(key));
    });
  }

  global.DAMI18n = {
    getLang,
    setLang,
    t,
    metricName,
    metricShort,
    applyDomTranslations
  };
})(typeof window !== 'undefined' ? window : globalThis);
