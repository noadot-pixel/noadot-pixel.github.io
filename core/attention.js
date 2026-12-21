// core/attention.js
// 프리셋 적용 직후 "이제 여기를 조절하세요" 하고 시선을 옮겨줄 때 쓰는 공용 도우미.
// (레이어 불투명도 슬라이더, 스마트 색상 추출 슬라이더)
export const ATTENTION_MS = 6000;
const MOBILE_QUERY = '(max-width: 768px), (max-aspect-ratio: 4/5)';

export function isMobileLayout() {
    return window.matchMedia(MOBILE_QUERY).matches;
}

// 모바일은 바텀 시트를 억지로 열지 않고, 그 패널이 들어있는 탭 버튼을 반짝여서 알려준다
export function pulseNavButton(targetSlotId, ms = ATTENTION_MS) {
    const btn = document.querySelector(`.nav-btn[data-target="${targetSlotId}"]`);
    if (!btn) return;
    btn.classList.remove('nav-attention');
    void btn.offsetWidth; // 애니메이션 재시작
    btn.classList.add('nav-attention');
    setTimeout(() => btn.classList.remove('nav-attention'), ms);
}

// 접혀 있던 패널을 펼치고, 화면 가운데로 스크롤한 뒤 조절값에 focus
export function revealAndFocus(container, focusEl) {
    const section = container.closest('details.section-collapse');
    if (section && !section.open) section.open = true;
    requestAnimationFrame(() => {
        container.scrollIntoView({ behavior: 'smooth', block: 'center' });
        focusEl?.focus({ preventScroll: true });
    });
}

// 사이드바의 각 기능 슬롯 → 모바일 하단 탭 (core/mobile/mobile.js의 묶음과 같다)
const NAV_FOR_SLOT = {
    'sub-slot-uploader': 'sub-slot-resizer',
    'sub-slot-resizer': 'sub-slot-resizer',
    'sub-slot-engine': 'sub-slot-engine',
    'sub-slot-layers': 'sub-slot-engine',
    'sub-slot-palettes': 'sub-slot-palettes',
    'sub-slot-kmeans': 'sub-slot-palettes',
    'sub-slot-comments': 'sub-slot-download',
    'sub-slot-download': 'sub-slot-download'
};

export function navTargetFor(el) {
    const slot = el?.closest('[id^="sub-slot-"]');
    return slot ? NAV_FOR_SLOT[slot.id] || null : null;
}

// 컨트롤을 감싼 접힌 패널(섹션 접기 + 카테고리 details)을 전부 펼친다
function openAncestors(el) {
    for (let d = el.parentElement?.closest('details'); d; d = d.parentElement?.closest('details')) {
        if (!d.open) d.open = true;
    }
}

let activeHighlight = null;

function clearHighlight() {
    if (!activeHighlight) return;
    const { label, input, timer, onInput } = activeHighlight;
    clearTimeout(timer);
    label?.classList.remove('focus-attention-label');
    if (label) delete label.dataset.hint;
    input.classList.remove('focus-attention-input');
    input.removeEventListener('input', onInput);
    activeHighlight = null;
}

// 🌟 아무 슬라이더/입력이나 "여기를 조절하세요"로 강조한다 (프리셋 포커스 대상)
// 바로 위 형제(라벨 줄)에 말풍선, 입력 자체에 맥박 효과. 사용자가 값을 건드리면 바로 꺼진다.
// 반환값: 강조했으면 true (컨트롤이 없거나, 펼쳐도 안 보이는 상태면 false - 예: 꺼진 기능의 하위 슬라이더)
export function highlightControl(input, hint) {
    if (!input) return false;
    clearHighlight();
    openAncestors(input);
    if (!input.offsetParent && !isMobileLayout()) return false;

    const label = input.previousElementSibling;
    const onInput = () => clearHighlight();
    if (label) {
        label.classList.add('focus-attention-label');
        label.dataset.hint = hint;
    }
    input.classList.add('focus-attention-input');
    input.addEventListener('input', onInput);
    activeHighlight = { label, input, onInput, timer: setTimeout(clearHighlight, ATTENTION_MS) };

    if (isMobileLayout()) {
        const nav = navTargetFor(input);
        if (nav) pulseNavButton(nav);
        return true;
    }
    requestAnimationFrame(() => {
        (label || input).scrollIntoView({ behavior: 'smooth', block: 'center' });
        input.focus({ preventScroll: true });
    });
    return true;
}
