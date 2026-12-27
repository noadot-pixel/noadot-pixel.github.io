// core/palette-link.js
// 🌟 다른 사이트(GeoPixels, NoaPlace, Youplace 등)에서 NoaDot을 열면서 그 계정이 가진 색 목록을 넘겨주면,
// 색을 따로 추가하지 않아도 그 팔레트 그대로 바로 쓸 수 있게 한다. 넘겨주는 방법은 두 가지:
//
// ① 링크 (색이 수십~수백 개일 때 간단)
//   https://noadot-pixel.github.io/#palette=geopixels&colors=FFFFFF,000000,FF5A5E,...
//   # 뒤(해시)는 서버로 전송되지 않는다. ?palette=... 형식도 받는다. 같은 탭에서 해시가 바뀌면 다시 적용.
//
// ② JSON 메시지 (색이 많을 때 - 링크 길이 제한 없음)
//   const noadot = window.open('https://noadot-pixel.github.io/');   // ⚠️ noopener 없이 열어야 한다
//   window.addEventListener('message', (e) => {
//       if (e.origin !== 'https://noadot-pixel.github.io' || e.source !== noadot) return;
//       if (e.data?.type === 'noadot:ready') {
//           noadot.postMessage({ type: 'noadot:palette', palette: 'geopixels', colors: ['#FFFFFF', '#000000', ...] },
//                              'https://noadot-pixel.github.io');
//       }
//       if (e.data?.type === 'noadot:palette-applied') console.log(e.data);   // 적용 결과 (선택)
//   });
//   NoaDot은 준비되면 opener에게 { type: 'noadot:ready' }를 보낸다 ({ type: 'noadot:ping' }을 보내도 다시 보냄).
//   보안: 자기를 열어준 창(window.opener)이 보낸 메시지만 받는다. 색 목록 말고는 아무것도 주고받지 않는다.
//
// 공통 값
//   palette  geopixels | wplace | uplace | bplace | 3place | noaplace   (링크에선 mode= 도 같은 뜻)
//   colors   그 계정이 쓸 수 있는 색 전체. "#RRGGBB"/"RRGGBB" 문자열, 또는 (JSON이면) [r,g,b] 배열·{ rgb:[r,g,b] }
//   match    exact(기본) - 목록에 없는 기본 팔레트 색은 꺼둔다 (계정이 아직 없는 색)
//            add         - 기본 팔레트는 그대로 두고, 목록에서 기본 팔레트에 없는 색만 추가한다
//   색 추가(기본 팔레트에 없는 색)는 색 추가가 되는 팔레트(geopixels, uplace, noaplace)에서만 들어간다.

export const LINK_PALETTE_MODES = ['geopixels', 'wplace', 'uplace', 'bplace', '3place', 'noaplace'];
const MAX_COLORS = 4096;
const MODE_ALIASES = { threeplace: '3place', youplace: 'uplace', keibot: 'noaplace' };

const toHex2 = (v) => v.toString(16).padStart(2, '0');

function colorToHex(c) {
    if (typeof c === 'string') {
        const m = /^(?:#|0x)?([0-9a-f]{6})$/i.exec(c.trim());
        return m ? '#' + m[1].toUpperCase() : null;
    }
    const rgb = Array.isArray(c) ? c : (c && Array.isArray(c.rgb) ? c.rgb : null);
    if (!rgb && c && typeof c.hex === 'string') return colorToHex(c.hex);
    if (!rgb || rgb.length < 3) return null;
    const v = rgb.slice(0, 3).map(Number);
    if (!v.every(n => Number.isInteger(n) && n >= 0 && n <= 255)) return null;
    return ('#' + v.map(toHex2).join('')).toUpperCase();
}

// 링크/메시지 어느 쪽이든 { mode, hexes, match }로 정리한다. 쓸 게 없으면 null
export function normalizePalettePayload({ palette, colors, match } = {}) {
    let mode = typeof palette === 'string' ? palette.trim().toLowerCase() : '';
    mode = MODE_ALIASES[mode] || mode;
    if (!LINK_PALETTE_MODES.includes(mode)) mode = null;

    const list = Array.isArray(colors) ? colors : (typeof colors === 'string' ? colors.split(/[\s,;|]+/) : []);
    const hexes = [];
    const seen = new Set();
    for (const c of list) {
        if (hexes.length >= MAX_COLORS) break;
        const hex = colorToHex(c);
        if (!hex || seen.has(hex)) continue;
        seen.add(hex);
        hexes.push(hex);
    }
    if (!mode && !hexes.length) return null;
    return { mode, hexes, match: String(match || '').toLowerCase() === 'add' ? 'add' : 'exact' };
}

// ① 주소에서 읽기
export function parsePaletteLink() {
    const p = new URLSearchParams(location.search);
    const hash = location.hash.replace(/^#\??/, '');
    if (hash.includes('=')) new URLSearchParams(hash).forEach((v, k) => p.set(k, v));
    if (!p.has('palette') && !p.has('mode') && !p.has('colors')) return null;
    return normalizePalettePayload({ palette: p.get('palette') || p.get('mode'), colors: p.get('colors'), match: p.get('match') });
}

// ② 열어준 창이 보내는 JSON 받기. apply(payload) → 결과 객체를 opener에게 돌려준다
export function initPaletteMessaging(apply) {
    const opener = window.opener;
    if (!opener) return;
    // 목적지를 '*'로 보내도 되는 이유: 내용이 "준비됐다/적용 결과(개수)"뿐이라 누가 받아도 문제없다
    const reply = (msg) => { try { opener.postMessage(msg, '*'); } catch { /* 열어준 창이 닫혔으면 무시 */ } };

    window.addEventListener('message', (e) => {
        if (e.source !== opener || !e.data || typeof e.data !== 'object') return;
        if (e.data.type === 'noadot:ping') { reply({ type: 'noadot:ready', version: 1 }); return; }
        if (e.data.type !== 'noadot:palette') return;
        const payload = normalizePalettePayload(e.data);
        if (!payload) { reply({ type: 'noadot:palette-applied', ok: false }); return; }
        const result = apply(payload, e.origin);
        reply({ type: 'noadot:palette-applied', ok: !!result, ...(result || {}) });
    });
    reply({ type: 'noadot:ready', version: 1 });
}

export const hexToRgb = (hex) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
