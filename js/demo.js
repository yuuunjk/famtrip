/* ============================================================
   demo.js — '예시 여행 둘러보기' (2027년 1월 도쿄 가족여행)
   · 실제 기록(ft_v1)과 완전히 분리된 예시 저장소(ft_v1_demo)에서만 논다
   · 예시 사진은 실제 사진 대신 앱에 들어 있는 따뜻한 그림 엽서를 쓴다
   ============================================================ */
(function (FT) {
  'use strict';

  function build() {
    const POSTCARDS = ['plane', 'narita', 'train', 'hotel', 'room', 'family', 'tokyo-station', 'character-street',
      'shopping', 'store', 'castle', 'fireworks', 'parade', 'popcorn', 'aquarium', 'yokohama', 'temple', 'skytree', 'gacha', 'ramen'];

    const days = ['2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09', '2027-01-10', '2027-01-11', '2027-01-12'];
    const dayLabels = {
      '2027-01-05': '🛬 도착', '2027-01-06': '🏰 디즈니랜드', '2027-01-07': '🌊 오다이바', '2027-01-08': '⚓ 요코하마',
      '2027-01-09': '⛩️ 아사쿠사', '2027-01-10': '🚉 도쿄역', '2027-01-11': '🎁 이케부쿠로', '2027-01-12': '🛫 귀국'
    };

    const photos = {};
    const itinerary = [];
    let seq = 0;

    function addItem(date, time, place, memo, pics, repIdx) {
      seq++;
      const id = 'it-demo-' + seq;
      const photoIds = [];
      (pics || []).forEach((name, i) => {
        const pid = 'ph-demo-' + seq + '-' + (i + 1);
        const file = POSTCARDS.includes(name) ? name : 'plane';
        photos[pid] = {
          id: pid, demo: true, src: 'assets/postcards/' + file + '.svg',
          kb: 38, w: 640, h: 480, createdAt: Date.UTC(2027, 0, 5) + seq * 1000, driveFileId: null, origKb: 4200
        };
        photoIds.push(pid);
      });
      itinerary.push({
        id: id, date: date, time: time, place: place, memo: memo || '', mapUrl: '',
        photoIds: photoIds, repPhotoId: photoIds.length ? photoIds[Math.min(repIdx || 0, photoIds.length - 1)] : null
      });
    }

    // 1/5 도착
    addItem('2027-01-05', '11:05', '나리타공항 도착', '제2터미널 · 스카이라이너로 1시간 15분', ['plane', 'narita', 'train', 'skytree']);
    addItem('2027-01-05', '14:00', '호텔 체크인 (Kaigan)', '미나토구 카이간 3-3-18 · 짐 풀고 쉬어요', ['hotel', 'room', 'family']);
    addItem('2027-01-05', '16:30', '도쿄역 캐릭터 스트리트', '도쿄역 지하 · 포켓몬센터·캐릭터 굿즈', ['tokyo-station', 'character-street', 'shopping', 'gacha']);
    addItem('2027-01-05', '19:30', '피콕 스토어 장보기', '숙소 근처 24시간 마트 · 아침 우유와 간식', ['store', 'shopping', 'ramen']);

    // 1/6 디즈니랜드
    addItem('2027-01-06', '09:00', '디즈니랜드 입장', '드디어!! 성 앞에서 가족사진 찍기', ['castle', 'family', 'fireworks'], 0);
    addItem('2027-01-06', '15:00', '낮 퍼레이드 구경', '퍼레이드가 지나가는 길목에서', []);
    addItem('2027-01-06', '19:30', '저녁 불꽃놀이', '밤하늘에 불꽃이 활짝!', ['family', 'fireworks', 'castle'], 1);

    // 1/7 오다이바
    addItem('2027-01-07', '10:30', '오다이바 유니콘 건담', '디버전스 도쿄 플라자 · 커다란 건담!', ['skytree']);
    addItem('2027-01-07', '14:00', '맥셀 아쿠아시티', '수족관에서 바다 동물 보기', ['aquarium']);
    addItem('2027-01-07', '18:00', '레인보우 브리지 산책', '바다 위 다리 · 저녁 바람', []);

    // 1/8 요코하마
    addItem('2027-01-08', '10:00', '요코하마 랜드마크 타워', '전망대에서 바다 보기', ['yokohama']);
    addItem('2027-01-08', '13:00', '컵라면 박물관', '나만의 컵라면 만들기', ['ramen']);
    addItem('2027-01-08', '16:00', '요코하마 코스모월드', '관람차랑 놀이공원', ['yokohama', 'fireworks']);

    // 1/9 아사쿠사
    addItem('2027-01-09', '09:30', '아사쿠사 센소지', '절에서 참배하고 인사하기', ['temple']);
    addItem('2027-01-09', '12:00', '우에노 공원', '산책하고 점심 먹기', ['family']);
    addItem('2027-01-09', '15:00', '아메요코 시장', '간식 구경', ['shopping']);

    // 1/10 도쿄역
    addItem('2027-01-10', '10:00', '도쿄역 캐릭터 스트리트', '포켓몬센터 들르기', ['character-street', 'popcorn']);
    addItem('2027-01-10', '13:00', '황궁 외원 산책', '도시 한가운데 초록', []);
    addItem('2027-01-10', '17:00', '긴자 쇼핑', '백화점 구경', ['shopping']);

    // 1/11 이케부쿠로
    addItem('2027-01-11', '10:00', '이케부쿠로 포켓몬센터', '가챠도 뽑기', ['gacha', 'character-street']);
    addItem('2027-01-11', '13:00', '선샤인시티 수족관', '펭귄 보기', ['aquarium']);
    addItem('2027-01-11', '17:00', '하라주쿠', '거리 구경', []);

    // 1/12 귀국
    addItem('2027-01-12', '10:00', '공항으로 출발', '스카이라이너 타고', ['train']);
    addItem('2027-01-12', '13:00', '나리타공항 → 인천', '즐거웠다 도쿄!', ['plane', 'narita']);

    const expenses = [
      { id: 'ex-demo-1', cat: '식비', date: '2027-01-05', name: '공항 편의점 간식', amount: 1280, cur: 'JPY', pay: 'cash', memo: '공항' },
      { id: 'ex-demo-2', cat: '식비', date: '2027-01-05', name: '도쿄역 라멘 저녁', amount: 3150, cur: 'JPY', pay: 'mom', memo: '도쿄역', rateMemo: '935' },
      { id: 'ex-demo-3', cat: '식비', date: '2027-01-06', name: '디즈니 팝콘', amount: 700, cur: 'JPY', pay: 'kid', budget: 'kid', memo: '디즈니랜드', rateMemo: '100엔 = 928원' },
      { id: 'ex-demo-4', cat: '식비', date: '2027-01-06', name: '츄러스 & 음료', amount: 850, cur: 'JPY', pay: 'mom', budget: 'kid', memo: '디즈니랜드' },
      { id: 'ex-demo-5', cat: '식비', date: '2027-01-06', name: '저녁 돈카츠', amount: 2400, cur: 'JPY', pay: 'dad', memo: '마이하마' },
      { id: 'ex-demo-6', cat: '식비', date: '2027-01-10', name: '긴자 면세점 간식', amount: 125000, cur: 'KRW', pay: 'dad', memo: '긴자' },
      { id: 'ex-demo-7', cat: '교통', date: '2027-01-05', name: '스카이라이너 (나리타→시내)', amount: 2570, cur: 'JPY', pay: 'mom', memo: '공항역' },
      { id: 'ex-demo-8', cat: '교통', date: '2027-01-06', name: '디즈니 모노레일', amount: 520, cur: 'JPY', pay: 'cash', memo: '마이하마역' },
      { id: 'ex-demo-9', cat: '교통', date: '2027-01-07', name: '지하철 1일권', amount: 1500, cur: 'JPY', pay: 'cash', memo: '오다이바' },
      { id: 'ex-demo-10', cat: '교통', date: '2027-01-05', name: '공항 리무진 예약금', amount: 60000, cur: 'KRW', pay: 'dad', memo: '국내 결제' },
      { id: 'ex-demo-11', cat: '숙소', date: '2027-01-05', name: '호텔 7박 (Kaigan)', amount: 52000, cur: 'JPY', pay: 'dad', memo: '미나토구 카이간', rateMemo: '935' },
      { id: 'ex-demo-12', cat: '입장료', date: '2027-01-06', name: '디즈니랜드 1일권 (어른 2)', amount: 17800, cur: 'JPY', pay: 'mom', memo: '디즈니랜드' },
      { id: 'ex-demo-13', cat: '입장료', date: '2027-01-07', name: '맥셀 아쿠아시티 입장', amount: 2400, cur: 'JPY', pay: 'dad', memo: '오다이바' },
      { id: 'ex-demo-14', cat: '입장료', date: '2027-01-08', name: '컵라면 박물관', amount: 1000, cur: 'JPY', pay: 'cash', memo: '요코하마' },
      { id: 'ex-demo-15', cat: '쇼핑', date: '2027-01-11', name: '포켓몬 가챠 2회', amount: 600, cur: 'JPY', pay: 'kid', budget: 'kid', memo: '이케부쿠로 포켓몬센터' }
    ];

    const packing = [
      { id: 'pk-demo-1', cat: '아이 옷', text: '아이 속옷 8장', note: '필수', done: true },
      { id: 'pk-demo-2', cat: '아이 옷', text: '아이 양말 8켤레', note: '필수', done: true },
      { id: 'pk-demo-3', cat: '아이 옷', text: '아이 잠옷 2벌', note: '', done: true },
      { id: 'pk-demo-4', cat: '아이 옷', text: '아이 패딩 1벌', note: '입고 가요', done: true },
      { id: 'pk-demo-5', cat: '아이 옷', text: '아이 상의 5장', note: '', done: false },
      { id: 'pk-demo-6', cat: '아이 옷', text: '아이 바지 4장', note: '', done: false },
      { id: 'pk-demo-7', cat: '아이 옷', text: '아이 여분 신발 1켤레', note: '', done: false },
      { id: 'pk-demo-8', cat: '아이 옷', text: '아이 물병 · 크로스백', note: '', done: false },
      { id: 'pk-demo-9', cat: '어른', text: '어른 속옷 8장', note: '', done: true },
      { id: 'pk-demo-10', cat: '어른', text: '어른 양말 8켤레', note: '', done: true },
      { id: 'pk-demo-11', cat: '어른', text: '어른 패딩 2벌', note: '입고 가요', done: true },
      { id: 'pk-demo-12', cat: '어른', text: '어른 상의 5장', note: '', done: false },
      { id: 'pk-demo-13', cat: '어른', text: '어른 세면도구', note: '', done: false },
      { id: 'pk-demo-14', cat: '세면/약', text: '아이 칫솔 · 치약', note: '', done: true },
      { id: 'pk-demo-15', cat: '세면/약', text: '해열제 · 체온계', note: '필수', done: true },
      { id: 'pk-demo-16', cat: '세면/약', text: '밴드 · 소독약', note: '', done: false },
      { id: 'pk-demo-17', cat: '세면/약', text: '손난로', note: '', done: false }
    ];

    const shopping = [
      { id: 'sh-demo-1', store: '돈키호테', nameOrig: 'ピカチュウ キーホルダー', nameKo: '피카츄 키링', price: 1320, cur: 'JPY', bought: true, vote: 'like', captureId: null, captureSrc: 'assets/captures/cap-pikachu.svg', memo: '3층 캐릭터 코너' },
      { id: 'sh-demo-2', store: '돈키호테', nameOrig: 'サロンパス ハイ 24枚', nameKo: '파스 (살롱패스)', price: 698, cur: 'JPY', bought: false, vote: null, captureId: null, captureSrc: 'assets/captures/cap-pass.svg', memo: '' },
      { id: 'sh-demo-3', store: '돈키호테', nameOrig: 'キットカット 濃抹茶', nameKo: '녹차 키트캣', price: 540, cur: 'JPY', bought: false, vote: 'dislike', captureId: null, captureSrc: 'assets/captures/cap-kitkat.svg', memo: '너무 달아요' },
      { id: 'sh-demo-4', store: '포켓몬센터', nameOrig: 'ピカチュウ ぬいぐるみ', nameKo: '피카츄 인형', price: 3300, cur: 'JPY', bought: false, vote: null, captureId: null, captureSrc: null, memo: '' },
      { id: 'sh-demo-5', store: '포켓몬센터', nameOrig: 'イーブイ キーホルダー', nameKo: '이브이 키링', price: 1100, cur: 'JPY', bought: false, vote: null, captureId: null, captureSrc: null, memo: '' },
      { id: 'sh-demo-6', store: '디즈니스토어', nameOrig: 'ミッキー カチューシャ', nameKo: '미키 귀 머리띠', price: 2600, cur: 'JPY', bought: false, vote: 'like', captureId: null, captureSrc: null, memo: '' }
    ];

    const trip = {
      id: 'demo-trip',
      title: '2027.1 도쿄 가족여행',
      kind: 'abroad', start: '2027-01-05', end: '2027-01-12', people: '어른 2 · 아이 1',
      days: days, dayLabels: dayLabels,
      diaries: {
        '2027-01-05': '드디어 도쿄에 왔어요!\n비행기를 타서 너무 신났어요.\n호텔에서 창밖을 보니 바다가 보여요!',
        '2027-01-06': '오늘은 디즈니랜드에 갔어요!\n미키를 만나서 너무 신났어요!\n퍼레이드에 불꽃놀이도 최고!\n내일은 또 뭐 하지?'
      },
      diaryPhotos: {
        '2027-01-05': [{ id: 'dp-demo-1', demo: true, src: 'assets/demo-diary_day1.jpg', w: 579, h: 720, kb: 45, createdAt: Date.UTC(2027, 0, 5, 21, 0), name: 'diary_day1.jpg' }],
        '2027-01-06': [{ id: 'dp-demo-2', demo: true, src: 'assets/demo-diary_day2.jpg', w: 579, h: 720, kb: 49, createdAt: Date.UTC(2027, 0, 6, 21, 0), name: 'diary_day2.jpg' }]
      },
      itinerary: itinerary, photos: photos,
      /* v1.3.0 — 기간별 숙소 (기간이 겹치지 않게 두 곳) */
      stays: [
        { id: 'st-demo-1', name: '호텔 체크인 (Kaigan)', checkIn: '2027-01-05', checkOut: '2027-01-09', place: '미나토구 카이간 3-3-18', memo: '조식 포함 · 바다 보이는 방', mapUrl: '' },
        { id: 'st-demo-2', name: '아사쿠사 료칸', checkIn: '2027-01-09', checkOut: '2027-01-12', place: '아사쿠사 센소지 근처', memo: '온천 · 조식 포함', mapUrl: '' }
      ],
      expenses: expenses, expenseCats: ['식비', '교통', '숙소', '입장료', '쇼핑'], rates: [],
      /* v1.5.0 — ✈️ 항공·교통 핵심 정보 (경로 탭 요약 바 · 관리 모달) */
      flights: [
        { id: 'fl-demo-1', label: '가는 편', code: 'KE703', depTime: '09:00', arrTime: '11:20', terminal: '인천 T2 → 나리타 T1', bookingRef: 'ABC123', memo: '좌석 3열 · 수하물 23kg' },
        { id: 'fl-demo-2', label: '오는 편', code: 'KE704', depTime: '13:00', arrTime: '15:30', terminal: '나리타 T1 → 인천 T2', bookingRef: 'ABC123', memo: '' }
      ],
      /* v1.6.0 — 🎫 티켓 · 바우처 보관함 예시 */
      tickets: [
        { id: 'tk-demo-1', kind: 'flight', title: '가는 편 KE703 항공권', bookingRef: 'ABC123', date: '2027-01-05', time: '09:00', captureId: null, captureSrc: 'assets/captures/ticket-demo-qr.svg', memo: '인천 T2 → 나리타 T1 · 좌석 3열' },
        { id: 'tk-demo-2', kind: 'pass', title: '스카이라이너 왕복권', bookingRef: 'SL-2716', date: '2027-01-05', time: '11:30', captureId: null, captureSrc: 'assets/captures/ticket-demo-qr.svg', memo: '나리타공항역 → 닛포리 · 2인' },
        { id: 'tk-demo-3', kind: 'ticket', title: '디즈니랜드 1일권 (어른 2)', bookingRef: 'DL2715-88', date: '2027-01-06', time: '09:00', captureId: null, captureSrc: 'assets/captures/ticket-demo-qr.svg', memo: '날짜 지정 입장권 · QR 입장' }
      ],
      /* v1.6.0 — 💴 환전 현금 지갑 예시: 초기 환전 60,000엔 + 중간 인출(수입) 20,000엔 */
      wallet: [
        { id: 'wl-demo-1', date: '2027-01-05', kind: 'exchange', cur: 'JPY', amount: 60000, memo: '출발 전 엔화 환전' },
        { id: 'wl-demo-2', date: '2027-01-08', kind: 'withdraw', cur: 'JPY', amount: 20000, memo: '편의점 ATM 인출' }
      ],
      currency: '',
      packing: packing, packingCats: ['아이 옷', '어른', '세면/약'],
      shopping: shopping, stores: ['돈키호테', '포켓몬센터', '디즈니스토어'],
      visits: { countries: [], regions: ['r:JPN:tokyo', 'r:JPN:osaka', 'kr:11', 'kr:21', 'kr:39'] },
      customRegions: [],
      createdAt: Date.UTC(2027, 0, 1), updatedAt: Date.UTC(2027, 0, 1)
    };
    return { v: 1, trips: [trip], currentTripId: 'demo-trip', updatedAt: Date.UTC(2027, 0, 1) };
  }

  function state() {
    const s = build();
    s.updatedAt = Date.now();
    return s;
  }

  FT.Demo = { build: build, state: state };
})(window.FT = window.FT || {});
