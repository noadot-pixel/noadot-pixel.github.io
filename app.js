import { ComponentLoader } from './core/ComponentLoader.js';
import { WorkerBridge } from './core/WorkerBridge.js';

import { setLanguage, currentLang, updateDOMTranslations } from './core/state.js';

import { MobileManager } from './core/mobile/mobile.js';

import { ImageViewerFeature } from './features/02-viewer/logic.js';
import { ImageUploaderFeature } from './features/03-uploader/logic.js';
import { ImageResizerFeature } from './features/04-resizer/logic.js';
import { ConversionOptionsFeature } from './features/05-color-engine/logic.js';
import { PaletteSelectorFeature } from './features/06-palettes/logic.js';
import { KMeansFeature } from './features/07-kmeans/logic.js';
import { CommentFeature } from './features/09-comments/logic.js';
import { LayersFeature } from './features/11-layers/logic.js';
import { PresetFeature } from './features/12-presets/logic.js';
import { initCollapsibleSections } from './core/collapsible-sections.js';

class NoaDotApp {
    constructor() {
        console.log("🚀 NoaDot v7 그랜드 리메이크 가동 준비 중...");
        this.initAppShell();
    }

    async initAppShell() {
        const root = document.getElementById('app-root');
        root.innerHTML = `
            <div id="slot-header"></div>
            <div id="slot-viewer"></div>
            <div id="slot-sidebar">
                <div id="sub-slot-uploader"></div>
                <div id="sub-slot-resizer"></div>
                <div id="sub-slot-engine"></div>
                <div id="sub-slot-layers"></div>
                <div id="sub-slot-kmeans"></div>
                <div id="sub-slot-palettes"></div>
                <div id="sub-slot-comments"></div>

                <div id="sub-slot-download" style="display: none;"></div>
            </div>
        `;

        await ComponentLoader.load('slot-header', 'features/01-header/header.html');
        await ComponentLoader.load('slot-viewer', 'features/02-viewer/viewer.html');
        await ComponentLoader.load('preset-strip-slot', 'features/12-presets/presets.html');
        await ComponentLoader.load('sub-slot-uploader', 'features/03-uploader/uploader.html');
        await ComponentLoader.load('sub-slot-resizer', 'features/04-resizer/resizer.html');
        
        await ComponentLoader.load('sub-slot-kmeans', 'features/07-kmeans/kmeans.html');

        await ComponentLoader.load('sub-slot-engine', 'features/05-color-engine/engine.html');
        await ComponentLoader.load('sub-slot-layers', 'features/11-layers/layers.html');
        await ComponentLoader.load('sub-slot-palettes', 'features/06-palettes/palettes.html');
        await ComponentLoader.load('sub-slot-comments', 'features/09-comments/comments.html');
        await ComponentLoader.load('sub-slot-download', 'core/mobile/m-download.html');


        console.log("🧩 HTML UI 조립 완벽 완료! 자바스크립트 뇌를 연결합니다...");
        this.initLogic();

        const mobileManager = new MobileManager();
        await mobileManager.init();
    }

    initLogic() {
        try {
            this.workerBridge = new WorkerBridge();

            this.viewer = new ImageViewerFeature();
            this.layers = new LayersFeature();
            this.uploader = new ImageUploaderFeature();
            this.resizer = new ImageResizerFeature();
            
            this.kmeans = new KMeansFeature();

            this.engineOptions = new ConversionOptionsFeature();
            this.palettes = new PaletteSelectorFeature();
            this.comments = new CommentFeature();
            // 프리셋은 맨 마지막에: 다른 기능들의 컨트롤·리스너가 다 준비된 뒤여야 하고, IMAGE_LOADED에서
            // 리사이저의 원본 크기 초기화보다 늦게 돌아야 미뤄둔 프리셋 크기를 덮어쓸 수 있다
            this.presets = new PresetFeature();

            // 오른쪽 패널 기능 제목 접기/펼치기 상태 복원
            initCollapsibleSections(document.getElementById('slot-sidebar'));

            { // 헤더 HTML은 initAppShell에서 이미 다 붙은 뒤라 바로 찾을 수 있다 (예전엔 500ms 기다렸음)
                const themeBtn = document.getElementById('themeToggleBtn');
                if (themeBtn) {
                    // 브라우저 저장소에서 이전 테마 불러오기 (기본값: dark)
                    const savedTheme = localStorage.getItem('noadot-theme') || 'dark';
                    document.documentElement.setAttribute('data-theme', savedTheme);
                    themeBtn.textContent = savedTheme === 'light' ? '🌙' : '☀️';

                    // 버튼 클릭 시 테마 전환
                    themeBtn.addEventListener('click', () => {
                        const currentTheme = document.documentElement.getAttribute('data-theme');
                        const newTheme = currentTheme === 'light' ? 'dark' : 'light';
                        
                        document.documentElement.setAttribute('data-theme', newTheme);
                        localStorage.setItem('noadot-theme', newTheme);
                        themeBtn.textContent = newTheme === 'light' ? '🌙' : '☀️';
                        
                        console.log(`🎨 테마가 [${newTheme.toUpperCase()}] 모드로 변경되었습니다!`);
                    });
                }
            }

            {
                // 1. 처음 화면 켜질 때 텍스트 싹 번역하기 (로딩 화면이 걷히기 전에 끝내서 번역 전 글자가 안 보이게)
                updateDOMTranslations();

                // 2. 라디오 버튼 초기값 맞추기
                const langRadio = document.querySelector(`input[name="language"][value="${currentLang}"]`);
                if (langRadio) langRadio.checked = true;

                // 3. 버튼 누르면 언어 변경!
                document.querySelectorAll('input[name="language"]').forEach(radio => {
                    radio.addEventListener('change', (e) => {
                        setLanguage(e.target.value);
                    });
                });
            }

            console.log("✅ 모든 로직 및 워커 기동 성공! NoaDot v7.0 정상 작동 중.");
        } catch (error) {
            console.error("🚨 로직 기동 중 에러 발생 (import 경로를 확인하세요!):", error);
        } finally {
            hideBootLoader();
        }
    }
}

// 🌟 로딩 화면 걷어내기 - HTML 조립 + 기능 연결 + 번역까지 끝난 뒤, 그 상태가 한 번 그려지고 나서 페이드아웃
function hideBootLoader() {
    const loader = document.getElementById('boot-loader');
    const finish = () => {
        document.documentElement.classList.remove('is-booting');
        if (!loader) return;
        loader.classList.add('is-done');
        const remove = () => loader.remove();
        loader.addEventListener('transitionend', remove, { once: true });
        setTimeout(remove, 600); // transitionend가 안 오는 환경 대비
    };
    const fontsReady = document.fonts?.ready || Promise.resolve();
    Promise.race([fontsReady, new Promise(r => setTimeout(r, 1500))])
        .then(() => requestAnimationFrame(() => requestAnimationFrame(finish)));
}

window.onload = () => {
    new NoaDotApp();
};