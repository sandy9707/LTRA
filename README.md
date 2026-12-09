# LTRA: a multi-source clinical database for primary lung cancer treatment research

[![Live Portal](https://img.shields.io/badge/Live%20Portal-ltra.zhishanc204.eu.org-1E3A5F)](https://ltra.zhishanc204.eu.org/)
[![Code License: MIT](https://img.shields.io/badge/Code%20License-MIT-green.svg)](LICENSE)
[![Data License: CC BY 4.0](https://img.shields.io/badge/Data%20License-CC%20BY%204.0-blue.svg)](LICENSE-DATA)

**Lung Treatment Resource Atlas (LTRA)** is an open, multi-source clinical cohort provenance database and bilingual interactive web portal (**https://ltra.zhishanc204.eu.org/**) cataloging **323 primary human lung cancer clinical treatment cohorts** across **12 public and controlled-access repositories**.

## Key Resources Included

| Directory | Contents | License |
| --- | --- | --- |
| `data/` | Seven FAIR bulk tables: 323 cohort master index (`ltra_cohorts_323.tsv`), 151,278 verbatim clinical rows across 212 open cohorts (`ltra_sample_clinical_fields_151278.tsv.gz`), 112 typed overlap relations (`ltra_overlap_relations_112.tsv`), 53 control-isolation logs (`ltra_control_isolation_53.tsv`), 28 matrix-verified registry (`ltra_matrix_registry_28.tsv`), 295 LOSTdb cross-unit reconciliation rows (`ltra_lostdb_reconciliation_295.tsv`), and 2,318 screening records (`ltra_screening_ledger_2318.tsv`). | CC BY 4.0 (`LICENSE-DATA`) |
| `portal/` | Complete static bilingual web portal (`index.html`, `assets/`, `data/`) serving provenance browsing, 12 × 12 MSK deduplication checker, live GSE14814/GSE68465 audit demos, and interactive transcriptomic expression & survival analyses across 10 locally verified cohorts (50 thoracic-oncology genes, 1,252 profiles, 5 survival cohorts). | MIT (`LICENSE`) |
| `scripts/` | Reproducible portal build script (`build_ltra_portal.py`) and deterministic case-study verification script (`reproduce_portal_case_studies.py`). | MIT (`LICENSE`) |

## Quick Verification

Verify file checksums:
```bash
shasum -a 256 -c CHECKSUMS.sha256
```

Reproduce the two portal translational case studies directly from `portal/data/molecular.json`:
```bash
python3 scripts/reproduce_portal_case_studies.py
```

Run the static bilingual portal locally:
```bash
python3 -m http.server 8080 --directory portal
```

## Controlled-Access Governance
Individual-level molecular and clinical data for the 66 DAC-controlled cohorts (GSA-Human, EGA, dbGaP) remain under host Data Access Committee governance. LTRA distributes public study-level provenance metadata only.
