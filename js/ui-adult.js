/* ============================================================
   ui-adult.js — 어른 모드 4탭(경로 · 경비 · 짐 · 쇼핑) + 사진 모달
   ============================================================ */
(function (FT) {
  'use strict';
  const S = FT.Store;
  const esc = S.esc;
  const A = FT.Actions = FT.Actions || {};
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
  function dateOptions(t, selected) {
    return t.days.map((d) => '<option value="' + d + '"' + (d === selected ? ' selected' : '') + '>' + S.dateWithWeek(d) + '</option>').join('');
  }
  function currencyOptions(selected) {
    return S.CURRENCIES.map((c) => '<option value="' + c.code + '"' + (c.code === selected ? ' selected' : '') + '>' + c.sym + ' ' + c.name + ' (' + c.code + ')' + '</option>').join('');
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
    const tm = FT.Parser.takeTime(s);
    if (tm && !tm.rest.trim()) return tm.time;
    return null;
  }
  function defaultCur(t) {
    if (t.kind === 'domestic') return 'KRW';
    return ui().lastCur || 'JPY';
  }
  function expIconOf(cat, t) {
    const map = { '식비': '🍙', '교통': '🚃', '숙소': '🏨', '입장료': '🎟️', '쇼핑': '🛍️', '기타': '🧾' };
    if (map[cat]) return map[cat];
    const i = Math.max(0, t.expenseCats.indexOf(cat));
    return ['🍙', '🚃', '🏨', '🎟️'][i % 4];
  }

  /* ========================================================== ① 경로 */
  function itemCard(t, it) {
    const photos = (it.photoIds || []).map((id) => t.photos[id]).filter(Boolean);
    const thumbs = photos.slice(0, 3).map((p) => {
      const src = photoSrc(p);
      return '<button class="thumb" type="button" data-act="open-photo" data-item="' + it.id + '" data-photo="' + p.id + '" aria-label="사진 크게 보기">' +
        (src ? '<img src="' + esc(src) + '" alt="">' : '') + '</button>';
    }).join('');
    const more = photos.length > 3
      ? '<button class="more-th" type="button" data-act="open-photo" data-item="' + it.id + '" data-photo="' + photos[3].id + '">+' + (photos.length - 3) + '</button>' : '';
    const time = it.time ? '<span class="time">' + esc(it.time) + '</span>' : '<span class="time none">시간 미정</span>';
    const link = S.mapLinkFor(it);
    return '<article class="icard" data-act="edit-item" data-id="' + it.id + '">' +
      '<div class="icard-top">' + time +
        '<div class="icard-ttl"><h3>' + esc(it.place) + '</h3>' + (it.memo ? '<p class="icard-sub">' + esc(it.memo) + '</p>' : '') + '</div>' +
        '<a class="mapbtn" href="' + esc(link) + '" target="_blank" rel="noopener">📍 구글맵</a>' +
      '</div>' +
      '<div class="icard-thumbs">' +
        (photos.length ? thumbs + more : '<span class="no-photo">아직 사진이 없어요</span>') +
        '<button class="add-photo" type="button" data-act="add-photo" data-item="' + it.id + '">＋ 사진</button>' +
        (photos.length ? '<span class="ph-count">사진 ' + photos.length + '장</span>' : '') +
      '</div>' +
      '</article>';
  }

  function tabRoute(t) {
    const day = ui().day;
    const items = S.dayItems(t, day);
    const cls = t.days.length > 8 ? 'dates many' : 'dates';
    const chips = t.days.map((d) => '<button class="dchip' + (d === day ? ' on' : '') + '" type="button" data-act="pick-day" data-date="' + d + '"><b>' + S.shortDate(d) + '</b><span>' + S.weekdayOf(d) + '</span></button>').join('');
    const label = (t.dayLabels && t.dayLabels[day]) || '';
    const head = '<div class="day-head"><h2>' + S.dateWithWeek(day) +
      ' <button class="day-tag' + (label ? '' : ' empty') + '" type="button" data-act="edit-day-label">' + esc(label || '＋ 이름 붙이기') + '</button></h2>' +
      '<span class="day-sum">일정 ' + items.length + '곳</span></div>';
    const cards = items.length
      ? '<section class="icards" aria-label="' + esc(S.dateWithWeek(day)) + ' 일정">' + items.map((it) => itemCard(t, it)).join('') + '</section>'
      : '<div class="empty-day"><div class="ed-ico">🗺️</div><b>이 날 일정이 아직 없어요</b><span>위의 ＋ 일정 추가로 하나씩 넣거나,<br>붙여 넣기로 한 번에 넣어 보세요.</span></div>';
    const quick = '<div class="quickbar">' +
      '<button class="qbtn main" type="button" data-act="add-item">＋ 일정 추가</button>' +
      '<button class="qbtn alt" type="button" data-act="paste-schedule">붙여 넣기</button>' +
      '</div>';
    /* v1.2.0 — 종이 여행일지·그림 사진 첨부 (글 입력 + 사진 업로드) */
    const diaryText = (t.diaries && t.diaries[day]) || '';
    const diaryCard = '<section class="adult-diary" aria-label="오늘의 여행일지">' +
      '<div class="ad-head"><div class="ad-title">📔 여행일지 <small>' + S.dateWithWeek(day) + '</small></div>' +
        '<div class="ad-tools">' +
          '<button class="ad-btn" type="button" data-act="diary-add-camera" data-day="' + day + '">📷 일지 찍기</button>' +
          '<button class="ad-btn" type="button" data-act="diary-add-gallery" data-day="' + day + '">🖼 사진 올리기</button>' +
        '</div></div>' +
      '<textarea class="ad-input" id="adultDiaryInput" data-day="' + day + '" placeholder="오늘은 어땠어요? 종이에 쓰고 그린 일기·그림은 사진으로 올려도 돼요!" spellcheck="false">' + esc(diaryText) + '</textarea>' +
      diaryPhotoStripHTML(t, day, 'adult') +
      '<div class="ad-foot"><span class="saved" id="adultDiarySaved">✓ 저장됐어요</span><span class="ad-hint">종이 일지·그림은 가볍게 줄여 이 기기에만 보관</span></div>' +
      '</section>';
    return '<div class="' + cls + '" role="tablist" aria-label="날짜">' + chips + '</div>' + quick +
      '<div class="route-page">' + head + cards + diaryCard + '</div>';
  }

  /* ========================================================== v1.2.0 종이 여행일지 사진 */
  function diaryPhotoStripHTML(t, day, variant) {
    const list = S.diaryPhotosOf(t, day);
    const thumbs = list.map((p) => {
      const src = FT.Photos.peekThumb(p.id) || '';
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
  }

  function openDiaryPhotoModal(day, photoId) {
    const t = trip(); if (!t) return;
    const list = S.diaryPhotosOf(t, day);
    const p = list.find((x) => x.id === photoId);
    if (!p) { FT.UI.toast('사진을 찾지 못했어요'); return; }
    const src = FT.Photos.peekThumb(p.id) || '';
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

  /* ========================================================== ② 경비 */
  function tabExpense(t) {
    const domestic = t.kind === 'domestic';
    const cat = ui().expCat;
    const scope = (ui().expScope === 'family' || ui().expScope === 'kid') ? ui().expScope : 'all';
    const cats = t.expenseCats.map((c) => '<button class="cat' + (c === cat ? ' on' : '') + '" type="button" data-act="pick-expcat" data-cat="' + esc(c) + '">' + esc(c) + '</button>').join('');

    /* v1.1.0 — 지출 구분(가족 경비 · 아이 용돈) */
    const scopedList = scope === 'all' ? t.expenses : S.expensesByBudget(t, scope);
    const totals = S.totalsByCur(t, scopedList);
    const famList = S.expensesByBudget(t, 'family');
    const kidList = S.expensesByBudget(t, 'kid');
    const famTotals = S.totalsByCur(t, famList);
    const kidTotals = S.totalsByCur(t, kidList);
    const scopeSeg = '<div class="seg scope-seg" role="tablist" aria-label="지출 구분 필터">' +
      [['all', '전체'], ['family', '가족 경비'], ['kid', '아이 용돈']].map((p) =>
        '<button type="button" class="' + (scope === p[0] ? 'on' : '') + '" data-act="pick-expscope" data-v="' + p[0] + '" aria-pressed="' + (scope === p[0]) + '">' + p[1] + '</button>').join('') +
      '</div>';
    const splitBtn = (key, list, listTotals) => {
      const label = S.expBudgetLabel(key);
      const txt = listTotals.length ? S.totalsText(listTotals) : (domestic ? '₩ 0' : '0');
      return '<button class="split ' + key + (scope === key ? ' on' : '') + '" type="button" data-act="pick-expscope" data-v="' + key + '" aria-pressed="' + (scope === key) + '">' +
        '<span>' + label + '</span><b>' + esc(txt) + '</b><small>' + list.length + '건</small></button>';
    };
    let sumHTML = '<div class="sum-top"><b>이번 여행 쓴 돈</b><span>' + (domestic ? '원화로만 더해요' : '통화별로 따로 더해요') + '</span></div>' + scopeSeg;
    if (!totals.length) {
      sumHTML += '<p class="sum-empty">' + (scope === 'all' ? '아직 적은 경비가 없어요. 위의 ＋ 경비 추가로 첫 경비를 넣어 보세요.' : S.expBudgetLabel(scope) + '으로 적은 경비가 아직 없어요.') + '</p>';
    } else if (domestic) {
      const krw = totals[0];
      sumHTML += '<div class="cur-row"><div class="cur domestic"><span class="sym">₩</span><span class="amt">' + S.fmtNum(krw.total) + '</span><span class="cnt">' + (scope === 'all' ? '전체' : S.expBudgetLabel(scope)) + ' · ' + krw.count + '건</span></div></div>';
    } else {
      const cols = totals.map((x) => '<div class="cur"><span class="sym">' + esc(S.curSym(x.cur)) + '</span><span class="amt">' + S.fmtNum(x.total) + '</span><span class="cnt">' + esc(S.curName(x.cur)) + ' ' + x.count + '건</span></div>').join('');
      sumHTML += '<div class="cur-row">' + cols + '</div>';
    }
    sumHTML += '<div class="sum-split">' + splitBtn('family', famList, famTotals) + splitBtn('kid', kidList, kidTotals) + '</div>';
    /* v1.2.0 — 날짜별 지출 합계 (선택한 구분 전체 분류 기준) */
    const byDate = S.totalsByDate(t, scopedList);
    if (byDate.length) {
      const dsRows = byDate.map((g) => {
        const dt = S.parseIso(g.date);
        const lab = dt ? (dt.getUTCMonth() + 1) + '/' + dt.getUTCDate() : (g.date || '');
        const amts = g.totals.map((x) => '<span class="dsc"><i>' + esc(S.curSym(x.cur)) + '</i>' + S.fmtNum(x.total) + '</span>').join('');
        return '<div class="ds-row"><span class="ds-date">' + esc(lab) + ' <em>' + S.weekdayOf(g.date) + '</em></span><span class="ds-amts">' + amts + '</span><small>' + g.list.length + '건</small></div>';
      }).join('');
      sumHTML += '<div class="day-sums" aria-label="날짜별 지출 합계">' +
        '<div class="ds-head"><b>📅 날짜별 지출</b><span>' + (scope === 'all' ? '전체' : esc(S.expBudgetLabel(scope))) + '</span></div>' +
        '<div class="ds-list">' + dsRows + '</div></div>';
    }
    /* v1.2.0 — 가계부 시트 연결 상태 (연결했을 때만 보여요) */
    const sheetOn = FT.Sheet && FT.Sheet.isConfigured && FT.Sheet.isConfigured() && !S.isDemo();
    if (sheetOn) {
      sumHTML += '<div class="sheet-line"><i></i>📊 가계부 시트 「' + esc(FT.Sheet.tabNameOf(t)) + '」와 자동으로 맞추는 중</div>';
    }

    const mine = t.expenses.filter((e) => e.cat === cat && (scope === 'all' || S.expBudgetOf(e) === scope));
    const catTotals = S.catTotals(t, cat, mine);
    const rows = mine.map((e) => {
      const idx = Math.max(0, t.expenseCats.indexOf(e.cat));
      const isKid = S.expBudgetOf(e) === 'kid';
      return '<li><button class="erow" type="button" data-act="edit-expense" data-id="' + e.id + '">' +
        '<span class="eico c' + ((idx % 4) + 1) + (isKid ? ' kid' : '') + '">' + expIconOf(e.cat, t) + '</span>' +
        '<span class="etxt"><b>' + esc(e.name) + '</b><small>' + S.dateWithWeek(e.date) + '<em class="gb ' + (isKid ? 'kid' : 'family') + '">' + (isKid ? '아이 용돈' : '가족 경비') + '</em>' + (e.memo ? ' · ' + esc(e.memo) : '') + '<em class="pay ' + (e.pay === 'card' ? 'card' : 'cash') + '">' + (e.pay === 'card' ? '카드' : '현금') + '</em></small>' +
        ((!domestic && e.rateMemo) ? '<em class="erate">' + esc(S.rateMemoText(e.rateMemo, e.cur)) + '</em>' : '') +
        '</span>' +
        '<span class="eamt">' + esc(S.money(e.cur, e.amount)) + '</span></button></li>';
    }).join('');
    const emptyMsg = scope === 'all' ? esc(cat) + ' 내역이 아직 없어요' : esc(S.expBudgetLabel(scope)) + '으로 쓴 ' + esc(cat) + ' 내역이 아직 없어요';
    const listHTML = mine.length ? '<ul class="elist">' + rows + '</ul>' : '<div class="empty-line">' + emptyMsg + '</div>';
    const scopeTag = scope === 'all' ? '' : ' <em class="stag ' + scope + '">' + esc(S.expBudgetLabel(scope)) + '</em>';

    return '<div class="cats" role="tablist" aria-label="경비 분류">' + cats + '<button class="cat add" type="button" data-act="manage-cats" data-kind="expense" aria-label="분류 편집">＋</button></div>' +
      '<div class="quickbar">' +
        '<button class="qbtn main" type="button" data-act="add-expense">＋ 경비 추가</button>' +
        '<button class="qbtn alt" type="button" data-act="receipt-capture">📷 영수증 인식</button>' +
      '</div>' +
      '<div class="exp-page">' +
        '<section class="summary" aria-label="경비 합계">' + sumHTML + '</section>' +
        '<div class="exp-main">' +
          '<div class="sec-head"><h2>' + esc(cat) + ' 내역' + scopeTag + '</h2><span>' + mine.length + '건 · <b>' + esc(mine.length ? S.totalsText(catTotals) : '0') + '</b></span></div>' +
          listHTML +
        '</div>' +
      '</div>';
  }

  /* ========================================================== ③ 짐목록 */
  function tabPacking(t) {
    const cat = ui().packCat;
    const cats = t.packingCats.map((c) => '<button class="cat' + (c === cat ? ' on' : '') + '" type="button" data-act="pick-packcat" data-cat="' + esc(c) + '">' + esc(c) + '</button>').join('');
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
    return '<div class="cats" role="tablist" aria-label="짐 분류">' + cats + '<button class="cat add" type="button" data-act="manage-cats" data-kind="packing" aria-label="분류 편집">＋</button></div>' +
      '<div class="quickbar">' +
        '<button class="qbtn main" type="button" data-act="add-pack">＋ 항목 추가</button>' +
        '<button class="qbtn alt" type="button" data-act="load-prev-pack">이전 여행</button>' +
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

  /* ========================================================== ④ 쇼핑리스트 */
  function tabShopping(t) {
    const store = ui().store;
    const domestic = t.kind === 'domestic';
    const chips = t.stores.map((s) => '<button class="store' + (s === store ? ' on' : '') + '" type="button" data-act="pick-store" data-cat="' + esc(s) + '">' + esc(s) + '</button>').join('');
    const mine = t.shopping.filter((s) => s.store === store);
    const bought = mine.filter((s) => s.bought).length;
    const cards = mine.map((s) => {
      const src = capSrc(s);
      const hasCap = !!src;
      return '<article class="pcard">' +
        '<div class="pmain">' +
          '<div class="shot-frame">' +
            '<button class="shot" type="button" data-act="' + (hasCap ? 'view-capture" data-id="' + s.id : 'edit-shop" data-id="' + s.id) + '" aria-label="캡쳐 보기">' +
              (hasCap ? '<img src="' + esc(src) + '" alt="보관한 캡쳐">' : '<span class="noimg">🛍️</span>') +
            '</button>' +
            '<span class="keep' + (hasCap ? '' : ' none') + '">' + (hasCap ? '📷 보관' : '캡쳐 없음') + '</span>' +
          '</div>' +
          '<div class="pinfo">' +
            (!domestic && s.nameOrig ? '<div class="jp" lang="ja">' + esc(s.nameOrig) + '</div>' : '') +
            '<button class="pname" type="button" data-act="edit-shop" data-id="' + s.id + '">' + esc(s.nameKo) + '</button>' +
            '<div class="pmeta">' +
              (s.price != null ? '<span class="price">' + esc(S.money(s.cur, s.price)) + '</span>' : '') +
              '<span class="ptag">' + esc(s.store) + '</span>' +
              (s.memo ? '<span class="pmemo">' + esc(s.memo) + '</span>' : '') +
            '</div>' +
          '</div>' +
          '<button class="buy' + (s.bought ? ' on' : '') + '" type="button" data-act="toggle-bought" data-id="' + s.id + '"><span class="box">✓</span>샀어요</button>' +
        '</div>' +
        '<div class="votes">' +
          '<button class="vote like' + (s.vote === 'like' ? ' on' : '') + '" type="button" data-act="vote-shop" data-id="' + s.id + '" data-v="like">👍 좋아요</button>' +
          '<button class="vote dis' + (s.vote === 'dislike' ? ' on' : '') + '" type="button" data-act="vote-shop" data-id="' + s.id + '" data-v="dislike">👎 싫어요</button>' +
        '</div>' +
        '</article>';
    }).join('');
    return '<div class="stores" role="tablist" aria-label="구매처">' + chips + '<button class="store add" type="button" data-act="manage-cats" data-kind="store" aria-label="구매처 편집">＋</button></div>' +
      '<div class="quickbar">' +
        '<button class="qbtn main" type="button" data-act="add-shop">＋ 상품 추가</button>' +
        '<button class="qbtn alt" type="button" data-act="shopping-capture">📷 캡쳐 올리기</button>' +
      '</div>' +
      '<div class="shop-page"><div class="shop-head"><h2>' + esc(store) + ' 살 것</h2>' +
        '<div class="shop-right"><a class="shop-map" href="' + esc(S.mapsSearchLink(store)) + '" target="_blank" rel="noopener">📍 근처 ' + esc(store) + '</a>' +
        '<span class="shop-cnt"><b>' + bought + '</b> / ' + mine.length + ' 샀어요</span></div></div>' +
      (mine.length ? '<section class="plist" aria-label="쇼핑 상품">' + cards + '</section>' : '<div class="empty-line">' + esc(store) + '에서 살 것이 아직 없어요. 캡쳐를 올리거나 ＋ 상품 추가로 넣어 보세요.</div>') + '</div>';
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
      ui().day = el.getAttribute('data-date');
      FT.App.render();
    },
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
    'diary-add-camera': function (el) { diaryAdd(el.getAttribute('data-day') || ui().day, true, false); },
    'diary-add-gallery': function (el) { diaryAdd(el.getAttribute('data-day') || ui().day, false, true); },
    'diary-open-photo': function (el) { openDiaryPhotoModal(el.getAttribute('data-day') || ui().day, el.getAttribute('data-photo')); },
    'diary-del-photo': function (el) { deleteDiaryPhotoWithConfirm(el.getAttribute('data-day') || ui().day, el.getAttribute('data-photo')); }
  });

  /* ------------------------------------------------ 일정 추가/수정 */
  function openItemForm(itemId) {
    const t = trip();
    const it = itemId ? t.itinerary.find((x) => x.id === itemId) : null;
    const editing = !!it;
    const base = it || { date: ui().day, time: '', place: '', memo: '', mapUrl: '' };
    const sh = FT.UI.openSheet({
      kicker: editing ? '✎ 일정 고치기' : '＋ ' + S.dateWithWeek(ui().day) + ' 일정',
      title: editing ? '일정 고치기' : '일정 추가',
      body: '' +
        '<div class="row2">' +
          '<label class="field"><span>날짜</span><select class="input" id="itDate">' + dateOptions(t, base.date) + '</select></label>' +
          '<label class="field"><span>시간 (선택)</span><input class="input" id="itTime" inputmode="numeric" placeholder="11:05 · 2시" value="' + esc(base.time || '') + '"></label>' +
        '</div>' +
        '<label class="field"><span>장소 이름 (필수)</span><input class="input" id="itPlace" maxlength="50" placeholder="예: 나리타공항 도착" value="' + esc(base.place || '') + '"></label>' +
        '<label class="field"><span>짧은 메모 (선택)</span><input class="input" id="itMemo" maxlength="80" placeholder="예: 제2터미널 · 스카이라이너" value="' + esc(base.memo || '') + '"></label>' +
        '<label class="field"><span>구글맵 링크 (선택)</span><input class="input" id="itMap" inputmode="url" placeholder="비워 두면 장소 이름으로 자동 검색해요" value="' + esc(base.mapUrl || '') + '"></label>' +
        (editing ? '<div class="btn-row" style="margin-top:8px">' +
          '<button class="btn ghost sm" type="button" id="itUp">↑ 위로</button>' +
          '<button class="btn ghost sm" type="button" id="itDown">↓ 아래로</button>' +
          '<button class="btn danger sm" type="button" id="itDel">삭제</button></div>' : '') +
        '<div class="sheet-foot">' +
          '<button class="btn primary" type="button" id="itSave">' + (editing ? '저장' : '이 일정 추가') + '</button>' +
          '<button class="btn ghost" type="button" id="itCancel">취소</button>' +
        '</div>'
    });
    const $ = (s) => sh.body.querySelector(s);
    $('#itCancel').addEventListener('click', () => sh.close());
    $('#itSave').addEventListener('click', () => {
      const place = $('#itPlace').value.trim();
      if (!place) { FT.UI.toast('장소 이름은 꼭 넣어 주세요'); return; }
      const rawTime = $('#itTime').value.trim();
      const time = normalizeTime(rawTime);
      if (time === null) { FT.UI.toast('시간은 11:05 · 2시 · 14:30 처럼 넣어 주세요'); return; }
      const data = {
        date: $('#itDate').value, time: time, place: place,
        memo: $('#itMemo').value.trim(), mapUrl: $('#itMap').value.trim()
      };
      if (editing) {
        S.updateItineraryItem(t, it.id, data);
        ui().day = data.date;
      } else {
        S.addItinerary(t, [data]);
        ui().day = data.date;
      }
      sh.close();
      FT.UI.toast(editing ? '일정을 고쳤어요' : '일정을 추가했어요');
    });
    if (editing) {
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
      const out = FT.Parser.parseSchedule(text, { days: t.days, defaultDate: ui().day });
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
    'pick-expscope': function (el) {
      const v = el.getAttribute('data-v');
      ui().expScope = (v === 'family' || v === 'kid') ? v : 'all';
      FT.App.render();
    },
    'pick-packcat': function (el) { ui().packCat = el.getAttribute('data-cat'); FT.App.render(); },
    'pick-store': function (el) { ui().store = el.getAttribute('data-cat'); FT.App.render(); },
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
        body: '<div class="m-photo" style="height:auto;max-height:58vh;background:#F4F8F3"><img src="' + esc(src) + '" alt="보관한 캡쳐" style="object-fit:contain;max-height:58vh"></div>' +
          '<p class="m-foot">앱 안에 보관된 캡쳐 이미지예요 · 사진첩에서 지워도 여기 남아 있어요</p>' +
          '<div class="sheet-foot"><button class="btn soft" type="button" id="capEdit">상품 정보 고치기</button></div>',
        onClose: () => {}
      }).body.querySelector('#capEdit').addEventListener('click', () => { FT.UI.closeAllSheets(); openShopForm(s.id); });
    },
    'toggle-bought': function (el) {
      const t = trip(); const s = t.shopping.find((x) => x.id === el.getAttribute('data-id'));
      if (!s) return;
      S.updateShopping(t, s.id, { bought: !s.bought });
    },
    'vote-shop': function (el) {
      const t = trip(); const s = t.shopping.find((x) => x.id === el.getAttribute('data-id'));
      if (!s) return;
      const v = el.getAttribute('data-v');
      S.updateShopping(t, s.id, { vote: s.vote === v ? null : v });
    },
    'receipt-capture': function () { receiptCapture(); },
    'shopping-capture': function () { shoppingCapture(); }
  });

  /* ------------------------------------------------ 경비 추가/수정 */
  function rateMemoPlaceholder(cur) {
    const code = cur || 'JPY';
    const sample = code === 'KRW' ? '100엔 = 935원' : S.rateMemoText('935', code);
    return code === 'KRW' ? '예: ' + sample : '예: 935 → ' + sample;
  }
  function openExpenseForm(expId) {
    const t = trip();
    const abroad = t.kind !== 'domestic';
    const ex = expId ? t.expenses.find((x) => x.id === expId) : null;
    const editing = !!ex;
    const base = ex || { cat: ui().expCat, date: ui().day, name: '', amount: '', cur: defaultCur(t), pay: 'cash', budget: ui().expScope === 'kid' ? 'kid' : 'family', memo: '', rateMemo: '' };
    const baseBudget = S.expBudgetOf(base);
    const catOpts = t.expenseCats.map((c) => '<option value="' + esc(c) + '"' + (c === base.cat ? ' selected' : '') + '>' + esc(c) + '</option>').join('');
    const sh = FT.UI.openSheet({
      kicker: editing ? '✎ 경비 고치기' : '💰 ' + esc(base.cat) + ' 경비 추가',
      title: editing ? '경비 고치기' : '경비 추가하기',
      body: '' +
        '<label class="field"><span>무엇에 썼나요?</span><input class="input" id="exName" maxlength="40" placeholder="예: 도쿄역 라멘 저녁" value="' + esc(base.name) + '"></label>' +
        '<div class="row2">' +
          '<label class="field"><span>금액</span><input class="input" id="exAmount" inputmode="decimal" placeholder="예: 3150" value="' + (base.amount === '' ? '' : esc(String(base.amount))) + '"></label>' +
          '<label class="field"><span>통화</span><select class="input" id="exCur">' + currencyOptions(base.cur) + '</select></label>' +
        '</div>' +
        '<div class="row2">' +
          '<div class="field"><span>결제 수단</span><div class="seg sm" id="exPay">' +
            '<button type="button" data-v="cash" class="' + (base.pay !== 'card' ? 'on' : '') + '">💵 현금</button>' +
            '<button type="button" data-v="card" class="' + (base.pay === 'card' ? 'on' : '') + '">💳 카드</button></div></div>' +
          '<div class="field"><span>지출 구분</span><div class="seg sm" id="exBudget">' +
            '<button type="button" data-v="family" class="' + (baseBudget !== 'kid' ? 'on' : '') + '">가족 경비</button>' +
            '<button type="button" data-v="kid" class="' + (baseBudget === 'kid' ? 'on' : '') + '">아이 용돈</button></div></div>' +
        '</div>' +
        '<div class="row2">' +
          '<label class="field"><span>분류</span><select class="input" id="exCat">' + catOpts + '</select></label>' +
          '<label class="field"><span>날짜</span><select class="input" id="exDate">' + dateOptions(t, base.date) + '</select></label>' +
        '</div>' +
        '<label class="field"><span>짧은 메모 (선택)</span><input class="input" id="exMemo" maxlength="40" placeholder="예: 마이하마" value="' + esc(base.memo) + '"></label>' +
        (abroad ? '<label class="field"><span>환율 메모 (선택)</span><input class="input" id="exRate" maxlength="30" placeholder="' + esc(rateMemoPlaceholder(base.cur)) + '" value="' + esc(base.rateMemo || '') + '"><small class="hint">직접 적는 메모예요 · 수수료 때문에 자동으로 환산하지 않아요</small></label>' : '') +
        (editing ? '<button class="btn danger sm" type="button" id="exDel" style="margin-top:9px">이 경비 지우기</button>' : '') +
        '<div class="sheet-foot">' +
          '<button class="btn primary" type="button" id="exSave">' + (editing ? '저장' : '이 경비 추가') + '</button>' +
          '<button class="btn ghost" type="button" id="exCancel">취소</button>' +
        '</div>'
    });
    const $ = (s) => sh.body.querySelector(s);
    let pay = base.pay === 'card' ? 'card' : 'cash';
    let budget = baseBudget;
    $('#exPay').addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      pay = b.getAttribute('data-v');
      sh.body.querySelectorAll('#exPay button').forEach((x) => x.classList.toggle('on', x === b));
    });
    $('#exBudget').addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      budget = b.getAttribute('data-v') === 'kid' ? 'kid' : 'family';
      sh.body.querySelectorAll('#exBudget button').forEach((x) => x.classList.toggle('on', x === b));
    });
    $('#exCancel').addEventListener('click', () => sh.close());
    $('#exSave').addEventListener('click', () => {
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
      sh.close();
      FT.UI.toast(editing ? '경비를 고쳤어요' : (data.budget === 'kid' ? '아이 용돈 지출을 추가했어요' : '경비를 추가했어요'));
    });
    if (editing) {
      $('#exDel').addEventListener('click', async () => {
        const ok = await FT.UI.confirm({ title: '경비를 지울까요?', message: '「' + ex.name + '」 ' + S.money(ex.cur, ex.amount), okLabel: '지우기', danger: true });
        if (!ok) return;
        S.deleteExpense(t, ex.id); sh.close(); FT.UI.toast('경비를 지웠어요');
      });
    }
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
        '<div class="sheet-foot">' +
          '<button class="btn primary" type="button" id="pkSave">' + (editing ? '저장' : '이 항목 추가') + '</button>' +
          '<button class="btn ghost" type="button" id="pkCancel">취소</button>' +
        '</div>'
    });
    const $ = (s) => sh.body.querySelector(s);
    $('#pkCancel').addEventListener('click', () => sh.close());
    $('#pkSave').addEventListener('click', () => {
      const text = $('#pkText').value.trim();
      const cat = $('#pkCat').value;
      const note = $('#pkNote').value.trim();
      if (!text) { FT.UI.toast('항목 이름을 넣어 주세요'); return; }
      if (editing) S.updatePacking(t, p.id, { text: text, cat: cat, note: note });
      else S.addPacking(t, { text: text, cat: cat, note: note, done: false });
      ui().packCat = cat;
      sh.close();
      FT.UI.toast(editing ? '짐 항목을 고쳤어요' : '짐 항목을 추가했어요');
    });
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
        '<div class="sheet-foot">' +
          '<button class="btn primary" type="button" id="shSave">' + (editing ? '저장' : '이 상품 추가') + '</button>' +
          '<button class="btn ghost" type="button" id="shCancel">취소</button>' +
        '</div>',
      onClose: opts && opts.onClose ? opts.onClose : null
    });
    const $ = (q) => sh.body.querySelector(q);
    $('#shCancel').addEventListener('click', () => sh.close());
    $('#shSave').addEventListener('click', () => {
      const nameKo = $('#shKo').value.trim();
      if (!nameKo) { FT.UI.toast('상품명을 넣어 주세요'); return; }
      const priceRaw = $('#shPrice').value.replace(/[,\s₩¥$€₫]/g, '');
      const price = priceRaw === '' ? null : Number(priceRaw);
      if (price !== null && (isNaN(price) || price < 0)) { FT.UI.toast('가격은 숫자로 넣어 주세요'); return; }
      const data = {
        store: $('#shStore').value, nameOrig: domestic ? '' : $('#shOrig').value.trim(), nameKo: nameKo,
        price: price, cur: $('#shCur').value, memo: $('#shMemo').value.trim()
      };
      if (editing) S.updateShopping(t, s0.id, data);
      else S.addShopping(t, Object.assign({ captureId: opts && opts.captureId ? opts.captureId : null, captureSrc: null }, data));
      ui().store = data.store;
      if (opts && opts.onClose) opts.onClose(true);
      sh.close();
      FT.UI.toast(editing ? '상품 정보를 고쳤어요' : '상품을 추가했어요');
    });
    if (editing) {
      $('#shDel').addEventListener('click', async () => {
        const ok = await FT.UI.confirm({ title: '상품을 지울까요?', message: '「' + s0.nameKo + '」' + (s0.captureId ? ' · 보관한 캡쳐도 함께 지워져요' : ''), okLabel: '지우기', danger: true });
        if (!ok) return;
        if (s0.captureId) { try { await FT.Photos.deleteCapture(s0.captureId); } catch (e) { /* ignore */ } }
        S.deleteShopping(t, s0.id); sh.close(); FT.UI.toast('상품을 지웠어요');
      });
    }
  }

  /* ------------------------------------------------ 쇼핑 캡쳐 (Gemini)
     사용자가 '📷 캡쳐 올리기' 버튼을 눌러 고른 이미지 1장만 그 순간에 Gemini로 분석 */
  async function shoppingCapture() {
    const t = trip();
    if (!FT.AI.hasKey()) {
      FT.UI.toast('먼저 설정(⚙️)에서 Gemini API 키를 넣어 주세요');
      openSettingsHint();
      return;
    }
    const files = await FT.UI.pickFiles({ accept: 'image/*', multiple: false });
    if (!files.length) return;
    const storeNow = ui().store;
    FT.UI.toast('캡쳐를 분석하는 중… (잠시만요)');
    try {
      const stored = await FT.Photos.makeThumb(files[0], 800, 0.72);   // 앱에 보관할 압축 캡쳐
      const forApi = await FT.Photos.fileToDataUrl(files[0], 1280, 0.85); // Gemini에 보낼 1장
      const r = await FT.AI.analyzeShoppingCapture({ dataUrl: forApi.dataUrl, tripKind: t.kind, store: storeNow });
      openShoppingPreview(t, r, stored, storeNow);
    } catch (e) {
      FT.UI.toast(e.message || '캡쳐를 분석하지 못했어요', { ms: 4400 });
    }
  }

  function openShoppingPreview(t, r, stored, storeNow) {
    const domestic = t.kind === 'domestic';
    let store = r.store && t.stores.includes(r.store) ? r.store : (r.store ? '__new' : storeNow);
    const storeOpts = t.stores.map((s) => '<option value="' + esc(s) + '"' + (s === store ? ' selected' : '') + '>' + esc(s) + '</option>').join('') +
      (r.store && !t.stores.includes(r.store) ? '<option value="__new"' + (store === '__new' ? ' selected' : '') + '>' + esc(r.store) + ' (새 구매처로 추가)</option>' : '');
    const sh = FT.UI.openSheet({
      kicker: '📷 캡쳐 분석 결과 (Gemini)',
      title: '이 상품이 맞나요?',
      body: '' +
        '<div style="display:flex;gap:10px;align-items:center">' +
          '<div class="shot" style="width:96px;height:96px;flex:none"><img src="' + esc(stored.dataUrl) + '" alt="올린 캡쳐"></div>' +
          '<div style="flex:1;min-width:0;font-size:11.5px;color:var(--muted);line-height:1.5">캡쳐는 앱 안에 <b>압축해서 보관</b>해요 (' + stored.kb + 'KB).<br>사진첩에서 지워도 여기 남아 있어요.<br>값이 다르면 아래에서 고쳐 주세요.</div>' +
        '</div>' +
        '<div class="row2">' +
          '<label class="field"><span>구매처</span><select class="input" id="cpStore">' + storeOpts + '</select></label>' +
          '<label class="field"><span>통화</span><select class="input" id="cpCur">' + currencyOptions(r.currency || defaultCur(t)) + '</select></label>' +
        '</div>' +
        (!domestic ? '<label class="field"><span>원문 상품명</span><input class="input" id="cpOrig" maxlength="60" value="' + esc(r.nameOrig || '') + '"></label>' : '') +
        '<label class="field"><span>' + (domestic ? '상품명' : '우리말 상품명') + '</span><input class="input" id="cpKo" maxlength="40" value="' + esc(r.nameKo || '') + '"></label>' +
        '<div class="row2">' +
          '<label class="field"><span>가격</span><input class="input" id="cpPrice" inputmode="decimal" placeholder="못 읽었으면 비워 두세요" value="' + (r.price == null ? '' : esc(String(r.price))) + '"></label>' +
          '<label class="field"><span>짧은 메모</span><input class="input" id="cpMemo" maxlength="40" value="' + esc(r.memo || '') + '"></label>' +
        '</div>' +
        '<div class="sheet-foot">' +
          '<button class="btn primary" type="button" id="cpSave">이 상품 저장하기</button>' +
          '<button class="btn ghost" type="button" id="cpCancel">취소 (보관 안 함)</button>' +
        '</div>'
    });
    const $ = (q) => sh.body.querySelector(q);
    $('#cpCancel').addEventListener('click', () => { sh.close(); FT.UI.toast('저장하지 않았어요'); });
    $('#cpSave').addEventListener('click', async () => {
      const nameKo = $('#cpKo').value.trim();
      if (!nameKo) { FT.UI.toast('우리말 상품명을 넣어 주세요'); return; }
      let storeVal = $('#cpStore').value;
      if (storeVal === '__new') {
        const newName = (r.store || '').trim() || '새 구매처';
        if (!t.stores.includes(newName)) S.addCategory(t, 'store', newName);
        storeVal = newName;
      }
      const priceRaw = $('#cpPrice').value.replace(/[,\s₩¥$€₫]/g, '');
      const price = priceRaw === '' ? null : Number(priceRaw);
      if (price !== null && (isNaN(price) || price < 0)) { FT.UI.toast('가격은 숫자로 넣어 주세요'); return; }
      const capId = S.uid('cap');
      try { await FT.Photos.putCapture(capId, stored.dataUrl, t.id); } catch (e) { /* ignore */ }
      S.addShopping(t, {
        store: storeVal, nameOrig: domestic ? '' : $('#cpOrig').value.trim(), nameKo: nameKo,
        price: price, cur: $('#cpCur').value, memo: $('#cpMemo').value.trim(), captureId: capId
      });
      ui().store = storeVal;
      sh.close();
      FT.UI.toast('상품을 저장했어요 · 캡쳐도 앱에 보관했어요', { ms: 3000 });
    });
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
      const img = await FT.Photos.fileToDataUrl(files[0], 1500, 0.88);
      const r = await FT.AI.recognizeReceipt({
        dataUrl: img.dataUrl,
        tripYear: String(t.start || '').slice(0, 4) || String(new Date().getFullYear()),
        categories: t.expenseCats.concat(['쇼핑', '기타'])
      });
      openReceiptPreview(t, r);
    } catch (e) {
      FT.UI.toast(e.message || '영수증을 읽지 못했어요', { ms: 4400 });
    }
  }

  function openReceiptPreview(t, r) {
    const abroad = t.kind !== 'domestic';
    const cats = t.expenseCats.concat(['쇼핑', '기타'].filter((c) => !t.expenseCats.includes(c)));
    const cat = cats.includes(r.category) ? r.category : (cats.includes(ui().expCat) ? ui().expCat : cats[0]);
    const dateVal = /^\d{4}-\d{2}-\d{2}$/.test(r.date || '') ? r.date : ui().day;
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
        cat: $('#rcCat').value, date: $('#rcDate').value || ui().day, memo: $('#rcMemo').value.trim()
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

  /* ========================================================== 공개 */
  FT.Adult = {
    tabRoute: tabRoute,
    tabExpense: tabExpense,
    tabPacking: tabPacking,
    tabShopping: tabShopping,
    addPhotos: handleAddPhotos,
    diaryPhotoStripHTML: diaryPhotoStripHTML,
    saveDiaryFromDom: saveDiaryFromDom,
    diaryAdd: diaryAdd,
    afterRender: function (t) {
      /* v1.2.0 — 어른 모드 여행일지 글 입력 (타이핑 중에는 다시 그리지 않고 조용히 저장) */
      const ta = document.getElementById('adultDiaryInput');
      if (!ta) return;
      const saved = document.getElementById('adultDiarySaved');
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
  };
})(window.FT = window.FT || {});
