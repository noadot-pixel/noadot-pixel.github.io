// core/boot.js
// 모듈(app.js)보다 먼저, 첫 화면이 그려지기 전에 실행되는 아주 작은 스크립트.
// - 저장된 테마/언어를 바로 적용해서 로딩 화면부터 올바른 색·문구로 보이게 한다
// - HTML 조각들이 다 붙기 전의 깨진 비율 화면은 #boot-loader가 덮고 있다가 app.js가 걷어낸다
// - 혹시 앱 기동이 실패해도 화면이 영원히 가려지지 않도록 안전장치로 일정 시간 뒤엔 무조건 걷어낸다
(function () {
    var root = document.documentElement;
    try {
        root.setAttribute('data-theme', localStorage.getItem('noadot-theme') || 'dark');
        root.setAttribute('data-lang', localStorage.getItem('noadot-lang') || 'ko');
    } catch (e) {
        root.setAttribute('data-theme', 'dark');
    }
    root.classList.add('is-booting');

    var FAILSAFE_MS = 15000;
    window.setTimeout(function () {
        var loader = document.getElementById('boot-loader');
        if (loader) {
            root.classList.remove('is-booting');
            loader.remove();
        }
    }, FAILSAFE_MS);
})();
