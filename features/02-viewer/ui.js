// js/features/image-viewer/ui.js
import { state, t } from '../../core/state.js';

export class ImageViewerUI {
    constructor() {
        // 🌟 2. 새 HTML 뼈대(viewer.html)에 맞춰 ID 이름표 갱신!
        this.container = document.getElementById('canvas-container'); // 옛날: convertedCanvasContainer
        this.canvas = document.getElementById('main-canvas');         // 옛날: convertedCanvas
        
        // 캔버스를 무사히 찾았을 때만 붓(ctx)을 쥐어줍니다.
        if (this.canvas) {
            this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
            this.ctx.imageSmoothingEnabled = false;
        }

        this.chkSharpResizing = document.getElementById('chkSharpResizing');
        this.placeholder = document.getElementById('placeholder-ui');
        this.zoomDisplay = document.getElementById('zoomLevelDisplay');
        this.loadingIndicator = document.getElementById('loading-indicator');
        
        this.toolbar = null;
        this.resetBtn = null;
        this.eyedropperBtn = null;
        this.compareBtn = null;
        this.centerBtn = null;
        this.pixelInfoBox = null;

        this.zoomTextSpan = null;
        this.zoomInBtn = null;
        this.zoomOutBtn = null;

        this.lastConvertedData = null; 
        
        this.injectCanvasStyles();
        this.createPixelInfoBox();
        this.createColorPopup();

        this.resetBtn = document.getElementById('btnResetAll');
        this.eyedropperBtn = document.getElementById('btnEyedropper');
        this.compareBtn = document.getElementById('btnViewOriginal');
        this.centerBtn = document.getElementById('btnRecenter');
        this.downloadBtn = document.getElementById('btnDownload');
        this.chkViewOriginalResized = document.getElementById('chkViewOriginalResized');
    }

    createPixelInfoBox() {
        if (this.pixelInfoBox) return;
        this.pixelInfoBox = document.createElement('div');
        this.pixelInfoBox.id = 'pixel-info-box';
        Object.assign(this.pixelInfoBox.style, {
            position: 'fixed',
            background: 'rgba(30, 30, 30, 0.9)',
            color: '#fff',
            padding: '8px 12px',
            borderRadius: '6px',
            fontSize: '12px',
            fontFamily: 'Consolas, monospace',
            pointerEvents: 'none', 
            zIndex: '10001',
            display: 'none',
            whiteSpace: 'pre',
            boxShadow: '0 4px 15px rgba(0,0,0,0.4)',
            border: '1px solid #555',
            lineHeight: '1.5'
        });
        document.body.appendChild(this.pixelInfoBox);
    }

    // 🌟 [신규] 변환 이미지를 꾹 누르면 뜨는 색상 정보 팝업. 누르는 동안엔 손가락/커서를 따라가며
    // 색을 고를 수 있고, 손을 떼면 그 자리에 고정되어 HEX/RGB 값을 복사할 수 있다.
    createColorPopup() {
        if (this.colorPopup) return;
        const el = document.createElement('div');
        el.className = 'pixel-color-popup';
        el.innerHTML = `
            <div class="pcp-header">
                <span class="pcp-swatch"></span>
                <span class="pcp-title"></span>
                <button type="button" class="pcp-close">✕</button>
            </div>
            <div class="pcp-row">
                <span class="pcp-label">HEX</span>
                <code class="pcp-value" data-field="hex"></code>
                <button type="button" class="pcp-copy" data-copy="hex"></button>
            </div>
            <div class="pcp-row">
                <span class="pcp-label">RGB</span>
                <code class="pcp-value" data-field="rgb"></code>
                <button type="button" class="pcp-copy" data-copy="rgb"></button>
            </div>
            <div class="pcp-meta"></div>
            <div class="pcp-hint"></div>
        `;
        document.body.appendChild(el);
        this.colorPopup = el;
        this.colorPopupData = null;

        el.addEventListener('click', async (e) => {
            if (e.target.closest('.pcp-close')) {
                this.hideColorPopup();
                return;
            }
            const copyBtn = e.target.closest('.pcp-copy');
            if (!copyBtn || !this.colorPopupData) return;

            const text = copyBtn.dataset.copy === 'rgb' ? this.colorPopupData.rgbText : this.colorPopupData.hex;
            const ok = await this.copyText(text);
            copyBtn.textContent = ok ? t('msg_copied') : '✕';
            copyBtn.classList.toggle('is-copied', ok);
            clearTimeout(copyBtn._resetTimer);
            copyBtn._resetTimer = setTimeout(() => {
                copyBtn.textContent = t('btn_copy');
                copyBtn.classList.remove('is-copied');
            }, 1200);
        });
    }

    async copyText(text) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch {
            // http 등 보안 컨텍스트가 아니면 Clipboard API가 없으므로 구식 방법으로 대체
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            let ok = false;
            try { ok = document.execCommand('copy'); } catch { ok = false; }
            ta.remove();
            return ok;
        }
    }

    // info: { x, y, r, g, b, hex, transparent, count } / pinned: 손을 뗀 뒤 고정 상태인지
    showColorPopup(info, clientX, clientY, { pinned = false, preferAbove = false } = {}) {
        const el = this.colorPopup;
        if (!el) return;

        const rgbText = `${info.r}, ${info.g}, ${info.b}`;
        this.colorPopupData = { hex: info.hex, rgbText };

        el.querySelector('.pcp-swatch').style.backgroundColor = info.transparent ? 'transparent' : info.hex;
        el.querySelector('.pcp-title').textContent = info.transparent ? t('label_transparent_pixel') : info.hex;
        el.querySelector('[data-field="hex"]').textContent = info.hex;
        el.querySelector('[data-field="rgb"]').textContent = rgbText;
        el.querySelectorAll('.pcp-copy').forEach(btn => {
            if (!btn.classList.contains('is-copied')) btn.textContent = t('btn_copy');
        });

        let meta = `${t('label_pixel_pos')} ${info.x}, ${info.y}`;
        if (info.count > 0) meta += ` · ${t('label_pixel_usage')} ${info.count.toLocaleString()}px`;
        el.querySelector('.pcp-meta').textContent = meta;
        el.querySelector('.pcp-hint').textContent = t('hint_release_to_pin');

        el.classList.toggle('is-transparent', !!info.transparent);
        el.classList.toggle('is-pinned', pinned);
        el.classList.add('is-visible');
        this.positionColorPopup(clientX, clientY, preferAbove);
    }

    pinColorPopup() {
        if (this.colorPopup) this.colorPopup.classList.add('is-pinned');
    }

    hideColorPopup() {
        if (!this.colorPopup) return;
        this.colorPopup.classList.remove('is-visible', 'is-pinned');
        this.colorPopupData = null;
    }

    isColorPopupPinned() {
        return !!this.colorPopup && this.colorPopup.classList.contains('is-pinned');
    }

    // 손가락/커서에 가리지 않게 옆에 띄우되, 화면 밖으로 나가면 반대쪽으로 뒤집고 끝에 붙인다
    positionColorPopup(clientX, clientY, preferAbove) {
        const el = this.colorPopup;
        const margin = 8, offset = 18;
        const w = el.offsetWidth, h = el.offsetHeight;
        const vw = window.innerWidth, vh = window.innerHeight;

        let left = clientX + offset;
        if (left + w + margin > vw) left = clientX - offset - w;

        let top = preferAbove ? clientY - offset - h : clientY + offset;
        if (preferAbove && top < margin) top = clientY + offset;
        if (!preferAbove && top + h + margin > vh) top = clientY - offset - h;

        el.style.left = Math.max(margin, Math.min(left, vw - w - margin)) + 'px';
        el.style.top = Math.max(margin, Math.min(top, vh - h - margin)) + 'px';
    }

    toggleImageSmoothing(isSharp) {
        if (!this.canvas) return;

        this.canvas.style.imageRendering = isSharp ? 'pixelated' : 'auto';

        this.ctx.imageSmoothingEnabled = !isSharp; 
        this.ctx.mozImageSmoothingEnabled = !isSharp;
        this.ctx.webkitImageSmoothingEnabled = !isSharp;
        this.ctx.msImageSmoothingEnabled = !isSharp;
    }

    toggleEyedropperState(isActive) {
        if (!this.eyedropperBtn) return;
        if (isActive) {
            this.eyedropperBtn.style.background = '#007bff';
            this.eyedropperBtn.style.color = '#fff';
            this.eyedropperBtn.style.borderColor = '#007bff';
            this.eyedropperBtn.style.filter = 'none';
            this.container.style.cursor = 'crosshair';
        } else {
            this.eyedropperBtn.style.background = 'rgba(255, 255, 255, 0.95)';
            this.eyedropperBtn.style.color = '#000';
            this.eyedropperBtn.style.borderColor = '#999';
            this.eyedropperBtn.style.filter = 'grayscale(100%)';
            this.container.style.cursor = 'grab';
        }
    }

    updatePixelInfo(show, x, y, colorData = null, event = null) {
        if (!show || !this.pixelInfoBox) {
            if(this.pixelInfoBox) this.pixelInfoBox.style.display = 'none';
            return;
        }
        if (colorData && event) {
            const { r, g, b, hex } = colorData;
            const colorCircle = `<span style="display:inline-block; width:10px; height:10px; background:${hex}; border-radius:50%; border:1px solid #fff; margin-right:5px;"></span>`;
            this.pixelInfoBox.innerHTML = `${colorCircle} <b>${hex}</b>\nRGB: ${r}, ${g}, ${b}\nPOS: ${x}, ${y}`;
            this.pixelInfoBox.style.display = 'block';
            this.pixelInfoBox.style.left = (event.clientX + 20) + 'px';
            this.pixelInfoBox.style.top = (event.clientY + 20) + 'px';
        }
    }

    injectCanvasStyles() {
        if (!this.container) return;
        this.container.style.position = 'relative';
        this.container.style.overflow = 'hidden'; 
        this.container.style.cursor = 'grab';
        
        this.canvas.style.position = 'absolute';
        this.canvas.style.top = '50%';
        this.canvas.style.left = '50%';
        this.canvas.style.transform = 'translate(-50%, -50%)'; 
        this.canvas.style.transformOrigin = 'center center';
        this.canvas.style.transition = 'transform 0.1s ease-out';
        this.canvas.style.maxWidth = 'none';
        this.canvas.style.maxHeight = 'none';

        if (this.placeholder) {
            this.placeholder.style.position = 'absolute';
            this.placeholder.style.top = '50%';
            this.placeholder.style.left = '50%';
            this.placeholder.style.transform = 'translate(-50%, -50%)';
            this.placeholder.style.width = '100%'; 
            this.placeholder.style.textAlign = 'center';
            this.placeholder.style.pointerEvents = 'none'; 
        }
    }

    updateCanvas(imageData) {
        if (!imageData) return;
        this.lastConvertedData = imageData; 

        this.canvas.width = imageData.width;
        this.canvas.height = imageData.height;

        if (this.chkSharpResizing) {
            this.toggleImageSmoothing(this.chkSharpResizing.checked);
        }

        this.ctx.putImageData(imageData, 0, 0);

        if (state.originalImageData) {
            this.canvas.style.width = `${state.originalImageData.width}px`;
            this.canvas.style.height = `${state.originalImageData.height}px`;
        } else {
            this.canvas.style.width = `${imageData.width}px`;
            this.canvas.style.height = `${imageData.height}px`;
        }
        
        if (this.chkSharpResizing) {
            this.canvas.style.imageRendering = this.chkSharpResizing.checked ? 'pixelated' : 'auto';
        }
        
        this.showCanvas();
    }

    updateTransform(zoom, x, y) {
        if (this.canvas) {
            this.canvas.style.transform = `translate(calc(-50% + ${x}px), calc(-50% + ${y}px)) scale(${zoom / 100})`;
        }
        
        if (this.zoomTextSpan) {
            this.zoomTextSpan.textContent = `${Math.round(zoom)}%`;
        }
    }

    setGrabbing(isGrabbing) {
        if (this.container.style.cursor === 'crosshair') return;
        if (this.container) {
            this.container.style.cursor = isGrabbing ? 'grabbing' : 'grab';
            this.canvas.style.transition = isGrabbing ? 'none' : 'transform 0.1s ease-out';
        }
    }

    showOriginalImage() {
        if (state.originalImageData) {
            this.canvas.width = state.originalImageData.width;
            this.canvas.height = state.originalImageData.height;

            // [방어 코드] 원본 이미지를 보여줄 때도 Smoothing 설정을 적용하여 뭉개짐 방지
            if (this.chkSharpResizing) {
                this.toggleImageSmoothing(this.chkSharpResizing.checked);
            }

            this.ctx.putImageData(state.originalImageData, 0, 0);
            this.canvas.style.width = `${state.originalImageData.width}px`;
            this.canvas.style.height = `${state.originalImageData.height}px`;
        }
    }

    // 🌟 [신규] "리사이징된 사이즈를 기준으로 원본 색상으로 보기" - 팔레트 매칭/디더링 없이
    // 리사이즈만 거친 원본 색상 그대로를, 변환 결과와 같은 화면 크기(원본 표시 크기)로 보여준다.
    showOriginalResizedImage(resizedImageData) {
        if (!resizedImageData) { this.showOriginalImage(); return; }

        this.canvas.width = resizedImageData.width;
        this.canvas.height = resizedImageData.height;

        if (this.chkSharpResizing) {
            this.toggleImageSmoothing(this.chkSharpResizing.checked);
        }

        this.ctx.putImageData(resizedImageData, 0, 0);
        // 🌟 변환 결과 미리보기와 같은 방식: 캔버스 버퍼는 작아도, 표시 크기는 원본 크기 그대로 유지해서
        // 같은 자리에서 비교할 수 있도록 함 (showConvertedImage와 동일한 관례)
        if (state.originalImageData) {
            this.canvas.style.width = `${state.originalImageData.width}px`;
            this.canvas.style.height = `${state.originalImageData.height}px`;
        }
    }

    showConvertedImage() {
        // [버그 수정] 로컬 변수보다 전역 변수(최신 렌더링 값)를 우선적으로 꺼내오도록 수정
        const targetData = state.latestConversionData || this.lastConvertedData;
        
        if (targetData) {
            this.canvas.width = targetData.width;
            this.canvas.height = targetData.height;
            this.lastConvertedData = targetData; // 최신화
            
            // [방어 코드] 캔버스 사이즈가 바뀌면 초기화되는 Smoothing 설정을 다시 잡아줌
            if (this.chkSharpResizing) {
                this.toggleImageSmoothing(this.chkSharpResizing.checked);
            }

            this.ctx.putImageData(targetData, 0, 0);
            if (state.originalImageData) {
                this.canvas.style.width = `${state.originalImageData.width}px`;
                this.canvas.style.height = `${state.originalImageData.height}px`;
            }
        }
    }

    showCanvas() {
        this.canvas.style.display = 'block';
        
        // [핵심 해결] 안내 문구를 !important로 강제 삭제하고 상태 클래스 부여
        if (this.placeholder) {
            this.placeholder.style.setProperty('display', 'none', 'important');
        }
        if (this.container) {
            this.container.style.cursor = 'grab';
            this.container.classList.add('has-image'); 
        }
        
        if (this.toolbar) this.toolbar.style.display = 'flex';
        if (this.zoomDisplay) this.zoomDisplay.style.display = 'flex';
    }

    showPlaceholder() {
        this.canvas.style.display = 'none';
        
        // [핵심 해결] 이미지가 지워지면 안내 문구를 강제로 다시 노출
        if (this.placeholder) {
            this.placeholder.style.setProperty('display', 'flex', 'important'); 
            this.placeholder.style.flexDirection = 'column';
            this.placeholder.style.alignItems = 'center';
            this.placeholder.style.justifyContent = 'center';
        }
        if (this.container) {
            this.container.style.cursor = 'default';
            this.container.classList.remove('has-image');
        }
        
        if (this.toolbar) this.toolbar.style.display = 'none';
        if (this.zoomDisplay) this.zoomDisplay.style.display = 'none';
        
        this.updatePixelInfo(false);
    }

    toggleLoading(show) {
        if (this.loadingIndicator) {
            this.loadingIndicator.style.display = show ? 'block' : 'none';
        }
        if (!show && (this.lastConvertedData || state.originalImageData)) {
            if (this.toolbar) this.toolbar.style.display = 'flex';
        }
    }
}