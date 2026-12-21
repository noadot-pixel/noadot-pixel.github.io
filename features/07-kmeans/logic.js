// js/features/07-kmeans/logic.js
import { eventBus } from '../../core/EventBus.js';
import { state, t, rgbToHex, supportsCustomColors } from '../../core/state.js';
import { ATTENTION_MS, isMobileLayout, pulseNavButton, revealAndFocus } from '../../core/attention.js';
import { geopixelsColors, uplaceColors, wplaceFreeColors, wplacePaidColors, noaplaceExtColors } from '../../data/palettes.js';

// 🌟 '커스텀 색상 자동 추출' 슬라이더(addSlider) = "자동 추출 색을 팔레트에 몇 개 둘지"의 목표치.
//   - 단위는 원본 이미지의 실질 색 다양성 대비 %. 100% = 원본에서 실제로 쓰인(안티앨리어싱 잡음은 살짝
//     양자화로 걸러낸) 색 종류 수 그대로. 256으로 상한을 걸지 않는다.
//   - 버튼(✨ 최적화 / 📊 사용량)을 한 번 누르면 팔레트를 그 목표치에 맞추고, 그다음부터는 슬라이더와 연동된다:
//       올리면 → 이미 있는 색은 그대로 두고 모자란 분량만 더 추가
//       내리면 → 우선순위가 낮은 색(마지막에 들어온 색, 같은 회차 안에서는 덜 쓰인 색)부터 다시 뺀다
//       다시 올리면 → 방금 뺀 색부터 그대로 되돌린다 (같은 이미지·크기일 때)
//   - 자동 추출 색은 autoRank(우선순위, 작을수록 중요)가 붙는다. 직접 넣은 색·프리셋이 넣은 색은 건드리지 않는다.
//   - 슬라이더 내부 위치는 0~ADD_SLIDER_RAW_MAX의 선형값이지만, 표시되는 %/색상 수로 변환할 때
//     거듭제곱 곡선(ADD_SLIDER_CURVE)을 먹여서 슬라이더 거리 50% 지점이 실제 색상 수의 20%가 되도록 보정하고,
//     그 이후로는 (거듭제곱 곡선의 성질상) 갈수록 더 가파르게 증가한다.
const ADD_SLIDER_RAW_MAX = 1000;
const ADD_SLIDER_CURVE = Math.log(0.2) / Math.log(0.5); // p=0.5 -> 20%가 되도록 역산한 지수 (≈2.3219)
const ADD_SLIDER_DEFAULT_PERCENT = 6; // 기존 기본값(16/256 ≈ 6%)과 감각을 맞춤
const COLOR_BASIS_QUANT_SHIFT = 3; // 8bit(256) >> 3 = 채널당 32단계로 양자화해서 안티앨리어싱 잡음 제거

// 🌟 추출한 색 중 "지금 팔레트에 새로 넣을 색"만 고른다 - 이미 추가된 커스텀 색이나 그 모드의 기본 팔레트에
// 있는 색은 뺀다. 실제 추가(processExtraction)와 프리셋 미리보기 썸네일이 같은 규칙을 쓰도록 공용 함수로 뺐다.
function baseColorsFor(mode) {
    return mode === 'uplace' ? uplaceColors
        : mode === 'noaplace' ? [...wplaceFreeColors, ...wplacePaidColors, ...noaplaceExtColors]
        : geopixelsColors;
}

export function filterNewCustomColors(extractedColors, mode, addedColors = []) {
    const baseColors = baseColorsFor(mode);
    const toHex = (rgb) => rgbToHex(...rgb);
    const taken = new Set([...addedColors.map(c => toHex(c.rgb)), ...baseColors.map(c => toHex(c.rgb))]);
    const fresh = [];
    extractedColors.forEach(rgb => {
        const hex = toHex(rgb);
        if (taken.has(hex)) return;
        taken.add(hex);
        fresh.push(rgb);
    });
    return fresh;
}

export class KMeansFeature {
    constructor() {
        this.colorBasis = 256; // 이미지가 아직 없을 때의 기본 상한
        this.imageBuckets = null; // 원본 이미지가 실제로 쓴 양자화 색상 버킷 집합
        this.liveMethod = null; // 'kmeans' | 'usage' - 버튼을 한 번 누른 뒤부터 슬라이더와 연동
        this.presetLinked = false; // 픽셀 아트 프리셋이 넣은 색에 연결된 상태 (그 색들은 다음 프리셋 때 함께 정리)
        this.liveUsePipeline = false; // 프리셋 연동 중엔 프리셋과 같이 셀 쉐이딩까지 거친 이미지에서 뽑는다
        this.exhausted = false; // 마지막 추출에서 목표만큼 못 뽑음 = 이 이미지에서 더 뽑을 색이 없음
        this.linkedCeiling = 0; // 프리셋 연동 중 슬라이더 100%에 해당하는 색 수 (프리셋이 뽑아낸 색 수)
        this.carryCeiling = 0; // 프리셋 연동을 직접 조작으로 넘겨받을 때 있던 색 수 - 100%가 그보다 작아 색이 빠지는 걸 막음
        this.requests = new Map(); // requestId -> 결과 처리 함수
        this.requestSeq = 0;
        this.syncing = false; // 슬라이더 맞추기 진행 중 (K-Means 결과 대기)
        this.syncQueued = false;
        this.syncTimer = null;
        this.imageToken = 0; // 이미지가 바뀔 때마다 증가 - 되돌리기 보관함(restoreStack) 무효화용
        this.restoreStack = []; // 슬라이더를 내리며 뺀 색 (다시 올리면 이것부터 되돌림)
        this.restoreKey = null;
        this.initEvents();
        this.initBusListeners();
    }

    // 채널당 32단계로 양자화한 버킷 키
    quantizeBucket(rgb) {
        const r = rgb[0] >> COLOR_BASIS_QUANT_SHIFT;
        const g = rgb[1] >> COLOR_BASIS_QUANT_SHIFT;
        const b = rgb[2] >> COLOR_BASIS_QUANT_SHIFT;
        return (r << 10) | (g << 5) | b;
    }

    // ── 슬라이더 위치(raw, 0~1000) <-> 퍼센트(0~100) 변환 (거듭제곱 곡선) ──
    rawToPercent(raw) {
        const p = Math.max(0, Math.min(1, raw / ADD_SLIDER_RAW_MAX));
        return Math.pow(p, ADD_SLIDER_CURVE) * 100;
    }

    percentToRaw(percent) {
        const p = Math.max(0, Math.min(1, percent / 100));
        return Math.round(Math.pow(p, 1 / ADD_SLIDER_CURVE) * ADD_SLIDER_RAW_MAX);
    }

    getAddSliderPercent() {
        if (!this.addSlider) return 0;
        return this.rawToPercent(parseInt(this.addSlider.value, 10));
    }

    // 슬라이더 100%가 가리키는 색 수. 보통은 원본 색 다양성, 픽셀 아트 프리셋 연동 중에는 프리셋이 뽑아낸 색 수
    // (셀 쉐이딩을 거친 이미지라 그 이상은 뽑을 색이 없다 - 슬라이더 전체 폭을 0~그 수에 써서 세밀하게 조절)
    getCountBasis() {
        if (this.presetLinked && this.linkedCeiling > 0) return this.linkedCeiling;
        return Math.max(this.colorBasis, this.carryCeiling);
    }

    // 현재 슬라이더 %가 가리키는 목표 개수 = 팔레트에 둘 자동 추출 색의 수 (0%면 0개)
    getAddSliderColorCount() {
        const percent = this.getAddSliderPercent();
        if (percent <= 0) return 0;
        const basis = this.getCountBasis();
        return Math.max(1, Math.min(basis, Math.round((percent / 100) * basis)));
    }

    // 슬라이더가 관리하는 색 = 자동 추출로 들어온 색 (autoRank가 붙은 색)
    getManagedColors() {
        return (state.addedColors || []).filter(c => Number.isFinite(c.autoRank));
    }

    updateAddSliderLabel() {
        if (this.addSliderVal) {
            const percent = Math.round(this.getAddSliderPercent());
            const count = this.getAddSliderColorCount();
            this.addSliderVal.textContent = t('unit_colors_percent', { percent, count });
        }
        this.updateSyncStatus();
    }

    updateSyncStatus() {
        const el = this.syncStatus;
        if (!el) return;
        const n = this.getManagedColors().length;
        const methodName = this.presetLinked ? t('label_kmeans_method_preset')
            : this.liveMethod === 'usage' ? t('label_kmeans_method_usage') : t('label_kmeans_method_kmeans');
        let text = '';
        if (this.syncing) text = t('msg_kmeans_syncing');
        else if (this.liveMethod) text = t('msg_kmeans_live', { method: methodName, n }) + (this.exhausted ? t('msg_kmeans_exhausted') : '');
        else if (n > 0) text = t('msg_kmeans_managed_idle', { n });
        el.textContent = text;
        el.classList.toggle('is-live', !!this.liveMethod);
        this.btnExtract?.classList.toggle('is-live', this.liveMethod === 'kmeans');
        this.btnUsageExtract?.classList.toggle('is-live', this.liveMethod === 'usage');
    }

    // 🌟 pureColorCounts(원본을 리사이즈/평탄화만 한, 디더링 전 상태의 색상별 사용량)를
    // 채널당 32단계로 양자화해서 "실제로 몇 종류의 색이 쓰였는지"를 센다.
    // 정확한 24비트 RGB 고유값을 그대로 세면 안티앨리어싱 때문에 수만 개까지 뻥튀기되므로 반드시 양자화가 필요.
    updateColorBasis() {
        const counts = state.pureColorCounts;
        if (!counts) { this.colorBasis = 256; this.imageBuckets = null; this.updateAddSliderLabel(); return; }

        const buckets = new Set();
        for (const hex in counts) {
            const r = parseInt(hex.slice(1, 3), 16);
            const g = parseInt(hex.slice(3, 5), 16);
            const b = parseInt(hex.slice(5, 7), 16);
            buckets.add(this.quantizeBucket([r, g, b]));
        }
        this.imageBuckets = buckets;
        this.colorBasis = Math.max(1, buckets.size);
        this.updateAddSliderLabel();
    }

    initEvents() {
        this.addSlider = document.getElementById('addSlider');
        this.addSliderVal = document.getElementById('addSliderVal');
        this.btnExtract = document.getElementById('btnKmeansExtract');
        this.btnUsageExtract = document.getElementById('btnUsageExtract');
        this.syncStatus = document.getElementById('kmeansSyncStatus');

        if (this.addSlider) {
            // 🌟 초기 슬라이더 위치를 기본 % 값에 대응하는 raw 위치로 세팅
            this.addSlider.value = this.percentToRaw(ADD_SLIDER_DEFAULT_PERCENT);
            this.addSlider.addEventListener('input', () => {
                this.clearAttention(); // 찾아서 조절하기 시작했으면 강조 끝
                this.updateAddSliderLabel();
            });
            // 손을 뗐을 때 연동 중이면 팔레트를 새 목표치에 맞춘다 (드래그 중엔 숫자만 갱신)
            this.addSlider.addEventListener('change', () => this.scheduleSync());
            this.updateAddSliderLabel();
        }

        // 🌟 +/- 미세 조정 버튼 (addSlider는 raw 위치가 아니라 %(%p 단위)로 조정)
        document.querySelectorAll('.adjust-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const targetId = e.target.getAttribute('data-target');
                const val = parseInt(e.target.getAttribute('data-val'), 10);
                const slider = document.getElementById(targetId);
                if (!slider) return;

                if (targetId === 'addSlider') {
                    const newPercent = Math.max(0, Math.min(100, this.getAddSliderPercent() + val));
                    slider.value = this.percentToRaw(newPercent);
                    this.updateAddSliderLabel();
                    this.scheduleSync();
                } else {
                    let newVal = parseInt(slider.value, 10) + val;
                    newVal = Math.max(slider.min, Math.min(slider.max, newVal));
                    slider.value = newVal;
                    slider.dispatchEvent(new Event('input')); // 숫자 라벨과 위치 즉시 갱신
                }
            });
        });

        // 버튼 = 이 방식으로 지금 목표치에 맞추고, 이후 슬라이더와 연동
        if (this.btnExtract) this.btnExtract.addEventListener('click', () => this.startLive('kmeans'));
        if (this.btnUsageExtract) this.btnUsageExtract.addEventListener('click', () => this.startLive('usage'));
    }

    initBusListeners() {
        eventBus.on('PALETTE_MODE_CHANGED', () => this.updateUI());
        eventBus.on('PALETTE_UPDATED', () => this.updateUI());
        // 재변환 없이 커스텀 팔레트 목록만 바뀐 경우(예: 미사용 색상 제거)에도 "자동 추가 색 N개" 표시 갱신
        eventBus.on('PALETTE_LIST_CHANGED', () => this.updateUI());

        eventBus.on('IMAGE_LOADED', () => {
            this.imageToken++;
            this.restoreStack = [];
            this.carryCeiling = 0;
        });

        // 🌟 [핵심] 변환이 끝날 때마다 영수증(colorCounts)을 보관해둡니다!
        eventBus.on('CONVERSION_COMPLETE', (payload) => {
            if (payload && payload.stats) {
                state.latestColorCounts = payload.stats.colorCounts;
                // 🌟 2번 영수증을 별도로 보관합니다!
                state.pureColorCounts = payload.stats.pureColorCounts;
                // 🌟 원본이 바뀔 때마다 "실질 색 다양성" 기준(colorBasis)도 다시 계산 -> addSlider의 %가 가리키는 실제 색상 수도 갱신
                this.updateColorBasis();
            } else if (payload && payload.imageData === null) {
                state.latestColorCounts = null;
                state.pureColorCounts = null;
                this.updateColorBasis();
            }
        });

        // 프리셋이 "최적화 기반 색 추가 N색" 단계를 실행할 때 - 한 번만 추가하는 예전 방식 그대로
        // (프리셋이 넣은 색은 프리셋이 따로 관리하므로 슬라이더 연동 대상이 아니다)
        // usePipeline: 원본 축소본 대신 리사이즈 → 색상 보정 → 셀 쉐이딩까지 거친 이미지에서 색을 뽑는다
        // linkSlider(픽셀 아트): 넣은 색을 이 슬라이더에 연결해서, 이후 슬라이더로 바로 늘리고 줄일 수 있게 한다
        eventBus.on('PRESET_KMEANS_ADD', ({ count, usePipeline, requestId, linkSlider }) => {
            this.requestExtraction({ colorCount: count, usePipeline: usePipeline === true },
                (colors) => linkSlider ? this.adoptPresetColors(colors) : this.processExtraction(colors), requestId);
        });
        // 다른 프리셋을 적용하면(프리셋 색이 정리되면) 프리셋 연동도 푼다
        eventBus.on('PRESET_ARTIFACTS_CLEARED', () => {
            if (!this.presetLinked) return;
            this.presetLinked = false;
            this.liveMethod = null;
            this.liveUsePipeline = false;
            this.restoreStack = [];
            this.exhausted = false;
            this.linkedCeiling = 0;
            this.updateAddSliderLabel();
        });
        eventBus.on('KMEANS_ATTENTION', () => this.focusSlider());

        eventBus.on('LANGUAGE_CHANGED', () => {
            this.updateAddSliderLabel();
            this.resetButtonLabels();
        });

        eventBus.on('KMEANS_EXTRACTION_COMPLETE', (payload) => {
            if (!payload || !payload.colors) return;
            const handler = this.requests.get(payload.requestId);
            if (!handler) return;
            this.requests.delete(payload.requestId);
            handler(payload.colors);
            if (this.requests.size === 0) this.resetButtonLabels();
        });

        eventBus.on('KMEANS_EXTRACTION_FAILED', (payload) => {
            const handler = this.requests.get(payload?.requestId);
            if (!handler) return;
            this.requests.delete(payload.requestId);
            handler(null);
            if (this.requests.size === 0) this.resetButtonLabels();
        });
    }

    resetButtonLabels() {
        if (this.requests.size > 0) return;
        if (this.btnExtract) this.btnExtract.textContent = t('btn_kmeans_extract');
        if (this.btnUsageExtract) this.btnUsageExtract.textContent = t('btn_usage_extract');
    }

    updateUI() {
        const mode = state.currentMode || 'geopixels';

        // 🌟 커스텀 색상을 지원 안 하는 모드(wplace 등)에서는 섹션 전체를 숨긴다
        const sectionGroup = document.getElementById('kmeans-section-group');
        if (sectionGroup) sectionGroup.style.display = supportsCustomColors(mode) ? '' : 'none';

        this.updateAddSliderLabel();
    }

    // ── 슬라이더 연동 ──
    startLive(method) {
        if (!state.originalImageData) { alert(t('msg_no_image_upload_first')); return; }
        if (method === 'usage' && !state.pureColorCounts) { alert(t('msg_convert_image_first')); return; }
        // 방식을 바꾸거나 프리셋 연동에서 직접 조작으로 넘어가면 되돌리기 보관함은 버린다
        if (this.liveMethod !== method || this.presetLinked) this.restoreStack = [];
        const wasPresetLinked = this.presetLinked;
        this.liveMethod = method;
        this.presetLinked = false;
        this.liveUsePipeline = false;
        this.exhausted = false;
        this.linkedCeiling = 0;
        // 프리셋 연동 중엔 슬라이더 눈금이 "프리셋 색 수" 기준이었다 - 기준이 원본 색 다양성으로 바뀌어도
        // 지금 색 수가 그대로 유지되도록 슬라이더 위치를 옮긴 뒤 이어서 조작하게 한다
        if (wasPresetLinked) {
            this.carryCeiling = this.getManagedColors().length;
            this.setSliderToCount(this.carryCeiling);
        }
        this.updateSyncStatus();
        this.sync();
    }

    scheduleSync() {
        if (!this.liveMethod) return;
        clearTimeout(this.syncTimer);
        this.syncTimer = setTimeout(() => this.sync(), 250);
    }

    // 팔레트의 자동 추출 색 개수를 슬라이더 목표치에 맞춘다
    sync() {
        if (!this.liveMethod || !supportsCustomColors(state.currentMode)) return;
        if (this.syncing) { this.syncQueued = true; return; }
        if (!state.addedColors) state.addedColors = [];

        const key = `${this.imageToken}|${state.resizeWidth}x${state.resizeHeight}|${this.liveMethod}|${this.liveUsePipeline}`;
        if (this.restoreKey !== key) { this.restoreStack = []; this.restoreKey = key; }

        const target = this.getAddSliderColorCount();
        const managed = this.getManagedColors();

        if (target < managed.length) {
            this.exhausted = false;
            this.removeLowestPriority(managed, managed.length - target);
            return;
        }
        let need = target - managed.length;
        if (need <= 0) { this.updateSyncStatus(); return; }

        // 1) 방금 슬라이더를 내리며 뺀 색이 있으면 그것부터 그대로 되돌린다
        const restored = [];
        const taken = this.takenHexes();
        while (need > 0 && this.restoreStack.length > 0) {
            const c = this.restoreStack.pop();
            const hex = rgbToHex(...c.rgb);
            if (taken.has(hex)) continue;
            taken.add(hex);
            restored.push({ ...c, count: 0 });
            need--;
        }
        if (restored.length) state.addedColors.push(...restored);

        // 2) 그래도 모자라면 새로 뽑는다 - 이미 있는 색은 그대로 둔 채 모자란 분량만
        if (need > 0 && this.liveMethod === 'usage') {
            const added = this.rankByUsage(need);
            this.appendManaged(added);
            this.exhausted = added.length < need;
            this.afterChange(restored.length + added.length > 0);
            return;
        }
        if (need > 0 && this.liveMethod === 'kmeans') {
            this.syncing = true;
            this.updateSyncStatus();
            this.requestExtraction({
                colorCount: need,
                fixedColors: (state.addedColors || []).map(c => c.rgb), // 이 색들은 고정 - 빈자리만 채운다
                usePipeline: this.liveUsePipeline
            }, (colors) => {
                this.syncing = false;
                let added = 0;
                if (colors) {
                    const fresh = filterNewCustomColors(colors, state.currentMode, state.addedColors).slice(0, need);
                    this.appendManaged(fresh);
                    added = fresh.length;
                }
                this.exhausted = !!colors && added < need;
                this.afterChange(restored.length + added > 0);
                if (this.syncQueued) { this.syncQueued = false; this.sync(); }
            });
            return;
        }
        this.afterChange(restored.length > 0);
    }

    takenHexes() {
        return new Set((state.addedColors || []).map(c => rgbToHex(...c.rgb)));
    }

    // 사용량 많은 순으로, 아직 팔레트에 없는 색을 count개
    rankByUsage(count) {
        const sorted = Object.entries(state.pureColorCounts || {})
            .sort((a, b) => b[1] - a[1])
            .map(([hex]) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]);
        return filterNewCustomColors(sorted, state.currentMode, state.addedColors).slice(0, count);
    }

    // 새 자동 추출 색을 우선순위를 매겨 넣는다 (들어오는 순서 = 중요한 순서)
    appendManaged(colors) {
        let rank = this.getManagedColors().reduce((m, c) => Math.max(m, c.autoRank), -1);
        colors.forEach(rgb => {
            const color = { id: Date.now() + Math.random(), rgb, count: 0, autoRank: ++rank, autoMethod: this.liveMethod };
            if (this.presetLinked) color.fromPreset = true; // 프리셋 연동 중에 늘린 색도 다음 프리셋 때 함께 정리
            state.addedColors.push(color);
        });
    }

    // 우선순위가 낮은 색(autoRank가 큰 색)부터 n개를 뺀다. 뺀 색은 되돌리기 보관함에 넣어둔다.
    removeLowestPriority(managed, n) {
        const victims = [...managed].sort((a, b) => b.autoRank - a.autoRank).slice(0, n);
        const victimSet = new Set(victims);
        state.addedColors = state.addedColors.filter(c => !victimSet.has(c));
        // 보관함은 "나중에 꺼낼 것이 위"가 되도록: 우선순위 높은(rank 작은) 색이 맨 위
        [...victims].sort((a, b) => b.autoRank - a.autoRank).forEach(c => this.restoreStack.push({ id: c.id, rgb: c.rgb, autoRank: c.autoRank, autoMethod: c.autoMethod, ...(c.fromPreset ? { fromPreset: true } : {}) }));

        // 지운 색의 HEX가 다른 색(기본 팔레트·남은 추가 색)과 겹치지 않을 때만 꺼둔 목록에서도 지운다
        const still = this.takenHexes();
        baseColorsFor(state.currentMode).forEach(c => still.add(rgbToHex(...c.rgb)));
        const removedHexes = new Set(victims.map(c => rgbToHex(...c.rgb)));
        state.disabledHexes = (state.disabledHexes || []).filter(h => !removedHexes.has(h) || still.has(h));

        // 한 픽셀이라도 쓰이던 색을 뺐으면 재변환, 전부 0px였으면 결과가 그대로라 목록만 갱신
        this.afterChange(victims.some(c => c.count > 0));
    }

    // needsReconvert: 활성 팔레트가 실제로 달라져서 다시 변환해야 하는지
    afterChange(needsReconvert) {
        this.updateSyncStatus();
        if (needsReconvert) eventBus.emit('PALETTE_STATE_REPLACED'); // 팔레트 목록 정렬·갱신 + 재변환
        else eventBus.emit('PALETTE_LIST_CHANGED');
    }

    // 워커에 색 추출을 요청하고, 결과가 오면 onResult(colors | null)
    requestExtraction(options, onResult, requestId = `km-${++this.requestSeq}`) {
        if (!state.originalImageData) {
            alert(t('msg_no_image_upload_first'));
            onResult(null);
            return;
        }
        this.requests.set(requestId, onResult);
        if (this.btnExtract) this.btnExtract.textContent = t('msg_extracting');

        const { usePipeline, ...rest } = options;
        eventBus.emit('REQUEST_KMEANS_EXTRACTION', {
            requestId,
            options: {
                kmeansUseOklab: true,
                kmeansChromaBoost: 1.5,
                ...rest,
                colorCount: parseInt(rest.colorCount, 10),
                usePipeline: usePipeline === true
            }
        });
    }

    // 🌟 [정리] core/state.js의 공용 유틸을 그대로 위임
    rgbToHex(rgbArray) {
        return rgbToHex(...rgbArray);
    }

    // ── 프리셋 연동 (픽셀 아트) ──
    // 프리셋이 뽑은 색을 우선순위(맡은 픽셀 많은 순)를 매겨 넣고, 슬라이더를 그 개수 위치로 옮겨 연동한다.
    adoptPresetColors(colors) {
        if (!colors || !supportsCustomColors(state.currentMode)) return;
        if (!state.addedColors) state.addedColors = [];
        this.liveMethod = 'kmeans';
        this.presetLinked = true;
        this.liveUsePipeline = true;
        this.restoreStack = [];
        this.restoreKey = null;

        const fresh = filterNewCustomColors(colors, state.currentMode, state.addedColors);
        this.appendManaged(fresh);
        this.exhausted = false;
        this.linkedCeiling = this.getManagedColors().length;
        this.setSliderToCount(this.linkedCeiling); // = 100%
        console.log(`[색 추출] 프리셋 색 ${fresh.length}개 추가, 슬라이더 연동`);
        eventBus.emit('PALETTE_UPDATED');
    }

    // 슬라이더 목표치가 정확히 n이 되는 위치로 옮긴다 (곡선 변환 반올림 때문에 근처를 조금 훑음)
    setSliderToCount(n) {
        if (!this.addSlider) return;
        const percent = Math.min(100, (n / this.getCountBasis()) * 100);
        const base = this.percentToRaw(percent);
        let best = base;
        for (let d = 0; d <= 30; d++) {
            const hit = [base - d, base + d].find(raw => {
                if (raw < 0 || raw > ADD_SLIDER_RAW_MAX) return false;
                this.addSlider.value = raw;
                return this.getAddSliderColorCount() === n;
            });
            if (hit !== undefined) { best = hit; break; }
        }
        this.addSlider.value = best;
        this.updateAddSliderLabel();
    }

    // 프리셋 적용 직후: 스마트 색상 추출 패널을 펼치고 슬라이더에 focus + 강조 애니메이션
    focusSlider() {
        const control = this.addSlider?.closest('.kmeans-control');
        if (!control) return;
        control.classList.add('kmeans-attention');
        control.dataset.hint = t('hint_kmeans_slider_attention');
        clearTimeout(this.attentionTimer);
        this.attentionTimer = setTimeout(() => this.clearAttention(), ATTENTION_MS);

        if (isMobileLayout()) {
            // 모바일: 스마트 색상 추출은 팔레트 탭에 같이 들어있다
            const section = control.closest('details.section-collapse');
            if (section && !section.open) section.open = true;
            pulseNavButton('sub-slot-palettes');
            return;
        }
        revealAndFocus(control, this.addSlider);
    }

    clearAttention() {
        clearTimeout(this.attentionTimer);
        const control = this.addSlider?.closest('.kmeans-control');
        if (!control || !control.classList.contains('kmeans-attention')) return;
        control.classList.remove('kmeans-attention');
        delete control.dataset.hint;
    }

    // 한 번에 추가만 하는 예전 방식 (프리셋용)
    processExtraction(extractedColors) {
        if (!extractedColors || !supportsCustomColors(state.currentMode)) return;
        if (!state.addedColors) state.addedColors = [];

        const fresh = filterNewCustomColors(extractedColors, state.currentMode, state.addedColors);
        fresh.forEach(rgb => state.addedColors.push({ id: Date.now() + Math.random(), rgb: rgb, count: 0 }));

        console.log(`[색 추출] ${fresh.length}개의 색상이 추가되었습니다.`);
        eventBus.emit('PALETTE_UPDATED');
    }
}
