/* 우리 가족 여행 기록 — 오프라인에서도 열리는 PWA 서비스 워커 (v1.4.0 · famtrip)
   · 글꼴(부산단디고딕 woff2) · 아이콘 · 지도 SVG · 엽서/캡쳐 · 모든 CSS/JS 를 한 번에 캐시한다
   · 페이지는 네트워크 우선(오프라인이면 캐시), 정적 파일은 캐시 우선
   · activate 는 famtrip- 접두사의 옛 캐시만 지운다 (다른 앱 캐시 보호)
   · 앱 밖(드라이브·Gemini)으로 가는 요청은 건드리지 않는다 (오프라인 동기화는 sync.js 에서 건너뜀)
   · v1.2.0: 부산단디고딕 글꼴 · 부부 가계부 시트 양방향 연동(sheet.js) · 날짜별 합계 · 아이 모드 내 용돈 · 종이 여행일지 사진
   · v1.3.0: 기간별 숙소 · 계속 추가 모달 · 날 바꾸기 · 경비 날짜별 모아보기 · 아이 모드 꽉 찬 하루/여행 목록
     · 추억 지도(대한민국 중심 세계지도 · 시도/251개 시군구 · 핀치 줌) · ✨ 추천 일정(Gemini)
   · v1.3.0-r1: 🗺️ 일정 지도(③ 미니멀 OpenStreetMap · Leaflet 로컬 벤더 vendor/leaflet.*) · 📌 미정(날짜 미정 가고 싶은 곳)
     · OpenStreetMap 타일·Nominatim 검색은 앱 밖 주소라 캐시하지 않고 서비스 워커가 건드리지 않는다
   · v1.3.0-r2: 최종 가족 여행 아이콘 교체(엄마 눈매 수정본 · LANCZOS 리사이즈) · 아이콘 경로 캐시 버스팅 ?v=130r2
   · v1.3.0-r3: 최종 확정 하트 꼬리 날개 가족 비행기 아이콘 교체(LANCZOS 리사이즈) · 아이콘 경로 캐시 버스팅 ?v=130r3
   · v1.4.0: 💌 하트 아이콘 맞춤 부티크 디자인 전면 리뉴얼 — 웜 크림 바탕 #FAF8F4 · 딥 틸 #1D4D54 · 소프트 코랄 #D96B52
     · 헤더 하트 아이콘 통합 · 딥 틸 히어로(D-day 코랄 블록 · 점선 비행 궤도) · 4탭 언더라인 · 코랄 날짜 칩
     · 타임라인 점선 레일 · 여행일지 카드 · 태블릿 우측 요약 카드 3장(여정·경비·짐/쇼핑) · 전 화면·모달·지도·아이 모드 톤 통일
   · v1.4.0-r1: 태블릿 가로(2열) 정렬 — 히어로 배너(D-Day 영역)와 우측 첫 카드 '여정 요약' 상단 top 정확히 0px 일치(사이드 padding-top 제거 · grid align-items:start)
   · v1.4.0-r2: Gemini 새 키 404 대응 모델 체인(3.5 Flash → 3 Flash → 3.5 Flash-Lite → flash-latest → …) · 404 대체 모델 힌트·429/503 폴백 · 긴 세로 캡처 조각 전송(최대 6장 · JPEG 0.85 · 1600px) · JSON 파싱 방어·원인별 안내
     · Apps Script 타임아웃 확대(health 25초 · push/pull 35초) 및 쉬운 지연 안내 · 백업 폴더 이름 「가족여행_백업」
   · v1.4.0-r3: 아이 모드 세로형(태블릿 800×1280 · 폰 412×915 · 360×800) 정렬 정리 — 상단 머리 좌우 끝선 일치 · 여행 고르기 칩 가로 가득 · 폰 날짜 줄 가로 스와이프(74px·라벨 한 줄) · 빈 하루 카드 가운데 정렬/그림 위치 수정 · 태블릿 세로 지도 캔버스 비율·다녀온 곳 카드 채움 · 내 용돈 2열 · 좁은 폰 핀치 안내 위치
   · v1.4.0-r4: 다른 탭(경비·짐·쇼핑)에도 경로 탭과 같은 딥 틸 히어로 헤더 적용(2안 · 숙소 스트립·여행 선택·D-day)
     · 히어로 부피 축소(폰 약 141→108px · 태블릿 가로 158→120px) — 상하 여백·서브 라벨·D-day 배지·숙소 스트립 슬림화 · 4탭 모두 같은 히어로 높이
   · v1.5.0: ⏰ 시간순 정렬 · ✈️ 항공·교통 요약·관리(flights 동기화) · 📍 일정 모달 미니 지도 위치 확인 · 엔화 등 외화 옆 한화 보조 표기
     · 🧮 환율 계산기(나라별 자동 통화 · 무료 공개 환율 API rates.js · 캐시/내장 폴백) · 🧾 정산 한 장 요약(인쇄·PDF·텍스트 복사)
   · v1.5.0-r1: 세로형(폰 412×915 · 태블릿 세로 800×1280) 정렬·간격 칼정렬 — 경로·경비·짐·쇼핑 탭 세로 리듬 통일(블록 12px · 묶음 8px · 머리→목록 10px)
     · 날짜 칩 ↔ 4버튼 8px · 4버튼 동일 4열 그리드 · 항공·교통 추가 바를 숙소 바와 같은 가로 꽉 찬 카드 바(44px)로 통일
     · DAY 헤더 2줄 구조(날짜·이름 / 일정 N곳 · 시간순 정렬 / 날 바꾸기) · 가로 1368×855 레이아웃 유지
   · v1.6.0: 📖 『추억 한 권』 PDF 내보내기 2종 선택형(📖 가족 통합 책자 · 🎒 LUKA 여행 일기장 — 표지 + DAY 1 ~ 마지막 날까지 날짜별 페이지 · 그날 사진 전부 격자 · 추억 지도 번호 핀)
     · 🎫 티켓 · 바우처 보관함(QR·바코드 캡처 오프라인 크게 보기) · 🗺️ 일정 사이 이동 메모·예상 시간 + 원터치 구글 지도 길찾기
     · 🛍️ 쇼핑 구매 확정(실제 가격·통화·결제 수단 수정 → 경비 자동 추가) · 🛒 일본 쇼핑리스트(japan-shopping)에서 가져오기
     · 💳 결제 수단 구분(현금 · 엄마 카드 · 아빠 카드 · 루카 용돈) 집계 · 💴 환전 현금 지갑(초기 환전 + 중간 인출(수입) − 현금 지출 = 남은 현금)
     · 부산단디고딕 · Gaegu(손글씨 캡션) · v1.5.0 레이아웃 유지
   · v1.7.0: 🛍️ 쇼핑 탭에 japan-shopping 기능 통합 — 📝 내 리스트 · 🗾 일본 추천템 도감(73종 · 사진 로컬 자산 assets/shop/items/ · 분류/매장 필터 · 검색 · 엔화+원화 · 구매 팁 · ＋ 리스트에 담기)
     · 📸 AI 제품/매대 사진 인식(Gemini API 키 · 404/429 폴백 모델 체인 · 결과 → 리스트 담기 / 바로 구매 기록) · 📍 숙소 근처 매장(돈키호테·드럭스토어·칼디·편의점 3사 구글 지도 검색)
   · v1.7.0-r1: 🛍️ 쇼핑 구매 확정 모달에 단가 · 개수(−/＋ 스테퍼) · 총 금액(단가 × 개수 자동 계산 · 직접 수정 가능) 추가
     · 경비에 총 금액 + 단가·개수 기록(이름에 `× N개`) · 쇼핑 카드 완료 배지에 `(N개)` 표시
   · v1.7.0-r2: 🛍️ 쇼핑 내 리스트를 위시리스트 | 구매완료로 분리 — 상단 세그먼트 전환 · 매장 칩 숫자 · ＋ 위시리스트(직접 입력 / 사진(캡처) 올리기) 통합 · 🛒 쇼핑 가져오기 버튼 제거
     · 캡처 분석이 구매처(store / storeName)를 자동 인식해 기존 매장 칩과 정규화 매칭(세븐↔세븐일레븐 등) · 없으면 새 매장 칩 자동 추가 + 활성화 + 토스트 */
const CACHE = 'famtrip-v1.7.0-r2';
const CORE = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css',
  './js/geo-data.js',
  './js/parser.js',
  './js/store.js',
  './js/rates.js',
  './js/sync.js',
  './js/sheet.js',
  './js/photos.js',
  './js/ai.js',
  './js/travel-map.js',
  './js/demo.js',
  './vendor/leaflet.css',
  './vendor/leaflet.js',
  './js/ui-kid.js',
  './js/ui-adult.js',
  './js/vault.js',
  './js/shop-data.js',
  './js/shop.js',
  './js/book.js',
  './js/app.js',
  './icons/icon-192.png?v=130r3',
  './icons/icon-512.png?v=130r3',
  './icons/apple-touch-icon.png?v=130r3',
  './assets/fonts/busanM.woff2',
  './assets/fonts/busanB.woff2',
  './assets/fonts/Gaegu-Bold.woff2',
  './assets/demo-diary_day1.jpg',
  './assets/demo-diary_day2.jpg',
  './assets/captures/ticket-demo-qr.svg',
  './assets/geo/world-pacific.svg',
  './assets/geo/korea-shapes.svg',
  './assets/geo/korea-muni.svg',
  './assets/postcards/aquarium.svg',
  './assets/postcards/castle.svg',
  './assets/postcards/character-street.svg',
  './assets/postcards/family.svg',
  './assets/postcards/fireworks.svg',
  './assets/postcards/gacha.svg',
  './assets/postcards/hotel.svg',
  './assets/postcards/narita.svg',
  './assets/postcards/parade.svg',
  './assets/postcards/plane.svg',
  './assets/postcards/popcorn.svg',
  './assets/postcards/ramen.svg',
  './assets/postcards/room.svg',
  './assets/postcards/shopping.svg',
  './assets/postcards/skytree.svg',
  './assets/postcards/store.svg',
  './assets/postcards/temple.svg',
  './assets/postcards/tokyo-station.svg',
  './assets/postcards/train.svg',
  './assets/postcards/yokohama.svg',
  './assets/captures/cap-kitkat.svg',
  './assets/captures/cap-pass.svg',
  './assets/captures/cap-pikachu.svg',
  './assets/shop/items/city_551_butaman.jpg',
  './assets/shop/items/city_551_shumai.jpg',
  './assets/shop/items/city_beniimo.jpg',
  './assets/shop/items/city_hiyoko.jpg',
  './assets/shop/items/city_ito_senbei.jpg',
  './assets/shop/items/city_kyobaum.jpg',
  './assets/shop/items/city_mentaiko.jpg',
  './assets/shop/items/city_rikuro.jpg',
  './assets/shop/items/city_royce_matcha.jpg',
  './assets/shop/items/city_shiroi_koibito.jpg',
  './assets/shop/items/city_tokyo_banana.jpg',
  './assets/shop/items/city_torimon.jpg',
  './assets/shop/items/donki_alfort.jpg',
  './assets/shop/items/donki_biore_cleansing.jpg',
  './assets/shop/items/donki_blackthunder.jpg',
  './assets/shop/items/donki_cabagin.jpg',
  './assets/shop/items/donki_cororo.jpg',
  './assets/shop/items/donki_diana_b.jpg',
  './assets/shop/items/donki_diana_iron.jpg',
  './assets/shop/items/donki_doue_bath.jpg',
  './assets/shop/items/donki_jagarico.jpg',
  './assets/shop/items/donki_kitkat_matcha.jpg',
  './assets/shop/items/donki_rose_handcream.jpg',
  './assets/shop/items/donki_salonpas.jpg',
  './assets/shop/items/drug_kyusoku.jpg',
  './assets/shop/items/drug_megrhythm.jpg',
  './assets/shop/items/drug_miffy_mask.jpg',
  './assets/shop/items/drug_ryukakusan.jpg',
  './assets/shop/items/fm_american_dog.jpg',
  './assets/shop/items/fm_cream_daifuku.jpg',
  './assets/shop/items/fm_cream_pan.jpg',
  './assets/shop/items/fm_double_shu.jpg',
  './assets/shop/items/fm_famichiki.jpg',
  './assets/shop/items/fm_retro_purin.jpg',
  './assets/shop/items/fm_sfure_purin.jpg',
  './assets/shop/items/fm_triangle_cheese.jpg',
  './assets/shop/items/fm_waffle.jpg',
  './assets/shop/items/kaldi-chocolate-creams.jpg',
  './assets/shop/items/kaldi-chocolate-creams-thumb.jpg',
  './assets/shop/items/kaldi_amaou_butter.jpg',
  './assets/shop/items/kaldi_caramel_cream.jpg',
  './assets/shop/items/kaldi_coffee_whip.jpg',
  './assets/shop/items/kaldi_curry_pan.jpg',
  './assets/shop/items/kaldi_hazelnut.jpg',
  './assets/shop/items/kaldi_kinako_sugar.jpg',
  './assets/shop/items/kaldi_kogura_butter.jpg',
  './assets/shop/items/kaldi_maple_spread.jpg',
  './assets/shop/items/kaldi_mentaiko_toast.jpg',
  './assets/shop/items/kaldi_nutte_melon.jpg',
  './assets/shop/items/kids_bisco.jpg',
  './assets/shop/items/kids_koala.jpg',
  './assets/shop/items/kids_meiji_gumi.jpg',
  './assets/shop/items/kids_pokemon_banana.jpg',
  './assets/shop/items/kids_tabekko.jpg',
  './assets/shop/items/kids_tirol_kirby.jpg',
  './assets/shop/items/kids_tomica.jpg',
  './assets/shop/items/kids_umaibo.jpg',
  './assets/shop/items/lw_baschee.jpg',
  './assets/shop/items/lw_custard_daifuku.jpg',
  './assets/shop/items/lw_custard_eclair.jpg',
  './assets/shop/items/lw_doramocchi.jpg',
  './assets/shop/items/lw_karaagekun.jpg',
  './assets/shop/items/lw_lchicken.jpg',
  './assets/shop/items/lw_onigiri_sake.jpg',
  './assets/shop/items/lw_premium_roll.jpg',
  './assets/shop/items/sej_anpan.jpg',
  './assets/shop/items/sej_cafe_coffee.jpg',
  './assets/shop/items/sej_kinno_shokupan.jpg',
  './assets/shop/items/sej_menchi_sand.jpg',
  './assets/shop/items/sej_nama_donut.jpg',
  './assets/shop/items/sej_nanachiki.jpg',
  './assets/shop/items/sej_purin_bar.jpg',
  './assets/shop/items/sej_shiromochi_taiyaki.jpg',
  './assets/shop/items/sej_shortcake.jpg'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => {
      // 하나가 실패해도 나머지는 그대로 캐시하고, 응답을 그대로 보관한다 (cache: 'reload' 로 최신을 받는다)
      return Promise.all(CORE.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => null)));
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(
      // yuuunjk.github.io 아래 다른 앱 캐시는 건드리지 않는다 — famtrip- 접두사만
      keys.filter((k) => k.startsWith('famtrip-') && k !== CACHE).map((k) => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // 앱 밖(드라이브·Gemini)으로 가는 요청은 건드리지 않는다

  const ourCache = () => caches.open(CACHE);

  if (req.mode === 'navigate') {
    // 페이지는 네트워크 우선, 없으면 캐시 (오프라인에서도 앱이 열린다)
    e.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        ourCache().then((c) => c.put('./index.html', copy)).catch(() => {});
        return res;
      }).catch(() => ourCache().then((c) => c.match('./index.html')).then((hit) => hit || ourCache().then((c) => c.match('./'))))
    );
    return;
  }

  // 정적 파일은 이 앱의 캐시 우선, 없으면 받아서 캐시
  e.respondWith(
    ourCache().then((c) => c.match(req, { ignoreSearch: true })).then((hit) => hit || fetch(req).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        ourCache().then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    }))
  );
});
