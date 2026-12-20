// core/collapsible-sections.js
// 오른쪽 패널의 기능 제목(<details class="section-collapse">)을 접고 편 상태를 기억해서
// 다음에 열었을 때도 그대로 보이게 한다. 기본은 모두 펼침.
const STORAGE_KEY = 'noadot-collapsed-sections';

function loadCollapsed() {
    try {
        const arr = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
        return new Set(Array.isArray(arr) ? arr : []);
    } catch {
        return new Set();
    }
}

export function initCollapsibleSections(root = document) {
    const collapsed = loadCollapsed();
    root.querySelectorAll('details.section-collapse[data-collapse-key]').forEach(details => {
        const key = details.dataset.collapseKey;
        if (collapsed.has(key)) details.open = false;
        details.addEventListener('toggle', () => {
            if (details.open) collapsed.delete(key);
            else collapsed.add(key);
            try { localStorage.setItem(STORAGE_KEY, JSON.stringify([...collapsed])); } catch { /* 저장 실패해도 동작엔 지장 없음 */ }
        });
    });
}
