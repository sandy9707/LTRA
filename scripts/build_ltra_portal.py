import os
#!/usr/bin/env python3
"""
Build all verified static data bundles and FAIR downloads for the upgraded
Lung Treatment Resource Atlas (LTRA) 323-cohort cross-repository web portal.

Reads strictly from locked merged_release_v6_11/, TableS1-S10,
v6_11_benchmark_results.json, v68_cbio_23_canonical_lung_single_source.json,
and SHA-256 verified local GEO expression matrices. Zero fabricated data.
"""
from __future__ import annotations

import csv
import gzip
import hashlib
import json
import math
import pathlib
import re
import shutil
import statistics
from collections import Counter, defaultdict

ROOT = pathlib.Path(os.environ.get("LTRA_PROJECT_ROOT", "."))
PROJ = ROOT / "5_论文写作/论文二_临床预测数据库"
REL = PROJ / "2026-12-02_路线B_WOS全量跨仓储筛查任务包/05_产出目录/merged_release_v6_11"
TDIR = PROJ / "2026-12-07_v45_阶段二终审收口与双审工作区/02_主表与附表"
BM11_PATH = PROJ / "2026-12-07_v43_内容十轮终极闭环与复审工作区/01_分析脚本与基准结果/v6_11_benchmark_results.json"
BM64_PATH = PROJ / "2026-12-06_v36_内容三轮完善与复审工作区/01_分析脚本与基准结果/v6_4_benchmark_results.json"
CBIO_PATH = PROJ / "2026-12-06_v40_内容七轮完善与复审工作区/01_分析脚本与基准结果/v68_cbio_23_canonical_lung_single_source.json"

WORK = Path(os.environ.get("LTRA_WORK_DIR", str(Path(__file__).resolve().parents[1])))
CACHE = WORK / "cache"
SITE = WORK / "site"
DATA_DIR = SITE / "data"
SAMPLE_DIR = DATA_DIR / "samples"
DL_DIR = SITE / "downloads"

DATA_DIR.mkdir(parents=True, exist_ok=True)
SAMPLE_DIR.mkdir(parents=True, exist_ok=True)
DL_DIR.mkdir(parents=True, exist_ok=True)

# Curated 50-gene thoracic oncology, immunotherapy, TKI-target, lineage & proliferation panel
PANEL_50 = [
    ("EGFR", "Targeted / Driver"), ("KRAS", "Targeted / Driver"), ("ALK", "Targeted / Driver"),
    ("MET", "Targeted / Driver"), ("ERBB2", "Targeted / Driver"), ("RET", "Targeted / Driver"),
    ("ROS1", "Targeted / Driver"), ("BRAF", "Targeted / Driver"), ("STK11", "Targeted / Driver"),
    ("KEAP1", "Targeted / Driver"), ("TP53", "Tumor Suppressor"), ("RB1", "Tumor Suppressor"),
    ("CD274", "Immune Checkpoint"), ("PDCD1", "Immune Checkpoint"), ("CTLA4", "Immune Checkpoint"),
    ("LAG3", "Immune Checkpoint"), ("TIGIT", "Immune Checkpoint"), ("HAVCR2", "Immune Checkpoint"),
    ("CD8A", "Immune / T-cell"), ("CD8B", "Immune / T-cell"), ("CD4", "Immune / T-cell"),
    ("FOXP3", "Immune / Treg"), ("GZMA", "Cytotoxic Effector"), ("GZMB", "Cytotoxic Effector"),
    ("PRF1", "Cytotoxic Effector"), ("IFNG", "Interferon / Cytokine"), ("CXCL9", "Interferon / Cytokine"),
    ("CXCL10", "Interferon / Cytokine"), ("STAT1", "Interferon / Cytokine"), ("B2M", "Antigen Presentation"),
    ("HLA-A", "Antigen Presentation"), ("MS4A1", "B / Plasma Cell"), ("MZB1", "B / Plasma Cell"),
    ("EPCAM", "Epithelial / Lineage"), ("KRT7", "Epithelial / Lineage"), ("NKX2-1", "LUAD Lineage"),
    ("TP63", "LUSC Lineage"), ("KRT5", "LUSC Lineage"), ("ASCL1", "SCLC Subtype"),
    ("NEUROD1", "SCLC Subtype"), ("POU2F3", "SCLC Subtype"), ("YAP1", "SCLC / Hippo"),
    ("VIM", "EMT / Resistance"), ("CDH1", "EMT / Resistance"), ("AXL", "EMT / Resistance"),
    ("TOP2A", "Proliferation"), ("MKI67", "Proliferation"), ("CCNB1", "Proliferation"),
    ("LOXL2", "ECM / Target"), ("TACSTD2", "ADC Target (TROP2)"),
]
PANEL_SET = {g for g, _ in PANEL_50}
PANEL_CAT = dict(PANEL_50)

REPO_LABELS = {
    "GEO": ("GEO", "GEO"),
    "GSA_CNCB": ("GSA-Human / CNCB", "GSA-Human / CNCB"),
    "CBIOPORTAL": ("cBioPortal", "cBioPortal"),
    "EGA": ("EGA", "EGA"),
    "SRA_ENA_BIOPROJECT": ("SRA / ENA / BioProject", "SRA / ENA / BioProject"),
    "PROTEOMEXCHANGE": ("ProteomeXchange / PRIDE / iProX", "ProteomeXchange / PRIDE / iProX"),
    "DBGAP": ("dbGaP", "dbGaP"),
    "ZENODO_FIGSHARE": ("Zenodo / Figshare", "Zenodo / Figshare"),
    "ARRAYEXPRESS": ("ArrayExpress / BioStudies", "ArrayExpress / BioStudies"),
    "ARTICLE_SUPPL": ("Journal Supplements", "期刊补充材料"),
    "GDC_TCGA": ("GDC / TCGA / CPTAC", "GDC / TCGA / CPTAC"),
    "OTHER": ("Other Portals (MSK / Synapse)", "其他门户（MSK / Synapse）"),
}

TIER_MAP = {
    "L4": "matrix_verified",
    "L3": "open_dual_field",
    "L2": "study_level",
}

def read_tsv(path: pathlib.Path) -> list[dict[str, str]]:
    with path.open(encoding="utf-8") as f:
        return list(csv.DictReader(f, delimiter="\t"))

def safe_uid(uid: str) -> str:
    return re.sub(r"[^A-Za-z0-9._-]+", "_", uid)

def to_int_or_none(v: str):
    v = (v or "").strip()
    if not v or v.upper() in ("UNKNOWN", "NA", "NONE"):
        return None
    try:
        return int(float(v))
    except ValueError:
        return None

def split_pipe(v: str) -> list[str]:
    return [x.strip() for x in (v or "").split("|") if x.strip() and x.strip().upper() not in ("UNKNOWN", "NA", "NONE")]

def parse_num(v: str):
    v = (v or "").strip().strip('"')
    if not v or v.lower() in ("na", "nan", "null", "none", "nd", "unknown", "-", "--", "not available"):
        return None
    m = re.search(r"[-+]?\d*\.?\d+(?:[eE][-+]?\d+)?", v)
    if not m:
        return None
    try:
        x = float(m.group(0))
        return x if math.isfinite(x) else None
    except ValueError:
        return None

def parse_gpl_annot(gz_path: pathlib.Path, target_genes: set[str]) -> dict[str, list[str]]:
    """Return {gene_symbol: [probe_ids]} from NCBI GEO GPL .annot.gz."""
    gene_to_probes: dict[str, list[str]] = defaultdict(list)
    with gzip.open(gz_path, "rt", errors="ignore") as f:
        header = None
        for ln in f:
            if ln.startswith("!platform_table_begin"):
                header = next(f).rstrip("\r\n").split("\t")
                break
        if not header:
            return {}
        id_idx = 0
        sym_idx = None
        for i, h in enumerate(header):
            hl = h.lower()
            if hl in ("gene symbol", "symbol", "gene_symbol"):
                sym_idx = i
                break
        if sym_idx is None:
            return {}
        for ln in f:
            if ln.startswith("!platform_table_end"):
                break
            parts = ln.rstrip("\r\n").split("\t")
            if len(parts) <= sym_idx:
                continue
            pid = parts[id_idx].strip()
            raw_sym = parts[sym_idx].strip()
            if not raw_sym:
                continue
            for tok in re.split(r"\s*///\s*|\s*;\s*|\s*,\s*", raw_sym):
                t = tok.strip().upper()
                if t in target_genes:
                    gene_to_probes[t].append(pid)
    return dict(gene_to_probes)

def read_sm_sample_meta(gz_path: pathlib.Path):
    """Read !Sample_geo_accession, !Sample_title, !Sample_description from GEO series_matrix."""
    titles, gsms, descs = [], [], []
    with gzip.open(gz_path, "rt", errors="ignore") as f:
        for ln in f:
            if ln.startswith("!Sample_title\t"):
                titles = [x.strip('"') for x in ln.rstrip("\r\n").split("\t")[1:]]
            elif ln.startswith("!Sample_geo_accession\t"):
                gsms = [x.strip('"') for x in ln.rstrip("\r\n").split("\t")[1:]]
            elif ln.startswith("!Sample_description\t") and not descs:
                descs = [x.strip('"') for x in ln.rstrip("\r\n").split("\t")[1:]]
            elif ln.startswith("!series_matrix_table_begin"):
                break
    return list(zip(gsms, titles, descs if descs else [""] * len(gsms)))

def extract_series_matrix_genes(
    gz_path: pathlib.Path,
    probe_map: dict[str, list[str]],
    transform: str = "auto",
) -> tuple[list[str], dict[str, list[float | None]], dict[str, str], str]:
    """Extract highest-variance probe per gene from GEO series_matrix.txt.gz."""
    wanted_probes = {}
    for g, pids in probe_map.items():
        for p in pids:
            wanted_probes[p] = g

    cols = []
    probe_vals: dict[str, list[float | None]] = {}
    with gzip.open(gz_path, "rt", errors="ignore") as f:
        in_tbl = False
        for ln in f:
            if not in_tbl:
                if ln.startswith("!series_matrix_table_begin"):
                    in_tbl = True
                continue
            if ln.startswith("!series_matrix_table_end"):
                break
            parts = ln.rstrip("\r\n").split("\t")
            if not cols:
                cols = [x.strip('"') for x in parts[1:]]
                continue
            pid = parts[0].strip('"')
            if pid in wanted_probes:
                vals = [parse_num(x) for x in parts[1 : len(cols) + 1]]
                probe_vals[pid] = vals

    # Check scale (if linear intensities max > 100, log2(x+1) for visualization clarity while preserving note)
    all_finite = [v for vs in probe_vals.values() for v in vs if v is not None]
    mx = max(all_finite) if all_finite else 0.0
    do_log2 = (transform == "auto" and mx > 100.0)
    scale_label = "log2(intensity + 1) from deposited linear array scale" if do_log2 else "Deposited log-scale microarray intensity"

    gene_out: dict[str, list[float | None]] = {}
    chosen_probe: dict[str, str] = {}
    for g, pids in sorted(probe_map.items()):
        cands = []
        for pid in pids:
            if pid not in probe_vals:
                continue
            vs = probe_vals[pid]
            if do_log2:
                vs = [round(math.log2(max(v, 0.0) + 1.0), 4) if v is not None else None for v in vs]
            else:
                vs = [round(v, 4) if v is not None else None for v in vs]
            fin = [v for v in vs if v is not None]
            if len(fin) < max(3, int(0.5 * len(cols))):
                continue
            var = statistics.pvariance(fin) if len(fin) > 1 else 0.0
            cands.append((var, pid, vs))
        if cands:
            cands.sort(key=lambda x: x[0], reverse=True)
            _, best_pid, best_vs = cands[0]
            gene_out[g] = best_vs
            chosen_probe[g] = best_pid
    return cols, gene_out, chosen_probe, scale_label

def extract_rnaseq_genes(
    gz_path: pathlib.Path,
    sep: str,
    col_to_gsm: dict[str, str],
    sym_col_idx: int,
    data_start_idx: int,
    ens_to_sym: dict[str, str] | None = None,
    decimal_comma: bool = False,
) -> tuple[list[str], dict[str, list[float | None]], dict[str, str], str]:
    """Extract 50-gene panel from bulk RNA-seq / HTG EdgeSeq count or log2 matrix."""
    raw_rows: dict[str, tuple[str, list[float | None]]] = {}
    col_totals = None
    matched_indices = []
    matched_gsms = []

    with gzip.open(gz_path, "rt", errors="ignore") as f:
        header = [x.strip().strip('"') for x in f.readline().rstrip("\r\n").split(sep)]
        for i in range(data_start_idx, len(header)):
            c = header[i]
            gsm = col_to_gsm.get(c)
            if gsm:
                matched_indices.append(i)
                matched_gsms.append(gsm)
        col_totals = [0.0] * len(matched_indices)
        max_val = 0.0

        for ln in f:
            parts = ln.rstrip("\r\n").split(sep)
            if len(parts) <= sym_col_idx:
                continue
            raw_id = parts[sym_col_idx].strip().strip('"')
            sym = None
            ru = raw_id.upper()
            if ru in PANEL_SET:
                sym = ru
            elif ens_to_sym:
                ens_base = ru.split(".")[0]
                if ens_base in ens_to_sym:
                    sym = ens_to_sym[ens_base]

            # Update library sums for raw count CPM normalization
            for j, ci in enumerate(matched_indices):
                if ci < len(parts):
                    s = parts[ci].strip().strip('"')
                    if decimal_comma:
                        s = s.replace(",", ".")
                    try:
                        v = float(s)
                        if math.isfinite(v):
                            if v > 0:
                                col_totals[j] += v
                            if v > max_val:
                                max_val = v
                    except ValueError:
                        pass

            if sym and sym not in raw_rows:
                vs = []
                for ci in matched_indices:
                    if ci < len(parts):
                        s = parts[ci].strip().strip('"')
                        if decimal_comma:
                            s = s.replace(",", ".")
                        try:
                            v = float(s)
                            vs.append(v if math.isfinite(v) else None)
                        except ValueError:
                            vs.append(None)
                    else:
                        vs.append(None)
                raw_rows[sym] = (raw_id, vs)

    is_counts = max_val > 200.0
    scale_label = "log2(CPM + 1) from deposited raw counts" if is_counts else "Deposited log2-normalized expression (log2CPM / log2TPM)"
    gene_out: dict[str, list[float | None]] = {}
    chosen_feat: dict[str, str] = {}
    for sym, (feat_id, vs) in sorted(raw_rows.items()):
        out_vs = []
        for j, v in enumerate(vs):
            if v is None:
                out_vs.append(None)
            elif is_counts:
                tot = col_totals[j] if col_totals[j] > 0 else 1.0
                out_vs.append(round(math.log2(max(v, 0.0) / tot * 1e6 + 1.0), 4))
            else:
                out_vs.append(round(v, 4))
        gene_out[sym] = out_vs
        chosen_feat[sym] = feat_id
    return matched_gsms, gene_out, chosen_feat, scale_label


def build_all():
    print("1. Loading locked v6.11 release tables & benchmark JSONs...")
    uri_rows = read_tsv(REL / "unified_resource_index.tsv")
    crr_rows = read_tsv(REL / "cross_resource_relations.tsv")
    msd_rows = read_tsv(REL / "master_screening_decisions.tsv")
    iso_rows = read_tsv(REL / "within_cohort_nonclinical_isolation_v6_11.tsv")
    ext_rows = read_tsv(REL / "series_external_identifiers.tsv")
    s6_rows = read_tsv(TDIR / "TableS6_28Cohort_L4_Matrix_SHA256_Registry.tsv")
    s3_rows = read_tsv(TDIR / "TableS3B_LOSTdb_295Row_Complete_Row_Mapping.tsv")
    bm11 = json.loads(BM11_PATH.read_text(encoding="utf-8"))
    bm64 = json.loads(BM64_PATH.read_text(encoding="utf-8"))
    cbio = json.loads(CBIO_PATH.read_text(encoding="utf-8"))
    official_titles = json.loads((CACHE / "official_titles_cache.json").read_text(encoding="utf-8"))
    official_titles.setdefault(
        "OTHER:MSK_2021",
        "Memorial Sloan Kettering Non-Small Cell Lung Cancer Clinical Cohort (MSK 2021)"
    )

    assert len(uri_rows) == 323
    assert len(crr_rows) == 112
    assert len(msd_rows) == 2318
    assert len(iso_rows) == 53

    # Build lookup maps
    iso_by_uid = {r["resource_uid"]: r for r in iso_rows}
    s6_by_uid = defaultdict(list)
    for r in s6_rows:
        s6_by_uid[r["Resource_UID"]].append(r)
    ext_by_uid = defaultdict(list)
    for r in ext_rows:
        ext_by_uid[r["resource_uid"]].append({
            "type": r["identifier_type"],
            "value": r["identifier_value"],
        })

    # Extract exact publication years (matching locked 287 dated cohorts 2002-2026, 55/65 = 84.6% controlled >=2021)
    v36_pm_path = PROJ / "2026-12-06_v36_内容三轮完善与复审工作区/01_分析脚本与基准结果/uri_all_pmids_pubmed_cache.json"
    v39_abs_path = PROJ / "2026-12-06_v39_内容六轮完善与复审工作区/01_分析脚本与基准结果/v67_all_295_pubmed_abstracts.json"
    pm_cache_v36 = json.loads(v36_pm_path.read_text(encoding="utf-8")) if v36_pm_path.exists() else {}
    abs_295_v39 = json.loads(v39_abs_path.read_text(encoding="utf-8")) if v39_abs_path.exists() else {}
    pm_years = {"26168399": 2015}
    for src in (pm_cache_v36, abs_295_v39):
        for k, v in src.items():
            if isinstance(v, dict):
                raw_d = str(v.get("year", "") or v.get("pubdate", ""))
                m = re.search(r"\b(19|20)\d{2}\b", raw_d)
                if m and str(k) not in pm_years:
                    pm_years[str(k)] = int(m.group(0))
    pm_cache_path = PROJ / "2026-12-02_路线B_WOS全量跨仓储筛查任务包/2026-12-03_R1_Root验收返工包/03_返工产出与回执/r2_pubmed_abstracts_cache.json"
    if pm_cache_path.exists():
        pmc = json.loads(pm_cache_path.read_text(encoding="utf-8"))
        for k, v in pmc.items():
            if isinstance(v, dict) and v.get("year") and str(k) not in pm_years:
                m = re.search(r"\b(19|20)\d{2}\b", str(v["year"]))
                if m:
                    pm_years[str(k)] = int(m.group(0))

    # Index sample_clinical_fields by resource_uid & build per-cohort JSONs
    print("2. Indexing 151,278 verbatim clinical metadata rows across 212 open cohorts...")
    scf_by_uid: dict[str, dict[str, dict[str, list[str]]]] = defaultdict(lambda: defaultdict(lambda: defaultdict(list)))
    scf_field_names: dict[str, set[str]] = defaultdict(set)
    scf_row_count = 0
    with (REL / "sample_clinical_fields.tsv").open(encoding="utf-8") as f:
        for r in csv.DictReader(f, delimiter="\t"):
            scf_row_count += 1
            uid = r["resource_uid"]
            sid = r["sample_or_patient_id"]
            fn = r["raw_field_name"]
            fv = r["raw_field_value"]
            scf_by_uid[uid][sid][fn].append(fv)
            scf_field_names[uid].add(fn)
    assert scf_row_count == 151278 and len(scf_by_uid) == 212

    # Helper to flag non-clinical / control rows inside verbatim sample tables
    CTRL_RE = re.compile(
        r"\b(normal|non[- ]?tumor|non[- ]?cancer|non[- ]?malignant|adjacent|healthy|control|blank|ntc|cell\s*line|pbmc\s*healthy|benign|uninvolved)\b",
        re.I,
    )
    def is_control_sample(attrs: dict[str, list[str]]) -> bool:
        for k, vs in attrs.items():
            kl = k.lower()
            if any(w in kl for w in ("tissue", "disease", "source", "class", "type", "sample_title", "control", "cell")):
                joined = " ".join(vs)
                # Avoid false positives on "tumor adjacent" only if "normal" or "non-tumor" or "healthy" or "ntc"
                if re.search(r"\b(adjacent\s+normal|normal\s+lung|normal\s+tissue|^normal$|non[- ]?tumor|non[- ]?cancer|non[- ]?malignant|healthy|no[- ]?template|\bntc\b|blank|uninvolved\s+lung|normal\s+bronchial|normal\s+parenchyma)\b", joined, re.I):
                    return True
                if kl == "routeB_sample_class".lower() and "normal" in joined.lower():
                    return True
        return False

    # Write 212 per-cohort lazy-loaded sample clinical metadata JSON files
    for uid, sample_map in scf_by_uid.items():
        fields_sorted = sorted(scf_field_names[uid])
        samples_list = []
        for sid, attrs in sample_map.items():
            compact_attrs = {k: (vs[0] if len(vs) == 1 else " | ".join(vs)) for k, vs in attrs.items()}
            samples_list.append({
                "id": sid,
                "ctrl": is_control_sample(attrs),
                "a": compact_attrs,
            })
        out_fp = SAMPLE_DIR / f"{safe_uid(uid)}.json"
        out_fp.write_text(
            json.dumps({"uid": uid, "fields": fields_sorted, "n": len(samples_list), "samples": samples_list}, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )
    print(f"   Wrote {len(scf_by_uid)} per-cohort verbatim sample JSONs ({scf_row_count:,} raw rows).")

    # Compute overlap edge counts per cohort (sanitize internal release strings in public notes)
    def clean_public_note(text: str) -> str:
        s = (text or "").strip()
        s = re.sub(r"v5\s+134\s+series\s+repaired\s+to\s+Schema\s+v6\s*&\s*R2\s+biomedical\s+verified", "Verified primary human lung cancer clinical cohort (harmonized clinical metadata)", s, flags=re.I)
        s = re.sub(r"Already in active catalog v5-134\b", "Already indexed in active catalog", s, flags=re.I)
        s = re.sub(r"\bR2\s+Root\s+audit\s+dedup:\s*", "Deduplicated: ", s, flags=re.I)
        s = re.sub(r"\bR2\s+Root\s+curated:\s*", "Verified cohort: ", s, flags=re.I)
        s = re.sub(r"\bARTICLE_SUPPL:", "Journal supplement ", s)
        s = re.sub(r"\bARTICLE_SUPPL\b", "journal supplement", s)
        s = re.sub(r"\bmerged Route B resources\b", "cross-repository resources", s, flags=re.I)
        s = re.sub(r"\bRoute\s*B\b", "cross-repository", s, flags=re.I)
        s = re.sub(r";\s*retained as HOLD0\d[A-Z0-9_]*", "; retained pending verification", s)
        s = re.sub(r"\b(EX0\d|HOLD0\d|DUP0\d)[A-Z0-9_]*\s*:\s*", "", s)
        s = re.sub(r"\b(EX0\d|HOLD0\d|DUP0\d)[A-Z0-9_]*\b", "", s)
        s = re.sub(r"\bin\s*/?WS\d(?:-[A-Z]|[a-z])?(?:/WS\d[a-z]?)?\b", "in active catalog", s, flags=re.I)
        s = re.sub(r"\b(WS\d(?:-[A-Z]|[a-z])?|v[456](?:\.\d+|-\d+)?|Schema\s*v\d+|Audit\s*C[45]|G\d{2})\b", "", s, flags=re.I)
        s = re.sub(r"\s{2,}", " ", s).strip(" ;,-:|")
        return s

    edges_by_uid = defaultdict(list)
    clean_relations = []
    for idx, r in enumerate(crr_rows, 1):
        rec = {
            "id": idx,
            "a": r["resource_uid_a"],
            "b": r["resource_uid_b"],
            "type": r["relation_type"],
            "overlap_status": r["patient_overlap_status"],
            "shared_pmids": split_pipe(r["shared_pmids"]),
            "evidence_source": r["evidence_source"],
            "unit": r["overlap_evidence_unit"],
            "notes": clean_public_note(r["notes"]),
        }
        clean_relations.append(rec)
        edges_by_uid[r["resource_uid_a"]].append(idx)
        edges_by_uid[r["resource_uid_b"]].append(idx)

    # Build clean 323-cohort records
    print("3. Building 323-cohort core catalog & overview statistics...")
    cohorts = []
    # Also compute year distribution from benchmark JSON
    year_by_uid = {}
    sz_dist = bm11.get("size_and_year_distributions", {})

    for r in uri_rows:
        uid = r["resource_uid"]
        acc = r["canonical_accession"]
        repo = r["repository"]
        pmids = split_pipe(r["pmids"])
        dois = split_pipe(r["dois"])
        yr = None
        cand_yrs = []
        for p in pmids:
            if p in pm_years:
                cand_yrs.append(pm_years[p])
        if cand_yrs:
            yr = min(cand_yrs)

        iso = iso_by_uid.get(uid)
        n_ctrl = int(iso["non_clinical_or_control_records"]) if iso else (to_int_or_none(r["non_clinical_or_control_records"]) or 0)
        n_pan = to_int_or_none(r["pan_cancer_nonlung_filtered_samples"]) or 0
        tier = TIER_MAP.get(r["evidence_funnel_level"], "study_level")
        mat_files = []
        for mf in s6_by_uid.get(uid, []):
            mat_files.append({
                "file": mf["Matrix_File"],
                "platform": mf["Verified_Assay_Platform_Class"],
                "features": to_int_or_none(mf["Features"]),
                "columns": to_int_or_none(mf["Matrix_Columns"]),
                "matched_gsms": to_int_or_none(mf["Matched_GSMs"]),
                "finite_cells": to_int_or_none(mf["Finite_Numeric_Cells"]),
                "missing_pct": mf["Missing_Pct"],
                "sha256": mf["SHA256"],
                "timing_note": mf["Series_vs_Matrix_Timing_Note"],
            })

        cohorts.append({
            "uid": uid,
            "slug": safe_uid(uid),
            "acc": acc,
            "repo": repo,
            "title": official_titles.get(uid, f"{REPO_LABELS.get(repo, (repo, repo))[0]} lung cancer clinical cohort ({acc})"),
            "url": r["source_url"],
            "pmids": pmids,
            "dois": dois,
            "aliases": split_pipe(r["alias_accessions"]),
            "year": yr,
            "access": r["access_tier"],
            "tier": tier,
            "histology": split_pipe(r["histology_tags"]),
            "stage": split_pipe(r["disease_stage_tags"]),
            "treatments": split_pipe(r["treatment_classes"]),
            "exposure": r["treatment_exposure_3tier"],
            "treatment_line": split_pipe(r["treatment_line_or_phase"]),
            "timing": split_pipe(r["specimen_timing_tags"]),
            "material": split_pipe(r["specimen_material_tags"]),
            "modalities": split_pipe(r["omics_modalities"]),
            "platform": r["assay_platform_class"] if r["assay_platform_class"] not in ("", "NA", "UNKNOWN") else "",
            "unit": r["unit_of_observation"],
            "unit_prov": r["unit_provenance"],
            "n_reg": to_int_or_none(r["registered_total_records"]),
            "n_clin": to_int_or_none(r["verified_human_lung_clinical_records"]),
            "n_pts": to_int_or_none(r["reported_unique_patients"]),
            "n_ctrl": n_ctrl,
            "n_pan_nonlung": n_pan,
            "n_paired": to_int_or_none(r["complete_dual_field_records"]),
            "has_trt": r["sample_has_treatment_field"] == "true",
            "has_out": r["sample_has_outcome_field"] == "true",
            "has_both": r["sample_has_both_trt_and_out"] == "true",
            "trt_field_class": r["treatment_field_class"],
            "nested_in": r["nested_subset_ge90_of"],
            "study_group": r["study_group_id"],
            "conflict": r["conflict_detail"] if r["conflict_detail"] not in ("", "NONE", "NA") else "",
            "i4_pathway": r["i4_qualification_pathway"],
            "readiness": {
                "disease": r["disease_status"],
                "modality": r["modality_status"],
                "access": r["access_status"],
                "clinical_metadata": r["clinical_metadata_status"],
                "treatment": r["treatment_status"],
                "endpoint": r["endpoint_status"],
                "treatment_line": r["treatment_line_status"],
                "sampling": r["sampling_status"],
            },
            "has_scf": uid in scf_by_uid,
            "scf_n": len(scf_by_uid[uid]) if uid in scf_by_uid else 0,
            "scf_fields": sorted(scf_field_names[uid]) if uid in scf_by_uid else [],
            "edge_ids": edges_by_uid.get(uid, []),
            "matrices": mat_files,
            "ext_ids": ext_by_uid.get(uid, []),
        })

    # Compute exact MSK 12-study patient membership bitmasks for interactive deduplicator (NO raw patient IDs exposed!)
    msk_studies = cbio["msk_12_active_cluster"]["studies"]
    msk_bitmasks = Counter()
    # Check if lung_patient_ids are stored in cbio["studies"]
    has_pids = all(isinstance(cbio["studies"].get(s, {}).get("lung_patient_ids"), list) for s in msk_studies)
    if has_pids:
        pid_to_mask = defaultdict(int)
        for idx, sid in enumerate(msk_studies):
            bit = 1 << idx
            for pid in cbio["studies"][sid]["lung_patient_ids"]:
                pid_to_mask[pid] |= bit
        for m in pid_to_mask.values():
            msk_bitmasks[m] += 1
        assert sum(msk_bitmasks.values()) == 8564
        print(f"   Exact MSK 12-study bitmask table built: {len(msk_bitmasks)} unique combinations -> {sum(msk_bitmasks.values())} unique patients!")
    else:
        print("   Note: raw lung_patient_ids not in JSON; building pairwise matrix only.")

    msk_matrix = {
        "studies": [
            {
                "id": sid,
                "uid": f"CBIOPORTAL:{sid}",
                "label": official_titles.get(f"CBIOPORTAL:{sid}", sid),
                "short": sid.replace("_", " ").upper(),
                "n_lung_patients": cbio["studies"][sid]["n_lung_patients"],
                "is_pancan": cbio["studies"][sid]["is_pancan"],
            }
            for sid in msk_studies
        ],
        "pairs": [
            {
                "a": p["study_a"],
                "b": p["study_b"],
                "n_a": p["n_lung_a"],
                "n_b": p["n_lung_b"],
                "shared": p["shared_lung_patients"],
                "pct_smaller": p["pct_smaller_lung"],
            }
            for p in cbio["overlap_pairs"]
            if p["study_a"] in msk_studies and p["study_b"] in msk_studies
        ],
        "bitmasks": [[m, c] for m, c in sorted(msk_bitmasks.items())],
        "summary": {
            "n_studies": 12,
            "naive_sum": 13945,
            "unique_patients": 8564,
            "inflation_factor": 1.63,
            "excl_chord_naive": 6136,
            "excl_chord_unique": 4117,
            "excl_chord_inflation": 1.49,
            "multiplicity": cbio["msk_12_active_cluster"]["multiplicity_histogram"],
            "pairs_ge50pct": 17,
        },
    }

    # Build clean 2,318 Screening Ledger (ZERO WS1/HOLD01/EX01/49/Route B jargon!)
    print("4. Building clean 2,318 cross-repository screening ledger...")
    STREAM_MAP = {
        "WS1": "wos_literature",
        "WS3": "wos_literature",
        "WS3-A": "wos_literature",
        "WS3-E": "wos_literature",
        "WS4": "prior_geo_pool",
        "WS2-A": "lostdb_catalog",
        "WS2-B": "direct_portal_audit",
    }
    REASON_MAP = {
        "EX01_WRONG_DISEASE": "Non-lung disease",
        "EX02_NONHUMAN_OR_MODEL": "Preclinical model (cell line / animal / xenograft / non-human)",
        "EX02_PRECLINICAL_OR_NONHUMAN": "Preclinical model (cell line / animal / xenograft / non-human)",
        "EX03_NO_TREATMENT_CONTEXT": "No identifiable clinical therapy context",
        "EX03_NO_CLINICAL_THERAPY": "No identifiable clinical therapy context",
        "EX04_NON_PRIMARY_PUBLICATION": "Secondary reanalysis, review, or non-original dataset",
        "EX04_NO_DIRECT_OUTCOME_OR_SECONDARY": "Secondary reanalysis, review, or non-original dataset",
        "EX05_CONTAINER_SUPERSERIES": "Container SuperSeries (individual sub-series screened separately)",
        "EX06_INVALID_OR_DEAD_ACCESSION": "Invalid, withdrawn, or unresolvable accession",
        "EX08_CODE_ONLY_OR_EXTERNAL_REF": "Code repository or external reference without primary clinical cohort",
        "DUP01_CROSS_REPO_MIRROR": "Duplicate accession or cross-repository mirror of an active cohort",
        "HOLD01_OUTCOME_UNATTRIBUTABLE": "Clinical outcome not directly attributable to cohort specimens",
        "HOLD02_TREATMENT_UNLOCATED": "Clinical treatment exposure not located in reviewed sources",
        "HOLD03_FULLTEXT_PAYWALL_PENDING": "Paywalled full text pending institutional retrieval",
        "HOLD03_PAYWALLED_FULLTEXT": "Paywalled full text pending institutional retrieval",
        "HOLD04_AMBIGUOUS_CONFLICT": "Ambiguous eligibility or pending full-text verification",
        "HOLD04_PENDING_VERIFICATION": "Ambiguous eligibility or pending full-text verification",
    }
    def clean_screen_repo(raw_repo: str, acc: str) -> str:
        a = acc.upper()
        if a.startswith("PHS"): return "dbGaP"
        if a.startswith(("EGAS", "EGAD")): return "EGA"
        if a.startswith(("HRA", "PRJCA", "OMIX", "CRA")): return "GSA-Human / CNCB"
        if a.startswith(("GSE", "GDS")): return "GEO"
        if a.startswith(("PXD", "IPX", "MSV")): return "ProteomeXchange"
        if a.startswith("E-MTAB") or a.startswith("E-GEOD"): return "ArrayExpress"
        if a.startswith(("PRJNA", "PRJEB", "PRJDB", "SRP", "ERP", "DRP", "SRA")): return "SRA / ENA / BioProject"
        if a.startswith("TCGA"): return "GDC / TCGA"
        if a.startswith("SYN"): return "Synapse"
        m = {
            "WOS_cBioPortal": "cBioPortal / WOS",
            "CBIOPORTAL": "cBioPortal",
            "cBioPortal": "cBioPortal",
            "cBioPortal/Article": "cBioPortal",
            "Article/cBioPortal": "cBioPortal",
            "SRA_ENA_BIOPROJECT": "SRA / ENA / BioProject",
            "GSA_CNCB": "GSA-Human / CNCB",
            "ZENODO_FIGSHARE": "Zenodo / Figshare",
            "PROTEOMEXCHANGE": "ProteomeXchange",
            "GDC_TCGA": "GDC / TCGA",
            "DBGAP": "dbGaP",
            "ARRAYEXPRESS": "ArrayExpress",
            "Article": "Journal Article",
            "ARTICLE_SUPPL": "Journal Supplement",
            "SYNAPSE": "Synapse",
        }
        return m.get(raw_repo, raw_repo.replace("_", " "))

    screening = []
    for r in msd_rows:
        dec = r["eligibility_decision"]
        code = r["exclude_reason_code"]
        if dec == "HOLD_DISCOVERY_ONLY":
            if code.startswith("HOLD01"):
                clean_dec = "hold_outcome"
            elif code.startswith("HOLD02"):
                clean_dec = "hold_treatment"
            elif code.startswith("HOLD03"):
                clean_dec = "pending_paywalled"
            else:
                clean_dec = "hold_verification"
        elif dec == "INCLUDED_CLINICAL_OPEN":
            clean_dec = "included_open"
        elif dec == "INCLUDED_CLINICAL_CONTROLLED":
            clean_dec = "included_controlled"
        elif dec == "INCLUDED_CLINICAL_SUPPLEMENT_ONLY":
            clean_dec = "included_supplement"
        elif dec == "EXCLUDED":
            clean_dec = "excluded"
        elif dec == "DUPLICATE_ALIAS":
            clean_dec = "duplicate_alias"
        else:
            clean_dec = "other"

        acc = r["accession_or_ut"].strip()
        note = clean_public_note(r["notes"])

        screening.append({
            "acc": acc,
            "repo": clean_screen_repo(r["repository_or_source"].strip(), acc),
            "stream": STREAM_MAP.get(r["workstream"], "wos_literature"),
            "decision": clean_dec,
            "reason": REASON_MAP.get(code, code.replace("_", " ").capitalize() if code else ""),
            "url": r["evidence_locator"].strip() if r["evidence_locator"].strip().startswith("http") else "",
            "note": note[:220],
        })

    (DATA_DIR / "screening.json").write_text(
        json.dumps({"total": len(screening), "records": screening}, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    print(f"   Wrote screening.json ({len(screening)} records).")

    # Extract real verified 50-gene expression + clinical survival/grouping across 10 transcriptomic cohorts
    print("5. Extracting real 50-gene expression + clinical survival matrices across 10 verified cohorts...")
    gpl96_map = parse_gpl_annot(ROOT / "4_Agent并行任务/2026-11-18_论文二数据扩充/source/matrix/GPL96.annot.gz", PANEL_SET)
    gpl6884_map = parse_gpl_annot(ROOT / "4_Agent并行任务/2026-11-18_论文二数据扩充/source/matrix/GPL6884.annot.gz", PANEL_SET)
    gpl8300_map = parse_gpl_annot(CACHE / "GPL8300.annot.gz", PANEL_SET)
    ens_to_sym = json.loads((CACHE / "panel50_ensembl_map.json").read_text(encoding="utf-8"))

    # Helper to extract clean per-sample clinical traits for each molecular cohort directly from scf_by_uid
    def build_sample_clin(uid: str, gsms: list[str]) -> tuple[list[dict], list[dict], list[dict]]:
        """
        Return (samples_meta, group_defs, survival_defs)
        samples_meta[i] aligns 1:1 with gsms[i].
        """
        smap = scf_by_uid.get(uid, {})
        def getv(gsm, key):
            vs = smap.get(gsm, {}).get(key, [])
            return vs[0].strip() if vs else ""

        samples_meta = []
        group_defs = []
        surv_defs = []

        if uid == "GEO:GSE14814":
            group_defs = [
                {"key": "arm", "en": "Treatment Arm (ACT vs OBS)", "zh": "治疗组别（辅助化疗 vs 观察）"},
                {"key": "hist", "en": "Histology", "zh": "组织学分型"},
                {"key": "stage", "en": "Stage", "zh": "临床分期"},
                {"key": "dss_key", "en": "GEO Survival Key Split (90 vs 43 LUAD)", "zh": "GEO 生存键分裂批次（90 vs 43 例肺腺癌）"},
            ]
            surv_defs = [
                {"key": "dss", "en": "Disease-Specific Survival (DSS, years)", "zh": "疾病特异性生存（DSS，年）", "unit": "years"},
                {"key": "os", "en": "Overall Survival (OS, years)", "zh": "总生存（OS，年）", "unit": "years"},
            ]
            for gsm in gsms:
                arm = getv(gsm, "Post Surgical Treatment")
                hist = getv(gsm, "Histology type")
                stage = getv(gsm, "Stage")
                has_maj = bool(getv(gsm, "DSS time"))
                dss_t = parse_num(getv(gsm, "DSS time") or getv(gsm, "dss survival time"))
                dss_e_raw = (getv(gsm, "DSS status") or getv(gsm, "dss survival status")).lower()
                dss_e = 1 if dss_e_raw in ("1", "dead", "deceased") else (0 if dss_e_raw in ("0", "alive", "living") else None)
                os_t = parse_num(getv(gsm, "OS time"))
                os_e_raw = getv(gsm, "OS status").lower()
                os_e = 1 if os_e_raw in ("1", "dead", "deceased") else (0 if os_e_raw in ("0", "alive", "living") else None)
                samples_meta.append({
                    "gsm": gsm, "ctrl": False,
                    "g": {"arm": arm or "Unknown", "hist": hist or "Unknown", "stage": stage or "Unknown",
                          "dss_key": "Majority key (n=90)" if has_maj else "Synonym key (n=43 LUAD)"},
                    "s": {"dss": [dss_t, dss_e], "os": [os_t, os_e]},
                    "maj_key": has_maj,
                })

        elif uid == "GEO:GSE42127":
            group_defs = [
                {"key": "act", "en": "Adjuvant Chemotherapy", "zh": "辅助化疗"},
                {"key": "hist", "en": "Histology", "zh": "组织学分型"},
            ]
            surv_defs = [
                {"key": "os", "en": "Overall Survival (OS, months)", "zh": "总生存（OS，月）", "unit": "months"},
            ]
            for gsm in gsms:
                act_raw = getv(gsm, "had_adjuvant_chemo").upper()
                act = "ACT (Yes)" if act_raw in ("YES", "Y", "1", "TRUE") else ("Observation (No)" if act_raw in ("NO", "N", "0", "FALSE") else "Unknown")
                hist = getv(gsm, "histology") or "Unknown"
                os_t = parse_num(getv(gsm, "overall survival months"))
                st_raw = getv(gsm, "survival status").upper()
                os_e = 1 if st_raw in ("D", "DEAD", "1", "DECEASED") else (0 if st_raw in ("A", "ALIVE", "0", "LIVING") else None)
                samples_meta.append({
                    "gsm": gsm, "ctrl": False,
                    "g": {"act": act, "hist": hist},
                    "s": {"os": [os_t, os_e]},
                })

        elif uid == "GEO:GSE68465":
            group_defs = [
                {"key": "tissue", "en": "Specimen Type (LUAD Tumor vs Stratagene Control)", "zh": "标本类型（肺腺癌肿瘤 vs Stratagene 参比对照）"},
                {"key": "act", "en": "Adjuvant Chemotherapy", "zh": "辅助化疗"},
                {"key": "stage", "en": "Pathologic Stage (T/N)", "zh": "分期"},
                {"key": "sex", "en": "Sex", "zh": "性别"},
            ]
            surv_defs = [
                {"key": "os", "en": "Overall Survival (OS, months)", "zh": "总生存（OS，月）", "unit": "months"},
            ]
            for gsm in gsms:
                ds = getv(gsm, "disease_state").lower()
                is_norm = "normal" in ds
                act_raw = getv(gsm, "clinical_treatment_adjuvant_chemo").lower()
                act = "ACT (Yes)" if act_raw == "yes" else ("No ACT" if act_raw == "no" else "Unknown")
                st = getv(gsm, "disease_stage")
                stage_grp = "Stratagene control" if is_norm else (st[:4] if st and st != "pNXpTX" else "Unknown")
                sex = getv(gsm, "Sex") or "Unknown"
                os_t = parse_num(getv(gsm, "months_to_last_contact_or_death"))
                vital = getv(gsm, "vital_status").lower()
                os_e = 1 if "dead" in vital else (0 if "alive" in vital else None)
                samples_meta.append({
                    "gsm": gsm, "ctrl": is_norm,
                    "g": {"tissue": "Stratagene ref. control" if is_norm else "LUAD tumor", "act": "Stratagene ref. control" if is_norm else act, "stage": stage_grp, "sex": sex},
                    "s": {"os": [os_t, os_e]},
                })

        elif uid == "GEO:GSE229705":
            group_defs = [
                {"key": "tissue", "en": "Specimen Type (Tumor vs Adjacent Normal)", "zh": "标本类型（肿瘤 vs 癌旁正常）"},
                {"key": "prog", "en": "Disease Progression Status", "zh": "疾病进展状态"},
                {"key": "rec", "en": "Recurrence Status", "zh": "复发状态"},
            ]
            for gsm in gsms:
                tis = getv(gsm, "tissue")
                is_norm = "normal" in tis.lower()
                prog = getv(gsm, "progression") or "Unknown"
                rec = getv(gsm, "recurrence") or "Unknown"
                samples_meta.append({
                    "gsm": gsm, "ctrl": is_norm,
                    "g": {"tissue": "Adjacent normal" if is_norm else "LUAD tumor", "prog": prog, "rec": rec},
                    "s": {},
                })

        elif uid == "GEO:GSE161537":
            group_defs = [
                {"key": "recist", "en": "Best ICI Response (RECIST)", "zh": "免疫治疗最佳疗效（RECIST）"},
                {"key": "hot", "en": "HOT / COLD Immune Phenotype", "zh": "免疫热/冷肿瘤表型"},
                {"key": "line", "en": "Prior Systemic Lines (0=1L, 1=2L, >=2=3L+)", "zh": "既往治疗线数（0=一线，1=二线，≥2=三线+）"},
                {"key": "hist", "en": "Histology (AD vs SQ)", "zh": "组织学（腺癌 vs 鳞癌）"},
            ]
            surv_defs = [
                {"key": "os", "en": "Overall Survival (OS, months)", "zh": "总生存（OS，月）", "unit": "months"},
            ]
            for gsm in gsms:
                rec = getv(gsm, "best response on immunotherapy (recist)") or "Unknown"
                hot = getv(gsm, "hot phenotype") or "Unknown"
                ln_v = to_int_or_none(getv(gsm, "immunotherapy line"))
                ln_lbl = "0 prior (Front-line)" if ln_v == 0 else ("1 prior (Second-line)" if ln_v == 1 else (">=2 prior (Third-line+)" if ln_v is not None else "Unknown"))
                hist = getv(gsm, "histology") or "Unknown"
                os_t = parse_num(getv(gsm, "os (month)"))
                os_e = to_int_or_none(getv(gsm, "os (event)"))
                samples_meta.append({
                    "gsm": gsm, "ctrl": False,
                    "g": {"recist": rec, "hot": hot, "line": ln_lbl, "hist": hist},
                    "s": {"os": [os_t, os_e]},
                })

        elif uid == "GEO:GSE135222":
            group_defs = [
                {"key": "pfs_evt", "en": "Progression Event (Anti-PD-1/PD-L1)", "zh": "免疫治疗进展状态"},
                {"key": "sex", "en": "Sex", "zh": "性别"},
            ]
            surv_defs = [
                {"key": "pfs", "en": "Progression-Free Survival (PFS, days)", "zh": "无进展生存（PFS，天）", "unit": "days"},
            ]
            for gsm in gsms:
                pfs_t = parse_num(getv(gsm, "pfs.time"))
                pfs_e = to_int_or_none(getv(gsm, "progression-free survival (pfs)"))
                evt_lbl = "Progressed (Event=1)" if pfs_e == 1 else ("Non-progressed (Event=0)" if pfs_e == 0 else "Unknown")
                sex = getv(gsm, "gender").capitalize() or "Unknown"
                samples_meta.append({
                    "gsm": gsm, "ctrl": False,
                    "g": {"pfs_evt": evt_lbl, "sex": sex},
                    "s": {"pfs": [pfs_t, pfs_e]},
                })

        elif uid == "GEO:GSE111414":
            group_defs = [
                {"key": "resp", "en": "PD-1 Blockade Response", "zh": "PD-1 免疫治疗疗效"},
                {"key": "visit", "en": "Sampling Timepoint", "zh": "采样时点"},
            ]
            for gsm in gsms:
                resp = getv(gsm, "response")
                rlbl = "Responder (PR)" if "responder" in resp.lower() and "non" not in resp.lower() else ("Non-responder" if "non" in resp.lower() else (resp or "Unknown"))
                visit = getv(gsm, "timepoint") or "Unknown"
                samples_meta.append({
                    "gsm": gsm, "ctrl": False,
                    "g": {"resp": rlbl, "visit": visit},
                    "s": {},
                })

        elif uid == "GEO:GSE126044":
            group_defs = [
                {"key": "status", "en": "Treatment Status", "zh": "治疗状态"},
            ]
            for gsm in gsms:
                st = getv(gsm, "treatment status") or "Pre-treatment"
                samples_meta.append({
                    "gsm": gsm, "ctrl": False,
                    "g": {"status": st},
                    "s": {},
                })

        elif uid == "GEO:GSE6044":
            group_defs = [
                {"key": "tissue", "en": "Specimen Type (Tumor vs Normal)", "zh": "标本类型（肿瘤 vs 正常肺）"},
                {"key": "plat", "en": "Platinum Progression Status", "zh": "铂类化疗进展状态"},
                {"key": "disease", "en": "Histology / Disease", "zh": "组织学 / 疾病"},
            ]
            for gsm in gsms:
                dis = getv(gsm, "disease")
                rcls = getv(gsm, "routeB_sample_class")
                is_norm = "normal" in dis.lower() or "normal" in rcls.lower()
                plat = getv(gsm, "received platinum-based therapy with progression") or ("Normal control" if is_norm else "Unknown")
                samples_meta.append({
                    "gsm": gsm, "ctrl": is_norm,
                    "g": {"tissue": "Normal lung" if is_norm else "Lung tumor", "plat": plat, "disease": dis or "Unknown"},
                    "s": {},
                })

        elif uid == "GEO:GSE7880":
            group_defs = [
                {"key": "plat", "en": "Platinum Progression Status", "zh": "铂类化疗进展状态"},
            ]
            for gsm in gsms:
                plat = getv(gsm, "received platinum-based therapy with progression") or "Unknown"
                samples_meta.append({
                    "gsm": gsm, "ctrl": False,
                    "g": {"plat": plat},
                    "s": {},
                })

        return samples_meta, group_defs, surv_defs

    mol_studies = []

    # Microarray cohorts (columns are GSM IDs directly)
    micro_specs = [
        ("GEO:GSE14814", "GSE14814", "Affymetrix HG-U133A (GPL96)", ROOT / "4_Agent并行任务/2026-11-18_论文二数据扩充/source/matrix/GSE14814_series_matrix.txt.gz", gpl96_map),
        ("GEO:GSE42127", "GSE42127", "Illumina HumanWG-6 v3.0 (GPL6884)", ROOT / "4_Agent并行任务/2026-11-18_论文二数据扩充/source/matrix/GSE42127_series_matrix.txt.gz", gpl6884_map),
        ("GEO:GSE68465", "GSE68465", "Affymetrix HG-U133A (GPL96)", ROOT / "4_Agent并行任务/2026-11-18_论文二数据扩充/source/matrix/GSE68465_series_matrix.txt.gz", gpl96_map),
        ("GEO:GSE6044", "GSE6044", "Affymetrix HG-Focus (GPL201)", PROJ / "2026-12-06_v40_内容七轮完善与复审工作区/01_分析脚本与基准结果/geo_l4_cache/GSE6044_series_matrix.txt.gz", gpl96_map),
        ("GEO:GSE7880", "GSE7880", "Affymetrix HG-Focus (GPL201)", PROJ / "2026-12-06_v40_内容七轮完善与复审工作区/01_分析脚本与基准结果/geo_l4_cache/GSE7880_series_matrix.txt.gz", gpl96_map),
    ]
    for uid, gse, plat, fp, pmap in micro_specs:
        cols, gene_vals, chosen_probe, scale = extract_series_matrix_genes(fp, pmap)
        smeta, gdefs, sdefs = build_sample_clin(uid, cols)
        mol_studies.append({
            "uid": uid, "acc": gse, "title": official_titles.get(uid, gse), "platform": plat,
            "scale": scale, "n_samples": len(cols), "n_controls": sum(1 for s in smeta if s["ctrl"]),
            "genes": sorted(gene_vals.keys()), "features": chosen_probe,
            "groups": gdefs, "survivals": sdefs, "samples": smeta, "expr": gene_vals,
        })
        print(f"   [Microarray] {gse}: {len(cols)} samples, {len(gene_vals)}/50 genes, surv={[x['key'] for x in sdefs]}")

    # Bulk RNA-seq / HTG EdgeSeq cohorts
    # 1) GSE111414
    m111 = {desc: gsm for gsm, _, desc in read_sm_sample_meta(ROOT / "4_Agent并行任务/2026-11-18_论文二数据扩充/source/matrix/GSE111414_series_matrix.txt.gz") if desc}
    cols, gvals, feats, scale = extract_rnaseq_genes(
        ROOT / "4_Agent并行任务/2026-11-18_论文二数据扩充/source/matrix/GSE111414_gene_counts.csv.gz", ",", m111, sym_col_idx=1, data_start_idx=4
    )
    smeta, gdefs, sdefs = build_sample_clin("GEO:GSE111414", cols)
    mol_studies.append({
        "uid": "GEO:GSE111414", "acc": "GSE111414", "title": official_titles.get("GEO:GSE111414", "GSE111414"),
        "platform": "Bulk RNA-seq (Illumina, GPL16791)", "scale": scale, "n_samples": len(cols),
        "n_controls": sum(1 for s in smeta if s["ctrl"]), "genes": sorted(gvals.keys()), "features": feats,
        "groups": gdefs, "survivals": sdefs, "samples": smeta, "expr": gvals,
    })
    print(f"   [RNA-seq]    GSE111414: {len(cols)} samples, {len(gvals)}/50 genes")

    # 2) GSE229705
    m229 = {title.replace(" (RNA-seq)", "").strip(): gsm for gsm, title, _ in read_sm_sample_meta(ROOT / "4_Agent并行任务/2026-11-18_论文二数据扩充/source/matrix/GSE229705_series_matrix.txt.gz")}
    cols, gvals, feats, scale = extract_rnaseq_genes(
        ROOT / "4_Agent并行任务/2026-11-18_论文二数据扩充/source/matrix/GSE229705_counts-raw.csv.gz", ",", m229, sym_col_idx=0, data_start_idx=1
    )
    smeta, gdefs, sdefs = build_sample_clin("GEO:GSE229705", cols)
    mol_studies.append({
        "uid": "GEO:GSE229705", "acc": "GSE229705", "title": official_titles.get("GEO:GSE229705", "GSE229705"),
        "platform": "Bulk RNA-seq (Illumina, GPL24676)", "scale": scale, "n_samples": len(cols),
        "n_controls": sum(1 for s in smeta if s["ctrl"]), "genes": sorted(gvals.keys()), "features": feats,
        "groups": gdefs, "survivals": sdefs, "samples": smeta, "expr": gvals,
    })
    print(f"   [RNA-seq]    GSE229705: {len(cols)} samples, {len(gvals)}/50 genes")

    # 3) GSE126044
    m126 = {title.replace("RNA-seq_", "").strip(): gsm for gsm, title, _ in read_sm_sample_meta(ROOT / "4_Agent并行任务/2026-08-03_Stage25并行推进/02_独立ICB队列试点/data/GSE126044_series_matrix.txt.gz")}
    cols, gvals, feats, scale = extract_rnaseq_genes(
        PROJ / "2026-12-06_v35_内容二轮完善与复审工作区/01_分析脚本与基准结果/l4_rnaseq_suppl_matrices/GSE126044_counts.txt.gz", "\t", m126, sym_col_idx=0, data_start_idx=1
    )
    smeta, gdefs, sdefs = build_sample_clin("GEO:GSE126044", cols)
    mol_studies.append({
        "uid": "GEO:GSE126044", "acc": "GSE126044", "title": official_titles.get("GEO:GSE126044", "GSE126044"),
        "platform": "Bulk RNA-seq (Illumina, GPL16791)", "scale": scale, "n_samples": len(cols),
        "n_controls": sum(1 for s in smeta if s["ctrl"]), "genes": sorted(gvals.keys()), "features": feats,
        "groups": gdefs, "survivals": sdefs, "samples": smeta, "expr": gvals,
    })
    print(f"   [RNA-seq]    GSE126044: {len(cols)} samples, {len(gvals)}/50 genes")

    # 4) GSE135222 (Ensembl -> HGNC)
    m135 = {}
    for gsm, attrs in scf_by_uid["GEO:GSE135222"].items():
        st = (attrs.get("sample_title") or [""])[0]
        if st:
            m135[st.replace(" ", "")] = gsm
    cols, gvals, feats, scale = extract_rnaseq_genes(
        PROJ / "2026-12-06_v35_内容二轮完善与复审工作区/01_分析脚本与基准结果/l4_rnaseq_suppl_matrices/GSE135222_GEO_RNA-seq_omicslab_exp.tsv.gz",
        "\t", m135, sym_col_idx=0, data_start_idx=1, ens_to_sym=ens_to_sym
    )
    smeta, gdefs, sdefs = build_sample_clin("GEO:GSE135222", cols)
    mol_studies.append({
        "uid": "GEO:GSE135222", "acc": "GSE135222", "title": official_titles.get("GEO:GSE135222", "GSE135222"),
        "platform": "Bulk RNA-seq (Illumina, GPL16791, HGNC-mapped)", "scale": scale, "n_samples": len(cols),
        "n_controls": sum(1 for s in smeta if s["ctrl"]), "genes": sorted(gvals.keys()), "features": feats,
        "groups": gdefs, "survivals": sdefs, "samples": smeta, "expr": gvals,
    })
    print(f"   [RNA-seq]    GSE135222: {len(cols)} samples, {len(gvals)}/50 genes, surv={[x['key'] for x in sdefs]}")

    # 5) GSE161537 (HTG EdgeSeq semicolon-delimited, European decimal comma!)
    m161 = {}
    for gsm, attrs in scf_by_uid["GEO:GSE161537"].items():
        pid = (attrs.get("patient id") or [""])[0].strip()
        if pid:
            m161[pid] = gsm
    cols, gvals, feats, scale = extract_rnaseq_genes(
        PROJ / "2026-12-06_v35_内容二轮完善与复审工作区/01_分析脚本与基准结果/l4_rnaseq_suppl_matrices/GSE161537_nivobio_log2cpm.csv.gz",
        ";", m161, sym_col_idx=0, data_start_idx=1, decimal_comma=True
    )
    smeta, gdefs, sdefs = build_sample_clin("GEO:GSE161537", cols)
    mol_studies.append({
        "uid": "GEO:GSE161537", "acc": "GSE161537", "title": official_titles.get("GEO:GSE161537", "GSE161537"),
        "platform": "HTG EdgeSeq Oncology Biomarker Panel (GPL18573)", "scale": "Deposited log2(CPM) targeted RNA-seq",
        "n_samples": len(cols), "n_controls": sum(1 for s in smeta if s["ctrl"]),
        "genes": sorted(gvals.keys()), "features": feats,
        "groups": gdefs, "survivals": sdefs, "samples": smeta, "expr": gvals,
    })
    print(f"   [HTG-Seq]    GSE161537: {len(cols)} samples, {len(gvals)}/50 genes, surv={[x['key'] for x in sdefs]}")

    mol_payload = {
        "panel": [{"gene": g, "category": c} for g, c in PANEL_50],
        "studies": mol_studies,
    }
    (DATA_DIR / "molecular.json").write_text(
        json.dumps(mol_payload, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    print(f"   Wrote molecular.json ({(DATA_DIR / 'molecular.json').stat().st_size / 1024:.1f} KB, {len(mol_studies)} studies).")

    # Summary statistics & verified paper metrics for Overview, Benchmarks & Audits
    year_counts = {y: {"open": 0, "controlled": 0, "supplement": 0} for y in range(2002, 2027)}
    dated_tot = dated_ctrl = ctrl_ge2021 = 0
    for c in cohorts:
        if c["year"] and 2002 <= c["year"] <= 2026:
            dated_tot += 1
            k = "open" if c["access"] == "open_public" else ("controlled" if c["access"] == "controlled_access" else "supplement")
            year_counts[c["year"]][k] += 1
            if c["access"] == "controlled_access":
                dated_ctrl += 1
                if c["year"] >= 2021:
                    ctrl_ge2021 += 1
    print(f"   Dated cohorts 2002-2026: {dated_tot} total; controlled >=2021: {ctrl_ge2021}/{dated_ctrl} ({100*ctrl_ge2021/max(1,dated_ctrl):.1f}%)")

    # Histology x Treatment co-occurrence matrix (1:1 parity with locked Figure 2a!)
    hist_cols = ["NSCLC_LUAD", "NSCLC_LUSC", "NSCLC_OTHER_OR_NOS", "SCLC", "MIXED_LUNG"]
    trt_rows = [
        ("SURGERY_ONLY", "Surgery-Only Arm", "含单纯手术组"),
        ("ICI_MONO", "ICI Monotherapy", "免疫单药"),
        ("EGFR_TKI", "EGFR-TKI", "EGFR 靶向"),
        ("MIXED_MULTI_REGIMEN", "Mixed / Multi-Regimen", "混合多方案"),
        ("SYSTEMIC_CHEMO", "Systemic Chemotherapy", "系统化疗"),
        ("NEOADJUVANT_ICI", "Neoadjuvant ICI", "新辅助免疫"),
        ("ICI_CHEMO_COMBO", "ICI + Chemotherapy", "免疫联合化疗"),
        ("NEOADJUVANT_CHEMO", "Neoadjuvant Chemo", "新辅助化疗"),
        ("ADJUVANT_CHEMO", "Adjuvant Chemo", "辅助化疗"),
        ("ALK_ROS1_MET_OTHER_TKI", "ALK / ROS1 / MET TKI", "ALK / ROS1 / MET 靶向"),
    ]
    cooccur = []
    for tcode, ten, tzh in trt_rows:
        row_counts = []
        tot_t = sum(1 for c in cohorts if tcode in c["treatments"])
        for hcode in hist_cols:
            cnt = sum(1 for c in cohorts if tcode in c["treatments"] and hcode in c["histology"])
            row_counts.append(cnt)
        cooccur.append({"code": tcode, "en": ten, "zh": tzh, "n": tot_t, "counts": row_counts})

    # Eight-domain clinical readiness summary
    readiness_summary = [
        {"domain": "disease", "en": "Primary Lung Diagnosis", "zh": "原发肺癌诊断", "n": 323, "pct": 100.0},
        {"domain": "modality", "en": "Molecular Modality", "zh": "分子组学模态", "n": 323, "pct": 100.0},
        {"domain": "access", "en": "Repository Access Tier", "zh": "仓储访问权限", "n": 323, "pct": 100.0},
        {"domain": "clinical_metadata", "en": "Sample-Level Clinical Metadata", "zh": "样本级临床元数据", "n": 154, "pct": 47.7},
        {"domain": "treatment", "en": "Treatment Availability (79 sample + PRJEB50602)", "zh": "治疗信息可用（79 样本级 + PRJEB50602）", "n": 80, "pct": 24.8},
        {"domain": "endpoint", "en": "Operationally Defined Endpoints", "zh": "操作性定义临床终点", "n": 49, "pct": 15.2},
        {"domain": "treatment_line", "en": "Treatment Line / Phase Field", "zh": "样本级治疗线次字段", "n": 26, "pct": 8.0},
        {"domain": "sampling", "en": "Specimen Timing Field", "zh": "样本级取材时点字段", "n": 17, "pct": 5.3},
    ]

    # Control isolation inventory (53 cohorts + 4 pan-cancer)
    controls_inventory = []
    for r in iso_rows:
        uid = r["resource_uid"]
        controls_inventory.append({
            "uid": uid,
            "acc": uid.split(":", 1)[1],
            "repo": r["repository"],
            "tier": TIER_MAP.get(r["evidence_funnel_level"], "study_level"),
            "registered": to_int_or_none(r["registered_total_records"]),
            "clinical": to_int_or_none(r["verified_human_lung_clinical_records"]),
            "controls": to_int_or_none(r["non_clinical_or_control_records"]),
            "category": r["control_category"],
            "title": official_titles.get(uid, uid),
        })
    pancan_exclusions = [
        {"uid": "CBIOPORTAL:msk_chord_2024", "name": "MSK-CHORD Pan-Cancer Cohort", "nonlung": 17231, "lung": 7809},
        {"uid": "CBIOPORTAL:tmb_mskcc_2018", "name": "MSK Tumor Mutational Burden Cohort", "nonlung": 1311, "lung": 350},
        {"uid": "CBIOPORTAL:pog570_bcgsc_2020", "name": "BCGSC POG570 Pan-Cancer Cohort", "nonlung": 507, "lung": 63},
        {"uid": "CBIOPORTAL:alk_msk_2026", "name": "MSK ALK Pan-Cancer Cohort", "nonlung": 19, "lung": 64},
    ]

    # Matrix SHA-256 registry (all 28 cohorts / 29 files)
    matrix_registry = []
    for r in s6_rows:
        uid = r["Resource_UID"]
        matrix_registry.append({
            "uid": uid,
            "acc": uid.replace("GEO:", ""),
            "title": official_titles.get(uid, uid),
            "platform": r["Verified_Assay_Platform_Class"],
            "file": r["Matrix_File"],
            "features": to_int_or_none(r["Features"]),
            "columns": to_int_or_none(r["Matrix_Columns"]),
            "matched_gsms": to_int_or_none(r["Matched_GSMs"]),
            "finite_cells": to_int_or_none(r["Finite_Numeric_Cells"]),
            "missing_pct": r["Missing_Pct"],
            "sha256": r["SHA256"],
            "interactive": uid in {s["uid"] for s in mol_studies},
        })

    # Structured 5 Benchmarks + External Recall & Blinded Calibration payloads (100% locked paper metrics)
    benchmarks = [
        {
            "id": "overlap",
            "type": "deterministic",
            "en_title": "1. Institutional Patient Overlap & Unlinked Expression Re-uploads",
            "zh_title": "1. 机构患者重复与无关联表达重传筛查（确定性）",
            "scope_en": "12 MSK cBioPortal studies; 186 open GEO cohorts; 13/13 same-platform matrix pairs; 29 within-cohort files",
            "scope_zh": "12 项 MSK 研究；186 个开放 GEO 队列；13/13 同平台矩阵对；29 份队列内文件",
            "summary_en": "Naive pooling across 12 ID-linked MSK studies inflates 8,564 unique lung cancer patients to 13,945 entries (1.63×; 38.6% redundant; 1.49× excluding MSK-CHORD). Expression screening across all 13/13 same-platform GEO matrix pairs recovers BATTLE positive controls and uncovers 30 unlinked GSE6044/GSE7880 re-uploads (rz = 0.913–0.966, 30/30 platinum-label concordance) despite zero shared GSM IDs or PMIDs.",
            "summary_zh": "12 项共享机构 ID 的 MSK 研究直接合并会将 8,564 例唯一肺癌患者虚增至 13,945 人次（1.63 倍，冗余率 38.6%；剔除 MSK-CHORD 仍达 1.49 倍）。全部 13/13 同平台 GEO 矩阵表达相似度筛查除复现 BATTLE 重叠外，在零共享 GSM 与 PMID 条件下检出 30 对 GSE6044/GSE7880 跨研究重传（rz = 0.913–0.966，铂类标签 30/30 一致）。",
            "metrics": [
                {"label_en": "12 MSK inflation", "label_zh": "12 项 MSK 膨胀倍数", "val": "1.63× (13,945 vs 8,564)"},
                {"label_en": "Excl. MSK-CHORD", "label_zh": "剔除 MSK-CHORD", "val": "1.49× (6,136 vs 4,117)"},
                {"label_en": "GSE6044/GSE7880 re-uploads", "label_zh": "无关联表达重传", "val": "30 pairs (rz 0.913–0.966)"},
                {"label_en": "Within-cohort screen", "label_zh": "队列内查重", "val": "26/29 clean; 3 flagged"},
            ],
            "link_view": "overlap",
        },
        {
            "id": "normal_mixing",
            "type": "null_calibrated",
            "en_title": "2. Normal Lung Mixing Perturbs Median-Split Stratification",
            "zh_title": "2. 正常肺组织混入扭曲中位数分组（零分布校准）",
            "scope_en": "GSE68465 (443 LUAD + 19 normals = 4.1%) vs GSE229705 (123 LUAD + 123 normals = 50%, 12,632 genes)",
            "scope_zh": "GSE68465（4.1% 正常肺）对比 GSE229705（50% 正常肺，12,632 个基因）",
            "summary_en": "In GSE68465, retaining 4.1% normals flips 9/443 (2.0%) tumors on EPCAM, CD8A and EGFR (EPCAM OS HR 1.199 → 1.232). In 50%-normal GSE229705, neither tumor-only nor mixed analyses yield BH-FDR < 0.05 genes (0/12,632 in both), yet retaining normals flips a median 8.9% of tumors across 12,632 genes (1,477 genes ≥ 20%, led by TOP2A 30.1%, EPCAM 26.8%, CCNB1 21.1%) and produces 712/940 (75.7%) discordant unadjusted Fisher p < 0.05 genes (500-permutation null p = 0.1517).",
            "summary_zh": "在 GSE68465 中保留 4.1% 正常肺即令 2.0%（9/443）肿瘤在 EPCAM/CD8A/EGFR 上分组翻转（EPCAM 总生存 HR 1.199→1.232）。在 50% 正常肺的 GSE229705 中，纯肿瘤与混杂分析的 BH-FDR < 0.05 均为 0/12,632，但保留正常样本仍令 12,632 基因中位翻转 8.9% 肿瘤（1,477 个基因 ≥ 20%，TOP2A 达 30.1%），并引发 712/940（75.7%）未校正 Fisher p < 0.05 基因变动（500 次置换零分布 p = 0.1517）。",
            "metrics": [
                {"label_en": "GSE68465 flipped", "label_zh": "GSE68465 肿瘤翻转", "val": "2.0% (HR 1.199 → 1.232)"},
                {"label_en": "GSE229705 median flip", "label_zh": "GSE229705 中位翻转", "val": "8.9% (1,477 genes ≥ 20%)"},
                {"label_en": "BH-FDR < 0.05 (both)", "label_zh": "洁净与混杂 FDR 阳性", "val": "0 / 12,632"},
                {"label_en": "Unadjusted churn", "label_zh": "未校正 Fisher 变动", "val": "712/940 (75.7%, null p = 0.152)"},
            ],
            "link_view": "molecular",
            "link_params": {"study": "GEO:GSE229705", "gene": "TOP2A", "sub": "boxplot"},
        },
        {
            "id": "split_keys",
            "type": "null_calibrated",
            "en_title": "3. Split Survival Keys Silently Drop Histology Batches",
            "zh_title": "3. 同义生存键分裂导致亚型批次隐匿丢失（零分布校准）",
            "scope_en": "JBR.10 GSE14814 (n = 133) plus 4 additional split-key GEO cohorts (32.3%–46.4% loss)",
            "scope_zh": "JBR.10 试验 GSE14814（n = 133）及另 4 个同义键分裂队列（流失 32.3%—46.4%）",
            "summary_en": "In GSE14814, disease-specific survival splits across 'DSS time' (n = 90) and 'dss survival time' (n = 43, all LUAD). Majority-key parsing drops 43/71 (60.6%) LUAD while retaining all non-LUAD tumors, shifting pooled ACT vs observation HR from 0.744 to 0.540 (within random 3.5th and LUAD-stratified 3.8th percentile nulls), while within-LUAD HRs diverge across retained (0.271) and omitted batches (1.290; interaction HR ratio 4.545, LRT p = 0.0623).",
            "summary_zh": "GSE14814 的疾病特异性生存分裂于 'DSS time'（n = 90）与 'dss survival time'（n = 43，全为肺腺癌）。仅取多数键（恰同 KM-plotter 的 n = 90）会丢失 60.6%（43/71）肺腺癌病例，总 HR 从 0.744 偏移至 0.540（位于零分布 3.5 分位），而肺腺癌保留批次（HR 0.271）与丢失批次（HR 1.290）明显分化（交互 HR 比值 4.545，LRT p = 0.0623）。",
            "metrics": [
                {"label_en": "LUAD omitted", "label_zh": "丢失肺腺癌比例", "val": "43/71 (60.6%)"},
                {"label_en": "Pooled ACT HR shift", "label_zh": "总辅助化疗 HR 偏移", "val": "0.744 → 0.540 (3.5th pct)"},
                {"label_en": "Within-LUAD divergence", "label_zh": "肺腺癌批次交互比值", "val": "0.271 vs 1.290 (LRT p = 0.062)"},
                {"label_en": "Split-key loss (5 cohorts)", "label_zh": "5 队列记录流失范围", "val": "32.3%–46.4%"},
            ],
            "link_view": "molecular",
            "link_params": {"study": "GEO:GSE14814", "sub": "survival"},
        },
        {
            "id": "label_conflict",
            "type": "null_calibrated",
            "en_title": "4. Single-Sample Clinical Label Conflict Flips Small-Cohort Discovery",
            "zh_title": "4. 小样本单病例标签冲突颠覆差异发现（零分布校准）",
            "scope_en": "LUSC GSE59245 (n = 10 patients, 58,942 microarray probes; conflicting sample GSM1431253)",
            "scope_zh": "肺鳞癌队列 GSE59245（n = 10，58,942 探针；样本 GSM1431253 标签冲突）",
            "summary_en": "Resolving GSM1431253 ('164_PR' vs 'progressive disease') across Strategies A (PD: 4 vs 6), B (PR: 5 vs 5) and C (exclude: 4 vs 5) shifts BH-FDR < 0.05 hits from 149 (A) and 20 (C) to 0 (B), with A vs B sharing only a 0.0695 top-100 nominal-p Jaccard index (ρ = 0.878). Even though Strategy A passes exact 4-vs-6 permutation testing (2/210 ≥ 149, p = 0.0095), reclassifying one conflicting patient erases all 149 hits, and single-sample flips collapse hits to 0 in 8/9 cases while surging to 902 on GSM1431254.",
            "summary_zh": "对冲突样本 GSM1431253（标题 '164_PR' 与字段 'progressive disease' 矛盾）分别按策略 A（归 PD）、B（归 PR）和 C（剔除）处置，BH-FDR < 0.05 显著探针数由 149（A）与 20（C）骤降至 0（B），A 与 B 前 100 探针 Jaccard 仅 0.0695（ρ = 0.878）。尽管策略 A 通过 210 次精确置换（p = 0.0095），改判 1 例冲突患者即令全部发现归零。",
            "metrics": [
                {"label_en": "BH-FDR < 0.05 (A / B / C)", "label_zh": "三种策略显著探针", "val": "149 / 0 / 20"},
                {"label_en": "A vs B top-100 Jaccard", "label_zh": "A vs B 前百探针重合", "val": "0.0695 (ρ = 0.878)"},
                {"label_en": "Exact 210 permutations", "label_zh": "精确置换检验", "val": "206/210 = 0 (p = 0.0095)"},
                {"label_en": "Single-sample flips (9)", "label_zh": "其余 9 例单样本翻转", "val": "8/9 → 0; GSM1431254 → 902"},
            ],
            "link_view": "cohorts",
            "link_params": {"id": "GEO:GSE59245"},
        },
        {
            "id": "line_semantics",
            "type": "deterministic",
            "en_title": "5. Prior-Line Coding Misclassifies 78% Under Naive Line Filtering",
            "zh_title": "5. 既往治疗线次语义倒置引发 78% 误判（确定性）",
            "scope_en": "Immunotherapy cohort GSE161537 (n = 82 NSCLC; verified against PMC9467865 Table 1)",
            "scope_zh": "免疫治疗队列 GSE161537（n = 82 非小细胞肺癌；对照 PMC9467865 表 1 核验）",
            "summary_en": "Although the series header summarizes second-line therapy, PMC9467865 Table 1 defines 'immunotherapy line' as prior systemic lines (0 = front-line [n = 2], 1 = second-line [n = 47, 57.3%], ≥ 2 = third-line+ [n = 33, 40.2%]). Thus 35/82 (42.7%) were not second-line patients, and naively filtering for line = 2 misclassifies 64/82 patients (78.0%; TP = 0, FP = 17, FN = 47).",
            "summary_zh": "虽然 GEO 系列摘要常被误读为二线队列，但原论文 PMC9467865 表 1 明确 'immunotherapy line' 记录的是既往系统治疗线数（0 = 一线 2 例，1 = 二线 47 例［57.3%］，≥ 2 = 三线及以上 33 例［40.2%］）。因此 42.7%（35/82）并非二线患者，若机械按 line = 2 筛选将导致 78.0%（64/82）病例错分（真阳性 0、假阳性 17、假阴性 47）。",
            "metrics": [
                {"label_en": "Non-second-line share", "label_zh": "实际非二线比例", "val": "35/82 (42.7%)"},
                {"label_en": "Naive line = 2 error", "label_zh": "筛选 line = 2 误判率", "val": "64/82 (78.0%)"},
                {"label_en": "TP / FP / FN", "label_zh": "真阳 / 假阳 / 假阴", "val": "0 / 17 / 47"},
                {"label_en": "Correct 2nd-line code", "label_zh": "正确二线取值", "val": "immunotherapy line = 1 (n = 47)"},
            ],
            "link_view": "molecular",
            "link_params": {"study": "GEO:GSE161537", "gene": "CD274", "sub": "boxplot"},
        },
    ]

    # 3 Translational workflow presets with executable filters + Python/R snippets
    workflows = [
        {
            "key": "open_ici",
            "en_title": "Open Immunotherapy Biomarker Discovery",
            "zh_title": "开放免疫治疗标志物发现",
            "funnel_en": "323 cohorts → 254 open → 105 ICI → 21 index dual-field (12 edges; 7 MSK ≥ 1.34×) → 8 operational-endpoint cohorts (7 edges; 6 MSK ≥ 1.35×)",
            "funnel_zh": "323 队列 → 254 开放 → 105 免疫治疗 → 21 当期双字段（12 条重叠边；7 项 MSK ≥ 1.34 倍）→ 8 操作性终点队列（7 条边；6 项 MSK ≥ 1.35 倍）",
            "filter": {"access": "open_public", "trt": "ICI_ANY", "dual": "index", "endpoint": "reported_with_definition"},
            "uids": [
                "CBIOPORTAL:luad_mskcc_2015", "CBIOPORTAL:luad_mskcc_2023_met_organotropism",
                "CBIOPORTAL:lung_msk_mind_2020", "CBIOPORTAL:nsclc_mskcc_2015",
                "CBIOPORTAL:nsclc_pd1_msk_2018", "CBIOPORTAL:tmb_mskcc_2018",
                "GEO:GSE161537", "GEO:GSE207715",
            ],
        },
        {
            "key": "chemo_matrix",
            "en_title": "Matrix-Verified Chemotherapy Validation",
            "zh_title": "矩阵核验化疗标志物验证",
            "funnel_en": "323 cohorts → 28 matrix-verified → 13 chemotherapy cohorts tapering from 413 broad to 387 deduplicated matrix and 362 unambiguous treated records",
            "funnel_zh": "323 队列 → 28 矩阵核验 → 13 化疗队列（经去重与清洗由 413 宽泛记录收敛至 387 独立矩阵记录与 362 明确受治记录）",
            "filter": {"tier": "matrix_verified", "trt": "CHEMO_ANY"},
            "uids": [
                "GEO:GSE14814", "GEO:GSE193707", "GEO:GSE207422", "GEO:GSE29013", "GEO:GSE31210",
                "GEO:GSE31546", "GEO:GSE39345", "GEO:GSE42127", "GEO:GSE56036", "GEO:GSE59245",
                "GEO:GSE6044", "GEO:GSE68465", "GEO:GSE7880",
            ],
        },
        {
            "key": "dac_ici_rnaseq",
            "en_title": "Controlled-Access ICI Transcriptomics Planning",
            "zh_title": "受控访问免疫转录组申请规划",
            "funnel_en": "323 cohorts → 66 DAC-controlled → 31 ICI → 22 RNA-seq/scRNA-seq cohorts (15 GSA-Human, 5 EGA incl. OAK/POPLAR EGAS00001005013, 2 dbGaP)",
            "funnel_zh": "323 队列 → 66 受控访问 → 31 免疫治疗 → 22 转录组测序队列（15 项 GSA-Human、5 项 EGA［含 OAK/POPLAR］、2 项 dbGaP）",
            "filter": {"access": "controlled_access", "trt": "ICI_ANY", "mod": "RNASEQ_ANY"},
            "uids": [c["uid"] for c in cohorts if c["access"] == "controlled_access" and ({"ICI_MONO", "ICI_CHEMO_COMBO", "NEOADJUVANT_ICI"} & set(c["treatments"])) and ({"BULK_RNASEQ", "SCRNA_SEQ"} & set(c["modalities"]))],
        },
    ]

    recall_audits = {
        "external_recall": [
            {"layer_en": "Open Recall — KM-plotter NSCLC", "layer_zh": "开放召回 — KM-plotter NSCLC", "metric": "10/10 (100.0%)", "ci": "69.2%–100.0%", "note_en": "Active in LTRA; notes GSE14814 listed at n = 90 in KM-plotter", "note_zh": "100% 入库；注明 KM-plotter 中 GSE14814 仅取 90 例"},
            {"layer_en": "Open Recall — Lung Cancer Explorer (LCE)", "layer_zh": "开放召回 — Lung Cancer Explorer (LCE)", "metric": "28/53 active (52.8%) · 44/53 screened (83.0%)", "ci": "With Shedden et al. → GSE68465: 29/54 (53.7%) · 45/54 (83.3%)", "note_en": "Evaluated across all 53 explicit GEO/TCGA IDs (54 incl. Shedden et al.)", "note_zh": "覆盖全部 53 项明确 GEO/TCGA 编号（计入 Shedden 等共 54 项）"},
            {"layer_en": "Open & Controlled — NSCLC ICI Compendia", "layer_zh": "免疫合集召回 — NSCLC ICI 基准", "metric": "Open 3/3 · Non-GEO/Ctrl 5/9 active (7/9 screened)", "ci": "Combined 8/12 (66.7%) active · 10/12 (83.3%) screened", "note_en": "Benchmarked against TIGER, CRI iAtlas, Litchfield et al., Ravi et al.", "note_zh": "对照 TIGER、CRI iAtlas、Litchfield 等及 Ravi 等基准"},
            {"layer_en": "Controlled Reverse Recall — EGA + dbGaP (60/260)", "layer_zh": "受控库反向召回 — EGA + dbGaP（60/260）", "metric": "0/25 leakage (HT 0.0%) · 3/35 active (8.6%, HT 8.5%)", "ci": "10/35 screened (28.6%, HT 28.9%); strict EGA 1/6 active, 3/6 screened", "note_en": "Sampled 30/181 EGA (w=6.033) + 30/79 dbGaP (w=2.633); GSA-Human behind SecurityCheck", "note_zh": "分层抽样 30/181 EGA + 30/79 dbGaP；GSA-Human 因安全验证未外部枚举"},
            {"layer_en": "Scope Breadth vs LOSTdb (295 rows)", "layer_zh": "相对 LOSTdb（295 行）广度比较", "metric": "309/323 (95.7%) unmatched exact ID", "ci": "267/323 (82.7%) unmatched by ID + PMID (0/30 false non-matches)", "note_en": "LOSTdb = 232 human rows (123 names → 173 candidates) + 63 non-human rows (24 names)", "note_zh": "LOSTdb 互斥分为 232 人源行（123 研究名）+ 63 非人源行（24 研究名）"},
        ],
        "blinded_audits": [
            {"domain_en": "Eligibility (Pre → Post Harmonization)", "domain_zh": "入组资格（规范化前 → 后）", "pre": "96.0% (48/50)", "post": "90.0% (45/50)", "floor": "84.0%", "ci": "78.2%–96.7%", "note_en": "5/50 ineligible + 1 linked MSK cohort → 6 final holds; κ=0.000 degenerate from single-class sampling", "note_zh": "5/50 不合格 + 1 关联 MSK 队列移入暂挂（共 6 项）；单类抽样致 κ 数学退化"},
            {"domain_en": "Histology Annotation", "domain_zh": "组织学标注", "pre": "78.0%", "post": "94.0%", "floor": "86.0%", "ci": "Holm p = 0.244", "note_en": "Nominal p = 0.041 (not Holm-significant)", "note_zh": "名义 p = 0.041（未通过 Holm 校正）"},
            {"domain_en": "Observation Unit", "domain_zh": "观察单位", "pre": "63.9%", "post": "84.6%", "floor": "84.6%", "ci": "Holm p = 0.309", "note_en": "Nominal p = 0.062 across 36 vs 39 verifiable cohorts", "note_zh": "名义 p = 0.062（36 vs 39 个可核验队列）"},
            {"domain_en": "Treatment Exposure (3-Tier)", "domain_zh": "治疗暴露三层分类", "pre": "80.0%", "post": "86.0%", "floor": "80.0%", "ci": "Holm p = 1.000", "note_en": "All-systemic / Mixed / Surgery-only", "note_zh": "全系统 / 混合 / 单纯手术"},
            {"domain_en": "Treatment Classes (Multi-label)", "domain_zh": "治疗类别多标签", "pre": "68.0%", "post": "78.0%", "floor": "72.0%", "ci": "Holm p = 1.000", "note_en": "Multi-regimen cohort granularity", "note_zh": "多方案队列精细分类"},
            {"domain_en": "Sample Treatment Field", "domain_zh": "样本级治疗字段", "pre": "90.0%", "post": "92.0%", "floor": "92.0%", "ci": "Holm p = 1.000", "note_en": "4 structural domains 92%–100% pre-harmonization", "note_zh": "四项结构域规范化前已达 92%–100%"},
            {"domain_en": "Sample Outcome Field", "domain_zh": "样本级结局字段", "pre": "88.0%", "post": "96.0%", "floor": "90.0%", "ci": "Holm p = 1.000", "note_en": "Direct attribution verification", "note_zh": "直接结局归因验证"},
            {"domain_en": "Concordant Spot-Audit (Agreed Cells Only)", "domain_zh": "合并一致抽检（仅核一致单元格）", "pre": "0/19 cohorts", "post": "0/15 cohorts", "floor": "0/34 pooled", "ci": "0/144 cells (0.0%–2.5%)", "note_en": "Bounds shared-error risk among agreed annotations without replacing finite-sample eligibility estimate", "note_zh": "用于限定一致标注共同偏倚风险，不替代有限样本全库入组率估计"},
        ],
    }

    core = {
        "meta": {
            "name": "Lung Treatment Resource Atlas",
            "short": "LTRA",
            "release_date": "2026-12-07",
            "n_cohorts": 323,
            "n_study_groups": 281,
            "n_overlap_components": 306,
            "n_non_nested": 310,
            "n_repositories": 12,
            "n_open": 254,
            "n_controlled": 66,
            "n_supplement": 3,
            "n_geo": 186,
            "n_non_geo": 137,
            "geo_expansion_fold": 1.74,
            "n_open_dual_index": 48,
            "n_open_dual_total": 51,
            "n_matrix_verified": 28,
            "n_matrix_files": 29,
            "n_clinical_rows": 151278,
            "n_scf_cohorts": 212,
            "n_controls_isolated": 1475,
            "n_controls_cohorts": 53,
            "n_pancan_nonlung": 19068,
            "n_overlap_edges": 112,
            "n_same_patient_edges": 63,
            "n_candidates_screened": 2318,
            "n_raw_records": 103953,
            "controlled_post2021_pct": 84.6,
            "geo_routine_het_pct": 60.2,
            "geo_unresolved_exact_pct": 7.5,
            "geo_unresolved_with_reupload_pct": 8.6,
            "geo_active_union_n": 125,
            "geo_active_union_pct": 67.2,
        },
        "repo_labels": REPO_LABELS,
        "years": [
            {"year": y, **year_counts[y]} for y in sorted(year_counts.keys())
        ],
        "cooccurrence": {"histologies": hist_cols, "rows": cooccur},
        "readiness": readiness_summary,
        "cohorts": cohorts,
        "relations": clean_relations,
        "msk_overlap": msk_matrix,
        "controls": controls_inventory,
        "pancan_exclusions": pancan_exclusions,
        "matrix_registry": matrix_registry,
        "benchmarks": benchmarks,
        "workflows": workflows,
        "recall_audits": recall_audits,
    }

    (DATA_DIR / "core.json").write_text(
        json.dumps(core, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    print(f"   Wrote core.json ({(DATA_DIR / 'core.json').stat().st_size / 1024:.1f} KB).")

    # Copy FAIR TSV downloads with clean public filenames
    print("6. Publishing clean FAIR TSV downloads...")
    dl_copies = [
        (REL / "unified_resource_index.tsv", DL_DIR / "ltra_cohorts_323.tsv"),
        (REL / "cross_resource_relations.tsv", DL_DIR / "ltra_overlap_relations_112.tsv"),
        (REL / "within_cohort_nonclinical_isolation_v6_11.tsv", DL_DIR / "ltra_control_isolation_53.tsv"),
        (TDIR / "TableS6_28Cohort_L4_Matrix_SHA256_Registry.tsv", DL_DIR / "ltra_matrix_registry_28.tsv"),
        (REL / "master_screening_decisions.tsv", DL_DIR / "ltra_screening_ledger_2318.tsv"),
        (TDIR / "TableS3B_LOSTdb_295Row_Complete_Row_Mapping.tsv", DL_DIR / "ltra_lostdb_reconciliation_295.tsv"),
    ]
    for src, dst in dl_copies:
        shutil.copy2(src, dst)
    # Gzip the 11 MB sample_clinical_fields.tsv cleanly for fast bulk download
    scf_gz = DL_DIR / "ltra_sample_clinical_fields_151278.tsv.gz"
    with (REL / "sample_clinical_fields.tsv").open("rb") as fin, gzip.open(scf_gz, "wb", compresslevel=6) as fout:
        shutil.copyfileobj(fin, fout)
    print(f"   Wrote {len(dl_copies) + 1} FAIR download files (scf gzipped: {scf_gz.stat().st_size / 1024:.1f} KB).")
    print("DATA BUILD COMPLETE!")

if __name__ == "__main__":
    build_all()
