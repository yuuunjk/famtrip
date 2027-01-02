/* ============================================================
   store.js — 우리 가족 여행 기록 데이터 (localStorage)
   · 실제 기록: localStorage 'ft_v1'
   · 예시 여행: localStorage 'ft_v1_demo' (실제 기록과 완전히 분리 — 섞이지 않음)
   · 설정(Gemini 키·Apps Script 주소·가족 코드·모드): localStorage 'ft_settings_v1'
     → 설정은 내보내기·드라이브 동기화에 절대 싣지 않는다
   ============================================================ */
(function (FT) {
  'use strict';

  const REAL_KEY = 'ft_v1';
  const DEMO_KEY = 'ft_v1_demo';
  const SET_KEY = 'ft_settings_v1';

  const CURRENCIES = [
    { code: 'KRW', sym: '₩', name: '원화' },
    { code: 'JPY', sym: '¥', name: '엔화' },
    { code: 'USD', sym: '$', name: '달러' },
    { code: 'EUR', sym: '€', name: '유로' },
    { code: 'CNY', sym: '¥', name: '위안' },
    { code: 'TWD', sym: 'NT$', name: '대만 달러' },
    { code: 'THB', sym: '฿', name: '바트' },
    { code: 'VND', sym: '₫', name: '동' },
    { code: 'HKD', sym: 'HK$', name: '홍콩 달러' },
    { code: 'SGD', sym: 'S$', name: '싱가포르 달러' },
    { code: 'GBP', sym: '£', name: '파운드' },
    { code: 'AUD', sym: 'A$', name: '호주 달러' },
    { code: 'PHP', sym: '₱', name: '페소' },
    /* v1.5.0 — 나라별 자동 통화용 추가 통화 */
    { code: 'CHF', sym: 'Fr', name: '스위스 프랑' },
    { code: 'CAD', sym: 'C$', name: '캐나다 달러' },
    { code: 'NZD', sym: 'NZ$', name: '뉴질랜드 달러' },
    { code: 'MYR', sym: 'RM', name: '말레이시아 링깃' },
    { code: 'IDR', sym: 'Rp', name: '인도네시아 루피아' }
  ];
  const CUR_MAP = {};
  CURRENCIES.forEach((c) => { CUR_MAP[c.code] = c; });

  const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
  const pad2 = (n) => String(n).padStart(2, '0');

  /* v1.6.0 — 결제 수단: 현금 · 엄마 카드 · 아빠 카드 · 루카 용돈 (예전 'card' 는 엄마 카드로 본다) */
  const PAY_METHODS = [
    { key: 'cash', label: '현금', ico: '💵' },
    { key: 'mom', label: '엄마 카드', ico: '💳' },
    { key: 'dad', label: '아빠 카드', ico: '💳' },
    { key: 'kid', label: '루카 용돈', ico: '🧒' }
  ];
  function payKey(v) {
    if (v === 'mom' || v === 'dad' || v === 'kid' || v === 'cash') return v;
    if (v === 'card') return 'mom';
    return 'cash';
  }
  function payMethod(v) {
    const k = payKey(v);
    return PAY_METHODS.find((m) => m.key === k) || PAY_METHODS[0];
  }
  function payLabel(v) { return payMethod(v).label; }
  function payIcon(v) { return payMethod(v).ico; }
  function numOrNull(v) {
    if (v == null || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  /* v1.8.0-r1 — 📄 예약서 · 바우처 첨부(이미지 · PDF): 숙소 · 티켓 안에 dataUrl 로 보관
     [{ id, kind:'image'|'pdf', mime, name, dataUrl, size, kb, w, h }] — trip 과 함께 드라이브에 그대로 동기화된다 */
  function normAttachments(list) {
    if (!Array.isArray(list)) return [];
    return list.filter((a) => a && typeof a === 'object' && typeof a.dataUrl === 'string' &&
        /^data:(image\/[a-z0-9.+-]+|application\/pdf)[;,]/i.test(a.dataUrl))
      .map((a) => {
        const pdf = a.kind === 'pdf' || /^data:application\/pdf/i.test(a.dataUrl);
        const m = /^data:([^;,]+)/i.exec(a.dataUrl);
        const size = Math.max(0, Math.round(Number(a.size) || 0));
        const kb = Math.max(0, Math.round(Number(a.kb) || (size ? size / 1024 : 0)));
        return {
          id: a.id || uid('att'),
          kind: pdf ? 'pdf' : 'image',
          mime: pdf ? 'application/pdf' : String(a.mime || (m ? m[1] : 'image/jpeg')).trim().toLowerCase(),
          name: String(a.name || (pdf ? '예약서.pdf' : '예약서.jpg')).trim().slice(0, 80),
          dataUrl: a.dataUrl,
          size: size, kb: kb,
          w: Math.max(0, Math.round(Number(a.w) || 0)), h: Math.max(0, Math.round(Number(a.h) || 0))
        };
      });
  }

  /* ---------------------------------------------------------- util */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }
  function curSym(code) { return (CUR_MAP[code] && CUR_MAP[code].sym) || (code ? code + ' ' : ''); }
  function curName(code) { return (CUR_MAP[code] && CUR_MAP[code].name) || code || ''; }
  function fmtNum(n) {
    const v = Number(n) || 0;
    const neg = v < 0 ? '-' : '';
    const abs = Math.abs(v);
    const rounded = Math.round(abs * 100) / 100;
    const str = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
    return neg + str.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function money(cur, n) { return curSym(cur) + fmtNum(n); }
  /* v1.0.1 — 항목별 환율 메모: 숫자만 적으면 '100엔 = 935원'처럼 단위만 붙여 보여 준다 (금액 환산은 절대 하지 않음) */
  const RATE_UNIT = {
    JPY: [100, '엔'], VND: [100, '동'], USD: [1, '달러'], EUR: [1, '유로'], CNY: [1, '위안'],
    TWD: [1, '대만 달러'], THB: [1, '바트'], HKD: [1, '홍콩 달러'], SGD: [1, '싱가포르 달러'],
    GBP: [1, '파운드'], AUD: [1, '호주 달러'], PHP: [1, '페소'],
    CHF: [1, '프랑'], CAD: [1, '캐나다 달러'], NZD: [1, '뉴질랜드 달러'], MYR: [1, '링깃'], IDR: [100, '루피아']
  };
  function rateMemoText(text, cur) {
    const s = String(text == null ? '' : text).trim();
    if (!s) return '';
    if (!/^\d[\d,]*(?:\.\d+)?$/.test(s)) return s;
    const code = String(cur || 'JPY').toUpperCase();
    if (code === 'KRW') return s;
    const unit = RATE_UNIT[code];
    if (!unit) return s;
    return unit[0] + unit[1] + ' = ' + s + '원';
  }

  function parseIso(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    if (!m) return null;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return isNaN(d.getTime()) ? null : d;
  }
  function isoAdd(iso, n) {
    const d = parseIso(iso);
    if (!d) return iso;
    d.setUTCDate(d.getUTCDate() + n);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }
  function daysBetween(a, b) {
    const da = parseIso(a), db = parseIso(b);
    if (!da || !db) return 0;
    return Math.round((db - da) / 86400000);
  }
  function genDays(start, end) {
    if (!parseIso(start) || !parseIso(end)) return [];
    let s = start, e = end;
    if (daysBetween(s, e) < 0) { const t = s; s = e; e = t; }
    const out = [];
    let cur = s;
    let guard = 0;
    while (guard < 90) {
      out.push(cur);
      if (cur === e) break;
      cur = isoAdd(cur, 1);
      guard++;
    }
    return out;
  }
  function shortDate(iso) { const d = parseIso(iso); return d ? (d.getUTCMonth() + 1) + '/' + d.getUTCDate() : iso; }
  function weekdayOf(iso) { const d = parseIso(iso); return d ? WEEK[d.getUTCDay()] : ''; }
  function dateWithWeek(iso) { return shortDate(iso) + ' (' + weekdayOf(iso) + ')'; }
  /* v1.3.0-r1 — 📌 미정: 날짜를 아직 정하지 않은 '가고 싶은 곳 · 식당 · 카페'. 기존 itinerary 항목 그대로 date: 'undecided' */
  const UNDECIDED = 'undecided';
  function isUndecided(it) { return !!(it && it.date === UNDECIDED); }
  function longDate(iso) { const d = parseIso(iso); return d ? d.getUTCFullYear() + '.' + (d.getUTCMonth() + 1) + '.' + d.getUTCDate() + '(' + WEEK[d.getUTCDay()] + ')' : iso; }
  function rangeLabel(trip) {
    const d = parseIso(trip.start);
    const e = parseIso(trip.end);
    if (!d || !e) return '';
    const nights = daysBetween(trip.start, trip.end);
    const head = d.getUTCFullYear() + '.' + (d.getUTCMonth() + 1) + '.' + d.getUTCDate() + '(' + WEEK[d.getUTCDay()] + ')';
    const tail = (e.getUTCMonth() + 1) + '.' + e.getUTCDate() + '(' + WEEK[e.getUTCDay()] + ')';
    if (nights === 0) return head + ' · 당일치기';
    return head + ' ~ ' + tail + ' · ' + nights + '박 ' + (nights + 1) + '일';
  }
  function todayIso() {
    const now = new Date();
    return now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate());
  }

  /* v1.2.0 — 부부 가계부 시트의 mmdd 날짜 처리
     시트에 1228 · 102(숫자) · '0102' · '12/28' · '2026-12-28' 이 들어와도 MM·DD 를 읽어 4자리 'MMDD' 로 맞춘다 */
  function validMmdd(mm, dd) {
    const m = Number(mm), d = Number(dd);
    if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return '';
    return pad2(m) + pad2(d);
  }
  function parseMmdd(v) {
    if (v == null || v === '') return '';
    if (typeof v === 'number') {
      if (!isFinite(v)) return '';
      let s = String(Math.round(v));
      if (s.length === 8) return validMmdd(s.slice(4, 6), s.slice(6, 8));
      s = s.padStart(4, '0');
      if (s.length !== 4) return '';
      return validMmdd(s.slice(0, 2), s.slice(2, 4));
    }
    const s = String(v).trim();
    if (!s) return '';
    let m = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/.exec(s);
    if (m) return validMmdd(m[2], m[3]);
    m = /^(\d{1,2})[-./](\d{1,2})$/.exec(s);
    if (m) return validMmdd(m[1], m[2]);
    m = /^(\d{1,2})\s*월\s*(\d{1,2})\s*일?$/.exec(s);
    if (m) return validMmdd(m[1], m[2]);
    m = /^\d{1,4}$/.exec(s);
    if (m) {
      const p = s.padStart(4, '0');
      return validMmdd(p.slice(0, 2), p.slice(2, 4));
    }
    return '';
  }
  function mmddOf(iso) {
    const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    return m ? m[1] + m[2] : '';
  }
  /** mmdd → 이 여행의 날짜(YYYY-MM-DD). 여행 기간(days) 안에 같은 월·일이 있으면 그 날짜, 없으면 여행 시작 연도로 맞춘다 */
  function resolveMmdd(v, trip) {
    const key = parseMmdd(v);
    if (!key) return '';
    if (trip && Array.isArray(trip.days)) {
      const hit = trip.days.find((d) => mmddOf(d) === key);
      if (hit) return hit;
    }
    const start = trip && parseIso(trip.start) ? trip.start : todayIso();
    const end = trip && parseIso(trip.end) ? trip.end : start;
    const y0 = Number(start.slice(0, 4));
    const cands = [y0, y0 + 1, y0 - 1];
    for (let i = 0; i < cands.length; i++) {
      const iso = cands[i] + '-' + key.slice(0, 2) + '-' + key.slice(2, 4);
      if (parseIso(iso) && iso >= start && iso <= end) return iso;
    }
    const fallback = y0 + '-' + key.slice(0, 2) + '-' + key.slice(2, 4);
    return parseIso(fallback) ? fallback : '';
  }

  /* ---------------------------------------------------------- settings */
  let settingsCache = null;
  function getSettings() {
    if (settingsCache) return settingsCache;
    let o = {};
    try { o = JSON.parse(localStorage.getItem(SET_KEY) || '{}') || {}; } catch (e) { o = {}; }
    {
      const chosen = o.modeChosen === true || (o.mode === 'kid' && o.modeChosen === undefined);
      settingsCache = {
        geminiKey: String(o.geminiKey || ''),
        appsUrl: String(o.appsUrl || ''),
        familyCode: String(o.familyCode || ''),
        sheetId: String(o.sheetId || ''),
        // 사용자가 직접 고른 모드만 우선 유지한다. 예전 버전이 자동으로 적어 둔 mode:'adult'(modeChosen 없음)는 무시하고
        // 화면 폭으로 첫 모드를 정한다 — 예전에 고른 'kid'는 직접 고른 것으로 본다 (v1.0.1)
        mode: chosen ? (o.mode === 'kid' ? 'kid' : 'adult') : '',
        modeChosen: chosen,
        deviceId: String(o.deviceId || uid('dev')),
        lastSyncAt: Number(o.lastSyncAt || 0),
        lastRev: Number(o.lastRev || 0),
        /* v1.12.0-r7 — ☁️ 자동 실시간 동기화: 마지막으로 드라이브에 올라간 local updatedAt · 같은 원격 기록으로 이미 물어본 updatedAt */
        lastPushedAt: Number(o.lastPushedAt || 0),
        promptedRemoteAt: Number(o.promptedRemoteAt || 0),
        syncState: String(o.syncState || ''),
        /* v1.12.0 — 쇼핑 사진(캡처) 드라이브 동기화 상태 · 삭제 대기열 · 고아 정리 시각 · 재확인 시각 */
        capSync: String(o.capSync || ''),
        capDelQueue: Array.isArray(o.capDelQueue) ? o.capDelQueue.filter((x) => typeof x === 'string' && x) : [],
        capGcAt: Number(o.capGcAt || 0),
        capProbeAt: Number(o.capProbeAt || 0)
      };
    }
    if (!o.deviceId) saveSettings();
    return settingsCache;
  }
  function saveSettings() {
    try { localStorage.setItem(SET_KEY, JSON.stringify(settingsCache)); } catch (e) { /* 저장 못 해도 동작 */ }
  }
  function setSettings(patch) {
    settingsCache = Object.assign(getSettings(), patch || {});
    saveSettings();
    return settingsCache;
  }

  /* ---------------------------------------------------------- state */
  let real = null;
  let demo = null;
  let active = 'real';
  const listeners = [];

  function blankState() { return { v: 1, trips: [], currentTripId: null, updatedAt: 0 }; }

  function ensureTrip(t) {
    if (!t || typeof t !== 'object') return t;
    t.id = t.id || uid('trip');
    t.title = t.title || '우리 가족 여행';
    t.kind = t.kind === 'domestic' ? 'domestic' : 'abroad';
    t.start = t.start || todayIso();
    t.end = t.end || t.start;
    t.people = t.people || '';
    t.days = (Array.isArray(t.days) && t.days.length) ? t.days : genDays(t.start, t.end);
    if (!t.days.length) t.days = [t.start];
    t.dayLabels = t.dayLabels || {};
    t.diaries = t.diaries || {};
    // v1.2.0 — 종이 여행일지·그림 사진: { 'YYYY-MM-DD': [ {id,w,h,kb,createdAt,...} ] }
    t.diaryPhotos = (t.diaryPhotos && typeof t.diaryPhotos === 'object' && !Array.isArray(t.diaryPhotos)) ? t.diaryPhotos : {};
    Object.keys(t.diaryPhotos).forEach((k) => {
      if (!Array.isArray(t.diaryPhotos[k])) delete t.diaryPhotos[k];
      else t.diaryPhotos[k] = t.diaryPhotos[k].filter((p) => p && p.id);
    });
    // v1.2.0 — 부부 가계부 시트 탭 이름(기본 '후쿠오카') · 시트에서 지울 항목 id 대기열
    t.sheetTab = String(t.sheetTab || '').trim() || '후쿠오카';
    t.sheetDeletedIds = Array.isArray(t.sheetDeletedIds) ? t.sheetDeletedIds.filter((x) => typeof x === 'string' && x) : [];
    t.itinerary = Array.isArray(t.itinerary) ? t.itinerary : [];
    t.itinerary.forEach((it) => {
      it.id = it.id || uid('it');
      it.photoIds = Array.isArray(it.photoIds) ? it.photoIds : [];
      it.time = it.time || '';
      it.place = it.place || '';
      it.memo = it.memo || '';
      it.mapUrl = it.mapUrl || '';
      // v1.3.0-r1 — 🗺️ 일정 지도 좌표 (기존 데이터에는 없어도 그대로 호환)
      it.lat = numOrNull(it.lat);
      it.lng = numOrNull(it.lng);
      it.geoLabel = String(it.geoLabel || '').trim();
      // v1.6.0 — 🗺️ 이전 일정 → 이 일정까지 이동 메모 · 예상 시간(분)
      it.moveMemo = String(it.moveMemo || '').trim();
      const mm = it.moveMin;
      it.moveMin = (mm === '' || mm == null || !Number.isFinite(Number(mm))) ? null : Math.max(0, Math.round(Number(mm)));
    });
    t.photos = t.photos || {};
    t.expenses = Array.isArray(t.expenses) ? t.expenses : [];
    // v1.1.0 — 지출 구분: 'family'(가족 경비) / 'kid'(아이 용돈). 예전 기록에 없으면 가족 경비로 본다
    // v1.2.0 — sheet: 이 항목이 가계부 시트에 올라가 있음 / sheetDirty: 이 기기에서 고쳐서 시트로 보낼 차례
    t.expenses.forEach((e) => {
      if (!e || typeof e !== 'object') return;
      e.budget = e.budget === 'kid' ? 'kid' : 'family';
      /* v1.6.0 — 결제 수단: cash · mom · dad · kid (예전 card → mom) */
      e.pay = payKey(e.pay);
      if (e.sheet !== true) e.sheet = false;
      e.sheetDirty = e.sheetDirty === true;
    });
    /* v1.6.0 — 🎫 티켓 · 바우처 보관함 */
    t.tickets = Array.isArray(t.tickets) ? t.tickets.filter((k) => k && typeof k === 'object').map((k) => ({
      id: k.id || uid('tk'),
      kind: (k.kind === 'flight' || k.kind === 'pass' || k.kind === 'ticket' || k.kind === 'stay') ? k.kind : 'etc',
      title: String(k.title || '').trim() || '티켓',
      bookingRef: String(k.bookingRef || '').trim(),
      date: parseIso(k.date) ? k.date : '',
      time: String(k.time || '').trim(),
      captureId: k.captureId || null,
      captureSrc: k.captureSrc || null,
      /* v1.8.0-r1 — 📄 예약서 · 바우처 파일(PDF · 이미지) 첨부 */
      attachments: normAttachments(k.attachments),
      memo: String(k.memo || '').trim(),
      createdAt: Number(k.createdAt) || Date.now()
    })) : [];
    /* v1.6.0 — 💴 환전 현금 지갑: 초기 환전(exchange) · 중간 인출(withdraw, 수입) 기록 */
    t.wallet = Array.isArray(t.wallet) ? t.wallet.filter((w) => w && typeof w === 'object').map((w) => ({
      id: w.id || uid('wl'),
      date: parseIso(w.date) ? w.date : (t.start || todayIso()),
      kind: w.kind === 'withdraw' ? 'withdraw' : 'exchange',
      cur: String(w.cur || (t.kind === 'domestic' ? 'KRW' : 'JPY')).toUpperCase(),
      amount: Math.max(0, Number(w.amount) || 0),
      memo: String(w.memo || '').trim(),
      createdAt: Number(w.createdAt) || Date.now()
    })) : [];
    /* v1.8.0 — 💰 여행별 예산(원화 · 0 이면 미설정). 경비 탭 요약 카드의 '남은 예산'에 쓴다 */
    t.budget = Math.max(0, Math.round(Number(t.budget) || 0));
    t.expenseCats = (Array.isArray(t.expenseCats) && t.expenseCats.length) ? t.expenseCats : ['식비', '교통', '숙소', '입장료'];
    t.rates = Array.isArray(t.rates) ? t.rates : [];
    /* v1.5.0 — ✈️ 항공·교통 핵심 정보 (여행 전체에 한 번 적어 두는 비행기·기차·버스 편)
       [{ id, label:'가는 편', code:'KE703', depTime:'09:00', arrTime:'11:20', terminal:'인천 T2 → 나리타 T1', bookingRef:'ABC123', checkinUrl:'https://...', memo:'' }]
       v1.8.0-r3 — 📲 모바일 체크인 링크(checkinUrl): http(s)만 허용 · 스킴 없으면 https:// 자동 보정
       동기화(sync.js)는 trip 객체를 통째로 옮기므로 불러올 때 여기서 모양을 맞춰 준다 */
    t.flights = Array.isArray(t.flights) ? t.flights.filter((f) => f && typeof f === 'object').map((f) => ({
      id: f.id || uid('fl'),
      label: String(f.label || '').trim() || '항공·교통',
      code: String(f.code || '').trim(),
      depTime: String(f.depTime || '').trim(),
      arrTime: String(f.arrTime || '').trim(),
      terminal: String(f.terminal || '').trim(),
      bookingRef: String(f.bookingRef || '').trim(),
      checkinUrl: safeCheckinUrl(f.checkinUrl),
      memo: String(f.memo || '').trim()
    })) : [];
    /* v1.5.0 — 나라별 자동 통화의 수동 기본 통화(비워 두면 여행 지역으로 자동). 예: 'JPY' */
    const manCur = String(t.currency || '').trim().toUpperCase();
    t.currency = /^[A-Z]{3}$/.test(manCur) ? manCur : '';
    t.packing = Array.isArray(t.packing) ? t.packing : [];
    t.packingCats = (Array.isArray(t.packingCats) && t.packingCats.length) ? t.packingCats : ['아이 옷', '어른', '세면/약'];
    t.shopping = Array.isArray(t.shopping) ? t.shopping : [];
    /* v1.6.0 — 쇼핑 구매 확정(실제 가격 · 결제 수단 · 연결 경비) */
    t.shopping.forEach((s) => {
      if (!s || typeof s !== 'object') return;
      if (s.pay != null) s.pay = payKey(s.pay);
      s.paidPrice = (s.paidPrice === '' || s.paidPrice == null || !Number.isFinite(Number(s.paidPrice))) ? null : Math.max(0, Number(s.paidPrice));
      /* v1.7.0-r1 — 구매 확정 시 단가 · 개수 (예전 기록은 개수 1로 본다) */
      s.paidQty = (s.paidQty == null || s.paidQty === '' || !Number.isFinite(Number(s.paidQty)) || Number(s.paidQty) < 1) ? ((s.bought && s.paidPrice != null) ? 1 : null) : Math.floor(Number(s.paidQty));
      s.paidUnit = (s.paidUnit == null || s.paidUnit === '' || !Number.isFinite(Number(s.paidUnit)) || Number(s.paidUnit) < 0) ? null : Number(s.paidUnit);
      s.expenseId = s.expenseId || null;
      s.boughtDate = s.boughtDate || '';
    });
    t.stores = (Array.isArray(t.stores) && t.stores.length) ? t.stores : (t.kind === 'domestic' ? ['편의점', '기념품가게', '마트'] : ['돈키호테', '포켓몬센터', '디즈니스토어']);
    // v1.3.0 — 기간별 숙소: [{ id, name, checkIn, checkOut, place, mapUrl, memo }]
    t.stays = Array.isArray(t.stays) ? t.stays.filter((s) => s && typeof s === 'object').map((s) => {
      let checkIn = parseIso(s.checkIn) ? s.checkIn : (parseIso(s.from) ? s.from : (t.start || todayIso()));
      let checkOut = parseIso(s.checkOut) ? s.checkOut : (parseIso(s.to) ? s.to : checkIn);
      if (daysBetween(checkIn, checkOut) < 0) { const x = checkIn; checkIn = checkOut; checkOut = x; }
      return {
        id: s.id || uid('st'), name: String(s.name || '').trim() || '숙소',
        checkIn: checkIn, checkOut: checkOut,
        place: String(s.place || '').trim(), mapUrl: normalizeStayMapInput(s.mapUrl), memo: String(s.memo || '').trim(),
        // v1.12.0-r1 — 🛂 입국서류 · 🚕 현지 택시용 주소 (선택 입력 · 예전 숙소는 빈 값)
        postalCode: String(s.postalCode || '').trim(), addressEn: String(s.addressEn || '').trim(),
        addressJa: String(s.addressJa || '').trim(), phone: String(s.phone || '').trim(),
        // v1.12.0-r3 → r5 — 예전 선택값 보존(자동 판별에는 쓰지 않는다)
        taxiLang: normTaxiLang(s.taxiLang),
        // v1.3.0-r1 — 🗺️ 일정 지도에서 저장한 좌표·표시 이름
        lat: numOrNull(s.lat), lng: numOrNull(s.lng), geoLabel: String(s.geoLabel || '').trim(),
        // v1.8.0-r1 — 📄 숙소 예약서 파일(PDF · 이미지) 첨부
        attachments: normAttachments(s.attachments)
      };
    }) : [];
    // v1.3.0-r1 — 예전 단일 숙소(trip.hotel) 방식도 기간별 숙소(stays)처럼 지도·동선이 읽도록 한 번 옮겨 둔다
    if (!t.stays.length && t.hotel) {
      const h = (typeof t.hotel === 'string') ? { name: t.hotel } : t.hotel;
      const hName = String((h && (h.name || h.title)) || '').trim();
      if (hName) {
        let hIn = parseIso(h.checkIn) ? h.checkIn : (parseIso(h.startDate) ? h.startDate : t.start);
        let hOut = parseIso(h.checkOut) ? h.checkOut : (parseIso(h.endDate) ? h.endDate : t.end);
        if (daysBetween(hIn, hOut) < 0) hOut = hIn;
        t.stays.push({
          id: h.id || uid('st'), name: hName, checkIn: hIn, checkOut: hOut,
          place: String(h.place || h.address || '').trim(), mapUrl: normalizeStayMapInput(h.mapUrl || h.url || ''),
          memo: String(h.memo || '').trim(), postalCode: '', addressEn: '', addressJa: '', phone: '', taxiLang: '',
          lat: numOrNull(h.lat), lng: numOrNull(h.lng), geoLabel: String(h.geoLabel || '').trim()
        });
        delete t.hotel;
      }
    }
    t.visits = t.visits && typeof t.visits === 'object' ? t.visits : { countries: [], regions: [] };
    t.visits.countries = Array.isArray(t.visits.countries) ? t.visits.countries : [];
    t.visits.regions = Array.isArray(t.visits.regions) ? t.visits.regions : [];
    t.customRegions = Array.isArray(t.customRegions) ? t.customRegions : [];
    t.createdAt = Number(t.createdAt) || Date.now();
    t.updatedAt = Number(t.updatedAt) || t.createdAt;
    return t;
  }
  function ensureState(st) {
    if (!st || typeof st !== 'object') return blankState();
    st.v = 1;
    st.trips = Array.isArray(st.trips) ? st.trips.map(ensureTrip) : [];
    if (!st.trips.some((t) => t.id === st.currentTripId)) st.currentTripId = st.trips.length ? st.trips[st.trips.length - 1].id : null;
    st.updatedAt = Number(st.updatedAt) || 0;
    return st;
  }
  function loadKey(key) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      return ensureState(JSON.parse(raw));
    } catch (e) { return null; }
  }

  function init() {
    real = loadKey(REAL_KEY) || blankState();
    demo = loadKey(DEMO_KEY);
    active = 'real';
    getSettings();
    return state();
  }
  function state() { return active === 'demo' ? (demo || (demo = ensureState(FT.Demo ? FT.Demo.state() : blankState()))) : real; }
  function isDemo() { return active === 'demo'; }
  function realState() { return real; }
  function demoState() { return demo; }
  function setActive(name) {
    active = name === 'demo' ? 'demo' : 'real';
    if (active === 'demo' && !demo) demo = ensureState(FT.Demo ? FT.Demo.state() : blankState());
    emit('active');
  }
  function clearDemo() {
    demo = null;
    try { localStorage.removeItem(DEMO_KEY); } catch (e) { /* ignore */ }
    if (active === 'demo') active = 'real';
    emit('active');
  }
  function persistActive() {
    const st = state();
    st.updatedAt = Date.now();
    let ok = true;
    try { localStorage.setItem(active === 'demo' ? DEMO_KEY : REAL_KEY, JSON.stringify(st)); }
    catch (e) { ok = false; console.warn('famtrip: 저장 공간이 부족해 이 기기에 저장하지 못했어요', e); }
    if (active === 'real' && FT.Sync && FT.Sync.schedulePush) FT.Sync.schedulePush();
    return ok;
  }
  function save(reason) {
    persistActive();
    emit(reason || 'save');
  }
  /** 화면을 다시 그리지 않고 저장만 (아이 모드 손글씨 일기처럼 타이핑 중인 칸을 지키기 위해) */
  function saveQuiet() {
    persistActive();
  }
  function subscribe(fn) {
    listeners.push(fn);
    return function unsubscribe() { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); };
  }
  function emit(reason) { listeners.slice().forEach((fn) => { try { fn(reason); } catch (e) { console.error(e); } }); }

  /* ---------------------------------------------------------- trips */
  function getTrip(id) { return state().trips.find((t) => t.id === id) || null; }
  function currentTrip() { const st = state(); return st.trips.find((t) => t.id === st.currentTripId) || null; }
  function setCurrentTrip(id) { state().currentTripId = id; save('trip'); }

  function defaultCatsFor(kind) {
    return kind === 'domestic'
      ? { expenseCats: ['식비', '교통', '숙소', '입장료'], packingCats: ['아이 옷', '어른', '세면/약'], stores: ['편의점', '기념품가게', '마트'] }
      : { expenseCats: ['식비', '교통', '숙소', '입장료'], packingCats: ['아이 옷', '어른', '세면/약'], stores: ['돈키호테', '포켓몬센터', '디즈니스토어'] };
  }
  function createTrip(input) {
    const kind = input && input.kind === 'domestic' ? 'domestic' : 'abroad';
    const cats = defaultCatsFor(kind);
    let start = input.start || todayIso();
    let end = input.end || start;
    if (daysBetween(start, end) < 0) { const t = start; start = end; end = t; }
    const days = genDays(start, end);
    const t = ensureTrip({
      id: uid('trip'),
      title: String((input.title || '').trim() || (kind === 'domestic' ? '국내 가족여행' : '해외 가족여행')),
      kind: kind, start: start, end: end, people: String(input.people || '').trim(),
      sheetTab: String(input.sheetTab || '').trim() || '후쿠오카', sheetDeletedIds: [],
      days: days, dayLabels: {}, diaries: {}, diaryPhotos: {}, itinerary: [], photos: {},
      expenses: [], expenseCats: cats.expenseCats.slice(), rates: [], budget: 0,
      flights: [], currency: '',
      tickets: [], wallet: [],
      packing: [], packingCats: cats.packingCats.slice(),
      shopping: [], stores: cats.stores.slice(),
      visits: { countries: [], regions: [] }, customRegions: [],
      createdAt: Date.now(), updatedAt: Date.now()
    });
    const st = state();
    st.trips.push(t);
    st.currentTripId = t.id;
    save('trip');
    return t;
  }
  function updateTrip(id, patch) {
    const t = getTrip(id);
    if (!t) return null;
    const before = { start: t.start, end: t.end, kind: t.kind };
    Object.assign(t, patch || {});
    if (t.kind !== 'domestic') t.kind = 'abroad';
    if (t.start !== before.start || t.end !== before.end) {
      if (daysBetween(t.start, t.end) < 0) { const x = t.start; t.start = t.end; t.end = x; }
      t.days = genDays(t.start, t.end); // 날짜 칩은 여행 기간 그대로 (기간 밖 일정은 남겨 둠)
    }
    t.updatedAt = Date.now();
    save('trip');
    return t;
  }
  /* v1.8.0 — 여행 예산(원화) 저장. 0 이면 미설정 */
  function setTripBudget(trip, amount) {
    if (!trip) return 0;
    trip.budget = Math.max(0, Math.round(Number(amount) || 0));
    trip.updatedAt = Date.now();
    save('trip');
    return trip.budget;
  }
  function deleteTrip(id) {
    const st = state();
    const idx = st.trips.findIndex((t) => t.id === id);
    if (idx < 0) return null;
    const [removed] = st.trips.splice(idx, 1);
    if (st.currentTripId === id) st.currentTripId = st.trips.length ? st.trips[Math.max(0, idx - 1)].id : null;
    save('trip');
    return removed;
  }

  /* ---------------------------------------------------------- itinerary */
  function sortDay(trip, date) {
    const mine = [];
    const byDate = {};
    trip.itinerary.forEach((it) => {
      if (it.date === date) mine.push(it); else (byDate[it.date] = byDate[it.date] || []).push(it);
    });
    mine.sort((a, b) => {
      const ta = a.time || '99:99';
      const tb = b.time || '99:99';
      if (ta < tb) return -1;
      if (ta > tb) return 1;
      return 0;
    });
    byDate[date] = mine;
    const flat = [];
    Object.keys(byDate).sort().forEach((d) => { byDate[d].forEach((it) => flat.push(it)); });
    trip.itinerary = flat;
  }
  function dayItems(trip, date) {
    return trip.itinerary.filter((it) => it.date === date);
  }
  /* v1.5.0 — ⏰ 시간순 자동 정렬: '09:30' · '오전 9:30' · '오후 2시' · '2시 반' · '14시 30분' 같은 시각을 분(0~1439)으로 읽는다.
     읽을 수 없으면 null (정렬할 때 맨 뒤로) */
  function parseTimeMinutes(v) {
    let s = String(v == null ? '' : v).trim();
    if (!s) return null;
    s = s.replace(/\s+/g, ' ');
    let ampm = '';
    const pre = /^(오전|오후|새벽|아침|낮|저녁|밤|AM|PM)\s*/i.exec(s);
    if (pre) { ampm = pre[1].toLowerCase(); s = s.slice(pre[0].length); }
    if (!ampm) {
      const post = /\s*(오전|오후|AM|PM)$/i.exec(s);
      if (post) { ampm = post[1].toLowerCase(); s = s.slice(0, post.index); }
    }
    let h = null, m = 0;
    let siForm = false;
    let mm = /^(\d{1,2})\s*[:.]\s*(\d{1,2})/.exec(s);
    if (mm) { h = +mm[1]; m = +mm[2]; }
    else {
      mm = /^(\d{1,2})\s*시(?:\s*(\d{1,2})\s*분|\s*(반))?/.exec(s);
      if (mm) { h = +mm[1]; m = mm[2] ? +mm[2] : (mm[3] ? 30 : 0); siForm = true; }
    }
    if (h == null) {
      if (/^(\d{1,2})\s*$/.test(s)) { h = +s; m = 0; }
      else return null;
    }
    if (m > 59) return null;
    const isPm = /^(오후|낮|저녁|밤|점심|pm)/.test(ampm);
    const isAm = /^(오전|새벽|아침|am)/.test(ampm);
    if (isPm && h < 12) h += 12;
    if (isAm && h === 12) h = 0;
    /* parser.js 규칙과 동일: 오전·오후 없이 '1~6시'라고만 적었으면 오후로 본다 ('2시' → 14:00) */
    if (!ampm && siForm && h >= 1 && h <= 6) h += 12;
    if (h < 0 || h > 23) return null;
    return h * 60 + m;
  }
  /** 그 날의 일정을 시간 순으로 재정렬한다 (같은 시각 · 시간 없음은 원래 순서 유지, 시간 없는 항목은 맨 뒤) */
  function sortDayByTime(trip, date) {
    if (!trip || !date || date === UNDECIDED) return { moved: false, count: 0, timed: 0, untimed: 0 };
    const list = dayItems(trip, date);
    const timed = list.filter((it) => parseTimeMinutes(it.time) != null).length;
    const res = { moved: false, count: list.length, timed: timed, untimed: list.length - timed };
    if (list.length < 2) return res;
    const slots = [];
    trip.itinerary.forEach((it, i) => { if (it.date === date) slots.push(i); });
    const indexed = list.map((it, i) => ({ it: it, i: i, t: parseTimeMinutes(it.time) }));
    indexed.sort((a, b) => {
      const at = a.t == null ? Infinity : a.t;
      const bt = b.t == null ? Infinity : b.t;
      if (at !== bt) return at - bt;
      return a.i - b.i;
    });
    let changed = false;
    slots.forEach((slot, k) => {
      if (trip.itinerary[slot] !== indexed[k].it) changed = true;
      trip.itinerary[slot] = indexed[k].it;
    });
    if (changed) { trip.updatedAt = Date.now(); save('itinerary'); }
    res.moved = changed;
    return res;
  }
  /** v1.6.0 — 이동 메모만 조용히 저장 (시간·다른 값은 그대로) */
  function setItemMove(trip, itemId, memo, min) {
    const it = trip && trip.itinerary ? trip.itinerary.find((x) => x.id === itemId) : null;
    if (!it) return null;
    it.moveMemo = String(memo || '').trim();
    it.moveMin = (min === '' || min == null || !Number.isFinite(Number(min))) ? null : Math.max(0, Math.round(Number(min)));
    trip.updatedAt = Date.now();
    save('itinerary');
    return it;
  }
  /** v1.6.0 — 🧭 이전 일정 → 이 일정 구글 지도 길찾기 URL (좌표가 있으면 좌표로, 없으면 장소 이름으로) */
  function directionsLink(from, to) {
    const pt = (x) => {
      if (!x) return '';
      if (x.lat != null && x.lng != null) return encodeURIComponent(Number(x.lat) + ',' + Number(x.lng));
      return encodeURIComponent(x.place || '');
    };
    return 'https://www.google.com/maps/dir/?api=1&origin=' + pt(from) + '&destination=' + pt(to) + '&travelmode=transit';
  }
  function addItinerary(trip, rows) {
    const added = [];
    rows.forEach((r) => {
      const it = {
        id: uid('it'), date: r.date, time: r.time || '', place: String(r.place || '').trim(),
        memo: String(r.memo || '').trim(), mapUrl: String(r.mapUrl || '').trim(), photoIds: [], repPhotoId: null,
        lat: numOrNull(r.lat), lng: numOrNull(r.lng), geoLabel: String(r.geoLabel || '').trim(),
        moveMemo: String(r.moveMemo || '').trim(),
        moveMin: (r.moveMin === '' || r.moveMin == null || !Number.isFinite(Number(r.moveMin))) ? null : Math.max(0, Math.round(Number(r.moveMin)))
      };
      if (!it.place) return;
      trip.itinerary.push(it);
      added.push(it);
    });
    Array.from(new Set(added.map((a) => a.date))).forEach((d) => sortDay(trip, d));
    if (added.length) { trip.updatedAt = Date.now(); save('itinerary'); }
    return added;
  }
  function updateItineraryItem(trip, itemId, patch) {
    const it = trip.itinerary.find((x) => x.id === itemId);
    if (!it) return null;
    const oldDate = it.date;
    const oldPlace = it.place;
    Object.assign(it, patch || {});
    if (patch && patch.place != null) it.place = String(patch.place).trim();
    if (patch && patch.memo != null) it.memo = String(patch.memo).trim();
    if (patch && 'time' in patch && !patch.time) it.time = '';
    /* v1.6.0 — 🗺️ 이전 일정 → 이 일정까지 이동 메모 · 예상 시간(분) */
    if (patch && 'moveMemo' in patch) it.moveMemo = String(patch.moveMemo || '').trim();
    if (patch && 'moveMin' in patch) {
      const mm = patch.moveMin;
      it.moveMin = (mm === '' || mm == null || !Number.isFinite(Number(mm))) ? null : Math.max(0, Math.round(Number(mm)));
    }
    // v1.3.0-r1 — 장소 이름이 바뀌면 예전 좌표는 더 이상 이 일정의 위치가 아니다 (지도에서 새로 찾도록 비움)
    if (it.place !== oldPlace && !(patch && ('lat' in patch || 'lng' in patch))) {
      it.lat = null; it.lng = null; it.geoLabel = '';
    }
    if (patch && 'lat' in patch) it.lat = numOrNull(patch.lat);
    if (patch && 'lng' in patch) it.lng = numOrNull(patch.lng);
    if (patch && 'geoLabel' in patch) it.geoLabel = String(patch.geoLabel || '').trim();
    if (it.date !== oldDate) { sortDay(trip, oldDate); sortDay(trip, it.date); }
    else if (patch && patch.time != null) sortDay(trip, it.date);
    trip.updatedAt = Date.now();
    save('itinerary');
    return it;
  }
  function deleteItineraryItem(trip, itemId) {
    const idx = trip.itinerary.findIndex((x) => x.id === itemId);
    if (idx < 0) return null;
    const [removed] = trip.itinerary.splice(idx, 1);
    trip.updatedAt = Date.now();
    save('itinerary');
    return removed;
  }
  function moveItineraryItem(trip, itemId, dir) {
    const it = trip.itinerary.find((x) => x.id === itemId);
    if (!it) return false;
    const same = dayItems(trip, it.date);
    const i = same.indexOf(it);
    const j = i + dir;
    if (j < 0 || j >= same.length) return false;
    const a = same[i], b = same[j];
    const ia = trip.itinerary.indexOf(a), ib = trip.itinerary.indexOf(b);
    trip.itinerary[ia] = b;
    trip.itinerary[ib] = a;
    // 표시 순서를 고정하기 위해 시간도 서로 맞바꿔 정렬이 다시 흐트러지지 않게
    trip.updatedAt = Date.now();
    save('itinerary');
    return true;
  }
  function mapLinkFor(it) {
    if (it && it.mapUrl) return it.mapUrl;
    return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent((it && it.place) || '');
  }
  function mapsSearchLink(q) {
    return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q || '');
  }
  function dayLabel(trip, date) {
    const lab = (trip.dayLabels && trip.dayLabels[date]) || '';
    if (lab) return lab;
    const first = dayItems(trip, date)[0];
    return first ? first.place : '';
  }
  function setDayLabel(trip, date, label) {
    trip.dayLabels = trip.dayLabels || {};
    const v = String(label || '').trim();
    if (v) trip.dayLabels[date] = v; else delete trip.dayLabels[date];
    trip.updatedAt = Date.now();
    save('day');
  }

  /* v1.3.0 — 하루 통째 ⇄ 날 바꾸기: 일정 · 날짜 태그 · 그날 여행일지 · 일지 사진을 서로 맞바꾼다
     (경비와 숙소는 날짜 그대로 둔다) */
  function swapDays(trip, a, b) {
    if (!trip || !a || !b || a === b) return false;
    if (!Array.isArray(trip.days) || !trip.days.includes(a) || !trip.days.includes(b)) return false;
    trip.itinerary.forEach((it) => {
      if (it.date === a) it.date = b;
      else if (it.date === b) it.date = a;
    });
    sortDay(trip, a);
    sortDay(trip, b);
    const swapKey = (obj, delEmpty) => {
      obj = obj || {};
      const hasA = Object.prototype.hasOwnProperty.call(obj, a);
      const hasB = Object.prototype.hasOwnProperty.call(obj, b);
      const va = obj[a], vb = obj[b];
      if (hasB) obj[a] = vb; else delete obj[a];
      if (hasA) obj[b] = va; else delete obj[b];
      if (delEmpty && obj[a] && Array.isArray(obj[a]) && !obj[a].length) delete obj[a];
      if (delEmpty && obj[b] && Array.isArray(obj[b]) && !obj[b].length) delete obj[b];
      return obj;
    };
    trip.dayLabels = swapKey(trip.dayLabels || {});
    trip.diaries = swapKey(trip.diaries || {});
    trip.diaryPhotos = swapKey(trip.diaryPhotos || {}, true);
    trip.updatedAt = Date.now();
    save('swap');
    return true;
  }

  /* ---------------------------------------------------------- v1.3.0 기간별 숙소 */
  /* v1.8.0-r7 — 구글지도 앱 공유 문구 정리
     · "하카타 호텔\nhttps://maps.app.goo.gl/abc" 처럼 문구가 섞여 들어와도 https?:// URL 만 깔끔하게 뽑는다
     · 스킴 없이 붙여넣은 maps.app.goo.gl/… · goo.gl/maps/… · google.com/maps/… 도 https:// 를 붙여 살린다 */
  function trimMapUrlTail(u) {
    let s = String(u || '').trim();
    while (s.length && /[).,;:'"\]}>」』】]/.test(s.slice(-1))) s = s.slice(0, -1);
    return s;
  }
  function extractMapUrl(raw) {
    const s = String(raw == null ? '' : raw).trim();
    if (!s) return '';
    let m = s.match(/https?:\/\/[^\s<>"']+/i);
    if (m) return trimMapUrlTail(m[0]);
    m = s.match(/(?:^|\s)((?:maps\.app\.goo\.gl|goo\.gl|g\.co|maps\.google\.[a-z.]+|(?:www\.)?google\.[a-z.]+\/maps)[^\s<>"']*)/i);
    if (m) return 'https://' + trimMapUrlTail(m[1]);
    return '';
  }
  /* 순수 좌표 "35.6, 139.7" → 구글지도 검색 주소 (범위 밖이면 '') */
  function coordsMapUrl(raw) {
    const s = String(raw == null ? '' : raw).trim();
    const m = s.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    if (!m) return '';
    const lat = Number(m[1]), lng = Number(m[2]);
    if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return '';
    return 'https://www.google.com/maps/search/?api=1&query=' + lat + ',' + lng;
  }
  /* v1.8.0-r7 — 숙소 구글지도 주소 입력 정리: URL 추출 · 순수 좌표는 검색 주소로 · 나머지 글자는 검색어로 그대로 */
  function normalizeStayMapInput(raw) {
    const s = String(raw == null ? '' : raw).trim();
    if (!s) return '';
    const url = extractMapUrl(s);
    if (url) return url;
    const c = coordsMapUrl(s);
    if (c) return c;
    return s.replace(/\s+/g, ' ');
  }
  /* ========================================================== v1.12.0-r3 🚕 택시 안내 문구 다국어
     · 나라별 현지 언어 12종(일본 · 영어 · 중국 간체 · 홍콩 광둥어 · 대만 번체 · 태국 · 베트남 · 프랑스 · 스페인 · 이탈리아 · 독일 · 한국)
     · 여행 제목 · 숙소 주소 글자(히라가나·가타카나·한자·태국어·베트남어 등) · 영문/한국어 지명 키워드로 자동 판별 */
  const TAXI_LANGS = [
    { code: 'ja', label: '일본어', flag: '🇯🇵', native: '日本語', phrase: 'このホテルまでお願いします' },
    { code: 'en', label: '영어', flag: '🇺🇸', native: 'English', phrase: 'Please take me to this hotel' },
    { code: 'zh-CN', label: '중국(간체)', flag: '🇨🇳', native: '简体中文', phrase: '请送我到这家酒店' },
    { code: 'zh-HK', label: '홍콩(광둥어)', flag: '🇭🇰', native: '香港粵語', phrase: '唔該車我去呢間酒店' },
    { code: 'zh-TW', label: '대만(번체)', flag: '🇹🇼', native: '繁體中文', phrase: '請載我到這家飯店' },
    { code: 'th', label: '태국어', flag: '🇹🇭', native: 'ไทย', phrase: 'กรุณาพาไปโรงแรมนี้' },
    { code: 'vi', label: '베트남어', flag: '🇻🇳', native: 'Tiếng Việt', phrase: 'Làm ơn chở tôi đến khách sạn này' },
    { code: 'fr', label: '프랑스어', flag: '🇫🇷', native: 'Français', phrase: "Veuillez m'emmener à cet hôtel" },
    { code: 'es', label: '스페인어', flag: '🇪🇸', native: 'Español', phrase: 'Por favor, lléveme a este hotel' },
    { code: 'it', label: '이탈리아어', flag: '🇮🇹', native: 'Italiano', phrase: 'Per favore, mi porti a questo hotel' },
    { code: 'de', label: '독일어', flag: '🇩🇪', native: 'Deutsch', phrase: 'Bitte bringen Sie mich zu diesem Hotel' },
    { code: 'ko', label: '한국어', flag: '🇰🇷', native: '한국어', phrase: '이 호텔로 가 주세요' }
  ];
  const TAXI_LANG_MAP = {};
  TAXI_LANGS.forEach((x) => { TAXI_LANG_MAP[x.code] = x; });
  function normTaxiLang(v) {
    const raw = String(v == null ? '' : v).trim();
    if (!raw) return '';
    const low = raw.toLowerCase().replace(/_/g, '-');
    const hit = TAXI_LANGS.find((x) => x.code.toLowerCase() === low);
    return hit ? hit.code : '';
  }
  function taxiLangInfo(code) { return TAXI_LANG_MAP[normTaxiLang(code)] || TAXI_LANG_MAP.en; }
  function taxiPhrase(code) { return taxiLangInfo(code).phrase; }

  /* 지명 키워드 — 한국어 · 영어 · 현지 표기. 라틴 문자는 단어 경계로만 찾는다 (US ⊂ museum 방지) */
  const TAXI_PLACE_WORDS = {
    ja: ['일본', '도쿄', '동경', '오사카', '후쿠오카', '하카타', '교토', '오키나와', '나하', '삿포로', '홋카이도', '요코하마', '나고야', '고베', '아사쿠사', '신주쿠', '시부야', '긴자', '우에노', '이케부쿠로', '도톤보리', '하라주쿠', '도쿄 디즈니', '후지산', '하코네', '가마쿠라', '닛코', '히로시마', '마쓰야마', '구마모토', '가고시마', '가나자와', '도야마', '유니버설 스튜디오 재팬',
      'Japan', 'Tokyo', 'Osaka', 'Fukuoka', 'Hakata', 'Kyoto', 'Okinawa', 'Naha', 'Sapporo', 'Hokkaido', 'Yokohama', 'Nagoya', 'Kobe', 'Asakusa', 'Shinjuku', 'Shibuya', 'Ginza', 'Ueno', 'Ikebukuro', 'Dotonbori', 'Harajuku', 'Hakone', 'Kamakura', 'Nikko', 'Hiroshima', 'Matsuyama', 'Kumamoto', 'Kagoshima', 'Kanazawa', 'Toyama', 'JR Pass',
      '日本', '東京', '大阪', '福岡', '博多', '京都', '沖縄', '札幌', '横浜', '名古屋', '神戸', '奈良', '浅草', '新宿', '渋谷', '銀座', '上野', '池袋', '道頓堀', '原宿', '箱根', '鎌倉', '日光', '広島', '金沢', '富山'],
    en: ['영국', '런던', '잉글랜드', '맨체스터', '에든버러', '리버풀', '옥스퍼드', '케임브리지', '미국', '뉴욕', '로스앤젤레스', '샌프란시스코', '하와이', '호놀룰루', '와이키키', '괌', '사이판', '시카고', '라스베이거스', '시애틀', '보스턴', '워싱턴', '올랜도', '플로리다', '캘리포니아', '호주', '시드니', '멜버른', '브리즈번', '골드코스트', '캐나다', '밴쿠버', '토론토', '몬트리올', '뉴질랜드', '오클랜드', '싱가포르', '필리핀', '세부', '보라카이', '마닐라', '인도', '뉴델리', '뭄바이', '몰디브', '스리랑카', '남아프리카', '케이프타운', '두바이', '아부다비', '카타르', '도하', '이스라엘', '터키', '이스탄불', '아랍에미리트',
      'US', 'USA', 'U.S.A.', 'United States', 'America', 'American', 'UK', 'U.K.', 'United Kingdom', 'England', 'Britain', 'British', 'London', 'Manchester', 'Edinburgh', 'Liverpool', 'Oxford', 'Cambridge', 'New York', 'Los Angeles', 'San Francisco', 'Hawaii', 'Honolulu', 'Waikiki', 'Guam', 'Saipan', 'Chicago', 'Las Vegas', 'Seattle', 'Boston', 'Washington', 'Orlando', 'Florida', 'California', 'Australia', 'Sydney', 'Melbourne', 'Brisbane', 'Gold Coast', 'Canada', 'Vancouver', 'Toronto', 'Montreal', 'New Zealand', 'Auckland', 'Singapore', 'Philippines', 'Cebu', 'Boracay', 'Manila', 'India', 'New Delhi', 'Mumbai', 'Maldives', 'Sri Lanka', 'Cape Town', 'Dubai', 'Abu Dhabi', 'Qatar', 'Doha', 'Istanbul', 'Turkey', 'UAE'],
    'zh-CN': ['중국', '중국본토', '베이징', '북경', '상하이', '상해', '청두', '시안', '광저우', '선전', '항저우', '난징', '충칭', '우한', '샤먼', '칭다오', '쑤저우', '톈진', '하얼빈', '쿤밍', '구이린', '윈난', '리장', '장자제', '황산', '칭하이', '티베트', '내몽골', '상하이 디즈니', '베이징 디즈니',
      'China', 'Mainland China', 'Beijing', 'Peking', 'Shanghai', 'Chengdu', "Xi'an", 'Xian', 'Guangzhou', 'Shenzhen', 'Hangzhou', 'Nanjing', 'Chongqing', 'Wuhan', 'Xiamen', 'Qingdao', 'Suzhou', 'Tianjin', 'Harbin', 'Kunming', 'Guilin', 'Yunnan', 'Lijiang', 'Zhangjiajie', 'Shanghai Disney', 'Beijing Disney',
      '中国', '中国大陆', '北京', '上海', '成都', '西安', '广州', '深圳', '杭州', '南京', '重庆', '武汉', '厦门', '青岛', '苏州', '天津', '哈尔滨', '昆明', '桂林', '云南', '丽江', '张家界', '西藏', '内蒙古'],
    'zh-HK': ['홍콩', '홍콩섬', '마카오', '마카우', '침사추이', '몽콕', '몽곡', '코즈웨이베이', '완차이', '센트럴', '리펄스베이', '홍콩 디즈니', '홍콩국제공항', '란타우',
      'HK', 'Hong Kong', 'Hongkong', 'Kowloon', 'Macau', 'Macao', 'Mong Kok', 'Mongkok', 'Tsim Sha Tsui', 'Causeway Bay', 'Wan Chai', 'Central Hong Kong', 'Hong Kong Central', 'Repulse Bay', 'Lantau Island', 'Lantau', 'Stanley Market', 'Hong Kong Disneyland',
      '香港', '香港島', '澳門', '澳门', '九龍', '九龙', '尖沙咀', '旺角', '銅鑼灣', '铜锣湾', '灣仔', '湾仔', '中環', '中环', '香港迪士尼', '大嶼山', '大屿山'],
    'zh-TW': ['대만', '타이완', '타이베이', '가오슝', '타이중', '타이난', '화롄', '지우펀', '스펀', '예류', '단수이', '타이둥', '신베이', '타오위안', '신주', '컨딩', '지룽', '스린', '베이터우', '양밍산', '주펀',
      'Taiwan', 'Taipei', 'Kaohsiung', 'Taichung', 'Tainan', 'Hualien', 'Jiufen', 'Shifen', 'Yehliu', 'Tamsui', 'Danshui', 'Taipei 101', 'Xinyi', 'Beitou', 'Yangmingshan', 'Keelung', 'Taoyuan', 'Hsinchu', 'Taitung', 'Kenting',
      '台灣', '臺灣', '台湾', '臺北', '台北', '高雄', '臺中', '台中', '臺南', '台南', '花蓮', '花莲', '九份', '十分', '野柳', '淡水', '臺北101', '台北101', '信義', '信义', '北投', '陽明山', '阳明山', '基隆', '桃園', '桃园', '新竹', '臺東', '台东', '墾丁', '垦丁'],
    th: ['태국', '방콕', '푸켓', '치앙마이', '파타야', '끄라비', '치앙라이', '코사무이', '사무이', '화힌', '핫야이',
      'Thailand', 'Thai', 'Bangkok', 'Phuket', 'Chiang Mai', 'Chiangmai', 'Pattaya', 'Krabi', 'Chiang Rai', 'Koh Samui', 'Samui', 'Hua Hin', 'Hat Yai', 'Ayutthaya',
      'ประเทศไทย', 'กรุงเทพ', 'กรุงเทพฯ', 'ภูเก็ต', 'เชียงใหม่', 'พัทยา', 'กระบี่', 'เชียงราย', 'เกาะสมุย', 'หัวหิน', 'อยุธยา'],
    vi: ['베트남', '하노이', '호치민', '호찌민', '다낭', '나트랑', '냐짱', '푸꾸옥', '푸국', '호이안', '하롱', '하롱베이', '사파', '후에', '달랏', '무이네', '붕타우', '꼰다오', '메콩',
      'Vietnam', 'Viet Nam', 'Hanoi', 'Ho Chi Minh', 'Saigon', 'Da Nang', 'Danang', 'Nha Trang', 'Phu Quoc', 'Hoi An', 'Halong', 'Halong Bay', 'Sapa', 'Da Lat', 'Dalat', 'Mui Ne', 'Vung Tau', 'Mekong',
      'Việt Nam', 'Hà Nội', 'Hồ Chí Minh', 'Đà Nẵng', 'Nha Trang', 'Phú Quốc', 'Hội An', 'Hạ Long', 'Sa Pa', 'Huế', 'Đà Lạt'],
    fr: ['프랑스', '파리', '니스', '리옹', '마르세유', '보르도', '몽펠리에', '스트라스부르', '프로방스', '노르망디', '브르타뉴', '루앙', '베르사유', '디즈니랜드 파리', '몽생미셸', '콜마르', '안시', '샤모니', '코트다쥐르', '칸', '생트로페', '아비뇽', '툴루즈', '릴',
      'France', 'French', 'Paris', 'Lyon', 'Marseille', 'Bordeaux', 'Montpellier', 'Strasbourg', 'Provence', 'Normandy', 'Brittany', 'Rouen', 'Versailles', 'Disneyland Paris', 'Mont Saint-Michel', 'Colmar', 'Annecy', 'Chamonix', 'Cannes', 'Saint-Tropez', 'Avignon', 'Toulouse', 'Lille', 'Louvre', 'Eiffel', 'Champs-Élysées', 'Champs-Elysees', 'Montmartre', 'Saint-Germain', "Côte d'Azur", 'Rue de', 'Rue ', 'Hôtel de'],
    es: ['스페인', '마드리드', '바르셀로나', '세비야', '발렌시아', '그라나다', '말라가', '빌바오', '톨레도', '산세바스티안', '이비자', '마요르카', '테네리페', '지브롤터', '산티아고', '코르도바', '세고비아', '살라망카',
      'Spain', 'España', 'Espana', 'Spanish', 'Madrid', 'Barcelona', 'Seville', 'Sevilla', 'Valencia', 'Granada', 'Malaga', 'Málaga', 'Bilbao', 'Toledo', 'San Sebastian', 'Ibiza', 'Mallorca', 'Tenerife', 'Santiago de Compostela', 'Cordoba', 'Córdoba', 'Segovia', 'Salamanca', 'Sagrada Familia', 'Alhambra', 'Park Güell', 'Park Guell', 'Plaza Mayor', 'Calle ', 'Avenida '],
    it: ['이탈리아', '로마', '밀라노', '베니스', '베네치아', '피렌체', '피사', '나폴리', '아말피', '토스카나', '시칠리아', '코모', '베로나', '제노바', '볼로냐', '토리노', '소렌토', '카프리', '포지타노', '친퀘테레', '돌로미티', '바티칸',
      'Italy', 'Italia', 'Italian', 'Rome', 'Roma', 'Milan', 'Milano', 'Venice', 'Venezia', 'Florence', 'Firenze', 'Pisa', 'Naples', 'Napoli', 'Amalfi', 'Tuscany', 'Sicily', 'Sicilia', 'Como', 'Verona', 'Genoa', 'Bologna', 'Turin', 'Torino', 'Sorrento', 'Capri', 'Positano', 'Cinque Terre', 'Dolomites', 'Vatican', 'Piazza ', 'Viale ', 'Via Roma', 'Via Nazionale', 'Via Veneto', 'Veneto', 'Lombardy'],
    de: ['독일', '베를린', '뮌헨', '뮨헨', '프랑크푸르트', '함부르크', '쾰른', '하이델베르크', '뉘른베르크', '뒤셀도르프', '슈투트가르트', '드레스덴', '로텐부르크', '바이에른', '뮌스터', '라이프치히', '오스트리아', '비엔나', '잘츠부르크',
      'Germany', 'Deutschland', 'German', 'Berlin', 'Munich', 'München', 'Muenchen', 'Frankfurt', 'Hamburg', 'Cologne', 'Köln', 'Koeln', 'Heidelberg', 'Nuremberg', 'Nürnberg', 'Rothenburg', 'Bavaria', 'Bayern', 'Düsseldorf', 'Duesseldorf', 'Stuttgart', 'Dresden', 'Leipzig', 'Münster', 'Austria', 'Vienna', 'Wien', 'Salzburg', 'Straße', 'Strasse', 'Platz', 'Gasse', 'Bahnhof',
      '德国', '德國', '柏林', '慕尼黑', '法兰克福', '法蘭克福', '奥地利', '奧地利', '维也纳', '維也納'],
    ko: ['한국', '대한민국', '서울', '제주', '제주도', '부산', '인천', '대구', '대전', '광주', '울산', '경주', '강릉', '속초', '여수', '전주', '평창', '수원', '춘천', '가평', '양양', '포항', '거제', '통영', '안동', '담양', '보성', '단양', '태안', '파주', '애월', '성산', '중문',
      'Korea', 'South Korea', 'Seoul', 'Busan', 'Jeju', 'Incheon', 'Daegu', 'Daejeon', 'Gyeongju', 'Gangneung', 'Sokcho', 'Yeosu', 'Jeonju', 'Pyeongchang', 'Suwon', 'Chuncheon', 'Gapyeong', 'Gangwon', 'Korean']
  };
  /* 같은 점수면 이 순서가 이긴다 — 홍콩/마카오(zh-HK) · 대만(zh-TW) · 중국(zh-CN) 우선 분리 */
  const TAXI_KEY_PRIORITY = ['zh-HK', 'zh-TW', 'zh-CN', 'ja', 'th', 'vi', 'ko', 'fr', 'es', 'it', 'de', 'en'];
  function _taxiKwHit(text, kw) {
    const t = String(text || '').toLowerCase();
    const k = String(kw || '').toLowerCase().trim();
    if (!t || !k) return false;
    if (/^[a-z0-9 .'-]+$/.test(k)) {
      const esc = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
      try { return new RegExp('(^|[^a-z0-9])' + esc + '([^a-z0-9]|$)').test(t); } catch (e) { return t.indexOf(k) >= 0; }
    }
    return t.indexOf(k) >= 0;
  }
  function taxiKeyLang(text) {
    const s = String(text || '').trim();
    if (!s) return '';
    let best = '', bestScore = 0;
    TAXI_KEY_PRIORITY.forEach((code) => {
      const list = TAXI_PLACE_WORDS[code] || [];
      let score = 0;
      for (let i = 0; i < list.length; i++) { if (_taxiKwHit(s, list[i])) score++; }
      if (score > bestScore) { best = code; bestScore = score; }
    });
    return best;
  }
  /* 글자 모양으로 언어 찾기 — 태국 문자 · 가나 · 한자 · 베트남어 발음표시 · 독일어 움라우트 · 스페인어 ñ
     allowHangul=true 는 '현지어 주소' 칸처럼 거기에 적힌 주소가 곧 현지 언어일 때만 켠다 */
  function taxiScriptLang(text, allowHangul) {
    const s = String(text || '');
    if (!s) return '';
    if (/[\u0E00-\u0E7F]/.test(s)) return 'th';
    if (/[\u3040-\u30FF]/.test(s)) return 'ja';
    if (/[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/.test(s)) {
      const byKey = taxiKeyLang(s);
      if (byKey) return byKey;
      if (/[県駅辻ヶ]|丁目|番地|通り/.test(s)) return 'ja';
      if (/唔該|呢間|嘅|咗|喺|嚟/.test(s)) return 'zh-HK';
      if (/[區號樓臺灣門東車龍廣華國樂園館縣鄉漢語簡飯賓]/.test(s)) return 'zh-TW';
      if (/[区号楼湾门车龙广华国乐园馆县乡汉语简饭宾]/.test(s)) return 'zh-CN';
      return 'ja';
    }
    if (allowHangul && /[\uAC00-\uD7A3]/.test(s)) return 'ko';
    if (/[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i.test(s)) return 'vi';
    if (/[ßäöü]/i.test(s) && !/[éèêçœ]/i.test(s)) return 'de';
    if (/[ñ¿¡]/i.test(s)) return 'es';
    return '';
  }
  /* 🚕 택시 문구 언어 자동 판별: 저장된 선택 → 현지어 주소 → 숙소 글자 → 여행 제목 → 여행 전체 → 국내(ko) → 영어 기본 */
  function detectTaxiLang(trip, stay) {
    const st = stay || {};
    /* v1.12.0-r5 — 선택 칩 제거: 예전에 저장된 taxiLang 이 있어도 무시하고 여행지·주소로 자동 판별만 한다 */
    const localAddr = String(st.addressJa || '').trim();
    if (localAddr) {
      const byScript = taxiScriptLang(localAddr, true);
      if (byScript) return byScript;
      const byKey = taxiKeyLang(localAddr);
      if (byKey) return byKey;
    }
    const stayText = [st.place, st.name, st.addressEn, st.memo].filter(Boolean).join(' ');
    const stayScript = taxiScriptLang(stayText, false);
    if (stayScript) return stayScript;
    const stayKey = taxiKeyLang(stayText);
    if (stayKey) return stayKey;
    const title = String((trip && trip.title) || '').trim();
    const titleScript = taxiScriptLang(title, false);
    if (titleScript) return titleScript;
    const titleKey = taxiKeyLang(title);
    if (titleKey) return titleKey;
    if (trip) {
      const bits = [];
      (trip.stays || []).forEach((s) => { if (s && s !== st) bits.push(s.name, s.place, s.addressJa, s.addressEn, s.memo); });
      (trip.itinerary || []).forEach((it) => { if (it) bits.push(it.place, it.memo); });
      (trip.tickets || []).forEach((k) => { if (k) bits.push(k.title, k.memo); });
      (trip.flights || []).forEach((f) => { if (f) bits.push(f.label, f.terminal, f.memo); });
      const wide = bits.filter(Boolean).join(' ');
      const wideScript = taxiScriptLang(wide, false);
      if (wideScript) return wideScript;
      const wideKey = taxiKeyLang(wide);
      if (wideKey) return wideKey;
    }
    const cur = String((trip && trip.currency) || '').trim().toUpperCase();
    const curMap = { JPY: 'ja', KRW: 'ko', CNY: 'zh-CN', HKD: 'zh-HK', TWD: 'zh-TW', THB: 'th', VND: 'vi', USD: 'en', GBP: 'en', AUD: 'en', CAD: 'en', NZD: 'en', SGD: 'en', INR: 'en', PHP: 'en' };
    if (curMap[cur]) return curMap[cur];
    if (trip && trip.kind === 'domestic') return 'ko';
    return 'en';
  }
  function stayMapLink(stay) {
    const u = normalizeStayMapInput(stay && stay.mapUrl);
    if (/^https?:\/\//i.test(u)) return u;
    if (stay && stay.lat != null && stay.lng != null && isFinite(Number(stay.lat)) && isFinite(Number(stay.lng))) {
      return 'https://www.google.com/maps/search/?api=1&query=' + Number(stay.lat).toFixed(6) + ',' + Number(stay.lng).toFixed(6);
    }
    /* v1.12.0-r1 — 일본어 주소(addressJa)가 있으면 검색어로 먼저 쓴다 · 없으면 기존 위치(place) */
    const addr = String((stay && (stay.addressJa || stay.place)) || '').trim();
    return mapsSearchLink([(stay && stay.name) || '', addr, u].filter(Boolean).join(' '));
  }
  /* v1.12.0-r1 — 우편번호 표시: 앞의 〒 를 떼고, 7자리 숫자면 3-4 로 끊는다 (1600023 → 160-0023) */
  function stayPostal(stay) {
    const p = String((stay && stay.postalCode) || '').trim().replace(/^〒\s*/, '');
    const compact = p.replace(/\s+/g, '');
    if (/^[0-9]{7}$/.test(compact)) return compact.slice(0, 3) + '-' + compact.slice(3);
    return p;
  }
  /** 이 날(date)에 묵는 숙소 — 체크인일 ~ 체크아웃일까지 보여 준다 */
  function staysForDay(trip, date) {
    if (!trip || !Array.isArray(trip.stays)) return [];
    return trip.stays.filter((s) => s && s.checkIn <= date && date <= s.checkOut)
      .sort((x, y) => (x.checkIn < y.checkIn ? -1 : x.checkIn > y.checkIn ? 1 : 0));
  }
  function staysAll(trip) {
    if (!trip || !Array.isArray(trip.stays)) return [];
    return trip.stays.slice().sort((x, y) => (x.checkIn < y.checkIn ? -1 : x.checkIn > y.checkIn ? 1 : 0));
  }
  /* v1.3.0-r1 — 🗺️ 일정 지도: 하루에 묵는 숙소 한 곳 (그날 새로 체크인하는 숙소 우선) */
  function stayForDate(trip, date) {
    const list = staysForDay(trip, date);
    if (!list.length) return null;
    const fresh = list.find((s) => s.checkIn === date);
    if (fresh) return fresh;
    return list[list.length - 1] || list[0];
  }
  function stayPeriodLabel(stay) {
    if (!stay) return '';
    const a = shortDate(stay.checkIn), b = shortDate(stay.checkOut);
    const nights = Math.max(0, daysBetween(stay.checkIn, stay.checkOut));
    return a === b ? a + ' · 당일' : a + '~' + b + ' · ' + nights + '박';
  }
  function stayRangeText(stay) {
    if (!stay) return '';
    const nights = Math.max(0, daysBetween(stay.checkIn, stay.checkOut));
    const tail = nights === 0 ? '당일' : nights + '박';
    return shortDate(stay.checkIn) + '(' + weekdayOf(stay.checkIn) + ') ~ ' + shortDate(stay.checkOut) + '(' + weekdayOf(stay.checkOut) + ') · ' + tail;
  }
  function addStay(trip, s) {
    if (!trip) return null;
    const name = String((s && s.name) || '').trim();
    if (!name) return null;
    let checkIn = parseIso(s.checkIn) ? s.checkIn : ((trip.days && trip.days[0]) || todayIso());
    let checkOut = parseIso(s.checkOut) ? s.checkOut : checkIn;
    if (daysBetween(checkIn, checkOut) < 0) { const x = checkIn; checkIn = checkOut; checkOut = x; }
    const item = {
      id: uid('st'), name: name, checkIn: checkIn, checkOut: checkOut,
      place: String(s.place || '').trim(), mapUrl: normalizeStayMapInput(s.mapUrl), memo: String(s.memo || '').trim(),
      postalCode: String(s.postalCode || '').trim(), addressEn: String(s.addressEn || '').trim(),
      addressJa: String(s.addressJa || '').trim(), phone: String(s.phone || '').trim(),
      taxiLang: normTaxiLang(s.taxiLang),
      lat: numOrNull(s.lat), lng: numOrNull(s.lng), geoLabel: String(s.geoLabel || '').trim(),
      attachments: normAttachments(s.attachments)
    };
    trip.stays = Array.isArray(trip.stays) ? trip.stays : [];
    trip.stays.push(item);
    trip.updatedAt = Date.now();
    save('stay');
    return item;
  }
  function updateStay(trip, id, patch) {
    const it = trip && Array.isArray(trip.stays) ? trip.stays.find((x) => x.id === id) : null;
    if (!it) return null;
    const oldName = it.name, oldPlace = it.place;
    Object.assign(it, patch || {});
    if (patch && patch.name != null) it.name = String(it.name || '').trim() || it.name;
    if (patch && patch.place != null) it.place = String(it.place || '').trim();
    if (patch && patch.mapUrl != null) it.mapUrl = normalizeStayMapInput(it.mapUrl);
    if (patch && patch.memo != null) it.memo = String(it.memo || '').trim();
    // v1.12.0-r1 — 🛂 입국서류 · 🚕 택시용 주소
    if (patch && 'postalCode' in patch) it.postalCode = String(patch.postalCode || '').trim();
    if (patch && 'addressEn' in patch) it.addressEn = String(patch.addressEn || '').trim();
    if (patch && 'addressJa' in patch) it.addressJa = String(patch.addressJa || '').trim();
    if (patch && 'phone' in patch) it.phone = String(patch.phone || '').trim();
    // v1.12.0-r3 → r5 — 예전 선택값 보존용 (자동 판별에는 쓰지 않는다)
    if (patch && 'taxiLang' in patch) it.taxiLang = normTaxiLang(patch.taxiLang);
    // v1.3.0-r1 — 숙소 이름·위치가 바뀌면 예전 좌표는 비운다 (지도에서 새로 찾도록)
    if ((it.name !== oldName || it.place !== oldPlace) && !(patch && ('lat' in patch || 'lng' in patch))) {
      it.lat = null; it.lng = null; it.geoLabel = '';
    }
    if (patch && 'lat' in patch) it.lat = numOrNull(patch.lat);
    if (patch && 'lng' in patch) it.lng = numOrNull(patch.lng);
    if (patch && 'geoLabel' in patch) it.geoLabel = String(patch.geoLabel || '').trim();
    if (patch && 'attachments' in patch) it.attachments = normAttachments(patch.attachments);
    if (it.checkIn && it.checkOut && daysBetween(it.checkIn, it.checkOut) < 0) { const x = it.checkIn; it.checkIn = it.checkOut; it.checkOut = x; }
    trip.updatedAt = Date.now();
    save('stay');
    return it;
  }
  function deleteStay(trip, id) {
    const i = trip && Array.isArray(trip.stays) ? trip.stays.findIndex((x) => x.id === id) : -1;
    if (i < 0) return null;
    const [removed] = trip.stays.splice(i, 1);
    trip.updatedAt = Date.now();
    save('stay');
    return removed;
  }

  /* ---------------------------------------------------------- v1.5.0 ✈️ 항공·교통 */
  /* v1.8.0-r3 — 📲 모바일 체크인 링크 정규화: http:// · https:// 만 허용(javascript: 등 차단)
     스킴 없이 주소처럼 생겼으면(예: checkin.koreanair.com/...) https:// 를 붙여 준다. 잘못된 값은 '' */
  function safeCheckinUrl(v) {
    let s = String(v || '').trim();
    if (!s) return '';
    if (/[\s\u0000-\u001f]/.test(s)) return '';
    if (/^(javascript|data|vbscript|file|blob):/i.test(s)) return '';
    if (!/^https?:\/\//i.test(s)) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return '';      // http(s) 가 아닌 다른 스킴
      if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+(?:[:/?#].*)?$/i.test(s)) return '';  // 도메인처럼 생기지 않으면 거절
      s = 'https://' + s;
    }
    const m = /^https?:\/\/([^\/?#\s]+)/i.exec(s);
    if (!m || !/\./.test(m[1]) || /^\.|\.$|\.\./.test(m[1])) return '';
    return s;
  }
  function flightFields(f) {
    f = f || {};
    return {
      id: f.id || uid('fl'),
      label: String(f.label || '').trim() || '항공·교통',
      code: String(f.code || '').trim(),
      depTime: String(f.depTime || '').trim(),
      arrTime: String(f.arrTime || '').trim(),
      terminal: String(f.terminal || '').trim(),
      bookingRef: String(f.bookingRef || '').trim(),
      checkinUrl: safeCheckinUrl(f.checkinUrl),
      memo: String(f.memo || '').trim()
    };
  }
  function addFlight(trip, f) {
    if (!trip) return null;
    const item = flightFields(f);
    if (!item.code && !item.depTime && !item.arrTime && !item.terminal && !item.bookingRef && !item.checkinUrl && !item.memo) return null;
    trip.flights = Array.isArray(trip.flights) ? trip.flights : [];
    trip.flights.push(item);
    trip.updatedAt = Date.now();
    save('flight');
    return item;
  }
  function updateFlight(trip, id, patch) {
    const it = trip && Array.isArray(trip.flights) ? trip.flights.find((x) => x.id === id) : null;
    if (!it) return null;
    const merged = flightFields(Object.assign({}, it, patch || {}, { id: it.id }));
    Object.assign(it, merged);
    trip.updatedAt = Date.now();
    save('flight');
    return it;
  }
  function deleteFlight(trip, id) {
    const i = trip && Array.isArray(trip.flights) ? trip.flights.findIndex((x) => x.id === id) : -1;
    if (i < 0) return null;
    const removed = trip.flights.splice(i, 1)[0];
    trip.updatedAt = Date.now();
    save('flight');
    return removed;
  }

  /* v1.3.0-r1 — 🗺️ 일정 지도 좌표 저장 (지도 화면을 유지한 채 기록만 보관) */
  function setItemGeo(trip, itemId, geo) {
    const it = trip && trip.itinerary ? trip.itinerary.find((x) => x.id === itemId) : null;
    if (!it || !geo) return null;
    const lat = numOrNull(geo.lat), lng = numOrNull(geo.lng);
    if (lat == null || lng == null) return null;
    it.lat = lat; it.lng = lng; it.geoLabel = String(geo.geoLabel || '').trim();
    trip.updatedAt = Date.now();
    saveQuiet();
    return it;
  }
  function setStayGeo(trip, stayId, geo) {
    const st = trip && Array.isArray(trip.stays) ? trip.stays.find((x) => x.id === stayId) : null;
    if (!st || !geo) return null;
    const lat = numOrNull(geo.lat), lng = numOrNull(geo.lng);
    if (lat == null || lng == null) return null;
    st.lat = lat; st.lng = lng; st.geoLabel = String(geo.geoLabel || '').trim();
    trip.updatedAt = Date.now();
    saveQuiet();
    return st;
  }

  /* ---------------------------------------------------------- expenses */
  /* v1.1.0 — 지출 구분: 'family' 가족 경비 / 'kid' 아이 용돈 (없는 예전 기록은 family) */
  const EXPENSE_BUDGETS = ['family', 'kid'];
  function expBudgetOf(e) { return e && e.budget === 'kid' ? 'kid' : 'family'; }
  function expBudgetLabel(b) { return b === 'kid' ? '아이 용돈' : '가족 경비'; }
  function expensesByBudget(trip, budget, list) {
    const src = list || (trip && trip.expenses) || [];
    if (budget !== 'family' && budget !== 'kid') return src.slice();
    return src.filter((e) => expBudgetOf(e) === budget);
  }
  function addExpense(trip, e) {
    const item = {
      id: uid('ex'), cat: e.cat || trip.expenseCats[0], date: e.date || trip.days[0],
      name: String(e.name || '').trim() || '경비', amount: Number(e.amount) || 0,
      cur: e.cur || (trip.kind === 'domestic' ? 'KRW' : 'JPY'), pay: payKey(e.pay),
      budget: e.budget === 'kid' ? 'kid' : 'family',
      shopId: e.shopId || null,
      memo: String(e.memo || '').trim(), rateMemo: String(e.rateMemo || '').trim(),
      /* v1.7.0-r1 — 쇼핑 구매 확정이면 단가 · 개수도 함께 남긴다 (일반 경비는 null) */
      qty: (e.qty != null && Number.isFinite(Number(e.qty)) && Number(e.qty) >= 1) ? Math.floor(Number(e.qty)) : null,
      unitPrice: (e.unitPrice != null && e.unitPrice !== '' && Number.isFinite(Number(e.unitPrice)) && Number(e.unitPrice) >= 0) ? Number(e.unitPrice) : null,
      sheet: false, sheetDirty: true
    };
    trip.expenses.push(item);
    trip.updatedAt = Date.now();
    save('expense');
    if (FT.Sheet && FT.Sheet.onExpenseChanged) FT.Sheet.onExpenseChanged(trip, item);
    return item;
  }
  function updateExpense(trip, id, patch) {
    const it = trip.expenses.find((x) => x.id === id);
    if (!it) return null;
    Object.assign(it, patch || {});
    if (patch && patch.amount != null) it.amount = Number(it.amount) || 0;
    if (patch && patch.name != null) it.name = String(it.name || '').trim() || it.name;
    if (patch && patch.rateMemo != null) it.rateMemo = String(patch.rateMemo || '').trim();
    if (patch && patch.budget != null) it.budget = patch.budget === 'kid' ? 'kid' : 'family';
    if (patch && patch.pay != null) it.pay = payKey(patch.pay);
    it.sheetDirty = true;
    trip.updatedAt = Date.now();
    save('expense');
    if (FT.Sheet && FT.Sheet.onExpenseChanged) FT.Sheet.onExpenseChanged(trip, it);
    return it;
  }
  function deleteExpense(trip, id) {
    const i = trip.expenses.findIndex((x) => x.id === id);
    if (i < 0) return;
    const [removed] = trip.expenses.splice(i, 1);
    if (removed && FT.Sheet && FT.Sheet.onExpenseDeleted) FT.Sheet.onExpenseDeleted(trip, removed);
    trip.updatedAt = Date.now();
    save('expense');
  }
  /** v1.2.0 — 날짜별 지출 합계: [{date, list, totals}] (날짜 오름차순) */
  function totalsByDate(trip, list) {
    const src = list || (trip && trip.expenses) || [];
    const map = {};
    src.forEach((e) => {
      const d = e.date || '';
      if (!map[d]) map[d] = [];
      map[d].push(e);
    });
    return Object.keys(map).sort().map((d) => ({ date: d, list: map[d], totals: totalsByCur(trip, map[d]) }));
  }
  function totalsByCur(trip, list) {
    const map = {};
    (list || trip.expenses).forEach((e) => {
      const c = e.cur || (trip.kind === 'domestic' ? 'KRW' : 'JPY');
      if (!map[c]) map[c] = { cur: c, total: 0, count: 0 };
      map[c].total += Number(e.amount) || 0;
      map[c].count += 1;
    });
    return Object.values(map).sort((a, b) => {
      if (a.cur === 'KRW') return -1;
      if (b.cur === 'KRW') return 1;
      const ia = CURRENCIES.findIndex((c) => c.code === a.cur);
      const ib = CURRENCIES.findIndex((c) => c.code === b.cur);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
  }
  function catTotals(trip, cat, list) {
    const src = list || trip.expenses;
    return totalsByCur(trip, src.filter((e) => e.cat === cat));
  }
  function totalsText(list, sep) {
    if (!list || !list.length) return '0';
    return list.map((t) => money(t.cur, t.total)).join(sep || ' · ');
  }
  function addRate(trip, r) {
    const item = { id: uid('rt'), date: r.date || trip.days[0], label: String(r.label || '').trim() || '환율 메모', text: String(r.text || '').trim(), pay: r.pay === 'card' ? 'card' : 'cash' };
    trip.rates.push(item);
    trip.updatedAt = Date.now();
    save('rate');
    return item;
  }
  function updateRate(trip, id, patch) {
    const it = trip.rates.find((x) => x.id === id);
    if (!it) return null;
    Object.assign(it, patch || {});
    trip.updatedAt = Date.now();
    save('rate');
    return it;
  }
  function deleteRate(trip, id) {
    const i = trip.rates.findIndex((x) => x.id === id);
    if (i < 0) return;
    trip.rates.splice(i, 1);
    trip.updatedAt = Date.now();
    save('rate');
  }

  /* ---------------------------------------------------------- categories */
  function listKeyFor(kind) {
    if (kind === 'expense') return 'expenseCats';
    if (kind === 'packing') return 'packingCats';
    return 'stores';
  }
  function addCategory(trip, kind, name) {
    const key = listKeyFor(kind);
    const v = String(name || '').trim();
    if (!v) return false;
    if (trip[key].includes(v)) return false;
    trip[key].push(v);
    trip.updatedAt = Date.now();
    save('cat');
    return true;
  }
  function renameCategory(trip, kind, oldName, newName) {
    const key = listKeyFor(kind);
    const v = String(newName || '').trim();
    if (!v || oldName === v) return false;
    const i = trip[key].indexOf(oldName);
    if (i < 0) return false;
    if (trip[key].includes(v)) return false;
    trip[key][i] = v;
    if (kind === 'expense') trip.expenses.forEach((e) => { if (e.cat === oldName) e.cat = v; });
    else if (kind === 'packing') trip.packing.forEach((p) => { if (p.cat === oldName) p.cat = v; });
    else trip.shopping.forEach((s) => { if (s.store === oldName) s.store = v; });
    trip.updatedAt = Date.now();
    save('cat');
    return true;
  }
  function deleteCategory(trip, kind, name) {
    const key = listKeyFor(kind);
    if (trip[key].length <= 1) return false;
    const i = trip[key].indexOf(name);
    if (i < 0) return false;
    trip[key].splice(i, 1);
    const fallback = trip[key][0];
    if (kind === 'expense') trip.expenses.forEach((e) => { if (e.cat === name) e.cat = fallback; });
    else if (kind === 'packing') trip.packing.forEach((p) => { if (p.cat === name) p.cat = fallback; });
    else trip.shopping.forEach((s) => { if (s.store === name) s.store = fallback; });
    trip.updatedAt = Date.now();
    save('cat');
    return true;
  }

  /* ---------------------------------------------------------- packing */
  function addPacking(trip, p) {
    const item = { id: uid('pk'), cat: p.cat || trip.packingCats[0], text: String(p.text || '').trim(), note: String(p.note || '').trim(), done: !!p.done };
    if (!item.text) return null;
    trip.packing.push(item);
    trip.updatedAt = Date.now();
    save('packing');
    return item;
  }
  function updatePacking(trip, id, patch) {
    const it = trip.packing.find((x) => x.id === id);
    if (!it) return null;
    Object.assign(it, patch || {});
    if (patch && patch.text != null) it.text = String(it.text || '').trim() || it.text;
    trip.updatedAt = Date.now();
    save('packing');
    return it;
  }
  function togglePacking(trip, id) {
    const it = trip.packing.find((x) => x.id === id);
    if (!it) return;
    it.done = !it.done;
    trip.updatedAt = Date.now();
    save('packing');
  }
  function deletePacking(trip, id) {
    const i = trip.packing.findIndex((x) => x.id === id);
    if (i < 0) return;
    trip.packing.splice(i, 1);
    trip.updatedAt = Date.now();
    save('packing');
  }
  function copyPackingFrom(trip, srcTripId) {
    const src = state().trips.find((t) => t.id === srcTripId);
    if (!src || src.id === trip.id) return 0;
    const existing = new Set(trip.packing.map((p) => p.cat + '|' + p.text));
    let added = 0;
    src.packing.forEach((p) => {
      const k = p.cat + '|' + p.text;
      if (existing.has(k)) return;
      existing.add(k);
      if (!trip.packingCats.includes(p.cat)) trip.packingCats.push(p.cat);
      trip.packing.push({ id: uid('pk'), cat: p.cat, text: p.text, note: p.note || '', done: false });
      added++;
    });
    trip.updatedAt = Date.now();
    save('packing');
    return added;
  }

  /* ---------------------------------------------------------- shopping */
  function addShopping(trip, s) {
    const item = {
      id: uid('sh'), store: s.store || trip.stores[0],
      nameOrig: String(s.nameOrig || '').trim(), nameKo: String(s.nameKo || '').trim() || String(s.nameOrig || '').trim(),
      price: (s.price === '' || s.price == null || isNaN(Number(s.price))) ? null : Number(s.price),
      cur: s.cur || (trip.kind === 'domestic' ? 'KRW' : 'JPY'),
      bought: !!s.bought, vote: s.vote || null,
      captureId: s.captureId || null, captureSrc: s.captureSrc || null,
      memo: String(s.memo || '').trim()
    };
    if (!item.nameKo) return null;
    trip.shopping.push(item);
    trip.updatedAt = Date.now();
    save('shopping');
    return item;
  }
  function updateShopping(trip, id, patch) {
    const it = trip.shopping.find((x) => x.id === id);
    if (!it) return null;
    Object.assign(it, patch || {});
    if (patch && patch.price !== undefined) it.price = (patch.price === '' || patch.price == null || isNaN(Number(patch.price))) ? null : Number(patch.price);
    trip.updatedAt = Date.now();
    save('shopping');
    return it;
  }
  function deleteShopping(trip, id) {
    const i = trip.shopping.findIndex((x) => x.id === id);
    if (i < 0) return null;
    const [removed] = trip.shopping.splice(i, 1);
    trip.updatedAt = Date.now();
    save('shopping');
    return removed;
  }
  /** v1.7.0-r1 — 🛍️ 구매 확정: 단가 · 개수 · 총 금액 · 통화 · 결제 수단 · 구분을 받아 경비에 자동 추가하고 쇼핑 항목을 샀어요로
     · 경비에는 총 금액(amount), 단가(unitPrice), 개수(qty)를 남기고 이름에 `× N개`(2개 이상)를 붙인다 */
  function purchaseShopping(trip, id, data) {
    const s = trip.shopping.find((x) => x.id === id);
    if (!s) return null;
    const qty = (data.qty != null && Number.isFinite(Number(data.qty)) && Number(data.qty) >= 1) ? Math.floor(Number(data.qty)) : 1;
    const amount = Number(data.amount) || 0;
    const cur = data.cur || s.cur || (trip.kind === 'domestic' ? 'KRW' : 'JPY');
    const unit = (data.unit == null || data.unit === '' || !Number.isFinite(Number(data.unit))) ? null : Math.max(0, Number(data.unit));
    const baseName = String(data.name || s.nameKo || '쇼핑').trim() || '쇼핑';
    const exName = baseName + (qty > 1 ? ' × ' + qty + '개' : '');
    const memo = String(data.memo == null ? ([s.store, s.memo].filter(Boolean).join(' · ')) : data.memo).trim();
    if (s.expenseId && trip.expenses.some((e) => e.id === s.expenseId)) {
      // 이미 연결된 경비가 있으면(예전 기록) 그 경비를 고친다
      const patch = {
        amount: amount, cur: cur, pay: payKey(data.pay),
        budget: data.budget === 'kid' ? 'kid' : 'family', date: data.date || trip.days[0],
        name: exName, qty: qty, unitPrice: unit
      };
      if (data.memo != null) patch.memo = memo;
      const ex = updateExpense(trip, s.expenseId, patch);
      if (ex) {
        s.bought = true;
        s.paidPrice = amount;
        s.paidCur = ex.cur;
        s.paidQty = qty;
        s.paidUnit = unit;
        s.pay = ex.pay;
        s.boughtDate = ex.date;
        trip.updatedAt = Date.now();
        save('shopping');
      }
      return ex;
    }
    if (!trip.expenseCats.includes('쇼핑')) { trip.expenseCats.push('쇼핑'); }
    const ex = addExpense(trip, {
      cat: '쇼핑', date: data.date || trip.days[0],
      name: exName,
      amount: amount, cur: cur,
      pay: payKey(data.pay), budget: data.budget === 'kid' ? 'kid' : 'family',
      memo: memo,
      shopId: s.id, qty: qty, unitPrice: unit
    });
    s.bought = true;
    s.paidPrice = amount;
    s.paidCur = ex.cur;
    s.paidQty = qty;
    s.paidUnit = unit;
    s.pay = ex.pay;
    s.boughtDate = ex.date;
    s.expenseId = ex.id;
    trip.updatedAt = Date.now();
    save('shopping');
    return ex;
  }
  /** v1.7.0-r1 — 🛍️ 구매 표시 풀기: 샀어요를 끄고 자동으로 넣은 경비도 함께 지운다 */
  function unpurchaseShopping(trip, id) {
    const s = trip.shopping.find((x) => x.id === id);
    if (!s) return null;
    let removed = null;
    if (s.expenseId) {
      const ex = trip.expenses.find((e) => e.id === s.expenseId);
      if (ex) { removed = ex; deleteExpense(trip, ex.id); }
    }
    s.bought = false;
    s.expenseId = null;
    s.paidPrice = null;
    s.paidCur = '';
    s.paidQty = null;
    s.paidUnit = null;
    s.pay = null;
    s.boughtDate = '';
    trip.updatedAt = Date.now();
    save('shopping');
    return removed;
  }

  /* ---------------------------------------------------------- v1.7.0-r2 구매처 자동 매칭
     캡처에서 AI 가 읽은 구매처(예: "세븐", "7-Eleven 渋谷店", "マツモトキヨシ")를
     현재 매장 칩과 가볍게 정규화해 맞추고(공백·대소문자·동의어), 없으면 표준 한국어 이름으로 새 칩을 만든다. */
  const STORE_GROUPS = [
    { key: 'seven', label: '세븐일레븐', alias: ['세븐일레븐', '세븐', '7-eleven', '7eleven', '7 eleven', 'seven', 'seven eleven', 'seveneleven', 'セブンイレブン', 'セブン-イレブン', 'セブン'] },
    { key: 'lawson', label: '로손', alias: ['로손', 'lawson', 'ローソン'] },
    { key: 'famima', label: '패밀리마트', alias: ['패밀리마트', '패밀리 마트', 'familymart', 'family mart', 'family-mart', 'famima', 'ファミリーマート'] },
    { key: 'donki', label: '돈키호테', alias: ['돈키호테', '돈키', 'don quijote', 'donquijote', 'don quixote', 'donki', 'ドンキホーテ', 'ドン・キホーテ', 'ドンキ'] },
    { key: 'kaldi', label: '칼디', alias: ['칼디', '칼디커피팜', 'kaldi', 'kaldi coffee farm', 'カルディ', 'カルディコーヒーファーム'] },
    { key: 'drug', label: '마츠모토키요시', alias: ['마츠모토키요시', '마쓰모토키요시', '마츠모토 키요시', 'matsumoto kiyoshi', 'matsumotokiyoshi', 'matsukiyo', 'マツモトキヨシ', '드럭스토어', 'drugstore', 'drug store'] },
    { key: 'daiso', label: '다이소', alias: ['다이소', 'daiso', 'ダイソー'] },
    { key: 'muji', label: '무인양품', alias: ['무인양품', '무인 양품', 'muji', '無印良品'] },
    { key: 'pokemon', label: '포켓몬센터', alias: ['포켓몬센터', '포켓몬 센터', 'pokemon center', 'pokemoncenter', 'ポケモンセンター'] },
    { key: 'disney', label: '디즈니스토어', alias: ['디즈니스토어', '디즈니 스토어', 'disney store', 'disneystore', 'ディズニーストア'] },
    { key: 'standard', label: '스탠다드 프로덕츠', alias: ['스탠다드 프로덕츠', '스탠다드프로덕츠', 'standard products', 'standardproducts', 'スタンダードプロダクツ'] },
    { key: 'uniqlo', label: '유니클로', alias: ['유니클로', 'uniqlo', 'ユニクロ'] },
    { key: 'loft', label: '로프트', alias: ['로프트', 'loft', 'ロフト'] }
  ];
  function foldStore(s) {
    return String(s == null ? '' : s).toLowerCase()
      .replace(/[\s\u00a0\-_·・.,/\\()\[\]{}'"`~!?！？]/g, '')
      .replace(/(점|店)$/g, '');
  }
  const STORE_FOLDED = STORE_GROUPS.map(function (g) {
    const al = g.alias.map(foldStore).filter(Boolean).sort(function (a, b) { return b.length - a.length; });
    return { key: g.key, label: g.label, alias: al };
  });
  function storeGroupOf(name) {
    const n = foldStore(name);
    if (!n) return null;
    for (let i = 0; i < STORE_FOLDED.length; i++) {
      if (STORE_FOLDED[i].alias.indexOf(n) >= 0) return STORE_FOLDED[i];
    }
    for (let i = 0; i < STORE_FOLDED.length; i++) {
      for (let j = 0; j < STORE_FOLDED[i].alias.length; j++) {
        const al = STORE_FOLDED[i].alias[j];
        if (al.length >= 2 && n.indexOf(al) >= 0) return STORE_FOLDED[i];
      }
    }
    return null;
  }
  function cleanStoreName(name) {
    let s = String(name == null ? '' : name).replace(/\s+/g, ' ').trim();
    s = s.replace(/^[\s·・,./~\-]+|[\s·・,./~\-]+$/g, '');
    s = s.replace(/(점|店)$/g, '').trim();
    return s.slice(0, 24);
  }
  /** 캡처에서 읽은 구매처 → 현재 매장 칩과 매칭. 반환 { name, existing, created } 또는 null */
  function matchStore(trip, raw) {
    const rawName = cleanStoreName(raw);
    if (!rawName) return null;
    const g = storeGroupOf(rawName);
    const list = (trip && Array.isArray(trip.stores)) ? trip.stores : [];
    const folded = foldStore(rawName);
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (foldStore(s) === folded) return { name: s, existing: true, created: false };
      if (g) {
        const sg = storeGroupOf(s);
        if (sg && sg.key === g.key) return { name: s, existing: true, created: false };
      }
    }
    return { name: g ? g.label : rawName, existing: false, created: true };
  }

  /* ---------------------------------------------------------- v1.6.0 🎫 티켓 · 바우처 */
  function addTicket(trip, k) {
    const item = {
      id: uid('tk'), kind: (k.kind === 'flight' || k.kind === 'pass' || k.kind === 'ticket' || k.kind === 'stay') ? k.kind : 'etc',
      title: String(k.title || '').trim() || '티켓', bookingRef: String(k.bookingRef || '').trim(),
      date: parseIso(k.date) ? k.date : '', time: String(k.time || '').trim(),
      captureId: k.captureId || null, captureSrc: k.captureSrc || null,
      attachments: normAttachments(k.attachments),
      memo: String(k.memo || '').trim(), createdAt: Date.now()
    };
    trip.tickets = Array.isArray(trip.tickets) ? trip.tickets : [];
    trip.tickets.push(item);
    trip.updatedAt = Date.now();
    save('ticket');
    return item;
  }
  function updateTicket(trip, id, patch) {
    const it = (trip.tickets || []).find((x) => x.id === id);
    if (!it) return null;
    Object.assign(it, patch || {});
    if (patch && patch.title != null) it.title = String(it.title || '').trim() || it.title;
    if (patch && patch.bookingRef != null) it.bookingRef = String(it.bookingRef || '').trim();
    if (patch && patch.time != null) it.time = String(it.time || '').trim();
    if (patch && patch.memo != null) it.memo = String(patch.memo || '').trim();
    if (patch && 'date' in patch) it.date = parseIso(patch.date) ? patch.date : '';
    if (patch && 'captureId' in patch) it.captureId = patch.captureId || null;
    if (patch && 'captureSrc' in patch) it.captureSrc = patch.captureSrc || null;
    if (patch && 'attachments' in patch) it.attachments = normAttachments(patch.attachments);
    trip.updatedAt = Date.now();
    save('ticket');
    return it;
  }
  function deleteTicket(trip, id) {
    const i = (trip.tickets || []).findIndex((x) => x.id === id);
    if (i < 0) return null;
    const [removed] = trip.tickets.splice(i, 1);
    trip.updatedAt = Date.now();
    save('ticket');
    return removed;
  }

  /* ---------------------------------------------------------- v1.6.0 💴 환전 현금 지갑 */
  function addWalletEntry(trip, e) {
    const item = {
      id: uid('wl'), date: parseIso(e.date) ? e.date : (trip.days[0] || todayIso()),
      kind: e.kind === 'withdraw' ? 'withdraw' : 'exchange',
      cur: String(e.cur || (trip.kind === 'domestic' ? 'KRW' : 'JPY')).toUpperCase(),
      amount: Math.max(0, Number(e.amount) || 0), memo: String(e.memo || '').trim(), createdAt: Date.now()
    };
    if (!(item.amount > 0)) return null;
    trip.wallet = Array.isArray(trip.wallet) ? trip.wallet : [];
    trip.wallet.push(item);
    trip.updatedAt = Date.now();
    save('wallet');
    return item;
  }
  function deleteWalletEntry(trip, id) {
    const i = (trip.wallet || []).findIndex((x) => x.id === id);
    if (i < 0) return null;
    const [removed] = trip.wallet.splice(i, 1);
    trip.updatedAt = Date.now();
    save('wallet');
    return removed;
  }
  /** 통화별 현금 지갑: 환전(exchange) + 인출(withdraw, 수입) − 가족 경비 현금 지출 = 남은 현금 */
  function walletBalances(trip, list) {
    const exps = list || (trip && trip.expenses) || [];
    const map = {};
    const slot = (cur) => (map[cur] = map[cur] || { cur: cur, exchange: 0, withdraw: 0, added: 0, spent: 0, balance: 0, count: 0 });
    (trip.wallet || []).forEach((w) => {
      const s = slot(w.cur);
      const amt = Number(w.amount) || 0;
      if (w.kind === 'withdraw') s.withdraw += amt; else s.exchange += amt;
      s.added += amt;
      s.count += 1;
    });
    exps.forEach((e) => {
      if (payKey(e.pay) !== 'cash') return;
      if (expBudgetOf(e) !== 'family') return;
      const cur = e.cur || (trip.kind === 'domestic' ? 'KRW' : 'JPY');
      const s = slot(cur);
      s.spent += Number(e.amount) || 0;
    });
    return Object.values(map).map((s) => { s.balance = s.added - s.spent; return s; })
      .sort((a, b) => (a.cur === 'KRW' ? -1 : b.cur === 'KRW' ? 1 : a.cur.localeCompare(b.cur)));
  }
  function expensesByPay(trip, key, list) {
    const k = payKey(key);
    return (list || (trip && trip.expenses) || []).filter((e) => payKey(e.pay) === k);
  }
  /** v1.6.0 — 결제 수단별 집계: [{ key, label, ico, count, totals, list }] */
  function totalsByPay(trip, list) {
    const src = list || (trip && trip.expenses) || [];
    return PAY_METHODS.map((m) => {
      const mine = src.filter((e) => payKey(e.pay) === m.key);
      return { key: m.key, label: m.label, ico: m.ico, count: mine.length, totals: totalsByCur(trip, mine), list: mine };
    });
  }

  /* ---------------------------------------------------------- photos (meta only) */
  function addPhotoMeta(trip, itemId, meta) {
    const it = trip.itinerary.find((x) => x.id === itemId);
    if (!it) return null;
    trip.photos[meta.id] = meta;
    if (!it.photoIds.includes(meta.id)) it.photoIds.push(meta.id);
    if (!it.repPhotoId) it.repPhotoId = meta.id;
    trip.updatedAt = Date.now();
    save('photo');
    return meta;
  }
  function updatePhotoMeta(trip, photoId, patch) {
    if (!trip.photos[photoId]) return;
    Object.assign(trip.photos[photoId], patch || {});
    trip.updatedAt = Date.now();
    save('photo');
  }
  function removePhotoMeta(trip, itemId, photoId) {
    const it = trip.itinerary.find((x) => x.id === itemId);
    if (it) {
      it.photoIds = it.photoIds.filter((p) => p !== photoId);
      if (it.repPhotoId === photoId) it.repPhotoId = it.photoIds[0] || null;
    }
    delete trip.photos[photoId];
    trip.updatedAt = Date.now();
    save('photo');
  }

  /* ---------------------------------------------------------- diary photos (종이 여행일지·그림 사진) */
  function diaryPhotosOf(trip, day) {
    const list = (trip && trip.diaryPhotos && trip.diaryPhotos[day]) || [];
    return list.slice();
  }
  function addDiaryPhotoMeta(trip, day, meta) {
    trip.diaryPhotos = trip.diaryPhotos || {};
    if (!Array.isArray(trip.diaryPhotos[day])) trip.diaryPhotos[day] = [];
    trip.diaryPhotos[day].push(meta);
    trip.updatedAt = Date.now();
    save('diaryPhoto');
    return meta;
  }
  function updateDiaryPhotoMeta(trip, day, photoId, patch) {
    const list = (trip.diaryPhotos && trip.diaryPhotos[day]) || [];
    const it = list.find((p) => p.id === photoId);
    if (!it) return null;
    Object.assign(it, patch || {});
    trip.updatedAt = Date.now();
    saveQuiet();
    return it;
  }
  function removeDiaryPhotoMeta(trip, day, photoId) {
    const list = (trip.diaryPhotos && trip.diaryPhotos[day]) || [];
    const found = list.find((p) => p.id === photoId) || null;
    trip.diaryPhotos[day] = list.filter((p) => p.id !== photoId);
    if (!trip.diaryPhotos[day].length) delete trip.diaryPhotos[day];
    trip.updatedAt = Date.now();
    save('diaryPhoto');
    return found;
  }

  /* ---------------------------------------------------------- visits / maps */
  function geo() { return window.FT_GEO || { countries: [], koreaRegions: [], catalog: [] }; }
  function countryByCode(code) { return geo().countries.find((c) => c.c === code) || { c: code, n: code, e: code, i2: '', f: '🏳️', lon: 0, lat: 0 }; }
  function regionById(regionId, trip) {
    if (!regionId) return null;
    const k = geo().koreaRegions.find((r) => r.id === regionId);
    if (k) return { id: k.id, name: k.name, c: k.c || 'KOR', lon: k.lon, lat: k.lat, isKorea: true };
    const c = geo().catalog.find((r) => r.id === regionId);
    if (c) return { id: c.id, name: c.name, c: c.c, lon: c.lon, lat: c.lat };
    const custom = trip && trip.customRegions ? trip.customRegions.find((r) => r.id === regionId) : null;
    if (custom) return custom;
    return { id: regionId, name: regionId, c: '', lon: 0, lat: 0 };
  }
  function visitedRegions(trip) {
    if (!trip) return [];
    return (trip.visits.regions || []).map((id) => regionById(id, trip)).filter(Boolean);
  }
  function visitedCountries(trip) {
    if (!trip) return [];
    const set = new Set();
    (trip.visits.regions || []).forEach((id) => { const r = regionById(id, trip); if (r && r.c) set.add(r.c); });
    (trip.visits.countries || []).forEach((c) => set.add(c));
    return Array.from(set).map(countryByCode);
  }
  function toggleRegion(trip, regionId) {
    const i = trip.visits.regions.indexOf(regionId);
    const on = i < 0;
    if (on) trip.visits.regions.push(regionId); else trip.visits.regions.splice(i, 1);
    trip.updatedAt = Date.now();
    save('visits');
    return on;
  }
  function toggleCountry(trip, code) {
    const i = trip.visits.countries.indexOf(code);
    const on = i < 0;
    if (on) trip.visits.countries.push(code); else trip.visits.countries.splice(i, 1);
    trip.updatedAt = Date.now();
    save('visits');
    return on;
  }
  function addCustomRegion(trip, c, name, lon, lat) {
    const clean = String(name || '').trim();
    if (!clean) return null;
    const existing = (trip.customRegions || []).find((r) => r.c === c && r.name === clean);
    if (existing) return existing;
    const co = countryByCode(c);
    const reg = { id: 'r:' + c + ':x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4), c: c, name: clean, lon: lon != null ? lon : co.lon, lat: lat != null ? lat : co.lat };
    trip.customRegions = trip.customRegions || [];
    trip.customRegions.push(reg);
    return reg;
  }

  /* ---------------------------------------------------------- export / import */
  function exportJson() {
    const st = state();
    return JSON.stringify({ app: 'family-travel', version: 1, exportedAt: new Date().toISOString(), state: { v: 1, trips: st.trips, currentTripId: st.currentTripId, updatedAt: st.updatedAt } }, null, 1);
  }
  function importJson(text) {
    let obj = null;
    try { obj = JSON.parse(String(text || '')); } catch (e) { throw new Error('파일을 읽지 못했어요. 이 앱에서 내보낸 JSON·TXT 파일인지 확인해 주세요.'); }
    const incoming = obj && obj.state ? obj.state : obj;
    if (!incoming || !Array.isArray(incoming.trips)) throw new Error('여행 기록 파일이 아니에요.');
    const clean = ensureState(incoming);
    if (active === 'demo') active = 'real';
    if (!real) real = blankState();
    let added = 0, updated = 0;
    clean.trips.forEach((t) => {
      const i = real.trips.findIndex((x) => x.id === t.id);
      if (i < 0) { real.trips.push(t); added++; }
      else if (Number(t.updatedAt) > Number(real.trips[i].updatedAt)) { real.trips[i] = t; updated++; }
    });
    if (!real.trips.some((t) => t.id === real.currentTripId)) real.currentTripId = clean.currentTripId || (real.trips[0] ? real.trips[0].id : null);
    real.updatedAt = Date.now();
    try { localStorage.setItem(REAL_KEY, JSON.stringify(real)); } catch (e) { /* ignore */ }
    if (FT.Sync && FT.Sync.schedulePush) FT.Sync.schedulePush();
    emit('import');
    return { added: added, updated: updated, total: clean.trips.length };
  }
  function replaceRealFromSync(remoteState) {
    const clean = ensureState(remoteState);
    real = clean;
    try { localStorage.setItem(REAL_KEY, JSON.stringify(real)); } catch (e) { /* ignore */ }
    emit('sync');
  }

  FT.Store = {
    CURRENCIES: CURRENCIES, WEEK: WEEK, EXPENSE_BUDGETS: EXPENSE_BUDGETS,
    PAY_METHODS: PAY_METHODS, payKey: payKey, payLabel: payLabel, payIcon: payIcon,
    expBudgetOf: expBudgetOf, expBudgetLabel: expBudgetLabel, expensesByBudget: expensesByBudget,
    esc: esc, uid: uid, curSym: curSym, curName: curName, fmtNum: fmtNum, money: money, rateMemoText: rateMemoText, normAttachments: normAttachments,
    parseIso: parseIso, isoAdd: isoAdd, daysBetween: daysBetween, genDays: genDays,
    shortDate: shortDate, weekdayOf: weekdayOf, dateWithWeek: dateWithWeek, longDate: longDate,
    UNDECIDED: UNDECIDED, isUndecided: isUndecided,
    rangeLabel: rangeLabel, todayIso: todayIso,
    parseMmdd: parseMmdd, mmddOf: mmddOf, resolveMmdd: resolveMmdd,
    init: init, state: state, isDemo: isDemo, realState: realState, demoState: demoState,
    setActive: setActive, clearDemo: clearDemo, save: save, saveQuiet: saveQuiet, subscribe: subscribe, emit: emit,
    getSettings: getSettings, setSettings: setSettings,
    getTrip: getTrip, currentTrip: currentTrip, setCurrentTrip: setCurrentTrip,
    createTrip: createTrip, updateTrip: updateTrip, deleteTrip: deleteTrip, setTripBudget: setTripBudget,
    sortDay: sortDay, dayItems: dayItems, parseTimeMinutes: parseTimeMinutes, sortDayByTime: sortDayByTime,
    addItinerary: addItinerary, updateItineraryItem: updateItineraryItem, setItemMove: setItemMove,
    directionsLink: directionsLink,
    deleteItineraryItem: deleteItineraryItem, moveItineraryItem: moveItineraryItem,
    mapLinkFor: mapLinkFor, mapsSearchLink: mapsSearchLink, setItemGeo: setItemGeo, setStayGeo: setStayGeo,
    extractMapUrl: extractMapUrl, normalizeStayMapInput: normalizeStayMapInput,
    dayLabel: dayLabel, setDayLabel: setDayLabel, swapDays: swapDays,
    stayMapLink: stayMapLink, staysForDay: staysForDay, staysAll: staysAll, stayForDate: stayForDate,
    stayPeriodLabel: stayPeriodLabel, stayRangeText: stayRangeText, stayPostal: stayPostal,
    TAXI_LANGS: TAXI_LANGS, taxiLangInfo: taxiLangInfo, taxiPhrase: taxiPhrase, normTaxiLang: normTaxiLang,
    taxiKeyLang: taxiKeyLang, taxiScriptLang: taxiScriptLang, detectTaxiLang: detectTaxiLang,
    addStay: addStay, updateStay: updateStay, deleteStay: deleteStay,
    addFlight: addFlight, updateFlight: updateFlight, deleteFlight: deleteFlight, safeCheckinUrl: safeCheckinUrl,
    addExpense: addExpense, updateExpense: updateExpense, deleteExpense: deleteExpense,
    totalsByCur: totalsByCur, catTotals: catTotals, totalsText: totalsText, totalsByDate: totalsByDate,
    expensesByPay: expensesByPay, totalsByPay: totalsByPay,
    addRate: addRate, updateRate: updateRate, deleteRate: deleteRate,
    addCategory: addCategory, renameCategory: renameCategory, deleteCategory: deleteCategory,
    addPacking: addPacking, updatePacking: updatePacking, togglePacking: togglePacking,
    deletePacking: deletePacking, copyPackingFrom: copyPackingFrom,
    addShopping: addShopping, updateShopping: updateShopping, deleteShopping: deleteShopping,
    purchaseShopping: purchaseShopping, unpurchaseShopping: unpurchaseShopping,
    matchStore: matchStore, cleanStoreName: cleanStoreName, storeGroupOf: storeGroupOf,
    addTicket: addTicket, updateTicket: updateTicket, deleteTicket: deleteTicket,
    addWalletEntry: addWalletEntry, deleteWalletEntry: deleteWalletEntry, walletBalances: walletBalances,
    addPhotoMeta: addPhotoMeta, updatePhotoMeta: updatePhotoMeta, removePhotoMeta: removePhotoMeta,
    diaryPhotosOf: diaryPhotosOf, addDiaryPhotoMeta: addDiaryPhotoMeta,
    updateDiaryPhotoMeta: updateDiaryPhotoMeta, removeDiaryPhotoMeta: removeDiaryPhotoMeta,
    countryByCode: countryByCode, regionById: regionById, visitedRegions: visitedRegions,
    visitedCountries: visitedCountries, toggleRegion: toggleRegion, toggleCountry: toggleCountry,
    addCustomRegion: addCustomRegion,
    exportJson: exportJson, importJson: importJson, replaceRealFromSync: replaceRealFromSync
  };
})(window.FT = window.FT || {});
