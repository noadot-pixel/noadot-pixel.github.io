// js/features/06-palettes/logic.js
import { eventBus } from '../../core/EventBus.js';
import { state, t, supportsCustomColors } from '../../core/state.js'; // 🌟 번역 함수 수입!
import { parsePaletteLink, initPaletteMessaging, hexToRgb } from '../../core/palette-link.js';
import { PaletteSelectorUI } from './ui.js';
import { geopixelsColors, wplaceFreeColors, wplacePaidColors, uplaceColors, bplaceColors, threeplaceColors, noaplaceExtColors } from '../../data/palettes.js';
import { DuplicateCheckModal } from './duplicate-check-ui.js';

// 🌟 마지막으로 쓰던 팔레트 모드를 언어 설정과 같은 방식(localStorage)으로 기억합니다.
const PALETTE_MODE_STORAGE_KEY = 'noadot-palette-mode';
const VALID_PALETTE_MODES = ['geopixels', 'wplace', 'uplace', 'bplace', '3place', 'noaplace'];
const LOW_USAGE_STORAGE_KEY = 'noadot-low-usage-threshold';
const MERGE_CHECKBOX_IDS = ['useWplaceInGeopixels', 'useUplaceInGeopixels', 'useBplaceInGeopixels', 'useThreeplaceInGeopixels', 'useNoaplaceInGeopixels'];
const MODE_LABELS = { geopixels: 'GeoPixels', wplace: 'Wplace', uplace: 'Youplace', bplace: 'Bplace', '3place': '3Place', noaplace: 'NoaPlace' };

export class PaletteSelectorFeature {
    constructor() {
        this.ui = new PaletteSelectorUI();

        if (!state.paletteViewMode) state.paletteViewMode = 'list';
        if (!state.paletteSortMode) state.paletteSortMode = 'added';
        if (!state.addedColors) state.addedColors = [];

        this.initEvents();
        this.initBusListeners();

        // 🌟 [신규] 중복 색상 검사 팝업 - "최종 결정" 시 팔레트 새로고침 + 재변환 트리거
        this.dupCheckModal = new DuplicateCheckModal(() => {
            this.refresh();
            eventBus.emit('PALETTE_UPDATED');
        });

        const savedMode = localStorage.getItem(PALETTE_MODE_STORAGE_KEY);
        this.setMode(VALID_PALETTE_MODES.includes(savedMode) ? savedMode : 'geopixels');
        this.updatePlaceholders(); // 🌟 초기 placeholder 번역 세팅

        // 🌟 다른 사이트에서 "계정 색 목록"을 담은 링크로 열었으면 그 팔레트를 바로 적용 (core/palette-link.js)
        this.applyPaletteLinkFromUrl();
        window.addEventListener('hashchange', () => this.applyPaletteLinkFromUrl());
        // 색이 많아 링크가 너무 길면, 열어준 페이지가 JSON 메시지로 보낼 수도 있다
        initPaletteMessaging((payload, origin) => {
            const result = this.applyPaletteLink(payload);
            if (result) this.showLinkNotice({ ...result, from: origin });
            return result;
        });
    }

    applyPaletteLinkFromUrl() {
        const link = parsePaletteLink();
        if (!link) return null;
        const result = this.applyPaletteLink(link);
        if (result) this.showLinkNotice(result);
        return result;
    }

    // 링크의 팔레트 적용: 모드 전환 → (exact면) 합치기 해제 → 기본 팔레트에 없는 색은 추가 색으로,
    // 목록에 없는 기본 색은 비활성화. 원래 있던 추가 색/비활성 목록은 링크 내용으로 갈아끼운다.
    applyPaletteLink(link) {
        if (link.mode) {
            if (link.match === 'exact') {
                MERGE_CHECKBOX_IDS.forEach(id => {
                    const el = document.getElementById(id);
                    if (el && el.checked) {
                        el.checked = false;
                        el.dispatchEvent(new Event('change', { bubbles: true }));
                    }
                });
            }
            const select = document.getElementById('paletteModeSelect');
            if (select) select.value = link.mode;
            if (state.currentMode !== link.mode) this.setMode(link.mode);
        }
        const mode = state.currentMode;
        if (!link.hexes.length) return { mode, total: 0, added: 0, disabled: 0, skipped: 0 };

        const base = this.getBasePaletteHexes();
        const listed = new Set(link.hexes);
        const outside = link.hexes.filter(h => !base.has(h));
        const extra = supportsCustomColors(mode) ? outside : [];
        const now = Date.now();
        state.addedColors = extra.map((hex, i) => ({ id: now + i, rgb: hexToRgb(hex), count: 0 }));

        // 기본 팔레트 색이 하나도 없는 목록(= 추가 색만 보낸 경우)이면 기본 색은 건드리지 않는다
        const touchesBase = link.hexes.length > outside.length;
        state.disabledHexes = link.match === 'exact' && touchesBase ? [...base].filter(h => !listed.has(h)) : [];

        eventBus.emit('PALETTE_STATE_REPLACED');
        return { mode, total: link.hexes.length, added: extra.length, disabled: state.disabledHexes.length, skipped: outside.length - extra.length };
    }

    showLinkNotice(r) {
        document.querySelector('.palette-link-toast')?.remove();
        const toast = document.createElement('div');
        toast.className = 'palette-link-toast';
        toast.setAttribute('role', 'status');
        let text = t('msg_palette_link_applied', { site: MODE_LABELS[r.mode] || r.mode });
        if (r.total) text += t('msg_palette_link_counts', { total: r.total, added: r.added, disabled: r.disabled });
        if (r.skipped) text += t('msg_palette_link_skipped', { count: r.skipped });
        if (r.from) {
            let host = r.from;
            try { host = new URL(r.from).host || r.from; } catch { /* origin이 'null'인 경우 등 */ }
            text += t('msg_palette_link_from', { host });
        }
        toast.textContent = text;
        const close = document.createElement('button');
        close.type = 'button';
        close.textContent = '✕';
        close.setAttribute('aria-label', t('btn_close_generic'));
        close.addEventListener('click', () => toast.remove());
        toast.appendChild(close);
        document.body.appendChild(toast);
        setTimeout(() => toast.classList.add('is-hiding'), 8000);
        setTimeout(() => toast.remove(), 8600);
    }

    // 🌟 동적으로 placeholder 글자 번역하기
    updatePlaceholders() {
        const addHex = document.getElementById('addHex');
        if (addHex) addHex.placeholder = t('ph_hex');
    }

    // 🌟 [피드백 반영] 현재 모드의 "기본 제공" 색상 HEX 목록 - 커스텀 색상 추가(붙여넣기/수동 입력) 시
    // 이미 기본 팔레트에 있는 색까지 커스텀으로 중복 추가되는 걸 막는 데 쓴다. (geopixels 팔레트
    // 전체를 복사해서 붙여넣으면, 이미 기본 제공 중인 색까지 전부 커스텀 목록에 또 들어가서
    // "내가 실제로 몇 개를 추가했는지" 세기 힘들어진다는 피드백)
    getBasePaletteHexes() {
        const mode = state.currentMode;
        let colors = [];
        if (mode === 'geopixels') {
            colors = [...geopixelsColors];
            if (state.useWplaceInGeopixels) colors = colors.concat(wplaceFreeColors, wplacePaidColors);
            if (state.useUplaceInGeopixels) colors = colors.concat(uplaceColors);
            if (state.useBplaceInGeopixels) colors = colors.concat(bplaceColors);
            if (state.useThreeplaceInGeopixels) colors = colors.concat(threeplaceColors);
            if (state.useNoaplaceInGeopixels) colors = colors.concat(wplaceFreeColors, wplacePaidColors, noaplaceExtColors);
        } else if (mode === 'wplace') {
            colors = [...wplaceFreeColors, ...wplacePaidColors];
        } else if (mode === 'uplace') {
            colors = [...uplaceColors];
        } else if (mode === 'bplace') {
            colors = [...bplaceColors];
        } else if (mode === '3place') {
            colors = [...threeplaceColors];
        } else if (mode === 'noaplace') {
            colors = [...wplaceFreeColors, ...wplacePaidColors, ...noaplaceExtColors];
        }
        return new Set(colors.map(c => this.ui.rgbToHex(...c.rgb).toUpperCase()));
    }

    extractColorsFromMessyText(text) {
        const extracted = [];
        let processingText = text;

        // ① HEX 싹쓸이 (#이 있든 없든, 6자리 영문/숫자 추출)
        const hexRegex = /(?:#|0x)?([a-fA-F0-9]{6})\b/g;
        let match;
        while ((match = hexRegex.exec(processingText)) !== null) {
            const hex = match[1];
            extracted.push([
                parseInt(hex.substring(0, 2), 16),
                parseInt(hex.substring(2, 4), 16),
                parseInt(hex.substring(4, 6), 16)
            ]);
        }

        // HEX로 빨아들인 부분은 공백으로 지워서 아래 RGB 숫자와 안 겹치게 만듭니다.
        processingText = processingText.replace(hexRegex, ' ');

        // ② 남은 텍스트에서 숫자만 싹쓸이해서 RGB(3개 1세트)로 묶기
        const numRegex = /\d+/g;
        const nums = [];
        while ((match = numRegex.exec(processingText)) !== null) {
            nums.push(parseInt(match[0], 10));
        }

        for (let i = 0; i < nums.length - 2; i += 3) {
            // 과거 매뉴얼의 345 같은 오타를 방지하기 위해 0~255로 가둬버립니다.
            const r = Math.max(0, Math.min(255, nums[i]));
            const g = Math.max(0, Math.min(255, nums[i+1]));
            const b = Math.max(0, Math.min(255, nums[i+2]));
            extracted.push([r, g, b]);
        }

        return extracted;
    }

    initEvents() {
        const toggleAllCustomBtn = document.getElementById('toggleAllCustomBtn');
        if (toggleAllCustomBtn) {
            toggleAllCustomBtn.addEventListener('click', () => {
                if (!state.addedColors || state.addedColors.length === 0) return;

                const customHexes = state.addedColors.map(c => this.ui.rgbToHex(...c.rgb).toUpperCase());
                const allDisabled = customHexes.every(hex => state.disabledHexes.includes(hex));

                if (allDisabled) {
                    state.disabledHexes = state.disabledHexes.filter(hex => !customHexes.includes(hex));
                } else {
                    customHexes.forEach(hex => {
                        if (!state.disabledHexes.includes(hex)) state.disabledHexes.push(hex);
                    });
                }
                
                this.refresh();
                eventBus.emit('PALETTE_UPDATED');
            });
        }
        
        this.ui.paletteContainer.addEventListener('toggleAllColors', (e) => {
            const colors = e.detail; 
            const hexes = colors.map(c => this.ui.rgbToHex(...c.rgb).toUpperCase());
            
            const anyDisabled = hexes.some(hex => state.disabledHexes.includes(hex));
            if (anyDisabled) state.disabledHexes = state.disabledHexes.filter(hex => !hexes.includes(hex));
            else hexes.forEach(hex => { if (!state.disabledHexes.includes(hex)) state.disabledHexes.push(hex); });
            
            this.refresh();
            eventBus.emit('PALETTE_UPDATED'); 
        });

        this.ui.paletteContainer.addEventListener('toggleSingleColor', (e) => {
            const hex = e.detail.toUpperCase();
            if (state.disabledHexes.includes(hex)) state.disabledHexes = state.disabledHexes.filter(h => h !== hex);
            else state.disabledHexes.push(hex);
            
            this.refresh();
            eventBus.emit('PALETTE_UPDATED'); 
        });

        const modeSelect = document.getElementById('paletteModeSelect');
        if (modeSelect) {
            modeSelect.addEventListener('change', (e) => {
                this.setMode(e.target.value);
            });
        }

        const useWplaceCheckbox = document.getElementById('useWplaceInGeopixels');
        if (useWplaceCheckbox) {
            useWplaceCheckbox.checked = state.useWplaceInGeopixels || false;
            useWplaceCheckbox.addEventListener('change', (e) => {
                state.useWplaceInGeopixels = e.target.checked;
                this.refresh();
                eventBus.emit('PALETTE_UPDATED'); // 엔진아 다시 칠해라!
            });
        }

        const addHexInput = document.getElementById('addHex');
        if (addHexInput) {
            addHexInput.addEventListener('paste', (e) => {
                // 클립보드에서 유저가 복사한 지저분한 텍스트 원본 가져오기
                const pastedText = (e.clipboardData || window.clipboardData).getData('text');
                
                // 청소기 가동!
                const colors = this.extractColorsFromMessyText(pastedText);
                
                if (colors.length > 0) {
                    e.preventDefault(); // 글자가 입력칸에 그대로 복사되는 것을 막음 (깔끔!)

                    // 🌟 [피드백 반영] 기본 팔레트 전체를 복사해서 붙여넣어도, 이미 기본 제공 중인 색은
                    // 커스텀으로 또 추가되지 않도록 제외
                    const basePaletteHexes = this.getBasePaletteHexes();
                    let addedCount = 0, skippedBaseCount = 0;
                    colors.forEach(rgb => {
                        const hex = this.ui.rgbToHex(...rgb).toUpperCase();
                        if (basePaletteHexes.has(hex)) { skippedBaseCount++; return; }
                        const exists = state.addedColors.some(c => this.ui.rgbToHex(...c.rgb).toUpperCase() === hex);
                        // 중복이 아니면 팔레트에 쏙쏙 집어넣기
                        if (!exists) {
                            state.addedColors.push({ id: Date.now() + Math.random(), rgb: rgb, count: 0 });
                            addedCount++;
                        }
                    });

                    if (addedCount > 0 || skippedBaseCount > 0) {
                        console.log(`🧹 스마트 붙여넣기로 ${addedCount}개의 색상을 추가했습니다! (기본 팔레트와 겹쳐서 제외된 색: ${skippedBaseCount}개)`);
                    }
                    // 🌟 실제로 추가된 색이 있을 때만 재변환 - 전부 기본 팔레트와 겹쳐서 하나도 안 늘었다면
                    // 활성 팔레트가 그대로이므로 재변환해봤자 결과가 똑같다 (removeUnusedColorsBtn과 같은 이유)
                    if (addedCount > 0) {
                        this.sortAndRefresh();
                        eventBus.emit('PALETTE_UPDATED');
                    }
                }
            });
        }

        const addColorBtn = document.getElementById('addColorBtn');
        if (addColorBtn) {
            addColorBtn.addEventListener('click', () => {
                const hexInput = document.getElementById('addHex').value.trim();
                let finalRgb = null;

                if (hexInput) {
                    const cleanHex = hexInput.startsWith('#') ? hexInput : '#' + hexInput;
                    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(cleanHex);
                    if (result) finalRgb = [parseInt(result[1], 16), parseInt(result[2], 16), parseInt(result[3], 16)];
                } else {
                    const r = parseInt(document.getElementById('addR').value) || 0;
                    const g = parseInt(document.getElementById('addG').value) || 0;
                    const b = parseInt(document.getElementById('addB').value) || 0;
                    finalRgb = [Math.max(0, Math.min(255, r)), Math.max(0, Math.min(255, g)), Math.max(0, Math.min(255, b))];
                }

                if (finalRgb) {
                    const hex = this.ui.rgbToHex(...finalRgb).toUpperCase();
                    // 🌟 [피드백 반영] 수동 입력도 똑같이, 이미 기본 팔레트에 있는 색이면 중복으로 추가하지 않음
                    const isBaseColor = this.getBasePaletteHexes().has(hex);
                    const exists = isBaseColor || state.addedColors.some(c => this.ui.rgbToHex(...c.rgb).toUpperCase() === hex);
                    if (!exists) {
                        state.addedColors.push({ id: Date.now(), rgb: finalRgb, count: 0 });

                        document.getElementById('addHex').value = '';
                        ['addR', 'addG', 'addB'].forEach(id => document.getElementById(id).value = '');

                        this.sortAndRefresh();
                        eventBus.emit('PALETTE_UPDATED');
                    } else if (isBaseColor) {
                        alert(t('msg_color_already_in_base') || '이미 기본 팔레트에 있는 색상입니다.');
                    }
                }
            });
        }

        this.ui.customPaletteContainer.addEventListener('removeCustomColor', (e) => {
            const hexToRemove = e.detail;
            state.addedColors = state.addedColors.filter(c => this.ui.rgbToHex(...c.rgb) !== hexToRemove);
            state.disabledHexes = state.disabledHexes.filter(h => h !== hexToRemove);
            this.refresh(); 
            eventBus.emit('PALETTE_UPDATED');
        });

        const resetBtn = document.getElementById('resetAddedColorsBtn');
        if (resetBtn) {
            resetBtn.addEventListener('click', () => {
                // 🌟 다국어 텍스트 적용!
                if (confirm(t('msg_confirm_reset_custom'))) {
                    state.addedColors = [];
                    this.refresh();
                    eventBus.emit('PALETTE_UPDATED');
                }
            });
        }

        // 🌟 [신규] 미사용 색상 일괄 제거 - 최근 변환 결과에서 count가 0인(=한 번도 안 쓰인) 커스텀 색만 골라냄
        const removeUnusedBtn = document.getElementById('removeUnusedColorsBtn');
        if (removeUnusedBtn) {
            removeUnusedBtn.addEventListener('click', () => {
                const unused = (state.addedColors || []).filter(c => !c.count);
                if (unused.length === 0) {
                    alert(t('msg_no_unused_colors'));
                    return;
                }
                if (!confirm(t('msg_confirm_remove_unused', { count: unused.length }))) return;

                state.addedColors = state.addedColors.filter(c => c.count);
                this.pruneDisabledHexes(unused);

                this.refresh();
                this.updateLowUsagePreview();
                // 🌟 [피드백 반영] 여기서 지우는 색은 전부 count===0(직전 변환에서 단 한 픽셀도 매칭된 적
                // 없는 색)이라, 활성 팔레트에서 빼도 다른 픽셀의 최근접색 판정은 절대 안 바뀐다(이미 모든
                // 픽셀에게 "진 후보"였던 색을 치워봤자 "이긴 색"들의 승패에는 영향이 없음). 그런데도
                // PALETTE_UPDATED를 쏘면 WorkerBridge가 전체 재변환을 돌려서, 큰 이미지에서는 결과가
                // 똑같은데 로딩만 길어지는 낭비가 있었음. 재변환이 필요 없는 가벼운 전용 이벤트로 교체 -
                // addedColors 목록 자체를 참조하는 UI(외곽선 드롭다운, K-Means 슬라이더 최대치)는
                // PALETTE_LIST_CHANGED로도 그대로 갱신된다.
                eventBus.emit('PALETTE_LIST_CHANGED');
            });
        }

        // 🌟 [신규] 사용량 N px 이하 색 일괄 제거 - 최근 변환 결과에서 count가 N 이하인 추가 색만 골라냄
        const lowInput = document.getElementById('lowUsageThreshold');
        const lowBtn = document.getElementById('removeLowUsageBtn');
        if (lowInput) {
            const saved = parseInt(localStorage.getItem(LOW_USAGE_STORAGE_KEY), 10);
            if (saved > 0) lowInput.value = saved;
            lowInput.addEventListener('input', () => {
                const n = this.getLowUsageThreshold();
                if (n) localStorage.setItem(LOW_USAGE_STORAGE_KEY, String(n));
                this.updateLowUsagePreview();
            });
            lowInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') lowBtn?.click(); });
        }
        if (lowBtn) {
            lowBtn.addEventListener('click', () => {
                const n = this.getLowUsageThreshold();
                if (!n) { lowInput?.focus(); return; }
                // 사용량은 변환이 한 번 끝나야 생긴다 - 그 전에 누르면 전부 0으로 보여서 다 지워지는 걸 막는다
                if (!state.latestColorCounts) { alert(t('msg_convert_image_first')); return; }

                const targets = (state.addedColors || []).filter(c => (c.count || 0) <= n);
                if (targets.length === 0) { alert(t('msg_no_low_usage_colors', { n })); return; }
                if (!confirm(t('msg_confirm_remove_low_usage', { n, count: targets.length }))) return;

                const removeSet = new Set(targets);
                state.addedColors = state.addedColors.filter(c => !removeSet.has(c));
                this.pruneDisabledHexes(targets);

                this.refresh();
                this.updateLowUsagePreview();
                // 한 픽셀이라도 쓰이던 색을 뺐으면 그 픽셀들은 다른 색으로 다시 매칭돼야 하므로 재변환,
                // 전부 0px였으면 결과가 그대로라 목록만 갱신 (미사용 제거와 같은 이유)
                eventBus.emit(targets.some(c => c.count > 0) ? 'PALETTE_UPDATED' : 'PALETTE_LIST_CHANGED');
            });
        }

        // 🌟 ⋯ 메뉴(파일 · 초기화): 항목을 누르거나 바깥을 누르면 닫는다
        const paletteMenu = document.getElementById('paletteMenu');
        if (paletteMenu) {
            paletteMenu.addEventListener('click', (e) => {
                if (e.target.closest('.palette-menu-item')) paletteMenu.open = false;
            });
            document.addEventListener('click', (e) => {
                if (paletteMenu.open && !paletteMenu.contains(e.target)) paletteMenu.open = false;
            });
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape' && paletteMenu.open) {
                    paletteMenu.open = false;
                    paletteMenu.querySelector('summary')?.focus();
                }
            });
        }

        const sortSelect = document.getElementById('paletteSortSelect');
        if (sortSelect) {
            sortSelect.addEventListener('change', (e) => {
                state.paletteSortMode = e.target.value;
                this.sortAndRefresh();
            });
        }

        const viewListBtn = document.getElementById('viewListBtn');
        const viewGridBtn = document.getElementById('viewGridBtn');
        
        const updateViewMode = (mode) => {
            state.paletteViewMode = mode;
            if (mode === 'list') {
                viewListBtn?.classList.add('active');
                viewGridBtn?.classList.remove('active');
            } else {
                viewGridBtn?.classList.add('active');
                viewListBtn?.classList.remove('active');
            }
            this.refresh();
        };

        viewListBtn?.addEventListener('click', () => updateViewMode('list'));
        viewGridBtn?.addEventListener('click', () => updateViewMode('grid'));

        const exportBtn = document.getElementById('exportPaletteBtn');
        if (exportBtn) {
            exportBtn.addEventListener('click', () => {
                const data = JSON.stringify(state.addedColors);
                const blob = new Blob([data], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `noadot-custom-palette-${Date.now()}.json`;
                a.click();
            });
        }

        const importBtn = document.getElementById('importPaletteBtn');
        const fileInput = document.getElementById('paletteUpload');
        if (importBtn && fileInput) {
            importBtn.addEventListener('click', () => fileInput.click());
            fileInput.addEventListener('change', (e) => {
                const file = e.target.files[0];
                if (!file) return;
                const reader = new FileReader();
                
                reader.onload = (event) => {
                    try {
                        const parsed = JSON.parse(event.target.result);
                        if (Array.isArray(parsed)) {
                            if (parsed.length > 0 && Array.isArray(parsed[0])) {
                                state.addedColors = parsed.map((rgbArr, index) => ({
                                    id: Date.now() + index,
                                    rgb: rgbArr,
                                    count: 0
                                }));
                            } else if (parsed.length > 0 && parsed[0].rgb) {
                                state.addedColors = parsed;
                            }
                            this.sortAndRefresh();
                            eventBus.emit('PALETTE_UPDATED');
                        }
                    } catch (err) {
                        alert(t('msg_invalid_palette_json')); // 🌟 다국어 텍스트 적용!
                    }
                };
                reader.readAsText(file);
                fileInput.value = '';
            });
        }

        const useUplaceChk = document.getElementById('useUplaceInGeopixels');
        if (useUplaceChk) {
            useUplaceChk.checked = state.useUplaceInGeopixels || false;
            useUplaceChk.addEventListener('change', (e) => {
                state.useUplaceInGeopixels = e.target.checked;
                this.refresh();
                eventBus.emit('PALETTE_UPDATED');
            });
        }

        const useBplaceChk = document.getElementById('useBplaceInGeopixels');
        if (useBplaceChk) {
            useBplaceChk.checked = state.useBplaceInGeopixels || false;
            useBplaceChk.addEventListener('change', (e) => {
                state.useBplaceInGeopixels = e.target.checked;
                this.refresh();
                eventBus.emit('PALETTE_UPDATED');
            });
        }

        const useThreeplaceChk = document.getElementById('useThreeplaceInGeopixels');
        if (useThreeplaceChk) {
            useThreeplaceChk.checked = state.useThreeplaceInGeopixels || false;
            useThreeplaceChk.addEventListener('change', (e) => {
                state.useThreeplaceInGeopixels = e.target.checked;
                this.refresh();
                eventBus.emit('PALETTE_UPDATED');
            });
        }

        const useNoaplaceChk = document.getElementById('useNoaplaceInGeopixels');
        if (useNoaplaceChk) {
            useNoaplaceChk.checked = state.useNoaplaceInGeopixels || false;
            useNoaplaceChk.addEventListener('change', (e) => {
                state.useNoaplaceInGeopixels = e.target.checked;
                this.refresh();
                eventBus.emit('PALETTE_UPDATED');
            });
        }

        // 🌟 [신규] 자동 정렬 토글
        const chkAutoSort = document.getElementById('chkAutoSort');
        if (chkAutoSort) {
            chkAutoSort.checked = state.autoSortCustom || false;
            chkAutoSort.addEventListener('change', (e) => {
                state.autoSortCustom = e.target.checked;
                this.sortAndRefresh(); // 이제 sortAndRefresh() 안에서 refresh()까지 함께 처리됨
            });
        }

    }

    initBusListeners() {

        // 🌟 [신규] .you 파일 업로드처럼, 다른 기능이 팔레트 모드를 강제로 전환해야 할 때 사용
        eventBus.on('FORCE_PALETTE_MODE', (mode) => {
            if (VALID_PALETTE_MODES.includes(mode)) this.setMode(mode);
        });

        eventBus.on('LANGUAGE_CHANGED', () => {
            this.updatePlaceholders();
            this.refresh();
        });
        
        // 🌟 언어가 바뀔 때마다 입력창 텍스트 새로고침
        eventBus.on('LANGUAGE_CHANGED', () => this.updatePlaceholders());

        eventBus.on('CONVERSION_COMPLETE', (payload) => {
            if (payload.stats && payload.stats.colorCounts) {
                const counts = payload.stats.colorCounts; 
                state.latestColorCounts = counts;

                state.addedColors.forEach(color => {
                    const hex = this.ui.rgbToHex(...color.rgb);
                    color.count = counts[hex] || 0;
                });

                if (state.paletteSortMode === 'count') this.sortAndRefresh();
                else this.refresh();
                this.updateLowUsagePreview();
            }
        });
        // 재변환 없이 목록만 바뀐 경우(미사용 제거, 슬라이더로 안 쓰이던 자동 추출 색 빼기 등) 화면 목록도 갱신
        eventBus.on('PALETTE_LIST_CHANGED', () => { this.refresh(); this.updateLowUsagePreview(); });
        eventBus.on('LANGUAGE_CHANGED', () => this.updateLowUsagePreview());

        // 🌟 [정리] add/match 실제 처리는 07-kmeans/logic.js가 this.pendingTask로 담당함.
        // 여기서는 절대 설정되지 않는 state.pendingKmeansAction을 검사하는 죽은 분기가 있었어서 제거하고,
        // kmeans 쪽이 state.addedColors/disabledHexes를 바꾼 뒤 화면만 새로고침.
        eventBus.on('KMEANS_EXTRACTION_COMPLETE', (payload) => {
            if (!payload || !payload.colors) return;

            this.sortAndRefresh(); // sortAndRefresh()가 refresh()까지 함께 처리
            eventBus.emit('PALETTE_UPDATED');
        });

        // 프리셋 적용처럼 다른 기능이 추가 색상/비활성 목록을 통째로 갈아끼운 뒤 화면을 맞출 때
        eventBus.on('PALETTE_STATE_REPLACED', () => {
            this.sortAndRefresh();
            eventBus.emit('PALETTE_UPDATED');
        });
    }

    sortAndRefresh() {
        if (!state.addedColors) return;
        const mode = state.paletteSortMode || 'added';
        
        state.addedColors.sort((a, b) => {
            // 🌟 [자동 정렬 ON] 비활성화된 색상은 무슨 일이 있어도 최하단으로 유배 보냅니다!
            if (state.autoSortCustom) {
                const aHex = this.ui.rgbToHex(...a.rgb).toUpperCase();
                const bHex = this.ui.rgbToHex(...b.rgb).toUpperCase();
                const aDisabled = state.disabledHexes?.includes(aHex) ? 1 : 0;
                const bDisabled = state.disabledHexes?.includes(bHex) ? 1 : 0;

                // 둘의 활성화 상태가 다르면, 비활성화(1)된 녀석을 뒤로 보냄
                if (aDisabled !== bDisabled) {
                    return aDisabled - bDisabled; 
                }
            }

            // 활성화 상태가 같으면 유저가 선택한 정렬 방식에 따름
            if (mode === 'bright') {
                const lumA = 0.299 * a.rgb[0] + 0.587 * a.rgb[1] + 0.114 * a.rgb[2];
                const lumB = 0.299 * b.rgb[0] + 0.587 * b.rgb[1] + 0.114 * b.rgb[2];
                return lumB - lumA;
            } else if (mode === 'count') {
                return (b.count || 0) - (a.count || 0);
            } else if (mode === 'r') return b.rgb[0] - a.rgb[0];
            else if (mode === 'g') return b.rgb[1] - a.rgb[1];
            else if (mode === 'b') return b.rgb[2] - a.rgb[2];
            else {
                // 'added' (추가순) 일 때는 고유 ID를 비교해서 원본 순서를 유지합니다.
                return a.id - b.id;
            }
        });

        // 🌟 [버그 수정] 이름과 달리 정렬만 하고 화면을 갱신하지 않아서, 색상 추가/정렬 변경/
        // 팔레트 불러오기 직후 화면에 즉시 반영되지 않던 문제를 고쳤습니다.
        this.refresh();
    }

    refresh() { this.ui.renderPalettes(); }

    // 지운 추가 색의 HEX를 disabledHexes에서도 치운다.
    // 🌟 [버그 수정] 지운 HEX가 기본 제공 팔레트 색과 우연히 겹치면, 무조건 지울 경우 꺼둔 기본 색이 함께
    // 다시 켜지던 문제가 있었음. 남아있는 색(기본 팔레트 전체 + 남은 추가 색)이 그 HEX를 더 이상
    // 하나도 안 쓸 때만 disabledHexes에서 지운다.
    pruneDisabledHexes(removedColors) {
        const removedHexes = new Set(removedColors.map(c => this.ui.rgbToHex(...c.rgb)));
        const stillExistingHexes = new Set([
            ...geopixelsColors, ...wplaceFreeColors, ...wplacePaidColors, ...uplaceColors, ...bplaceColors, ...threeplaceColors, ...noaplaceExtColors
        ].map(c => this.ui.rgbToHex(...c.rgb)));
        (state.addedColors || []).forEach(c => stillExistingHexes.add(this.ui.rgbToHex(...c.rgb)));
        state.disabledHexes = (state.disabledHexes || []).filter(h => !removedHexes.has(h) || stillExistingHexes.has(h));
    }

    getLowUsageThreshold() {
        const n = parseInt(document.getElementById('lowUsageThreshold')?.value, 10);
        return Number.isFinite(n) && n > 0 ? n : 0;
    }

    // "지금 기준으로 몇 개가 지워지는지" 미리 보여준다
    updateLowUsagePreview() {
        const el = document.getElementById('lowUsagePreview');
        if (!el) return;
        const n = this.getLowUsageThreshold();
        if (!state.latestColorCounts || !n || !(state.addedColors || []).length) { el.textContent = ''; return; }
        const count = state.addedColors.filter(c => (c.count || 0) <= n).length;
        el.textContent = t('desc_low_usage_preview', { n, count });
        el.classList.toggle('has-targets', count > 0);
    }

    setMode(mode) {
        state.currentMode = mode;
        localStorage.setItem(PALETTE_MODE_STORAGE_KEY, mode);
        this.ui.updateDisplay(mode);
        this.refresh();
        eventBus.emit('PALETTE_MODE_CHANGED', mode);
        eventBus.emit('PALETTE_UPDATED');
    }
}