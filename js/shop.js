/* ============================================================
   shop.js — v1.8.0 🛍️ 쇼핑 도구 (AI 제품 인식 · 숙소 근처 매장)
     · v1.7.0 의 하위 전환 4개(내 리스트 · 추천템 도감 · AI 제품 인식 · 근처 매장)와
       🗾 추천템 도감은 v1.8.0 에서 화면에서 걷어냈다 (사용자 지시 — 도감 메뉴·칩 없음).
     · 쇼핑 탭 상단의 작은 도구 칩 [📍 매장] 을 누르면 아래 시트가 열린다.
     · 📸 AI 시트는 쇼핑 탭 [＋ 위시리스트] → [📸 사진으로 자동 인식 & 담기]에서 사진을 고르면 열린다 (v1.8.0-r6 — 📸 AI 도구 칩 제거·일원화)
     · 📸 AI 제품/매대 사진 인식 — 설정에 넣은 Gemini API 키 그대로 사용 (FT.AI.analyzeProductPhoto)
         결과 → ＋ 쇼핑 리스트에 담기 / 💳 바로 구매 기록 (구매 확정 모달)
     · 📍 숙소 근처 매장 — 지금 여행의 숙소 주소(없으면 여행 지역) 기준으로 돈키호테 · 드럭스토어 · 칼디 · 편의점 3사 구글 지도 검색
     · 면세 기준·계산기는 넣지 않는다 (사용자 지시)
     · v1.8.0-r6: 위시리스트와 📸 AI 일원화 — 쇼핑 탭 상단 📸 AI 도구 칩 제거(📍 매장만 남김)
       · ＋ 위시리스트 하나로 등록 통일(✏️ 직접 입력하기 / 📸 사진으로 자동 인식 & 담기)
       · ＋ 위시리스트 → 사진으로 자동 인식 & 담기에서 사진 선택창을 클릭 동기 구간에 먼저 띄우고(모바일 user activation 유지),
         사진을 고르면 📸 AI 시트로 넘겨 자동 인식(runAi) · 📷 다른 사진도 고르면 바로 인식 · 담기 직후 위시리스트 즉시 갱신(FT.App.render)
   · v1.12.0: 🔎 이름으로 찾기 — ＋ 위시리스트 시트와 AI 시트에 상품 이름 입력줄 추가(FT.AI.searchProductByName)
       · 결과 카드(원어 제품명 · 엔화+한화 · 출처 · 구매처 · 설명)는 기존 AI 사진 인식 결과 카드 재사용 → ＋ 담기 / 💳 바로 구매 기록
       · 공개로 바로 열리는 https 상품 사진 주소만 표시(img 오류 시 깨진 아이콘 없이 한 줄 안내) · 담을 때는 captureSrc 로 저장
     🛍️ 쇼핑 사진 드라이브 동기화는 js/sync.js·js/photos.js 가 하고, 이 파일은 그대로 captureId/captureSrc 를 쓴다
   ============================================================ */
(function (FT) {
  'use strict';
  const S = FT.Store;
  const esc = S.esc;
  const A = FT.Actions = FT.Actions || {};
  function ui() { return FT.App.ui; }
  function trip() { return S.currentTrip(); }

  /* AI 인식 cat(영문 키) → 구매처 이름 */
  const AI_CAT_STORE = {
    kaldi: '칼디', donki: '돈키호테', drug: '드럭스토어', seven: '세븐일레븐', lawson: '로손', famima: '패밀리마트',
    muji: '무인양품', daiso: '다이소', standard: '스탠다드 프로덕츠', uniqlo: '유니클로', loft: '로프트', etc: '기타'
  };

  /* ---------- 💱 엔화 → 원화 (rates.js 환율 · 내장 기준 8.5원 폴백) ---------- */
  function wonOf(jpy) {
    const per = (FT.Rates && FT.Rates.rateFor) ? FT.Rates.rateFor('JPY') : 0;
    const n = Number(jpy);
    if (!(per > 0) || !(n > 0)) return 0;
    const won = n * per;
    return n >= 10000 ? Math.round(won / 100) * 100 : Math.round(won / 10) * 10;
  }
  function wonText(jpy) { const w = wonOf(jpy); return w > 0 ? ('약 ' + S.fmtNum(w) + '원') : ''; }
  /* v1.8.0-r6 — 외화 금액 → 실시간 한화(보조 표기). JPY 는 wonOf 와 같은 10원 단위, 그 외 통화는 1원 단위 반올림. KRW·환율 없음은 0 */
  function krwOf(cur, amt) {
    const code = String(cur || '').toUpperCase();
    const n = Number(amt);
    if (!code || code === 'KRW' || !(n > 0) || !FT.Rates || !FT.Rates.rateFor) return 0;
    if (code === 'JPY') return wonOf(n);
    const per = FT.Rates.rateFor(code);
    if (!(per > 0)) return 0;
    return Math.round(n * per);
  }

  function jpTrip(t) {
    if (!t) return false;
    if (t.kind === 'domestic') return false;
    const cur = (FT.Rates && FT.Rates.currencyForTrip) ? FT.Rates.currencyForTrip(t) : '';
    return cur === 'JPY';
  }

  /* ========================================================== 📸 AI 제품 인식 · 🔎 이름으로 찾기 */
  const ai = { photo: null, kb: 0, forApi: null, fileName: '', result: null, busy: false, err: '', addedId: null,
    mode: 'photo', query: '', nameBusy: false, nameErr: '', searchSeq: 0, sheet: null };

  function storeLabelForCat(cat) { return AI_CAT_STORE[cat] || '기타'; }
  /* v1.7.0-r2 — AI 추천 매장(store)을 현재 매장 칩과 정규화 매칭 */
  function storeForAi(t, r) {
    const base = (r && r.store) ? r.store : storeLabelForCat(r && r.cat);
    const m = S.matchStore ? S.matchStore(t, base) : null;
    return m ? m.name : base;
  }
  /* v1.12.0 — 외부 상품 사진 주소(https)가 실제로 열리는지 가볍게 확인 (담을 때 captureSrc 로 저장할지 정한다) */
  function probeImageUrl(url) {
    return new Promise((resolve) => {
      if (typeof Image === 'undefined') { resolve(false); return; }
      let done = false;
      const img = new Image();
      const timer = setTimeout(() => finish(false), 4500);
      function finish(ok) { if (done) return; done = true; clearTimeout(timer); resolve(ok); }
      img.onload = () => finish((img.naturalWidth || 0) > 0 && (img.naturalHeight || 0) > 0);
      img.onerror = () => finish(false);
      try { img.referrerPolicy = 'no-referrer'; } catch (e) { /* ignore */ }
      img.src = url;
    });
  }
  /* 결과 카드 속 상품 사진 — 공개로 바로 열리는 https 주소만. 못 열면 깨진 아이콘 없이 한 줄 안내 */
  function airImageHTML(r) {
    const url = String((r && r.imageUrl) || '').trim();
    if (!/^https:\/\//i.test(url)) {
      return '<div class="air-img-none"><span aria-hidden="true">🖼</span>사진은 찾지 못했어요 — 원하면 사진을 직접 추가해 주세요</div>';
    }
    return '<div class="air-img"><img data-imgerr="air" src="' + esc(url) + '" alt="' + esc(r.nameKo || r.nameJa || '상품') + ' 사진" referrerpolicy="no-referrer">' +
      '<span class="air-img-fb">사진을 바로 불러오지 못했어요 — 원하면 사진을 직접 추가해 주세요</span></div>';
  }

  function aiResultHTML(t, r) {
    const list = (t && t.shopping) || [];
    const added = list.some(function (s) { return (ai.addedId && s.id === ai.addedId) || s.nameKo === r.nameKo; });
    const aiStore = storeForAi(t, r);
    const isName = r.resultKind === 'name';
    const rec = r.recommend === 'no' ? { cls: 'no', ico: '👎', txt: '비추천' }
      : (r.recommend === 'maybe' ? { cls: 'maybe', ico: '🤔', txt: '취향에 따라' } : { cls: 'yes', ico: '👍', txt: '추천' });
    const won = r.priceJpy != null ? wonText(r.priceJpy) : '';
    /* v1.10.0-r2 — 가격 출처를 투명하게: 웹 검색 / AI 참고 예상가 · 실패 시 원인 한 줄 */
    const priceSrc = r.priceSource === 'search' ? ' <span class="air-src">· 웹 검색 참고가</span>'
      : (r.priceSource === 'estimate' ? ' <span class="air-src">· AI 참고 예상가</span>' : '');
    const priceTxt = r.priceJpy != null
      ? ('¥' + S.fmtNum(r.priceJpy) + (won ? ' <em>' + esc(won) + '</em>' : '') + priceSrc)
      : ('<span class="air-none">가격을 못 찾았어요</span>' + (r.priceNote ? ' <span class="air-note">(' + esc(r.priceNote) + ')</span>' : ''));
    return '<article class="ai-res">' +
      '<div class="air-top"><span class="air-badge">' + (isName ? '🔎 이름으로 찾은 결과' : '✨ 사진 인식 결과') + '</span><span class="air-rec ' + rec.cls + '">' + rec.ico + ' ' + rec.txt + '</span></div>' +
      (isName ? airImageHTML(r) : '') +
      '<div class="cja" lang="ja">' + esc(r.nameJa || '') + '</div>' +
      '<h3 class="air-name">' + esc(r.nameKo || r.nameJa || '') + '</h3>' +
      (r.desc ? '<p class="air-desc">' + esc(r.desc) + '</p>' : '') +
      '<dl class="air-dl">' +
        (r.purpose ? '<div><dt>용도</dt><dd>' + esc(r.purpose) + '</dd></div>' : '') +
        (r.recommendWhy ? '<div><dt>추천 이유</dt><dd>' + esc(r.recommendWhy) + '</dd></div>' : '') +
        '<div><dt>예상 가격</dt><dd>' + priceTxt + '</dd></div>' +
        '<div><dt>파는 곳</dt><dd>' + esc(aiStore) + '</dd></div>' +
        (r.tip ? '<div><dt>구매 팁</dt><dd>' + esc(r.tip) + '</dd></div>' : '') +
      '</dl>' +
      '<div class="air-btns">' +
        (added
          ? '<button class="btn soft" type="button" data-act="shop-sub" data-sub="list">✓ 담김 · 리스트 보기</button>'
          : '<button class="btn primary" type="button" data-act="shop-ai-add">＋ 쇼핑 리스트에 담기</button>') +
        '<button class="btn soft" type="button" data-act="shop-ai-buy">💳 바로 구매 기록</button>' +
      '</div>' +
      '<p class="ai-priv">AI 추정값이에요 — 가격·이름은 매장에서 한 번 더 확인해 주세요.</p>' +
    '</article>';
  }
  function aiNameBarHTML() {
    return '<div class="ai-namebar">' +
      '<div class="ain-label"><span aria-hidden="true">🔎</span><b>이름으로 찾기</b></div>' +
      '<div class="ain-row">' +
        '<input class="input" id="shopAiNameInput" type="search" maxlength="40" autocomplete="off" enterkeyhint="search" placeholder="예: 샤론파스 · 녹차 키트캣 · 호로요이" value="' + esc(ai.query || '') + '" aria-label="찾을 상품 이름">' +
        '<button class="btn primary ain-go' + (ai.nameBusy ? ' busy' : '') + '" type="button" data-act="shop-name-go"' + (ai.nameBusy ? ' disabled' : '') + '>' + (ai.nameBusy ? '찾는 중…' : '찾기') + '</button>' +
      '</div>' +
    '</div>';
  }
  function aiInnerHTML(t) {
    let h = aiNameBarHTML();
    if (ai.nameBusy) h += '<div class="ai-busy"><span class="ai-spin" aria-hidden="true"></span>Gemini가 상품 정보를 찾는 중… (잠깐만요)</div>';
    if (ai.nameErr) h += '<div class="note-box err ai-err">' + esc(ai.nameErr) + '</div>';
    if (ai.mode === 'name' && !ai.photo) {
      /* 이름으로 찾는 중에는 사진 칸을 접고 작은 버튼만 둔다 */
      h += '<button class="btn soft ai-pick ai-pick-compact" type="button" data-act="shop-ai-pick">📷 사진으로 인식하기</button>';
    } else if (!ai.photo) {
      h += '<div class="ai-drop"><span class="ai-drop-ico" aria-hidden="true">🖼</span><b>사진을 고르면 바로 읽어요</b><span>제품 패키지 · 매장 진열대 · 가격표 · 캡처 모두 OK</span></div>' +
        '<button class="btn primary ai-pick" type="button" data-act="shop-ai-pick">📷 사진 고르기</button>';
    } else {
      h += '<div class="ai-prev"><img src="' + esc(ai.photo) + '" alt="고른 사진"><div class="ai-prev-meta"><b>' + esc(ai.fileName || '고른 사진') + '</b><span>' + (ai.kb ? ai.kb + 'KB · 담으면 리스트에 사진도 함께 저장돼요' : '') + '</span>' +
        '<button class="ai-repick" type="button" data-act="shop-ai-pick">📷 다른 사진</button></div></div>' +
        '<button class="btn primary ai-run' + (ai.busy ? ' busy' : '') + '" type="button" data-act="shop-ai-run"' + (ai.busy ? ' disabled' : '') + '>' + (ai.busy ? '사진 읽는 중…' : '✨ AI로 제품 인식') + '</button>';
    }
    if (ai.err) h += '<div class="note-box err ai-err">' + esc(ai.err) + '</div>';
    if (ai.result) h += aiResultHTML(t, ai.result);
    return h;
  }
  function aiHTML(t, opts) {
    const key = FT.AI && FT.AI.hasKey && FT.AI.hasKey();
    const inSheet = !!(opts && opts.inSheet);
    let h = '<section class="shop-ai' + (inSheet ? ' in-sheet' : '') + '" aria-label="AI 제품 인식 · 이름으로 찾기">';
    if (!inSheet) {
      h += '<div class="ai-head"><span class="ai-ico" aria-hidden="true">📸</span><div><b>AI 제품 · 매대 사진 인식</b><small>진열대 · 가격표 · 제품 패키지 사진을 고르면 Gemini가 읽어요</small></div></div>';
    }
    if (!key) {
      h += '<div class="note-box err ai-nokey">먼저 ⚙️ 설정에서 <b>Gemini API 키</b>를 넣어 주세요.<br>설정에 넣어 둔 기존 Gemini API 키를 그대로 써요.</div>' +
        '<button class="btn primary ai-settings" type="button" data-act="open-settings">⚙️ 설정 열기</button>' +
        '<p class="ai-priv">사진은 버튼을 누른 그 순간에만 이 기기의 키로 Gemini에 보내고, 리스트에 담으면 사진도 함께 저장돼요.</p>';
      return h + '</section>';
    }
    h += '<div id="shopAiBox">' + aiInnerHTML(t) + '</div>' +
      '<p class="ai-priv">사진은 버튼을 누른 그 순간에만 이 기기의 키로 Gemini에 보내고, 리스트에 담으면 사진도 함께 저장돼요. 이름으로 찾기는 입력한 상품 이름 글자만 보내요. 결과에서 바로 쇼핑 리스트에 담거나 구매 기록으로 이어가요.</p>' +
      '</section>';
    return h;
  }
  function updateSheetTitle() {
    const s = ai.sheet;
    if (!s) return;
    try {
      const isName = ai.mode === 'name';
      if (s.kickerEl) s.kickerEl.textContent = isName ? '🔎 쇼핑 도구' : '📸 쇼핑 도구';
      if (s.titleEl) s.titleEl.textContent = isName ? '이름으로 상품 찾기' : 'AI 제품 · 매대 사진 인식';
    } catch (e) { /* ignore */ }
  }
  function paintAi() {
    const box = document.getElementById('shopAiBox');
    if (!box) return;
    const t = trip();
    if (!t) return;
    box.innerHTML = aiInnerHTML(t);
    updateSheetTitle();
  }

  /* v1.8.0-r6 — 사진 선택창을 클릭 핸들러의 동기 구간에서 가장 먼저 띄운다 (시트 닫기/열기로 DOM 을 바꾸기 전에 FT.UI.pickFiles 호출 → 모바일 user activation 유지)
     opts.openSheetOnPick: 파일을 고르면 지금 시트를 닫고 📸 AI 시트를 연다 (＋ 위시리스트 → 사진으로 자동 인식 & 담기)
     opts.autoRun: 사진을 고르면 곧바로 AI 인식(runAi)까지 자동 실행 ("사진을 고르면 바로 읽어요") */
  async function pickAiPhoto(opts) {
    opts = opts || {};
    const hasKey = !!(FT.AI && FT.AI.hasKey && FT.AI.hasKey());
    /* Gemini API 키가 없으면 파일 선택창 대신 📸 AI 시트(⚙️ 설정 열기 안내)를 바로 연다 */
    if (!hasKey) {
      ai.mode = 'photo';
      if (opts.openSheetOnPick) { FT.UI.closeAllSheets(); openToolSheet('ai'); }
      return;
    }
    const files = await FT.UI.pickFiles({ accept: 'image/*', multiple: false });
    if (!files.length) return;
    ai.mode = 'photo'; ai.searchSeq++; ai.nameBusy = false; ai.nameErr = '';
    let readFailed = false;
    try {
      const stored = await FT.Photos.makeThumb(files[0], 800, 0.72);
      const forApi = await FT.Photos.fileToAiParts(files[0]);
      ai.photo = stored.dataUrl; ai.kb = stored.kb; ai.forApi = forApi; ai.fileName = files[0].name || '고른 사진';
      ai.result = null; ai.err = ''; ai.addedId = null; ai.busy = false;
    } catch (e) {
      readFailed = true;
      ai.err = (e && e.message) || '사진을 읽지 못했어요. 다른 사진으로 다시 해 보세요.';
      ai.result = null; ai.addedId = null; ai.busy = false;
    }
    if (opts.openSheetOnPick) {
      FT.UI.closeAllSheets();
      openToolSheet('ai');
    } else {
      paintAi();
    }
    if (opts.autoRun && !readFailed && ai.photo && !ai.busy) runAi();
  }

  async function runAi() {
    const t = trip();
    if (!t || !ai.photo || ai.busy) return;
    if (!FT.AI.hasKey()) { paintAi(); return; }
    ai.mode = 'photo'; ai.searchSeq++;
    ai.busy = true; ai.err = ''; ai.result = null; ai.addedId = null; paintAi();
    try {
      const r = await FT.AI.analyzeProductPhoto({ dataUrls: (ai.forApi && ai.forApi.dataUrls) || [ai.photo] });
      ai.busy = false; ai.result = r; ai.addedId = null;
      paintAi();
      FT.UI.toast('사진에서 제품 정보를 읽었어요');
    } catch (e) {
      ai.busy = false;
      ai.err = (e && e.message) || '사진을 읽지 못했어요. 잠시 뒤 다시 해 보세요.';
      paintAi();
    }
  }

  /* v1.12.0 — 🔎 이름으로 찾기: 상품 이름 글자만 Gemini에 보내 결과 카드까지
     opts.keepSheet: AI 시트 안에서 다시 검색할 때 (시트를 닫았다 열지 않고 그 자리에서 갱신) */
  function searchByName(query, opts) {
    opts = opts || {};
    const t = trip();
    if (!t) return;
    const q = String(query || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    if (!q) { FT.UI.toast('찾을 상품 이름을 넣어 주세요'); return; }
    const hasKey = !!(FT.AI && FT.AI.hasKey && FT.AI.hasKey());
    ai.mode = 'name'; ai.query = q; ai.nameBusy = hasKey; ai.nameErr = ''; ai.result = null; ai.addedId = null;
    ai.photo = null; ai.forApi = null; ai.fileName = ''; ai.err = ''; ai.kb = 0; ai.busy = false;
    const seq = ++ai.searchSeq;
    if (!opts.keepSheet) { FT.UI.closeAllSheets(); openToolSheet('ai'); }
    else { paintAi(); updateSheetTitle(); }
    if (!hasKey) return;
    (async () => {
      try {
        const r = await FT.AI.searchProductByName(q);
        if (seq !== ai.searchSeq) return;
        r.resultKind = 'name';
        ai.nameBusy = false; ai.result = r; ai.nameErr = '';
        paintAi();
        FT.UI.toast('「' + (r.nameKo || r.nameJa || q) + '」 정보를 찾았어요');
      } catch (e) {
        if (seq !== ai.searchSeq) return;
        ai.nameBusy = false;
        ai.nameErr = (e && e.message) || '상품 정보를 찾지 못했어요. 잠시 뒤 다시 해 보세요.';
        paintAi();
      }
    })();
  }

  async function addAiItem(thenBuy) {
    const t = trip();
    const r = ai.result;
    if (!t || !r) return;
    const isName = r.resultKind === 'name';
    let item = null;
    let chipAdded = '';
    let photoSaved = false;
    if (ai.addedId) item = (t.shopping || []).filter(function (s) { return s.id === ai.addedId; })[0] || null;
    if (!item) item = (t.shopping || []).filter(function (s) { return s.nameKo === r.nameKo; })[0] || null;
    /* v1.8.0-r5 — 올린 사진을 캡처 저장소(IndexedDB)에 보관하고 쇼핑 항목에 captureId 로 함께 저장 */
    async function saveAiPhoto(target) {
      if (!ai.photo) return null;
      if (target && target.captureId && FT.Photos.peekCapture(target.captureId)) return target.captureId;
      if (target && target.captureId) {
        try { if (await FT.Photos.getCapture(target.captureId)) return target.captureId; } catch (e) { /* 아래에서 새로 저장 */ }
      }
      const capId = S.uid('cap');
      try {
        await FT.Photos.putCapture(capId, ai.photo, t.id);
        if (target) S.updateShopping(t, target.id, { captureId: capId, captureSrc: null });
        return capId;
      } catch (e) { return null; }
    }
    /* v1.12.0 — 이름으로 찾은 결과의 상품 사진 주소는 실제로 열릴 때만 captureSrc 로 저장 */
    async function nameImageUrl() {
      if (!isName) return '';
      const url = String(r.imageUrl || '').trim();
      if (!/^https:\/\//i.test(url)) return '';
      if (r._imgOk === true) return url;
      if (r._imgOk === false) return '';
      const ok = await probeImageUrl(url);
      r._imgOk = ok;
      return ok ? url : '';
    }
    if (!item) {
      const store = storeForAi(t, r);
      if (!t.stores.includes(store)) { S.addCategory(t, 'store', store); chipAdded = store; }
      let capId = null;
      let imgSrc = null;
      if (isName) {
        imgSrc = (await nameImageUrl()) || null;
      } else {
        capId = await saveAiPhoto(null);
        photoSaved = !!capId;
      }
      const u = ui();
      u.shopAll = true; u.shopView = 'wish'; u.shopSub = 'list';
      item = S.addShopping(t, {
        store: store, nameOrig: r.nameJa || '', nameKo: r.nameKo || r.nameJa || '',
        price: r.priceJpy, cur: 'JPY', memo: String(r.purpose || '').slice(0, 40),
        captureId: capId, captureSrc: imgSrc
      });
      if (item) S.updateShopping(t, item.id, { aiCat: r.cat || '' });
    } else if (isName) {
      const imgSrc = await nameImageUrl();
      const had = !!(item.captureId || item.captureSrc);
      if (!had && imgSrc) S.updateShopping(t, item.id, { captureSrc: imgSrc });
    } else {
      const had = !!(item.captureId || item.captureSrc);
      const capId = await saveAiPhoto(item);
      photoSaved = !had && !!capId;
    }
    if (!item) { FT.UI.toast('쇼핑 리스트에 담지 못했어요'); return; }
    ai.addedId = item.id;
    /* v1.8.0-r6 — 담기 · 사진 갱신 직후 뒤쪽 위시리스트(개수 · 새 카드 · 사진 썸네일)를 바로 다시 그린다 (시트를 닫지 않아도 반영) */
    if (FT.App && FT.App.render) FT.App.render();
    paintAi();
    let photoNote = photoSaved ? ' · 사진도 함께 저장했어요' : '';
    if (isName && item && item.captureSrc) photoNote = ' · 상품 사진도 함께 담았어요';
    if (thenBuy) {
      const u = ui();
      u.shopAll = true; u.shopView = 'wish'; u.shopSub = 'list';
      /* 📸 AI 시트를 닫고 구매 확정 모달을 바로 연다 (저장한 captureId 는 구매완료 후에도 그대로 남는다) */
      FT.UI.closeAllSheets();
      if (FT.Vault && FT.Vault.openShopBuy) FT.Vault.openShopBuy(t, item.id);
      else FT.UI.toast('「' + item.nameKo + '」을(를) 쇼핑 리스트에 담았어요' + photoNote, { ms: 2600 });
    } else if (chipAdded) {
      FT.UI.toast('「' + chipAdded + '」 매장 칩을 추가하고 담았어요!' + photoNote, { ms: 3200 });
    } else {
      FT.UI.toast('「' + item.nameKo + '」을(를) 쇼핑 리스트에 담았어요' + photoNote, { ms: 2600 });
    }
  }

  /* ========================================================== 📍 숙소 근처 매장 */
  const NEAR_STORES = [
    { key: 'donki', ico: '🐧', name: '돈키호테', ja: 'ドン・キホーテ', sub: '과자 · 의약품 · 잡화' },
    { key: 'drug', ico: '💊', name: '드럭스토어', ja: 'マツモトキヨシ', sub: '마츠모토키요시 등' },
    { key: 'kaldi', ico: '☕', name: '칼디', ja: 'カルディコーヒーファーム', sub: '빵 스프레드 · 과자' },
    { key: 'seven', ico: '7️⃣', name: '세븐일레븐', ja: 'セブン-イレブン', sub: '편의점' },
    { key: 'lawson', ico: '🏪', name: '로손', ja: 'ローソン', sub: '편의점' },
    { key: 'famima', ico: '🍙', name: '패밀리마트', ja: 'ファミリーマート', sub: '편의점' }
  ];
  function nearStay(t) {
    const u = ui();
    const here = (u.day && u.day !== S.UNDECIDED) ? S.staysForDay(t, u.day) : [];
    return here[0] || S.staysAll(t)[0] || null;
  }
  function nearLoc(t, stay) {
    /* v1.12.0-r1 — 일본어 주소(addressJa) → 위치(place) → 숙소 이름 순으로 가까운 매장 검색어를 정한다 */
    if (stay) return String(stay.addressJa || stay.place || stay.name || '').trim();
    return String(t.title || '').trim();
  }
  function nearUrl(ja, loc) {
    return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(ja + ' near ' + loc);
  }
  function nearHTML(t) {
    const stay = nearStay(t);
    const loc = nearLoc(t, stay);
    let dates = '';
    if (stay) {
      const nights = Math.max(0, S.daysBetween(stay.checkIn, stay.checkOut));
      dates = S.shortDate(stay.checkIn) + '–' + S.shortDate(stay.checkOut) + ' · ' + (nights === 0 ? '당일' : nights + '박');
    }
    return '<section class="shop-near" aria-label="숙소 근처 매장">' +
      '<div class="near-base' + (stay ? '' : ' none') + '">' +
        '<span class="nb-ico" aria-hidden="true">' + (stay ? '🏨' : '📍') + '</span>' +
        '<div class="nb-txt">' +
          '<span class="nb-kick">' + (stay ? '지금 묵는 숙소 기준' : '여행 지역 기준') + '</span>' +
          '<b>' + esc(stay ? stay.name : t.title) + '</b>' +
          '<small>' + esc(stay ? ([(stay.addressJa || stay.place), dates].filter(Boolean).join(' · ') || '숙소 주소가 비어 있어요') : '숙소를 등록하면 숙소 주소 주변으로 더 정확하게 찾아요') + '</small>' +
        '</div>' +
        (stay ? '<a class="nb-map" href="' + esc(S.stayMapLink(stay)) + '" target="_blank" rel="noopener noreferrer">지도</a>' : '') +
      '</div>' +
      '<button class="near-manage" type="button" data-act="manage-stays">' + (stay ? '🏨 기간별 숙소 관리' : '🏨 숙소 추가하기') + '</button>' +
      (jpTrip(t) ? '' : '<div class="cat-jpnote near-jpnote"><b>📍 숙소 근처 매장</b> — 지금 여행은 일본 여행이 아니지만, 일본 여행에서 쓰는 매장 검색을 함께 열어 둘게요.</div>') +
      '<p class="near-hint">버튼을 누르면 구글 지도에서 <b>' + esc(loc) + '</b> 주변의 그 매장을 바로 찾아요.</p>' +
      '<div class="near-grid">' + NEAR_STORES.map(function (st) {
        return '<a class="nstore" href="' + esc(nearUrl(st.ja, loc)) + '" target="_blank" rel="noopener noreferrer" data-near="' + st.key + '">' +
          '<span class="ns-ico" aria-hidden="true">' + st.ico + '</span>' +
          '<span class="ns-txt"><b>' + esc(st.name) + '</b><small>' + esc(st.sub) + '</small></span>' +
          '<span class="ns-go" aria-hidden="true">›</span></a>';
      }).join('') + '</div>' +
      '<p class="near-foot">🔎 일본어 공식 매장명(<b>' + esc(NEAR_STORES[0].ja) + '</b> 등) + 숙소 주소로 구글 지도를 검색해요</p>' +
    '</section>';
  }

  /* ========================================================== 도구 시트 (📸 AI · 📍 매장) */
  /* 시트 안의 data-act 버튼을 FT.Actions 로 이어 준다 (셸 위임은 #shell 안에서만 동작) */
  function bindSheetActions(sh) {
    sh.body.addEventListener('click', function (e) {
      const el = e.target.closest('[data-act]');
      if (!el) return;
      const link = e.target.closest('a[href]');
      if (link && link !== el) return;
      const act = el.getAttribute('data-act');
      if (act === 'shop-sub') {
        const sub = el.getAttribute('data-sub') || 'list';
        FT.UI.closeAllSheets();
        ui().shopSub = 'list'; ui().shopView = 'wish'; ui().shopAll = true;
        if (ui().tab !== 'shopping') ui().tab = 'shopping';
        FT.App.render();
        if (sub === 'ai') openToolSheet('ai');
        else if (sub === 'near') openToolSheet('near');
        return;
      }
      const fn = FT.Actions[act];
      if (!fn) return;
      e.preventDefault();
      try { fn(el, e); } catch (err) { console.error(err); FT.UI.toast('잠시 문제가 생겼어요: ' + (err.message || err)); }
    });
  }
  function openToolSheet(tool) {
    const t = trip();
    if (!t) return null;
    const isAi = tool === 'ai';
    const nameMode = isAi && ai.mode === 'name';
    const sh = FT.UI.openSheet({
      kicker: isAi ? (nameMode ? '🔎 쇼핑 도구' : '📸 쇼핑 도구') : '📍 쇼핑 도구',
      title: isAi ? (nameMode ? '이름으로 상품 찾기' : 'AI 제품 · 매대 사진 인식') : '숙소 근처 매장',
      wide: !isAi,
      body: '<div class="v18-tool-sheet">' + (isAi ? aiHTML(t, { inSheet: true }) : nearHTML(t)) + '</div>',
      onClose: isAi ? () => { if (ai.sheet && ai.sheet.handle === sh) ai.sheet = null; } : null
    });
    if (isAi) {
      ai.sheet = { handle: sh, titleEl: sh.sheet.querySelector('.sheet-head h2'), kickerEl: sh.sheet.querySelector('.sheet-kicker') };
      sh.body.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.target && e.target.id === 'shopAiNameInput') {
          e.preventDefault();
          const q = String(e.target.value || '').trim();
          if (q) searchByName(q, { keepSheet: true });
          else FT.UI.toast('찾을 상품 이름을 넣어 주세요');
        }
      });
      sh.body.addEventListener('input', (e) => {
        if (e.target && e.target.id === 'shopAiNameInput') ai.query = String(e.target.value || '');
      });
    }
    bindSheetActions(sh);
    return sh;
  }

  /* ========================================================== 동작 */
  Object.assign(A, {
    'shop-tool': function (el) {
      openToolSheet(el.getAttribute('data-tool') === 'near' ? 'near' : 'ai');
    },
    'shop-sub': function (el) {
      const v = el.getAttribute('data-sub') || 'list';
      if (v === 'ai' || v === 'near') { openToolSheet(v); return; }
      FT.UI.closeAllSheets();
      ui().shopSub = 'list'; ui().shopView = 'wish'; ui().shopAll = true;
      if (ui().tab !== 'shopping') ui().tab = 'shopping';
      FT.App.render();
      window.scrollTo(0, 0);
    },
    /* v1.8.0-r6 — 📷 사진 고르기/다른 사진: 사진을 고르면 바로 AI 인식 시작 */
    'shop-ai-pick': function () { pickAiPhoto({ autoRun: true }); },
    'shop-ai-run': function () { runAi(); },
    'shop-ai-add': function () { addAiItem(false); },
    'shop-ai-buy': function () { addAiItem(true); },
    /* v1.12.0 — 🔎 이름으로 찾기 (AI 시트 안의 찾기 버튼) */
    'shop-name-go': function () {
      const inp = document.getElementById('shopAiNameInput');
      const q = inp ? String(inp.value || '').trim() : String(ai.query || '').trim();
      if (!q) { if (inp) inp.focus(); FT.UI.toast('찾을 상품 이름을 넣어 주세요'); return; }
      searchByName(q, { keepSheet: true });
    }
  });

  function afterRender() {
    /* 고른 매장 칩이 가로 스크롤 밖에 있으면 보이게 살짝 스크롤 */
    const box = document.querySelector('.v18-store-chips');
    const on = box && box.querySelector('.v18-schip.on');
    if (box && on) {
      const br = box.getBoundingClientRect();
      const cr = on.getBoundingClientRect();
      if (cr.left < br.left + 2 || cr.right > br.right - 2) {
        box.scrollLeft += (cr.left - br.left) - 8;
      }
    }
  }

  FT.Shop = {
    aiHTML: aiHTML,
    nearHTML: nearHTML,
    openToolSheet: openToolSheet,
    pickAiPhoto: pickAiPhoto,
    searchByName: searchByName,
    afterRender: afterRender,
    wonOf: wonOf,
    krwOf: krwOf,
    _ai: ai
  };
})(window.FT = window.FT || {});
