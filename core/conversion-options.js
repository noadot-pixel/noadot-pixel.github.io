// core/conversion-options.js
// 워커 변환 요청에 실어 보내는 options 객체를 "state 모양의 객체"에서 만든다.
// 메인 변환(WorkerBridge)과 프리셋 미리보기 썸네일이 반드시 같은 구성을 써야 해서 한 곳으로 뽑았다.
// (프리셋 썸네일은 실제 state 대신 {...state, ...프리셋 값}을 넘긴다)
import { getPaletteOptionsFromState } from '../worker/palette-utils.js';

export function buildConversionOptions(s) {
    return {
        // 1. 색상 및 톤
        colorMethod: s.colorMethodSelect ?? 'oklab',
        saturation: s.saturationSlider ?? 100,
        brightness: s.brightnessSlider ?? 0,
        contrast: s.contrastSlider ?? 0,

        useDitherDenoise: s.useDitherDenoise ?? false,
        ditherDenoiseStrength: s.ditherDenoiseStrength ?? 50,

        // 2. 디더링 옵션
        useMicroDither: String(s.useMicroDither) === 'true',
        useMacroPattern: String(s.useMacroPattern) === 'true',
        basicDitherType: s.basicDitherType || 'bayer',
        bayerSize: 1,
        ditheringIntensity: s.ditheringSlider ?? 50,
        patternType: s.patternTypeSelect || 'grid',
        patternSize: s.patternSizeSlider ?? 2,

        patternMatrix: s.patternMatrix || null,
        patternStrength: s.patternStrengthSlider ?? 10,

        // 3. 포스트 프로세싱
        usePixelioe: s.usePixelioe ?? false,
        pixelioeStrength: s.pixelioeStrength ?? 50,
        useSmoothing: s.useSmoothing ?? false,
        smoothingLevel: s.smoothingLevel ?? 0,
        useAlphaGradient: s.useAlphaGradient ?? false,
        alphaGradientType: s.alphaGradientType ?? 'bayer',
        alphaGradientAngle: s.alphaGradientAngle ?? 0,
        alphaGradientSize: s.alphaGradientSize ?? 1,
        alphaGradientStrength: s.alphaGradientStrength ?? 50,

        useOrganicNoise: s.useOrganicNoise ?? false,
        organicNoiseStrength: s.organicNoiseStrength ?? 50,

        // 🌟 [셀 쉐이딩] 팔레트 매칭 전에 원본 색 자체를 대표색 N개로 단순화하는 단계
        celShading: {
            apply: s.celShadingApply ?? false,
            algorithm: s.celShadingAlgorithmSelect || 'kmeans',
            levels: s.celShadingLevelsSlider ?? 8,
            colorSpace: s.celShadingColorSpaceSelect || 'oklab',
            outline: s.celShadingOutline ?? false,
            outlineThreshold: s.celShadingOutlineThresholdSlider ?? 50,
            outlineColor: s.celShadingOutlineColorSelect || '#000000',
            seed: s.celShadingRandomSeed ?? 0
        },

        // 기타 시스템 설정 + 팔레트 관련 필드 (레이어 합성 스냅 단계와 반드시 같은 구성이어야 해서 공용 함수로 뽑음)
        scaleWidth: s.resizeWidth,
        scaleHeight: s.resizeHeight,
        resizeMode: s.resizeMode || 'average',
        ...getPaletteOptionsFromState(s)
    };
}
