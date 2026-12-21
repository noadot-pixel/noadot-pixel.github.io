// core/collapsible-sections.js
// 오른쪽 패널의 접는 묶음(<details data-collapse-key="...">)을 접고 편 상태를 기억해서
// 다음에 열었을 때도 그대로 보이게 한다.
// - 처음부터 펼쳐져 있는 것(open 속성, 기능 제목들): 사용자가 "접은" 것만 기억
// - 처음엔 접혀 있는 것(팔레트 "색 정리" 등): 사용자가 "편" 것만 기억
const COLLAPSED_KEY = 'noadot-collapsed-sections';
const EXPANDED_KEY = 'noadot-expanded-sections';

function loadSet(key) {
    try {
        const arr = JSON.parse(localStorage.getItem(key) || '[]');
        return new Set(Array.isArray(arr) ? arr : []);
    } catch {
        return new Set();
    }
}

function saveSet(key, set) {
    try { localStorage.setItem(key, JSON.stringify([...set])); } catch { /* 저장 실패해도 동작엔 지장 없음 */ }
}

export function initCollapsibleSections(root = document) {
    const collapsed = loadSet(COLLAPSED_KEY);
    const expanded = loadSet(EXPANDED_KEY);
    root.querySelectorAll('details[data-collapse-key]').forEach(details => {
        const key = details.dataset.collapseKey;
        const openByDefault = details.hasAttribute('open');
        if (openByDefault && collapsed.has(key)) details.open = false;
        if (!openByDefault && expanded.has(key)) details.open = true;
        details.addEventListener('toggle', () => {
            if (openByDefault) {
                if (details.open) collapsed.delete(key); else collapsed.add(key);
                saveSet(COLLAPSED_KEY, collapsed);
            } else {
                if (details.open) expanded.add(key); else expanded.delete(key);
                saveSet(EXPANDED_KEY, expanded);
            }
        });
    });
}
