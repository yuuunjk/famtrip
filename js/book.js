/* ============================================================
   book.js — v1.11.0 📖 『추억 한 권』 PDF 내보내기 (3종 선택형)
     · 📖 가족 통합 책자 (FAMILY BOOK) — 표지·총 경비·숙소·항공·결제수단·현금 지갑·여정 + DAY 1 ~ 마지막 날 페이지
     · 🎒 LUKA 여행 일기장 (KID DIARY) — 표지·대표 사진·추억 지도(번호 핀) + DAY 1 ~ 마지막 날 페이지
     · 📄 1장 요약본 (SUMMARY) — 여행 내용만 담은 A4 딱 1장(제목 · 기간/장소/작성 메타 · 날짜별 주요 활동 · 체험 사진 2×2 · 느낀 점)
     · 모든 날짜가 날짜별 페이지로 나뉘어 한 권으로 이어지고(page-break),
       그날 고른 사진(최대 4장 · 고른 순서대로)이 그 날짜 페이지에 들어간다.
     · window.print() → 브라우저 'PDF로 저장' (기존 🧾 정산 요약 인쇄와 @media print 로 구분)
     · v1.9.0-r1: ✏️ PDF 만들기 전 '아이 이름' 입력칸 — 책 속 'LUKA의 오늘 생각'·'LUKA 여행 일기장' 등이 입력한 이름으로 바뀐다
       · 📸 날짜마다 사진 최대 4장 골라 넣기(고른 순서 1~4번대로 그 날짜 페이지에) · 표지 대표 사진은 여행 전체 사진 중 4장
       · 이름·고른 사진은 localStorage(famtrip.book.v1)에 여행별로 기억 — 동기화 데이터(ft_v1)는 건드리지 않는다 · 인쇄물에는 편집 칸이 나오지 않는다
     · v1.10.0: 📄 1장 요약본 — 탭 3종화(가족 · 여행 일기장 · 1장 요약본) · 느낀 점 입력칸(비우면 여행 기록으로 자동 요약)
       · 체험 사진 4장은 여행 전체 사진 고르기(공유 cover 슬롯) 그대로 → 2×2 사진 칸 · A4 딱 1장(초과하지 않게 컴팩트 · 느낀 점 줄 수 제한)
     · v1.10.0-r1: 📄 1장 요약본 간소화 — 학교·학년/반/번호·보호자·서명 등 행정 양식 칸 모두 제거, 여행 제목·기간·장소·작성(아이 이름)과 주요 활동·체험 사진·느낀 점만 담백하게. 예전 저장값(school/grade/guardian)은 읽지 않고 조용히 무시한다
     · v1.11.0: 📔 1장 요약본에 아이의 실제 종이 일기장 사진 첨부(최대 2장) — 고른 장수 0 / 1 / 2 에 따라 A4 1장 레이아웃이 자동으로 바뀐다
       · 2장(2안 주인공형) — 활동 요약 슬림 · 체험 사진 4열 한 줄 · {이름}의 여행 일기장 두 장 나란히 크게 · 하단 작성일 한 줄(느낀 점 칸 숨김)
       · 1장(1안 균형형) — 체험 사진 2×2 · {이름}의 느낀 점 · 일기장 좌우 2단(왼쪽 느낀 점 상자 / 오른쪽 손글씨 일기 1장 크게)
       · 0장 — v1.10.0-r1 깔끔 레이아웃 그대로(느낀 점 전체 폭) · 고른 일기장 ID 는 localStorage(famtrip.book.v1) trips[].summary.diary 에 여행별로 기억
   ============================================================ */
(function (FT) {
  'use strict';
  const S = FT.Store;
  const esc = S.esc;
  const A = FT.Actions = FT.Actions || {};
  const LOGO = 'icons/icon-192.png?v=1120r2';

  /* ---------------------------------------------------------- helpers */
  function koLong(iso) {
    const d = S.parseIso(iso);
    return d ? (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일 ' + S.weekdayOf(iso) + '요일' : '';
  }
  function koShort(iso) {
    const d = S.parseIso(iso);
    return d ? (d.getUTCMonth() + 1) + '/' + d.getUTCDate() + '(' + S.weekdayOf(iso) + ')' : '';
  }
  function rangeText(t) {
    const d = S.parseIso(t.start), e = S.parseIso(t.end);
    if (!d || !e) return '';
    const nights = Math.max(0, S.daysBetween(t.start, t.end));
    const a = d.getUTCFullYear() + '.' + (d.getUTCMonth() + 1) + '.' + d.getUTCDate() + '(' + S.weekdayOf(t.start) + ')';
    const b = (d.getUTCFullYear() === e.getUTCFullYear() && d.getUTCMonth() === e.getUTCMonth() ? '' : (e.getUTCMonth() + 1) + '.') + e.getUTCDate() + '(' + S.weekdayOf(t.end) + ')';
    return a + ' — ' + b + ' · ' + (nights ? nights + '박 ' + (nights + 1) + '일' : '당일치기');
  }
  function stripEmoji(v) {
    const raw = String(v == null ? '' : v);
    return raw.replace(/[\uD83C-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u27BF\uFE0F\u200D\u20E3]/g, '').replace(/\s+/g, ' ').trim() || raw.trim();
  }
  function labelOf(t, day) { return (t.dayLabels && t.dayLabels[day]) || S.dayLabel(t, day) || ''; }
  function photoImg(p) {
    if (!p) return '';
    if (p.demo && p.src) return p.src;
    return FT.Photos.peekThumb(p.id) || '';
  }
  function diaryImg(p) { return FT.Adult && FT.Adult.diaryPhotoSrc ? FT.Adult.diaryPhotoSrc(p) : photoImg(p); }
  function diaryHTML(text) { return esc(String(text || '')).replace(/\n/g, '<br>'); }
  function chunk(arr, n) { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; }
  function daysWord(n) { return n; }

  function dayItemsOf(t, day) { return S.dayItems(t, day); }
  function dayPhotosOf(t, day) {
    const out = [];
    dayItemsOf(t, day).forEach((it) => {
      (it.photoIds || []).forEach((id) => {
        const p = t.photos && t.photos[id];
        if (p) out.push({ photo: p, place: it.place, item: it });
      });
    });
    return out;
  }
  function totalPhotoCount(t) { return Object.keys(t.photos || {}).length; }
  function totalPlaceCount(t) { return (t.itinerary || []).filter((it) => !S.isUndecided(it)).length; }

  function repPhotos(t, max) {
    const order = [];
    const seen = new Set();
    const push = (ph) => { if (ph && !seen.has(ph.photo.id)) { seen.add(ph.photo.id); order.push(ph); } };
    // 먼저 날짜별 대표 사진 → 그 다음 나머지 사진 순서대로
    (t.days || []).forEach((day) => {
      dayItemsOf(t, day).forEach((it) => {
        const photos = (it.photoIds || []).map((id) => t.photos[id]).filter(Boolean);
        if (!photos.length) return;
        const rep = (it.repPhotoId && photos.find((p) => p.id === it.repPhotoId)) || photos[0];
        push({ photo: rep, place: it.place, item: it });
      });
    });
    (t.days || []).forEach((day) => dayPhotosOf(t, day).forEach(push));
    return order.slice(0, max);
  }

  /* ---------------------------------------------------------- ✏️ 책 속 이름 · 📸 사진 4장 고르기 (v1.9.0-r1)
     · '아이 이름' · 날짜별 고른 사진(최대 4장) · 표지 대표 사진(여행 전체 중 최대 4장)을
       localStorage(famtrip.book.v1)에 기억한다 — 동기화 데이터(ft_v1)는 건드리지 않아 안전하다
     · 저장값이 없거나 고른 사진이 지워졌으면 예전 자동 선택(그 날 첫 4장 · repPhotos)으로 돌아간다 */
  const BOOK_PREF_KEY = 'famtrip.book.v1';
  const MAX_PICK = 4;
  const MAX_DIARY_PICK = 2;
  const BK = { name: 'LUKA', days: {}, cover: null, tripId: '', summary: { thought: '', diary: null } };
  function blankSummary() { return { thought: '', diary: null }; }
  /** 예전 저장값의 school·grade·guardian 키는 더 이상 쓰지 않는다(오류 없이 무시)
      diary: null = 아직 안 고름(날짜 순서로 최대 2장 자동) · [] = 0장을 골랐음 · ['id', …] = 1~2장 고른 순서 */
  function normSummary(o) {
    const out = blankSummary();
    if (o && typeof o === 'object') {
      if (o.thought != null) out.thought = typeof o.thought === 'string' ? o.thought : String(o.thought);
      if (Array.isArray(o.diary)) out.diary = o.diary.filter((x) => typeof x === 'string').slice(0, MAX_DIARY_PICK);
    }
    return out;
  }

  function readBookPrefs() {
    try { const o = JSON.parse(localStorage.getItem(BOOK_PREF_KEY) || '{}'); return (o && typeof o === 'object') ? o : {}; } catch (e) { return {}; }
  }
  function writeBookPrefs(o) { try { localStorage.setItem(BOOK_PREF_KEY, JSON.stringify(o)); } catch (e) { /* 저장 공간 부족 등은 조용히 무시 */ } }
  function loadBookPrefs(tripId) {
    const all = readBookPrefs();
    const tp = (all.trips && all.trips[tripId]) || {};
    BK.name = typeof all.kidName === 'string' ? all.kidName : 'LUKA';
    BK.days = (tp.days && typeof tp.days === 'object' && !Array.isArray(tp.days)) ? tp.days : {};
    BK.cover = Array.isArray(tp.cover) ? tp.cover.slice(0, MAX_PICK) : null;
    BK.summary = normSummary(tp.summary);
    BK.tripId = tripId || '';
  }
  function saveBookPrefs() {
    const all = readBookPrefs();
    all.kidName = BK.name;
    all.trips = (all.trips && typeof all.trips === 'object') ? all.trips : {};
    const key = BK.tripId || '_';
    const tp = all.trips[key] = (all.trips[key] && typeof all.trips[key] === 'object') ? all.trips[key] : {};
    tp.days = BK.days;
    if (BK.cover) tp.cover = BK.cover; else delete tp.cover;
    tp.summary = normSummary(BK.summary);
    writeBookPrefs(all);
  }
  function kidName() { return String(BK.name == null ? '' : BK.name).trim() || 'LUKA'; }
  function hasBatchim(word) {
    const s = String(word || '').trim();
    if (!s) return false;
    const code = s.charCodeAt(s.length - 1);
    if (code < 0xAC00 || code > 0xD7A3) return false;
    return ((code - 0xAC00) % 28) !== 0;
  }
  /** '{이름}가' / '{이름}이' — 받침이 있으면 '이', 없으면 '가' (LUKA→가, 민준→이) */
  function kidGa() { const n = kidName(); return n + (hasBatchim(n) ? '이' : '가'); }

  function allTripPhotos(t) {
    const out = [], seen = {};
    (t.days || []).forEach((day) => dayPhotosOf(t, day).forEach((ph) => {
      if (seen[ph.photo.id]) return;
      seen[ph.photo.id] = 1;
      out.push(ph);
    }));
    Object.keys(t.photos || {}).forEach((id) => {
      if (seen[id]) return;
      const p = t.photos[id];
      if (p) out.push({ photo: p, place: p.place || '', item: null });
    });
    return out;
  }
  function dayPickIds(t, day) {
    const list = dayPhotosOf(t, day);
    const valid = {};
    list.forEach((ph) => { valid[ph.photo.id] = 1; });
    const saved = BK.days && BK.days[day];
    if (Array.isArray(saved)) {
      const ids = saved.filter((id) => valid[id]).slice(0, MAX_PICK);
      if (ids.length || saved.length === 0) return ids;
    }
    return list.slice(0, MAX_PICK).map((ph) => ph.photo.id);
  }
  function dayPicks(t, day) {
    const byId = {};
    dayPhotosOf(t, day).forEach((ph) => { byId[ph.photo.id] = ph; });
    return dayPickIds(t, day).map((id) => byId[id]).filter(Boolean);
  }
  function coverPickIds(t) {
    const valid = {};
    allTripPhotos(t).forEach((ph) => { valid[ph.photo.id] = 1; });
    if (Array.isArray(BK.cover)) {
      const ids = BK.cover.filter((id) => valid[id]).slice(0, MAX_PICK);
      if (ids.length || BK.cover.length === 0) return ids;
    }
    return repPhotos(t, MAX_PICK).map((ph) => ph.photo.id);
  }
  function coverPicks(t) {
    const byId = {};
    allTripPhotos(t).forEach((ph) => { byId[ph.photo.id] = ph; });
    return coverPickIds(t).map((id) => byId[id]).filter(Boolean);
  }
  function setPickIds(scope, ids) {
    const clean = ids.slice(0, MAX_PICK);
    if (scope === 'cover') BK.cover = clean;
    else { BK.days = BK.days || {}; BK.days[scope] = clean; }
    saveBookPrefs();
  }
  function togglePick(t, scope, photoId) {
    const list = scope === 'cover' ? allTripPhotos(t) : dayPhotosOf(t, scope);
    const valid = {};
    list.forEach((ph) => { valid[ph.photo.id] = 1; });
    if (!valid[photoId]) return false;
    const cur = (scope === 'cover' ? coverPickIds(t) : dayPickIds(t, scope)).slice();
    const at = cur.indexOf(photoId);
    let swapped = false;
    if (at >= 0) cur.splice(at, 1);
    else {
      if (cur.length >= MAX_PICK) { cur.shift(); swapped = true; }
      cur.push(photoId);
    }
    setPickIds(scope, cur.filter((id) => valid[id]));
    return swapped;
  }

  /* ---------------------------------------------------------- 📔 일기장 사진 고르기 (v1.11.0 · 최대 2장)
     · 여행의 날짜별 종이 일기장 사진(t.diaryPhotos[day])을 날짜 순서로 모아 고른다
     · 고른 장수 0 / 1 / 2 에 따라 1장 요약본 A4 레이아웃이 자동으로 바뀐다
     · 저장값이 없으면(null) 날짜 순서대로 최대 2장을 자동으로 고른다 · [] 는 0장을 직접 고른 상태 */
  function allDiaryPhotos(t) {
    const out = [], seen = {};
    const pushDay = (day) => {
      const list = S.diaryPhotosOf ? S.diaryPhotosOf(t, day) : ((t.diaryPhotos && t.diaryPhotos[day]) || []);
      list.forEach((p) => {
        if (!p || !p.id || seen[p.id]) return;
        seen[p.id] = 1;
        out.push({ photo: p, day: day || '' });
      });
    };
    (t.days || []).forEach(pushDay);
    Object.keys(t.diaryPhotos || {}).forEach((day) => { if ((t.days || []).indexOf(day) < 0) pushDay(day); });
    return out;
  }
  function diaryPickIds(t) {
    const valid = {};
    allDiaryPhotos(t).forEach((d) => { valid[d.photo.id] = 1; });
    const saved = BK.summary && Array.isArray(BK.summary.diary) ? BK.summary.diary : null;
    if (saved) {
      const ids = saved.filter((id) => valid[id]).slice(0, MAX_DIARY_PICK);
      if (ids.length || saved.length === 0) return ids;
    }
    return allDiaryPhotos(t).slice(0, MAX_DIARY_PICK).map((d) => d.photo.id);
  }
  function diaryPicks(t) {
    const byId = {};
    allDiaryPhotos(t).forEach((d) => { byId[d.photo.id] = d; });
    return diaryPickIds(t).map((id) => byId[id]).filter(Boolean);
  }
  function toggleDiaryPick(t, photoId) {
    const valid = {};
    allDiaryPhotos(t).forEach((d) => { valid[d.photo.id] = 1; });
    if (!valid[photoId]) return { ok: false, swapped: false };
    const cur = diaryPickIds(t).slice();
    const at = cur.indexOf(photoId);
    let swapped = false;
    if (at >= 0) cur.splice(at, 1);
    else {
      if (cur.length >= MAX_DIARY_PICK) { cur.shift(); swapped = true; }
      cur.push(photoId);
    }
    const clean = cur.filter((id) => valid[id]).slice(0, MAX_DIARY_PICK);
    BK.summary = normSummary(BK.summary);
    BK.summary.diary = clean;
    saveBookPrefs();
    return { ok: true, swapped: swapped };
  }

  /* ---------------------------------------------------------- money */
  function krwOf(t, list) { return FT.Adult && FT.Adult.listKrw ? FT.Adult.listKrw(t, list) : 0; }
  function curOf(t, e) { return (e && e.cur) || (t.kind === 'domestic' ? 'KRW' : 'JPY'); }
  function primaryText(t, list) {
    const ts = S.totalsByCur(t, list || []);
    if (!ts.length) return '0';
    return S.totalsText(ts, ' · ');
  }
  function rateNote() {
    const inf = FT.Rates && FT.Rates.info ? FT.Rates.info() : null;
    if (!inf) return '';
    const when = inf.rateDate ? inf.rateDate.replace(/-/g, '.') + ' 환율' : '';
    return [when, inf.sourceLabel].filter(Boolean).join(' · ');
  }

  /* ---------------------------------------------------------- 추억 지도 (번호 핀) */
  function visitedPlaces(t) {
    const out = [];
    const seen = new Set();
    const regions = S.visitedRegions ? S.visitedRegions(t) : [];
    regions.forEach((r) => {
      if (!r || r.lon == null || r.lat == null) return;
      const k = r.id || r.name;
      if (seen.has(k)) return;
      seen.add(k);
      out.push({ name: r.name, c: r.c || '', lon: Number(r.lon), lat: Number(r.lat) });
    });
    if (!out.length) {
      (S.visitedCountries ? S.visitedCountries(t) : []).forEach((c) => {
        if (!c || c.lon == null || c.lat == null) return;
        out.push({ name: c.c === 'KOR' ? '우리나라' : c.n, c: c.c, lon: Number(c.lon), lat: Number(c.lat) });
      });
    }
    if (!out.length) {
      const uniq = {};
      (t.itinerary || []).forEach((it) => {
        if (it.lat == null || it.lng == null) return;
        const k = it.geoLabel || it.place;
        if (!uniq[k]) uniq[k] = { name: it.geoLabel || it.place, c: '', lon: Number(it.lng), lat: Number(it.lat) };
      });
      Object.values(uniq).forEach((p) => out.push(p));
    }
    return out;
  }
  function memoryMapHTML(t, places) {
    if (!places.length) {
      return '<div class="bk-mapempty">아직 추억 지도에 표시한 곳이 없어요.<br>아이 모드 🗺️ 추억 지도에서 다녀온 곳을 눌러 색칠해 보세요!</div>';
    }
    const world = (FT.Kid && FT.Kid.svgs && FT.Kid.svgs.world) || '';
    const pct = (p) => {
      if (FT.Kid && FT.Kid.worldPct) { const r = FT.Kid.worldPct(p.lon, p.lat); return { x: r.x, y: r.y }; }
      return { x: 50, y: 50 };
    };
    const pts = places.map((p, i) => { const q = pct(p); return { x: q.x, y: q.y, name: p.name, n: i + 1 }; });
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs);
    const minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
    const spreadX = Math.max(maxX - minX, 1.2), spreadY = Math.max(maxY - minY, 1.2);
    const k = Math.max(1, Math.min(7, Math.min(56 / spreadX, 58 / spreadY)));
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    const tx = 50 - k * cx, ty = 50 - k * cy;
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const finalPts = pts.map((p) => ({ n: p.n, name: p.name, x: clamp(tx + k * p.x, 9, 91), y: clamp(ty + k * p.y, 12, 84) }));
    if (!world) {
      finalPts.forEach((p, i) => {
        const a = (i / Math.max(1, finalPts.length)) * Math.PI * 2 - Math.PI / 2;
        p.x = 50 + Math.cos(a) * 28 * (finalPts.length > 1 ? 1 : 0);
        p.y = 50 + Math.sin(a) * 26 * (finalPts.length > 1 ? 1 : 0);
      });
    }
    const route = finalPts.length > 1
      ? '<polyline points="' + finalPts.map((p) => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(' ') + '" fill="none" stroke="#D96B52" stroke-width="1.6" stroke-dasharray="2 4" stroke-linecap="round" stroke-linejoin="round" opacity=".8"/>'
      : '';
    const pins = finalPts.map((p) =>
      '<span class="bkm-pin' + (p.n === 1 ? ' first' : '') + '" style="left:' + p.x.toFixed(2) + '%;top:' + p.y.toFixed(2) + '%"><i>' + p.n + '</i></span>').join('');
    const legend = finalPts.map((p) => '<span class="bk-lg"><i>' + p.n + '</i>' + esc(p.name) + '</span>').join('');
    return '<div class="bk-mapcard">' +
      '<div class="bk-map-left">' +
        '<div class="bk-map-title">📍 추억 지도 — 우리가 다녀온 곳</div>' +
        '<div class="bk-map-desc">' + (t.days || []).length + '일 동안 <b>' + finalPts.length + '곳</b>을 다녀왔어요! ①~' + (finalPts.length > 1 ? '⑥' : '①') + '은 지도 핀과 같은 번호예요.</div>' +
        '<div class="bk-legend">' + legend + '</div>' +
      '</div>' +
      '<div class="bk-mapwrap">' +
        '<div class="bk-map-clip">' +
          (world ? '<div class="bk-map-world" style="transform:translate(' + tx.toFixed(2) + '%,' + ty.toFixed(2) + '%) scale(' + k.toFixed(2) + ')">' + world + '</div>' : '<div class="bk-map-plain"></div>') +
          '<svg class="bk-map-route" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">' + route + '</svg>' +
          pins +
        '</div>' +
      '</div>' +
    '</div>';
  }

  /* ---------------------------------------------------------- 공통 조각 */
  function footerHTML(t, right, page, total) {
    const r = right || rangeText(t);
    return '<footer class="bk-foot"><span><b>famtrip</b> · 추억 한 권 — 우리 가족 여행 기록</span><span class="bk-foot-line"></span><span>' + esc(r) + ' · ' + page + ' / ' + total + '</span></footer>';
  }
  function photoFig(ph) {
    const src = photoImg(ph.photo);
    return '<figure class="bk-ph">' + (src ? '<img src="' + esc(src) + '" alt="' + esc(ph.place) + '">' : '<div class="bk-ph-noimg">🖼</div>') +
      '<figcaption><b>' + esc(ph.place) + '</b></figcaption></figure>';
  }
  function polaroid(ph) {
    const src = photoImg(ph.photo);
    return '<figure class="bk-polaroid">' + (src ? '<img src="' + esc(src) + '" alt="' + esc(ph.place) + '">' : '<div class="bk-ph-noimg">🖼</div>') +
      '<figcaption class="cap gk">' + esc(ph.place) + '</figcaption></figure>';
  }
  function photoRows(photos, perRow, mode) {
    if (!photos.length) return '';
    const draw = mode === 'polaroid' ? polaroid : photoFig;
    return chunk(photos, perRow).map((row) => {
      const cells = row.map(draw).join('') + '<span class="bk-phsp"></span>'.repeat(Math.max(0, perRow - row.length));
      return '<div class="bk-phrow cnt-' + perRow + '">' + cells + '</div>';
    }).join('');
  }
  function diarySectionHTML(t, day) {
    const text = (t.diaries && t.diaries[day]) || '';
    const dps = S.diaryPhotosOf ? S.diaryPhotosOf(t, day) : ((t.diaryPhotos && t.diaryPhotos[day]) || []);
    const textHTML = text
      ? '<div class="bk-typed-lite">' + diaryHTML(text) + '</div>'
      : '<div class="bk-placeholder">이 날의 여행일지는 아직 없어요<br><small>아이 모드 📔 오늘의 생각 · 어른 모드 여행일지에서 써 보세요</small></div>';
    const paperHTML = dps.length
      ? chunk(dps, 2).map((row) => '<div class="bk-dprow cnt-2">' + row.map((p) => {
          const src = diaryImg(p);
          return '<figure class="bk-dph">' + (src ? '<img src="' + esc(src) + '" alt="종이 일기·그림 사진">' : '<div class="bk-ph-noimg">📔</div>') + '</figure>';
        }).join('') + '<span class="bk-phsp"></span>'.repeat(Math.max(0, 2 - row.length)) + '</div>').join('')
      : '<div class="bk-placeholder">종이 일기 · 그림 사진이 아직 없어요<br><small>📷·🖼 로 올린 종이 일기·그림이 여기에 그대로 실려요</small></div>';
    return '<div class="bk-rec-grid">' +
      '<article class="bk-memo">' +
        '<div class="bk-chip-row"><span class="bk-chip mom">✎ 우리 가족 여행일지</span>' +
          (dps.length ? '<span class="bk-minitag">종이 일기 · 그림 ' + dps.length + '장</span>' : '') + '</div>' +
        textHTML +
        (text ? '<div class="bk-memo-sign">— ' + esc(koShort(day)) + '</div>' : '') +
      '</article>' +
      '<article class="bk-memo bk-papercol">' +
        '<div class="bk-chip-row"><span class="bk-chip paper">📔 손으로 쓰고 그린 종이 일기 · 그림</span><span class="bk-minitag">종이 사진</span></div>' +
        paperHTML +
      '</article>' +
    '</div>';
  }

  /* ========================================================== 📖 가족 통합 책자 */
  function familyDayPage(t, day, idx, total) {
    const dayNo = (t.days || []).indexOf(day) + 1;
    const items = dayItemsOf(t, day);
    const photos = dayPhotosOf(t, day);
    const picks = dayPicks(t, day);
    const label = stripEmoji(labelOf(t, day));
    const tl = items.length ? items.map((it) => {
      const mv = [];
      if (it.moveMemo) mv.push(it.moveMemo);
      if (it.moveMin != null) mv.push('예상 ' + it.moveMin + '분');
      return '<div class="bk-tl">' +
        '<div class="bk-tl-time">' + esc(it.time || '시간 미정') + '</div>' +
        '<div class="bk-tl-txt"><b>' + esc(it.place) + '</b>' +
          (it.memo ? '<p>' + esc(it.memo) + '</p>' : '') +
          (mv.length ? '<em class="bk-tl-move">↓ ' + esc(mv.join(' · ')) + '</em>' : '') +
        '</div></div>';
    }).join('') : '<div class="bk-placeholder">이 날은 적어 둔 일정이 없어요</div>';
    const photoCountText = picks.length
      ? (photos.length > picks.length ? '전체 ' + photos.length + '장 중 고른 ' + picks.length + '장' : '사진 ' + picks.length + '장')
      : '0장';
    const photoCols = picks.length <= 2 ? 2 : (picks.length === 3 ? 3 : 4);
    const photoSection = picks.length
      ? '<div class="bk-sechead"><h2>그날의 사진</h2><span>' + photoCountText + '</span></div>' + photoRows(picks, photoCols, 'grid')
      : '<div class="bk-sechead"><h2>그날의 사진</h2><span>' + photoCountText + '</span></div><div class="bk-placeholder">' + (photos.length ? '이 날은 고른 사진이 없어요' : '이 날 올린 사진이 없어요') + '</div>';
    return '<section class="bk-page bk-daypage" data-day="' + esc(day) + '" data-dayno="' + dayNo + '">' +
      '<div class="bk-d1head">' +
        '<span class="bk-d1badge">DAY ' + dayNo + '</span>' +
        '<span class="bk-d1date">' + esc(koLong(day)) + '</span>' +
        (label ? '<span class="bk-d1tag">' + esc(label) + '</span>' : '') +
        '<span class="bk-d1extra">일정 ' + items.length + '곳 · 사진 ' + picks.length + '장</span>' +
      '</div>' +
      '<div class="bk-timeline">' + tl + '</div>' +
      photoSection +
      '<section class="bk-record">' +
        '<div class="bk-rec-head"><span class="bk-heart">♥</span><h2>가족의 기록</h2>' +
          '<span class="bk-rechint">' + esc(S.longDate(day)) + ' DAY ' + dayNo + ' — 여행일지 · ' + esc(kidName()) + '의 오늘 생각 · 종이 일기</span></div>' +
        diarySectionHTML(t, day) +
      '</section>' +
      footerHTML(t, koShort(day), idx + 2, total) +
    '</section>';
  }

  function familyCover(t, total) {
    const exps = t.expenses || [];
    const totalKrw = krwOf(t, exps);
    const curTotals = S.totalsByCur(t, exps);
    const famList = S.expensesByBudget(t, 'family');
    const kidList = S.expensesByBudget(t, 'kid');
    const pays = S.totalsByPay(t, exps);
    const wallet = S.walletBalances(t);
    const nights = Math.max(0, S.daysBetween(t.start, t.end));
    const curLine = curTotals.length
      ? curTotals.map((x) => S.curName(x.cur) + ' ' + S.money(x.cur, x.total)).join(' + ')
      : '아직 적은 경비가 없어요';
    const payChips = pays.map((p) =>
      '<span class="bk-payc ' + p.key + (p.count ? '' : ' zero') + '"><i>' + p.ico + ' ' + p.label + '</i><b>' + (p.totals.length ? esc(S.totalsText(p.totals)) : '0') + '</b><em>' + p.count + '건</em></span>').join('');
    const walletLine = wallet.length ? wallet.map((w) => {
      if (w.added > 0) return '<div class="bk-wbl"><span>' + esc(S.curName(w.cur)) + ' 남은 현금</span><b>' + esc(S.money(w.cur, w.balance)) + '</b><small>환전 ' + esc(S.money(w.cur, w.exchange)) + ' + 인출(수입) ' + esc(S.money(w.cur, w.withdraw)) + ' − 현금 지출 ' + esc(S.money(w.cur, w.spent)) + '</small></div>';
      return '<div class="bk-wbl"><span>' + esc(S.curName(w.cur)) + ' 현금</span><b>' + esc(S.money(w.cur, -w.spent)) + '</b><small>환전·인출 기록 없음 · 현금 지출 ' + esc(S.money(w.cur, w.spent)) + '</small></div>';
    }).join('') : '<div class="bk-wbl"><span>💴 현금 지갑</span><b>기록 없음</b><small>여행 중 환전 · ATM 인출을 적어 두면 남은 현금이 보여요</small></div>';

    const stays = S.staysAll(t);
    const stayHTML = stays.length ? stays.map((s) => {
      const n = Math.max(0, S.daysBetween(s.checkIn, s.checkOut));
      return '<div class="bk-info-row"><span class="bk-ii">🏨</span><div><b>' + esc(s.name) + '</b> ' + esc(S.shortDate(s.checkIn)) + '–' + esc(S.shortDate(s.checkOut)) + ' · ' + (n ? n + '박' : '당일') +
        (s.place || s.memo ? '<br><span class="bk-sub">' + esc([s.place, s.memo].filter(Boolean).join(' · ')) + '</span>' : '') + '</div></div>';
    }).join('') : '<div class="bk-info-row"><span class="bk-ii">🏨</span><div><span class="bk-sub">아직 적은 숙소가 없어요</span></div></div>';
    const flights = (t.flights || []);
    const flightHTML = flights.length ? flights.map((f) => {
      const times = [f.depTime, f.arrTime].filter(Boolean).join(' → ');
      return '<div class="bk-info-row"><span class="bk-ii">✈️</span><div><b>' + esc((f.label || '항공·교통') + (f.code ? ' ' + f.code : '')) + '</b><br><span class="bk-sub">' + esc([times, f.terminal].filter(Boolean).join(' · ')) + '</span></div></div>';
    }).join('') + (flights.some((f) => f.bookingRef) ? '<div class="bk-info-row"><span class="bk-ii">📍</span><div><span class="bk-sub">예약번호 ' + esc(Array.from(new Set(flights.map((f) => f.bookingRef).filter(Boolean))).join(' · ')) + '</span></div></div>' : '')
      : '<div class="bk-info-row"><span class="bk-ii">✈️</span><div><span class="bk-sub">아직 적은 항공·교통이 없어요</span></div></div>';
    const tickets = (t.tickets || []);
    const ticketLine = tickets.length
      ? '<div class="bk-info-row"><span class="bk-ii">🎫</span><div><b>티켓 · 바우처 ' + tickets.length + '장</b><br><span class="bk-sub">' + esc(tickets.slice(0, 3).map((k) => k.title).join(' · ')) + (tickets.length > 3 ? ' 외 ' + (tickets.length - 3) + '장' : '') + '</span></div></div>'
      : '';
    const dayCells = (t.days || []).map((d, i) => {
      const lab = stripEmoji(labelOf(t, d)) || '—';
      return '<div class="bk-dcell"><div class="bk-dc-date">' + esc(koShort(d)) + '</div><div class="bk-dc-name">' + esc(lab) + '</div></div>';
    }).join('');
    const tocHTML = (t.days || []).map((d, i) => {
      const lab = stripEmoji(labelOf(t, d)) || '—';
      return '<div class="bk-toc-row"><span class="bk-toc-day">DAY ' + (i + 1) + '</span><b>' + esc(koShort(d)) + '</b><em>' + esc(lab) + '</em>' +
        '<small>일정 ' + dayItemsOf(t, d).length + '곳 · 사진 ' + dayPicks(t, d).length + '장</small></div>';
    }).join('');

    return '<section class="bk-page bk-cover" data-cover="family">' +
      '<header class="bk-head">' +
        '<div class="bk-topline">' +
          '<div class="bk-brand"><img class="bk-logo" src="' + LOGO + '" alt=""><div><div class="bk-eyebrow">FAMTRIP · FAMILY JOURNAL</div><div class="bk-bookname">추억 한 권</div></div></div>' +
          '<div class="bk-edition"><i></i>가족 통합 책자 <b>FAMILY BOOK</b></div>' +
        '</div>' +
        '<div class="bk-title-row"><h1>' + esc(t.title) + '</h1><div class="bk-title-side">' + esc(rangeText(t)) + '</div></div>' +
        '<div class="bk-meta-row">' +
          (t.people ? '<span>👥 ' + esc(t.people) + '</span><i></i>' : '') +
          '<span>📍 일정 <b>' + totalPlaceCount(t) + '곳</b></span><i></i>' +
          '<span>📷 사진 <b>' + totalPhotoCount(t) + '장</b></span><i></i>' +
          '<span>🏨 숙소 <b>' + stays.length + '곳</b></span>' +
          (tickets.length ? '<i></i><span>🎫 티켓 <b>' + tickets.length + '장</b></span>' : '') +
        '</div>' +
      '</header>' +
      '<section class="bk-summary">' +
        '<div class="bk-card bk-cost">' +
          '<div class="bk-lab">총 경비 요약 <b>TRIP COST</b><span class="bk-right">' + esc(rateNote() || '') + '</span></div>' +
          '<div class="bk-cost-big"><span class="bk-approx">약</span><span class="bk-num">' + S.fmtNum(totalKrw) + '</span><span class="bk-unit">원</span></div>' +
          '<div class="bk-cost-sub">' + esc(curLine) + ' · 가족 경비 <b>' + esc(primaryText(t, famList)) + '</b> · ' + esc(kidName()) + ' 용돈 <b>' + esc(primaryText(t, kidList)) + '</b></div>' +
          '<div class="bk-payline">' + payChips + '</div>' +
        '</div>' +
        '<div class="bk-card bk-info">' +
          '<div class="bk-info-col"><div class="bk-lab">숙소 <b>STAY</b></div>' + stayHTML + ticketLine + '</div>' +
          '<div class="bk-info-col"><div class="bk-lab">항공 · 교통 <b>FLIGHT</b></div>' + flightHTML + '</div>' +
        '</div>' +
      '</section>' +
      '<section class="bk-walletbar">' +
        '<div class="bk-wb-title">💴 환전 현금 지갑 <small>환전 + 인출(수입) − 현금 지출 = 남은 현금 · 가족 경비 현금만 차감</small></div>' +
        '<div class="bk-wb-list">' + walletLine + '</div>' +
      '</section>' +
      '<section class="bk-days">' +
        '<div class="bk-sechead"><h2>' + (t.days || []).length + '일의 여정</h2><span>' + esc(koShort(t.start)) + ' → ' + esc(koShort(t.end)) + ' · 하루 한눈에</span></div>' +
        '<div class="bk-dayrow">' + dayCells + '</div>' +
        '<p class="bk-note">※ 다음 장부터 DAY 1 ~ DAY ' + (t.days || []).length + ' 까지 날짜별 페이지로 이어져요. 그날 고른 사진(최대 4장)이 실려요.</p>' +      '</section>' +
      '<section class="bk-toc">' +
        '<div class="bk-sechead"><h2>차례</h2><span>날짜별 페이지 · DAY 1 ~ DAY ' + (t.days || []).length + '</span></div>' +
        '<div class="bk-toc-grid">' + tocHTML + '</div>' +
      '</section>' +
      footerHTML(t, rangeText(t), 1, total) +
    '</section>';
  }

  function familyBookHTML(t) {
    const days = t.days || [];
    const total = days.length + 1;
    return familyCover(t, total) + days.map((d, i) => familyDayPage(t, d, i, total)).join('');
  }

  /* ========================================================== 🎒 LUKA 여행 일기장 */
  function destinationOf(t) {
    let s = String(t.title || '').replace(/^\s*[\d]{4}(\.\d{1,2})?(\.\d{1,2})?\s*/, '').trim();
    s = s.replace(/가족\s*여행|가족여행|여행/g, '').trim();
    return s || '';
  }
  function kidCover(t, total) {
    const dest = destinationOf(t);
    const nights = Math.max(0, S.daysBetween(t.start, t.end));
    const reps = coverPicks(t);
    const places = visitedPlaces(t);
    const polHTML = reps.length
      ? '<div class="bk-polaroids">' + reps.map(polaroid).join('') + '</div>'
      : '<div class="bk-placeholder">아직 모은 사진이 없어요 — 📷 사진을 올리면 여기에 폴라로이드처럼 모여요</div>';
    const dayCells = (t.days || []).map((d) => {
      const lab = stripEmoji(labelOf(t, d)) || '—';
      return '<div class="bk-dcell"><div class="bk-dc-date">' + esc(koShort(d)) + '</div><div class="bk-dc-name">' + esc(lab) + '</div></div>';
    }).join('');
    const tocHTML = (t.days || []).map((d, i) => {
      const lab = stripEmoji(labelOf(t, d)) || '—';
      return '<div class="bk-toc-row"><span class="bk-toc-day">DAY ' + (i + 1) + '</span><b>' + esc(koShort(d)) + '</b><em>' + esc(lab) + '</em>' +
        '<small>사진 ' + dayPicks(t, d).length + '장</small></div>';
    }).join('');
    return '<section class="bk-page bk-kidcover" data-cover="kid">' +
      '<header class="bk-banner">' +
        '<img class="bk-klogo" src="' + LOGO + '" alt="">' +
        '<div class="bk-bn-txt">' +
          '<div class="bk-eyebrow">MY ' + (dest ? esc(dest.toUpperCase()) + ' ' : '') + 'TRIP DIARY · ' + String(t.start).slice(0, 4) + '</div>' +
          '<h1>' + esc(kidName()) + '의 ' + (dest ? esc(dest) + ' ' : '') + '여행 일기장</h1>' +
          '<div class="bk-bn-sub"><b>' + esc(S.longDate(t.start)) + ' ~ ' + esc(S.longDate(t.end)) + '</b> · ' + (nights ? nights + '박 ' + (nights + 1) + '일' : '당일치기') + (t.people ? ' · ' + esc(t.people) : '') + '</div>' +
        '</div>' +
        '<div class="bk-sticker"><span class="bk-st-big">' + (nights ? nights + '박 ' + (nights + 1) + '일' : '당일') + '</span><span class="bk-st-small">★ ' + esc(dest || '여행') + ' ★</span></div>' +
      '</header>' +
      '<section class="bk-sec">' +
        '<div class="bk-sechead"><h2>📷 내가 모은 대표 사진들</h2><span>' + esc(kidGa()) + ' 직접 찍고 고른 사진 ' + reps.length + '장</span></div>' +
        polHTML +
      '</section>' +
      '<section class="bk-sec">' +
        '<div class="bk-sechead"><h2>🗓️ 우리 여행 날짜</h2><span>' + (t.days || []).length + '일 · 날짜별 페이지로 이어져요</span></div>' +
        '<div class="bk-dayrow">' + dayCells + '</div>' +
      '</section>' +
      '<section class="bk-sec">' +
        '<div class="bk-sechead"><h2>📖 이 책에 담긴 이야기</h2><span>DAY 1 ~ DAY ' + (t.days || []).length + '</span></div>' +
        '<div class="bk-toc-grid">' + tocHTML + '</div>' +
      '</section>' +
      memoryMapHTML(t, places) +
      footerHTML(t, rangeText(t) + ' · 나중에 커서 다시 펼쳐 보자!', 1, total) +
    '</section>';
  }

  function kidDayPage(t, day, idx, total) {
    const dayNo = (t.days || []).indexOf(day) + 1;
    const items = dayItemsOf(t, day);
    const photos = dayPhotosOf(t, day);
    const picks = dayPicks(t, day);
    const dps = S.diaryPhotosOf ? S.diaryPhotosOf(t, day) : ((t.diaryPhotos && t.diaryPhotos[day]) || []);
    const text = (t.diaries && t.diaries[day]) || '';
    const label = stripEmoji(labelOf(t, day));
    const placesHTML = items.length ? '<div class="bk-places">' + items.map((it, i) => {
      const first = (it.photoIds || []).map((id) => t.photos[id]).filter(Boolean)[0];
      const src = first ? photoImg(first) : '';
      return '<div class="bk-place">' +
        (src ? '<img src="' + esc(src) + '" alt="' + esc(it.place) + '">' : '<span class="bk-pl-noimg">📌</span>') +
        '<div class="bk-pl-txt"><div class="bk-pl-top"><span class="bk-pl-num">' + (i + 1) + '</span><b>' + esc(it.place) + '</b></div>' +
          (it.memo ? '<p>' + esc(it.memo) + '</p>' : '') + '</div></div>';
    }).join('') + '</div>' : '<div class="bk-placeholder">이 날은 간 곳이 없어요</div>';

    const photoBlock = picks.length
      ? photoRows(picks, picks.length <= 4 ? 4 : 5, 'polaroid')
      : '<div class="bk-placeholder">' + (photos.length ? '이 날은 고른 사진이 없어요' : '이 날 찍은 사진이 없어요') + '</div>';
    const photoHeadText = picks.length
      ? (photos.length > picks.length ? '전체 ' + photos.length + '장 중 고른 ' + picks.length + '장' : '사진 ' + picks.length + '장')
      : '0장';

    const typed = text
      ? '<div class="bk-typed"><p>' + diaryHTML(text) + '</p></div>'
      : '<div class="bk-placeholder">' + esc(kidName()) + '의 오늘 생각이 아직 없어요<br><small>아이 모드 📔 오늘의 생각에서 직접 써 보세요</small></div>';

    const paper = dps.length
      ? chunk(dps, 2).map((row) => '<div class="bk-dprow cnt-2">' + row.map((p) => {
          const src = diaryImg(p);
          return '<figure class="bk-dph">' + (src ? '<img src="' + esc(src) + '" alt="종이 일기·그림 사진">' : '<div class="bk-ph-noimg">📔</div>') + '</figure>';
        }).join('') + '<span class="bk-phsp"></span>'.repeat(Math.max(0, 2 - row.length)) + '</div>').join('')
      : '<div class="bk-placeholder">손으로 쓰고 그린 종이 일기 · 그림이 아직 없어요<br><small>📷·🖼 로 올려 보세요</small></div>';

    return '<section class="bk-page bk-kidday" data-day="' + esc(day) + '" data-dayno="' + dayNo + '">' +
      '<div class="bk-d1head">' +
        '<span class="bk-d1badge">DAY ' + dayNo + '</span>' +
        '<span class="bk-d1date">' + esc(koLong(day)) + '</span>' +
        (label ? '<span class="bk-d1tag">' + esc(label) + '</span>' : '') +
        '<span class="bk-d1extra">간 곳 ' + items.length + '곳 · 사진 ' + picks.length + '장</span>' +
      '</div>' +
      '<section class="bk-sec">' +
        '<div class="bk-sechead"><h2>📍 그날 갔던 곳</h2><span>' + esc(koLong(day)) + (label ? ' · ' + esc(label) : '') + '</span></div>' +
        placesHTML +
      '</section>' +
      '<section class="bk-sec">' +
        '<div class="bk-sechead"><h2>📷 오늘 찍은 사진</h2><span>' + photoHeadText + '</span></div>' +
        photoBlock +
      '</section>' +
      '<section class="bk-khero">' +
        '<div class="bk-khl">' +
          '<div class="bk-chip-row"><span class="bk-chip luka">⌨ ' + esc(kidName()) + '의 오늘 생각</span><span class="bk-minitag">키보드로 직접 타이핑</span></div>' +
          typed +
          '<div class="bk-typed-foot">⌨ 아이 모드에서 ' + esc(kidGa()) + ' 직접 쓴 글이 그대로 담겨요</div>' +
        '</div>' +
        '<div class="bk-khr">' +
          '<div class="bk-chip-row"><span class="bk-chip paper">✎ 손으로 쓰고 그린 종이 일기 · 그림</span><span class="bk-minitag">종이 사진' + (dps.length ? ' ' + dps.length + '장' : '') + '</span></div>' +
          paper +
        '</div>' +
      '</section>' +
      footerHTML(t, koShort(day) + ' · ' + t.title, idx + 2, total) +
    '</section>';
  }

  function kidBookHTML(t) {
    const days = t.days || [];
    const total = days.length + 1;
    return kidCover(t, total) + days.map((d, i) => kidDayPage(t, d, i, total)).join('');
  }

  /* ========================================================== 📄 1장 요약본 (여행일지 요약본)
     · 여행 내용만 담은 A4 딱 1장 — 흰 바탕 + 단정한 구분선 · 부산단디고딕 · 스티커·가격·앱 문구 없음
     · 학교·학년/반/번호·보호자·서명 같은 행정 양식 칸은 없다 · 느낀 점만 입력 칸(.bk-setup, no-print)에서 쓰고 비우면 여행 기록으로 자동 요약
     · 체험 사진 4장은 여행 전체 사진 고르기(공유 cover 슬롯) 그대로 → 2×2 사진 칸 */
  function sumVal(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }
  function sumDateDot(iso) {
    const d = S.parseIso(iso);
    return d ? d.getUTCFullYear() + '.' + (d.getUTCMonth() + 1) + '.' + d.getUTCDate() + '(' + S.weekdayOf(iso) + ')' : '';
  }
  function sumRange(t) {
    const a = sumDateDot(t.start), b = sumDateDot(t.end);
    if (!a || !b) return '';
    const nights = Math.max(0, S.daysBetween(t.start, t.end));
    return a + ' ~ ' + b + ' (' + (nights ? nights + '박 ' + (nights + 1) + '일' : '당일치기') + ')';
  }
  function sumRangeShort(t) {
    const d = S.parseIso(t.start), e = S.parseIso(t.end);
    if (!d || !e) return '';
    const nights = Math.max(0, S.daysBetween(t.start, t.end));
    const f = (x) => x.getUTCFullYear() + '.' + (x.getUTCMonth() + 1) + '.' + x.getUTCDate();
    return f(d) + ' ~ ' + f(e) + ' · ' + (nights ? nights + '박 ' + (nights + 1) + '일' : '당일치기');
  }
  function sumPlace(t) {
    const dest = destinationOf(t);
    const stays = S.staysAll(t).map((s) => sumVal(s.name)).filter(Boolean);
    const parts = [];
    if (dest) parts.push(dest);
    if (stays.length) parts.push(stays.slice(0, 3).join(', ') + (stays.length > 3 ? ' 외 ' + (stays.length - 3) + '곳' : ''));
    if (!parts.length && S.visitedRegions) {
      const regs = S.visitedRegions(t).map((r) => sumVal(r.name)).filter(Boolean).slice(0, 3);
      if (regs.length) parts.push(regs.join(', '));
    }
    return parts.join(' — ');
  }
  function sumDayActs(t, day) {
    const places = dayItemsOf(t, day).map((it) => sumVal(it && it.place)).filter(Boolean);
    if (!places.length) return '';
    return places.length > 4 ? places.slice(0, 4).join(' · ') + ' 외 ' + (places.length - 4) + '곳' : places.join(' · ');
  }
  function sumDaysHTML(t, twoOver) {
    const days = t.days || [];
    if (!days.length) return '<div class="bk-sum-nophoto">등록된 여행 일정이 없습니다.</div>';
    const rows = days.map((d, i) => {
      const lab = stripEmoji(labelOf(t, d));
      const act = sumDayActs(t, d);
      return '<div class="bk-sum-day">' +
        '<span class="bk-sum-dno">DAY ' + (i + 1) + '</span>' +
        '<span class="bk-sum-ddate">' + esc(koShort(d)) + '</span>' +
        (lab ? '<b class="bk-sum-dlab">' + esc(lab) + '</b>' : '') +
        '<span class="bk-sum-dact">' + esc(act || (lab ? '' : '일정 없음')) + '</span>' +
      '</div>';
    }).join('');
    const two = days.length > (twoOver == null ? 12 : twoOver);
    const style = two ? ' style="grid-template-rows:repeat(' + Math.ceil(days.length / 2) + ',auto)"' : '';
    return '<div class="bk-sum-days' + (two ? ' two' : '') + '"' + style + '>' + rows + '</div>';
  }
  function sumPhotosHTML(t) {
    const picks = coverPicks(t);
    if (!picks.length) return '<div class="bk-sum-nophoto">첨부한 체험 사진이 없습니다.</div>';
    return '<div class="bk-sum-photos cnt-' + picks.length + '">' + picks.map((ph, i) => {
      const src = photoImg(ph.photo);
      const cap = sumVal(ph.place) || sumVal(ph.item && ph.item.place) || '체험 사진';
      return '<figure class="bk-sum-ph">' +
        (src ? '<img src="' + esc(src) + '" alt="' + esc(cap) + '">' : '<div class="bk-sum-noimg">사진</div>') +
        '<figcaption><i>' + (i + 1) + '</i>' + esc(cap) + '</figcaption></figure>';
    }).join('') + '</div>';
  }
  /** 느낀 점을 비워 두었을 때: 여행일지(오늘의 생각) 문장을 앞에서부터 4문장 · 190자 안으로 모아 자연스럽게 요약 */
  function autoSumThought(t) {
    const sents = [];
    (t.days || []).forEach((d) => {
      const tx = String((t.diaries && t.diaries[d]) || '').trim();
      if (!tx) return;
      tx.split(/\n+/).forEach((line) => {
        const l = line.replace(/\s+/g, ' ').trim();
        if (!l) return;
        sents.push(/[.!?…~]$/.test(l) ? l : l + '.');
      });
    });
    if (sents.length) {
      const take = [];
      let len = 0;
      for (let i = 0; i < sents.length; i++) {
        const s = sents[i];
        if (take.length >= 4) break;
        if (take.length && len + s.length > 190) break;
        take.push(s); len += s.length + 1;
      }
      let out = take.join(' ');
      if (take.length < sents.length) out += ' 정말 즐거운 여행이었어요.';
      return out;
    }
    const dest = destinationOf(t) || '여행지';
    const n = (t.days || []).length || (Math.max(0, S.daysBetween(t.start, t.end)) + 1);
    return dest + '에서 ' + n + '일 동안 가족과 함께 여러 곳을 다녀왔어요. 새로운 것을 많이 보고 느낀 즐거운 여행이었어요.';
  }
  function sumThoughtText(t) {
    const mine = String((BK.summary && BK.summary.thought) || '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    return mine || autoSumThought(t);
  }
  function todayKo() {
    const n = new Date();
    return n.getFullYear() + '년 ' + (n.getMonth() + 1) + '월 ' + n.getDate() + '일';
  }
  /* 📔 일기장 사진 (v1.11.0) — 고른 장수 0 / 1 / 2 에 따라 A4 1장 레이아웃 자동 전환 */
  function sumDiaryImg(p, boxCls) {
    const src = diaryImg(p);
    return '<div class="' + (boxCls || 'o2-diary-pic') + '">' + (src ? '<img src="' + esc(src) + '" alt="종이 일기장 사진">' : '<div class="bk-sum-noimg">📔</div>') + '</div>';
  }
  function sumDiaryCaption(t, entry, idx, mode) {
    const day = entry.day || '';
    const date = day ? koShort(day) : '';
    let name;
    if (mode === 'one') name = '손글씨 일기';
    else {
      const di = (t.days || []).indexOf(day);
      const lab = stripEmoji(labelOf(t, day));
      if (di === 0) name = '첫날 일기';
      else if (lab) name = lab + ' 일기';
      else name = idx === 0 ? '첫 일기' : '여행 일기';
    }
    return '<figcaption>' + (date ? '<i>' + esc(date) + '</i>' : '') + '<span>' + esc(name) + '</span></figcaption>';
  }
  function summaryBookHTML(t) {
    const name = kidName();
    const place = sumPlace(t);
    const range = sumRange(t);
    const rangeShort = sumRangeShort(t);
    const thought = sumThoughtText(t);
    const picks = coverPicks(t);
    const dpicks = diaryPicks(t).slice(0, MAX_DIARY_PICK);
    const dc = dpicks.length;
    const layout = dc === 2 ? 'l2' : (dc === 1 ? 'l1' : 'l0');
    const many = (t.days || []).length > 8;
    let sec3 = '';
    if (dc === 2) {
      /* 2장 — 2안 주인공형: 일기장 두 장을 나란히 크게 (느낀 점 칸은 숨김) */
      sec3 = '<section class="bk-sum-sec">' +
        '<div class="bk-sum-h"><span class="bk-sum-num">3</span><h2>' + esc(name) + '의 여행 일기장</h2><span class="bk-sum-hr">손글씨 일기 ' + dc + '장</span></div>' +
        '<div class="o2-gallery">' + dpicks.map(function (d, i) {
          return '<figure class="o2-diary">' + sumDiaryImg(d.photo, 'o2-diary-pic') + sumDiaryCaption(t, d, i, 'two') + '</figure>';
        }).join('') + '</div>' +
      '</section>';
    } else if (dc === 1) {
      /* 1장 — 1안 균형형: 왼쪽 느낀 점 상자 · 오른쪽 손글씨 일기 1장 나란히 */
      const d0 = dpicks[0];
      sec3 = '<section class="bk-sum-sec">' +
        '<div class="bk-sum-h"><span class="bk-sum-num">3</span><h2>' + esc(name) + '의 느낀 점 · 일기장</h2><span class="bk-sum-hr">손글씨 일기 1장</span></div>' +
        '<div class="o1-wrap">' +
          '<div class="o1-thought">' +
            '<span class="o1-tag">느낀 점 · 배운 점</span>' +
            '<div class="o1-body"><p>' + esc(thought) + '</p></div>' +
            '<div class="o1-note">여행일지에 쓴 생각을 모아 정리했어요</div>' +
          '</div>' +
          '<figure class="o1-diary">' + sumDiaryImg(d0.photo, 'o1-diary-pic') + sumDiaryCaption(t, d0, 0, 'one') + '</figure>' +
        '</div>' +
      '</section>';
    } else {
      /* 0장 — v1.10.0-r1 깔끔 레이아웃 그대로 */
      sec3 = '<section class="bk-sum-sec">' +
        '<div class="bk-sum-h"><span class="bk-sum-num">3</span><h2>' + esc(name) + '의 느낀 점 · 배운 점</h2></div>' +
        '<div class="bk-sum-thought"><p>' + esc(thought) + '</p></div>' +
      '</section>';
    }
    return '<section class="bk-page bk-sumpage ' + layout + (dc && many ? ' many' : '') + '" data-book="summary" data-diary="' + dc + '">' +
      '<header class="bk-sum-head">' +
        '<div class="bk-sum-kick">교외체험학습 · 여행일지 요약본</div>' +
        '<h1>' + esc(t.title || '우리 가족 여행') + '</h1>' +
        (rangeShort ? '<div class="bk-sum-sub">' + esc(rangeShort) + '</div>' : '') +
      '</header>' +
      '<div class="bk-sum-meta">' +
        '<div class="bk-sum-mi bk-sum-mi-when"><span>기간</span><b>' + esc(range || '—') + '</b></div>' +
        '<div class="bk-sum-mi bk-sum-mi-where"><span>장소</span><b>' + esc(place || '—') + '</b></div>' +
        '<div class="bk-sum-mi bk-sum-mi-who"><span>작성</span><b>' + esc(name) + '</b></div>' +
      '</div>' +
      '<section class="bk-sum-sec">' +
        '<div class="bk-sum-h"><span class="bk-sum-num">1</span><h2>주요 활동 요약</h2><span class="bk-sum-hr">DAY 1 ~ DAY ' + (t.days || []).length + '</span></div>' +
        sumDaysHTML(t) +
      '</section>' +
      '<section class="bk-sum-sec">' +
        '<div class="bk-sum-h"><span class="bk-sum-num">2</span><h2>체험 사진</h2><span class="bk-sum-hr">' + picks.length + '장</span></div>' +
        sumPhotosHTML(t) +
      '</section>' +
      sec3 +
      '<footer class="bk-sum-foot"><span>작성일 ' + esc(todayKo()) + '</span></footer>' +
    '</section>';
  }

  /* ========================================================== 모달 · 인쇄 */
  function ensurePageRule() {
    let st = document.getElementById('bkPageRule');
    if (!st) {
      st = document.createElement('style');
      st.id = 'bkPageRule';
      st.textContent = '@page{size:A4 portrait;margin:0}';
      document.head.appendChild(st);
    }
  }
  function removePageRule() {
    const st = document.getElementById('bkPageRule');
    if (st && st.parentNode) st.parentNode.removeChild(st);
  }

  /* ---------------------------------------------------------- 📸 사진 4장 고르기 UI (모달 안 · 인쇄에 안 나옴) */
  function thumbHTML(ph, ids) {
    const id = ph.photo.id;
    const idx = ids.indexOf(id);
    const on = idx >= 0;
    const src = photoImg(ph.photo);
    return '<button type="button" class="bk-thumb' + (on ? ' on' : '') + '" data-bkphoto="' + esc(id) + '" aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + esc(ph.place || '사진') + '">' +
      (src ? '<img src="' + esc(src) + '" alt="">' : '<span class="bk-thumb-no">🖼</span>') +
      '<i class="bk-num"' + (on ? '' : ' hidden') + '>' + (on ? idx + 1 : '') + '</i></button>';
  }
  function pickGroupHTML(key, title, sub, list, ids, emptyText) {
    const thumbs = list.length
      ? '<div class="bk-thumbs">' + list.map((ph) => thumbHTML(ph, ids)).join('') + '</div>'
      : '<div class="bk-pickempty">' + esc(emptyText || '사진이 없어요') + '</div>';
    return '<div class="bk-pickgroup' + (ids.length >= MAX_PICK ? ' full' : '') + '" data-pkkey="' + esc(key) + '">' +
      '<div class="bk-pickhead"><b>' + esc(title) + '</b><span>' + esc(sub) + '</span><em class="bk-pickcount">' + ids.length + ' / ' + MAX_PICK + '</em></div>' +
      thumbs + '</div>';
  }
  function pickersHTML(t, kind) {
    let html = '';
    if (kind === 'kid' || kind === 'summary') {
      const all = allTripPhotos(t);
      const title = kind === 'summary' ? '체험 사진 4장 · 여행 전체' : '표지 대표 사진 · 여행 전체';
      html += pickGroupHTML('cover', title, all.length + '장 중 ' + MAX_PICK + '장', all, coverPickIds(t), '아직 올린 사진이 없어요');
    }
    if (kind === 'summary') return html;
    (t.days || []).forEach((day, i) => {
      const list = dayPhotosOf(t, day);
      const lab = stripEmoji(labelOf(t, day));
      html += pickGroupHTML(day, 'DAY ' + (i + 1) + ' · ' + koShort(day) + (lab ? ' ' + lab : ''), list.length + '장', list, dayPickIds(t, day), '이 날은 올린 사진이 없어요');
    });
    return html || '<div class="bk-pickempty">이 여행에는 아직 사진이 없어요</div>';
  }
  function pickHintText(kind) {
    return kind === 'kid'
      ? '표지 대표 사진은 여행 전체 중 · 날짜 페이지는 날마다 최대 4장'
      : kind === 'summary'
        ? '여행 전체 중 4장 · 고른 순서대로 2×2 사진 칸에 들어가요'
        : '날짜마다 최대 4장 · 고른 순서대로 책에 들어가요';
  }
  /* ---------------------------------------------------------- 📔 일기장 사진 고르기 UI (v1.11.0 · 모달 안 · 인쇄에 안 나옴) */
  function diaryThumbHTML(entry, ids) {
    const p = entry.photo;
    const id = p.id;
    const idx = ids.indexOf(id);
    const on = idx >= 0;
    const src = diaryImg(p);
    const lab = entry.day ? koShort(entry.day) : '';
    return '<button type="button" class="bk-dthumb' + (on ? ' on' : '') + '" data-bkdiary="' + esc(id) + '" aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + esc((lab ? lab + ' ' : '') + '일기장 사진') + '">' +
      '<span class="bk-dthumb-pic">' + (src ? '<img src="' + esc(src) + '" alt="">' : '<span class="bk-thumb-no">📔</span>') + '</span>' +
      '<span class="bk-dthumb-cap">' + esc(lab || '일기장') + '</span>' +
      '<i class="bk-num"' + (on ? '' : ' hidden') + '>' + (on ? idx + 1 : '') + '</i></button>';
  }
  function diaryPickerHTML(t) {
    const all = allDiaryPhotos(t);
    if (!all.length) return '<div class="bk-pickempty">아직 올린 종이 일기가 없어요 — 어른 모드 여행일지에서 📷·🖼로 올려 보세요</div>';
    const ids = diaryPickIds(t);
    return all.map((e) => diaryThumbHTML(e, ids)).join('');
  }
  function diaryCountHint(n) {
    return n === 2 ? '2장 — 일기장을 크게 나란히 (느낀 점 칸 숨김)'
      : n === 1 ? '1장 — 느낀 점과 일기장을 나란히'
      : '0장 — 깔끔한 요약 (느낀 점 전체 폭)';
  }
  function syncPickers(t, body) {
    const box = body && body.querySelector('#bkPickers');
    if (!box) return;
    box.querySelectorAll('.bk-pickgroup').forEach((g) => {
      const key = g.getAttribute('data-pkkey');
      const ids = key === 'cover' ? coverPickIds(t) : dayPickIds(t, key);
      const cnt = g.querySelector('.bk-pickcount');
      if (cnt) cnt.textContent = ids.length + ' / ' + MAX_PICK;
      g.classList.toggle('full', ids.length >= MAX_PICK);
      g.querySelectorAll('.bk-thumb').forEach((b) => {
        const n = ids.indexOf(b.getAttribute('data-bkphoto'));
        const on = n >= 0;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        const badge = b.querySelector('.bk-num');
        if (badge) { badge.hidden = !on; badge.textContent = on ? String(n + 1) : ''; }
      });
    });
  }

  function openBook(kind) {
    const t = S.currentTrip();
    if (!t) { FT.UI.toast('먼저 여행을 열어 주세요'); return; }
    if (FT.Rates) FT.Rates.ensure();
    loadBookPrefs(t.id);
    let curKind = kind === 'kid' ? 'kid' : (kind === 'summary' ? 'summary' : 'family');
    let resizeTimer = null;
    const sh = FT.UI.openSheet({
      kicker: '📖 추억 한 권 · ' + t.title,
      title: '추억 한 권 PDF 내보내기',
      wide: true,
      body: '<div id="bookBodyWrap">' +
          '<div class="bk-toolbar no-print">' +
            '<div class="seg bk-seg" role="tablist" aria-label="책자 종류">' +
              '<button type="button" data-bk="family" class="on">📖 가족 통합 책자</button>' +
              '<button type="button" data-bk="kid" id="bkTabKid">🎒 ' + esc(kidName()) + ' 여행 일기장</button>' +
              '<button type="button" data-bk="summary" id="bkTabSum">📄 1장 요약본</button>' +
            '</div>' +
            '<div class="bk-meta" id="bkMeta"></div>' +
          '</div>' +
          '<div class="bk-setup no-print" id="bkSetup">' +
            '<div class="bk-namerow">' +
              '<label class="bk-namelab" for="bkKidName">아이 이름</label>' +
              '<input class="bk-namein" id="bkKidName" type="text" maxlength="12" autocomplete="off" placeholder="예: 루카, LUKA" value="' + esc(BK.name || '') + '">' +
              '<span class="bk-namehint">비우면 LUKA 그대로</span>' +
            '</div>' +
            '<div class="bk-sumfields" id="bkSumFields" hidden>' +
              '<div class="bk-sumf" id="bkThoughtRow"><label class="bk-sumfl" for="bkThought">느낀 점·배운 점</label>' +
                '<textarea class="bk-sumfin" id="bkThought" rows="2" maxlength="600" placeholder="비워 두면 여행 기록으로 자동 요약해 채워요 · 직접 쓰면 그대로 들어가요">' + esc(BK.summary.thought || '') + '</textarea></div>' +
              '<div class="bk-sum-note2" id="bkSumDiaryNote" hidden>📔 일기장 2장 선택 시 일기장만 크게 들어갑니다 — 0장·1장을 고르면 느낀 점 칸이 나와요</div>' +
            '</div>' +
            '<div class="bk-pickhead2"><b>📸 사진 4장 고르기</b><span id="bkPickHint">' + esc(pickHintText(curKind)) + '</span></div>' +
            '<div class="bk-pickers" id="bkPickers"></div>' +
            '<div class="bk-diarypick" id="bkDiaryPickWrap" hidden>' +
              '<div class="bk-pickhead2 bk-dpickhead"><b>📔 일기장 사진 고르기 (최대 2장)</b><span id="bkDiaryHint"></span><em class="bk-pickcount" id="bkDiaryCount">0 / 2</em></div>' +
              '<div class="bk-dthumbs" id="bkDiaryThumbs"></div>' +
            '</div>' +
          '</div>' +
          '<div class="bk-shell"><div id="printBook" class="bk-doc" data-book="family"></div></div>' +
          '<div class="sheet-foot split no-print">' +
            '<button class="btn ghost" type="button" id="bkClose">닫기</button>' +
            '<button class="btn primary" type="button" id="bkPrint">🖨️ 인쇄 · PDF 저장</button>' +
          '</div>' +
        '</div>',
      onClose: function () {
        document.body.removeAttribute('data-print');
        removePageRule();
        window.removeEventListener('resize', onResize);
      }
    });
    sh.sheet.classList.add('bk-sheet');
    document.body.setAttribute('data-print', 'book');
    ensurePageRule();

    const bookEl = sh.body.querySelector('#printBook');
    const pickBox = sh.body.querySelector('#bkPickers');
    function applyZoom() {
      const shell = sh.body.querySelector('.bk-shell');
      if (!shell || !bookEl) return;
      const avail = Math.max(240, shell.clientWidth - 20);
      const z = Math.max(0.28, Math.min(1, avail / 794));
      bookEl.style.zoom = String(Math.round(z * 1000) / 1000);
    }
    function onResize() { if (resizeTimer) clearTimeout(resizeTimer); resizeTimer = setTimeout(applyZoom, 120); }
    window.addEventListener('resize', onResize);

    function paintPickers() {
      if (pickBox) pickBox.innerHTML = pickersHTML(t, curKind);
      const hint = sh.body.querySelector('#bkPickHint');
      if (hint) hint.textContent = pickHintText(curKind);
      paintDiaryPicker();
    }
    function paintDiaryPicker() {
      const dBox = sh.body.querySelector('#bkDiaryThumbs');
      if (dBox) dBox.innerHTML = diaryPickerHTML(t);
    }
    function paint() {
      bookEl.setAttribute('data-book', curKind);
      bookEl.innerHTML = curKind === 'kid' ? kidBookHTML(t) : (curKind === 'summary' ? summaryBookHTML(t) : familyBookHTML(t));
      const dp = diaryPicks(t).length;
      const sumBox = sh.body.querySelector('#bkSumFields');
      if (sumBox) {
        sumBox.hidden = curKind !== 'summary';
        const row = sh.body.querySelector('#bkThoughtRow');
        const note = sh.body.querySelector('#bkSumDiaryNote');
        if (row) row.hidden = (curKind === 'summary' && dp === 2);
        if (note) note.hidden = !(curKind === 'summary' && dp === 2);
      }
      const dWrap = sh.body.querySelector('#bkDiaryPickWrap');
      if (dWrap) dWrap.hidden = curKind !== 'summary';
      const dCnt = sh.body.querySelector('#bkDiaryCount');
      if (dCnt) dCnt.textContent = dp + ' / ' + MAX_DIARY_PICK;
      const dHint = sh.body.querySelector('#bkDiaryHint');
      if (dHint) dHint.textContent = diaryCountHint(dp);
      const pages = bookEl.querySelectorAll('.bk-page').length;
      const totalPhotos = totalPhotoCount(t);
      const included = (t.days || []).reduce((n, d) => n + dayPicks(t, d).length, 0);
      const photoMeta = included === totalPhotos ? ('사진 ' + totalPhotos + '장') : ('사진 ' + included + '장 / 전체 ' + totalPhotos + '장');
      const kidLabel = '🎒 ' + kidName() + ' 여행 일기장';
      const metaHTML = curKind === 'summary'
        ? '<b>📄 1장 요약본</b> · A4 세로 · 딱 1장 · 체험 사진 ' + coverPicks(t).length + '장 / 전체 ' + totalPhotos + '장 · 일기장 ' + dp + '장'
        : '<b>' + (curKind === 'kid' ? esc(kidLabel) : '📖 가족 통합 책자') + '</b> · A4 세로 · 총 ' + pages + '장 (표지 1 + DAY ' + (t.days || []).length + ')' + ' · ' + photoMeta;
      sh.body.querySelector('#bkMeta').innerHTML = metaHTML;
      sh.body.querySelectorAll('.bk-seg button').forEach((b) => b.classList.toggle('on', b.getAttribute('data-bk') === curKind));
      const kidTab = sh.body.querySelector('#bkTabKid');
      if (kidTab) kidTab.textContent = kidLabel;
      applyZoom();
    }
    const SUM_FIELDS = { bkThought: 'thought' };
    sh.body.addEventListener('input', (e) => {
      const id = e.target && e.target.id;
      if (id === 'bkKidName') {
        BK.name = e.target.value;
        saveBookPrefs();
        paint();
        return;
      }
      if (SUM_FIELDS[id]) {
        BK.summary = normSummary(BK.summary);
        BK.summary[SUM_FIELDS[id]] = e.target.value;
        saveBookPrefs();
        paint();
      }
    });
    sh.body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-bk]');
      if (b) {
        const raw = b.getAttribute('data-bk');
        const k = raw === 'kid' ? 'kid' : (raw === 'summary' ? 'summary' : 'family');
        if (k !== curKind) { curKind = k; paintPickers(); paint(); if (pickBox) pickBox.scrollTop = 0; }
        return;
      }
      const dth = e.target.closest('.bk-dthumb');
      if (dth) {
        const res = toggleDiaryPick(t, dth.getAttribute('data-bkdiary'));
        if (res.ok) {
          paintDiaryPicker();
          paint();
          if (res.swapped) FT.UI.toast('2장까지예요 — 먼저 고른 일기장이 빠졌어요', { ms: 1800 });
        }
        return;
      }
      const th = e.target.closest('.bk-thumb');
      if (th) {
        const grp = th.closest('.bk-pickgroup');
        const scope = grp ? grp.getAttribute('data-pkkey') : '';
        if (scope) {
          const swapped = togglePick(t, scope, th.getAttribute('data-bkphoto'));
          syncPickers(t, sh.body);
          paint();
          if (swapped) FT.UI.toast('4장까지예요 — 먼저 고른 사진이 빠졌어요', { ms: 1800 });
        }
        return;
      }
      if (e.target.closest('#bkClose')) { sh.close(); return; }
      if (e.target.closest('#bkPrint')) {
        try { window.print(); } catch (err) { FT.UI.toast('인쇄 창을 열지 못했어요'); }
      }
    });
    paintPickers();
    paint();
    // 레이아웃이 잡힌 뒤 한 번 더 배율을 맞춘다
    requestAnimationFrame(() => setTimeout(applyZoom, 60));
  }

  Object.assign(A, {
    'open-book': function () { openBook('family'); }
  });

  FT.Book = {
    open: openBook,
    familyHTML: familyBookHTML,
    kidHTML: kidBookHTML,
    summaryHTML: summaryBookHTML,
    allDiaryPhotos: allDiaryPhotos,
    diaryPicks: diaryPicks,
    visitedPlaces: visitedPlaces
  };
})(window.FT = window.FT || {});
