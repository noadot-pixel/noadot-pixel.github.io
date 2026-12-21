// js/core/WorkerBridge.js
import { eventBus } from './EventBus.js';
import { state, hexToRgb } from './state.js';
import { buildConversionOptions } from './conversion-options.js';

export class WorkerBridge {
    constructor() {
        // 🌟 [복구] 잃어버린 메인 엔진(이미지 변환 워커) 부활!
        this.worker = new Worker(
            new URL(`../worker/image-worker.js?v=${Date.now()}`, import.meta.url), 
            { type: 'module' }
        );

        // 🌟 [유지] 새로 추가한 다운로드 전담 워커
        this.downloadWorker = new Worker(
            new URL(`../worker/download.js?v=${Date.now()}`, import.meta.url), 
            { type: 'module' }
        );

        this.conversionTimer = null;
        this.isWorkerBusy = false;
        this.hasPendingRequest = false;
        // 🌟 워커가 바쁠 때 들어온 색 추출 요청은 버리지 않고 줄 세워 뒀다가 끝나는 대로 돌린다
        // (예전엔 조용히 무시돼서 버튼이 "추출 중..."에 멈춘 채 남았음)
        this.kmeansQueue = [];

        // 🌟 [성능] state.originalImageData가 실제로 바뀐 시점만 추적해서,
        // 슬라이더 조작 등으로 발생하는 변환마다 전체 원본 픽셀 버퍼를 재전송하지 않도록 함.
        this.originalImageVersion = 0;
        this.workerCachedImageVersion = -1;

        this.initWorkerListeners();
        this.initBusListeners();
    }

    initWorkerListeners() {
        this.downloadWorker.onmessage = (e) => {
            const { status, blob, fileName, message } = e.data;
            if (status === 'success') {
                // 워커가 만들어준 파일을 다운로드 트리거
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = fileName;
                a.click();
                URL.revokeObjectURL(url);
            } else {
                alert("다운로드 처리 중 오류 발생: " + message);
            }
        };

        this.worker.onmessage = (e) => {
            const payload = e.data;
            const { type, status, message } = payload;

            if (status === 'error') {
                // 🌟 [레이어 기능] 외곽선 레이어 추출 실패는 메인 변환 실패와 다르게 처리한다.
                // REQUEST_OUTLINE_LAYER는 애초에 isWorkerBusy를 안 쓰는 별도 요청이라, 여기서
                // isWorkerBusy를 풀거나 화면을 원본으로 되돌리면 메인 변환 상태를 망가뜨린다.
                if (payload.requestType === 'extractOutline') {
                    eventBus.emit('OUTLINE_LAYER_FAILED', { layerId: payload.layerId, requestId: payload.requestId, message });
                    return;
                }
                // 색 추출 실패는 화면(변환 결과)을 건드릴 일이 아니다 - 요청한 쪽에만 알리고 다음 작업으로
                if (payload.requestType === 'extractKMeans') {
                    console.error(`[Worker Error] 색 추출 실패: ${message}`);
                    this.isWorkerBusy = false;
                    state.isConverting = false;
                    eventBus.emit('KMEANS_EXTRACTION_FAILED', { requestId: payload.requestId, message });
                    this.runNextQueuedJob();
                    return;
                }

                console.error(`[Worker Error] ${message}`);
                this.isWorkerBusy = false;
                state.isConverting = false;
                eventBus.emit('WORKER_ERROR', message);
                eventBus.emit('CONVERSION_COMPLETE', { imageData: state.originalImageData });
                return;
            }

            switch (type) {
                case 'conversionResult': 
                case 'conversionDone':
                    state.isConverting = false;
                    this.isWorkerBusy = false;
                    
                    // 🚨 [필수 복구 1] 뷰어(Viewer)가 에러를 뿜지 않도록 창고에 이미지 꼬박꼬박 저장!
                    state.originalConvertedData = payload.imageData;
                    state.latestConversionData = payload.imageData;

                    // 🌟 [유지] 워커가 보낸 stats(영수증) 포장해서 방송!
                    eventBus.emit('CONVERSION_COMPLETE', { 
                        imageData: payload.imageData,
                        stats: payload.stats 
                    });

                    // 🚀 [필수 복구 2] 워커가 바쁠 때 슬라이더를 움직여서 밀려있던 주문(Pending) 다시 돌리기!
                    this.runNextQueuedJob();
                    break;

                case 'kmeansExtractionResult':
                    state.isConverting = false;
                    this.isWorkerBusy = false;
                    eventBus.emit('KMEANS_EXTRACTION_COMPLETE', payload);
                    this.runNextQueuedJob();
                    break;

                case 'recommendationResult':
                    if (!payload.tags) payload.tags = [];
                    eventBus.emit('IMAGE_ANALYZED', payload);
                    break;

                // 🌟 [신규] 중복 색상 검사 팝업 전용 미리보기 결과.
                // 메인 화면/상태(state.latestConversionData, 팔레트 사용량 카운트 등)는
                // 절대 건드리지 않고 팝업에게만 결과를 전달한다.
                case 'previewConversionResult':
                    eventBus.emit('PALETTE_PREVIEW_READY', { imageData: payload.imageData, colorCounts: payload.colorCounts });
                    break;

                // 🌟 [레이어 기능] 외곽선 레이어 추출 결과 - 메인 변환 상태(isWorkerBusy 등)는 안 건드림
                case 'outlineResult':
                    eventBus.emit('OUTLINE_LAYER_READY', { layerId: payload.layerId, requestId: payload.requestId, imageData: payload.imageData });
                    break;
            }
        };

        this.worker.onerror = (err) => {
            console.error("Worker File Load Error:", err);
            this.isWorkerBusy = false;
            state.isConverting = false;
        };
    }

    initBusListeners() {
        eventBus.on('OPTION_CHANGED', () => this.triggerConversion());
        eventBus.on('BATCH_OPTION_CHANGED', () => this.triggerConversion());
        eventBus.on('PALETTE_UPDATED', () => this.triggerConversion());
        eventBus.on('IMAGE_LOADED', () => {
            this.originalImageVersion++; // 새 원본이 로드됐으니 다음 변환 때 워커 캐시를 갱신해야 함
            this.triggerConversion(true);
        });

        eventBus.on('MANUAL_CONVERSION_REQUEST', ({ imageData }) => {
            const message = this.packOptions();
            message.imageData = imageData;
            message.cacheOriginal = false; // 임시로 넘긴 이미지가 워커의 원본 캐시를 덮어쓰지 않도록 방지
            message.options.dithering = 'none';
            message.options.ditheringIntensity = 0;
            message.options.applyPattern = false;
            message.options.applyGradient = false;
            message.options.applyAspireDither = false;
            message.options.applyRefinement = false;
            message.options.celShading = { apply: false };
            
            state.isConverting = true;
            eventBus.emit('CONVERSION_START');
            this.worker.postMessage(message);
        });

        eventBus.on('REQUEST_KMEANS_EXTRACTION', (payload) => {
            if (!state.originalImageData) {
                eventBus.emit('KMEANS_EXTRACTION_FAILED', { requestId: payload?.requestId, message: 'no image' });
                return;
            }
            if (this.isWorkerBusy) { this.kmeansQueue.push(payload); return; }
            this.startKmeansExtraction(payload);
        });
        eventBus.on('REQUEST_DOWNLOAD_WORKER', (payload) => {
            this.downloadWorker.postMessage(payload);
        });

        // 🌟 [신규] 중복 색상 검사 팝업이 특정 색상들을 임시로 껐을 때의 결과만 미리 보고 싶을 때 사용.
        // 메인 변환 큐(isWorkerBusy/hasPendingRequest)와는 완전히 분리된 별도 요청이라
        // 팝업에서 체크박스를 연타해도 실제 화면/상태에는 아무 영향을 주지 않는다.
        eventBus.on('REQUEST_PALETTE_PREVIEW', (payload) => {
            if (!state.originalImageData) return;
            const message = this.packOptions();
            message.type = 'previewConvert';
            message.options.disabledHexes = payload.disabledHexes || [];
            this.worker.postMessage(message);
        });

        // 🌟 [레이어 기능] 외곽선 레이어 추출 - REQUEST_PALETTE_PREVIEW와 같은 패턴으로
        // isWorkerBusy/hasPendingRequest를 전혀 건드리지 않는 fire-and-forget 요청.
        // 이 요청이 가능한 시점엔(레이어 기능 쪽에서 latestConversionData 없으면 요청 자체를 안 보냄)
        // 이미 최소 한 번은 메인 변환이 끝난 뒤라, 워커의 cachedOriginal이 항상 준비돼 있어서
        // 원본 픽셀 버퍼를 다시 전송하지 않아도 된다.
        eventBus.on('REQUEST_OUTLINE_LAYER', ({ layerId, requestId, params, width, height }) => {
            if (!state.originalImageData) return;
            this.worker.postMessage({
                type: 'extractOutline',
                cacheOriginal: false,
                requestId,
                layerId,
                options: {
                    outlineParams: params,
                    scaleWidth: width,
                    scaleHeight: height
                }
            });
        });
    }

    // 워커 작업 하나가 끝날 때마다: 밀린 색 추출 요청 → 밀린 변환 요청 순으로 처리
    runNextQueuedJob() {
        if (this.isWorkerBusy) return;
        if (this.kmeansQueue.length > 0) {
            if (!state.originalImageData) {
                this.kmeansQueue.splice(0).forEach(p => eventBus.emit('KMEANS_EXTRACTION_FAILED', { requestId: p?.requestId, message: 'no image' }));
            } else {
                this.startKmeansExtraction(this.kmeansQueue.shift());
                return;
            }
        }
        if (this.hasPendingRequest) {
            this.hasPendingRequest = false;
            this.triggerConversion(true);
        }
    }

    startKmeansExtraction(payload) {
        // 🌟 [핵심 변경] 무조건 1번(원본 이미지)을 보냅니다.
        const targetData = state.originalImageData;
        state.isConverting = true;
        this.isWorkerBusy = true;

        // 🌟 워커가 2번(리사이즈) 상태로 만들 수 있도록 현재 사이즈 옵션 동봉!
        const { usePipeline, ...extractOptions } = payload.options || {};
        const kmeansOptions = {
            ...extractOptions,
            scaleWidth: state.resizeWidth,
            scaleHeight: state.resizeHeight,
            resizeMode: state.resizeMode || 'average'
        };
        // 🌟 [프리셋] 리사이즈 → 색상 보정 → (켜져 있으면) 셀 쉐이딩까지 거친 이미지에서 색을 뽑게 한다
        if (usePipeline) kmeansOptions.pipelineOptions = buildConversionOptions(state);

        this.worker.postMessage({
            type: 'extractKMeans',
            requestId: payload.requestId,
            imageData: targetData,
            options: kmeansOptions
        });
    }

    triggerConversion(immediate = false) {
        if (!state.originalImageData) return;

        if (this.isWorkerBusy) {
            this.hasPendingRequest = true;
            return; 
        }

        if (this.conversionTimer) {
            clearTimeout(this.conversionTimer);
            this.conversionTimer = null;
        }

        const perform = () => {
            this.isWorkerBusy = true; 
            state.isConverting = true;
            eventBus.emit('CONVERSION_START');
            this.worker.postMessage(this.packOptions());
        };

        if (immediate) {
            perform();
        } else {
            this.conversionTimer = setTimeout(perform, 100);
        }
    }

    packOptions() {
        // 🌟 [성능] 원본이 바뀌었을 때만 픽셀 버퍼를 실어 보내고,
        // 옵션(슬라이더 등)만 바뀐 변환은 가벼운 메시지만 전송해서 워커의 캐시본을 재사용한다.
        const needsImage = this.workerCachedImageVersion !== this.originalImageVersion;
        if (needsImage) this.workerCachedImageVersion = this.originalImageVersion;

        const message = {
            type: 'convert',
            options: buildConversionOptions(state)
        };

        if (needsImage) {
            message.imageData = state.originalImageData;
            message.cacheOriginal = true;
        }

        return message;
    }
}