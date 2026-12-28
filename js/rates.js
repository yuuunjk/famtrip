/* ============================================================
   rates.js — v1.5.0 환율 & 나라별 자동 통화
   · 무료 공개 환율 API (인증키 없음 · CORS 허용)
       1순위 https://open.er-api.com/v6/latest/KRW
       2순위 https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/krw.json
   · 실패하면 localStorage 캐시 → 그래도 없으면 안전한 내장 기준 환율
   · 기준: '1단위 외화 = ? 원' (KRW).  KRW 1단위 = 1원
   · 여행 나라/도시(제목 · 방문 국가·지역 · 경비 통화)로 기본 통화 자동 설정
     · 여행의 직접 고른 기본 통화(trip.currency)가 있으면 그것 우선
   · 외화 금액의 원래 값은 절대 덮어쓰지 않는다 — 옆에 보조 표기(약 ○○원)로만 보여 준다
   ============================================================ */
(function (FT) {
  'use strict';
  const S = FT.Store;

  const KEY = 'ft_rates_v1';
  const REFRESH_MS = 6 * 60 * 60 * 1000;   // 6시간마다 새로 받기
  const API_PRIMARY = 'https://open.er-api.com/v6/latest/KRW';
  const API_BACKUP = 'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/krw.json';

  /* 내장 기준 환율 — 1단위 외화 = 몇 원 (API·캐시가 모두 없을 때만) */
  const FALLBACK = {
    JPY: 8.5, USD: 1350, EUR: 1450, CNY: 200, TWD: 41, THB: 39, VND: 0.052, HKD: 171,
    SGD: 1030, GBP: 1710, AUD: 870, PHP: 21, CHF: 1550, CAD: 930, NZD: 720, MYR: 320, IDR: 0.073,
    KRW: 1
  };
  /* 환율을 100단위로 보기 좋은 통화 (경비 환율 메모 · 계산기 표기 공통) */
  const UNIT = { JPY: [100, '엔'], VND: [100, '동'] };
  const SHORT = {
    JPY: '엔', USD: '달러', EUR: '유로', CNY: '위안', TWD: '대만 달러', THB: '바트', VND: '동',
    HKD: '홍콩 달러', SGD: '싱가포르 달러', GBP: '파운드', AUD: '호주 달러', PHP: '페소',
    CHF: '프랑', CAD: '캐나다 달러', NZD: '뉴질랜드 달러', MYR: '링깃', IDR: '루피아', KRW: '원'
  };
  const CUR_NAME = {
    JPY: '엔화', USD: '달러', EUR: '유로', CNY: '위안', TWD: '대만 달러', THB: '바트', VND: '동',
    HKD: '홍콩 달러', SGD: '싱가포르 달러', GBP: '파운드', AUD: '호주 달러', PHP: '페소',
    CHF: '스위스 프랑', CAD: '캐나다 달러', NZD: '뉴질랜드 달러', MYR: '말레이시아 링깃', IDR: '인도네시아 루피아', KRW: '원화'
  };

  /* ISO 3-letter 국가 코드 → 통화 */
  const ISO_CUR = {
    JPN: 'JPY', USA: 'USD', GUM: 'USD', MNP: 'USD', KOR: 'KRW',
    CHN: 'CNY', TWN: 'TWD', HKG: 'HKD', MAC: 'HKD', THA: 'THB', VNM: 'VND', SGP: 'SGD', PHL: 'PHP',
    AUS: 'AUD', NZL: 'NZD', GBR: 'GBP', CAN: 'CAD', CHE: 'CHF', MYS: 'MYR', IDN: 'IDR',
    FRA: 'EUR', ITA: 'EUR', ESP: 'EUR', DEU: 'EUR', NLD: 'EUR', AUT: 'EUR', PRT: 'EUR', GRC: 'EUR',
    FIN: 'EUR', IRL: 'EUR', BEL: 'EUR', SVK: 'EUR', SVN: 'EUR', EST: 'EUR', LVA: 'EUR', LTU: 'EUR',
    HRV: 'EUR', CYP: 'EUR', LUX: 'EUR', MLT: 'EUR'
  };
  /* 여행 제목·지역 이름 글자 → 통화 (구체적인 나라/도시부터) */
  const KEY_CUR = [
    [/(홍콩|hong\s*kong)/i, 'HKD'],
    [/(싱가포르|singapore)/i, 'SGD'],
    [/(대만|타이베이|가오슝|타이중|타이난|taiwan|taipei)/i, 'TWD'],
    [/(태국|방콕|치앙마이|푸껫|푸켓|치앙라이|thailand|bangkok|phuket)/i, 'THB'],
    [/(베트남|다낭|하노이|호찌민|호이안|나트랑|푸꾸옥|vietnam|danang|hanoi)/i, 'VND'],
    [/(필리핀|세부|보라카이|마닐라|클락|philippines|cebu)/i, 'PHP'],
    [/(호주|오스트레일리아|시드니|멜버른|브리즈번|골드코스트|australia|sydney)/i, 'AUD'],
    [/(뉴질랜드|오클랜드|퀸스타운|new\s*zealand)/i, 'NZD'],
    [/(영국|런던|에든버러|맨체스터|옥스퍼드|united\s*kingdom|london)/i, 'GBP'],
    [/(스위스|취리히|인터라켄|루체른|제네바|스위스\s*프랑|switzerland|zurich)/i, 'CHF'],
    [/(캐나다|밴쿠버|토론토|몬트리올|canada|vancouver)/i, 'CAD'],
    [/(말레이시아|쿠알라룸푸르|코타키나발루|malaysia)/i, 'MYR'],
    [/(인도네시아|발리|자카르타|indonesia|bali|jakarta)/i, 'IDR'],
    [/(중국|베이징|상하이|칭다오|다롄|하얼빈|시안|청두|광저우|선전|china|beijing|shanghai)/i, 'CNY'],
    [/(일본|도쿄|오사카|후쿠오카|교토|삿포로|오키나와|나고야|히로시마|고베|요코하마|가나자와|하코네|시모노세키|가마쿠라|오다이바|아사쿠사|디즈니랜드|디즈니씨|유니버설|닌텐도|japan|tokyo|osaka|fukuoka|kyoto|sapporo|okinawa)/i, 'JPY'],
    [/(미국|하와이|호놀룰루|뉴욕|로스앤젤레스|샌프란시스코|라스베이거스|시카고|시애틀|올랜도|보스턴|워싱턴|샌디에이고|괌|사이판|\bLA\b|usa|hawaii|new\s*york|guam|saipan)/i, 'USD'],
    [/(유럽|프랑스|파리|이탈리아|로마|밀라노|베네치아|피렌체|스페인|바르셀로나|마드리드|독일|베를린|뮌헨|프랑크푸르트|네덜란드|암스테르담|오스트리아|비엔나|빈\(|포르투갈|리스본|그리스|아테네|산토리니|핀란드|헬싱키|아일랜드|더블린|벨기에|브뤼셀|체코|프라하|헝가리|부다페스트|크로아티아|두브로브니크|europe|paris|italy|rome|spain|germany)/i, 'EUR']
  ];

  let cache = loadCache();
  let status = 'idle';       // idle | loading | ready | cached | fallback
  let errorText = '';
  let loading = null;
  const listeners = [];

  function loadCache() {
    try {
      const o = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!o || !o.rates || typeof o.rates !== 'object') return null;
      const rates = {};
      Object.keys(o.rates).forEach((k) => {
        const v = Number(o.rates[k]);
        if (Number.isFinite(v) && v > 0) rates[String(k).toUpperCase()] = v;
      });
      if (!Object.keys(rates).length) return null;
      const snaps = Array.isArray(o.snapshots) ? o.snapshots.filter((s) => s && s.date && s.rates).map((s) => {
        const r = {};
        Object.keys(s.rates).forEach((k) => { const v = Number(s.rates[k]); if (Number.isFinite(v) && v > 0) r[String(k).toUpperCase()] = v; });
        return { date: String(s.date), rateDate: String(s.rateDate || s.date), rates: r };
      }) : [];
      return { fetchedAt: Number(o.fetchedAt) || 0, rateDate: String(o.rateDate || ''), source: String(o.source || ''), rates: rates, snapshots: snaps };
    } catch (e) { return null; }
  }
  function saveCache() {
    try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch (e) { /* 저장 못 해도 동작 */ }
  }
  function notify() {
    listeners.slice().forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
  }
  function subscribe(fn) {
    listeners.push(fn);
    return function unsub() { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); };
  }

  /* ---------------------------------------------------------- 받기 */
  function fetchJson(url, ms) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timedOut = false;
    const timer = ctrl ? setTimeout(() => { timedOut = true; try { ctrl.abort(); } catch (e) { /* ignore */ } }, ms || 8000) : null;
    return fetch(url, { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined })
      .then((res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .catch((e) => { throw new Error(timedOut ? '시간 초과' : (e && e.message) || 'network'); })
      .finally(() => { if (timer) clearTimeout(timer); });
  }
  function parsePrimary(d) {
    if (!d || d.result !== 'success' || !d.rates || typeof d.rates !== 'object') return null;
    const rates = {};
    Object.keys(d.rates).forEach((k) => {
      if (!/^[A-Za-z]{3}$/.test(k)) return;
      const v = Number(d.rates[k]);          // 1 KRW = v 외화
      if (Number.isFinite(v) && v > 0) rates[k.toUpperCase()] = 1 / v; // 1 외화 = ? 원
    });
    if (!rates.JPY && !rates.USD) return null;
    const t = Number(d.time_last_update_unix);
    const rateDate = (Number.isFinite(t) && t > 0) ? new Date(t * 1000).toISOString().slice(0, 10) : '';
    return { rates: rates, rateDate: rateDate, source: 'open.er-api.com' };
  }
  function parseBackup(d) {
    if (!d || !d.krw || typeof d.krw !== 'object') return null;
    const rates = {};
    Object.keys(d.krw).forEach((k) => {
      if (!/^[a-z]{3}$/i.test(k)) return;
      const v = Number(d.krw[k]);
      if (Number.isFinite(v) && v > 0) rates[k.toUpperCase()] = 1 / v;
    });
    if (!rates.JPY && !rates.USD) return null;
    return { rates: rates, rateDate: String(d.date || ''), source: 'currency-api' };
  }
  function commit(res) {
    const today = S.todayIso();
    const prev = cache || { snapshots: [] };
    const snaps = (prev.snapshots || []).filter((s) => s && s.date !== today);
    snaps.push({ date: today, rateDate: res.rateDate || today, rates: res.rates });
    snaps.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    cache = { fetchedAt: Date.now(), rateDate: res.rateDate || today, source: res.source, rates: res.rates, snapshots: snaps.slice(-120) };
    saveCache();
    status = 'ready';
    errorText = '';
    notify();
  }

  /** 환율 불러오기 — 캐시가 6시간 안이면 그대로, 아니면 API(1순위 → 2순위) → 실패 시 캐시/내장 */
  function ensure(force) {
    if (loading) return loading;
    const fresh = cache && cache.fetchedAt && (Date.now() - cache.fetchedAt < REFRESH_MS);
    if (!force && fresh) {
      status = 'ready';
      return Promise.resolve(info());
    }
    status = 'loading';
    loading = (async function () {
      let res = null;
      try {
        res = parsePrimary(await fetchJson(API_PRIMARY, 8000));
      } catch (e) { res = null; }
      if (!res) {
        try { res = parseBackup(await fetchJson(API_BACKUP, 8000)); } catch (e) { res = null; }
      }
      if (res) { commit(res); }
      else {
        status = cache ? 'cached' : 'fallback';
        errorText = '환율을 새로 불러오지 못했어요';
        notify();
      }
      return info();
    })().finally(() => { loading = null; });
    return loading;
  }

  /* ---------------------------------------------------------- 조회 */
  function ratesMap() { return Object.assign({}, FALLBACK, (cache && cache.rates) || {}); }
  function snapshotFor(dateIso) {
    if (!cache || !Array.isArray(cache.snapshots) || !cache.snapshots.length) return null;
    const want = String(dateIso || '').slice(0, 10);
    if (want) {
      const hits = cache.snapshots.filter((s) => s.date && s.date <= want && s.rates).sort((a, b) => (a.date < b.date ? -1 : 1));
      if (hits.length) return hits[hits.length - 1];
    }
    const sorted = cache.snapshots.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
    return sorted[sorted.length - 1] || null;
  }
  /** 1단위 외화 = 몇 원 (dateIso 가 있으면 그 날(또는 그 전 최근) 스냅샷 우선) */
  function rateFor(cur, dateIso) {
    const code = String(cur || 'KRW').toUpperCase();
    if (code === 'KRW' || !code) return 1;
    const snap = snapshotFor(dateIso);
    if (snap && Number(snap.rates[code]) > 0) return Number(snap.rates[code]);
    const m = ratesMap();
    const v = Number(m[code]);
    return Number.isFinite(v) && v > 0 ? v : 0;
  }
  function rateDateFor(dateIso) {
    const snap = snapshotFor(dateIso);
    if (snap && cache && cache.snapshots && cache.snapshots.length) return snap.rateDate || snap.date || '';
    return (cache && cache.rateDate) || '';
  }
  function sourceLabel() {
    if (cache && status !== 'fallback') return (status === 'cached' ? '저장된 환율' : '실시간 환율');
    if (cache) return '저장된 환율';
    return '내장 기준 환율';
  }
  function info() {
    return {
      status: status, error: errorText, hasCache: !!cache,
      source: (cache && status !== 'fallback') ? (cache.source || '') : 'builtin',
      sourceLabel: sourceLabel(),
      rateDate: (cache && status !== 'fallback') ? (cache.rateDate || '') : '',
      fetchedAt: cache ? cache.fetchedAt : 0
    };
  }
  function fmtRate(n) {
    const num = Number(n);
    const v = num >= 100 ? Math.round(num) : Math.round(num * 100) / 100;
    return S.fmtNum(v);
  }
  function curShort(code) { return SHORT[String(code || '').toUpperCase()] || String(code || ''); }
  function curName(code) { return CUR_NAME[String(code || '').toUpperCase()] || S.curName(code) || code || ''; }
  /** 기준 환율 비율 글자: '100엔 = 824원' · '1달러 = 1,333원' */
  function rateText(cur, dateIso) {
    const code = String(cur || '').toUpperCase();
    if (code === 'KRW' || !code) return '';
    const per = rateFor(code, dateIso);
    if (!(per > 0)) return '';
    const unit = UNIT[code] ? UNIT[code][0] : 1;
    return (unit > 1 ? unit : 1) + curShort(code) + ' = ' + fmtRate(per * unit) + '원';
  }
  function rateLine(cur, dateIso) {
    const code = String(cur || '').toUpperCase();
    if (code === 'KRW' || !code) return '';
    const ratio = rateText(code, dateIso);
    const d = rateDateFor(dateIso);
    const when = d ? d.replace(/-/g, '.') + ' 환율' : '';
    return [ratio, when, sourceLabel()].filter(Boolean).join(' · ');
  }

  /* ---------------------------------------------------------- 금액 → 원화 (보조 표기) */
  /** 경비의 환율 메모에서 '1단위 외화 = ? 원'을 읽는다. 숫자가 아니면 null */
  function parseRateMemo(text, cur) {
    const s = String(text == null ? '' : text).trim();
    if (!s) return null;
    const code = String(cur || 'JPY').toUpperCase();
    if (code === 'KRW') return 1;
    const cleanNum = (x) => Number(String(x).replace(/,/g, ''));
    // '935' 처럼 숫자만 → 100엔 = 935원 (통화 단위 규칙)
    if (/^\d[\d,]*(?:\.\d+)?$/.test(s)) {
      const n = cleanNum(s);
      if (!(n > 0)) return null;
      const unit = UNIT[code] ? UNIT[code][0] : 1;
      return n / unit;
    }
    // '100엔 = 935원' · '1달러 1,380원' · '100엔:935원'
    let m = /^(\d[\d,]*(?:\.\d+)?)\s*[가-힣a-zA-Z$¥€₩]*\s*(?:=|→|:|\/|≈)?\s*(\d[\d,]*(?:\.\d+)?)\s*원(?:으로|당)?$/.exec(s);
    if (m) {
      const qty = cleanNum(m[1]), won = cleanNum(m[2]);
      if (qty > 0 && won > 0) return won / qty;
    }
    // '935원/100엔' · '935원당 100엔'
    m = /^(\d[\d,]*(?:\.\d+)?)\s*원\s*(?:\/|당)\s*(\d[\d,]*(?:\.\d+)?)\s*[가-힣a-zA-Z¥]*$/.exec(s);
    if (m) {
      const won = cleanNum(m[1]), qty = cleanNum(m[2]);
      if (qty > 0 && won > 0) return won / qty;
    }
    return null;
  }
  /** 금액 환산 — opts.rateMemo(숫자 환율 메모) 우선, 없으면 그 날/최근 환율 */
  function convert(trip, amount, cur, opts) {
    const code = String(cur || 'KRW').toUpperCase();
    const n = Number(amount);
    if (code === 'KRW') return { krw: Number.isFinite(n) ? n : 0, rate: 1, source: 'krw', rateDate: '' };
    if (!Number.isFinite(n) || n <= 0) return { krw: 0, rate: rateFor(code, opts && opts.date), source: 'none', rateDate: '' };
    const memoRate = opts && opts.rateMemo ? parseRateMemo(opts.rateMemo, code) : null;
    if (memoRate) return { krw: Math.round(n * memoRate), rate: memoRate, source: 'memo', rateDate: '' };
    const per = rateFor(code, opts && opts.date);
    return { krw: per > 0 ? Math.round(n * per) : 0, rate: per, source: cache ? (status === 'fallback' ? 'fallback' : 'live') : 'fallback', rateDate: rateDateFor(opts && opts.date) };
  }
  function krwText(krw) { return '약 ' + S.fmtNum(Math.round(Number(krw) || 0)) + '원'; }

  /* ---------------------------------------------------------- 나라별 자동 통화 */
  function detectCurrency(trip) {
    if (!trip) return '';
    if (trip.kind === 'domestic') return 'KRW';
    // 1) 방문 국가·지역에서
    const curCount = {};
    try {
      (trip.visits && trip.visits.countries || []).forEach((c) => { const cur = ISO_CUR[String(c).toUpperCase()]; if (cur && cur !== 'KRW') curCount[cur] = (curCount[cur] || 0) + 1; });
      (trip.visits && trip.visits.regions || []).forEach((id) => {
        const r = S.regionById(id, trip);
        const cur = r && r.c ? ISO_CUR[String(r.c).toUpperCase()] : '';
        if (cur && cur !== 'KRW') curCount[cur] = (curCount[cur] || 0) + 1;
      });
    } catch (e) { /* ignore */ }
    const fromVisit = Object.keys(curCount).sort((a, b) => curCount[b] - curCount[a])[0];
    if (fromVisit) return fromVisit;
    // 2) 여행 제목 · 직접 추가한 지역 이름 글자
    const parts = [trip.title || ''];
    (trip.customRegions || []).forEach((r) => { if (r && r.name) parts.push(r.name); });
    try {
      (trip.visits && trip.visits.regions || []).forEach((id) => { const r = S.regionById(id, trip); if (r && r.name) parts.push(r.name); });
    } catch (e) { /* ignore */ }
    const hay = parts.join(' ');
    for (let i = 0; i < KEY_CUR.length; i++) {
      if (KEY_CUR[i][0].test(hay)) return KEY_CUR[i][1];
    }
    // 3) 경비에 적은 외화가 하나뿐이면 그 통화
    const expCount = {};
    (trip.expenses || []).forEach((e) => {
      const c = String(e.cur || '').toUpperCase();
      if (c && c !== 'KRW') expCount[c] = (expCount[c] || 0) + 1;
    });
    const top = Object.keys(expCount).sort((a, b) => expCount[b] - expCount[a])[0];
    return top || '';
  }
  function manualCurrency(trip) {
    const m = trip ? String(trip.currency || '').toUpperCase() : '';
    return /^[A-Z]{3}$/.test(m) ? m : '';
  }
  /** 이 여행의 기본 통화 — 직접 고른 값 > 자동 감지 > '' */
  function currencyForTrip(trip) {
    if (!trip) return '';
    if (trip.kind === 'domestic') return 'KRW';
    return manualCurrency(trip) || detectCurrency(trip) || '';
  }
  function currencySource(trip) {
    if (!trip) return 'none';
    if (trip.kind === 'domestic') return 'domestic';
    if (manualCurrency(trip)) return 'manual';
    return detectCurrency(trip) ? 'auto' : 'none';
  }
  function currencyLabel(trip) {
    const cur = currencyForTrip(trip);
    if (!cur) return '';
    const name = curName(cur) + ' (' + cur + ')';
    if (trip.kind === 'domestic') return '국내 여행 → 원화 (KRW)';
    if (currencySource(trip) === 'manual') return '직접 지정한 기본 통화 → ' + name;
    return '여행 지역 자동 설정 → ' + name;
  }

  FT.Rates = {
    FALLBACK: FALLBACK, UNIT: UNIT,
    ensure: ensure, info: info, subscribe: subscribe, rateFor: rateFor, rateForDate: rateFor,
    ratesMap: ratesMap, rateText: rateText, rateLine: rateLine, sourceLabel: sourceLabel, rateDateFor: rateDateFor,
    curShort: curShort, curName: curName, parseRateMemo: parseRateMemo, convert: convert, krwText: krwText,
    detectCurrency: detectCurrency, manualCurrency: manualCurrency, currencyForTrip: currencyForTrip,
    currencySource: currencySource, currencyLabel: currencyLabel,
    _resetCacheForTest: function () { cache = null; status = 'idle'; try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } }
  };
})(window.FT = window.FT || {});
