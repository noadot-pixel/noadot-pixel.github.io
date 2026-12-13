// Music Play — YouTube Music 벤치마킹 웹 프로토타입 (ICT융합콘텐츠전공 이현호)
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem('mp_' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('mp_' + k, JSON.stringify(v)); } catch (e) { } }
};

// ---------- icons ----------
const ICON = {
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>',
  pause: '<rect x="6.5" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="13.5" y="5" width="4" height="14" rx="1" fill="currentColor"/>',
  next: '<path d="M6 6v12l8.5-6z" fill="currentColor"/><rect x="16" y="6" width="2.4" height="12" rx="1" fill="currentColor"/>',
  prev: '<path d="M18 6v12l-8.5-6z" fill="currentColor"/><rect x="5.6" y="6" width="2.4" height="12" rx="1" fill="currentColor"/>',
  shuffle: '<path d="M4 7h3.5c2 0 3 1 4.2 3l1.6 3c1.1 2 2.2 3 4.2 3H20M4 17h3.5c1.4 0 2.3-.5 3.1-1.5M13.4 8.5c.8-1 1.7-1.5 3.1-1.5H20M17.5 4.5 20 7l-2.5 2.5M17.5 14.5 20 17l-2.5 2.5" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  repeat: '<path d="M5 11V9.5A2.5 2.5 0 0 1 7.5 7H19M16.5 4.5 19 7l-2.5 2.5M19 13v1.5a2.5 2.5 0 0 1-2.5 2.5H5M7.5 19.5 5 17l2.5-2.5" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  up: '<path d="M8 10.5V19H5.5a1 1 0 0 1-1-1v-6.5a1 1 0 0 1 1-1zM8 10.5l3.6-6a1.8 1.8 0 0 1 3.2 1.4L14 9.5h4.3a1.8 1.8 0 0 1 1.7 2.2l-1.4 5.8A2 2 0 0 1 16.7 19H8" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linejoin="round"/>',
  upf: '<path d="M8 10.5V19H5.5a1 1 0 0 1-1-1v-6.5a1 1 0 0 1 1-1zM8 10.5l3.6-6a1.8 1.8 0 0 1 3.2 1.4L14 9.5h4.3a1.8 1.8 0 0 1 1.7 2.2l-1.4 5.8A2 2 0 0 1 16.7 19H8z" fill="currentColor" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  down: '<path d="M16 13.5V5h2.5a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1zM16 13.5l-3.6 6a1.8 1.8 0 0 1-3.2-1.4l.8-3.6H5.7A1.8 1.8 0 0 1 4 12.3l1.4-5.8A2 2 0 0 1 7.3 5H16" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linejoin="round"/>',
  downf: '<path d="M16 13.5V5h2.5a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1zM16 13.5l-3.6 6a1.8 1.8 0 0 1-3.2-1.4l.8-3.6H5.7A1.8 1.8 0 0 1 4 12.3l1.4-5.8A2 2 0 0 1 7.3 5H16z" fill="currentColor" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  search: '<circle cx="10.5" cy="10.5" r="6" stroke="currentColor" stroke-width="2" fill="none"/><path d="m15 15 4.5 4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  home: '<path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linejoin="round"/>',
  album: '<rect x="4" y="4" width="16" height="16" rx="2" stroke="currentColor" stroke-width="1.8" fill="none"/><circle cx="12" cy="12" r="3.2" stroke="currentColor" stroke-width="1.8" fill="none"/>',
  library: '<path d="M5 4v16M9 4v16M13 5l5.5 14.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" fill="none"/>',
  more: '<circle cx="12" cy="5.5" r="1.7" fill="currentColor"/><circle cx="12" cy="12" r="1.7" fill="currentColor"/><circle cx="12" cy="18.5" r="1.7" fill="currentColor"/>',
  chev: '<path d="m6 9 6 6 6-6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  back: '<path d="m15 5-7 7 7 7" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  cast: '<path d="M4 8V6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v11a1.5 1.5 0 0 1-1.5 1.5H14M4 12a7 7 0 0 1 7 7M4 15.5A3.5 3.5 0 0 1 7.5 19" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/>',
  drag: '<path d="M5 9h14M5 15h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  share: '<path d="M12 15V4M8 8l4-4 4 4M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  queue: '<path d="M4 6h12M4 11h12M4 16h7M15 15l5 3-5 3z" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  plus: '<path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  save: '<path d="M4 6h11M4 11h11M4 16h7M18 13v7M14.5 16.5h7" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/>',
  person: '<circle cx="12" cy="8.5" r="3.8" stroke="currentColor" stroke-width="1.8" fill="none"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/>',
  radio: '<circle cx="12" cy="12" r="2.2" fill="currentColor"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round"/>',
  download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  clock: '<circle cx="12" cy="12" r="8" stroke="currentColor" stroke-width="1.8" fill="none"/><path d="M12 7.5V12l3 2" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/>',
  close: '<path d="m6 6 12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="1.8" fill="none"/><rect x="13" y="4" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="1.8" fill="none"/><rect x="4" y="13" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="1.8" fill="none"/><rect x="13" y="13" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="1.8" fill="none"/>',
  list: '<path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  folder: '<path d="M4 7a1.5 1.5 0 0 1 1.5-1.5h4l2 2h7A1.5 1.5 0 0 1 20 9v8.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linejoin="round"/>'
};
const ic = (k, s = 24) => `<svg class="i" style="width:${s}px;height:${s}px" viewBox="0 0 24 24">${ICON[k]}</svg>`;

// ---------- data ----------
const A = (id, title, artist, year, tags) => ({ id, title, artist, year, tags, cover: `covers/${id}.jpg` });
const ALBUMS = [
  A('merry-christmas', 'Merry Christmas', 'Mariah Carey', 1994, ['시즌송']),
  A('midnight-drive', 'Midnight Drive', 'Lunar Tide', 2025, ['인디']),
  A('blue-dawn', '푸른 새벽', '하늘섬', 2025, ['인디']), A('neon-garden', 'Neon Garden', 'The Pastels', 2024, ['K-POP']),
  A('end-of-summer', '여름의 끝', '온새미로', 2024, ['인디']), A('paper-planes', 'Paper Planes', 'Mono Kids', 2024, ['K-POP']),
  A('city-lights', 'City Lights', 'Blue Hour', 2023, ['재즈']), A('the-wind', '바람이 분다', '윤슬', 2023, ['인디']),
  A('golden-hour', 'Golden Hour', 'Sunny Side', 2023, ['K-POP']), A('afterglow', 'Afterglow', 'Velvet Room', 2022, ['R&B']),
  A('counting-stars', '별 헤는 밤', '달무리', 2022, ['재즈']), A('slow-motion', 'Slow Motion', 'Cloud 9', 2021, ['R&B']),
  A('echoes', 'Echoes', 'Northbound', 2021, ['재즈'])
];
const ALB = Object.fromEntries(ALBUMS.map(a => [a.id, a]));
// src: 재생 가능한 음원. local: 사용자가 자기 PC의 파일을 골라서 재생 (서버에 올리지 않음)
const S = (id, title, album, dur, extra) => Object.assign({ id, title, album, artist: ALB[album].artist, dur }, extra || {});
const SONGS = [
  S('md1', 'Midnight Drive', 'midnight-drive', 48, { src: 'audio/midnight-drive.mp3' }),
  S('md2', 'Headlights', 'midnight-drive', 46, { src: 'audio/headlights.mp3' }),
  S('md3', 'Highway 101', 'midnight-drive', 50, { src: 'audio/highway-101.mp3' }),
  S('md4', 'Rearview', 'midnight-drive', 178), S('md5', 'Static Radio', 'midnight-drive', 217),
  S('md6', 'Gas Station Coffee', 'midnight-drive', 195), S('md7', 'Exit 23', 'midnight-drive', 229),
  S('xm1', 'Silent Night', 'merry-christmas', 224),
  S('xm2', 'All I Want for Christmas Is You', 'merry-christmas', 243, { local: true }),
  S('xm3', 'O Holy Night', 'merry-christmas', 268), S('xm4', 'Christmas (Baby Please Come Home)', 'merry-christmas', 155),
  S('xm5', 'Miss You Most (At Christmas Time)', 'merry-christmas', 272), S('xm6', 'Joy to the World', 'merry-christmas', 262),
  S('ng1', 'Neon Garden', 'neon-garden', 201), S('cl1', 'City Lights', 'city-lights', 233), S('gh1', 'Golden Hour', 'golden-hour', 189),
  S('cs1', '별 헤는 밤', 'counting-stars', 251), S('tw1', '바람이 분다', 'the-wind', 244), S('ag1', 'Afterglow', 'afterglow', 210),
  S('ec1', 'Echoes', 'echoes', 199), S('bd1', '푸른 새벽', 'blue-dawn', 215), S('es1', '여름의 끝', 'end-of-summer', 226),
  S('pp1', 'Paper Planes', 'paper-planes', 182), S('sm1', 'Slow Motion', 'slow-motion', 236)
];
const SONG = Object.fromEntries(SONGS.map(s => [s.id, s]));
const playable = s => !!(s.src || (s.local && localURL));
const cov = s => ALB[s.album || s.id].cover;
const fmt = t => { t = Math.max(0, Math.floor(t || 0)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };

// ---------- state ----------
const st = {
  tab: 'home', stack: [{ v: 'home' }],
  queue: [], qi: -1, shuffle: false, repeat: 'off', auto: true,
  likes: new Set(store.get('likes', ['xm2', 'md1'])), dislikes: new Set(store.get('dislikes', [])),
  recent: store.get('recent', ['christmas', 'lunar tide']),
  albumFilter: '전체', albumSort: 'new', albumView: 'grid', albumQ: '',
  playlists: store.get('playlists', [{ name: '겨울 밤 플레이리스트', songs: ['xm2', 'md3', 'cs1'] }, { name: '드라이브할 때', songs: ['md1', 'md2', 'md3', 'cl1'] }])
};
let localURL = null, pendingLocal = null;
const audio = new Audio(); audio.preload = 'metadata';
const saveLikes = () => { store.set('likes', [...st.likes]); store.set('dislikes', [...st.dislikes]); };

// ---------- toast ----------
let tt;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), 1800); }

// ---------- views ----------
const songRow = (s, opt = {}) => {
  const cur = st.queue[st.qi] === s.id;
  const sub = opt.sub || (s.artist + (opt.showAlbum ? ' · ' + ALB[s.album].title : ''));
  return `<div class="song ${cur ? 'playing' : ''}" data-act="play" data-id="${s.id}" data-ctx="${opt.ctx || ''}" role="button">
    ${opt.rank ? `<span class="rank">${opt.rank}</span>` : ''}
    <div class="cover" style="background-image:url(${cov(s)})"></div>
    <div class="meta"><div class="tt">${esc(s.title)}</div><div class="ta">${esc(sub)}${playable(s) || s.local ? '' : ' <span class="na">· 미리듣기 없음</span>'}</div></div>
    <button class="more" data-act="more" data-id="${s.id}" aria-label="더보기">${ic('more')}</button></div>`;
};
const albumCard = a => `<button class="acard rel" data-act="album" data-id="${a.id}">
  <div class="cover" style="background-image:url(${a.cover})"></div>
  ${a.id === 'merry-christmas' ? '<span class="badge">♪ 재생 가능</span>' : a.id === 'midnight-drive' ? '<span class="badge">♪ 3곡 재생</span>' : ''}
  <div><div class="t1">${esc(a.title)}</div><div class="t2">${esc(a.artist)} · ${a.year}</div></div></button>`;
const chipsHTML = (items, on, act) => `<div class="chips">${items.map(c => `<button class="chip ${c === on ? 'on' : ''}" data-act="${act}" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</div>`;

const VIEWS = {
  home() {
    const h = new Date().getHours();
    const greet = h < 12 ? '좋은 아침이에요' : h < 18 ? '좋은 오후예요' : '좋은 저녁이에요';
    const quick = ['xm2', 'md1', 'md2', 'md3'].map(id => songRow(SONG[id], { showAlbum: true, ctx: 'quick' })).join('');
    const chart = ['xm2', 'md1', 'md3', 'cl1', 'gh1'].map((id, i) => songRow(SONG[id], { rank: i + 1, ctx: 'chart' })).join('');
    return `<div class="navbar" style="padding:10px 20px 0;height:54px">
        <div class="logo" style="width:30px;height:30px;background:var(--ink);color:#fff">${ic('play', 18)}</div><b style="font-size:20px">Music Play</b><span class="sp"></span>
        <button data-act="toast" data-v="연결할 수 있는 기기가 없어요">${ic('cast')}</button><button data-act="tab" data-v="search">${ic('search')}</button>
        <div class="cover" style="width:32px;height:32px;border-radius:16px;background-image:url(covers/artist-profile.jpg)"></div></div>
      <div style="margin-top:14px">${chipsHTML(['에너지 충전', '휴식', '운동', '집중', '출퇴근길', '잠잘 때'], st.mood, 'mood')}</div>
      <div class="sub" style="margin:16px 20px 0">${greet}, 현호 님</div>
      <div class="sec" style="margin-top:6px"><span class="h2">빠른 선곡</span><button class="pill" data-act="playlist" data-v="quick">모두 재생</button></div>
      ${quick}
      <div style="height:24px"></div>
      <button class="banner" data-act="album" data-id="merry-christmas" style="background-image:url(covers/merry-christmas.jpg)">
        <span class="k">크리스마스 특집</span><span class="b1">All I Want for Christmas Is You</span>
        <span class="b2">Mariah Carey · 지금 가장 많이 듣는 시즌송</span><span class="pb" data-act="play" data-id="xm2">${ic('play')}</span></button>
      <div class="sec"><span class="h2">최근 재생한 앨범</span><button class="pill" data-act="tab" data-v="albums">모두 보기</button></div>
      <div class="hscroll">${ALBUMS.slice(0, 6).map(albumCard).join('')}</div>
      <div class="sec"><span class="h2">인기 차트</span><button class="pill" data-act="playlist" data-v="chart">모두 재생</button></div>
      ${chart}<div class="spacer"></div>`;
  },
  albums() {
    let list = ALBUMS.filter(a => st.albumFilter === '전체' ? true
      : st.albumFilter === '좋아요' ? SONGS.some(s => s.album === a.id && st.likes.has(s.id))
        : st.albumFilter === '최근 추가' ? a.year >= 2024 : a.tags.includes(st.albumFilter));
    const q = st.albumQ.trim().toLowerCase();
    if (q) list = list.filter(a => (a.title + a.artist).toLowerCase().includes(q));
    const sorters = { new: (a, b) => b.year - a.year, old: (a, b) => a.year - b.year, name: (a, b) => a.title.localeCompare(b.title, 'ko') };
    list = list.slice().sort(sorters[st.albumSort]);
    if (st.albumSort === 'new') list.sort((a, b) => (b.id === 'merry-christmas') - (a.id === 'merry-christmas'));
    const sortLabel = { new: '최신순', old: '오래된순', name: '이름순' }[st.albumSort];
    return `<div class="row pad" style="margin-top:8px"><span class="h1">앨범</span><span style="flex:1"></span>
        <button data-act="view" aria-label="보기 전환">${ic(st.albumView === 'grid' ? 'list' : 'grid')}</button></div>
      <label class="searchbar">${ic('search')}<input id="albumQ" placeholder="앨범, 아티스트 검색" value="${esc(st.albumQ)}"></label>
      ${chipsHTML(['전체', '최근 추가', '좋아요', '시즌송', 'K-POP', '인디', '재즈', 'R&B'], st.albumFilter, 'afilter')}
      <div class="row pad" style="margin:18px 0 14px"><span class="sub">총 ${list.length}개의 앨범</span><span style="flex:1"></span>
        <button data-act="sort" class="row" style="font-size:13px;font-weight:500">${sortLabel}${ic('chev', 20)}</button></div>
      <div class="${st.albumView}">${list.map(albumCard).join('') || '<div class="empty">조건에 맞는 앨범이 없어요</div>'}</div><div class="spacer"></div>`;
  },
  album(p) {
    const a = ALB[p.id]; const tracks = SONGS.filter(s => s.album === a.id);
    const total = tracks.reduce((n, s) => n + s.dur, 0);
    return `<div class="navbar"><button data-act="back">${ic('back')}</button><span class="sp"></span>
        <button data-act="tab" data-v="search">${ic('search')}</button><button data-act="more" data-id="${tracks[0].id}">${ic('more')}</button></div>
      <img class="dcover" src="${a.cover}" alt="">
      <div class="center" style="margin-top:16px"><div style="font-size:24px;font-weight:700">${esc(a.title)}</div>
        <button data-act="artist" data-v="${esc(a.artist)}" style="font-size:15px;font-weight:500;margin-top:4px">${esc(a.artist)}</button>
        <div class="sub" style="margin-top:2px">정규 앨범 · ${a.year} · ${tracks.length}곡 · ${Math.round(total / 60)}분</div></div>
      <div class="actions"><button class="circ" data-act="toast" data-v="오프라인 저장을 시작했어요">${ic('download')}</button>
        <button class="circ" data-act="toast" data-v="보관함에 저장했어요">${ic('save')}</button>
        <button class="bigplay" data-act="playalbum" data-id="${a.id}">${ic('play', 28)}</button>
        <button class="circ" data-act="share">${ic('share')}</button>
        <button class="circ" data-act="shufflealbum" data-id="${a.id}">${ic('shuffle')}</button></div>
      ${a.id === 'merry-christmas' && !localURL ? '<div class="note">이 앨범의 <b>All I Want for Christmas Is You</b>는 저작권 때문에 서버에 음원을 올리지 않았어요. 재생하면 본인 PC에 있는 mp3를 골라서 들을 수 있어요(파일은 업로드되지 않아요).</div>' : ''}
      <div class="divider"></div>
      ${tracks.map((s, i) => `<div class="track ${st.queue[st.qi] === s.id ? 'playing' : ''} ${playable(s) || s.local ? '' : 'disabled'}" data-act="play" data-id="${s.id}" data-ctx="album:${a.id}" role="button">
        <span class="n">${i + 1}</span><div class="meta"><div class="tt">${esc(s.title)}</div><div class="ta">${esc(s.artist)}${s.src || s.local ? ' · ♪ 재생 가능' : ''}</div></div>
        <span class="d">${fmt(s.dur)}</span><button class="more" data-act="more" data-id="${s.id}">${ic('more')}</button></div>`).join('')}
      <div class="sub" style="padding:20px;font-size:12px;color:var(--faint)">© ${a.year} Music Play Records (데모)</div><div class="spacer"></div>`;
  },
  artist(p) {
    const name = p.name; const albums = ALBUMS.filter(a => a.artist === name);
    const songs = SONGS.filter(s => s.artist === name).slice(0, 5);
    const img = name === 'Lunar Tide' ? 'covers/artist-lunar-tide.jpg' : name === 'Mariah Carey' ? 'covers/artist-mariah-carey.jpg' : albums[0].cover;
    const subs = st.subs && st.subs.has(name);
    return `<div class="hero" style="background-image:url(${img})"></div>
      <button data-act="back" class="circ" style="position:absolute;top:8px;left:16px;background:#fff;z-index:2">${ic('back')}</button>
      <div class="pad" style="margin-top:-60px;position:relative;z-index:1"><div style="font-size:32px;font-weight:700">${esc(name)}</div>
        <div class="sub">구독자 12.4만명 · 월간 청취자 48만명</div>
        <div class="row" style="gap:10px;margin-top:14px"><button class="btn ${subs ? 'line' : 'dark'}" data-act="sub" data-v="${esc(name)}">${subs ? '구독 중' : '구독'}</button>
        <button class="btn line" data-act="shuffleartist" data-v="${esc(name)}">${ic('shuffle')}셔플</button>
        <button class="btn line" data-act="shuffleartist" data-v="${esc(name)}">${ic('radio')}라디오</button></div></div>
      <div class="sec"><span class="h2">인기곡</span></div>${songs.map((s, i) => songRow(s, { rank: i + 1, ctx: 'artist:' + name })).join('')}
      <div class="sec"><span class="h2">앨범</span></div><div class="hscroll">${albums.map(albumCard).join('')}</div><div class="spacer"></div>`;
  },
  search(p) {
    const q = (p && p.q) || '';
    const genres = [['시즌송', '#b3132a'], ['K-POP', '#6b4cff'], ['인디', '#2f8f6b'], ['재즈', '#c98a1a'], ['R&B', '#a03c78'], ['로파이', '#334a7d']];
    if (!q) return `<label class="searchbar" style="border-radius:22px;height:44px;margin-top:10px">${ic('search')}<input id="q" placeholder="노래, 앨범, 아티스트 검색" autocomplete="off"></label>
      <div class="sec" style="margin-top:10px"><span class="h2" style="font-size:16px">최근 검색</span>${st.recent.length ? '<button class="sub" data-act="clearrecent">전체 삭제</button>' : ''}</div>
      ${st.recent.map(r => `<button class="sug" data-act="q" data-v="${esc(r)}">${ic('clock')}${esc(r)}</button>`).join('') || '<div class="empty">최근 검색어가 없어요</div>'}
      <div class="divider" style="margin-top:8px"></div><div class="sec"><span class="h2">분위기 및 장르</span></div>
      <div class="grid" style="gap:10px 12px">${genres.map(([g, c]) => `<button class="genre" data-act="genre" data-v="${g}"><i style="background:${c}"></i>${g}</button>`).join('')}</div><div class="spacer"></div>`;
    const ql = q.toLowerCase();
    const songs = SONGS.filter(s => (s.title + ' ' + s.artist + ' ' + ALB[s.album].title + ' ' + ALB[s.album].tags.join(' ')).toLowerCase().includes(ql));
    const albums = ALBUMS.filter(a => (a.title + ' ' + a.artist + ' ' + a.tags.join(' ')).toLowerCase().includes(ql));
    const top = songs.find(s => playable(s) || s.local) || songs[0];
    return `<label class="searchbar" style="border-radius:22px;height:44px;margin-top:10px"><button data-act="q" data-v="">${ic('back')}</button><input id="q" value="${esc(q)}" autocomplete="off"><button data-act="q" data-v="">${ic('close')}</button></label>
      ${!songs.length && !albums.length ? `<div class="empty">"${esc(q)}"에 대한 검색결과가 없어요</div>` : ''}
      ${top ? `<div class="sec" style="margin-top:6px"><span class="h2" style="font-size:18px">상위 검색결과</span></div>
        <div class="row" style="margin:0 20px;background:var(--surface);border-radius:12px;padding:16px;gap:16px" data-act="play" data-id="${top.id}" role="button">
        <div class="cover" style="width:96px;height:96px;background-image:url(${cov(top)})"></div><div style="min-width:0"><div style="font-weight:700;font-size:16px">${esc(top.title)}</div>
        <div class="sub" style="margin:4px 0 10px">노래 · ${esc(top.artist)}</div><span class="btn dark" style="height:28px;font-size:13px">${ic('play', 18)}재생</span></div></div>` : ''}
      ${songs.length ? `<div class="sec"><span class="h2" style="font-size:18px">노래</span></div>${songs.slice(0, 6).map(s => songRow(s, { showAlbum: true, ctx: 'search' })).join('')}` : ''}
      ${albums.length ? `<div class="sec"><span class="h2" style="font-size:18px">앨범</span></div><div class="list">${albums.map(albumCard).join('')}</div>` : ''}<div class="spacer"></div>`;
  },
  library() {
    const liked = [...st.likes].filter(id => SONG[id]);
    return `<div class="row pad" style="margin-top:8px"><span class="h1">보관함</span><span style="flex:1"></span><button data-act="tab" data-v="search">${ic('search')}</button></div>
      <div style="margin:14px 0 6px">${chipsHTML(['재생목록', '노래', '앨범', '아티스트'], st.libChip || '재생목록', 'libchip')}</div>
      ${(st.libChip || '재생목록') === '재생목록' ? `
        <div class="song" data-act="liked" role="button"><div class="libthumb">${ic('upf')}</div><div class="meta"><div class="tt">좋아요 표시한 음악</div><div class="ta">자동 재생목록 · ${liked.length}곡</div></div></div>
        ${st.playlists.map((p, i) => `<div class="song" data-act="pl" data-v="${i}" role="button"><div class="libthumb" style="background-image:url(${cov(SONG[p.songs[0]] || SONGS[0])})"></div><div class="meta"><div class="tt">${esc(p.name)}</div><div class="ta">재생목록 · 이현호 · ${p.songs.length}곡</div></div></div>`).join('')}
        <div class="song" data-act="newpl" role="button"><div class="libthumb">${ic('plus')}</div><div class="meta"><div class="tt">새 재생목록 만들기</div></div></div>
        <div class="song" data-act="pickfile" role="button"><div class="libthumb">${ic('folder')}</div><div class="meta"><div class="tt">내 기기의 음악 파일 열기</div><div class="ta">mp3를 골라 바로 재생 (업로드 없음)</div></div></div>`
        : (st.libChip === '노래' ? (liked.map(id => songRow(SONG[id], { ctx: 'liked' })).join('') || '<div class="empty">좋아요 표시한 노래가 없어요</div>')
          : st.libChip === '앨범' ? `<div class="list">${ALBUMS.slice(0, 4).map(albumCard).join('')}</div>`
            : ['Lunar Tide', 'Mariah Carey'].map(n => `<div class="song" data-act="artist" data-v="${n}" role="button"><div class="cover" style="width:56px;height:56px;border-radius:28px;background-image:url(covers/artist-${n.toLowerCase().replace(' ', '-')}.jpg)"></div><div class="meta"><div class="tt">${n}</div><div class="ta">아티스트</div></div></div>`).join(''))}
      <div class="spacer"></div>`;
  },
  list(p) {
    const ids = p.ids.filter(id => SONG[id]);
    return `<div class="navbar"><button data-act="back">${ic('back')}</button></div>
      <div class="pad"><div class="h1">${esc(p.title)}</div><div class="sub" style="margin:4px 0 16px">${ids.length}곡</div>
      <button class="btn dark" data-act="playids" data-v="${ids.join(',')}">${ic('play', 18)}모두 재생</button></div><div style="height:12px"></div>
      ${ids.map(id => songRow(SONG[id], { ctx: 'list' })).join('') || '<div class="empty">아직 곡이 없어요. 곡의 ⋮ 메뉴에서 추가해 보세요.</div>'}<div class="spacer"></div>`;
  }
};

// ---------- render ----------
function cur() { return st.stack[st.stack.length - 1]; }
function render(keepScroll) {
  const v = $('#view'); const y = v.scrollTop;
  const c = cur(); v.innerHTML = VIEWS[c.v](c);
  v.scrollTop = keepScroll ? y : 0;
  document.querySelectorAll('.tabbar button').forEach(b => b.classList.toggle('on', b.dataset.v === st.tab));
  const qi = $('#q'); if (qi) { qi.oninput = debounce(() => { c.q = qi.value; render(true); const n = $('#q'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); qi.onkeydown = e => { if (e.key === 'Enter' && qi.value.trim()) addRecent(qi.value.trim()); }; }
  const aq = $('#albumQ'); if (aq) aq.oninput = debounce(() => { st.albumQ = aq.value; render(true); const n = $('#albumQ'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 200);
}
function debounce(fn, ms) { let t; return () => { clearTimeout(t); t = setTimeout(fn, ms); }; }
function nav(v, p) { st.stack.push(Object.assign({ v }, p || {})); render(); }
function addRecent(q) { st.recent = [q, ...st.recent.filter(r => r !== q)].slice(0, 6); store.set('recent', st.recent); }

// ---------- player ----------
function setQueue(ids, start) { st.queue = ids.slice(); st.qi = Math.max(0, st.queue.indexOf(start)); }
function load(id, autoplay = true) {
  const s = SONG[id];
  if (s.local && !localURL) { pendingLocal = id; askFile(); return false; }
  if (!playable(s)) { toast('음원이 없는 데모 곡이에요 (♪ 표시된 곡만 재생돼요)'); return false; }
  st.qi = st.queue.indexOf(id);
  audio.src = s.local ? localURL : s.src;
  if (autoplay) audio.play().catch(() => { });
  updatePlayer(); render(true);
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: s.title, artist: s.artist, album: ALB[s.album].title, artwork: [{ src: cov(s), sizes: '600x600', type: 'image/jpeg' }] });
  }
  return true;
}
function playSong(id, ctxIds) {
  if (ctxIds) setQueue(ctxIds, id); else if (!st.queue.includes(id)) { st.queue.splice(st.qi + 1, 0, id); }
  return load(id);
}
function step(dir, auto) {
  if (!st.queue.length) return;
  if (auto && st.repeat === 'one') { audio.currentTime = 0; audio.play(); return; }
  if (!auto && dir < 0 && audio.currentTime > 3) { audio.currentTime = 0; return; }
  const n = st.queue.length;
  for (let k = 1; k <= n; k++) {
    let i;
    if (st.shuffle && dir > 0) i = Math.floor(Math.random() * n);
    else { i = st.qi + dir * k; if (i >= n || i < 0) { if (st.repeat === 'all' || !auto) i = (i + n) % n; else { audio.pause(); return; } } }
    const s = SONG[st.queue[i]];
    if (i !== st.qi && (playable(s))) { load(s.id); return; }
  }
}
function curSong() { return SONG[st.queue[st.qi]]; }
function updatePlayer() {
  const s = curSong(); const mini = $('#mini');
  if (!s) { mini.hidden = true; return; }
  mini.hidden = false;
  $('#miniCover').style.backgroundImage = `url(${cov(s)})`; $('#miniT').textContent = s.title; $('#miniA').textContent = s.artist;
  $('#art').style.backgroundImage = `url(${cov(s)})`; $('#pT').textContent = s.title; $('#pA').textContent = s.artist;
  $('#pFrom').textContent = ALB[s.album].title;
  const paused = audio.paused;
  $('#miniPP').innerHTML = ic(paused ? 'play' : 'pause'); $('#pPP').innerHTML = ic(paused ? 'play' : 'pause', 36);
  $('#player').classList.toggle('paused', paused);
  $('#like').innerHTML = ic(st.likes.has(s.id) ? 'upf' : 'up'); $('#like').classList.toggle('on', st.likes.has(s.id));
  $('#dislike').innerHTML = ic(st.dislikes.has(s.id) ? 'downf' : 'down');
  $('#shuf').classList.toggle('on', st.shuffle);
  $('#rep').classList.toggle('on', st.repeat !== 'off'); $('#rep').innerHTML = ic('repeat') + (st.repeat === 'one' ? '<b>1</b>' : '');
  document.querySelectorAll('[data-cur]').forEach(el => { el.style.backgroundImage = `url(${cov(s)})`; });
  document.querySelectorAll('[data-curt]').forEach(el => el.textContent = s.title);
  document.querySelectorAll('[data-cura]').forEach(el => el.textContent = s.artist);
  document.querySelectorAll('[data-curpp]').forEach(el => el.innerHTML = ic(paused ? 'play' : 'pause'));
  renderQueue(); renderLyrics();
}
function tick() {
  const d = audio.duration || (curSong() && curSong().dur) || 0, t = audio.currentTime || 0, p = d ? t / d * 100 : 0;
  $('#miniProg').style.width = p + '%';
  const sk = $('#seek'); if (!sk.dragging) { sk.value = p; sk.style.setProperty('--p', p + '%'); }
  $('#tCur').textContent = fmt(t); $('#tDur').textContent = fmt(d);
  const lines = document.querySelectorAll('#lyrBody p'); const k = Math.floor(t / 4) % (lines.length || 1);
  lines.forEach((l, i) => { l.className = i < k ? 'past' : i === k ? 'now' : ''; });
}
function renderQueue() {
  const b = $('#queueBody'); if (!b) return;
  b.innerHTML = `<div class="row pad" style="margin:14px 0 8px"><div style="flex:1"><div class="sub">재생 중인 목록</div><div style="font-weight:700;font-size:18px">${esc(curSong() ? ALB[curSong().album].title : '')} 믹스</div></div>
    <span class="sub" style="margin-right:10px">자동재생</span><button class="toggle ${st.auto ? '' : 'off'}" data-act="auto"></button></div>` +
    st.queue.map((id, i) => { const s = SONG[id]; return `<div class="qrow ${i === st.qi ? 'cur' : ''}" data-act="qplay" data-i="${i}" role="button"><div class="cover" style="background-image:url(${cov(s)})"></div>
      <div class="meta"><div class="tt">${esc(s.title)}</div><div class="ta">${esc(s.artist)}${i === st.qi ? ' · 재생 중' : playable(s) || s.local ? '' : ' · 미리듣기 없음'}</div></div>
      ${i !== st.qi ? `<button class="more" data-act="qdel" data-i="${i}" aria-label="대기열에서 삭제">${ic('close', 20)}</button>` : ic('drag')}</div>`; }).join('');
}
function renderLyrics() {
  const s = curSong(); const b = $('#lyrBody'); if (!b || !s) return;
  b.innerHTML = s.src ? `<p>♪ 이 곡은 연주곡이에요</p><p>Music Play 자작 데모 트랙</p><p>${esc(s.title)}</p><p>— ${esc(s.artist)} —</p>`
    : `<p>♪ 가사 영역</p><p>실제 서비스에서는 라이선스를 받은</p><p>가사가 여기에 표시돼요</p><p>지금 부르는 줄은 이렇게 강조되고</p><p>지나간 줄은 흐리게 바뀌어요</p><p>Lorem ipsum dolor sit amet</p><p>consectetur adipiscing elit</p>`;
}
function askFile() {
  openSheet(`<div style="padding:0 20px 10px"><div style="font-weight:700;font-size:17px;margin-bottom:6px">내 기기의 음악 파일로 재생</div>
    <div class="sub" style="line-height:1.6">이 곡은 저작권 때문에 사이트에 음원을 올리지 않았어요. 갖고 있는 mp3 파일을 고르면 이 브라우저 안에서만 재생돼요. 파일은 어디에도 업로드되지 않아요.</div></div>
    <div class="menu"><button data-act="pickfile">${ic('folder')}파일 선택</button><button data-act="closesheet">${ic('close')}취소</button></div>`);
}

// ---------- sheet ----------
function openSheet(html) { $('#sheetBody').innerHTML = html; $('#dim').classList.add('open'); $('#sheet').classList.add('open'); }
function closeSheet() { $('#dim').classList.remove('open'); $('#sheet').classList.remove('open'); }
function moreSheet(id) {
  const s = SONG[id];
  openSheet(`<div class="row" style="gap:12px;padding:0 20px 14px;border-bottom:1px solid var(--line)"><div class="cover" style="width:48px;height:48px;border-radius:6px;background-image:url(${cov(s)})"></div>
    <div style="min-width:0"><div style="font-weight:700">${esc(s.title)}</div><div class="sub">${esc(s.artist)}</div></div></div>
    <div class="menu" style="margin-top:6px">
      <button data-act="playnext" data-id="${id}">${ic('queue')}다음 곡으로 재생</button>
      <button data-act="addq" data-id="${id}">${ic('save')}대기열에 추가</button>
      <button data-act="addpl" data-id="${id}">${ic('plus')}재생목록에 저장</button>
      <button data-act="like" data-id="${id}">${ic(st.likes.has(id) ? 'upf' : 'up')}${st.likes.has(id) ? '좋아요 취소' : '좋아요 표시'}</button>
      <button data-act="album" data-id="${s.album}">${ic('album')}앨범으로 이동</button>
      <button data-act="artist" data-v="${esc(s.artist)}">${ic('person')}아티스트로 이동</button>
      <button data-act="share">${ic('share')}공유</button></div>`);
}
function togglePanel(which) {
  ['queue', 'lyrics'].forEach(k => $('#' + k).classList.toggle('open', k === which));
  if (which === 'lyrics') renderLyrics(); if (which === 'queue') renderQueue();
}

// ---------- events ----------
function ctxIds(ctx, id) {
  if (!ctx) return null;
  if (ctx.startsWith('album:')) return SONGS.filter(s => s.album === ctx.slice(6)).map(s => s.id);
  if (ctx.startsWith('artist:')) return SONGS.filter(s => s.artist === ctx.slice(7)).map(s => s.id);
  if (ctx === 'quick') return ['xm2', 'md1', 'md2', 'md3'];
  if (ctx === 'chart') return ['xm2', 'md1', 'md3', 'cl1', 'gh1'];
  if (ctx === 'liked') return [...st.likes];
  if (ctx === 'list' && cur().ids) return cur().ids;
  return [id];
}
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const a = el.dataset.act, id = el.dataset.id, v = el.dataset.v;
  e.stopPropagation();
  switch (a) {
    case 'tab': st.tab = v; st.stack = [{ v }]; render(); closeAll(); break;
    case 'back': if (st.stack.length > 1) { st.stack.pop(); render(); } break;
    case 'album': closeSheet(); closeAll(); nav('album', { id }); break;
    case 'artist': closeSheet(); closeAll(); nav('artist', { name: v }); break;
    case 'play': if (playSong(id, ctxIds(el.dataset.ctx, id) || ctxIds('album:' + SONG[id].album))) openPlayer(); break;
    case 'playalbum': { const ids = ctxIds('album:' + id); const f = ids.find(i => SONG[i].src || SONG[i].local); setQueue(ids, f); load(f); openPlayer(); break; }
    case 'shufflealbum': case 'shuffleartist': {
      const ids = (a === 'shufflealbum' ? ctxIds('album:' + id) : ctxIds('artist:' + v)).filter(i => SONG[i].src || SONG[i].local).sort(() => Math.random() - .5);
      st.shuffle = true; setQueue(ids, ids[0]); load(ids[0]); openPlayer(); break; }
    case 'playlist': { const ids = ctxIds(v); const f = ids.find(i => SONG[i].src) ; setQueue(ids, f); load(f); break; }
    case 'playids': { const ids = v.split(',').filter(Boolean); const f = ids.find(i => playable(SONG[i]) || SONG[i].local); if (f) { setQueue(ids, f); load(f); } break; }
    case 'more': moreSheet(id); break;
    case 'closesheet': closeSheet(); break;
    case 'playnext': st.queue = st.queue.filter((q, i) => q !== id || i === st.qi); st.queue.splice(st.qi + 1, 0, id); if (st.qi < 0) { st.qi = 0; load(id); } closeSheet(); renderQueue(); toast('다음 곡으로 재생해요'); break;
    case 'addq': if (!st.queue.includes(id)) st.queue.push(id); if (st.qi < 0) { st.qi = 0; load(id); } closeSheet(); renderQueue(); toast('대기열에 추가했어요'); break;
    case 'addpl': openSheet(`<div style="padding:0 20px 8px;font-weight:700;font-size:17px">재생목록에 저장</div><div class="menu">${st.playlists.map((p, i) => `<button data-act="addto" data-i="${i}" data-id="${id}">${ic('save')}${esc(p.name)}</button>`).join('')}<button data-act="newpl" data-id="${id}">${ic('plus')}새 재생목록</button></div>`); break;
    case 'addto': { const p = st.playlists[+el.dataset.i]; if (!p.songs.includes(id)) p.songs.push(id); store.set('playlists', st.playlists); closeSheet(); toast(`'${p.name}'에 저장했어요`); render(true); break; }
    case 'newpl': { const name = prompt('새 재생목록 이름', '나의 재생목록 ' + (st.playlists.length + 1)); if (name) { st.playlists.push({ name, songs: id ? [id] : [] }); store.set('playlists', st.playlists); toast('재생목록을 만들었어요'); } closeSheet(); render(true); break; }
    case 'like': case 'plike': { const sid = id || (curSong() && curSong().id); if (!sid) break; if (st.likes.has(sid)) st.likes.delete(sid); else { st.likes.add(sid); st.dislikes.delete(sid); toast('좋아요 표시한 음악에 추가했어요'); } saveLikes(); closeSheet(); updatePlayer(); render(true); break; }
    case 'pdislike': { const sid = curSong() && curSong().id; if (!sid) break; if (st.dislikes.has(sid)) st.dislikes.delete(sid); else { st.dislikes.add(sid); st.likes.delete(sid); toast('이 곡을 덜 추천할게요'); } saveLikes(); updatePlayer(); break; }
    case 'share': closeSheet(); (navigator.clipboard ? navigator.clipboard.writeText(location.href).then(() => toast('링크를 복사했어요'), () => toast('공유 링크: ' + location.href)) : toast(location.href)); break;
    case 'toast': toast(v); break;
    case 'mood': st.mood = st.mood === v ? null : v; render(true); toast(st.mood ? `'${v}' 분위기로 추천을 바꿨어요` : '추천을 초기화했어요'); break;
    case 'afilter': st.albumFilter = v; render(true); break;
    case 'sort': st.albumSort = { new: 'old', old: 'name', name: 'new' }[st.albumSort]; render(true); break;
    case 'view': st.albumView = st.albumView === 'grid' ? 'list' : 'grid'; render(true); break;
    case 'q': cur().q = v; if (v) addRecent(v); render(); break;
    case 'genre': cur().q = v; render(); break;
    case 'clearrecent': st.recent = []; store.set('recent', []); render(true); break;
    case 'libchip': st.libChip = v; render(true); break;
    case 'liked': nav('list', { title: '좋아요 표시한 음악', ids: [...st.likes] }); break;
    case 'pl': { const p = st.playlists[+v]; nav('list', { title: p.name, ids: p.songs }); break; }
    case 'sub': st.subs = st.subs || new Set(); st.subs.has(v) ? st.subs.delete(v) : st.subs.add(v); toast(st.subs.has(v) ? '구독했어요' : '구독을 취소했어요'); render(true); break;
    case 'pickfile': closeSheet(); $('#file').click(); break;
    case 'mini': openPlayer(); break;
    case 'minipp': case 'pp': if (!curSong()) break; audio.paused ? audio.play() : audio.pause(); break;
    case 'mininext': case 'next': step(1); break;
    case 'prev': step(-1); break;
    case 'close': $('#player').classList.remove('open'); break;
    case 'shuf': st.shuffle = !st.shuffle; toast(st.shuffle ? '셔플 켜짐' : '셔플 꺼짐'); updatePlayer(); break;
    case 'rep': st.repeat = { off: 'all', all: 'one', one: 'off' }[st.repeat]; toast({ off: '반복 끔', all: '전체 반복', one: '한 곡 반복' }[st.repeat]); updatePlayer(); break;
    case 'panel': togglePanel(v); break;
    case 'closepanel': togglePanel(null); break;
    case 'qplay': load(st.queue[+el.dataset.i]); break;
    case 'qdel': { const i = +el.dataset.i; st.queue.splice(i, 1); if (i < st.qi) st.qi--; renderQueue(); break; }
    case 'auto': st.auto = !st.auto; renderQueue(); break;
    case 'seg': document.querySelectorAll('.seg button').forEach(b => b.classList.toggle('on', b === el)); if (v === 'video') toast('이 곡은 뮤직비디오가 없어요'); break;
  }
});
function openPlayer() { if (curSong()) $('#player').classList.add('open'); }
function closeAll() { $('#player').classList.remove('open'); togglePanel(null); }
$('#dim').onclick = closeSheet;
$('#file').onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  if (localURL) URL.revokeObjectURL(localURL);
  localURL = URL.createObjectURL(f);
  const id = pendingLocal || 'xm2'; pendingLocal = null;
  if (!st.queue.includes(id)) setQueue(ctxIds('album:' + SONG[id].album), id);
  load(id); openPlayer(); render(true); e.target.value = '';
};
const seek = $('#seek');
seek.oninput = () => { seek.dragging = true; seek.style.setProperty('--p', seek.value + '%'); };
seek.onchange = () => { if (audio.duration) audio.currentTime = seek.value / 100 * audio.duration; seek.dragging = false; };
audio.addEventListener('timeupdate', tick);
audio.addEventListener('loadedmetadata', tick);
audio.addEventListener('play', updatePlayer);
audio.addEventListener('pause', updatePlayer);
audio.addEventListener('ended', () => { if (st.auto || st.repeat !== 'off') step(1, true); });
if ('mediaSession' in navigator) {
  navigator.mediaSession.setActionHandler('play', () => audio.play());
  navigator.mediaSession.setActionHandler('pause', () => audio.pause());
  navigator.mediaSession.setActionHandler('nexttrack', () => step(1));
  navigator.mediaSession.setActionHandler('previoustrack', () => step(-1));
}
document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  if (e.code === 'Space' && curSong()) { e.preventDefault(); audio.paused ? audio.play() : audio.pause(); }
  if (e.key === 'Escape') { closeSheet(); togglePanel(null); }
});

render(); setQueue(['xm2', 'md1', 'md2', 'md3'], 'md1'); load('md1', false);
setTimeout(() => $('#splash').classList.add('hide'), 1300);
