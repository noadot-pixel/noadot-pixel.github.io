// data/presets.js
// 기본 제공 프리셋 = 카테고리(폴더) 5개 × 크기/종류별 레퍼런스.
//
// 적용 순서 (features/12-presets/logic.js의 runPlan이 이 순서 그대로 실행):
//   0) 이전에 프리셋이 자동으로 추가했던 색/레이어 정리 (사용자가 직접 넣은 건 그대로)
//   1) 리사이징  2) 색상 및 톤  3) 셀 쉐이딩 / 디더링  4) 후처리   → 변환 완료까지 대기
//   5) (색 추가가 가능한 팔레트만) 최적화 기반 색 추가 kmeansAdd색   → 다시 변환 완료까지 대기
//      색은 "리사이즈 → 색상·톤 → (켜져 있으면) 셀 쉐이딩"까지 거친 이미지에서 K-Means로 뽑는다
//      = 리사이징 다음 색 추가, 셀 쉐이딩이 있으면 셀 쉐이딩 다음 색 추가
//   6) 외곽선 레이어 추가 - 잉크 색 = 등록된 색(기본 팔레트 + 추가 색) 중 R·G·B가 고르고 값이 가장 낮은 색
//      (가장 어두운 무채색, 보통 검정), 불투명도 opacity%
//   7) focus: 적용이 끝나면 사용자가 가장 먼저 만져볼 기능 하나로 시선을 옮긴다 (패널 펼침 + 강조).
//      값은 features/12-presets/logic.js의 FOCUS_TARGETS id. 'kmeans'면 5)의 색들을 "스마트 색상 추출"
//      슬라이더에 연결해서, 슬라이더를 올리고 내리며 색 수를 바로 조절할 수 있게 한다.
//
// conversion에 적지 않은 변환 옵션은 전부 기본값(CONFIG.DEFAULTS)으로 되돌린다 ("나머진 기본값").
// 팔레트 모드는 바꾸지 않는다 - recommend는 화면에 보여주는 추천 정보일 뿐이다.
// 키 이름은 core/state.js의 state 키와 같다. algoModelA: 'ciede2000' = Wdot(D50), 'ciede2000-d65' = D65.

const SIZE_PERCENTS = [30, 50, 80];

const sizeVariants = (prefix, extra = {}) => SIZE_PERCENTS.map(p => ({
    id: `${prefix}-${p}`,
    label: { key: 'preset_variant_percent', params: { p } },
    resize: { scaleMode: 'pixel', widthPercent: p },
    ...extra
}));

export const PRESET_CATEGORIES = [
    {
        // 1번
        id: 'quick-hq',
        icon: '⚡',
        nameKey: 'preset_cat_quick_hq',
        descKey: 'preset_cat_desc_quick_hq',
        recommend: ['wplace', '3place', 'noaplace', 'bplace'],
        base: {
            resize: { resizeMode: 'average' },
            conversion: {
                algoTrack: 'simple', algoModelA: 'ciede2000-d65', saturationSlider: 120,
                celShadingApply: true, celShadingLevelsSlider: 128,
                useDitherDenoise: true, ditherDenoiseStrength: 10
            },
            kmeansAdd: 128,
            focus: 'celLevels'
        },
        variants: sizeVariants('quick-hq')
    },
    {
        // 2번
        id: 'dither',
        icon: '🌫️',
        nameKey: 'preset_cat_dither',
        descKey: 'preset_cat_desc_dither',
        recommend: ['wplace', 'bplace', 'noaplace'],
        base: {
            resize: { resizeMode: 'average' },
            conversion: {
                algoTrack: 'simple', algoModelA: 'ciede2000',
                useMicroDither: true, basicDitherType: 'atkinson', ditheringSlider: 90
            },
            focus: 'dither'
        },
        variants: sizeVariants('dither')
    },
    {
        // 3번 - 비율 단위(1:N)로 바꾸고 2·3·4·8배
        id: 'pixel-art',
        icon: '👾',
        nameKey: 'preset_cat_pixel_art',
        descKey: 'preset_cat_desc_pixel_art',
        recommend: 'all',
        base: {
            resize: { resizeMode: 'center' },
            conversion: {
                algoTrack: 'simple', algoModelA: 'ciede2000-d65',
                celShadingApply: true, celShadingLevelsSlider: 64
            },
            kmeansAdd: 128, // 셀 쉐이딩 64를 거친 이미지라 실제로는 최대 64색 - 색을 적게 쓰는 게 의도
            focus: 'kmeans'
        },
        cover: 1,
        variants: [2, 3, 4, 8].map(n => ({
            id: `pixel-art-x${n}`,
            label: { key: 'preset_variant_ratio', params: { n } },
            resize: { scaleMode: 'ratio', ratioDivisor: n }
        }))
    },
    {
        // 4번
        id: 'highlight-layer',
        icon: '✨',
        nameKey: 'preset_cat_highlight_layer',
        descKey: 'preset_cat_desc_highlight_layer',
        recommend: 'all',
        base: {
            resize: { resizeMode: 'average' },
            conversion: { algoTrack: 'simple', algoModelA: 'ciede2000-d65' },
            kmeansAdd: 128,
            outlineLayer: { opacity: 30 },
            focus: 'layerOpacity'
        },
        variants: sizeVariants('highlight-layer')
    },
    {
        // 5번 - 디더링 2종 × 크기 3종
        id: 'mono-dither-layer',
        icon: '🎚️',
        nameKey: 'preset_cat_mono_dither_layer',
        descKey: 'preset_cat_desc_mono_dither_layer',
        recommend: ['wplace', 'bplace', 'noaplace'],
        base: {
            resize: { resizeMode: 'average' },
            conversion: { algoTrack: 'simple', algoModelA: 'ciede2000', useMicroDither: true },
            kmeansAdd: 128,
            outlineLayer: { opacity: 30 },
            focus: 'layerOpacity'
        },
        cover: 1,
        variants: [
            ['atkinson', 'Atkinson', 90],
            ['bayer', 'Bayer', 60]
        ].flatMap(([type, typeLabel, strength]) => SIZE_PERCENTS.map(p => ({
            id: `mono-dither-layer-${type}-${p}`,
            label: { key: 'preset_variant_dither_percent', params: { type: typeLabel, p } },
            resize: { scaleMode: 'pixel', widthPercent: p },
            conversion: { basicDitherType: type, ditheringSlider: strength }
        })))
    }
];
