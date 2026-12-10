// js/worker/smart-resizer.js

export function smartResize(imageData, targetWidth, targetHeight, mode = 'center') {
    if (!targetWidth || !targetHeight) return imageData;
    const srcWidth = imageData.width;
    const srcHeight = imageData.height;
    if (srcWidth === targetWidth && srcHeight === targetHeight) return imageData;

    const srcData = imageData.data;
    const dstData = new Uint8ClampedArray(targetWidth * targetHeight * 4);
    
    const ratioX = srcWidth / targetWidth;
    const ratioY = srcHeight / targetHeight;

    for (let y = 0; y < targetHeight; y++) {
        for (let x = 0; x < targetWidth; x++) {
            const dstIdx = (y * targetWidth + x) * 4;

            if (mode === 'center') {
                // 🎯 1. Center (정중앙 저격 - AI 복원용)
                const srcX = Math.floor((x + 0.5) * ratioX);
                const srcY = Math.floor((y + 0.5) * ratioY);
                const srcIdx = (srcY * srcWidth + srcX) * 4;
                dstData[dstIdx] = srcData[srcIdx];
                dstData[dstIdx + 1] = srcData[srcIdx + 1];
                dstData[dstIdx + 2] = srcData[srcIdx + 2];
                dstData[dstIdx + 3] = srcData[srcIdx + 3];

            } else if (mode === 'average') {
                // 🌫️ 2. Average (평균화 - 일러스트/사진용)
                // 🌟 [화질 개선] 블록 안의 색을 섞어서 평균(블렌드)내는 대신, 가장 많이 등장한 색을
                // 그대로 쓰는 "최빈값(다수결)" 방식으로 바꿨다. 안티앨리어싱된 경계를 평균 내면
                // 원본에 없던 중간색(회색조 등)이 생기고, 그 중간색들이 뒤이은 팔레트 매칭에서
                // 각자 다른 근접색으로 따로따로 스냅되면서 경계에 지저분한 노이즈 띠가 생겼었다
                // (실측: 3색짜리 원본이 경계에서 10가지 색으로 흩어짐 - 작을 땐 안 보이다가
                // 배율을 올리면 큰 노이즈 덩어리로 보이고, webp 등으로 재압축되면 더 심해짐).
                // 단색으로만 이뤄진 블록(이미지 대부분)은 평균이든 최빈값이든 결과가 동일하고,
                // 여러 색이 섞인 경계 블록에서만 차이가 난다 - 섞지 않고 원본에 실제로 있던
                // 색 중 하나를 그대로 쓰므로 경계에 원본에 없던 색이 생기지 않는다.
                const startX = Math.floor(x * ratioX), startY = Math.floor(y * ratioY);
                const endX = Math.min(srcWidth, Math.floor((x + 1) * ratioX));
                const endY = Math.min(srcHeight, Math.floor((y + 1) * ratioY));

                const freq = new Map();
                for (let sy = startY; sy < endY; sy++) {
                    for (let sx = startX; sx < endX; sx++) {
                        const srcIdx = (sy * srcWidth + sx) * 4;
                        const key = srcData[srcIdx] + ',' + srcData[srcIdx + 1] + ',' + srcData[srcIdx + 2] + ',' + srcData[srcIdx + 3];
                        freq.set(key, (freq.get(key) || 0) + 1);
                    }
                }

                let bestKey = null, bestCount = -1;
                for (const [key, count] of freq) {
                    if (count > bestCount) { bestCount = count; bestKey = key; }
                }
                if (bestKey !== null) {
                    const [r, g, b, a] = bestKey.split(',');
                    dstData[dstIdx] = +r; dstData[dstIdx + 1] = +g;
                    dstData[dstIdx + 2] = +b; dstData[dstIdx + 3] = +a;
                }
            } else {
                // 🧱 3. Nearest (기본 - 왼쪽 위 픽셀 뜯어오기)
                const srcX = Math.floor(x * ratioX);
                const srcY = Math.floor(y * ratioY);
                const srcIdx = (srcY * srcWidth + srcX) * 4;
                dstData[dstIdx] = srcData[srcIdx];
                dstData[dstIdx + 1] = srcData[srcIdx + 1];
                dstData[dstIdx + 2] = srcData[srcIdx + 2];
                dstData[dstIdx + 3] = srcData[srcIdx + 3];
            }
        }
    }
    return new ImageData(dstData, targetWidth, targetHeight);
}