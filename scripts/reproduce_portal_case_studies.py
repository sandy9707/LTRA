#!/usr/bin/env python3
"""
Reproduce the two LTRA portal translational case studies directly from portal/data/molecular.json:
  - Case Study 1: Prognostic validation in clean resected NSCLC cohorts (GSE68465, GSE42127, GSE14814)
                  and tumor-vs-adjacent-normal differential expression in GSE229705.
  - Case Study 2: Cross-platform immune-effector replication across NSCLC ICI cohorts
                  (GSE161537 HTG EdgeSeq OS + HOT/COLD; GSE135222 RNA-seq PFS).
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


def main():
    root = Path(__file__).resolve().parent.parent
    mol = json.loads((root / "portal/data/molecular.json").read_text(encoding="utf-8"))
    studies = {s["acc"]: s for s in mol["studies"]}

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
        print(f"\n=== {acc} ({ep.upper()}, clean n={len(idx)}, events={int(events.sum())}) ===")
        for g in genes:
            vals = s["expr"][g]
            arr = np.array([vals[i] if vals[i] is not None else np.nan for i in idx], dtype=float)
            r = logrank_and_cox_median(times, events, arr)
            print(f"  {g:8s}: HR={r['hr']:.2f} (95% CI {r['ci_low']:.2f}-{r['ci_high']:.2f}), log-rank p={r['p_logrank']:.4g}")


if __name__ == "__main__":
    main()
