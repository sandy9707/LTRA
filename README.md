# LTRA: a multi-source clinical database for primary lung cancer treatment research

[![Live Portal](https://img.shields.io/badge/Live%20Portal-ltra.zhishanc204.eu.org-1E3A5F)](https://ltra.zhishanc204.eu.org/)
[![Code License: MIT](https://img.shields.io/badge/Code%20License-MIT-green.svg)](LICENSE)
[![Data License: CC BY 4.0](https://img.shields.io/badge/Data%20License-CC%20BY%204.0-blue.svg)](LICENSE-DATA)

**Lung Treatment Resource Atlas (LTRA)** is an open, multi-source clinical cohort provenance database and bilingual interactive web portal (**https://ltra.zhishanc204.eu.org/**) cataloging **323 primary human lung cancer clinical treatment cohorts** across **12 public and controlled-access repositories**.

## Key Resources Included

| Directory | Contents | License |
| --- | --- | --- |
| `data/` | Seven FAIR bulk tables: 323-cohort master index (`ltra_cohorts_323.tsv`), 151,278 verbatim clinical rows across 212 open cohorts (`ltra_sample_clinical_fields_151278.tsv.gz`), 112 typed overlap relations (`ltra_overlap_relations_112.tsv`), 53 control-isolation logs (`ltra_control_isolation_53.tsv`), 28 matrix-verified registry (`ltra_matrix_registry_28.tsv`), 295 LOSTdb cross-unit reconciliation rows (`ltra_lostdb_reconciliation_295.tsv`), and 2,318 screening records (`ltra_screening_ledger_2318.tsv`). | CC BY 4.0 (`LICENSE-DATA`) |
| `portal/` | Complete static bilingual web portal (`index.html`, `assets/`, `data/`) serving provenance browsing, a 12 × 12 MSK deduplication checker, live GSE14814/GSE68465 audit demos, and interactive transcriptomic expression and survival analyses across 10 locally verified cohorts (50 thoracic-oncology genes, 1,252 profiles, 5 survival cohorts). | MIT (`LICENSE`) |
| `scripts/` | Reproducible portal build script (`build_ltra_portal.py`) and deterministic case-study verification script (`reproduce_portal_case_studies.py`). | MIT (`LICENSE`) |

## Quick Verification & Reproducibility

Verify file integrity checksums (all 17 release data, portal, and script files):
```bash
shasum -a 256 -c CHECKSUMS.sha256
```

Reproduce the two exploratory portal clinical case studies directly from `portal/data/molecular.json` (requires Python 3 with `numpy`, `scipy`, and `lifelines` or standard library fallback):
```bash
python3 scripts/reproduce_portal_case_studies.py
```

Run the static bilingual portal locally without external servers:
```bash
python3 -m http.server 8080 --directory portal
```

## Controlled-Access Governance
Individual-level molecular and clinical data for the 66 DAC-controlled cohorts (GSA-Human, EGA, dbGaP) remain under host Data Access Committee governance. LTRA distributes public study-level provenance metadata only.

## Authors & Correspondence
- **Tai Huang**<sup>1,2</sup> (ORCID: [0009-0008-1559-3474](https://orcid.org/0009-0008-1559-3474); `sandy970701@gmail.com`)
- **Kai Hou**<sup>1,2</sup> (`15536387374@163.com`)
- **Ge-Liang Liu**<sup>1,2</sup> (`sx_liugeliang@163.com`)
- **Qing Feng**<sup>1,2</sup> (`anna160601@qq.com`)
- **Yang Wang\***<sup>1,2</sup> (`wy15200099003@163.com`, co-corresponding author)
- **Peifeng He\***<sup>1,2</sup> (ORCID: [0000-0002-3742-6983](https://orcid.org/0000-0002-3742-6983); `hepeifeng2006@126.com`, co-corresponding author)

**Affiliations:**
1. School of Management, Shanxi Medical University, Taiyuan, China
2. Shanxi Key Laboratory of AI-Enhanced Clinical Decision Support, Shanxi Medical University, Taiyuan, China

## Funding
This work was supported by the National Natural Science Foundation of China (Grant No. 72474125) and the Shanxi Key Laboratory Project (Shanxi Key Laboratory of AI-Enhanced Clinical Decision Support; Grant No. 202504010931026). The funders had no role in study design, data collection, data analysis, data interpretation, or writing of the manuscript.

## Citation
If you use LTRA, its curated FAIR tables, or the portal codebase, please cite the accompanying manuscript (see [`CITATION.cff`](CITATION.cff)):

> Huang T, Hou K, Liu GL, Feng Q, Wang Y\*, He P\*. LTRA: a multi-source clinical database for primary lung cancer treatment research (manuscript under review, 2027). Portal: https://ltra.zhishanc204.eu.org/; Code & FAIR tables: https://github.com/sandy9707/LTRA (release v1.0.0).
