/* ============================================================
   ui-adult.js — 어른 모드 4탭(경로 · 경비 · 짐 · 쇼핑) + 사진 모달
   ============================================================ */
(function (FT) {
  'use strict';
  const S = FT.Store;
  const esc = S.esc;
  const A = FT.Actions = FT.Actions || {};
  const bindMoveDateOnce = { done: false };
  function ui() { return FT.App.ui; }
  function trip() { return S.currentTrip(); }

  /* ---------------------------------------------------------- helpers */
  function photoSrc(p) {
    if (!p) return '';
    if (p.demo && p.src) return p.src;
    return FT.Photos.peekThumb(p.id) || '';
  }
  function capSrc(s) {
    if (!s) return '';
    if (s.captureSrc) return s.captureSrc;
    if (s.captureId) return FT.Photos.peekCapture(s.captureId) || '';
    return '';
  }
  /* v1.6.0 — 종이 일기·그림 사진 (예시 여행은 저장소의 예시 이미지, 실제 기록은 IndexedDB 썸네일) */
  function diaryPhotoSrc(p) {
    if (!p) return '';
    if (p.demo && p.src) return p.src;
    return FT.Photos.peekThumb(p.id) || '';
  }
  function dateOptions(t, selected) {
    return '<option value="' + S.UNDECIDED + '"' + (selected === S.UNDECIDED ? ' selected' : '') + '>📌 미정 (가고 싶은 곳)</option>' +
      t.days.map((d) => '<option value="' + d + '"' + (d === selected ? ' selected' : '') + '>' + S.dateWithWeek(d) + '</option>').join('');
  }
  /* v1.3.0-r1 — 📌 미정 화면에서도 경비·영수증·붙여넣기 같은 날짜 기본값은 실제 날짜여야 한다 */
  function safeDay(t) {
    const d = ui().day;
    if (d && d !== S.UNDECIDED && t && t.days.includes(d)) return d;
    const today = S.todayIso();
    return (t && t.days.includes(today)) ? today : ((t && t.days[0]) || today);
  }
  function currencyOptions(selected) {
    return S.CURRENCIES.map((c) => '<option value="' + c.code + '"' + (c.code === selected ? ' selected' : '') + '>' + c.sym + ' ' + c.name + ' (' + c.code + ')' + '</option>').join('');
  }
  /* v1.8.0-r3 — 숫자만 적은 3~4자리 시간(HHMM): 2005 → 20:05 · 905 → 09:05 (시 00~23 · 분 00~59 범위 밖이면 null) */
  function timeFromDigits(s) {
    const str = String(s || '').trim();
    let m = /^(\d{2}):?(\d{2})$/.exec(str);
    if (m) {
      const h = +m[1], mi = +m[2];
      return (h <= 23 && mi <= 59) ? m[1] + ':' + m[2] : null;
    }
    m = /^(\d):?(\d{2})$/.exec(str);
    if (m) {
      const mi = +m[2];
      return (mi <= 59) ? '0' + m[1] + ':' + m[2] : null;
    }
    return null;
  }
  function normalizeTime(v) {
    const s = String(v || '').trim();
    if (!s) return '';
    const m = /^(\d{1,2})\s*[:.]\s*(\d{1,2})$/.exec(s);
    if (m) {
      const h = +m[1], mi = +m[2];
      if (h <= 23 && mi <= 59) return String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0');
      return null;
    }
    /* v1.8.0-r3 — 2005 · 905 처럼 숫자만 적어도 시간으로 (범위 밖이면 null) */
    if (/^\d{3,4}$/.test(s)) return timeFromDigits(s);
    const tm = FT.Parser.takeTime(s);
    if (tm && !tm.rest.trim()) return tm.time;
    return null;
  }
  function defaultCur(t) {
    if (t.kind === 'domestic') return 'KRW';
    /* v1.5.0 — 나라별 자동 통화: 여행 지역(도시·나라)으로 기본 통화를 정한다 (수동 지정 trip.currency 우선) */
    const auto = FT.Rates ? FT.Rates.currencyForTrip(t) : '';
    return ui().lastCur || auto || 'JPY';
  }
  /* v1.5.0 — 외화 금액 옆 보조 표기(약 ○○원). 원래 금액·통화는 절대 바꾸지 않는다 */
  function expenseCur(t, e) { return (e && e.cur) || (t.kind === 'domestic' ? 'KRW' : 'JPY'); }
  function expKrwOf(t, e) {
    if (!FT.Rates || !e) return null;
    const cur = expenseCur(t, e);
    const amt = Number(e.amount) || 0;
    if (cur === 'KRW' || !(amt > 0)) return null;
    const r = FT.Rates.convert(t, amt, cur, { rateMemo: e.rateMemo || '', date: e.date });
    return r.krw > 0 ? r : null;
  }
  function listKrw(t, list) {
    if (!FT.Rates) return 0;
    let sum = 0;
    (list || []).forEach((e) => {
      const cur = expenseCur(t, e);
      const amt = Number(e.amount) || 0;
      if (!(amt > 0)) return;
      if (cur === 'KRW') { sum += amt; return; }
      const r = FT.Rates.convert(t, amt, cur, { rateMemo: e.rateMemo || '', date: e.date });
      sum += r.krw || 0;
    });
    return Math.round(sum);
  }
  function expIconOf(cat, t) {
    const map = { '식비': '🍙', '교통': '🚃', '숙소': '🏨', '입장료': '🎟️', '쇼핑': '🛍️', '기타': '🧾' };
    if (map[cat]) return map[cat];
    const i = Math.max(0, t.expenseCats.indexOf(cat));
    return ['🍙', '🚃', '🏨', '🎟️'][i % 4];
  }

  /* ========================================================== v1.5.0 ✈️ 항공·교통 요약 바 (경로 탭 · STAY 바 아래) */
  function flightBarHTML(t) {
    const list = Array.isArray(t.flights) ? t.flights : [];
    if (!list.length) {
      /* v1.5.0-r1 — 숙소 추가 바와 같은 가로 꽉 찬 카드 바(좌우 끝선·높이 44px·여백 동일) */
      return '<div class="flight-area"><button class="flight-none flight-add" type="button" data-act="manage-flights">' +
        '<span class="fn-ico" aria-hidden="true">✈️</span><b>항공·교통 추가</b><small>항공편 · 기차를 관리해요' + ICO('i-chev-r') + '</small></button></div>';
    }
    const rows = list.map((f) => {
      const times = [f.depTime, f.arrTime].filter(Boolean).join(' → ');
      /* v1.8.0-r3 — 📲 모바일 체크인 링크가 있으면 요약 바에서도 탭 한 번으로 열기 */
      const cu = f.checkinUrl ? S.safeCheckinUrl(f.checkinUrl) : '';
      return '<div class="fb-item">' +
        '<button class="fb-row" type="button" data-act="manage-flights" aria-label="' + esc((f.label || '항공·교통') + ' ' + (f.code || '') + ' 관리') + '">' +
        '<b class="fb-label">' + esc(f.label || '항공·교통') + '</b>' +
        (f.code ? '<span class="fb-code">' + esc(f.code) + '</span>' : '') +
        (times ? '<span class="fb-time">' + esc(times) + '</span>' : '') +
        (f.terminal ? '<span class="fb-term">' + esc(f.terminal) + '</span>' : '') +
        '</button>' +
        (cu ? '<a class="fb-checkin" href="' + esc(cu) + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc((f.label || '항공·교통') + (f.code ? ' ' + f.code : '') + ' 모바일 체크인 열기') + '">📲 체크인</a>' : '') +
        '</div>';
    }).join('');
    return '<section class="flightbar" aria-label="항공·교통">' +
      '<div class="fb-top">' +
        '<span class="fb-ico" aria-hidden="true">✈️</span>' +
        '<div class="fb-list">' + rows + '</div>' +
        '<button class="fb-manage" type="button" data-act="manage-flights">관리' + ICO('i-chev-r') + '</button>' +
      '</div></section>';
  }

  /* v1.4.0 — 날짜 칸을 시안처럼: DAY 01 — TUESDAY, JAN 5 */
  const WEEK_EN = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
  const MON_EN = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  function enDateOf(iso) {
    const d = S.parseIso(iso);
    return d ? WEEK_EN[d.getUTCDay()] + ', ' + MON_EN[d.getUTCMonth()] + ' ' + d.getUTCDate() : '';
  }
  const ICO = function (id) { return FT.UI.icon(id); };

  /* ========================================================== v1.3.0 기간별 숙소 (v1.4.0 스테이 바) */
  /* v1.12.0-r1 — 🚕 택시 보기 · 📋 입국서류 두 버튼 (숙소 카드 · 태블릿 숙소 정보 줄에서 함께 쓴다) */
  function stayQuickHTML(s, cls) {
    return '<div class="stay-quick' + (cls ? ' ' + cls : '') + '" role="group" aria-label="' + esc(s.name) + ' 주소 바로 쓰기">' +
      '<button class="stay-q taxi" type="button" data-act="stay-taxi" data-id="' + esc(s.id) + '">🚕 택시 보기</button>' +
      '<button class="stay-q entry" type="button" data-act="stay-entry" data-id="' + esc(s.id) + '">📋 입국서류</button>' +
    '</div>';
  }
  function stayCardHTML(t, s) {
    const placeLine = [s.place, s.memo].filter(Boolean).join(' · ');
    const nights = Math.max(0, S.daysBetween(s.checkIn, s.checkOut));
    const tail = nights === 0 ? '당일' : nights + '박';
    const dateTxt = S.shortDate(s.checkIn) + '(' + S.weekdayOf(s.checkIn) + ') — ' + S.shortDate(s.checkOut) + '(' + S.weekdayOf(s.checkOut) + ') · ' + tail;
    const link = S.stayMapLink(s);
    /* v1.8.0-r1 — 📄 예약서 첨부 개수 배지(누르면 바로 열람) */
    const attN = Array.isArray(s.attachments) ? s.attachments.length : 0;
    return '<section class="staybar stay-card" aria-label="숙소">' +
      '<div class="stay-top">' +
        '<span class="stay-ico">' + ICO('i-bed') + '</span>' +
        '<div class="stay-main"><div class="stay-name"><span class="stay-kicker">STAY</span><b>' + esc(s.name) + '</b></div>' +
          (placeLine ? '<div class="stay-place">' + esc(placeLine) + '</div>' : '') + '</div>' +
        '<a class="gm stay-map" href="' + esc(link) + '" target="_blank" rel="noopener">' + ICO('i-pin') + '구글맵</a>' +
      '</div>' +
      /* v1.12.0-r3 — 🚕 택시 보기 · 🛂 입국신고서: 여행지 호텔 주소를 기사님께 보여 주거나 입국신고서로 복사 */
      stayQuickHTML(s) +
      '<div class="stay-foot"><span class="stay-dates">' + ICO('i-cal') + esc(dateTxt) + '</span>' +
        (attN ? '<button class="stay-att" type="button" data-act="stay-att" data-id="' + esc(s.id) + '" aria-label="' + esc(s.name) + ' 예약서 ' + attN + '개 보기">📄 예약서 ' + attN + '</button>' : '') +
        '<button class="stay-manage" type="button" data-act="manage-stays">기간별 숙소 관리' + ICO('i-chev-r') + '</button></div>' +
      '</section>';
  }
  function stayAreaHTML(t, day) {
    const here = S.staysForDay(t, day);
    if (here.length) return '<div class="stay-area">' + here.map((s) => stayCardHTML(t, s)).join('') + '</div>';
    const all = S.staysAll(t);
    if (all.length) {
      return '<div class="stay-area"><button class="stay-none" type="button" data-act="manage-stays">' +
        '<span class="sn-ico">' + ICO('i-bed') + '</span><b>이 날은 숙소 없음</b><small>기간별 숙소 관리' + ICO('i-chev-r') + '</small></button></div>';
    }
    return '<div class="stay-area"><button class="stay-none add" type="button" data-act="manage-stays">' +
      '<span class="sn-ico">' + ICO('i-bed') + '</span><b>숙소 추가</b><small>기간별로 묶어 관리해요' + ICO('i-chev-r') + '</small></button></div>';
  }
  /* v1.12.0-r1 — 경로 화면: 그 날 묵는 숙소가 있을 때만 숙소 카드를 보여 준다 (없는 날은 아무것도 바뀌지 않음 · 태블릿 가로 ≥1000은 왼쪽 숙소 정보 카드가 대신함) */
  function dayStayCardsHTML(t, day) {
    const here = S.staysForDay(t, day);
    if (!here.length) return '';
    return '<div class="stay-area day-stays">' + here.map((s) => stayCardHTML(t, s)).join('') + '</div>';
  }

  /* ========================================================== ① 경로 (v1.8.0 단순·간편) */
  /* v1.6.0 — 🗺️ 일정 카드 안: 이전 일정 → 이 일정 이동 메모·예상 시간 + 원터치 길찾기 */
  function moveLineHTML(prev, it) {
    if (!prev) return '';
    const link = S.directionsLink(prev, it);
    const bits = [];
    if (it.moveMemo) bits.push(esc(it.moveMemo));
    if (it.moveMin != null) bits.push('예상 ' + it.moveMin + '분');
    return '<div class="v18-move">' +
      '<button class="v18-mv-edit" type="button" data-act="edit-move" data-id="' + it.id + '" aria-label="' + esc(prev.place + ' → ' + it.place + ' 이동 메모 고치기') + '">' +
        '<i>↓</i> ' + esc(prev.place) + ' → ' + (bits.length ? '<span>' + bits.join(' · ') + '</span>' : '<span class="empty">이동 메모 · 시간 추가</span>') +
      '</button>' +
      '<a class="v18-mv-go" href="' + esc(link) + '" target="_blank" rel="noopener" aria-label="' + esc(prev.place + '에서 ' + it.place + '까지 구글 지도 길찾기') + '">🧭 길찾기</a>' +
    '</div>';
  }

  function tlItemCard(t, it, prev) {
    const photos = (it.photoIds || []).map((id) => t.photos[id]).filter(Boolean);
    const thumbs = photos.slice(0, 3).map((p) => {
      const src = photoSrc(p);
      return '<button class="v18-thumb" type="button" data-act="open-photo" data-item="' + it.id + '" data-photo="' + p.id + '" aria-label="사진 크게 보기">' +
        (src ? '<img src="' + esc(src) + '" alt="">' : '') + '</button>';
    }).join('');
    const more = photos.length > 3
      ? '<button class="v18-more" type="button" data-act="open-photo" data-item="' + it.id + '" data-photo="' + photos[3].id + '">+' + (photos.length - 3) + '</button>' : '';
    const link = S.mapLinkFor(it);
    return '<li class="v18-tl-item">' +
      '<div class="v18-tl-time' + (it.time ? '' : ' none') + '">' + (it.time ? esc(it.time) : '미정') + '</div>' +
      '<div class="v18-tl-rail"><i class="v18-tl-dot"></i></div>' +
      '<article class="v18-tl-card" data-act="edit-item" data-id="' + it.id + '">' +
        '<div class="v18-tl-top"><h3>' + esc(it.place) + '</h3>' +
          '<a class="v18-tl-pin" href="' + esc(link) + '" target="_blank" rel="noopener" aria-label="' + esc(it.place + ' 구글맵') + '" title="구글맵">' + ICO('i-pin') + '</a></div>' +
        (it.memo ? '<p class="v18-tl-memo">' + esc(it.memo) + '</p>' : '') +
        (photos.length
          ? '<div class="v18-tl-photos"><span class="v18-thumbs">' + thumbs + more + '</span><span class="v18-ph-count">사진 ' + photos.length + '장</span></div>'
          : '') +
        moveLineHTML(prev, it) +
      '</article></li>';
  }

  /* 📌 미정 카드: [장소명] [📅 날짜로 옮기기] [📍 구글맵] */
  function tlUndecidedCard(t, it) {
    const link = S.mapLinkFor(it);
    const opts = t.days.map((d) => '<option value="' + d + '">' + S.dateWithWeek(d) + '</option>').join('');
    return '<li class="v18-tl-item">' +
      '<div class="v18-tl-time none">미정</div>' +
      '<div class="v18-tl-rail"><i class="v18-tl-dot"></i></div>' +
      '<article class="v18-tl-card undecided-card" data-act="edit-item" data-id="' + it.id + '">' +
        '<div class="v18-tl-top"><h3>' + esc(it.place) + '</h3>' +
          '<label class="v18-date-sel" data-native="1" aria-label="날짜로 옮기기" title="날짜로 옮기기">' +
            '<span aria-hidden="true">📅</span>' +
            '<select class="move-date-sel" data-item="' + esc(it.id) + '" aria-label="' + esc(it.place + ' 날짜로 옮기기') + '">' +
              '<option value="" selected disabled>날짜</option>' + opts +
            '</select></label>' +
          '<a class="v18-tl-pin" href="' + esc(link) + '" target="_blank" rel="noopener" aria-label="구글맵" title="구글맵">' + ICO('i-pin') + '</a></div>' +
        (it.memo ? '<p class="v18-tl-memo">' + esc(it.memo) + '</p>' : '') +
      '</article></li>';
  }

  function routeDayBlock(t, d, opts) {
    const undecided = d === S.UNDECIDED;
    const items = S.dayItems(t, d);
    const idx = t.days.indexOf(d);
    const label = undecided ? '' : ((t.dayLabels && t.dayLabels[d]) || '');
    const title = undecided ? '📌 미정' : 'DAY ' + (idx + 1) + ' · ' + S.dateWithWeek(d) + (label ? ' ' + label : '');
    const head = '<div class="v18-day-line"><b>' + esc(title) + '</b>' +
      '<span class="v18-day-right">일정 ' + items.length + '곳' +
        (opts && opts.menu === false ? '' : '<button class="v18-day-more" type="button" data-act="day-menu" data-day="' + d + '" aria-label="이 날 더보기 — 이름 · 날 바꾸기 · 시간순 정렬 · 추천 · 지도">⋯</button>') +
      '</span></div>';
    let list;
    if (items.length) {
      list = '<ol class="v18-timeline" aria-label="' + esc(undecided ? '📌 미정' : S.dateWithWeek(d)) + ' 일정">' +
        items.map((it, i) => undecided ? tlUndecidedCard(t, it) : tlItemCard(t, it, i ? items[i - 1] : null)).join('') + '</ol>';
    } else {
      list = undecided
        ? '<div class="empty-day"><div class="ed-ico">📌</div><b>날짜를 아직 정하지 않은 곳이 없어요</b><span>가고 싶은 곳을 ＋ 추가 → 일정 추가에서<br>날짜를 📌 미정으로 골라 모아 두세요.</span></div>'
        : '<div class="empty-day"><div class="ed-ico">🗺️</div><b>이 날 일정이 아직 없어요</b><span>오른쪽 위 ＋ 추가로 하나씩 넣거나,<br>붙여넣기로 한 번에 넣어 보세요.</span></div>';
    }
    return head + list;
  }

  function routeDiaryCard(t, day) {
    const diaryText = (t.diaries && t.diaries[day]) || '';
    return '<section class="adult-diary" aria-label="오늘의 여행일지">' +
      '<svg class="diary-deco" viewBox="0 0 68 40" aria-hidden="true"><path d="M2 34 C 16 36 24 26 34 24 S 48 12 56 7" fill="none" stroke="rgba(29,77,84,.35)" stroke-width="1.4" stroke-dasharray="1 5" stroke-linecap="round"/><g transform="translate(52 2) rotate(-32) scale(.5)"><path d="M21 3.5L3.5 10.8l6 2.4 2.4 6L21 3.5z" fill="rgba(217,107,82,.75)"/></g></svg>' +
      '<div class="ad-head"><div class="ad-title">' + ICO('i-book') + '<b>여행일지</b><small>' + S.dateWithWeek(day) + ' · 자동 저장</small></div>' +
        '<div class="ad-tools">' +
          '<button class="ad-btn" type="button" data-act="diary-add-camera" data-day="' + day + '">' + ICO('i-cam') + '일지 찍기</button>' +
          '<button class="ad-btn" type="button" data-act="diary-add-gallery" data-day="' + day + '">' + ICO('i-img') + '사진 올리기</button>' +
        '</div></div>' +
      '<textarea class="ad-input diary-text" id="adultDiaryInput" data-day="' + day + '" placeholder="오늘은 어땠어요? 종이에 쓰고 그린 일기·그림은 사진으로 올려도 돼요!" spellcheck="false">' + esc(diaryText) + '</textarea>' +
      diaryPhotoStripHTML(t, day, 'adult') +
      '<div class="ad-foot"><span class="saved" id="adultDiarySaved">✓ 저장했어요</span><span class="ad-hint">종이에 쓴 일기·그림은 사진으로 남겨요</span></div>' +
      '</section>';
  }

  function undecidedCount(t) { return S.dayItems(t, S.UNDECIDED).length; }

  function tabRoute(t) {
    const u = ui();
    const allView = !!u.routeAll;
    const day = u.day;
    const undecided = !allView && day === S.UNDECIDED;
    const undCount = undecidedCount(t);

    /* 날짜 칩 한 줄: 전체 · 📌 미정 · 날짜들 + 통합 [+ 추가] 버튼 하나 */
    const chips = '<button class="v18-dchip' + (allView ? ' on' : '') + '" type="button" data-act="pick-route-all" aria-pressed="' + allView + '">전체</button>' +
      '<button class="v18-dchip pinchip' + (undecided ? ' on' : '') + '" type="button" data-act="pick-day" data-date="' + S.UNDECIDED + '" id="undecidedChip" aria-label="미정 · 날짜 미정 가고 싶은 곳">📌 미정' + (undCount ? ' <em>' + undCount + '</em>' : '') + '</button>' +
      t.days.map((d) => '<button class="v18-dchip' + (!allView && d === day ? ' on' : '') + '" type="button" data-act="pick-day" data-date="' + d + '">' + S.shortDate(d) + '(' + S.weekdayOf(d) + ')</button>').join('');
    const chipsRow = '<div class="v18-chips-row">' +
      '<div class="v18-chips-scroll" role="tablist" aria-label="날짜">' + chips + '</div>' +
      '<button class="v18-add-btn" type="button" data-act="route-add-chooser" aria-label="일정 · 숙소 · 항공 · 붙여넣기 추가">' + ICO('i-plus') + '추가</button>' +
    '</div>';

    /* 컴팩트 실제 지도 (Leaflet · travel-map.js mountCompact) */
    const mapCard = '<div class="v18-map-card">' +
      '<div class="v18-map" id="ftCompactMap" role="img" aria-label="' + esc(allView ? '전체' : (undecided ? '미정' : S.dateWithWeek(day))) + ' 경로 지도"></div>' +
      '<span class="v18-map-credit" aria-hidden="true">© OpenStreetMap</span>' +
      '<button class="v18-map-open" type="button" data-act="open-map" aria-label="일정 지도 크게 보기">🗺 전체 지도</button>' +
    '</div>';

    let body;
    if (allView) {
      const blocks = [];
      t.days.forEach((d) => { if (S.dayItems(t, d).length) blocks.push(routeDayBlock(t, d, { menu: true })); });
      if (undCount) blocks.push(routeDayBlock(t, S.UNDECIDED, { menu: false }));
      body = blocks.length ? '<div class="v18-route-all">' + blocks.join('') + '</div>'
        : '<div class="empty-day"><div class="ed-ico">🗺️</div><b>아직 일정이 없어요</b><span>＋ 추가 → 일정 추가로 첫 장소를 넣어 보세요.</span></div>';
    } else {
      body = dayStayCardsHTML(t, day) + routeDayBlock(t, day, { menu: true }) + (undecided ? '' : routeDiaryCard(t, day));
    }
    /* v1.9.0 — 태블릿 가로(≥1000px) 2열: 왼쪽 컬럼 = 컴팩트 지도 + 항공·숙소 정보 (폰·세로에서는 그대로 1열) */
    const left = '<div class="v18-route-left">' + mapCard + routeSideInfoHTML(t) + '</div>';
    return chipsRow + left + '<div class="v18-route-body">' + body + '</div>';
  }

  /* v1.9.0 — 태블릿 가로 왼쪽 컬럼용 ✈️ 항공 · 🏨 숙소 정보 카드 (CSS 로 ≥1000px 에서만 보임) */
  function routeSideInfoHTML(t) {
    if (!t) return '';
    const stays = S.staysAll(t);
    const flights = Array.isArray(t.flights) ? t.flights : [];
    const stayHtml = stays.length
      ? stays.map((s) => '<div class="v18-si-stay">' +
          '<div class="v18-si-row">' +
            '<span class="v18-si-ico" aria-hidden="true">🏨</span>' +
            '<span class="v18-si-tx"><b>' + esc(s.name) + '</b><small>' + esc([S.shortDate(s.checkIn) + '–' + S.shortDate(s.checkOut), s.addressJa || s.place].filter(Boolean).join(' · ')) + '</small></span>' +
          '</div>' +
          stayQuickHTML(s, 'si-quick') +
        '</div>').join('')
      : '<div class="v18-si-empty">아직 숙소가 없어요</div>';
    const flHtml = flights.length
      ? flights.map((f) => '<div class="v18-si-row">' +
          '<span class="v18-si-ico" aria-hidden="true">✈️</span>' +
          '<span class="v18-si-tx"><b>' + esc([f.label, f.code].filter(Boolean).join(' ')) + '</b><small>' + esc([f.depTime && f.arrTime ? f.depTime + ' → ' + f.arrTime : (f.depTime || f.arrTime || ''), f.terminal, f.bookingRef ? '예약 ' + f.bookingRef : '', f.memo].filter(Boolean).join(' · ')) + '</small></span>' +
        '</div>').join('')
      : '<div class="v18-si-empty">아직 항공·교통이 없어요</div>';
    return '<section class="v18-side-info" aria-label="항공 · 숙소 정보">' +
      '<div class="v18-si-card">' +
        '<div class="v18-si-head"><span class="v18-si-kick">🏨 숙소</span><button class="v18-si-more" type="button" data-act="manage-stays">관리 ›</button></div>' +
        stayHtml +
      '</div>' +
      '<div class="v18-si-card">' +
        '<div class="v18-si-head"><span class="v18-si-kick">✈️ 항공 · 교통</span><button class="v18-si-more" type="button" data-act="manage-flights">관리 ›</button></div>' +
        flHtml +
        '<button class="v18-si-ai" type="button" data-act="ai-travel-pass">📸 이미지로 자동 등록</button>' +
      '</div>' +
    '</section>';
  }

  /* ========================================================== v1.2.0 종이 여행일지 사진 */
  function diaryPhotoStripHTML(t, day, variant) {
    const list = S.diaryPhotosOf(t, day);
    const thumbs = list.map((p) => {
      const src = diaryPhotoSrc(p);
      return '<span class="dp-item">' +
        '<button class="dp-open" type="button" data-act="diary-open-photo" data-day="' + day + '" data-photo="' + esc(p.id) + '" aria-label="종이 일지 사진 크게 보기">' +
          (src ? '<img src="' + esc(src) + '" alt="종이 여행일지 사진">' : '') + '</button>' +
        '<button class="dp-x" type="button" data-act="diary-del-photo" data-day="' + day + '" data-photo="' + esc(p.id) + '" aria-label="이 종이 일지 사진 지우기">✕</button>' +
        '</span>';
    }).join('');
    if (variant === 'kid') {
      return '<div class="diary-photos' + (list.length ? ' has' : '') + '">' + thumbs +
        '<button class="dp-add ic" type="button" data-act="diary-add-camera" data-day="' + day + '" aria-label="종이 일지 사진 찍기">📷</button>' +
        '<button class="dp-add ic" type="button" data-act="diary-add-gallery" data-day="' + day + '" aria-label="종이 일지 사진 올리기">🖼</button>' +
        (list.length ? '<span class="dp-count">' + list.length + '장</span>' : '<span class="dp-empty">종이 일지·그림 사진</span>') +
        '</div>';
    }
    return '<div class="dp-strip' + (list.length ? ' has' : '') + '">' + thumbs +
      (list.length ? '<span class="dp-count">종이 일지·그림 ' + list.length + '장</span>' : '<span class="dp-empty">📷 종이에 쓰고 그린 일기·그림을 사진으로 올려 보세요</span>') +
      '</div>';
  }

  function saveDiaryFromDom(day) {
    const t = trip(); if (!t) return;
    const ta = document.getElementById('adultDiaryInput') || document.getElementById('diaryInput');
    if (!ta) return;
    const d = ta.getAttribute('data-day') || day || ui().day;
    if (!d) return;
    t.diaries = t.diaries || {};
    if (ta.value !== (t.diaries[d] || '')) { t.diaries[d] = ta.value; S.saveQuiet(); }
  }

  async function diaryAdd(day, camera, multiple) {
    const t = trip(); if (!t) return;
    saveDiaryFromDom(day);
    const opts = { accept: 'image/*', multiple: !!multiple };
    if (camera) opts.capture = 'environment';
    const files = await FT.UI.pickFiles(opts);
    if (!files.length) return;
    FT.UI.toast('종이 일지를 가볍게 줄여 저장하는 중… (' + files.length + '장)');
    const res = await FT.Photos.addDiaryPhotos(t, day, files);
    if (res.added > 0) {
      let msg = '종이 일지 사진 ' + res.added + '장을 저장했어요';
      if (FT.Sync.isConfigured() && res.uploaded) msg += ' · 원본 ' + res.uploaded + '장은 내 드라이브에';
      FT.UI.toast(msg, { ms: 3200 });
    } else {
      FT.UI.toast('사진을 저장하지 못했어요' + (res.errors[0] ? ' — ' + res.errors[0] : ''), { ms: 3600 });
    }
    return res;
  }

  function openDiaryPhotoModal(day, photoId) {
    const t = trip(); if (!t) return;
    const list = S.diaryPhotosOf(t, day);
    const p = list.find((x) => x.id === photoId);
    if (!p) { FT.UI.toast('사진을 찾지 못했어요'); return; }
    const src = diaryPhotoSrc(p);
    const sh = FT.UI.openSheet({
      kicker: '📔 종이 여행일지 · ' + S.dateWithWeek(day),
      title: '종이에 쓰고 그린 일기',
      body: '<div class="dp-view"><img src="' + esc(src) + '" alt="종이 여행일지 사진"></div>' +
        '<div class="dp-viewinfo">📁 이 기기에 압축 저장 · ' + esc(String(p.kb || 0)) + 'KB' + (p.driveFileId ? ' · 원본은 내 드라이브에' : '') + '</div>' +
        '<div class="sheet-foot">' +
          '<button class="btn danger sm" type="button" id="dpDel">이 사진 지우기</button>' +
          '<button class="btn ghost sm" type="button" id="dpClose">닫기</button>' +
        '</div>'
    });
    sh.body.querySelector('#dpClose').addEventListener('click', () => sh.close());
    sh.body.querySelector('#dpDel').addEventListener('click', async () => {
      sh.close();
      await deleteDiaryPhotoWithConfirm(day, photoId);
    });
  }

  async function deleteDiaryPhotoWithConfirm(day, photoId) {
    const t = trip(); if (!t) return;
    const ok = await FT.UI.confirm({
      title: '종이 일지 사진을 지울까요?',
      message: '이 기기에 저장된 사진이 지워지고, 내 드라이브에 원본이 있으면 함께 지워져요.',
      okLabel: '지우기', danger: true
    });
    if (!ok) return;
    await FT.Photos.deleteDiaryPhoto(t, day, photoId);
    FT.UI.toast('종이 일지 사진을 지웠어요');
  }

  /* ========================================================== ② 경비 (v1.8.0 단순·간편 + 여행 예산) */
  function budgetOfTrip(t) { return Math.max(0, Math.round(Number(t && t.budget) || 0)); }

  function expMetaLine(t, e, withDate) {
    const pk = S.payKey(e.pay);
    const isKid = S.expBudgetOf(e) === 'kid';
    const bits = [];
    if (withDate) bits.push(S.dateWithWeek(e.date));
    bits.push(esc(e.cat));
    if (isKid) bits.push('아이 용돈');
    bits.push(esc(S.payLabel(pk)));
    if (Number(e.qty) > 1 && e.unitPrice != null) bits.push('단가 ' + esc(S.money(e.cur, e.unitPrice)) + ' × ' + Number(e.qty) + '개');
    if (e.memo) bits.push(esc(e.memo));
    return bits.join(' · ');
  }

  function expRowV18(t, e, withDate) {
    const idx = Math.max(0, t.expenseCats.indexOf(e.cat));
    const isKid = S.expBudgetOf(e) === 'kid';
    const krw = expKrwOf(t, e);
    return '<button class="v18-erow" type="button" data-act="edit-expense" data-id="' + e.id + '">' +
      '<span class="v18-erow-ico c' + ((idx % 4) + 1) + (isKid ? ' kid' : '') + '" aria-hidden="true">' + expIconOf(e.cat, t) + '</span>' +
      '<span class="v18-erow-mid"><span class="v18-erow-name">' + esc(e.name) + '</span><span class="v18-erow-meta">' + expMetaLine(t, e, withDate) + '</span></span>' +
      '<span class="v18-erow-amt"><b>' + esc(S.money(e.cur, e.amount)) + '</b>' + (krw ? '<span>' + esc(FT.Rates.krwText(krw.krw)) + '</span>' : '') + '</span>' +
    '</button>';
  }

  function tabExpense(t) {
    const u = ui();
    const view = u.expView === 'cat' ? 'cat' : 'date';
    const all = t.expenses || [];
    const totalKrw = listKrw(t, all);
    const totals = S.totalsByCur(t, all);
    const hasForeign = totals.some((x) => x.cur !== 'KRW');
    let subTxt;
    if (!totals.length) subTxt = '아직 적은 경비가 없어요';
    else subTxt = totals.map((x) => esc(S.money(x.cur, x.total))).join(' + ') + (hasForeign ? ' 환산 포함' : '');
    const budget = budgetOfTrip(t);
    const famKrw = listKrw(t, S.expensesByBudget(t, 'family'));
    const kidKrw = listKrw(t, S.expensesByBudget(t, 'kid'));
    let budgetHTML, barHTML = '', pctTxt = '';
    if (budget > 0) {
      const remain = budget - totalKrw;
      const pct = Math.round(totalKrw / budget * 100);
      const w = Math.min(100, Math.max(0, pct));
      budgetHTML = '<button class="v18-sum-r" type="button" data-act="edit-budget" aria-label="예산 고치기">' +
        '<div class="v18-sum-label">남은 예산</div>' +
        '<div class="v18-sum-left' + (remain < 0 ? ' neg' : '') + '">' + esc((remain < 0 ? '-' : '') + '₩' + S.fmtNum(Math.abs(remain))) + '</div>' +
        '<div class="v18-sum-budget">예산 ' + esc('₩' + S.fmtNum(budget)) + '</div></button>';
      barHTML = '<div class="v18-sum-bar' + (pct > 100 ? ' over' : '') + '"><i style="width:' + w + '%"></i></div>';
      pctTxt = pct + '% 사용';
    } else {
      budgetHTML = '<button class="v18-sum-r unset" type="button" data-act="edit-budget" aria-label="예산 설정">' +
        '<div class="v18-sum-label">남은 예산</div>' +
        '<div class="v18-budget-set">예산 설정 ＋</div>' +
        '<div class="v18-sum-budget">탭해서 정해 보세요</div></button>';
    }
    const sumCard = '<section class="v18-sum-card" aria-label="경비 요약">' +
      '<div class="v18-sum-row">' +
        '<div class="v18-sum-l"><div class="v18-sum-label">총 지출</div>' +
          '<div class="v18-sum-total">' + esc('₩' + S.fmtNum(totalKrw)) + '</div>' +
          '<div class="v18-sum-sub">' + subTxt + '</div></div>' +
        budgetHTML +
      '</div>' + barHTML +
      '<div class="v18-sum-foot"><span>가족 경비 <b>' + esc('₩' + S.fmtNum(famKrw)) + '</b> · 아이 용돈 <b>' + esc('₩' + S.fmtNum(kidKrw)) + '</b></span>' +
        (pctTxt ? '<span>' + pctTxt + '</span>' : '<span></span>') + '</div>' +
    '</section>';

    const actions = '<button class="v18-primary" type="button" data-act="add-expense-chooser">' + ICO('i-plus') + '지출 기록</button>' +
      '<div class="v18-aux-row">' +
        '<button class="v18-aux-chip" type="button" data-act="open-calc">🧮 환율 계산기</button>' +
        '<button class="v18-aux-chip" type="button" data-act="open-wallet">👛 환전 지갑</button>' +
        '<button class="v18-aux-chip" type="button" data-act="open-summary">🧾 정산 요약</button>' +
      '</div>';

    const sheetOn = FT.Sheet && FT.Sheet.isConfigured && FT.Sheet.isConfigured() && !S.isDemo();
    const sheetLine = sheetOn ? '<div class="sheet-line v18-sheet-line"><i></i>📊 가계부 시트 「' + esc(FT.Sheet.tabNameOf(t)) + '」와 자동으로 맞추는 중</div>' : '';

    const viewSeg = '<div class="v18-seg-sm" role="tablist" aria-label="지출 내역 보기">' +
      '<button type="button" role="tab" aria-selected="' + (view === 'date') + '" class="' + (view === 'date' ? 'on' : '') + '" data-act="exp-view" data-v="date">날짜별</button>' +
      '<button type="button" role="tab" aria-selected="' + (view === 'cat') + '" class="' + (view === 'cat' ? 'on' : '') + '" data-act="exp-view" data-v="cat">분류별</button></div>';
    const listHead = '<div class="v18-list-head"><div class="v18-list-title"><b>지출 내역</b><span>' + all.length + '건</span></div>' + viewSeg + '</div>';

    let listBody;
    if (view === 'date') {
      const byDate = S.totalsByDate(t, all);
      if (!byDate.length) {
        listBody = '<div class="v18-empty-line">아직 적은 경비가 없어요.<br>위의 ＋ 지출 기록으로 첫 경비를 넣어 보세요.</div>';
      } else {
        listBody = '<div class="v18-exp-groups">' + byDate.map((g) => {
          const k = listKrw(t, g.list);
          return '<section class="v18-egroup" aria-label="' + esc(S.dateWithWeek(g.date)) + ' 경비">' +
            '<div class="v18-eg-head"><b>' + S.shortDate(g.date) + ' (' + S.weekdayOf(g.date) + ')<em>' + g.list.length + '건</em></b><span>' + esc('₩' + S.fmtNum(k)) + '</span></div>' +
            '<div class="v18-eg-card">' + g.list.map((e) => expRowV18(t, e, false)).join('') + '</div></section>';
        }).join('') + '</div>';
      }
    } else {
      const cat = u.expCat;
      const catsRow = '<div class="v18-cats" role="tablist" aria-label="경비 분류">' +
        t.expenseCats.map((c) => '<button class="v18-cat' + (c === cat ? ' on' : '') + '" type="button" data-act="pick-expcat" data-cat="' + esc(c) + '">' + esc(c) + '</button>').join('') +
        '<button class="v18-cat add" type="button" data-act="manage-cats" data-kind="expense" aria-label="분류 편집">＋</button></div>';
      const mine = all.filter((e) => e.cat === cat);
      const catKrw = listKrw(t, mine);
      const catTotals = S.totalsByCur(t, mine);
      const head = '<div class="v18-eg-head v18-cat-head"><b>' + esc(cat) + '<em>' + mine.length + '건</em></b><span>' + esc(mine.length ? '₩' + S.fmtNum(catKrw) + (catTotals.some((x) => x.cur !== 'KRW') ? ' · ' + S.totalsText(catTotals) : '') : '₩0') + '</span></div>';
      const rows = mine.length
        ? '<div class="v18-eg-card">' + mine.map((e) => expRowV18(t, e, true)).join('') + '</div>'
        : '<div class="v18-empty-line">' + esc(cat) + ' 내역이 아직 없어요.</div>';
      listBody = catsRow + '<section class="v18-egroup">' + head + rows + '</section>';
    }

    return '<div class="v18-expense"><div class="v18-exp-side">' + sumCard + actions + sheetLine + '</div><div class="v18-exp-list">' + listHead + listBody + '</div></div>';
  }

  /* ========================================================== ③ 짐목록 */
  function tabPacking(t) {
    const cat = ui().packCat;
    const cats = t.packingCats.map((c) => '<button class="cat' + (c === cat ? ' on' : '') + '" type="button" data-act="pick-packcat" data-cat="' + esc(c) + '">' + esc(c) + '</button>').join('');
    /* v1.9.0 — 태블릿(≥720px)에서는 분류를 카드 그리드로 펼쳐 보여 준다 (폰에서는 기존 칩 줄 그대로) */
    const wideCats = '<div class="pack-cats-wide" role="tablist" aria-label="짐 분류 (전체)">' +
      t.packingCats.map((c) => {
        const list = t.packing.filter((p) => p.cat === c);
        const dn = list.filter((p) => p.done).length;
        const pc = list.length ? Math.round(dn / list.length * 100) : 0;
        return '<button class="pack-cat-card' + (c === cat ? ' on' : '') + '" type="button" role="tab" aria-selected="' + (c === cat) + '" data-act="pick-packcat" data-cat="' + esc(c) + '">' +
          '<span class="pcc-top"><b>' + esc(c) + '</b><span>' + dn + ' / ' + list.length + '</span></span>' +
          '<span class="pcc-bar"><i style="width:' + pc + '%"></i></span>' +
          '<span class="pcc-sub">' + (list.length ? (dn === list.length ? '다 챙겼어요 ✓' : (list.length - dn) + '개 남았어요') : '항목 없음') + '</span>' +
        '</button>';
      }).join('') +
      '<button class="pack-cat-card add" type="button" data-act="manage-cats" data-kind="packing" aria-label="분류 편집"><span class="pcc-add">＋</span><span class="pcc-sub">분류 편집</span></button>' +
    '</div>';
    const mine = t.packing.filter((p) => p.cat === cat);
    const done = mine.filter((p) => p.done).length;
    const pct = mine.length ? Math.round(done / mine.length * 100) : 0;
    const sorted = mine.slice().sort((a, b) => (b.done ? 1 : 0) - (a.done ? 1 : 0));
    const rows = sorted.map((p) =>
      '<li class="prow' + (p.done ? ' done' : '') + '">' +
        '<button class="chk" type="button" data-act="toggle-pack" data-id="' + p.id + '" aria-label="' + (p.done ? '체크 풀기' : '챙김 체크') + '">✓</button>' +
        '<button class="ptxt" type="button" data-act="edit-pack" data-id="' + p.id + '">' + esc(p.text) + '</button>' +
        (p.note ? '<span class="pnote">' + esc(p.note) + '</span>' : '') +
        '<button class="pedit" type="button" data-act="edit-pack" data-id="' + p.id + '" aria-label="수정">✎</button>' +
      '</li>').join('');
    const listHTML = mine.length ? '<ul class="packlist">' + rows + '</ul>' : '<div class="empty-line">' + esc(cat) + ' 항목이 아직 없어요. 위의 ＋ 항목 추가로 넣어 보세요.</div>';
    return '<div class="cats pack-cats-chips" role="tablist" aria-label="짐 분류">' + cats + '<button class="cat add" type="button" data-act="manage-cats" data-kind="packing" aria-label="분류 편집">＋</button></div>' +
      wideCats +
      '<div class="quickbar">' +
        '<button class="qbtn main" type="button" data-act="add-pack">' + ICO('i-plus') + '항목 추가</button>' +
        '<button class="qbtn alt" type="button" data-act="load-prev-pack">' + ICO('i-suitcase') + '이전 여행</button>' +
      '</div>' +
      '<div class="pack-page">' +
        '<section class="pack-sum" aria-label="짐 준비 진행">' +
          '<div class="pack-top"><b>🎒 ' + esc(cat) + ' 챙기기</b><span><b>' + done + '</b> / ' + mine.length + ' 챙겼어요</span></div>' +
          '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
          '<p class="pack-sub">챙긴 건 초록색으로 체크돼요 · 안 챙긴 건 아래에 모여 있어요</p>' +
        '</section>' +
        listHTML +
      '</div>';
  }

  /* ========================================================== ④ 쇼핑리스트 (v1.8.0 단순 2줄 카드 · 추천템 도감 없음) */
  function tabShopping(t) {
    return shopListHTML(t);
  }
  function shopCardHTML(t, s, view) {
    const src = capSrc(s);
    const isDone = view === 'done';
    const ja = s.nameOrig || '';
    const sub = ja || [s.store, s.memo].filter(Boolean).join(' · ');
    const price = s.price != null ? S.money(s.cur, s.price) : '';
    /* v1.8.0-r6 — 외화(JPY 등) 가격이면 금액 바로 밑에 실시간 환율 기준 한화 보조 줄(.v18-scard-krw). 스토어 저장 시 환율이 바뀌면 render() 로 다시 계산된다 */
    const priceCur = String((s.price != null && s.cur) || defaultCur(t)).toUpperCase();
    const priceKrw = (s.price != null && s.price !== '' && priceCur !== 'KRW' && FT.Shop && FT.Shop.krwOf) ? FT.Shop.krwOf(priceCur, s.price) : 0;
    const priceHTML = price
      ? '<div class="v18-scard-price"><span class="v18-scard-jpy">' + esc(price) + '</span>' + (priceKrw > 0 ? '<span class="v18-scard-krw">약 ' + esc(S.fmtNum(priceKrw)) + '원</span>' : '') + '</div>'
      : '';
    const krwOf = (cur, amt) => (FT.Shop && FT.Shop.krwOf) ? FT.Shop.krwOf(cur, amt) : 0;
    let paidLine = '';
    if (isDone) {
      if (s.paidPrice != null) {
        const payLabel = S.payLabel(s.pay);
        const pc = s.paidCur || s.cur;
        const unitTxt = (Number(s.paidQty) > 1 && s.paidUnit != null)
          ? '단가 ' + esc(S.money(pc, s.paidUnit)) + ' × ' + Number(s.paidQty) + '개 = ' + esc(S.money(pc, s.paidPrice))
          : esc(S.money(pc, s.paidPrice));
        const paidKrw = krwOf(pc, s.paidPrice);
        paidLine = '<div class="v18-scard-paid"><span class="ppaid">✓ 실제 ' + unitTxt + (paidKrw > 0 ? ' (약 ' + esc(S.fmtNum(paidKrw)) + '원)' : '') + ' · ' + esc(payLabel) + '</span></div>';
      } else {
        paidLine = '<div class="v18-scard-paid"><span class="ppaid plain">✓ 구매완료</span></div>';
      }
    }
    const photoBtn = src
      ? '<button class="v18-scard-ph" type="button" data-act="view-capture" data-id="' + s.id + '" aria-label="' + esc(s.nameKo) + ' 캡처 크게 보기"><img src="' + esc(src) + '" alt="' + esc(s.nameKo) + ' 사진" referrerpolicy="no-referrer" data-imgerr="card"></button>'
      : '';
    const right = isDone
      ? '<button class="v18-undo" type="button" data-act="toggle-bought" data-id="' + s.id + '" aria-label="' + esc(s.nameKo) + ' 위시리스트로 되돌리기"><span aria-hidden="true">↩️</span><span>되돌리기</span></button>'
      : '<button class="v18-buy" type="button" data-act="toggle-bought" data-id="' + s.id + '" aria-label="' + esc(s.nameKo) + ' 샀어요"><span class="v18-buy-box" aria-hidden="true">' + ICO('i-check') + '</span><span>샀어요</span></button>';
    return '<article class="v18-scard' + (isDone ? ' done' : '') + (src ? '' : ' nophoto') + '" data-act="edit-shop" data-id="' + s.id + '">' +
      photoBtn +
      '<div class="v18-scard-mid">' +
        '<div class="v18-scard-l1"><div class="v18-scard-name">' + esc(s.nameKo) + '</div>' + priceHTML + '</div>' +
        (sub ? '<div class="v18-scard-ja"' + (ja ? ' lang="ja"' : '') + '>' + esc(sub) + '</div>' : '') +
        paidLine +
      '</div>' + right +
    '</article>';
  }

  function wishFooterHTML(t) {
    const wish = (t.shopping || []).filter((s) => !s.bought);
    const cur = defaultCur(t);
    let sum = 0;
    wish.forEach((s) => {
      if (s.price == null || s.price === '') return;
      const n = Number(s.price);
      if (Number.isFinite(n) && (s.cur || cur) === cur) sum += n;
    });
    let sumHTML = '예상 합계 <b>' + esc(S.money(cur, sum)) + '</b>';
    if (cur !== 'KRW' && FT.Rates && FT.Rates.rateFor(cur) > 0) {
      sumHTML += ' · 약 ' + esc('₩' + S.fmtNum(Math.round(sum * FT.Rates.rateFor(cur))));
    }
    return '<div class="v18-shop-foot"><span>위시리스트 <b>' + wish.length + '개</b></span><span>' + sumHTML + '</span></div>';
  }

  function shopListHTML(t) {
    const u = ui();
    const view = u.shopView === 'done' ? 'done' : 'wish';
    const allMode = !!u.shopAll;
    const store = u.store;
    const all = t.shopping || [];
    const wishN = all.filter((s) => !s.bought).length;
    const doneN = all.filter((s) => s.bought).length;
    const viewList = all.filter((s) => view === 'done' ? !!s.bought : !s.bought);
    const countBy = {};
    viewList.forEach((s) => { countBy[s.store] = (countBy[s.store] || 0) + 1; });

    const seg = '<div class="v18-seg" role="tablist" aria-label="위시리스트와 구매완료">' +
      '<button type="button" role="tab" aria-selected="' + (view === 'wish') + '" class="' + (view === 'wish' ? 'on' : '') + '" data-act="shop-view" data-v="wish">위시리스트 (' + wishN + ')</button>' +
      '<button type="button" role="tab" aria-selected="' + (view === 'done') + '" class="' + (view === 'done' ? 'on' : '') + '" data-act="shop-view" data-v="done">구매완료 (' + doneN + ')</button>' +
    '</div>';
    /* v1.8.0-r6 — 📸 AI 도구 칩 제거: 등록은 ＋ 위시리스트 하나로 일원화(직접 입력 / 사진으로 자동 인식 & 담기) · 도구 칩은 📍 매장만 */
    const tools = '<div class="v18-tool-chips">' +
      '<button class="v18-tool-chip" type="button" data-act="shop-tool" data-tool="near" aria-label="숙소 근처 매장">📍 매장</button>' +
    '</div>';

    const storeChip = (name, active, n) =>
      '<button class="v18-schip' + (active ? ' on' : '') + '" type="button" data-act="pick-store" data-cat="' + esc(name) + '">' + esc(name) + '<em>' + n + '</em></button>';
    const chips = '<button class="v18-schip st-all' + (allMode ? ' on' : '') + '" type="button" data-act="pick-store" data-cat="__all">전체<em>' + viewList.length + '</em></button>' +
      t.stores.map((s) => storeChip(s, !allMode && s === store, countBy[s] || 0)).join('') +
      '<button class="v18-schip plus" type="button" data-act="manage-cats" data-kind="store" aria-label="구매처 편집">＋</button>';
    const mine = viewList.filter((s) => allMode || s.store === store);
    const cards = mine.map((s) => shopCardHTML(t, s, view)).join('');
    const emptyMsg = view === 'done'
      ? (allMode ? '아직 구매완료한 상품이 없어요.<br>위시리스트에서 <b>샀어요</b>를 누르면 여기 모여요.' : esc(store) + '에서 구매완료한 상품이 아직 없어요.')
      : (allMode ? '아직 위시리스트가 비어 있어요.<br>＋ 위시리스트로 직접 입력하거나 사진을 올려 자동으로 담아 보세요.' : esc(store) + '에서 살 것이 아직 없어요.');
    const listHTML = mine.length
      ? '<div class="v18-shop-list">' + cards + '</div>'
      : '<div class="v18-empty-line">' + emptyMsg + '</div>';
    return '<div class="v18-shop-top">' + seg + tools + '</div>' +
      '<div class="v18-store-row"><div class="v18-store-chips">' + chips + '</div>' +
        '<button class="v18-wish-btn" type="button" data-act="wish-add" aria-label="＋ 위시리스트">' + ICO('i-plus') + '위시리스트</button></div>' +
      listHTML + wishFooterHTML(t);
  }

  /* v1.7.0-r2 — ＋ 위시리스트: 직접 입력 / 사진으로 자동 인식 & 담기 (v1.8.0-r6 — 이 버튼 하나로 모든 등록을 일원화) */
  function openWishChooser() {
    const t = trip();
    if (!t) return;
    const sh = FT.UI.openSheet({
      kicker: '🛍️ 위시리스트',
      title: '어떻게 담을까요?',
      body: '' +
        '<p class="wish-lead">하고 싶은 방법을 고르면 바로 시작해요.</p>' +
        '<div class="wish-choose">' +
          '<button class="wish-opt" type="button" id="wishDirect">' +
            '<span class="wish-ic" aria-hidden="true">✏️</span>' +
            '<span class="wish-tx"><b>직접 입력하기</b><small>상품명 · 가격 · 구매처를 직접 적어요</small></span>' +
            '<span class="wish-go" aria-hidden="true">›</span>' +
          '</button>' +
          '<button class="wish-opt" type="button" id="wishPhoto">' +
            '<span class="wish-ic" aria-hidden="true">📸</span>' +
            '<span class="wish-tx"><b>사진으로 자동 인식 &amp; 담기</b><small>사진을 고르면 AI가 상품을 찾고 사진도 함께 저장해요</small></span>' +
            '<span class="wish-go" aria-hidden="true">›</span>' +
          '</button>' +
        '</div>' +
        /* v1.12.0 — 🔎 이름으로 찾기: 상품 이름만 적으면 Gemini가 원어 제품명·가격·구매처·사진(가능할 때)을 찾아 채운다 */
        '<div class="wish-namebox">' +
          '<div class="wish-namehead"><span class="wish-ic small" aria-hidden="true">🔎</span><span class="wish-tx"><b>이름으로 찾기</b><small>상품 이름만 적으면 Gemini가 원어 제품명 · 가격 · 구매처 · 사진을 찾아요</small></span></div>' +
          '<div class="wish-namerow">' +
            '<input class="input" id="wishNameInput" type="search" maxlength="40" autocomplete="off" enterkeyhint="search" placeholder="예: 샤론파스 · 녹차 키트캣 · 호로요이" aria-label="찾을 상품 이름">' +
            '<button class="btn primary wish-namebtn" type="button" id="wishNameGo">찾기</button>' +
          '</div>' +
        '</div>' +
        '<div class="sheet-foot"><button class="btn ghost" type="button" id="wishCancel">닫기</button></div>'
    });
    sh.body.querySelector('#wishCancel').addEventListener('click', () => sh.close());
    sh.body.querySelector('#wishDirect').addEventListener('click', () => { sh.close(); openShopForm(null); });
    /* v1.12.0 — 🔎 이름으로 찾기 → AI 시트(이름으로 상품 찾기)로 넘겨 결과 카드까지 */
    const nameInput = sh.body.querySelector('#wishNameInput');
    const nameGo = sh.body.querySelector('#wishNameGo');
    function goNameSearch() {
      const q = String(nameInput.value || '').trim();
      if (!q) { FT.UI.toast('찾을 상품 이름을 넣어 주세요'); nameInput.focus(); return; }
      sh.close();
      if (FT.Shop && FT.Shop.searchByName) FT.Shop.searchByName(q);
      else shoppingCaptureFallback();
    }
    nameGo.addEventListener('click', goNameSearch);
    nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); goNameSearch(); } });
    /* v1.8.0-r5 — 사진 올리기 → 📸 AI 시트로 일원화 (사진 선택 → 고정확 AI 인식 → 사진 포함 리스트 담기)
       v1.8.0-r6 — ＋ 위시리스트 하나로 모든 등록을 일원화(직접 입력 / 사진으로 자동 인식 & 담기) · 📸 AI 도구 칩 제거
       · 시트를 닫기 전에 클릭 핸들러의 동기 구간에서 사진 선택창(pickFiles)을 가장 먼저 띄운다 (모바일 user activation 유지 · 선택창이 씹히지 않음)
       · 사진을 고르면 위시리스트 시트를 닫고 📸 AI 시트를 열어 곧바로 AI 인식까지 자동 실행 · 키가 없으면 파일 선택창 없이 📸 AI 시트(⚙️ 설정 열기)를 바로 연다 */
    sh.body.querySelector('#wishPhoto').addEventListener('click', () => {
      if (FT.Shop && FT.Shop.pickAiPhoto) {
        FT.Shop.pickAiPhoto({ openSheetOnPick: true, autoRun: true });
      } else {
        sh.close();
        shoppingCaptureFallback();
      }
    });
  }

  /* v1.8.0 — 경로 탭 [＋ 추가] 통합: 일정 추가 / 숙소 추가 / 항공·교통 추가 / 붙여넣기 */
  function openRouteAddChooser() {
    const t = trip();
    if (!t) return;
    const opt = (a, ico, title, sub) => '<button class="v18-menu-opt" type="button" data-a="' + a + '">' +
      '<span class="v18-menu-ic" aria-hidden="true">' + ico + '</span>' +
      '<span class="v18-menu-tx"><b>' + title + '</b><small>' + sub + '</small></span>' +
      '<span class="v18-menu-go" aria-hidden="true">›</span></button>';
    const sh = FT.UI.openSheet({
      kicker: '＋ 추가',
      title: '무엇을 추가할까요?',
      body: '<div class="v18-menu">' +
        opt('item', '📅', '일정 추가', '가고 싶은 곳 · 식당 · 카페') +
        opt('stay', '🏨', '숙소 추가', '기간별 숙소를 묶어서 관리해요') +
        opt('flight', '✈️', '항공 · 교통 추가', '비행기 · 기차 · 버스 편') +
        opt('paste', '📋', '붙여넣기', '여러 줄 일정 글을 한 번에') +
        '</div><div class="sheet-foot"><button class="btn ghost" type="button" id="racClose">닫기</button></div>'
    });
    sh.body.addEventListener('click', (e) => {
      if (e.target.closest('#racClose')) { sh.close(); return; }
      const b = e.target.closest('[data-a]');
      if (!b) return;
      const a = b.getAttribute('data-a');
      sh.close();
      if (a === 'item') openItemForm(null);
      else if (a === 'stay') openStayForm(null);
      else if (a === 'flight') openFlightForm(null);
      else if (a === 'paste') openPasteSheet();
    });
  }

  /* v1.8.0 — DAY 헤더 ⋯: 이름 · 날 바꾸기 · 시간순 정렬 · 추천 일정 · 일정 지도 */
  function openDayMenu(day) {
    const t = trip();
    if (!t || !day) return;
    const isUnd = day === S.UNDECIDED;
    const label = (t.dayLabels && t.dayLabels[day]) || '';
    const opt = (m, ico, title, sub) => '<button class="v18-menu-opt" type="button" data-m="' + m + '">' +
      '<span class="v18-menu-ic" aria-hidden="true">' + ico + '</span>' +
      '<span class="v18-menu-tx"><b>' + title + '</b><small>' + sub + '</small></span>' +
      '<span class="v18-menu-go" aria-hidden="true">›</span></button>';
    let body = '<div class="v18-menu">';
    if (!isUnd) {
      body += opt('label', '🏷️', '이 날 이름 붙이기', esc(label || '예: 🏰 디즈니랜드'));
      body += opt('swap', '⇄', '날 바꾸기', '다른 날과 일정 · 일기를 통째로 맞바꿔요');
      body += opt('sort', '⏰', '시간순 정렬', '이 날 일정을 시각 순서로 다시 정리');
      body += opt('rec', '✨', '추천 일정', 'Gemini로 이 날에 어울리는 곳 찾기');
    }
    body += opt('map', '🗺️', '일정 지도 크게 보기', '핀 · 동선 · 위치 수정') +
      '</div><div class="sheet-foot"><button class="btn ghost" type="button" id="dmClose">닫기</button></div>';
    const sh = FT.UI.openSheet({
      kicker: isUnd ? '📌 미정' : '📅 ' + S.dateWithWeek(day),
      title: '이 날 더보기',
      body: body
    });
    sh.body.addEventListener('click', (e) => {
      if (e.target.closest('#dmClose')) { sh.close(); return; }
      const b = e.target.closest('[data-m]');
      if (!b) return;
      const m = b.getAttribute('data-m');
      sh.close();
      if (m === 'label') { if (FT.Actions['edit-day-label']) FT.Actions['edit-day-label'](); }
      else if (m === 'swap') openSwapSheet();
      else if (m === 'sort') { if (FT.Actions['sort-day-time']) FT.Actions['sort-day-time'](); }
      else if (m === 'rec') openRecommendSheet();
      else if (m === 'map') { if (FT.TravelMap) FT.TravelMap.open({ mode: 'adult', day: day }); }
    });
  }

  /* v1.8.0 — 경비 탭 ＋ 지출 기록: 직접 입력 / 영수증 인식 */
  function openExpenseChooser() {
    const sh = FT.UI.openSheet({
      kicker: '💰 경비',
      title: '어떻게 기록할까요?',
      body: '<div class="v18-menu">' +
        '<button class="v18-menu-opt" type="button" data-a="direct"><span class="v18-menu-ic" aria-hidden="true">✏️</span><span class="v18-menu-tx"><b>직접 입력하기</b><small>무엇에 얼마를 썼는지 적어요</small></span><span class="v18-menu-go" aria-hidden="true">›</span></button>' +
        '<button class="v18-menu-opt" type="button" data-a="receipt"><span class="v18-menu-ic" aria-hidden="true">📷</span><span class="v18-menu-tx"><b>영수증 인식</b><small>영수증 사진을 찍으면 AI가 읽어요</small></span><span class="v18-menu-go" aria-hidden="true">›</span></button>' +
        '</div><div class="sheet-foot"><button class="btn ghost" type="button" id="ecClose">닫기</button></div>'
    });
    sh.body.addEventListener('click', (e) => {
      if (e.target.closest('#ecClose')) { sh.close(); return; }
      const b = e.target.closest('[data-a]');
      if (!b) return;
      const a = b.getAttribute('data-a');
      sh.close();
      if (a === 'direct') openExpenseForm(null);
      else if (a === 'receipt') receiptCapture();
    });
  }

  /* v1.8.0 — 💰 여행 예산(원화) 설정 · 지우기 */
  function openBudgetForm() {
    const t = trip();
    if (!t) return;
    const cur = budgetOfTrip(t);
    const spent = listKrw(t, t.expenses || []);
    const sh = FT.UI.openSheet({
      kicker: '💰 여행 예산',
      title: '얼마까지 쓸까요?',
      body: '<p class="v18-modal-lead">원화(₩)로 정해 두면 바깥 통화 지출도 환산해서 <b>남은 예산</b>을 자동으로 보여 줘요.</p>' +
        '<label class="field"><span>여행 예산 (원화)</span><input class="input" id="bgAmount" inputmode="numeric" autocomplete="off" placeholder="예: 1500000" value="' + (cur > 0 ? cur : '') + '"></label>' +
        '<div class="v18-budget-preview" id="bgPreview"></div>' +
        '<div class="sheet-foot split">' +
          (cur > 0 ? '<button class="btn danger" type="button" id="bgClear">예산 지우기</button>' : '<button class="btn ghost" type="button" id="bgCancel">닫기</button>') +
          '<button class="btn primary" type="button" id="bgSave">저장</button>' +
        '</div>'
    });
    const $ = (q) => sh.body.querySelector(q);
    function parseBudget(v) {
      const raw = String(v || '').replace(/[,\s₩원]/g, '');
      const n = Number(raw);
      return (raw !== '' && Number.isFinite(n) && n >= 0) ? Math.round(n) : null;
    }
    function preview() {
      const box = $('#bgPreview');
      const n = parseBudget($('#bgAmount').value);
      if (!box) return;
      if (n == null || n <= 0) { box.innerHTML = '<span>비워 두면 예산 미설정으로 둬요.</span>'; return; }
      const remain = n - spent;
      const pct = Math.round(spent / n * 100);
      box.innerHTML = '<span>지금까지 <b>' + esc('₩' + S.fmtNum(spent)) + '</b> (' + pct + '% 사용)</span>' +
        '<span class="' + (remain < 0 ? 'neg' : '') + '">남은 예산 <b>' + esc((remain < 0 ? '-' : '') + '₩' + S.fmtNum(Math.abs(remain))) + '</b></span>';
    }
    $('#bgAmount').addEventListener('input', preview);
    preview();
    if ($('#bgCancel')) $('#bgCancel').addEventListener('click', () => sh.close());
    if ($('#bgClear')) $('#bgClear').addEventListener('click', () => {
      S.setTripBudget(t, 0);
      sh.close();
      FT.UI.toast('예산을 지웠어요');
    });
    $('#bgSave').addEventListener('click', () => {
      const raw = String($('#bgAmount').value || '').trim();
      const n = parseBudget(raw);
      if (raw !== '' && n == null) { FT.UI.toast('예산은 숫자로 넣어 주세요'); return; }
      S.setTripBudget(t, raw === '' ? 0 : n);
      sh.close();
      FT.UI.toast(n && n > 0 ? '여행 예산을 ' + '₩' + S.fmtNum(n) + '(으)로 정했어요' : '예산을 비워 두었어요');
    });
  }

  /* ========================================================== 사진 업로드 */
  async function handleAddPhotos(itemId) {
    const t = trip();
    if (!t) return;
    const files = await FT.UI.pickFiles({ accept: 'image/*', multiple: true });
    if (!files.length) return;
    FT.UI.toast('사진을 가볍게 줄여 저장하는 중… (' + files.length + '장)');
    const res = await FT.Photos.addPhotosToItem({
      trip: t, itemId: itemId, files: files,
      onProgress: (i, n) => { /* 진행 표시는 토스트로 대신 */ }
    });
    if (res.added > 0) {
      let msg = '사진 ' + res.added + '장을 저장했어요 (가벼운 썸네일 ' + (t.photos ? '' : '') + ')';
      if (FT.Sync.isConfigured()) {
        if (res.uploaded) msg = '사진 ' + res.added + '장 저장 · 원본 ' + res.uploaded + '장을 내 드라이브에 올렸어요';
        if (res.failed && res.uploaded) msg += ' (드라이브 실패 ' + res.failed + '장 — 썸네일은 저장됨)';
        else if (res.failed && !res.uploaded) msg = '썸네일 ' + res.added + '장은 저장됐어요 · 드라이브 원본 올리기 실패: ' + (res.errors[0] || '');
      } else {
        msg += ' · 드라이브 원본 백업은 설정(⚙️)에서 연결하면 켜져요';
      }
      FT.UI.toast(msg, { ms: 4200 });
    } else {
      FT.UI.toast('사진을 저장하지 못했어요' + (res.errors[0] ? ' — ' + res.errors[0] : ''), { ms: 3800 });
    }
  }

  /* ========================================================== 사진 모달 */
  let pm = null; // { overlay, sheet, trip, itemId, photoId, originalUrl, originalPhotoId }

  function closePhotoModal() {
    if (!pm) return;
    FT.Photos.releaseAll();
    if (pm.overlay && pm.overlay.parentNode) pm.overlay.parentNode.removeChild(pm.overlay);
    if (pm.sheet && pm.sheet.parentNode) pm.sheet.parentNode.removeChild(pm.sheet);
    const wasKid = pm.kid;
    pm = null;
    if (wasKid && FT.Store.isDemo() === false) { /* 대표 사진 변경 등은 이미 save 로 반영됨 */ }
  }

  function openPhotoModal(opts) {
    const t = opts.trip || trip();
    const it = t && t.itinerary.find((x) => x.id === opts.itemId);
    if (!it) return;
    const photoIds = (it.photoIds || []).filter((id) => t.photos[id]);
    if (!photoIds.length) { FT.UI.toast('아직 사진이 없어요'); return; }
    const startId = photoIds.includes(opts.photoId) ? opts.photoId : (it.repPhotoId && photoIds.includes(it.repPhotoId) ? it.repPhotoId : photoIds[0]);
    if (pm) closePhotoModal();

    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    const sheet = document.createElement('section');
    sheet.className = 'photo-sheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', '가족 사진 보기');
    document.body.appendChild(overlay);
    document.body.appendChild(sheet);

    pm = { overlay: overlay, sheet: sheet, trip: t, itemId: it.id, photoId: startId, originalUrl: null, originalPhotoId: null, kid: !!opts.kid };

    function draw() {
      const cur = t.photos[pm.photoId];
      const idx = photoIds.indexOf(pm.photoId);
      const thumbSrc = photoSrc(cur);
      const isOriginal = !!(pm.originalUrl && pm.originalPhotoId === pm.photoId);
      const imgSrc = isOriginal ? pm.originalUrl : thumbSrc;
      const kbText = (cur.kb || 38) + 'KB';
      const origText = cur.origKb ? (cur.origKb >= 1024 ? (cur.origKb / 1024).toFixed(1) + 'MB' : cur.origKb + 'KB') : '—';
      const repOn = it.repPhotoId === pm.photoId;
      const strip = photoIds.map((id) =>
        '<button class="m-th' + (id === pm.photoId ? ' on' : '') + '" type="button" data-pth="' + id + '" aria-label="사진 고르기">' +
        '<img src="' + esc(photoSrc(t.photos[id])) + '" alt=""></button>').join('');

      sheet.innerHTML =
        '<div class="handle" aria-hidden="true"></div>' +
        '<div class="m-head"><div style="min-width:0"><div class="m-kicker">🖼 우리 가족 사진 · ' + (isOriginal ? '원본' : '썸네일') + '</div>' +
        '<h2>' + S.dateWithWeek(it.date) + ' · ' + esc(it.place) + '</h2></div>' +
        '<button class="m-close" type="button" data-pm="close" aria-label="닫기">✕</button></div>' +
        '<div class="m-photo">' +
          '<img id="pmImg" src="' + esc(imgSrc) + '" alt="' + esc(it.place) + ' 가족 사진">' +
          '<span class="m-badge tl">' + (isOriginal ? '🔍 원본 · 드라이브에서 잠깐' : '⚡ 가벼운 썸네일 · ' + esc(kbText)) + '</span>' +
          '<span class="m-badge tr">' + (it.time ? esc(it.time) + ' · ' : '') + (idx + 1) + '/' + photoIds.length + '</span>' +
        '</div>' +
        '<div class="m-strip">' + strip + '<span class="cnt">이 일정 사진 ' + photoIds.length + '장</span></div>' +
        '<div class="m-info">📁 우리 가족 앨범 · 원본 ' + esc(origText) + ' · 내 구글 드라이브에만 보관' + (cur.demo ? ' (예시 사진)' : '') + '</div>' +
        '<div class="m-sizes">' +
          '<div class="m-size"><b>' + esc(kbText) + '</b><span>썸네일 한 장</span></div>' +
          '<div class="m-size"><b>500장 ≈ 5~10MB</b><span>폰에 두는 썸네일 전부</span></div>' +
          '<div class="m-size"><b>0MB</b><span>폰에 남는 원본</span></div>' +
        '</div>' +
        '<button class="m-primary' + (isOriginal ? ' loaded' : '') + '" type="button" id="pmOriginal"' + (isOriginal ? '' : '') + '>' +
          (isOriginal ? '원본 닫기 (바로 비우기)' : '🔍 원본 보기 (드라이브에서 잠깐 불러오기)') + '</button>' +
        '<div class="m-tools">' +
          '<button type="button" data-pm="rep"' + (repOn ? ' disabled style="opacity:.6"' : '') + '>' + (repOn ? '⭐ 대표 사진이에요' : '⭐ 대표 사진으로') + '</button>' +
          '<button type="button" class="danger" data-pm="del">🗑 이 사진 지우기</button>' +
        '</div>' +
        '<div class="m-note"><span class="ico">🧹</span><div><b>닫으면 폰에서 바로 비워요 (용량 0)</b>' +
        '<p>원본은 볼 때만 잠깐 받아 오고, 닫으면 폰에 남기지 않아요</p></div></div>' +
        '<p class="m-foot">썸네일이 먼저 가볍게 뜨고, 원본은 필요할 때만 불러와요 · 바깥을 누르면 닫혀요</p>';

      const imgEl = sheet.querySelector('#pmImg');
      imgEl.addEventListener('error', () => { if (pm && pm.originalUrl) { FT.UI.toast('원본을 보여 줄 수 없어요 — 썸네일로 보여요'); dropOriginal(); draw(); } });
    }

    function dropOriginal() {
      if (pm && pm.originalUrl) {
        FT.Photos.releaseUrl(pm.originalUrl);
        pm.originalUrl = null;
        pm.originalPhotoId = null;
      }
    }

    async function loadOriginal() {
      if (!pm) return;
      const cur = t.photos[pm.photoId];
      const btn = sheet.querySelector('#pmOriginal');
      if (pm.originalUrl && pm.originalPhotoId === pm.photoId) { dropOriginal(); draw(); return; }
      if (!cur.driveFileId) {
        if (cur.demo) FT.UI.toast('예시 사진이라 원본은 없어요 — 실제 여행 사진은 내 드라이브에서 원본을 불러와요');
        else FT.UI.toast('이 사진은 드라이브에 원본이 없어요 (썸네일만 보관됨) — 썸네일로 보여요', { ms: 3600 });
        return;
      }
      if (btn) { btn.disabled = true; btn.textContent = '드라이브에서 불러오는 중…'; }
      try {
        const res = await FT.Photos.getOriginalUrl(cur);
        if (!pm || pm.photoId !== cur.id) { FT.Photos.releaseUrl(res.url); return; }
        dropOriginal();
        pm.originalUrl = res.url;
        pm.originalPhotoId = cur.id;
        draw();
      } catch (e) {
        if (btn) { btn.disabled = false; btn.textContent = '🔍 원본 보기 (드라이브에서 잠깐 불러오기)'; }
        FT.UI.toast(e.message || '원본을 불러오지 못했어요', { ms: 3800 });
      }
    }

    sheet.addEventListener('click', async (e) => {
      const pth = e.target.closest('[data-pth]');
      if (pth) {
        const id = pth.getAttribute('data-pth');
        if (id !== pm.photoId) { dropOriginal(); pm.photoId = id; draw(); }
        return;
      }
      const b = e.target.closest('[data-pm]');
      if (b) {
        const act = b.getAttribute('data-pm');
        if (act === 'close') { closePhotoModal(); return; }
        if (act === 'rep') {
          S.updateItineraryItem(t, it.id, { repPhotoId: pm.photoId });
          it.repPhotoId = pm.photoId;
          FT.UI.toast('대표 사진으로 골랐어요');
          draw();
          return;
        }
        if (act === 'del') {
          const ok = await FT.UI.confirm({ title: '이 사진을 지울까요?', message: '이 기기의 썸네일과 내 드라이브의 원본이 함께 지워져요.', okLabel: '지우기', danger: true });
          if (!ok || !pm) return;
          const delId = pm.photoId;
          dropOriginal();
          await FT.Photos.deletePhoto(t, it.id, delId);
          const left = (it.photoIds || []).filter((id) => t.photos[id]);
          if (!left.length) { closePhotoModal(); return; }
          pm.photoId = left[0];
          draw();
        }
        return;
      }
      if (e.target.closest('#pmOriginal')) { loadOriginal(); }
    });
    overlay.addEventListener('click', closePhotoModal);
    draw();
  }
  FT.PhotoModal = { open: openPhotoModal, close: closePhotoModal, isOpen: function () { return !!pm; } };

  /* ========================================================== 동작들: 경로 */
  Object.assign(A, {
    'pick-day': function (el) {
      ui().routeAll = false;
      ui().day = el.getAttribute('data-date');
      FT.App.render();
    },
    /* v1.8.0 — 경로 탭: 전체 보기 · 통합 + 추가 · 이 날 더보기 메뉴 */
    'pick-route-all': function () {
      ui().routeAll = true;
      FT.App.render();
    },
    'route-add-chooser': function () { openRouteAddChooser(); },
    'day-menu': function (el) { openDayMenu(el.getAttribute('data-day')); },
    'edit-day-label': function () {
      const t = trip(); const day = ui().day;
      const cur = (t.dayLabels && t.dayLabels[day]) || '';
      const sh = FT.UI.openSheet({
        kicker: '🏷️ ' + S.dateWithWeek(day),
        title: '이 날의 이름',
        body: '<label class="field"><span>이 날을 한마디로 (예: 🏰 디즈니랜드)</span><input class="input" id="dlInput" maxlength="20" value="' + esc(cur) + '" placeholder="예: 디즈니랜드"></label>' +
          '<div class="sheet-foot"><button class="btn primary" type="button" id="dlSave">저장</button><button class="btn ghost" type="button" id="dlCancel">취소</button></div>'
      });
      sh.body.querySelector('#dlCancel').addEventListener('click', () => sh.close());
      sh.body.querySelector('#dlSave').addEventListener('click', () => {
        S.setDayLabel(t, day, sh.body.querySelector('#dlInput').value);
        sh.close();
      });
    },
    'add-item': function () { openItemForm(null); },
    'edit-item': function (el) { openItemForm(el.getAttribute('data-id')); },
    'add-photo': function (el) { handleAddPhotos(el.getAttribute('data-item')); },
    'open-photo': function (el) {
      openPhotoModal({ trip: trip(), itemId: el.getAttribute('data-item'), photoId: el.getAttribute('data-photo') });
    },
    'paste-schedule': function () { openPasteSheet(); },
    /* v1.2.0 — 종이 여행일지 사진 (어른·아이 모드 공통) */
    'diary-add-camera': function (el) { return diaryAdd(el.getAttribute('data-day') || ui().day, true, false); },
    'diary-add-gallery': function (el) { return diaryAdd(el.getAttribute('data-day') || ui().day, false, true); },
    'diary-open-photo': function (el) { return openDiaryPhotoModal(el.getAttribute('data-day') || ui().day, el.getAttribute('data-photo')); },
    'diary-del-photo': function (el) { return deleteDiaryPhotoWithConfirm(el.getAttribute('data-day') || ui().day, el.getAttribute('data-photo')); },
    /* v1.3.0 — 기간별 숙소 · 하루 통째 날 바꾸기 · 추천 일정 */
    'swap-day': function () { openSwapSheet(); },
    'manage-stays': function () { openStayManager(); },
    /* v1.8.0-r1 — 📄 숙소 예약서 바로 열기 */
    'stay-att': function (el) {
      const t = trip(); const st = t && t.stays.find((x) => x.id === el.getAttribute('data-id'));
      if (!st) return;
      FT.Attach.openViewer({ attachments: st.attachments, kicker: '🏨 숙소 예약서', title: st.name });
    },
    'add-stay': function () { openStayForm(null); },
    /* v1.12.0-r1 — 🚕 택시 보기 · 📋 입국서류 */
    'stay-taxi': function (el) {
      const t = trip(); const st = t && t.stays.find((x) => x.id === el.getAttribute('data-id'));
      if (st) openStayTaxi(st);
    },
    'stay-entry': function (el) {
      const t = trip(); const st = t && t.stays.find((x) => x.id === el.getAttribute('data-id'));
      if (st) openStayEntry(st);
    },
    'edit-stay': function (el) {
      const t = trip(); const st = t && t.stays.find((x) => x.id === el.getAttribute('data-id'));
      if (!st) return;
      FT.UI.closeAllSheets();
      openStayForm(st);
    },
    'recommend-open': function () { openRecommendSheet(); },
    /* v1.3.0-r1 — 🗺️ 일정 지도 (OpenStreetMap + Leaflet) */
    'open-map': function () { if (FT.TravelMap) FT.TravelMap.open({ mode: 'adult', day: ui().day }); },
    /* v1.5.0 — ⏰ 시간순 정렬 · ✈️ 항공·교통 관리 */
    'sort-day-time': function () {
      const t = trip(); if (!t) return;
      const day = ui().day;
      if (!day || day === S.UNDECIDED) { FT.UI.toast('날짜가 있는 하루에서 정렬할 수 있어요'); return; }
      const it = S.dayItems(t, day);
      if (it.length < 2) { FT.UI.toast('이 날은 정렬할 일정이 없어요'); return; }
      const res = S.sortDayByTime(t, day);
      if (!res.moved) { FT.UI.toast('이미 시간순으로 정렬돼 있어요'); return; }
      FT.UI.toast('⏰ 시간순으로 정렬했어요' + (res.untimed ? ' · 시간 없는 ' + res.untimed + '곳은 맨 뒤로' : ''));
    },
    'manage-flights': function () { openFlightsManager(); },
    'add-flight': function () { openFlightForm(null); },
    /* v1.9.0 — 📸 항공권·티켓 이미지 자동 등록 */
    'ai-travel-pass': function () { pickTravelPassImages({ source: 'side' }); },
    /* v1.6.0 — 🗺️ 일정 사이 이동 메모·예상 시간 */
    'edit-move': function (el) { openMoveForm(el.getAttribute('data-id')); }
  });

  /* v1.6.0 — 🗺️ 이전 일정 → 이 일정까지 이동 메모·예상 시간 고치기 */
  function openMoveForm(itemId) {
    const t = trip(); if (!t) return;
    const it = t.itinerary.find((x) => x.id === itemId);
    if (!it) return;
    const dayList = S.dayItems(t, it.date);
    const idx = dayList.indexOf(it);
    const prev = idx > 0 ? dayList[idx - 1] : null;
    if (!prev) { FT.UI.toast('그날 첫 일정이에요 — 이전 일정이 있을 때 이동 메모를 넣을 수 있어요'); return; }
    const link = S.directionsLink(prev, it);
    const sh = FT.UI.openSheet({
      kicker: '🗺️ 이동 · 길찾기 · ' + S.dateWithWeek(it.date),
      title: '이전 일정 → 다음 일정 이동',
      body: '<div class="mv-route"><b>' + esc(prev.place) + '</b><span>→</span><b>' + esc(it.place) + '</b></div>' +
        '<div class="row2">' +
          '<label class="field"><span>이동 메모 (선택)</span><input class="input" id="mvMemo" maxlength="60" placeholder="예: 스카이라이너 1시간 15분" value="' + esc(it.moveMemo || '') + '"></label>' +
          '<label class="field"><span>예상 시간 (분)</span><input class="input" id="mvMin" inputmode="numeric" placeholder="예: 75" value="' + (it.moveMin == null ? '' : esc(String(it.moveMin))) + '"></label>' +
        '</div>' +
        '<a class="btn dash sm mv-link" href="' + esc(link) + '" target="_blank" rel="noopener">🧭 구글 지도로 길찾기 (${prev.place} → ${it.place})</a>'.replace('${prev.place}', esc(prev.place)).replace('${it.place}', esc(it.place)) +
        '<div class="sheet-foot split">' +
          '<button class="btn soft" type="button" id="mvSave">저장</button>' +
          '<button class="btn ghost" type="button" id="mvCancel">취소</button>' +
        '</div>' +
        (it.moveMemo || it.moveMin != null ? '<button class="btn danger sm mv-clear" type="button" id="mvClear">이동 메모 지우기</button>' : '')
    });
    const $ = (s) => sh.body.querySelector(s);
    $('#mvCancel').addEventListener('click', () => sh.close());
    $('#mvSave').addEventListener('click', () => {
      const minRaw = $('#mvMin').value.trim();
      if (minRaw !== '' && (isNaN(Number(minRaw)) || Number(minRaw) < 0)) { FT.UI.toast('예상 시간은 숫자(분)로 넣어 주세요'); return; }
      S.setItemMove(t, it.id, $('#mvMemo').value.trim(), minRaw === '' ? null : Number(minRaw));
      sh.close();
      FT.UI.toast('이동 메모를 저장했어요');
    });
    if ($('#mvClear')) $('#mvClear').addEventListener('click', () => {
      S.setItemMove(t, it.id, '', null);
      sh.close();
      FT.UI.toast('이동 메모를 지웠어요');
    });
  }

  /* ------------------------------------------------ 일정 추가/수정 */
  function openItemForm(itemId, presetDate) {
    const t = trip();
    const it = itemId ? t.itinerary.find((x) => x.id === itemId) : null;
    const editing = !!it;
    const base = it || { date: presetDate || ui().day || safeDay(t), time: '', place: '', memo: '', mapUrl: '', lat: null, lng: null, geoLabel: '' };
    const hasGeo = base.lat != null && base.lng != null && Number.isFinite(Number(base.lat)) && Number.isFinite(Number(base.lng));
    let picker = null;
    let geoOpen = false;
    let geo = hasGeo ? { lat: Number(base.lat), lng: Number(base.lng), geoLabel: base.geoLabel || '저장된 위치' } : null;
    const sh = FT.UI.openSheet({
      kicker: editing ? '✎ 일정 고치기' : '＋ ' + (base.date === S.UNDECIDED ? '📌 미정' : S.dateWithWeek(base.date)) + ' 일정',
      title: editing ? '일정 고치기' : '일정 추가',
      body: '' +
        '<div class="row2">' +
          '<label class="field"><span>날짜</span><select class="input" id="itDate">' + dateOptions(t, base.date) + '</select></label>' +
          '<label class="field"><span>시간 (선택)</span><input class="input" id="itTime" inputmode="numeric" placeholder="11:05 · 2시" value="' + esc(base.time || '') + '"></label>' +
        '</div>' +
        '<label class="field"><span>장소 이름 (필수)</span><input class="input" id="itPlace" maxlength="50" placeholder="예: 나리타공항 도착" value="' + esc(base.place || '') + '"></label>' +
        /* v1.5.0 — 📍 지도에서 위치 확인 (접이식 미니 Leaflet 지도 · 핀 끌기/지도 탭/검색) */
        '<div class="geo-check">' +
          '<div class="geo-check-top">' +
            '<button class="btn soft sm geo-toggle" type="button" id="itGeoBtn">📍 지도에서 위치 확인</button>' +
            (hasGeo ? '<span class="geo-saved" id="itGeoSaved">📍 ' + esc(base.geoLabel || '저장된 위치') + '</span>' : '') +
          '</div>' +
          '<div class="mini-map-wrap" id="itGeoWrap" hidden>' +
            '<div class="mini-map-search">' +
              '<input class="input" id="itGeoQ" placeholder="주소·검색어 (예: 미나토구 카이간 3-3-18)" autocomplete="off" spellcheck="false" aria-label="주소나 검색어">' +
              '<button class="btn soft sm" type="button" id="itGeoGo">검색</button>' +
            '</div>' +
            '<div class="mini-map" id="itGeoMap" data-mm-map role="img" aria-label="위치 확인 지도"></div>' +
            '<div class="mini-map-info" id="itGeoInfo" data-mm-info></div>' +
            '<div class="mini-map-res" id="itGeoRes" data-mm-res></div>' +
          '</div>' +
        '</div>' +
        '<label class="field"><span>짧은 메모 (선택)</span><input class="input" id="itMemo" maxlength="80" placeholder="예: 제2터미널 · 스카이라이너" value="' + esc(base.memo || '') + '"></label>' +
        /* v1.6.0 — 🗺️ 이전 일정에서 여기까지 이동 메모·예상 시간 (일정 상세에서도 고칠 수 있어요) */
        '<div class="row2 move-fields">' +
          '<label class="field"><span>이전 일정에서 이동 메모 (선택)</span><input class="input" id="itMoveMemo" maxlength="60" placeholder="예: 스카이라이너 1시간 15분" value="' + esc(base.moveMemo || '') + '"></label>' +
          '<label class="field"><span>예상 시간 (분)</span><input class="input" id="itMoveMin" inputmode="numeric" placeholder="예: 75" value="' + (base.moveMin == null ? '' : esc(String(base.moveMin))) + '"></label>' +
        '</div>' +
        '<label class="field"><span>구글맵 링크 (선택)</span><input class="input" id="itMap" inputmode="url" placeholder="비워 두면 장소 이름으로 자동 검색해요" value="' + esc(base.mapUrl || '') + '"></label>' +
        (editing ? '<div class="btn-row" style="margin-top:8px">' +
          '<button class="btn soft sm" type="button" id="itAddPhoto">📷 사진 추가' + ((base.photoIds && base.photoIds.length) ? ' (' + base.photoIds.length + '장)' : '') + '</button>' +
          '<button class="btn ghost sm" type="button" id="itUp">↑ 위로</button>' +
          '<button class="btn ghost sm" type="button" id="itDown">↓ 아래로</button>' +
          '<button class="btn danger sm" type="button" id="itDel">삭제</button></div>' +
          '<div class="sheet-foot">' +
          '<button class="btn primary" type="button" id="itSave">저장</button>' +
          '<button class="btn ghost" type="button" id="itCancel">취소</button>' +
          '</div>'
          : '<div class="sheet-foot split">' +
          '<button class="btn soft" type="button" id="itMore">저장 후 계속 추가</button>' +
          '<button class="btn primary" type="button" id="itSave">추가하기</button>' +
          '</div>'),
      onClose: function () { if (picker) { try { picker.destroy(); } catch (e) { /* ignore */ } picker = null; } }
    });
    const $ = (s) => sh.body.querySelector(s);
    const geoBtn = $('#itGeoBtn');
    const geoWrap = $('#itGeoWrap');
    const geoQ = $('#itGeoQ');
    function closeGeo() {
      geoWrap.hidden = true;
      geoOpen = false;
      geoBtn.textContent = '📍 지도에서 위치 확인';
      if (picker && picker.hasGeo()) { const g = picker.getGeo(); if (g) geo = g; }
    }
    function openGeo() {
      if (!FT.TravelMap || !FT.TravelMap.mountMiniPicker) { FT.UI.toast('지도를 불러오지 못했어요'); return; }
      geoWrap.hidden = false;
      geoOpen = true;
      geoBtn.textContent = '📍 지도 접기';
      if (!picker) {
        picker = FT.TravelMap.mountMiniPicker(geoWrap, { trip: t });
        geoWrap.addEventListener('click', (e) => { if (e.target.closest('#itGeoGo')) picker.search(geoQ.value); });
        geoQ.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); picker.search(geoQ.value); } });
      }
      const placeVal = $('#itPlace').value.trim();
      if (!geoQ.value.trim()) geoQ.value = placeVal;
      const sameBase = geo && hasGeo && Math.abs(geo.lat - Number(base.lat)) < 1e-7 && Math.abs(geo.lng - Number(base.lng)) < 1e-7;
      const useCoord = geo && !(sameBase && placeVal !== (base.place || '').trim());
      picker.open({ lat: useCoord ? geo.lat : null, lng: useCoord ? geo.lng : null, geoLabel: useCoord ? geo.geoLabel : '', query: useCoord ? '' : geoQ.value.trim() });
      requestAnimationFrame(() => setTimeout(() => { if (picker) picker.invalidate(); }, 80));
    }
    geoBtn.addEventListener('click', () => { if (geoOpen) closeGeo(); else openGeo(); });
    if (editing) $('#itCancel').addEventListener('click', () => sh.close());
    function saveOne(more) {
      const place = $('#itPlace').value.trim();
      if (!place) { FT.UI.toast('장소 이름은 꼭 넣어 주세요'); return; }
      const rawTime = $('#itTime').value.trim();
      const time = normalizeTime(rawTime);
      if (time === null) { FT.UI.toast('시간은 11:05 · 2시 · 14:30 처럼 넣어 주세요'); return; }
      if (picker && picker.hasGeo()) { const g = picker.getGeo(); if (g) geo = g; }
      const moveMinRaw = $('#itMoveMin') ? $('#itMoveMin').value.trim() : '';
      if (moveMinRaw !== '' && (isNaN(Number(moveMinRaw)) || Number(moveMinRaw) < 0)) { FT.UI.toast('예상 시간은 숫자(분)로 넣어 주세요'); return; }
      const data = {
        date: $('#itDate').value, time: time, place: place,
        memo: $('#itMemo').value.trim(), mapUrl: $('#itMap').value.trim(),
        moveMemo: $('#itMoveMemo') ? $('#itMoveMemo').value.trim() : '',
        moveMin: moveMinRaw === '' ? null : Number(moveMinRaw)
      };
      if (geo) {
        const sameAsBase = editing && hasGeo && Math.abs(geo.lat - Number(base.lat)) < 1e-7 && Math.abs(geo.lng - Number(base.lng)) < 1e-7 && place === base.place;
        if (!sameAsBase) { data.lat = geo.lat; data.lng = geo.lng; data.geoLabel = geo.geoLabel || '지도에서 고른 위치'; }
      }
      ui().day = data.date;
      if (editing) {
        S.updateItineraryItem(t, it.id, data);
      } else {
        S.addItinerary(t, [data]);
      }
      if (more) {
        $('#itPlace').value = ''; $('#itTime').value = ''; $('#itMemo').value = ''; $('#itMap').value = '';
        if ($('#itMoveMemo')) $('#itMoveMemo').value = '';
        if ($('#itMoveMin')) $('#itMoveMin').value = '';
        geo = null;
        geoQ.value = '';
        if (picker) picker.clear();
        if (geoOpen) closeGeo();
        const savedChip = $('#itGeoSaved'); if (savedChip) savedChip.remove();
        const kick = sh.sheet.querySelector('.sheet-kicker');
        if (kick) kick.textContent = '＋ ' + (data.date === S.UNDECIDED ? '📌 미정' : S.dateWithWeek(data.date)) + ' 일정';
        $('#itPlace').focus();
        FT.UI.toast('일정을 추가했어요 · 계속 추가할 수 있어요');
        return;
      }
      sh.close();
      FT.UI.toast(editing ? '일정을 고쳤어요' : '일정을 추가했어요');
    }
    $('#itSave').addEventListener('click', () => saveOne(false));
    if (!editing) $('#itMore').addEventListener('click', () => saveOne(true));
    if (editing) {
      $('#itAddPhoto').addEventListener('click', () => { sh.close(); handleAddPhotos(it.id); });
      $('#itUp').addEventListener('click', () => { if (S.moveItineraryItem(t, it.id, -1)) { sh.close(); ui().day = it.date; FT.UI.toast('순서를 올렸어요'); } else FT.UI.toast('이미 맨 위예요'); });
      $('#itDown').addEventListener('click', () => { if (S.moveItineraryItem(t, it.id, 1)) { sh.close(); ui().day = it.date; FT.UI.toast('순서를 내렸어요'); } else FT.UI.toast('이미 맨 아래예요'); });
      $('#itDel').addEventListener('click', async () => {
        const ok = await FT.UI.confirm({ title: '일정을 지울까요?', message: '「' + it.place + '」 일정을 지워요. 사진 썸네일도 함께 지워져요.', okLabel: '지우기', danger: true });
        if (!ok) return;
        for (const pid of (it.photoIds || []).slice()) {
          try { await FT.Photos.deletePhoto(t, it.id, pid); } catch (e) { /* ignore */ }
        }
        const day = it.date;
        S.deleteItineraryItem(t, it.id);
        ui().day = day;
        sh.close();
        FT.UI.toast('일정을 지웠어요');
      });
    }
  }

  /* ------------------------------------------------ 일정 한 번에 붙여 넣기 */
  function openPasteSheet() {
    const t = trip();
    let pv = null;
    const sh = FT.UI.openSheet({
      kicker: '📋 일정 한 번에 붙여 넣기',
      title: '여러 줄을 붙여 넣어요',
      body: '' +
        '<label class="field"><span>일정 글을 그대로 붙여 넣어 주세요</span>' +
        '<textarea class="input" id="pasteText" rows="6" spellcheck="false" placeholder="1/5&#10;나리타 11:5&#10;2시 체크인 | 미나토구 카이간 3-3-18&#10;1/6 9시 디즈니랜드 - 성 앞에서 사진"></textarea>' +
        '<small class="hint">날짜(1/5 · 1월 5일 · 1.5 · 2027-01-05), 시간(11:5 → 11:05 · 2시 → 14:00 · 2시 반 → 14:30)을 줄 앞이든 뒤든 알아서 찾아요. 나머지는 장소 이름, | 또는 - 뒤는 메모. AI 없이 규칙으로만 읽어요.</small></label>' +
        '<div class="btn-row" style="margin-top:8px">' +
          '<button class="btn soft sm" type="button" id="pasteSample">예시 넣어 보기</button>' +
          '<button class="btn primary sm" type="button" id="pastePreview">미리보기</button>' +
        '</div>' +
        '<div id="pasteResult"></div>'
    });
    const $ = (s) => sh.body.querySelector(s);
    $('#pasteSample').value = '';
    $('#pasteSample').addEventListener('click', () => {
      $('#pasteText').value = '1/5\n나리타 11:5\n2시 체크인\n1/6 9시 디즈니랜드 - 성 앞에서 가족사진\n1/6 3시 반 퍼레이드 | 길목에서\n1/7 오후 7시 불꽃놀이 | 밤하늘';
      $('#pastePreview').click();
    });

    function renderPreview() {
      const res = $('#pasteResult');
      if (!pv) { res.innerHTML = ''; return; }
      const onCount = pv.filter((r) => r.on && r.place.trim()).length;
      const notes = pv.notes || [];
      const rows = pv.map((r, i) =>
        '<div class="pv-row' + (r.on ? '' : ' off') + '" data-i="' + i + '">' +
          '<div class="pv-top">' +
            '<button class="pv-chk' + (r.on ? ' on' : '') + '" type="button" data-f="on" aria-label="포함">✓</button>' +
            '<select class="pv-date" data-f="date">' + dateOptions(t, r.date) + '</select>' +
            '<input class="pv-time" data-f="time" inputmode="numeric" placeholder="시간" value="' + esc(r.time) + '">' +
            '<button class="pv-del" type="button" data-f="del" aria-label="줄 빼기">✕</button>' +
          '</div>' +
          '<input class="pv-place" data-f="place" placeholder="장소 이름" value="' + esc(r.place) + '">' +
          '<input class="pv-memo" data-f="memo" placeholder="메모 (선택)" value="' + esc(r.memo) + '">' +
          (r.notes && r.notes.length ? r.notes.map((n) => '<div class="pv-note">' + esc(n) + '</div>').join('') : '') +
        '</div>').join('');
      res.innerHTML =
        (notes.length ? '<div class="note-box warn">' + notes.map((n) => esc(n)).join('<br>') + '</div>' : '') +
        (pv.length ? '<div class="sec-head"><h2>미리보기 표</h2><span><b>' + onCount + '</b>개 저장 예정</span></div><div class="pv-list">' + rows + '</div>' +
          '<div class="sheet-foot"><button class="btn primary" type="button" id="pasteSave">' + onCount + '개 일정 저장하기</button></div>' +
          '<p class="m-foot">날짜·시간·장소·메모를 여기서 고친 뒤 저장하세요</p>'
          : '<div class="note-box warn">읽을 수 있는 일정이 없었어요. 예: <b>나리타 11:5</b> · <b>2시 체크인</b></div>');
    }

    $('#pastePreview').addEventListener('click', () => {
      const text = $('#pasteText').value;
      const out = FT.Parser.parseSchedule(text, { days: t.days, defaultDate: safeDay(t) });
      pv = out.rows.map((r) => ({ on: true, date: r.date, time: r.time, place: r.place, memo: r.memo, notes: r.notes }));
      pv.notes = out.notes;
      renderPreview();
    });

    $('#pasteResult').addEventListener('input', (e) => {
      if (!pv) return;
      const rowEl = e.target.closest('.pv-row');
      const f = e.target.getAttribute('data-f');
      if (!rowEl || !f || f === 'on' || f === 'del') return;
      const i = Number(rowEl.getAttribute('data-i'));
      if (!pv[i]) return;
      pv[i][f] = e.target.value;
      if (f === 'date') pv[i].date = e.target.value;
    });
    $('#pasteResult').addEventListener('change', (e) => {
      if (!pv) return;
      const rowEl = e.target.closest('.pv-row');
      const f = e.target.getAttribute('data-f');
      if (!rowEl || !f || f === 'on' || f === 'del') return;
      const i = Number(rowEl.getAttribute('data-i'));
      if (!pv[i]) return;
      if (f === 'date') pv[i].date = e.target.value;
      if (f === 'time') {
        const nt = normalizeTime(e.target.value);
        if (nt !== null) { pv[i].time = nt; e.target.value = nt; }
      }
    });
    $('#pasteResult').addEventListener('click', (e) => {
      if (!pv) return;
      if (e.target.closest('#pasteSave')) {
        const rows = [];
        for (let i = 0; i < pv.length; i++) {
          const r = pv[i];
          if (!r.on) continue;
          const place = String(r.place || '').trim();
          if (!place) continue;
          const time = normalizeTime(r.time);
          if (time === null) { FT.UI.toast((i + 1) + '번째 줄 시간을 확인해 주세요: ' + r.time); return; }
          rows.push({ date: r.date, time: time, place: place, memo: String(r.memo || '').trim(), mapUrl: '' });
        }
        if (!rows.length) { FT.UI.toast('저장할 일정이 없어요'); return; }
        const added = S.addItinerary(t, rows);
        if (ui().day === S.UNDECIDED) ui().day = added.length ? added[0].date : safeDay(t);
        sh.close();
        FT.UI.toast(added.length + '개 일정을 넣었어요');
        return;
      }
      const b = e.target.closest('[data-f]');
      if (!b) return;
      const rowEl = b.closest('.pv-row');
      const f = b.getAttribute('data-f');
      const i = Number(rowEl.getAttribute('data-i'));
      if (f === 'on') { pv[i].on = !pv[i].on; renderPreview(); }
      else if (f === 'del') { pv.splice(i, 1); renderPreview(); }
    });
  }

  /* ========================================================== 동작들: 경비 */
  Object.assign(A, {
    'pick-expcat': function (el) { ui().expCat = el.getAttribute('data-cat'); FT.App.render(); },
    /* v1.3.0 — 경비 날짜별 모아보기 */
    'exp-view': function (el) {
      ui().expView = el.getAttribute('data-v') === 'cat' ? 'cat' : 'date';
      ui().expDate = 'all';
      FT.App.render();
    },
    'exp-date': function (el) { ui().expDate = el.getAttribute('data-v') || 'all'; FT.App.render(); },
    'pick-expscope': function (el) {
      const v = el.getAttribute('data-v');
      ui().expScope = (v === 'family' || v === 'kid') ? v : 'all';
      FT.App.render();
    },
    'pick-packcat': function (el) { ui().packCat = el.getAttribute('data-cat'); FT.App.render(); },
    'pick-store': function (el) {
      const v = el.getAttribute('data-cat');
      if (v === '__all') { ui().shopAll = true; }
      else { ui().shopAll = false; ui().store = v; }
      FT.App.render();
    },
    'shop-view': function (el) { ui().shopView = el.getAttribute('data-v') === 'done' ? 'done' : 'wish'; FT.App.render(); },
    'wish-add': function () { openWishChooser(); },
    /* v1.8.0 — 경비 탭: ＋ 지출 기록 선택 시트 · 예산 설정 */
    'add-expense-chooser': function () { openExpenseChooser(); },
    'edit-budget': function () { openBudgetForm(); },
    'add-expense': function () { openExpenseForm(null); },
    'edit-expense': function (el) { openExpenseForm(el.getAttribute('data-id')); },
    'manage-cats': function (el) { openCatManager(el.getAttribute('data-kind')); },
    'toggle-pack': function (el) { S.togglePacking(trip(), el.getAttribute('data-id')); },
    'add-pack': function () { openPackingForm(null); },
    'edit-pack': function (el) { openPackingForm(el.getAttribute('data-id')); },
    'load-prev-pack': function () { openLoadPrevPacking(); },
    'add-shop': function () { openShopForm(null); },
    'edit-shop': function (el) { openShopForm(el.getAttribute('data-id')); },
    'view-capture': function (el) {
      const t = trip(); const s = t.shopping.find((x) => x.id === el.getAttribute('data-id'));
      const src = capSrc(s);
      if (!src) return;
      FT.UI.openSheet({
        kicker: '📷 보관한 캡쳐',
        title: s.nameKo,
        body: '<div class="m-photo" style="height:auto;max-height:58vh;background:#F4F8F3"><img src="' + esc(src) + '" alt="보관한 캡쳐" style="object-fit:contain;max-height:58vh" referrerpolicy="no-referrer" data-imgerr="hide"></div>' +
          '<p class="m-foot">앱 안에 보관된 캡쳐 이미지예요 · 사진첩에서 지워도 여기 남아 있어요</p>' +
          '<div class="sheet-foot"><button class="btn soft" type="button" id="capEdit">상품 정보 고치기</button></div>',
        onClose: () => {}
      }).body.querySelector('#capEdit').addEventListener('click', () => { FT.UI.closeAllSheets(); openShopForm(s.id); });
    },
    'toggle-bought': function (el) {
      const t = trip(); const s = t.shopping.find((x) => x.id === el.getAttribute('data-id'));
      if (!s) return;
      /* v1.6.0 — 🛍️ 구매 완료 처리 전에 실제 가격 · 통화 · 결제 수단을 확인하는 창을 연다 */
      if (FT.Vault && FT.Vault.openShopBuy) FT.Vault.openShopBuy(t, s.id);
      else S.updateShopping(t, s.id, { bought: !s.bought });
    },
    'shop-import-jp': function () {
      if (FT.Vault && FT.Vault.openJpShopImport) FT.Vault.openJpShopImport(trip());
      else FT.UI.toast('지금은 가져올 수 없어요');
    },
    'vote-shop': function (el) {
      const t = trip(); const s = t.shopping.find((x) => x.id === el.getAttribute('data-id'));
      if (!s) return;
      const v = el.getAttribute('data-v');
      S.updateShopping(t, s.id, { vote: s.vote === v ? null : v });
    },
    'receipt-capture': function () { receiptCapture(); },
    /* v1.5.0 — 🧮 환율 계산기 · 🧾 정산 요약 */
    'open-calc': function () { openRateCalc(); },
    'open-summary': function () { openSummary(); }
  });

  /* ------------------------------------------------ 경비 추가/수정 */
  function rateMemoPlaceholder(cur) {
    const code = cur || 'JPY';
    const sample = code === 'KRW' ? '100엔 = 935원' : S.rateMemoText('935', code);
    return code === 'KRW' ? '예: ' + sample : '예: 935 → ' + sample;
  }
  function openExpenseForm(expId, prefill) {
    const t = trip();
    const abroad = t.kind !== 'domestic';
    const ex = expId ? t.expenses.find((x) => x.id === expId) : null;
    const editing = !!ex;
    const base = ex || { cat: ui().expCat, date: safeDay(t), name: '', amount: (prefill && prefill.amount != null) ? String(prefill.amount) : '', cur: (prefill && prefill.cur) || defaultCur(t), pay: (prefill && prefill.pay) || 'cash', budget: (prefill && prefill.budget === 'kid') || ui().expScope === 'kid' ? 'kid' : 'family', memo: '', rateMemo: '' };
    const baseBudget = S.expBudgetOf(base);
    const basePay = S.payKey(base.pay);
    const catOpts = t.expenseCats.map((c) => '<option value="' + esc(c) + '"' + (c === base.cat ? ' selected' : '') + '>' + esc(c) + '</option>').join('');
    let unsubRates = null;
    const sh = FT.UI.openSheet({
      kicker: editing ? '✎ 경비 고치기' : '💰 ' + esc(base.cat) + ' 경비 추가',
      title: editing ? '경비 고치기' : '경비 추가하기',
      onClose: function () { if (unsubRates) { try { unsubRates(); } catch (e) { /* ignore */ } unsubRates = null; } },
      body: '' +
        '<label class="field"><span>무엇에 썼나요?</span><input class="input" id="exName" maxlength="40" placeholder="예: 도쿄역 라멘 저녁" value="' + esc(base.name) + '"></label>' +
        '<div class="row2">' +
          '<label class="field"><span>금액</span><input class="input" id="exAmount" inputmode="decimal" placeholder="예: 3150" value="' + (base.amount === '' ? '' : esc(String(base.amount))) + '"></label>' +
          '<label class="field"><span>통화</span><select class="input" id="exCur">' + currencyOptions(base.cur) + '</select></label>' +
        '</div>' +
        /* v1.5.0 — 외화 금액을 넣으면 옆에 한화 환산을 미리 보여 준다 (금액·통화는 그대로) */
        '<div class="ex-preview" id="exPreview" hidden></div>' +
        /* v1.6.0 — 결제 수단: 현금 · 엄마 카드 · 아빠 카드 · 루카 용돈 */
        '<div class="field"><span>결제 수단</span><div class="seg sm four payseg" id="exPay">' +
          S.PAY_METHODS.map((m) => '<button type="button" data-v="' + m.key + '" class="' + (basePay === m.key ? 'on' : '') + '">' + m.ico + ' ' + esc(m.label) + '</button>').join('') +
          '</div></div>' +
        '<div class="row2">' +
          '<div class="field"><span>지출 구분</span><div class="seg sm" id="exBudget">' +
            '<button type="button" data-v="family" class="' + (baseBudget !== 'kid' ? 'on' : '') + '">가족 경비</button>' +
            '<button type="button" data-v="kid" class="' + (baseBudget === 'kid' ? 'on' : '') + '">아이 용돈</button></div></div>' +
          '<label class="field"><span>분류</span><select class="input" id="exCat">' + catOpts + '</select></label>' +
        '</div>' +
        '<div class="row2">' +
          '<label class="field"><span>날짜</span><select class="input" id="exDate">' + dateOptions(t, base.date) + '</select></label>' +
          '<label class="field"><span>짧은 메모 (선택)</span><input class="input" id="exMemo" maxlength="40" placeholder="예: 마이하마" value="' + esc(base.memo) + '"></label>' +
        '</div>' +
        (abroad ? '<label class="field"><span>환율 메모 (선택)</span><input class="input" id="exRate" maxlength="30" placeholder="' + esc(rateMemoPlaceholder(base.cur)) + '" value="' + esc(base.rateMemo || '') + '"><small class="hint">직접 적는 메모예요 · 비워 두면 오늘(그 날) 환율로 옆에 한화를 함께 보여 줘요 — 금액은 바꾸지 않아요</small></label>' : '') +
        (editing ? '<button class="btn danger sm" type="button" id="exDel" style="margin-top:9px">이 경비 지우기</button>' : '') +
        (editing
          ? '<div class="sheet-foot">' +
            '<button class="btn primary" type="button" id="exSave">저장</button>' +
            '<button class="btn ghost" type="button" id="exCancel">취소</button>' +
            '</div>'
          : '<div class="sheet-foot split">' +
            '<button class="btn soft" type="button" id="exMore">저장 후 계속 추가</button>' +
            '<button class="btn primary" type="button" id="exSave">추가하기</button>' +
            '</div>')
    });
    const $ = (s) => sh.body.querySelector(s);
    /* v1.5.0 — 금액·통화·날짜·환율 메모를 넣는 대로 한화 미리보기를 바로 갱신 */
    function updateExPreview() {
      const box = $('#exPreview');
      if (!box) return;
      const cur = $('#exCur').value;
      const raw = String($('#exAmount').value || '').replace(/[,\s₩¥$€₫]/g, '');
      const n = Number(raw);
      if (cur === 'KRW' || !(n > 0) || !FT.Rates) { box.hidden = true; box.innerHTML = ''; return; }
      const memoVal = $('#exRate') ? $('#exRate').value.trim() : '';
      const res = FT.Rates.convert(t, n, cur, { rateMemo: memoVal, date: $('#exDate').value });
      if (!(res.krw > 0)) { box.hidden = true; box.innerHTML = ''; return; }
      box.hidden = false;
      box.innerHTML = '<b>' + esc(S.money(cur, n)) + ' ≈ ' + esc(FT.Rates.krwText(res.krw)) + '</b>' +
        '<small>' + (res.source === 'memo' ? '적어 둔 환율 메모 기준' : esc(FT.Rates.rateLine(cur, $('#exDate').value))) + '</small>';
    }
    $('#exAmount').addEventListener('input', updateExPreview);
    $('#exCur').addEventListener('change', updateExPreview);
    $('#exDate').addEventListener('change', updateExPreview);
    if ($('#exRate')) $('#exRate').addEventListener('input', updateExPreview);
    if (FT.Rates) unsubRates = FT.Rates.subscribe(updateExPreview);
    updateExPreview();
    let pay = basePay;
    let budget = baseBudget;
    function setBudget(v) {
      budget = v === 'kid' ? 'kid' : 'family';
      sh.body.querySelectorAll('#exBudget button').forEach((x) => x.classList.toggle('on', x.getAttribute('data-v') === budget));
    }
    $('#exPay').addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      pay = S.payKey(b.getAttribute('data-v'));
      sh.body.querySelectorAll('#exPay button').forEach((x) => x.classList.toggle('on', x === b));
      /* 루카 용돈을 고르면 지출 구분도 아이 용돈으로 맞춰 준다 */
      if (pay === 'kid') setBudget('kid');
    });
    $('#exBudget').addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      setBudget(b.getAttribute('data-v'));
    });
    if (editing) $('#exCancel').addEventListener('click', () => sh.close());
    function saveOne(more) {
      const name = $('#exName').value.trim();
      const amtRaw = $('#exAmount').value.replace(/[,\s₩¥$€₫]/g, '');
      const amount = Number(amtRaw);
      if (!name) { FT.UI.toast('어디에 썼는지 이름을 넣어 주세요'); return; }
      if (amtRaw === '' || isNaN(amount) || amount < 0) { FT.UI.toast('금액을 숫자로 넣어 주세요'); return; }
      const data = { name: name, amount: amount, cur: $('#exCur').value, pay: pay, budget: budget, cat: $('#exCat').value, date: $('#exDate').value, memo: $('#exMemo').value.trim() };
      if (abroad && $('#exRate')) data.rateMemo = $('#exRate').value.trim();
      if (editing) S.updateExpense(t, ex.id, data);
      else S.addExpense(t, data);
      ui().expCat = data.cat; ui().lastCur = data.cur; ui().lastCat = data.cat;
      if (ui().expScope !== 'all' && ui().expScope !== data.budget) ui().expScope = data.budget;
      if (more) {
        $('#exName').value = ''; $('#exAmount').value = ''; $('#exMemo').value = '';
        if ($('#exRate')) $('#exRate').value = '';
        const kick = sh.sheet.querySelector('.sheet-kicker');
        if (kick) kick.textContent = '💰 ' + data.cat + ' 경비 추가';
        $('#exName').focus();
        FT.UI.toast((data.budget === 'kid' ? '아이 용돈 지출을' : '경비를') + ' 추가했어요 · 계속 추가할 수 있어요');
        return;
      }
      sh.close();
      FT.UI.toast(editing ? '경비를 고쳤어요' : (data.budget === 'kid' ? '아이 용돈 지출을 추가했어요' : '경비를 추가했어요'));
    }
    $('#exSave').addEventListener('click', () => saveOne(false));
    if (!editing) $('#exMore').addEventListener('click', () => saveOne(true));
    if (editing) {
      $('#exDel').addEventListener('click', async () => {
        const ok = await FT.UI.confirm({ title: '경비를 지울까요?', message: '「' + ex.name + '」 ' + S.money(ex.cur, ex.amount), okLabel: '지우기', danger: true });
        if (!ok) return;
        S.deleteExpense(t, ex.id); sh.close(); FT.UI.toast('경비를 지웠어요');
      });
    }
  }

  /* ------------------------------------------------ v1.5.0 ✈️ 항공·교통 관리 */
  function flightSummaryLine(f) {
    const times = [f.depTime, f.arrTime].filter(Boolean).join(' → ');
    return [times, f.terminal, f.bookingRef ? '예약 ' + f.bookingRef : '', f.memo].filter(Boolean).join(' · ');
  }
  function openFlightsManager() {
    const t = trip(); if (!t) return;
    const sh = FT.UI.openSheet({
      kicker: '✈️ 항공·교통', title: '항공·교통 관리',
      body: '<button class="btn soft tp-ai-btn" type="button" id="flAi">📸 이미지로 자동 등록</button>' +
        '<div class="fl-mgr" id="flMgr"></div>' +
        '<div class="sheet-foot">' +
          '<button class="btn primary" type="button" id="flAdd">＋ 항공·교통 추가</button>' +
          '<button class="btn ghost" type="button" id="flClose">닫기</button>' +
        '</div>'
    });
    function draw() {
      const list = Array.isArray(t.flights) ? t.flights : [];
      const box = sh.body.querySelector('#flMgr');
      if (!list.length) {
        box.innerHTML = '<div class="empty-line">아직 적은 항공·교통이 없어요.<br>비행기·기차·버스 편명과 시간을 적어 두면 경로 탭 위에 요약해서 보여 줘요.</div>';
        return;
      }
      box.innerHTML = list.map((f) => {
        /* v1.8.0-r3 — 📲 모바일 체크인 바로 열기 · ✏️ 수정 · 🗑 삭제(목록형 아이콘 버튼) */
        const cu = f.checkinUrl ? S.safeCheckinUrl(f.checkinUrl) : '';
        return '<div class="fl-item" data-id="' + esc(f.id) + '">' +
          '<div class="fl-txt"><b>' + esc(f.label || '항공·교통') + (f.code ? ' · ' + esc(f.code) : '') + '</b>' +
            (flightSummaryLine(f) ? '<small>' + esc(flightSummaryLine(f)) + '</small>' : '') + '</div>' +
          (cu ? '<a class="fl-checkin" data-fl-checkin href="' + esc(cu) + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc((f.label || '항공·교통') + (f.code ? ' ' + f.code : '') + ' 모바일 체크인 열기') + '">📲 모바일 체크인</a>' : '') +
          '<button class="fl-btn ed" type="button" data-fl-edit="' + esc(f.id) + '" aria-label="수정" title="수정">✏️</button>' +
          '<button class="fl-btn del" type="button" data-fl-del="' + esc(f.id) + '" aria-label="삭제" title="삭제">🗑</button>' +
        '</div>';
      }).join('');
    }
    draw();
    sh.body.addEventListener('click', async (e) => {
      if (e.target.closest('#flClose')) { sh.close(); return; }
      if (e.target.closest('#flAdd')) { sh.close(); openFlightForm(null); return; }
      /* v1.9.0 — 📸 항공권·티켓 이미지(왕복 가능)로 자동 등록 */
      if (e.target.closest('#flAi')) {
        pickTravelPassImages({ source: 'flights', onDone: function () { openFlightsManager(); } });
        return;
      }
      /* 📲 모바일 체크인 링크는 새 탭으로 열기만 하고 수정/삭제 클릭과 겹치지 않게 한다 */
      if (e.target.closest('[data-fl-checkin]')) { e.stopPropagation(); return; }
      const ed = e.target.closest('[data-fl-edit]');
      if (ed) {
        const f = (t.flights || []).find((x) => x.id === ed.getAttribute('data-fl-edit'));
        if (f) { sh.close(); openFlightForm(f); }
        return;
      }
      const del = e.target.closest('[data-fl-del]');
      if (del) {
        const f = (t.flights || []).find((x) => x.id === del.getAttribute('data-fl-del'));
        if (!f) return;
        const ok = await FT.UI.confirm({ title: '항공·교통을 지울까요?', message: '「' + (f.label || '항공·교통') + (f.code ? ' ' + f.code : '') + '」을 지워요.', okLabel: '지우기', danger: true });
        if (!ok) return;
        S.deleteFlight(t, f.id);
        draw();
        FT.UI.toast('항공·교통을 지웠어요');
      }
    });
  }
  /* v1.8.0-r2 — 항공·교통 입력: 출발지/도착지 2칸 · 구분 빠른 선택 칩
     v1.8.0-r3 — 출발/도착 시각 숫자 4자리 입력(2005 → 20:05) · 📲 모바일 체크인 링크(#flCheckin) */
  function timeInputVal(v) {
    const n = normalizeTime(v);
    if (!n) return '';
    const m = /^(\d{1,2}):(\d{2})$/.exec(n);
    return m ? m[1].padStart(2, '0') + ':' + m[2] : '';
  }
  function splitTerminal(term) {
    const s = String(term || '').trim();
    const m = /^(.*?)\s*(?:→|->)\s*(.*)$/.exec(s);
    if (!m) return { from: s, to: '' };
    return { from: m[1].trim(), to: m[2].trim() };
  }
  function joinTerminal(from, to) {
    const a = String(from || '').trim(), b = String(to || '').trim();
    if (a && b) return a + ' → ' + b;
    return a || b;
  }
  function openFlightForm(flight) {
    const t = trip(); if (!t) return;
    const editing = !!flight;
    const base = flight || { label: '', code: '', depTime: '', arrTime: '', terminal: '', bookingRef: '', memo: '' };
    const route = splitTerminal(base.terminal || '');
    const FL_QUICK_LABELS = ['가는 편', '오는 편', '경유·이동'];
    const curLabel = String(base.label || '').trim();
    const sh = FT.UI.openSheet({
      kicker: editing ? '✏️ 항공·교통 수정' : '✈️ 항공·교통 추가',
      title: editing ? '항공·교통 수정' : '항공·교통 추가',
      body: '' +
        (!editing ? '<button class="btn soft tp-ai-btn" type="button" id="flAiPick">📸 이미지로 자동 등록 (항공권 · 티켓)</button>' : '') +
        '<div class="fl-label-chips" role="group" aria-label="구분 빠른 선택">' +
          FL_QUICK_LABELS.map((v) => '<button class="fl-label-chip' + (curLabel === v ? ' on' : '') + '" type="button" data-fl-label="' + esc(v) + '" aria-pressed="' + (curLabel === v) + '">' + esc(v) + '</button>').join('') +
        '</div>' +
        '<div class="row2">' +
          '<label class="field"><span>구분 (예: 가는 편 · 오는 편)</span><input class="input" id="flLabel" maxlength="20" placeholder="예: 가는 편" value="' + esc(base.label || '') + '"></label>' +
          '<label class="field"><span>편명 · 차편 (예: KE703)</span><input class="input" id="flCode" maxlength="20" placeholder="예: KE703" value="' + esc(base.code || '') + '"></label>' +
        '</div>' +
        '<div class="row2">' +
          '<label class="field"><span>출발 시각</span><input class="input" type="text" id="flDep" inputmode="numeric" maxlength="5" autocomplete="off" placeholder="예: 0900 · 2005" value="' + esc(timeInputVal(base.depTime || '')) + '"></label>' +
          '<label class="field"><span>도착 시각</span><input class="input" type="text" id="flArr" inputmode="numeric" maxlength="5" autocomplete="off" placeholder="예: 0900 · 2005" value="' + esc(timeInputVal(base.arrTime || '')) + '"></label>' +
        '</div>' +
        '<div class="field"><span>출발지 → 도착지</span>' +
          '<div class="fl-route-row">' +
            '<input class="input" id="flFrom" maxlength="24" placeholder="예: 인천 T2" aria-label="출발지" value="' + esc(route.from) + '">' +
            '<span class="fl-arrow" aria-hidden="true">→</span>' +
            '<input class="input" id="flTo" maxlength="24" placeholder="예: 나리타 T1" aria-label="도착지" value="' + esc(route.to) + '">' +
          '</div>' +
        '</div>' +
        '<label class="field"><span>예약번호 (선택)</span><input class="input" id="flRef" maxlength="30" placeholder="예: ABC123" value="' + esc(base.bookingRef || '') + '"></label>' +
        /* v1.8.0-r3 — 📲 모바일 체크인 링크(선택): https:// 주소 · 없으면 https:// 자동 보정 */
        '<label class="field"><span>모바일 체크인 링크 (선택)</span><input class="input" type="url" id="flCheckin" inputmode="url" autocomplete="off" spellcheck="false" placeholder="예: https://..." value="' + esc(base.checkinUrl || '') + '"></label>' +
        '<label class="field"><span>메모 (선택)</span><input class="input" id="flMemo" maxlength="60" placeholder="예: 좌석 3열 · 수하물 23kg" value="' + esc(base.memo || '') + '"></label>' +
        (editing
          ? '<button class="btn danger sm" type="button" id="flDel" style="margin-top:9px">이 항공·교통 지우기</button>' +
            '<div class="sheet-foot">' +
            '<button class="btn primary" type="button" id="flSave">저장</button>' +
            '<button class="btn ghost" type="button" id="flCancel">취소</button></div>'
          : '<div class="sheet-foot split">' +
            '<button class="btn soft" type="button" id="flMore">저장 후 계속 추가</button>' +
            '<button class="btn primary" type="button" id="flSave">추가하기</button>' +
            '</div>')
    });
    const $ = (s) => sh.body.querySelector(s);
    if (editing) $('#flCancel').addEventListener('click', () => sh.close());
    /* v1.9.0 — 📸 항공권·티켓 이미지로 자동 등록 (추가 모달에서 바로) */
    const flAiPick = $('#flAiPick');
    if (flAiPick) flAiPick.addEventListener('click', () => {
      pickTravelPassImages({ source: 'flightForm', onDone: function () { FT.UI.closeAllSheets(); openFlightsManager(); } });
    });
    /* 구분 빠른 선택 칩 — 한 번 탭으로 채우고 직접 수정도 가능 */
    const labelInput = $('#flLabel');
    function syncLabelChips() {
      const v = labelInput.value.trim();
      sh.body.querySelectorAll('[data-fl-label]').forEach((b) => {
        const on = b.getAttribute('data-fl-label') === v;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    sh.body.addEventListener('click', (e) => {
      const ch = e.target.closest('[data-fl-label]');
      if (!ch) return;
      labelInput.value = ch.getAttribute('data-fl-label');
      syncLabelChips();
    });
    labelInput.addEventListener('input', syncLabelChips);
    /* v1.8.0-r3 — 시각 입력: 숫자 4자리가 차면 2005 → 20:05 자동 변환 · blur 시 905 → 09:05 · 백스페이스는 : 를 그대로 지운다 */
    function bindTimeInput(sel) {
      const el = $(sel);
      if (!el) return;
      el.addEventListener('input', () => {
        const clean = el.value.replace(/[^\d:]/g, '').slice(0, 5);
        if (clean !== el.value) el.value = clean;
        if (/^\d{4}$/.test(clean)) {
          const n = timeFromDigits(clean);
          if (n) el.value = n;
        }
      });
      el.addEventListener('blur', () => {
        const v = el.value.trim();
        if (!v) return;
        const n = normalizeTime(v);
        if (n) el.value = n;   // 905 → 09:05 · 9:5 → 09:05 (잘못된 값은 그대로 두고 저장 때 토스트로 알린다)
      });
    }
    bindTimeInput('#flDep');
    bindTimeInput('#flArr');
    /* 📲 모바일 체크인 링크도 blur 시 https:// 자동 보정(유효할 때만) */
    const checkinInput = $('#flCheckin');
    if (checkinInput) checkinInput.addEventListener('blur', () => {
      const v = checkinInput.value.trim();
      if (!v) return;
      const n = S.safeCheckinUrl(v);
      if (n) checkinInput.value = n;
    });
    function saveOne(more) {
      function timeOf(sel) {
        const raw = $(sel).value.trim();
        if (!raw) return '';
        const n = normalizeTime(raw);
        if (n === null) return null;
        $(sel).value = n;
        return n;
      }
      const dep = timeOf('#flDep');
      const arr = timeOf('#flArr');
      if (dep === null || arr === null) {
        FT.UI.toast('시간은 00:00~23:59 사이로 적어 주세요 (예: 2005)'); return;
      }
      const urlRaw = $('#flCheckin').value.trim();
      let checkinUrl = '';
      if (urlRaw) {
        checkinUrl = S.safeCheckinUrl(urlRaw);
        if (!checkinUrl) { FT.UI.toast('체크인 링크는 https:// 로 시작하는 주소를 넣어 주세요'); return; }
        $('#flCheckin').value = checkinUrl;
      }
      const data = {
        label: $('#flLabel').value.trim() || (editing ? base.label : '') || '항공·교통',
        code: $('#flCode').value.trim().toUpperCase(),
        depTime: dep, arrTime: arr,
        terminal: joinTerminal($('#flFrom').value, $('#flTo').value), bookingRef: $('#flRef').value.trim(), checkinUrl: checkinUrl, memo: $('#flMemo').value.trim()
      };
      if (!data.code && !data.depTime && !data.arrTime && !data.terminal && !data.bookingRef && !data.checkinUrl && !data.memo) {
        FT.UI.toast('편명·시간·출발지/도착지 중 하나는 넣어 주세요'); return;
      }
      if (editing) S.updateFlight(t, flight.id, data);
      else S.addFlight(t, data);
      if (more) {
        ['#flLabel', '#flCode', '#flDep', '#flArr', '#flFrom', '#flTo', '#flRef', '#flCheckin', '#flMemo'].forEach((s) => { $(s).value = ''; });
        syncLabelChips();
        const kick = sh.sheet.querySelector('.sheet-kicker');
        if (kick) kick.textContent = '✈️ 항공·교통 추가';
        $('#flCode').focus();
        FT.UI.toast('항공·교통을 추가했어요 · 계속 추가할 수 있어요');
        return;
      }
      sh.close();
      FT.UI.toast(editing ? '항공·교통을 수정했어요' : '항공·교통을 추가했어요');
    }
    $('#flSave').addEventListener('click', () => saveOne(false));
    if (!editing) $('#flMore').addEventListener('click', () => saveOne(true));
    if (editing) {
      $('#flDel').addEventListener('click', async () => {
        const ok = await FT.UI.confirm({ title: '항공·교통을 지울까요?', message: '「' + (flight.label || '항공·교통') + (flight.code ? ' ' + flight.code : '') + '」을 지워요.', okLabel: '지우기', danger: true });
        if (!ok) return;
        S.deleteFlight(t, flight.id); sh.close(); FT.UI.toast('항공·교통을 지웠어요');
      });
    }
  }

  /* ========================================================== v1.9.0 📸 항공권 · 티켓 이미지 자동 등록
     사진(1장 또는 여러 장) → Gemini(FT.AI.analyzeTravelPass) → 왕복이면 가는편·오는편 legs 2개를 한 번에 →
     미리보기 시트에서 체크·날짜·시각 확인 → 모두 등록하기 → t.flights / t.tickets (+ 업로드 사진은 티켓 보관함에 첨부) */
  const PASS_KIND_ICON = { flight: '✈️', train: '🚆', bus: '🚌', ferry: '⛴️' };
  const PASS_TICKET_CATS = ['flight', 'pass', 'ticket', 'stay', 'etc'];
  const PASS_TICKET_LABEL = { flight: '항공권', pass: '교통패스', ticket: '입장권', stay: '숙소', etc: '기타' };
  const PASS_TICKET_ICON = { flight: '✈️', pass: '🚃', ticket: '🎟️', stay: '🏨', etc: '🎫' };

  function passLegTag(leg, idx, total) {
    if (total >= 2) return idx === 0 ? { tag: '가는편', flightLabel: '가는 편' } : (idx === total - 1 ? { tag: '오는편', flightLabel: '오는 편' } : { tag: '경유', flightLabel: '경유·이동' });
    const k = leg && leg.kind;
    if (k === 'train') return { tag: '기차', flightLabel: '기차' };
    if (k === 'bus') return { tag: '버스', flightLabel: '버스' };
    if (k === 'ferry') return { tag: '배', flightLabel: '배' };
    return { tag: '항공편', flightLabel: '항공편' };
  }
  function passLegRoute(leg) {
    const lab = String((leg && leg.label) || '').trim();
    if (lab) return lab;
    return [leg && leg.depAirport, leg && leg.arrAirport].filter(Boolean).join(' → ');
  }
  function passLegRouteShort(leg) {
    const a = String((leg && leg.depAirport) || '').trim();
    const b = String((leg && leg.arrAirport) || '').trim();
    if (a && b) return a + ' → ' + b;
    return passLegRoute(leg);
  }
  function passLegPreviewTitle(leg, idx, total) {
    const tag = passLegTag(leg, idx, total);
    const tagTxt = String((leg && leg.flightLabel) || '').replace(/\s+/g, '') || tag.tag;
    const bits = [PASS_KIND_ICON[leg && leg.kind] || '✈️', tagTxt, leg && leg.date ? S.shortDate(leg.date) : '날짜 미정'];
    if (leg && leg.depTime) bits.push(leg.depTime);
    const route = passLegRouteShort(leg);
    if (route) bits.push(route);
    if (leg && leg.flightNo) bits.push('(' + leg.flightNo + ')');
    return bits.join(' ');
  }

  async function pickTravelPassImages(opts) {
    const o = opts || {};
    const t = trip();
    if (!t) return;
    if (!FT.AI || !FT.AI.hasKey || !FT.AI.hasKey()) {
      FT.UI.toast('먼저 설정(⚙️)에서 Gemini API 키를 넣어 주세요');
      openSettingsHint();
      return;
    }
    const files = await FT.UI.pickFiles({ accept: 'image/*', multiple: true });
    if (!files.length) return;
    FT.UI.toast('📸 항공권 · 티켓을 읽는 중… (' + files.length + '장 · 잠시만요)', { ms: 3800 });
    try {
      const forApi = [];
      for (let i = 0; i < files.length; i++) {
        const parts = await FT.Photos.fileToAiParts(files[i]);
        const urls = (parts && parts.dataUrls) || [];
        forApi.push(urls.length > 1 ? urls : (urls[0] || ''));
      }
      const r = await FT.AI.analyzeTravelPass({ images: forApi, tripStart: t.start, tripEnd: t.end });
      let atts = [];
      try {
        const made = await FT.Attach.addFiles(files, []);
        atts = (made && made.items) || [];
        if (made && made.errors && made.errors.length) FT.UI.toast(made.errors[0], { ms: 4200 });
      } catch (e) { atts = []; }
      openTravelPassPreview(t, r, { attachments: atts, photoCount: files.length, onDone: o.onDone });
    } catch (e) {
      FT.UI.toast((e && e.message) || '항공권 · 티켓을 읽지 못했어요', { ms: 5600, cls: 'err' });
    }
  }

  function openTravelPassPreview(t, r, ctx) {
    const c = ctx || {};
    const rawLegs = Array.isArray(r.legs) ? r.legs : [];
    const legs = rawLegs.map((l, i) => Object.assign({}, l, { checked: true, flightLabel: passLegTag(l, i, rawLegs.length).flightLabel }));
    const tickets = (Array.isArray(r.tickets) ? r.tickets : []).map((k) => Object.assign({}, k, { checked: true, category: PASS_TICKET_CATS.indexOf(k.category) >= 0 ? k.category : 'ticket' }));
    const atts = Array.isArray(c.attachments) ? c.attachments : [];

    function legsHTML() {
      if (!legs.length) return '';
      return '<div class="tp-sec"><div class="tp-sec-head"><b>✈️ 항공 · 교통</b><span>' + legs.length + '개</span></div>' +
        legs.map((l, i) => {
          const meta = [l.carrier, l.pnr ? '예약번호 ' + l.pnr : '', l.seat ? '좌석 ' + l.seat : '', l.memo].filter(Boolean).join(' · ');
          return '<article class="tp-card" data-tp-leg="' + i + '">' +
            '<label class="tp-chk"><input type="checkbox" data-tp-legchk="' + i + '"' + (l.checked ? ' checked' : '') + '>' +
              '<span class="tp-ttl">' + esc(passLegPreviewTitle(l, i, legs.length)) + '</span></label>' +
            (meta ? '<div class="tp-meta">' + esc(meta) + '</div>' : '') +
            '<div class="tp-grid3">' +
              '<label class="tp-f"><span>날짜</span><input class="input" type="date" data-tp-legdate="' + i + '" value="' + esc(l.date || '') + '"></label>' +
              '<label class="tp-f"><span>출발</span><input class="input" type="text" inputmode="numeric" maxlength="5" autocomplete="off" data-tp-legdep="' + i + '" value="' + esc(l.depTime || '') + '" placeholder="09:00"></label>' +
              '<label class="tp-f"><span>도착</span><input class="input" type="text" inputmode="numeric" maxlength="5" autocomplete="off" data-tp-legarr="' + i + '" value="' + esc(l.arrTime || '') + '" placeholder="11:20"></label>' +
            '</div>' +
            '<label class="tp-f tp-lbl"><span>구분</span><input class="input" type="text" maxlength="20" data-tp-legtag="' + i + '" value="' + esc(l.flightLabel || '') + '"></label>' +
          '</article>';
        }).join('') + '</div>';
    }
    function ticketsHTML() {
      if (!tickets.length) return '';
      return '<div class="tp-sec"><div class="tp-sec-head"><b>🎫 티켓 · 패스</b><span>' + tickets.length + '개</span></div>' +
        tickets.map((k, i) => {
          const cat = PASS_TICKET_ICON[k.category] ? k.category : 'ticket';
          const meta = [PASS_TICKET_LABEL[cat], k.place, k.code || '', k.memo].filter(Boolean).join(' · ');
          return '<article class="tp-card" data-tp-tk="' + i + '">' +
            '<label class="tp-chk"><input type="checkbox" data-tp-tkchk="' + i + '"' + (k.checked ? ' checked' : '') + '>' +
              '<span class="tp-ttl">' + PASS_TICKET_ICON[cat] + ' ' + esc(k.title || '티켓') + '</span></label>' +
            (meta ? '<div class="tp-meta">' + esc(meta) + '</div>' : '') +
            '<div class="tp-grid2">' +
              '<label class="tp-f"><span>티켓 이름</span><input class="input" type="text" maxlength="40" data-tp-tktitle="' + i + '" value="' + esc(k.title || '') + '"></label>' +
              '<label class="tp-f"><span>사용일</span><input class="input" type="date" data-tp-tkdate="' + i + '" value="' + esc(k.useDate || '') + '"></label>' +
            '</div>' +
          '</article>';
        }).join('') + '</div>';
    }

    const sh = FT.UI.openSheet({
      kicker: '📸 항공권 · 티켓 자동 인식',
      title: '이대로 등록할까요?',
      body: '<p class="tp-lead">사진 ' + (c.photoCount || 1) + '장에서 <b>이동 구간 ' + legs.length + '개</b> · <b>티켓 ' + tickets.length + '개</b>를 찾았어요.<br>넣을 것만 체크하고 날짜 · 시각을 확인해 주세요.</p>' +
        legsHTML() + ticketsHTML() +
        (atts.length ? '<label class="tp-imgopt"><input type="checkbox" id="tpSaveImg" checked>' +
          '<span class="tp-imgtx"><b>업로드한 사진도 🎫 티켓 보관함에 함께 저장</b><small>사진 ' + atts.length + '장 · 나중에 보관함에서 바로 꺼내 크게 볼 수 있어요</small></span></label>' : '') +
        '<p class="tp-note">AI가 읽은 값이에요 — 편명 · 시각 · 이름을 한 번 더 확인해 주세요.</p>' +
        '<div class="sheet-foot split">' +
          '<button class="btn ghost" type="button" id="tpCancel">취소</button>' +
          '<button class="btn primary" type="button" id="tpRegister">✓ 모두 등록하기</button>' +
        '</div>'
    });
    const $ = (q) => sh.body.querySelector(q);

    function refreshLegTitle(i) {
      const card = sh.body.querySelector('.tp-card[data-tp-leg="' + i + '"]');
      const ttl = card && card.querySelector('.tp-ttl');
      if (ttl && legs[i]) ttl.textContent = passLegPreviewTitle(legs[i], i, legs.length);
    }
    function refreshTkTitle(i) {
      const card = sh.body.querySelector('.tp-card[data-tp-tk="' + i + '"]');
      const ttl = card && card.querySelector('.tp-ttl');
      if (ttl && tickets[i]) ttl.textContent = PASS_TICKET_ICON[tickets[i].category] + ' ' + (tickets[i].title || '티켓');
    }

    sh.body.addEventListener('change', (e) => {
      const el = e.target;
      if (!el || !el.getAttribute) return;
      if (el.hasAttribute('data-tp-legchk')) {
        const i = +el.getAttribute('data-tp-legchk');
        if (legs[i]) { legs[i].checked = !!el.checked; const card = el.closest('.tp-card'); if (card) card.classList.toggle('off', !el.checked); }
      } else if (el.hasAttribute('data-tp-tkchk')) {
        const i = +el.getAttribute('data-tp-tkchk');
        if (tickets[i]) { tickets[i].checked = !!el.checked; const card = el.closest('.tp-card'); if (card) card.classList.toggle('off', !el.checked); }
      } else if (el.hasAttribute('data-tp-legdate')) {
        const i = +el.getAttribute('data-tp-legdate'); if (legs[i]) { legs[i].date = el.value || ''; refreshLegTitle(i); }
      } else if (el.hasAttribute('data-tp-tkdate')) {
        const i = +el.getAttribute('data-tp-tkdate'); if (tickets[i]) { tickets[i].useDate = el.value || ''; }
      }
    });
    sh.body.addEventListener('input', (e) => {
      const el = e.target;
      if (!el || !el.getAttribute) return;
      if (el.hasAttribute('data-tp-legdep')) {
        const i = +el.getAttribute('data-tp-legdep'); if (legs[i]) { legs[i].depTime = el.value.trim(); refreshLegTitle(i); }
      } else if (el.hasAttribute('data-tp-legarr')) {
        const i = +el.getAttribute('data-tp-legarr'); if (legs[i]) { legs[i].arrTime = el.value.trim(); refreshLegTitle(i); }
      } else if (el.hasAttribute('data-tp-legtag')) {
        const i = +el.getAttribute('data-tp-legtag'); if (legs[i]) { legs[i].flightLabel = el.value.trim(); refreshLegTitle(i); }
      } else if (el.hasAttribute('data-tp-tktitle')) {
        const i = +el.getAttribute('data-tp-tktitle'); if (tickets[i]) { tickets[i].title = el.value; refreshTkTitle(i); }
      }
    });
    $('#tpCancel').addEventListener('click', () => sh.close());
    $('#tpRegister').addEventListener('click', () => {
      const saveImgEl = $('#tpSaveImg');
      const wantImg = !!(saveImgEl && saveImgEl.checked);
      const selLegs = legs.filter((l) => l.checked);
      const selTks = tickets.filter((k) => k.checked);
      if (!selLegs.length && !selTks.length && !(wantImg && atts.length)) {
        FT.UI.toast('등록할 항목을 하나 이상 체크해 주세요'); return;
      }
      for (let i = 0; i < selLegs.length; i++) {
        const l = selLegs[i];
        const dn = l.depTime ? normalizeTime(l.depTime) : '';
        const an = l.arrTime ? normalizeTime(l.arrTime) : '';
        if (dn === null || an === null) { FT.UI.toast('시각은 00:00~23:59 사이로 적어 주세요 (예: 0900)'); return; }
        l.depTime = dn; l.arrTime = an;
      }
      let nFl = 0, nTk = 0, imgSaved = 0;
      legs.forEach((l, origIdx) => {
        if (!l.checked) return;
        const tagInfo = passLegTag(l, origIdx, legs.length);
        const flLabel = String(l.flightLabel || '').trim() || tagInfo.flightLabel;
        const memo = [l.date ? S.shortDate(l.date) : '', l.carrier, l.seat ? '좌석 ' + l.seat : '', l.memo].filter(Boolean).join(' · ').slice(0, 120);
        const added = S.addFlight(t, {
          label: flLabel, code: l.flightNo || '',
          depTime: l.depTime || '', arrTime: l.arrTime || '',
          terminal: passLegRoute(l), bookingRef: l.pnr || '',
          checkinUrl: l.checkinUrl || '', memo: memo
        });
        if (added) nFl++;
      });
      const imgAtts = (wantImg && atts.length) ? atts.slice() : [];
      tickets.forEach((k, i) => {
        if (!k.checked) return;
        const cat = PASS_TICKET_CATS.indexOf(k.category) >= 0 ? k.category : 'ticket';
        const added = S.addTicket(t, {
          kind: cat, title: String(k.title || '').trim() || '티켓', bookingRef: k.code || '',
          date: k.useDate || '', time: '', memo: [k.place, k.memo].filter(Boolean).join(' · ').slice(0, 100),
          attachments: imgAtts.length && nTk === 0 ? imgAtts : []
        });
        if (added) {
          nTk++;
          if (imgAtts.length && nTk === 1) imgSaved = imgAtts.length;
        }
      });
      if (imgAtts.length && !imgSaved) {
        /* 티켓이 없고 항공권(또는 이미지)만 있으면 티켓 보관함에 사진 카드로 저장 */
        const kind = selLegs.length ? 'flight' : ((r.tickets && r.tickets[0] && r.tickets[0].category) || 'ticket');
        const firstNo = selLegs[0] && selLegs[0].flightNo ? selLegs[0].flightNo : '';
        const lastNo = selLegs.length > 1 && selLegs[selLegs.length - 1].flightNo ? selLegs[selLegs.length - 1].flightNo : '';
        const title = selLegs.length
          ? (selLegs.length > 1 ? (firstNo ? '왕복 항공권 (' + firstNo + (lastNo ? ' · ' + lastNo : '') + ')' : '왕복 항공권') : (firstNo ? firstNo + ' 항공권' : '항공권 사진'))
          : '업로드한 티켓 사진';
        const memoTxt = selLegs.map((l) => passLegPreviewTitle(l, legs.indexOf(l), legs.length)).join(' / ').slice(0, 100);
        const addedTk = S.addTicket(t, {
          kind: kind, title: title, bookingRef: (selLegs[0] && selLegs[0].pnr) || '',
          date: (selLegs[0] && selLegs[0].date) || '', time: (selLegs[0] && selLegs[0].depTime) || '',
          memo: memoTxt, attachments: imgAtts
        });
        if (addedTk) { nTk++; imgSaved = imgAtts.length; }
      }
      FT.UI.closeAllSheets();
      if (FT.App && FT.App.render) FT.App.render();
      const parts = [];
      if (nFl) parts.push('항공·교통 ' + nFl + '개');
      if (nTk) parts.push('티켓 ' + nTk + '개');
      if (imgSaved) parts.push('사진 ' + imgSaved + '장도 티켓 보관함에 저장');
      FT.UI.toast(parts.length ? parts.join(' · ') + ' 등록했어요' : '등록할 항목이 없었어요', { ms: 3600 });
      if (typeof c.onDone === 'function') { try { c.onDone(); } catch (e) { /* ignore */ } }
    });
  }

  /* ------------------------------------------------ v1.5.0 🧮 환율 계산기 (그 날 환율 · 나라별 자동 통화) */
  function openRateCalc() {
    const t = trip(); if (!t) return;
    if (FT.Rates) FT.Rates.ensure();
    const autoCur = FT.Rates.currencyForTrip(t) || (t.kind === 'domestic' ? 'KRW' : 'JPY');
    let cur = autoCur;
    let unsub = null;
    const sh = FT.UI.openSheet({
      kicker: '🧮 환율 계산기 · ' + t.title,
      title: '환율 계산기',
      onClose: function () { if (unsub) { try { unsub(); } catch (e) { /* ignore */ } unsub = null; } },
      body: '' +
        '<div class="calc-top">' +
          '<label class="field"><span>통화</span><select class="input" id="calcCur">' + currencyOptions(cur) + '</select></label>' +
          '<button class="btn ghost sm" type="button" id="calcSaveCur">여행 기본 통화로</button>' +
        '</div>' +
        '<div class="calc-auto" id="calcAuto"></div>' +
        '<label class="field calc-amt-field"><span>금액</span>' +
          '<div class="calc-in"><input class="input" id="calcAmt" inputmode="decimal" placeholder="예: 500" autocomplete="off"><span class="calc-unit" id="calcUnit"></span></div>' +
        '</label>' +
        '<div class="calc-chips" id="calcChips"></div>' +
        '<div class="calc-out" id="calcOut"></div>' +
        '<div class="calc-rate" id="calcRate"></div>' +
        '<p class="calc-note">그 날(최근) 환율로 계산해요 · 외화 금액은 바뀌지 않아요</p>' +
        '<div class="sheet-foot split">' +
          '<button class="btn soft" type="button" id="calcClose">닫기</button>' +
          '<button class="btn primary" type="button" id="calcAdd">+ 이 금액으로 경비 추가</button>' +
        '</div>'
    });
    const $ = (s) => sh.body.querySelector(s);
    function paintAuto() {
      const el = $('#calcAuto');
      el.innerHTML = '<span>' + esc(FT.Rates.currencyLabel(t) || '기본 통화를 알 수 없어요 — 직접 골라 주세요') + '</span>' +
        (FT.Rates.currencySource(t) === 'manual' ? '<button type="button" class="calc-auto-reset" id="calcAutoReset">자동으로 되돌리기</button>' : '');
      const rb = $('#calcAutoReset');
      if (rb) rb.addEventListener('click', () => {
        S.updateTrip(t.id, { currency: '' });
        cur = FT.Rates.currencyForTrip(t) || autoCur;
        $('#calcCur').value = cur;
        paintAuto(); paintAll();
        FT.UI.toast('여행 지역 기준 자동 통화로 되돌렸어요');
      });
    }
    function paintChips() {
      const units = cur === 'JPY' ? [100, 500, 1000, 5000] : (cur === 'VND' || cur === 'IDR') ? [10000, 50000, 100000, 500000] : [1, 5, 10, 50];
      $('#calcChips').innerHTML = units.map((n) => '<button type="button" class="calc-chip" data-v="' + n + '">' + S.fmtNum(n) + '</button>').join('');
    }
    function paintOut() {
      const out = $('#calcOut');
      const raw = String($('#calcAmt').value || '').replace(/[,\s₩¥$€₫]/g, '');
      const n = Number(raw);
      if (cur === 'KRW') {
        out.innerHTML = n > 0
          ? '<div class="calc-eq">' + esc(S.fmtNum(n)) + '원</div><div class="calc-sub">원화라서 환산할 필요가 없어요</div>'
          : '<div class="calc-empty">원화예요 — 숫자만 넣으면 그대로 원이에요</div>';
      } else if (!(n > 0)) {
        out.innerHTML = '<div class="calc-empty">금액을 넣으면 한화로 바로 알려 드려요</div>';
      } else {
        const r = FT.Rates.convert(t, n, cur, { date: S.todayIso() });
        out.innerHTML = '<div class="calc-eq">' + esc(S.fmtNum(n)) + esc(FT.Rates.curShort(cur)) + ' ≈ ' + esc(S.fmtNum(r.krw)) + '원</div>' +
          '<div class="calc-sub">약 ' + esc(S.fmtNum(r.krw)) + '원' + (r.rate ? ' · 1' + esc(FT.Rates.curShort(cur)) + ' = ' + esc(S.fmtNum(Math.round(r.rate * 100) / 100)) + '원' : '') + '</div>';
      }
      $('#calcRate').textContent = cur === 'KRW' ? '' : FT.Rates.rateLine(cur, S.todayIso());
    }
    function paintAll() { $('#calcUnit').textContent = FT.Rates.curShort(cur); paintChips(); paintOut(); }
    $('#calcCur').addEventListener('change', () => { cur = $('#calcCur').value; paintAll(); });
    $('#calcAmt').addEventListener('input', paintOut);
    $('#calcChips').addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      $('#calcAmt').value = b.getAttribute('data-v'); paintOut();
    });
    $('#calcSaveCur').addEventListener('click', () => {
      if (FT.Rates.manualCurrency(t) === cur) { FT.UI.toast('이미 여행 기본 통화예요'); return; }
      S.updateTrip(t.id, { currency: cur });
      paintAuto();
      FT.UI.toast('여행 기본 통화를 ' + FT.Rates.curName(cur) + '(' + cur + ')로 저장했어요');
    });
    $('#calcClose').addEventListener('click', () => sh.close());
    $('#calcAdd').addEventListener('click', () => {
      const raw = String($('#calcAmt').value || '').replace(/[,\s₩¥$€₫]/g, '');
      const n = Number(raw);
      if (!(n > 0)) { FT.UI.toast('금액을 먼저 넣어 주세요'); return; }
      sh.close();
      openExpenseForm(null, { amount: n, cur: cur });
    });
    if (FT.Rates) unsub = FT.Rates.subscribe(() => { paintAuto(); paintAll(); });
    paintAuto(); paintAll();
    $('#calcAmt').value = '';
    setTimeout(() => { try { const inp = $('#calcAmt'); if (inp) inp.focus(); } catch (e) { /* ignore */ } }, 80);
  }

  /* ------------------------------------------------ v1.5.0 🧾 여행 정산 한 장 요약 (면세 기준 없음) */
  function summaryData(t) {
    const exps = (t.expenses || []).slice();
    const curTotals = S.totalsByCur(t, exps).map((x) => {
      const own = exps.filter((e) => expenseCur(t, e) === x.cur);
      return { cur: x.cur, total: x.total, count: x.count, krw: x.cur === 'KRW' ? x.total : listKrw(t, own) };
    });
    const budgets = S.EXPENSE_BUDGETS.map((b) => {
      const list = S.expensesByBudget(t, b);
      return { key: b, label: S.expBudgetLabel(b), count: list.length, totals: S.totalsByCur(t, list), krw: listKrw(t, list) };
    });
    const dates = S.totalsByDate(t, exps).map((g) => ({ date: g.date, count: g.list.length, totals: g.totals, krw: listKrw(t, g.list) }));
    const cats = (t.expenseCats || []).map((c) => {
      const list = exps.filter((e) => e.cat === c);
      return { cat: c, count: list.length, totals: S.totalsByCur(t, list), krw: listKrw(t, list) };
    }).filter((x) => x.count > 0);
    const extra = exps.filter((e) => !(t.expenseCats || []).includes(e.cat));
    if (extra.length) cats.push({ cat: '기타', count: extra.length, totals: S.totalsByCur(t, extra), krw: listKrw(t, extra) });
    /* v1.6.0 — 결제 수단별 집계 + 환전 현금 지갑 */
    const pays = S.totalsByPay(t, exps).map((p) => ({
      key: p.key, label: p.label, ico: p.ico, count: p.count, totals: p.totals, krw: listKrw(t, p.list)
    }));
    const wallet = S.walletBalances(t).map((w) => Object.assign({}, w, {
      krw: (w.cur !== 'KRW' && FT.Rates && FT.Rates.rateFor(w.cur) > 0) ? Math.round(w.balance * FT.Rates.rateFor(w.cur)) : 0,
      krwAdded: (w.cur !== 'KRW' && FT.Rates && FT.Rates.rateFor(w.cur) > 0 && w.balance > 0) ? Math.round(w.spent * FT.Rates.rateFor(w.cur)) : 0
    }));
    return { totalKrw: listKrw(t, exps), count: exps.length, curTotals: curTotals, budgets: budgets, dates: dates, cats: cats, pays: pays, wallet: wallet };
  }
  function summaryRateNote() {
    const inf = FT.Rates ? FT.Rates.info() : { rateDate: '', sourceLabel: '' };
    const when = inf.rateDate ? inf.rateDate.replace(/-/g, '.') + ' 환율' : '';
    return [when, inf.sourceLabel].filter(Boolean).join(' · ');
  }
  function summaryHTML(t, d) {
    const row = (left, leftSub, right, rightSub, cls) =>
      '<div class="sd-row' + (cls ? ' ' + cls : '') + '"><span class="sd-l"><b>' + esc(left) + '</b>' + (leftSub ? '<small>' + esc(leftSub) + '</small>' : '') + '</span>' +
      '<span class="sd-r"><b>' + esc(right) + '</b>' + (rightSub ? '<small>' + esc(rightSub) + '</small>' : '') + '</span></div>';
    const curRows = d.curTotals.length ? d.curTotals.map((x) =>
      row(S.curName(x.cur) + ' (' + x.cur + ')', x.count + '건', S.money(x.cur, x.total), (x.cur !== 'KRW' && x.krw ? FT.Rates.krwText(x.krw) : ''))).join('')
      : '<div class="sd-empty">아직 적은 경비가 없어요</div>';
    const subFor = (totals, krw) => (krw && (totals || []).some((t) => t.cur !== 'KRW')) ? FT.Rates.krwText(krw) : '';
    const budRows = d.budgets.map((b) =>
      row(b.label, b.count + '건', b.totals.length ? S.totalsText(b.totals, ' · ') : '0', subFor(b.totals, b.krw), b.key)).join('');
    /* v1.6.0 — 결제 수단별 (현금 · 엄마 카드 · 아빠 카드 · 루카 용돈) */
    const payRows = d.pays.map((p) =>
      row(p.ico + ' ' + p.label, p.count + '건', p.totals.length ? S.totalsText(p.totals, ' · ') : '0', subFor(p.totals, p.krw), p.key)).join('');
    /* v1.6.0 — 💴 환전 현금 지갑 */
    const walletRows = d.wallet.length ? d.wallet.map((w) => {
      if (w.added > 0) {
        return '<div class="sd-row wallet' + (w.balance < 0 ? ' neg' : '') + '"><span class="sd-l"><b>' + esc(S.curName(w.cur)) + ' 남은 현금</b>' +
          '<small>환전 ' + esc(S.money(w.cur, w.exchange)) + ' + 인출(수입) ' + esc(S.money(w.cur, w.withdraw)) + ' − 현금 지출 ' + esc(S.money(w.cur, w.spent)) + '</small></span>' +
          '<span class="sd-r"><b>' + esc(S.money(w.cur, w.balance)) + '</b>' + (w.balance > 0 && w.krw ? '<small>' + esc(FT.Rates.krwText(w.krw)) + '</small>' : '') + '</span></div>';
      }
      return '<div class="sd-row wallet"><span class="sd-l"><b>' + esc(S.curName(w.cur)) + ' 현금</b><small>환전·인출 기록 없음 · 현금 지출 ' + esc(S.money(w.cur, w.spent)) + '</small></span>' +
        '<span class="sd-r"><b>' + esc(S.money(w.cur, -w.spent)) + '</b></span></div>';
    }).join('') : '<div class="sd-empty">환전·인출 기록이 없어요</div>';
    const dateRows = d.dates.length ? d.dates.map((g) =>
      row(S.dateWithWeek(g.date || '날짜 없음'), g.count + '건', S.totalsText(g.totals, ' · '), subFor(g.totals, g.krw))).join('')
      : '<div class="sd-empty">날짜별 내역이 없어요</div>';
    const catRows = d.cats.length ? d.cats.map((c) =>
      row(c.cat, c.count + '건', S.totalsText(c.totals, ' · '), subFor(c.totals, c.krw))).join('')
      : '<div class="sd-empty">분류별 내역이 없어요</div>';
    const meta = [S.rangeLabel(t), t.people].filter(Boolean).join(' · ');
    return '<div class="sd-doc" id="printSummary">' +
      '<div class="sd-kick">TRIP SETTLEMENT</div>' +
      '<h1 class="sd-title">' + esc(t.title) + '</h1>' +
      '<div class="sd-meta">' + esc(meta) + (meta ? ' · ' : '') + '지출 ' + d.count + '건</div>' +
      '<section class="sd-sec"><h3>통화별 지출</h3>' + curRows +
        '<div class="sd-total"><span>원화 환산 합계</span><b>' + esc(FT.Rates.krwText(d.totalKrw)) + '</b></div></section>' +
      '<section class="sd-sec"><h3>가족 경비 · 아이 용돈</h3>' + budRows + '</section>' +
      '<section class="sd-sec"><h3>결제 수단별 (현금 · 엄마 카드 · 아빠 카드 · 루카 용돈)</h3>' + payRows + '</section>' +
      '<section class="sd-sec"><h3>💴 환전 현금 지갑</h3>' + walletRows + '</section>' +
      '<section class="sd-sec"><h3>날짜별 소계</h3>' + dateRows + '</section>' +
      '<section class="sd-sec"><h3>분류별 소계</h3>' + catRows + '</section>' +
      '<p class="sd-note">※ 외화는 항목에 적어 둔 환율 메모가 있으면 그 환율, 없으면 그 날(최근) 환율로 원화를 함께 계산했어요. 적어 둔 외화 금액은 그대로예요.' +
        (summaryRateNote() ? '<br>환율 기준: ' + esc(summaryRateNote()) : '') + '</p>' +
      '</div>';
  }
  function summaryText(t, d) {
    const L = [];
    L.push('🧾 ' + t.title + ' — 정산 요약');
    const meta = [S.rangeLabel(t), t.people].filter(Boolean).join(' · ');
    L.push((meta ? meta + ' · ' : '') + '지출 ' + d.count + '건');
    L.push('');
    L.push('[통화별 지출]');
    if (!d.curTotals.length) L.push('· 아직 적은 경비가 없어요');
    d.curTotals.forEach((x) => {
      L.push('· ' + S.curName(x.cur) + ' (' + x.cur + '): ' + S.money(x.cur, x.total) + ' (' + x.count + '건)' + (x.cur !== 'KRW' && x.krw ? ' ' + FT.Rates.krwText(x.krw) : ''));
    });
    L.push('▶ 원화 환산 합계: ' + FT.Rates.krwText(d.totalKrw));
    L.push('');
    L.push('[가족 경비 · 아이 용돈]');
    d.budgets.forEach((b) => {
      L.push('· ' + b.label + ': ' + (b.totals.length ? S.totalsText(b.totals, ' · ') : '0') + ' (' + b.count + '건)' + ((b.krw && b.totals.some((x) => x.cur !== 'KRW')) ? ' ' + FT.Rates.krwText(b.krw) : ''));
    });
    L.push('');
    L.push('[결제 수단별]');
    d.pays.forEach((p) => {
      L.push('· ' + p.ico + ' ' + p.label + ': ' + (p.totals.length ? S.totalsText(p.totals, ' · ') : '0') + ' (' + p.count + '건)' + ((p.krw && p.totals.some((x) => x.cur !== 'KRW')) ? ' ' + FT.Rates.krwText(p.krw) : ''));
    });
    L.push('');
    L.push('[💴 환전 현금 지갑]');
    if (!d.wallet.length) L.push('· 환전·인출 기록이 없어요');
    d.wallet.forEach((w) => {
      if (w.added > 0) L.push('· ' + S.curName(w.cur) + ' 남은 현금: ' + S.money(w.cur, w.balance) + ' (환전 ' + S.money(w.cur, w.exchange) + ' + 인출(수입) ' + S.money(w.cur, w.withdraw) + ' − 현금 지출 ' + S.money(w.cur, w.spent) + ')');
      else L.push('· ' + S.curName(w.cur) + ' 현금: 환전·인출 기록 없음 · 현금 지출 ' + S.money(w.cur, w.spent));
    });
    L.push('');
    L.push('[날짜별 소계]');
    if (!d.dates.length) L.push('· 날짜별 내역이 없어요');
    d.dates.forEach((g) => { L.push('· ' + S.dateWithWeek(g.date || '날짜 없음') + ': ' + S.totalsText(g.totals, ' · ') + ' (' + g.count + '건)' + ((g.krw && g.totals.some((x) => x.cur !== 'KRW')) ? ' ' + FT.Rates.krwText(g.krw) : '')); });
    L.push('');
    L.push('[분류별 소계]');
    if (!d.cats.length) L.push('· 분류별 내역이 없어요');
    d.cats.forEach((c) => { L.push('· ' + c.cat + ': ' + S.totalsText(c.totals, ' · ') + ' (' + c.count + '건)' + ((c.krw && c.totals.some((x) => x.cur !== 'KRW')) ? ' ' + FT.Rates.krwText(c.krw) : '')); });
    L.push('');
    L.push('※ 항목에 적어 둔 환율 메모가 있으면 그 환율, 없으면 그 날(최근) 환율로 원화를 함께 계산했어요. 적어 둔 외화 금액은 그대로예요.');
    if (summaryRateNote()) L.push('환율 기준: ' + summaryRateNote());
    return L.join('\n');
  }
  async function copyToClipboard(txt) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(txt); return true; }
    } catch (e) { /* fallback */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = txt; ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.left = '-9999px'; ta.style.top = '0';
      document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, ta.value.length);
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }
  function openSummary() {
    const t = trip(); if (!t) return;
    if (FT.Rates) FT.Rates.ensure();
    let unsub = null;
    const sh = FT.UI.openSheet({
      kicker: '🧾 정산 요약 · ' + t.title,
      title: '여행 정산 한 장 요약',
      wide: true,
      onClose: function () { if (unsub) { try { unsub(); } catch (e) { /* ignore */ } unsub = null; } },
      body: '<div id="summaryBody">' + summaryHTML(t, summaryData(t)) + '</div>' +
        '<div class="sheet-foot trio no-print">' +
          '<button class="btn soft" type="button" id="sumBook">📖 추억 한 권</button>' +
          '<button class="btn soft" type="button" id="sumCopy">📋 복사</button>' +
          '<button class="btn primary" type="button" id="sumPrint">🖨️ 인쇄 · PDF</button>' +
        '</div>'
    });
    function refreshBody() {
      const box = sh.body.querySelector('#summaryBody');
      if (box) box.innerHTML = summaryHTML(t, summaryData(t));
    }
    if (FT.Rates) unsub = FT.Rates.subscribe(refreshBody);
    document.body.setAttribute('data-print', 'summary');
    sh.wrap.addEventListener('click', (e) => { if (e.target === sh.wrap) document.body.removeAttribute('data-print'); });
    sh.sheet.querySelector('.sheet-close').addEventListener('click', () => document.body.removeAttribute('data-print'));
    const origClose = sh.close;
    sh.close = function (r) { document.body.removeAttribute('data-print'); origClose(r); };
    sh.body.addEventListener('click', async (e) => {
      if (e.target.closest('#sumBook')) {
        sh.close();
        if (FT.Book && FT.Book.open) FT.Book.open('family');
        else FT.UI.toast('지금은 열 수 없어요');
        return;
      }
      if (e.target.closest('#sumCopy')) {
        const ok = await copyToClipboard(summaryText(t, summaryData(t)));
        FT.UI.toast(ok ? '정산 요약을 텍스트로 복사했어요' : '복사하지 못했어요 — 화면에서 길게 눌러 복사해 주세요');
        return;
      }
      if (e.target.closest('#sumPrint')) {
        try { window.print(); } catch (err) { FT.UI.toast('인쇄 창을 열지 못했어요'); }
      }
    });
  }

  /* ------------------------------------------------ 분류/구매처 편집 */
  function openCatManager(kind) {
    const t = trip();
    const key = kind === 'expense' ? 'expenseCats' : kind === 'packing' ? 'packingCats' : 'stores';
    const title = kind === 'expense' ? '경비 분류 편집' : kind === 'packing' ? '짐 분류 편집' : '구매처 편집';
    const kicker = kind === 'expense' ? '💰 경비 분류' : kind === 'packing' ? '🎒 짐 분류' : '🛍️ 구매처';
    let editingName = null;
    const sh = FT.UI.openSheet({ kicker: kicker, title: title, body: '<div id="catMgr"></div>' });

    function draw() {
      const list = t[key];
      const rows = list.map((name, i) =>
        '<div class="cat-row" data-i="' + i + '">' +
          (editingName === name
            ? '<input type="text" maxlength="16" value="' + esc(name) + '" aria-label="이름 고치기">' +
              '<button type="button" data-c="ok">확인</button><button type="button" data-c="cancel">취소</button>'
            : '<span class="cat-name">' + esc(name) + '</span><button type="button" data-c="ren">✎ 이름 고치기</button><button type="button" data-c="del">🗑</button>') +
        '</div>').join('');
      sh.body.querySelector('#catMgr').innerHTML =
        '<div class="cat-list">' + rows + '</div>' +
        '<div class="field" style="margin-top:10px"><span>새 ' + (kind === 'store' ? '구매처' : '분류') + ' 추가</span>' +
          '<div style="display:flex;gap:6px"><input class="input" id="catNew" maxlength="16" placeholder="예: ' + (kind === 'expense' ? '간식 · 기념품' : kind === 'packing' ? '전자기기 · 상비약' : '스타벅스 · 편의점') + '" style="flex:1"><button class="btn soft sm" type="button" id="catAdd" style="width:70px;flex:none">추가</button></div></div>' +
        '<div class="note-box">' + (kind === 'store' ? '구매처' : '분류') + '를 지우면 그 안의 항목은 맨 첫 번째 ' + (kind === 'store' ? '구매처' : '분류') + '로 옮겨져요.</div>' +
        '<div class="sheet-foot"><button class="btn primary" type="button" id="catDone">완료</button></div>';
    }
    sh.body.addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b || !sh.body.contains(b)) return;
      if (b.id === 'catDone') { sh.close(); return; }
      if (b.id === 'catAdd') {
        const inp = sh.body.querySelector('#catNew');
        const v = inp.value.trim();
        if (!v) { FT.UI.toast('이름을 넣어 주세요'); return; }
        if (!S.addCategory(t, kind, v)) { FT.UI.toast('이미 있는 이름이에요'); return; }
        draw();
        return;
      }
      const row = b.closest('.cat-row');
      if (!row) return;
      const i = Number(row.getAttribute('data-i'));
      const name = t[key][i];
      const c = b.getAttribute('data-c');
      if (c === 'ren') { editingName = name; draw(); const inp = sh.body.querySelector('.cat-row input'); if (inp) { inp.focus(); inp.select(); } return; }
      if (c === 'cancel') { editingName = null; draw(); return; }
      if (c === 'ok') {
        const inp = row.querySelector('input');
        const v = inp.value.trim();
        if (!v || v === name) { editingName = null; draw(); return; }
        if (!S.renameCategory(t, kind, name, v)) { FT.UI.toast('이미 있는 이름이에요'); return; }
        editingName = null; draw();
        return;
      }
      if (c === 'del') {
        if (t[key].length <= 1) { FT.UI.toast('하나 이상은 남아 있어야 해요'); return; }
        const ok = await FT.UI.confirm({ title: '「' + name + '」을(를) 지울까요?', message: '이 안의 항목은 「' + t[key].filter((x) => x !== name)[0] + '」로 옮겨져요.', okLabel: '지우기', danger: true });
        if (!ok) return;
        S.deleteCategory(t, kind, name);
        draw();
        return;
      }
    });
    draw();
  }

  /* ------------------------------------------------ 짐 항목 추가/수정 */
  function openPackingForm(itemId) {
    const t = trip();
    const p = itemId ? t.packing.find((x) => x.id === itemId) : null;
    const editing = !!p;
    const base = p || { cat: ui().packCat, text: '', note: '', done: false };
    const catOpts = t.packingCats.map((c) => '<option value="' + esc(c) + '"' + (c === base.cat ? ' selected' : '') + '>' + esc(c) + '</option>').join('');
    const sh = FT.UI.openSheet({
      kicker: editing ? '✎ 짐 항목 고치기' : '🎒 짐 항목 추가',
      title: editing ? '짐 항목 고치기' : '무엇을 챙길까요?',
      body: '' +
        '<label class="field"><span>항목 이름</span><input class="input" id="pkText" maxlength="40" placeholder="예: 아이 속옷 8장" value="' + esc(base.text) + '"></label>' +
        '<div class="row2">' +
          '<label class="field"><span>분류</span><select class="input" id="pkCat">' + catOpts + '</select></label>' +
          '<label class="field"><span>짧은 메모 (선택)</span><input class="input" id="pkNote" maxlength="16" placeholder="예: 필수 · 입고 가요" value="' + esc(base.note) + '"></label>' +
        '</div>' +
        (editing
          ? '<div class="sheet-foot">' +
            '<button class="btn primary" type="button" id="pkSave">저장</button>' +
            '<button class="btn ghost" type="button" id="pkCancel">취소</button>' +
            '</div>'
          : '<div class="sheet-foot split">' +
            '<button class="btn soft" type="button" id="pkMore">저장 후 계속 추가</button>' +
            '<button class="btn primary" type="button" id="pkSave">추가하기</button>' +
            '</div>')
    });
    const $ = (s) => sh.body.querySelector(s);
    if (editing) $('#pkCancel').addEventListener('click', () => sh.close());
    function saveOne(more) {
      const text = $('#pkText').value.trim();
      const cat = $('#pkCat').value;
      const note = $('#pkNote').value.trim();
      if (!text) { FT.UI.toast('항목 이름을 넣어 주세요'); return; }
      if (editing) S.updatePacking(t, p.id, { text: text, cat: cat, note: note });
      else S.addPacking(t, { text: text, cat: cat, note: note, done: false });
      ui().packCat = cat;
      if (more) {
        $('#pkText').value = ''; $('#pkNote').value = '';
        $('#pkText').focus();
        FT.UI.toast('짐 항목을 추가했어요 · 계속 추가할 수 있어요');
        return;
      }
      sh.close();
      FT.UI.toast(editing ? '짐 항목을 고쳤어요' : '짐 항목을 추가했어요');
    }
    $('#pkSave').addEventListener('click', () => saveOne(false));
    if (!editing) $('#pkMore').addEventListener('click', () => saveOne(true));
    if (editing) {
      const delBtn = document.createElement('button');
      delBtn.className = 'btn danger sm'; delBtn.type = 'button'; delBtn.textContent = '이 항목 지우기'; delBtn.style.marginTop = '9px';
      delBtn.addEventListener('click', async () => {
        const ok = await FT.UI.confirm({ title: '짐 항목을 지울까요?', message: '「' + p.text + '」', okLabel: '지우기', danger: true });
        if (!ok) return;
        S.deletePacking(t, p.id); sh.close(); FT.UI.toast('짐 항목을 지웠어요');
      });
      sh.body.querySelector('.sheet-foot').parentNode.insertBefore(delBtn, sh.body.querySelector('.sheet-foot'));
    }
  }

  /* ------------------------------------------------ 이전 여행 짐 목록 불러오기 */
  function openLoadPrevPacking() {
    const t = trip();
    const others = S.state().trips.filter((x) => x.id !== t.id && x.packing.length);
    const rows = others.map((x) =>
      '<div class="trip-item">' +
        '<span class="ti-ico">' + (x.kind === 'domestic' ? '🚗' : '✈️') + '</span>' +
        '<span class="ti-txt"><b>' + esc(x.title) + '</b><small>짐 ' + x.packing.length + '개 · ' + esc(S.rangeLabel(x)) + '</small></span>' +
        '<button class="btn soft sm" style="width:auto;padding:0 12px;flex:none" type="button" data-load="' + x.id + '">불러오기</button>' +
      '</div>').join('');
    const sh = FT.UI.openSheet({
      kicker: '🧳 이전 여행에서 가져오기',
      title: '어느 여행의 짐 목록을 불러올까요?',
      body: (others.length ? '<div class="trip-list">' + rows + '</div>' : '<div class="empty-line">불러올 다른 여행이 없어요.<br>새 여행을 만들면 그 여행의 짐 목록을 여기서 불러올 수 있어요.</div>') +
        '<div class="note-box">지금 여행에 없는 항목만 새로 추가해요 (이미 있는 항목은 그대로). 불러온 뒤에도 자유롭게 고치고 더하고 지울 수 있어요.</div>' +
        '<div class="sheet-foot"><button class="btn ghost" type="button" id="lpClose">닫기</button></div>'
    });
    sh.body.querySelector('#lpClose').addEventListener('click', () => sh.close());
    sh.body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-load]');
      if (!b) return;
      const n = S.copyPackingFrom(t, b.getAttribute('data-load'));
      sh.close();
      FT.UI.toast(n > 0 ? n + '개 항목을 불러왔어요 · 자유롭게 고치고 더할 수 있어요' : '이미 있는 항목이라 새로 추가된 게 없어요', { ms: 3600 });
    });
  }

  /* ------------------------------------------------ 쇼핑 상품 직접 추가/수정 */
  function openShopForm(itemId, opts) {
    const t = trip();
    const s0 = itemId ? t.shopping.find((x) => x.id === itemId) : null;
    const editing = !!s0;
    const domestic = t.kind === 'domestic';
    const base = s0 || Object.assign({ store: ui().store, nameOrig: '', nameKo: '', price: '', cur: defaultCur(t), memo: '' }, opts || {});
    const storeOpts = t.stores.map((s) => '<option value="' + esc(s) + '"' + (s === base.store ? ' selected' : '') + '>' + esc(s) + '</option>').join('');
    const sh = FT.UI.openSheet({
      kicker: editing ? '✎ 상품 고치기' : '🛍️ 상품 직접 추가',
      title: editing ? '상품 고치기' : '살 것을 직접 넣어요',
      body: '' +
        (!domestic ? '<label class="field"><span>원문 상품명 (해외 상품 그대로 · 선택)</span><input class="input" id="shOrig" maxlength="60" placeholder="예: ピカチュウ キーホルダー" value="' + esc(base.nameOrig) + '"></label>' : '') +
        '<label class="field"><span>' + (domestic ? '상품명' : '우리말 상품명') + ' (필수)</span><input class="input" id="shKo" maxlength="40" placeholder="예: 피카츄 키링" value="' + esc(base.nameKo) + '"></label>' +
        '<div class="row2">' +
          '<label class="field"><span>가격 (선택)</span><input class="input" id="shPrice" inputmode="decimal" placeholder="예: 1320" value="' + (base.price === '' || base.price == null ? '' : esc(String(base.price))) + '"></label>' +
          '<label class="field"><span>통화</span><select class="input" id="shCur">' + currencyOptions(base.cur) + '</select></label>' +
        '</div>' +
        '<label class="field"><span>구매처</span><select class="input" id="shStore">' + storeOpts + '</select></label>' +
        '<label class="field"><span>짧은 메모 (선택)</span><input class="input" id="shMemo" maxlength="40" placeholder="예: 3층 캐릭터 코너" value="' + esc(base.memo) + '"></label>' +
        (editing ? '<button class="btn danger sm" type="button" id="shDel" style="margin-top:9px">이 상품 지우기</button>' : '') +
        (editing
          ? '<div class="sheet-foot">' +
            '<button class="btn primary" type="button" id="shSave">저장</button>' +
            '<button class="btn ghost" type="button" id="shCancel">취소</button>' +
            '</div>'
          : '<div class="sheet-foot split">' +
            '<button class="btn soft" type="button" id="shMore">저장 후 계속 추가</button>' +
            '<button class="btn primary" type="button" id="shSave">추가하기</button>' +
            '</div>'),
      onClose: opts && opts.onClose ? opts.onClose : null
    });
    const $ = (q) => sh.body.querySelector(q);
    if (editing) $('#shCancel').addEventListener('click', () => sh.close());
    function saveOne(more) {
      const nameKo = $('#shKo').value.trim();
      if (!nameKo) { FT.UI.toast('상품명을 넣어 주세요'); return; }
      const priceRaw = $('#shPrice').value.replace(/[,\s₩¥$€₫]/g, '');
      const price = priceRaw === '' ? null : Number(priceRaw);
      if (price !== null && (isNaN(price) || price < 0)) { FT.UI.toast('가격은 숫자로 넣어 주세요'); return; }
      const data = {
        store: $('#shStore').value, nameOrig: domestic ? '' : $('#shOrig').value.trim(), nameKo: nameKo,
        price: price, cur: $('#shCur').value, memo: $('#shMemo').value.trim()
      };
      ui().store = data.store;
      ui().shopAll = true;
      ui().shopView = 'wish';
      if (editing) S.updateShopping(t, s0.id, data);
      else S.addShopping(t, Object.assign({ captureId: opts && opts.captureId ? opts.captureId : null, captureSrc: null }, data));
      if (more) {
        if ($('#shOrig')) $('#shOrig').value = '';
        $('#shKo').value = ''; $('#shPrice').value = ''; $('#shMemo').value = '';
        $('#shKo').focus();
        FT.UI.toast('상품을 추가했어요 · 계속 추가할 수 있어요');
        return;
      }
      if (opts && opts.onClose) opts.onClose(true);
      sh.close();
      FT.UI.toast(editing ? '상품 정보를 고쳤어요' : '상품을 추가했어요');
    }
    $('#shSave').addEventListener('click', () => saveOne(false));
    if (!editing) $('#shMore').addEventListener('click', () => saveOne(true));
    if (editing) {
      $('#shDel').addEventListener('click', async () => {
        const ok = await FT.UI.confirm({ title: '상품을 지울까요?', message: '「' + s0.nameKo + '」' + (s0.captureId ? ' · 보관한 캡쳐도 함께 지워져요' : ''), okLabel: '지우기', danger: true });
        if (!ok) return;
        if (s0.captureId) { try { await FT.Photos.deleteCapture(s0.captureId); } catch (e) { /* ignore */ } }
        S.deleteShopping(t, s0.id); sh.close(); FT.UI.toast('상품을 지웠어요');
      });
    }
  }

  /* v1.8.0-r5 — 📸 AI 시트를 못 여는 경우에만 쓰는 최소 안내 (예전 중복 캡처 분석 흐름은 걷어냄) */
  function shoppingCaptureFallback() {
    const t = trip();
    if (!FT.AI.hasKey()) {
      FT.UI.toast('먼저 설정(⚙️)에서 Gemini API 키를 넣어 주세요');
      openSettingsHint();
      return;
    }
    if (!t) return;
    openShopForm(null);
  }

  /* ------------------------------------------------ 영수증 인식 (Gemini) */
  async function receiptCapture() {
    const t = trip();
    if (!FT.AI.hasKey()) {
      FT.UI.toast('먼저 설정(⚙️)에서 Gemini API 키를 넣어 주세요');
      openSettingsHint();
      return;
    }
    const files = await FT.UI.pickFiles({ accept: 'image/*', multiple: false, capture: 'environment' });
    if (!files.length) return;
    FT.UI.toast('영수증을 읽는 중… (잠시만요)');
    try {
      const img = await FT.Photos.fileToAiParts(files[0]);   // Gemini에 보낼 JPEG (긴 세로 캡처는 위→아래 조각으로)
      const r = await FT.AI.recognizeReceipt({
        dataUrls: img.dataUrls,
        tripYear: String(t.start || '').slice(0, 4) || String(new Date().getFullYear()),
        categories: t.expenseCats.concat(['쇼핑', '기타'])
      });
      openReceiptPreview(t, r);
    } catch (e) {
      FT.UI.toast((e && e.message) || '영수증을 읽지 못했어요', { ms: 5600, cls: 'err' });
    }
  }

  function openReceiptPreview(t, r) {
    const abroad = t.kind !== 'domestic';
    const cats = t.expenseCats.concat(['쇼핑', '기타'].filter((c) => !t.expenseCats.includes(c)));
    const cat = cats.includes(r.category) ? r.category : (cats.includes(ui().expCat) ? ui().expCat : cats[0]);
    const dateVal = /^\d{4}-\d{2}-\d{2}$/.test(r.date || '') ? r.date : safeDay(t);
    const cur = r.currency || defaultCur(t);
    const catOpts = cats.map((c) => '<option value="' + esc(c) + '"' + (c === cat ? ' selected' : '') + '>' + esc(c) + '</option>').join('');
    const sh = FT.UI.openSheet({
      kicker: '📷 영수증 인식 결과 (Gemini)',
      title: '이 영수증이 맞나요?',
      body: '' +
        '<label class="field"><span>가게 · 어디에 썼나요?</span><input class="input" id="rcName" maxlength="40" value="' + esc(r.store || '') + '" placeholder="예: 돈카츠 마이하마점"></label>' +
        '<div class="row2">' +
          '<label class="field"><span>합계 금액</span><input class="input" id="rcAmount" inputmode="decimal" placeholder="예: 3150" value="' + (r.total == null ? '' : esc(String(r.total))) + '"></label>' +
          '<label class="field"><span>통화</span><select class="input" id="rcCur">' + currencyOptions(cur) + '</select></label>' +
        '</div>' +
        '<div class="row2">' +
          '<div class="field"><span>결제 수단</span><div class="seg sm" id="rcPay">' +
            '<button type="button" data-v="cash" class="on">💵 현금</button>' +
            '<button type="button" data-v="card">💳 카드</button></div></div>' +
          '<div class="field"><span>지출 구분</span><div class="seg sm" id="rcBudget">' +
            '<button type="button" data-v="family" class="' + (ui().expScope !== 'kid' ? 'on' : '') + '">가족 경비</button>' +
            '<button type="button" data-v="kid" class="' + (ui().expScope === 'kid' ? 'on' : '') + '">아이 용돈</button></div></div>' +
        '</div>' +
        '<div class="row2">' +
          '<label class="field"><span>분류</span><select class="input" id="rcCat">' + catOpts + '</select></label>' +
          '<label class="field"><span>날짜</span><input class="input" type="date" id="rcDate" value="' + esc(dateVal) + '"></label>' +
        '</div>' +
        '<label class="field"><span>짧은 메모</span><input class="input" id="rcMemo" maxlength="40" value="' + esc(r.memo || '') + '"></label>' +
        (abroad ? '<label class="field"><span>환율 메모 (선택)</span><input class="input" id="rcRate" maxlength="30" placeholder="' + esc(rateMemoPlaceholder(cur)) + '"><small class="hint">직접 적는 메모예요 · 자동으로 환산하지 않아요</small></label>' : '') +
        '<div class="note-box">영수증 사진은 Gemini로 읽기만 하고 <b>어디에도 저장하지 않아요</b>. 가족 여행 사진과는 상관없어요.</div>' +
        '<div class="sheet-foot">' +
          '<button class="btn primary" type="button" id="rcSave">이 경비 저장하기</button>' +
          '<button class="btn ghost" type="button" id="rcCancel">취소</button>' +
        '</div>'
    });
    const $ = (q) => sh.body.querySelector(q);
    let pay = 'cash';
    let budget = ui().expScope === 'kid' ? 'kid' : 'family';
    $('#rcPay').addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      pay = b.getAttribute('data-v');
      sh.body.querySelectorAll('#rcPay button').forEach((x) => x.classList.toggle('on', x === b));
    });
    $('#rcBudget').addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      budget = b.getAttribute('data-v') === 'kid' ? 'kid' : 'family';
      sh.body.querySelectorAll('#rcBudget button').forEach((x) => x.classList.toggle('on', x === b));
    });
    $('#rcCancel').addEventListener('click', () => sh.close());
    $('#rcSave').addEventListener('click', () => {
      const name = $('#rcName').value.trim();
      const amtRaw = $('#rcAmount').value.replace(/[,\s₩¥$€₫]/g, '');
      const amount = Number(amtRaw);
      if (!name) { FT.UI.toast('가게 이름을 넣어 주세요'); return; }
      if (amtRaw === '' || isNaN(amount) || amount < 0) { FT.UI.toast('금액을 숫자로 넣어 주세요'); return; }
      const data = {
        name: name, amount: amount, cur: $('#rcCur').value, pay: pay, budget: budget,
        cat: $('#rcCat').value, date: $('#rcDate').value || safeDay(t), memo: $('#rcMemo').value.trim()
      };
      if (abroad && $('#rcRate')) data.rateMemo = $('#rcRate').value.trim();
      S.addExpense(t, data);
      ui().expCat = data.cat; ui().lastCur = data.cur; ui().lastCat = data.cat;
      if (ui().expScope !== 'all' && ui().expScope !== data.budget) ui().expScope = data.budget;
      sh.close();
      FT.UI.toast('영수증을 ' + (data.budget === 'kid' ? '아이 용돈 · ' : '') + data.cat + ' 경비로 저장했어요');
      if (ui().tab !== 'expense') { ui().tab = 'expense'; FT.App.render(); }
    });
  }

  function openSettingsHint() {
    const ok = window.confirm ? true : true;
    // 설정 창을 바로 열어 키를 넣을 수 있게
    FT.Actions['open-settings']();
  }

  /* ========================================================== v1.3.0 하루 통째 ⇄ 날 바꾸기 */
  function openSwapSheet() {
    const t = trip(); const day = ui().day;
    const others = t.days.filter((d) => d !== day);
    const rows = others.map((d) => {
      const n = S.dayItems(t, d).length;
      const lab = (t.dayLabels && t.dayLabels[d]) || '';
      const diary = (t.diaries && t.diaries[d]) || '';
      const photos = (t.diaryPhotos && t.diaryPhotos[d]) || [];
      const bits = ['일정 ' + n + '곳'];
      if (lab) bits.push('🏷 ' + lab);
      if (diary.trim()) bits.push('📔 일지');
      if (photos.length) bits.push('📷 사진 ' + photos.length + '장');
      return '<button class="swap-row" type="button" data-swap-pick="' + d + '">' +
        '<span class="sw-date"><b>' + S.shortDate(d) + '</b><i>' + S.weekdayOf(d) + '</i></span>' +
        '<span class="sw-info"><b>' + esc(lab || S.dayLabel(t, d) || '이름 없음') + '</b><small>' + esc(bits.join(' · ')) + '</small></span>' +
        '<span class="sw-go">⇄</span></button>';
    }).join('');
    const sh = FT.UI.openSheet({
      kicker: '⇄ 하루 통째 날 바꾸기',
      title: S.dateWithWeek(day) + '을 어느 날과 바꿀까요?',
      body: '<div class="note-box">선택한 날과 고른 날의 <b>일정 · 날짜 이름 · 여행일지 · 일지 사진</b>이 서로 자리를 바꿔요. (경비·숙소는 그대로)</div>' +
        (others.length ? '<div class="swap-list">' + rows + '</div>' : '<div class="empty-line" style="margin-top:8px">바꿀 수 있는 다른 날이 없어요.</div>') +
        '<div class="sheet-foot"><button class="btn ghost" type="button" id="swCancel">닫기</button></div>'
    });
    sh.body.querySelector('#swCancel').addEventListener('click', () => sh.close());
    sh.body.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-swap-pick]');
      if (!b) return;
      const target = b.getAttribute('data-swap-pick');
      const aN = S.dayItems(t, day).length, bN = S.dayItems(t, target).length;
      const ok = await FT.UI.confirm({
        kicker: '⇄ 날 바꾸기',
        title: S.shortDate(day) + '(' + S.weekdayOf(day) + ') ↔ ' + S.shortDate(target) + '(' + S.weekdayOf(target) + ') 하루를 통째로 바꿀까요?',
        message: '<b>' + esc(S.dateWithWeek(day)) + '</b> (일정 ' + aN + '곳) ↔ <b>' + esc(S.dateWithWeek(target)) + '</b> (일정 ' + bN + '곳)<br>두 날의 일정·날짜 이름·여행일지·일지 사진이 함께 서로 바뀌어요. 경비와 숙소는 날짜 그대로 남아요.',
        okLabel: '통째로 바꾸기'
      });
      if (!ok) return;
      saveDiaryFromDom(day);
      const done = S.swapDays(t, day, target);
      if (!done) { FT.UI.toast('바꾸지 못했어요'); return; }
      sh.close();
      FT.UI.toast(S.shortDate(day) + '(' + S.weekdayOf(day) + ') ↔ ' + S.shortDate(target) + '(' + S.weekdayOf(target) + ') 하루를 통째로 바꿨어요', { ms: 3200 });
    });
  }

  /* ========================================================== v1.12.0-r1 🚕 택시 보기 · 📋 입국서류 */
  let taxiEl = null;
  function onTaxiKey(e) { if (e.key === 'Escape') closeStayTaxi(); }
  function closeStayTaxi() {
    if (taxiEl && taxiEl.parentNode) taxiEl.parentNode.removeChild(taxiEl);
    taxiEl = null;
    document.removeEventListener('keydown', onTaxiKey);
    document.body.classList.remove('taxi-lock');
  }
  /* 값이 비어 있을 때 조용히 숙소 주소 입력으로 안내 */
  function openStayAddressGuide(st, kind) {
    const taxi = kind === 'taxi';
    const sh = FT.UI.openSheet({
      kicker: '🏨 ' + (taxi ? '택시용 주소' : '입국서류 정보'),
      title: taxi ? '택시용 주소가 아직 없어요' : '입국서류 정보가 아직 없어요',
      body: '<div class="note-box">' + (taxi
          ? '현지어 주소를 넣으면 택시 기사님께 <b>큰 글씨</b>로 보여 줄 수 있어요. 없으면 영문 주소 → 위치 순서로 보여 줘요.'
          : '우편번호 · 영문 주소 · 전화번호를 넣으면 입국신고서에 <b>바로 복사</b>할 수 있어요.') + '</div>' +
        '<div class="sheet-foot">' +
          '<button class="btn primary" type="button" id="stayGuideEdit">기간별 숙소 관리에서 주소 입력</button>' +
          '<button class="btn ghost" type="button" id="stayGuideClose">닫기</button>' +
        '</div>'
    });
    sh.body.querySelector('#stayGuideEdit').addEventListener('click', () => { FT.UI.closeAllSheets(); openStayForm(st); });
    sh.body.querySelector('#stayGuideClose').addEventListener('click', () => sh.close());
  }
  /* 🚕 택시 기사님께 핸드폰 화면을 그대로 보여 주는 전체 화면 — 흰 바탕 · 진한 글씨 고대비
     v1.12.0-r3 — 나라별 현지 언어 12종 자동 판별 + 위쪽 칩으로 1탭 변경 (고른 언어는 숙소에 기억) */
  function openStayTaxi(st) {
    if (!st) return;
    const t = trip();
    const name = String(st.name || '').trim();
    const addrJa = String(st.addressJa || '').trim();
    const addrEn = String(st.addressEn || '').trim();
    const place = String(st.place || '').trim();
    const address = addrJa || addrEn || place;
    if (!address) { openStayAddressGuide(st, 'taxi'); return; }
    const postal = S.stayPostal ? S.stayPostal(st) : String(st.postalCode || '').trim();
    const phone = String(st.phone || '').trim();
    const info = S.taxiLangInfo(S.detectTaxiLang(t, st));
    const addrLang = S.taxiScriptLang(address, true) || info.code;
    const nameLang = S.taxiScriptLang(name, true) || info.code;
    closeStayTaxi();
    const el = document.createElement('div');
    el.className = 'taxi-screen';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', name + ' 택시 기사님께 보여 줄 주소');
    const chips = S.TAXI_LANGS.map((l) =>
      '<button class="taxi-lang' + (l.code === info.code ? ' active' : '') + '" type="button" role="tab" data-taxi-lang="' + esc(l.code) + '" aria-selected="' + (l.code === info.code ? 'true' : 'false') + '" aria-label="' + esc(l.label + ' · ' + l.native) + '">' +
        '<span class="tl-flag" aria-hidden="true">' + l.flag + '</span>' + esc(l.label) + '</button>'
    ).join('');
    el.innerHTML =
      '<div class="taxi-top">' +
        '<span class="taxi-kick">🚕 택시 기사님께 보여 주세요</span>' +
        '<button class="taxi-close" type="button" aria-label="닫기" data-taxi="close">✕</button>' +
      '</div>' +
      '<div class="taxi-langs" role="tablist" aria-label="안내 문구 언어">' + chips + '</div>' +
      '<div class="taxi-body"><div class="taxi-inner">' +
        '<div class="taxi-phrase" id="taxiPhrase" lang="' + esc(info.code) + '">' + esc(info.phrase) + '</div>' +
        '<div class="taxi-phrase-ko">이 호텔로 가 주세요</div>' +
        '<div class="taxi-name" lang="' + esc(nameLang) + '">' + esc(name) + '</div>' +
        '<div class="taxi-rule" aria-hidden="true"></div>' +
        '<div class="taxi-addr" lang="' + esc(addrLang) + '">' + esc(address) + '</div>' +
        (postal ? '<div class="taxi-postal" lang="' + esc(addrLang) + '">' + (addrLang === 'ja' ? '〒 ' : '') + esc(postal) + '</div>' : '') +
        (phone ? '<div class="taxi-phone">☎ ' + esc(phone) + '</div>' : '') +
      '</div></div>' +
      '<div class="taxi-foot"><button class="taxi-done" type="button" data-taxi="close">닫기</button></div>';
    function pickLang(code) {
      const next = S.taxiLangInfo(code);
      const ph = el.querySelector('#taxiPhrase');
      if (ph) { ph.textContent = next.phrase; ph.setAttribute('lang', next.code); }
      el.querySelectorAll('.taxi-lang').forEach((b) => {
        const on = b.getAttribute('data-taxi-lang') === next.code;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      /* 고른 언어를 이 숙소에 기억 (드라이브 동기화에도 함께 실린다) */
      if (t && st.id) S.updateStay(t, st.id, { taxiLang: next.code });
    }
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-taxi="close"]')) { closeStayTaxi(); return; }
      const chip = e.target.closest('[data-taxi-lang]');
      if (chip) pickLang(chip.getAttribute('data-taxi-lang'));
    });
    document.body.appendChild(el);
    document.body.classList.add('taxi-lock');
    document.addEventListener('keydown', onTaxiKey);
    taxiEl = el;
    const strip = el.querySelector('.taxi-langs');
    const act = strip && strip.querySelector('.taxi-lang.active');
    if (strip && act) {
      const sr = strip.getBoundingClientRect(), cr = act.getBoundingClientRect();
      strip.scrollLeft += (cr.left - sr.left) - (strip.clientWidth - cr.width) / 2;
    }
  }
  /* 📋 입국서류 — 호텔명 · 우편번호 · 영문 주소 · 전화번호를 줄별 복사 / 전체 복사 */
  function openStayEntry(st) {
    if (!st) return;
    const name = String(st.name || '').trim();
    const postal = S.stayPostal ? S.stayPostal(st) : String(st.postalCode || '').trim();
    const addrEn = String(st.addressEn || '').trim();
    const phone = String(st.phone || '').trim();
    if (!postal && !addrEn && !phone) { openStayAddressGuide(st, 'entry'); return; }
    const nameLang = /[\uAC00-\uD7A3]/.test(name) ? 'ko' : 'ja';
    const rows = [
      { key: 'name', ico: '🏨', label: '호텔명', val: name, lang: nameLang },
      { key: 'postal', ico: '✉️', label: '우편번호', val: postal, lang: '' },
      { key: 'addrEn', ico: '🌍', label: '영문 주소', val: addrEn, lang: 'en' },
      { key: 'phone', ico: '☎', label: '전화번호', val: phone, lang: '' }
    ];
    const byKey = {};
    rows.forEach((r) => { byKey[r.key] = r; });
    const missing = rows.some((r) => !r.val);
    const allText = rows.filter((r) => r.val).map((r) => r.label + ': ' + r.val).join('\n');
    const rowsHTML = rows.map((r) => {
      const has = !!r.val;
      return '<div class="entry-row' + (has ? '' : ' empty') + '" data-row="' + r.key + '">' +
        '<span class="entry-ico" aria-hidden="true">' + r.ico + '</span>' +
        '<div class="entry-tx"><small>' + r.label + '</small>' +
          (has
            ? '<b' + (r.lang ? ' lang="' + r.lang + '"' : '') + '>' + esc(r.val) + '</b>'
            : '<b class="none">비어 있음</b>') +
        '</div>' +
        (has ? '<button class="entry-copy" type="button" data-copy="' + r.key + '" aria-label="' + r.label + ' 복사">복사</button>' : '') +
      '</div>';
    }).join('');
    const sh = FT.UI.openSheet({
      kicker: '🛂 입국신고서',
      title: '📋 입국서류 정보',
      body: '<div class="entry-list">' + rowsHTML + '</div>' +
        (missing ? '<div class="entry-miss"><span>빠진 칸은 숙소 관리에서 넣을 수 있어요.</span><button class="entry-miss-btn" type="button" id="entryEdit">숙소 관리에서 주소 입력</button></div>' : '') +
        '<div class="sheet-foot">' +
          '<button class="btn primary" type="button" id="entryAll">📋 전체 복사</button>' +
          '<button class="btn ghost" type="button" id="entryClose">닫기</button>' +
        '</div>'
    });
    sh.body.addEventListener('click', async (e) => {
      const cp = e.target.closest('[data-copy]');
      if (cp) {
        const r = byKey[cp.getAttribute('data-copy')];
        if (!r || !r.val) return;
        const ok = await copyToClipboard(r.val);
        if (ok) {
          cp.textContent = '✓ 복사됨'; cp.classList.add('done');
          setTimeout(() => { if (cp.isConnected) { cp.textContent = '복사'; cp.classList.remove('done'); } }, 1500);
        } else {
          FT.UI.toast('복사하지 못했어요 · 칸을 길게 눌러 직접 복사해 주세요', { ms: 2600 });
        }
        return;
      }
      if (e.target.closest('#entryEdit')) { FT.UI.closeAllSheets(); openStayForm(st); return; }
      if (e.target.closest('#entryClose')) { sh.close(); }
    });
    const allBtn = sh.body.querySelector('#entryAll');
    if (allBtn) allBtn.addEventListener('click', async () => {
      const ok = await copyToClipboard(allText);
      if (ok) {
        allBtn.textContent = '✓ 전체 복사됨';
        FT.UI.toast('입국서류 정보를 전체 복사했어요', { ms: 1800 });
        setTimeout(() => { if (allBtn.isConnected) allBtn.textContent = '📋 전체 복사'; }, 1600);
      } else {
        FT.UI.toast('복사하지 못했어요 · 길게 눌러 직접 복사해 주세요', { ms: 2600 });
      }
    });
  }

  /* ========================================================== v1.3.0 기간별 숙소 관리 */
  function openStayManager() {
    const t = trip();
    const sh = FT.UI.openSheet({ kicker: '🏨 기간별 숙소', title: '숙소 관리', body: '<div id="stayMgr"></div>' });
    function draw() {
      const all = S.staysAll(t);
      const rows = all.map((s) => {
        /* v1.8.0-r1 — 📄 예약서 N 배지: 누르면 바로 PDF·이미지 열람 */
        const attN = Array.isArray(s.attachments) ? s.attachments.length : 0;
        /* v1.8.0-r7 — 구글지도 앱 주소(mapUrl)를 넣어 둔 숙소는 여기서 바로 열기 */
        const mapHref = S.stayMapLink(s);
        return '<div class="stay-item">' +
          '<span class="si-ico">🏨</span>' +
          '<span class="si-txt"><b>' + esc(s.name) + '</b><small>🗓 ' + esc(S.stayRangeText(s)) + '</small>' +
          ((s.place || s.memo) ? '<small class="si-memo">' + esc([s.place, s.memo].filter(Boolean).join(' · ')) + '</small>' : '') +
          '<span class="si-links">' +
            (mapHref ? '<a class="si-map" href="' + esc(mapHref) + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc(s.name) + ' 구글지도에서 열기">📍 지도</a>' : '') +
            /* v1.12.0-r1 — 숙소 관리 줄에서도 바로 🚕 택시 보기 · 📋 입국서류 (시트 안이라 data-st 로 직접 받는다) */
            '<button class="si-q taxi" type="button" data-st="taxi" data-id="' + esc(s.id) + '" aria-label="' + esc(s.name) + ' 택시 보기">🚕 택시</button>' +
            '<button class="si-q entry" type="button" data-st="entry" data-id="' + esc(s.id) + '" aria-label="' + esc(s.name) + ' 입국서류">📋 입국서류</button>' +
            (attN ? '<button class="si-att" type="button" data-st="att" data-id="' + s.id + '" aria-label="' + esc(s.name) + ' 예약서 ' + attN + '개 보기">📄 예약서 ' + attN + '</button>' : '') +
          '</span>' +
          '</span>' +
          '<button class="ti-btn" type="button" data-st="edit" data-id="' + s.id + '" aria-label="수정" title="수정">✏️</button>' +
          '<button class="ti-btn" type="button" data-st="del" data-id="' + s.id + '" aria-label="삭제" title="삭제">🗑</button>' +
        '</div>';
      }).join('');
      sh.body.querySelector('#stayMgr').innerHTML =
        (all.length ? '<div class="stay-list">' + rows + '</div>' : '<div class="empty-line">아직 숙소가 없어요.<br>아래 ＋ 숙소 추가로 기간별 숙소를 넣어 보세요.</div>') +
        '<div class="note-box">🌙 숙소는 <b>체크인 ~ 체크아웃 기간</b> 동안 그 날들의 일정 위에 요약 바가 보여요. 기간이 겹치지 않게 여러 곳을 넣어도 돼요.<br>🛂 우편번호·영문 주소·현지어 주소·전화번호를 넣어 두면 숙소 카드의 <b>🚕 택시 보기 · 📋 입국서류</b>에서 바로 써요.</div>' +
        '<div class="sheet-foot"><button class="btn primary" type="button" id="stayAdd">＋ 숙소 추가</button><button class="btn ghost" type="button" id="stayDone">닫기</button></div>';
    }
    sh.body.addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.id === 'stayDone') { sh.close(); return; }
      if (b.id === 'stayAdd') { sh.close(); openStayForm(null); return; }
      const act = b.getAttribute('data-st');
      const id = b.getAttribute('data-id');
      const st = t.stays.find((x) => x.id === id);
      if (!st) return;
      if (act === 'att') { FT.Attach.openViewer({ attachments: st.attachments, kicker: '🏨 숙소 예약서', title: st.name }); return; }
      if (act === 'taxi') { openStayTaxi(st); return; }
      if (act === 'entry') { openStayEntry(st); return; }
      if (act === 'edit') { sh.close(); openStayForm(st); return; }
      if (act === 'del') {
        const ok = await FT.UI.confirm({ title: '「' + st.name + '」 숙소를 지울까요?', message: S.stayRangeText(st) + ' 기간의 숙소예요.', okLabel: '지우기', danger: true });
        if (!ok) return;
        S.deleteStay(t, st.id);
        FT.UI.toast('숙소를 지웠어요');
        draw();
      }
    });
    draw();
  }

  function openStayForm(stay) {
    const t = trip();
    const editing = !!stay;
    const days = (t.days && t.days.length) ? t.days : [t.start || S.todayIso()];
    const today = ui().day && days.indexOf(ui().day) >= 0 ? ui().day : days[0];
    const tIdx = days.indexOf(today);
    const nextDay = days[Math.min(days.length - 1, Math.max(0, tIdx) + 1)] || today;
    const base = stay || { name: '', checkIn: today, checkOut: nextDay, place: '', mapUrl: '', memo: '', postalCode: '', addressEn: '', addressJa: '', phone: '', lat: null, lng: null, geoLabel: '' };
    /* v1.8.0-r7 — 숙소 모달: 미니 지도 피커 제거 · 구글지도 앱 주소(공유 링크) 입력 · 바로 열기 */
    const hasGeo = base.lat != null && base.lng != null && Number.isFinite(Number(base.lat)) && Number.isFinite(Number(base.lng));
    const baseMapUrl = S.normalizeStayMapInput((stay && stay.mapUrl) || '');
    /* v1.8.0-r1 — 📄 예약 확인서 파일(PDF · 이미지) 첨부 목록 (저장을 눌러야 반영) */
    let atts = (stay && Array.isArray(stay.attachments)) ? stay.attachments.slice() : [];
    const dayOpts = (sel) => days.map((d) => '<option value="' + d + '"' + (d === sel ? ' selected' : '') + '>' + S.dateWithWeek(d) + '</option>').join('');
    const sh = FT.UI.openSheet({
      kicker: editing ? '✏️ 숙소 수정' : '🏨 기간별 숙소 추가',
      title: editing ? '숙소 수정' : '어디에서 묵을까요?',
      body: '' +
        '<label class="field"><span>숙소 이름 (필수)</span><input class="input" id="stName" maxlength="40" placeholder="예: 하카타 엑셀 호텔" value="' + esc(base.name) + '"></label>' +
        '<div class="row2">' +
          '<label class="field"><span>체크인</span><select class="input" id="stIn">' + dayOpts(base.checkIn) + '</select></label>' +
          '<label class="field"><span>체크아웃</span><select class="input" id="stOut">' + dayOpts(base.checkOut) + '</select></label>' +
        '</div>' +
        '<label class="field"><span>위치 (선택)</span><input class="input" id="stPlace" maxlength="60" placeholder="예: 하카타역 지하철 1번 출구 앞" value="' + esc(base.place) + '"></label>' +
        /* v1.12.0-r3 — 🛂 입국서류 · 🚕 현지 택시용 주소 (모두 선택 입력) */
        '<div class="stay-addr-head"><span>🛂 입국서류 · 택시용 주소 (선택)</span><small>여행지 호텔 주소를 채워 두세요</small></div>' +
        '<div class="row2">' +
          '<label class="field"><span>우편번호</span><input class="input" id="stPostal" maxlength="12" autocomplete="off" placeholder="예: 160-0023 · 110 · 75001" value="' + esc(base.postalCode || '') + '"></label>' +
          '<label class="field"><span>호텔 전화번호</span><input class="input" id="stPhone" maxlength="24" inputmode="tel" autocomplete="off" placeholder="예: +81-3-5326-8609" value="' + esc(base.phone || '') + '"></label>' +
        '</div>' +
        '<label class="field"><span>영문 주소 <em>입국신고서용</em></span><input class="input" id="stAddrEn" maxlength="140" autocomplete="off" spellcheck="false" lang="en" placeholder="예: 4-1-9 Nishi-Shinjuku, Shinjuku-ku, Tokyo" value="' + esc(base.addressEn || '') + '"></label>' +
        '<label class="field"><span>현지어 주소 <em>택시 기사님께 보여 줘요</em></span><input class="input" id="stAddrJa" maxlength="140" autocomplete="off" placeholder="예: 東京都新宿区西新宿4-1-9 · 台北市… · 12 Rue de Rivoli" value="' + esc(base.addressJa || '') + '"></label>' +
        /* v1.8.0-r7 — 구글지도 앱 주소 입력칸 + 🗺️ 구글지도에서 열기 (미니 지도 피커는 뺐다) */
        '<label class="field"><span>구글지도 앱 주소 (선택)</span><input class="input" id="stMap" inputmode="url" autocomplete="off" spellcheck="false" placeholder="구글지도 앱 공유 링크(maps.app.goo.gl 등)를 붙여넣으세요" value="' + esc(baseMapUrl) + '"></label>' +
        '<div class="stay-map-tools">' +
          '<button class="btn soft sm stay-map-open" type="button" id="stMapOpen">🗺️ 구글지도에서 열기</button>' +
          '<span class="stay-map-tip">비워 두면 숙소 이름·현지어 주소·위치로 검색해요</span>' +
        '</div>' +
        '<div class="map-url-msg" id="stMapMsg" hidden></div>' +
        '<label class="field"><span>메모 (선택)</span><input class="input" id="stMemo" maxlength="60" placeholder="예: 조식 포함 · 7층 가족 트윈" value="' + esc(base.memo) + '"></label>' +
        FT.Attach.fieldHTML(atts) +
        (editing ? '<button class="btn danger sm" type="button" id="stDel" style="margin-top:9px">이 숙소 지우기</button>' : '') +
        (editing
          ? '<div class="sheet-foot">' +
            '<button class="btn primary" type="button" id="stSave">저장</button>' +
            '<button class="btn ghost" type="button" id="stCancel">취소</button>' +
            '</div>'
          : '<div class="sheet-foot split">' +
            '<button class="btn soft" type="button" id="stMore">저장 후 계속 추가</button>' +
            '<button class="btn primary" type="button" id="stSave">추가하기</button>' +
            '</div>')
    });
    const $ = (q) => sh.body.querySelector(q);
    /* v1.8.0-r1 — 📄 예약서 첨부 영역: 올리기 · 보기(바로 열람) · 지우기 */
    const attBox = sh.body.querySelector('[data-att-box]');
    function refreshAtts() { if (attBox) attBox.innerHTML = FT.Attach.listHTML(atts); }
    if (attBox) {
      attBox.addEventListener('click', (e) => {
        const v = e.target.closest('[data-att="view"]');
        if (v) {
          FT.Attach.openViewer({ attachments: atts, startId: v.getAttribute('data-id'), kicker: '📄 숙소 예약서', title: $('#stName').value.trim() || (editing ? stay.name : '숙소 예약서') });
          return;
        }
        const d = e.target.closest('[data-att="del"]');
        if (d) {
          const id = d.getAttribute('data-id');
          atts = atts.filter((x) => x.id !== id);
          refreshAtts();
          FT.UI.toast('예약서를 지웠어요 · 저장을 누르면 반영돼요', { ms: 2200 });
        }
      });
    }
    const attPick = sh.body.querySelector('[data-att-pick]');
    if (attPick) {
      attPick.addEventListener('click', async () => {
        const res = await FT.Attach.pickAndTake(atts);
        if (res.items.length) {
          atts = atts.concat(res.items);
          refreshAtts();
          FT.UI.toast('예약서 ' + res.items.length + '개를 올렸어요 · 저장을 누르면 반영돼요', { ms: 2400 });
        }
        if (res.errors.length) FT.UI.toast(res.errors[0], { ms: 4400 });
      });
    }
    if (editing) $('#stCancel').addEventListener('click', () => sh.close());
    /* ======================================================== v1.8.0-r7 🗺️ 구글지도 앱 주소 입력 · 바로 열기 */
    const geoMsg = $('#stMapMsg');
    const mapInput = $('#stMap');
    const mapOpenBtn = $('#stMapOpen');
    const placeInput = $('#stPlace');
    const addrJaInput = $('#stAddrJa');
    const nameInput = $('#stName');
    const basePlace = String((stay && stay.place) || '').trim();
    const baseName = String((stay && stay.name) || '').trim();

    function setGeoMsg(txt, cls) {
      if (!geoMsg) return;
      if (!txt) { geoMsg.hidden = true; geoMsg.textContent = ''; geoMsg.className = 'map-url-msg'; return; }
      geoMsg.hidden = false; geoMsg.textContent = txt;
      geoMsg.className = 'map-url-msg' + (cls ? ' ' + cls : '');
    }
    function fmtCoord(c) { return Number(c.lat).toFixed(5) + ', ' + Number(c.lng).toFixed(5); }
    function mapCoordsOf(raw) {
      const TM = FT.TravelMap || {};
      return (raw && TM.parseMapCoords) ? TM.parseMapCoords(raw) : null;
    }
    /* 입력값 → 저장할 mapUrl: 문구 속 https?:// URL만 뽑고 · 순수 좌표는 검색 주소로 · 나머지 글자는 검색어로 */
    function mapUrlFromInput(cleanField) {
      const raw = mapInput.value.trim();
      const norm = S.normalizeStayMapInput(raw);
      if (cleanField && norm && norm !== raw) mapInput.value = norm;
      return norm;
    }
    /* 안내: 단축 링크(maps.app.goo.gl · goo.gl · g.co)도 경고 없이 정상 연결(ok) */
    function refreshMapMsg(cleanField) {
      if (!mapInput.value.trim()) { setGeoMsg(''); return; }
      const norm = mapUrlFromInput(cleanField);
      if (/^https?:\/\//i.test(norm)) {
        const c = mapCoordsOf(norm);
        setGeoMsg(c
          ? '📍 구글지도 주소가 연결됐어요 · 좌표도 잡았어요 (' + fmtCoord(c) + ')'
          : '📍 구글지도 주소가 연결됐어요 · 숙소 카드에서 바로 열 수 있어요', 'ok');
        return;
      }
      setGeoMsg('검색어로 저장돼요 · 구글지도에서 공유 → 링크 복사한 주소를 붙여넣으면 바로 열려요', 'info');
    }
    /* 🗺️ 구글지도에서 열기 — 주소가 있으면 그 주소로, 비어 있으면 숙소 이름·위치로 검색 */
    function openGoogleMapsForStay() {
      const norm = mapUrlFromInput(false);
      /* v1.12.0-r1 — 검색할 때는 현지어 주소 → 위치 순서 */
      const placeQ = addrJaInput.value.trim() || placeInput.value.trim();
      let url = '';
      if (norm) {
        url = /^https?:\/\//i.test(norm)
          ? norm
          : S.mapsSearchLink([norm, placeQ, nameInput.value.trim()].filter(Boolean).join(' '));
      } else {
        const q = [nameInput.value.trim(), placeQ].filter(Boolean).join(' ');
        if (!q) { FT.UI.toast('숙소 이름이나 위치를 먼저 넣어 주세요'); return; }
        url = S.mapsSearchLink(q);
      }
      window.open(url, '_blank', 'noopener');
    }
    mapInput.addEventListener('input', () => refreshMapMsg(false));
    mapInput.addEventListener('change', () => refreshMapMsg(true));
    mapInput.addEventListener('blur', () => refreshMapMsg(true));
    mapOpenBtn.addEventListener('click', openGoogleMapsForStay);
    if (baseMapUrl) refreshMapMsg(false);

    function saveOne(more) {
      const name = $('#stName').value.trim();
      if (!name) { FT.UI.toast('숙소 이름을 넣어 주세요'); return; }
      const checkIn = $('#stIn').value, checkOut = $('#stOut').value;
      if (S.daysBetween(checkIn, checkOut) < 0) { FT.UI.toast('체크아웃은 체크인과 같거나 그 뒤여야 해요'); return; }
      refreshMapMsg(true);
      const place = placeInput.value.trim();
      const mapUrl = S.normalizeStayMapInput(mapInput.value);
      /* v1.8.0-r7 — 구글지도 주소에서 좌표가 잡히면 함께 저장. 이름·위치·주소가 그대로면 예전 좌표 유지,
         주소가 바뀌었는데 새 좌표를 못 뽑으면 낡은 lat/lng 는 비워 엉뚱한 핀이 남지 않게 한다 */
      let lat = null, lng = null, geoLabel = '';
      const c = mapCoordsOf(mapUrl);
      if (c) {
        lat = c.lat; lng = c.lng; geoLabel = '구글지도 주소에서 잡은 위치';
      } else if (editing && hasGeo && name === baseName && place === basePlace && mapUrl === baseMapUrl) {
        lat = Number(base.lat); lng = Number(base.lng); geoLabel = String(base.geoLabel || '').trim() || '저장된 위치';
      }
      const data = { name: name, checkIn: checkIn, checkOut: checkOut, place: place, mapUrl: mapUrl, memo: $('#stMemo').value.trim(),
        postalCode: $('#stPostal').value.trim(), addressEn: $('#stAddrEn').value.trim(), addressJa: $('#stAddrJa').value.trim(), phone: $('#stPhone').value.trim(),
        attachments: atts, lat: lat, lng: lng, geoLabel: geoLabel };
      ui().day = checkIn;
      if (editing) S.updateStay(t, stay.id, data);
      else S.addStay(t, data);
      if (more) {
        $('#stName').value = ''; $('#stPlace').value = ''; $('#stMap').value = ''; $('#stMemo').value = '';
        $('#stPostal').value = ''; $('#stAddrEn').value = ''; $('#stAddrJa').value = ''; $('#stPhone').value = '';
        atts = []; refreshAtts();
        setGeoMsg('');
        $('#stName').focus();
        FT.UI.toast('숙소를 추가했어요 · 계속 추가할 수 있어요');
        return;
      }
      sh.close();
      FT.UI.toast(editing ? '숙소를 수정했어요' : '숙소를 추가했어요');
    }
    $('#stSave').addEventListener('click', () => saveOne(false));
    if (!editing) $('#stMore').addEventListener('click', () => saveOne(true));
    if (editing) {
      $('#stDel').addEventListener('click', async () => {
        const ok = await FT.UI.confirm({ title: '「' + stay.name + '」 숙소를 지울까요?', message: S.stayRangeText(stay) + ' 기간의 숙소예요.', okLabel: '지우기', danger: true });
        if (!ok) return;
        S.deleteStay(t, stay.id); sh.close(); FT.UI.toast('숙소를 지웠어요');
      });
    }
  }

  /* ========================================================== v1.3.0 ✨ 추천 일정 (Gemini) */
  const REC_THEMES = [
    { k: '아이 동반', ico: '👨‍👩‍👧' }, { k: '맛집', ico: '🍜' }, { k: '쇼핑', ico: '🛍️' }, { k: '자연/공원', ico: '🌿' },
    { k: '실내', ico: '☔' }, { k: '체험/전시', ico: '🎡' }, { k: '인생샷', ico: '📸' }, { k: '카페', ico: '☕' }
  ];
  function recSlotOfTime(time) {
    const h = Number(String(time || '').slice(0, 2));
    if (!isFinite(h) || String(time || '').indexOf(':') < 0) return '';
    if (h < 12) return '오전';
    if (h < 18) return '오후';
    return '저녁';
  }
  function guessRegion(t) {
    const regs = S.visitedRegions(t).filter((r) => r && r.name);
    const foreign = regs.filter((r) => r.c && r.c !== 'KOR');
    if (foreign.length) {
      const c = S.countryByCode(foreign[0].c);
      return foreign[0].name + (c && c.n ? ', ' + (foreign[0].c === 'KOR' ? '한국' : c.n) : '');
    }
    if (regs.length) return regs[0].name + ', 대한민국';
    const fromTitle = String(t.title || '').replace(/^[\d.\s년월]+/, '').replace(/\s*가족\s*여행\s*$/, '').replace(/\s*여행\s*$/, '').trim();
    return fromTitle || String(t.title || '');
  }
  function periodLabelOf(start, end) {
    const a = S.parseIso(start), b = S.parseIso(end);
    if (!a) return '';
    const ay = a.getUTCFullYear(), am = a.getUTCMonth() + 1;
    if (!b) return ay + '년 ' + am + '월';
    const by = b.getUTCFullYear(), bm = b.getUTCMonth() + 1;
    if (ay === by && am === bm) return ay + '년 ' + am + '월';
    if (ay === by) return ay + '년 ' + am + '월 ~ ' + bm + '월';
    return ay + '년 ' + am + '월 ~ ' + by + '년 ' + bm + '월';
  }
  function periodShortOf(start) {
    const a = S.parseIso(start);
    return a ? (a.getUTCMonth() + 1) + '월' : '';
  }
  function periodRangeText(start, end) {
    const nights = Math.max(0, S.daysBetween(start, end));
    const nDays = nights + 1;
    if (nights === 0) return '당일 (' + S.shortDate(start) + ')';
    return nights + '박 ' + nDays + '일 (' + S.shortDate(start) + '~' + S.shortDate(end) + ')';
  }
  function existingPlaceTags(t) {
    const seen = [];
    (t.itinerary || []).forEach((it) => {
      const p = String(it.place || '').trim();
      if (p && seen.indexOf(p) < 0) seen.push(p);
    });
    return seen;
  }

  function openRecommendSheet() {
    const t = trip();
    const opts = {
      step: 1, region: guessRegion(t), periodLabel: periodLabelOf(t.start, t.end),
      start: t.start, end: t.end, themes: new Set(['아이 동반']), includeExisting: true, extra: '',
      results: [], loading: false, error: '', editField: null
    };
    const sh = FT.UI.openSheet({ kicker: '', title: '✨ 추천 일정', body: '<div id="recBody"></div>' });
    const body = sh.body.querySelector('#recBody');

    function tagChipsHTML() {
      const places = existingPlaceTags(t);
      if (!places.length) return '<span class="re-none">아직 넣은 일정이 없어요</span>';
      const cap = places.length > 3 ? 2 : 3;
      const shown = places.slice(0, cap).map((p) => '<span class="re-tag">' + esc(p.length > 7 ? p.slice(0, 7) + '…' : p) + ' 제외</span>').join('');
      const more = places.length > cap ? '<span class="re-tag more">+' + (places.length - cap) + '</span>' : '';
      return shown + more;
    }

    function step1HTML() {
      const editing = opts.editField;
      const fld = (key, ico, label, val) => {
        if (editing === key) {
          return '<div class="rec-fld wide editing"><span class="rf-k">' + ico + ' ' + label + '</span>' +
            '<input class="rf-input" id="recEditInput" maxlength="40" value="' + esc(val) + '" aria-label="' + label + '"></div>';
        }
        return '<button class="rec-fld' + (key === 'dates' ? ' wide' : '') + '" type="button" data-rec-edit="' + key + '">' +
          '<span class="rf-k">' + ico + ' ' + label + '</span><span class="rf-v">' + esc(val) + '</span><span class="rf-pen">✎</span></button>';
      };
      const datesField = editing === 'dates'
        ? '<div class="rec-fld wide editing"><span class="rf-k">📅 기간</span>' +
          '<div class="rf-dates"><input class="rf-input" type="date" id="recEditStart" value="' + esc(opts.start) + '" aria-label="시작일">' +
          '<span>~</span><input class="rf-input" type="date" id="recEditEnd" value="' + esc(opts.end) + '" aria-label="종료일">' +
          '<button class="btn soft sm rf-ok" type="button" data-rec-dates-ok>적용</button></div></div>'
        : fld('dates', '📅', '기간', periodRangeText(opts.start, opts.end));
      const themesHTML = REC_THEMES.map((x) => '<button class="rec-theme' + (opts.themes.has(x.k) ? ' on' : '') + '" type="button" data-rec-theme="' + esc(x.k) + '" aria-pressed="' + opts.themes.has(x.k) + '"><span class="rt-ico">' + x.ico + '</span>' + esc(x.k) + '</button>').join('');
      const nPlaces = existingPlaceTags(t).length;
      return '<div class="rec-lead">현재 여행 정보를 자동으로 채웠어요</div>' +
        '<div class="rec-sec-head"><h3>지역 · 시기 · 기간</h3><span>눌러서 바꿀 수 있어요</span></div>' +
        '<div class="rec-fields">' + fld('region', '📍', '지역', opts.region) + fld('period', '🗓', '시기', opts.periodLabel) + datesField + '</div>' +
        '<div class="rec-sec-head"><h3>테마</h3><span>여러 개 선택</span></div>' +
        '<div class="rec-themes">' + themesHTML + '</div>' +
        '<div class="rec-exist' + (opts.includeExisting ? ' on' : '') + '">' +
          '<div class="re-top"><span class="re-ico">📌</span><b>이미 넣은 일정 참고하기</b>' +
            '<button class="rec-switch' + (opts.includeExisting ? ' on' : '') + '" type="button" data-rec-toggle-existing role="switch" aria-checked="' + (!!opts.includeExisting) + '" aria-label="이미 넣은 일정 참고하기"><i></i></button></div>' +
          '<p class="re-sub">' + (nPlaces === 0
            ? '아직 넣은 일정이 없어요. 빈 시간대·숙소 동선에 맞춰 추천해요'
            : (opts.includeExisting
              ? '이미 넣은 일정 <b>' + nPlaces + '개</b>는 빼고, 빈 시간대·숙소 동선에 맞춰 추천해요'
              : '이미 넣은 일정도 참고해서 빈 시간대·숙소 동선에 맞춰 추천해요')) + '</p>' +
          '<div class="re-tags">' + tagChipsHTML() + '</div>' +
        '</div>' +
        '<div class="rec-sec-head"><h3>추가 요청</h3><span>선택</span></div>' +
        '<textarea class="input rec-extra" id="recExtra" rows="2" maxlength="200" placeholder="예: 6살 아이 체력 아끼기, 매운 음식 빼기">' + esc(opts.extra) + '</textarea>' +
        (opts.error ? '<div class="note-box err">' + esc(opts.error) + '</div>' : '') +
        (!FT.AI.hasKey() ? '<div class="note-box err">먼저 ⚙️ 설정에서 Gemini API 키를 넣어 주세요.' +
          '<div class="btn-row" style="margin-top:6px"><button class="btn soft sm" type="button" id="recOpenSettings">⚙️ 설정 열기</button></div></div>' : '') +
        '<button class="btn primary rec-go" type="button" id="recSearch"' + (opts.loading ? ' disabled' : '') + '>' + (opts.loading ? '✨ 추천 일정 찾는 중…' : '✨ 추천 일정 찾아보기') + '</button>';
    }

    function step2HTML() {
      const list = opts.results;
      const sumLine = [opts.region, periodShortOf(opts.start), Array.from(opts.themes).join('·')].filter(Boolean).join(' · ');
      const nPlaces = existingPlaceTags(t).length;
      if (!list.length) {
        return '<div class="rec-sum"><div class="rs-line">' + esc(sumLine) + '</div>' +
          '<div class="rs-foot"><span class="rs-pill">' + (opts.includeExisting ? '기존 ' + nPlaces + '개 제외됨' : '기존 일정 포함') + '</span>' +
          '<button class="rs-again" type="button" id="recAgain">↻ 조건 다시 고르기</button></div></div>' +
          (opts.error ? '<div class="note-box err">' + esc(opts.error) + '</div>' : '') +
          '<div class="empty-line" style="margin-top:8px">추천할 수 있는 곳을 찾지 못했어요. 조건을 바꿔 다시 찾아보세요.</div>' +
          '<button class="btn primary rec-go" type="button" id="recAgain2">↻ 조건 다시 고르기</button>';
      }
      const groups = []; const map = {};
      list.forEach((r, i) => {
        const k = r.date + '|' + r.slot;
        if (!map[k]) { map[k] = { date: r.date, slot: r.slot, items: [] }; groups.push(map[k]); }
        map[k].items.push({ r: r, i: i });
      });
      const sOrder = { '오전': 0, '오후': 1, '저녁': 2 };
      groups.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (sOrder[a.slot] || 0) - (sOrder[b.slot] || 0)));
      const groupsHTML = groups.map((g) => {
        const cards = g.items.map(({ r, i }) => {
          const note = [r.route, r.memo].filter(Boolean).join(' · ');
          return '<article class="rec-card' + (r.checked ? ' on' : '') + '" data-rec-i="' + i + '">' +
            '<button class="rec-chk' + (r.checked ? ' on' : '') + '" type="button" data-rec-i="' + i + '" aria-label="고르기" aria-pressed="' + (!!r.checked) + '">' + (r.checked ? '✓' : '') + '</button>' +
            '<div class="rec-main"><div class="rec-top"><span class="rec-time">' + esc(r.time) + '</span><h3 class="rec-place">' + esc(r.place) + '</h3></div>' +
            '<div class="rec-meta">' + r.tags.map((x) => '<span class="rec-tag">' + esc(x) + '</span>').join('') + (note ? '<span class="rec-note">' + esc(note) + '</span>' : '') + '</div></div>' +
            '<a class="mapbtn rec-map" href="' + esc(S.mapsSearchLink(r.place + (opts.region ? ' ' + opts.region : ''))) + '" target="_blank" rel="noopener">📍 구글맵</a>' +
            '</article>';
        }).join('');
        return '<div class="rec-group"><div class="rec-ghead"><span class="rg-date">' + S.shortDate(g.date) + ' (' + S.weekdayOf(g.date) + ') ' + esc(g.slot) + '</span>' +
          '<span class="rg-tag">' + (opts.includeExisting ? '빈 시간' : '같이 보기') + '</span><span class="rg-cnt">추천 ' + g.items.length + '곳</span></div>' + cards + '</div>';
      }).join('');
      const nSel = list.filter((r) => r.checked).length;
      return '<div class="rec-sum"><div class="rs-line">' + esc(sumLine) + '</div>' +
        '<div class="rs-foot"><span class="rs-pill">' + (opts.includeExisting ? '기존 ' + nPlaces + '개 제외됨' : '기존 일정 포함') + '</span>' +
        '<button class="rs-again" type="button" id="recAgain">↻ 조건 다시 고르기</button></div></div>' +
        '<div class="rec-list">' + groupsHTML + '</div>' +
        '<p class="rec-caution">영업시간·휴무일은 📍 구글맵에서 한 번 확인해 주세요</p>' +
        '<div class="rec-foot"><button class="btn ghost rec-all" type="button" id="recAll">전체 선택/해제</button>' +
        '<button class="btn primary rec-add" type="button" id="recAdd"' + (nSel ? '' : ' disabled') + '>선택한 ' + nSel + '개 일정에 넣기</button></div>';
    }

    function draw() {
      body.innerHTML = opts.step === 2 ? step2HTML() : step1HTML();
      const inp = body.querySelector('#recEditInput');
      if (inp) { inp.focus(); try { inp.select(); } catch (e) { /* ignore */ } }
    }

    function commitEdit() {
      const inp = body.querySelector('#recEditInput');
      if (opts.editField === 'region' && inp) { const v = inp.value.trim(); if (v) opts.region = v; opts.editField = null; draw(); }
      else if (opts.editField === 'period' && inp) { const v = inp.value.trim(); if (v) opts.periodLabel = v; opts.editField = null; draw(); }
    }

    function syncSel() {
      body.querySelectorAll('.rec-card').forEach((el) => {
        const i = Number(el.getAttribute('data-rec-i'));
        const on = !!(opts.results[i] && opts.results[i].checked);
        el.classList.toggle('on', on);
        const c = el.querySelector('.rec-chk');
        if (c) { c.classList.toggle('on', on); c.textContent = on ? '✓' : ''; c.setAttribute('aria-pressed', String(on)); }
      });
      const n = opts.results.filter((r) => r.checked).length;
      const btn = body.querySelector('#recAdd');
      if (btn) { btn.disabled = !n; btn.textContent = '선택한 ' + n + '개 일정에 넣기'; }
    }

    async function runSearch() {
      if (!FT.AI.hasKey()) { draw(); return; }
      opts.loading = true; opts.error = ''; opts.editField = null; draw();
      try {
        const t2 = trip();
        const res = await FT.AI.recommendItinerary({
          region: opts.region, periodLabel: opts.periodLabel, start: opts.start, end: opts.end,
          days: (t2.days || []).map((d) => ({ date: d, weekday: S.weekdayOf(d), label: (t2.dayLabels && t2.dayLabels[d]) || '' })),
          themes: REC_THEMES.filter((x) => opts.themes.has(x.k)).map((x) => x.k),
          includeExisting: !!opts.includeExisting,
          existing: (t2.itinerary || []).map((it) => ({ date: S.isUndecided(it) ? '미정' : it.date, time: it.time, place: it.place, memo: it.memo })),
          stays: S.staysAll(t2).map((x) => ({ name: x.name, checkIn: x.checkIn, checkOut: x.checkOut, place: x.place, memo: x.memo })),
          extra: opts.extra, people: t2.people
        });
        opts.results = (res || []).map((r) => Object.assign({ checked: true }, r));
        opts.loading = false; opts.step = 2; opts.error = '';
        draw();
      } catch (e) {
        opts.loading = false;
        opts.error = (e && e.message) ? e.message : String(e);
        draw();
      }
    }

    function addPicked() {
      const t2 = trip();
      const picked = opts.results.filter((r) => r.checked);
      if (!picked.length) return;
      const rows = picked.map((r) => ({
        date: r.date, time: r.time, place: r.place,
        memo: [r.tags.join('/'), [r.route, r.memo].filter(Boolean).join(' · ')].filter(Boolean).join(' · ').slice(0, 80),
        mapUrl: ''
      }));
      ui().day = rows[0].date;
      ui().tab = 'route';
      S.addItinerary(t2, rows);
      sh.close();
      FT.UI.toast('추천 일정 ' + rows.length + '개를 넣었어요', { ms: 3000 });
    }

    body.addEventListener('click', (e) => {
      if (opts.step === 1) {
        const fld = e.target.closest('[data-rec-edit]');
        if (fld) { opts.editField = fld.getAttribute('data-rec-edit'); draw(); return; }
        if (e.target.closest('[data-rec-dates-ok]')) {
          const a = body.querySelector('#recEditStart').value, b = body.querySelector('#recEditEnd').value;
          if (!a || !b) { FT.UI.toast('시작일과 종료일을 골라 주세요'); return; }
          if (S.daysBetween(a, b) < 0) { FT.UI.toast('종료일은 시작일과 같거나 그 뒤여야 해요'); return; }
          opts.start = a; opts.end = b; opts.periodLabel = periodLabelOf(a, b); opts.editField = null; draw(); return;
        }
        const th = e.target.closest('[data-rec-theme]');
        if (th) { const k = th.getAttribute('data-rec-theme'); if (opts.themes.has(k)) opts.themes.delete(k); else opts.themes.add(k); draw(); return; }
        if (e.target.closest('[data-rec-toggle-existing]')) { opts.includeExisting = !opts.includeExisting; draw(); return; }
        if (e.target.closest('#recOpenSettings')) { sh.close(); if (FT.Actions['open-settings']) FT.Actions['open-settings'](); return; }
        if (e.target.closest('#recSearch')) { if (!opts.loading) runSearch(); return; }
      } else {
        if (e.target.closest('#recAgain') || e.target.closest('#recAgain2')) { opts.step = 1; opts.error = ''; draw(); return; }
        if (e.target.closest('a[href]')) return;
        if (e.target.closest('#recAll')) { const all = opts.results.length && opts.results.every((r) => r.checked); opts.results.forEach((r) => { r.checked = !all; }); syncSel(); return; }
        if (e.target.closest('#recAdd')) { addPicked(); return; }
        const card = e.target.closest('[data-rec-i]');
        if (card) { const i = Number(card.getAttribute('data-rec-i')); if (opts.results[i]) { opts.results[i].checked = !opts.results[i].checked; syncSel(); } return; }
      }
    });
    body.addEventListener('input', (e) => { if (e.target.id === 'recExtra') opts.extra = e.target.value; });
    body.addEventListener('keydown', (e) => {
      if (e.target.id === 'recEditInput' && e.key === 'Enter') { e.preventDefault(); commitEdit(); }
    });
    body.addEventListener('focusout', (e) => {
      if (e.target.id === 'recEditInput') { setTimeout(() => { if (opts.editField && body.querySelector('#recEditInput') === e.target) commitEdit(); }, 0); }
    });
    draw();
  }

  /* ========================================================== 공개 */
  FT.Adult = {
    tabRoute: tabRoute,
    tabExpense: tabExpense,
    tabPacking: tabPacking,
    tabShopping: tabShopping,
    pickTravelPassImages: pickTravelPassImages,
    addPhotos: handleAddPhotos,
    diaryPhotoStripHTML: diaryPhotoStripHTML,
    saveDiaryFromDom: saveDiaryFromDom,
    diaryAdd: diaryAdd,
    /* v1.6.0 — 📖 추억 한 권 PDF 가 경비 계산을 똑같이 쓰도록 공개 */
    listKrw: listKrw, expKrwOf: expKrwOf, expenseCur: expenseCur, diaryPhotoSrc: diaryPhotoSrc, capSrc: capSrc, photoSrc: photoSrc,
    afterRender: function (t) {
      /* v1.8.0 — 경로 탭 컴팩트 실제 지도 (Leaflet · 오늘/고른 날 또는 전체) */
      const cmap = document.getElementById('ftCompactMap');
      if (cmap && FT.TravelMap && FT.TravelMap.mountCompact) {
        FT.TravelMap.mountCompact(cmap, { trip: t, day: ui().routeAll ? 'all' : ui().day });
      } else if (FT.TravelMap && FT.TravelMap.destroyCompact) {
        FT.TravelMap.destroyCompact();
      }
      /* v1.7.0 — 🗾 추천템 도감 검색 입력 (다시 그리지 않고 목록만 거른다) */
      if (FT.Shop && FT.Shop.afterRender) FT.Shop.afterRender(t);
      /* v1.3.0-r1 — 📌 미정 카드의 📅 날짜로 옮기기 (투명 <select> 가 고르면 바로 그 날짜로 이동) */
      if (!bindMoveDateOnce.done) {
        bindMoveDateOnce.done = true;
        document.addEventListener('change', (e) => {
          const mv = e.target && e.target.closest ? e.target.closest('.move-date-sel') : null;
          if (!mv) return;
          const tr = trip();
          if (!tr) return;
          const itemId = mv.getAttribute('data-item');
          const nd = mv.value || '';
          const it = tr.itinerary.find((x) => x.id === itemId);
          if (!it || !nd || nd === it.date || tr.days.indexOf(nd) < 0) return;
          const place = it.place;
          ui().day = nd;
          S.updateItineraryItem(tr, itemId, { date: nd });
          FT.UI.toast('「' + place + '」을(를) ' + S.dateWithWeek(nd) + '으로 옮겼어요');
          FT.App.render();
        });
      }
      /* v1.2.0 — 어른 모드 여행일지 글 입력 (타이핑 중에는 다시 그리지 않고 조용히 저장) */
      const ta = document.getElementById('adultDiaryInput');
      if (!ta) return;
      const saved = document.getElementById('adultDiarySaved');
      const day = ta.getAttribute('data-day') || ui().day;
      /* v1.4.0 — 일지 입력칸이 쓴 만큼 부드럽게 늘어난다 */
      const fit = () => { ta.style.height = 'auto'; ta.style.height = Math.max(66, Math.min(260, ta.scrollHeight + 2)) + 'px'; };
      fit();
      let timer = null;
      ta.addEventListener('input', () => {
        fit();
        t.diaries = t.diaries || {};
        t.diaries[day] = ta.value;
        if (saved) { saved.classList.add('off'); saved.textContent = '저장 중…'; }
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          S.saveQuiet();
          if (saved) { saved.classList.remove('off'); saved.textContent = '✓ 저장됐어요'; }
        }, 450);
      });
    }
  };
})(window.FT = window.FT || {});
