// 🌟 "업로드용 화질 보존" 출력 배율 계산 (UI 미리보기와 다운로드 워커가 같이 쓴다)
//
// 커뮤니티(아카라이브 등)는 올린 이미지를 그대로 보여주지 않고 손실 WebP(품질 약 75)로 다시 인코딩하고,
// 가로가 1280px를 넘으면 1280px로 줄여서 보여준다. 실제 게시글에서 받은 파일로 확인했다:
//   - 920×1336 업로드 → 920×1336 손실 WebP
//   - 1800×2540 업로드 → 1280×1806 손실 WebP (비정수 축소라 도트가 완전히 뭉개짐)
//
// 같은 도트를 배율만 바꿔 품질 75로 재인코딩해 보니, 도트 한 칸이 손상되는 비율이
//   1x 7.6% · 2x 4.8% · 3x 8.5% · 4x 14.8% · 5x 8.8% · 6x 9.9% · 8x 2.7% · 12x 14.7% · 16x 2.5%
// 였다. WebP는 색(채도) 정보를 가로세로 절반으로 줄인 뒤 4×4 블록으로 압축하므로, 도트 한 칸이 8×8의
// 배수로 딱 맞아야 블록 안이 한 색이 되어 거의 손상되지 않는다. 4x는 오히려 모든 도트 경계가 블록 경계에
// 걸려 가장 나빴다.
//
// 그래서 고르는 순서는:
//   1) 가로 1280px 이하에 들어가는 8의 배수 배율 중 가장 큰 것
//   2) 없으면 2x (8의 배수 다음으로 덜 깨짐)
//   3) 그것도 안 들어가면 1x
// 유저가 고른 배율보다 크게 키우지는 않는다.

export const UPLOAD_MAX_WIDTH = 1280;
export const UPLOAD_BLOCK = 8;

export function pickUploadSafeScale(width, requestedScale) {
    const requested = Math.max(1, Math.floor(Number(requestedScale) || 1));
    if (!(width > 0)) return requested;

    const fitLimit = Math.max(1, Math.floor(UPLOAD_MAX_WIDTH / width));
    const limit = Math.min(requested, fitLimit);

    const aligned = Math.floor(limit / UPLOAD_BLOCK) * UPLOAD_BLOCK;
    if (aligned >= UPLOAD_BLOCK) return aligned;
    if (limit >= 2) return 2;
    return 1;
}
