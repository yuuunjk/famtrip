/* ============================================================
   app.js — 화면 뼈대 · 모드 전환 · 여행/설정 창 · 토스트 · 모달
   ============================================================ */
(function (FT) {
  'use strict';
  const S = FT.Store;
  const esc = S.esc;

  FT.Actions = FT.Actions || {};

  /* ====================================================== UI helpers */
  let sheetStack = [];

  function toast(msg, opts) {
    const root = document.getElementById('toastRoot');
    if (!root) return;
    const el = document.createElement('div');
    el.className = 'toast' + (opts && opts.cls ? ' ' + opts.cls : '');
    el.setAttribute('role', 'status');
    const span = document.createElement('span');
    span.textContent = msg;
    el.appendChild(span);
    let timer = null;
    const close = () => { if (timer) clearTimeout(timer); if (el.parentNode) el.parentNode.removeChild(el); };
    if (opts && opts.actionLabel && opts.onAction) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = opts.actionLabel;
      b.addEventListener('click', () => { close(); try { opts.onAction(); } catch (e) { console.error(e); } });
      el.appendChild(b);
    }
    root.appendChild(el);
    timer = setTimeout(close, (opts && opts.ms) || (opts && opts.actionLabel ? 5000 : 2600));
    while (root.children.length > 3) root.removeChild(root.firstChild);
  }

  function openSheet(opts) {
    const root = document.getElementById('modalRoot');
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.setAttribute('data-sheet', String(sheetStack.length + 1));
    const sheet = document.createElement('div');
    sheet.className = 'sheet' + (opts && opts.wide ? ' wide' : '');
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.innerHTML =
      '<div class="handle" aria-hidden="true"></div>' +
      '<div class="sheet-head"><div>' +
      (opts.kicker ? '<div class="sheet-kicker">' + esc(opts.kicker) + '</div>' : '') +
      '<h2>' + esc(opts.title || '') + '</h2></div>' +
      '<button class="sheet-close" type="button" aria-label="닫기">✕</button></div>' +
      '<div class="sheet-body">' + (opts.body || '') + '</div>';
    wrap.appendChild(sheet);
    root.appendChild(wrap);
    const entry = {
      wrap: wrap, sheet: sheet, closed: false,
      close: function (result) {
        if (entry.closed) return;
        entry.closed = true;
        if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
        sheetStack = sheetStack.filter((s) => s !== entry);
        if (opts && opts.onClose) { try { opts.onClose(result); } catch (e) { console.error(e); } }
      },
      body: sheet.querySelector('.sheet-body')
    };
    wrap.addEventListener('click', (e) => { if (e.target === wrap) entry.close(); });
    sheet.querySelector('.sheet-close').addEventListener('click', () => entry.close());
    sheetStack.push(entry);
    return entry;
  }
  function closeAllSheets() { sheetStack.slice().forEach((s) => s.close()); }
  function closeTopSheet() { if (sheetStack.length) sheetStack[sheetStack.length - 1].close(); }

  function confirmDlg(opts) {
    return new Promise((resolve) => {
      let done = false;
      const sh = openSheet({
        kicker: opts.kicker || '',
        title: opts.title || '확인',
        body: '<p style="font-size:13px;line-height:1.55;color:var(--muted)">' + (opts.message || '') + '</p>' +
          '<div class="sheet-foot">' +
          '<button class="btn ' + (opts.danger ? 'danger' : 'primary') + '" type="button" data-r="ok">' + esc(opts.okLabel || '확인') + '</button>' +
          '<button class="btn ghost" type="button" data-r="cancel">' + esc(opts.cancelLabel || '취소') + '</button>' +
          '</div>',
        onClose: () => { if (!done) { done = true; resolve(false); } }
      });
      sh.body.querySelector('[data-r="ok"]').addEventListener('click', () => { done = true; sh.close(); resolve(true); });
      sh.body.querySelector('[data-r="cancel"]').addEventListener('click', () => { done = true; sh.close(); resolve(false); });
    });
  }

  function pickFiles(opts) {
    return new Promise((resolve) => {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = (opts && opts.accept) || 'image/*';
      inp.multiple = !!(opts && opts.multiple);
      if (opts && opts.capture) inp.setAttribute('capture', opts.capture);
      inp.style.position = 'fixed';
      inp.style.left = '-9999px';
      document.body.appendChild(inp);
      inp.addEventListener('change', () => {
        const files = Array.from(inp.files || []);
        if (inp.parentNode) inp.parentNode.removeChild(inp);
        resolve(files);
      });
      inp.addEventListener('cancel', () => {
        if (inp.parentNode) inp.parentNode.removeChild(inp);
        resolve([]);
      });
      inp.click();
    });
  }

  function logoSvg(size) {
    const s = size || 21;
    return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none"><path d="M3 11.5 21 4l-4.2 15.5-5.2-5.3-3.1 2.7.2-4.3z" fill="#fff"/><path d="M8.8 12.6 21 4" stroke="#CBE0D0" stroke-width="1.3" stroke-linecap="round"/></svg>';
  }
  /* v1.4.0 — 하트 아이콘 맞춤 부티크: 아이콘 스프라이트(index.html)를 쓰는 선 아이콘 */
  const ICON_SRC = 'icons/icon-192.png?v=1120r2';
  function icon(id, cls) {
    return '<svg class="ic' + (cls ? ' ' + cls : '') + '" aria-hidden="true"><use href="#' + id + '"/></svg>';
  }

  FT.UI = {
    toast: toast, openSheet: openSheet, closeAllSheets: closeAllSheets, closeTopSheet: closeTopSheet,
    confirm: confirmDlg, pickFiles: pickFiles, logoSvg: logoSvg, icon: icon,
    hasOpenSheet: function () { return sheetStack.length > 0; }
  };

  /* ====================================================== App state */
  const App = {
    ui: {
      tab: 'route', day: null, routeAll: false, expCat: null, expScope: 'all', packCat: null, store: null,
      /* v1.7.0 — 🛍️ 쇼핑 하위 전환(내 리스트 · 추천템 도감 · AI 제품 인식 · 근처 매장)과 도감 필터·검색 */
      shopSub: 'list', shopCat: 'all', shopBrand: 'all', shopQuery: '',
      /* v1.7.0-r2 — 내 리스트: 위시리스트|구매완료 전환 · v1.8.0 전체 보기 기본 */
      shopView: 'wish', shopAll: true,
      /* v1.3.0 — 경비 보기(분류별|날짜별) · 날짜 필터 */
      expView: 'date', expDate: 'all',
      kidTab: 'schedule', mapView: 'world', regionSel: 'JPN',
      /* v1.3.0 — 아이 모드 꽉 찬 하루 카드 현재 위치 · 여행 목록 선택 여부 */
      kidItemIdx: 0, kidTripPicked: false,
      /* v1.3.0 — 추억 지도: 우리나라 행정구역 단위(prov|muni) · 자동/직접 선택 · 두 손가락 확대 상태 */
      mapMode: 'prov', mapManual: false,
      mapZoom: { world: { s: 1, x: 0, y: 0 }, korea: { s: 1, x: 0, y: 0 } }
    },
    ready: false
  };
  FT.App = App;
  FT.VERSION = 'v1.12.0';

  function currentTrip() { return S.currentTrip(); }

  function syncUi(trip) {
    const ui = App.ui;
    if (!trip) return;
    if (!ui.day || (ui.day !== S.UNDECIDED && !trip.days.includes(ui.day))) {
      // 오늘이 여행 기간 안이면 오늘, 아니면 첫날 (📌 미정 화면은 그대로 유지)
      const t = S.todayIso();
      ui.day = trip.days.includes(t) ? t : trip.days[0];
    }
    if (!trip.expenseCats.includes(ui.expCat)) ui.expCat = trip.expenseCats[0];
    if (ui.expScope !== 'all' && ui.expScope !== 'family' && ui.expScope !== 'kid') ui.expScope = 'all';
    if (ui.expView !== 'cat' && ui.expView !== 'date') ui.expView = 'date';
    if (!ui.expDate) ui.expDate = 'all';
    if (typeof ui.routeAll !== 'boolean') ui.routeAll = false;
    if (!trip.packingCats.includes(ui.packCat)) ui.packCat = trip.packingCats[0];
    if (!trip.stores.includes(ui.store)) ui.store = trip.stores[0];
    if (ui.tab !== 'route' && ui.tab !== 'expense' && ui.tab !== 'packing' && ui.tab !== 'shopping') ui.tab = 'route';
    if (['list', 'ai', 'near'].indexOf(ui.shopSub) < 0) ui.shopSub = 'list';
    if (ui.shopView !== 'wish' && ui.shopView !== 'done') ui.shopView = 'wish';
    if (typeof ui.shopAll !== 'boolean') ui.shopAll = true;
    if (ui.shopCat == null) ui.shopCat = 'all';
    if (ui.shopBrand == null) ui.shopBrand = 'all';
    if (ui.shopQuery == null) ui.shopQuery = '';
    if (ui.kidTab !== 'schedule' && ui.kidTab !== 'map' && ui.kidTab !== 'allowance') ui.kidTab = 'schedule';
    if (ui.mapView !== 'world' && ui.mapView !== 'korea') ui.mapView = 'world';
    if (ui.mapMode !== 'prov' && ui.mapMode !== 'muni') ui.mapMode = 'prov';
    if (!ui.mapZoom || !ui.mapZoom.world || !ui.mapZoom.korea) ui.mapZoom = { world: { s: 1, x: 0, y: 0 }, korea: { s: 1, x: 0, y: 0 } };
    if (typeof ui.kidItemIdx !== 'number' || ui.kidItemIdx < 0) ui.kidItemIdx = 0;
  }

  /* v1.0.1 — 사용자가 모드를 직접 고른 적이 없으면 기기 폭으로 첫 모드를 정한다:
     가로 900px 이상(또는 아이패드·태블릿) → 아이 모드, 폰(< 900px) → 어른 모드.
     한 번 고른 모드는 setSettings({mode})로 저장되어 화면 크기와 관계없이 우선 유지된다. */
  let autoMode = null;
  function defaultMode() {
    const w = (typeof window !== 'undefined' && window.innerWidth) || (document.documentElement && document.documentElement.clientWidth) || 0;
    const ua = navigator.userAgent || '';
    const iPad = /iPad/.test(ua) || (/Macintosh/.test(ua) && typeof document !== 'undefined' && 'ontouchend' in document);
    const tabletUa = /Android/i.test(ua) && !/Mobile/i.test(ua);
    return (w >= 900 || iPad || tabletUa) ? 'kid' : 'adult';
  }
  function mode() {
    const st = S.getSettings();
    if (st.modeChosen && (st.mode === 'kid' || st.mode === 'adult')) return st.mode;
    if (!autoMode) autoMode = defaultMode();
    return autoMode;
  }

  /* ====================================================== v1.4.0 부티크 헬퍼 */
  const WEEK_EN = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
  const MON_EN = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  function enDate(iso) {
    const d = S.parseIso(iso);
    return d ? WEEK_EN[d.getUTCDay()] + ', ' + MON_EN[d.getUTCMonth()] + ' ' + d.getUTCDate() : '';
  }
  function seasonOf(iso) {
    const m = +String(iso || '').slice(5, 7);
    return (m === 12 || m <= 2) ? 'WINTER' : m <= 5 ? 'SPRING' : m <= 8 ? 'SUMMER' : 'AUTUMN';
  }
  function tripNights(t) { return Math.max(0, S.daysBetween(t.start, t.end)); }
  function ddayInfo(t) {
    const today = S.todayIso();
    const toStart = S.daysBetween(today, t.start);
    const toEnd = S.daysBetween(today, t.end);
    if (toStart > 0) return { state: 'before', big: 'D-' + toStart, label: 'DAYS TO GO', days: toStart };
    if (toEnd >= 0) {
      const idx = Math.max(0, S.daysBetween(t.start, today));
      return { state: 'during', big: idx === 0 ? 'D-DAY' : 'D+' + idx, label: idx === 0 ? 'TODAY' : 'TRIP DAY', days: 0, idx: idx };
    }
    return { state: 'after', big: 'D+' + Math.max(1, S.daysBetween(t.start, today)), label: 'MEMORIES', days: 0 };
  }
  function heroMeta(t) {
    const d = S.parseIso(t.start), e = S.parseIso(t.end);
    const nights = tripNights(t);
    const a = d ? (d.getUTCMonth() + 1) + '.' + d.getUTCDate() + '(' + S.weekdayOf(t.start) + ')' : '';
    const b = e ? (e.getUTCMonth() + 1) + '.' + e.getUTCDate() + '(' + S.weekdayOf(t.end) + ')' : '';
    const bits = ['<b>' + esc(nights ? a + ' — ' + b : a) + '</b>'];
    bits.push(nights ? nights + '박 ' + (nights + 1) + '일' : '당일치기');
    if (t.people) bits.push(esc(t.people));
    return bits.join('<i>·</i>');
  }
  function stayShortText(stay) {
    if (!stay) return '';
    const nights = Math.max(0, S.daysBetween(stay.checkIn, stay.checkOut));
    return S.shortDate(stay.checkIn) + '–' + S.shortDate(stay.checkOut) + ' · ' + (nights === 0 ? '당일' : nights + '박');
  }
  const HERO_ART_M = '<svg class="hero-art art-m" viewBox="0 0 376 132" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
    '<path d="M58 92 C 116 94 176 91 224 81" fill="none" stroke="rgba(255,255,255,.26)" stroke-width="1.6" stroke-dasharray="1 7" stroke-linecap="round"/>' +
    '<g transform="translate(230 75) rotate(-24) scale(.58)"><path d="M21 3.5L3.5 10.8l6 2.4 2.4 6L21 3.5z" fill="#E08C77"/></g>' +
    '<g transform="translate(46 86) rotate(-12) scale(.34)" opacity=".85"><path d="M12 20.5s-7.2-4.5-9.4-8.5C1 9.1 3 5.6 6.4 5.6c2 0 3.5 1 4.4 2.4.5.8 1.9.8 2.4 0 .9-1.4 2.4-2.4 4.4-2.4 3.4 0 5.4 3.5 3.8 6.4-2.2 4-9.4 8.5-9.4 8.5z" fill="#E08C77"/></g></svg>';
  const HERO_ART_D = '<svg class="hero-art art-d" viewBox="0 0 900 158" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
    '<circle cx="772" cy="44" r="76" fill="rgba(255,255,255,.03)" stroke="rgba(255,255,255,.11)" stroke-width="1"/>' +
    '<ellipse cx="772" cy="44" rx="29" ry="76" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="1"/>' +
    '<ellipse cx="772" cy="44" rx="76" ry="24" fill="none" stroke="rgba(255,255,255,.07)" stroke-width="1"/>' +
    '<path d="M-6 144 C 110 152 214 108 326 114 S 526 86 600 48" fill="none" stroke="rgba(255,255,255,.26)" stroke-width="1.8" stroke-dasharray="1 8" stroke-linecap="round"/>' +
    '<g transform="translate(596 40) rotate(-30) scale(.92)"><path d="M21 3.5L3.5 10.8l6 2.4 2.4 6L21 3.5z" fill="#E08C77"/></g>' +
    '<g transform="translate(142 116) rotate(-12) scale(.46)" opacity=".85"><path d="M12 20.5s-7.2-4.5-9.4-8.5C1 9.1 3 5.6 6.4 5.6c2 0 3.5 1 4.4 2.4.5.8 1.9.8 2.4 0 .9-1.4 2.4-2.4 4.4-2.4 3.4 0 5.4 3.5 3.8 6.4-2.2 4-9.4 8.5-9.4 8.5z" fill="#E08C77"/></g></svg>';

  function heroHTML(t) {
    const dd = ddayInfo(t);
    const day = App.ui.day;
    const dayStays = (day && day !== S.UNDECIDED) ? S.staysForDay(t, day) : [];
    const stay = dayStays[0] || S.staysAll(t)[0] || null;
    const eyebrow = (t.kind === 'domestic' ? 'KOREA TRIP' : 'FAMILY TRIP') + ' — ' + seasonOf(t.start) + ' ' + String(t.start).slice(0, 4);
    const stayHTML = stay
      ? '<div class="hero-stay">' + icon('i-bed') + '<b>' + esc(stay.name) + '</b><em>' + esc(stayShortText(stay)) + '</em></div>'
      : '<div class="hero-stay">' + icon('i-bed') + '<b>아직 숙소가 없어요</b></div>';
    return '<section class="hero" aria-label="여행 요약">' + HERO_ART_M + HERO_ART_D +
      '<div class="hero-row"><div class="hero-main">' +
        '<span class="eyebrow">' + esc(eyebrow) + '</span>' +
        '<h1>' + esc(t.title) + '</h1>' +
        '<p class="hero-meta">' + heroMeta(t) + '</p>' +
      '</div>' +
      '<div class="hero-dday"><b>' + esc(dd.big) + '</b><span>' + esc(dd.label) + '</span></div></div>' +
      '<div class="hero-strip">' + stayHTML +
        '<button class="trip-mini" type="button" data-act="open-trips">여행 선택 ' + icon('i-chev') + '</button>' +
      '</div></section>';
  }

  function primaryMoney(t, list) {
    const ts = S.totalsByCur(t, list);
    if (!ts.length) return '0';
    const foreign = ts.find((x) => x.cur !== 'KRW');
    const x = foreign || ts[0];
    return S.money(x.cur, x.total);
  }

  function sideHTML(t) {
    const dd = ddayInfo(t);
    const nights = tripNights(t);
    const total = nights + 1;
    const stops = (t.itinerary || []).filter((it) => !S.isUndecided(it)).length;
    const stays = S.staysAll(t).length;
    const photos = Object.keys(t.photos || {}).length;
    const d = S.parseIso(t.start), e = S.parseIso(t.end);
    const dateLine = d && e ? (d.getUTCFullYear() + '.' + (d.getUTCMonth() + 1) + '.' + d.getUTCDate() + ' — ' + (e.getUTCMonth() + 1) + '.' + e.getUTCDate()) : '';
    let progLabel, progVal, progPct;
    if (dd.state === 'before') { progLabel = '여행까지'; progVal = dd.days + '일 남음'; progPct = Math.round(100 / (dd.days + 1)); }
    else if (dd.state === 'during') { progLabel = '여행 진행'; progVal = (dd.idx + 1) + '일차 / ' + total + '일'; progPct = Math.min(100, Math.round((dd.idx + 1) / total * 100)); }
    else { progLabel = '여행'; progVal = '잘 다녀왔어요'; progPct = 100; }
    const ddSub = dd.state === 'before' ? '여행까지' : (dd.state === 'during' ? '여행 중' : '여행 후');
    const totals = S.totalsByCur(t, t.expenses);
    const ordered = totals.filter((x) => x.cur !== 'KRW').concat(totals.filter((x) => x.cur === 'KRW'));
    const moneyHTML = ordered.length
      ? ordered.slice(0, 3).map((x) => {
          /* v1.5.0 — 외화 합계 옆에 한화 보조 표기 (원래 금액은 그대로) */
          const krw = (x.cur !== 'KRW' && FT.Rates && FT.Rates.rateFor(x.cur) > 0) ? FT.Rates.krwText(Math.round(x.total * FT.Rates.rateFor(x.cur))) : '';
          return '<div class="money-row"><span>' + esc(S.curName(x.cur)) + ' 지출' + (krw ? ' · ' + esc(krw) : '') + '</span><b><small>' + esc(S.curSym(x.cur)) + '</small>' + S.fmtNum(x.total) + '</b></div>';
        }).join('')
      : '<div class="money-row"><span>아직 적은 경비가 없어요</span><b><small>₩</small>0</b></div>';
    const famMoney = primaryMoney(t, S.expensesByBudget(t, 'family'));
    const kidMoney = primaryMoney(t, S.expensesByBudget(t, 'kid'));
    const pk = t.packing || []; const pkDone = pk.filter((p) => p.done).length;
    const pkPct = pk.length ? Math.round(pkDone / pk.length * 100) : 0;
    const sh = t.shopping || []; const shBought = sh.filter((s) => s.bought).length;
    const shPct = sh.length ? Math.round(shBought / sh.length * 100) : 0;
    return '<aside class="side" aria-label="여행 요약 카드">' +
      '<section class="scard dark">' +
        '<svg class="side-art" viewBox="0 0 170 150" aria-hidden="true">' +
          '<circle cx="128" cy="30" r="54" fill="rgba(255,255,255,.03)" stroke="rgba(255,255,255,.13)" stroke-width="1"/>' +
          '<ellipse cx="128" cy="30" rx="20" ry="54" fill="none" stroke="rgba(255,255,255,.09)" stroke-width="1"/>' +
          '<ellipse cx="128" cy="30" rx="54" ry="17" fill="none" stroke="rgba(255,255,255,.07)" stroke-width="1"/>' +
          '<circle cx="128" cy="30" r="68" fill="none" stroke="rgba(224,140,119,.32)" stroke-width="1.4" stroke-dasharray="1 7" stroke-linecap="round"/></svg>' +
        '<div class="sc-kick">TRIP OVERVIEW</div>' +
        '<div class="sc-title">여정 요약</div>' +
        '<div class="ov-row"><div class="ov-dday"><b>' + esc(dd.big) + '</b><span>' + ddSub + '</span></div>' +
          '<div class="ov-dates"><b>' + esc(dateLine) + '</b>' + esc([nights ? nights + '박 ' + total + '일' : '당일치기', t.people].filter(Boolean).join(' · ')) + '</div></div>' +
        '<div class="ov-stats">' +
          '<div class="ov-stat"><span>일정</span><b>' + stops + '곳</b></div>' +
          '<div class="ov-stat"><span>숙소</span><b>' + stays + '곳</b></div>' +
          '<div class="ov-stat"><span>사진</span><b>' + photos + '장</b></div>' +
        '</div>' +
        '<div class="ov-prog"><div class="ov-prog-top"><span>' + progLabel + '</span><b>' + esc(progVal) + '</b></div>' +
          '<div class="bar"><i style="width:' + progPct + '%"></i></div></div>' +
      '</section>' +
      '<section class="scard">' +
        '<div class="sc-kick">BUDGET SNAPSHOT</div>' +
        '<div class="sc-title">경비 요약</div>' +
        '<div class="money">' + moneyHTML + '</div>' +
        '<div class="money-split"><div class="ms"><span>가족 경비</span><b>' + esc(famMoney) + '</b></div>' +
          '<div class="ms"><span>아이 용돈</span><b>' + esc(kidMoney) + '</b></div></div>' +
        '<button class="sc-link" type="button" data-act="tab" data-tab="expense">경비 탭에서 보기' + icon('i-chev-r') + '</button>' +
        '<button class="sc-link sc-book" type="button" data-act="open-book">📖 추억 한 권 PDF' + icon('i-chev-r') + '</button>' +
      '</section>' +
      '<section class="scard">' +
        '<div class="sc-kick">PACKING &amp; SHOPPING</div>' +
        '<div class="sc-title">짐 · 쇼핑 준비</div>' +
        '<button class="pk-row" type="button" data-act="tab" data-tab="packing"><span>짐 챙기기</span><em>' + pkDone + ' / ' + pk.length + '개 · ' + pkPct + '%</em></button>' +
        '<div class="bar"><i style="width:' + pkPct + '%"></i></div>' +
        '<button class="pk-row" type="button" data-act="tab" data-tab="shopping"><span>쇼핑리스트</span><em>' + shBought + ' / ' + sh.length + '개 구매</em></button>' +
        '<div class="bar coral"><i style="width:' + shPct + '%"></i></div>' +
      '</section>' +
    '</aside>';
  }

  /* ====================================================== shell HTML
     v1.8.0 — 단순·간편 상단: 한 줄 앱 바 + 한 줄 여행 바 + 4탭 (기존 히어로·2열 요약 카드 걷어냄) */
  function tabsHTML() {
    return '<nav class="v18-tabs" aria-label="여행 기록 탭">' +
      tabBtn('route', 'i-route', '경로') + tabBtn('expense', 'i-wallet', '경비') + tabBtn('packing', 'i-suitcase', '짐') + tabBtn('shopping', 'i-bag', '쇼핑') +
      '</nav>';
  }
  function tabBtn(key, ico, label) {
    return '<button class="v18-tab' + (App.ui.tab === key ? ' on' : '') + '" type="button" data-act="tab" data-tab="' + key + '">' + icon(ico) + label + '</button>';
  }
  /* v1.8.0 — 한 줄 여행 바: 여행 제목 + D-day + 지금 숙소 (탭하면 여행 선택 · 숙소 관리) */
  function slimTripBarHTML(trip) {
    const dd = ddayInfo(trip);
    const day = App.ui.day;
    const dayStays = (day && day !== S.UNDECIDED) ? S.staysForDay(trip, day) : [];
    const stay = dayStays[0] || S.staysAll(trip)[0] || null;
    /* v1.8.0-r1 — 📄 예약서 첨부 배지(여행 바에서 한눈에) */
    const stayAtt = stay && Array.isArray(stay.attachments) ? stay.attachments.length : 0;
    return '<button class="v18-tripbar" type="button" data-act="open-tripbar" aria-label="' + esc(trip.title + ' · 여행 선택과 숙소 관리') + '">' +
      '<span class="v18-tb-title">' + esc(trip.title) + '</span>' +
      '<span class="v18-tb-dday">' + esc(dd.big) + '</span>' +
      '<span class="v18-tb-stay">' + icon('i-bed') + '<span class="v18-tb-stay-name">' + (stay ? esc(stay.name) : '숙소 추가') + '</span>' +
        (stayAtt ? '<span class="v18-tb-paper" aria-hidden="true">📄' + stayAtt + '</span>' : '') +
        icon('i-chev', 'cv') + '</span>' +
    '</button>';
  }
  function adultShellHTML(trip) {
    const demo = S.isDemo();
    const tab = App.ui.tab;
    const topbar = '<header class="v18-topbar">' +
        '<div class="v18-brand"><img class="v18-logo" src="' + ICON_SRC + '" alt="우리 가족 여행 기록 아이콘">' +
          '<div class="v18-brand-t">우리 가족 여행 기록</div></div>' +
        '<div class="v18-tools">' +
          '<button class="v18-mode-chip" type="button" data-act="mode-kid" title="아이 모드로 바꾸기"><i class="dot"></i>어른 모드</button>' +
          /* v1.6.0 — 🎫 티켓·바우처 보관함 · 📖 추억 한 권 PDF */
          '<button class="v18-icon-btn" type="button" data-act="open-tickets" aria-label="티켓·바우처 보관함" title="티켓·바우처 보관함"><span class="ib-emoji">🎫</span>' + ((trip && trip.tickets && trip.tickets.length) ? '<span class="v18-badge">' + trip.tickets.length + '</span>' : '') + '</button>' +
          '<button class="v18-icon-btn" type="button" data-act="open-book" aria-label="추억 한 권 PDF" title="추억 한 권 PDF"><span class="ib-emoji">📖</span></button>' +
          '<button class="v18-icon-btn" type="button" data-act="open-settings" aria-label="설정">' + icon('i-gear') + '</button>' +
        '</div>' +
      '</header>';
    let body = '';
    if (!trip) {
      body = '<main class="v18-main v18-welcome">' + welcomeHTML() + '</main>';
    } else {
      body = slimTripBarHTML(trip) + tabsHTML() +
        '<main class="v18-main" data-tab="' + esc(tab) + '">' + renderAdultTab(trip) + '</main>';
    }
    return topbar + (demo ? demoBannerHTML() : '') + body;
  }

  /* v1.8.0 — 여행 바 탭: 여행 선택 · 숙소 관리 · 항공·교통 관리 */
  function openTripBarSheet() {
    const t = currentTrip();
    if (!t) return;
    const stay = S.staysAll(t)[0] || null;
    /* v1.8.0-r1 — 숙소에 📄 예약서가 첨부돼 있으면 개수를 함께 보여 준다 */
    const stayAttN = S.staysAll(t).reduce((n, s) => n + (Array.isArray(s.attachments) ? s.attachments.length : 0), 0);
    const opt = (a, ico, title, sub) => '<button class="v18-menu-opt" type="button" data-a="' + a + '">' +
      '<span class="v18-menu-ic" aria-hidden="true">' + ico + '</span>' +
      '<span class="v18-menu-tx"><b>' + title + '</b><small>' + sub + '</small></span>' +
      '<span class="v18-menu-go" aria-hidden="true">›</span></button>';
    const sh = openSheet({
      kicker: '🧳 ' + t.title,
      title: '여행 · 숙소 관리',
      body: '<div class="v18-menu">' +
        opt('trips', '🧳', '여행 선택', esc([S.rangeLabel(t), t.people].filter(Boolean).join(' · '))) +
        opt('stays', '🏨', '기간별 숙소 관리', (stay ? esc(stay.name + (S.staysAll(t).length > 1 ? ' 외 ' + (S.staysAll(t).length - 1) + '곳' : '')) : '아직 숙소가 없어요 — 숙소를 추가해 보세요') + (stayAttN ? ' · 📄 예약서 ' + stayAttN : '')) +
        opt('flights', '✈️', '항공 · 교통 관리', (t.flights && t.flights.length) ? esc(t.flights.map((f) => [f.label, f.code].filter(Boolean).join(' ')).join(' · ')) : '비행기 · 기차 편을 적어 두세요') +
      '</div><div class="sheet-foot"><button class="btn ghost" type="button" id="tbClose">닫기</button></div>'
    });
    sh.body.addEventListener('click', (e) => {
      if (e.target.closest('#tbClose')) { sh.close(); return; }
      const b = e.target.closest('[data-a]');
      if (!b) return;
      const a = b.getAttribute('data-a');
      sh.close();
      if (a === 'trips') openTripSheet();
      else if (a === 'stays') { if (FT.Actions['manage-stays']) FT.Actions['manage-stays'](); }
      else if (a === 'flights') { if (FT.Actions['manage-flights']) FT.Actions['manage-flights'](); }
    });
  }

  function demoBannerHTML() {
    return '<div class="demo-banner"><b>✈️ 예시 여행을 둘러보는 중이에요.</b> 실제 내 기록과 섞이지 않아요.' +
      '<div class="db-btns"><button class="save" type="button" data-act="demo-to-real">이 예시 여행 내 것으로 저장</button>' +
      '<button type="button" data-act="demo-close">예시 닫기</button></div></div>';
  }

  function welcomeHTML() {
    return '<div class="welcome">' +
      '<div class="w-logo"><img src="' + ICON_SRC + '" alt="우리 가족 여행 기록 아이콘"></div>' +
      '<h1>우리 가족 여행 기록</h1>' +
      '<p class="lead">어른은 폰에서, 아이는 패드에서<br>우리 가족의 여행을 차곡차곡 쌓아요</p>' +
      '<div class="w-feats">' +
        '<div class="w-feat"><div class="wi">🗺️</div><b>날짜별 경로</b><span>일정 · 구글맵 · 가족 사진<br>한 번에 붙여 넣기</span></div>' +
        '<div class="w-feat"><div class="wi">💰</div><b>경비</b><span>분류별 내역 · 통화별 합계<br>환율 메모 · 영수증 인식</span></div>' +
        '<div class="w-feat"><div class="wi">🎒</div><b>짐목록</b><span>체크리스트 · 이전 여행<br>짐 목록 불러오기</span></div>' +
        '<div class="w-feat"><div class="wi">🛍️</div><b>쇼핑리스트</b><span>위시리스트 · 구매 확정<br>AI 사진 인식 · 근처 매장</span></div>' +
      '</div>' +
      '<div class="w-actions">' +
        '<button class="btn primary" type="button" data-act="new-trip">＋ 새 여행 만들기</button>' +
        (S.demoState() ? '<button class="btn soft" type="button" data-act="start-demo">✈️ 예시 여행 이어 보기</button>' : '<button class="btn soft" type="button" data-act="start-demo">✈️ 예시 여행 둘러보기</button>') +
      '</div>' +
      '<p class="w-privacy">🔒 가족 사진은 기기·내 구글 드라이브에만 보관 (AI·공유 절대 안 함)</p>' +
      '<button class="w-link" type="button" data-act="import-file">JSON·TXT 기록 가져오기</button>' +
      '</div>';
  }

  function kidShellHTML(trip) {
    if (!trip) {
      return '<div class="pad" data-kidtab="empty"><header class="pad-head">' +
        '<div class="pad-brand"><img class="logo" src="' + ICON_SRC + '" alt="우리 가족 여행 기록 아이콘"><div><div class="pad-brand-t">우리 가족 여행 기록</div><div class="pad-brand-s"><span class="kid-dot"></span>아이 모드 · 우리 아이 화면</div></div></div>' +
        '<div class="pad-tabs"></div>' +
        '<div class="pad-right"><button class="pad-mode" type="button" data-act="mode-adult">← 어른 모드로</button><button class="pad-gear" type="button" data-act="open-settings" aria-label="설정">⚙️</button></div>' +
        '</header>' +
        '<div class="kid-body"><div class="kid-empty" style="flex:1"><div class="wi" style="font-size:44px">🧳</div><b>아직 여행이 없어요</b><span>어른 모드에서 여행을 먼저 만들어 주세요.</span>' +
        '<button class="btn primary" type="button" data-act="mode-adult" style="max-width:260px;margin-top:6px">어른 모드로 가기</button></div></div></div>';
    }
    return '<div class="pad" data-kidtab="' + esc(App.ui.kidTab) + '">' +
      '<header class="pad-head">' +
        '<div class="pad-brand"><img class="logo" src="' + ICON_SRC + '" alt="우리 가족 여행 기록 아이콘">' +
          '<div><div class="pad-brand-t">우리 가족 여행 기록</div><div class="pad-brand-s"><span class="kid-dot"></span>아이 모드 · 우리 아이 화면' + (S.isDemo() ? ' · 예시' : '') + '</div></div></div>' +
        '<nav class="pad-tabs" aria-label="아이 모드 탭">' +
          '<button class="pad-tab' + (App.ui.kidTab === 'schedule' ? ' on' : '') + '" type="button" data-act="kid-tab" data-tab="schedule"><span class="ti">✈️</span>여행</button>' +
          '<button class="pad-tab' + (App.ui.kidTab === 'map' ? ' on' : '') + '" type="button" data-act="kid-tab" data-tab="map"><span class="ti">🗺️</span>추억 지도</button>' +
          '<button class="pad-tab' + (App.ui.kidTab === 'allowance' ? ' on' : '') + '" type="button" data-act="kid-tab" data-tab="allowance"><span class="ti">💰</span>내 용돈</button>' +
        '</nav>' +
        '<div class="pad-right">' +
          '<span class="pad-privacy"><span class="lk">🔒</span>우리 가족만 보는 사진이에요</span>' +
          '<button class="pad-mode" type="button" data-act="mode-adult">어른 모드</button>' +
          '<button class="pad-gear" type="button" data-act="open-settings" aria-label="설정">' + icon('i-gear') + '</button>' +
        '</div>' +
      '</header>' +
      (App.ui.kidTab === 'map' ? FT.Kid.mapBody(trip) : App.ui.kidTab === 'allowance' ? FT.Kid.allowanceBody(trip) : FT.Kid.schedBody(trip)) +
      '</div>';
  }

  function renderAdultTab(trip) {
    if (App.ui.tab === 'expense') return FT.Adult.tabExpense(trip);
    if (App.ui.tab === 'packing') return FT.Adult.tabPacking(trip);
    if (App.ui.tab === 'shopping') return FT.Adult.tabShopping(trip);
    return FT.Adult.tabRoute(trip);
  }

  function render() {
    const shell = document.getElementById('shell');
    if (!shell) return;
    const m = mode();
    const trip = currentTrip();
    syncUi(trip);
    document.body.setAttribute('data-mode', m);
    if (m === 'kid') {
      /* v1.8.0 — 아이 모드로 바꾸면 어른 모드 컴팩트 지도 정리 */
      if (FT.TravelMap && FT.TravelMap.destroyCompact) FT.TravelMap.destroyCompact();
      shell.innerHTML = kidShellHTML(trip);
      if (trip && FT.Kid.afterRender) FT.Kid.afterRender(trip);
    } else {
      shell.innerHTML = adultShellHTML(trip);
      if (trip && FT.Adult.afterRender) FT.Adult.afterRender(trip);
    }
  }
  App.render = render;
  App.rerender = render;

  /* ====================================================== init */
  async function init() {
    S.init();
    // 지도 SVG 미리 받아 두기 (v1.3.0 — 대한민국 중심 세계지도 + 시·도 + 251개 시·군·구)
    try {
      const [w, k, m] = await Promise.all([
        fetch('assets/geo/world-pacific.svg').then((r) => r.text()),
        fetch('assets/geo/korea-shapes.svg').then((r) => r.text()),
        fetch('assets/geo/korea-muni.svg').then((r) => r.text())
      ]);
      FT.Kid.svgs = { world: w, korea: k, koreaMuni: m };
    } catch (e) {
      FT.Kid.svgs = { world: '', korea: '', koreaMuni: '' };
      console.error(e);
    }
    const trip0 = currentTrip();
    if (mode() === 'kid' && !App.ui.kidTripPicked && trip0 && FT.Kid.autoPickTrip) FT.Kid.autoPickTrip();
    const trip = currentTrip();
    if (trip) { try { await FT.Photos.preload(trip); } catch (e) { /* 사진이 없어도 동작 */ } }
    App.ready = true;
    render();
    wireGlobalEvents();

    S.subscribe((reason) => {
      if (reason === 'active' || reason === 'trip' || reason === 'import' || reason === 'sync') {
        const t = currentTrip();
        if (t) FT.Photos.preload(t).then(() => {
          render();
          /* v1.12.0 — 동기화로 기록을 받은 직후 빠진 쇼핑 사진을 채우고, 이 기기의 사진도 올려 둔다 */
          if (FT.Sync && FT.Sync.isConfigured && FT.Sync.isConfigured() && !S.isDemo() && (reason === 'sync' || reason === 'import')) {
            try { FT.Sync.syncCaptures(); } catch (e) { /* ignore */ }
          }
        });
        else render();
      } else {
        render();
      }
    });

    // 서비스 워커 (PWA 오프라인)
    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }

    // v1.2.0 — 부부 가계부 시트 자동 동기화 (12초 폴링 · 탭 전환 · 인터넷 돌아오면)
    if (FT.Sheet && FT.Sheet.start) FT.Sheet.start();

    // v1.5.0 — 환율 불러오기 · 불러오면 경비 목록·합계의 한화 보조 표기를 새로 그린다
    // (모달은 #modalRoot 에 따로 있어서 render() 해도 열린 시트·입력값은 그대로다)
    if (FT.Rates && FT.Rates.ensure) {
      FT.Rates.ensure();
      FT.Rates.subscribe(() => { render(); });
    }

    // v1.12.0-r7 — ☁️ 자동 실시간 동기화(Auto Pull): 앱으로 돌아올 때 · 화면이 보이는 동안 20초마다 원격을 확인한다
    //   · 이 기기에 아직 안 올라간 수정이 없으면 팝업 없이 조용히 최신 기록을 반영 + 가벼운 토스트
    //   · 미전송 수정이 있을 때만 기존 확인 팝업 (모달·입력 중에는 닫힐 때까지 대기)
    if (navigator.onLine === false && FT.Sync.isConfigured() && !S.isDemo()) FT.Sync.setStatus('offline', '오프라인 저장됨');
    if (FT.Sync.startAutoSync) FT.Sync.startAutoSync(handleRemoteNewer);
    if (FT.Sync.isConfigured() && !S.isDemo()) {
      FT.Sync.autoPullNow('init');
      /* v1.12.0 — 🛍️ 쇼핑 사진 드라이브 동기화: 앱을 열면 기존 IndexedDB 사진(아직 드라이브에 없는 것)을 자동으로 올리고
         다른 기기에서 올린 사진 중 이 기기에 없는 것을 내려받는다 (실패해도 앱은 그대로) */
      setTimeout(() => { try { FT.Sync.syncCaptures(); } catch (e) { /* ignore */ } }, 500);
    }
  }
  App.init = init;

  /* ====================================================== v1.12.0-r7 ☁️ 자동 동기화 처리 */
  /** 원격 기록을 이 기기에 반영 (silent: 팝업 없이 조용히 자동 반영) */
  async function applyRemoteRecord(remote, silent) {
    if (FT.Sync.clearCaptureMissCache) FT.Sync.clearCaptureMissCache();
    S.replaceRealFromSync(remote.state);
    if (FT.Sync.markRemoteApplied) FT.Sync.markRemoteApplied(remote);
    S.emit('sync');
    toast(silent ? '다른 기기의 최신 기록을 반영했어요' : '드라이브의 최신 기록을 불러왔어요');
  }

  /** sync.js 가 원격이 더 새로울 때 부른다 — 미전송 수정이 없으면 조용히 반영, 있으면 확인 팝업 */
  async function handleRemoteNewer(remote) {
    if (!remote || !remote.state) return 'skipped';
    if (!FT.Sync.isLocalDirty()) {
      await applyRemoteRecord(remote, true);
      return 'applied';
    }
    if (FT.Sync.isRemotePrompted(remote)) return 'skipped';
    if (FT.Sync.markRemotePrompted) FT.Sync.markRemotePrompted(remote);
    const ok = await confirmDlg({
      kicker: '☁️ 가족 공유',
      title: '다른 기기에서 더 최근에 고친 기록이 있어요',
      message: '드라이브에 저장된 최신 기록을 이 기기로 불러올까요?<br>불러오면 이 기기의 기록이 드라이브 기록으로 바뀌어요.',
      okLabel: '불러오기', cancelLabel: '이 기기 기록 그대로 두기'
    });
    if (ok) {
      await applyRemoteRecord(remote, false);
      return 'applied';
    }
    if (!S.isDemo()) {
      S.saveQuiet();
      FT.Sync.schedulePush();
    }
    return 'kept-local';
  }

  App.refreshIfSettingsOpen = function () {
    const st = document.getElementById('setStatus');
    if (st) st.textContent = FT.Sync.statusText();
    const sh = document.getElementById('setSheetStatus');
    if (sh && FT.Sheet) sh.textContent = FT.Sheet.statusText();
  };

  App.setMode = function (m) {
    S.setSettings({ mode: m === 'kid' ? 'kid' : 'adult', modeChosen: true });
    if (m === 'kid') {
      // v1.3.0-r1 — 어른 모드 📌 미정 화면에서 넘어오면 아이 화면 날짜를 실제 날짜로 되돌린다
      if (App.ui.day === S.UNDECIDED) App.ui.day = null;
      // v1.3.0 — 아이 모드 첫 화면: 진행 중 → 가장 가까운 예정 → 가장 직전 여행 순으로 여행을 골라 둔다
      App.ui.kidTripPicked = false;
      if (FT.Kid && FT.Kid.autoPickTrip) FT.Kid.autoPickTrip();
    }
    render();
    window.scrollTo(0, 0);
  };

  /* ====================================================== events */
  function wireGlobalEvents() {
    const shell = document.getElementById('shell');
    shell.addEventListener('click', (e) => {
      // v1.3.0-r1 — 📌 미정 카드의 '날짜로 옮기기' 처럼 네이티브 <select> 를 품은 곳(data-native)은 카드 클릭(일정 고치기)으로 보지 않는다
      if (e.target.closest && e.target.closest('[data-native]')) return;
      const el = e.target.closest('[data-act]');
      if (!el || !shell.contains(el)) return;
      const link = e.target.closest('a[href]');
      if (link && link !== el) return; // 구글맵 링크는 그대로 열기
      const act = el.getAttribute('data-act');
      const fn = FT.Actions[act];
      if (!fn) return;
      e.preventDefault();
      try { fn(el, e); } catch (err) { console.error(err); toast('잠시 문제가 생겼어요: ' + (err.message || err)); }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (FT.PhotoModal && FT.PhotoModal.isOpen && FT.PhotoModal.isOpen()) { FT.PhotoModal.close(); e.preventDefault(); return; }
        closeTopSheet();
      }
    });
    /* v1.12.0 — 외부 상품 사진(https URL)이 막혀 불러오지 못하면 깨진 이미지 아이콘을 남기지 않고 깔끔히 숨긴다 */
    document.addEventListener('load', (e) => {
      const img = e.target;
      if (!img || img.tagName !== 'IMG' || !img.getAttribute) return;
      if (img.getAttribute('data-imgerr') === 'air') {
        const box = img.closest ? img.closest('.air-img') : null;
        if (box) box.classList.add('ok');
      }
    }, true);
    document.addEventListener('error', (e) => {
      const img = e.target;
      if (!img || img.tagName !== 'IMG' || !img.getAttribute) return;
      const mode = img.getAttribute('data-imgerr');
      if (!mode) return;
      if (mode === 'card') {
        const btn = img.closest ? img.closest('.v18-scard-ph') : null;
        const art = img.closest ? img.closest('.v18-scard') : null;
        if (btn && btn.parentNode) btn.parentNode.removeChild(btn);
        if (art) art.classList.add('nophoto');
      } else if (mode === 'air') {
        const box = img.closest ? img.closest('.air-img') : null;
        if (box) {
          box.classList.remove('ok');
          box.classList.add('bad');
          if (img.parentNode) img.parentNode.removeChild(img);
        }
      } else if (mode === 'hide') {
        img.style.display = 'none';
      }
    }, true);
  }

  /* ====================================================== 전역 동작 */
  Object.assign(FT.Actions, {
    'mode-kid': function () {
      App.setMode('kid');
      toast('아이 모드로 바꿨어요 · 일정과 추억 지도만 보여요');
    },
    'mode-adult': function () { App.setMode('adult'); },
    'tab': function (el) {
      App.ui.tab = el.getAttribute('data-tab');
      render();
      window.scrollTo(0, 0);
      if (FT.Sheet && FT.Sheet.syncSoon) FT.Sheet.syncSoon(150);
    },
    'new-trip': function () { openTripForm(null); },
    'start-demo': function () {
      S.setActive('demo');
      App.ui.day = null; App.ui.tab = 'route'; App.ui.kidTab = 'schedule'; App.ui.mapView = 'world'; App.ui.routeAll = false;
      FT.Photos.preload(S.currentTrip()).then(() => render());
      toast('예시 여행을 열었어요 — 실제 기록과 섞이지 않아요');
    },
    'demo-close': function () {
      S.clearDemo();
      App.ui.day = null;
      render();
      toast('예시 여행을 닫았어요');
    },
    'demo-to-real': async function () {
      const d = S.demoState();
      if (!d || !d.trips || !d.trips.length) return;
      const ok = await confirmDlg({ title: '예시 여행을 내 기록으로 저장할까요?', message: '예시 여행이 내 여행 목록에 새로 추가돼요. 그 뒤에는 자유롭게 고치고 지울 수 있어요.', okLabel: '내 것으로 저장' });
      if (!ok) return;
      const clone = JSON.parse(JSON.stringify(d.trips));
      const map = {};
      clone.forEach((t) => {
        const old = t.id;
        t.id = S.uid('trip');
        map[old] = t.id;
        t.createdAt = Date.now(); t.updatedAt = Date.now();
        // 사진·캡쳐 메타도 예시 표시를 풀어 실제 기록처럼
        Object.values(t.photos || {}).forEach((p) => { p.demo = true; p.src = p.src || ''; });
      });
      S.setActive('real');
      const st = S.state();
      clone.forEach((t) => st.trips.push(t));
      st.currentTripId = map[d.currentTripId] || clone[0].id;
      S.clearDemo();
      S.setActive('real');
      S.save('trip');
      toast('예시 여행을 내 기록으로 저장했어요');
    },
    'open-settings': function () { openSettings(); },
    'open-trips': function () { openTripSheet(); },
    'open-tripbar': function () { openTripBarSheet(); },
    'import-file': function () { doImport(); }
  });

  /* ------------------------------------------------ 여행 목록 시트 */
  function openTripSheet() {
    const st = S.state();
    const cur = S.currentTrip();
    const rows = st.trips.map((t) => {
      const on = cur && t.id === cur.id;
      const meta = [S.rangeLabel(t), t.people].filter(Boolean).join(' · ');
      return '<div class="trip-item' + (on ? ' on' : '') + '">' +
        '<button class="ti-ico" type="button" data-t="pick" data-id="' + t.id + '" style="border:1px solid var(--line)">' + (t.kind === 'domestic' ? '🚗' : '✈️') + '</button>' +
        '<button class="ti-txt" type="button" data-t="pick" data-id="' + t.id + '" style="text-align:left;min-width:0;flex:1"><b>' + esc(t.title) + '</b><small>' + esc(meta) + '</small></button>' +
        '<button class="ti-btn" type="button" data-t="edit" data-id="' + t.id + '" aria-label="여행 수정" title="수정">✏️</button>' +
        '<button class="ti-btn" type="button" data-t="del" data-id="' + t.id + '" aria-label="삭제" title="삭제">🗑</button>' +
        '</div>';
    }).join('');
    const sh = openSheet({
      kicker: '🧳 여행 선택',
      title: '우리 가족의 여행',
      body: '<div class="trip-list">' + (rows || '<div class="empty-line">아직 여행이 없어요</div>') + '</div>' +
        '<div class="sheet-foot">' +
        '<button class="btn primary" type="button" data-t="new">＋ 새 여행</button>' +
        (S.isDemo() ? '<button class="btn soft" type="button" data-t="demo-close">예시 여행 닫기</button>' :
          (S.demoState() ? '<button class="btn soft" type="button" data-t="demo-open">🌿 예시 여행 둘러보기</button>' : '')) +
        '</div>'
    });
    sh.body.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-t]');
      if (!b) return;
      const t = b.getAttribute('data-t');
      const id = b.getAttribute('data-id');
      if (t === 'pick') {
        S.setCurrentTrip(id);
        App.ui.day = null;
        App.ui.routeAll = false;
        /* v1.5.0 — 나라별 자동 통화가 새 여행 기준으로 잡히도록 지난 통화 기억은 비운다 */
        App.ui.lastCur = null;
        sh.close();
        const trip = S.currentTrip();
        await FT.Photos.preload(trip);
        render();
      } else if (t === 'new') { sh.close(); openTripForm(null); }
      else if (t === 'edit') { sh.close(); openTripForm(S.getTrip(id)); }
      else if (t === 'del') {
        const trip = S.getTrip(id);
        if (!trip) return;
        const ok = await confirmDlg({ title: '「' + trip.title + '」 여행을 지울까요?', message: '이 여행의 일정·경비·짐·쇼핑 기록과 이 기기에 있는 사진 썸네일이 함께 지워져요.', okLabel: '지우기', danger: true });
        if (!ok) return;
        const removed = S.deleteTrip(id);
        if (removed) { try { await FT.Photos.purgeTrip(removed); } catch (err) { /* ignore */ } }
        sh.close();
        App.ui.day = null;
        toast('여행을 지웠어요');
        const trip2 = S.currentTrip();
        if (trip2) await FT.Photos.preload(trip2);
        render();
      } else if (t === 'demo-close') {
        sh.close(); S.clearDemo(); App.ui.day = null; render(); toast('예시 여행을 닫았어요');
      } else if (t === 'demo-open') {
        sh.close(); S.setActive('demo'); App.ui.day = null; App.ui.tab = 'route'; App.ui.routeAll = false;
        await FT.Photos.preload(S.currentTrip()); render(); toast('예시 여행을 열었어요');
      }
    });
  }

  /* ------------------------------------------------ 새 여행 / 편집 */
  function openTripForm(trip) {
    const editing = !!trip;
    const base = trip || { title: '', kind: 'abroad', start: S.todayIso(), end: S.isoAdd(S.todayIso(), 2), people: '', sheetTab: '후쿠오카' };
    const sh = openSheet({
      kicker: editing ? '✎ 여행 편집' : '🧳 새 여행',
      title: editing ? '여행 정보 고치기' : '어디로 떠날까요?',
      body: '' +
        '<label class="field"><span>여행 제목</span><input class="input" id="tfTitle" placeholder="예: 2027.1 도쿄 가족여행" value="' + esc(base.title) + '" maxlength="40"></label>' +
        '<div class="field"><span>국내 · 해외</span><div class="seg" id="tfKind">' +
          '<button type="button" data-k="abroad" class="' + (base.kind !== 'domestic' ? 'on' : '') + '">✈️ 해외</button>' +
          '<button type="button" data-k="domestic" class="' + (base.kind === 'domestic' ? 'on' : '') + '">🚗 국내</button>' +
        '</div><small class="hint">국내 여행은 경비를 원화로만 보여 주고 환율 메모를 숨겨요.</small></div>' +
        '<div class="row2">' +
          '<label class="field"><span>시작일</span><input class="input" type="date" id="tfStart" value="' + base.start + '"></label>' +
          '<label class="field"><span>종료일</span><input class="input" type="date" id="tfEnd" value="' + base.end + '"></label>' +
        '</div>' +
        '<label class="field"><span>인원 메모 (선택)</span><input class="input" id="tfPeople" placeholder="예: 어른 2 · 아이 1" value="' + esc(base.people) + '" maxlength="30"></label>' +
        '<label class="field"><span>📊 부부 가계부 시트 탭 이름</span><input class="input" id="tfSheetTab" maxlength="31" placeholder="예: 후쿠오카" value="' + esc(base.sheetTab || '후쿠오카') + '"><small class="hint">부부 가계부 시트에서 이 여행의 경비를 주고받을 탭 이름이에요. 없으면 시트에 자동으로 만들어요 (기본값: 후쿠오카).</small></label>' +
        '<div class="note-box">날짜 칩은 여행 기간만큼 자동으로 만들어져요. 기간은 나중에 편집할 수 있어요.</div>' +
        '<div class="sheet-foot">' +
          '<button class="btn primary" type="button" id="tfSave">' + (editing ? '저장' : '＋ 이 여행 만들기') + '</button>' +
          '<button class="btn ghost" type="button" id="tfCancel">취소</button>' +
        '</div>'
    });
    let kind = base.kind || 'abroad';
    sh.body.querySelector('#tfKind').addEventListener('click', (e) => {
      const b = e.target.closest('[data-k]');
      if (!b) return;
      kind = b.getAttribute('data-k');
      sh.body.querySelectorAll('#tfKind button').forEach((x) => x.classList.toggle('on', x === b));
    });
    sh.body.querySelector('#tfCancel').addEventListener('click', () => sh.close());
    sh.body.querySelector('#tfSave').addEventListener('click', async () => {
      const title = sh.body.querySelector('#tfTitle').value.trim();
      const start = sh.body.querySelector('#tfStart').value;
      const end = sh.body.querySelector('#tfEnd').value;
      const people = sh.body.querySelector('#tfPeople').value.trim();
      const sheetTab = sh.body.querySelector('#tfSheetTab').value.trim();
      if (!start || !end) { toast('시작일과 종료일을 골라 주세요'); return; }
      if (S.daysBetween(start, end) > 60) { toast('여행 기간은 60일까지만 만들 수 있어요'); return; }
      if (editing) {
        S.updateTrip(trip.id, { title: title || trip.title, kind: kind, start: start, end: end, people: people, sheetTab: sheetTab });
        sh.close(); App.ui.day = null; toast('여행 정보를 저장했어요');
        if (FT.Sheet && FT.Sheet.syncSoon) FT.Sheet.syncSoon(300);
      } else {
        const t = S.createTrip({ title: title, kind: kind, start: start, end: end, people: people, sheetTab: sheetTab });
        sh.close(); App.ui.day = null; App.ui.tab = 'route'; App.ui.routeAll = false;
        toast('「' + t.title + '」 여행을 만들었어요');
        // 새 여행의 기본 분류가 바뀌었을 수 있어 초기화
        App.ui.expCat = null; App.ui.packCat = null; App.ui.store = null; App.ui.shopView = 'wish'; App.ui.shopAll = true;
      }
      render();
    });
  }

  /* ------------------------------------------------ 설정 */
  function openSettings() {
    const s = S.getSettings();
    const sh = openSheet({
      kicker: '⚙️ 설정',
      title: '내 기기 설정',
      body: '' +
        '<div class="field"><span>🔑 Gemini API 키</span>' +
          '<input class="input" id="setGemini" type="password" autocomplete="off" spellcheck="false" placeholder="AIza..." value="' + esc(s.geminiKey) + '">' +
          '<small class="hint">오직 <b>쇼핑 캡쳐 분석</b>·<b>영수증 인식</b> 버튼을 직접 눌렀을 때만, 그때 고른 캡처 1장(긴 화면은 잘라서)에 한해 이 키로 Gemini에 보내요. ✨ 추천 일정은 사진 없이 글자만 보내요. 가족 사진에는 절대 쓰지 않고, 키는 이 기기에만 저장돼요.</small></div>' +
        '<div class="field"><span>☁️ 구글 드라이브 Apps Script 주소 (가족 공유)</span>' +
          '<input class="input" id="setUrl" type="url" autocomplete="off" spellcheck="false" placeholder="https://script.google.com/macros/s/.../exec" value="' + esc(s.appsUrl) + '"></div>' +
        '<div class="row2">' +
          '<label class="field"><span>가족 코드</span><input class="input" id="setCode" autocomplete="off" placeholder="예: 1234" value="' + esc(s.familyCode) + '"></label>' +
          '<div class="field"><span>연결 상태</span><button class="btn soft sm" type="button" id="btnHealth" style="width:100%">연결 확인</button></div>' +
        '</div>' +
        '<div class="field"><span>📊 부부 가계부 시트 주소 (선택)</span>' +
          '<input class="input" id="setSheetId" type="url" autocomplete="off" spellcheck="false" placeholder="시트 안에서 배포했으면 비워 두세요" value="' + esc(s.sheetId) + '">' +
          '<small class="hint">부부 가계부 시트를 열고 [확장 프로그램 → Apps Script]에 famtrip Apps Script를 붙여 배포했다면 비워 둬도 돼요. 다른 곳에서 배포했다면 가계부 시트 주소를 붙여넣으세요.</small></div>' +
        '<div class="note-box" id="setStatus">' + esc(FT.Sync.statusText()) + '</div>' +
        '<div class="btn-row" style="margin-top:8px">' +
          '<button class="btn soft sm" type="button" id="btnPush">⬆️ 드라이브로 보내기</button>' +
          '<button class="btn soft sm" type="button" id="btnPull">⬇️ 드라이브에서 불러오기</button>' +
        '</div>' +
        '<div class="note-box" id="setSheetStatus">' + esc(FT.Sheet ? FT.Sheet.statusText() : '') + '</div>' +
        '<div class="btn-row" style="margin-top:6px">' +
          '<button class="btn soft sm" type="button" id="btnSheetNow">📊 가계부 시트와 지금 맞추기</button>' +
        '</div>' +
        '<div class="note-box">같은 주소 + 가족 코드를 배우자분 폰에도 넣으면 같은 기록을 함께 보고 고쳐요. 기록은 <b>내 구글 드라이브의 「가족여행_백업」 폴더</b>에만 저장되고, 다른 앱 백업과는 섞이지 않아요.<br>📊 같은 주소가 <b>부부 가계부 시트의 지정 탭(기본 후쿠오카)</b>과도 12초마다 양방향으로 맞춰져요. 탭 이름은 여행 편집에서 바꿔요.</div>' +
        '<details style="margin-top:8px"><summary style="font-size:12px;font-weight:700;color:var(--deep);cursor:pointer;padding:4px 0">Apps Script 설치 방법 보기</summary>' +
          '<div class="note-box" style="font-weight:400">' +
          '1. 부부 가계부로 쓰는 구글 시트를 열고 <b>[확장 프로그램] → [Apps Script]</b>를 눌러요.<br>' +
          '2. 기본 코드를 지우고 <b>famtrip Apps Script</b> 전체를 붙여넣고 저장해요. 맨 위 <b>FAMILY_CODE</b>를 가족만 아는 코드로 바꿔 주세요.<br>' +
          '3. <b>[배포] → [새 배포] → 유형: 웹 앱</b> · 실행: <b>나</b> · 액세스 권한: <b>모든 사용자</b> → 배포 → 권한 승인.<br>' +
          '4. 생긴 주소(.../exec)를 위에 붙여넣고 가족 코드를 넣으면 끝! 여행 편집에서 정한 탭(기본 <b>후쿠오카</b>)이 없으면 시트에 자동으로 만들고 제목·드롭다운·합계 요약까지 채워요.' +
          '</div></details>' +
        '<div style="margin-top:12px;border-top:1px dashed var(--line);padding-top:4px">' +
          '<div class="field"><span>📤 내보내기 · 가져오기</span></div>' +
          '<div class="btn-row">' +
            '<button class="btn dash sm" type="button" id="btnExpJson">JSON 내보내기</button>' +
            '<button class="btn dash sm" type="button" id="btnExpTxt">TXT 내보내기</button>' +
          '</div>' +
          '<button class="btn dash sm" type="button" id="btnImport" style="margin-top:7px">📥 JSON · TXT 가져오기</button>' +
          '<small class="hint" style="display:block;margin-top:5px">글 기록만 담겨요 — 사진 썸네일과 원본은 파일에 들어가지 않아요.</small>' +
        '</div>' +
        '<div class="sheet-foot">' +
          '<button class="btn primary" type="button" id="btnSetSave">저장하고 닫기</button>' +
        '</div>' +
        '<p class="app-ver">💌 famtrip ' + esc(FT.VERSION || 'v1.4.0') + ' · FAMTRIP · FAMILY JOURNAL</p>'
    });

    const $ = (sel) => sh.body.querySelector(sel);
    function grab() {
      const patch = {
        geminiKey: $('#setGemini').value.trim(),
        appsUrl: $('#setUrl').value.trim(),
        familyCode: $('#setCode').value.trim(),
        sheetId: $('#setSheetId').value.trim()
      };
      S.setSettings(patch);
      return patch;
    }
    $('#btnSetSave').addEventListener('click', () => {
      grab(); sh.close(); toast('설정을 저장했어요');
      render();
      if (FT.Sheet && FT.Sheet.syncSoon) FT.Sheet.syncSoon(200);
      /* r7 — 설정을 새로 넣었으면 곧바로 자동 동기화 확인 */
      if (FT.Sync.requestAutoCheck) FT.Sync.requestAutoCheck('settings');
    });
    sh.wrap.addEventListener('click', (e) => { if (e.target === sh.wrap) grab(); });
    sh.sheet.querySelector('.sheet-close').addEventListener('click', () => grab(), true);

    $('#btnHealth').addEventListener('click', async () => {
      grab();
      const st = $('#setStatus');
      st.className = 'note-box'; st.textContent = '연결을 확인하는 중…';
      try {
        const d = await FT.Sync.health();
        st.className = 'note-box';
        st.innerHTML = '<b>연결됐어요!</b> 가족여행 폴더: ' + esc(d.folder || '가족여행_백업') + (d.sheet ? '<br>📊 가계부 시트: ' + esc(d.sheet) : '');
      } catch (e) {
        st.className = 'note-box err'; st.textContent = e.message || String(e);
      }
    });
    $('#btnSheetNow').addEventListener('click', async () => {
      grab();
      const st = $('#setSheetStatus');
      st.className = 'note-box'; st.textContent = '가계부 시트와 맞추는 중…';
      if (!FT.Sheet || !FT.Sheet.isConfigured()) { st.className = 'note-box warn'; st.textContent = 'Apps Script 주소와 가족 코드를 먼저 넣어 주세요'; return; }
      const r = await FT.Sheet.syncNow('both');
      if (r.ok) {
        st.className = 'note-box'; st.textContent = FT.Sheet.statusText();
        toast('가계부 시트와 맞췄어요');
      } else {
        st.className = 'note-box err'; st.textContent = r.error === 'offline' ? '오프라인 저장됨 — 인터넷이 되면 다시 맞춰요' : (r.error === 'busy' ? '잠깐 뒤 다시 맞춰요' : (r.error || '맞추지 못했어요'));
      }
    });
    if (FT.Sheet && FT.Sheet.subscribe) {
      FT.Sheet.subscribe(() => {
        const el = document.getElementById('setSheetStatus');
        if (el) el.textContent = FT.Sheet.statusText();
      });
    }
    $('#btnPush').addEventListener('click', async () => {
      grab();
      const st = $('#setStatus');
      st.className = 'note-box'; st.textContent = '드라이브로 보내는 중…';
      const r = await FT.Sync.pushNow();
      if (r.ok) { st.className = 'note-box'; st.innerHTML = '<b>드라이브에 저장했어요.</b> (rev ' + esc(r.rev || '') + ')'; toast('드라이브에 저장했어요'); }
      else if (r.error === 'offline') { st.className = 'note-box'; st.textContent = '오프라인 저장됨 — 이 기기에 저장했어요 (인터넷이 되면 드라이브로 보내요)'; }
      else { st.className = 'note-box err'; st.textContent = r.error === 'empty' ? '보낼 여행 기록이 없어요' : r.error === 'not_configured' ? 'Apps Script 주소와 가족 코드를 먼저 넣어 주세요' : (r.error || '보내지 못했어요'); }
    });
    $('#btnPull').addEventListener('click', async () => {
      grab();
      const st = $('#setStatus');
      st.className = 'note-box'; st.textContent = '드라이브에서 불러오는 중…';
      try {
        const r = await FT.Sync.pullNow();
        if (!r.exists) { st.className = 'note-box warn'; st.textContent = '드라이브에 아직 저장된 기록이 없어요'; return; }
        const ok = await confirmDlg({ title: '드라이브 기록으로 바꿀까요?', message: '이 기기의 기록이 드라이브의 최신 기록으로 바뀌어요 (' + new Date(r.updatedAt || r.state.updatedAt).toLocaleString('ko-KR') + ').', okLabel: '불러오기' });
        if (!ok) { st.className = 'note-box'; st.textContent = '그대로 두었어요'; return; }
        if (FT.Sync.clearCaptureMissCache) FT.Sync.clearCaptureMissCache();
        S.replaceRealFromSync(r.state);
        if (FT.Sync.markRemoteApplied) FT.Sync.markRemoteApplied(r);
        S.emit('sync');
        st.className = 'note-box'; st.textContent = '드라이브 기록을 불러왔어요';
        toast('드라이브 기록을 불러왔어요');
      } catch (e) {
        st.className = 'note-box err'; st.textContent = e.message || String(e);
      }
    });
    $('#btnExpJson').addEventListener('click', () => downloadExport('json'));
    $('#btnExpTxt').addEventListener('click', () => downloadExport('txt'));
    $('#btnImport').addEventListener('click', () => { sh.close(); doImport(); });
  }

  function downloadExport(kind) {
    const text = S.exportJson();
    const stamp = S.todayIso().replace(/-/g, '');
    const blob = new Blob([text], { type: kind === 'json' ? 'application/json' : 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = '우리-가족-여행-기록-' + stamp + '.' + (kind === 'json' ? 'json' : 'txt');
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { if (a.parentNode) a.parentNode.removeChild(a); URL.revokeObjectURL(url); }, 800);
    toast((kind === 'json' ? 'JSON' : 'TXT') + ' 파일로 내보냈어요');
  }

  async function doImport() {
    const files = await pickFiles({ accept: '.json,.txt,application/json,text/plain', multiple: false });
    if (!files.length) return;
    try {
      const text = await files[0].text();
      const res = S.importJson(text);
      toast('가져왔어요 · 새 여행 ' + res.added + '개' + (res.updated ? ', 최신으로 고침 ' + res.updated + '개' : ''));
      const trip = S.currentTrip();
      if (trip) await FT.Photos.preload(trip);
      render();
    } catch (e) {
      toast(e.message || '가져오지 못했어요');
    }
  }

  // 시작
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window.FT = window.FT || {});
