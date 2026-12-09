#!/usr/bin/env python3
"""
Reproduce ALL statistics for the two LTRA portal exploratory case studies directly from portal/data/molecular.json:
  - Case Study 1: Clean resected NSCLC survival (GSE68465 OS, GSE42127 OS) + GSE229705 tumor vs adjacent-normal Welch t-test (BH-FDR).
  - Case Study 2: NSCLC ICI cross-platform checks (GSE161537 HOT vs COLD Welch t-test + OS; GSE135222 PFS).
"""
import json
import math
from pathlib import Path
import numpy as np
from scipy import stats


def logrank_and_cox_median(times, events, vals):
    mask = np.isfinite(times) & np.isfinite(events) & np.isfinite(vals) & (times >= 0)
    t, e, v = times[mask], events[mask], vals[mask]
    if len(t) < 10 or e.sum() < 3:
        return None
    med = np.median(v)
    hi = (v >= med).astype(int)
    if hi.sum() == 0 or hi.sum() == len(hi):
        hi = (v > med).astype(int)
    uniq_t = np.sort(np.unique(t[e == 1]))
    o1 = e1 = v1 = 0.0
    for ut in uniq_t:
        ar = t >= ut
        n = ar.sum()
        if n <= 1:
            continue
        n1 = (ar & (hi == 1)).sum()
        d = ((t == ut) & (e == 1)).sum()
        d1 = ((t == ut) & (e == 1) & (hi == 1)).sum()
        o1 += d1
        e1 += d * n1 / n
        v1 += (n1 * (n - n1) * d * (n - d)) / (n * n * (n - 1))
    chi2 = (o1 - e1) ** 2 / v1 if v1 > 0 else 0.0
    p_lr = float(stats.chi2.sf(chi2, 1))
    x = hi.astype(float)
    beta = 0.0
    hess = 0.0
    for _ in range(30):
        eb = np.exp(np.clip(beta * x, -20, 20))
        grad = hess = 0.0
        for ut in uniq_t:
            ar = t >= ut
            d = ((t == ut) & (e == 1)).sum()
            s0 = eb[ar].sum()
            if s0 <= 0:
                continue
            s1 = (x[ar] * eb[ar]).sum()
            s2 = (x[ar] ** 2 * eb[ar]).sum()
            x_ev = x[(t == ut) & (e == 1)].sum()
            grad += x_ev - d * (s1 / s0)
            hess += d * ((s2 / s0) - (s1 / s0) ** 2)
        if hess <= 1e-12:
            break
        step = grad / hess
        beta += step
        if abs(step) < 1e-8:
            break
    se = 1.0 / math.sqrt(hess) if hess > 0 else float("nan")
    return {
        "n": int(len(t)),
        "events": int(e.sum()),
        "hr": math.exp(beta),
        "ci_low": math.exp(beta - 1.96 * se),
        "ci_high": math.exp(beta + 1.96 * se),
        "p_logrank": p_lr,
    }


def welch_bh_fdr(study, group1_idx, group2_idx, highlight_genes):
    rows = []
    for g, vals in study["expr"].items():
        v1 = np.array([vals[i] for i in group1_idx if vals[i] is not None], dtype=float)
        v2 = np.array([vals[i] for i in group2_idx if vals[i] is not None], dtype=float)
        if len(v1) < 3 or len(v2) < 3:
            continue
        _, p = stats.ttest_ind(v1, v2, equal_var=False)
        rows.append((float(p), g, float(v1.mean() - v2.mean())))
    rows.sort()
    m_n = len(rows)
    pvals = np.array([r[0] for r in rows])
    qvals = np.clip(np.minimum.accumulate((pvals * m_n / np.arange(1, m_n + 1))[::-1])[::-1], 0, 1)
    n_sig = int((qvals < 0.05).sum())
    lookup = {rows[i][1]: (rows[i][2], rows[i][0], float(qvals[i])) for i in range(m_n)}
    return n_sig, m_n, {g: lookup[g] for g in highlight_genes if g in lookup}


def main():
    root = Path(__file__).resolve().parent.parent
    mol = json.loads((root / "portal/data/molecular.json").read_text(encoding="utf-8"))
    studies = {s["acc"]: s for s in mol["studies"]}

    print("=== SURVIVAL CASE-STUDY COMPARISONS (median-split Cox PH & log-rank) ===")
    checks = [
        ("GSE68465", "os", ["NKX2-1", "CCNB1", "MKI67", "MS4A1"]),
        ("GSE42127", "os", ["MS4A1", "MKI67", "NKX2-1"]),
        ("GSE161537", "os", ["PRF1", "CXCL9", "STAT1", "GZMB", "CD8A"]),
        ("GSE135222", "pfs", ["CXCL9", "CXCL10", "IFNG", "GZMB", "KRAS", "TP53"]),
    ]
    for acc, ep, genes in checks:
        s = studies[acc]
        samps = s["samples"]
        idx = [i for i, x in enumerate(samps) if not x.get("ctrl", False) and ep in x.get("s", {}) and x["s"][ep] is not None]
        times = np.array([samps[i]["s"][ep][0] for i in idx], dtype=float)
        events = np.array([samps[i]["s"][ep][1] for i in idx], dtype=float)
        print(f"\n{acc} ({ep.upper()}, clean n={len(idx)}, events={int(events.sum())}):")
        for g in genes:
            vals = s["expr"][g]
            arr = np.array([vals[i] if vals[i] is not None else np.nan for i in idx], dtype=float)
            r = logrank_and_cox_median(times, events, arr)
            print(f"  {g:8s}: HR={r['hr']:.2f} (95% CI {r['ci_low']:.2f}-{r['ci_high']:.2f}), log-rank p={r['p_logrank']:.4g}")

    print("\n=== DIFFERENTIAL EXPRESSION CASE-STUDY COMPARISONS (two-group unpaired Welch t-test, BH-FDR) ===")
    s229 = studies["GSE229705"]
    t_idx = [i for i, x in enumerate(s229["samples"]) if not x.get("ctrl", False)]
    n_idx = [i for i, x in enumerate(s229["samples"]) if x.get("ctrl", False)]
    n_sig, m_n, res = welch_bh_fdr(s229, t_idx, n_idx, ["TOP2A", "EPCAM", "MS4A1", "CCNB1", "MKI67"])
    print(f"\nGSE229705 LUAD (n={len(t_idx)}) vs adjacent normal (n={len(n_idx)}): {n_sig}/{m_n} BH-FDR < 0.05")
    for g, (diff, p, q) in res.items():
        print(f"  {g:8s}: diff={diff:+.2f} log2(CPM+1), p={p:.3e}, q={q:.3e}")

    s161 = studies["GSE161537"]
    hot_i = [i for i, x in enumerate(s161["samples"]) if x["g"].get("hot") == "HOT"]
    cold_i = [i for i, x in enumerate(s161["samples"]) if x["g"].get("hot") == "COLD"]
    n_sig, m_n, res = welch_bh_fdr(s161, hot_i, cold_i, ["GZMA", "CXCL9", "CD8A", "CXCL10", "GZMB", "PRF1"])
    print(f"\nGSE161537 HOT (n={len(hot_i)}) vs COLD (n={len(cold_i)}): {n_sig}/{m_n} BH-FDR < 0.05")
    for g, (diff, p, q) in res.items():
        print(f"  {g:8s}: diff={diff:+.2f}, p={p:.3e}, q={q:.3e}")


if __name__ == "__main__":
    main()
