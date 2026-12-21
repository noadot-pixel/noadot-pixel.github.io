// features/12-presets/logic.js
// 프리셋 추천: 헤더의 ON/OFF를 켜고 이미지를 올리면, 미리보기 위쪽 구역에 프리셋 폴더(카테고리)가 보이고,
// 폴더를 열면 크기/종류별 레퍼런스가 "이 이미지에 적용하면 이렇게 된다"는 썸네일(150×150 안에 비율 유지)로
// 나온다. 썸네일을 클릭하면 그 레퍼런스가 정해진 순서대로 적용된다 (data/presets.js 맨 위 주석 참고).
//
// - 적용은 각 화면 컨트롤에 값을 넣고 원래 이벤트를 그대로 발생시켜서, 기존 핸들러가 state·하위
//   패널 열림·설정 잠금·숫자 라벨까지 사용자가 직접 조작했을 때와 똑같이 갱신하게 한다.
// - 색 추가 / 외곽선 레이어 단계도 사용자가 버튼을 누를 때와 같은 경로(K-Means 기능, 레이어 기능)로 실행하고,
//   앞 단계 변환이 끝난 걸 확인한 뒤에 다음 단계로 넘어간다.
// - 썸네일은 같은 파이프라인(image-worker.js)을 별도 워커 인스턴스로 돌려서 만든다.
//   메인 변환 큐(WorkerBridge의 isWorkerBusy 등)와 화면 상태는 전혀 건드리지 않는다.
import { eventBus } from '../../core/EventBus.js';
import { state, CONFIG, t, rgbToHex, supportsCustomColors } from '../../core/state.js';
import { buildConversionOptions } from '../../core/conversion-options.js';
import { compositeLayers } from '../../core/LayerCompositor.js';
import { buildActivePalette, createPaletteSnapper, getPaletteOptionsFromState } from '../../worker/palette-utils.js';
import { smartResize } from '../../worker/smart-resizer.js';
import { filterNewCustomColors } from '../07-kmeans/logic.js';
import { OUTLINE_DEFAULTS } from '../11-layers/logic.js';
import { highlightControl } from '../../core/attention.js';
import { PRESET_CATEGORIES } from '../../data/presets.js';

const STORAGE_KEY = 'noadot-user-presets';
const TOGGLE_KEY = 'noadot-preset-recommend';
const FILE_FORMAT = 'noadot-preset';
const FILE_VERSION = 1;
const USER_FOLDER = 'user';
const THUMB_BOX = 150; // 썸네일은 이 정사각형 안에 원본 비율대로 들어간다
const CONVERSION_TIMEOUT_MS = 180000;
const KMEANS_TIMEOUT_MS = 120000;
const OUTLINE_TIMEOUT_MS = 60000;
const PALETTE_MODES = ['geopixels', 'wplace', 'uplace', 'bplace', '3place', 'noaplace'];
const PALETTE_MODE_LABELS = { geopixels: 'GeoPixels', wplace: 'Wplace', uplace: 'Youplace', bplace: 'Bplace', '3place': '3Place', noaplace: 'NoaPlace' };
const MERGE_KEYS = ['useWplaceInGeopixels', 'useUplaceInGeopixels', 'useBplaceInGeopixels', 'useThreeplaceInGeopixels', 'useNoaplaceInGeopixels'];
const RESIZE_MODES = ['average', 'center', 'nearest'];

// WorkerBridge가 실제로 워커에 보내는 변환 옵션과 그 컨트롤.
// 순서가 중요하다: 강도/종류 같은 하위 값을 먼저 넣고 켜기 체크박스는 뒤에. 셀 쉐이딩은 켜지는 순간
// 디더링 컨트롤을 잠그므로 맨 마지막에 둔다. (색상 엔진 모델·패턴 종류는 applyAlgo/applyPattern이 따로 처리)
// 🚨 색상 엔진에 새 옵션을 추가하면 여기에도 넣어야 프리셋에 저장된다.
const CONVERSION_CONTROLS = [
    { key: 'saturationSlider', id: 'saturationSlider', kind: 'range' },
    { key: 'brightnessSlider', id: 'brightnessSlider', kind: 'range' },
    { key: 'contrastSlider', id: 'contrastSlider', kind: 'range' },
    { key: 'algoChromaBoost', id: 'algoChromaBoost', kind: 'range' },
    { key: 'chromaBoostMode', id: 'chromaBoostModeSelect', kind: 'select' },

    { key: 'basicDitherType', id: 'basicDitherType', kind: 'select' },
    { key: 'ditheringSlider', id: 'ditheringSlider', kind: 'range' },
    { key: 'useMicroDither', id: 'useMicroDither', kind: 'checkbox' },
    { key: 'patternSizeSlider', id: 'patternSizeSlider', kind: 'range' },
    { key: 'patternStrengthSlider', id: 'patternStrengthSlider', kind: 'range' },
    { key: 'useMacroPattern', id: 'useMacroPattern', kind: 'checkbox' },

    { key: 'pixelioeStrength', id: 'pixelioeStrength', kind: 'range' },
    { key: 'usePixelioe', id: 'usePixelioe', kind: 'checkbox' },
    { key: 'smoothingLevel', id: 'smoothingLevel', kind: 'range' },
    { key: 'useSmoothing', id: 'useSmoothing', kind: 'checkbox' },
    { key: 'alphaGradientType', id: 'alphaGradientType', kind: 'select' },
    { key: 'alphaGradientAngle', id: 'alphaGradientAngle', kind: 'range' },
    { key: 'alphaGradientSize', id: 'alphaGradientSize', kind: 'range' },
    { key: 'alphaGradientStrength', id: 'alphaGradientStrength', kind: 'range' },
    { key: 'useAlphaGradient', id: 'useAlphaGradient', kind: 'checkbox' },
    { key: 'organicNoiseStrength', id: 'organicNoiseStrength', kind: 'range' },
    { key: 'useOrganicNoise', id: 'useOrganicNoise', kind: 'checkbox' },
    { key: 'ditherDenoiseStrength', id: 'ditherDenoiseStrengthSlider', kind: 'range' },
    { key: 'useDitherDenoise', id: 'chkDitherDenoise', kind: 'checkbox' },

    { key: 'celShadingAlgorithmSelect', id: 'celShadingAlgorithmSelect', kind: 'select' },
    { key: 'celShadingLevelsSlider', id: 'celShadingLevelsSlider', kind: 'range' },
    { key: 'celShadingColorSpaceSelect', id: 'celShadingColorSpaceSelect', kind: 'select' },
    { key: 'celShadingOutlineThresholdSlider', id: 'celShadingOutlineThresholdSlider', kind: 'range' },
    { key: 'celShadingOutlineColorSelect', id: 'celShadingOutlineColorSelect', kind: 'color' },
    { key: 'celShadingOutline', id: 'celShadingOutline', kind: 'checkbox' },
    { key: 'celShadingApply', id: 'celShadingApply', kind: 'checkbox' }
];

// 🌟 프리셋 포커스 대상: 프리셋마다 "적용 후 사용자가 가장 먼저 만져볼 기능" 딱 하나.
// 적용이 끝나면 그 컨트롤로 시선을 옮긴다 (패널 펼침 + 강조 애니메이션, 모바일은 해당 탭 반짝임).
// - control: 강조할 입력 id (함수면 지금 상태에 맞는 id를 고른다)
// - usable(): 지금 설정에서 이 기능이 실제로 쓰이는지 (내 프리셋 저장 시 고를 수 있는 목록 + 적용 시 확인)
// - builtinOnly: 기본 프리셋만 가능 (레이어는 내 프리셋에 저장되지 않는다)
const isOn = (v) => v === true || v === 'true';
export const FOCUS_TARGETS = [
    { id: 'none' },
    { id: 'kmeans', usable: () => supportsCustomColors(state.currentMode) },
    { id: 'layerOpacity', builtinOnly: true },
    { id: 'celLevels', control: 'celShadingLevelsSlider', usable: () => isOn(state.celShadingApply) },
    { id: 'dither', control: 'ditheringSlider', usable: () => isOn(state.useMicroDither) },
    { id: 'denoise', control: 'ditherDenoiseStrengthSlider', usable: () => isOn(state.useDitherDenoise) },
    { id: 'saturation', control: 'saturationSlider' },
    { id: 'brightness', control: 'brightnessSlider' },
    { id: 'contrast', control: 'contrastSlider' },
    { id: 'size', control: () => (state.scaleMode === 'ratio' ? 'scaleSlider' : 'pixelWidthSlider') }
];
const FOCUS_IDS = FOCUS_TARGETS.map(f => f.id);
const focusTarget = (id) => FOCUS_TARGETS.find(f => f.id === id) || FOCUS_TARGETS[0];
const validFocus = (id) => (typeof id === 'string' && FOCUS_IDS.includes(id) ? id : 'none');

const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const newId = () => 'user:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const colorHex = (c) => rgbToHex(...(c.rgb || c)).toUpperCase();
const hasOption = (selectId, value) => {
    const el = document.getElementById(selectId);
    return !!el && [...el.options].some(o => o.value === String(value));
};

function normalize(kind, value) {
    if (kind === 'checkbox') return value === true || value === 'true';
    if (kind === 'range') {
        const n = Number(value);
        return Number.isFinite(n) ? n : undefined;
    }
    return value === undefined || value === null ? undefined : String(value);
}

function isValidPatternMatrix(m) {
    return Array.isArray(m) && m.length >= 1 && m.length <= 16 &&
        m.every(row => Array.isArray(row) && row.length === m.length && row.every(v => v === 0 || v === 1 || v === 2));
}

function sanitizeColors(list) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const now = Date.now();
    const out = [];
    list.forEach((c, i) => {
        const rgb = c && Array.isArray(c.rgb) ? c.rgb.map(Number) : null;
        if (!rgb || rgb.length !== 3 || !rgb.every(v => Number.isInteger(v) && v >= 0 && v <= 255)) return;
        const key = rgb.join(',');
        if (seen.has(key)) return;
        seen.add(key);
        // id는 '추가순' 정렬 기준이라 원래 순서를 유지하도록 증가하는 값으로 준다
        out.push({ id: now + i, rgb, count: 0 });
    });
    return out;
}

function sanitizeHexes(list) {
    if (!Array.isArray(list)) return [];
    return [...new Set(list.filter(h => typeof h === 'string' && /^#[0-9a-f]{6}$/i.test(h)).map(h => h.toUpperCase()))];
}

// 파일/저장소에서 읽은 settings 중 아는 묶음만 남긴다
function pickSettings(settings) {
    if (!isPlainObject(settings)) return null;
    const out = {};
    ['conversion', 'resize', 'palette'].forEach(k => { if (isPlainObject(settings[k])) out[k] = settings[k]; });
    if (!Object.keys(out).length) return null;
    const focus = validFocus(settings.focus);
    if (focus !== 'none' && !focusTarget(focus).builtinOnly) out.focus = focus;
    return out;
}

// 썸네일용: 프리셋의 변환 옵션을 "적용했을 때 state에 들어갈 값"으로 정리한다
// (적용 경로의 setControl과 같은 검사 - 없는 선택지는 버리고, 슬라이더 값은 min/max로 자른다)
function sanitizeConversion(conv) {
    const out = {};
    CONVERSION_CONTROLS.forEach(c => {
        if (!(c.key in conv)) return;
        let v = normalize(c.kind, conv[c.key]);
        if (v === undefined) return;
        if (c.kind === 'select' && !hasOption(c.id, v)) return;
        if (c.kind === 'color' && !/^#[0-9a-f]{6}$/i.test(v)) return;
        if (c.kind === 'range') {
            const el = document.getElementById(c.id);
            if (el && el.min !== '') v = Math.max(Number(el.min), v);
            if (el && el.max !== '') v = Math.min(Number(el.max), v);
        }
        out[c.key] = v;
    });

    const track = conv.algoTrack === 'advanced' ? 'advanced' : 'simple';
    out.algoTrack = track;
    const modelSelect = track === 'advanced' ? 'advancedModelA' : 'simpleAlgoSelect';
    if (hasOption(modelSelect, conv.algoModelA)) out.algoModelA = String(conv.algoModelA);
    if (track === 'advanced') {
        if (hasOption('advancedModelB', conv.algoModelB)) out.algoModelB = String(conv.algoModelB);
        const w = Number(conv.algoWeightM);
        if (Number.isFinite(w)) out.algoWeightM = Math.max(0, Math.min(1, w));
    }

    if (conv.patternTypeSelect === 'custom') {
        if (isValidPatternMatrix(conv.patternMatrix)) {
            out.patternTypeSelect = 'custom';
            out.patternMatrix = conv.patternMatrix.map(row => [...row]);
        }
    } else if (hasOption('patternTypeSelect', conv.patternTypeSelect)) {
        out.patternTypeSelect = String(conv.patternTypeSelect);
        out.patternMatrix = null;
    }
    return out;
}

function sanitizePalette(p) {
    const out = {};
    if (PALETTE_MODES.includes(p.currentMode)) out.currentMode = p.currentMode;
    MERGE_KEYS.forEach(k => { if (k in p) out[k] = p[k] === true; });
    out.addedColors = sanitizeColors(p.addedColors);
    out.disabledHexes = sanitizeHexes(p.disabledHexes);
    return out;
}

// 외곽선 레이어 잉크 색: 등록된 색(기본 팔레트 + 추가 색, 꺼둔 색 제외) 중에서
// R·G·B가 서로 고르고(= 무채색에 가깝고) 값 자체도 가장 낮은 색 = "가장 어두운 무채색".
//   점수 = 평균값 + 2 × (최댓값 - 최솟값)  → 낮을수록 좋음, 같으면 평균이 낮은 쪽
//   "고른 정도"를 먼저 보도록 채널 차이에 2배 가중치 - 살짝 어둡더라도 색이 낀 색보다 무채색을 고른다
//   예) (0,0,0)=0 · (60,60,64)≈69 · (20,40,10)≈83 → 검정이 있으면 검정, 없으면 가장 어두운 회색 계열
function darkestNeutralHex(activePalette) {
    let best = null, bestScore = Infinity, bestMean = Infinity;
    (activePalette || []).forEach(c => {
        const rgb = c.rgb || c;
        if (!rgb || rgb.length < 3) return;
        const [r, g, b] = rgb;
        const mean = (r + g + b) / 3;
        const score = mean + 2 * (Math.max(r, g, b) - Math.min(r, g, b));
        if (score < bestScore || (score === bestScore && mean < bestMean)) {
            best = rgb; bestScore = score; bestMean = mean;
        }
    });
    return best ? rgbToHex(best[0], best[1], best[2]).toLowerCase() : '#000000';
}

// 변환 옵션 기본값 위에 레퍼런스 값만 덮어쓴다 ("나머진 기본값")
function defaultConversion() {
    const base = {};
    CONVERSION_CONTROLS.forEach(c => { base[c.key] = CONFIG.DEFAULTS[c.key]; });
    return Object.assign(base, {
        algoTrack: CONFIG.DEFAULTS.algoTrack, algoModelA: CONFIG.DEFAULTS.algoModelA,
        algoModelB: CONFIG.DEFAULTS.algoModelB, algoWeightM: CONFIG.DEFAULTS.algoWeightM,
        patternTypeSelect: CONFIG.DEFAULTS.patternTypeSelect, patternMatrix: null
    });
}

// data/presets.js의 카테고리 × 레퍼런스를 하나의 "실행 계획"으로 펼친다
function buildBuiltinPlans() {
    const plans = new Map();
    PRESET_CATEGORIES.forEach(cat => {
        cat.variants.forEach(v => {
            const id = `builtin:${v.id}`;
            plans.set(id, {
                id,
                builtin: true,
                categoryId: cat.id,
                label: v.label,
                conversion: { ...defaultConversion(), ...(cat.base.conversion || {}), ...(v.conversion || {}) },
                resize: { ...(cat.base.resize || {}), ...(v.resize || {}) },
                kmeansAdd: v.kmeansAdd ?? cat.base.kmeansAdd ?? 0,
                focus: validFocus(v.focus ?? cat.base.focus),
                outlineLayer: v.outlineLayer ?? cat.base.outlineLayer ?? null
            });
        });
    });
    return plans;
}

export class PresetFeature {
    constructor() {
        this.strip = document.getElementById('preset-strip');
        this.cardsEl = document.getElementById('presetCards');
        this.crumb = document.getElementById('presetCrumb');
        this.recommendInfo = document.getElementById('presetRecommend');
        this.hint = document.getElementById('presetHint');
        this.status = document.getElementById('presetStatus');
        this.fileInput = document.getElementById('presetFileInput');

        this.builtinPlans = buildBuiltinPlans();
        this.userPresets = this.loadUserPresets();
        this.enabled = localStorage.getItem(TOGGLE_KEY) === 'on'; // 기본은 꺼짐
        this.openFolder = null;    // null = 폴더 목록
        this.activeId = null;      // 마지막으로 적용한 프리셋 (직접 설정을 만지면 해제)
        this.busy = false;         // 순서대로 적용하는 중
        this.applying = false;

        // 썸네일 상태
        this.thumbCache = new Map(); // planId -> { key, imageData }
        this.thumbFailed = new Set();
        this.thumbToken = 0;
        this.imageVersion = 0;
        this.worker = null;
        this.workerImageVersion = -1;
        this.workerResolvers = [];

        this.initToggle();
        this.initEvents();
        this.initBusListeners();
        this.render();
        this.updateVisibility();
    }

    // ── 헤더 ON/OFF ──
    initToggle() {
        document.querySelectorAll('input[name="presetRecommend"]').forEach(r => {
            r.checked = (r.value === 'on') === this.enabled;
            r.addEventListener('change', (e) => {
                if (e.target.checked) this.setEnabled(e.target.value === 'on');
            });
        });
    }

    setEnabled(on) {
        this.enabled = on;
        try { localStorage.setItem(TOGGLE_KEY, on ? 'on' : 'off'); } catch { /* 저장 실패해도 이번 세션은 동작 */ }
        this.updateVisibility();
        if (on) this.scheduleThumbRefresh(0);
        else this.thumbToken++; // 만들던 썸네일 중단
    }

    updateVisibility() {
        if (!this.strip) return;
        this.strip.hidden = !(this.enabled && state.originalImageData);
    }

    // ── 이벤트 ──
    initEvents() {
        this.cardsEl?.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-act]');
            if (!btn || !this.cardsEl.contains(btn)) return;
            const id = btn.closest('.preset-card')?.dataset.id;
            switch (btn.dataset.act) {
                case 'apply': {
                    const plan = this.getPlan(id);
                    if (plan) this.runPlan(plan);
                    break;
                }
                case 'open-folder': this.setFolder(btn.closest('.preset-card')?.dataset.folder || null); break;
                case 'close-folder': this.setFolder(null); break;
                case 'save': this.saveCurrent(); break;
                case 'import': this.fileInput?.click(); break;
                case 'export': this.exportPreset(id); break;
                case 'delete': this.deletePreset(id); break;
            }
        });
        this.fileInput?.addEventListener('change', (e) => {
            const file = e.target.files && e.target.files[0];
            if (file) this.importFile(file);
            e.target.value = '';
        });
    }

    initBusListeners() {
        eventBus.on('LANGUAGE_CHANGED', () => this.render());
        eventBus.on('PALETTE_MODE_CHANGED', () => this.render()); // "지금 팔레트에 추천" 표시 갱신

        // 이 기능은 리사이저보다 나중에 생성돼서, 리사이저가 새 이미지 크기로 초기화한 뒤에 이 리스너가 돈다
        eventBus.on('IMAGE_LOADED', () => {
            this.imageVersion++;
            this.thumbCache.clear();
            this.thumbFailed.clear();
            this.activeId = null;
            this.render();
            this.updateVisibility();
            this.scheduleThumbRefresh(0);
        });

        // 초기화(이미지 비우기) 등으로 원본이 사라졌으면 구역도 숨긴다
        eventBus.on('CONVERSION_COMPLETE', () => this.updateVisibility());

        // 크기·팔레트가 바뀌면 썸네일이 달라진다 (바뀐 것만 다시 만든다)
        const onSettingsChanged = () => {
            if (!this.applying) this.setActive(null);
            this.scheduleThumbRefresh(500);
        };
        eventBus.on('OPTION_CHANGED', onSettingsChanged);
        eventBus.on('BATCH_OPTION_CHANGED', onSettingsChanged);
        eventBus.on('PALETTE_UPDATED', onSettingsChanged);
    }

    // ── 저장소 ──
    loadUserPresets() {
        try {
            const arr = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
            if (!Array.isArray(arr)) return [];
            return arr
                .map(p => ({ ...p, settings: pickSettings(p && p.settings) }))
                .filter(p => typeof p.id === 'string' && typeof p.name === 'string' && p.settings);
        } catch {
            return [];
        }
    }

    persistUserPresets() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(this.userPresets));
            return true;
        } catch {
            alert(t('alert_preset_storage_failed'));
            return false;
        }
    }

    // ── 실행 계획 ──
    getPlan(id) {
        if (this.builtinPlans.has(id)) return this.builtinPlans.get(id);
        const user = this.userPresets.find(p => p.id === id);
        if (!user) return null;
        return { id: user.id, builtin: false, categoryId: USER_FOLDER, name: user.name, ...user.settings };
    }

    getCategory(id) {
        return PRESET_CATEGORIES.find(c => c.id === id) || null;
    }

    variantLabel(plan) {
        if (!plan.builtin) return plan.name;
        return t(plan.label.key, plan.label.params);
    }

    planName(plan) {
        if (!plan.builtin) return plan.name;
        return `${t(this.getCategory(plan.categoryId).nameKey)} · ${this.variantLabel(plan)}`;
    }

    // 폴더 썸네일로 쓸 대표 레퍼런스
    folderCoverId(folderId) {
        if (folderId === USER_FOLDER) return this.userPresets.length ? this.userPresets[this.userPresets.length - 1].id : null;
        const cat = this.getCategory(folderId);
        if (!cat) return null;
        const v = cat.variants[Math.min(cat.cover ?? 1, cat.variants.length - 1)];
        return `builtin:${v.id}`;
    }

    // 지금 화면에 썸네일이 필요한 계획들
    visiblePlanIds() {
        if (!this.openFolder) {
            return [...PRESET_CATEGORIES.map(c => this.folderCoverId(c.id)), this.folderCoverId(USER_FOLDER)].filter(Boolean);
        }
        if (this.openFolder === USER_FOLDER) return this.userPresets.map(p => p.id);
        const cat = this.getCategory(this.openFolder);
        return cat ? cat.variants.map(v => `builtin:${v.id}`) : [];
    }

    recommendText(cat) {
        if (!cat) return '';
        const list = cat.recommend === 'all' ? t('preset_recommend_all') : cat.recommend.map(m => PALETTE_MODE_LABELS[m] || m).join(' · ');
        return t('preset_recommend', { list });
    }

    isRecommendedForCurrent(cat) {
        return !!cat && (cat.recommend === 'all' || cat.recommend.includes(state.currentMode));
    }

    setFolder(folderId) {
        this.openFolder = folderId && (folderId === USER_FOLDER || this.getCategory(folderId)) ? folderId : null;
        this.render();
        this.cardsEl?.scrollTo({ left: 0 });
        this.scheduleThumbRefresh(0);
    }

    // ── 화면 (폴더 / 카드) ──
    render() {
        if (!this.cardsEl) return;
        const frag = document.createDocumentFragment();
        const cat = this.getCategory(this.openFolder);

        if (this.crumb) this.crumb.textContent = this.openFolder ? `› ${cat ? `${cat.icon} ${t(cat.nameKey)}` : t('preset_cat_user')}` : '';
        if (this.recommendInfo) this.recommendInfo.textContent = cat ? this.recommendText(cat) : '';
        if (this.hint) this.hint.textContent = t(this.openFolder ? 'hint_preset_click' : 'hint_preset_open_folder');

        if (!this.openFolder) {
            PRESET_CATEGORIES.forEach(c => frag.appendChild(this.createFolderCard(c)));
            frag.appendChild(this.createFolderCard(null));
        } else {
            frag.appendChild(this.createBackButton());
            if (cat) {
                cat.variants.forEach(v => frag.appendChild(this.createPlanCard(this.builtinPlans.get(`builtin:${v.id}`), cat)));
            } else if (this.userPresets.length) {
                this.userPresets.forEach(p => frag.appendChild(this.createPlanCard(this.getPlan(p.id), null)));
            } else {
                const empty = document.createElement('div');
                empty.className = 'preset-empty';
                empty.textContent = t('preset_user_empty');
                frag.appendChild(empty);
            }
        }

        // 저장 / 불러오기는 카드 한 칸을 위아래로 나눠 쓰고, 오른쪽 끝에 고정
        const actions = document.createElement('div');
        actions.className = 'preset-card preset-card-actions';
        actions.append(
            this.createActionButton('save', '＋', t('btn_preset_save_card'), t('title_preset_save')),
            this.createActionButton('import', '📥', t('btn_preset_import_card'), t('title_preset_import'))
        );
        frag.appendChild(actions);

        this.cardsEl.replaceChildren(frag);
        this.strip?.classList.toggle('is-busy', this.busy);
        this.visiblePlanIds().forEach(id => this.paintThumb(id));
    }

    createThumb(planId) {
        const thumb = document.createElement('span');
        thumb.className = 'preset-thumb';
        if (planId) {
            thumb.dataset.thumbId = planId;
            thumb.classList.add('is-loading');
        } else {
            thumb.classList.add('preset-thumb-empty');
            thumb.textContent = '🗂️';
        }
        return thumb;
    }

    // cat이 null이면 "내 프리셋" 폴더
    createFolderCard(cat) {
        const folderId = cat ? cat.id : USER_FOLDER;
        const card = document.createElement('div');
        card.className = 'preset-card preset-folder';
        card.dataset.folder = folderId;
        card.setAttribute('role', 'listitem');
        if (cat && this.isRecommendedForCurrent(cat)) card.classList.add('is-recommended');
        if (this.activeId && this.getPlan(this.activeId)?.categoryId === folderId) card.classList.add('is-active');

        const main = document.createElement('button');
        main.type = 'button';
        main.className = 'preset-card-main';
        main.dataset.act = 'open-folder';
        main.title = cat ? `${t(cat.nameKey)}\n${t(cat.descKey)}\n${this.recommendText(cat)}` : t('preset_cat_user');

        const thumb = this.createThumb(this.folderCoverId(folderId));
        const badge = document.createElement('span');
        badge.className = 'preset-folder-badge';
        badge.textContent = `📁 ${cat ? cat.variants.length : this.userPresets.length}`;
        thumb.appendChild(badge);
        if (cat && this.isRecommendedForCurrent(cat)) {
            const rec = document.createElement('span');
            rec.className = 'preset-rec-badge';
            rec.textContent = '✓';
            rec.title = t('preset_recommended_badge');
            thumb.appendChild(rec);
        }

        const name = document.createElement('span');
        name.className = 'preset-card-name';
        name.textContent = cat ? `${cat.icon} ${t(cat.nameKey)}` : `🗂️ ${t('preset_cat_user')}`;
        main.append(thumb, name);

        if (cat) {
            const sub = document.createElement('span');
            sub.className = 'preset-card-sub';
            sub.textContent = cat.recommend === 'all' ? t('preset_recommend_all') : cat.recommend.map(m => PALETTE_MODE_LABELS[m] || m).join(' · ');
            main.appendChild(sub);
        }
        card.appendChild(main);
        return card;
    }

    createPlanCard(plan, cat) {
        const card = document.createElement('div');
        card.className = 'preset-card' + (plan.builtin ? '' : ' is-user') + (plan.id === this.activeId ? ' is-active' : '') + (plan.id === this.runningId ? ' is-running' : '');
        card.dataset.id = plan.id;
        card.setAttribute('role', 'listitem');

        const main = document.createElement('button');
        main.type = 'button';
        main.className = 'preset-card-main';
        main.dataset.act = 'apply';
        main.title = cat ? `${this.planName(plan)}\n${t(cat.descKey)}` : this.summarize(plan);

        const name = document.createElement('span');
        name.className = 'preset-card-name';
        name.textContent = this.variantLabel(plan);
        main.append(this.createThumb(plan.id), name);
        card.appendChild(main);

        if (!plan.builtin) {
            const tools = document.createElement('div');
            tools.className = 'preset-card-tools';
            [['export', '📤', 'title_preset_export'], ['delete', '🗑️', 'title_preset_delete']].forEach(([act, icon, titleKey]) => {
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'preset-tool-btn';
                b.dataset.act = act;
                b.title = t(titleKey);
                b.setAttribute('aria-label', t(titleKey));
                b.textContent = icon;
                tools.appendChild(b);
            });
            card.appendChild(tools);
        }
        return card;
    }

    createBackButton() {
        const card = document.createElement('div');
        card.className = 'preset-card preset-card-back';
        const btn = this.createActionButton('close-folder', '←', t('btn_preset_back'), t('btn_preset_back'));
        card.appendChild(btn);
        return card;
    }

    createActionButton(act, icon, label, title) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'preset-action-btn';
        btn.dataset.act = act;
        btn.title = title;
        const iconEl = document.createElement('span');
        iconEl.className = 'preset-action-icon';
        iconEl.textContent = icon;
        const name = document.createElement('span');
        name.className = 'preset-action-label';
        name.textContent = label;
        btn.append(iconEl, name);
        return btn;
    }

    setActive(id) {
        if (this.activeId === id) return;
        this.activeId = id;
        const folderId = id ? this.getPlan(id)?.categoryId : null;
        this.cardsEl?.querySelectorAll('.preset-card[data-id]').forEach(c => c.classList.toggle('is-active', c.dataset.id === id));
        this.cardsEl?.querySelectorAll('.preset-card[data-folder]').forEach(c => c.classList.toggle('is-active', !!folderId && c.dataset.folder === folderId));
    }

    summarize(s) {
        const parts = [];
        if (s.conversion) parts.push(t('preset_part_conversion'));
        if (s.resize) {
            let size = '';
            if (s.resize.scaleMode === 'ratio' && s.resize.ratioDivisor) size = ` 1:${s.resize.ratioDivisor}`;
            else if (s.resize.width) size = ` ${s.resize.width}px`;
            parts.push(t('preset_part_resize') + size);
        }
        if (s.palette) {
            let pal = `${t('preset_part_palette')} ${PALETTE_MODE_LABELS[s.palette.currentMode] || ''}`.trim();
            const n = Array.isArray(s.palette.addedColors) ? s.palette.addedColors.length : 0;
            if (n > 0) pal += ` · ${t('preset_part_custom_colors', { count: n })}`;
            parts.push(pal);
        }
        if (s.focus && s.focus !== 'none') parts.push(`${t('label_preset_focus_short')} ${t(`focus_target_${s.focus}`)}`);
        return parts.join(' / ');
    }

    flashStatus(text, sticky = false) {
        if (!this.status) return;
        this.status.textContent = text;
        clearTimeout(this.statusTimer);
        if (!sticky) this.statusTimer = setTimeout(() => { this.status.textContent = ''; }, 4500);
    }

    setBusy(on, planId = null) {
        this.busy = on;
        this.runningId = on ? planId : null;
        this.strip?.classList.toggle('is-busy', on);
        this.cardsEl?.querySelectorAll('.preset-card[data-id]').forEach(c => c.classList.toggle('is-running', c.dataset.id === this.runningId));
    }

    // ── 순서대로 적용 ──
    // 0) 이전 프리셋이 자동으로 넣은 색/레이어 정리 → 1~4) 크기·색상·효과·후처리 설정 후 변환 완료 대기
    // → 5) 최적화 색 추가 후 변환 완료 대기 → 6) 가장 어두운 무채색으로 외곽선 레이어
    async runPlan(plan) {
        if (this.busy || !state.originalImageData) return;
        const name = this.planName(plan);
        this.setBusy(true, plan.id);
        this.applying = true;
        let kmeansSkipped = false;
        let layerId = null;
        try {
            this.clearPresetArtifacts();

            // 색 추가 단계는 (적용 후의) 팔레트가 색 추가를 지원할 때만 실행된다 - 단계 수도 그 기준으로 센다
            const targetMode = PALETTE_MODES.includes(plan.palette?.currentMode) ? plan.palette.currentMode : state.currentMode;
            const willAddColors = plan.kmeansAdd > 0 && supportsCustomColors(targetMode);
            kmeansSkipped = plan.kmeansAdd > 0 && !willAddColors;
            const total = 1 + (willAddColors ? 1 : 0) + (plan.outlineLayer ? 1 : 0);
            let step = 1;

            this.flashStatus(t('msg_preset_step_settings', { step, total }), true);
            state.isApplyingPreset = true;
            try {
                if (isPlainObject(plan.palette)) this.applyPalette(plan.palette);
                if (isPlainObject(plan.resize)) this.applyResize(plan.resize);
                if (isPlainObject(plan.conversion)) this.applyConversion(plan.conversion);
            } finally {
                state.isApplyingPreset = false;
            }
            const converted = this.waitForConversion();
            eventBus.emit('OPTION_CHANGED');
            await converted;

            if (willAddColors) {
                step++;
                // 색은 리사이즈 → 색상·톤 → (켜져 있으면) 셀 쉐이딩까지 거친 이미지에서 뽑는다
                const fromCel = state.celShadingApply === true || state.celShadingApply === 'true';
                this.flashStatus(t(fromCel ? 'msg_preset_step_kmeans_cel' : 'msg_preset_step_kmeans', { step, total, count: plan.kmeansAdd }), true);
                // 포커스가 색 추가면 뽑은 색을 스마트 색상 추출 슬라이더에 연결한다 (슬라이더로 바로 늘리고 줄이기)
                await this.addOptimizedColors(plan.kmeansAdd, plan.focus === 'kmeans');
            }

            if (plan.outlineLayer) {
                step++;
                const inkHex = darkestNeutralHex(buildActivePalette(getPaletteOptionsFromState(state)));
                const opacity = plan.outlineLayer.opacity ?? 10;
                this.flashStatus(t('msg_preset_step_layer', { step, total, hex: inkHex.toUpperCase(), opacity }), true);
                layerId = await this.addOutlineLayer(inkHex, opacity);
            }

            this.setActive(plan.id);
            // 사용자가 바로 손댈 조절값(프리셋의 포커스 대상)으로 시선을 옮긴다
            const focusHint = this.applyFocus(plan.focus, layerId);
            this.flashStatus(t('msg_preset_applied', { name })
                + (kmeansSkipped ? t('msg_preset_kmeans_skipped') : '')
                + focusHint);
        } catch (err) {
            console.error('[프리셋] 적용 실패:', err);
            this.flashStatus(t('msg_preset_failed', { name }));
        } finally {
            this.applying = false;
            this.setBusy(false);
        }
    }

    // 포커스 대상 강조. 상태줄에 덧붙일 안내 문구를 돌려준다 (그 기능을 지금 쓸 수 없으면 빈 문자열)
    applyFocus(focusId, layerId) {
        const target = focusTarget(focusId);
        if (target.id === 'none') return '';
        if (target.id === 'layerOpacity') {
            if (!layerId) return '';
            eventBus.emit('LAYER_ATTENTION', { layerId, control: 'opacity' });
            return t('msg_preset_layer_hint');
        }
        if (target.usable && !target.usable()) return '';
        if (target.id === 'kmeans') {
            eventBus.emit('KMEANS_ATTENTION');
            return t('msg_preset_color_hint');
        }
        const controlId = typeof target.control === 'function' ? target.control() : target.control;
        const label = t(`focus_target_${target.id}`);
        if (!highlightControl(document.getElementById(controlId), t('hint_focus_attention', { name: label }))) return '';
        return t('msg_preset_focus_hint', { name: label });
    }

    // 다른 프리셋이 자동으로 추가했던 색과 레이어만 걷어낸다 (사용자가 직접 넣은 건 그대로)
    clearPresetArtifacts() {
        eventBus.emit('PRESET_REMOVE_LAYERS');
        eventBus.emit('PRESET_ARTIFACTS_CLEARED'); // 프리셋에 연결돼 있던 색 추출 슬라이더 연동도 푼다
        const colors = state.addedColors || [];
        if (colors.some(c => c.fromPreset)) {
            state.addedColors = colors.filter(c => !c.fromPreset);
            eventBus.emit('PALETTE_STATE_REPLACED');
        }
    }

    waitForEvent(name, timeoutMs, predicate = () => true) {
        return new Promise((resolve, reject) => {
            const handler = (data) => {
                if (!predicate(data)) return;
                cleanup();
                resolve(data);
            };
            const timer = setTimeout(() => { cleanup(); reject(new Error(`${name} timeout`)); }, timeoutMs);
            const cleanup = () => { clearTimeout(timer); eventBus.off(name, handler); };
            eventBus.on(name, handler);
        });
    }

    // 변환이 "끝나고 더 이어지는 변환도 없는" 시점까지 기다린다. WorkerBridge는 변환 중에 들어온 요청을
    // 모아뒀다가 끝나자마자 바로 다시 돌리므로, 완료 직후 잠깐 지켜보고 새 변환이 안 시작되면 끝난 것으로 본다.
    waitForConversion(timeoutMs = CONVERSION_TIMEOUT_MS) {
        return new Promise((resolve, reject) => {
            let settleTimer = null;
            const onStart = () => clearTimeout(settleTimer);
            const onComplete = () => {
                clearTimeout(settleTimer);
                settleTimer = setTimeout(() => {
                    if (state.isConverting) return;
                    cleanup();
                    resolve();
                }, 250);
            };
            const timer = setTimeout(() => { cleanup(); reject(new Error('conversion timeout')); }, timeoutMs);
            const cleanup = () => {
                clearTimeout(settleTimer);
                clearTimeout(timer);
                eventBus.off('CONVERSION_START', onStart);
                eventBus.off('CONVERSION_COMPLETE', onComplete);
            };
            eventBus.on('CONVERSION_START', onStart);
            eventBus.on('CONVERSION_COMPLETE', onComplete);
        });
    }

    // K-Means 기능의 "최적화된 추천 색상을 커스텀에 추가"와 같은 경로. 새로 들어온 색에는 fromPreset 표시를 단다.
    // linkSlider: 추가한 색을 스마트 색상 추출 슬라이더에 연결 (이후 슬라이더로 늘리고 줄일 수 있게)
    async addOptimizedColors(count, linkSlider = false) {
        const before = new Set((state.addedColors || []).map(colorHex));
        // 요청 id로 내 요청의 결과만 기다린다 (그사이 슬라이더 연동 추출이 끼어들어도 헷갈리지 않게)
        const requestId = `preset-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const mine = d => d && d.requestId === requestId;
        const failed = this.waitForEvent('KMEANS_EXTRACTION_FAILED', KMEANS_TIMEOUT_MS, mine).then(d => { throw new Error(`kmeans failed: ${d.message}`); });
        failed.catch(() => {});
        const extracted = Promise.race([this.waitForEvent('KMEANS_EXTRACTION_COMPLETE', KMEANS_TIMEOUT_MS, mine), failed]);
        const converted = this.waitForConversion();
        converted.catch(() => {}); // 추출 단계에서 먼저 실패하면 이 대기는 버려진다 (처리 안 된 거부 경고 방지)
        eventBus.emit('PRESET_KMEANS_ADD', { count, usePipeline: true, requestId, linkSlider });
        await extracted;
        (state.addedColors || []).forEach(c => { if (!before.has(colorHex(c))) c.fromPreset = true; });
        await converted; // 추가된 색으로 다시 변환된 결과까지
    }

    // 만든 레이어의 id를 돌려준다 (레이어 개수 한도 등으로 못 만들었으면 null)
    async addOutlineLayer(inkHex, opacity) {
        eventBus.emit('PRESET_ADD_OUTLINE_LAYER', { inkHex, opacity });
        const layer = [...state.layers].reverse().find(l => l.fromPreset);
        if (!layer) return null;
        if (layer.status === 'ready') return layer.id;
        try {
            await this.waitForEvent('OUTLINE_LAYER_READY', OUTLINE_TIMEOUT_MS, d => d && d.layerId === layer.id);
        } catch {
            // 외곽선이 늦게 오더라도 레이어 자체는 이미 등록돼 있어서, 준비되는 대로 화면에 합성된다
        }
        return layer.id;
    }

    // ── 썸네일 ──
    scheduleThumbRefresh(delay) {
        clearTimeout(this.thumbTimer);
        if (!this.enabled || !state.originalImageData) return;
        this.thumbTimer = setTimeout(() => this.refreshThumbnails(), delay);
    }

    async refreshThumbnails() {
        if (!this.enabled || !state.originalImageData) return;
        const token = ++this.thumbToken;

        const jobs = [];
        this.visiblePlanIds().forEach(id => {
            const plan = this.getPlan(id);
            if (!plan) return;
            const job = this.buildPreviewJob(plan);
            const cached = this.thumbCache.get(id);
            if (cached && cached.key === job.key) return;
            jobs.push({ id, ...job });
            this.thumbsFor(id).forEach(el => el.classList.add('is-loading'));
        });

        for (const job of jobs) {
            if (token !== this.thumbToken) return; // 더 새로운 요청이 시작됨
            let imageData = null;
            try {
                imageData = await this.runPreviewJob(job);
            } catch (err) {
                console.error('[프리셋 썸네일]', err);
            }
            if (token !== this.thumbToken) return;
            if (imageData) {
                this.thumbCache.set(job.id, { key: job.key, imageData });
                this.thumbFailed.delete(job.id);
            } else {
                this.thumbFailed.add(job.id);
            }
            this.paintThumb(job.id);
        }
    }

    // 프리셋을 지금 이미지에 적용했을 때의 상태 - 크기만 THUMB_BOX 안으로 줄인다
    buildPreviewJob(plan) {
        const s = { ...state };
        s.addedColors = (state.addedColors || []).filter(c => !c.fromPreset); // 적용하면 이전 프리셋 색은 빠진다
        if (isPlainObject(plan.conversion)) Object.assign(s, sanitizeConversion(plan.conversion));
        if (isPlainObject(plan.palette)) Object.assign(s, sanitizePalette(plan.palette));
        if (isPlainObject(plan.resize) && RESIZE_MODES.includes(plan.resize.resizeMode)) s.resizeMode = plan.resize.resizeMode;

        const { w, h } = this.previewSize(plan.resize);
        s.resizeWidth = w;
        s.resizeHeight = h;

        const options = buildConversionOptions(s);
        // 사용량(count)은 변환할 때마다 바뀌는 값이라 캐시 키를 흔들지 않도록 색 값만 보낸다
        options.palette = (options.palette || []).map(c => c.rgb || c);
        const kmeans = plan.kmeansAdd > 0 && supportsCustomColors(s.currentMode) ? plan.kmeansAdd : 0;
        const outline = plan.outlineLayer || null;
        return {
            options, kmeans, outline,
            mode: s.currentMode,
            resizeMode: s.resizeMode || 'average',
            key: `${this.imageVersion}|${kmeans}|${outline ? outline.opacity : '-'}|${state.layerSnapToPalette}|${JSON.stringify(options)}`
        };
    }

    async runPreviewJob(job) {
        let options = job.options;
        const w = options.scaleWidth, h = options.scaleHeight;

        // 5) 최적화 색 추가 - 실제 적용과 같은 순서: 리사이즈(썸네일 크기) → 색상·톤 → (켜져 있으면) 셀 쉐이딩을
        // 거친 이미지에서 K-Means로 뽑아 팔레트에 더한다. 축소는 여기서 미리 해서 원본 전체를 다시 보내지 않는다.
        if (job.kmeans) {
            const small = smartResize(state.originalImageData, w, h, job.resizeMode);
            const res = await this.workerCall({
                type: 'extractKMeans',
                imageData: small,
                options: {
                    colorCount: job.kmeans, kmeansUseOklab: true, kmeansChromaBoost: 1.5,
                    pipelineOptions: { ...options, scaleWidth: null, scaleHeight: null }
                }
            });
            const colors = Array.isArray(res.colors) ? res.colors : [];
            const fresh = filterNewCustomColors(colors, job.mode, options.palette.map(rgb => ({ rgb })));
            options = { ...options, palette: [...options.palette, ...fresh] };
        }

        const conv = await this.workerCall({ type: 'convert', options });
        if (conv.status === 'error' || !conv.imageData) return null;
        let image = conv.imageData;

        // 6) 외곽선 레이어 - 가장 어두운 무채색으로, 실제 화면과 같은 합성 함수로 겹친다
        if (job.outline) {
            const inkHex = darkestNeutralHex(buildActivePalette(options));
            const out = await this.workerCall({
                type: 'extractOutline',
                options: { outlineParams: { ...OUTLINE_DEFAULTS, inkHex }, scaleWidth: image.width, scaleHeight: image.height }
            });
            if (out.status !== 'error' && out.imageData) {
                const snapper = createPaletteSnapper(buildActivePalette(options), options.fusionParams);
                image = compositeLayers(image, [{ type: 'outline', visible: true, opacity: job.outline.opacity ?? 10, blendMode: 'normal', imageData: out.imageData }], {
                    snapToPalette: state.layerSnapToPalette,
                    snapper
                }).imageData;
            }
        }
        return image;
    }

    // 리사이저와 같은 계산으로 "적용하면 될 크기"를 구한 뒤 THUMB_BOX 안에 비율대로 맞춘다
    previewSize(resize) {
        let { w, h } = this.targetSize(resize);
        if (w > THUMB_BOX || h > THUMB_BOX) {
            const k = Math.min(THUMB_BOX / w, THUMB_BOX / h);
            w = Math.max(1, Math.round(w * k));
            h = Math.max(1, Math.round(h * k));
        }
        return { w, h };
    }

    targetSize(resize) {
        const ow = state.originalImageData.width;
        const oh = state.originalImageData.height;
        let w = state.resizeWidth || ow;
        let h = state.resizeHeight || oh;
        if (isPlainObject(resize)) {
            const divisor = parseInt(resize.ratioDivisor, 10);
            const percent = Number(resize.widthPercent);
            const width = parseInt(resize.width, 10);
            if (resize.scaleMode === 'ratio' && divisor > 0) {
                w = Math.max(1, Math.floor(ow / divisor));
                h = Math.max(1, Math.floor(oh / divisor));
            } else if (percent > 0) {
                w = Math.max(1, Math.min(ow, Math.round(ow * percent / 100)));
                h = Math.max(1, Math.floor(w * oh / ow));
            } else if (width > 0) {
                w = Math.min(width, ow);
                h = Math.max(1, Math.floor(w * oh / ow));
            }
        }
        return { w, h };
    }

    ensureWorker() {
        if (this.worker) return this.worker;
        this.worker = new Worker(new URL(`../../worker/image-worker.js?v=${Date.now()}`, import.meta.url), { type: 'module' });
        // 워커는 요청을 순서대로 하나씩 처리하므로 응답도 보낸 순서대로 온다
        this.worker.onmessage = (e) => {
            const resolve = this.workerResolvers.shift();
            if (resolve) resolve(e.data || {});
        };
        this.worker.onerror = (err) => {
            console.error('[Preset preview worker]', err);
            this.workerResolvers.splice(0).forEach(r => r({ status: 'error' }));
            this.worker?.terminate();
            this.worker = null;
            this.workerImageVersion = -1;
        };
        return this.worker;
    }

    workerCall(message) {
        const worker = this.ensureWorker();
        // 변환/외곽선은 워커 안에 캐시된 원본을 쓴다 - 이미지가 바뀌었을 때만 원본을 한 번 보낸다
        if ((message.type === 'convert' || message.type === 'extractOutline') && this.workerImageVersion !== this.imageVersion) {
            message.imageData = state.originalImageData;
            message.cacheOriginal = true;
            this.workerImageVersion = this.imageVersion;
        }
        return new Promise(resolve => {
            this.workerResolvers.push(resolve);
            worker.postMessage(message);
        });
    }

    thumbsFor(id) {
        return this.cardsEl ? [...this.cardsEl.querySelectorAll('.preset-thumb[data-thumb-id]')].filter(el => el.dataset.thumbId === id) : [];
    }

    paintThumb(id) {
        const entry = this.thumbCache.get(id);
        const failed = this.thumbFailed.has(id);
        this.thumbsFor(id).forEach(thumb => {
            const extras = [...thumb.querySelectorAll('.preset-folder-badge, .preset-rec-badge')];
            if (entry) {
                const { imageData } = entry;
                const canvas = document.createElement('canvas');
                canvas.width = imageData.width;
                canvas.height = imageData.height;
                canvas.getContext('2d').putImageData(imageData, 0, 0);
                // 작은 결과도 상자에 꽉 차게 (도트는 CSS에서 pixelated로 선명하게 확대)
                const k = Math.min(THUMB_BOX / imageData.width, THUMB_BOX / imageData.height);
                canvas.style.setProperty('--fw', (imageData.width * k / THUMB_BOX).toFixed(4));
                canvas.style.setProperty('--fh', (imageData.height * k / THUMB_BOX).toFixed(4));
                thumb.replaceChildren(canvas, ...extras);
                thumb.classList.remove('is-loading', 'is-failed');
            } else if (failed) {
                const icon = document.createElement('span');
                icon.textContent = '⚠️';
                thumb.replaceChildren(icon, ...extras);
                thumb.title = t('preset_thumb_failed');
                thumb.classList.remove('is-loading');
                thumb.classList.add('is-failed');
            }
        });
    }

    // ── 지금 설정 읽기 (내 프리셋 저장용) ──
    captureSettings() {
        return { conversion: this.captureConversion(), resize: this.captureResize(), palette: this.capturePalette() };
    }

    captureConversion() {
        const conv = {};
        CONVERSION_CONTROLS.forEach(c => {
            let value = state[c.key];
            if (value === undefined) {
                const el = document.getElementById(c.id);
                if (el) value = c.kind === 'checkbox' ? el.checked : el.value;
            }
            const v = normalize(c.kind, value);
            if (v !== undefined) conv[c.key] = v;
        });
        conv.algoTrack = state.algoTrack === 'advanced' ? 'advanced' : 'simple';
        conv.algoModelA = state.algoModelA || 'oklab';
        conv.algoModelB = state.algoModelB || 'none';
        conv.algoWeightM = Number(state.algoWeightM) || 0;
        conv.patternTypeSelect = state.patternTypeSelect || 'grid';
        conv.patternMatrix = isValidPatternMatrix(state.patternMatrix) ? state.patternMatrix.map(row => [...row]) : null;
        return conv;
    }

    captureResize() {
        const r = {
            resizeMode: state.resizeMode || 'average',
            scaleMode: state.scaleMode === 'ratio' ? 'ratio' : 'pixel',
            exportScale: Number(state.exportScale) || 1,
            exportUploadSafe: !!state.exportUploadSafe
        };
        if (r.scaleMode === 'ratio') {
            const divisor = parseInt(document.getElementById('scaleSlider')?.value, 10);
            if (divisor > 0) r.ratioDivisor = divisor;
        } else if (state.originalImageData && state.resizeWidth) {
            r.width = state.resizeWidth;
        }
        return r;
    }

    capturePalette() {
        const p = { currentMode: state.currentMode || 'geopixels' };
        MERGE_KEYS.forEach(k => { p[k] = !!state[k]; });
        p.addedColors = (state.addedColors || []).map(c => ({ rgb: [...c.rgb] }));
        p.disabledHexes = [...(state.disabledHexes || [])];
        return p;
    }

    // ── 컨트롤에 값 넣기 ──
    setControl(id, kind, value) {
        const el = document.getElementById(id);
        if (!el || value === undefined || value === null) return false;

        if (kind === 'checkbox') {
            el.checked = value === true || value === 'true';
            fire(el, 'change');
        } else if (kind === 'select') {
            // 파일이 손상됐거나 다른 버전에서 만든 값이면 건너뛴다
            if (![...el.options].some(o => o.value === String(value))) return false;
            el.value = String(value);
            fire(el, 'change');
        } else if (kind === 'range' || kind === 'number') {
            const n = Number(value);
            if (!Number.isFinite(n)) return false;
            el.value = n; // 범위 밖이면 브라우저가 min/max로 잘라준다
            fire(el, 'input');
            fire(el, 'change');
        } else if (kind === 'color') {
            if (!/^#[0-9a-f]{6}$/i.test(String(value))) return false;
            el.value = String(value);
            fire(el, 'input');
            fire(el, 'change');
        }
        return true;
    }

    applyConversion(conv) {
        this.applyAlgo(conv);
        this.applyPattern(conv);
        CONVERSION_CONTROLS.forEach(c => {
            if (c.key in conv) this.setControl(c.id, c.kind, normalize(c.kind, conv[c.key]));
        });
    }

    // 트랙 라디오 핸들러는 모델 드롭다운의 현재 값을 state로 읽어가므로, 모델 값을 먼저 넣고 라디오는 마지막에
    applyAlgo(conv) {
        const track = conv.algoTrack === 'advanced' ? 'advanced' : 'simple';
        if (track === 'advanced') {
            // B를 먼저 비워둬야 A를 바꿀 때 "A와 B가 같으면 B를 밀어내는" 상호 배제에 걸리지 않는다
            this.setControl('advancedModelB', 'select', 'none');
            this.setControl('advancedModelA', 'select', conv.algoModelA);
            this.setControl('advancedModelB', 'select', conv.algoModelB);
            this.setControl('advancedWeightMSlider', 'range', conv.algoWeightM);
        } else {
            this.setControl('simpleAlgoSelect', 'select', conv.algoModelA);
        }
        const radio = document.querySelector(`input[name="algoTrack"][value="${track}"]`);
        if (radio) {
            radio.checked = true;
            fire(radio, 'change');
        }
    }

    applyPattern(conv) {
        const type = conv.patternTypeSelect;
        if (!type) return;
        if (type === 'custom') {
            // 'custom'으로 change를 보내면 패턴 에디터 창이 열리므로, 저장된 행렬을 직접 넣는다
            const sel = document.getElementById('patternTypeSelect');
            if (!sel || !isValidPatternMatrix(conv.patternMatrix)) return;
            sel.value = 'custom';
            state.patternTypeSelect = 'custom';
            state.patternMatrix = conv.patternMatrix.map(row => [...row]);
            const openBtn = document.getElementById('btnOpenPatternEditor');
            if (openBtn) openBtn.style.display = 'inline-block';
            return;
        }
        this.setControl('patternTypeSelect', 'select', type);
    }

    applyResize(r) {
        if (RESIZE_MODES.includes(r.resizeMode)) {
            const algo = document.querySelector(`input[name="resizeAlgo"][value="${r.resizeMode}"]`);
            if (algo) {
                algo.checked = true;
                fire(algo, 'change');
            }
        }
        if (r.scaleMode === 'pixel' || r.scaleMode === 'ratio') this.setControl('scaleModeSelect', 'select', r.scaleMode);
        if (r.exportScale !== undefined) this.setControl('exportScaleSlider', 'range', r.exportScale);
        if (r.exportUploadSafe !== undefined) this.setControl('chkUploadSafe', 'checkbox', r.exportUploadSafe);

        if (!state.originalImageData) return; // 프리셋 구역은 이미지가 있을 때만 보이므로 보통은 안 걸린다
        if (r.scaleMode === 'ratio' && r.ratioDivisor) {
            this.setControl('scaleSlider', 'range', r.ratioDivisor);
        } else if (r.widthPercent || r.width) {
            this.setControl('scaleWidth', 'number', this.targetSize(r).w); // 원본보다 크면 리사이저가 원본 크기로 자른다
        }
    }

    applyPalette(p) {
        if (PALETTE_MODES.includes(p.currentMode)) this.setControl('paletteModeSelect', 'select', p.currentMode);
        MERGE_KEYS.forEach(k => {
            if (k in p) this.setControl(k, 'checkbox', p[k] === true);
        });
        state.addedColors = sanitizeColors(p.addedColors);
        state.disabledHexes = sanitizeHexes(p.disabledHexes);
        eventBus.emit('PALETTE_STATE_REPLACED');
    }

    // ── 내 프리셋 관리 ──
    async saveCurrent() {
        const active = this.activeId ? this.getPlan(this.activeId) : null;
        const answer = await this.askSaveDetails(
            active && !active.builtin ? active.name : `${t('preset_default_name')} ${this.userPresets.length + 1}`,
            active ? validFocus(active.focus) : 'none'
        );
        if (!answer) return;
        const name = answer.name.trim().slice(0, 40);
        if (!name) return;

        const existing = this.userPresets.find(p => p.name === name);
        if (existing && !confirm(t('confirm_preset_overwrite', { name }))) return;

        const settings = this.captureSettings();
        if (answer.focus !== 'none') settings.focus = answer.focus;
        let id;
        if (existing) {
            existing.settings = settings;
            existing.updatedAt = new Date().toISOString();
            id = existing.id;
            this.thumbCache.delete(id);
        } else {
            id = newId();
            this.userPresets.push({ id, name, createdAt: new Date().toISOString(), settings });
        }
        if (this.persistUserPresets()) this.flashStatus(t('msg_preset_saved', { name }));
        this.activeId = id; // 방금 저장한 설정 = 지금 화면 설정
        this.openFolder = USER_FOLDER; // 저장한 걸 바로 볼 수 있게 내 프리셋 폴더를 연다
        this.render();
        this.scheduleThumbRefresh(0);
    }

    // 저장 창: 이름 + 포커스 대상(딱 하나). 지금 설정에서 꺼져 있는 기능은 고를 수 없게 비활성화.
    askSaveDetails(defaultName, defaultFocus) {
        return new Promise(resolve => {
            const dialog = document.createElement('dialog');
            dialog.className = 'preset-save-dialog';
            const form = document.createElement('form');
            form.method = 'dialog';

            const title = document.createElement('h3');
            title.textContent = t('btn_preset_save_card');

            const nameLabel = document.createElement('label');
            nameLabel.className = 'preset-save-name';
            const nameText = document.createElement('span');
            nameText.textContent = t('prompt_preset_name');
            const nameInput = document.createElement('input');
            nameInput.type = 'text';
            nameInput.maxLength = 40;
            nameInput.required = true;
            nameInput.value = defaultName;
            nameLabel.append(nameText, nameInput);

            const fieldset = document.createElement('fieldset');
            fieldset.className = 'preset-save-focus';
            const legend = document.createElement('legend');
            legend.textContent = t('label_preset_focus');
            const desc = document.createElement('small');
            desc.textContent = t('desc_preset_focus');
            const grid = document.createElement('div');
            grid.className = 'preset-save-focus-grid';
            const usableNow = (f) => !f.usable || f.usable();
            const initial = FOCUS_TARGETS.some(f => f.id === defaultFocus && !f.builtinOnly && usableNow(f)) ? defaultFocus : 'none';
            FOCUS_TARGETS.filter(f => !f.builtinOnly).forEach(f => {
                const row = document.createElement('label');
                row.className = 'preset-save-focus-option';
                const radio = document.createElement('input');
                radio.type = 'radio';
                radio.name = 'presetFocus';
                radio.value = f.id;
                radio.checked = f.id === initial;
                radio.disabled = !usableNow(f);
                const text = document.createElement('span');
                text.textContent = t(`focus_target_${f.id}`) + (radio.disabled ? ` ${t('focus_target_off')}` : '');
                row.append(radio, text);
                if (radio.disabled) row.classList.add('is-disabled');
                grid.appendChild(row);
            });
            fieldset.append(legend, desc, grid);

            const actions = document.createElement('div');
            actions.className = 'preset-save-actions';
            const cancel = document.createElement('button');
            cancel.type = 'button';
            cancel.className = 'preset-save-cancel';
            cancel.textContent = t('btn_cancel');
            const ok = document.createElement('button');
            ok.type = 'submit';
            ok.className = 'preset-save-ok';
            ok.textContent = t('btn_save_generic');
            actions.append(cancel, ok);

            form.append(title, nameLabel, fieldset, actions);
            dialog.appendChild(form);
            document.body.appendChild(dialog);

            let result = null;
            cancel.addEventListener('click', () => dialog.close());
            form.addEventListener('submit', () => {
                const picked = form.querySelector('input[name="presetFocus"]:checked');
                result = { name: nameInput.value, focus: validFocus(picked?.value) };
            });
            dialog.addEventListener('close', () => {
                dialog.remove();
                resolve(result);
            });
            dialog.showModal();
            nameInput.select();
        });
    }

    deletePreset(id) {
        const preset = this.userPresets.find(p => p.id === id);
        if (!preset) return;
        if (!confirm(t('confirm_preset_delete', { name: preset.name }))) return;
        this.userPresets = this.userPresets.filter(p => p.id !== id);
        this.thumbCache.delete(id);
        this.thumbFailed.delete(id);
        if (this.activeId === id) this.activeId = null;
        this.persistUserPresets();
        this.render();
    }

    exportPreset(id) {
        const preset = this.userPresets.find(p => p.id === id);
        if (!preset) return;
        const payload = {
            format: FILE_FORMAT,
            version: FILE_VERSION,
            name: preset.name,
            exportedAt: new Date().toISOString(),
            settings: preset.settings
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `noadot-preset-${preset.name.replace(/[\\/:*?"<>|\s]+/g, '_')}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    uniqueName(name) {
        const base = (typeof name === 'string' && name.trim() ? name.trim() : t('preset_default_name')).slice(0, 40);
        if (!this.userPresets.some(p => p.name === base)) return base;
        let n = 2;
        while (this.userPresets.some(p => p.name === `${base} (${n})`)) n++;
        return `${base} (${n})`;
    }

    importFile(file) {
        const reader = new FileReader();
        reader.onload = () => {
            let data;
            try {
                data = JSON.parse(reader.result);
            } catch {
                alert(t('alert_preset_invalid_file'));
                return;
            }
            const list = (Array.isArray(data) ? data : [data])
                .filter(d => isPlainObject(d) && d.format === FILE_FORMAT && pickSettings(d.settings));
            if (list.length === 0) {
                alert(t('alert_preset_invalid_file'));
                return;
            }
            list.forEach(d => {
                this.userPresets.push({ id: newId(), name: this.uniqueName(d.name), createdAt: new Date().toISOString(), settings: pickSettings(d.settings) });
            });
            this.persistUserPresets();
            this.openFolder = USER_FOLDER;
            this.render();
            this.scheduleThumbRefresh(0);
            this.flashStatus(t('msg_preset_imported', { count: list.length }));
        };
        reader.onerror = () => alert(t('alert_preset_invalid_file'));
        reader.readAsText(file);
    }
}
