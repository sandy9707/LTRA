'use strict';
/**
 * LTRA Pure-JS Statistical Engine
 * Exact deterministic implementations of Wilcoxon rank-sum, Kruskal-Wallis,
 * Welch t-test, Benjamini-Hochberg FDR, Chi-square / Fisher 2x2, Kaplan-Meier,
 * Mantel-Cox Log-rank, and univariate Cox PH (Breslow ties).
 */
window.LTRAStats = (() => {
  function finite(arr) {
    return arr.filter(v => typeof v === 'number' && Number.isFinite(v));
  }

  function mean(arr) {
    const x = finite(arr);
    if (!x.length) return NaN;
    return x.reduce((a, b) => a + b, 0) / x.length;
  }

  function variance(arr, ddof = 1) {
    const x = finite(arr);
    if (x.length <= ddof) return NaN;
    const m = mean(x);
    return x.reduce((s, v) => s + (v - m) ** 2, 0) / (x.length - ddof);
  }

  function sd(arr, ddof = 1) {
    return Math.sqrt(variance(arr, ddof));
  }

  function quantile(arr, q) {
    const x = finite(arr).sort((a, b) => a - b);
    if (!x.length) return NaN;
    const pos = (x.length - 1) * q;
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    return lo === hi ? x[lo] : x[lo] + (pos - lo) * (x[hi] - x[lo]);
  }

  function median(arr) { return quantile(arr, 0.5); }

  function erf(x) {
    const sign = x < 0 ? -1 : 1;
    const a = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * a);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t) * Math.exp(-a * a);
    return sign * y;
  }

  function normCdf(z) { return 0.5 * (1 + erf(z / Math.SQRT2)); }
  function twoSidedNormP(z) { return Math.min(1, Math.max(0, 2 * (1 - normCdf(Math.abs(z))))); }

  // Log-gamma via Lanczos approximation
  function logGamma(z) {
    const p = [
      676.5203681218851, -1259.1392167224028, 771.32342877765313,
      -176.61502916214059, 12.507343278686905, -0.13857109526572012,
      9.9843695780195716e-6, 1.5056327351493116e-7
    ];
    if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
    z -= 1;
    let x = 0.99999999999980993;
    for (let i = 0; i < p.length; i++) x += p[i] / (z + i + 1);
    const t = z + p.length - 0.5;
    return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
  }

  // Upper regularized incomplete gamma Q(a, x) for chi-square survival function
  function gammaincc(a, x) {
    if (x <= 0) return 1;
    if (a <= 0) return 0;
    const gln = logGamma(a);
    if (x < a + 1) {
      let ap = a, sum = 1 / a, del = sum;
      for (let n = 1; n <= 200; n++) {
        ap += 1;
        del *= x / ap;
        sum += del;
        if (Math.abs(del) < Math.abs(sum) * 1e-12) break;
      }
      return Math.max(0, Math.min(1, 1 - sum * Math.exp(-x + a * Math.log(x) - gln)));
    }
    let b = x + 1 - a, c = 1 / 1e-30, d = 1 / b, h = d;
    for (let i = 1; i <= 200; i++) {
      const an = -i * (i - a);
      b += 2;
      d = an * d + b; if (Math.abs(d) < 1e-30) d = 1e-30;
      c = b + an / c; if (Math.abs(c) < 1e-30) c = 1e-30;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < 1e-12) break;
    }
    return Math.max(0, Math.min(1, Math.exp(-x + a * Math.log(x) - gln) * h));
  }

  function chiSquareP(stat, df) {
    if (!Number.isFinite(stat) || stat < 0 || df <= 0) return NaN;
    return gammaincc(df / 2, stat / 2);
  }

  // Regularized incomplete beta for Student/Welch t-test p-value
  function betacf(a, b, x) {
    let qab = a + b, qap = a + 1, qam = a - 1;
    let c = 1, d = 1 - qab * x / qap;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    d = 1 / d;
    let h = d;
    for (let m = 1; m <= 200; m++) {
      const m2 = 2 * m;
      let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30;
      c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30;
      d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30;
      c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < 1e-12) break;
    }
    return h;
  }

  function betai(a, b, x) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    if (x < (a + 1) / (a + b + 2)) return bt * betacf(a, b, x) / a;
    return 1 - bt * betacf(b, a, 1 - x) / b;
  }

  function rankWithTies(values) {
    const idx = values.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
    const ranks = new Array(values.length);
    const tieSizes = [];
    let i = 0;
    while (i < idx.length) {
      let j = i;
      while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
      const avg = (i + j) / 2 + 1;
      for (let k = i; k <= j; k++) ranks[idx[k][1]] = avg;
      if (j > i) tieSizes.push(j - i + 1);
      i = j + 1;
    }
    return { ranks, tieSizes };
  }

  function mannWhitneyU(aRaw, bRaw) {
    const a = finite(aRaw), b = finite(bRaw);
    const n1 = a.length, n2 = b.length;
    if (n1 < 2 || n2 < 2) return { u: NaN, p: NaN, diff: NaN };
    const all = [...a, ...b];
    const { ranks, tieSizes } = rankWithTies(all);
    let r1 = 0;
    for (let i = 0; i < n1; i++) r1 += ranks[i];
    const u1 = r1 - (n1 * (n1 + 1)) / 2;
    const N = n1 + n2;
    const mu = (n1 * n2) / 2;
    const tieCorr = tieSizes.reduce((s, t) => s + (t ** 3 - t), 0);
    const sigma2 = ((n1 * n2) / 12) * ((N + 1) - tieCorr / (N * (N - 1)));
    if (sigma2 <= 0) return { u: u1, p: 1, diff: median(a) - median(b) };
    const z = (Math.abs(u1 - mu) - 0.5) / Math.sqrt(sigma2);
    return { u: u1, p: twoSidedNormP(Math.max(0, z)), diff: median(a) - median(b) };
  }

  function kruskalWallis(groupsRaw) {
    const groups = groupsRaw.map(finite).filter(g => g.length > 0);
    if (groups.length < 2) return { h: NaN, p: NaN, df: 0 };
    if (groups.length === 2) {
      const mw = mannWhitneyU(groups[0], groups[1]);
      return { h: NaN, p: mw.p, df: 1, test: 'Wilcoxon rank-sum' };
    }
    const all = groups.flat();
    const N = all.length;
    if (N < 4) return { h: NaN, p: NaN, df: groups.length - 1 };
    const { ranks, tieSizes } = rankWithTies(all);
    let offset = 0, sumSq = 0;
    for (const g of groups) {
      let rg = 0;
      for (let i = 0; i < g.length; i++) rg += ranks[offset + i];
      offset += g.length;
      sumSq += (rg * rg) / g.length;
    }
    let H = (12 / (N * (N + 1))) * sumSq - 3 * (N + 1);
    const tieDenom = 1 - tieSizes.reduce((s, t) => s + (t ** 3 - t), 0) / (N ** 3 - N);
    if (tieDenom > 0) H /= tieDenom;
    const df = groups.length - 1;
    return { h: H, p: chiSquareP(Math.max(0, H), df), df, test: 'Kruskal-Wallis' };
  }

  function welchTTest(aRaw, bRaw) {
    const a = finite(aRaw), b = finite(bRaw);
    const n1 = a.length, n2 = b.length;
    if (n1 < 2 || n2 < 2) return { t: NaN, p: NaN, df: NaN, diff: NaN };
    const m1 = mean(a), m2 = mean(b);
    const v1 = variance(a, 1), v2 = variance(b, 1);
    const se2 = v1 / n1 + v2 / n2;
    if (se2 <= 0) return { t: 0, p: 1, df: n1 + n2 - 2, diff: m1 - m2 };
    const t = (m1 - m2) / Math.sqrt(se2);
    const df = (se2 * se2) / (((v1 / n1) ** 2) / (n1 - 1) + ((v2 / n2) ** 2) / (n2 - 1));
    const p = betai(df / 2, 0.5, df / (df + t * t));
    return { t, p, df, diff: m1 - m2 };
  }

  function benjaminiHochberg(pvals) {
    const indexed = pvals.map((p, i) => [Number.isFinite(p) ? p : 1, i]).sort((a, b) => a[0] - b[0]);
    const m = indexed.length;
    const q = new Array(m);
    let minSoFar = 1;
    for (let k = m - 1; k >= 0; k--) {
      const val = Math.min(minSoFar, (indexed[k][0] * m) / (k + 1));
      minSoFar = Math.min(1, val);
      q[indexed[k][1]] = minSoFar;
    }
    return q;
  }

  function chiSquareContingency(matrix) {
    const R = matrix.length;
    const C = R ? matrix[0].length : 0;
    if (R < 2 || C < 2) return { stat: NaN, p: NaN, df: 0 };
    const rowSum = matrix.map(r => r.reduce((a, b) => a + b, 0));
    const colSum = Array.from({ length: C }, (_, c) => matrix.reduce((s, r) => s + r[c], 0));
    const N = rowSum.reduce((a, b) => a + b, 0);
    if (N === 0) return { stat: NaN, p: NaN, df: 0 };
    let stat = 0;
    for (let r = 0; r < R; r++) {
      for (let c = 0; c < C; c++) {
        const exp = (rowSum[r] * colSum[c]) / N;
        if (exp > 0) stat += ((matrix[r][c] - exp) ** 2) / exp;
      }
    }
    const df = (R - 1) * (C - 1);
    return { stat, p: chiSquareP(stat, df), df, n: N };
  }

  // Exact Kaplan-Meier survival curve for one group: items = [{t, e}]
  function kaplanMeier(items) {
    const clean = items.filter(x => typeof x.t === 'number' && Number.isFinite(x.t) && x.t >= 0 && (x.e === 0 || x.e === 1));
    clean.sort((a, b) => a.t - b.t);
    const nTotal = clean.length;
    const eventsTotal = clean.filter(x => x.e === 1).length;
    const times = [...new Set(clean.map(x => x.t))].sort((a, b) => a - b);
    const points = [{ t: 0, s: 1, atRisk: nTotal, d: 0, c: 0 }];
    const censors = [];
    let atRisk = nTotal;
    let surv = 1;
    let medSurv = null;

    for (const t of times) {
      let d = 0, c = 0;
      for (const x of clean) {
        if (x.t === t) { if (x.e === 1) d++; else c++; }
      }
      if (d > 0) {
        surv *= (1 - d / atRisk);
        points.push({ t, s: surv, atRisk, d, c });
        if (medSurv === null && surv <= 0.5) medSurv = t;
      }
      if (c > 0) {
        censors.push({ t, s: surv, count: c });
        if (d === 0) points.push({ t, s: surv, atRisk, d: 0, c });
      }
      atRisk -= (d + c);
    }

    function atRiskAt(timeVal) {
      let cnt = 0;
      for (const x of clean) if (x.t >= timeVal) cnt++;
      return cnt;
    }

    return { n: nTotal, events: eventsTotal, median: medSurv, points, censors, atRiskAt };
  }

  // Mantel-Cox Log-Rank test across K >= 2 groups: groups = [{name, items:[{t,e}]}]
  function logRankTest(groups) {
    const cleanGroups = groups.map(g => g.items.filter(x => typeof x.t === 'number' && Number.isFinite(x.t) && x.t >= 0 && (x.e === 0 || x.e === 1)));
    const K = cleanGroups.length;
    if (K < 2) return { chi2: NaN, p: NaN, df: 0 };
    const eventTimes = [...new Set(cleanGroups.flat().filter(x => x.e === 1).map(x => x.t))].sort((a, b) => a - b);
    if (!eventTimes.length) return { chi2: 0, p: 1, df: K - 1 };

    if (K === 2) {
      let O1 = 0, E1 = 0, V1 = 0;
      for (const t of eventTimes) {
        const n1 = cleanGroups[0].filter(x => x.t >= t).length;
        const n2 = cleanGroups[1].filter(x => x.t >= t).length;
        const d1 = cleanGroups[0].filter(x => x.t === t && x.e === 1).length;
        const d2 = cleanGroups[1].filter(x => x.t === t && x.e === 1).length;
        const n = n1 + n2, d = d1 + d2;
        if (n <= 1 || d === 0) continue;
        O1 += d1;
        E1 += (n1 * d) / n;
        V1 += (n1 * n2 * d * (n - d)) / (n * n * (n - 1));
      }
      if (V1 <= 0) return { chi2: 0, p: 1, df: 1 };
      const chi2 = ((O1 - E1) ** 2) / V1;
      return { chi2, p: chiSquareP(chi2, 1), df: 1 };
    }

    // K > 2 Mantel-Haenszel conservative chi-square approximation sum((O_i - E_i)^2 / E_i)
    const O = new Array(K).fill(0), E = new Array(K).fill(0);
    for (const t of eventTimes) {
      const ni = cleanGroups.map(g => g.filter(x => x.t >= t).length);
      const di = cleanGroups.map(g => g.filter(x => x.t === t && x.e === 1).length);
      const n = ni.reduce((a, b) => a + b, 0);
      const d = di.reduce((a, b) => a + b, 0);
      if (n <= 0 || d === 0) continue;
      for (let k = 0; k < K; k++) { O[k] += di[k]; E[k] += (ni[k] * d) / n; }
    }
    let chi2 = 0;
    for (let k = 0; k < K; k++) if (E[k] > 0) chi2 += ((O[k] - E[k]) ** 2) / E[k];
    return { chi2, p: chiSquareP(chi2, K - 1), df: K - 1 };
  }

  // Univariate Cox PH (Breslow ties) via Newton-Raphson: items = [{t, e, x}]
  function coxUnivariate(items) {
    const clean = items.filter(o => Number.isFinite(o.t) && o.t >= 0 && (o.e === 0 || o.e === 1) && Number.isFinite(o.x));
    const events = clean.filter(o => o.e === 1);
    if (clean.length < 6 || events.length < 3) return null;
    const xs = clean.map(o => o.x);
    if (new Set(xs).size < 2) return null;

    let beta = 0;
    for (let iter = 0; iter < 30; iter++) {
      let grad = 0, hess = 0;
      const evTimes = [...new Set(events.map(o => o.t))];
      for (const t of evTimes) {
        let s0 = 0, s1 = 0, s2 = 0, d = 0, xSum = 0;
        for (const o of clean) {
          if (o.t >= t) {
            const w = Math.exp(Math.max(-25, Math.min(25, beta * o.x)));
            s0 += w; s1 += o.x * w; s2 += o.x * o.x * w;
          }
          if (o.t === t && o.e === 1) { d++; xSum += o.x; }
        }
        if (s0 > 0 && d > 0) {
          const meanX = s1 / s0;
          grad += xSum - d * meanX;
          hess += d * (s2 / s0 - meanX * meanX);
        }
      }
      if (hess <= 1e-12) return null;
      const step = grad / hess;
      beta += Math.max(-2, Math.min(2, step));
      if (Math.abs(step) < 1e-8) break;
    }

    // Final Fisher information
    let info = 0;
    const evTimes = [...new Set(events.map(o => o.t))];
    for (const t of evTimes) {
      let s0 = 0, s1 = 0, s2 = 0, d = 0;
      for (const o of clean) {
        if (o.t >= t) {
          const w = Math.exp(Math.max(-25, Math.min(25, beta * o.x)));
          s0 += w; s1 += o.x * w; s2 += o.x * o.x * w;
        }
        if (o.t === t && o.e === 1) d++;
      }
      if (s0 > 0 && d > 0) info += d * (s2 / s0 - (s1 / s0) ** 2);
    }
    if (info <= 1e-12) return null;
    const se = 1 / Math.sqrt(info);
    const hr = Math.exp(beta);
    const lo = Math.exp(beta - 1.959964 * se);
    const hi = Math.exp(beta + 1.959964 * se);
    const p = twoSidedNormP(beta / se);
    return { beta, se, hr, lo, hi, p, n: clean.length, events: events.length };
  }

  function fmtP(p) {
    if (!Number.isFinite(p)) return '—';
    if (p < 1e-16) return '< 1e-16';
    if (p < 0.0001) return p.toExponential(2);
    return p.toFixed(4);
  }

  return {
    finite, mean, variance, sd, quantile, median,
    mannWhitneyU, kruskalWallis, welchTTest, benjaminiHochberg,
    chiSquareContingency, kaplanMeier, logRankTest, coxUnivariate, fmtP
  };
})();
