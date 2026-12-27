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
    const x = (lon + 180) / 360 * 100;
    const latc = Math.max(G.latBot, Math.min(G.latTop, lat));
    const y = (G.latTop - latc) / (G.latTop - G.latBot) * 100;
    return { x: x, y: y };
  }
  function lensPct(lon, lat) {
    const L = geo().lens;
    const x = L.offX + (lon - L.lon0) * L.cosm * L.scale;
    const y = L.offY + (L.lat1 - lat) * L.scale;
    return { x: x / L.size * 100, y: y / L.size * 100, inside: x >= 0 && x <= L.size && y >= 0 && y <= L.size };
  }
  function koreaPct(lon, lat) {
    const K = geo().korea;
    const x = K.offX + (lon - K.lon0) * K.cosm * K.scale;
    const y = K.offY + (K.lat1 - lat) * K.scale;
    return { x: x / K.w * 100, y: y / K.h * 100 };
  }

  function imgOf(p) {
    if (!p) return '';
    if (p.demo && p.src) return p.src;
    return FT.Photos.peekThumb(p.id) || '';
  }

  /* ========================================================== 일정 탭 */
  function kidCard(t, it, compact, extraNote) {
    const photos = (it.photoIds || []).map((id) => t.photos[id]).filter(Boolean);
    const rep = (it.repPhotoId && photos.find((p) => p.id === it.repPhotoId)) || photos[0] || null;
    let photoHTML;
    if (rep) {
      photoHTML = '<button class="kc-photo" type="button" data-act="open-photo" data-item="' + it.id + '" data-photo="' + rep.id + '" aria-label="사진 크게 보기">' +
        '<img src="' + esc(imgOf(rep)) + '" alt="' + esc(it.place) + '">' +
        '<span class="kc-rep">⭐ 대표 사진</span>' +
        '<span class="kc-count">🖼 사진 ' + photos.length + '장</span></button>';
    } else {
      photoHTML = '<div class="kc-photo empty"><div class="cam">📷</div><b>아직 사진이 없어요</b><span>사진을 찍거나 올려 보세요!</span></div>';
    }
    const maxTh = compact ? 3 : 4;
    const thumbs = photos.slice(0, maxTh).map((p) => {
      const on = rep && p.id === rep.id;
      return '<button class="kc-th' + (on ? ' on' : '') + '" type="button" data-act="kid-set-rep" data-item="' + it.id + '" data-photo="' + p.id + '" aria-label="대표 사진 고르기"><img src="' + esc(imgOf(p)) + '" alt=""></button>';
    }).join('');
    const pick = photos.length
      ? '<div class="kc-pick"><div class="kc-picklabel">대표 사진 고르기</div><div class="kc-thumbs">' + thumbs + (photos.length > maxTh ? '<span class="m-th" style="width:auto;height:auto;border:0;box-shadow:none;background:none;font-size:11px;color:var(--muted);align-self:center;padding:0">+' + (photos.length - maxTh) + '</span>' : '') + '</div></div>'
      : '<div class="kc-pick"><div class="kc-picklabel">대표 사진 고르기</div><div class="kc-pickhint">🖼 사진을 올리면 여기서 대표 사진을 골라요</div></div>';
    const note = (it.memo || '') + (extraNote ? (it.memo ? ' · ' : '') + '+' + extraNote + '개 더' : '');
    const btnCls = photos.length ? 'kc-btn' : 'kc-btn soft';
    return '<article class="kcard">' +
      '<div class="kc-head">' + (it.time ? '<span class="kc-time">' + esc(it.time) + '</span>' : '<span class="kc-time none">시간 미정</span>') + '<h3>' + esc(it.place) + '</h3></div>' +
      (note ? '<p class="kc-note">' + esc(note) + '</p>' : '') +
      photoHTML + pick +
      '<button class="' + btnCls + '" type="button" data-act="kid-add-photo" data-item="' + it.id + '">📷 사진 찍기/올리기</button>' +
      '</article>';
  }

  function schedBody(t) {
    const day = ui().day;
    const items = S.dayItems(t, day);
    const many = t.days.length > 8;
    const chips = t.days.map((d) => {
      const lab = (t.dayLabels && t.dayLabels[d]) || S.dayLabel(t, d) || '';
      return '<button class="kdate' + (d === day ? ' on' : '') + '" type="button" data-act="kid-day" data-date="' + d + '">' +
        '<span class="kd-top"><b>' + S.shortDate(d) + '</b> <i>' + S.weekdayOf(d) + '</i></span>' +
        '<span class="kd-sub">' + esc(lab || '일정 없음') + '</span></button>';
    }).join('');
    let main;
    if (items.length) {
      const compact = items.length > 3;
      const shown = items.slice(0, 4);
      const extra = items.length - shown.length;
      const cards = shown.map((it, i) => kidCard(t, it, compact, i === shown.length - 1 ? extra : 0)).join('');
      main = '<section class="kid-sched ' + (compact ? 'cols-4' : 'cols-3') + '" aria-label="' + esc(S.dateWithWeek(day)) + ' 일정">' + cards + '</section>';
    } else {
      main = '<section class="kid-empty" aria-label="일정 없음">' +
        '<img src="assets/postcards/plane.svg" alt="">' +
        '<b>이 날은 일정이 없어요</b><span>어른 모드에서 일정을 추가해 주면 여기에 보여요!</span></section>';
    }
    const label = (t.dayLabels && t.dayLabels[day]) || S.dayLabel(t, day) || '';
    const diaryText = (t.diaries && t.diaries[day]) || '';
    /* v1.2.0 — 종이에 쓰고 그린 일기·그림 사진 첨부 */
    const diaryPhotoStrip = (FT.Adult && FT.Adult.diaryPhotoStripHTML) ? FT.Adult.diaryPhotoStripHTML(t, day, 'kid') : '';
    const diary = '<aside class="diary" aria-label="오늘의 생각">' +
      '<div class="diary-head"><div class="d-title">📝 오늘의 생각</div><div class="d-date">' + S.dateWithWeek(day) + (label ? ' · ' + esc(label) : '') + '</div></div>' +
      '<div class="diary-paper"><textarea class="diary-input" id="diaryInput" data-day="' + day + '" placeholder="오늘은 어땠어요? 여기에 적어 보세요!" spellcheck="false">' + esc(diaryText) + '</textarea></div>' +
      diaryPhotoStrip +
      '<div class="diary-foot"><span class="saved" id="diarySaved">✓ 저장됐어요</span><span class="d-hint">눌러서 고쳐 쓸 수 있어요</span></div>' +
      '</aside>';
    return '<div class="kid-body">' +
      '<div class="' + (many ? 'date-strip many' : 'date-strip') + '" role="tablist" aria-label="날짜">' + chips + '</div>' +
      '<div class="kid-main">' + main + diary + '</div></div>';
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

  /* ========================================================== 추억 지도 탭 */
  function mapPin(x, y, cls, label, act, id) {
    return '<span class="pin ' + cls + '" style="left:' + x.toFixed(2) + '%;top:' + y.toFixed(2) + '%">' +
      '<button type="button" data-act="' + act + '" data-id="' + esc(id) + '"><i></i><b>' + esc(label) + '</b></button></span>';
  }
  function pinSide(x, y) {
    let side = x > 68 ? 'left' : 'right';
    if (y > 82) side = 'up';
    else if (y < 10) side = 'down';
    return side;
  }

  function worldCanvas(t) {
    const svgs = FT.Kid.svgs || {};
    const regions = S.visitedRegions(t);
    const countries = S.visitedCountries(t);
    let worldPins = '';
    let lensPins = '';
    const pinnedCountries = new Set();
    regions.forEach((r) => {
      const lp = lensPct(r.lon, r.lat);
      if (lp.inside) {
        lensPins += mapPin(lp.x, lp.y, pinSide(lp.x, lp.y), r.name, 'tap-region', r.id);
      } else {
        const wp = worldPct(r.lon, r.lat);
        worldPins += mapPin(wp.x, wp.y, pinSide(wp.x, wp.y), r.name, 'tap-region', r.id);
      }
      pinnedCountries.add(r.c);
    });
    // 지역 없이 '다녀온 나라'로만 표시한 나라도 핀으로 보여 주기
    countries.forEach((c) => {
      if (!c || pinnedCountries.has(c.c)) return;
      const lp = lensPct(c.lon, c.lat);
      if (lp.inside) lensPins += mapPin(lp.x, lp.y, pinSide(lp.x, lp.y), c.n, 'tap-country', c.c);
      else {
        const wp = worldPct(c.lon, c.lat);
        worldPins += mapPin(wp.x, wp.y, pinSide(wp.x, wp.y), c.n, 'tap-country', c.c);
      }
    });
    return '<div class="map-canvas">' +
      '<div class="world-wrap">' + (svgs.world || '') + worldPins + '</div>' +
      '<div class="lens">' + (svgs.lens || '') + lensPins + '</div>' +
      '<span class="lens-cap">🔍 동아시아 확대</span>' +
      '<span class="canvas-hint">👆 나라·지역을 누르면 다녀온 곳으로 표시해요</span>' +
      '</div>';
  }

  const KOREA_BIG_LABELS = { '31': '경기', '32': '강원', '33': '충북', '34': '충남', '35': '전북', '36': '전남', '37': '경북', '38': '경남' };
  const KOREA_BASE_LABELS = ['11', '21', '39']; // 서울 · 부산 · 제주
  function koreaCanvas(t) {
    const svgs = FT.Kid.svgs || {};
    const visited = new Set(t.visits.regions || []);
    const regions = S.visitedRegions(t);
    const kRegs = geo().koreaRegions;
    let labels = '';
    kRegs.forEach((r) => {
      if (KOREA_BIG_LABELS[r.code] || KOREA_BASE_LABELS.includes(r.code)) {
        const p = koreaPct(r.lon, r.lat);
        labels += '<span class="plabel' + (visited.has(r.id) ? ' on' : '') + '" style="left:' + p.x.toFixed(2) + '%;top:' + p.y.toFixed(2) + '%;pointer-events:none">' + esc(KOREA_BIG_LABELS[r.code] || r.name) + '</span>';
      }
    });
    let pins = '';
    regions.filter((r) => r.c === 'KOR' && r.isKorea).forEach((r) => {
      const p = koreaPct(r.lon, r.lat);
      pins += mapPin(p.x, p.y, pinSide(p.x, p.y), r.name, 'tap-region', r.id);
    });
    return '<div class="map-canvas">' +
      '<div class="kmap">' + (svgs.korea || '') + labels + pins + '</div>' +
      '<span class="canvas-hint">👆 시·도를 누르면 다녀온 곳으로 표시해요</span>' +
      '</div>';
  }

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
        '<div class="places-title">다녀온 곳 <button class="manage-btn" type="button" data-act="manage-regions" style="width:auto;height:30px;padding:0 10px;font-size:11.5px">＋ 지역 추가 · 관리</button></div>' +
        (places) +
      '</section>' +
      '<section class="side-card legend-card"><h3>색깔이 무슨 뜻일까?</h3>' +
        '<ul class="legend"><li><i class="sw-visit"></i>다녀온 곳</li><li><i class="sw-country"></i>다녀온 나라</li><li><i class="sw-land"></i>아직 안 가본 곳</li><li><i class="sw-sea"></i>바다</li></ul>' +
      '</section>' +
      '<div class="nextnote"><span>다음엔 어디로 갈까? 같이 정해 보자!</span><span class="pen">✏️</span></div>' +
      '</aside>';
  }

  function mapBody(t) {
    const view = ui().mapView;
    const canvas = view === 'korea' ? koreaCanvas(t) : worldCanvas(t);
    return '<div class="map-body">' +
      '<section class="map-card" aria-label="추억 지도">' +
        '<div class="map-top">' +
          '<div class="map-title"><h2>' + (view === 'korea' ? '우리나라에서 가본 곳' : '우리가 가본 곳') + '</h2><p>색칠한 곳을 눌러 봐!</p></div>' +
          '<div class="map-toggle" role="tablist" aria-label="지도 종류">' +
            '<button class="mtog' + (view === 'world' ? ' on' : '') + '" type="button" data-act="kid-mapview" data-v="world"><span class="ti">🌍</span>세계 지도</button>' +
            '<button class="mtog' + (view === 'korea' ? ' on' : '') + '" type="button" data-act="kid-mapview" data-v="korea"><span class="ti">🇰🇷</span>우리나라 지도</button>' +
          '</div>' +
        '</div>' + canvas +
      '</section>' + sidePanel(t) + '</div>';
  }

  function applyMapClasses(t) {
    const shell = document.getElementById('shell');
    if (!shell) return;
    const visitedCountries = new Set(S.visitedCountries(t).map((c) => c.c));
    shell.querySelectorAll('.world-svg path[data-c], .lens-svg path[data-c]').forEach((p) => {
      if (p.classList.contains('ocean')) return;
      const c = p.getAttribute('data-c');
      p.setAttribute('data-act', 'tap-country');
      p.setAttribute('data-id', c);
      p.classList.toggle('vis-country', visitedCountries.has(c));
    });
    const visitedRegions = new Set(t.visits.regions || []);
    shell.querySelectorAll('.korea-svg path[data-r]').forEach((p) => {
      const id = 'kr:' + p.getAttribute('data-r');
      p.setAttribute('data-act', 'tap-region');
      p.setAttribute('data-id', id);
      p.classList.toggle('vis-region', visitedRegions.has(id));
    });
  }

  /* ========================================================== afterRender */
  function afterRender(t) {
    if (ui().kidTab === 'map') { applyMapClasses(t); return; }
    if (ui().kidTab === 'allowance') return;
    const ta = document.getElementById('diaryInput');
    if (!ta) return;
    const saved = document.getElementById('diarySaved');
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

  /* ========================================================== 동작들 */
  Object.assign(A, {
    'kid-tab': function (el) {
      ui().kidTab = el.getAttribute('data-tab');
      FT.App.render();
      if (ui().kidTab === 'allowance' && FT.Sheet && FT.Sheet.syncSoon) FT.Sheet.syncSoon(150);
    },
    'kid-day': function (el) {
      ui().day = el.getAttribute('data-date');
      FT.App.render();
    },
    'kid-mapview': function (el) {
      ui().mapView = el.getAttribute('data-v');
      FT.App.render();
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
      const on = S.toggleRegion(t, id);
      FT.UI.toast((info ? info.name : '지역') + (on ? '을(를) 다녀온 곳으로 표시했어요' : ' 표시를 껐어요'), {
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
    svgs: { world: '', lens: '', korea: '' },
    schedBody: schedBody, mapBody: mapBody, allowanceBody: allowanceBody, afterRender: afterRender,
    applyMapClasses: applyMapClasses,
    worldPct: worldPct, lensPct: lensPct, koreaPct: koreaPct
  };
})(window.FT = window.FT || {});
