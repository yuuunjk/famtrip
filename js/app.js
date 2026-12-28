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
    el.className = 'toast';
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

  FT.UI = {
    toast: toast, openSheet: openSheet, closeAllSheets: closeAllSheets, closeTopSheet: closeTopSheet,
    confirm: confirmDlg, pickFiles: pickFiles, logoSvg: logoSvg,
    hasOpenSheet: function () { return sheetStack.length > 0; }
  };

  /* ====================================================== App state */
  const App = {
    ui: {
      tab: 'route', day: null, expCat: null, expScope: 'all', packCat: null, store: null,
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
  FT.VERSION = 'v1.3.0';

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
    if (!trip.packingCats.includes(ui.packCat)) ui.packCat = trip.packingCats[0];
    if (!trip.stores.includes(ui.store)) ui.store = trip.stores[0];
    if (ui.tab !== 'route' && ui.tab !== 'expense' && ui.tab !== 'packing' && ui.tab !== 'shopping') ui.tab = 'route';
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

  /* ====================================================== shell HTML */
  function adultShellHTML(trip) {
    const st = S.state();
    const demo = S.isDemo();
    return '' +
      '<header class="ph-head">' +
        '<div class="brand"><div class="logo">' + logoSvg(21) + '</div>' +
          '<div><div class="brand-t">우리 가족 여행 기록</div>' +
          '<div class="brand-s">' + (demo ? '예시 여행 둘러보기' : (trip && trip.kind === 'domestic' ? '국내 가족 여행 노트' : '가족 여행 노트 · 세이지 그린')) + '</div></div></div>' +
        '<div class="head-tools">' +
          '<button class="mode-chip" type="button" data-act="mode-kid" title="아이 모드로 바꾸기"><i class="dot"></i>어른 모드</button>' +
          '<button class="icon-btn" type="button" data-act="open-settings" aria-label="설정">⚙️</button>' +
        '</div>' +
      '</header>' +
      (demo ? demoBannerHTML() : '') +
      (trip ? tripBarHTML(trip) : '') +
      (trip ? '<nav class="tabs" aria-label="여행 기록 탭">' +
        tabBtn('route', '🗺️', '경로') + tabBtn('expense', '💰', '경비') + tabBtn('packing', '🎒', '짐') + tabBtn('shopping', '🛍️', '쇼핑') +
        '</nav>' : '') +
      '<main class="view" id="view">' + (trip ? renderAdultTab(trip) : welcomeHTML()) + '</main>';
  }

  function tabBtn(key, ico, label) {
    return '<button class="tab' + (App.ui.tab === key ? ' on' : '') + '" type="button" data-act="tab" data-tab="' + key + '"><span class="ti">' + ico + '</span>' + label + '</button>';
  }

  function demoBannerHTML() {
    return '<div class="demo-banner"><b>🌿 예시 여행을 둘러보는 중이에요.</b> 실제 내 기록과 섞이지 않아요.' +
      '<div class="db-btns"><button class="save" type="button" data-act="demo-to-real">이 예시 여행 내 것으로 저장</button>' +
      '<button type="button" data-act="demo-close">예시 닫기</button></div></div>';
  }

  function tripBarHTML(trip) {
    const meta = [S.rangeLabel(trip), trip.people].filter(Boolean).join(' · ');
    return '<button class="trip" type="button" data-act="open-trips">' +
      '<span class="trip-ico">' + (trip.kind === 'domestic' ? '🚗' : '✈️') + '</span>' +
      '<span class="trip-txt"><b>' + esc(trip.title) + '</b><small>' + esc(meta) + '</small></span>' +
      '<span class="trip-chev">▾</span></button>';
  }

  function welcomeHTML() {
    return '<div class="welcome">' +
      '<div class="w-logo">' + logoSvg(34) + '</div>' +
      '<h1>우리 가족 여행 기록</h1>' +
      '<p class="lead">어른은 폰에서, 아이는 패드에서<br>우리 가족의 여행을 차곡차곡 쌓아요</p>' +
      '<div class="w-feats">' +
        '<div class="w-feat"><div class="wi">🗺️</div><b>날짜별 경로</b><span>일정 · 구글맵 · 가족 사진<br>한 번에 붙여 넣기</span></div>' +
        '<div class="w-feat"><div class="wi">💰</div><b>경비</b><span>분류별 내역 · 통화별 합계<br>환율 메모 · 영수증 인식</span></div>' +
        '<div class="w-feat"><div class="wi">🎒</div><b>짐목록</b><span>체크리스트 · 이전 여행<br>짐 목록 불러오기</span></div>' +
        '<div class="w-feat"><div class="wi">🛍️</div><b>쇼핑리스트</b><span>구매처별 · 캡쳐 보관<br>좋아요/싫어요</span></div>' +
      '</div>' +
      '<div class="w-actions">' +
        '<button class="btn primary" type="button" data-act="new-trip">＋ 새 여행 만들기</button>' +
        (S.demoState() ? '<button class="btn soft" type="button" data-act="start-demo">🌿 예시 여행 이어 보기</button>' : '<button class="btn soft" type="button" data-act="start-demo">🌿 예시 여행 둘러보기</button>') +
      '</div>' +
      '<p class="w-privacy">🔒 가족 사진은 기기·내 구글 드라이브에만 보관 (AI·공유 절대 안 함)</p>' +
      '<button class="w-link" type="button" data-act="import-file">JSON·TXT 기록 가져오기</button>' +
      '</div>';
  }

  function kidShellHTML(trip) {
    if (!trip) {
      return '<div class="pad" data-kidtab="empty"><header class="pad-head">' +
        '<div class="pad-brand"><div class="logo">' + logoSvg(23) + '</div><div><div class="pad-brand-t">우리 가족 여행 기록</div><div class="pad-brand-s"><span class="kid-dot"></span>아이 모드 · 우리 아이 화면</div></div></div>' +
        '<div class="pad-tabs"></div>' +
        '<div class="pad-right"><button class="pad-mode" type="button" data-act="mode-adult">← 어른 모드로</button><button class="pad-gear" type="button" data-act="open-settings" aria-label="설정">⚙️</button></div>' +
        '</header>' +
        '<div class="kid-body"><div class="kid-empty" style="flex:1"><div class="wi" style="font-size:44px">🧳</div><b>아직 여행이 없어요</b><span>어른 모드에서 여행을 먼저 만들어 주세요.</span>' +
        '<button class="btn primary" type="button" data-act="mode-adult" style="max-width:260px;margin-top:6px">어른 모드로 가기</button></div></div></div>';
    }
    return '<div class="pad" data-kidtab="' + esc(App.ui.kidTab) + '">' +
      '<header class="pad-head">' +
        '<div class="pad-brand"><div class="logo">' + logoSvg(23) + '</div>' +
          '<div><div class="pad-brand-t">우리 가족 여행 기록</div><div class="pad-brand-s"><span class="kid-dot"></span>아이 모드 · 우리 아이 화면' + (S.isDemo() ? ' · 예시' : '') + '</div></div></div>' +
        '<nav class="pad-tabs" aria-label="아이 모드 탭">' +
          '<button class="pad-tab' + (App.ui.kidTab === 'schedule' ? ' on' : '') + '" type="button" data-act="kid-tab" data-tab="schedule"><span class="ti">✈️</span>여행</button>' +
          '<button class="pad-tab' + (App.ui.kidTab === 'map' ? ' on' : '') + '" type="button" data-act="kid-tab" data-tab="map"><span class="ti">🗺️</span>추억 지도</button>' +
          '<button class="pad-tab' + (App.ui.kidTab === 'allowance' ? ' on' : '') + '" type="button" data-act="kid-tab" data-tab="allowance"><span class="ti">💰</span>내 용돈</button>' +
        '</nav>' +
        '<div class="pad-right">' +
          '<span class="pad-privacy"><span class="lk">🔒</span>우리 가족만 보는 사진이에요</span>' +
          '<button class="pad-mode" type="button" data-act="mode-adult">어른 모드</button>' +
          '<button class="pad-gear" type="button" data-act="open-settings" aria-label="설정">⚙️</button>' +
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
        if (t) FT.Photos.preload(t).then(() => render());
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

    // 드라이브에 더 새 기록이 있으면 알려 주기 (오프라인이면 차분한 '오프라인 저장됨' 상태만 둔다)
    if (navigator.onLine === false && FT.Sync.isConfigured() && !S.isDemo()) FT.Sync.setStatus('offline', '오프라인 저장됨');
    if (FT.Sync.isConfigured() && !S.isDemo()) {
      FT.Sync.checkRemoteNewer().then(async (remote) => {
        if (!remote) return;
        const ok = await confirmDlg({
          kicker: '☁️ 가족 공유',
          title: '다른 기기에서 더 최근에 고친 기록이 있어요',
          message: '드라이브에 저장된 최신 기록을 이 기기로 불러올까요?<br>불러오면 이 기기의 기록이 드라이브 기록으로 바뀌어요.',
          okLabel: '불러오기', cancelLabel: '이 기기 기록 그대로 두기'
        });
        if (ok) {
          S.replaceRealFromSync(remote.state);
          S.emit('sync');
          toast('드라이브의 최신 기록을 불러왔어요');
        } else if (!S.isDemo()) {
          S.saveQuiet();
          FT.Sync.schedulePush();
        }
      });
    }
  }
  App.init = init;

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
      App.ui.day = null; App.ui.tab = 'route'; App.ui.kidTab = 'schedule'; App.ui.mapView = 'world';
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
        '<button class="ti-btn" type="button" data-t="edit" data-id="' + t.id + '" aria-label="여행 편집">✎</button>' +
        '<button class="ti-btn" type="button" data-t="del" data-id="' + t.id + '" aria-label="여행 삭제">🗑</button>' +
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
        sh.close(); S.setActive('demo'); App.ui.day = null; App.ui.tab = 'route';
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
        sh.close(); App.ui.day = null; App.ui.tab = 'route';
        toast('「' + t.title + '」 여행을 만들었어요');
        // 새 여행의 기본 분류가 바뀌었을 수 있어 초기화
        App.ui.expCat = null; App.ui.packCat = null; App.ui.store = null;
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
          '<small class="hint">오직 <b>쇼핑 캡쳐 분석</b>·<b>영수증 인식</b> 버튼을 직접 눌렀을 때만, 그때 고른 사진 1장에 한해 이 키로 Gemini에 보내요. 가족 사진에는 절대 쓰지 않고, 키는 이 기기에만 저장돼요.</small></div>' +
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
        '<div class="note-box">같은 주소 + 가족 코드를 배우자분 폰에도 넣으면 같은 기록을 함께 보고 고쳐요. 기록은 <b>내 구글 드라이브의 「피클_가족여행_백업」 폴더</b>에만 저장되고, 다른 앱 백업과는 섞이지 않아요.<br>📊 같은 주소가 <b>부부 가계부 시트의 지정 탭(기본 후쿠오카)</b>과도 12초마다 양방향으로 맞춰져요. 탭 이름은 여행 편집에서 바꿔요.</div>' +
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
        '<p class="app-ver">🌿 famtrip ' + esc(FT.VERSION || 'v1.3.0') + ' · 세이지 그린 가족 여행 노트</p>'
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
      if (FT.Sheet && FT.Sheet.syncSoon) FT.Sheet.syncSoon(200);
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
        st.innerHTML = '<b>연결됐어요!</b> 가족여행 폴더: ' + esc(d.folder || '피클_가족여행_백업') + (d.sheet ? '<br>📊 가계부 시트: ' + esc(d.sheet) : '');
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
        S.replaceRealFromSync(r.state);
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
