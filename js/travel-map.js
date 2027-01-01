/* ============================================================
   travel-map.js — 🗺️ 일정 지도 (famtrip v1.3.0-r1 · ③ 미니멀 OpenStreetMap)
   · 어른 모드: 오늘 동선/전체/📌 미정 포함 · 위치 수정(핀 드래그 · 지도 탭 · 재검색)
   · 아이 모드: 같은 지도를 읽기 전용으로 (위치 수정 숨김 · 📌 미정 제외 · 큰 글씨)
   · 지도 라이브러리: 로컬 vendor/leaflet.* (오프라인 · CDN 차단에도 안전)
   · 타일: 공식 OpenStreetMap https://tile.openstreetmap.org/{z}/{x}/{y}.png
   · 좌표 검색: Nominatim (1초 간격 순차 · 찾은 좌표는 item/stay 에 저장해 다시 안 묻기)
   · v1.12.0-r4: 주소·이름 검색어 정제(한·일 혼합·호선/역/도보 노이즈 제거 · addressJa/En → postal → name 우선)
     · mapUrl 좌표(@lat,lng · !3d!4d · q=lat,lng) 직접 인식 · 위치 수정에서 구글 지도 링크/위도,경도 붙여넣기 즉시 핀 이동
   · 기간별 숙소(stays: checkIn/checkOut/place) 와 예전 trip.hotel 모두 store.js 의 stayForDate 가 맞춰 준다
   · 가족 사진은 절대 읽거나 보내지 않는다 (사진 코드 없음)
   ============================================================ */
(function (FT) {
  'use strict';
  const S = FT.Store;
  const esc = S.esc;

  const OSM_TILE = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const OSM_ATTR = '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>';
  const GEO_URL = 'https://nominatim.openstreetmap.org/search';
  const UND = S.UNDECIDED;
  const EDIT_ZOOM = 16;

  const geoCache = new Map();       // normalized query -> array of Nominatim results (session only)
  let geoChain = Promise.resolve();
  let geoLastAt = 0;

  let leafletPromise = null;
  let overlay = null;               // .ps-app element
  let state = null;                 // current main map state
  let edit = null;                  // current edit overlay state
  let geoRunning = false;
  let keyHandler = null;
  let resizeHandler = null;

  function sleep(ms) { return new Promise((res) => setTimeout(res, ms)); }

  function numOrNull(v) {
    if (v == null || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  function coordOf(o) {
    if (!o) return null;
    const lat = numOrNull(o.lat), lng = numOrNull(o.lng);
    if (lat != null && lng != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat: lat, lng: lng };
    /* v1.12.0-r4 — 저장된 lat/lng 가 없어도 mapUrl 안의 좌표(@lat,lng · !3d!4d · q=lat,lng)를 위치로 인정 */
    const mu = String(o.mapUrl || '').trim();
    if (mu) {
      const c = parseMapCoords(mu);
      if (c) return c;
    }
    return null;
  }
  function shortLabel(v, max) {
    const s = String(v == null ? '' : v).trim();
    const m = max || 10;
    if (s.length <= m) return s;
    return s.slice(0, m).replace(/\s+$/, '') + '…';
  }
  function sameCoord(a, b) {
    if (!a || !b) return false;
    return Math.abs(a.lat - b.lat) < 0.0008 && Math.abs(a.lng - b.lng) < 0.0008;
  }
  /* v1.12.0-r4 — 숙소/일정 자동 검색어 우선순위
     · addressJa → addressEn → (주소 + 우편번호) → name → postalCode → place(예전 위치 메모) → address
     · 한·일 혼합·쉼표 문구는 cleanGeoQuery 로 정제(호선·호·역·출구·도보 제거 · 현지 주소 구간 우선) */
  function pushGeoQuery(list, raw) {
    const q = cleanGeoQuery(raw);
    if (q && list.indexOf(q) < 0) list.push(q);
  }
  function pinQueries(pin) {
    if (!pin) return [];
    if (pin.type === 'stay') {
      const s = pin.stay || {};
      const addrJa = String(s.addressJa || '').trim();
      const addrEn = String(s.addressEn || '').trim();
      const postal = String(s.postalCode || '').trim().replace(/^〒\s*/, '');
      const name = String(s.name || '').trim();
      const out = [];
      const strong = [], weak = [];
      const addAddr = (raw) => { const q = cleanGeoQuery(raw); if (q) ((/\d/.test(q)) ? strong : weak).push(q); };
      addAddr(addrJa);
      addAddr(addrEn);
      const jaStrong = !!cleanGeoQuery(addrJa) && /\d/.test(cleanGeoQuery(addrJa));
      const enStrong = !!cleanGeoQuery(addrEn) && /\d/.test(cleanGeoQuery(addrEn));
      if (postal) {
        if (addrJa && jaStrong) addAddr(addrJa + ' ' + postal);
        if (addrEn && enStrong) addAddr(addrEn + ' ' + postal);
      }
      strong.forEach((q) => { if (out.indexOf(q) < 0) out.push(q); });
      pushGeoQuery(out, name);
      /* 번지·호수 없는 동네 이름뿐인 주소는 이름(호텔 별칭)을 먼저 시도한 뒤에 본다 */
      weak.forEach((q) => { if (out.indexOf(q) < 0) out.push(q); });
      pushGeoQuery(out, postal);
      pushGeoQuery(out, s.place);
      pushGeoQuery(out, s.address);
      return out;
    }
    const out = [];
    pushGeoQuery(out, pin.item && pin.item.place);
    return out;
  }
  function pinQuery(pin) {
    const list = pinQueries(pin);
    return list.length ? list[0] : '';
  }
  function pinTitle(pin) {
    if (!pin) return '';
    return pin.type === 'stay' ? (pin.stay && pin.stay.name) || '숙소' : (pin.item && pin.item.place) || '';
  }
  function gmapCoordsUrl(ll) {
    return 'https://www.google.com/maps/search/?api=1&query=' + Number(ll.lat).toFixed(6) + ',' + Number(ll.lng).toFixed(6);
  }
  /* v1.8.0-r4 — 구글맵 링크에서 위도·경도 뽑기
     · https://www.google.com/maps/place/.../@35.6585805,139.7454329,17z
     · ...data=!4m6!3m5!1s...!8m2!3d35.6585805!4d139.7454329!16z...
     · ?q=35.6585805,139.7454329 · ?query=loc:35.6585805,139.7454329 · ?ll=35.6585805,139.7454329
     단축 링크(maps.app.goo.gl 등)는 좌표가 없어 null 을 돌려준다. */
  function parseMapCoords(input) {
    const raw = String(input == null ? '' : input).trim();
    if (!raw) return null;
    let s = raw;
    try { s = decodeURIComponent(raw); } catch (e) { s = raw; }
    s = s.replace(/\s+/g, ' ');
    const make = (la, ln) => {
      const lat = Number(la), lng = Number(ln);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
      return { lat: lat, lng: lng };
    };
    // 1) 장소 좌표 !3d위도!4d경도 (가장 정확 · 장소 핀의 실제 좌표)
    let m = s.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
    if (m) return make(m[1], m[2]);
    // 2) 지도 화면 중심 @위도,경도,17z
    m = s.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
    if (m) return make(m[1], m[2]);
    // 3) ?q= · ?query= · ?ll= · ?center= · ?destination= · ?daddr=
    const qi = s.indexOf('?');
    if (qi >= 0) {
      const qs = s.slice(qi + 1).split('#')[0];
      try {
        const p = new URLSearchParams(qs);
        const keys = ['q', 'query', 'll', 'center', 'destination', 'daddr'];
        for (let i = 0; i < keys.length; i++) {
          let v = p.get(keys[i]);
          if (!v) continue;
          v = String(v).replace(/^\s*loc\s*:\s*/i, '');
          const mm = v.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
          if (mm) { const c = make(mm[1], mm[2]); if (c) return c; }
        }
      } catch (e) { /* ignore */ }
    }
    // 4) 물음표 없이 q=lat,lng 만 적은 조각
    m = s.match(/(?:^|[?&,\s])(?:q|query|ll|center)\s*=\s*(?:loc\s*:\s*)?(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/i);
    if (m) return make(m[1], m[2]);
    // 5) "35.6585805,139.7454329" 좌표만 적은 경우
    m = s.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (m) return make(m[1], m[2]);
    return null;
  }
  /* maps.app.goo.gl · goo.gl/maps · g.co 같은 단축 링크 (브라우저 CORS 로 풀 수 없어 안내만) */
  function isShortMapLink(input) {
    const s = String(input == null ? '' : input).trim();
    if (!s) return false;
    return /^(?:https?:\/\/)?(?:maps\.app\.goo\.gl|goo\.gl|g\.co)\//i.test(s);
  }
  function fallbackCenter(t) {
    // 여행의 다른 장소들(지금 보기 밖 포함)의 평균, 없으면 국가 기본값
    const pts = [];
    (t.itinerary || []).forEach((it) => { const c = coordOf(it); if (c) pts.push(c); });
    (t.stays || []).forEach((st) => { const c = coordOf(st); if (c) pts.push(c); });
    if (pts.length) {
      const lat = pts.reduce((a, p) => a + p.lat, 0) / pts.length;
      const lng = pts.reduce((a, p) => a + p.lng, 0) / pts.length;
      return { lat: lat, lng: lng };
    }
    return t.kind === 'domestic' ? { lat: 36.5, lng: 127.9 } : { lat: 35.6812, lng: 139.7671 };
  }

  /* ========================================================== Leaflet 로컬 로드 */
  function loadLeaflet() {
    if (window.L && window.L.map) return Promise.resolve(window.L);
    if (leafletPromise) return leafletPromise;
    leafletPromise = new Promise((resolve, reject) => {
      if (!document.getElementById('ftm-leaflet-css')) {
        const link = document.createElement('link');
        link.id = 'ftm-leaflet-css';
        link.rel = 'stylesheet';
        link.href = 'vendor/leaflet.css';
        document.head.appendChild(link);
      }
      const done = () => {
        if (window.L && window.L.map) resolve(window.L);
        else reject(new Error('Leaflet를 불러오지 못했어요'));
      };
      if (window.L && window.L.map) { done(); return; }
      const s = document.createElement('script');
      s.id = 'ftm-leaflet-js';
      s.src = 'vendor/leaflet.js';
      s.onload = done;
      s.onerror = () => reject(new Error('Leaflet를 불러오지 못했어요'));
      document.head.appendChild(s);
    });
    leafletPromise.catch(() => { leafletPromise = null; });
    return leafletPromise;
  }

  /* ========================================================== Nominatim (1초 간격 순차) */
  function normQuery(q) {
    let s = String(q == null ? '' : q);
    try { s = s.normalize('NFKC'); } catch (e) { /* ignore */ }
    return s.trim().replace(/\s+/g, ' ');
  }
  /* v1.12.0-r4 — 검색어 정제: "하카타 역, 博多駅中央街 7 号線, 博多駅…" 처럼 한·일이 섞인 문구에서
     노이즈(호선·호·번 출구·도보 N분·지하철·역 …)를 걷어내고, 현지 주소 구간을 우선한다 */
  function stripGeoNoise(seg) {
    let s = ' ' + String(seg == null ? '' : seg) + ' ';
    s = s.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s*\[[^\]]*\]\s*/g, ' ').replace(/\s*【[^】]*】\s*/g, ' ');
    s = s.replace(/https?:\/\/\S+/gi, ' ');
    s = s.replace(/\d+\s*(?:호선|号線)/g, ' ');
    s = s.replace(/(^|\s)\d+\s*호(?=\s|,|$)/g, ' ');
    s = s.replace(/(^|\s)\d+\s*번\s*출구(?=\s|,|$)/g, ' ');
    s = s.replace(/도보(?:로)?\s*\d*\s*분?(?:쯤|정도)?/g, ' ');
    s = s.replace(/(^|\s)(?:지하철|전철|버스|정류장|출구|번출구|도보|약)(?=\s|,|$)/g, ' ');
    s = s.replace(/(^|\s)역(?=\s|,|$)/g, ' ');
    s = s.replace(/…+|\.{2,}/g, ' ');
    s = s.replace(/[.,;:]+$/g, ' ');
    s = s.replace(/\s+/g, ' ').trim();
    return s;
  }
  function cleanGeoQuery(raw) {
    let s = normQuery(raw).replace(/[“”"'`]/g, ' ');
    if (!s) return '';
    const hasHangul = (x) => /[\uAC00-\uD7A3]/.test(x);
    const hasLocal = (x) => /[A-Za-z\u3040-\u30FF\u3400-\u9FFF\u0E00-\u0E7F\u0400-\u04FF]/.test(x);
    const strongLocal = (x) => /[\u3040-\u30FF\u3400-\u9FFF\u0E00-\u0E7F\u0400-\u04FF]/.test(x) || /\d/.test(x) || x.trim().split(/\s+/).length >= 2;
    const parts0 = s.split(/\s*[,，、;；|·•]\s*/).map(stripGeoNoise).filter(Boolean);
    if (!parts0.length) return '';
    let parts = parts0;
    if (parts0.some(hasHangul) && parts0.some(hasLocal)) {
      const nonKo = parts0.filter((p) => !(hasHangul(p) && !hasLocal(p)));
      if (nonKo.length && nonKo.some(strongLocal)) parts = nonKo;
    }
    // 짧은 구간이 긴 구간에 들어 있으면 뺀다 ("博多駅" ⊂ "博多駅中央街")
    parts = parts.filter((p, i) => !parts.some((o, j) => i !== j && o.length > p.length && o.indexOf(p) >= 0));
    parts = parts.filter((t, i) => parts.indexOf(t) === i);
    if (parts.length > 5) parts = parts.slice(0, 5);
    return parts.join(', ').replace(/\s+/g, ' ').trim();
  }
  function geocodeRaw(q) {
    const key = normQuery(q);
    if (!key) return Promise.resolve([]);
    if (geoCache.has(key)) return Promise.resolve(geoCache.get(key));
    const task = geoChain.then(async () => {
      if (geoCache.has(key)) return geoCache.get(key);
      const wait = Math.max(0, geoLastAt + 1100 - Date.now());
      if (wait > 0) await sleep(wait);
      geoLastAt = Date.now();
      const url = GEO_URL + '?format=json&limit=5&q=' + encodeURIComponent(key) + '&accept-language=ko';
      const res = await fetch(url, { headers: { 'Accept': 'application/json' } });
      if (!res.ok) throw new Error('Nominatim ' + res.status);
      const data = await res.json();
      const out = Array.isArray(data) ? data : [];
      geoCache.set(key, out);
      return out;
    });
    geoChain = task.catch(() => {});
    return task;
  }
  /* 긴 한국어 장소 이름("오다이바 유니콘 건담", "포켓몬센터 시부야")은 Nominatim 이 못 찾는 경우가 많아,
     원래 문장이 비면 핵심 낱말(앞·뒤 토큰)로 최대 2번만 더 찾아 본다. 모두 1.1초 간격을 지킨다. */
  const GEO_STRIP = ['도착', '출발', '입장', '체험', '방문', '산책', '구경', '쇼핑', '저녁', '점심', '아침', '브런치', '숙소', '호텔', '체크인', '체크아웃', '주변', '근처', '보기', '먹기', '타고', '가기', '사진', '투어', '코스', '에서', '으로', '까지'];
  const GEO_GENERIC = ['브리지', '타워', '공원', '박물관', '센터', '스토어', '시장', '거리', '숙소', '호텔', '타운', '플라자', '아쿠아리움', '전망대', '입구', '출구', '건물'];
  function fallbackQueries(q) {
    const norm = cleanGeoQuery(q) || normQuery(q);
    const toks = norm.replace(/\([^)]*\)/g, ' ').replace(/[·|,/]/g, ' ').split(/\s+/)
      .filter((t) => t && !GEO_STRIP.includes(t) && !GEO_GENERIC.includes(t));
    const clean = toks.join(' ');
    const out = [];
    if (clean && clean !== norm) out.push(clean);
    const uniq = toks.filter((t, i) => toks.indexOf(t) === i && t.length >= 2 && !/^\d+(?:-\d+)*$/.test(t));
    if (uniq.length) {
      if (uniq[0] && uniq[0] !== clean) out.push(uniq[0]);
      const last = uniq[uniq.length - 1];
      if (last && last !== clean && last !== uniq[0]) out.push(last);
    }
    return out.filter((x, i) => out.indexOf(x) === i).slice(0, 2);
  }
  /* 도쿄 여행에서 자주 쓰는 한국어 이름은 Nominatim 이 못 찾아, 일본어·영문 이름으로 한 번 더 찾아 본다.
     (여행 제목이나 숙소 주소에 도쿄·일본이 있을 때만. 모두 원래 검색이 0건일 때만 실행) */
  const TOKYO_ALIASES = [
    /* v1.12.0-r4 — 후쿠오카(하카타) 한국어 음차 호텔명 → OSM 공식 영문 이름 */
    [/종크\s*호텔|존크\s*호텔|zonk\s*hotel/i, 'ZONK hotel Hakata'],
    [/팀랩|team\s*lab/i, 'teamLab Borderless Azabudai Tokyo'],
    [/아쿠아\s*시티|aqua\s*city/i, 'Aqua City Odaiba'],
    [/레인보우\s*브리지|rainbow\s*bridge/i, 'Rainbow Bridge Tokyo'],
    [/다이버\s*시티|유니콘\s*건담|divercity|unicorn\s*gundam/i, 'DiverCity Tokyo Plaza'],
    [/포켓몬\s*센터.*시부야|시부야.*포켓몬|pokemon\s*center\s*shibuya/i, 'Pokemon Center Shibuya'],
    [/스카이트리|skytree/i, 'Tokyo Skytree'],
    [/컵라면|컵누들|cup\s*noodle/i, 'Cup Noodles Museum Yokohama'],
    [/선샤인\s*시티|선샤인시티|sunshine\s*city/i, 'Sunshine City Ikebukuro'],
    [/우에노\s*공원|ueno\s*park/i, 'Ueno Park'],
    [/아사쿠사|센소지|sensoji/i, 'Sensoji Asakusa'],
    [/황궁\s*외원|kokyo/i, 'Kokyo Gaien National Garden'],
    [/랜드마크\s*타워|landmark\s*tower/i, 'Yokohama Landmark Tower'],
    [/도쿄\s*디즈니씨|디즈니씨/i, 'Tokyo DisneySea'],
    [/도쿄\s*디즈니랜드|디즈니\s*랜드|디즈니랜드/i, 'Tokyo Disneyland'],
    [/도쿄역|tokyo\s*station/i, 'Tokyo Station'],
    [/피콕\s*스토어|피콕|peacock/i, 'Peacock Store Minato Tokyo']
  ];
  function japanContext(t) {
    if (!t) return false;
    const hay = [
      t.title || '',
      ((t.stays || []).map((s) => s && [s.name, s.addressJa, s.place, s.addressEn, s.address, s.postalCode].filter(Boolean).join(' ')).filter(Boolean).join(' ')),
      ((t.itinerary || []).map((it) => it && [it.place, it.memo].filter(Boolean).join(' ')).filter(Boolean).join(' '))
    ].join(' ');
    return /[\u3040-\u30FF]|일본|도쿄|동경|오사카|후쿠오카|하카타|교토|오키나와|나하|삿포로|홋카이도|요코하마|나고야|고베|히로시마|가나자와|tokyo|japan|osaka|fukuoka|hakata|kyoto|okinawa|sapporo|nagoya|yokohama|kobe|hiroshima|kanazawa|日本|東京|大阪|福岡|博多|京都|沖縄|札幌|横浜|名古屋|神戸|広島|金沢/i.test(hay);
  }
  function aliasQueries(q, t) {
    if (!japanContext(t)) return [];
    const out = [];
    TOKYO_ALIASES.forEach(([re, en]) => { if (re.test(q) && out.indexOf(en) < 0) out.push(en); });
    return out;
  }
  function isJapanResult(r) { return /일본|日本|japan/i.test(String((r && r.display_name) || '')); }
  async function geocodeSmart(q, t) {
    const original = cleanGeoQuery(q) || normQuery(q);
    if (!original) return { results: [], matched: '' };
    let results;
    try { results = await geocodeRaw(original); } catch (e) { return null; }
    const jp = japanContext(t);
    if (results && results.length && (!jp || results.some(isJapanResult))) return { results: results, matched: original };
    // 일본 여행인데 결과가 전부 일본 밖(동명의 한국 장소 등)이거나 0건이면 별칭(한국어 음차 → 공식 영문)과 핵심 토큰으로 한 번 더 찾아본다.
    const alts = aliasQueries(original, t).concat(fallbackQueries(original)).filter((x, i, a) => a.indexOf(x) === i).slice(0, 2);
    for (const alt of alts) {
      let r;
      try { r = await geocodeRaw(alt); } catch (e) { continue; }
      if (r && r.length) {
        if (jp) {
          const jpr = r.filter(isJapanResult);
          if (jpr.length) return { results: jpr, matched: alt };
        } else {
          return { results: r, matched: alt };
        }
      }
    }
    return { results: results || [], matched: original };
  }
  async function searchPlace(q, t) {
    const found = await geocodeSmart(q, t);
    return found ? found.results : null;
  }
  /* v1.8.0-r4 — 핀의 검색어(숙소: 주소 → 이름)를 차례로 시도해 처음 찾은 결과를 돌려준다 */
  async function geocodePin(pin, t) {
    const list = pinQueries(pin);
    for (let i = 0; i < list.length; i++) {
      let found = null;
      try { found = await geocodeSmart(list[i], t); } catch (e) { found = null; }
      if (found && found.results && found.results.length) return found;
    }
    return null;
  }
  function resName(r) {
    const n = String((r && r.name) || '').trim();
    if (n) return n;
    const first = String((r && r.display_name) || '').split(',')[0] || '';
    return first.trim() || '장소';
  }
  function resDetail(r) {
    const dn = String((r && r.display_name) || '').trim();
    const n = String((r && r.name) || '').trim();
    if (!dn) return '';
    const parts = dn.split(',').map((x) => x.trim()).filter(Boolean);
    if (n && parts.length && parts[0].toLowerCase() === n.toLowerCase()) {
      return parts.slice(1, 4).join(', ');
    }
    return parts.slice(1, 4).join(', ') || dn;
  }

  /* ========================================================== 핀 모델 */
  /* v1.1.8 — 숙소 동선 규칙 (어른·아이 모드 공통)
     · 첫날: 일정들 → 🏨 숙소 (시작 X · 끝 O)
     · 중간 날: 🏨 숙소 → 일정들 → 🏨 숙소 (시작 O · 끝 O)
     · 마지막 날: 🏨 숙소 → 일정들 (시작 O · 끝 X)
     · 당일치기(첫날=마지막 날): 시작 X · 끝 X */
  function dayStayPlan(t, d) {
    const days = (t && t.days) || [];
    const i = days.indexOf(d);
    const first = i <= 0;
    const last = i === days.length - 1;
    return { first: first, last: last, startStay: !first, endStay: !last };
  }
  /* 이름에 '숙소'가 들어가거나 이모지가 🏨 인 일정은 좌표가 비어 있을 때 그날 숙소 좌표를 그대로 사용 */
  function isStayLikeItem(it) {
    if (!it) return false;
    const em = String(it.emoji || '');
    const place = String(it.place || '');
    return em.indexOf('🏨') >= 0 || place.indexOf('숙소') >= 0 || /호텔|hotel/i.test(place);
  }
  function itemCoord(it, date, t) {
    const c = coordOf(it);
    if (c) return c;
    if (date && date !== UND && t && isStayLikeItem(it)) {
      const stay = S.stayForDate(t, date);
      const sc = coordOf(stay);
      if (sc) return sc;
    }
    return null;
  }
  function makeItemPin(it, date, num, isUnd, t) {
    return {
      key: 'it:' + it.id, type: 'item', item: it, date: date, num: isUnd ? null : num,
      kind: isUnd ? 'und' : 'item', coord: itemCoord(it, date, t), label: shortLabel(it.place, 11),
      title: it.place || '장소', time: it.time || ''
    };
  }
  function makeStayPin(stay, date, allView) {
    const label = allView ? shortLabel(stay.name, 10) : '숙소';
    return {
      key: 'stay:' + stay.id, type: 'stay', stay: stay, date: date || null, num: null,
      kind: 'stay', coord: coordOf(stay), label: label, title: stay.name || '숙소', time: ''
    };
  }
  function datedItems(t, day) {
    return S.dayItems(t, day).filter((it) => it && it.date === day && day !== UND && !S.isUndecided(it));
  }
  function collectPins(t, st) {
    const pins = [];
    const routes = [];
    const kid = st.mode === 'kid';
    if (st.view === 'all') {
      (t.stays || []).forEach((s) => {
        if (s && s.name) pins.push(makeStayPin(s, null, true));
      });
      t.days.forEach((d) => {
        const chain = [];
        const stay = S.stayForDate(t, d);
        const plan = dayStayPlan(t, d);
        let sp = null;
        if (stay) {
          sp = pins.find((p) => p.type === 'stay' && p.stay.id === stay.id);
          if (!sp) { sp = makeStayPin(stay, null, true); pins.push(sp); }
          if (plan.startStay) chain.push(sp);
        }
        datedItems(t, d).forEach((it, i) => {
          const p = makeItemPin(it, d, i + 1, false, t);
          pins.push(p); chain.push(p);
        });
        if (sp && plan.endStay) chain.push(sp);
        if (chain.length) routes.push(chain);
      });
      return { pins: pins, routes: routes };
    }
    if (st.day === UND) {
      S.dayItems(t, UND).forEach((it) => pins.push(makeItemPin(it, UND, null, true, t)));
      return { pins: pins, routes: routes };
    }
    const d = st.day;
    const stay = S.stayForDate(t, d);
    const plan = dayStayPlan(t, d);
    const chain = [];
    let sp = null;
    if (stay) {
      sp = makeStayPin(stay, d, false);
      pins.push(sp);
      if (plan.startStay) chain.push(sp);
    }
    datedItems(t, d).forEach((it, i) => {
      const p = makeItemPin(it, d, i + 1, false, t);
      pins.push(p); chain.push(p);
    });
    if (sp && plan.endStay) chain.push(sp);
    if (chain.length) routes.push(chain);
    if (st.view === 'plus' && !kid) {
      S.dayItems(t, UND).forEach((it) => pins.push(makeItemPin(it, UND, null, true, t)));
    }
    return { pins: pins, routes: routes };
  }
  function defaultSelectedKey(pins) {
    if (!pins.length) return null;
    const items = pins.filter((p) => p.type === 'item' && p.date !== UND);
    const located = items.find((p) => p.coord) || pins.find((p) => p.coord);
    if (located) return located.key;
    return items.length ? items[0].key : pins[0].key;
  }

  /* ========================================================== main map rendering */
  function makePinIcon(L, pin, sel) {
    const kid = state && state.mode === 'kid';
    const cssKind = pin.kind === 'stay' ? 'hotel' : pin.kind === 'und' ? 'und' : 'item';
    let inner;
    if (pin.kind === 'stay') inner = '<span aria-hidden="true">🏨</span>';
    else if (pin.kind === 'und') inner = '<span aria-hidden="true">📌</span>';
    else inner = '<span>' + esc(String(pin.num == null ? '·' : pin.num)) + '</span>';
    const html = '<div class="ps-pin ' + cssKind + (sel ? ' sel' : '') + '">' + inner + '</div>' +
      '<div class="ps-plab">' + esc(pin.label) + '</div>';
    const size = kid ? [60, 96] : [46, 80];
    const anchor = kid ? [30, 62] : [23, 52];
    return L.divIcon({ className: 'ps-mk ' + cssKind + (sel ? ' sel' : ''), html: html, iconSize: size, iconAnchor: anchor });
  }

  function addOsmLayer(L, map) {
    L.tileLayer(OSM_TILE, { maxZoom: 19, crossOrigin: true }).addTo(map);
    map.createPane('psTint');
    const tp = map.getPane('psTint');
    tp.style.zIndex = 350;
    tp.style.pointerEvents = 'none';
    tp.innerHTML = '<div class="ps-tint-in"></div>';
  }

  function locatedPins() {
    return state.pins.filter((p) => p.coord).map((p) => [p.coord.lat, p.coord.lng]);
  }

  function fitMap() {
    if (!state || !state.map) return;
    const map = state.map;
    const ll = locatedPins();
    const sheetH = document.getElementById('ftmSheet') ? document.getElementById('ftmSheet').getBoundingClientRect().height : 0;
    map.invalidateSize(false);
    if (!ll.length) {
      const c = fallbackCenter(state.t);
      map.setView([c.lat, c.lng], state.mode === 'kid' ? 11 : 12, { animate: false });
      return;
    }
    if (ll.length === 1) {
      // 핀이 하나면 시트에 가리지 않는 보이는 영역 한가운데에
      const z = state.mode === 'kid' ? 15 : 14;
      const target = window.L.latLng(ll[0][0], ll[0][1]);
      const H = map.getSize().y;
      const dy = (H - sheetH) / 2 - H / 2;
      const cp = map.project(target, z).subtract([0, dy]);
      map.setView(map.unproject(cp, z), z, { animate: false });
      return;
    }
    const kid = state.mode === 'kid';
    // 핀 머리(아이콘 위쪽으로 약 52~62px)와 아래 라벨(약 25px)이 잘리지 않게 여유를 둔다
    map.fitBounds(L.latLngBounds(ll), {
      paddingTopLeft: [kid ? 78 : 54, kid ? 82 : 64],
      paddingBottomRight: [kid ? 78 : 54, sheetH + (kid ? 46 : 34)],
      maxZoom: 15,
      animate: false
    });
  }

  function updateCredit() {
    if (!state) return;
    const credit = document.getElementById('ftmCredit');
    const sheet = document.getElementById('ftmSheet');
    if (credit && sheet) {
      const h = sheet.getBoundingClientRect().height;
      credit.style.bottom = (h + 5) + 'px';
    }
  }

  function drawMapLayers() {
    if (!state || !state.map) return;
    const L = window.L;
    state.routeLayer.clearLayers();
    state.markerLayer.clearLayers();
    state.markerByKey = {};
    // 동선: 흰 테두리 + 세이지 점선 (날짜별 / 전체는 하루씩 따로)
    state.routes.forEach((chain) => {
      const pts = chain.filter((p) => p.coord).map((p) => [p.coord.lat, p.coord.lng]);
      if (pts.length < 2) return;
      L.polyline(pts, { color: '#FFFDFB', weight: 7, opacity: .82, lineJoin: 'round', lineCap: 'round', interactive: false }).addTo(state.routeLayer);
    });
    state.routes.forEach((chain) => {
      const pts = chain.filter((p) => p.coord).map((p) => [p.coord.lat, p.coord.lng]);
      if (pts.length < 2) return;
      L.polyline(pts, { color: '#4E7059', weight: 3, opacity: .95, dashArray: '1 9', lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(state.routeLayer);
    });
    state.pins.forEach((pin) => {
      if (!pin.coord) return;
      const sel = pin.key === state.selectedKey;
      const marker = L.marker([pin.coord.lat, pin.coord.lng], {
        icon: makePinIcon(L, pin, sel), title: pin.title, riseOnHover: true
      }).addTo(state.markerLayer);
      marker.on('click', () => { selectPin(pin.key); });
      state.markerByKey[pin.key] = marker;
    });
  }

  function refreshSelectedMarkers() {
    if (!state || !state.map) return;
    const L = window.L;
    state.pins.forEach((pin) => {
      const m = state.markerByKey[pin.key];
      if (m) m.setIcon(makePinIcon(L, pin, pin.key === state.selectedKey));
    });
  }

  function geoStateOf(pin) {
    if (!pin) return '';
    if (pin.coord) return 'ok';
    if (state && state.geoFailed.has(pin.key)) return 'fail';
    return 'loading';
  }

  function selectedPin() {
    if (!state || !state.selectedKey) return null;
    return state.pins.find((p) => p.key === state.selectedKey) || null;
  }

  function orderStopsHTML(t, pin) {
    if (!pin) return '';
    const und = pin.date === UND || (pin.type === 'item' && S.isUndecided(pin.item));
    if (und) {
      const items = S.dayItems(t, UND);
      if (!items.length) return '';
      const stops = items.map((it, i) => {
        const key = 'it:' + it.id;
        const on = key === state.selectedKey;
        return (i === 0 ? '' : '<span class="ps-pair"><span class="ps-arr" aria-hidden="true">→</span>') +
          '<button class="ps-stop' + (on ? ' on' : '') + '" type="button" data-ftm-sel="' + esc(key) + '"><span class="em" aria-hidden="true">📌</span><span>' + esc(shortLabel(it.place, 8)) + '</span></button>' +
          (i === 0 ? '' : '</span>');
      }).join('');
      return '<div class="ps-order"><div class="ps-order-h"><b>📌 미정</b><span>날짜 미정 · ' + items.length + '곳</span></div><div class="ps-chain">' + stops + '</div></div>';
    }
    // 어느 날짜의 순서를 보여 줄지: 선택한 핀의 날짜 (숙소는 현재 고른 날짜)
    let date = pin.type === 'item' ? pin.date : state.day;
    if (!t.days.includes(date)) date = t.days[0];
    if (!date) return '';
    const stay = S.stayForDate(t, date);
    const items = datedItems(t, date);
    if (!stay && !items.length) return '';
    // v1.1.8 — 순서 칩도 숙소 동선 규칙을 그대로 따른다 (첫날: 일정→숙소 · 중간날: 숙소→일정→숙소 · 마지막날: 숙소→일정)
    const plan = dayStayPlan(t, date);
    const stayKey = stay ? 'stay:' + stay.id : '';
    const stayBtn = stay
      ? '<button class="ps-stop hotel' + (stayKey === state.selectedKey ? ' on' : '') + '" type="button" data-ftm-sel="' + esc(stayKey) + '"><span class="em" aria-hidden="true">🏨</span><span>숙소</span></button>'
      : '';
    const itemBtns = items.map((it, i) => {
      const key = 'it:' + it.id;
      const on = key === state.selectedKey;
      return '<button class="ps-stop' + (on ? ' on' : '') + '" type="button" data-ftm-sel="' + esc(key) + '"><i>' + (i + 1) + '</i><span>' + esc(shortLabel(it.place, 8)) + '</span></button>';
    });
    const seq = [];
    if (stay && plan.startStay) seq.push(stayBtn);
    itemBtns.forEach((b) => seq.push(b));
    if (stay && plan.endStay) seq.push(stayBtn);
    const parts = seq.map((b, k) => (k === 0 ? b : '<span class="ps-pair"><span class="ps-arr" aria-hidden="true">→</span>' + b + '</span>'));
    const subParts = [];
    if (state.view === 'all') subParts.push(S.dateWithWeek(date));
    if (stay) {
      if (plan.startStay && plan.endStay) subParts.push('숙소 출발·도착');
      else if (plan.startStay) subParts.push('숙소 출발');
      else if (plan.endStay) subParts.push('숙소 도착');
    }
    subParts.push(items.length + '곳');
    return '<div class="ps-order"><div class="ps-order-h"><b>오늘 순서</b><span>' + esc(subParts.join(' · ')) + '</span></div><div class="ps-chain">' + parts.join('') + '</div></div>';
  }

  function sheetHTML(t, pin) {
    const kid = state.mode === 'kid';
    if (!pin) {
      const loading = state.pins.some((p) => geoStateOf(p) === 'loading');
      return '<div class="handle" aria-hidden="true"></div>' +
        '<div class="ps-sheet-empty"><div class="ed-ico">' + (loading ? '📍' : '🗺️') + '</div>' +
        '<b>' + (loading ? '위치를 찾고 있어요' : '표시할 장소가 없어요') + '</b>' +
        '<span>' + (loading ? '잠시만 기다려 주세요' : (kid ? '어른 모드에서 일정을 넣어 주면<br>여기에 보여요!' : '다른 날짜를 골라 보거나 어른 모드에서 일정을 추가해 보세요.')) + '</span></div>';
    }
    let badge, badgeCls = '';
    if (pin.kind === 'stay') { badge = '🏨'; badgeCls = ' hotel'; }
    else if (pin.kind === 'und') { badge = '📌'; badgeCls = ' und'; }
    else if (kid && pin.item && pin.item.emoji) { badge = esc(pin.item.emoji); badgeCls = ' emoji'; }
    else { badge = esc(String(pin.num == null ? '·' : pin.num)); }
    let timeHTML = '';
    let metaText = '';
    const gs = geoStateOf(pin);
    if (pin.type === 'stay') {
      const s = pin.stay;
      if (s.checkIn && s.checkOut) timeHTML = '<span class="time">' + esc(S.stayPeriodLabel(s)) + '</span>';
      const addr = s.geoLabel || s.place || s.address || s.memo || (gs === 'loading' ? '위치 찾는 중…' : gs === 'fail' ? '위치를 찾지 못했어요' : '');
      metaText = addr;
      if (state.view === 'all' && pin.date) metaText = S.dateWithWeek(pin.date) + (metaText ? ' · ' + metaText : '');
    } else {
      const it = pin.item;
      if (it.time) timeHTML = '<span class="time">' + esc(it.time) + '</span>';
      else if (!S.isUndecided(it)) timeHTML = '<span class="time none">시간 미정</span>';
      let addr = gs === 'ok' ? (it.geoLabel || it.memo || '지도에 표시했어요') : gs === 'loading' ? '위치 찾는 중…' : '위치를 찾지 못했어요';
      if (state.view === 'all' && pin.date && pin.date !== UND) addr = S.dateWithWeek(pin.date) + ' · ' + addr;
      metaText = addr;
    }
    const hasTime = !!timeHTML;
    const metaHTML = (hasTime || metaText)
      ? '<div class="ps-sel-m">' + timeHTML + ((hasTime && metaText) ? '<span class="ps-mid" aria-hidden="true">·</span>' : '') + (metaText ? '<span class="ps-addr">' + esc(metaText) + '</span>' : '') + '</div>'
      : '';
    const title = pinTitle(pin);
    const link = pin.type === 'stay' ? S.stayMapLink(pin.stay) : S.mapLinkFor(pin.item);
    const acts = '<div class="ps-acts' + (kid ? ' one' : '') + '">' +
      (kid ? '' : '<button class="btn soft" type="button" data-ftm-edit="1"><span class="ps-ico" aria-hidden="true">✎</span><span>위치 수정</span></button>') +
      '<a class="btn gm" href="' + esc(link) + '" target="_blank" rel="noopener"><span class="em" aria-hidden="true">📍</span><span>구글맵</span></a>' +
      '</div>';
    const order = kid ? '' : orderStopsHTML(t, pin);
    return '<div class="handle" aria-hidden="true"></div>' +
      '<div class="ps-sel"><span class="ps-num' + badgeCls + '" aria-hidden="true">' + badge + '</span>' +
        '<div class="ps-sel-t"><h2>' + esc(title) + '</h2>' + metaHTML + '</div></div>' +
      acts + order;
  }

  function renderSheet() {
    if (!state) return;
    const sheet = document.getElementById('ftmSheet');
    if (!sheet) return;
    sheet.innerHTML = sheetHTML(state.t, selectedPin());
    updateCredit();
  }

  function fmtCountLabel() {
    if (!state) return '';
    if (state.view === 'all') return '전체';
    if (state.day === UND) return '미정';
    return state.day === S.todayIso() ? '오늘' : S.shortDate(state.day);
  }

  function updateHeader() {
    if (!state) return;
    const t = state.t, kid = state.mode === 'kid';
    const cnt = document.getElementById('ftmCount');
    if (cnt) cnt.innerHTML = '<i></i>' + esc(fmtCountLabel()) + ' <b>' + state.pins.length + '곳</b>';
    const seg = document.getElementById('ftmSeg');
    if (seg) {
      const opts = [{ v: 'today', html: '오늘 동선' }, { v: 'all', html: '전체' }];
      if (!kid) opts.push({ v: 'plus', html: '<span class="em" aria-hidden="true">📌</span><span>미정 포함</span>' });
      seg.innerHTML = opts.map((o) => {
        const on = state.view === o.v;
        return '<button class="' + (on ? 'on' : '') + '" type="button" role="tab" aria-selected="' + (on ? 'true' : 'false') + '" data-ftm-view="' + o.v + '">' + o.html + '</button>';
      }).join('');
    }
    const bar = document.getElementById('ftmDatesBar');
    if (bar) {
      const prevScroll = bar.querySelector('.chips-scroll') ? bar.querySelector('.chips-scroll').scrollLeft : 0;
      const undCount = S.dayItems(t, UND).length;
      const pinChip = (!kid)
        ? '<button class="dchip pin-chip' + ((state.view === 'today' && state.day === UND) ? ' on' : '') + '" type="button" data-ftm-pin="1" aria-label="미정 · 날짜 미정 가고 싶은 곳"><b>📌 미정</b><span>' + undCount + '곳</span></button>'
        : '';
      const chips = t.days.map((d) => {
        const on = state.view !== 'all' && state.day === d;
        return '<button class="dchip' + (on ? ' on' : '') + '" type="button" data-ftm-day="' + d + '"' + (on ? ' aria-current="true"' : '') + '><b>' + S.shortDate(d) + '</b><span>' + S.weekdayOf(d) + '</span></button>';
      }).join('');
      bar.innerHTML = pinChip + '<div class="chips-scroll dates-scroll" role="presentation">' + chips + '</div>';
      const scroller = bar.querySelector('.chips-scroll');
      if (scroller) {
        scroller.scrollLeft = prevScroll;
        const onChip = scroller.querySelector('.dchip.on');
        if (onChip) {
          const sr = scroller.getBoundingClientRect(), cr = onChip.getBoundingClientRect();
          if (cr.left < sr.left || cr.right > sr.right) {
            scroller.scrollLeft += (cr.left - sr.left) - (sr.width - cr.width) / 2;
          }
        }
      }
    }
  }

  function updateGeoHint() {
    if (!state) return;
    const hint = document.getElementById('ftmGeoHint');
    if (!hint) return;
    let waiting = 0, failed = 0;
    state.pins.forEach((p) => {
      if (p.coord) return;
      if (state.geoFailed.has(p.key)) failed++;
      else if (pinQuery(p)) waiting++;
    });
    if (waiting > 0) {
      hint.hidden = false;
      hint.innerHTML = '<span class="em" aria-hidden="true">📍</span><span>위치 찾는 중… ' + waiting + '곳</span>';
    } else if (failed > 0) {
      hint.hidden = false;
      hint.innerHTML = '<span class="em" aria-hidden="true">📍</span><span>위치를 찾지 못한 곳 ' + failed + '곳</span>';
    } else {
      hint.hidden = true;
    }
  }

  function refreshAll(opts) {
    if (!state || !state.map) return;
    const t = state.t;
    const res = collectPins(t, state);
    state.pins = res.pins;
    state.routes = res.routes;
    if (!state.selectedKey || !state.pins.some((p) => p.key === state.selectedKey)) {
      state.selectedKey = defaultSelectedKey(state.pins);
    }
    drawMapLayers();
    updateHeader();
    renderSheet();
    updateGeoHint();
    if (opts && opts.fit) fitMap();
    updateCredit();
    // 선택된 핀이 아직 좌표가 없으면 도착할 때 화면에 보이도록
    processGeoQueue();
  }

  function selectPin(key, opts) {
    if (!state) return;
    const pin = state.pins.find((p) => p.key === key);
    if (!pin) return;
    state.selectedKey = key;
    state.userMoved = true;
    refreshSelectedMarkers();
    renderSheet();
    updateGeoHint();
    if (pin.coord && (!opts || opts.pan !== false)) {
      try {
        const map = state.map;
        const sheetH = document.getElementById('ftmSheet').getBoundingClientRect().height;
        map.panInside([pin.coord.lat, pin.coord.lng], {
          paddingTopLeft: [state.mode === 'kid' ? 78 : 54, state.mode === 'kid' ? 82 : 64],
          paddingBottomRight: [state.mode === 'kid' ? 78 : 54, sheetH + (state.mode === 'kid' ? 46 : 34)]
        });
      } catch (e) { /* ignore */ }
    }
  }

  function resetViewState() {
    if (!state) return;
    state.selectedKey = null;
    state.autoFit = true;
    state.userMoved = false;
  }

  function switchView(view) {
    if (!state) return;
    if (state.mode === 'kid' && view !== 'today' && view !== 'all') return;
    if (view !== 'today' && view !== 'all' && view !== 'plus') return;
    state.view = view;
    resetViewState();
    refreshAll({ fit: true });
  }

  function selectDay(date) {
    if (!state) return;
    if (date === UND) {
      if (state.mode === 'kid') return;
      state.day = UND;
      state.view = 'today';
    } else {
      if (!state.t.days.includes(date)) return;
      state.day = date;
      if (state.view === 'all') state.view = 'today';
    }
    resetViewState();
    refreshAll({ fit: true });
  }

  /* ========================================================== 자동 좌표 검색 (순차) */
  async function processGeoQueue() {
    if (geoRunning || !state) return;
    geoRunning = true;
    let restart = false;
    try {
      while (state && overlay) {
        const stAtStart = state;
        const pin = stAtStart.pins.find((p) => !p.coord && !stAtStart.geoDone.has(p.key) && !stAtStart.geoPending.has(p.key) && pinQueries(p).length);
        if (!pin) break;
        stAtStart.geoPending.add(pin.key);
        updateGeoHint();
        renderSheet();
        let found = null;
        try { found = await geocodePin(pin, stAtStart.t); } catch (e) { found = null; }
        const results = found ? found.results : null;
        let ok = false;
        if (results && results.length) {
          const r = results[0];
          const lat = parseFloat(r.lat), lng = parseFloat(r.lon);
          if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
            const geo = { lat: lat, lng: lng, geoLabel: String(r.display_name || r.name || '').trim() };
            if (pin.type === 'stay') S.setStayGeo(stAtStart.t, pin.stay.id, geo);
            else S.setItemGeo(stAtStart.t, pin.item.id, geo);
            ok = true;
          }
        }
        if (!state) { geoRunning = false; return; }
        if (state !== stAtStart) {
          // 그사이 지도를 닫고 다시 열었으면 새 지도의 대기열이 이어서 처리하도록 넘긴다
          restart = true;
          break;
        }
        state.geoPending.delete(pin.key);
        state.geoDone.add(pin.key);
        if (!ok) state.geoFailed.add(pin.key);
        refreshAll({ fit: (!state.userMoved && state.autoFit) });
      }
    } finally {
      geoRunning = false;
      if (state && overlay) updateGeoHint();
    }
    if (restart) processGeoQueue();
  }

  /* ========================================================== 핀 위치 수정 (바텀시트) */
  function editBadge(pin) {
    if (!pin) return '📍';
    if (pin.kind === 'stay') return '🏨';
    if (pin.kind === 'und') return '📌';
    return pin.num != null ? String(pin.num) : '📍';
  }

  function makeEditIcon(pin) {
    const L = window.L;
    const badge = editBadge(pin);
    const iconCls = pin.kind === 'stay' ? ' hotel' : pin.kind === 'und' ? ' und' : '';
    const badgeHTML = (pin.kind === 'stay' || pin.kind === 'und') ? '<span aria-hidden="true">' + badge + '</span>' : '<span>' + esc(badge) + '</span>';
    const html = '<div class="ps-pin big' + iconCls + '">' + badgeHTML +
        '<span class="ps-pin-grip" aria-hidden="true"><svg width="10" height="10" viewBox="0 0 10 10"><path d="M2 3.4h6M2 6.6h6" stroke="#4E7059" stroke-width="1.5" stroke-linecap="round"/></svg></span>' +
      '</div>' +
      '<div class="ps-plab">' + esc(shortLabel(pinTitle(pin), 14)) + '</div>' +
      '<div class="ps-shadow" aria-hidden="true"></div>';
    return L.divIcon({ className: 'ps-mk edit', html: html, iconSize: [64, 96], iconAnchor: [32, 61] });
  }

  function renderEditResults(loading) {
    if (!edit) return;
    const box = document.getElementById('ftmEditResults');
    if (!box) return;
    if (loading) {
      box.innerHTML = '<div class="ps-res-msg">🔍 장소를 찾고 있어요…</div>';
      return;
    }
    if (edit.searchError) {
      box.innerHTML = '<div class="ps-res-msg">' + esc(edit.searchError) + '</div>';
      return;
    }
    if (edit.resultMsg) {
      box.innerHTML = '<div class="ps-res-msg ok">' + esc(edit.resultMsg) + '</div>';
      return;
    }
    const list = edit.results || [];
    if (!list.length) {
      box.innerHTML = '<div class="ps-res-msg">검색 결과가 없어요.<br>한국어 호텔명 대신 영문·현지어 주소나 우편번호, 또는 구글 지도 좌표를 붙여넣어 보세요.</div>';
      return;
    }
    box.innerHTML = list.slice(0, 5).map((r, i) => {
      const on = i === edit.selectedIdx;
      return '<button class="ps-result' + (on ? ' on' : '') + '" type="button" role="radio" aria-checked="' + (on ? 'true' : 'false') + '" data-ftm-res="' + i + '">' +
        '<span class="ps-radio" aria-hidden="true"></span>' +
        '<span class="ps-res-t"><b>' + esc(resName(r)) + '</b>' + (resDetail(r) ? '<small>' + esc(resDetail(r)) + '</small>' : '') + '</span>' +
        '</button>';
    }).join('');
  }

  function updateEditGmap() {
    if (!edit) return;
    const a = document.getElementById('ftmEditGmap');
    if (a && edit.target) a.href = gmapCoordsUrl(edit.target);
  }

  function centerEditTarget() {
    if (!edit || !edit.target) return;
    try {
      const map = edit.map;
      const sheet = document.getElementById('ftmEditSheet');
      const top = document.getElementById('ftmEditTop');
      const sheetH = sheet ? sheet.getBoundingClientRect().height : 0;
      const topH = top ? top.getBoundingClientRect().bottom : 56;
      const H = window.innerHeight || 800;
      const visibleMid = topH + (H - sheetH - topH) / 2;
      const dy = visibleMid - H / 2;
      const cp = map.project(edit.target, EDIT_ZOOM).subtract([0, dy]);
      map.setView(map.unproject(cp, EDIT_ZOOM), EDIT_ZOOM, { animate: false });
      const credit = document.getElementById('ftmEditCredit');
      if (credit) credit.style.bottom = (sheetH + 5) + 'px';
    } catch (e) { /* ignore */ }
  }

  function setEditTarget(latlng, opts) {
    if (!edit) return;
    edit.target = window.L.latLng(latlng.lat, latlng.lng);
    if (edit.marker) edit.marker.setLatLng(edit.target);
    if (opts && opts.manual) {
      edit.geoLabel = '지도에서 직접 고른 위치';
      edit.selectedIdx = -1;
      edit.resultMsg = '';
      renderEditResults(false);
    }
    updateEditGmap();
  }

  function applyEditCoords(c, geoLabel, msg) {
    if (!edit || !c) return;
    edit.target = window.L.latLng(c.lat, c.lng);
    if (edit.marker) edit.marker.setLatLng(edit.target);
    edit.geoLabel = geoLabel || '좌표로 찍은 위치';
    edit.results = [];
    edit.selectedIdx = -1;
    edit.searchError = '';
    edit.resultMsg = msg || '';
    renderEditResults(false);
    updateEditGmap();
    centerEditTarget();
  }
  async function runEditSearch(q) {
    if (!edit) return;
    const raw = String(q == null ? '' : q).trim();
    /* v1.12.0-r4 — 구글 지도 링크(좌표 포함)나 "33.588, 130.42" 를 붙여넣으면 검색 없이 바로 핀 이동 */
    const direct = parseMapCoords(raw);
    if (direct) {
      edit.seq++;
      applyEditCoords(direct, '좌표로 찍은 위치', '📍 좌표를 찾았어요 · ' + direct.lat.toFixed(5) + ', ' + direct.lng.toFixed(5) + ' 로 핀을 옮겼어요. 아래 [이 위치로 저장]을 눌러 주세요.');
      return;
    }
    if (isShortMapLink(raw)) {
      edit.seq++;
      edit.results = [];
      edit.resultMsg = '';
      edit.searchError = '단축 링크는 앱에서 좌표를 읽을 수 없어요. 구글 지도에서 장소를 길게 눌러 나오는 좌표(33.588, 130.42)나 주소를 붙여넣어 보세요.';
      renderEditResults(false);
      return;
    }
    const query = cleanGeoQuery(raw) || normQuery(raw);
    if (!query) {
      edit.searchError = '';
      edit.resultMsg = '';
      edit.results = [];
      renderEditResults(false);
      return;
    }
    const seq = ++edit.seq;
    edit.searchError = '';
    edit.resultMsg = '';
    renderEditResults(true);
    const out = await searchPlace(query, state && state.t);
    if (!edit || edit.seq !== seq) return;
    if (out === null) {
      edit.results = [];
      edit.searchError = '검색 결과를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.';
      renderEditResults(false);
      return;
    }
    edit.results = out;
    edit.selectedIdx = -1;
    for (let i = 0; i < out.length; i++) {
      const r = out[i];
      const lat = parseFloat(r.lat), lon = parseFloat(r.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      const near = sameCoord({ lat: lat, lng: lon }, edit.target);
      const nameMatch = edit.geoLabel && String(r.display_name || '').trim() === edit.geoLabel;
      if (near || nameMatch) { edit.selectedIdx = i; break; }
    }
    renderEditResults(false);
  }

  function closeEdit() {
    if (!edit) return;
    const e = edit;
    edit = null;
    try { if (e.map) e.map.remove(); } catch (err) { /* ignore */ }
    if (e.root && e.root.parentNode) e.root.parentNode.removeChild(e.root);
  }

  function openEdit(pin) {
    if (!state || !pin || edit || !window.L) return;
    const L = window.L;
    const t = state.t;
    const existing = pin.coord;
    let target;
    if (existing) target = { lat: existing.lat, lng: existing.lng };
    else {
      try { const c = state.map.getCenter(); target = { lat: c.lat, lng: c.lng }; }
      catch (e) { const c = fallbackCenter(t); target = { lat: c.lat, lng: c.lng }; }
    }
    const geoLabel = pin.type === 'stay'
      ? String((pin.stay && pin.stay.geoLabel) || '')
      : String((pin.item && pin.item.geoLabel) || '');
    const query = pinQuery(pin) || pinTitle(pin);
    const kicker = editBadge(pin) + ' · ' + pinTitle(pin);

    const wrap = document.createElement('div');
    wrap.innerHTML = '<div class="ps-edit" id="ftmEdit" role="dialog" aria-modal="true" aria-label="핀 위치 수정">' +
        '<div id="ftmEditMap" class="ps-map full"></div>' +
        '<div class="ps-credit" id="ftmEditCredit">' + OSM_ATTR + '</div>' +
        '<div class="ps-top2" id="ftmEditTop">' +
          '<button class="ps-back" id="ftmEditBack" type="button" aria-label="돌아가기">‹</button>' +
          '<div class="ps-hint"><span class="em" aria-hidden="true">👆</span><span>핀을 끌거나 지도를 톡 눌러 위치를 옮길 수 있어요</span></div>' +
        '</div>' +
        '<section class="ps-sheet ps-sheet2" id="ftmEditSheet" aria-label="핀 위치 수정">' +
          '<div class="handle" aria-hidden="true"></div>' +
          '<div class="sheet-head">' +
            '<div><div class="sheet-kicker">' + esc(kicker) + '</div><h2>핀 위치 수정</h2></div>' +
            '<button class="sheet-close" id="ftmEditClose" type="button" aria-label="닫기">✕</button>' +
          '</div>' +
          '<label class="field">' +
            '<span>장소 다시 검색 · 구글 지도 링크 / 좌표 붙여넣기</span>' +
            '<div class="ps-searchrow">' +
              '<div class="ps-inputwrap"><span class="ps-searchico" aria-hidden="true">🔍</span>' +
                '<input class="input ps-searchinput" id="ftmEditQ" type="text" value="' + esc(query) + '" aria-label="장소 다시 검색" autocomplete="off" spellcheck="false" placeholder="주소 · 장소 이름 · 구글 지도 링크 · 33.588, 130.42">' +
              '</div>' +
              '<button class="ps-go" id="ftmEditSearch" type="button">검색</button>' +
            '</div>' +
          '</label>' +
          '<div class="ps-coordhint">💡 구글 지도 공유 링크(좌표 포함)나 <b>위도, 경도</b>를 붙여넣으면 바로 핀을 옮겨요.</div>' +
          '<div class="ps-results" id="ftmEditResults" role="radiogroup" aria-label="검색 결과"></div>' +
          '<div class="ps-editfoot">' +
            '<a class="btn ghost deep ps-fbtn" id="ftmEditGmap" href="' + esc(gmapCoordsUrl(target)) + '" target="_blank" rel="noopener">구글맵 확인</a>' +
            '<button class="btn primary ps-fbtn" id="ftmEditSave" type="button">이 위치로 저장</button>' +
          '</div>' +
        '</section>' +
      '</div>';
    const root = wrap.firstElementChild;
    document.body.appendChild(root);

    const map = L.map('ftmEditMap', {
      zoomControl: false, attributionControl: false,
      fadeAnimation: false, zoomAnimation: false, markerZoomAnimation: false
    });
    addOsmLayer(L, map);

    const marker = L.marker([target.lat, target.lng], { icon: makeEditIcon(pin), draggable: true, zIndexOffset: 1000 }).addTo(map);
    edit = {
      root: root, map: map, marker: marker, pin: pin, target: null,
      geoLabel: geoLabel, query: query, results: null, selectedIdx: -1,
      seq: 0, searchError: '', resultMsg: ''
    };
    edit.target = L.latLng(target.lat, target.lng);
    marker.on('dragend', () => {
      if (!edit) return;
      const ll = marker.getLatLng();
      setEditTarget(ll, { manual: true });
    });
    map.on('click', (e) => {
      if (!edit) return;
      setEditTarget(e.latlng, { manual: true });
    });

    root.addEventListener('click', (e) => {
      if (!edit) return;
      if (e.target.closest('#ftmEditBack') || e.target.closest('#ftmEditClose')) { closeEdit(); return; }
      if (e.target.closest('#ftmEditSearch')) { runEditSearch(document.getElementById('ftmEditQ').value); return; }
      const res = e.target.closest('[data-ftm-res]');
      if (res) {
        const i = Number(res.getAttribute('data-ftm-res'));
        const r = edit.results && edit.results[i];
        if (!r) return;
        const lat = parseFloat(r.lat), lon = parseFloat(r.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
        edit.selectedIdx = i;
        edit.geoLabel = String(r.display_name || r.name || '').trim() || '지도에서 고른 장소';
        edit.target = L.latLng(lat, lon);
        edit.resultMsg = '';
        if (edit.marker) edit.marker.setLatLng(edit.target);
        renderEditResults(false);
        updateEditGmap();
        centerEditTarget();
        return;
      }
      if (e.target.closest('#ftmEditSave')) {
        if (!edit.target) return;
        const lat = edit.target.lat, lng = edit.target.lng;
        const geo = { lat: lat, lng: lng, geoLabel: edit.geoLabel || '지도에서 직접 고른 위치' };
        const key = edit.pin.key;
        if (edit.pin.type === 'stay') S.setStayGeo(state.t, edit.pin.stay.id, geo);
        else S.setItemGeo(state.t, edit.pin.item.id, geo);
        closeEdit();
        if (state && overlay) {
          state.selectedKey = key;
          state.autoFit = false;
          state.userMoved = true;
          refreshAll({ fit: false });
          selectPin(key);
          FT.UI.toast('이 위치로 저장했어요');
        }
        return;
      }
    });
    const qInput = document.getElementById('ftmEditQ');
    if (qInput) {
      qInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); runEditSearch(qInput.value); }
      });
      /* v1.12.0-r4 — 지도 링크나 좌표를 붙여넣는 순간(또는 입력하는 즉시) 검색 없이 핀 이동 */
      qInput.addEventListener('input', () => {
        if (!edit || !qInput) return;
        const raw = qInput.value.trim();
        if (!raw) return;
        const c = parseMapCoords(raw);
        if (c) {
          edit.seq++;
          applyEditCoords(c, '좌표로 찍은 위치', '📍 좌표를 찾았어요 · ' + c.lat.toFixed(5) + ', ' + c.lng.toFixed(5) + ' 로 핀을 옮겼어요. 아래 [이 위치로 저장]을 눌러 주세요.');
        }
      });
    }

    // 레이아웃이 잡힌 뒤 핀을 보이는 영역 한가운데로
    requestAnimationFrame(() => {
      if (!edit) return;
      try { map.invalidateSize(false); centerEditTarget(); } catch (e) { /* ignore */ }
      setTimeout(() => { if (edit) { try { map.invalidateSize(false); centerEditTarget(); } catch (e) { /* ignore */ } } }, 60);
    });
    // 열면 지금 장소 이름으로 후보를 미리 찾아 둔다 (사용자가 '검색'을 누르지 않아도 후보 보임)
    runEditSearch(query);
  }

  /* ========================================================== 열기 / 닫기 */
  function onKeyDown(e) {
    if (e.key !== 'Escape' || !state) return;
    if (edit) { e.preventDefault(); closeEdit(); return; }
    e.preventDefault();
    closeOverlay();
  }
  function onResize() {
    if (!state) return;
    try {
      state.map.invalidateSize(false);
      updateCredit();
      if (state.autoFit && !state.userMoved) fitMap();
    } catch (e) { /* ignore */ }
    if (edit) {
      try { edit.map.invalidateSize(false); centerEditTarget(); } catch (e) { /* ignore */ }
    }
  }

  function closeOverlay() {
    if (edit) closeEdit();
    if (!overlay) return;
    const st = state;
    overlay = null;
    state = null;
    try { if (st && st.map) st.map.remove(); } catch (e) { /* ignore */ }
    if (st && st.root && st.root.parentNode) st.root.parentNode.removeChild(st.root);
    document.body.classList.remove('ftm-open');
    if (keyHandler) window.removeEventListener('keydown', keyHandler);
    if (resizeHandler) window.removeEventListener('resize', resizeHandler);
    keyHandler = null; resizeHandler = null;
  }

  async function openMap(opts) {
    if (overlay) return;
    const t = S.currentTrip();
    if (!t) {
      FT.UI.toast('여행을 먼저 만들어 주세요');
      return;
    }
    let L;
    try { L = await loadLeaflet(); }
    catch (e) { FT.UI.toast('지도를 불러오지 못했어요'); return; }
    if (overlay) return;

    const mode = (opts && opts.mode === 'kid') ? 'kid' : 'adult';
    let day = opts && opts.day;
    if (!day || day === UND || !t.days.includes(day)) {
      const today = S.todayIso();
      day = t.days.includes(today) ? today : t.days[0];
    }
    const kid = mode === 'kid';
    const wrap = document.createElement('div');
    wrap.innerHTML = '<div class="ps-app' + (kid ? ' is-kid' : '') + '" id="ftTravelMap" role="dialog" aria-modal="true" aria-label="일정 지도">' +
        '<header class="ps-head">' +
          '<div class="ps-headrow">' +
            '<button class="ps-back" id="ftmBack" type="button" aria-label="돌아가기">‹</button>' +
            '<h1 class="ps-title"><span class="em" aria-hidden="true">🗺️</span><span>일정 지도</span></h1>' +
            '<span class="ps-count" id="ftmCount"></span>' +
          '</div>' +
          '<div class="ps-seg" id="ftmSeg" role="tablist" aria-label="보기 전환"></div>' +
          '<div class="dates-bar" id="ftmDatesBar" role="tablist" aria-label="날짜"></div>' +
        '</header>' +
        '<div class="ps-mapwrap">' +
          '<div id="ftmMap" class="ps-map" role="img" aria-label="일정 지도"></div>' +
          '<div class="ps-credit" id="ftmCredit">' + OSM_ATTR + '</div>' +
          '<div class="ps-geohint" id="ftmGeoHint" hidden></div>' +
          '<section class="ps-sheet" id="ftmSheet" aria-label="선택한 장소"><div class="handle" aria-hidden="true"></div></section>' +
        '</div>' +
      '</div>';
    const root = wrap.firstElementChild;
    document.body.appendChild(root);
    overlay = root;
    document.body.classList.add('ftm-open');

    state = {
      overlay: true, mode: mode, t: t, view: 'today', day: day,
      pins: [], routes: [], selectedKey: null, markerByKey: {},
      map: null, routeLayer: null, markerLayer: null,
      autoFit: true, userMoved: false,
      geoDone: new Set(), geoPending: new Set(), geoFailed: new Set(), root: root
    };

    const map = L.map('ftmMap', {
      zoomControl: false, attributionControl: false,
      zoomSnap: 0.25, zoomDelta: 0.25,
      fadeAnimation: false, zoomAnimation: false, markerZoomAnimation: false
    });
    addOsmLayer(L, map);
    state.map = map;
    state.routeLayer = L.layerGroup().addTo(map);
    state.markerLayer = L.layerGroup().addTo(map);
    map.on('dragstart', () => { if (state) state.userMoved = true; });

    root.addEventListener('click', (e) => {
      if (!state) return;
      if (e.target.closest('#ftmBack')) { closeOverlay(); return; }
      const v = e.target.closest('[data-ftm-view]');
      if (v) { switchView(v.getAttribute('data-ftm-view')); return; }
      const d = e.target.closest('[data-ftm-day]');
      if (d) { selectDay(d.getAttribute('data-ftm-day')); return; }
      if (e.target.closest('[data-ftm-pin]')) { selectDay(UND); return; }
      if (e.target.closest('[data-ftm-edit]')) {
        const pin = selectedPin();
        if (pin) openEdit(pin);
        return;
      }
      const sel = e.target.closest('[data-ftm-sel]');
      if (sel) { selectPin(sel.getAttribute('data-ftm-sel')); return; }
    });

    keyHandler = onKeyDown;
    resizeHandler = onResize;
    window.addEventListener('keydown', keyHandler);
    window.addEventListener('resize', resizeHandler);

    refreshAll({ fit: true });
    requestAnimationFrame(() => {
      if (!state || !state.map) return;
      try { state.map.invalidateSize(false); fitMap(); } catch (e) { /* ignore */ }
      updateCredit();
    });
    setTimeout(() => {
      if (!state || !state.map) return;
      try { state.map.invalidateSize(false); if (!state.userMoved && state.autoFit) fitMap(); } catch (e) { /* ignore */ }
      updateCredit();
    }, 80);
  }

  /* ========================================================== v1.5.0 📍 일정 모달 안 미니 위치 확인 지도
     root 안의 [data-mm-map] / [data-mm-res] / [data-mm-info] 를 사용한다.
     · 장소·주소·검색어로 Nominatim 검색(1.1초 간격 순차) → 결과 고르기
     · 핀 끌기 · 지도 탭 → '지도에서 직접 고른 위치' 로 즉시 확정
     · getGeo() → { lat, lng, geoLabel } | null */
  function mountMiniPicker(root, opts) {
    const t = (opts && opts.trip) || null;
    const mapEl = root.querySelector('[data-mm-map]');
    const resEl = root.querySelector('[data-mm-res]');
    const infoEl = root.querySelector('[data-mm-info]');
    const st = { map: null, marker: null, target: null, geoLabel: '', seq: 0, results: [], selectedIdx: -1, ready: false, error: '', destroyed: false };

    function setInfo(txt, cls) {
      if (!infoEl) return;
      infoEl.textContent = txt || '';
      infoEl.className = 'mini-map-info' + (cls ? ' ' + cls : '');
    }
    function renderRes(loading) {
      if (!resEl) return;
      if (loading) { resEl.innerHTML = '<div class="mm-msg">🔍 장소를 찾고 있어요…</div>'; return; }
      if (st.error) { resEl.innerHTML = '<div class="mm-msg err">' + esc(st.error) + '</div>'; return; }
      if (!st.results.length) { resEl.innerHTML = ''; return; }
      resEl.innerHTML = st.results.map((r, i) =>
        '<button class="mm-res' + (i === st.selectedIdx ? ' on' : '') + '" type="button" data-mm-i="' + i + '">' +
          '<span class="mm-radio" aria-hidden="true"></span>' +
          '<span class="mm-res-t"><b>' + esc(resName(r)) + '</b>' + (resDetail(r) ? '<small>' + esc(resDetail(r)) + '</small>' : '') + '</span>' +
        '</button>').join('');
    }
    function infoForTarget() {
      if (!st.target) { setInfo('지도를 눌러 위치를 찍거나 위에서 검색해 보세요'); return; }
      setInfo('📍 ' + (st.geoLabel || '지도에서 고른 위치') + ' · ' + Number(st.target.lat).toFixed(5) + ', ' + Number(st.target.lng).toFixed(5), 'ok');
    }
    function placeMarker(L, ll) {
      if (!st.map) return;
      if (!st.marker) {
        st.marker = L.marker(ll, { icon: miniPinIcon(L), draggable: true, zIndexOffset: 1000 }).addTo(st.map);
        st.marker.on('dragend', () => { if (st.destroyed || !st.marker) return; setTarget(st.marker.getLatLng(), true); });
      } else {
        st.marker.setLatLng(ll);
      }
    }
    function setTarget(latlng, manual) {
      if (st.destroyed) return;
      st.target = window.L.latLng(latlng.lat, latlng.lng);
      if (manual) { st.geoLabel = '지도에서 직접 고른 위치'; st.selectedIdx = -1; renderRes(false); }
      infoForTarget();
    }
    function selectIdx(i, center) {
      const r = st.results[i];
      if (!r || !st.map) return;
      const lat = parseFloat(r.lat), lon = parseFloat(r.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
      st.selectedIdx = i;
      st.geoLabel = String(r.display_name || r.name || '').trim() || '지도에서 고른 장소';
      const ll = window.L.latLng(lat, lon);
      placeMarker(window.L, ll);
      setTarget(ll, false);
      if (center !== false) { try { st.map.setView(ll, 16, { animate: false }); } catch (e) { /* ignore */ } }
      renderRes(false);
    }
    async function ensureMap() {
      if (st.ready && st.map) return true;
      if (!mapEl) return false;
      const L = await loadLeaflet();
      if (st.destroyed) return false;
      const c0 = fallbackCenter(t);
      st.map = L.map(mapEl, {
        zoomControl: true, attributionControl: false,
        fadeAnimation: false, zoomAnimation: false, markerZoomAnimation: false
      });
      addOsmLayer(L, st.map);
      st.map.setView([c0.lat, c0.lng], 13, { animate: false });
      st.map.on('click', (e) => { if (!st.destroyed) setTarget(e.latlng, true); });
      st.ready = true;
      return true;
    }
    async function search(q) {
      if (st.destroyed) return;
      const raw = String(q == null ? '' : q).trim();
      if (!raw) {
        st.results = []; st.error = '';
        renderRes(false);
        setInfo('주소나 검색어를 넣고 [검색]을 눌러 주세요');
        return;
      }
      /* v1.12.0-r4 — 좌표·구글 지도 링크 붙여넣기 즉시 찍기 */
      const direct = parseMapCoords(raw);
      if (direct) {
        st.seq++;
        st.results = []; st.error = ''; st.selectedIdx = -1;
        st.geoLabel = '좌표로 찍은 위치';
        const ll0 = window.L.latLng(direct.lat, direct.lng);
        placeMarker(window.L, ll0);
        setTarget(ll0, false);
        try { st.map.setView(ll0, 16, { animate: false }); } catch (e) { /* ignore */ }
        setInfo('📍 좌표로 찾았어요 · ' + direct.lat.toFixed(5) + ', ' + direct.lng.toFixed(5), 'ok');
        return;
      }
      if (isShortMapLink(raw)) {
        st.results = [];
        st.error = '단축 링크는 앱에서 좌표를 읽을 수 없어요. 구글 지도에서 장소를 길게 눌러 나오는 좌표(33.588, 130.42)나 주소를 붙여넣어 보세요.';
        renderRes(false);
        setInfo(st.error, 'err');
        return;
      }
      const query = cleanGeoQuery(raw) || normQuery(raw);
      const seq = ++st.seq;
      st.error = '';
      renderRes(true);
      setInfo('🔍 장소를 찾고 있어요…');
      let out = null;
      try { out = await searchPlace(query, t); } catch (e) { out = null; }
      if (st.destroyed || seq !== st.seq) return;
      if (out === null) {
        st.results = [];
        st.error = '검색 결과를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.';
        renderRes(false);
        setInfo(st.error, 'err');
        return;
      }
      st.results = out.slice(0, 4);
      st.selectedIdx = -1;
      renderRes(false);
      if (!st.results.length) {
        setInfo('검색 결과가 없어요. 한국어 호텔명 대신 영문·현지어 주소나 우편번호, 또는 구글 지도 좌표를 붙여넣어 보세요.');
        return;
      }
      selectIdx(0, true);
    }
    async function open(init) {
      st.destroyed = false;
      const mySeq = ++st.seq;
      // v1.8.0-r4 — 지도를 기다리기 전에 이전 좌표·핀을 먼저 비운다 (붙여넣은 링크 좌표가 옛 핀보다 우선)
      st.results = []; st.selectedIdx = -1; st.error = '';
      st.target = null; st.geoLabel = '';
      if (st.marker && st.map) { try { st.map.removeLayer(st.marker); } catch (e) { /* ignore */ } }
      st.marker = null;
      renderRes(false);
      let ok = false;
      try { ok = await ensureMap(); } catch (e) { ok = false; }
      if (st.destroyed || st.seq !== mySeq) return;
      if (!ok) { setInfo('지도를 불러오지 못했어요', 'err'); return; }
      requestAnimationFrame(() => { try { if (st.map) st.map.invalidateSize(false); } catch (e) { /* ignore */ } });
      const hasCoord = init && Number.isFinite(Number(init.lat)) && Number.isFinite(Number(init.lng)) && init.lat !== null && init.lng !== null && init.lat !== '' && init.lng !== '';
      if (hasCoord) {
        const ll = window.L.latLng(Number(init.lat), Number(init.lng));
        placeMarker(window.L, ll);
        st.geoLabel = String(init.geoLabel || '저장된 위치').trim() || '저장된 위치';
        setTarget(ll, false);
        try { st.map.setView(ll, 16, { animate: false }); } catch (e) { /* ignore */ }
      } else if (init && init.query) {
        await search(init.query);
      } else {
        setInfo('지도를 눌러 위치를 찍거나 위에서 검색해 보세요');
      }
    }
    function clear() {
      st.seq++;
      st.results = []; st.selectedIdx = -1; st.error = '';
      st.target = null; st.geoLabel = '';
      if (st.marker && st.map) { try { st.map.removeLayer(st.marker); } catch (e) { /* ignore */ } }
      st.marker = null;
      if (resEl) resEl.innerHTML = '';
    }
    function invalidate() {
      if (st.map) { try { st.map.invalidateSize(false); } catch (e) { /* ignore */ } }
    }
    function destroy() {
      st.destroyed = true;
      if (st.map) { try { st.map.remove(); } catch (e) { /* ignore */ } }
      st.map = null; st.marker = null; st.ready = false;
    }
    function onClick(e) {
      const b = e.target && e.target.closest ? e.target.closest('[data-mm-i]') : null;
      if (!b) return;
      selectIdx(Number(b.getAttribute('data-mm-i')), true);
    }
    root.addEventListener('click', onClick);
    return {
      open: open, search: search, clear: clear, invalidate: invalidate, destroy: destroy,
      getGeo: function () {
        if (!st.target) return null;
        return { lat: Number(st.target.lat), lng: Number(st.target.lng), geoLabel: st.geoLabel || '지도에서 고른 위치' };
      },
      hasGeo: function () { return !!st.target; },
      _detach: function () { root.removeEventListener('click', onClick); }
    };
  }
  function miniPinIcon(L) {
    return L.divIcon({
      className: 'ft-pick-mk', iconSize: [36, 46], iconAnchor: [18, 42],
      html: '<div class="ft-pick-pin"><span aria-hidden="true">📍</span></div>'
    });
  }

  /* ========================================================== v1.8.0 컴팩트 지도 (경로 탭 안 \u00b7 실제 OSM)
     \u00b7 여행 탭 안에 바로 보이는 작은 Leaflet \u2014 \uc120\ud0dd\ud55c \ub0a0(\ub610\ub294 \uc804\uccb4)\uc758 \ud540\u00b7\uc22f\ub9d0 \uc120
     \u00b7 \ud0ed\ud558\uba74 \ud06c\uac8c \ubcf4\uae30(\uc77c\uc815 \uc9c0\ub3c4 \uc624\ubc84\ub808\uc774) \u00b7 \uc88c\ud45c\uac00 \uc5c6\ub294 \uc7a5\uc18c\ub294 \uc870\uc6a9\ud788 \ucc3e\uc544 \uc800\uc7a5 */
  let compact = null;
  let compactGeoRunning = false;

  function compactPinIcon(L, pin) {
    const cls = pin.kind === 'stay' ? 'stay' : pin.kind === 'und' ? 'und' : 'item';
    const inner = pin.kind === 'stay' ? '<span aria-hidden="true">\ud83c\udfe8</span>'
      : pin.kind === 'und' ? '<span aria-hidden="true">\ud83d\udccc</span>'
      : '<span>' + esc(String(pin.num == null ? '\u00b7' : pin.num)) + '</span>';
    return L.divIcon({ className: 'cm-mk ' + cls, iconSize: [22, 22], iconAnchor: [11, 11], html: '<div class="cm-pin ' + cls + '">' + inner + '</div>' });
  }
  function compactPins(st) {
    const all = st.day === 'all';
    const res = collectPins(st.t, { mode: 'adult', view: all ? 'all' : 'today', day: all ? st.t.days[0] : st.day });
    st.pins = res.pins; st.routes = res.routes;
  }
  function drawCompact(st) {
    if (!st.map || st.destroyed) return;
    const L = window.L;
    compactPins(st);
    st.routeLayer.clearLayers(); st.markerLayer.clearLayers();
    st.routes.forEach((chain) => {
      const pts = chain.filter((p) => p.coord).map((p) => [p.coord.lat, p.coord.lng]);
      if (pts.length < 2) return;
      L.polyline(pts, { color: '#FFFDFB', weight: 5.5, opacity: .85, lineJoin: 'round', lineCap: 'round', interactive: false }).addTo(st.routeLayer);
    });
    st.routes.forEach((chain) => {
      const pts = chain.filter((p) => p.coord).map((p) => [p.coord.lat, p.coord.lng]);
      if (pts.length < 2) return;
      L.polyline(pts, { color: '#1D4D54', weight: 2.2, opacity: .9, dashArray: '0.5 6', lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(st.routeLayer);
    });
    st.pins.forEach((pin) => {
      if (!pin.coord) return;
      const m = L.marker([pin.coord.lat, pin.coord.lng], { icon: compactPinIcon(L, pin), title: pin.title, keyboard: false }).addTo(st.markerLayer);
      m.on('click', (ev) => {
        if (ev && ev.originalEvent) L.DomEvent.stop(ev.originalEvent);
        openMap({ mode: 'adult', day: pin.type === 'item' ? pin.date : st.day });
      });
    });
  }
  function fitCompact(st) {
    if (!st.map || st.destroyed) return;
    const L = window.L;
    const ll = st.pins.filter((p) => p.coord).map((p) => [p.coord.lat, p.coord.lng]);
    try { st.map.invalidateSize(false); } catch (e) { /* ignore */ }
    if (!ll.length) {
      const c = fallbackCenter(st.t);
      try { st.map.setView([c.lat, c.lng], 11, { animate: false }); } catch (e) { /* ignore */ }
      return;
    }
    if (ll.length === 1) { try { st.map.setView(ll[0], 14, { animate: false }); } catch (e) { /* ignore */ } return; }
    try {
      st.map.fitBounds(L.latLngBounds(ll), { paddingTopLeft: [22, 20], paddingBottomRight: [22, 26], maxZoom: 14, animate: false });
    } catch (e) { /* ignore */ }
  }
  async function geoCompact(st) {
    if (compactGeoRunning || st.day === 'all') return;
    compactGeoRunning = true;
    try {
      while (compact === st && !st.destroyed && st.pins) {
        const pin = st.pins.find((p) => !p.coord && !st.geoDone.has(p.key) && pinQueries(p).length);
        if (!pin) break;
        st.geoDone.add(pin.key);
        let found = null;
        try { found = await geocodePin(pin, st.t); } catch (e) { found = null; }
        if (compact !== st || st.destroyed) break;
        const r = found && found.results && found.results[0];
        if (!r) continue;
        const lat = parseFloat(r.lat), lng = parseFloat(r.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
        const geo = { lat: lat, lng: lng, geoLabel: String(r.display_name || r.name || '').trim() };
        if (pin.type === 'stay') S.setStayGeo(st.t, pin.stay.id, geo);
        else S.setItemGeo(st.t, pin.item.id, geo);
        drawCompact(st);
        fitCompact(st);
      }
    } finally { compactGeoRunning = false; }
  }
  function destroyCompact() {
    if (!compact) return;
    const st = compact;
    compact = null;
    st.destroyed = true;
    try { if (st.map) st.map.remove(); } catch (e) { /* ignore */ }
    st.map = null;
  }
  /* opts.day: ISO 날짜 | UNDECIDED | 'all' */
  function mountCompact(el, opts) {
    destroyCompact();
    const t = (opts && opts.trip) || S.currentTrip();
    if (!el || !t) return null;
    let day = opts && opts.day;
    if (day === 'all') day = 'all';
    else if (day === UND) day = UND;
    else if (!day || !t.days.includes(day)) day = t.days[0];
    const st = { el: el, t: t, day: day, map: null, destroyed: false, pins: [], routes: [], markerLayer: null, routeLayer: null, geoDone: new Set() };
    compact = st;
    (async () => {
      let L;
      try { L = await loadLeaflet(); } catch (e) { return; }
      if (st.destroyed || compact !== st || !document.body.contains(el)) return;
      try {
        st.map = L.map(el, {
          zoomControl: false, attributionControl: false,
          dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false,
          boxZoom: false, keyboard: false,
          fadeAnimation: false, zoomAnimation: false, markerZoomAnimation: false
        });
        addOsmLayer(L, st.map);
        st.routeLayer = L.layerGroup().addTo(st.map);
        st.markerLayer = L.layerGroup().addTo(st.map);
        st.map.on('click', () => { openMap({ mode: 'adult', day: st.day === 'all' ? undefined : st.day }); });
        drawCompact(st);
        fitCompact(st);
        setTimeout(() => { if (!st.destroyed && compact === st) { fitCompact(st); } }, 70);
        geoCompact(st);
      } catch (e) { /* ignore */ }
    })();
    return st;
  }

  FT.TravelMap = {
    open: openMap, close: closeOverlay, _geocodeCache: geoCache,
    mountMiniPicker: mountMiniPicker, searchPlaces: searchPlace,
    mountCompact: mountCompact, destroyCompact: destroyCompact,
    parseMapCoords: parseMapCoords, isShortMapLink: isShortMapLink, _pinQueries: pinQueries,
    _pinQuery: pinQuery, _cleanGeoQuery: cleanGeoQuery, _coordOf: coordOf
  };
  FT.parseMapCoords = parseMapCoords;
})(window.FT = window.FT || {});
