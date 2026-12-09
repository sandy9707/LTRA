'use strict';
/**
 * Lung Treatment Resource Atlas (LTRA) Web Portal Application
 * Pure vanilla ES2020 SPA — strict CSP, zero external dependencies, bilingual EN/中文,
 * full 323-cohort cross-repository provenance catalog, lazy-loaded 151,278 verbatim
 * sample clinical metadata explorer, live 50-gene molecular & Kaplan-Meier survival
 * analysis, MSK overlap deduplicator, metadata association engine, and 2,318-row
 * transparent screening & blinded audit ledger.
 */
(() => {
  const S = window.LTRAStats;
  const C = window.LTRACharts;

  const state = {
    lang: sessionStorage.getItem('ltra_lang') === 'zh' ? 'zh' : 'en',
    core: null,
    cohortMap: new Map(),
    relMap: new Map(),
    mol: null,
    molPromise: null,
    scr: null,
    scrPromise: null,
    sampleCache: new Map(),
    // Cohorts filters
    filters: {
      q: '', repo: '', access: '', tier: '', hist: '', trt: '',
      exposure: '', mod: '', unit: '', endpoint: '', dual: '',
      nonNested: false, onlyControls: false, onlyInteractive: false,
      sort: 'tier_size', page: 1
    },
    // Molecular view state
    molState: {
      sub: 'boxplot',
      study: 'GEO:GSE14814',
      gene: 'CD274',
      group: '',
      excludeCtrl: true,
      survStudy: 'GEO:GSE14814',
      survEndpoint: 'dss',
      survMode: 'gene',
      survGene: 'EPCAM',
      survCut: 'median',
      survClinGroup: '',
      gse14814MajOnly: false,
      gse68465MixNormals: false,
      hmStudy: 'GEO:GSE229705',
      hmGroup: '',
      hmGrpA: '',
      hmGrpB: '',
      hmCat: '',
      hmExcludeCtrl: false,
      scanGene: 'TOP2A',
      scanMode: 'tumor_normal'
    },
    // Overlap & Hygiene view state
    ovState: {
      sub: 'msk',
      mskSelected: new Set(),
      mskCell: null,
      relType: '',
      relQ: '',
      relPage: 1,
      ctrlQ: '',
      assocMode: 'catalog',
      catRow: 'access',
      catCol: 'era',
      withinUid: 'GEO:GSE14814',
      withinFieldA: '',
      withinFieldB: ''
    },
    // Screening state
    scrState: {
      stream: '', decision: '', q: '', page: 1
    }
  };

  const INTERACTIVE_UIDS = new Set([
    'GEO:GSE14814', 'GEO:GSE42127', 'GEO:GSE68465', 'GEO:GSE6044', 'GEO:GSE7880',
    'GEO:GSE111414', 'GEO:GSE229705', 'GEO:GSE126044', 'GEO:GSE135222', 'GEO:GSE161537'
  ]);

  const ICI_SET = new Set(['ICI_MONO', 'ICI_CHEMO_COMBO', 'NEOADJUVANT_ICI']);
  const CHEMO_SET = new Set(['SYSTEMIC_CHEMO', 'ADJUVANT_CHEMO', 'NEOADJUVANT_CHEMO', 'ICI_CHEMO_COMBO', 'DEFINITIVE_CRT_RT']);
  const TKI_SET = new Set(['EGFR_TKI', 'ALK_ROS1_MET_OTHER_TKI', 'NEOADJUVANT_TKI']);
  const RNASEQ_SET = new Set(['BULK_RNASEQ', 'SCRNA_SEQ']);

  // Exact locked MSK cluster presets
  const MSK_PRESETS = [
    {
      key: 'all12',
      en: 'All 12 MSK studies (Exact: 13,945 → 8,564, 1.63×)',
      zh: '全部 12 项 MSK（精确：13,945 → 8,564，1.63×）',
      ids: null, // populated on boot
      exactUnique: 8564, exactNaive: 13945, exactFold: '1.63×'
    },
    {
      key: 'excl_chord',
      en: '11 MSK excl. MSK-CHORD (Exact: 6,136 → 4,117, 1.49×)',
      zh: '剔除 MSK-CHORD 的 11 项（精确：6,136 → 4,117，1.49×）',
      ids: null,
      exactUnique: 4117, exactNaive: 6136, exactFold: '1.49×'
    },
    {
      key: 'ici7',
      en: '7 Open ICI MSK cohorts (Bound: 4,046 → ≤3,025, ≥1.34×)',
      zh: '7 项开放免疫 MSK 队列（界值：4,046 → ≤3,025，≥1.34×）',
      ids: ['luad_mskcc_2015', 'luad_mskcc_2023_met_organotropism', 'lung_msk_mind_2020', 'nsclc_mskcc_2015', 'nsclc_pd1_msk_2018', 'tmb_mskcc_2018', 'nsclc_ctdx_msk_2022'],
      exactUnique: null, boundMaxUnique: 3025, exactNaive: 4046, exactFold: '≥1.34×'
    },
    {
      key: 'ici6',
      en: '6 Operational-Endpoint ICI MSK (Bound: 963 → ≤712, ≥1.35×)',
      zh: '6 项操作终点免疫 MSK（界值：963 → ≤712，≥1.35×）',
      ids: ['luad_mskcc_2015', 'luad_mskcc_2023_met_organotropism', 'lung_msk_mind_2020', 'nsclc_mskcc_2015', 'nsclc_pd1_msk_2018', 'tmb_mskcc_2018'],
      exactUnique: null, boundMaxUnique: 712, exactNaive: 963, exactFold: '≥1.35×'
    }
  ];

  // Bilingual dictionary
  const I18N = {
    en: {
      nav: [
        ['overview', 'Overview'],
        ['cohorts', 'Cohorts (323)'],
        ['molecular', 'Gene & Survival'],
        ['overlap', 'Overlap & Hygiene'],
        ['screening', 'Screening & Audits'],
        ['downloads', 'Downloads & Methods']
      ],
      langBtn: '中文',
      footSummary: '323 Primary Lung Cancer Clinical Cohorts · 12 Repositories · Public FAIR Provenance Metadata',
      footDl: 'Downloads & Methods',
      footScr: 'Screening & Audits',
      all: 'All',
      reset: 'Reset filters',
      exportSvg: 'Export SVG',
      exportTsv: 'Export TSV',
      exportJson: 'Export JSON',
      prev: 'Previous',
      next: 'Next',
      backCohorts: '← Back to Cohorts',
      openExternal: 'Source portal ↗',
      loading: 'Loading verified dataset…',
      noMatch: 'No cohorts match the active filters.',
      noMatchSub: 'Try widening repository, access tier, or treatment class selections.',
      access: {
        open_public: 'Open Public',
        controlled_access: 'Controlled (DAC)',
        supplement_only: 'Journal Supplement'
      },
      tier: {
        matrix_verified: 'Matrix-Verified',
        open_dual_field: 'Open Dual-Field',
        study_level: 'Study-Level'
      },
      exposure: {
        ALL_SYSTEMIC_OR_MULTIMODAL: 'All Systemic / Multimodal',
        MIXED_SURGERY_AND_SYSTEMIC: 'Mixed Surgery + Systemic',
        SURGERY_ONLY: 'Surgery-Only'
      },
      unit: {
        PATIENT_1TO1: '1:1 Patient-Level',
        MULTI_SAMPLE_PER_PATIENT: 'Multi-Sample per Patient',
        SINGLE_CASE_N1: 'Single Case (N = 1)',
        POOLED_MULTI_PATIENT: 'Pooled Multi-Patient',
        UNRESOLVED_SAMPLE_TO_PATIENT: 'Unresolved Mapping'
      },
      hist: {
        NSCLC_LUAD: 'Lung Adenocarcinoma (LUAD)',
        NSCLC_LUSC: 'Lung Squamous Cell (LUSC)',
        NSCLC_OTHER_OR_NOS: 'NSCLC (Other / NOS)',
        SCLC: 'Small Cell Lung Cancer (SCLC)',
        MIXED_LUNG: 'Mixed Lung Histologies',
        LUNG_NET_OTHER: 'Lung Neuroendocrine / Other',
        UNSPECIFIED_LUNG: 'Unspecified Primary Lung'
      },
      histShort: {
        NSCLC_LUAD: 'LUAD',
        NSCLC_LUSC: 'LUSC',
        NSCLC_OTHER_OR_NOS: 'NSCLC (NOS)',
        SCLC: 'SCLC',
        MIXED_LUNG: 'Mixed',
        LUNG_NET_OTHER: 'NET / Other',
        UNSPECIFIED_LUNG: 'Unspecified'
      },
      trt: {
        ICI_ANY: 'Any Immunotherapy (ICI)',
        CHEMO_ANY: 'Any Chemotherapy',
        TKI_ANY: 'Any Targeted TKI',
        SURGERY_ONLY: 'Surgery-Only Arm',
        ICI_MONO: 'ICI Monotherapy',
        EGFR_TKI: 'EGFR-TKI',
        MIXED_MULTI_REGIMEN: 'Mixed / Multi-Regimen',
        SYSTEMIC_CHEMO: 'Systemic Chemotherapy',
        NEOADJUVANT_ICI: 'Neoadjuvant ICI',
        ICI_CHEMO_COMBO: 'ICI + Chemotherapy',
        NEOADJUVANT_CHEMO: 'Neoadjuvant Chemo',
        ADJUVANT_CHEMO: 'Adjuvant Chemo',
        ALK_ROS1_MET_OTHER_TKI: 'ALK / ROS1 / MET / Other TKI',
        DEFINITIVE_CRT_RT: 'Definitive Chemoradiation / RT',
        ANTI_ANGIO_OR_ADC: 'Anti-Angiogenic / ADC',
        NEOADJUVANT_TKI: 'Neoadjuvant TKI'
      },
      mod: {
        RNASEQ_ANY: 'Any RNA-seq / scRNA-seq',
        BULK_RNASEQ: 'Bulk RNA-seq',
        WES_WGS_PANEL: 'WES / WGS / Gene Panel',
        MICROARRAY_EXPR: 'Expression Microarray',
        SCRNA_SEQ: 'Single-Cell RNA-seq',
        MIRNA_LNCRNA: 'miRNA / lncRNA',
        SPATIAL_TRANSCRIPTOMICS: 'Spatial Transcriptomics',
        METHYLATION: 'DNA Methylation',
        CTDNA_LIQUID_BIOPSY: 'ctDNA / Liquid Biopsy',
        TCR_BCR_SEQ: 'TCR / BCR Repertoire',
        BULK_PROTEOMICS: 'Bulk Proteomics',
        SNRNA_SEQ: 'Single-Nucleus RNA-seq',
        METABOLOMICS: 'Metabolomics'
      },
      readinessStatus: {
        reported_with_definition: 'Verified (operational definition)',
        reported_sample_field_semantics_incomplete: 'Sample field present (definition incomplete)',
        mentioned_study_level_only: 'Study-level description only',
        conflict: 'Label conflict flagged',
        not_located_in_reviewed_sources: 'Not located in reviewed sources'
      },
      stream: {
        wos_literature: 'WOS Literature Screening',
        prior_geo_pool: 'Prior GEO Cohort Inventory',
        lostdb_catalog: 'LOSTdb Catalog Reconciliation',
        direct_portal_audit: 'Direct Repository Portal Audit'
      },
      scrDec: {
        included_open: 'Included — Open Public',
        included_controlled: 'Included — Controlled (DAC)',
        included_supplement: 'Included — Supplement Only',
        hold_outcome: 'Hold — Outcome Unattributable',
        hold_treatment: 'Hold — Treatment Unlocated',
        hold_verification: 'Hold — Ambiguous / Pending Verification',
        pending_paywalled: 'Pending — Paywalled Full Text',
        excluded: 'Excluded',
        duplicate_alias: 'Duplicate / Cross-Repo Alias'
      },
      relType: {
        same_patient_overlap_verified: 'Verified Shared Patients (ID-Linked)',
        same_study_multimodal_crosswalk_unresolved: 'Same Study (Multimodal Crosswalk Unresolved)',
        cross_repo_mirror: 'Cross-Repository Mirror / Alias',
        nested_subset_ge90: 'Nested Subset (≥90% Overlap)',
        expression_reupload_detected: 'Unlinked Expression Re-Upload Detected'
      }
    },
    zh: {
      nav: [
        ['overview', '概览'],
        ['cohorts', '临床队列 (323)'],
        ['molecular', '基因与生存'],
        ['overlap', '重叠与质量工具'],
        ['screening', '筛选与核验'],
        ['downloads', '下载与方法']
      ],
      langBtn: 'EN',
      footSummary: '323 项原发肺癌临床队列 · 12 个跨仓储来源 · 公开 FAIR 溯源元数据',
      footDl: '下载与方法',
      footScr: '筛选与核验',
      all: '全部',
      reset: '重置筛选',
      exportSvg: '导出 SVG',
      exportTsv: '导出 TSV',
      exportJson: '导出 JSON',
      prev: '上一页',
      next: '下一页',
      backCohorts: '← 返回临床队列',
      openExternal: '前往原始仓储 ↗',
      loading: '正在加载核验数据…',
      noMatch: '没有符合当前筛选条件的队列。',
      noMatchSub: '可尝试放宽仓储、访问权限、治疗类别或完整度条件。',
      access: {
        open_public: '公开开放',
        controlled_access: '受控访问（DAC）',
        supplement_only: '期刊补充材料'
      },
      tier: {
        matrix_verified: '矩阵核验',
        open_dual_field: '开放双字段',
        study_level: '研究级编目'
      },
      exposure: {
        ALL_SYSTEMIC_OR_MULTIMODAL: '全系统 / 多模态治疗',
        MIXED_SURGERY_AND_SYSTEMIC: '混合手术与系统治疗',
        SURGERY_ONLY: '单纯手术'
      },
      unit: {
        PATIENT_1TO1: '患者 1:1 对应',
        MULTI_SAMPLE_PER_PATIENT: '单患者多样本',
        SINGLE_CASE_N1: '单病例（N = 1）',
        POOLED_MULTI_PATIENT: '多患者混池样本',
        UNRESOLVED_SAMPLE_TO_PATIENT: '映射待核实'
      },
      hist: {
        NSCLC_LUAD: '肺腺癌（LUAD）',
        NSCLC_LUSC: '肺鳞癌（LUSC）',
        NSCLC_OTHER_OR_NOS: '非小细胞肺癌（其他/未特指）',
        SCLC: '小细胞肺癌（SCLC）',
        MIXED_LUNG: '混合型肺癌',
        LUNG_NET_OTHER: '肺神经内分泌 / 其他',
        UNSPECIFIED_LUNG: '未特指原发肺癌'
      },
      histShort: {
        NSCLC_LUAD: '肺腺癌',
        NSCLC_LUSC: '肺鳞癌',
        NSCLC_OTHER_OR_NOS: '非小细胞(NOS)',
        SCLC: '小细胞肺癌',
        MIXED_LUNG: '混合型',
        LUNG_NET_OTHER: '神经内分泌',
        UNSPECIFIED_LUNG: '未特指'
      },
      trt: {
        ICI_ANY: '全部免疫治疗（ICI）',
        CHEMO_ANY: '全部化疗方案',
        TKI_ANY: '全部靶向 TKI',
        SURGERY_ONLY: '含单纯手术组',
        ICI_MONO: '免疫单药',
        EGFR_TKI: 'EGFR 靶向',
        MIXED_MULTI_REGIMEN: '混合多方案',
        SYSTEMIC_CHEMO: '系统化疗',
        NEOADJUVANT_ICI: '新辅助免疫',
        ICI_CHEMO_COMBO: '免疫联合化疗',
        NEOADJUVANT_CHEMO: '新辅助化疗',
        ADJUVANT_CHEMO: '辅助化疗',
        ALK_ROS1_MET_OTHER_TKI: 'ALK / ROS1 / MET 等靶向',
        DEFINITIVE_CRT_RT: '根治性放化疗 / 放疗',
        ANTI_ANGIO_OR_ADC: '抗血管生成 / ADC',
        NEOADJUVANT_TKI: '新辅助靶向'
      },
      mod: {
        RNASEQ_ANY: '全部 RNA-seq / 单细胞转录组',
        BULK_RNASEQ: 'Bulk RNA-seq',
        WES_WGS_PANEL: 'WES / WGS / 基因 Panel',
        MICROARRAY_EXPR: '表达芯片（Microarray）',
        SCRNA_SEQ: '单细胞 RNA-seq',
        MIRNA_LNCRNA: 'miRNA / lncRNA',
        SPATIAL_TRANSCRIPTOMICS: '空间转录组',
        METHYLATION: 'DNA 甲基化',
        CTDNA_LIQUID_BIOPSY: 'ctDNA / 液体活检',
        TCR_BCR_SEQ: 'TCR / BCR 免疫组库',
        BULK_PROTEOMICS: 'Bulk 蛋白质组',
        SNRNA_SEQ: '单细胞核 RNA-seq',
        METABOLOMICS: '代谢组'
      },
      readinessStatus: {
        reported_with_definition: '已核验（操作性定义完备）',
        reported_sample_field_semantics_incomplete: '有样本字段（语义待补全）',
        mentioned_study_level_only: '仅研究级描述',
        conflict: '存在标签冲突警示',
        not_located_in_reviewed_sources: '已核查来源中未定位'
      },
      stream: {
        wos_literature: 'WOS 全量文献系统筛查',
        prior_geo_pool: '既有 GEO 队列基线池',
        lostdb_catalog: 'LOSTdb 原始目录逐行对账',
        direct_portal_audit: '跨仓储官方门户直查'
      },
      scrDec: {
        included_open: '纳入 — 公开开放',
        included_controlled: '纳入 — 受控访问（DAC）',
        included_supplement: '纳入 — 期刊补充材料',
        hold_outcome: '暂挂 — 临床结局无法直接归因',
        hold_treatment: '暂挂 — 治疗暴露未定位',
        hold_verification: '暂挂 — 资格待全文核验',
        pending_paywalled: '待核 — 付费全文待获取',
        excluded: '已排除',
        duplicate_alias: '重复 / 跨库别名'
      },
      relType: {
        same_patient_overlap_verified: '已核实共享患者（ID 关联）',
        same_study_multimodal_crosswalk_unresolved: '同一研究（多模态 ID 映射未公开）',
        cross_repo_mirror: '跨仓储镜像 / 别名',
        nested_subset_ge90: '高度嵌套子集（≥90% 重合）',
        expression_reupload_detected: '检出无关联表达重传'
      }
    }
  };

  function T() { return I18N[state.lang]; }
  function bi(en, zh) { return state.lang === 'zh' ? zh : en; }
  function esc(s) {
    return String(s ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');
  }
  function fmtN(v) { return (v === null || v === undefined || Number.isNaN(v)) ? '—' : Number(v).toLocaleString('en-US'); }
  function fmtPEq(p) {
    const s = S.fmtP(p);
    return s.startsWith('<') ? `p ${s}` : `p = ${s}`;
  }
  function repoLabel(code) {
    const pair = state.core?.repo_labels?.[code];
    return pair ? (state.lang === 'zh' ? pair[1] : pair[0]) : code;
  }
  function accessPill(code) {
    const cls = code === 'open_public' ? 'open' : (code === 'controlled_access' ? 'ctrl' : 'suppl');
    return `<span class="pill ${cls}">${esc(T().access[code] || code)}</span>`;
  }
  function tierPill(code) {
    const cls = code === 'matrix_verified' ? 'matrix' : (code === 'open_dual_field' ? 'dual' : '');
    return `<span class="pill ${cls}">${esc(T().tier[code] || code)}</span>`;
  }
  function relLabel(code) {
    return T().relType[code] || code.replaceAll('_', ' ');
  }
  function downloadBlob(text, filename, mime = 'text/tab-separated-values;charset=utf-8') {
    const url = URL.createObjectURL(new Blob([text], { type: mime }));
    const a = document.createElement('a');
    a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
  function toTsv(headers, rows) {
    const clean = v => String(v ?? '').replaceAll('\t', ' ').replaceAll('\n', ' ').replaceAll('\r', '');
    return [headers.join('\t'), ...rows.map(r => r.map(clean).join('\t'))].join('\n');
  }

  // Lazy loaders
  async function loadMolecular() {
    if (state.mol) return state.mol;
    if (!state.molPromise) {
      state.molPromise = fetch('data/molecular.json').then(r => {
        if (!r.ok) throw new Error('Failed to load molecular.json');
        return r.json();
      }).then(d => { state.mol = d; return d; });
    }
    return state.molPromise;
  }

  async function loadScreening() {
    if (state.scr) return state.scr;
    if (!state.scrPromise) {
      state.scrPromise = fetch('data/screening.json').then(r => {
        if (!r.ok) throw new Error('Failed to load screening.json');
        return r.json();
      }).then(d => { state.scr = d; return d; });
    }
    return state.scrPromise;
  }

  async function loadCohortSamples(slug) {
    if (state.sampleCache.has(slug)) return state.sampleCache.get(slug);
    const resp = await fetch(`data/samples/${encodeURIComponent(slug)}.json`);
    if (!resp.ok) throw new Error('Sample clinical table unavailable');
    const data = await resp.json();
    state.sampleCache.set(slug, data);
    return data;
  }

  // Router
  function parseHash() {
    const raw = (location.hash || '#overview').replace(/^#/, '');
    const [pathPart, qsPart] = raw.split('?');
    const params = new URLSearchParams(qsPart || '');
    const segs = pathPart.split('/').filter(Boolean);
    const view = segs[0] || 'overview';
    if (view === 'cohort' && segs[1]) {
      return { view: 'cohort', uid: decodeURIComponent(segs.slice(1).join('/')), params };
    }
    return { view, uid: null, params };
  }

  function navigate(hash) {
    if (location.hash === hash) {
      renderCurrentRoute();
    } else {
      location.hash = hash;
    }
  }

  function renderHeader(activeView) {
    const nav = document.getElementById('nav');
    const mapped = activeView === 'cohort' ? 'cohorts' : activeView;
    nav.innerHTML = T().nav.map(([key, label]) =>
      `<a href="#${key}" class="${mapped === key ? 'active' : ''}">${esc(label)}</a>`
    ).join('');
    const langBtn = document.getElementById('lang-toggle');
    if (langBtn) langBtn.textContent = T().langBtn;
    const fs = document.getElementById('foot-summary');
    if (fs) fs.textContent = T().footSummary;
    const fdl = document.getElementById('foot-dl');
    if (fdl) fdl.textContent = T().footDl;
    const fscr = document.getElementById('foot-scr');
    if (fscr) fscr.textContent = T().footScr;
  }

  function hideTooltip() {
    const tip = document.getElementById('chart-tooltip');
    if (tip) tip.hidden = true;
  }

  // =========================================================================
  // VIEW 1: OVERVIEW
  // =========================================================================
  function renderOverview(app) {
    const m = state.core.meta;
    const cohorts = state.core.cohorts;

    // Repository breakdown sorted by count
    const repoMap = new Map();
    for (const c of cohorts) {
      if (!repoMap.has(c.repo)) repoMap.set(c.repo, { repo: c.repo, label: repoLabel(c.repo), open: 0, ctrl: 0, suppl: 0, total: 0 });
      const r = repoMap.get(c.repo);
      if (c.access === 'open_public') r.open++;
      else if (c.access === 'controlled_access') r.ctrl++;
      else r.suppl++;
      r.total++;
    }
    const repoRows = [...repoMap.values()].sort((a, b) => b.total - a.total);

    // Omics breakdown
    const omMap = new Map();
    for (const c of cohorts) {
      for (const om of c.modalities) omMap.set(om, (omMap.get(om) || 0) + 1);
    }
    const omRows = [...omMap.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([code, n]) => ({ code, label: T().mod[code] || code, count: n }));

    app.innerHTML = `
      <section class="page-head">
        <div>
          <h1>${bi('Lung Treatment Resource Atlas', '肺癌治疗临床资源图谱（LTRA）')}</h1>
          <p>${bi(
            'A cross-repository pre-modeling provenance database cataloging 323 primary human lung cancer clinical cohorts across 12 repositories—combining clinical metadata auditing, patient overlap governance, specimen control isolation, and interactive gene & survival analysis.',
            '跨 12 个生物医学仓储的肺癌治疗建模前溯源数据库：收录 323 项原发人源肺癌临床队列，提供样本级原始临床元数据浏览、患者重叠核查、非临床对照隔离及交互式基因表达与生存分析。'
          )}</p>
        </div>
        <div class="btn-row">
          <a class="btn primary" href="#cohorts">${bi('Browse 323 Cohorts', '浏览 323 个队列')}</a>
          <a class="btn" href="#molecular">${bi('Gene & Survival Explorer', '基因与生存分析')}</a>
        </div>
      </section>

      <section class="kpi-strip">
        <div class="kpi-cell">
          <div class="kpi-val">${fmtN(m.n_cohorts)}</div>
          <div class="kpi-lbl">${bi('Clinical Cohorts', '原发肺癌临床队列')}</div>
          <div class="kpi-sub">${bi(`${m.n_study_groups} study groups · ${m.n_non_nested} non-nested`, `${m.n_study_groups} 个研究组 · ${m.n_non_nested} 非嵌套`)}</div>
        </div>
        <div class="kpi-cell">
          <div class="kpi-val">${m.n_repositories}</div>
          <div class="kpi-lbl">${bi('Source Repositories', '跨仓储数据来源')}</div>
          <div class="kpi-sub">${bi(`${m.geo_expansion_fold}× over GEO alone (${m.n_non_geo} non-GEO)`, `较纯 GEO 扩展 ${m.geo_expansion_fold} 倍（${m.n_non_geo} 非 GEO）`)}</div>
        </div>
        <div class="kpi-cell">
          <div class="kpi-val warn">${m.n_controlled}</div>
          <div class="kpi-lbl">${bi('Controlled-Access (DAC)', '受控访问队列（DAC）')}</div>
          <div class="kpi-sub">${bi(`${m.controlled_post2021_pct}% published since 2021 (55/65)`, `2021 年后发表占比 ${m.controlled_post2021_pct}%（55/65）`)}</div>
        </div>
        <div class="kpi-cell">
          <div class="kpi-val">${fmtN(m.n_clinical_rows)}</div>
          <div class="kpi-lbl">${bi('Verbatim Clinical Rows', '样本级原始临床记录')}</div>
          <div class="kpi-sub">${bi(`${m.n_scf_cohorts} open cohorts · ${m.n_matrix_verified} matrix-verified`, `${m.n_scf_cohorts} 开放队列 · ${m.n_matrix_verified} 队列矩阵核验`)}</div>
        </div>
        <div class="kpi-cell">
          <div class="kpi-val danger">${m.n_overlap_edges}</div>
          <div class="kpi-lbl">${bi('Overlap & Relation Edges', '跨资源重叠关系边')}</div>
          <div class="kpi-sub">${bi(`12 MSK studies: 1.63× naive inflation`, `12 项 MSK 直接合并膨胀 1.63 倍`)}</div>
        </div>
        <div class="kpi-cell">
          <div class="kpi-val warn">${fmtN(m.n_controls_isolated)}</div>
          <div class="kpi-lbl">${bi('Isolated Controls', '已隔离非临床对照')}</div>
          <div class="kpi-sub">${bi(`${m.n_controls_cohorts} cohorts + ${fmtN(m.n_pancan_nonlung)} non-lung`, `${m.n_controls_cohorts} 队列 + ${fmtN(m.n_pancan_nonlung)} 泛癌非肺样本`)}</div>
        </div>
      </section>

      <section class="section-block grid-2">
        <div class="panel">
          <div class="panel-head">
            <div>
              <h2>${bi('Source Repositories & Access Tiers', '跨仓储来源与访问权限分布')}</h2>
              <p class="panel-sub">${bi('Click any repository bar to filter the 323-cohort catalog.', '点击任意仓储柱条，直接筛选对应临床队列。')}</p>
            </div>
            <button type="button" class="btn sm" id="dl-svg-repo">${T().exportSvg}</button>
          </div>
          <div class="chart-box" id="chart-repo"></div>
        </div>

        <div class="panel">
          <div class="panel-head">
            <div>
              <h2>${bi('Temporal Shift to Controlled Access (2002–2026)', '开放与受控访问的时间演进（2002–2026）')}</h2>
              <p class="panel-sub">${bi('287 cohorts with verified publication years; 55/65 (84.6%) dated DAC cohorts appeared since 2021.', '287 个具确切发表年份的队列；55/65（84.6%）受控队列发表于 2021 年及以后。')}</p>
            </div>
            <button type="button" class="btn sm" id="dl-svg-year">${T().exportSvg}</button>
          </div>
          <div class="chart-box" id="chart-year"></div>
        </div>
      </section>

      <section class="section-block grid-2">
        <div class="panel">
          <div class="panel-head">
            <div>
              <h2>${bi('Eight-Domain Clinical Readiness Cliff', '八维度临床元数据就绪度断崖')}</h2>
              <p class="panel-sub">${bi('Verified cohort completeness declines from 100% diagnosis to 15.2% operational endpoints and 5.3% specimen timing.', '从 100% 诊断与模态，骤降至 15.2% 操作性终点与 5.3% 样本级取材时点。')}</p>
            </div>
            <button type="button" class="btn sm" id="dl-svg-ready">${T().exportSvg}</button>
          </div>
          <div class="chart-box" id="chart-ready"></div>
        </div>

        <div class="panel">
          <div class="panel-head">
            <div>
              <h2>${bi('Molecular Omics Coverage (Multi-Modal)', '分子组学模态覆盖（多模态可复选）')}</h2>
              <p class="panel-sub">${bi('Click any modality bar to browse matching cohorts. Zero unspecified assays.', '点击任意模态查看对应队列；零未标注组学类型。')}</p>
            </div>
            <button type="button" class="btn sm" id="dl-svg-omics">${T().exportSvg}</button>
          </div>
          <div class="chart-box" id="chart-omics"></div>
        </div>
      </section>

      <section class="section-block panel">
        <div class="panel-head">
          <div>
            <h2>${bi('Histology × Treatment Co-Occurrence Matrix', '组织学亚型 × 治疗类别共现热图')}</h2>
            <p class="panel-sub">${bi(
              'Cells count non-mutually-exclusive cohort mentions; row labels show unique cohorts. Click any cell to inspect matching cohorts.',
              '单元格为非互斥共现频次（行和可大于右侧唯一队列数）；点击任意色块直接筛选对应临床队列。'
            )}</p>
          </div>
          <button type="button" class="btn sm" id="dl-svg-cooc">${T().exportSvg}</button>
        </div>
        <div class="chart-box" id="chart-cooc"></div>
      </section>

      <section class="section-block">
        <div class="section-title-row">
          <h2>${bi('Translational Research Workflows', '三项典型转化研究检索路线')}</h2>
          <a class="btn sm" href="#overlap?sub=benchmarks">${bi('View all 5 benchmarks & code →', '查看五项基准与脚本 →')}</a>
        </div>
        <div class="grid-3">
          ${state.core.workflows.map(w => `
            <div class="panel">
              <h3>${esc(bi(w.en_title, w.zh_title))}</h3>
              <p class="panel-sub" style="margin-bottom:0.85rem">${esc(bi(w.funnel_en, w.funnel_zh))}</p>
              <button type="button" class="btn primary sm wf-launch" data-wf="${esc(w.key)}">${bi(`Apply Filter (${w.uids.length} cohorts) →`, `一键筛选（${w.uids.length} 个队列）→`)}</button>
            </div>
          `).join('')}
        </div>
      </section>

      <section class="panel" style="background:var(--rail)">
        <div class="panel-head" style="margin-bottom:0.4rem">
          <h3>${bi('Scope Boundary & Relationship to Multi-Omics Analysis Portals (e.g., LOSTdb)', '功能定位与多组学分析门户（如 LOSTdb）的边界说明')}</h3>
          <a class="btn sm" href="#downloads">${bi('Full feature comparison →', '查看完整功能对比 →')}</a>
        </div>
        <p class="lead-note" style="margin-bottom:0">
          ${bi(
            'LTRA covers cross-repository cohort provenance (323 cohorts across 12 repositories), verbatim clinical metadata governance (151,278 rows), patient overlap and control isolation audits, plus interactive expression boxplots, Kaplan-Meier / Cox survival curves, multi-gene heatmaps, volcano differential tests, and cross-cohort gene-metadata scans across 10 verified transcriptomic cohorts (50 thoracic-oncology genes). Somatic MAF Oncoprint/Mutmap plots, single-cell UMAP viewers, NMF subtyping, and PDB/DrugnomeAI drug-target scoring are outside LTRA\'s pre-modeling provenance scope and are not simulated.',
            'LTRA 专注建模前跨仓储队列溯源（12 个仓储 323 个队列）、151,278 条样本级原始临床元数据治理、患者重叠与非临床对照隔离核查，并在 10 个矩阵核验转录组队列（50 个肺癌核心基因）上提供箱线图、Kaplan-Meier/Cox 生存曲线、多基因热图、火山图差异分析及跨队列基因-临床关联扫描。体细胞 MAF 突变瀑布图（Oncoprint/Mutmap）、单细胞 UMAP 降维图、NMF 亚型聚类及 PDB/DrugnomeAI 药物靶点评分不在本库数据范围内，因此不作模拟展示。'
          )}
        </p>
      </section>
    `;

    // Render SVG Charts
    const repoSvg = C.horizontalStackedBar({
      rows: repoRows,
      series: [
        { key: 'open', label: T().access.open_public, color: '#144a43' },
        { key: 'ctrl', label: T().access.controlled_access, color: '#b45309' },
        { key: 'suppl', label: T().access.supplement_only, color: '#4c3f99' }
      ],
      width: 610, leftPad: 196, rightPad: 50, rowH: 25,
      onClick: row => navigate(`#cohorts?repo=${encodeURIComponent(row.repo)}`)
    });
    document.getElementById('chart-repo').append(repoSvg);
    document.getElementById('dl-svg-repo').addEventListener('click', () => C.downloadSvg(repoSvg, 'ltra_repositories_access.svg'));

    const yearSvg = C.temporalStackedBar({
      years: state.core.years,
      series: [
        { key: 'open', label: T().access.open_public, color: '#144a43' },
        { key: 'controlled', label: T().access.controlled_access, color: '#b45309' },
        { key: 'supplement', label: T().access.supplement_only, color: '#4c3f99' }
      ],
      width: 600, height: 286, markerYear: 2021,
      markerLabel: bi('84.6% DAC ≥2021', '2021+ 受控 84.6%')
    });
    document.getElementById('chart-year').append(yearSvg);
    document.getElementById('dl-svg-year').addEventListener('click', () => C.downloadSvg(yearSvg, 'ltra_temporal_access_2002_2026.svg'));

    const readyRows = state.core.readiness.map(r => ({
      label: bi(r.en, r.zh),
      pct: r.pct,
      endLabel: `${r.n} (${r.pct.toFixed(1)}%)`,
      note: `${r.n} / 323 ${bi('cohorts', '个队列')}`
    }));
    const readySvg = C.horizontalStackedBar({
      rows: readyRows,
      series: [{ key: 'pct', label: bi('Verified %', '已核验占比 %'), color: '#144a43' }],
      width: 600, leftPad: 205, rightPad: 82, rowH: 27, maxVal: 100,
      valueFmt: v => `${v}%`
    });
    document.getElementById('chart-ready').append(readySvg);
    document.getElementById('dl-svg-ready').addEventListener('click', () => C.downloadSvg(readySvg, 'ltra_eight_domain_readiness.svg'));

    const omSvg = C.horizontalStackedBar({
      rows: omRows,
      series: [{ key: 'count', label: bi('Cohorts', '队列数'), color: '#2563eb' }],
      width: 600, leftPad: 175, rightPad: 50, rowH: 27,
      onClick: row => navigate(`#cohorts?mod=${encodeURIComponent(row.code)}`)
    });
    document.getElementById('chart-omics').append(omSvg);
    document.getElementById('dl-svg-omics').addEventListener('click', () => C.downloadSvg(omSvg, 'ltra_omics_coverage.svg'));

    const cooc = state.core.cooccurrence;
    const colLbls = cooc.histologies.map(h => T().histShort[h] || h);
    const rowLbls = cooc.rows.map(r => `${bi(r.en, r.zh)} (${r.n})`);
    const coocSvg = C.heatmapMatrix({
      rowLabels: rowLbls,
      colLabels: colLbls,
      matrix: cooc.rows.map(r => r.counts),
      width: 820, leftPad: 230, topPad: 46, cellH: 27, colorMode: 'teal',
      tipFn: (i, j, val) => `<strong>${esc(rowLbls[i])} × ${esc(colLbls[j])}</strong>${bi('Co-occurring cohorts', '共现队列数')}: ${val}<br><em>${bi('Click to filter cohorts', '点击筛选对应队列')}</em>`,
      onClick: (i, j, val) => {
        if (val > 0) navigate(`#cohorts?trt=${encodeURIComponent(cooc.rows[i].code)}&hist=${encodeURIComponent(cooc.histologies[j])}`);
      }
    });
    document.getElementById('chart-cooc').append(coocSvg);
    document.getElementById('dl-svg-cooc').addEventListener('click', () => C.downloadSvg(coocSvg, 'ltra_histology_treatment_cooccurrence.svg'));

    // Workflow launch buttons
    app.querySelectorAll('.wf-launch').forEach(btn => {
      btn.addEventListener('click', () => {
        const wf = state.core.workflows.find(x => x.key === btn.dataset.wf);
        if (!wf) return;
        const qs = new URLSearchParams(wf.filter).toString();
        navigate(`#cohorts?${qs}`);
      });
    });
  }

  // =========================================================================
  // VIEW 2: COHORTS CATALOG (323)
  // =========================================================================
  function applyParamsToFilters(params) {
    if (!params || ![...params.keys()].length) return;
    state.filters = {
      q: params.get('q') || '',
      repo: params.get('repo') || '',
      access: params.get('access') || '',
      tier: params.get('tier') || '',
      hist: params.get('hist') || '',
      trt: params.get('trt') || '',
      exposure: params.get('exposure') || '',
      mod: params.get('mod') || '',
      unit: params.get('unit') || '',
      endpoint: params.get('endpoint') || '',
      dual: params.get('dual') || '',
      nonNested: params.get('nonNested') === '1',
      onlyControls: params.get('onlyControls') === '1',
      onlyInteractive: params.get('onlyInteractive') === '1',
      sort: params.get('sort') || 'tier_size',
      page: 1
    };
  }

  function matchTreatment(cohort, trtFilter) {
    if (!trtFilter) return true;
    if (trtFilter === 'ICI_ANY') return cohort.treatments.some(t => ICI_SET.has(t));
    if (trtFilter === 'CHEMO_ANY') return cohort.treatments.some(t => CHEMO_SET.has(t));
    if (trtFilter === 'TKI_ANY') return cohort.treatments.some(t => TKI_SET.has(t));
    return cohort.treatments.includes(trtFilter);
  }

  function matchModality(cohort, modFilter) {
    if (!modFilter) return true;
    if (modFilter === 'RNASEQ_ANY') return cohort.modalities.some(m => RNASEQ_SET.has(m));
    return cohort.modalities.includes(modFilter);
  }

  function filterCohorts() {
    const f = state.filters;
    const ql = f.q.trim().toLowerCase();
    const list = state.core.cohorts.filter(c => {
      if (f.repo && c.repo !== f.repo) return false;
      if (f.access && c.access !== f.access) return false;
      if (f.tier && c.tier !== f.tier) return false;
      if (f.hist && !c.histology.includes(f.hist)) return false;
      if (!matchTreatment(c, f.trt)) return false;
      if (f.exposure && c.exposure !== f.exposure) return false;
      if (!matchModality(c, f.mod)) return false;
      if (f.unit && c.unit !== f.unit) return false;
      if (f.endpoint && c.readiness.endpoint !== f.endpoint) return false;
      if (f.dual === 'index' && !(c.access === 'open_public' && c.has_both && c.trt_field_class === 'INDEX_THERAPY')) return false;
      if (f.dual === 'any' && !(c.access === 'open_public' && c.has_both)) return false;
      if (f.nonNested && c.nested_in) return false;
      if (f.onlyControls && !(c.n_ctrl > 0)) return false;
      if (f.onlyInteractive && !INTERACTIVE_UIDS.has(c.uid)) return false;
      if (ql) {
        const hay = [
          c.uid, c.acc, c.title, repoLabel(c.repo), c.study_group,
          ...c.pmids, ...c.dois, ...c.aliases, ...c.scf_fields
        ].join(' ').toLowerCase();
        if (!hay.includes(ql)) return false;
      }
      return true;
    });

    const tierRank = { matrix_verified: 0, open_dual_field: 1, study_level: 2 };
    list.sort((a, b) => {
      if (f.sort === 'acc') return a.acc.localeCompare(b.acc);
      if (f.sort === 'year') return (b.year || 0) - (a.year || 0) || a.acc.localeCompare(b.acc);
      if (f.sort === 'clin') return (b.n_clin || 0) - (a.n_clin || 0) || a.acc.localeCompare(b.acc);
      // default: tier + interactive + clinical size
      const tr = (tierRank[a.tier] ?? 9) - (tierRank[b.tier] ?? 9);
      if (tr !== 0) return tr;
      const inter = (INTERACTIVE_UIDS.has(b.uid) ? 1 : 0) - (INTERACTIVE_UIDS.has(a.uid) ? 1 : 0);
      if (inter !== 0) return inter;
      return (b.n_clin || b.n_pts || 0) - (a.n_clin || a.n_pts || 0) || a.acc.localeCompare(b.acc);
    });
    return list;
  }

  function renderCohorts(app, params) {
    applyParamsToFilters(params);
    const f = state.filters;
    const allC = state.core.cohorts;

    // Option helpers with counts
    const countBy = fn => {
      const m = new Map();
      for (const c of allC) {
        const vals = fn(c);
        for (const v of (Array.isArray(vals) ? vals : [vals])) {
          if (v) m.set(v, (m.get(v) || 0) + 1);
        }
      }
      return [...m.entries()].sort((a, b) => b[1] - a[1]);
    };
    const repoOpts = countBy(c => c.repo);
    const histOpts = countBy(c => c.histology);
    const trtOpts = countBy(c => c.treatments);
    const modOpts = countBy(c => c.modalities);
    const unitOpts = countBy(c => c.unit);
    const epOpts = countBy(c => c.readiness.endpoint);

    const optHtml = (list, selected, lblFn) =>
      `<option value="">${T().all}</option>` +
      list.map(([k, n]) => `<option value="${esc(k)}" ${selected === k ? 'selected' : ''}>${esc(lblFn(k))} (${n})</option>`).join('');

    app.innerHTML = `
      <section class="page-head">
        <div>
          <h1>${bi('Primary Lung Cancer Clinical Cohorts', '原发肺癌临床队列检索')}</h1>
          <p>${bi(
            'Filter all 323 accession-deduplicated cohorts across 12 repositories by access governance, clinical field completeness, therapy class, omics modality, observation unit, and nesting status.',
            '按数据仓储、访问权限、字段完整度、治疗方案、组学模态、观察单位及嵌套关系，多维精准检索 12 个来源的 323 项肺癌临床队列。'
          )}</p>
        </div>
      </section>

      <div class="browse-layout">
        <aside class="filter-rail" aria-label="${bi('Cohort filters', '队列筛选栏')}">
          <div class="filter-rail-head">
            <strong style="font-size:0.9rem;color:var(--fir)">${bi('Filters', '多维筛选')}</strong>
            <button type="button" class="btn sm" id="f-reset">${T().reset}</button>
          </div>

          <div class="filter-group">
            <label class="filter-label" for="f-q">${bi('Search accession, title, PMID, field', '搜索编号、标题、PMID、临床字段')}</label>
            <div class="search-wrap">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
              <input id="f-q" type="search" value="${esc(f.q)}" placeholder="${bi('e.g. GSE14814, PD-1, OAK, 25765070', '如 GSE14814、PD-1、OAK、25765070')}">
            </div>
          </div>

          <div class="filter-group">
            <label class="filter-label" for="f-repo">${bi('Repository (12)', '数据仓储（12 个）')}</label>
            <select id="f-repo">${optHtml(repoOpts, f.repo, repoLabel)}</select>
          </div>

          <div class="filter-group">
            <label class="filter-label" for="f-access">${bi('Access Governance', '访问权限层级')}</label>
            <select id="f-access">
              <option value="">${T().all}</option>
              <option value="open_public" ${f.access === 'open_public' ? 'selected' : ''}>${T().access.open_public} (254)</option>
              <option value="controlled_access" ${f.access === 'controlled_access' ? 'selected' : ''}>${T().access.controlled_access} (66)</option>
              <option value="supplement_only" ${f.access === 'supplement_only' ? 'selected' : ''}>${T().access.supplement_only} (3)</option>
            </select>
          </div>

          <div class="filter-group">
            <label class="filter-label" for="f-tier">${bi('Completeness Tier', '数据完整度层级')}</label>
            <select id="f-tier">
              <option value="">${T().all}</option>
              <option value="matrix_verified" ${f.tier === 'matrix_verified' ? 'selected' : ''}>${T().tier.matrix_verified} (28)</option>
              <option value="open_dual_field" ${f.tier === 'open_dual_field' ? 'selected' : ''}>${T().tier.open_dual_field} (48)</option>
              <option value="study_level" ${f.tier === 'study_level' ? 'selected' : ''}>${T().tier.study_level} (247)</option>
            </select>
          </div>

          <div class="filter-group">
            <label class="filter-label" for="f-trt">${bi('Treatment Class', '治疗类别')}</label>
            <select id="f-trt">
              <option value="">${T().all}</option>
              <optgroup label="${bi('Grouped Presets', '组合预设')}">
                <option value="ICI_ANY" ${f.trt === 'ICI_ANY' ? 'selected' : ''}>${T().trt.ICI_ANY}</option>
                <option value="CHEMO_ANY" ${f.trt === 'CHEMO_ANY' ? 'selected' : ''}>${T().trt.CHEMO_ANY}</option>
                <option value="TKI_ANY" ${f.trt === 'TKI_ANY' ? 'selected' : ''}>${T().trt.TKI_ANY}</option>
              </optgroup>
              <optgroup label="${bi('Specific Classes', '细分类别')}">
                ${trtOpts.map(([k, n]) => `<option value="${esc(k)}" ${f.trt === k ? 'selected' : ''}>${esc(T().trt[k] || k)} (${n})</option>`).join('')}
              </optgroup>
            </select>
          </div>

          <div class="filter-group">
            <label class="filter-label" for="f-hist">${bi('Histology', '组织学分型')}</label>
            <select id="f-hist">${optHtml(histOpts, f.hist, k => T().hist[k] || k)}</select>
          </div>

          <div class="filter-group">
            <label class="filter-label" for="f-exposure">${bi('Treatment Exposure Tier', '治疗暴露层级')}</label>
            <select id="f-exposure">
              <option value="">${T().all}</option>
              <option value="ALL_SYSTEMIC_OR_MULTIMODAL" ${f.exposure === 'ALL_SYSTEMIC_OR_MULTIMODAL' ? 'selected' : ''}>${T().exposure.ALL_SYSTEMIC_OR_MULTIMODAL} (218)</option>
              <option value="MIXED_SURGERY_AND_SYSTEMIC" ${f.exposure === 'MIXED_SURGERY_AND_SYSTEMIC' ? 'selected' : ''}>${T().exposure.MIXED_SURGERY_AND_SYSTEMIC} (40)</option>
              <option value="SURGERY_ONLY" ${f.exposure === 'SURGERY_ONLY' ? 'selected' : ''}>${T().exposure.SURGERY_ONLY} (65)</option>
            </select>
          </div>

          <div class="filter-group">
            <label class="filter-label" for="f-mod">${bi('Omics Modality', '分子组学模态')}</label>
            <select id="f-mod">
              <option value="">${T().all}</option>
              <option value="RNASEQ_ANY" ${f.mod === 'RNASEQ_ANY' ? 'selected' : ''}>${T().mod.RNASEQ_ANY}</option>
              ${modOpts.map(([k, n]) => `<option value="${esc(k)}" ${f.mod === k ? 'selected' : ''}>${esc(T().mod[k] || k)} (${n})</option>`).join('')}
            </select>
          </div>

          <div class="filter-group">
            <label class="filter-label" for="f-endpoint">${bi('Endpoint Readiness', '临床终点就绪度')}</label>
            <select id="f-endpoint">${optHtml(epOpts, f.endpoint, k => T().readinessStatus[k] || k)}</select>
          </div>

          <div class="filter-group">
            <label class="filter-label" for="f-dual">${bi('Open Sample Dual-Field', '开放样本级双字段')}</label>
            <select id="f-dual">
              <option value="">${T().all}</option>
              <option value="index" ${f.dual === 'index' ? 'selected' : ''}>${bi('Index-therapy treatment + outcome (48)', '当期治疗 + 结局双字段（48）')}</option>
              <option value="any" ${f.dual === 'any' ? 'selected' : ''}>${bi('Any sample treatment + outcome (51)', '全部样本级治疗 + 结局（51）')}</option>
            </select>
          </div>

          <div class="filter-group">
            <label class="filter-label" for="f-unit">${bi('Observation Unit', '观察单位')}</label>
            <select id="f-unit">${optHtml(unitOpts, f.unit, k => T().unit[k] || k)}</select>
          </div>

          <label class="check-row">
            <input type="checkbox" id="f-nonnest" ${f.nonNested ? 'checked' : ''}>
            <span>${bi('Exclude ≥90%-nested cohorts (310 non-nested)', '剔除 ≥90% 嵌套子队列（保留 310 项）')}</span>
          </label>
          <label class="check-row">
            <input type="checkbox" id="f-ctrl" ${f.onlyControls ? 'checked' : ''}>
            <span>${bi('Only cohorts with isolated controls (53)', '仅含已隔离对照的队列（53）')}</span>
          </label>
          <label class="check-row">
            <input type="checkbox" id="f-inter" ${f.onlyInteractive ? 'checked' : ''}>
            <span>${bi('Only interactive gene & survival cohorts (10)', '仅支持在线基因/生存分析（10）')}</span>
          </label>
        </aside>

        <section>
          <div class="toolbar" style="margin-top:0">
            <div class="toolbar-count" id="c-count"></div>
            <div class="btn-row">
              <select id="f-sort" style="width:auto;padding:0.32rem 0.55rem;font-size:0.82rem" aria-label="${bi('Sort cohorts', '排序方式')}">
                <option value="tier_size" ${f.sort === 'tier_size' ? 'selected' : ''}>${bi('Sort: Completeness & Size', '排序：完整度与规模')}</option>
                <option value="clin" ${f.sort === 'clin' ? 'selected' : ''}>${bi('Sort: Verified Clinical Records', '排序：临床记录数')}</option>
                <option value="year" ${f.sort === 'year' ? 'selected' : ''}>${bi('Sort: Publication Year', '排序：发表年份')}</option>
                <option value="acc" ${f.sort === 'acc' ? 'selected' : ''}>${bi('Sort: Accession A–Z', '排序：编号字母序')}</option>
              </select>
              <button type="button" class="btn sm" id="c-dl-tsv">${T().exportTsv}</button>
              <button type="button" class="btn sm" id="c-dl-json">${T().exportJson}</button>
            </div>
          </div>
          <div id="c-list"></div>
          <div id="c-pager" class="pager"></div>
        </section>
      </div>
    `;

    function updateList() {
      const matched = filterCohorts();
      const perPage = 15;
      const pages = Math.max(1, Math.ceil(matched.length / perPage));
      if (state.filters.page > pages) state.filters.page = 1;
      const start = (state.filters.page - 1) * perPage;
      const slice = matched.slice(start, start + perPage);

      document.getElementById('c-count').textContent = bi(
        `${matched.length} of 323 cohorts shown`,
        `显示 ${matched.length} / 323 个临床队列`
      );

      const listEl = document.getElementById('c-list');
      if (!slice.length) {
        listEl.innerHTML = `<div class="empty-state"><h3>${T().noMatch}</h3><p>${T().noMatchSub}</p></div>`;
      } else {
        listEl.innerHTML = `<div class="cohort-list">${slice.map(c => {
          const hasInter = INTERACTIVE_UIDS.has(c.uid);
          return `
            <article class="cohort-item">
              <div>
                <div class="cohort-acc-line">
                  <span class="acc-code">${esc(c.acc)}</span>
                  <span class="pill">${esc(repoLabel(c.repo))}</span>
                  ${accessPill(c.access)}
                  ${tierPill(c.tier)}
                  ${hasInter ? `<span class="pill open">${bi('Interactive Gene/KM', '在线基因/生存')}</span>` : ''}
                  ${c.edge_ids.length ? `<span class="pill warn">${bi(`${c.edge_ids.length} overlap edge${c.edge_ids.length > 1 ? 's' : ''}`, `${c.edge_ids.length} 条重叠边`)}</span>` : ''}
                  ${c.nested_in ? `<span class="pill danger">${bi('≥90% nested', '≥90% 嵌套')}</span>` : ''}
                  ${c.n_ctrl > 0 ? `<span class="pill warn">${bi(`${fmtN(c.n_ctrl)} controls`, `${fmtN(c.n_ctrl)} 对照`)}</span>` : ''}
                  ${c.conflict ? `<span class="pill danger">${bi('Label conflict', '标签冲突')}</span>` : ''}
                </div>
                <a class="cohort-title-link" href="#cohort/${encodeURIComponent(c.uid)}">${esc(c.title)}</a>
                <div class="badge-row">
                  ${c.histology.slice(0, 3).map(h => `<span class="pill">${esc(T().histShort[h] || h)}</span>`).join('')}
                  ${c.treatments.slice(0, 3).map(t => `<span class="pill">${esc(T().trt[t] || t)}</span>`).join('')}
                  ${c.modalities.slice(0, 3).map(mo => `<span class="pill">${esc(T().mod[mo] || mo)}</span>`).join('')}
                  <span class="pill">${esc(T().unit[c.unit] || c.unit)}</span>
                </div>
              </div>
              <div class="cohort-metrics-col">
                ${c.n_clin != null ? `<div><strong style="color:var(--ink)">${fmtN(c.n_clin)}</strong> ${bi('clin. records', '临床记录')}</div>` : ''}
                ${c.n_pts != null ? `<div><strong style="color:var(--fir)">${fmtN(c.n_pts)}</strong> ${bi('reported pts', '报告患者')}</div>` : ''}
                ${c.year ? `<div>${bi('Published', '发表')} ${c.year}</div>` : ''}
                <div class="btn-row" style="justify-content:flex-end;margin-top:0.15rem">
                  <a class="btn sm" href="#cohort/${encodeURIComponent(c.uid)}">${bi('Inspect', '详情')}</a>
                  ${hasInter ? `<a class="btn primary sm" href="#molecular?sub=boxplot&study=${encodeURIComponent(c.uid)}">${bi('Analyze', '分析')}</a>` : ''}
                </div>
              </div>
            </article>
          `;
        }).join('')}</div>`;
      }

      const pagerEl = document.getElementById('c-pager');
      if (pages > 1) {
        pagerEl.innerHTML = `
          <button type="button" class="btn sm" id="pg-prev" ${state.filters.page <= 1 ? 'disabled' : ''}>${T().prev}</button>
          <span>${state.filters.page} / ${pages}</span>
          <button type="button" class="btn sm" id="pg-next" ${state.filters.page >= pages ? 'disabled' : ''}>${T().next}</button>
        `;
        document.getElementById('pg-prev').addEventListener('click', () => { state.filters.page--; updateList(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
        document.getElementById('pg-next').addEventListener('click', () => { state.filters.page++; updateList(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
      } else {
        pagerEl.innerHTML = '';
      }

      document.getElementById('c-dl-tsv').onclick = () => {
        const hdr = ['uid', 'accession', 'repository', 'access_tier', 'completeness_tier', 'year', 'title', 'histology', 'treatments', 'modalities', 'observation_unit', 'verified_clinical_records', 'reported_unique_patients', 'isolated_controls', 'overlap_edges', 'nested_in', 'pmids', 'url'];
        const rows = matched.map(c => [
          c.uid, c.acc, c.repo, c.access, c.tier, c.year ?? '', c.title,
          c.histology.join('|'), c.treatments.join('|'), c.modalities.join('|'),
          c.unit, c.n_clin ?? '', c.n_pts ?? '', c.n_ctrl, c.edge_ids.length,
          c.nested_in, c.pmids.join('|'), c.url
        ]);
        downloadBlob(toTsv(hdr, rows), `ltra_cohorts_filtered_${matched.length}.tsv`);
      };
      document.getElementById('c-dl-json').onclick = () => {
        downloadBlob(JSON.stringify(matched, null, 2), `ltra_cohorts_filtered_${matched.length}.json`, 'application/json;charset=utf-8');
      };
    }

    // Bind filter controls
    const bindSel = (id, key) => {
      document.getElementById(id).addEventListener('change', e => {
        state.filters[key] = e.target.value;
        state.filters.page = 1;
        updateList();
      });
    };
    ['repo', 'access', 'tier', 'hist', 'trt', 'exposure', 'mod', 'unit', 'endpoint', 'dual', 'sort'].forEach(k => bindSel(`f-${k}`, k));
    document.getElementById('f-q').addEventListener('input', e => {
      state.filters.q = e.target.value; state.filters.page = 1; updateList();
    });
    document.getElementById('f-nonnest').addEventListener('change', e => { state.filters.nonNested = e.target.checked; state.filters.page = 1; updateList(); });
    document.getElementById('f-ctrl').addEventListener('change', e => { state.filters.onlyControls = e.target.checked; state.filters.page = 1; updateList(); });
    document.getElementById('f-inter').addEventListener('change', e => { state.filters.onlyInteractive = e.target.checked; state.filters.page = 1; updateList(); });
    document.getElementById('f-reset').addEventListener('click', () => {
      state.filters = {
        q: '', repo: '', access: '', tier: '', hist: '', trt: '',
        exposure: '', mod: '', unit: '', endpoint: '', dual: '',
        nonNested: false, onlyControls: false, onlyInteractive: false,
        sort: 'tier_size', page: 1
      };
      navigate('#cohorts');
    });

    updateList();
  }

  // =========================================================================
  // VIEW 2B: COHORT DETAIL + LAZY VERBATIM SAMPLE METADATA EXPLORER
  // =========================================================================
  async function renderCohortDetail(app, uid) {
    const c = state.cohortMap.get(uid);
    if (!c) {
      app.innerHTML = `<a class="back-link" href="#cohorts">${T().backCohorts}</a><div class="empty-state"><h3>${bi('Cohort not found', '未找到该队列')}</h3><p>${esc(uid)}</p></div>`;
      return;
    }

    const edges = c.edge_ids.map(id => state.relMap.get(id)).filter(Boolean);
    const hasInter = INTERACTIVE_UIDS.has(c.uid);
    const readinessDomains = [
      ['disease', bi('Primary Lung Diagnosis', '原发肺癌诊断')],
      ['modality', bi('Molecular Modality', '分子组学模态')],
      ['access', bi('Repository Access Tier', '仓储访问权限')],
      ['clinical_metadata', bi('Sample Clinical Metadata', '样本级临床元数据')],
      ['treatment', bi('Treatment Availability', '治疗信息可用性')],
      ['endpoint', bi('Clinical Endpoints', '临床结局终点')],
      ['treatment_line', bi('Treatment Line / Phase', '治疗线次 / 阶段')],
      ['sampling', bi('Specimen Timing', '标本取材时点')]
    ];

    const stateCls = st => st === 'reported_with_definition' ? 'ok'
      : (st === 'reported_sample_field_semantics_incomplete' ? 'partial'
        : (st === 'conflict' ? 'warn' : 'study'));

    const alerts = [];
    if (c.nested_in) {
      alerts.push(`<div class="alert-banner danger"><div><strong>${bi('Nested Cohort Warning (≥90% Patient Overlap)', '高度嵌套警示（≥90% 患者重合）')}</strong><br>${bi('This cohort is ≥90%-nested within', '本队列 ≥90% 嵌套于')} <a href="#cohort/${encodeURIComponent(c.nested_in)}">${esc(c.nested_in)}</a>. ${bi('Do not pool both cohorts in the same training/validation split.', '切勿在建模或验证拆分中与母队列直接合并。')}</div></div>`);
    }
    if (c.conflict) {
      alerts.push(`<div class="alert-banner danger"><div><strong>${bi('Clinical Label Conflict Flagged', '样本临床标签冲突警示')}</strong><br>${esc(c.conflict)}</div></div>`);
    }
    if (c.n_ctrl > 0 || c.n_pan_nonlung > 0) {
      alerts.push(`<div class="alert-banner"><div><strong>${bi('Specimen Hygiene Notice', '样本洁净度提示')}</strong><br>${
        c.n_ctrl > 0 ? bi(`${fmtN(c.n_ctrl)} non-clinical / control / blank records are isolated separately from verified lung tumor records. `, `已独立隔离 ${fmtN(c.n_ctrl)} 条非临床/正常对照/空白样本，未混入肿瘤记录。`) : ''
      }${
        c.n_pan_nonlung > 0 ? bi(`${fmtN(c.n_pan_nonlung)} pan-cancer non-lung records were filtered out by primary-site cancer type.`, `已按原发部位过滤 ${fmtN(c.n_pan_nonlung)} 条泛癌非肺癌样本。`) : ''
      }</div></div>`);
    }
    if (c.access === 'controlled_access') {
      alerts.push(`<div class="alert-banner info"><div><strong>${bi('Controlled-Access (DAC) Governance', '受控访问数据治理说明')}</strong><br>${bi('Individual-level molecular and clinical files require Data Access Committee (DAC) authorization at the host repository. LTRA distributes only public study-level provenance metadata.', '个体级分子与临床数据需向原始仓储数据访问委员会（DAC）申请审批；LTRA 仅公开研究级溯源元数据。')}</div></div>`);
    }

    app.innerHTML = `
      <a class="back-link" href="#cohorts">${T().backCohorts}</a>

      <section class="page-head">
        <div>
          <div class="cohort-acc-line" style="margin-bottom:0.45rem">
            <span class="acc-code" style="font-size:1rem">${esc(c.acc)}</span>
            <span class="pill">${esc(repoLabel(c.repo))}</span>
            ${accessPill(c.access)}
            ${tierPill(c.tier)}
            <span class="pill mono">${esc(c.study_group)}</span>
            ${c.year ? `<span class="pill">${c.year}</span>` : ''}
          </div>
          <h1 style="font-size:1.45rem">${esc(c.title)}</h1>
          <div class="btn-row" style="margin-top:0.6rem">
            ${c.url ? `<a class="btn sm" href="${esc(c.url)}" target="_blank" rel="noopener">${T().openExternal}</a>` : ''}
            ${c.pmids.map(p => `<a class="btn sm" href="https://pubmed.ncbi.nlm.nih.gov/${encodeURIComponent(p)}/" target="_blank" rel="noopener">PMID:${esc(p)} ↗</a>`).join('')}
            ${c.dois.map(d => `<a class="btn sm" href="https://doi.org/${encodeURIComponent(d)}" target="_blank" rel="noopener">DOI ↗</a>`).join('')}
            ${hasInter ? `<a class="btn primary sm" href="#molecular?sub=boxplot&study=${encodeURIComponent(c.uid)}">${bi('Open in Gene & Survival Explorer →', '进入在线基因与生存分析 →')}</a>` : ''}
          </div>
        </div>
      </section>

      ${alerts.join('')}

      <section class="kpi-strip">
        <div class="kpi-cell">
          <div class="kpi-val">${fmtN(c.n_pts)}</div>
          <div class="kpi-lbl">${bi('Reported Unique Patients', '报告唯一患者数')}</div>
          <div class="kpi-sub">${esc(c.unit_prov ? c.unit_prov.replaceAll('_', ' ') : T().unit[c.unit])}</div>
        </div>
        <div class="kpi-cell">
          <div class="kpi-val">${fmtN(c.n_clin)}</div>
          <div class="kpi-lbl">${bi('Verified Clinical Records', '核验肺肿瘤临床记录')}</div>
          <div class="kpi-sub">${esc(T().unit[c.unit] || c.unit)}</div>
        </div>
        <div class="kpi-cell">
          <div class="kpi-val">${fmtN(c.n_reg)}</div>
          <div class="kpi-lbl">${bi('Registered Total Records', '原始注册总样本数')}</div>
          <div class="kpi-sub">${bi('Before control / non-lung isolation', '对照与非肺癌隔离前')}</div>
        </div>
        <div class="kpi-cell">
          <div class="kpi-val">${fmtN(c.n_paired)}</div>
          <div class="kpi-lbl">${bi('Paired Dual-Field Records', '完整治疗+结局配对记录')}</div>
          <div class="kpi-sub">${esc(c.trt_field_class.replaceAll('_', ' ').toLowerCase())}</div>
        </div>
        <div class="kpi-cell">
          <div class="kpi-val ${c.n_ctrl > 0 ? 'warn' : ''}">${fmtN(c.n_ctrl)}</div>
          <div class="kpi-lbl">${bi('Isolated Controls', '已隔离非临床对照')}</div>
          <div class="kpi-sub">${c.n_pan_nonlung > 0 ? bi(`+ ${fmtN(c.n_pan_nonlung)} non-lung`, `+ ${fmtN(c.n_pan_nonlung)} 非肺癌`) : bi('Within-cohort controls/blanks', '队列内正常/空白样本')}</div>
        </div>
      </section>

      <section class="section-block panel">
        <h2 style="margin-bottom:0.7rem">${bi('Clinical & Assay Provenance', '临床与分子组学特征')}</h2>
        <div class="grid-2" style="gap:0.65rem;font-size:0.87rem">
          <div><strong>${bi('Histology:', '组织学：')}</strong> ${c.histology.map(h => esc(T().hist[h] || h)).join(', ') || '—'}</div>
          <div><strong>${bi('Treatment Classes:', '治疗方案：')}</strong> ${c.treatments.map(t => esc(T().trt[t] || t)).join(', ') || '—'}</div>
          <div><strong>${bi('Exposure Tier:', '暴露层级：')}</strong> ${esc(T().exposure[c.exposure] || c.exposure)}</div>
          <div><strong>${bi('Omics Modalities:', '组学模态：')}</strong> ${c.modalities.map(mo => esc(T().mod[mo] || mo)).join(', ') || '—'}</div>
          <div><strong>${bi('Disease Stage:', '分期：')}</strong> ${esc(c.stage.join(', ').replaceAll('_', ' ') || '—')}</div>
          <div><strong>${bi('Treatment Line:', '治疗线次：')}</strong> ${esc(c.treatment_line.join(', ').replaceAll('_', ' ') || '—')}</div>
          <div><strong>${bi('Specimen Timing:', '取材时点：')}</strong> ${esc(c.timing.join(', ').replaceAll('_', ' ') || '—')}</div>
          <div><strong>${bi('Biospecimen Material:', '标本类型：')}</strong> ${esc(c.material.join(', ').replaceAll('_', ' ') || '—')}</div>
          ${c.platform ? `<div><strong>${bi('Platform:', '检测平台：')}</strong> ${esc(c.platform)}</div>` : ''}
          ${c.aliases.length ? `<div><strong>${bi('Aliases:', '跨库别名：')}</strong> <span class="acc-code">${esc(c.aliases.join(', '))}</span></div>` : ''}
        </div>
      </section>

      <section class="section-block panel">
        <h2 style="margin-bottom:0.75rem">${bi('Eight-Domain Clinical Readiness', '八维度临床元数据就绪状态')}</h2>
        <div class="readiness-grid">
          ${readinessDomains.map(([dk, lbl]) => {
            const st = c.readiness[dk] || 'not_located_in_reviewed_sources';
            return `<div class="readiness-card"><div class="r-name">${esc(lbl)}</div><div class="r-state ${stateCls(st)}">${esc(T().readinessStatus[st] || st)}</div></div>`;
          }).join('')}
        </div>
      </section>

      ${c.matrices.length ? `
      <section class="section-block panel">
        <div class="panel-head">
          <div>
            <h2>${bi('Verified Molecular Matrix Fingerprint (SHA-256)', '核验分子矩阵校验指纹（SHA-256）')}</h2>
            <p class="panel-sub">${bi('Locally parsed and checksum-verified expression matrices.', '本地下载并完成维度与校验和核验的表达矩阵。')}</p>
          </div>
          ${hasInter ? `<a class="btn primary sm" href="#molecular?sub=boxplot&study=${encodeURIComponent(c.uid)}">${bi('Analyze Expression & Survival →', '在线分析表达与生存 →')}</a>` : ''}
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr>
              <th>${bi('Matrix File', '矩阵文件')}</th>
              <th>${bi('Platform', '平台')}</th>
              <th class="num-cell">${bi('Features', '特征数')}</th>
              <th class="num-cell">${bi('Columns', '样本列')}</th>
              <th class="num-cell">${bi('Matched IDs', '匹配样本')}</th>
              <th class="num-cell">${bi('Missing %', '缺失率')}</th>
              <th>SHA-256</th>
            </tr></thead>
            <tbody>
              ${c.matrices.map(mx => `<tr>
                <td class="acc-cell">${esc(mx.file)}</td>
                <td>${esc(mx.platform)}</td>
                <td class="num-cell">${fmtN(mx.features)}</td>
                <td class="num-cell">${fmtN(mx.columns)}</td>
                <td class="num-cell">${fmtN(mx.matched_gsms)}</td>
                <td class="num-cell">${esc(mx.missing_pct)}</td>
                <td class="acc-cell" title="${esc(mx.sha256)}">${esc(mx.sha256.slice(0, 14))}…</td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </section>` : ''}

      ${edges.length ? `
      <section class="section-block panel">
        <h2 style="margin-bottom:0.65rem">${bi(`Cross-Repository Overlap & Study Relations (${edges.length})`, `跨资源患者重叠与关联边（${edges.length} 条）`)}</h2>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr>
              <th>${bi('Partner Cohort', '关联队列')}</th>
              <th>${bi('Relation Type', '关系类型')}</th>
              <th>${bi('Evidence', '核验依据')}</th>
              <th>${bi('Notes', '说明')}</th>
            </tr></thead>
            <tbody>
              ${edges.map(e => {
                const partner = e.a === c.uid ? e.b : e.a;
                return `<tr>
                  <td class="acc-cell"><a href="#cohort/${encodeURIComponent(partner)}">${esc(partner)}</a></td>
                  <td><span class="pill warn">${esc(relLabel(e.type))}</span></td>
                  <td>${esc(e.evidence_source || e.shared_pmids.join(', ') || '—')}</td>
                  <td>${esc(e.notes || '—')}</td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </section>` : ''}

      <section class="section-block panel" id="scf-panel">
        <div class="panel-head">
          <div>
            <h2>${bi('Verbatim Sample-Level Clinical Metadata', '样本级原始临床元数据浏览')}</h2>
            <p class="panel-sub">${
              c.has_scf
                ? bi(`${fmtN(c.scf_n)} sample/patient rows across ${c.scf_fields.length} verbatim deposited clinical fields (zero harmonization distortion).`, `共 ${fmtN(c.scf_n)} 条样本/患者记录、${c.scf_fields.length} 个原始字段（逐字保留，零改写）。`)
                : bi('Sample-level verbatim metadata is not publicly deposited for this cohort (controlled-access DAC or study-level summary only).', '本队列无公开发布的样本级元数据（受控访问或仅研究级汇总）。')
            }</p>
          </div>
          ${c.has_scf ? `<button type="button" class="btn sm" id="scf-dl-tsv">${T().exportTsv}</button>` : ''}
        </div>
        <div id="scf-body">${c.has_scf ? `<p class="lead-note">${T().loading}</p>` : ''}</div>
      </section>
    `;

    if (!c.has_scf) return;
    try {
      const sdata = await loadCohortSamples(c.slug);
      const body = document.getElementById('scf-body');
      if (!body) return;
      const nCtrlFlagged = sdata.samples.filter(s => s.ctrl).length;
      let scfQ = '', scfField = '', hideCtrl = false, scfPage = 1;

      body.innerHTML = `
        <div class="control-bar" style="margin-bottom:0.75rem">
          <div class="ctrl-item wide">
            <label class="filter-label" for="scf-q">${bi('Search sample ID or attribute value', '搜索样本 ID 或临床字段值')}</label>
            <input id="scf-q" type="search" placeholder="${bi('Filter verbatim values…', '筛选原始值…')}">
          </div>
          <div class="ctrl-item">
            <label class="filter-label" for="scf-field">${bi('Inspect specific field', '查看单个字段')}</label>
            <select id="scf-field">
              <option value="">${bi(`All ${sdata.fields.length} fields`, `全部 ${sdata.fields.length} 个字段`)}</option>
              ${sdata.fields.map(fn => `<option value="${esc(fn)}">${esc(fn)}</option>`).join('')}
            </select>
          </div>
          ${nCtrlFlagged > 0 ? `
          <div class="ctrl-item compact">
            <label class="check-row" style="margin:0;padding-top:0.3rem">
              <input type="checkbox" id="scf-hidectrl">
              <span>${bi(`Hide ${nCtrlFlagged} flagged controls`, `隐藏 ${nCtrlFlagged} 条对照样本`)}</span>
            </label>
          </div>` : ''}
        </div>
        <div id="scf-meta" style="font-size:0.83rem;color:var(--muted);margin-bottom:0.5rem"></div>
        <div class="table-wrap tall"><table class="data-table" id="scf-tbl"></table></div>
        <div class="pager" id="scf-pager"></div>
      `;

      function renderScfTable() {
        const ql = scfQ.trim().toLowerCase();
        const filtered = sdata.samples.filter(s => {
          if (hideCtrl && s.ctrl) return false;
          if (scfField && !(scfField in s.a)) return false;
          if (ql) {
            const hay = (s.id + ' ' + Object.entries(s.a).map(([k, v]) => `${k} ${v}`).join(' ')).toLowerCase();
            if (!hay.includes(ql)) return false;
          }
          return true;
        });
        const per = 25;
        const pages = Math.max(1, Math.ceil(filtered.length / per));
        if (scfPage > pages) scfPage = 1;
        const sl = filtered.slice((scfPage - 1) * per, scfPage * per);

        document.getElementById('scf-meta').textContent = bi(
          `Showing ${sl.length} of ${fmtN(filtered.length)} matching records`,
          `当前显示 ${sl.length} / ${fmtN(filtered.length)} 条匹配记录`
        );

        const tbl = document.getElementById('scf-tbl');
        if (scfField) {
          tbl.innerHTML = `<thead><tr><th>${bi('Sample / Patient ID', '样本 / 患者 ID')}</th><th>${bi('Type', '分类')}</th><th>${esc(scfField)}</th></tr></thead>
            <tbody>${sl.map(s => `<tr>
              <td class="acc-cell">${esc(s.id)}</td>
              <td>${s.ctrl ? `<span class="pill warn">${bi('Control', '对照')}</span>` : `<span class="pill open">${bi('Clinical', '临床')}</span>`}</td>
              <td>${esc(s.a[scfField] ?? '—')}</td>
            </tr>`).join('')}</tbody>`;
        } else {
          tbl.innerHTML = `<thead><tr><th>${bi('Sample / Patient ID', '样本 / 患者 ID')}</th><th>${bi('Type', '分类')}</th><th>${bi('Verbatim Deposited Attributes', '原始临床属性（逐字保留）')}</th></tr></thead>
            <tbody>${sl.map(s => `<tr>
              <td class="acc-cell">${esc(s.id)}</td>
              <td>${s.ctrl ? `<span class="pill warn">${bi('Control', '对照')}</span>` : `<span class="pill open">${bi('Clinical', '临床')}</span>`}</td>
              <td style="font-size:0.81rem;line-height:1.5">${Object.entries(s.a).map(([k, v]) => `<span style="color:var(--muted);font-weight:600">${esc(k)}:</span> ${esc(v)}`).join(' · ')}</td>
            </tr>`).join('')}</tbody>`;
        }

        const pg = document.getElementById('scf-pager');
        pg.innerHTML = pages > 1 ? `
          <button type="button" class="btn sm" id="scf-prev" ${scfPage <= 1 ? 'disabled' : ''}>${T().prev}</button>
          <span>${scfPage} / ${pages}</span>
          <button type="button" class="btn sm" id="scf-next" ${scfPage >= pages ? 'disabled' : ''}>${T().next}</button>
        ` : '';
        if (pages > 1) {
          document.getElementById('scf-prev').onclick = () => { scfPage--; renderScfTable(); };
          document.getElementById('scf-next').onclick = () => { scfPage++; renderScfTable(); };
        }
      }

      document.getElementById('scf-q').addEventListener('input', e => { scfQ = e.target.value; scfPage = 1; renderScfTable(); });
      document.getElementById('scf-field').addEventListener('change', e => { scfField = e.target.value; scfPage = 1; renderScfTable(); });
      const hc = document.getElementById('scf-hidectrl');
      if (hc) hc.addEventListener('change', e => { hideCtrl = e.target.checked; scfPage = 1; renderScfTable(); });
      document.getElementById('scf-dl-tsv').onclick = () => {
        const hdr = ['sample_or_patient_id', 'flagged_control', ...sdata.fields];
        const rows = sdata.samples.map(s => [s.id, s.ctrl ? 'true' : 'false', ...sdata.fields.map(fn => s.a[fn] ?? '')]);
        downloadBlob(toTsv(hdr, rows), `${c.slug}_verbatim_clinical_metadata.tsv`);
      };
      renderScfTable();
    } catch (err) {
      const body = document.getElementById('scf-body');
      if (body) body.innerHTML = `<div class="alert-banner danger">${esc(err.message)}</div>`;
    }
  }

  // =========================================================================
  // VIEW 3: GENE & SURVIVAL ANALYSIS (10 VERIFIED COHORTS × 50 GENES)
  // =========================================================================
  async function renderMolecular(app, params) {
    if (params) {
      if (params.get('sub')) state.molState.sub = params.get('sub');
      if (params.get('study')) {
        const st = params.get('study');
        state.molState.study = st;
        state.molState.hmStudy = st;
        if (['GEO:GSE14814', 'GEO:GSE42127', 'GEO:GSE68465', 'GEO:GSE135222', 'GEO:GSE161537'].includes(st)) {
          state.molState.survStudy = st;
        }
      }
      if (params.get('gene')) {
        state.molState.gene = params.get('gene');
        state.molState.survGene = params.get('gene');
        state.molState.scanGene = params.get('gene');
      }
    }

    app.innerHTML = `<section class="page-head"><div><h1>${bi('Gene Expression & Survival Explorer', '基因表达与生存分析')}</h1><p>${T().loading}</p></div></section>`;
    const mol = await loadMolecular();
    const studyMap = new Map(mol.studies.map(s => [s.uid, s]));
    const survStudies = mol.studies.filter(s => s.survivals && s.survivals.length > 0);
    const ms = state.molState;

    const tabs = [
      ['boxplot', bi('Expression Boxplot', '表达箱线图')],
      ['survival', bi('Survival (KM & Cox)', '生存分析（KM / Cox）')],
      ['heatmap', bi('Multi-Gene Heatmap & Volcano', '多基因热图与火山图')],
      ['scan', bi('Cross-Cohort Gene Scan', '跨队列基因关联扫描')]
    ];

    app.innerHTML = `
      <section class="page-head">
        <div>
          <h1>${bi('Gene Expression & Survival Explorer', '基因表达与临床生存分析')}</h1>
          <p>${bi(
            'Interactive analysis across 10 SHA-256 verified lung cancer transcriptomic cohorts (1,252 profiles; 50 curated immunotherapy, driver, lineage & proliferation genes; 5 survival-evaluable cohorts). Every p-value and survival curve is computed live in your browser from deposited matrices.',
            '基于 10 个 SHA-256 校验的肺癌转录组队列（1,252 份样本、50 个肺癌免疫/靶向/谱系/增殖核心基因、5 个生存可评队列），全部检验 p 值与生存曲线均由浏览器实时从原始矩阵计算。'
          )}</p>
        </div>
      </section>

      <div class="subtabs" role="tablist">
        ${tabs.map(([k, lbl]) => `<button type="button" class="subtab-btn ${ms.sub === k ? 'active' : ''}" data-sub="${k}">${esc(lbl)}</button>`).join('')}
      </div>
      <div id="mol-stage"></div>
    `;

    app.querySelectorAll('.subtab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        ms.sub = btn.dataset.sub;
        renderMolecular(app, null);
      });
    });

    const stage = document.getElementById('mol-stage');
    if (ms.sub === 'boxplot') renderMolBoxplot(stage, mol, studyMap);
    else if (ms.sub === 'survival') renderMolSurvival(stage, mol, studyMap, survStudies);
    else if (ms.sub === 'heatmap') renderMolHeatmapVolcano(stage, mol, studyMap);
    else renderMolCrossCohort(stage, mol);
  }

  function geneOptionsHtml(panel, availableSet, selected) {
    const byCat = new Map();
    for (const item of panel) {
      if (availableSet && !availableSet.has(item.gene)) continue;
      if (!byCat.has(item.category)) byCat.set(item.category, []);
      byCat.get(item.category).push(item.gene);
    }
    return [...byCat.entries()].map(([cat, gs]) =>
      `<optgroup label="${esc(cat)}">${gs.map(g => `<option value="${esc(g)}" ${g === selected ? 'selected' : ''}>${esc(g)}</option>`).join('')}</optgroup>`
    ).join('');
  }

  function renderMolBoxplot(stage, mol, studyMap) {
    const ms = state.molState;
    const study = studyMap.get(ms.study) || mol.studies[0];
    ms.study = study.uid;
    const geneSet = new Set(study.genes);
    if (!geneSet.has(ms.gene)) ms.gene = study.genes[0];
    if (!study.groups.some(g => g.key === ms.group)) ms.group = study.groups[0].key;
    const grpDef = study.groups.find(g => g.key === ms.group);
    const showCtrlToggle = study.n_controls > 0 && ms.group !== 'tissue';

    stage.innerHTML = `
      <div class="control-bar">
        <div class="ctrl-item wide">
          <label class="filter-label" for="mb-study">${bi('Verified Transcriptomic Cohort', '核验转录组队列')}</label>
          <select id="mb-study">
            ${mol.studies.map(s => `<option value="${esc(s.uid)}" ${s.uid === study.uid ? 'selected' : ''}>${esc(s.acc)} (n=${s.n_samples}${s.n_controls ? `, ${s.n_controls} normals` : ''}) — ${esc(s.platform)}</option>`).join('')}
          </select>
        </div>
        <div class="ctrl-item">
          <label class="filter-label" for="mb-gene">${bi(`Gene (${study.genes.length}/50 mapped)`, `基因（已映射 ${study.genes.length}/50）`)}</label>
          <select id="mb-gene">${geneOptionsHtml(mol.panel, geneSet, ms.gene)}</select>
        </div>
        <div class="ctrl-item">
          <label class="filter-label" for="mb-grp">${bi('Clinical Stratification', '临床分组变量')}</label>
          <select id="mb-grp">
            ${study.groups.map(g => `<option value="${esc(g.key)}" ${g.key === ms.group ? 'selected' : ''}>${esc(bi(g.en, g.zh))}</option>`).join('')}
          </select>
        </div>
        ${showCtrlToggle ? `
        <div class="ctrl-item compact">
          <label class="check-row" style="margin:0;padding-top:0.35rem">
            <input type="checkbox" id="mb-exctrl" ${ms.excludeCtrl ? 'checked' : ''}>
            <span>${bi(`Exclude ${study.n_controls} normals`, `剔除 ${study.n_controls} 例正常肺`)}</span>
          </label>
        </div>` : ''}
      </div>

      <div class="stat-summary-bar" id="mb-stats"></div>
      <div class="panel">
        <div class="panel-head">
          <div>
            <h3>${esc(ms.gene)} ${bi('in', '于')} <a href="#cohort/${encodeURIComponent(study.uid)}">${esc(study.acc)}</a></h3>
            <p class="panel-sub">${esc(study.scale)} · ${bi('Feature/Probe:', '探针/特征：')} <span class="acc-code">${esc(study.features[ms.gene] || ms.gene)}</span></p>
          </div>
          <div class="btn-row">
            <button type="button" class="btn sm" id="mb-dl-svg">${T().exportSvg}</button>
            <button type="button" class="btn sm" id="mb-dl-tsv">${T().exportTsv}</button>
          </div>
        </div>
        <div class="chart-box" id="mb-chart"></div>
        <div class="table-wrap" style="margin-top:0.9rem"><table class="data-table" id="mb-tbl"></table></div>
      </div>
    `;

    const exprArr = study.expr[ms.gene] || [];
    const buckets = new Map();
    const exportRows = [];
    study.samples.forEach((sm, idx) => {
      if (showCtrlToggle && ms.excludeCtrl && sm.ctrl) return;
      const v = exprArr[idx];
      if (v === null || v === undefined || !Number.isFinite(v)) return;
      const lbl = sm.g[ms.group] || 'Unknown';
      if (lbl === 'Unknown' && study.samples.some(x => x.g[ms.group] && x.g[ms.group] !== 'Unknown')) {
        // Keep Unknown only if >=3 samples
      }
      if (!buckets.has(lbl)) buckets.set(lbl, { label: lbl, values: [], items: [] });
      buckets.get(lbl).values.push(v);
      buckets.get(lbl).items.push({ gsm: sm.gsm, v });
      exportRows.push([study.acc, sm.gsm, sm.ctrl ? 'true' : 'false', ms.gene, v, lbl]);
    });

    // Drop tiny Unknown bucket (<2) if other real groups exist
    let groups = [...buckets.values()].sort((a, b) => b.values.length - a.values.length);
    if (groups.length > 2) {
      const filteredG = groups.filter(g => !(g.label === 'Unknown' && g.values.length < 2));
      if (filteredG.length >= 2) groups = filteredG;
    }

    const kw = S.kruskalWallis(groups.map(g => g.values));
    const testName = groups.length === 2 ? bi('Wilcoxon rank-sum', 'Wilcoxon 秩和检验') : bi('Kruskal–Wallis', 'Kruskal–Wallis 检验');
    const pText = groups.length >= 2 ? `${testName} ${fmtPEq(kw.p)}` : bi('Single group (descriptive)', '单组分布（描述性）');

    document.getElementById('mb-stats').innerHTML = `
      <span><strong>${bi('Cohort:', '队列：')}</strong> ${esc(study.acc)}</span>
      <span><strong>${bi('Evaluated Samples:', '有效样本：')}</strong> ${exportRows.length}</span>
      <span><strong>${bi('Groups:', '分组数：')}</strong> ${groups.length}</span>
      <span><strong>${bi('Test:', '统计检验：')}</strong> ${esc(pText)}</span>
    `;

    const svg = C.boxplot({
      groups,
      yLabel: `${ms.gene} (${study.scale.includes('log2(CPM') ? 'log2(CPM+1)' : 'Expression'})`,
      title: `${ms.gene} by ${bi(grpDef.en, grpDef.zh)} (${study.acc})`,
      pText,
      width: 720, height: 345
    });
    document.getElementById('mb-chart').append(svg);

    document.getElementById('mb-tbl').innerHTML = `
      <thead><tr>
        <th>${bi('Clinical Stratum', '临床分组')}</th>
        <th class="num-cell">n</th>
        <th class="num-cell">${bi('Median', '中位数')}</th>
        <th class="num-cell">IQR (Q1–Q3)</th>
        <th class="num-cell">${bi('Mean ± SD', '均值 ± 标准差')}</th>
      </tr></thead>
      <tbody>${groups.map(g => {
        const med = S.median(g.values), q1 = S.quantile(g.values, 0.25), q3 = S.quantile(g.values, 0.75);
        const mn = S.mean(g.values), sd = S.sd(g.values);
        return `<tr>
          <td><strong>${esc(g.label)}</strong></td>
          <td class="num-cell">${g.values.length}</td>
          <td class="num-cell">${med.toFixed(3)}</td>
          <td class="num-cell">${q1.toFixed(3)} – ${q3.toFixed(3)}</td>
          <td class="num-cell">${mn.toFixed(3)} ± ${Number.isFinite(sd) ? sd.toFixed(3) : '—'}</td>
        </tr>`;
      }).join('')}</tbody>
    `;

    document.getElementById('mb-study').onchange = e => { ms.study = e.target.value; ms.group = ''; renderMolBoxplot(stage, mol, studyMap); };
    document.getElementById('mb-gene').onchange = e => { ms.gene = e.target.value; renderMolBoxplot(stage, mol, studyMap); };
    document.getElementById('mb-grp').onchange = e => { ms.group = e.target.value; renderMolBoxplot(stage, mol, studyMap); };
    const ex = document.getElementById('mb-exctrl');
    if (ex) ex.onchange = e => { ms.excludeCtrl = e.target.checked; renderMolBoxplot(stage, mol, studyMap); };
    document.getElementById('mb-dl-svg').onclick = () => C.downloadSvg(svg, `ltra_boxplot_${study.acc}_${ms.gene}.svg`);
    document.getElementById('mb-dl-tsv').onclick = () => downloadBlob(
      toTsv(['cohort', 'sample_id', 'is_control', 'gene', 'expression', 'group'], exportRows),
      `ltra_${study.acc}_${ms.gene}_boxplot.tsv`
    );
  }

  function renderMolSurvival(stage, mol, studyMap, survStudies) {
    const ms = state.molState;
    const study = studyMap.get(ms.survStudy) || survStudies[0];
    ms.survStudy = study.uid;
    if (!study.survivals.some(s => s.key === ms.survEndpoint)) ms.survEndpoint = study.survivals[0].key;
    const ep = study.survivals.find(s => s.key === ms.survEndpoint);
    const geneSet = new Set(study.genes);
    if (!geneSet.has(ms.survGene)) ms.survGene = study.genes[0];
    const clinGrps = study.groups.filter(g => g.key !== 'tissue');
    if (!clinGrps.some(g => g.key === ms.survClinGroup)) ms.survClinGroup = clinGrps[0]?.key || study.groups[0].key;

    const is14814Dss = study.uid === 'GEO:GSE14814' && ms.survEndpoint === 'dss';
    const is68465Gene = study.uid === 'GEO:GSE68465' && ms.survMode === 'gene';

    stage.innerHTML = `
      <div class="control-bar">
        <div class="ctrl-item wide">
          <label class="filter-label" for="ms-study">${bi('Survival Cohort (5 verified)', '生存分析队列（5 个核验队列）')}</label>
          <select id="ms-study">
            ${survStudies.map(s => `<option value="${esc(s.uid)}" ${s.uid === study.uid ? 'selected' : ''}>${esc(s.acc)} (n=${s.n_samples}) — ${esc(s.survivals.map(x => x.key.toUpperCase()).join('/'))}</option>`).join('')}
          </select>
        </div>
        <div class="ctrl-item">
          <label class="filter-label" for="ms-ep">${bi('Endpoint', '生存终点')}</label>
          <select id="ms-ep">
            ${study.survivals.map(x => `<option value="${esc(x.key)}" ${x.key === ms.survEndpoint ? 'selected' : ''}>${esc(bi(x.en, x.zh))}</option>`).join('')}
          </select>
        </div>
        <div class="ctrl-item">
          <label class="filter-label" for="ms-mode">${bi('Stratify By', '分层方式')}</label>
          <select id="ms-mode">
            <option value="gene" ${ms.survMode === 'gene' ? 'selected' : ''}>${bi('Gene Expression Cutpoint', '基因表达量切点')}</option>
            <option value="clinical" ${ms.survMode === 'clinical' ? 'selected' : ''}>${bi('Clinical Metadata Variable', '临床元数据分组')}</option>
          </select>
        </div>
        ${ms.survMode === 'gene' ? `
        <div class="ctrl-item">
          <label class="filter-label" for="ms-gene">${bi('Gene', '基因')}</label>
          <select id="ms-gene">${geneOptionsHtml(mol.panel, geneSet, ms.survGene)}</select>
        </div>
        <div class="ctrl-item">
          <label class="filter-label" for="ms-cut">${bi('Cutpoint', '切点方式')}</label>
          <select id="ms-cut">
            <option value="median" ${ms.survCut === 'median' ? 'selected' : ''}>${bi('Median (High vs Low)', '中位数（高 vs 低）')}</option>
            <option value="mean" ${ms.survCut === 'mean' ? 'selected' : ''}>${bi('Mean (High vs Low)', '均值（高 vs 低）')}</option>
            <option value="quartile" ${ms.survCut === 'quartile' ? 'selected' : ''}>${bi('Upper vs Lower Quartile', '上四分位 vs 下四分位')}</option>
          </select>
        </div>` : `
        <div class="ctrl-item">
          <label class="filter-label" for="ms-cgrp">${bi('Clinical Variable', '临床分组变量')}</label>
          <select id="ms-cgrp">
            ${clinGrps.map(g => `<option value="${esc(g.key)}" ${g.key === ms.survClinGroup ? 'selected' : ''}>${esc(bi(g.en, g.zh))}</option>`).join('')}
          </select>
        </div>`}
      </div>

      ${is14814Dss ? `
      <div class="alert-banner info" style="justify-content:space-between;align-items:center;flex-wrap:wrap">
        <div>
          <strong>${bi('Live Provenance Demo — GEO Split-Key Batch Effect (GSE14814 DSS):', '交互式质量复现 — GEO 同义生存键分裂效应（GSE14814 DSS）：')}</strong>
          ${bi('Compare full merged survival keys (n=133) against majority-key-only parsing (n=90, dropping 43 LUAD cases). Switch "Stratify By" to Clinical Variable → Treatment Arm to observe the ACT vs OBS HR shift (0.744 → 0.540).', '对比完整合并生存键（n=133）与仅取多数键（n=90，静默丢失 43 例肺腺癌）；将“分层方式”切为“临床元数据分组 → 治疗组别”可实时观察辅助化疗 HR 从 0.744 偏移至 0.540。')}
        </div>
        <label class="check-row" style="margin:0;font-weight:650">
          <input type="checkbox" id="ms-14814-maj" ${ms.gse14814MajOnly ? 'checked' : ''}>
          <span>${bi('Simulate majority-key-only (n = 90)', '模拟仅取多数键（n = 90）')}</span>
        </label>
      </div>` : ''}

      ${is68465Gene ? `
      <div class="alert-banner info" style="justify-content:space-between;align-items:center;flex-wrap:wrap">
        <div>
          <strong>${bi('Live Provenance Demo — Control Mixing in Cutpoint (GSE68465 OS):', '交互式质量复现 — 参比对照混入对表达切点的影响（GSE68465 OS）：')}</strong>
          ${bi('Compare clean tumor-only median cutpoint (n=443 tumors → 442 with OS) vs computing the median with 19 Stratagene reference controls (labeled "Normal" in GEO) mixed in (n=462) before survival analysis (e.g., EPCAM HR 1.199 → 1.232).', '对比纯肿瘤中位数切点（443 例肿瘤 → 442 例具 OS）与混入 19 例 Stratagene 参比对照（GEO 标注为 Normal）后计算切点（如 EPCAM 总生存 HR 1.199 → 1.232）。')}
        </div>
        <label class="check-row" style="margin:0;font-weight:650">
          <input type="checkbox" id="ms-68465-mix" ${ms.gse68465MixNormals ? 'checked' : ''}>
          <span>${bi('Mix 19 Stratagene controls into cutpoint', '将 19 例参比对照混入切点计算')}</span>
        </label>
      </div>` : ''}

      <div class="stat-summary-bar" id="ms-stats"></div>
      <div class="panel">
        <div class="panel-head">
          <div>
            <h3 id="ms-title"></h3>
            <p class="panel-sub">${esc(study.title)}</p>
          </div>
          <div class="btn-row">
            <button type="button" class="btn sm" id="ms-dl-svg">${T().exportSvg}</button>
            <button type="button" class="btn sm" id="ms-dl-tsv">${T().exportTsv}</button>
          </div>
        </div>
        <div class="chart-box" id="ms-chart"></div>
        <div class="table-wrap" style="margin-top:0.9rem"><table class="data-table" id="ms-tbl"></table></div>
      </div>
    `;

    // Build evaluable survival records
    const exprArr = study.expr[ms.survGene] || [];
    const validRows = [];
    study.samples.forEach((sm, idx) => {
      if (sm.ctrl) return; // normal controls have no cancer survival outcome
      if (is14814Dss && ms.gse14814MajOnly && !sm.maj_key) return;
      const sv = sm.s?.[ms.survEndpoint];
      if (!sv || sv[0] === null || sv[1] === null || !Number.isFinite(sv[0])) return;
      validRows.push({ gsm: sm.gsm, t: sv[0], e: sv[1], v: exprArr[idx], g: sm.g });
    });

    let curves = [];
    let coxRes = null;
    let exportRows = [];
    let plotTitle = '';
    let cutNote = '';

    if (ms.survMode === 'gene') {
      const geneRows = validRows.filter(r => typeof r.v === 'number' && Number.isFinite(r.v));
      // Pool for cutpoint calculation: all non-control tumors (n=443 on GSE68465), or mixed tumor+normal (n=462)
      const cutPool = (is68465Gene && ms.gse68465MixNormals)
        ? study.samples.map((_, idx) => exprArr[idx]).filter(v => typeof v === 'number' && Number.isFinite(v))
        : study.samples.map((sm, idx) => (!sm.ctrl && !(is14814Dss && ms.gse14814MajOnly && !sm.maj_key)) ? exprArr[idx] : null).filter(v => typeof v === 'number' && Number.isFinite(v));

      let hiItems = [], loItems = [];
      let hiLbl = '', loLbl = '';
      if (ms.survCut === 'quartile') {
        const q25 = S.quantile(cutPool, 0.25), q75 = S.quantile(cutPool, 0.75);
        hiItems = geneRows.filter(r => r.v >= q75);
        loItems = geneRows.filter(r => r.v <= q25);
        hiLbl = `${ms.survGene} Q4 (≥${q75.toFixed(2)})`;
        loLbl = `${ms.survGene} Q1 (≤${q25.toFixed(2)})`;
        cutNote = `Q1 ≤ ${q25.toFixed(3)}, Q4 ≥ ${q75.toFixed(3)}`;
      } else {
        const cut = ms.survCut === 'mean' ? S.mean(cutPool) : S.median(cutPool);
        hiItems = geneRows.filter(r => r.v >= cut);
        loItems = geneRows.filter(r => r.v < cut);
        hiLbl = `${ms.survGene} High (≥${cut.toFixed(2)})`;
        loLbl = `${ms.survGene} Low (<${cut.toFixed(2)})`;
        cutNote = `${ms.survCut === 'mean' ? 'Mean' : 'Median'} = ${cut.toFixed(3)}${is68465Gene && ms.gse68465MixNormals ? ' (mixed w/ 19 normals)' : ''}`;
      }
      curves = [
        { label: hiLbl, items: hiItems, km: S.kaplanMeier(hiItems) },
        { label: loLbl, items: loItems, km: S.kaplanMeier(loItems) }
      ];
      coxRes = S.coxUnivariate([
        ...hiItems.map(r => ({ t: r.t, e: r.e, x: 1 })),
        ...loItems.map(r => ({ t: r.t, e: r.e, x: 0 }))
      ]);
      plotTitle = `${study.acc} · ${ms.survGene} — ${bi(ep.en, ep.zh)}`;
      exportRows = [
        ...hiItems.map(r => [study.acc, r.gsm, ep.key, r.t, r.e, ms.survGene, r.v, hiLbl]),
        ...loItems.map(r => [study.acc, r.gsm, ep.key, r.t, r.e, ms.survGene, r.v, loLbl])
      ];
    } else {
      const grpDef = clinGrps.find(g => g.key === ms.survClinGroup) || clinGrps[0];
      const byG = new Map();
      for (const r of validRows) {
        const lbl = r.g[grpDef.key] || 'Unknown';
        if (lbl === 'Unknown') continue;
        if (!byG.has(lbl)) byG.set(lbl, []);
        byG.get(lbl).push(r);
      }
      const entries = [...byG.entries()].filter(([, arr]) => arr.length >= 2).sort((a, b) => a[0].localeCompare(b[0]));
      curves = entries.map(([lbl, items]) => ({ label: lbl, items, km: S.kaplanMeier(items) }));
      if (curves.length === 2) {
        // Put ACT / treatment arm as x=1 vs OBS / No ACT as reference x=0 when recognizable
        const isFirstRef = /^(obs|no|normal|cold)/i.test(curves[0].label);
        const refIdx = isFirstRef ? 0 : 1;
        const expIdx = isFirstRef ? 1 : 0;
        coxRes = S.coxUnivariate([
          ...curves[expIdx].items.map(r => ({ t: r.t, e: r.e, x: 1 })),
          ...curves[refIdx].items.map(r => ({ t: r.t, e: r.e, x: 0 }))
        ]);
        cutNote = `${curves[expIdx].label} vs ${curves[refIdx].label} (ref)`;
      }
      plotTitle = `${study.acc} · ${bi(grpDef.en, grpDef.zh)} — ${bi(ep.en, ep.zh)}`;
      exportRows = curves.flatMap(c => c.items.map(r => [study.acc, r.gsm, ep.key, r.t, r.e, grpDef.key, '', c.label]));
    }

    const lr = S.logRankTest(curves);
    const totalN = curves.reduce((s, c) => s + c.km.n, 0);
    const totalEv = curves.reduce((s, c) => s + c.km.events, 0);

    document.getElementById('ms-title').textContent = plotTitle;
    document.getElementById('ms-stats').innerHTML = `
      <span><strong>${bi('Patients:', '患者数：')}</strong> ${totalN} (${totalEv} ${bi('events', '例事件')})</span>
      <span><strong>${bi('Log-rank p:', 'Log-rank p 值：')}</strong> ${S.fmtP(lr.p)}</span>
      ${coxRes ? `<span><strong>Cox HR:</strong> ${coxRes.hr.toFixed(3)} (95% CI ${coxRes.lo.toFixed(3)}–${coxRes.hi.toFixed(3)}, ${fmtPEq(coxRes.p)})</span>` : ''}
      ${cutNote ? `<span><strong>${bi('Comparison:', '切点/对照：')}</strong> ${esc(cutNote)}</span>` : ''}
    `;

    const svg = C.kaplanMeier({
      curves, logRank: lr, cox: coxRes,
      xLabel: `${ep.key.toUpperCase()} (${ep.unit})`,
      title: plotTitle, width: 730
    });
    document.getElementById('ms-chart').append(svg);

    document.getElementById('ms-tbl').innerHTML = `
      <thead><tr>
        <th>${bi('Group', '分层组别')}</th>
        <th class="num-cell">n</th>
        <th class="num-cell">${bi('Events', '事件数')}</th>
        <th class="num-cell">${bi(`Median ${ep.key.toUpperCase()} (${ep.unit})`, `中位生存（${ep.unit}）`)}</th>
      </tr></thead>
      <tbody>${curves.map(c => `<tr>
        <td><strong>${esc(c.label)}</strong></td>
        <td class="num-cell">${c.km.n}</td>
        <td class="num-cell">${c.km.events}</td>
        <td class="num-cell">${c.km.median != null ? c.km.median.toFixed(2) : bi('Not reached', '未达到')}</td>
      </tr>`).join('')}</tbody>
    `;

    // Listeners
    document.getElementById('ms-study').onchange = e => { ms.survStudy = e.target.value; ms.survEndpoint = ''; ms.survClinGroup = ''; renderMolSurvival(stage, mol, studyMap, survStudies); };
    document.getElementById('ms-ep').onchange = e => { ms.survEndpoint = e.target.value; renderMolSurvival(stage, mol, studyMap, survStudies); };
    document.getElementById('ms-mode').onchange = e => { ms.survMode = e.target.value; renderMolSurvival(stage, mol, studyMap, survStudies); };
    const mg = document.getElementById('ms-gene'); if (mg) mg.onchange = e => { ms.survGene = e.target.value; renderMolSurvival(stage, mol, studyMap, survStudies); };
    const mc = document.getElementById('ms-cut'); if (mc) mc.onchange = e => { ms.survCut = e.target.value; renderMolSurvival(stage, mol, studyMap, survStudies); };
    const mcg = document.getElementById('ms-cgrp'); if (mcg) mcg.onchange = e => { ms.survClinGroup = e.target.value; renderMolSurvival(stage, mol, studyMap, survStudies); };
    const m14 = document.getElementById('ms-14814-maj'); if (m14) m14.onchange = e => { ms.gse14814MajOnly = e.target.checked; renderMolSurvival(stage, mol, studyMap, survStudies); };
    const m68 = document.getElementById('ms-68465-mix'); if (m68) m68.onchange = e => { ms.gse68465MixNormals = e.target.checked; renderMolSurvival(stage, mol, studyMap, survStudies); };
    document.getElementById('ms-dl-svg').onclick = () => C.downloadSvg(svg, `ltra_km_${study.acc}_${ep.key}.svg`);
    document.getElementById('ms-dl-tsv').onclick = () => downloadBlob(
      toTsv(['cohort', 'sample_id', 'endpoint', 'time', 'event', 'variable', 'expression', 'stratum'], exportRows),
      `ltra_survival_${study.acc}_${ep.key}.tsv`
    );
  }

  function renderMolHeatmapVolcano(stage, mol, studyMap) {
    const ms = state.molState;
    const study = studyMap.get(ms.hmStudy) || mol.studies[0];
    ms.hmStudy = study.uid;
    if (!study.groups.some(g => g.key === ms.hmGroup)) ms.hmGroup = study.groups[0].key;
    const grpDef = study.groups.find(g => g.key === ms.hmGroup);

    // Distinct levels with >=2 samples
    const lvlCounts = new Map();
    study.samples.forEach(s => {
      if (ms.hmExcludeCtrl && ms.hmGroup !== 'tissue' && s.ctrl) return;
      const v = s.g[ms.hmGroup] || 'Unknown';
      lvlCounts.set(v, (lvlCounts.get(v) || 0) + 1);
    });
    const levels = [...lvlCounts.entries()].filter(([k, n]) => n >= 2 && k !== 'Unknown').sort((a, b) => b[1] - a[1]).map(x => x[0]);
    if (!levels.includes(ms.hmGrpA)) ms.hmGrpA = levels[0] || '';
    if (!levels.includes(ms.hmGrpB) || ms.hmGrpB === ms.hmGrpA) ms.hmGrpB = levels[1] || levels[0] || '';

    const cats = [...new Set(mol.panel.map(p => p.category))];

    stage.innerHTML = `
      <div class="control-bar">
        <div class="ctrl-item wide">
          <label class="filter-label" for="hm-study">${bi('Cohort', '核验队列')}</label>
          <select id="hm-study">
            ${mol.studies.map(s => `<option value="${esc(s.uid)}" ${s.uid === study.uid ? 'selected' : ''}>${esc(s.acc)} (n=${s.n_samples}) — ${esc(s.platform)}</option>`).join('')}
          </select>
        </div>
        <div class="ctrl-item">
          <label class="filter-label" for="hm-grp">${bi('Clinical Grouping', '临床分组变量')}</label>
          <select id="hm-grp">
            ${study.groups.map(g => `<option value="${esc(g.key)}" ${g.key === ms.hmGroup ? 'selected' : ''}>${esc(bi(g.en, g.zh))}</option>`).join('')}
          </select>
        </div>
        <div class="ctrl-item">
          <label class="filter-label" for="hm-a">${bi('Volcano Group A (+)', '差异对比组 A（正值）')}</label>
          <select id="hm-a">${levels.map(l => `<option value="${esc(l)}" ${l === ms.hmGrpA ? 'selected' : ''}>${esc(l)} (${lvlCounts.get(l)})</option>`).join('')}</select>
        </div>
        <div class="ctrl-item">
          <label class="filter-label" for="hm-b">${bi('Volcano Group B (−)', '差异对比组 B（对照）')}</label>
          <select id="hm-b">${levels.map(l => `<option value="${esc(l)}" ${l === ms.hmGrpB ? 'selected' : ''}>${esc(l)} (${lvlCounts.get(l)})</option>`).join('')}</select>
        </div>
        <div class="ctrl-item">
          <label class="filter-label" for="hm-cat">${bi('Pathway Filter', '基因通路筛选')}</label>
          <select id="hm-cat">
            <option value="">${bi(`All mapped genes (${study.genes.length})`, `全部已映射基因（${study.genes.length}）`)}</option>
            ${cats.map(cat => `<option value="${esc(cat)}" ${cat === ms.hmCat ? 'selected' : ''}>${esc(cat)}</option>`).join('')}
          </select>
        </div>
      </div>

      <div class="grid-2 section-block">
        <div class="panel">
          <div class="panel-head">
            <div>
              <h3>${bi('Row Z-Score Expression Heatmap', '多基因行标准化热图（Z-Score）')}</h3>
              <p class="panel-sub">${bi('Samples ordered by clinical annotation track; hover cells for sample z-scores.', '样本按顶部临床分组条排序；悬停查看单样本 Z-Score。')}</p>
            </div>
            <button type="button" class="btn sm" id="hm-dl-svg">${T().exportSvg}</button>
          </div>
          <div class="chart-box" id="hm-chart"></div>
        </div>

        <div class="panel">
          <div class="panel-head">
            <div>
              <h3>${bi('Differential Expression Volcano Plot', '组间差异表达火山图')}</h3>
              <p class="panel-sub">${bi('Welch t-test + Benjamini–Hochberg FDR across panel genes. Click any gene dot to open its Boxplot.', '基于 Welch t 检验与 BH-FDR 校正；点击任意基因圆点跳转其箱线图。')}</p>
            </div>
            <button type="button" class="btn sm" id="vol-dl-svg">${T().exportSvg}</button>
          </div>
          <div class="chart-box" id="vol-chart"></div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <div>
            <h3>${bi(`Ranked Panel Differential Expression: ${ms.hmGrpA} vs ${ms.hmGrpB}`, `基因差异表达排序表：${ms.hmGrpA} vs ${ms.hmGrpB}`)}</h3>
          </div>
          <button type="button" class="btn sm" id="de-dl-tsv">${T().exportTsv}</button>
        </div>
        <div class="table-wrap tall"><table class="data-table" id="de-tbl"></table></div>
      </div>
    `;

    // Order samples by clinical group
    const catMap = new Map(mol.panel.map(p => [p.gene, p.category]));
    const activeGenes = study.genes.filter(g => !ms.hmCat || catMap.get(g) === ms.hmCat);
    const sampleIdxs = study.samples
      .map((s, idx) => ({ s, idx, grp: s.g[ms.hmGroup] || 'Unknown' }))
      .filter(o => !(ms.hmExcludeCtrl && ms.hmGroup !== 'tissue' && o.s.ctrl))
      .sort((a, b) => a.grp.localeCompare(b.grp) || a.s.gsm.localeCompare(b.s.gsm));

    const zMatrix = activeGenes.map(g => {
      const vals = sampleIdxs.map(o => study.expr[g][o.idx]);
      const fin = S.finite(vals);
      const m = S.mean(fin), sd = S.sd(fin);
      return vals.map(v => (Number.isFinite(v) && Number.isFinite(sd) && sd > 0) ? (v - m) / sd : NaN);
    });

    const hmSvg = C.expressionHeatmap({
      genes: activeGenes,
      samples: sampleIdxs.map(o => o.s),
      zMatrix,
      groupValues: sampleIdxs.map(o => o.grp),
      width: 620
    });
    document.getElementById('hm-chart').append(hmSvg);

    // Volcano & DE across all mapped genes
    const rawDE = [];
    if (ms.hmGrpA && ms.hmGrpB && ms.hmGrpA !== ms.hmGrpB) {
      const idxA = sampleIdxs.filter(o => o.grp === ms.hmGrpA).map(o => o.idx);
      const idxB = sampleIdxs.filter(o => o.grp === ms.hmGrpB).map(o => o.idx);
      for (const g of study.genes) {
        const va = idxA.map(i => study.expr[g][i]).filter(Number.isFinite);
        const vb = idxB.map(i => study.expr[g][i]).filter(Number.isFinite);
        const wt = S.welchTTest(va, vb);
        rawDE.push({ gene: g, cat: catMap.get(g) || '', meanA: S.mean(va), meanB: S.mean(vb), diff: wt.diff, t: wt.t, p: wt.p });
      }
      const qs = S.benjaminiHochberg(rawDE.map(r => r.p));
      rawDE.forEach((r, i) => { r.q = qs[i]; });
      rawDE.sort((a, b) => (a.p || 1) - (b.p || 1));
    }

    const volBox = document.getElementById('vol-chart');
    let volSvg = null;
    if (rawDE.length) {
      volSvg = C.volcano({
        points: rawDE,
        title: `${study.acc}: ${ms.hmGrpA} vs ${ms.hmGrpB}`,
        xLabel: `Mean diff (${ms.hmGrpA} − ${ms.hmGrpB})`,
        width: 580, height: 350,
        onClick: pt => {
          ms.sub = 'boxplot'; ms.study = study.uid; ms.gene = pt.gene; ms.group = ms.hmGroup;
          renderMolecular(document.getElementById('app'), null);
        }
      });
      volBox.append(volSvg);
    } else {
      volBox.innerHTML = `<div class="empty-state"><p>${bi('Select two distinct clinical groups (n ≥ 2 each) to run differential expression.', '请选择两个不同临床分组（各 ≥2 例）运行差异表达检验。')}</p></div>`;
    }

    document.getElementById('de-tbl').innerHTML = `
      <thead><tr>
        <th>${bi('Gene', '基因')}</th>
        <th>${bi('Pathway Category', '功能通路')}</th>
        <th class="num-cell">${esc(ms.hmGrpA || 'A')} ${bi('Mean', '均值')}</th>
        <th class="num-cell">${esc(ms.hmGrpB || 'B')} ${bi('Mean', '均值')}</th>
        <th class="num-cell">${bi('Mean Diff', '均值差')}</th>
        <th class="num-cell">Welch p</th>
        <th class="num-cell">BH-FDR q</th>
      </tr></thead>
      <tbody>${rawDE.map(r => `<tr>
        <td class="acc-cell"><a href="#molecular?sub=boxplot&study=${encodeURIComponent(study.uid)}&gene=${encodeURIComponent(r.gene)}">${esc(r.gene)}</a></td>
        <td>${esc(r.cat)}</td>
        <td class="num-cell">${Number.isFinite(r.meanA) ? r.meanA.toFixed(3) : '—'}</td>
        <td class="num-cell">${Number.isFinite(r.meanB) ? r.meanB.toFixed(3) : '—'}</td>
        <td class="num-cell" style="font-weight:700;color:${r.diff > 0 ? 'var(--crimson)' : 'var(--fir)'}">${Number.isFinite(r.diff) ? (r.diff > 0 ? '+' : '') + r.diff.toFixed(3) : '—'}</td>
        <td class="num-cell">${S.fmtP(r.p)}</td>
        <td class="num-cell">${r.q < 0.05 ? `<strong style="color:var(--crimson)">${S.fmtP(r.q)}</strong>` : S.fmtP(r.q)}</td>
      </tr>`).join('')}</tbody>
    `;

    document.getElementById('hm-study').onchange = e => { ms.hmStudy = e.target.value; ms.hmGroup = ''; ms.hmGrpA = ''; ms.hmGrpB = ''; renderMolHeatmapVolcano(stage, mol, studyMap); };
    document.getElementById('hm-grp').onchange = e => { ms.hmGroup = e.target.value; ms.hmGrpA = ''; ms.hmGrpB = ''; renderMolHeatmapVolcano(stage, mol, studyMap); };
    document.getElementById('hm-a').onchange = e => { ms.hmGrpA = e.target.value; renderMolHeatmapVolcano(stage, mol, studyMap); };
    document.getElementById('hm-b').onchange = e => { ms.hmGrpB = e.target.value; renderMolHeatmapVolcano(stage, mol, studyMap); };
    document.getElementById('hm-cat').onchange = e => { ms.hmCat = e.target.value; renderMolHeatmapVolcano(stage, mol, studyMap); };
    document.getElementById('hm-dl-svg').onclick = () => C.downloadSvg(hmSvg, `ltra_heatmap_${study.acc}.svg`);
    document.getElementById('vol-dl-svg').onclick = () => { if (volSvg) C.downloadSvg(volSvg, `ltra_volcano_${study.acc}.svg`); };
    document.getElementById('de-dl-tsv').onclick = () => downloadBlob(
      toTsv(['gene', 'category', 'mean_A', 'mean_B', 'diff', 'welch_p', 'bh_fdr_q'], rawDE.map(r => [r.gene, r.cat, r.meanA, r.meanB, r.diff, r.p, r.q])),
      `ltra_de_${study.acc}.tsv`
    );
  }

  function renderMolCrossCohort(stage, mol) {
    const ms = state.molState;
    const allGenes = new Set(mol.panel.map(p => p.gene));
    if (!allGenes.has(ms.scanGene)) ms.scanGene = 'TOP2A';

    stage.innerHTML = `
      <div class="control-bar">
        <div class="ctrl-item">
          <label class="filter-label" for="sc-gene">${bi('Target Gene (50-gene panel)', '目标基因（50 基因面板）')}</label>
          <select id="sc-gene">${geneOptionsHtml(mol.panel, allGenes, ms.scanGene)}</select>
        </div>
        <div class="ctrl-item wide">
          <label class="filter-label" for="sc-mode">${bi('Cross-Cohort Clinical Contrast', '跨队列临床关联模式')}</label>
          <select id="sc-mode">
            <option value="tumor_normal" ${ms.scanMode === 'tumor_normal' ? 'selected' : ''}>${bi('Tumor vs Normal / Isolated Controls (GSE229705, GSE6044, GSE68465)', '肿瘤 vs 正常肺 / 隔离参比对照（GSE229705 / GSE6044 / GSE68465）')}</option>
            <option value="survival" ${ms.scanMode === 'survival' ? 'selected' : ''}>${bi('Survival Risk — log2 Cox HR (High vs Low median across 5 cohorts)', '生存风险 — log2 Cox HR（高表达 vs 低表达，横跨 5 个生存队列）')}</option>
            <option value="therapy" ${ms.scanMode === 'therapy' ? 'selected' : ''}>${bi('Therapy Response / Disease Progression (6 cohorts)', '治疗疗效 / 疾病进展对比（横跨 6 个治疗队列）')}</option>
          </select>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <div>
            <h3 id="sc-title"></h3>
            <p class="panel-sub">${bi('Bubble radius scales with cohort sample size; click any cohort bubble to open its detailed plot.', '气泡大小对应队列样本量；点击任意气泡直接进入该队列分析视图。')}</p>
          </div>
          <div class="btn-row">
            <button type="button" class="btn sm" id="sc-dl-svg">${T().exportSvg}</button>
            <button type="button" class="btn sm" id="sc-dl-tsv">${T().exportTsv}</button>
          </div>
        </div>
        <div class="chart-box" id="sc-chart"></div>
        <div class="table-wrap" style="margin-top:0.9rem"><table class="data-table" id="sc-tbl"></table></div>
      </div>
    `;

    const g = ms.scanGene;
    const items = [];
    let xLabel = 'Effect Size';
    let title = '';

    if (ms.scanMode === 'tumor_normal') {
      xLabel = bi('Mean difference (Tumor − Control / Normal)', '表达均值差（肿瘤 − 正常/参比对照）');
      title = `${g} — ${bi('Tumor vs Normal / Control across 3 Cohorts', '跨 3 队列肿瘤 vs 正常/参比对照差异')}`;
      for (const s of mol.studies) {
        if (!s.expr[g] || s.n_controls <= 0) continue;
        const tum = [], norm = [];
        s.samples.forEach((sm, i) => {
          const v = s.expr[g][i];
          if (!Number.isFinite(v)) return;
          if (sm.ctrl) norm.push(v); else tum.push(v);
        });
        const wt = S.welchTTest(tum, norm);
        const ctrlLbl = s.acc === 'GSE68465'
          ? `Stratagene Ref. Control (${norm.length}, labeled 'Normal' in GEO)`
          : `Normal Lung (${norm.length})`;
        if (Number.isFinite(wt.p)) {
          items.push({
            uid: s.uid, acc: s.acc, n: tum.length + norm.length, contrast: `Tumor (${tum.length}) vs ${ctrlLbl}`,
            effect: wt.diff, p: wt.p, effectLabel: `Mean diff = ${wt.diff >= 0 ? '+' : ''}${wt.diff.toFixed(3)}`,
            jump: () => { ms.sub = 'boxplot'; ms.study = s.uid; ms.gene = g; ms.group = 'tissue'; renderMolecular(document.getElementById('app'), null); }
          });
        }
      }
    } else if (ms.scanMode === 'survival') {
      xLabel = bi('log2(Cox HR) — High vs Low Median (>0 = higher risk)', 'log2(Cox HR) — 高表达 vs 低表达（>0 提示高风险）');
      title = `${g} — ${bi('Survival Association across 5 Verified Cohorts', '跨 5 队列生存风险关联')}`;
      for (const s of mol.studies) {
        if (!s.expr[g] || !s.survivals.length) continue;
        const ep = s.survivals[0];
        const rows = [];
        s.samples.forEach((sm, i) => {
          if (sm.ctrl) return;
          const v = s.expr[g][i];
          const sv = sm.s?.[ep.key];
          if (Number.isFinite(v) && sv && Number.isFinite(sv[0]) && (sv[1] === 0 || sv[1] === 1)) {
            rows.push({ t: sv[0], e: sv[1], v });
          }
        });
        const med = S.median(rows.map(r => r.v));
        const cox = S.coxUnivariate(rows.map(r => ({ t: r.t, e: r.e, x: r.v >= med ? 1 : 0 })));
        if (cox && Number.isFinite(cox.hr) && cox.hr > 0) {
          items.push({
            uid: s.uid, acc: `${s.acc} (${ep.key.toUpperCase()})`, n: cox.n,
            contrast: `${ep.key.toUpperCase()} (${cox.events} events)`,
            effect: Math.log2(cox.hr), p: cox.p,
            effectLabel: `Cox HR = ${cox.hr.toFixed(2)} (95% CI ${cox.lo.toFixed(2)}–${cox.hi.toFixed(2)})`,
            jump: () => { ms.sub = 'survival'; ms.survStudy = s.uid; ms.survEndpoint = ep.key; ms.survMode = 'gene'; ms.survGene = g; renderMolecular(document.getElementById('app'), null); }
          });
        }
      }
    } else {
      xLabel = bi('Mean expression difference (Group A − Group B)', '组间表达均值差（组 A − 组 B）');
      title = `${g} — ${bi('Therapy Response & Progression Contrast', '跨队列治疗疗效与进展关联')}`;
      const specs = [
        ['GEO:GSE161537', 'recist', v => /^(PR|CR|SD)/i.test(v), v => /^PD/i.test(v), 'DC (CR/PR/SD) vs PD'],
        ['GEO:GSE135222', 'pfs_evt', v => v.startsWith('Non-prog'), v => v.startsWith('Progressed'), 'Non-progressed vs Progressed'],
        ['GEO:GSE111414', 'resp', v => v.startsWith('Responder'), v => v.startsWith('Non-responder'), 'Responder vs Non-responder'],
        ['GEO:GSE229705', 'prog', v => /^yes|1|progress/i.test(v), v => /^no|0|non/i.test(v), 'Progression vs Non-progression'],
        ['GEO:GSE6044', 'plat', v => /^yes/i.test(v), v => /^no/i.test(v), 'Platinum Prog. Yes vs No'],
        ['GEO:GSE7880', 'plat', v => /^yes/i.test(v), v => /^no/i.test(v), 'Platinum Prog. Yes vs No']
      ];
      for (const [uid, gkey, fnA, fnB, lbl] of specs) {
        const s = mol.studies.find(x => x.uid === uid);
        if (!s || !s.expr[g]) continue;
        const va = [], vb = [];
        s.samples.forEach((sm, i) => {
          if (sm.ctrl) return;
          const v = s.expr[g][i];
          const gv = sm.g[gkey] || '';
          if (!Number.isFinite(v)) return;
          if (fnA(gv)) va.push(v);
          else if (fnB(gv)) vb.push(v);
        });
        const wt = S.welchTTest(va, vb);
        if (Number.isFinite(wt.p)) {
          items.push({
            uid: s.uid, acc: s.acc, n: va.length + vb.length, contrast: `${lbl} (${va.length} vs ${vb.length})`,
            effect: wt.diff, p: wt.p, effectLabel: `Mean diff = ${wt.diff >= 0 ? '+' : ''}${wt.diff.toFixed(3)}`,
            jump: () => { ms.sub = 'boxplot'; ms.study = s.uid; ms.gene = g; ms.group = gkey; renderMolecular(document.getElementById('app'), null); }
          });
        }
      }
    }

    document.getElementById('sc-title').textContent = title;
    const svg = C.crossCohortDot({
      items, title, xLabel, width: 720, height: 340,
      onClick: it => it.jump && it.jump()
    });
    document.getElementById('sc-chart').append(svg);

    document.getElementById('sc-tbl').innerHTML = `
      <thead><tr>
        <th>${bi('Cohort', '队列')}</th>
        <th>${bi('Clinical Contrast', '临床对比')}</th>
        <th class="num-cell">n</th>
        <th>${bi('Effect Estimate', '效应量估计')}</th>
        <th class="num-cell">p-value</th>
      </tr></thead>
      <tbody>${items.map(it => `<tr>
        <td class="acc-cell"><a href="#cohort/${encodeURIComponent(it.uid)}">${esc(it.acc)}</a></td>
        <td>${esc(it.contrast)}</td>
        <td class="num-cell">${it.n}</td>
        <td>${esc(it.effectLabel)}</td>
        <td class="num-cell">${it.p < 0.05 ? `<strong style="color:var(--fir)">${S.fmtP(it.p)}</strong>` : S.fmtP(it.p)}</td>
      </tr>`).join('') || `<tr><td colspan="5" style="text-align:center;color:var(--muted)">${bi('Gene not mapped in evaluable cohorts for this contrast.', '该基因在当前对比的可评队列中未映射。')}</td></tr>`}</tbody>
    `;

    document.getElementById('sc-gene').onchange = e => { ms.scanGene = e.target.value; renderMolCrossCohort(stage, mol); };
    document.getElementById('sc-mode').onchange = e => { ms.scanMode = e.target.value; renderMolCrossCohort(stage, mol); };
    document.getElementById('sc-dl-svg').onclick = () => C.downloadSvg(svg, `ltra_cross_cohort_${g}_${ms.scanMode}.svg`);
    document.getElementById('sc-dl-tsv').onclick = () => downloadBlob(
      toTsv(['cohort', 'contrast', 'n', 'effect', 'effect_summary', 'p_value'], items.map(it => [it.acc, it.contrast, it.n, it.effect, it.effectLabel, it.p])),
      `ltra_cross_cohort_${g}_${ms.scanMode}.tsv`
    );
  }

  // =========================================================================
  // VIEW 4: OVERLAP, HYGIENE, METADATA ASSOCIATION & BENCHMARKS
  // =========================================================================
  function renderOverlap(app, params) {
    const ov = state.ovState;
    if (params && params.get('sub')) ov.sub = params.get('sub');
    if (ov.mskSelected.size === 0) {
      for (const st of state.core.msk_overlap.studies) ov.mskSelected.add(st.id);
    }

    const tabs = [
      ['msk', bi('MSK Overlap & 112 Relations', 'MSK 患者重叠与 112 条关系边')],
      ['controls', bi('Control & Non-Lung Isolation', '非临床对照与泛癌隔离')],
      ['assoc', bi('Metadata Association Tool', '临床元数据关联分析')],
      ['benchmarks', bi('Five Benchmarks & Scripts', '五项基准与复现脚本')]
    ];

    app.innerHTML = `
      <section class="page-head">
        <div>
          <h1>${bi('Overlap, Specimen Hygiene & Metadata Tools', '患者重叠、样本洁净度与元数据工具')}</h1>
          <p>${bi(
            'Audit institutional patient overlap across MSK cBioPortal cohorts, inspect all 112 cross-repository relation edges, isolate non-clinical controls, test metadata-metadata associations, and copy reproducible filtering recipes.',
            '核查 MSK 跨研究患者重复膨胀、检索 112 条跨仓储关联边、排查 53 队列非临床对照与泛癌样本、执行临床元数据关联检验并复制 Python/R 复现脚本。'
          )}</p>
        </div>
      </section>
      <div class="subtabs">
        ${tabs.map(([k, lbl]) => `<button type="button" class="subtab-btn ${ov.sub === k ? 'active' : ''}" data-sub="${k}">${esc(lbl)}</button>`).join('')}
      </div>
      <div id="ov-stage"></div>
    `;

    app.querySelectorAll('.subtab-btn').forEach(btn => {
      btn.addEventListener('click', () => { ov.sub = btn.dataset.sub; renderOverlap(app, null); });
    });

    const stage = document.getElementById('ov-stage');
    if (ov.sub === 'msk') renderOvMsk(stage);
    else if (ov.sub === 'controls') renderOvControls(stage);
    else if (ov.sub === 'assoc') renderOvAssoc(stage);
    else renderOvBenchmarks(stage);
  }

  function renderOvMsk(stage) {
    const ov = state.ovState;
    const msk = state.core.msk_overlap;
    const studies = msk.studies;
    const pairLookup = new Map();
    for (const p of msk.pairs) {
      pairLookup.set(`${p.a}|${p.b}`, p);
      pairLookup.set(`${p.b}|${p.a}`, { a: p.b, b: p.a, n_a: p.n_b, n_b: p.n_a, shared: p.shared, pct_smaller: p.pct_smaller });
    }

    // Build 12x12 matrix
    const mat = studies.map((sa, i) => studies.map((sb, j) => {
      if (i === j) return { val: sa.n_lung_patients, diag: true };
      const p = pairLookup.get(`${sa.id}|${sb.id}`);
      return { val: p ? p.shared : 0, pct: p ? p.pct_smaller : 0, sa, sb };
    }));

    // Compute selected pool statistics
    const selList = studies.filter(s => ov.mskSelected.has(s.id));
    const selIds = new Set(selList.map(s => s.id));
    const naiveSum = selList.reduce((acc, s) => acc + s.n_lung_patients, 0);
    let overlappingPairs = 0, maxPair = null, pairwiseSum = 0;
    for (const p of msk.pairs) {
      if (selIds.has(p.a) && selIds.has(p.b) && p.shared > 0) {
        overlappingPairs++;
        pairwiseSum += p.shared;
        if (!maxPair || p.shared > maxPair.shared) maxPair = p;
      }
    }

    // Check if selection matches one of the 4 exact locked clusters
    const sameSet = (setA, arrB) => arrB && setA.size === arrB.length && arrB.every(x => setA.has(x));
    const matchedPreset = MSK_PRESETS.find(pr => sameSet(selIds, pr.ids));
    // For any arbitrary subset, the largest-overlap pair provides a guaranteed deterministic upper bound on unique patients:
    // unique <= naiveSum - sum of greedy disjoint pairs (or max single pair when >=2 studies)
    // Better: compute exact maximum spanning forest of pairwise overlaps (guaranteed valid lower bound on total duplicates removed via cycle-free greedy matching? Wait: even safer, greedy star or exact single-pair / Bonferroni bound!)
    // Actually: for any subset S, adding studies one by one: unique(S) <= sum(n_i) - sum_{i=2..k} max_{j < i} shared(i, j)!
    // Proof: patient set union size |U A_i| = |A_1| + sum_{i>=2} |A_i \ (A_1 U ... U A_{i-1})| <= |A_1| + sum_{i>=2} (|A_i| - max_{j<i} |A_i ∩ A_j|)!
    // That's a 100% mathematically exact upper bound on unique patients (and therefore a guaranteed lower bound on inflation factor!) using ONLY exact pairwise counts!
    let greedyOverlapRemoved = 0;
    const ordered = [...selList].sort((a, b) => b.n_lung_patients - a.n_lung_patients);
    for (let i = 1; i < ordered.length; i++) {
      let bestShared = 0;
      for (let j = 0; j < i; j++) {
        const p = pairLookup.get(`${ordered[i].id}|${ordered[j].id}`);
        if (p && p.shared > bestShared) bestShared = p.shared;
      }
      greedyOverlapRemoved += bestShared;
    }
    const upperBoundUnique = Math.max(ordered[0]?.n_lung_patients || 0, naiveSum - greedyOverlapRemoved);
    const lowerBoundFold = upperBoundUnique > 0 ? naiveSum / upperBoundUnique : 1;

    stage.innerHTML = `
      <section class="section-block panel">
        <div class="panel-head">
          <div>
            <h2>${bi('12 × 12 MSK Institutional Patient Overlap Matrix', '12 × 12 MSK 跨研究患者重叠热图')}</h2>
            <p class="panel-sub">${bi('54 overlapping pairs (17 with ≥50% overlap of the smaller cohort). Hover or click any off-diagonal cell to inspect shared patients.', '共检出 54 对重叠研究（其中 17 对重合度 ≥50%）；悬停或点击非对角单元格查看精确共享患者数。')}</p>
          </div>
          <button type="button" class="btn sm" id="msk-dl-svg">${T().exportSvg}</button>
        </div>
        <div class="chart-box" id="msk-hm"></div>
        <div id="msk-cell-info" class="stat-summary-bar" style="margin-top:0.75rem;margin-bottom:0">
          ${ov.mskCell
            ? `<span><strong>${esc(ov.mskCell.sa.id)} × ${esc(ov.mskCell.sb.id)}:</strong> ${fmtN(ov.mskCell.val)} ${bi('shared lung patients', '例共享肺癌患者')} (${ov.mskCell.pct.toFixed(1)}% ${bi('of smaller cohort', '占较小队列')})</span>
               <span><a href="#cohort/${encodeURIComponent(ov.mskCell.sa.uid)}">${esc(ov.mskCell.sa.id)} →</a> · <a href="#cohort/${encodeURIComponent(ov.mskCell.sb.uid)}">${esc(ov.mskCell.sb.id)} →</a></span>`
            : `<span>${bi('Click any cell in the heatmap above to inspect its exact shared lung patient count and cohort pages.', '点击上方热图任意色块，查看对应两项研究的精确共享患者数与队列链接。')}</span>`
          }
        </div>
      </section>

      <section class="section-block panel">
        <h2 style="margin-bottom:0.35rem">${bi('Interactive MSK Pooling Deduplication Checker', 'MSK 联合建模患者去重估算器')}</h2>
        <p class="panel-sub" style="margin-bottom:0.8rem">${bi('Select a verified preset cluster or check any custom subset of the 12 ID-linked MSK studies to audit patient duplication before pooling.', '一键选择已锁定的基准组合或自由勾选任意 MSK 研究子集，在合并建模前核查患者重复膨胀。')}</p>

        <div class="btn-row" style="margin-bottom:0.85rem">
          ${MSK_PRESETS.map(pr => `<button type="button" class="btn sm msk-preset" data-pr="${pr.key}">${esc(bi(pr.en, pr.zh))}</button>`).join('')}
        </div>

        <div class="msk-check-grid">
          ${studies.map(s => `
            <label class="msk-check-item">
              <input type="checkbox" class="msk-cb" value="${esc(s.id)}" ${ov.mskSelected.has(s.id) ? 'checked' : ''}>
              <span><strong>${esc(s.id)}</strong> <span style="color:var(--muted)">(${fmtN(s.n_lung_patients)})</span></span>
            </label>
          `).join('')}
        </div>

        <div class="kpi-strip" style="margin-bottom:0.6rem">
          <div class="kpi-cell">
            <div class="kpi-val">${selList.length}</div>
            <div class="kpi-lbl">${bi('Selected Studies', '已选 MSK 研究')}</div>
          </div>
          <div class="kpi-cell">
            <div class="kpi-val">${fmtN(naiveSum)}</div>
            <div class="kpi-lbl">${bi('Naive Pooled Sum', '直接相加总人次')}</div>
          </div>
          <div class="kpi-cell">
            <div class="kpi-val ${overlappingPairs > 0 ? 'danger' : ''}">${
              matchedPreset && matchedPreset.exactUnique
                ? fmtN(matchedPreset.exactUnique)
                : (matchedPreset && matchedPreset.boundMaxUnique ? `≤ ${fmtN(matchedPreset.boundMaxUnique)}` : `≤ ${fmtN(upperBoundUnique)}`)
            }</div>
            <div class="kpi-lbl">${matchedPreset && matchedPreset.exactUnique ? bi('Exact Unique Patients', '精确去重患者数') : bi('Unique Patients (Pairwise Bound)', '唯一患者上界（两两推导）')}</div>
          </div>
          <div class="kpi-cell">
            <div class="kpi-val ${lowerBoundFold > 1.01 ? 'warn' : ''}">${
              matchedPreset ? matchedPreset.exactFold : `≥ ${lowerBoundFold.toFixed(2)}×`
            }</div>
            <div class="kpi-lbl">${bi('Inflation Factor', '重复膨胀倍数')}</div>
            <div class="kpi-sub">${bi(`${overlappingPairs} overlapping pairs`, `${overlappingPairs} 对研究存在重叠`)}</div>
          </div>
        </div>
        <p class="panel-sub" style="margin:0">${bi(
          'Exact patient counts are reported for verified clusters (All 12 MSK = 8,564; 11 excl. MSK-CHORD = 4,117). For custom subsets, the portal computes a mathematically guaranteed pairwise upper bound (≤ unique patients) without exposing individual patient IDs.',
          '已锁定的全量组合直接显示精确去重患者数（全部 12 项 = 8,564；剔除 MSK-CHORD 11 项 = 4,117）；自定义子集基于 54 对精确两两交集推导数学严格的唯一患者上界，不暴露个体患者 ID。'
        )}</p>
      </section>

      <div class="alert-banner">
        <div>
          <strong>${bi('Unlinked GEO Expression Re-Upload Detection (GSE6044 × GSE7880):', '无共享 ID 表达矩阵重传检出（GSE6044 × GSE7880）：')}</strong>
          ${bi('Across all 13/13 same-platform GEO matrix pairs, rank-standardized expression screening recovered BATTLE positive controls and flagged 30 unlinked GSE6044/GSE7880 duplicate patient pairs (rz = 0.913–0.966; 30/30 platinum-label concordance) despite zero shared GSM IDs or PubMed IDs.', '在全部 13/13 同平台 GEO 矩阵对筛查中，除复现 BATTLE 正向对照外，在零共享 GSM 编号与 PMID 条件下检出 30 对 GSE6044/GSE7880 跨研究重传患者（rz = 0.913–0.966，铂类疗效标签 30/30 一致）。')}
        </div>
      </div>

      <section class="panel">
        <div class="panel-head">
          <div>
            <h2>${bi('Cross-Repository Relation Registry (112 Typed Edges)', '跨资源关联边清单（共 112 条）')}</h2>
            <p class="panel-sub">${bi('Includes 63 verified shared-patient edges, multimodal crosswalk flags, cross-repo mirrors, and expression re-uploads.', '包含 63 条核实共享患者边、多模态映射待核实边、跨库镜像与表达重传警示。')}</p>
          </div>
          <button type="button" class="btn sm" id="rel-dl-tsv">${T().exportTsv}</button>
        </div>

        <div class="control-bar" style="margin-bottom:0.75rem">
          <div class="ctrl-item">
            <label class="filter-label" for="rel-type">${bi('Relation Type', '关系类型')}</label>
            <select id="rel-type">
              <option value="">${T().all} (112)</option>
              ${[...new Set(state.core.relations.map(r => r.type))].map(t => `<option value="${esc(t)}" ${ov.relType === t ? 'selected' : ''}>${esc(relLabel(t))}</option>`).join('')}
            </select>
          </div>
          <div class="ctrl-item wide">
            <label class="filter-label" for="rel-q">${bi('Search accession, PMID, or note', '搜索队列编号、PMID 或说明')}</label>
            <input id="rel-q" type="search" value="${esc(ov.relQ)}" placeholder="${bi('e.g. msk, GSE6044, 25765070', '如 msk、GSE6044、25765070')}">
          </div>
        </div>

        <div class="table-wrap tall"><table class="data-table" id="rel-tbl"></table></div>
        <div class="pager" id="rel-pager"></div>
      </section>
    `;

    const hmSvg = C.heatmapMatrix({
      rowLabels: studies.map(s => s.id),
      colLabels: studies.map(s => s.id),
      matrix: mat,
      width: 850, leftPad: 220, topPad: 132, cellH: 25, colorMode: 'amber',
      tipFn: (i, j, cell) => cell.diag
        ? `<strong>${esc(studies[i].id)}</strong>${bi('Total lung patients', '肺癌患者总数')}: ${fmtN(cell.val)}`
        : `<strong>${esc(studies[i].id)} × ${esc(studies[j].id)}</strong>${bi('Shared lung patients', '共享患者')}: ${fmtN(cell.val)} (${cell.pct.toFixed(1)}% ${bi('smaller', '占较小队列')})`,
      onClick: (i, j, cell) => {
        ov.mskCell = cell;
        renderOvMsk(stage);
      }
    });
    document.getElementById('msk-hm').append(hmSvg);
    document.getElementById('msk-dl-svg').onclick = () => C.downloadSvg(hmSvg, 'ltra_msk_12x12_overlap.svg');

    stage.querySelectorAll('.msk-cb').forEach(cb => {
      cb.onchange = () => {
        if (cb.checked) ov.mskSelected.add(cb.value); else ov.mskSelected.delete(cb.value);
        renderOvMsk(stage);
      };
    });
    stage.querySelectorAll('.msk-preset').forEach(btn => {
      btn.onclick = () => {
        const pr = MSK_PRESETS.find(x => x.key === btn.dataset.pr);
        if (pr && pr.ids) { ov.mskSelected = new Set(pr.ids); renderOvMsk(stage); }
      };
    });

    function renderRelTable() {
      const ql = ov.relQ.trim().toLowerCase();
      const rows = state.core.relations.filter(r => {
        if (ov.relType && r.type !== ov.relType) return false;
        if (ql && !`${r.a} ${r.b} ${r.evidence_source} ${r.notes} ${r.shared_pmids.join(' ')}`.toLowerCase().includes(ql)) return false;
        return true;
      });
      const per = 20, pages = Math.max(1, Math.ceil(rows.length / per));
      if (ov.relPage > pages) ov.relPage = 1;
      const sl = rows.slice((ov.relPage - 1) * per, ov.relPage * per);
      document.getElementById('rel-tbl').innerHTML = `
        <thead><tr>
          <th>${bi('Cohort A', '队列 A')}</th>
          <th>${bi('Cohort B', '队列 B')}</th>
          <th>${bi('Relation Type', '关系类型')}</th>
          <th>${bi('Evidence', '依据')}</th>
          <th>${bi('Notes', '说明')}</th>
        </tr></thead>
        <tbody>${sl.map(r => `<tr>
          <td class="acc-cell"><a href="#cohort/${encodeURIComponent(r.a)}">${esc(r.a)}</a></td>
          <td class="acc-cell"><a href="#cohort/${encodeURIComponent(r.b)}">${esc(r.b)}</a></td>
          <td><span class="pill warn">${esc(relLabel(r.type))}</span></td>
          <td>${esc(r.evidence_source || '—')}</td>
          <td style="font-size:0.81rem">${esc(r.notes || '—')}</td>
        </tr>`).join('')}</tbody>
      `;
      const pg = document.getElementById('rel-pager');
      pg.innerHTML = pages > 1 ? `
        <button type="button" class="btn sm" id="rel-prev" ${ov.relPage <= 1 ? 'disabled' : ''}>${T().prev}</button>
        <span>${ov.relPage} / ${pages} (${rows.length})</span>
        <button type="button" class="btn sm" id="rel-next" ${ov.relPage >= pages ? 'disabled' : ''}>${T().next}</button>
      ` : `<span>${rows.length} ${bi('edges', '条边')}</span>`;
      if (pages > 1) {
        document.getElementById('rel-prev').onclick = () => { ov.relPage--; renderRelTable(); };
        document.getElementById('rel-next').onclick = () => { ov.relPage++; renderRelTable(); };
      }
      document.getElementById('rel-dl-tsv').onclick = () => downloadBlob(
        toTsv(['id', 'cohort_a', 'cohort_b', 'relation_type', 'overlap_status', 'evidence_source', 'notes'], rows.map(r => [r.id, r.a, r.b, r.type, r.overlap_status, r.evidence_source, r.notes])),
        'ltra_overlap_relations_filtered.tsv'
      );
    }

    document.getElementById('rel-type').onchange = e => { ov.relType = e.target.value; ov.relPage = 1; renderRelTable(); };
    document.getElementById('rel-q').oninput = e => { ov.relQ = e.target.value; ov.relPage = 1; renderRelTable(); };
    renderRelTable();
  }

  function renderOvControls(stage) {
    const ov = state.ovState;
    const ctrls = state.core.controls;
    const pancan = state.core.pancan_exclusions;
    const catLabel = c => c.includes('NTC')
      ? bi('Technical GeoMx NTC blank wells', '技术空白对照（GeoMx NTC）')
      : bi('Normal / adjacent / non-lung / cell line', '正常肺 / 癌旁 / 非肺 / 细胞系');

    stage.innerHTML = `
      <section class="kpi-strip">
        <div class="kpi-cell"><div class="kpi-val warn">1,475</div><div class="kpi-lbl">${bi('Within-Cohort Isolated Controls', '队列内隔离非临床对照')}</div><div class="kpi-sub">${bi('1,458 biological + 17 technical NTC', '1,458 生物对照 + 17 技术空白')}</div></div>
        <div class="kpi-cell"><div class="kpi-val">53</div><div class="kpi-lbl">${bi('Affected Cohorts', '涉及队列数')}</div><div class="kpi-sub">${bi('Never merged into clinical tumor counts', '严格与肺癌肿瘤样本计数分离')}</div></div>
        <div class="kpi-cell"><div class="kpi-val">19,068</div><div class="kpi-lbl">${bi('Pan-Cancer Non-Lung Filtered', '泛癌非肺癌过滤样本')}</div><div class="kpi-sub">${bi('Across 4 pan-cancer cBioPortal studies', '横跨 4 项 cBioPortal 泛癌研究')}</div></div>
      </section>

      <section class="section-block panel">
        <h2 style="margin-bottom:0.65rem">${bi('Pan-Cancer Primary-Site Non-Lung Exclusions (4 Studies)', '泛癌研究原发部位非肺癌过滤明细（4 项）')}</h2>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr>
              <th>${bi('Study', '研究')}</th>
              <th class="num-cell">${bi('Retained Lung Patients', '保留原发肺癌患者')}</th>
              <th class="num-cell">${bi('Filtered Non-Lung Records', '过滤非肺癌记录')}</th>
            </tr></thead>
            <tbody>${pancan.map(p => `<tr>
              <td><a href="#cohort/${encodeURIComponent(p.uid)}"><strong>${esc(p.name)}</strong></a> <span class="acc-code">(${esc(p.uid.split(':')[1])})</span></td>
              <td class="num-cell">${fmtN(p.lung)}</td>
              <td class="num-cell" style="color:var(--amber);font-weight:700">${fmtN(p.nonlung)}</td>
            </tr>`).join('')}</tbody>
          </table>
        </div>
      </section>

      <section class="panel">
        <div class="panel-head">
          <div>
            <h2>${bi('Within-Cohort Non-Clinical Control Isolation Log (53 Cohorts)', '队列内非临床对照隔离明细表（53 个队列）')}</h2>
            <p class="panel-sub">${bi('Every normal lung, adjacent tissue, cell-line, and GeoMx NTC blank record isolated prior to modeling.', '记录所有在建模前独立隔离的正常肺、癌旁组织、细胞系与 GeoMx NTC 空白孔样本。')}</p>
          </div>
          <a class="btn sm" href="downloads/ltra_control_isolation_53.tsv" download>${T().exportTsv}</a>
        </div>
        <div class="control-bar" style="margin-bottom:0.75rem">
          <div class="ctrl-item wide">
            <label class="filter-label" for="ctrl-q">${bi('Search accession or study title', '搜索队列编号或标题')}</label>
            <input id="ctrl-q" type="search" value="${esc(ov.ctrlQ)}" placeholder="${bi('e.g. GSE229705, GSE68465, GSE271689', '如 GSE229705、GSE68465、GSE271689')}">
          </div>
        </div>
        <div class="table-wrap tall"><table class="data-table" id="ctrl-tbl"></table></div>
      </section>
    `;

    function drawCtrl() {
      const ql = ov.ctrlQ.trim().toLowerCase();
      const rows = ctrls.filter(r => !ql || `${r.acc} ${r.title} ${r.category}`.toLowerCase().includes(ql))
        .sort((a, b) => (b.controls || 0) - (a.controls || 0));
      document.getElementById('ctrl-tbl').innerHTML = `
        <thead><tr>
          <th>${bi('Accession', '编号')}</th>
          <th>${bi('Study Title', '研究标题')}</th>
          <th>${bi('Tier', '层级')}</th>
          <th class="num-cell">${bi('Registered', '总注册')}</th>
          <th class="num-cell">${bi('Lung Tumor', '肺癌临床')}</th>
          <th class="num-cell">${bi('Isolated Controls', '隔离对照')}</th>
          <th>${bi('Control Category', '对照类型')}</th>
        </tr></thead>
        <tbody>${rows.map(r => `<tr>
          <td class="acc-cell"><a href="#cohort/${encodeURIComponent(r.uid)}">${esc(r.acc)}</a></td>
          <td class="title-cell">${esc(r.title)}</td>
          <td>${tierPill(r.tier)}</td>
          <td class="num-cell">${fmtN(r.registered)}</td>
          <td class="num-cell">${fmtN(r.clinical)}</td>
          <td class="num-cell" style="color:var(--amber);font-weight:700">${fmtN(r.controls)}</td>
          <td style="font-size:0.8rem">${esc(catLabel(r.category))}</td>
        </tr>`).join('')}</tbody>
      `;
    }
    document.getElementById('ctrl-q').oninput = e => { ov.ctrlQ = e.target.value; drawCtrl(); };
    drawCtrl();
  }

  async function renderOvAssoc(stage) {
    const ov = state.ovState;
    const catDims = [
      ['access', bi('Access Governance', '访问权限'), c => T().access[c.access] || c.access],
      ['era', bi('Publication Era (<2021 vs ≥2021)', '发表时期（<2021 vs ≥2021）'), c => !c.year ? bi('Undated', '无年份') : (c.year >= 2021 ? '≥ 2021' : '< 2021')],
      ['tier', bi('Completeness Tier', '完整度层级'), c => T().tier[c.tier] || c.tier],
      ['exposure', bi('Treatment Exposure', '治疗暴露层级'), c => T().exposure[c.exposure] || c.exposure],
      ['endpoint', bi('Endpoint Readiness', '临床终点就绪度'), c => c.readiness.endpoint === 'reported_with_definition' ? bi('Operational', '操作性定义') : (c.readiness.endpoint === 'reported_sample_field_semantics_incomplete' ? bi('Field incomplete', '字段待补全') : bi('Study-level/other', '研究级/其他'))],
      ['unit', bi('Observation Unit', '观察单位'), c => T().unit[c.unit] || c.unit],
      ['repo_grp', bi('Repository Group', '仓储分组'), c => ['GEO', 'GSA_CNCB', 'CBIOPORTAL', 'EGA', 'SRA_ENA_BIOPROJECT'].includes(c.repo) ? repoLabel(c.repo) : bi('Other 7 Repos', '其余 7 个仓储')]
    ];

    const scfCohorts = state.core.cohorts.filter(c => c.has_scf && c.scf_fields.length >= 2)
      .sort((a, b) => (INTERACTIVE_UIDS.has(b.uid) ? 1 : 0) - (INTERACTIVE_UIDS.has(a.uid) ? 1 : 0) || b.scf_n - a.scf_n);

    stage.innerHTML = `
      <div class="control-bar">
        <div class="ctrl-item">
          <label class="filter-label" for="as-mode">${bi('Association Scope', '关联分析范围')}</label>
          <select id="as-mode">
            <option value="catalog" ${ov.assocMode === 'catalog' ? 'selected' : ''}>${bi('Catalog-Wide (323 Cohorts Cross-Tabulation)', '全库 323 队列属性列联检验')}</option>
            <option value="within" ${ov.assocMode === 'within' ? 'selected' : ''}>${bi('Within-Cohort Verbatim Clinical Fields (212 Open Cohorts)', '单队列原始临床字段关联（212 开放队列）')}</option>
          </select>
        </div>
        ${ov.assocMode === 'catalog' ? `
        <div class="ctrl-item">
          <label class="filter-label" for="as-r">${bi('Row Dimension', '行维度')}</label>
          <select id="as-r">${catDims.map(([k, l]) => `<option value="${k}" ${ov.catRow === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
        </div>
        <div class="ctrl-item">
          <label class="filter-label" for="as-c">${bi('Column Dimension', '列维度')}</label>
          <select id="as-c">${catDims.map(([k, l]) => `<option value="${k}" ${ov.catCol === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
        </div>` : `
        <div class="ctrl-item wide">
          <label class="filter-label" for="as-uid">${bi('Open Cohort with Sample Clinical Metadata', '含样本级临床元数据的开放队列')}</label>
          <select id="as-uid">${scfCohorts.map(c => `<option value="${esc(c.uid)}" ${c.uid === ov.withinUid ? 'selected' : ''}>${esc(c.acc)} (n=${c.scf_n}, ${c.scf_fields.length} fields) — ${esc(c.title.slice(0, 56))}</option>`).join('')}</select>
        </div>`}
      </div>
      <div id="as-out"></div>
    `;

    document.getElementById('as-mode').onchange = e => { ov.assocMode = e.target.value; renderOvAssoc(stage); };

    const out = document.getElementById('as-out');
    if (ov.assocMode === 'catalog') {
      document.getElementById('as-r').onchange = e => { ov.catRow = e.target.value; renderOvAssoc(stage); };
      document.getElementById('as-c').onchange = e => { ov.catCol = e.target.value; renderOvAssoc(stage); };

      const dR = catDims.find(d => d[0] === ov.catRow) || catDims[0];
      const dC = catDims.find(d => d[0] === ov.catCol) || catDims[1];
      const rKeys = [...new Set(state.core.cohorts.map(dR[2]))];
      const cKeys = [...new Set(state.core.cohorts.map(dC[2]))];
      const mat = rKeys.map(rk => cKeys.map(ck => state.core.cohorts.filter(c => dR[2](c) === rk && dC[2](c) === ck).length));
      const chi = S.chiSquareContingency(mat);

      out.innerHTML = `
        <div class="stat-summary-bar">
          <span><strong>${bi('Dimensions:', '检验维度：')}</strong> ${esc(dR[1])} × ${esc(dC[1])}</span>
          <span><strong>N:</strong> ${chi.n ?? 323}</span>
          <span><strong>Pearson χ²:</strong> ${Number.isFinite(chi.stat) ? chi.stat.toFixed(2) : '—'} (df = ${chi.df})</span>
          <span><strong>p-value:</strong> ${S.fmtP(chi.p)}</span>
        </div>
        <div class="panel">
          <div class="panel-head">
            <h3>${esc(dR[1])} × ${esc(dC[1])}</h3>
            <button type="button" class="btn sm" id="as-dl-svg">${T().exportSvg}</button>
          </div>
          <div class="chart-box" id="as-chart"></div>
        </div>
      `;
      const svg = C.heatmapMatrix({
        rowLabels: rKeys, colLabels: cKeys, matrix: mat, width: 720, leftPad: 195, topPad: 58, cellH: 30
      });
      document.getElementById('as-chart').append(svg);
      document.getElementById('as-dl-svg').onclick = () => C.downloadSvg(svg, `ltra_assoc_${ov.catRow}_${ov.catCol}.svg`);
      return;
    }

    document.getElementById('as-uid').onchange = e => { ov.withinUid = e.target.value; ov.withinFieldA = ''; ov.withinFieldB = ''; renderOvAssoc(stage); };
    const cohort = state.cohortMap.get(ov.withinUid) || scfCohorts[0];
    out.innerHTML = `<p class="lead-note">${T().loading}</p>`;
    try {
      const sdata = await loadCohortSamples(cohort.slug);
      // Classify usable fields: categorical (2..12 distinct values) or numeric (>=5 finite numeric values)
      const catFields = [], numFields = [];
      for (const fn of sdata.fields) {
        const vals = sdata.samples.map(s => (s.a[fn] || '').trim()).filter(v => v && !/^(--|na|nan|null|unknown|not available)$/i.test(v));
        if (vals.length < 4) continue;
        const nums = vals.map(v => Number(v)).filter(Number.isFinite);
        const uniq = new Set(vals);
        if (nums.length >= vals.length * 0.8 && uniq.size >= 5) numFields.push(fn);
        else if (uniq.size >= 2 && uniq.size <= 12) catFields.push(fn);
      }
      const allUsable = [...catFields, ...numFields];
      if (allUsable.length < 2) {
        out.innerHTML = `<div class="empty-state"><p>${bi('This cohort does not have at least two multi-level clinical fields for association testing.', '该队列缺少至少两个多水平临床字段用于关联检验。')}</p></div>`;
        return;
      }
      if (!catFields.includes(ov.withinFieldA)) ov.withinFieldA = catFields[0] || allUsable[0];
      if (!allUsable.includes(ov.withinFieldB) || ov.withinFieldB === ov.withinFieldA) {
        ov.withinFieldB = allUsable.find(x => x !== ov.withinFieldA) || allUsable[0];
      }

      const fA = ov.withinFieldA, fB = ov.withinFieldB;
      const isBNum = numFields.includes(fB);

      out.innerHTML = `
        <div class="control-bar" style="margin-bottom:0.85rem">
          <div class="ctrl-item">
            <label class="filter-label" for="aw-a">${bi('Categorical Field A', '分类字段 A')}</label>
            <select id="aw-a">${(catFields.length ? catFields : allUsable).map(fn => `<option value="${esc(fn)}" ${fn === fA ? 'selected' : ''}>${esc(fn)}</option>`).join('')}</select>
          </div>
          <div class="ctrl-item">
            <label class="filter-label" for="aw-b">${bi('Field B (Categorical or Numeric)', '字段 B（分类或数值）')}</label>
            <select id="aw-b">${allUsable.map(fn => `<option value="${esc(fn)}" ${fn === fB ? 'selected' : ''}>${esc(fn)}${numFields.includes(fn) ? ' [Numeric]' : ''}</option>`).join('')}</select>
          </div>
        </div>
        <div class="stat-summary-bar" id="aw-stats"></div>
        <div class="panel">
          <div class="panel-head">
            <h3>${esc(cohort.acc)}: ${esc(fA)} × ${esc(fB)}</h3>
            <button type="button" class="btn sm" id="aw-dl-svg">${T().exportSvg}</button>
          </div>
          <div class="chart-box" id="aw-chart"></div>
        </div>
      `;

      document.getElementById('aw-a').onchange = e => { ov.withinFieldA = e.target.value; renderOvAssoc(stage); };
      document.getElementById('aw-b').onchange = e => { ov.withinFieldB = e.target.value; renderOvAssoc(stage); };

      let svg = null;
      if (isBNum) {
        const map = new Map();
        for (const s of sdata.samples) {
          const ga = (s.a[fA] || '').trim();
          const vb = Number((s.a[fB] || '').trim());
          if (!ga || /^(--|na|nan|null|unknown)$/i.test(ga) || !Number.isFinite(vb)) continue;
          if (!map.has(ga)) map.set(ga, { label: ga, values: [], items: [] });
          map.get(ga).values.push(vb);
          map.get(ga).items.push({ gsm: s.id, v: vb });
        }
        const groups = [...map.values()].sort((a, b) => b.values.length - a.values.length);
        const kw = S.kruskalWallis(groups.map(g => g.values));
        const pTxt = `${groups.length === 2 ? 'Wilcoxon' : 'Kruskal–Wallis'} ${fmtPEq(kw.p)}`;
        document.getElementById('aw-stats').innerHTML = `
          <span><strong>${bi('Mode:', '检验模式：')}</strong> ${bi('Numeric across clinical strata', '数值变量跨临床分组')}</span>
          <span><strong>n:</strong> ${groups.reduce((s, g) => s + g.values.length, 0)}</span>
          <span><strong>${esc(pTxt)}</strong></span>
        `;
        svg = C.boxplot({ groups, yLabel: fB, title: `${cohort.acc}: ${fB} by ${fA}`, pText: pTxt, width: 700, height: 330 });
      } else {
        const pairs = [];
        for (const s of sdata.samples) {
          const a = (s.a[fA] || '').trim(), b = (s.a[fB] || '').trim();
          if (!a || !b || /^(--|na|nan|null|unknown)$/i.test(a) || /^(--|na|nan|null|unknown)$/i.test(b)) continue;
          pairs.push([a, b]);
        }
        const rKeys = [...new Set(pairs.map(p => p[0]))].slice(0, 12);
        const cKeys = [...new Set(pairs.map(p => p[1]))].slice(0, 12);
        const mat = rKeys.map(rk => cKeys.map(ck => pairs.filter(p => p[0] === rk && p[1] === ck).length));
        const chi = S.chiSquareContingency(mat);
        document.getElementById('aw-stats').innerHTML = `
          <span><strong>${bi('Mode:', '检验模式：')}</strong> ${bi('Categorical contingency table', '分类变量列联表')}</span>
          <span><strong>n:</strong> ${chi.n ?? pairs.length}</span>
          <span><strong>Pearson χ²:</strong> ${Number.isFinite(chi.stat) ? chi.stat.toFixed(2) : '—'} (df = ${chi.df})</span>
          <span><strong>p-value:</strong> ${S.fmtP(chi.p)}</span>
        `;
        svg = C.heatmapMatrix({ rowLabels: rKeys, colLabels: cKeys, matrix: mat, width: 700, leftPad: 175, topPad: 72, cellH: 28 });
      }
      document.getElementById('aw-chart').append(svg);
      document.getElementById('aw-dl-svg').onclick = () => C.downloadSvg(svg, `ltra_within_${cohort.acc}.svg`);
    } catch (err) {
      out.innerHTML = `<div class="alert-banner danger">${esc(err.message)}</div>`;
    }
  }

  function renderOvBenchmarks(stage) {
    const pyCode = `import pandas as pd

# 1. Load public LTRA 323-cohort catalog & 112 overlap relations
uri = pd.read_csv("ltra_cohorts_323.tsv", sep="\\t")
rel = pd.read_csv("ltra_overlap_relations_112.tsv", sep="\\t")

# 2. Example: Open immunotherapy (ICI) index-therapy dual-field cohorts with operational endpoints
ici_mask = uri["treatment_classes"].str.contains("ICI_MONO|ICI_CHEMO_COMBO|NEOADJUVANT_ICI", na=False)
q_ici = uri[
    (uri["access_tier"] == "open_public")
    & ici_mask
    & (uri["sample_has_both_trt_and_out"] == "true")
    & (uri["treatment_field_class"] == "INDEX_THERAPY")
    & (uri["endpoint_status"] == "reported_with_definition")
]
print(f"Matched {len(q_ici)} cohorts; inspect internal overlap edges before pooling:")
print(rel[rel["resource_uid_a"].isin(q_ici["resource_uid"]) & rel["resource_uid_b"].isin(q_ici["resource_uid"])])`;

    const rCode = `library(readr); library(dplyr); library(stringr)

# 1. Load public LTRA catalog & non-clinical control isolation log
uri  <- read_tsv("ltra_cohorts_323.tsv", show_col_types = FALSE)
ctrl <- read_tsv("ltra_control_isolation_53.tsv", show_col_types = FALSE)

# 2. Example: Non-nested matrix-verified chemotherapy cohorts with control-hygiene check
chemo <- uri |>
  filter(evidence_funnel_level == "L4",
         str_detect(treatment_classes, "CHEMO|CRT"),
         is.na(nested_subset_ge90_of) | nested_subset_ge90_of == "") |>
  left_join(ctrl |> select(resource_uid, non_clinical_or_control_records), by = "resource_uid")
print(chemo |> select(resource_uid, verified_human_lung_clinical_records, non_clinical_or_control_records))`;

    stage.innerHTML = `
      <section class="section-block">
        ${state.core.benchmarks.map(b => {
          const qs = b.link_params ? '?' + new URLSearchParams(b.link_params).toString() : '';
          const href = b.link_view === 'cohorts' && b.link_params?.id
            ? `#cohort/${encodeURIComponent(b.link_params.id)}`
            : `#${b.link_view}${qs}`;
          return `
            <div class="bench-card">
              <div class="panel-head" style="margin-bottom:0.4rem">
                <div>
                  <h3>${esc(bi(b.en_title, b.zh_title))}</h3>
                  <p class="panel-sub">${esc(bi(b.scope_en, b.scope_zh))}</p>
                </div>
                <span class="pill ${b.type === 'deterministic' ? 'open' : 'dual'}">${b.type === 'deterministic' ? bi('Deterministic audit', '确定性核查') : bi('Null-calibrated', '零分布校准')}</span>
              </div>
              <p style="margin:0.45rem 0 0.65rem;font-size:0.9rem">${esc(bi(b.summary_en, b.summary_zh))}</p>
              <div class="bench-metrics">
                ${b.metrics.map(m => `<div class="bench-m"><div class="bm-k">${esc(bi(m.label_en, m.label_zh))}</div><div class="bm-v">${esc(m.val)}</div></div>`).join('')}
              </div>
              <a class="btn sm" href="${href}">${bi('Open interactive verification →', '打开交互式验证视图 →')}</a>
            </div>
          `;
        }).join('')}
      </section>

      <section class="grid-2">
        <div class="panel">
          <div class="panel-head">
            <h3>${bi('Reproducible Python Filtering Recipe', '可复现 Python 筛选与去重代码')}</h3>
            <button type="button" class="btn sm" id="cp-py">${bi('Copy', '复制')}</button>
          </div>
          <pre class="code-box"><code>${esc(pyCode)}</code></pre>
        </div>
        <div class="panel">
          <div class="panel-head">
            <h3>${bi('Reproducible R Filtering Recipe', '可复现 R 筛选与对照核查代码')}</h3>
            <button type="button" class="btn sm" id="cp-r">${bi('Copy', '复制')}</button>
          </div>
          <pre class="code-box"><code>${esc(rCode)}</code></pre>
        </div>
      </section>
    `;

    const bindCopy = (id, txt) => {
      document.getElementById(id).onclick = e => {
        navigator.clipboard?.writeText(txt);
        e.target.textContent = bi('Copied', '已复制');
        setTimeout(() => { e.target.textContent = bi('Copy', '复制'); }, 1600);
      };
    };
    bindCopy('cp-py', pyCode);
    bindCopy('cp-r', rCode);
  }

  // =========================================================================
  // VIEW 5: SCREENING LEDGER (2,318) & EXTERNAL RECALL / BLINDED AUDITS
  // =========================================================================
  async function renderScreening(app) {
    app.innerHTML = `<section class="page-head"><div><h1>${bi('Screening Ledger & External Audits', '跨仓储筛选账本与外部核验')}</h1><p>${T().loading}</p></div></section>`;
    const scr = await loadScreening();
    const ss = state.scrState;
    const ra = state.core.recall_audits;

    const streamCounts = new Map();
    const decCounts = new Map();
    for (const r of scr.records) {
      streamCounts.set(r.stream, (streamCounts.get(r.stream) || 0) + 1);
      decCounts.set(r.decision, (decCounts.get(r.decision) || 0) + 1);
    }

    app.innerHTML = `
      <section class="page-head">
        <div>
          <h1>${bi('Cross-Repository Screening Ledger & Validation Audits', '跨仓储筛选账本与外部验证审计')}</h1>
          <p>${bi(
            'Full transparent record of all 2,318 screened candidates (1,883 repository accessions + 435 publication records) from 103,953 raw records across four discovery streams, alongside external recall benchmarks and progressive blinded clinical audits.',
            '完整公开自 103,953 条原始记录中筛查的 2,318 条候选条目（1,883 条仓储编号 + 435 条文献记录）的来源渠道、纳排结论与理由，并汇总外部基准召回率与渐进盲审校准结果。'
          )}</p>
        </div>
      </section>

      <section class="kpi-strip">
        <div class="kpi-cell"><div class="kpi-val">2,318</div><div class="kpi-lbl">${bi('Screened Candidates', '总筛查候选条目')}</div><div class="kpi-sub">${bi('From 103,953 raw records', '源自 103,953 条原始记录')}</div></div>
        <div class="kpi-cell"><div class="kpi-val">323</div><div class="kpi-lbl">${bi('Included Active Cohorts', '纳入活跃队列')}</div><div class="kpi-sub">${bi('254 open · 66 DAC · 3 suppl.', '254 开放 · 66 受控 · 3 补充')}</div></div>
        <div class="kpi-cell"><div class="kpi-val warn">751</div><div class="kpi-lbl">${bi('Discovery Holds', '发现级暂挂')}</div><div class="kpi-sub">${bi('228 adjudicated · 523 pending', '228 已裁定 · 523 待核验')}</div></div>
        <div class="kpi-cell"><div class="kpi-val">1,132</div><div class="kpi-lbl">${bi('Excluded', '明确排除')}</div><div class="kpi-sub">${bi('Non-lung, preclinical, secondary', '非肺癌 / 临床前 / 二次分析')}</div></div>
        <div class="kpi-cell"><div class="kpi-val">112</div><div class="kpi-lbl">${bi('Duplicate Aliases', '重复与跨库别名')}</div><div class="kpi-sub">${bi('Deduplicated before indexing', '入库前完成编号去重')}</div></div>
      </section>

      <section class="section-block panel">
        <div class="panel-head">
          <div>
            <h2>${bi('Candidate Screening Ledger (2,318 Rows)', '候选队列筛选明细表（2,318 条）')}</h2>
            <p class="panel-sub">${bi('Every discovery stream and adjudication outcome is explicitly recorded in plain language.', '清晰记录每一条候选记录的检索渠道、来源仓储、裁定状态与具体理由。')}</p>
          </div>
          <button type="button" class="btn sm" id="scr-dl-tsv">${T().exportTsv}</button>
        </div>

        <div class="control-bar" style="margin-bottom:0.75rem">
          <div class="ctrl-item">
            <label class="filter-label" for="scr-stream">${bi('Discovery Stream', '检索来源渠道')}</label>
            <select id="scr-stream">
              <option value="">${T().all} (2,318)</option>
              ${['wos_literature', 'lostdb_catalog', 'prior_geo_pool', 'direct_portal_audit'].map(k =>
                `<option value="${k}" ${ss.stream === k ? 'selected' : ''}>${esc(T().stream[k])} (${fmtN(streamCounts.get(k) || 0)})</option>`
              ).join('')}
            </select>
          </div>
          <div class="ctrl-item">
            <label class="filter-label" for="scr-dec">${bi('Adjudication Outcome', '纳排裁定状态')}</label>
            <select id="scr-dec">
              <option value="">${T().all} (2,318)</option>
              ${Object.keys(T().scrDec).map(k =>
                `<option value="${k}" ${ss.decision === k ? 'selected' : ''}>${esc(T().scrDec[k])} (${fmtN(decCounts.get(k) || 0)})</option>`
              ).join('')}
            </select>
          </div>
          <div class="ctrl-item wide">
            <label class="filter-label" for="scr-q">${bi('Search accession, repository, reason, or note', '搜索编号、仓储、理由或备注')}</label>
            <input id="scr-q" type="search" value="${esc(ss.q)}" placeholder="${bi('e.g. GSE136961, phs000452, EGA, preclinical', '如 GSE136961、phs000452、EGA、非肺癌')}">
          </div>
        </div>

        <div id="scr-count" style="font-size:0.84rem;font-weight:650;color:var(--ink-2);margin-bottom:0.5rem"></div>
        <div class="table-wrap tall"><table class="data-table" id="scr-tbl"></table></div>
        <div class="pager" id="scr-pager"></div>
      </section>

      <section class="section-block panel">
        <h2 style="margin-bottom:0.65rem">${bi('Non-Circular External Recall & Scope Benchmarks', '非循环外部召回与广度对账基准')}</h2>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr>
              <th>${bi('Benchmark Layer', '评估基准层')}</th>
              <th>${bi('Observed Recall / Unmatched Rate', '实测召回率 / 非重叠率')}</th>
              <th>${bi('95% CI / Sensitivity', '95% 置信区间 / 敏感性')}</th>
              <th>${bi('Scope Notes', '说明')}</th>
            </tr></thead>
            <tbody>${ra.external_recall.map(r => `<tr>
              <td><strong>${esc(bi(r.layer_en, r.layer_zh))}</strong></td>
              <td><strong>${esc(r.metric)}</strong></td>
              <td>${esc(r.ci)}</td>
              <td style="font-size:0.82rem">${esc(bi(r.note_en, r.note_zh))}</td>
            </tr>`).join('')}</tbody>
          </table>
        </div>
      </section>

      <section class="panel">
        <h2 style="margin-bottom:0.65rem">${bi('Progressive Blinded Clinical Audit Calibration (50-Cohort Strata)', '渐进双盲临床标注质量校准（50 队列分层抽审）')}</h2>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr>
              <th>${bi('Metadata Domain', '评估维度')}</th>
              <th>${bi('Pre-Harmonization', '规范化前')}</th>
              <th>${bi('Post-Harmonization', '规范化后')}</th>
              <th>${bi('Blind Floor', '盲审下界')}</th>
              <th>${bi('Statistical Test / CI', '统计检验 / 区间')}</th>
              <th>${bi('Notes', '说明')}</th>
            </tr></thead>
            <tbody>${ra.blinded_audits.map(r => `<tr>
              <td><strong>${esc(bi(r.domain_en, r.domain_zh))}</strong></td>
              <td>${esc(r.pre)}</td>
              <td><strong>${esc(r.post)}</strong></td>
              <td>${esc(r.floor)}</td>
              <td>${esc(r.ci)}</td>
              <td style="font-size:0.81rem">${esc(bi(r.note_en, r.note_zh))}</td>
            </tr>`).join('')}</tbody>
          </table>
        </div>
      </section>
    `;

    // Lookup active cohorts by canonical accession for deep linking
    const accToUid = new Map(state.core.cohorts.map(c => [c.acc, c.uid]));

    function decBadge(d) {
      if (d === 'included_open') return `<span class="pill open">${esc(T().scrDec[d])}</span>`;
      if (d === 'included_controlled') return `<span class="pill ctrl">${esc(T().scrDec[d])}</span>`;
      if (d === 'included_supplement') return `<span class="pill suppl">${esc(T().scrDec[d])}</span>`;
      if (d.startsWith('hold') || d.startsWith('pending')) return `<span class="pill warn">${esc(T().scrDec[d])}</span>`;
      return `<span class="pill">${esc(T().scrDec[d] || d)}</span>`;
    }

    function drawScr() {
      const ql = ss.q.trim().toLowerCase();
      const rows = scr.records.filter(r => {
        if (ss.stream && r.stream !== ss.stream) return false;
        if (ss.decision && r.decision !== ss.decision) return false;
        if (ql && !`${r.acc} ${r.repo} ${r.reason} ${r.note}`.toLowerCase().includes(ql)) return false;
        return true;
      });
      const per = 30, pages = Math.max(1, Math.ceil(rows.length / per));
      if (ss.page > pages) ss.page = 1;
      const sl = rows.slice((ss.page - 1) * per, ss.page * per);
      document.getElementById('scr-count').textContent = bi(
        `${fmtN(rows.length)} of 2,318 screening records matching`,
        `匹配 ${fmtN(rows.length)} / 2,318 条筛查记录`
      );
      document.getElementById('scr-tbl').innerHTML = `
        <thead><tr>
          <th>${bi('Accession / ID', '编号 / 文献 ID')}</th>
          <th>${bi('Repository', '来源仓储')}</th>
          <th>${bi('Discovery Stream', '检索渠道')}</th>
          <th>${bi('Outcome', '裁定状态')}</th>
          <th>${bi('Reason & Notes', '原因与说明')}</th>
        </tr></thead>
        <tbody>${sl.map(r => {
          const activeUid = accToUid.get(r.acc);
          const accHtml = activeUid
            ? `<a href="#cohort/${encodeURIComponent(activeUid)}">${esc(r.acc)}</a>`
            : (r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.acc)} ↗</a>` : esc(r.acc));
          return `<tr>
            <td class="acc-cell">${accHtml}</td>
            <td style="white-space:nowrap">${esc(r.repo)}</td>
            <td style="white-space:nowrap">${esc(T().stream[r.stream] || r.stream)}</td>
            <td>${decBadge(r.decision)}</td>
            <td style="font-size:0.82rem">${r.reason ? `<strong>${esc(r.reason)}</strong>` : ''}${r.reason && r.note ? ' — ' : ''}${esc(r.note || (r.reason ? '' : '—'))}</td>
          </tr>`;
        }).join('')}</tbody>
      `;
      const pg = document.getElementById('scr-pager');
      pg.innerHTML = pages > 1 ? `
        <button type="button" class="btn sm" id="scr-prev" ${ss.page <= 1 ? 'disabled' : ''}>${T().prev}</button>
        <span>${ss.page} / ${pages}</span>
        <button type="button" class="btn sm" id="scr-next" ${ss.page >= pages ? 'disabled' : ''}>${T().next}</button>
      ` : '';
      if (pages > 1) {
        document.getElementById('scr-prev').onclick = () => { ss.page--; drawScr(); };
        document.getElementById('scr-next').onclick = () => { ss.page++; drawScr(); };
      }
      document.getElementById('scr-dl-tsv').onclick = () => downloadBlob(
        toTsv(['accession', 'repository', 'discovery_stream', 'outcome', 'reason', 'note', 'url'], rows.map(r => [r.acc, r.repo, r.stream, r.decision, r.reason, r.note, r.url])),
        `ltra_screening_filtered_${rows.length}.tsv`
      );
    }

    document.getElementById('scr-stream').onchange = e => { ss.stream = e.target.value; ss.page = 1; drawScr(); };
    document.getElementById('scr-dec').onchange = e => { ss.decision = e.target.value; ss.page = 1; drawScr(); };
    document.getElementById('scr-q').oninput = e => { ss.q = e.target.value; ss.page = 1; drawScr(); };
    drawScr();
  }

  // =========================================================================
  // VIEW 6: DOWNLOADS, GLOSSARY, LOSTdb COMPARISON & CITATION
  // =========================================================================
  function renderDownloads(app) {
    const files = [
      ['ltra_cohorts_323.tsv', bi('323-Cohort Master Cross-Repository Index', '323 项跨仓储主队列索引表'), bi('323 cohorts × 49 provenance, clinical readiness, counting-unit & governance columns', '323 行 × 49 列完整溯源、就绪度、计数单位与权限元数据')],
      ['ltra_sample_clinical_fields_151278.tsv.gz', bi('Verbatim Sample Clinical Metadata (Gzipped TSV)', '样本级原始临床元数据全表（Gzip 压缩）'), bi('151,278 verbatim rows across 212 open cohorts (zero blank cells)', '覆盖 212 个开放队列的 151,278 条逐字临床字段记录（零空白格）')],
      ['ltra_overlap_relations_112.tsv', bi('Cross-Repository Overlap & Relation Edges', '跨资源患者重叠与关联边表'), bi('112 typed edges (63 verified patient overlaps, mirrors, multimodal links, re-uploads)', '112 条类型化关系边（含 63 条核实共享患者边与表达重传）')],
      ['ltra_control_isolation_53.tsv', bi('Within-Cohort Control Isolation Log', '队列内非临床对照隔离日志'), bi('53 cohorts documenting 1,475 isolated controls/blanks (1,458 biological + 17 NTC)', '53 个队列共 1,475 条隔离对照样本明细')],
      ['ltra_matrix_registry_28.tsv', bi('Matrix SHA-256 Verification Registry', '分子矩阵 SHA-256 校验注册表'), bi('28 cohorts / 29 locally verified molecular matrices with dimensions & SHA-256 hashes', '28 队列 / 29 份本地校验矩阵维度、缺失率与 SHA-256 指纹')],
      ['ltra_screening_ledger_2318.tsv', bi('Full Candidate Screening Ledger', '全量候选筛选决策账本'), bi('All 2,318 conserved screening decisions across 4 discovery streams', '4 大检索渠道全部 2,318 条候选记录的纳排与暂挂理由')],
      ['ltra_lostdb_reconciliation_295.tsv', bi('LOSTdb 295-Row Complete Reconciliation', 'LOSTdb 295 行完整逐行对账表'), bi('Mutually exclusive audit of 232 human + 63 non-human rows from Luo et al. (2025)', '对标 Luo 等（2025）232 个人源行与 63 个非人源行的逐行核验')]
    ];

    const scopeRows = [
      [bi('Overview & Distribution Charts', '全局概览与统计图表'), bi('Supported (Repository × Access, 2002–2026 Shift, 8-Domain Cliff, Histology × Treatment, Omics)', '已完整实现（仓储权限、时间演进、就绪断崖、组织学×治疗、模态覆盖）'), 'open'],
      [bi('Multi-Facet Cohort Browser & Verbatim Metadata', '多维队列检索与原始临床元数据'), bi('Supported & Extended (323 cohorts across 12 repositories + 151,278 verbatim rows)', '已实现并大幅扩展（12 仓储 323 队列 + 151,278 条样本级逐字记录）'), 'open'],
      [bi('Gene Expression Boxplot (Wilcoxon / Kruskal–Wallis)', '基因表达箱线图与非参数检验'), bi('Supported (10 verified cohorts × 50 thoracic-oncology genes, normal-control toggle)', '已完整实现（10 个核验队列 × 50 肺癌核心基因，支持正常肺隔离开关）'), 'open'],
      [bi('Kaplan–Meier & Cox PH Survival Analysis', 'Kaplan–Meier 与 Cox 生存分析'), bi('Supported (5 survival cohorts, gene cutpoints & clinical strata, split-key & normal-mixing live demos)', '已完整实现（5 个生存队列，支持基因切点/临床分组及键分裂/混正常肺实时演示）'), 'open'],
      [bi('Multi-Gene Heatmap & Differential Volcano', '多基因热图与差异表达火山图'), bi('Supported (Row z-score heatmap with clinical track + Welch t-test BH-FDR volcano)', '已完整实现（临床注释条 Z-Score 热图 + Welch/BH-FDR 差异火山图）'), 'open'],
      [bi('Cross-Cohort Gene–Metadata Scan', '跨队列基因-临床关联扫描'), bi('Supported (Tumor vs Normal, log2 Cox HR, Therapy Response/Progression dot plot)', '已完整实现（肿瘤vs正常、跨队列生存风险、疗效/进展气泡图）'), 'open'],
      [bi('Metadata–Metadata Association Tool', '临床元数据两两关联工具'), bi('Supported (Catalog-wide 323-cohort χ² + Within-cohort 212-cohort χ² / Kruskal–Wallis)', '已完整实现（全库 323 队列卡方热图 + 212 开放队列原始字段检验）'), 'open'],
      [bi('Patient Overlap, Control Isolation & Split-Key Audits', '患者重叠去重、对照隔离与键分裂核查'), bi('LTRA-Unique Core Capability (12×12 MSK deduplicator, 112 edges, 53 control logs, 5 benchmarks)', 'LTRA 独有核心能力（12×12 MSK 去重、112 关联边、53 对照日志、5 项基准）'), 'matrix'],
      [bi('Somatic MAF Mutmap / Oncoprint & scRNA UMAP / NMF', '体细胞 MAF 突变瀑布图与单细胞 UMAP/NMF'), bi('Out of Scope (LTRA focuses on pre-modeling provenance & bulk transcriptomic verification; not simulated)', '不在本库范围（LTRA 聚焦建模前溯源与转录组核验，不虚构未收录组学）'), 'warn'],
      [bi('DrugnomeAI / PDB Mol* / DGIdb Target-Drug Scoring', 'DrugnomeAI / PDB 3D 结构 / 药物靶点评分'), bi('Out of Scope (Requires external structural/druggability pipelines outside clinical provenance audit)', '不在本库范围（属外部结构药理预测管线，非临床溯源元数据范畴）'), 'warn']
    ];

    const citation = `Lung Treatment Resource Atlas (LTRA): A cross-repository pre-modeling provenance database for primary human lung cancer clinical cohorts (323 cohorts across 12 repositories). Available at: https://ltra.zhishanc204.eu.org/`;

    app.innerHTML = `
      <section class="page-head">
        <div>
          <h1>${bi('FAIR Downloads, Methods & Scope Comparison', 'FAIR 公开下载、方法学与功能边界')}</h1>
          <p>${bi(
            'All public flat files are distributed under transparent versioning with zero controlled-access patient-level leakage.',
            '所有公开平面文件均以标准 TSV/JSON 格式提供，严格隔离受控访问个体数据。'
          )}</p>
        </div>
      </section>

      <section class="section-block panel">
        <h2 style="margin-bottom:0.7rem">${bi('Bulk Public Data Releases', '批量公开数据表下载')}</h2>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr>
              <th>${bi('File', '文件名')}</th>
              <th>${bi('Dataset', '数据集名称')}</th>
              <th>${bi('Contents', '内容说明')}</th>
              <th>${bi('Action', '操作')}</th>
            </tr></thead>
            <tbody>${files.map(([fn, name, desc]) => `<tr>
              <td class="acc-cell">${esc(fn)}</td>
              <td><strong>${esc(name)}</strong></td>
              <td style="font-size:0.83rem">${esc(desc)}</td>
              <td><a class="btn sm primary" href="downloads/${encodeURIComponent(fn)}" download>${bi('Download', '下载')}</a></td>
            </tr>`).join('')}</tbody>
          </table>
        </div>
        <div class="btn-row" style="margin-top:0.85rem">
          <span style="font-size:0.82rem;color:var(--muted)">${bi('Static JSON bundles:', '静态 JSON 接口文件：')}</span>
          <a class="btn sm" href="data/core.json" download>core.json</a>
          <a class="btn sm" href="data/molecular.json" download>molecular.json</a>
          <a class="btn sm" href="data/screening.json" download>screening.json</a>
        </div>
      </section>

      <section class="section-block panel">
        <h2 style="margin-bottom:0.7rem">${bi('Six Separated Counting Units Glossary', '六类严格分离的计数单位定义')}</h2>
        <div class="grid-2" style="gap:0.7rem;font-size:0.87rem">
          <div><strong>1. ${bi('Registered Total Records:', '原始注册总记录数：')}</strong> ${bi('Total sample rows registered in the source repository before removing controls or non-lung tumors.', '原始仓储中登记的全部样本行数（隔离对照与非肺癌前）。')}</div>
          <div><strong>2. ${bi('Verified Clinical Records:', '核验肺癌临床记录数：')}</strong> ${bi('Human primary lung cancer clinical sample rows after isolating controls and non-lung tumors.', '剔除正常对照、空白孔与泛癌非肺样本后的原发肺癌临床样本数。')}</div>
          <div><strong>3. ${bi('Reported Unique Patients:', '报告唯一患者数：')}</strong> ${bi('Unique lung cancer patients confirmed from primary APIs, publications, or 1:1 clinical records.', '经官方 API、原论文或 1:1 临床表核实的独立肺癌患者数（绝不与多样本数混算）。')}</div>
          <div><strong>4. ${bi('Paired Dual-Field Records:', '完整双字段配对记录：')}</strong> ${bi('Clinical records simultaneously carrying non-missing treatment and clinical outcome values.', '同一记录同时具备有效治疗字段与临床结局字段的样本数。')}</div>
          <div><strong>5. ${bi('Within-Cohort Isolated Controls:', '队列内隔离对照数：')}</strong> ${bi('1,475 normal lung, adjacent, cell-line, and GeoMx NTC blank records across 53 cohorts.', '横跨 53 个队列独立隔离的 1,475 条正常肺/癌旁/细胞系及技术空白记录。')}</div>
          <div><strong>6. ${bi('Pan-Cancer Non-Lung Exclusions:', '泛癌非肺癌排除数：')}</strong> ${bi('19,068 non-lung records filtered by primary-site cancer type across 4 pan-cancer studies.', '4 项 cBioPortal 泛癌研究中按原发部位过滤的 19,068 条非肺癌记录。')}</div>
        </div>
      </section>

      <section class="section-block panel">
        <h2 style="margin-bottom:0.7rem">${bi('Transparent Feature Comparison vs LOSTdb (Luo et al., BMC Bioinformatics 2025)', '与原始文献在线数据库（LOSTdb, 2025）的逐项功能对账')}</h2>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr>
              <th>${bi('Capability Module', '功能模块')}</th>
              <th>${bi('LTRA Portal Status & Scope', 'LTRA 门户实现状态与边界')}</th>
            </tr></thead>
            <tbody>${scopeRows.map(([m, d, cls]) => `<tr>
              <td><strong>${esc(m)}</strong></td>
              <td><span class="pill ${cls}" style="margin-right:0.45rem">${cls === 'open' ? bi('Implemented', '已实现') : (cls === 'matrix' ? bi('LTRA Unique', 'LTRA 独有') : bi('Out of Scope', '非本库范围'))}</span>${esc(d)}</td>
            </tr>`).join('')}</tbody>
          </table>
        </div>
      </section>

      <section class="panel">
        <div class="panel-head">
          <h3>${bi('How to Cite & Data Governance', '引用方式与受控数据治理声明')}</h3>
          <button type="button" class="btn sm" id="cp-cite">${bi('Copy citation', '复制引用')}</button>
        </div>
        <pre class="code-box" style="white-space:pre-wrap"><code>${esc(citation)}</code></pre>
        <p class="panel-sub" style="margin-top:0.65rem">${bi(
          'Controlled-access cohorts (66 DAC cohorts across GSA-Human, EGA, and dbGaP) are indexed strictly via public repository metadata and published literature. Users must apply directly to each host Data Access Committee for raw sequencing or individual-level patient files.',
          '66 项受控访问队列（GSA-Human、EGA、dbGaP）仅收录公开元数据与已发表文献信息；个体级原始测序与临床数据需直接向对应数据访问委员会（DAC）申请获取。'
        )}</p>
      </section>
    `;

    document.getElementById('cp-cite').onclick = e => {
      navigator.clipboard?.writeText(citation);
      e.target.textContent = bi('Copied', '已复制');
      setTimeout(() => { e.target.textContent = bi('Copy citation', '复制引用'); }, 1600);
    };
  }

  // =========================================================================
  // MAIN ROUTE DISPATCHER & BOOTSTRAP
  // =========================================================================
  function renderCurrentRoute() {
    if (!state.core) return;
    hideTooltip();
    const { view, uid, params } = parseHash();
    renderHeader(view);
    const app = document.getElementById('app');

    if (view === 'cohorts') renderCohorts(app, params);
    else if (view === 'cohort' && uid) renderCohortDetail(app, uid);
    else if (view === 'molecular') renderMolecular(app, params);
    else if (view === 'overlap') renderOverlap(app, params);
    else if (view === 'screening') renderScreening(app);
    else if (view === 'downloads') renderDownloads(app);
    else renderOverview(app);
  }

  async function init() {
    try {
      const resp = await fetch('data/core.json');
      if (!resp.ok) throw new Error(`HTTP ${resp.status} loading data/core.json`);
      state.core = await resp.json();
      for (const c of state.core.cohorts) state.cohortMap.set(c.uid, c);
      for (const r of state.core.relations) state.relMap.set(r.id, r);
      const allMskIds = state.core.msk_overlap.studies.map(s => s.id);
      MSK_PRESETS[0].ids = allMskIds;
      MSK_PRESETS[1].ids = allMskIds.filter(id => id !== 'msk_chord_2024');

      document.getElementById('lang-toggle').addEventListener('click', () => {
        state.lang = state.lang === 'en' ? 'zh' : 'en';
        sessionStorage.setItem('ltra_lang', state.lang);
        document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : 'en';
        renderCurrentRoute();
      });
      window.addEventListener('hashchange', renderCurrentRoute);
      renderCurrentRoute();
    } catch (err) {
      document.getElementById('app').innerHTML = `<div class="alert-banner danger"><div><strong>Failed to initialize Lung Treatment Resource Atlas</strong><br>${esc(err.message)}</div></div>`;
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
