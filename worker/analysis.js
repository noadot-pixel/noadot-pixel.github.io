import { ColorConverter, colorDistanceSq } from './color.js';

// 🌟 [K-Means 궁극기] 3가지 옵션을 지원하는 색상 추출 알고리즘
export function extractExactKMeansPalette(imageData, colorCount, options = {}) {
    const data = imageData.data;
    const pixels = [];
    
    // [옵션 수신] 유저가 UI에서 껐다 켤 수 있도록 준비
    const useOklab = options.kmeansUseOklab ?? false;
    const chromaBoost = options.kmeansChromaBoost ?? 0; // 0이면 가중치 없음, 높을수록 채도 우대
    const fixedInput = Array.isArray(options.fixedColors) ? options.fixedColors : [];

    // 1. 유효한 픽셀만 수집 (투명한 찌꺼기는 이미 flattenAlpha로 날아간 상태!)
    for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] === 0) continue; 
        
        const r = data[i], g = data[i + 1], b = data[i + 2];
        let point = [r, g, b];
        let weight = 1.0;

        // 🌟 [토글 A & B] Oklab 변환 및 채도 가중치 계산
        if (useOklab || chromaBoost > 0) {
            const oklab = ColorConverter.rgbToOklab([r, g, b]);
            if (useOklab) point = oklab; // 작업 공간을 Oklab으로 이전
            
            if (chromaBoost > 0) {
                // 채도(Chroma) = a와 b의 벡터 길이. 채도가 높을수록 투표권(Weight)을 막대하게 줍니다!
                const chroma = Math.sqrt(oklab[1] ** 2 + oklab[2] ** 2);
                weight = 1.0 + (chroma * chromaBoost);
            }
        }
        pixels.push({ pos: point, weight: weight, origRgb: [r, g, b] });
    }

    if (pixels.length === 0) return fixedInput.length ? [] : [[0,0,0]];

    // 🌟 [고정 중심점] options.fixedColors(이미 팔레트에 있는 색)는 중심점으로 박아두고 움직이지 않는다.
    // 새 중심점 colorCount개만 그 색들이 못 덮는 빈자리를 채우도록 배치된다
    // = "기존 색은 그대로 두고 모자란 분량만 더 추가".
    const toSpace = (rgb) => useOklab ? ColorConverter.rgbToOklab(rgb) : [rgb[0], rgb[1], rgb[2]];
    const fixed = fixedInput.map(toSpace);
    const F = fixed.length;

    const distToCentroid = (pos, centroid) => useOklab
        ? Math.pow(pos[0] - centroid[0], 2) + Math.pow(pos[1] - centroid[1], 2) + Math.pow(pos[2] - centroid[2], 2)
        : colorDistanceSq(pos, centroid);

    // 2. 🌟 [밑반찬] K-Means++ 초기점 설정 (기존 색들과 가장 멀리 떨어진 색들을 우선 선발)
    // 🌟 [버그 수정] 예전엔 픽셀의 pos 배열을 그대로 중심점으로 써서, 중심점을 옮길 때 그 픽셀의 좌표까지
    // 같이 바뀌어 버렸다. 항상 복사본을 중심점으로 쓴다.
    const centroids = [];
    const minDistSq = new Float32Array(pixels.length);
    if (F > 0) {
        for (let j = 0; j < pixels.length; j++) {
            let best = Infinity;
            for (let f = 0; f < F; f++) {
                const d = distToCentroid(pixels[j].pos, fixed[f]);
                if (d < best) best = d;
            }
            minDistSq[j] = best;
        }
    } else {
        // 첫 번째 색상은 무작위로 선택
        const first = [...pixels[Math.floor(Math.random() * pixels.length)].pos];
        centroids.push(first);
        for (let j = 0; j < pixels.length; j++) minDistSq[j] = distToCentroid(pixels[j].pos, first);
    }

    // 🌟 [성능] "각 픽셀의 가장 가까운 중심점까지 거리"를 유지하며 새로 뽑힌 중심점 1개와만 비교 - O(K * N)
    while (centroids.length < colorCount) {
        let sumDistSq = 0;
        for (let j = 0; j < pixels.length; j++) sumDistSq += minDistSq[j];
        if (sumDistSq <= 0) break; // 기존 색들이 이미 모든 픽셀을 정확히 덮고 있다 - 더 뽑을 색이 없음

        // 거리가 멀수록(기존 색과 다를수록) 다음 중심으로 뽑힐 확률이 높아집니다!
        let target = Math.random() * sumDistSq;
        let cumulative = 0;
        let chosenPos = null;
        for (let j = 0; j < pixels.length; j++) {
            cumulative += minDistSq[j];
            if (cumulative >= target) {
                chosenPos = pixels[j].pos;
                break;
            }
        }
        // 부동소수점 오차로 못 골랐을 때의 방어 (마지막 픽셀로 폴백)
        if (!chosenPos) chosenPos = pixels[pixels.length - 1].pos;

        const c = [...chosenPos];
        centroids.push(c);

        // 새로 뽑힌 중심점 기준으로만 "가장 가까운 거리"를 갱신 (기존 중심점들과는 다시 비교할 필요 없음)
        for (let j = 0; j < pixels.length; j++) {
            const d = distToCentroid(pixels[j].pos, c);
            if (d < minDistSq[j]) minDistSq[j] = d;
        }
    }

    const K = centroids.length;
    if (K === 0) return [];

    // 3. 군집화 (클러스터링) 시작 - 최대 15번만 반복 (속도 최적화)
    // 인덱스 0~F-1 = 고정 색(안 움직임), F~F+K-1 = 새 색
    const maxIterations = 15;
    const assignments = new Int32Array(pixels.length).fill(-1);
    const clusterWeights = new Float64Array(K);

    for (let iter = 0; iter < maxIterations; iter++) {
        let changed = false;
        const newSums = Array(K).fill(0).map(() => [0, 0, 0]);
        clusterWeights.fill(0);

        // 픽셀들을 가장 가까운 중심점(색상)에 배정
        for (let j = 0; j < pixels.length; j++) {
            const pos = pixels[j].pos;
            let minD = Infinity;
            let bestIndex = 0;
            for (let f = 0; f < F; f++) {
                const d = distToCentroid(pos, fixed[f]);
                if (d < minD) { minD = d; bestIndex = f; }
            }
            for (let c = 0; c < K; c++) {
                const d = distToCentroid(pos, centroids[c]);
                if (d < minD) { minD = d; bestIndex = F + c; }
            }

            if (assignments[j] !== bestIndex) {
                assignments[j] = bestIndex;
                changed = true;
            }

            // 🌟 [투표 반영] 가중치가 적용된 합산! 쨍한 색이 표를 싹쓸이합니다. (고정 색은 집계 안 함)
            if (bestIndex >= F) {
                const c = bestIndex - F;
                const w = pixels[j].weight;
                newSums[c][0] += pos[0] * w;
                newSums[c][1] += pos[1] * w;
                newSums[c][2] += pos[2] * w;
                clusterWeights[c] += w;
            }
        }

        if (!changed) break; // 더 이상 픽셀 이동이 없으면 조기 종료

        // 중심점 위치 재조정 (평균 내기)
        for (let c = 0; c < K; c++) {
            if (clusterWeights[c] > 0) {
                centroids[c][0] = newSums[c][0] / clusterWeights[c];
                centroids[c][1] = newSums[c][1] / clusterWeights[c];
                centroids[c][2] = newSums[c][2] / clusterWeights[c];
            }
        }
    }

    // 4. 결과물을 다시 RGB 팔레트로 변환해서 리턴
    // 🌟 [우선순위] 맡은 픽셀(가중치)이 많은 색부터 = 중요한 색부터 정렬해서 돌려준다.
    // 아무 픽셀도 못 맡은 빈 중심점은 버린다.
    const toRgb = (c) => {
        const rgb = useOklab ? ColorConverter.oklabToRgb(c) : c;
        return [0, 1, 2].map(i => Math.max(0, Math.min(255, Math.round(rgb[i]))));
    };
    return centroids
        .map((c, i) => ({ rgb: toRgb(c), w: clusterWeights[i] }))
        .filter(e => e.w > 0)
        .sort((a, b) => b.w - a.w)
        .map(e => e.rgb);
}
