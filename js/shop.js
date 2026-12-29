/* ============================================================
   shop.js — v1.7.0 🛍️ 쇼핑 탭 확장 (japan-shopping 쇼핑 기능 통합)
     · 상단 하위 전환: 📝 내 쇼핑 리스트 · 🗾 일본 추천템 도감 · 📸 AI 제품 인식 · 📍 근처 매장
     · 🗾 추천템 도감 — shop-data.js 73종 (사진 로컬 자산 · 분류/매장 필터 · 검색 · 엔화 + 원화 환산 · 구매 팁)
         카드의 ＋ 리스트에 담기 → 내 쇼핑 리스트로 (이미 담겼으면 ✓ 담김)
     · 📸 AI 제품/매대 사진 인식 — 설정에 넣은 Gemini API 키 그대로 사용 (FT.AI.analyzeProductPhoto)
         결과 → ＋ 쇼핑 리스트에 담기 / 💳 바로 구매 기록 (구매 확정 모달)
     · 📍 숙소 근처 매장 — 지금 여행의 숙소 주소(없으면 여행 지역) 기준으로 돈키호테 · 드럭스토어 · 칼디 · 편의점 3사 구글 지도 검색
     · 면세 기준·계산기는 넣지 않는다 (사용자 지시)
   ============================================================ */
(function (FT) {
  'use strict';
  const S = FT.Store;
  const esc = S.esc;
  const A = FT.Actions = FT.Actions || {};
  function ui() { return FT.App.ui; }
  function trip() { return S.currentTrip(); }

  const DATA = (FT.ShopData && FT.ShopData.items) || [];
  const TAGS = (FT.ShopData && FT.ShopData.tags) || [];

  /* 분류 칩 — 데이터 필드(cat/jp/tags)로 거른다 */
  const CATS = [
    { key: 'all', ico: '🍱', label: '전체', test: function () { return true; } },
    { key: 'jp', ico: '🇯🇵', label: '일본 필수', test: function (it) { return !!it.jp; } },
    { key: 'conv', ico: '🏪', label: '편의점', test: function (it) { return it.cat === 'conv'; } },
    { key: 'kaldi', ico: '☕', label: '칼디', test: function (it) { return it.tags.indexOf('칼디') >= 0; } },
    { key: 'donki', ico: '🐧', label: '돈키호테·드럭스토어', test: function (it) { return it.tags.indexOf('돈키호테') >= 0; } },
    { key: 'kids', ico: '👦', label: '아이·선물', test: function (it) { return it.cat === 'kids'; } },
    { key: 'city', ico: '🗾', label: '도시 명물', test: function (it) { return it.cat === 'city'; } }
  ];
  const CAT_LABEL = { conv: '편의점', brand: '식료품·브랜드', kids: '아이·선물', city: '도시 명물' };
  const BRAND_TAGS = ['세븐일레븐', '패밀리마트', '로손', '칼디', '돈키호테'];

  /* 추천템 → 내 쇼핑 리스트의 구매처(store) 이름 */
  function storeForItem(it) {
    for (let i = 0; i < BRAND_TAGS.length; i++) { if (it.tags.indexOf(BRAND_TAGS[i]) >= 0) return BRAND_TAGS[i]; }
    if (it.tags.indexOf('과자') >= 0) return '과자';
    if (it.tags.indexOf('장난감') >= 0) return '장난감';
    if (it.cat === 'city') return '기념품';
    return '기타';
  }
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
  function priceText(it) {
    if (it.num != null && /^[\d,]+엔$/.test(String(it.price || ''))) return '¥' + S.fmtNum(it.num);
    return String(it.price || '');
  }
  function rateText() { return (FT.Rates && FT.Rates.rateText) ? FT.Rates.rateText('JPY') : ''; }

  function jpTrip(t) {
    if (!t) return false;
    if (t.kind === 'domestic') return false;
    const cur = (FT.Rates && FT.Rates.currencyForTrip) ? FT.Rates.currencyForTrip(t) : '';
    return cur === 'JPY';
  }

  /* ========================================================== 하위 전환 */
  function subnavHTML() {
    const cur = ui().shopSub || 'list';
    const tabs = [
      { k: 'list', ico: '📝', label: '내 리스트' },
      { k: 'catalog', ico: '🗾', label: '추천템 도감' },
      { k: 'ai', ico: '📸', label: 'AI 제품 인식' },
      { k: 'near', ico: '📍', label: '근처 매장' }
    ];
    return '<nav class="shop-subnav" role="tablist" aria-label="쇼핑 기능">' +
      tabs.map(function (tb) {
        const on = cur === tb.k;
        return '<button class="snav' + (on ? ' on' : '') + '" type="button" role="tab" aria-selected="' + (on ? 'true' : 'false') + '" data-act="shop-sub" data-sub="' + tb.k + '"><span class="sn-e" aria-hidden="true">' + tb.ico + '</span>' + tb.label + '</button>';
      }).join('') + '</nav>';
  }

  /* ========================================================== 🗾 추천템 도감 */
  function inList(t, it) {
    const list = (t && t.shopping) || [];
    const key = String(it.ko || '').replace(/\s+/g, '');
    return list.some(function (s) { return (s.catalogId && s.catalogId === it.id) || String(s.nameKo || '').replace(/\s+/g, '') === key; });
  }
  function filtered() {
    const u = ui();
    const cat = CATS.filter(function (c) { return c.key === u.shopCat; })[0] || CATS[0];
    const brand = u.shopBrand || 'all';
    const q = String(u.shopQuery || '').trim().toLowerCase();
    return DATA.filter(function (it) {
      if (!cat.test(it)) return false;
      if (brand !== 'all' && it.tags.indexOf(brand) < 0) return false;
      if (q) {
        const hay = [it.ko, it.ja, it.sub || '', (it.tags || []).join(' '), it.city || '', it.reason || '', it.tip || '', it.corner || ''].join(' ').toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
  }
  function cardHTML(t, it) {
    const added = inList(t, it);
    return '<article class="ccard' + (added ? ' added' : '') + '" data-id="' + esc(it.id) + '">' +
      '<button class="cimg" type="button" data-act="shop-cat-detail" data-id="' + esc(it.id) + '" aria-label="' + esc(it.ko) + ' 자세히 보기">' +
        '<img src="' + esc(it.thumb || it.img) + '" alt="' + esc(it.ko) + '" loading="lazy" decoding="async">' +
        (it.jp ? '<span class="cflag">🇯🇵 일본 필수</span>' : '') +
      '</button>' +
      '<div class="cbody">' +
        '<div class="cja" lang="ja">' + esc(it.ja) + '</div>' +
        '<button class="cko" type="button" data-act="shop-cat-detail" data-id="' + esc(it.id) + '">' + esc(it.ko) + '</button>' +
        '<div class="cprc"><b>' + esc(priceText(it)) + '</b>' + (it.num != null ? '<span>' + esc(wonText(it.num)) + '</span>' : '') + '</div>' +
        '<div class="ctag">' + esc(it.tags.slice(0, 3).join(' · ')) + '</div>' +
        (it.tip ? '<p class="ctip"><i aria-hidden="true">💡</i><span>' + esc(it.tip) + '</span></p>' : '') +
      '</div>' +
      (added
        ? '<button class="cadd on" type="button" data-act="shop-sub" data-sub="list" data-store="' + esc(storeForItem(it)) + '" aria-label="내 쇼핑 리스트에서 보기">✓ 담김</button>'
        : '<button class="cadd" type="button" data-act="shop-add-cat" data-id="' + esc(it.id) + '">＋ 리스트에 담기</button>') +
    '</article>';
  }
  function catalogHTML(t) {
    const u = ui();
    const list = filtered();
    const catChips = CATS.map(function (c) {
      return '<button class="cat' + (u.shopCat === c.key || (!u.shopCat && c.key === 'all') ? ' on' : '') + '" type="button" data-act="shop-cat" data-cat="' + c.key + '">' + c.ico + ' ' + esc(c.label) + '</button>';
    }).join('');
    const brandChips = '<button class="store' + ((!u.shopBrand || u.shopBrand === 'all') ? ' on' : '') + '" type="button" data-act="shop-brand" data-brand="all">전체</button>' +
      TAGS.map(function (tg) {
        return '<button class="store' + (u.shopBrand === tg ? ' on' : '') + '" type="button" data-act="shop-brand" data-brand="' + esc(tg) + '">' + esc(tg) + '</button>';
      }).join('');
    const rate = rateText();
    return '<div class="cat-page" data-sub="catalog">' +
      (jpTrip(t) ? '' :
        '<div class="cat-jpnote"><b>🗾 일본 추천템 도감</b> — 지금 여행(' + esc(t.title) + ')은 일본 여행이 아니지만, 일본에서 살 만한 추천템을 함께 볼 수 있어요.</div>') +
      '<div class="cat-search"><span class="cs-ico" aria-hidden="true">🔍</span>' +
        '<input id="shopSearch" type="search" inputmode="search" autocomplete="off" placeholder="제품 · 일본어 이름 · 매장으로 찾기" value="' + esc(u.shopQuery || '') + '" aria-label="추천템 검색"></div>' +
      '<div class="cats cat-cats" role="tablist" aria-label="추천템 분류">' + catChips + '</div>' +
      '<div class="stores cat-brands" role="tablist" aria-label="추천템 매장"><span class="chip-lab">매장</span>' + brandChips + '</div>' +
      '<div class="cat-meta"><b id="shopCatCnt">' + list.length + '개</b><span class="cat-rate">' + (rate ? '💱 ' + esc(rate) : '') + '</span></div>' +
      '<div class="cat-grid" id="shopCatGrid">' + list.map(function (it) { return cardHTML(t, it); }).join('') + '</div>' +
      '<div class="cat-empty" id="shopCatEmpty"' + (list.length ? ' hidden' : '') + '><span aria-hidden="true">🔎</span><b>찾는 추천템이 없어요</b><small>검색어를 바꾸거나 다른 분류·매장을 골라 보세요.</small></div>' +
      '<p class="cat-foot">가격은 2026년 11월 기준 세금 포함 매장가 참고값이에요 · 매장·시기에 따라 달라질 수 있어요</p>' +
    '</div>';
  }
  function paintCatalogGrid(t) {
    const grid = document.getElementById('shopCatGrid');
    if (!grid) return;
    const list = filtered();
    grid.innerHTML = list.map(function (it) { return cardHTML(t, it); }).join('');
    const cnt = document.getElementById('shopCatCnt');
    if (cnt) cnt.textContent = list.length + '개';
    const empty = document.getElementById('shopCatEmpty');
    if (empty) empty.hidden = list.length > 0;
  }

  function addCatalogItem(t, id) {
    const it = DATA.filter(function (x) { return x.id === id; })[0];
    if (!t || !it) return null;
    if (inList(t, it)) return null;
    const store = storeForItem(it);
    if (!t.stores.includes(store)) t.stores.push(store);
    const u = ui();
    if (u.tab === 'shopping') { u.store = store; u.shopAll = false; }
    const item = S.addShopping(t, {
      store: store, nameOrig: it.ja, nameKo: it.ko,
      price: it.num, cur: 'JPY', memo: String(it.corner || '').slice(0, 40)
    });
    if (item) S.updateShopping(t, item.id, { catalogId: it.id });
    return item;
  }

  function openCatalogDetail(id) {
    const t = trip();
    const it = DATA.filter(function (x) { return x.id === id; })[0];
    if (!t || !it) return;
    const sec = function (title, body) {
      return body ? '<section class="cd-sec"><h3>' + title + '</h3><p>' + esc(body) + '</p></section>' : '';
    };
    const added = inList(t, it);
    const won = it.num != null ? wonText(it.num) : '';
    const sh = FT.UI.openSheet({
      kicker: '🗾 일본 추천템 도감 · ' + (CAT_LABEL[it.cat] || '기타'),
      title: it.ko,
      body: '' +
        '<div class="cd-hero"><img src="' + esc(it.img) + '" alt="' + esc(it.ko) + '"></div>' +
        '<div class="cd-ja" lang="ja">' + esc(it.ja) + '</div>' +
        (it.sub ? '<div class="cd-sub">' + esc(it.sub) + '</div>' : '') +
        '<div class="cd-price"><b>' + esc(priceText(it)) + '</b>' + (won ? '<span>같은 값 ' + esc(won) + '</span>' : '') + '</div>' +
        '<div class="cd-chips">' + it.tags.map(function (x) { return '<span>' + esc(x) + '</span>'; }).join('') + (it.jp ? '<span class="jp">🇯🇵 일본 필수</span>' : '') + '</div>' +
        sec('왜 추천하나요', it.reason) +
        sec('💡 구매 팁', it.tip) +
        sec('⚠️ 주의', it.caution) +
        sec('📍 어느 코너', it.corner) +
        '<p class="cd-note">가격은 2026년 11월 기준 세금 포함 매장가 참고값이에요 · 매장·시기에 따라 달라질 수 있어요.</p>' +
        '<div class="sheet-foot">' +
          '<button class="btn ghost" type="button" id="cdClose">닫기</button>' +
          (added
            ? '<button class="btn soft" type="button" id="cdAdd" disabled>✓ 쇼핑 리스트에 담김</button>'
            : '<button class="btn primary" type="button" id="cdAdd">＋ 쇼핑 리스트에 담기</button>') +
        '</div>'
    });
    const b = sh.body.querySelector('#cdClose');
    if (b) b.addEventListener('click', function () { sh.close(); });
    const add = sh.body.querySelector('#cdAdd');
    if (add && !added) {
      add.addEventListener('click', function () {
        const item = addCatalogItem(t, it.id);
        if (!item) { FT.UI.toast('이미 쇼핑 리스트에 담겨 있어요'); return; }
        add.disabled = true;
        add.className = 'btn soft';
        add.textContent = '✓ 쇼핑 리스트에 담김';
        FT.UI.toast('「' + it.ko + '」을(를) 쇼핑 리스트에 담았어요', { ms: 2600 });
      });
    }
  }

  /* ========================================================== 📸 AI 제품 인식 */
  const ai = { photo: null, kb: 0, forApi: null, fileName: '', result: null, busy: false, err: '', addedId: null };

  function storeLabelForCat(cat) { return AI_CAT_STORE[cat] || '기타'; }
  /* v1.7.0-r2 — AI 추천 매장(store)을 현재 매장 칩과 정규화 매칭 */
  function storeForAi(t, r) {
    const base = (r && r.store) ? r.store : storeLabelForCat(r && r.cat);
    const m = S.matchStore ? S.matchStore(t, base) : null;
    return m ? m.name : base;
  }

  function aiResultHTML(t, r) {
    const list = (t && t.shopping) || [];
    const added = list.some(function (s) { return (ai.addedId && s.id === ai.addedId) || s.nameKo === r.nameKo; });
    const aiStore = storeForAi(t, r);
    const rec = r.recommend === 'no' ? { cls: 'no', ico: '👎', txt: '비추천' }
      : (r.recommend === 'maybe' ? { cls: 'maybe', ico: '🤔', txt: '취향에 따라' } : { cls: 'yes', ico: '👍', txt: '추천' });
    const won = r.priceJpy != null ? wonText(r.priceJpy) : '';
    return '<article class="ai-res">' +
      '<div class="air-top"><span class="air-badge">✨ 사진 인식 결과</span><span class="air-rec ' + rec.cls + '">' + rec.ico + ' ' + rec.txt + '</span></div>' +
      '<div class="cja" lang="ja">' + esc(r.nameJa || '') + '</div>' +
      '<h3 class="air-name">' + esc(r.nameKo || r.nameJa || '') + '</h3>' +
      (r.desc ? '<p class="air-desc">' + esc(r.desc) + '</p>' : '') +
      '<dl class="air-dl">' +
        (r.purpose ? '<div><dt>용도</dt><dd>' + esc(r.purpose) + '</dd></div>' : '') +
        (r.recommendWhy ? '<div><dt>추천 이유</dt><dd>' + esc(r.recommendWhy) + '</dd></div>' : '') +
        '<div><dt>예상 가격</dt><dd>' + (r.priceJpy != null ? '¥' + S.fmtNum(r.priceJpy) + (won ? ' <em>' + esc(won) + '</em>' : '') : '<span class="air-none">사진에서 가격은 못 읽었어요</span>') + '</dd></div>' +
        '<div><dt>파는 곳</dt><dd>' + esc(aiStore) + '</dd></div>' +
        (r.tip ? '<div><dt>구매 팁</dt><dd>' + esc(r.tip) + '</dd></div>' : '') +
      '</dl>' +
      '<div class="air-btns">' +
        (added
          ? '<button class="btn soft" type="button" data-act="shop-sub" data-sub="list" data-store="' + esc(aiStore) + '">✓ 담김 · 리스트 보기</button>'
          : '<button class="btn primary" type="button" data-act="shop-ai-add">＋ 쇼핑 리스트에 담기</button>') +
        '<button class="btn soft" type="button" data-act="shop-ai-buy">💳 바로 구매 기록</button>' +
      '</div>' +
      '<p class="ai-priv">AI 추정값이에요 — 가격·이름은 매장에서 한 번 더 확인해 주세요.</p>' +
    '</article>';
  }
  function aiInnerHTML(t) {
    let h = '';
    if (!ai.photo) {
      h += '<div class="ai-drop"><span class="ai-drop-ico" aria-hidden="true">🖼</span><b>사진을 고르면 바로 읽어요</b><span>제품 패키지 · 매장 진열대 · 가격표 · 캡처 모두 OK</span></div>' +
        '<button class="btn primary ai-pick" type="button" data-act="shop-ai-pick">📷 사진 고르기</button>';
    } else {
      h += '<div class="ai-prev"><img src="' + esc(ai.photo) + '" alt="고른 사진"><div class="ai-prev-meta"><b>' + esc(ai.fileName || '고른 사진') + '</b><span>' + (ai.kb ? ai.kb + 'KB · 앱에 저장하지 않아요' : '') + '</span>' +
        '<button class="ai-repick" type="button" data-act="shop-ai-pick">📷 다른 사진</button></div></div>' +
        '<button class="btn primary ai-run' + (ai.busy ? ' busy' : '') + '" type="button" data-act="shop-ai-run"' + (ai.busy ? ' disabled' : '') + '>' + (ai.busy ? '사진 읽는 중…' : '✨ AI로 제품 인식') + '</button>';
    }
    if (ai.err) h += '<div class="note-box err ai-err">' + esc(ai.err) + '</div>';
    if (ai.result) h += aiResultHTML(t, ai.result);
    return h;
  }
  function aiHTML(t) {
    const key = FT.AI && FT.AI.hasKey && FT.AI.hasKey();
    let h = '<section class="shop-ai" aria-label="AI 제품 사진 인식">' +
      '<div class="ai-head"><span class="ai-ico" aria-hidden="true">📸</span><div><b>AI 제품 · 매대 사진 인식</b><small>진열대 · 가격표 · 제품 패키지 사진을 고르면 Gemini가 읽어요</small></div></div>';
    if (!key) {
      h += '<div class="note-box err ai-nokey">먼저 ⚙️ 설정에서 <b>Gemini API 키</b>를 넣어 주세요.<br>설정에 넣어 둔 기존 Gemini API 키를 그대로 써요.</div>' +
        '<button class="btn primary ai-settings" type="button" data-act="open-settings">⚙️ 설정 열기</button>' +
        '<p class="ai-priv">사진은 버튼을 누른 그 순간에만 이 기기의 키로 Gemini에 보내고, 앱에는 저장하지 않아요.</p>';
      return h + '</section>';
    }
    h += '<div id="shopAiBox">' + aiInnerHTML(t) + '</div>' +
      '<p class="ai-priv">사진은 버튼을 누른 그 순간에만 이 기기의 키로 Gemini에 보내고, 앱에는 저장하지 않아요. 결과에서 바로 쇼핑 리스트에 담거나 구매 기록으로 이어가요.</p>' +
      '</section>';
    return h;
  }
  function paintAi() {
    const box = document.getElementById('shopAiBox');
    if (!box) return;
    const t = trip();
    if (!t) return;
    box.innerHTML = aiInnerHTML(t);
  }

  async function pickAiPhoto() {
    const files = await FT.UI.pickFiles({ accept: 'image/*', multiple: false });
    if (!files.length) return;
    try {
      const stored = await FT.Photos.makeThumb(files[0], 800, 0.72);
      const forApi = await FT.Photos.fileToAiParts(files[0]);
      ai.photo = stored.dataUrl; ai.kb = stored.kb; ai.forApi = forApi; ai.fileName = files[0].name || '고른 사진';
      ai.result = null; ai.err = ''; ai.addedId = null; ai.busy = false;
      paintAi();
    } catch (e) {
      ai.err = (e && e.message) || '사진을 읽지 못했어요. 다른 사진으로 다시 해 보세요.';
      paintAi();
    }
  }

  async function runAi() {
    const t = trip();
    if (!t || !ai.photo || ai.busy) return;
    if (!FT.AI.hasKey()) { paintAi(); return; }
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

  async function addAiItem(thenBuy) {
    const t = trip();
    const r = ai.result;
    if (!t || !r) return;
    let item = null;
    let chipAdded = '';
    if (ai.addedId) item = (t.shopping || []).filter(function (s) { return s.id === ai.addedId; })[0] || null;
    if (!item) item = (t.shopping || []).filter(function (s) { return s.nameKo === r.nameKo; })[0] || null;
    if (!item) {
      const store = storeForAi(t, r);
      if (!t.stores.includes(store)) { S.addCategory(t, 'store', store); chipAdded = store; }
      let capId = null;
      if (ai.photo) {
        capId = S.uid('cap');
        try { await FT.Photos.putCapture(capId, ai.photo, t.id); } catch (e) { capId = null; }
      }
      item = S.addShopping(t, {
        store: store, nameOrig: r.nameJa || '', nameKo: r.nameKo || r.nameJa || '',
        price: r.priceJpy, cur: 'JPY', memo: String(r.purpose || '').slice(0, 40), captureId: capId
      });
      if (item) S.updateShopping(t, item.id, { aiCat: r.cat || '' });
    }
    if (!item) { FT.UI.toast('쇼핑 리스트에 담지 못했어요'); return; }
    ai.addedId = item.id;
    paintAi();
    if (thenBuy) {
      ui().store = item.store; ui().shopAll = false;
      if (FT.Vault && FT.Vault.openShopBuy) FT.Vault.openShopBuy(t, item.id);
    } else if (chipAdded) {
      FT.UI.toast('「' + chipAdded + '」 매장 칩을 추가하고 담았어요!', { ms: 3200 });
    } else {
      FT.UI.toast('「' + item.nameKo + '」을(를) 쇼핑 리스트에 담았어요', { ms: 2600 });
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
    if (stay) return [stay.name, stay.place].filter(Boolean).join(' ');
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
          '<small>' + esc(stay ? ([stay.place, dates].filter(Boolean).join(' · ') || '숙소 주소가 비어 있어요') : '숙소를 등록하면 숙소 주소 주변으로 더 정확하게 찾아요') + '</small>' +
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

  /* ========================================================== 동작 */
  Object.assign(A, {
    'shop-sub': function (el) {
      const v = el.getAttribute('data-sub');
      ui().shopSub = ['list', 'catalog', 'ai', 'near'].indexOf(v) >= 0 ? v : 'list';
      const st = el.getAttribute('data-store');
      const t = trip();
      if (ui().shopSub === 'list') { ui().shopView = 'wish'; ui().shopAll = false; }
      if (st && t && t.stores.indexOf(st) >= 0) ui().store = st;
      FT.App.render();
      window.scrollTo(0, 0);
    },
    'shop-cat': function (el) { ui().shopCat = el.getAttribute('data-cat') || 'all'; FT.App.render(); },
    'shop-brand': function (el) { ui().shopBrand = el.getAttribute('data-brand') || 'all'; FT.App.render(); },
    'shop-add-cat': function (el) {
      const t = trip();
      const it = DATA.filter(function (x) { return x.id === el.getAttribute('data-id'); })[0];
      if (!t || !it) return;
      const item = addCatalogItem(t, it.id);
      if (!item) { FT.UI.toast('이미 쇼핑 리스트에 담겨 있어요'); return; }
      FT.UI.toast('「' + it.ko + '」을(를) 쇼핑 리스트에 담았어요 · 샀으면 샀어요로 경비까지', { ms: 3000 });
    },
    'shop-cat-detail': function (el) { openCatalogDetail(el.getAttribute('data-id')); },
    'shop-ai-pick': function () { pickAiPhoto(); },
    'shop-ai-run': function () { runAi(); },
    'shop-ai-add': function () { addAiItem(false); },
    'shop-ai-buy': function () { addAiItem(true); }
  });

  /* 검색 입력은 다시 그리지 않고 목록만 갈아 끼운다 (입력칸 포커스 유지) */
  function afterRender(t) {
    const inp = document.getElementById('shopSearch');
    if (inp) {
      inp.addEventListener('input', function () {
        ui().shopQuery = inp.value;
        paintCatalogGrid(trip());
      });
    }
    /* v1.7.0-r2 — 새로 만든 매장 칩·고른 칩이 가로 스크롤 밖에 있으면 보이게 살짝 스크롤 */
    const box = document.querySelector('.stores');
    const on = box && box.querySelector('.store.on');
    if (box && on) {
      const br = box.getBoundingClientRect();
      const cr = on.getBoundingClientRect();
      if (cr.left < br.left + 2 || cr.right > br.right - 2) {
        box.scrollLeft += (cr.left - br.left) - 8;
      }
    }
  }

  FT.Shop = {
    subnavHTML: subnavHTML,
    catalogHTML: catalogHTML,
    aiHTML: aiHTML,
    nearHTML: nearHTML,
    afterRender: afterRender,
    addCatalogItem: addCatalogItem,
    openCatalogDetail: openCatalogDetail,
    filtered: filtered,
    wonOf: wonOf,
    _ai: ai
  };
})(window.FT = window.FT || {});
