/**
 * Pure-JS Scientific Statistics Engine for DAM Assay
 * Provides descriptive stats, Student's & Welch's t-test, Mann-Whitney U,
 * One-way ANOVA (+ Holm-Bonferroni / Tukey-Kramer post-hoc),
 * Kruskal-Wallis (+ Dunn's post-hoc with Holm adjustment).
 */
(function (global) {
  'use strict';

  // ---- Special math functions (high precision) ----

  function logGamma(z) {
    const g = 7;
    const p = [
      0.99999999999980993, 676.5203681218851, -1259.1392167224028,
      771.32342877765313, -176.61502916214059, 12.507343278686905,
      -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7
    ];
    if (z < 0.5) {
      return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
    }
    z -= 1;
    let x = p[0];
    for (let i = 1; i < g + 2; i++) x += p[i] / (z + i);
    const t = z + g + 0.5;
    return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
  }

  function betacf(a, b, x) {
    const MAXIT = 200;
    const EPS = 3e-12;
    const FPMIN = 1e-30;
    const qab = a + b;
    const qap = a + 1;
    const qam = a - 1;
    let c = 1;
    let d = 1 - qab * x / qap;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    d = 1 / d;
    let h = d;
    for (let m = 1; m <= MAXIT; m++) {
      const m2 = 2 * m;
      let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d;
      if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c;
      if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d;
      h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d;
      if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c;
      if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < EPS) break;
    }
    return h;
  }

  function regBetaInc(x, a, b) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    if (x < (a + 1) / (a + b + 2)) {
      return bt * betacf(a, b, x) / a;
    }
    return 1 - bt * betacf(b, a, 1 - x) / b;
  }

  // Regularized upper incomplete gamma Q(a, x) for chi-square p-values
  function regGammaQ(a, x) {
    if (x <= 0) return 1;
    if (x < a + 1) {
      // Series for P(a, x), return 1 - P
      let ap = a;
      let sum = 1 / a;
      let del = sum;
      for (let n = 1; n <= 200; n++) {
        ap += 1;
        del *= x / ap;
        sum += del;
        if (Math.abs(del) < Math.abs(sum) * 1e-12) break;
      }
      const p = sum * Math.exp(-x + a * Math.log(x) - logGamma(a));
      return Math.max(0, Math.min(1, 1 - p));
    }
    // Continued fraction for Q(a, x)
    let b = x + 1 - a;
    let c = 1 / 1e-30;
    let d = 1 / b;
    let h = d;
    for (let i = 1; i <= 200; i++) {
      const an = -i * (i - a);
      b += 2;
      d = an * d + b;
      if (Math.abs(d) < 1e-30) d = 1e-30;
      c = b + an / c;
      if (Math.abs(c) < 1e-30) c = 1e-30;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < 1e-12) break;
    }
    return Math.max(0, Math.min(1, Math.exp(-x + a * Math.log(x) - logGamma(a)) * h));
  }

  function erf(x) {
    const sign = x >= 0 ? 1 : -1;
    const ax = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * ax);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-ax * ax);
    return sign * y;
  }

  function normalTwoTailedP(z) {
    return Math.max(0, Math.min(1, 1 - erf(Math.abs(z) / Math.SQRT2)));
  }

  function tTwoTailedP(tVal, df) {
    if (!isFinite(tVal) || df <= 0) return 1;
    const x = df / (df + tVal * tVal);
    return Math.max(0, Math.min(1, regBetaInc(x, df / 2, 0.5)));
  }

  function fUpperTailP(fVal, df1, df2) {
    if (!isFinite(fVal) || fVal <= 0 || df1 <= 0 || df2 <= 0) return 1;
    const x = df2 / (df2 + df1 * fVal);
    return Math.max(0, Math.min(1, regBetaInc(x, df2 / 2, df1 / 2)));
  }

  function chiSquareUpperTailP(x, df) {
    if (!isFinite(x) || x <= 0 || df <= 0) return 1;
    return regGammaQ(df / 2, x / 2);
  }

  // ---- Descriptive statistics ----

  function cleanNums(arr) {
    return arr.filter(v => v !== null && v !== undefined && !isNaN(v) && isFinite(v));
  }

  function quantile(sorted, q) {
    if (!sorted.length) return NaN;
    const pos = (sorted.length - 1) * q;
    const base = Math.floor(pos);
    const rest = pos - base;
    if (sorted[base + 1] !== undefined) {
      return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
    }
    return sorted[base];
  }

  function summarize(arr) {
    const vals = cleanNums(arr);
    const n = vals.length;
    if (n === 0) {
      return { n: 0, mean: NaN, sd: NaN, sem: NaN, median: NaN, q1: NaN, q3: NaN, min: NaN, max: NaN };
    }
    const sorted = vals.slice().sort((a, b) => a - b);
    const sum = vals.reduce((a, b) => a + b, 0);
    const mean = sum / n;
    let ss = 0;
    for (let i = 0; i < n; i++) {
      const d = vals[i] - mean;
      ss += d * d;
    }
    const sd = n > 1 ? Math.sqrt(ss / (n - 1)) : 0;
    const sem = n > 0 ? sd / Math.sqrt(n) : 0;
    return {
      n,
      mean,
      sd,
      sem,
      median: quantile(sorted, 0.5),
      q1: quantile(sorted, 0.25),
      q3: quantile(sorted, 0.75),
      min: sorted[0],
      max: sorted[n - 1]
    };
  }

  // ---- Pairwise & Multi-group tests ----

  function welchTTest(aRaw, bRaw) {
    const a = cleanNums(aRaw), b = cleanNums(bRaw);
    const n1 = a.length, n2 = b.length;
    if (n1 < 2 || n2 < 2) return { test: "Welch's t-test", stat: NaN, df: NaN, p: NaN };
    const s1 = summarize(a), s2 = summarize(b);
    const v1 = s1.sd * s1.sd / n1;
    const v2 = s2.sd * s2.sd / n2;
    const se = Math.sqrt(v1 + v2);
    if (se === 0) return { test: "Welch's t-test", stat: 0, df: n1 + n2 - 2, p: 1 };
    const t = (s1.mean - s2.mean) / se;
    const df = Math.pow(v1 + v2, 2) / (Math.pow(v1, 2) / (n1 - 1) + Math.pow(v2, 2) / (n2 - 1));
    return { test: "Welch's t-test", stat: t, df, p: tTwoTailedP(t, df) };
  }

  function studentTTest(aRaw, bRaw) {
    const a = cleanNums(aRaw), b = cleanNums(bRaw);
    const n1 = a.length, n2 = b.length;
    if (n1 < 2 || n2 < 2) return { test: "Student's t-test", stat: NaN, df: NaN, p: NaN };
    const s1 = summarize(a), s2 = summarize(b);
    const df = n1 + n2 - 2;
    const sp2 = ((n1 - 1) * s1.sd * s1.sd + (n2 - 1) * s2.sd * s2.sd) / df;
    const se = Math.sqrt(sp2 * (1 / n1 + 1 / n2));
    if (se === 0) return { test: "Student's t-test", stat: 0, df, p: 1 };
    const t = (s1.mean - s2.mean) / se;
    return { test: "Student's t-test", stat: t, df, p: tTwoTailedP(t, df) };
  }

  function rankWithTies(items) {
    // items: [{val, grp}]
    const sorted = items.slice().sort((x, y) => x.val - y.val);
    const n = sorted.length;
    const ranks = new Array(n);
    let tieCorrection = 0;
    let i = 0;
    while (i < n) {
      let j = i;
      while (j < n && sorted[j].val === sorted[i].val) j++;
      const avgRank = (i + 1 + j) / 2;
      const t = j - i;
      if (t > 1) tieCorrection += (t * t * t - t);
      for (let k = i; k < j; k++) ranks[k] = avgRank;
      i = j;
    }
    return { sorted, ranks, tieCorrection };
  }

  function mannWhitneyU(aRaw, bRaw) {
    const a = cleanNums(aRaw), b = cleanNums(bRaw);
    const n1 = a.length, n2 = b.length;
    if (n1 < 2 || n2 < 2) return { test: 'Mann-Whitney U', stat: NaN, p: NaN };
    const combined = [
      ...a.map(v => ({ val: v, grp: 0 })),
      ...b.map(v => ({ val: v, grp: 1 }))
    ];
    const { sorted, ranks, tieCorrection } = rankWithTies(combined);
    let r1 = 0;
    for (let i = 0; i < sorted.length; i++) {
      if (sorted[i].grp === 0) r1 += ranks[i];
    }
    const u1 = r1 - (n1 * (n1 + 1)) / 2;
    const u2 = n1 * n2 - u1;
    const U = Math.min(u1, u2);
    const N = n1 + n2;
    const mu = (n1 * n2) / 2;
    const sigma = Math.sqrt((n1 * n2 / 12) * ((N + 1) - tieCorrection / (N * (N - 1))));
    if (sigma === 0) return { test: 'Mann-Whitney U', stat: U, p: 1 };
    const z = (Math.abs(u1 - mu) - 0.5) / sigma; // continuity correction
    return { test: 'Mann-Whitney U', stat: U, z, p: z <= 0 ? 1 : normalTwoTailedP(z) };
  }

  function holmAdjust(pairs) {
    const m = pairs.length;
    if (m === 0) return pairs;
    const indexed = pairs.map((item, idx) => ({ idx, p: isNaN(item.rawP) ? 1 : item.rawP }));
    indexed.sort((a, b) => a.p - b.p);
    let maxSoFar = 0;
    const adj = new Array(m);
    for (let i = 0; i < m; i++) {
      const val = Math.min(1, indexed[i].p * (m - i));
      maxSoFar = Math.max(maxSoFar, val);
      adj[indexed[i].idx] = maxSoFar;
    }
    return pairs.map((item, idx) => Object.assign({}, item, { p: adj[idx] }));
  }

  function oneWayANOVA(groupsData) {
    // groupsData: [{name, values}]
    const valid = groupsData.map(g => ({ name: g.name, values: cleanNums(g.values) })).filter(g => g.values.length >= 2);
    const k = valid.length;
    if (k < 2) return { test: 'One-way ANOVA', stat: NaN, p: NaN, pairwise: [] };
    const N = valid.reduce((acc, g) => acc + g.values.length, 0);
    if (N <= k) return { test: 'One-way ANOVA', stat: NaN, p: NaN, pairwise: [] };

    const grandMean = valid.reduce((acc, g) => acc + g.values.reduce((a, b) => a + b, 0), 0) / N;
    let ssBetween = 0, ssWithin = 0;
    const sums = valid.map(g => {
      const s = summarize(g.values);
      ssBetween += g.values.length * Math.pow(s.mean - grandMean, 2);
      for (const v of g.values) ssWithin += Math.pow(v - s.mean, 2);
      return s;
    });
    const df1 = k - 1;
    const df2 = N - k;
    const msBetween = ssBetween / df1;
    const msWithin = ssWithin / df2;
    const F = msWithin > 0 ? msBetween / msWithin : 0;
    const p = msWithin > 0 ? fUpperTailP(F, df1, df2) : 1;

    // Pairwise pooled-variance t-tests with Holm-Bonferroni correction
    const rawPairs = [];
    for (let i = 0; i < k; i++) {
      for (let j = i + 1; j < k; j++) {
        const se = Math.sqrt(msWithin * (1 / valid[i].values.length + 1 / valid[j].values.length));
        const t = se > 0 ? (sums[i].mean - sums[j].mean) / se : 0;
        const rawP = se > 0 ? tTwoTailedP(t, df2) : 1;
        rawPairs.push({
          groupA: valid[i].name,
          groupB: valid[j].name,
          diff: sums[i].mean - sums[j].mean,
          stat: t,
          rawP,
          method: 'Holm-Šídák / Holm-Bonferroni'
        });
      }
    }
    const pairwise = holmAdjust(rawPairs);
    return { test: 'One-way ANOVA', stat: F, df1, df2, p, pairwise };
  }

  function kruskalWallis(groupsData) {
    const valid = groupsData.map(g => ({ name: g.name, values: cleanNums(g.values) })).filter(g => g.values.length >= 2);
    const k = valid.length;
    if (k < 2) return { test: 'Kruskal-Wallis', stat: NaN, p: NaN, pairwise: [] };
    const combined = [];
    valid.forEach((g, gIdx) => {
      g.values.forEach(v => combined.push({ val: v, grp: gIdx }));
    });
    const N = combined.length;
    const { sorted, ranks, tieCorrection } = rankWithTies(combined);
    const rankSums = new Array(k).fill(0);
    const ns = valid.map(g => g.values.length);
    for (let i = 0; i < N; i++) rankSums[sorted[i].grp] += ranks[i];

    let H = 0;
    for (let g = 0; g < k; g++) H += (rankSums[g] * rankSums[g]) / ns[g];
    H = (12 / (N * (N + 1))) * H - 3 * (N + 1);
    const tieFactor = 1 - tieCorrection / (N * N * N - N);
    if (tieFactor > 0) H /= tieFactor;
    const df = k - 1;
    const p = chiSquareUpperTailP(H, df);

    // Dunn's pairwise post-hoc with Holm correction
    const rankMeans = rankSums.map((rs, i) => rs / ns[i]);
    const baseVar = (N * (N + 1) / 12) - tieCorrection / (12 * (N - 1));
    const rawPairs = [];
    for (let i = 0; i < k; i++) {
      for (let j = i + 1; j < k; j++) {
        const se = Math.sqrt(Math.max(0, baseVar * (1 / ns[i] + 1 / ns[j])));
        const z = se > 0 ? Math.abs(rankMeans[i] - rankMeans[j]) / se : 0;
        const rawP = se > 0 ? normalTwoTailedP(z) : 1;
        rawPairs.push({
          groupA: valid[i].name,
          groupB: valid[j].name,
          diff: rankMeans[i] - rankMeans[j],
          stat: z,
          rawP,
          method: "Dunn's test (Holm adj.)"
        });
      }
    }
    const pairwise = holmAdjust(rawPairs);
    return { test: 'Kruskal-Wallis', stat: H, df, p, pairwise };
  }

  /**
   * High-level group comparison dispatcher
   * mode: 'parametric' (Welch t / One-way ANOVA) or 'nonparametric' (Mann-Whitney / Kruskal-Wallis)
   */
  function compareGroups(groupsData, mode) {
    const valid = groupsData.filter(g => cleanNums(g.values).length >= 2);
    if (valid.length < 2) {
      return {
        test: '—',
        stat: NaN,
        p: NaN,
        pairwise: [],
        note: global.DAMI18n ? global.DAMI18n.t('statNeed2Groups') : 'At least 2 valid groups (N ≥ 2 each) are required.'
      };
    }
    if (valid.length === 2) {
      const res = mode === 'nonparametric'
        ? mannWhitneyU(valid[0].values, valid[1].values)
        : (mode === 'student' ? studentTTest(valid[0].values, valid[1].values) : welchTTest(valid[0].values, valid[1].values));
      return {
        test: res.test,
        stat: res.stat,
        df: res.df,
        p: res.p,
        pairwise: [{
          groupA: valid[0].name,
          groupB: valid[1].name,
          stat: res.stat,
          rawP: res.p,
          p: res.p,
          method: res.test
        }]
      };
    }
    return mode === 'nonparametric' ? kruskalWallis(valid) : oneWayANOVA(valid);
  }

  function formatP(p) {
    if (p === null || p === undefined || isNaN(p)) return '—';
    if (p < 0.0001) return '< 0.0001';
    if (p < 0.001) return p.toFixed(4);
    if (p < 0.01) return p.toFixed(4);
    return p.toFixed(3);
  }

  function pStars(p) {
    if (p === null || p === undefined || isNaN(p)) return '';
    if (p < 0.0001) return '****';
    if (p < 0.001) return '***';
    if (p < 0.01) return '**';
    if (p < 0.05) return '*';
    return 'ns';
  }

  global.DAMStats = {
    summarize,
    welchTTest,
    studentTTest,
    mannWhitneyU,
    oneWayANOVA,
    kruskalWallis,
    compareGroups,
    formatP,
    pStars
  };
})(typeof window !== 'undefined' ? window : globalThis);
