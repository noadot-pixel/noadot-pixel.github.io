# NoaDot

이미지를 픽셀 아트 사이트용 도트로 바꿔 주는 브라우저 변환기입니다.
[GeoPixels](https://www.geopixels.net/) · [Wplace](https://wplace.live/) · [Youplace](https://youplace.live/) ·
[Bplace](https://bplace.art/) · [3Place](https://3place.world/) · [NoaPlace](https://place.keibot.net/) 팔레트를 지원합니다.

👉 https://noadot-pixel.github.io/

## 다른 사이트에서 계정 팔레트를 넘겨받아 열기

다른 사이트가 NoaDot을 열면서 그 계정이 가진 색 목록을 함께 넘겨주면, 사용자가 색을 따로 추가하지 않아도
그 팔레트 그대로 바로 변환할 수 있습니다. 넘겨주는 방법은 두 가지입니다.

| 방법 | 언제 쓰나 |
|---|---|
| ① 링크 | 색이 수백 개 이하일 때. 가장 간단합니다 |
| ② JSON 메시지 | 색이 많을 때. 링크 길이 제한이 없습니다 |

### ① 링크

```
https://noadot-pixel.github.io/#palette=geopixels&colors=FFFFFF,000000,FF5A5E
```

- `#` 뒤 내용은 서버로 전송되지 않습니다. `?palette=...` 형식도 받습니다.
- 색 1,000개면 링크가 약 7,000자가 되므로, 그 정도부터는 ② 방식을 권장합니다.

### ② JSON 메시지 (`window.postMessage`)

```js
const NOADOT = 'https://noadot-pixel.github.io';
const noadot = window.open(NOADOT + '/'); // ⚠️ noopener 없이 열어야 합니다

window.addEventListener('message', (e) => {
  if (e.origin !== NOADOT || e.source !== noadot) return;

  if (e.data?.type === 'noadot:ready') {
    noadot.postMessage({
      type: 'noadot:palette',
      palette: 'noaplace',
      colors: ['#FFFFFF', '#000000' /* ... */],
    }, NOADOT);
  }

  if (e.data?.type === 'noadot:palette-applied') {
    console.log(e.data); // { ok, mode, total, added, disabled, skipped }
  }
});
```

- NoaDot은 준비되면 열어 준 창에 `{ type: 'noadot:ready' }`를 보냅니다. `{ type: 'noadot:ping' }`을 보내면 다시 보냅니다.
- `<a target="_blank">`로 열면 브라우저가 창 사이 연결을 끊기 때문에 메시지를 보낼 수 없습니다. 반드시 `window.open`으로 여세요.
- 보안: NoaDot은 **자기를 열어 준 창이 보낸 메시지만** 받고, 색 목록과 적용 결과 개수 말고는 아무것도 주고받지 않습니다.

### 값

| 이름 | 값 |
|---|---|
| `palette` | `geopixels` · `wplace` · `uplace` · `bplace` · `3place` · `noaplace` (링크에서는 `mode`도 같은 뜻) |
| `colors` | 그 계정이 쓸 수 있는 색 전체. `"#RRGGBB"` / `"RRGGBB"` 문자열. JSON에서는 `[r, g, b]` 배열이나 `{ rgb: [r, g, b] }`도 됩니다 |
| `match` | `exact`(기본): 목록에 없는 기본 팔레트 색은 꺼 둡니다 (계정에 아직 없는 색).<br>`add`: 기본 팔레트는 그대로 두고, 목록에서 기본 팔레트에 없는 색만 추가합니다 |

- 기본 팔레트에 없는 색은 **색 추가가 되는 팔레트(GeoPixels, Youplace, NoaPlace)에서만** 추가 색으로 들어갑니다.
  Wplace · Bplace · 3Place에서는 목록에 없는 기본 색을 끄는 것만 적용됩니다.
- 사용자가 직접 넣어 둔 추가 색과 꺼 둔 색은 넘겨받은 목록으로 바뀝니다.
- 구현: [`core/palette-link.js`](core/palette-link.js)

---

## Opening NoaDot with an account palette (English)

Another site can open NoaDot with the colors an account owns, so the user can convert right away.

- **Link:** `https://noadot-pixel.github.io/#palette=geopixels&colors=FFFFFF,000000,FF5A5E`
- **JSON message** (no length limit): open NoaDot with `window.open` (not `noopener`). Wait for
  `{ type: 'noadot:ready' }` from it, then send
  `{ type: 'noadot:palette', palette, colors, match }` with target origin `https://noadot-pixel.github.io`.
  NoaDot replies with `{ type: 'noadot:palette-applied', ok, mode, total, added, disabled, skipped }`.
  It only accepts messages from the window that opened it.
- `palette`: `geopixels` | `wplace` | `uplace` | `bplace` | `3place` | `noaplace`.
  `colors`: every color the account can use, as hex strings (or `[r, g, b]` in JSON).
  `match`: `exact` (default, base colors missing from the list are turned off) or `add` (only add colors).
- Colors outside the base palette are added only on palettes that allow custom colors (GeoPixels, Youplace, NoaPlace).
