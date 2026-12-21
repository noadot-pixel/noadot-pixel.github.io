import { eventBus } from '../../core/EventBus.js';
import { state, t } from '../../core/state.js';
import { pickUploadSafeScale, UPLOAD_MAX_WIDTH } from '../../core/upload-safe-scale.js';
import { ImageResizerUI } from './ui.js';

// 🌟 마지막으로 쓰던 조절 방식(픽셀/비율)을 언어, 팔레트 설정과 같은 방식(localStorage)으로 기억합니다.
const SCALE_MODE_STORAGE_KEY = 'noadot-scale-mode';
const VALID_SCALE_MODES = ['pixel', 'ratio'];

export class ImageResizerFeature {
    constructor() {
        this.ui = new ImageResizerUI();

        // UI 요소 연결
        this.algoRadios = document.querySelectorAll('input[name="resizeAlgo"]');
        this.modeSelect = document.getElementById('scaleModeSelect');
        this.pixelControls = document.getElementById('pixel-scale-controls');
        this.ratioControls = document.getElementById('ratio-scale-controls');

        this.pixelSlider = document.getElementById('pixelWidthSlider');
        this.pixelSliderVal = document.getElementById('pixelSliderValue');
        this.widthInput = document.getElementById('scaleWidth');
        this.heightInput = document.getElementById('scaleHeight');

        this.ratioSlider = document.getElementById('scaleSlider');
        this.ratioValue = document.getElementById('scaleValue');

        this.exportSlider = document.getElementById('exportScaleSlider');
        this.exportValue = document.getElementById('exportScaleValue');
        this.uploadSafeGroup = document.getElementById('uploadSafeGroup');
        this.uploadSafeCheck = document.getElementById('chkUploadSafe');
        this.uploadSafeNote = document.getElementById('uploadSafeNote');

        this.initEvents();
        this.initBusListeners();

        // 저장된 조절 방식을 복원 (없거나 유효하지 않으면 기본값 유지)
        const savedScaleMode = localStorage.getItem(SCALE_MODE_STORAGE_KEY);
        if (VALID_SCALE_MODES.includes(savedScaleMode)) {
            this.applyScaleMode(savedScaleMode);
        }

        // 초기 실행 시 데이터가 이미 있다면 표시
        if (state.originalImageData) {
            this.resetToImage(state.originalImageData);
        }
    }

    // 🌟 조절 방식(픽셀/비율) 화면 전환 + 상태/저장까지 한 번에 처리
    applyScaleMode(mode) {
        state.scaleMode = mode;
        if (this.modeSelect) this.modeSelect.value = mode;
        if (mode === 'pixel') {
            if (this.pixelControls) this.pixelControls.style.display = 'block';
            if (this.ratioControls) this.ratioControls.style.display = 'none';
        } else {
            if (this.pixelControls) this.pixelControls.style.display = 'none';
            if (this.ratioControls) this.ratioControls.style.display = 'block';
        }
        localStorage.setItem(SCALE_MODE_STORAGE_KEY, mode);
    }

    // 🌟 이미지를 새로 읽었을 때 모든 수치를 리셋하는 핵심 함수
    resetToImage(imgData) {
        const { width, height } = imgData;
        
        // 1. 픽셀 슬라이더 리셋
        if (this.pixelSlider) {
            this.pixelSlider.max = width; 
            this.pixelSlider.value = width; 
            this.pixelSliderVal.textContent = `${width}px`;
        }

        // 2. 비율 슬라이더 리셋 (1:1 상태로)
        if (this.ratioSlider) {
            this.ratioSlider.value = 1;
            if (this.ratioValue) this.ratioValue.textContent = '1:1 비율';
        }

        // 3. 숫자 입력 칸 리셋
        if (this.widthInput) this.widthInput.value = width;
        if (this.heightInput) this.heightInput.value = height;

        this.ui.updateOriginalStats(width, height);
        this.updateStateAndConvert();
    }

    initEvents() {
        // 1. 알고리즘 선택 이벤트
        this.algoRadios.forEach(radio => {
            radio.addEventListener('change', (e) => {
                if (e.target.checked) {
                    state.resizeMode = e.target.value;
                    this.updateStateAndConvert();
                }
            });
        });

        // 🌟 [복구 1] 조절 방식 드롭다운 이벤트 (픽셀 vs 비율 화면 전환 + 기억)
        if (this.modeSelect) {
            this.modeSelect.addEventListener('change', (e) => {
                this.applyScaleMode(e.target.value);
            });
        }

        // 3. 픽셀 슬라이더 조절 이벤트
        this.pixelSlider.addEventListener('input', (e) => {
            const newWidth = parseInt(e.target.value, 10);
            this.pixelSliderVal.textContent = `${newWidth}px`;
            this.widthInput.value = newWidth;
            
            if (state.originalImageData) {
                const ratio = state.originalImageData.height / state.originalImageData.width;
                this.heightInput.value = Math.floor(newWidth * ratio);
                this.updateStateAndConvert();
            }
        });

        // 4. 숫자 직접 입력 이벤트
        this.widthInput.addEventListener('change', () => {
            let val = parseInt(this.widthInput.value, 10);
            if (state.originalImageData && val > state.originalImageData.width) {
                val = state.originalImageData.width; // 원본보다 크게 입력 방지
            }
            this.widthInput.value = val;
            this.pixelSlider.value = val;
            this.pixelSliderVal.textContent = `${val}px`;
            
            if (state.originalImageData) {
                const ratio = state.originalImageData.height / state.originalImageData.width;
                this.heightInput.value = Math.floor(val * ratio);
            }
            this.updateStateAndConvert();
        });

        this.heightInput.addEventListener('change', () => {
            let val = parseInt(this.heightInput.value, 10);
            if (state.originalImageData && val > state.originalImageData.height) {
                val = state.originalImageData.height; // 원본보다 크게 입력 방지
            }
            this.heightInput.value = val;
            
            if (state.originalImageData) {
                // 이번에는 높이를 기준으로 너비를 역산합니다.
                const ratio = state.originalImageData.width / state.originalImageData.height;
                const calculatedWidth = Math.floor(val * ratio);
                
                this.widthInput.value = calculatedWidth;
                
                // 너비 슬라이더와 텍스트도 계산된 너비값으로 동기화!
                this.pixelSlider.value = calculatedWidth;
                this.pixelSliderVal.textContent = `${calculatedWidth}px`;
            }
            this.updateStateAndConvert();
        });

        // 비율 단위 슬라이더 이벤트 1:N 방식
        if (this.ratioSlider) {
            this.ratioSlider.addEventListener('input', (e) => {
                const divisor = parseInt(e.target.value, 10);
                
                // 표기 변경: "1:N 비율"
                if (this.ratioValue) {
                    this.ratioValue.textContent = `1:${divisor} 비율`;
                }

                if (state.originalImageData) {
                    // 1:N 비율로 이미지 축소 계산 (최소값 1 보장)
                    const newWidth = Math.max(1, Math.floor(state.originalImageData.width / divisor));
                    const newHeight = Math.max(1, Math.floor(state.originalImageData.height / divisor));
                    
                    this.widthInput.value = newWidth;
                    this.heightInput.value = newHeight;
                    
                    // 🌟 픽셀 슬라이더에도 해당 크기를 전달하여 동기화!
                    if (this.pixelSlider) {
                        this.pixelSlider.value = newWidth;
                        this.pixelSliderVal.textContent = `${newWidth}px`;
                    }
                    
                    this.updateStateAndConvert();
                }
            });
        }

        if (this.exportSlider) {
            this.exportSlider.addEventListener('input', (e) => {
                const val = parseInt(e.target.value, 10);
                this.exportValue.textContent = `${val}x`;
                state.exportScale = val; 
                this.updateUploadSafeUI();
            });
        }

        if (this.uploadSafeCheck) {
            this.uploadSafeCheck.addEventListener('change', (e) => {
                state.exportUploadSafe = e.target.checked;
                this.updateUploadSafeUI();
            });
        }
    }

    initBusListeners() {
        // 🌟 이미지가 새로 업로드되면 리셋 함수 실행!
        eventBus.on('IMAGE_LOADED', () => {
            if (state.originalImageData) {
                this.resetToImage(state.originalImageData);
            }
        });

        // 변환 완료 시 전광판 업데이트
        eventBus.on('CONVERSION_COMPLETE', (payload) => {
            if (payload.stats) {
                this.ui.updateStatsDisplay(payload.stats);
            }
            this.updateUploadSafeUI();
        });
        eventBus.on('LANGUAGE_CHANGED', () => this.updateUploadSafeUI());
    }

    // 🌟 "업로드용 화질 보존": 출력 배율 2x 이상일 때만 보이고, 켜면 실제로 저장될 배율/크기를 알려준다
    updateUploadSafeUI() {
        if (!this.uploadSafeGroup) return;
        const requested = parseInt(state.exportScale, 10) || 1;
        this.uploadSafeGroup.hidden = requested < 2;
        if (this.uploadSafeCheck) this.uploadSafeCheck.checked = !!state.exportUploadSafe;
        if (!this.uploadSafeNote) return;

        const img = state.latestConversionData;
        if (requested < 2 || !state.exportUploadSafe || !img) {
            this.uploadSafeNote.textContent = '';
            return;
        }
        const scale = pickUploadSafeScale(img.width, requested);
        const params = { scale, w: img.width * scale, h: img.height * scale, max: UPLOAD_MAX_WIDTH };
        let key = 'msg_upload_safe_aligned';
        if (scale % 8 !== 0) key = img.width * 8 > UPLOAD_MAX_WIDTH ? 'msg_upload_safe_too_wide' : 'msg_upload_safe_raise';
        if (img.width > UPLOAD_MAX_WIDTH) key = 'msg_upload_safe_over_max';
        this.uploadSafeNote.textContent = t(key, params);
    }

    updateStateAndConvert() {
        state.resizeWidth = parseInt(this.widthInput.value, 10) || 120;
        state.resizeHeight = parseInt(this.heightInput.value, 10) || 120;
        const checkedRadio = document.querySelector('input[name="resizeAlgo"]:checked');
        state.resizeMode = checkedRadio ? checkedRadio.value : 'average';
        
        eventBus.emit('OPTION_CHANGED');
    }
}