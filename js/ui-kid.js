/* ============================================================
   ui-kid.js — 아이 모드 (아이패드 가로 1180×690)
     · 일정 탭: 날짜 스트립 · 대표 사진 카드 · 📷 사진 찍기/올리기 · 📝 오늘의 생각
     · 추억 지도 탭: 세계 지도 / 우리나라 지도 (GeoJSON 실루엣 SVG)
   ============================================================ */
(function (FT) {
  'use strict';
  const S = FT.Store;
  const esc = S.esc;
  const A = FT.Actions = FT.Actions || {};
  function ui() { return FT.App.ui; }
  function trip() { return S.currentTrip(); }
  function geo() { return window.FT_GEO; }

  /* ---------------------------------------------------------- 지도 좌표 */
  function worldPct(lon, lat) {
    const G = geo().world;
    const center = (G.center != null) ? G.center : 127;
    const x = (((lon - center + 180) % 360) + 360) % 360 / 360 * 100;
    const latc = Math.max(G.latBot, Math.min(G.latTop, lat));
    const y = (G.latTop - latc) / (G.latTop - G.latBot) * 100;
    return { x: x, y: y };
  }
  function koreaPct(lon, lat) {
    const K = geo().korea;
    const x = K.offX + (lon - K.lon0) * K.cosm * K.scale;
    const y = K.offY + (K.lat1 - lat) * K.scale;
    return { x: x / K.w * 100, y: y / K.h * 100 };
  }

  /** 날짜 칩 아래 라벨에서 이모지를 걷어낸 짧은 글 (칸이 좁아도 '도착'이 온전히 보이게) */
  function plainLabel(v) {
    const raw = String(v == null ? '' : v);
    const out = raw.replace(/[\uD83C-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u27BF\uFE0F\u200D\u20E3]/g, '').replace(/\s+/g, ' ').trim();
    return out || raw.trim();
  }

  function imgOf(p) {
    if (!p) return '';
    if (p.demo && p.src) return p.src;
    return FT.Photos.peekThumb(p.id) || '';
  }

  /* ========================================================== v1.3.0 여행 탭 (꽉 찬 하루 카드)
     · 상단에 과거·예정·진행중 여행 목록(여행 고르기)
     · 하루 일정 1장이 화면을 꽉 채우고 좌우 스와이프·화살표로 넘기기
     · 세부 일정 메모는 숨기고 작은 📷 버튼 하나만 (📔 로 오늘의 생각·종이 일지 사진) */
  function tripStatus(t) {
    const today = S.todayIso();
    if (today < t.start) return { k: 'soon', label: '예정', ico: '✈️' };
    if (today > t.end) return { k: 'past', label: '다녀온 여행', ico: '📔' };
    return { k: 'now', label: '여행 중', ico: '🧳' };
  }
  function orderedTrips() {
    const st = S.state(); const today = S.todayIso();
    const ongoing = [], upcoming = [], past = [];
    (st.trips || []).forEach((t) => {
      if (today >= t.start && today <= t.end) ongoing.push(t);
      else if (today < t.start) upcoming.push(t);
      else past.push(t);
    });
    ongoing.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
    upcoming.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
    past.sort((a, b) => (a.end > b.end ? -1 : a.end < b.end ? 1 : 0));
    return ongoing.concat(upcoming, past);
  }
  /** 아이 모드 첫 화면: 진행 중 → 가장 가까운 예정 → 가장 직전 여행 순으로 자동 선택 */
  function autoPickTrip() {
    if (ui().kidTripPicked) return;
    const list = orderedTrips();
    ui().kidTripPicked = true;
    if (!list.length) return;
    const pick = list[0];
    if (S.state().currentTripId !== pick.id) S.setCurrentTrip(pick.id);
  }

  function kidTripsHTML(t) {
    const list = orderedTrips();
    if (list.length < 1) return '';
    return '<div class="kid-trips" role="tablist" aria-label="여행 목록">' + list.map((x) => {
      const st = tripStatus(x);
      const on = x.id === t.id;
      return '<button class="ktrip ' + st.k + (on ? ' on' : '') + '" type="button" data-act="kid-trip" data-id="' + esc(x.id) + '" aria-pressed="' + on + '">' +
        '<span class="ks ' + st.k + '">' + st.ico + ' ' + st.label + '</span>' +
        '<b>' + esc(x.title) + '</b><small>' + S.shortDate(x.start) + '~' + S.shortDate(x.end) + '</small></button>';
    }).join('') + '</div>';
  }

  function schedBody(t) {
    const day = ui().day;
    const items = S.dayItems(t, day);
    const many = t.days.length > 8;
    const chips = t.days.map((d) => {
      const lab = (t.dayLabels && t.dayLabels[d]) || S.dayLabel(t, d) || '';
      return '<button class="kdate' + (d === day ? ' on' : '') + '" type="button" data-act="kid-day" data-date="' + d + '">' +
        '<span class="kd-top"><b>' + S.shortDate(d) + '</b> <i>' + S.weekdayOf(d) + '</i></span>' +
        '<span class="kd-sub">' + esc(lab ? plainLabel(lab) : '일정 없음') + '</span></button>';
    }).join('');
    let main;
    if (items.length) {
      const idx = Math.max(0, Math.min(items.length - 1, ui().kidItemIdx || 0));
      ui().kidItemIdx = idx;
      const it = items[idx];
      const photos = (it.photoIds || []).map((id) => t.photos[id]).filter(Boolean);
      const rep = (it.repPhotoId && photos.find((p) => p.id === it.repPhotoId)) || photos[0] || null;
      let photoHTML;
      if (rep) {
        photoHTML = '<button class="kb-photo" type="button" data-act="open-photo" data-item="' + it.id + '" data-photo="' + rep.id + '" aria-label="사진 크게 보기">' +
          '<img src="' + esc(imgOf(rep)) + '" alt="' + esc(it.place) + '">' +
          (photos.length > 1 ? '<span class="kc-count">🖼 사진 ' + photos.length + '장</span>' : '') + '</button>';
      } else {
        photoHTML = '<div class="kb-photo empty"><span class="cam">📷</span><b>아직 사진이 없어요</b><span>📷 버튼으로 찍거나 올려 보세요</span></div>';
      }
      const dots = items.map((x, i) => '<button type="button" class="kb-dot' + (i === idx ? ' on' : '') + '" data-act="kid-item-go" data-i="' + i + '" aria-label="' + (i + 1) + '번째 일정"><i></i></button>').join('');
      main = '<section class="kbig" aria-label="' + esc(S.dateWithWeek(day)) + ' 일정">' +
        '<div class="kb-head">' +
          '<div class="kb-top"><span class="kb-time' + (it.time ? '' : ' none') + '">' + esc(it.time || '시간 미정') + '</span>' +
            '<div class="kb-tools">' +
              '<button class="kb-tool" type="button" data-act="kid-add-photo" data-item="' + it.id + '" aria-label="사진 찍기·올리기">📷</button>' +
              '<button class="kb-tool" type="button" data-act="kid-diary-open" aria-label="오늘의 생각·종이 일지">📔</button>' +
            '</div></div>' +
          '<h3>' + esc(it.place) + '</h3>' +
        '</div>' +
        photoHTML +
        '<div class="kb-foot">' +
          '<button class="kb-nav" type="button" data-act="kid-item-prev" aria-label="이전 장소"' + (items.length < 2 ? ' disabled' : '') + '>‹</button>' +
          '<div class="kb-dots" role="tablist" aria-label="일정 넘기기">' + dots + '</div>' +
          '<span class="kb-count">' + (idx + 1) + ' / ' + items.length + '</span>' +
          '<button class="kb-nav" type="button" data-act="kid-item-next" aria-label="다음 장소"' + (items.length < 2 ? ' disabled' : '') + '>›</button>' +
        '</div>' +
      '</section>';
    } else {
      main = '<section class="kbig empty-day" aria-label="일정 없음">' +
        '<div class="kb-head"><div class="kb-top"><span class="kb-time none">일정 없음</span>' +
          '<div class="kb-tools"><button class="kb-tool" type="button" data-act="kid-diary-open" aria-label="오늘의 생각·종이 일지">📔</button></div></div>' +
        '<h3>이 날은 일정이 없어요</h3></div>' +
        '<div class="kb-photo empty"><img src="assets/postcards/plane.svg" alt=""><b>어른 모드에서 일정을 추가해 주면 여기에 보여요!</b></div>' +
      '</section>';
    }
    return '<div class="kid-body kid-trip-body">' + kidTripsHTML(t) +
      '<div class="' + (many ? 'date-strip many' : 'date-strip') + '" role="tablist" aria-label="날짜">' + chips + '</div>' +
      '<div class="kid-main kid-single">' + main + '</div></div>';
  }

  function stepKidItem(dir) {
    const t = trip(); if (!t) return;
    const items = S.dayItems(t, ui().day);
    if (items.length < 2) return;
    const cur = Math.max(0, Math.min(items.length - 1, ui().kidItemIdx || 0));
    ui().kidItemIdx = (cur + dir + items.length) % items.length;
    FT.App.render();
  }

  /* 오늘의 생각 + 종이 일지·그림 사진 (바텀시트) */
  function openKidDiarySheet() {
    const t = trip(); if (!t) return;
    const day = ui().day;
    const label = (t.dayLabels && t.dayLabels[day]) || S.dayLabel(t, day) || '';
    let sh = null;
    let unsub = null;
    function drawDiary() {
      if (!sh || sh.closed) return;
      const diaryText = (t.diaries && t.diaries[day]) || '';
      const strip = (FT.Adult && FT.Adult.diaryPhotoStripHTML) ? FT.Adult.diaryPhotoStripHTML(t, day, 'kid') : '';
      sh.body.innerHTML = '<div class="kdiary">' +
        '<div class="kd-meta">' + S.dateWithWeek(day) + (label ? ' · ' + esc(label) : '') + '</div>' +
        '<div class="diary-paper kd-paper"><textarea class="diary-input" id="diaryInput" data-day="' + day + '" placeholder="오늘은 어땠어요? 여기에 적어 보세요!" spellcheck="false">' + esc(diaryText) + '</textarea></div>' +
        strip +
        '<div class="diary-foot"><span class="saved" id="kidDiarySaved">✓ 저장됐어요</span><span class="d-hint">종이 일지·그림은 📷·🖼 로 올려요</span></div>' +
        '</div>';
      bindDiaryTyping(sh);
    }
    sh = FT.UI.openSheet({
      kicker: '📔 오늘의 생각 · 종이 일지',
      title: S.dateWithWeek(day) + ' 여행일지',
      body: '',
      onClose: function () { if (unsub) { try { unsub(); } catch (e) { /* ignore */ } unsub = null; } }
    });
    sh.body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const act = b.getAttribute('data-act');
      const fn = FT.Actions[act];
      if (!fn) return;
      e.preventDefault();
      try {
        const r = fn(b, e);
        if (r && typeof r.then === 'function') r.then(() => { if (sh && !sh.closed) drawDiary(); }).catch((err) => console.error(err));
      } catch (err) { console.error(err); }
    });
    unsub = S.subscribe((reason) => {
      if (!sh || sh.closed) return;
      if (reason === 'diaryPhoto') drawDiary();
    });
    drawDiary();
  }

  function bindDiaryTyping(sh) {
    const ta = sh.body.querySelector('#diaryInput');
    if (!ta) return;
    const saved = sh.body.querySelector('#kidDiarySaved');
    const t = trip();
    const day = ta.getAttribute('data-day') || ui().day;
    let timer = null;
    ta.addEventListener('input', () => {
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

  /* ========================================================== 내 용돈 탭 (v1.2.0)
     가족 경비는 숨기고, 아이 용돈으로 산 것만 모아 보여 준다 */
  function allowIcon(cat) {
    const map = { '식비': '🍙', '교통': '🚃', '숙소': '🏨', '입장료': '🎟️', '쇼핑': '🛍️', '기타': '🧾' };
    return map[cat] || '🪙';
  }
  function allowanceBody(t) {
    const kidList = S.expensesByBudget(t, 'kid');
    const totals = S.totalsByCur(t, kidList);
    const totalHTML = totals.length
      ? totals.map((x) => '<span class="at-amt"><i>' + esc(S.curSym(x.cur)) + '</i>' + S.fmtNum(x.total) + '<em>' + esc(S.curName(x.cur)) + ' ' + x.count + '개</em></span>').join('')
      : '<span class="at-amt zero"><i>₩</i>0</span>';
    const dayOrder = (t.days || []).slice();
    const extraDates = Array.from(new Set(kidList.map((e) => e.date).filter((d) => dayOrder.indexOf(d) < 0))).sort();
    const allDates = dayOrder.concat(extraDates);
    const groups = allDates.map((d) => ({ d: d, items: kidList.filter((e) => e.date === d) })).filter((g) => g.items.length);
    const daySum = S.totalsByDate(t, kidList);
    const sumMap = {};
    daySum.forEach((g) => { sumMap[g.date] = g.totals; });
    const groupsHTML = groups.map((g) => {
      const tot = sumMap[g.d] || [];
      const rows = g.items.map((e) => '<li class="arow">' +
        '<span class="aico">' + allowIcon(e.cat) + '</span>' +
        '<span class="atxt"><b>' + esc(e.name) + '</b>' + (e.memo ? '<small>' + esc(e.memo) + '</small>' : '') + '</span>' +
        '<span class="aamt">' + esc(S.money(e.cur, e.amount)) + '</span></li>').join('');
      const sumTxt = tot.map((x) => S.money(x.cur, x.total)).join(' · ');
      return '<section class="agroup">' +
        '<div class="ag-head"><span class="ag-date">' + S.dateWithWeek(g.d) + '</span><span class="ag-sum">' + esc(sumTxt) + ' · ' + g.items.length + '개</span></div>' +
        '<ul class="alist">' + rows + '</ul></section>';
    }).join('');
    const listHTML = groups.length
      ? '<div class="ag-wrap">' + groupsHTML + '</div>'
      : '<div class="allow-empty"><div class="ae-ico">🪙</div><b>아직 내 용돈으로 산 게 없어요</b><span>어른이 「아이 용돈」으로 산 걸 적어 주면 여기에 모여요!</span></div>';
    return '<div class="allow-body">' +
      '<aside class="allow-side">' +
        '<div class="allow-total"><span class="at-ico">💰</span><div class="at-main"><div class="at-title">내 용돈으로 산 것</div>' +
          '<div class="at-sums">' + totalHTML + '</div>' +
          '<div class="at-cnt">모두 ' + kidList.length + '개</div></div></div>' +
        '<div class="allow-note"><span>🙈</span><div><b>가족 경비는 여기 안 보여요!</b><p>내가 용돈으로 산 것만 모았어요</p></div></div>' +
        '<div class="allow-next"><span>다음엔 뭐 살까? 아껴 써 보자!</span><span class="pen">🪙</span></div>' +
      '</aside>' +
      '<section class="allow-list" aria-label="내 용돈 사용내역">' +
        '<div class="al-top"><h2>💰 내 용돈 사용내역</h2><p>루카가 용돈으로 산 것만 모았어요</p></div>' +
        listHTML +
      '</section>' +
      '</div>';
  }

  /* ========================================================== v1.3.0 추억 지도 (대한민국 중심 세계지도 · 우리나라 시·도/시·군·구 · 핀치 줌) */
  function zoomState(view) {
    const z = ui().mapZoom;
    if (!z[view]) z[view] = { s: 1, x: 0, y: 0 };
    return z[view];
  }
  const SPLIT_WORLD_ZOOM = 2.2;   // 세계 지도: 이 배율부터 나라별 묶음 핀 → 지역 핀 분리
  const AUTO_MUNI_ZOOM = 2.0;     // 우리나라: 이 배율부터 시·군·구 경계 표시
  const KOREA_PROV_CODES = ['31', '32', '33', '34', '35', '36', '37', '38', '39'];
  const KOREA_PROV_TWEAK = { '31': [5, 2], '32': [0, 0], '33': [0, 0], '34': [-9, 2], '35': [0, 0], '36': [-4, 2], '37': [0, 0], '38': [3, 4], '39': [0, 0] };
  const KOREA_CITY_CHIP = { '11': ['r', 0, 0], '21': ['d', 0, 0], '22': ['r', 0, 0], '23': ['l', 0, 0], '24': ['r', 0, 0], '25': ['d', 0, 0], '26': ['r', 0, 0], '29': ['u', -2, 0] };

  function pinSide(x, y) {
    let side = x > 68 ? 'left' : 'right';
    if (y > 82) side = 'up';
    else if (y < 10) side = 'down';
    return side;
  }

  function worldPinsHTML(t) {
    const regions = S.visitedRegions(t);
    const countries = S.visitedCountries(t);
    const byCountry = {};
    regions.forEach((r) => { const c = r.c || ''; (byCountry[c] = byCountry[c] || []).push(r); });
    /* 축소 시: 다녀온 나라별 묶음 핀 (🇰🇷 우리나라 3곳) */
    const items = countries.filter((c) => c && c.c).map((c) => {
      const p = worldPct(c.lon, c.lat);
      return { c: c, count: (byCountry[c.c] || []).length, x: p.x, y: p.y };
    }).sort((a, b) => a.x - b.x);
    const grouped = items.map((it, i) => {
      const side = i % 2 === 0 ? 'bl' : 'br';
      const name = it.c.c === 'KOR' ? '우리나라' : it.c.n;
      const label = (it.c.f || '') + ' ' + esc(name) + (it.count ? ' <em>' + it.count + '곳</em>' : '');
      return '<span class="pin wgrp ' + side + '" style="left:' + it.x.toFixed(3) + '%;top:' + it.y.toFixed(3) + '%">' +
        '<button type="button" data-act="tap-country" data-id="' + esc(it.c.c) + '"><i></i><b>' + label + '</b></button></span>';
    }).join('');
    /* 확대 시: 지역 핀 분리 (+ 지역 없이 나라만 표시한 곳은 나라 핀) */
    let regionPins = '';
    regions.forEach((r) => {
      const p = worldPct(r.lon, r.lat);
      regionPins += '<span class="pin wreg ' + pinSide(p.x, p.y) + '" style="left:' + p.x.toFixed(3) + '%;top:' + p.y.toFixed(3) + '%">' +
        '<button type="button" data-act="tap-region" data-id="' + esc(r.id) + '"><i></i><b>' + esc(r.name) + '</b></button></span>';
    });
    countries.forEach((c) => {
      if (!c || !c.c || (byCountry[c.c] && byCountry[c.c].length)) return;
      const p = worldPct(c.lon, c.lat);
      const name = c.c === 'KOR' ? '우리나라' : c.n;
      regionPins += '<span class="pin wreg ' + pinSide(p.x, p.y) + '" style="left:' + p.x.toFixed(3) + '%;top:' + p.y.toFixed(3) + '%">' +
        '<button type="button" data-act="tap-country" data-id="' + esc(c.c) + '"><i></i><b>' + (c.f || '') + ' ' + esc(name) + '</b></button></span>';
    });
    return '<div class="pins-grp">' + grouped + '</div><div class="pins-reg">' + regionPins + '</div>';
  }

  function koreaLabelsHTML(visited) {
    let labels = '';
    geo().koreaRegions.forEach((r) => {
      const p = koreaPct(r.lon, r.lat);
      if (KOREA_PROV_CODES.indexOf(r.code) >= 0) {
        const tw = KOREA_PROV_TWEAK[r.code] || [0, 0];
        labels += '<span class="plabel2' + (visited.has(r.id) ? ' vis' : '') + '" style="left:' + p.x.toFixed(3) + '%;top:' + p.y.toFixed(3) + '%;--ox:' + tw[0] + 'px;--oy:' + tw[1] + 'px">' + esc(r.name) + '</span>';
      } else {
        const ch = KOREA_CITY_CHIP[r.code] || ['r', 0, 0];
        labels += '<span class="cchip ' + ch[0] + (visited.has(r.id) ? ' vis' : '') + '" style="left:' + p.x.toFixed(3) + '%;top:' + p.y.toFixed(3) + '%;--cx:' + ch[1] + 'px;--cy:' + ch[2] + 'px"><i></i><b>' + esc(r.name) + '</b></span>';
      }
    });
    return labels;
  }

  function koreaCanvas(t) {
    const svgs = FT.Kid.svgs || {};
    const visited = new Set(t.visits.regions || []);
    const mode = ui().mapMode === 'muni' ? 'muni' : 'prov';
    return '<div class="kmap" data-mode="' + mode + '">' +
      '<div class="kmap-prov prov-layer">' + (svgs.korea || '') + '</div>' +
      '<div class="kmap-muni muni-layer">' + (svgs.koreaMuni || '') + '</div>' +
      koreaLabelsHTML(visited) + '</div>';
  }

  const ICON_MINUS = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" aria-hidden="true"><path d="M5.5 12h13" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
  const ICON_PLUS = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" aria-hidden="true"><path d="M5.5 12h13M12 5.5v13" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
  const ICON_RESET = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" aria-hidden="true"><path d="M3.8 14.4a8.3 8.3 0 1 0 1.9-8.6L3.2 8.2" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/><path d="M3.2 3.6v4.6h4.6" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const ZOOM_BAR_HTML = '<div class="zoom-bar" role="group" aria-label="확대·축소">' +
    '<button type="button" data-act="map-zoom" data-z="out" aria-label="축소">' + ICON_MINUS + '</button>' +
    '<button type="button" data-act="map-zoom" data-z="in" aria-label="확대">' + ICON_PLUS + '</button>' +
    '<button type="button" data-act="map-zoom" data-z="reset" aria-label="처음 크기로">' + ICON_RESET + '</button></div>';

  function sidePanel(t) {
    const regions = S.visitedRegions(t);
    const countries = S.visitedCountries(t);
    const byCountry = {};
    regions.forEach((r) => {
      const c = r.c || '';
      (byCountry[c] = byCountry[c] || []).push(r);
    });
    const countryCodes = Array.from(new Set(countries.map((c) => c.c).concat(Object.keys(byCountry))));
    const groups = countryCodes.map((code) => ({ c: S.countryByCode(code), regs: byCountry[code] || [] }))
      .sort((a, b) => (b.regs.length - a.regs.length) || a.c.n.localeCompare(b.c.n, 'ko'));
    const groupHTML = groups.map((g) => {
      const title = g.c.c === 'KOR' ? '우리나라' : g.c.n;
      const chips = g.regs.map((r) => '<button class="chip" type="button" data-act="tap-region" data-id="' + esc(r.id) + '" title="눌러서 표시 끄기"><i></i>' + esc(r.name) + '</button>').join('');
      return '<div class="country">' +
        '<div class="c-head"><span class="flag">' + g.c.f + '</span><h3>' + esc(title) + '</h3><span class="c-cnt">' + (g.regs.length ? g.regs.length + '곳' : '나라만') + '</span></div>' +
        (chips ? '<div class="chips">' + chips + '</div>' : '') + '</div>';
    }).join('');
    const places = groups.length ? groupHTML : '<div class="places-empty">아직 색칠한 곳이 없어요.<br>지도에서 나라·지역을 누르거나 아래에서 추가해 보세요.</div>';
    const nCountries = countries.length;
    const nRegions = regions.length;
    return '<aside class="map-side">' +
      '<div class="visit-badge"><span class="vb-ico">🌏</span><span class="vb-txt">다녀온 나라 <b>' + nCountries + '</b>개 · 지역 <b>' + nRegions + '</b>곳</span></div>' +
      '<section class="side-card places" aria-label="다녀온 곳">' +
        '<div class="places-title">다녀온 곳 <button class="manage-btn" type="button" data-act="manage-regions">＋ 지역 추가 · 관리</button></div>' +
        (places) +
      '</section>' +
      '<section class="side-card legend-card"><h3>색깔이 무슨 뜻일까?</h3>' +
        '<ul class="legend"><li><i class="sw-visit"></i>다녀온 곳</li><li><i class="sw-country"></i>다녀온 나라</li><li><i class="sw-land"></i>안 가본 곳</li><li><i class="sw-sea"></i>바다</li></ul>' +
      '</section>' +
      '<div class="nextnote"><span>다음엔 어디로 갈까? 같이 정해 보자!</span><span class="pen">✏️</span></div>' +
      '</aside>';
  }

  function mapBody(t) {
    const view = ui().mapView === 'korea' ? 'korea' : 'world';
    const z = zoomState(view);
    const mode = ui().mapMode === 'muni' ? 'muni' : 'prov';
    const svgs = FT.Kid.svgs || {};
    const canvasInner = view === 'korea'
      ? koreaCanvas(t)
      : '<div class="world-wrap">' + (svgs.world || '') + worldPinsHTML(t) + '</div>';
    const modeToggle = view === 'korea'
      ? '<div class="mode-toggle" role="tablist" aria-label="행정구역 단위">' +
        '<button type="button" class="' + (mode === 'prov' ? 'on' : '') + '" data-act="kid-mapmode" data-v="prov" aria-pressed="' + (mode === 'prov') + '">시·도</button>' +
        '<button type="button" class="' + (mode === 'muni' ? 'on' : '') + '" data-act="kid-mapmode" data-v="muni" aria-pressed="' + (mode === 'muni') + '">시·군·구</button></div>'
      : '';
    const hint = view === 'korea'
      ? '<span class="pinch-hint tl"><span class="ph-ico">👆</span>두 손가락으로 확대·축소할 수 있어요</span>'
      : '<span class="pinch-hint"><span class="ph-ico">👆</span>두 손가락으로 확대·축소할 수 있어요</span>';
    const split = view === 'world' && z.s >= SPLIT_WORLD_ZOOM;
    return '<div class="map-body">' +
      '<section class="map-card" aria-label="추억 지도">' +
        '<div class="map-top"><div class="map-title"><h2>' + (view === 'korea' ? '우리나라에서 가본 곳' : '우리가 가본 곳') + '</h2><p>색칠한 곳을 눌러 봐!</p></div></div>' +
        '<div class="map-toggle" role="tablist" aria-label="지도 종류">' +
          '<button class="mtog' + (view === 'world' ? ' on' : '') + '" type="button" data-act="kid-mapview" data-v="world"><span class="ti">🌏</span>세계</button>' +
          '<button class="mtog' + (view === 'korea' ? ' on' : '') + '" type="button" data-act="kid-mapview" data-v="korea"><span class="ti">🇰🇷</span>우리나라</button>' +
        '</div>' +
        '<div class="map-canvas" data-view="' + view + '" data-split="' + (split ? '1' : '0') + '">' +
          '<div class="map-stage" style="transform:translate(' + z.x.toFixed(1) + 'px,' + z.y.toFixed(1) + 'px) scale(' + z.s.toFixed(3) + ')">' + canvasInner + '</div>' +
          modeToggle + ZOOM_BAR_HTML + hint +
        '</div>' +
      '</section>' + sidePanel(t) + '</div>';
  }

  function applyMapClasses(t) {
    const shell = document.getElementById('shell');
    if (!shell) return;
    const visitedCountries = new Set(S.visitedCountries(t).map((c) => c.c));
    shell.querySelectorAll('.world-svg path[data-c]').forEach((p) => {
      if (p.classList.contains('ocean')) return;
      const c = p.getAttribute('data-c');
      p.setAttribute('data-act', 'tap-country');
      p.setAttribute('data-id', c);
      p.classList.toggle('vis-country', visitedCountries.has(c));
    });
    const visitedRegions = new Set(t.visits.regions || []);
    shell.querySelectorAll('.prov-layer .korea-svg path[data-r]').forEach((p) => {
      const id = 'kr:' + p.getAttribute('data-r');
      p.setAttribute('data-act', 'tap-region');
      p.setAttribute('data-id', id);
      p.classList.toggle('vis-region', visitedRegions.has(id));
    });
    shell.querySelectorAll('.muni-layer .korea-svg path[data-g]').forEach((p) => {
      const code = String(p.getAttribute('data-g') || '');
      if (code.length < 2) return;
      const id = 'kr:' + code.slice(0, 2);
      p.setAttribute('data-act', 'tap-region');
      p.setAttribute('data-id', id);
      p.setAttribute('data-muni', p.getAttribute('data-n') || '');
      p.classList.toggle('vis-region', visitedRegions.has(id));
    });
  }

  function syncMapDom() {
    const shell = document.getElementById('shell');
    if (!shell) return;
    const canvas = shell.querySelector('.map-canvas');
    if (!canvas) return;
    const view = canvas.getAttribute('data-view');
    const z = zoomState(view);
    const stage = canvas.querySelector('.map-stage');
    if (stage) stage.style.transform = 'translate(' + z.x.toFixed(1) + 'px,' + z.y.toFixed(1) + 'px) scale(' + z.s.toFixed(3) + ')';
    if (view === 'world') {
      canvas.setAttribute('data-split', z.s >= SPLIT_WORLD_ZOOM ? '1' : '0');
    } else {
      const kmap = canvas.querySelector('.kmap');
      const mode = ui().mapMode === 'muni' ? 'muni' : 'prov';
      if (kmap) kmap.setAttribute('data-mode', mode);
      canvas.querySelectorAll('.mode-toggle button').forEach((b) => {
        const on = b.getAttribute('data-v') === mode;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', String(on));
      });
    }
  }

  function clampPan(z, w, h) {
    if (z.s <= 1.001) { z.s = 1; z.x = 0; z.y = 0; return; }
    const minX = w * (1 - z.s), minY = h * (1 - z.s);
    z.x = Math.min(0, Math.max(minX, z.x));
    z.y = Math.min(0, Math.max(minY, z.y));
  }
  function handleZoomThreshold(view) {
    if (view !== 'korea') return;
    const z = zoomState('korea');
    if (ui().mapManual) return;
    if (z.s >= AUTO_MUNI_ZOOM && ui().mapMode !== 'muni') ui().mapMode = 'muni';
    else if (z.s < 1.15 && ui().mapMode !== 'prov') ui().mapMode = 'prov';
  }
  function zoomAt(canvas, view, px, py, nextS) {
    const z = zoomState(view);
    const s0 = z.s;
    const maxS = view === 'world' ? 6 : 5;
    const s1 = Math.max(1, Math.min(maxS, nextS));
    const k = s1 / s0;
    z.x = px - (px - z.x) * k;
    z.y = py - (py - z.y) * k;
    z.s = s1;
    clampPan(z, canvas.clientWidth || 1, canvas.clientHeight || 1);
    handleZoomThreshold(view);
    syncMapDom();
  }

  function attachMapGestures(t) {
    const shell = document.getElementById('shell');
    const canvas = shell && shell.querySelector('.map-canvas');
    if (!canvas) return;
    const view = canvas.getAttribute('data-view');
    const pointers = new Map();
    let start = null;
    let pinch = null;
    let suppressClick = false;
    let lastTap = { t: 0, x: 0, y: 0 };

    canvas.addEventListener('pointerdown', (e) => {
      suppressClick = false;
      if (e.target.closest && e.target.closest('.zoom-bar, .mode-toggle, .pinch-hint, .pin button')) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const z = zoomState(view);
      if (pointers.size === 1) {
        start = { x: e.clientX, y: e.clientY, tx: z.x, ty: z.y, s: z.s, moved: false, t0: Date.now() };
        pinch = null;
      } else if (pointers.size === 2) {
        const pts = Array.from(pointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const rect = canvas.getBoundingClientRect();
        pinch = {
          dist0: dist || 1,
          mid0: { x: (pts[0].x + pts[1].x) / 2 - rect.left, y: (pts[0].y + pts[1].y) / 2 - rect.top },
          s0: z.s, tx0: z.x, ty0: z.y
        };
        if (start) start.moved = true;
        suppressClick = true;
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const z = zoomState(view);
      if (pointers.size >= 2 && pinch) {
        const pts = Array.from(pointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const rect = canvas.getBoundingClientRect();
        const mid = { x: (pts[0].x + pts[1].x) / 2 - rect.left, y: (pts[0].y + pts[1].y) / 2 - rect.top };
        const maxS = view === 'world' ? 6 : 5;
        const s1 = Math.max(1, Math.min(maxS, pinch.s0 * (dist / pinch.dist0)));
        const k = s1 / pinch.s0;
        z.s = s1;
        z.x = mid.x - (pinch.mid0.x - pinch.tx0) * k;
        z.y = mid.y - (pinch.mid0.y - pinch.ty0) * k;
        clampPan(z, canvas.clientWidth || 1, canvas.clientHeight || 1);
        handleZoomThreshold(view);
        syncMapDom();
        return;
      }
      if (pointers.size === 1 && start && !pinch) {
        const dx = e.clientX - start.x, dy = e.clientY - start.y;
        if (Math.abs(dx) > 6 || Math.abs(dy) > 6) { start.moved = true; suppressClick = true; }
        if (start.s > 1.001) {
          z.x = start.tx + dx; z.y = start.ty + dy;
          clampPan(z, canvas.clientWidth || 1, canvas.clientHeight || 1);
          syncMapDom();
        }
      }
    });
    const end = (e) => {
      if (!pointers.has(e.pointerId)) return;
      const wasTap = !!(start && !start.moved && pointers.size === 1 && (Date.now() - start.t0) < 600 && !pinch);
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (pointers.size === 0) {
        if (wasTap) {
          const rect = canvas.getBoundingClientRect();
          const x = e.clientX - rect.left, y = e.clientY - rect.top;
          const now = Date.now();
          if (now - lastTap.t < 320 && Math.abs(x - lastTap.x) < 26 && Math.abs(y - lastTap.y) < 26) {
            const z = zoomState(view);
            if (z.s > 1.4) zoomAt(canvas, view, x, y, 1);
            else zoomAt(canvas, view, x, y, view === 'world' ? SPLIT_WORLD_ZOOM + 0.6 : AUTO_MUNI_ZOOM + 0.4);
            suppressClick = true;
            lastTap = { t: 0, x: 0, y: 0 };
          } else {
            lastTap = { t: now, x: x, y: y };
          }
        }
        start = null;
      }
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('click', (e) => {
      if (suppressClick) { e.stopPropagation(); e.preventDefault(); suppressClick = false; }
    }, true);
    canvas.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) < 1) return;
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const z = zoomState(view);
      const next = z.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15);
      zoomAt(canvas, view, e.clientX - rect.left, e.clientY - rect.top, next);
    }, { passive: false });
  }

  /* 꽉 찬 하루 카드 좌우 스와이프 */
  function attachKidSwipe(box) {
    let sx = 0, sy = 0, tracking = false;
    box.addEventListener('pointerdown', (e) => {
      if (e.target.closest && e.target.closest('a[href], .kb-nav, .kb-tool, .kb-dot')) { tracking = false; return; }
      tracking = true; sx = e.clientX; sy = e.clientY;
    });
    box.addEventListener('pointerup', (e) => {
      if (!tracking) return;
      tracking = false;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.3) stepKidItem(dx < 0 ? 1 : -1);
    });
    box.addEventListener('pointercancel', () => { tracking = false; });
  }

  /* ========================================================== afterRender */
  function afterRender(t) {
    if (ui().kidTab === 'map') {
      applyMapClasses(t);
      syncMapDom();
      attachMapGestures(t);
      return;
    }
    if (ui().kidTab === 'allowance') return;
    const box = document.getElementById('shell') && document.getElementById('shell').querySelector('.kid-single');
    if (box) attachKidSwipe(box);
  }

  /* ========================================================== 동작들 */
  Object.assign(A, {
    'kid-tab': function (el) {
      ui().kidTab = el.getAttribute('data-tab');
      FT.App.render();
      if (ui().kidTab === 'allowance' && FT.Sheet && FT.Sheet.syncSoon) FT.Sheet.syncSoon(150);
    },
    'kid-day': function (el) {
      ui().day = el.getAttribute('data-date');
      ui().kidItemIdx = 0;
      FT.App.render();
    },
    'kid-trip': async function (el) {
      const id = el.getAttribute('data-id');
      const tr = S.getTrip(id);
      if (!tr) return;
      ui().kidTripPicked = true;
      ui().day = null; ui().kidItemIdx = 0;
      S.setCurrentTrip(id);
      const cur = S.currentTrip();
      try { await FT.Photos.preload(cur); } catch (e) { /* ignore */ }
      FT.App.render();
      FT.UI.toast('「' + tr.title + '」 여행을 열었어요');
    },
    'kid-item-prev': function () { stepKidItem(-1); },
    'kid-item-next': function () { stepKidItem(1); },
    'kid-item-go': function (el) {
      const i = Number(el.getAttribute('data-i'));
      if (!isFinite(i)) return;
      ui().kidItemIdx = Math.max(0, Math.floor(i));
      FT.App.render();
    },
    'kid-diary-open': function () { openKidDiarySheet(); },
    'kid-mapview': function (el) {
      const v = el.getAttribute('data-v') === 'korea' ? 'korea' : 'world';
      ui().mapView = v;
      ui().mapZoom[v] = { s: 1, x: 0, y: 0 };
      if (v === 'korea') { ui().mapMode = 'prov'; ui().mapManual = false; }
      FT.App.render();
    },
    'kid-mapmode': function (el) {
      ui().mapMode = el.getAttribute('data-v') === 'muni' ? 'muni' : 'prov';
      ui().mapManual = true;
      syncMapDom();
    },
    'map-zoom': function (el) {
      const shell = document.getElementById('shell');
      const canvas = shell && shell.querySelector('.map-canvas');
      if (!canvas) return;
      const view = canvas.getAttribute('data-view');
      const z0 = el.getAttribute('data-z');
      if (z0 === 'reset') {
        const z = zoomState(view); z.s = 1; z.x = 0; z.y = 0;
        if (view === 'korea') { ui().mapMode = 'prov'; ui().mapManual = false; }
        syncMapDom();
        return;
      }
      const cur = zoomState(view);
      const next = z0 === 'in' ? cur.s * 1.6 : cur.s / 1.6;
      zoomAt(canvas, view, (canvas.clientWidth || 0) / 2, (canvas.clientHeight || 0) / 2, next);
    },
    'kid-add-photo': function (el) {
      FT.Adult.addPhotos(el.getAttribute('data-item'));
    },
    'kid-set-rep': function (el) {
      const t = trip(); const itemId = el.getAttribute('data-item'); const pid = el.getAttribute('data-photo');
      S.updateItineraryItem(t, itemId, { repPhotoId: pid });
      FT.UI.toast('대표 사진으로 골랐어요');
    },
    'tap-region': function (el) {
      const t = trip(); const id = el.getAttribute('data-id');
      const info = S.regionById(id, t);
      const sub = el.getAttribute ? el.getAttribute('data-muni') : '';
      const on = S.toggleRegion(t, id);
      FT.UI.toast((sub ? sub + ' · ' : '') + (info ? info.name : '지역') + (on ? '을(를) 다녀온 곳으로 표시했어요' : ' 표시를 껐어요'), {
        actionLabel: '되돌리기',
        onAction: function () { S.toggleRegion(t, id); }
      });
    },
    'tap-country': function (el) {
      const t = trip(); const code = el.getAttribute('data-id');
      const c = S.countryByCode(code);
      const name = code === 'KOR' ? '우리나라' : c.n;
      const on = S.toggleCountry(t, code);
      const stillVisited = S.visitedCountries(t).some((x) => x.c === code);
      let msg;
      if (on) msg = name + '을(를) 다녀온 나라로 표시했어요';
      else if (stillVisited) msg = name + ' 표시를 껐어요 (아직 지역이 남아 있어요)';
      else msg = name + ' 표시를 껐어요';
      FT.UI.toast(msg, { actionLabel: '되돌리기', onAction: function () { S.toggleCountry(t, code); } });
    },
    'manage-regions': function () { openRegionManager(); }
  });

  /* ------------------------------------------------ 지역 추가 · 관리 */
  function openRegionManager() {
    const t = trip();
    const countries = geo().countries.slice().sort((a, b) => (a.c === 'KOR' ? -1 : b.c === 'KOR' ? 1 : a.n.localeCompare(b.n, 'ko')));
    let sel = ui().regionSel || 'JPN';
    if (!countries.some((c) => c.c === sel)) sel = 'KOR';
    const sh = FT.UI.openSheet({
      kicker: '🗺️ 추억 지도',
      title: '다녀온 지역 추가 · 관리',
      body: '<div id="rmBody"></div>'
    });

    function suggestionsFor(code) {
      if (code === 'KOR') {
        return geo().koreaRegions.map((r) => ({ id: r.id, name: r.name }));
      }
      return geo().catalog.filter((r) => r.c === code).map((r) => ({ id: r.id, name: r.name }));
    }

    function draw() {
      const visited = new Set(t.visits.regions || []);
      const countriesVisited = S.visitedCountries(t);
      const groups = {};
      const extraOnly = new Set(t.visits.countries || []);
      extraOnly.forEach((c) => { groups[c] = groups[c] || []; });
      (t.visits.regions || []).forEach((id) => {
        const r = S.regionById(id, t);
        if (!r) return;
        (groups[r.c || ''] = groups[r.c || ''] || []).push(r);
      });
      const active = Object.keys(groups);
      const activeHTML = active.length ? active.map((code) => {
        const c = S.countryByCode(code);
        const title = code === 'KOR' ? '우리나라' : (c.n || '기타');
        const chips = (groups[code] || []).map((r) =>
          '<span class="region-chip">' + esc(r.name) + '<button type="button" data-rm="' + esc(r.id) + '" aria-label="표시 끄기">✕</button></span>').join('');
        return '<div class="region-group"><h4><span>' + c.f + '</span>' + esc(title) + '</h4>' + (chips ? '<div class="chips">' + chips + '</div>' : '<div class="places-empty" style="margin-top:4px">나라만 다녀온 곳으로 표시돼 있어요</div>') + '</div>';
      }).join('') : '<div class="places-empty">아직 다녀온 곳이 없어요. 아래에서 지역을 추가해 보세요.</div>';

      const selCountry = S.countryByCode(sel);
      const sugs = suggestionsFor(sel).filter((r) => !visited.has(r.id));
      const sugsHTML = sugs.length ? sugs.slice(0, 40).map((r) => '<button type="button" data-add="' + esc(r.id) + '">＋ ' + esc(r.name) + '</button>').join('') : '<span class="places-empty">추천 지역을 모두 표시했어요 — 아래에 이름을 직접 넣어도 돼요</span>';
      const selIsCountryVisited = countriesVisited.some((x) => x.c === sel);

      sh.body.querySelector('#rmBody').innerHTML =
        '<div class="sec-head" style="margin-top:2px"><h2>다녀온 곳</h2><span>' + countriesVisited.length + '개 나라 · ' + (t.visits.regions || []).length + '곳</span></div>' +
        activeHTML +
        '<div class="sec-head"><h2>지역 추가</h2><span>누르면 바로 색칠돼요</span></div>' +
        '<label class="field" style="margin-top:0"><span>나라</span><select class="input" id="rmCountry">' +
          countries.map((c) => '<option value="' + c.c + '"' + (c.c === sel ? ' selected' : '') + '>' + c.f + ' ' + esc(c.n) + (c.i2 ? ' (' + c.i2 + ')' : '') + '</option>').join('') +
        '</select></label>' +
        '<div class="field"><span>' + esc(sel === 'KOR' ? '우리나라 시·도' : selCountry.n + ' 추천 지역') + ' — 누르면 추가</span><div class="sug">' + sugsHTML + '</div></div>' +
        '<div class="field"><span>지역 이름 직접 넣기</span><div style="display:flex;gap:6px"><input class="input" id="rmName" maxlength="20" placeholder="예: 후쿠오카 · 교토" style="flex:1"><button class="btn soft sm" type="button" id="rmAdd" style="width:70px;flex:none">추가</button></div></div>' +
        '<button class="btn ' + (selIsCountryVisited ? 'soft' : 'dash') + ' sm" type="button" id="rmCountryToggle" style="margin-top:9px">' +
          (sel === 'KOR' ? '우리나라' : esc(selCountry.n)) + ' ' + (selIsCountryVisited ? '다녀온 나라 표시 끄기' : '다녀온 나라로 표시') + '</button>' +
        '<div class="sheet-foot"><button class="btn primary" type="button" id="rmDone">완료</button></div>';
    }

    sh.body.addEventListener('change', (e) => {
      if (e.target.id === 'rmCountry') { sel = e.target.value; ui().regionSel = sel; draw(); }
    });
    sh.body.addEventListener('click', (e) => {
      const tBtn = e.target.closest('button');
      if (!tBtn) return;
      if (tBtn.id === 'rmDone') { sh.close(); return; }
      if (tBtn.id === 'rmAdd') {
        const name = sh.body.querySelector('#rmName').value.trim();
        if (!name) { FT.UI.toast('지역 이름을 넣어 주세요'); return; }
        const reg = S.addCustomRegion(t, sel, name, null, null);
        if (reg && !t.visits.regions.includes(reg.id)) {
          S.toggleRegion(t, reg.id);
          FT.UI.toast(name + '을(를) 다녀온 곳으로 표시했어요');
        }
        draw();
        return;
      }
      if (tBtn.id === 'rmCountryToggle') {
        const on = S.toggleCountry(t, sel);
        FT.UI.toast((sel === 'KOR' ? '우리나라' : S.countryByCode(sel).n) + (on ? '을(를) 다녀온 나라로 표시했어요' : ' 표시를 껐어요'));
        draw();
        return;
      }
      const add = tBtn.getAttribute('data-add');
      if (add) {
        if (!t.visits.regions.includes(add)) S.toggleRegion(t, add);
        draw();
        return;
      }
      const rm = tBtn.getAttribute('data-rm');
      if (rm) {
        if (t.visits.regions.includes(rm)) S.toggleRegion(t, rm);
        draw();
      }
    });
    draw();
  }

  FT.Kid = {
    svgs: { world: '', korea: '', koreaMuni: '' },
    schedBody: schedBody, mapBody: mapBody, allowanceBody: allowanceBody, afterRender: afterRender,
    applyMapClasses: applyMapClasses, syncMapDom: syncMapDom, autoPickTrip: autoPickTrip,
    openKidDiarySheet: openKidDiarySheet,
    worldPct: worldPct, koreaPct: koreaPct, orderedTrips: orderedTrips
  };
})(window.FT = window.FT || {});
