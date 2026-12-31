/* ============================================================
   ai.js — 사용자가 직접 누르는 버튼에서만 쓰는 Gemini 호출

     ① 📷 쇼핑 캡쳐 올리기 (Gemini 분석)
     ② 📷 영수증 인식 (Gemini)
     ③ ✨ 추천 일정 찾아보기 (Gemini · v1.3.0)
     ④ 📸 제품 · 매대 사진 인식 (v1.7.0)
     ⑤ 📸 항공권 · 티켓 · 패스 이미지 자동 인식 (v1.9.0 — 왕복이면 가는편·오는편 모두)

   · 가족 여행 사진은 이 파일을 절대 거치지 않는다 (호출 경로 없음)
   · 사용자가 그 자리에서 고른 이미지 1장만, 버튼을 누른 그 순간에 보낸다
     (긴 세로 스크린샷은 글자가 작아지지 않게 위에서 아래로 조각내어 보낸다 — photos.js fileToAiParts)
   · 추천 일정은 여행 조건·일정 글자만 보낸다 (사진·원본은 보내지 않는다)
   · API 키는 이 기기의 localStorage 에만 있고, 저장된 사진·원본은 보내지 않는다

   v1.4.0-r2 — 2026-12 기준 새 Google AI Studio 키는 gemini-2.5-flash 가 404("no longer available to new users")로
   막혀 있어, japan-shopping v1.1.0-r3 에서 검증한 모델 체인(3.5 Flash → 3 Flash → 3.5 Flash-Lite → flash-latest → …)대로
   GET /v1beta/models 동적 조회 + 404 대체 모델 힌트 + 429/503 폴백을 적용. 실패 시 원인·모델명을 붙여 정확히 안내한다. */
(function (FT) {
  'use strict';

  const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models/';
  const LIST_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

  /* 목록을 못 받아도 이 순서로 시도한다 — 앞일수록 우선 (japan-shopping v1.1.0-r3 · kidsnews 와 같은 검증 순서) */
  const MODEL_PREF = [
    'gemini-3.5-flash', 'gemini-3-flash', 'gemini-3.5-flash-lite',
    'gemini-flash-latest', 'gemini-flash-lite-latest',
    'gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'
  ];
  const MODEL_SKIP_RE = /tts|image|embedding|audio|native|live|learnlm/i;
  const MAX_CANDIDATES = 8;
  let modelCache = null; // { key, at, names } — 성공한 목록만 키별로 10분 캐시

  function apiKey() {
    const s = FT.Store.getSettings();
    return String((s && s.geminiKey) || '').trim();
  }
  function hasKey() { return !!apiKey(); }

  /* v1.4.0-r2 — 이 키로 generateContent 가 되는 gemini 모델을 우선순위대로 돌려준다.
     GET /v1beta/models (생성 토큰은 쓰지 않음) · 조회 실패 시 null → MODEL_PREF 그대로 쓴다. */
  async function fetchAvailableModels(key) {
    if (modelCache && modelCache.key === key && Date.now() - modelCache.at < 10 * 60 * 1000) return modelCache.names.slice();
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(() => { if (ctrl) { try { ctrl.abort(); } catch (e) { /* ignore */ } } }, 8000);
    try {
      const res = await fetch(LIST_ENDPOINT + '?key=' + encodeURIComponent(key) + '&pageSize=200', ctrl ? { signal: ctrl.signal } : undefined);
      if (!res.ok) return null;
      const data = await res.json();
      const avail = [];
      ((data && Array.isArray(data.models)) ? data.models : []).forEach((m) => {
        const name = String((m && m.name) || '').split('/').pop();
        const methods = (m && m.supportedGenerationMethods) || [];
        if (name && name.indexOf('gemini') === 0 && methods.indexOf('generateContent') >= 0 && !MODEL_SKIP_RE.test(name) && avail.indexOf(name) < 0) avail.push(name);
      });
      if (!avail.length) return null;
      const names = MODEL_PREF.filter((m) => avail.indexOf(m) >= 0);
      avail.slice().sort().forEach((m) => { if (names.indexOf(m) < 0 && !/pro/i.test(m)) names.push(m); });
      avail.slice().sort().forEach((m) => { if (names.indexOf(m) < 0) names.push(m); });
      if (!names.length) return null;
      modelCache = { key: key, at: Date.now(), names: names };
      return names.slice();
    } catch (e) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  /* 공개용: 이 키로 지금 쓸 수 있는 모델 이름 목록 (동적 조회 실패 시 null) */
  function listModels(key) {
    return fetchAvailableModels(key || apiKey());
  }
  async function candidateModels(key) {
    const dyn = await fetchAvailableModels(key);
    if (dyn && dyn.length) return dyn.slice(0, MAX_CANDIDATES);
    return MODEL_PREF.slice(0, MAX_CANDIDATES);
  }

  function makeErr(status, model, message) {
    const e = new Error(message || ('HTTP ' + status));
    e.status = status || 0;
    e.model = model || '';
    e.apiMsg = message || '';
    return e;
  }
  function aiErrDebug(e) {
    if (!e) return '';
    const bits = [];
    if (e.status) bits.push(String(e.status));
    if (e.model) bits.push(String(e.model));
    return bits.length ? ' (' + bits.join(' · ') + ')' : '';
  }
  /* 사용자에게 보여 줄 한국어 안내 — 원인별로 정확히 구분하고 끝에 진단용 (상태 · 모델) 꼬리표를 붙인다 */
  function aiErrText(e) {
    if (!e) return 'Gemini가 답하지 못했어요. 다시 한 번 해 보세요.';
    if (e.code === 'nokey') return '먼저 설정(⚙️)에서 Gemini API 키를 넣어 주세요.';
    if (e.code === 'noimg') return '보낼 캡처 이미지가 없어요. 다시 한 번 골라 주세요.';
    const debug = aiErrDebug(e);
    if (e.code === 'empty') return (e.mode === 'name'
      ? 'Gemini가 그 이름의 상품을 찾지 못했어요. 이름을 조금 더 구체적으로 적어 다시 해 보세요.'
      : 'Gemini가 사진에서 내용을 찾지 못했어요. 캡처를 조금 더 크게·선명하게 올려 다시 해 보세요.') + debug;
    if (e.code === 'parse') return 'Gemini의 답을 읽지 못했어요. 다시 한 번 해 보세요.' + debug;
    const st = e.status;
    const raw = String(e.apiMsg || '') + ' ' + String(e.apiReason || '') + ' ' + String(e.message || '');
    if (!st) {
      if (e.timedOut || e.name === 'AbortError' || /abort/i.test(raw)) return 'Gemini 응답이 너무 늦어요(시간 초과). 연결이 느리면 잠시 뒤 다시 해 보세요.' + debug;
      return '인터넷에 연결하지 못했어요. 연결을 확인해 주세요.';
    }
    if ((st === 400 || st === 401) && /api.?key|API_KEY_INVALID|API key not valid/i.test(raw)) return 'Gemini API 키가 맞지 않아요. 설정(⚙️)에서 다시 확인해 주세요.' + debug;
    if (st === 401) return 'Gemini API 키가 맞지 않아요. 설정(⚙️)에서 다시 확인해 주세요.' + debug;
    if (st === 403) return '이 Gemini API 키로는 쓸 수 없어요. Google AI Studio에서 API 사용 설정을 확인해 주세요.' + debug;
    if (st === 429) return (/quota|exceed|billing|limit/i.test(raw) ? 'Gemini 무료 한도를 넘었어요. 조금 뒤 다시 해 보세요.' : 'Gemini 요청이 너무 잦아요. 잠시 뒤 다시 해 보세요.') + debug;
    if (st === 400 && /location is not supported|country/i.test(raw)) return '이 지역에서는 이 키로 Gemini를 쓸 수 없어요.' + debug;
    if (st === 404 || (st === 400 && /not found|no longer available|not available to new users|deprecated|does not exist|not supported/i.test(raw))) return 'Gemini 사진 읽기 모델을 찾지 못했어요. 잠시 뒤 다시 해 보세요.' + debug;
    if (st >= 500) return 'Gemini 서버가 잠시 응답하지 않아요. 조금 뒤 다시 해 보세요.' + debug;
    return 'Gemini가 답하지 못했어요' + debug + (e.apiMsg ? ' — ' + String(e.apiMsg).slice(0, 80) : '');
  }
  function finalize(e) {
    if (e && e.aiFinal) return e;
    const err = e || new Error();
    err.aiFinal = true;
    err.message = aiErrText(err);
    return err;
  }

  /* 키 오류(400·401)·권한(403)·지역 미지원은 다른 모델로 재시도해도 소용없으니 즉시 중단 */
  function isFatalAiError(e) {
    if (!e || !e.status) return false;
    const st = e.status;
    const raw = String(e.apiMsg || '') + ' ' + String(e.apiReason || '');
    if (st === 401 || st === 403) return true;
    if (st === 400 && /api.?key|API_KEY_INVALID|SERVICE_DISABLED|location is not supported|country/i.test(raw)) return true;
    return false;
  }
  /* 이 모델을 지금 키로 쓸 수 없다(404·모델 없음/신규 키 차단) */
  function isModelUnsupported(e) {
    if (!e || !e.status) return false;
    if (e.status === 404) return true;
    const raw = String(e.apiMsg || '') + ' ' + String(e.apiReason || '') + ' ' + String(e.message || '');
    return e.status === 400 && /not found|no longer available|not available to new users|deprecated|does not exist|is not supported for generatecontent/i.test(raw);
  }
  /* 404 응답문에서 'use models/gemini-3.5-flash' 처럼 알려 주는 대체 모델 이름을 꺼낸다 */
  function hintModel(msg, current) {
    const hits = String(msg || '').match(/models\/(gemini-[a-z0-9.-]+)/gi) || [];
    const cur = String(current || '').toLowerCase();
    for (let i = 0; i < hits.length; i++) {
      const n = hits[i].replace(/^models\//i, '').replace(/[.,)\]]+$/, '').toLowerCase();
      if (n && n !== cur) return n;
    }
    return '';
  }

  /* 응답 텍스트에서 JSON 객체 하나를 안전하게 뽑는다 (코드펜스·설명 문장·중첩 중괄호가 섞여도 OK) */
  function extractJsonText(text) {
    let t = String(text || '').trim();
    if (!t) return null;
    t = t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
    const tryParse = (s) => {
      try { const o = JSON.parse(s); return (o && typeof o === 'object' && !Array.isArray(o)) ? o : null; } catch (e) { return null; }
    };
    const direct = tryParse(t);
    if (direct) return direct;
    for (let s = t.indexOf('{'); s >= 0; s = t.indexOf('{', s + 1)) {
      let depth = 0, inStr = false, escp = false;
      for (let i = s; i < t.length; i++) {
        const ch = t[i];
        if (inStr) {
          if (escp) escp = false;
          else if (ch === '\\') escp = true;
          else if (ch === '"') inStr = false;
          continue;
        }
        if (ch === '"') { inStr = true; continue; }
        if (ch === '{') depth++;
        else if (ch === '}') {
          depth--;
          if (depth === 0) {
            const o = tryParse(t.slice(s, i + 1));
            if (o) return o;
            break;
          }
        }
      }
    }
    return null;
  }

  /* generateContent 한 번 호출.
     opts.useSchema === false 면 responseSchema 없이 JSON 모드(responseMimeType)로만 보낸다 (스키마 거부·잘림 방어).
     opts.json === false 면 responseMimeType·responseSchema 둘 다 없이 보낸다 (v1.8.0-r6 · google_search 도구와 함께 쓸 때는 스키마를 넣으면 400).
     opts.tools 가 있으면 요청 body 에 tools 를 붙인다 (예: [{ google_search: {} }]) */
  async function callOnce(model, key, parts, schema, opts) {
    const o = opts || {};
    const gen = { temperature: o.temperature == null ? 0.1 : o.temperature };
    if (o.json !== false) {
      gen.responseMimeType = 'application/json';
      if (schema && o.useSchema !== false) gen.responseSchema = schema;
    }
    if (o.maxOutputTokens) gen.maxOutputTokens = o.maxOutputTokens;
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; if (ctrl) { try { ctrl.abort(); } catch (e) { /* ignore */ } } }, o.timeoutMs || 90000);
    let res = null, raw = '';
    try {
      res = await fetch(ENDPOINT + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(key), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify((o.tools && o.tools.length)
          ? { contents: [{ role: 'user', parts: parts }], generationConfig: gen, tools: o.tools }
          : { contents: [{ role: 'user', parts: parts }], generationConfig: gen }),
        signal: ctrl ? ctrl.signal : undefined
      });
      raw = await res.text();
    } catch (e) {
      const err = makeErr(0, model, String((e && e.message) || e || ''));
      err.timedOut = timedOut;
      if (e && e.name === 'AbortError') err.name = 'AbortError';
      throw err;
    } finally {
      clearTimeout(timer);
    }
    let data = null;
    try { data = JSON.parse(raw); } catch (e) { data = null; }
    if (!res.ok) {
      const apiMsg = (data && data.error && data.error.message) || raw || ('HTTP ' + res.status);
      const details = (data && data.error && data.error.details) || [];
      let apiReason = '';
      details.forEach((d) => { if (d && d.reason) apiReason += d.reason + ' '; });
      const err = makeErr(res.status, model, String(apiMsg));
      err.apiReason = apiReason;
      throw err;
    }
    const cand = data && data.candidates && data.candidates[0];
    const outParts = cand && cand.content && Array.isArray(cand.content.parts) ? cand.content.parts : [];
    let text = '';
    outParts.forEach((p) => { if (p && typeof p.text === 'string' && !p.thought) text += p.text; });
    return {
      text: text,
      model: model,
      finishReason: (cand && cand.finishReason) ? String(cand.finishReason) : '',
      blockReason: (data && data.promptFeedback && data.promptFeedback.blockReason) ? String(data.promptFeedback.blockReason) : ''
    };
  }

  /* v1.4.0-r2 — 동적 모델 목록 + 404(모델 없음·신규 키 차단)·429(한도)·503(몰림) 폴백 + 응답 비었을 때 스키마 없이 한 번 더 */
  async function callGemini(parts, schema, opts) {
    const key = apiKey();
    if (!key) {
      const e = new Error('먼저 설정(⚙️)에서 Gemini API 키를 넣어 주세요.');
      e.code = 'nokey';
      throw e;
    }
    const models = await candidateModels(key);
    const queue = models.slice();
    const hints = [];
    const tried = {};
    let lastErr = null, last429 = null, guard = 0, softFails = 0;

    while ((queue.length || hints.length) && guard < 20) {
      guard++;
      const model = hints.length ? hints.shift() : queue.shift();
      if (!model || tried[model]) continue;
      tried[model] = true;
      let out = null;
      try {
        out = await callOnce(model, key, parts, schema, Object.assign({}, opts, { useSchema: true }));
      } catch (e) {
        if (e.status === 0 || isFatalAiError(e)) throw finalize(e);
        if (e.status === 429) { last429 = e; continue; }
        if (isModelUnsupported(e)) {
          const h = hintModel(e.apiMsg, model);
          if (h && !tried[h] && hints.indexOf(h) < 0) hints.unshift(h);
          lastErr = e;
          continue;
        }
        if (e.status === 400) {
          /* 스키마 때문일 수 있으니 같은 모델을 스키마 없이 한 번 더 */
          try { out = await callOnce(model, key, parts, schema, Object.assign({}, opts, { useSchema: false })); }
          catch (e2) {
            if (e2.status === 0 || isFatalAiError(e2)) throw finalize(e2);
            if (e2.status === 429) last429 = e2; else lastErr = e2;
            continue;
          }
        } else { lastErr = e; continue; } /* 5xx */
      }
      let obj = extractJsonText(out.text);
      if (!obj) {
        /* 응답이 비었거나(잘림·필터) JSON이 아니면 같은 모델을 스키마 없이 한 번 더 */
        let out2 = null;
        try {
          out2 = await callOnce(model, key, parts, schema, Object.assign({}, opts, { useSchema: false }));
        } catch (e2) {
          if (e2.status === 0 || isFatalAiError(e2)) throw finalize(e2);
          if (e2.status === 429) last429 = e2; else lastErr = e2;
          continue;
        }
        obj = extractJsonText(out2.text);
        if (!obj) {
          const e = makeErr(0, model, '');
          e.code = (out2.text || out.text) ? 'parse' : 'empty';
          e.finishReason = out2.finishReason || out.finishReason || '';
          e.blockReason = out2.blockReason || out.blockReason || '';
          softFails++;
          if (softFails >= 2) throw finalize(e);   /* 다른 모델 하나까지만 더 시도하고 멈춘다(한도 절약) */
          lastErr = e;
          continue;
        }
      }
      return obj;
    }
    if (last429) throw finalize(last429);
    if (lastErr) throw finalize(lastErr);
    throw finalize(makeErr(0, '', ''));
  }

  function splitDataUrl(dataUrl) {
    const s = String(dataUrl || '');
    const i = s.indexOf(',');
    const m = /^data:([^;,]+)[^,]*,/.exec(s);
    const mime = (m && /^image\//i.test(m[1])) ? m[1].toLowerCase() : 'image/jpeg';
    return { mime: mime, base64: i >= 0 ? s.slice(i + 1) : s };
  }
  /* dataUrl 한 장 또는 여러 조각(dataUrls) → inlineData parts */
  function imageParts(urls) {
    const list = Array.isArray(urls) ? urls : [urls];
    const parts = [];
    list.forEach((d) => {
      if (!d) return;
      const img = splitDataUrl(d);
      if (img.base64) parts.push({ inlineData: { mimeType: img.mime, data: img.base64 } });
    });
    if (!parts.length) {
      const e = new Error('보낼 캡처 이미지가 없어요. 다시 한 번 골라 주세요.');
      e.code = 'noimg';
      throw e;
    }
    return parts;
  }
  function sliceNote(n) {
    return n > 1 ? '지금 사진 ' + n + '장은 휴대폰 긴 화면을 위에서 아래로 잘라 보낸 조각이야. 순서대로 이어 붙인 한 장면으로 보고 읽어.' : '';
  }

  /* ---------------------------------------------------------- ① 쇼핑 캡쳐 분석 */
  async function analyzeShoppingCapture(opts) {
    const o = opts || {};
    const imgParts = imageParts(o.dataUrls || o.images || o.dataUrl);
    const domestic = o.tripKind === 'domestic';
    const storeHint = o.store ? String(o.store) : '';
    const prompt = [
      '너는 여행 쇼핑 캡처(휴대폰 화면 스크린샷·상품 페이지·판매 앱·가격표·매장 진열대 사진)에서 상품 정보를 뽑는 도우미야.',
      sliceNote(imgParts.length),
      '화면 속 글자(상품명·가격·통화·가게 이름)를 최대한 그대로 읽어. 글자가 작거나 흐려도 보이는 부분까지 읽으려고 해.',
      '이미지에 보이는 대표 상품 하나에 대해 아래 JSON만 답해.',
      domestic
        ? '- 국내 여행이야: nameKo(우리말 상품명)만 채우고 nameOrig 는 빈 문자열로 둬.'
        : '- nameOrig: 이미지에 적힌 상품명 그대로(원문 언어, 번역하지 말 것). 한국어면 빈 문자열.',
      '- nameKo: 자연스럽고 짧은 한국어 상품명(예: "피카츄 키링").',
      '- price: 숫자만(쉼표·통화기호 없이). 예: "¥1,280" → 1280, "1,280원" → 1280. 이미지에 없으면 null.',
      '- currency: ISO 통화 코드(JPY, KRW, USD, EUR, CNY, TWD, THB, VND, HKD, SGD, GBP, AUD, PHP). 이미지에 통화 표시(¥, 円, $, ₩, 원 등)가 없으면 상품 언어·가게 이름으로 추정' + (domestic ? ' (국내 여행이면 KRW)' : '') + '.',
      '- store: 이 상품을 살 수 있는 추천 구매처의 한국어 표준명. 이미지에 가게 이름이 보이면 그 매장을, 안 보이면 상품 종류로 가장 알맞은 매장을 하나 골라. 예: 돈키호테, 세븐일레븐, 로손, 패밀리마트, 다이소, 무인양품, 포켓몬센터, 디즈니스토어, 칼디, 마츠모토키요시, 스탠다드 프로덕츠, 유니클로, 로프트. 지점 이름(…점)은 빼고 매장 이름만 적어. 모르면 빈 문자열' + (storeHint ? ' (지금 보고 있는 구매처 힌트: ' + storeHint + ' — 이미지에 다른 가게가 보이면 그쪽을 우선해)' : '') + '.',
      '- storeName: store 와 같은 추천 구매처(한국어 표준명). store 를 비웠으면 여기에도 빈 문자열.',
      '- memo: 상품의 짧은 특징 한 줄(선택, 없으면 빈 문자열).',
      '이미지에 상품이 여러 개면 가장 크게 보이는 하나만 골라. 화면 캡처에 가격이 여러 개면 실제 판매가·대표 가격을 골라.',
      '확실하지 않은 값은 지어내지 말고 빈 문자열 또는 null 로 둬.'
    ].filter(Boolean).join('\n');
    const schema = {
      type: 'OBJECT',
      properties: {
        nameOrig: { type: 'STRING' },
        nameKo: { type: 'STRING' },
        price: { type: 'NUMBER', nullable: true },
        currency: { type: 'STRING' },
        store: { type: 'STRING' },
        storeName: { type: 'STRING' },
        memo: { type: 'STRING' }
      },
      required: ['nameOrig', 'nameKo', 'currency', 'store']
    };
    const out = await callGemini(imgParts.concat([{ text: prompt }]), schema);
    const storeName = String(out.store || out.storeName || '').trim();
    const res = {
      nameOrig: domestic ? '' : String(out.nameOrig || '').trim(),
      nameKo: String(out.nameKo || out.nameOrig || '').trim(),
      price: (out.price === null || out.price === undefined || out.price === '') ? null : (Number(String(out.price).replace(/[^0-9.-]/g, '')) || null),
      currency: String(out.currency || (domestic ? 'KRW' : 'JPY')).trim().toUpperCase().slice(0, 4),
      store: storeName,
      storeName: storeName,
      memo: String(out.memo || '').trim()
    };
    if (!res.nameKo && !res.nameOrig && res.price === null) {
      const e = new Error('empty');
      e.code = 'empty';
      throw finalize(e);
    }
    return res;
  }

  /* ---------------------------------------------------------- ② 영수증 인식 */
  async function recognizeReceipt(opts) {
    const o = opts || {};
    const imgParts = imageParts(o.dataUrls || o.images || o.dataUrl);
    const year = o.tripYear || new Date().getFullYear();
    const cats = (o.categories || ['식비', '교통', '숙소', '입장료']).join(', ');
    const prompt = [
      '너는 여행 영수증·계산서·카드 승인 내역 사진(또는 휴대폰 영수증·결제 내역 캡처)을 읽는 도우미야. 영수증 1장에서 아래 JSON만 뽑아.',
      sliceNote(imgParts.length),
      '글자가 작거나 흐려도 보이는 부분까지 읽으려고 해.',
      '- date: 영수증 날짜(결제일·승인일)를 YYYY-MM-DD 로. 연도가 안 보이면 ' + year + '년으로. 못 읽으면 빈 문자열.',
      '- store: 가게·식당 이름(알 수 있으면 한국어로).',
      '- currency: ISO 통화 코드(JPY, KRW, USD, EUR, CNY, TWD, THB, VND, HKD, SGD, GBP, AUD, PHP) — 영수증의 통화 표시(¥, 円, ₩, $ 등)를 보고 정해.',
      '- total: 최종 결제 합계 금액(숫자만, 세금 포함 총액). "합계", "총액", "결제금액", "승인금액", "받을금액" 같은 줄을 찾아. 쉼표·통화기호는 빼고 숫자만.',
      '- category: ' + cats + ', 기타 중 가장 알맞은 것 하나.',
      '- memo: 짧은 한국어 메모(예: "돈카츠 저녁", "공항 편의점").',
      '확실하지 않은 값은 지어내지 말고 빈 문자열 또는 null 로 둬.'
    ].filter(Boolean).join('\n');
    const schema = {
      type: 'OBJECT',
      properties: {
        date: { type: 'STRING' },
        store: { type: 'STRING' },
        currency: { type: 'STRING' },
        total: { type: 'NUMBER', nullable: true },
        category: { type: 'STRING' },
        memo: { type: 'STRING' }
      },
      required: ['date', 'store', 'currency', 'category', 'memo']
    };
    const out = await callGemini(imgParts.concat([{ text: prompt }]), schema);
    const res = {
      date: /^\d{4}-\d{2}-\d{2}$/.test(String(out.date || '')) ? out.date : '',
      store: String(out.store || '').trim(),
      currency: String(out.currency || 'JPY').trim().toUpperCase().slice(0, 4),
      total: (out.total === null || out.total === undefined || out.total === '') ? null : (Number(String(out.total).replace(/[^0-9.-]/g, '')) || null),
      category: String(out.category || '').trim(),
      memo: String(out.memo || '').trim()
    };
    if (!res.store && res.total === null) {
      const e = new Error('empty');
      e.code = 'empty';
      throw finalize(e);
    }
    return res;
  }

  /* ---------------------------------------------------------- ④ 📸 제품 · 매대 사진 인식 (v1.7.0)
     japan-shopping v1.1.0 사진 자동 인식을 확장 — 일본어 제품명 · 한국어 설명 · 용도 · 추천 여부 · 예상 엔화 가격.
     404 대체 모델 힌트 · 429/503 폴백 체인은 callGemini 를 그대로 쓴다. */
  const AI_PROD_CAT = ['kaldi', 'donki', 'drug', 'seven', 'lawson', 'famima', 'muji', 'daiso', 'standard', 'uniqlo', 'loft', 'etc'];
  const AI_CAT_ALIAS = {
    '7-eleven': 'seven', '7eleven': 'seven', 'seven eleven': 'seven', 'seven-eleven': 'seven', 'セブン-イレブン': 'seven', 'セブンイレブン': 'seven', '세븐일레븐': 'seven', '세븐-일레븐': 'seven',
    'ローソン': 'lawson', '로손': 'lawson',
    'family mart': 'famima', 'familymart': 'famima', 'family-mart': 'famima', 'ファミリーマート': 'famima', '패밀리마트': 'famima', '패밀리 마트': 'famima',
    '無印良品': 'muji', '무인양품': 'muji', '무인 양품': 'muji',
    'ダイソー': 'daiso', '다이소': 'daiso', '100엔샵': 'daiso',
    'standardproducts': 'standard', 'standard products': 'standard', 'スタンダードプロダクツ': 'standard', '스탠다드 프로덕츠': 'standard', '스탠다드프로덕츠': 'standard',
    'ユニクロ': 'uniqlo', '유니클로': 'uniqlo',
    'ロフト': 'loft', '로프트': 'loft',
    'don_quijote': 'donki', 'don quijote': 'donki', 'donquijote': 'donki', 'don quixote': 'donki', 'ドン・キホーテ': 'donki', 'ドンキ': 'donki', '돈키호테': 'donki',
    'drugstore': 'drug', 'drug store': 'drug', 'matsumoto': 'drug', 'matsukiyo': 'drug', 'マツモトキヨシ': 'drug', '드럭스토어': 'drug',
    'kaldi coffee farm': 'kaldi', 'caldi': 'kaldi', 'カルディ': 'kaldi', '칼디': 'kaldi',
    'conv': 'etc', 'konbini': 'etc', 'convenience': 'etc', 'convenience store': 'etc', 'コンビニ': 'etc', '편의점': 'etc',
    'other': 'etc', '기타': 'etc'
  };
  /* v1.8.0-r6 → v1.10.0-r2 — 사진에서 가격을 못 읽었을 때(priceJpy null) 일본 현지 판매가(JPY)를 찾아 채운다.
     · 1단계: tools: [{ google_search: {} }] (Google 검색 그라운딩) + responseMimeType/responseSchema 없이 요청 (둘을 같이 보내면 400)
       - 후보 모델 최대 3개를 순회하며, 응답이 null·빈값·파싱 실패여도 즉시 포기하지 않고 다음 모델을 시도한다.
       - 400(도구 미지원)·429(검색 한도)·403(권한) 등은 이유를 기록하고 2단계(일반 지식 참고가)로 자동 폴백.
     · 2단계: 검색 도구 없이 "알고 있는 범위의 일본 현지 참고 판매가"만 묻는다 (source: 'estimate').
     · 성공 시 { priceJpy, source: 'search' | 'estimate', reason: '' },
       실패 시 { priceJpy: null, source: '', reason: '검색 한도 초과(429) · 예상가 응답 없음' } 같은 짧은 원인을 돌려준다.
     · 검색·추정이 모두 실패해도 제품 인식 결과 자체는 막지 않는다. */
  const PRICE_MIN_JPY = 30;
  const PRICE_MAX_JPY = 500000;
  function normJpyNumber(v) {
    if (v === null || v === undefined || v === '' || v === false) return null;
    const n = Number(String(v).replace(/[^0-9.]/g, ''));
    if (!isFinite(n)) return null;
    const r = Math.round(n);
    return (r >= PRICE_MIN_JPY && r <= PRICE_MAX_JPY) ? r : null;
  }
  /* 텍스트에서 범위 가격(¥700~900 · 700〜900円 · 700-900엔 → 중간값) → 단일 가격(¥ · 円 · 엔 · JPY · yen) 순으로 뽑는다 */
  function priceFromTextPatterns(text) {
    const s = String(text || '');
    if (!s.trim()) return null;
    const NUM = '([0-9][0-9,]*)';
    const CURW = '(?:円|엔|JPY|yen)';
    const DASH = '\\s*(?:~|〜|～|-|–|—|－|\\bto\\b)\\s*';
    const rangeRes = [
      new RegExp('[¥￥]\\s*' + NUM + DASH + '[¥￥]?\\s*' + NUM, 'i'),          /* ¥700~900 · ￥700〜￥900 */
      new RegExp(NUM + '\\s*' + CURW + '?\\s*' + DASH + '(?:[¥￥]\\s*)?' + NUM + '\\s*' + CURW, 'i')  /* 700~900円 · 700円〜900円 · 700-900엔 · 700~900 JPY */
    ];
    for (let i = 0; i < rangeRes.length; i++) {
      const m = rangeRes[i].exec(s);
      if (!m) continue;
      const n1 = Number(String(m[1]).replace(/,/g, ''));
      const n2 = Number(String(m[2]).replace(/,/g, ''));
      if (!isFinite(n1) || !isFinite(n2) || n1 <= 0 || n2 <= 0) continue;
      const lo = Math.min(n1, n2), hi = Math.max(n1, n2);
      if (lo < PRICE_MIN_JPY || hi > PRICE_MAX_JPY) continue;
      const mid = Math.round((lo + hi) / 2);
      if (mid >= PRICE_MIN_JPY && mid <= PRICE_MAX_JPY) return mid;
    }
    const singleRes = [
      /[¥￥]\s*([0-9][0-9,]*)/g,                      /* ¥748 · ￥ 1,280 */
      new RegExp('([0-9][0-9,]*)\\s*' + CURW, 'gi'),  /* 748円 · 748엔 · 1,280 JPY · 850 yen */
      /(?:JPY|yen)\s*([0-9][0-9,]*)/gi               /* JPY 748 · yen 850 */
    ];
    for (let j = 0; j < singleRes.length; j++) {
      const re = singleRes[j];
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(s))) {
        const v = normJpyNumber(m[1]);
        if (v != null) return v;
        if (m.index === re.lastIndex) re.lastIndex++;   /* 빈 매치 방어 */
      }
    }
    return null;
  }
  function priceFromAiText(text) {
    let s = String(text || '');
    if (!s.trim()) return null;
    /* 전각 숫자·전각 쉼표 정규화 */
    s = s.replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); }).replace(/，/g, ',');
    /* 1) JSON — priceJpy · estimatedPriceJpy · price */
    const obj = extractJsonText(s);
    if (obj) {
      const keys = ['priceJpy', 'estimatedPriceJpy', 'price'];
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (obj[k] === undefined) continue;
        const v = normJpyNumber(obj[k]);
        if (v != null) return v;
        /* 문자열 안에 범위·통화 표기가 섞였으면(예: "700~900엔") 패턴으로 다시 */
        if (typeof obj[k] === 'string') {
          const inner = priceFromTextPatterns(obj[k]);
          if (inner != null) return inner;
        }
      }
      /* {"priceJpy": null} 이어도 본문 다른 곳에 가격이 있으면 이어서 찾는다 */
    }
    /* 2) priceJpy: 748 / estimatedPriceJpy=748 같은 키-값 표기 */
    const mk = /"?(?:priceJpy|estimatedPriceJpy)"?\s*[:=]\s*"?\s*(?:(?:¥|￥|JPY|yen)\s*)?([0-9][0-9,]*)/i.exec(s);
    if (mk) {
      const vk = normJpyNumber(mk[1]);
      if (vk != null) return vk;
    }
    /* 3) 범위 가격 → 4) 단일 가격 */
    return priceFromTextPatterns(s);
  }
  async function searchProductPriceJpy(nameJa, nameKo, store) {
    const names = [String(nameJa || '').trim(), String(nameKo || '').trim()].filter(function (x, i, a) { return x && a.indexOf(x) === i; });
    const label = names.join(' / ');
    if (!label) return { priceJpy: null, source: '', reason: '상품 이름 없음' };
    const key = apiKey();
    if (!key) return { priceJpy: null, source: '', reason: 'Gemini API 키 없음' };
    const st = String(store || '').trim();
    const searchPrompt = [
      '너는 일본 여행 쇼핑 가격 도우미야. 아래 일본 상품의 일본 현지 일반 판매가(세금 포함 · 엔화 JPY)를 Google 검색으로 찾아 알려 줘.',
      '- 상품: ' + label,
      st ? '- 주로 파는 곳: ' + st : '',
      '일본 매장/드럭스토어/돈키호테/편의점/공식몰에서 실제로 팔리는 일반적인 세금 포함 엔화(JPY) 가격 숫자 하나를 찾아.',
      '정확히 같은 상품의 정가를 못 찾더라도 비슷한 용량·라인의 일반적인 시세를 알려 줘. 지어내지 말고 검색 결과에서 확인한 가격을 써.',
      '답은 {"priceJpy": 숫자, "basis": "근거 한 줄"} JSON 하나로만. 정말 전혀 가격을 가늠할 수 없을 때만 {"priceJpy": null} 로 답해.'
    ].filter(Boolean).join('\n');
    /* 2단계 — 검색 도구 없이 일반 지식 참고가만 묻는다 ("검색" 지시 없음) */
    const estimatePrompt = [
      '이 일본 상품(' + label + (st ? ', 주로 ' + st + '에서 파는' : '') + ')의 일반적인 일본 현지 참고 판매가(세금 포함 엔화 정수 하나)를 알고 있는 범위에서 {"priceJpy": 숫자} JSON으로만 답해.',
      '정말 전혀 가늠이 안 될 때만 {"priceJpy": null} 로 답해.'
    ].join('\n');
    let models = [];
    try { models = await candidateModels(key); } catch (e) { models = []; }
    if (!models || !models.length) models = MODEL_PREF.slice(0, 3);
    const maxTries = Math.min(models.length, 3);
    const withTools = { json: false, tools: [{ google_search: {} }], temperature: 0.1, timeoutMs: 30000 };
    const plainOpts = { json: false, temperature: 0.1, timeoutMs: 25000 };
    function isKeyError(e) {
      const status = (e && e.status) || 0;
      const msg = String((e && (e.apiMsg || e.message)) || '');
      return status === 401 || (status === 400 && /api.?key|API_KEY|SERVICE_DISABLED|location is not supported|country/i.test(msg));
    }

    let searchReason = '';
    let estimateReason = '';
    let fatalKey = false;
    const dead = {};

    /* 단계 1 — google_search 그라운딩 검색 (최대 3개 후보 모델 순회) */
    for (let i = 0; i < maxTries; i++) {
      const model = models[i];
      if (!model || dead[model]) continue;
      try {
        const out = await callOnce(model, key, [{ text: searchPrompt }], null, withTools);
        const p = priceFromAiText(out && out.text);
        if (p != null) return { priceJpy: p, source: 'search', reason: '' };
        searchReason = '검색 응답에 가격 없음';   /* null·빈값·파싱 실패 → 다음 모델 시도 */
      } catch (e) {
        if (isKeyError(e)) { fatalKey = true; searchReason = 'API 키 오류(' + ((e && e.status) || '?') + ')'; break; }
        const status = (e && e.status) || 0;
        if (status === 400) { searchReason = isModelUnsupported(e) ? '검색 모델 없음(404)' : '검색 도구 미지원(400)'; if (isModelUnsupported(e)) dead[model] = true; continue; }
        if (isModelUnsupported(e)) { searchReason = '검색 모델 없음(404)'; dead[model] = true; continue; }
        if (status === 429) { searchReason = '검색 한도 초과(429)'; continue; }
        if (status === 403) { searchReason = '검색 권한 없음(403)'; continue; }
        if (status >= 500) { searchReason = '검색 서버 오류(' + status + ')'; continue; }
        if (status === 0) { searchReason = (e && (e.timedOut || e.name === 'AbortError')) ? '검색 시간 초과' : '인터넷 연결 안 됨'; continue; }
        searchReason = '검색 실패(' + (status || '?') + ')';
      }
    }

    /* 단계 2 — 일반 지식 참고가 폴백 (검색 도구 없이, 최대 3개 모델) */
    if (!fatalKey) {
      for (let i = 0; i < maxTries; i++) {
        const model = models[i];
        if (!model || dead[model]) continue;
        try {
          const out2 = await callOnce(model, key, [{ text: estimatePrompt }], null, plainOpts);
          const p2 = priceFromAiText(out2 && out2.text);
          if (p2 != null) return { priceJpy: p2, source: 'estimate', reason: '' };
          estimateReason = '예상가 응답 없음';
        } catch (e2) {
          if (isKeyError(e2)) { estimateReason = 'API 키 오류(' + ((e2 && e2.status) || '?') + ')'; break; }
          const status2 = (e2 && e2.status) || 0;
          if (status2 === 429) { estimateReason = '예상가 한도 초과(429)'; continue; }
          if (status2 === 403) { estimateReason = '예상가 권한 없음(403)'; continue; }
          if (status2 === 404 || isModelUnsupported(e2)) { estimateReason = '모델 없음(404)'; continue; }
          if (status2 >= 500) { estimateReason = '예상가 서버 오류(' + status2 + ')'; continue; }
          if (status2 === 0) { estimateReason = (e2 && (e2.timedOut || e2.name === 'AbortError')) ? '예상가 시간 초과' : '인터넷 연결 안 됨'; continue; }
          estimateReason = '예상가 실패(' + (status2 || '?') + ')';
        }
      }
    }
    const reason = [searchReason, estimateReason].filter(Boolean).join(' · ') || '응답에 가격 없음';
    return { priceJpy: null, source: '', reason: reason };
  }
  async function analyzeProductPhoto(opts) {
    const o = opts || {};
    const imgParts = imageParts(o.dataUrls || o.images || o.dataUrl);
    const prompt = [
      '너는 일본 여행 쇼핑을 돕는 도우미야. 사진은 일본 매장 진열대·상품 패키지·가격표·캡처 중 하나야.',
      sliceNote(imgParts.length),
      '사진 속 글자(제품명·패키지·가격표)를 읽고, 알고 있는 일본 공식 제품 정보로 확인해서 아래 JSON 객체 하나만 답해.',
      '사진에 상품이 여러 개면 가장 크게 보이는 대표 제품 하나를 골라. 설명·인사·마크다운 없이 JSON만.',
      '- nameKo: 정확한 한국어 제품명 (예: "사론파스 (40매)")',
      '- nameJa: 일본어 공식 제품명 (패키지에 적힌 그대로, 예: "サロンパス 40枚")',
      '- desc: 한국어 설명 1~2문장 — 어떤 물건이고 무엇이 좋은지',
      '- purpose: 용도 한 줄 (예: "어깨·허리 결림 완화", "아이 간식")',
      '- recommend: 이 물건을 사는 걸 추천하는지 — "yes" | "maybe" | "no" 중 하나',
      '- recommendWhy: 추천·비추천 이유 한 줄',
      '- priceJpy: 가격표·가격 라벨이 사진에 보이면 거기 적힌 세금 포함 엔화 가격을 숫자만(쉼표·¥ 없이, 예: 748) 그대로 써. 가격표가 없어도 널리 알려진 대표 일본 상품이면 일반적인 일본 판매가(세금 포함 엔화 숫자)를 채워도 돼. 전혀 모르겠으면 null (그러면 따로 찾아볼게).',
      '- cat: 이 제품을 사기 좋은 판매처 하나만 — kaldi(칼디) | donki(돈키호테) | drug(드럭스토어) | seven(세븐일레븐) | lawson(로손) | famima(패밀리마트) | muji(무인양품) | daiso(다이소) | standard(스탠다드 프로덕츠) | uniqlo(유니클로) | loft(로프트) | etc(기타)',
      '- store: 이 제품을 사기 좋은 추천 구매처의 한국어 표준명 (예: 돈키호테, 세븐일레븐, 로손, 패밀리마트, 다이소, 무인양품, 포켓몬센터, 디즈니스토어, 칼디, 마츠모토키요시, 스탠다드 프로덕츠, 유니클로, 로프트). 사진에 가게 이름이 보이면 그 매장을 우선해. 지점 이름(…점)은 빼고 매장 이름만.',
      '- storeName: store 와 같은 값(추천 구매처 한국어 표준명).',
      '- tip: 구매 팁 한 줄 (선택, 없으면 "")',
      '사진으로 확실하지 않은 값은 지어내지 말고 빈 문자열 또는 null 로 둬.'
    ].join('\n');
    const schema = {
      type: 'OBJECT',
      properties: {
        nameKo: { type: 'STRING' }, nameJa: { type: 'STRING' },
        desc: { type: 'STRING' }, purpose: { type: 'STRING' },
        recommend: { type: 'STRING' }, recommendWhy: { type: 'STRING' },
        priceJpy: { type: 'NUMBER', nullable: true },
        cat: { type: 'STRING' }, store: { type: 'STRING' }, storeName: { type: 'STRING' }, tip: { type: 'STRING' }
      },
      required: ['nameKo', 'nameJa', 'desc', 'purpose', 'recommend', 'cat']
    };
    const out = await callGemini(imgParts.concat([{ text: prompt }]), schema);
    const nameKo = String(out.nameKo || '').trim().slice(0, 80);
    const nameJa = String(out.nameJa || '').trim().slice(0, 80);
    if (!nameKo && !nameJa) {
      const e = new Error('empty');
      e.code = 'empty';
      throw finalize(e);
    }
    let cat = String(out.cat || '').toLowerCase().replace(/[\u300c\u300d"'`\[\]]/g, '').trim();
    if (Object.prototype.hasOwnProperty.call(AI_CAT_ALIAS, cat)) cat = AI_CAT_ALIAS[cat];
    if (AI_PROD_CAT.indexOf(cat) < 0) cat = 'etc';
    const recRaw = String(out.recommend || '').toLowerCase().trim();
    const recommend = /(^|[^a-z])(no|not|avoid|false|0)([^a-z]|$)|비추|안 사|사지 마/.test(recRaw) ? 'no'
      : (/maybe|보통|상황|취향|depends/.test(recRaw) ? 'maybe' : 'yes');
    let priceJpy = normJpyNumber(out.priceJpy);
    /* v1.8.0-r6 → v1.10.0-r2 — 사진에서 가격을 못 읽었으면(priceJpy null) 웹 검색 → 일반 지식 참고가 순으로 찾아 채운다 (실패해도 인식 결과는 그대로) */
    let priceSource = priceJpy != null ? 'photo' : '';
    let priceNote = '';
    const foundStore = String(out.store || out.storeName || '').trim().slice(0, 30);
    if (priceJpy == null) {
      try {
        const found = await searchProductPriceJpy(nameJa || nameKo, nameKo || nameJa, foundStore);
        if (found && typeof found === 'object') {
          if (found.priceJpy != null) {
            priceJpy = found.priceJpy;
            priceSource = found.source === 'estimate' ? 'estimate' : 'search';
          } else {
            priceNote = String(found.reason || '').slice(0, 120);
          }
        } else if (found != null) {
          /* 예전(숫자 반환) 호환 */
          const legacy = normJpyNumber(found);
          if (legacy != null) { priceJpy = legacy; priceSource = 'search'; }
        }
      } catch (e) { priceNote = '가격 찾기 오류'; }
    }
    return {
      nameKo: nameKo || nameJa, nameJa: nameJa || nameKo,
      desc: String(out.desc || '').trim().slice(0, 320),
      purpose: String(out.purpose || '').trim().slice(0, 80),
      recommend: recommend,
      recommendWhy: String(out.recommendWhy || '').trim().slice(0, 140),
      priceJpy: priceJpy,
      priceSource: priceSource,
      priceNote: priceNote,
      cat: cat,
      store: foundStore,
      storeName: String(out.storeName || out.store || '').trim().slice(0, 30),
      tip: String(out.tip || '').trim().slice(0, 160)
    };
  }

  /* ---------------------------------------------------------- ⑥ 🔎 이름으로 상품 찾기 (v1.12.0)
     상품 이름 글자만 Gemini에 보낸다 (사진 없음).
     · 1단계: google_search 그라운딩(검색)으로 원어 제품명·가격·구매처·설명·이미지 주소를 JSON으로 요청 (후보 모델 최대 3개)
     · 2단계: 검색 도구 미지원(400)·한도(429)·권한(403)·응답 없음 → 검색 없이 일반 지식으로 같은 JSON 요청 (source 'estimate')
     · 가격이 비어 있으면 searchProductPriceJpy → priceFromAiText 로 한 번 더 찾는다 (기존 r2 로직 재사용)
     · 응답 모양은 analyzeProductPhoto 와 같은 필드 (+ imageUrl · resultKind:'name' · query) → 결과 카드·담기를 그대로 재사용 */
  function isKeyErrorStatus(e) {
    const status = (e && e.status) || 0;
    const msg = String((e && (e.apiMsg || e.message)) || '');
    return status === 401 || (status === 400 && /api.?key|API_KEY|SERVICE_DISABLED|location is not supported|country/i.test(msg));
  }
  function normProductNameFields(out, text, source) {
    const o = out || {};
    const nameKo = String(o.nameKo || '').trim().slice(0, 80);
    const nameJa = String(o.nameJa || o.nameOrig || '').trim().slice(0, 80);
    let cat = String(o.cat || '').toLowerCase().replace(/[\u300c\u300d"'`\[\]]/g, '').trim();
    if (Object.prototype.hasOwnProperty.call(AI_CAT_ALIAS, cat)) cat = AI_CAT_ALIAS[cat];
    if (AI_PROD_CAT.indexOf(cat) < 0) cat = 'etc';
    const recRaw = String(o.recommend || '').toLowerCase().trim();
    const recommend = /(^|[^a-z])(no|not|avoid|false|0)([^a-z]|$)|비추|안 사|사지 마/.test(recRaw) ? 'no'
      : (/maybe|보통|상황|취향|depends/.test(recRaw) ? 'maybe' : 'yes');
    let priceJpy = normJpyNumber(o.priceJpy);
    if (priceJpy == null) priceJpy = priceFromAiText(text);
    let imageUrl = String(o.imageUrl || o.image_url || o.image || '').trim();
    imageUrl = imageUrl.replace(/[.,;)\]]+$/, '');
    if (!/^https:\/\/[^\s"'<>]+$/i.test(imageUrl) || imageUrl.length > 500) imageUrl = '';
    return {
      nameKo: nameKo,
      nameJa: nameJa,
      desc: String(o.desc || '').trim().slice(0, 320),
      purpose: String(o.purpose || '').trim().slice(0, 80),
      recommend: recommend,
      recommendWhy: String(o.recommendWhy || '').trim().slice(0, 140),
      priceJpy: priceJpy,
      priceSource: priceJpy != null ? (source === 'search' ? 'search' : 'estimate') : '',
      priceNote: '',
      cat: cat,
      store: String(o.store || o.storeName || '').trim().slice(0, 30),
      storeName: String(o.storeName || o.store || '').trim().slice(0, 30),
      tip: String(o.tip || '').trim().slice(0, 160),
      imageUrl: imageUrl
    };
  }
  async function finalizeNameResult(res, query) {
    if (res.priceJpy == null) {
      try {
        const found = await searchProductPriceJpy(res.nameJa || res.nameKo, res.nameKo || res.nameJa, res.store);
        if (found && found.priceJpy != null) {
          res.priceJpy = found.priceJpy;
          res.priceSource = found.source === 'estimate' ? 'estimate' : 'search';
          res.priceNote = '';
        } else {
          res.priceSource = '';
          res.priceNote = String((found && found.reason) || '가격 응답 없음').slice(0, 120);
        }
      } catch (e) { res.priceSource = ''; res.priceNote = '가격 찾기 오류'; }
    }
    res.resultKind = 'name';
    res.query = query;
    return res;
  }
  async function searchProductByName(query) {
    const q = String(query || '').trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!q) {
      const e = new Error('empty'); e.code = 'empty'; e.mode = 'name';
      throw finalize(e);
    }
    const key = apiKey();
    if (!key) {
      const e = new Error('먼저 설정(⚙️)에서 Gemini API 키를 넣어 주세요.');
      e.code = 'nokey';
      throw e;
    }
    let models = [];
    try { models = await candidateModels(key); } catch (e) { models = []; }
    if (!models || !models.length) models = MODEL_PREF.slice(0, 3);
    const maxTries = Math.min(models.length, 3);
    const searchPrompt = [
      '너는 일본 여행 쇼핑 도우미야. 사용자가 상품 이름만 적었어. Google 검색으로 실제 상품을 찾아 아래 JSON 객체 하나로만 답해 (설명·인사·마크다운 없이 JSON만).',
      '- 찾는 상품: "' + q + '"',
      '- nameKo: 정확한 한국어 제품명 (예: "샤론파스 40매")',
      '- nameJa: 일본어 공식 제품명 (원어 그대로, 예: "サロンパス 40枚")',
      '- desc: 한국어 설명 1~2문장 — 어떤 물건이고 무엇이 좋은지',
      '- purpose: 용도 한 줄 (예: "어깨·허리 결림 완화", "아이 간식")',
      '- recommend: 이 물건을 사는 걸 추천하는지 — "yes" | "maybe" | "no" 중 하나',
      '- recommendWhy: 추천·비추천 이유 한 줄',
      '- priceJpy: 일본 현지 일반 판매가(세금 포함 엔화 숫자만, 예: 748). 검색 결과에서 확인한 가격을 숫자만(쉼표·¥ 없이). 전혀 모르면 null.',
      '- cat: 이 제품을 사기 좋은 판매처 하나만 — kaldi(칼디) | donki(돈키호테) | drug(드럭스토어) | seven(세븐일레븐) | lawson(로손) | famima(패밀리마트) | muji(무인양품) | daiso(다이소) | standard(스탠다드 프로덕츠) | uniqlo(유니클로) | loft(로프트) | etc(기타)',
      '- store: 추천 구매처의 한국어 표준명 (예: 돈키호테, 마츠모토키요시, 다이소, 무인양품, 칼디, 세븐일레븐, 로손, 패밀리마트). 지점 이름(…점)은 빼고 매장 이름만.',
      '- storeName: store 와 같은 값(추천 구매처 한국어 표준명).',
      '- tip: 구매 팁 한 줄 (선택, 없으면 "")',
      '- imageUrl: 상품 사진이 공개로 바로 열리는 https:// 이미지 주소를 검색 결과에서 확실히 알 수 있을 때만 적어. 확실하지 않으면 빈 문자열 "" — 절대 지어내지 말 것.',
      '같은 이름의 상품이 여러 개면 가장 널리 알려진 대표 상품 하나를 골라. 확실하지 않은 값은 지어내지 말고 빈 문자열 또는 null 로 둬. 응답은 JSON 하나만.'
    ].join('\n');
    const plainPrompt = [
      '너는 일본 여행 쇼핑 도우미야. 인터넷 검색 없이 알고 있는 지식으로 아래 상품 이름의 제품 정보를 정리해 JSON 객체 하나로만 답해 (설명·마크다운 없이 JSON만).',
      '- 찾는 상품: "' + q + '"',
      '- nameKo: 정확한 한국어 제품명',
      '- nameJa: 일본어 공식 제품명 (원어 그대로)',
      '- desc: 한국어 설명 1~2문장',
      '- purpose: 용도 한 줄',
      '- recommend: "yes" | "maybe" | "no" 중 하나',
      '- recommendWhy: 추천·비추천 이유 한 줄',
      '- priceJpy: 일반적인 일본 현지 참고 판매가(세금 포함 엔화 숫자만). 전혀 가늠이 안 되면 null.',
      '- cat: kaldi | donki | drug | seven | lawson | famima | muji | daiso | standard | uniqlo | loft | etc 중 하나',
      '- store: 추천 구매처 한국어 표준명',
      '- storeName: store 와 같은 값',
      '- tip: 구매 팁 한 줄 (없으면 "")',
      '- imageUrl: 공개로 바로 열리는 https:// 상품 사진 주소를 확실히 알 때만. 모르면 빈 문자열 "" (지어내지 말 것).',
      '확실하지 않은 값은 지어내지 말고 빈 문자열 또는 null 로 둬. 응답은 JSON 하나만.'
    ].join('\n');
    const withTools = { json: false, tools: [{ google_search: {} }], temperature: 0.2, timeoutMs: 30000 };
    const plainOpts = { json: false, temperature: 0.2, timeoutMs: 25000 };
    const searchReason = [];
    const plainReason = [];
    let lastHttpErr = null;

    /* 단계 1 — google_search 그라운딩 검색 (최대 3개 후보 모델) */
    for (let i = 0; i < maxTries; i++) {
      const model = models[i];
      if (!model) continue;
      try {
        const out = await callOnce(model, key, [{ text: searchPrompt }], null, withTools);
        const text = (out && out.text) || '';
        const obj = extractJsonText(text);
        if (obj) {
          const res = normProductNameFields(obj, text, 'search');
          if (res.nameKo || res.nameJa) return await finalizeNameResult(res, q);
          searchReason.push('검색 응답에 상품명 없음');
          continue;
        }
        searchReason.push(text ? '검색 응답을 읽지 못함' : '검색 응답 없음');
      } catch (e) {
        if (isKeyErrorStatus(e)) throw finalize(e);
        const status = (e && e.status) || 0;
        if (status === 400) searchReason.push(isModelUnsupported(e) ? '검색 모델 없음(404)' : '검색 도구 미지원(400)');
        else if (isModelUnsupported(e)) searchReason.push('검색 모델 없음(404)');
        else if (status === 429) searchReason.push('검색 한도 초과(429)');
        else if (status === 403) searchReason.push('검색 권한 없음(403)');
        else if (status >= 500) searchReason.push('검색 서버 오류(' + status + ')');
        else if (status === 0) searchReason.push((e && (e.timedOut || e.name === 'AbortError')) ? '검색 시간 초과' : '인터넷 연결 안 됨');
        else searchReason.push('검색 실패(' + (status || '?') + ')');
        if (status) lastHttpErr = e;
      }
    }

    /* 단계 2 — 일반 지식 폴백 (검색 도구 없이, 최대 3개 모델) */
    for (let i = 0; i < maxTries; i++) {
      const model = models[i];
      if (!model) continue;
      try {
        const out2 = await callOnce(model, key, [{ text: plainPrompt }], null, plainOpts);
        const text2 = (out2 && out2.text) || '';
        const obj2 = extractJsonText(text2);
        if (obj2) {
          const res2 = normProductNameFields(obj2, text2, 'estimate');
          if (res2.nameKo || res2.nameJa) return await finalizeNameResult(res2, q);
          plainReason.push('예상 응답에 상품명 없음');
          continue;
        }
        plainReason.push(text2 ? '예상 응답을 읽지 못함' : '예상 응답 없음');
      } catch (e2) {
        if (isKeyErrorStatus(e2)) throw finalize(e2);
        const st2 = (e2 && e2.status) || 0;
        if (st2 === 429) plainReason.push('예상 한도 초과(429)');
        else if (st2 === 403) plainReason.push('예상 권한 없음(403)');
        else if (st2 === 404 || isModelUnsupported(e2)) plainReason.push('모델 없음(404)');
        else if (st2 >= 500) plainReason.push('예상 서버 오류(' + st2 + ')');
        else if (st2 === 0) plainReason.push((e2 && (e2.timedOut || e2.name === 'AbortError')) ? '예상 시간 초과' : '인터넷 연결 안 됨');
        else plainReason.push('예상 실패(' + (st2 || '?') + ')');
        if (st2) lastHttpErr = e2;
      }
    }

    /* 둘 다 실패 — HTTP 오류가 있으면 그 원인(키·한도 등)을 그대로 안내, 아니면 '못 찾음' */
    if (lastHttpErr && !isModelUnsupported(lastHttpErr) && !(lastHttpErr.status === 400 && /tool|google_search|function/i.test(String(lastHttpErr.apiMsg || '')))) throw finalize(lastHttpErr);
    const err = new Error('empty');
    err.code = 'empty';
    err.mode = 'name';
    err.apiMsg = searchReason.concat(plainReason).slice(0, 3).join(' / ');
    throw finalize(err);
  }

  /* ---------------------------------------------------------- ⑤ 📸 항공권 · 티켓 · 패스 이미지 자동 인식 (v1.9.0)
     항공권(왕복은 가는편·오는편 2개 이상) · 기차/버스표 · 교통패스 · 입장권/바우처 사진을
     한 번에 읽어 { passType, legs, tickets } 로 돌려준다. 사진은 버튼을 누른 그 순간에만 보낸다. */
  function aiPad2(n) { return String(n).padStart(2, '0'); }
  function aiValidYmd(y, m, d) {
    if (!(y >= 2000 && y <= 2100) || !(m >= 1 && m <= 12) || !(d >= 1 && d <= 31)) return '';
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return '';
    return y + '-' + aiPad2(m) + '-' + aiPad2(d);
  }
  function aiDayDiff(a, b) {
    const pa = /^(\d{4})-(\d{2})-(\d{2})$/.exec(a || ''), pb = /^(\d{4})-(\d{2})-(\d{2})$/.exec(b || '');
    if (!pa || !pb) return NaN;
    return (Date.UTC(+pb[1], +pb[2] - 1, +pb[3]) - Date.UTC(+pa[1], +pa[2] - 1, +pa[3])) / 86400000;
  }
  /* 연도 없이 읽힌 날짜(mm, dd)에 여행 기간에 가장 맞는 연도를 붙인다 (연말·연초 여행 대비) */
  function aiPickYear(mm, dd, ctx) {
    const c = ctx || {};
    const years = [];
    if (c.tripStart) years.push(+String(c.tripStart).slice(0, 4));
    if (c.tripEnd) years.push(+String(c.tripEnd).slice(0, 4));
    const curY = c.today ? +String(c.today).slice(0, 4) : new Date().getFullYear();
    years.push(curY, curY + 1);
    const uniq = years.filter((y, i) => y && years.indexOf(y) === i);
    if (c.tripStart) {
      const lo = c.tripStart, hi = c.tripEnd || c.tripStart;
      for (let i = 0; i < uniq.length; i++) {
        const iso = aiValidYmd(uniq[i], mm, dd);
        if (!iso) continue;
        const d1 = aiDayDiff(lo, iso), d2 = aiDayDiff(iso, hi);
        if (!isNaN(d1) && !isNaN(d2) && d1 >= -21 && d2 >= -21) return uniq[i];
      }
      return +String(lo).slice(0, 4);
    }
    return curY;
  }
  function aiNormDate(v, ctx) {
    const s = String(v || '').trim();
    if (!s) return '';
    let m = /(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})/.exec(s);
    if (m) return aiValidYmd(+m[1], +m[2], +m[3]);
    m = /^(\d{4})(\d{2})(\d{2})$/.exec(s);
    if (m) return aiValidYmd(+m[1], +m[2], +m[3]);
    m = /(?:^|[^\d])(\d{1,2})\s*[-./월]\s*(\d{1,2})(?:일)?(?!\d)/.exec(s);
    if (m) {
      const mm = +m[1], dd = +m[2];
      return aiValidYmd(aiPickYear(mm, dd, ctx), mm, dd);
    }
    return '';
  }
  function aiNormTime(v) {
    const s = String(v || '').trim();
    if (!s) return '';
    const lower = s.toLowerCase();
    const isPm = /(pm|p\.m|오후|저녁)/.test(lower);
    const isAm = /(am|a\.m|오전|아침)/.test(lower);
    let h = null, mi = 0;
    let m = /(\d{1,2})\s*[:.시]\s*(\d{1,2})?/.exec(lower);
    if (m) { h = +m[1]; mi = m[2] ? +m[2] : 0; }
    else {
      m = /^(\d{3,4})$/.exec(lower);
      if (m) { const d = m[1].padStart(4, '0'); h = +d.slice(0, 2); mi = +d.slice(2); }
    }
    if (h == null) return '';
    if (isPm && h < 12) h += 12;
    if (isAm && h === 12) h = 0;
    if (h < 0 || h > 23) return '';
    if (mi < 0 || mi > 59) mi = 0;
    return aiPad2(h) + ':' + aiPad2(mi);
  }
  function flattenPassImages(src) {
    const out = [];
    const arr = Array.isArray(src) ? src : (src ? [src] : []);
    arr.forEach((x) => {
      if (Array.isArray(x)) x.forEach((y) => { if (y) out.push(y); });
      else if (x) out.push(x);
    });
    return out;
  }
  async function analyzeTravelPass(opts) {
    const o = opts || {};
    const srcImgs = o.images || o.dataUrls || o.dataUrl || [];
    const urls = flattenPassImages(srcImgs);
    const imgParts = imageParts(urls);
    const photoCount = Math.max(1, Array.isArray(srcImgs) ? srcImgs.filter(Boolean).length : 1);
    const todayIso = new Date().toISOString().slice(0, 10);
    const ctx = {
      tripStart: /^\d{4}-\d{2}-\d{2}$/.test(String(o.tripStart || '')) ? o.tripStart : '',
      tripEnd: /^\d{4}-\d{2}-\d{2}$/.test(String(o.tripEnd || '')) ? o.tripEnd : '',
      today: todayIso
    };
    const tripSpan = ctx.tripStart ? (ctx.tripStart + (ctx.tripEnd && ctx.tripEnd !== ctx.tripStart ? ' ~ ' + ctx.tripEnd : '')) : '';
    const curY = todayIso.slice(0, 4);
    const prompt = [
      '너는 여행 항공권 · 탑승권 · 기차/버스 표 · 교통패스 · 입장권 · 바우처 · 예약 확인서 사진을 읽는 도우미야.',
      photoCount > 1 ? '지금 사진 ' + photoCount + '장은 같은 예약의 여러 장이거나 왕복 항공권의 가는편·오는편 사진이야. 사진마다 있는 탑승권·티켓을 빠짐없이 모두 읽어.' : '',
      '사진 속 글자(공항·역 이름, 날짜, 시각, 편명, 예약번호, 좌석, 티켓 이름)를 최대한 그대로 읽어. 글자가 작거나 흐려도 보이는 부분까지 읽으려고 해.',
      '아래 JSON 객체 하나만 답해.',
      '- passType: "flight" | "ticket" | "mixed" — 이동 구간이 있으면 flight(티켓도 함께 있으면 mixed), 이동 구간 없이 입장권·패스만 있으면 ticket.',
      '- legs: 항공 · 기차 · 버스 · 배 이동 구간 배열. 왕복권이면 가는편 · 오는편을 각각 하나씩 넣어 반드시 2개 이상이야. 한 장에 왕복이 함께 적혀 있으면 날짜·시간·편명이 다른 구간을 따로따로 뽑아.',
      '  각 원소: { kind: "flight"|"train"|"bus"|"ferry", label: "인천 → 도쿄(나리타)" 처럼 출발 → 도착 한국어 이름, depAirport: "인천", arrAirport: "나리타", date: "YYYY-MM-DD", depTime: "HH:MM", arrTime: "HH:MM", carrier: "대한항공", flightNo: "KE703", pnr: "예약번호", seat: "32A", memo: "터미널·게이트·수하물 등 짧은 메모", checkinUrl: "사진에 체크인 주소가 보이면 그 주소" }',
      '  · date: 연도가 없으면 ' + (tripSpan ? '여행 기간(' + tripSpan + ')' : '오늘(' + todayIso + ')') + '에 맞는 연도로. 그래도 모르면 ' + curY + '년.',
      '  · depTime / arrTime: 24시간제 HH:MM. 사진에 없으면 빈 문자열.',
      '  · pnr · seat · checkinUrl: 없으면 빈 문자열. flightNo 는 공백 없이 (예: KE703, 7C1102).',
      '- tickets: 항공권이 아닌 입장권 · 교통패스 · 바우처 · 숙소 확인서 · 기차패스 등. 각 원소: { title: "디즈니랜드 1일권", category: "ticket"|"pass"|"stay"|"etc", useDate: "YYYY-MM-DD", place: "장소·업체", code: "예약번호·바코드·주문번호", memo: "수량·이용 조건 등 짧은 메모" }',
      '  · useDate 연도 없으면 위와 같은 규칙. 패스처럼 날짜가 없으면 빈 문자열.',
      '- 항공권·탑승권은 tickets 에 넣지 말고 legs 에만 넣어. 교통패스(스카이라이너 왕복권 등)나 입장권은 tickets 에 넣어.',
      '- 확실하지 않은 값은 지어내지 말고 빈 문자열로 둬. legs 나 tickets 가 없으면 []. 응답은 JSON 하나만.'
    ].filter(Boolean).join('\n');
    const schema = {
      type: 'OBJECT',
      properties: {
        passType: { type: 'STRING' },
        legs: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              kind: { type: 'STRING' }, label: { type: 'STRING' },
              depAirport: { type: 'STRING' }, arrAirport: { type: 'STRING' },
              date: { type: 'STRING' }, depTime: { type: 'STRING' }, arrTime: { type: 'STRING' },
              carrier: { type: 'STRING' }, flightNo: { type: 'STRING' },
              pnr: { type: 'STRING' }, seat: { type: 'STRING' }, memo: { type: 'STRING' }, checkinUrl: { type: 'STRING' }
            },
            required: ['kind', 'label', 'depAirport', 'arrAirport', 'date', 'depTime', 'arrTime', 'carrier', 'flightNo', 'pnr', 'seat', 'memo']
          }
        },
        tickets: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              title: { type: 'STRING' }, category: { type: 'STRING' }, useDate: { type: 'STRING' },
              place: { type: 'STRING' }, code: { type: 'STRING' }, memo: { type: 'STRING' }
            },
            required: ['title', 'category', 'useDate', 'place', 'code', 'memo']
          }
        }
      },
      required: ['passType', 'legs', 'tickets']
    };
    const out = await callGemini(imgParts.concat([{ text: prompt }]), schema);
    const rawLegs = Array.isArray(out.legs) ? out.legs : [];
    const rawTickets = Array.isArray(out.tickets) ? out.tickets : [];
    const legKinds = ['flight', 'train', 'bus', 'ferry'];
    const legs = [];
    rawLegs.forEach((l) => {
      if (!l || typeof l !== 'object') return;
      const kindRaw = String(l.kind || '').toLowerCase().trim();
      const kind = legKinds.indexOf(kindRaw) >= 0 ? kindRaw : 'flight';
      const dep = String(l.depAirport || '').trim().slice(0, 30);
      const arr = String(l.arrAirport || '').trim().slice(0, 30);
      let label = String(l.label || '').trim().slice(0, 60);
      if (!label && (dep || arr)) label = [dep, arr].filter(Boolean).join(' → ');
      let ck = String(l.checkinUrl || '').trim();
      ck = /^https?:\/\//i.test(ck) ? ck.slice(0, 300) : '';
      const item = {
        kind: kind, label: label, depAirport: dep, arrAirport: arr,
        date: aiNormDate(l.date, ctx), depTime: aiNormTime(l.depTime), arrTime: aiNormTime(l.arrTime),
        carrier: String(l.carrier || '').trim().slice(0, 30),
        flightNo: String(l.flightNo || '').replace(/\s+/g, '').toUpperCase().slice(0, 16),
        pnr: String(l.pnr || '').trim().toUpperCase().slice(0, 20),
        seat: String(l.seat || '').trim().toUpperCase().slice(0, 12),
        memo: String(l.memo || '').trim().slice(0, 80),
        checkinUrl: ck
      };
      if (!item.label && !item.flightNo && !item.date && !item.depTime && !item.arrTime && !item.pnr) return;
      legs.push(item);
    });
    const catSet = ['ticket', 'pass', 'stay', 'etc'];
    const tickets = [];
    rawTickets.forEach((k) => {
      if (!k || typeof k !== 'object') return;
      const title = String(k.title || '').trim().slice(0, 60);
      const code = String(k.code || '').trim().slice(0, 40);
      const place = String(k.place || '').trim().slice(0, 40);
      const memo = String(k.memo || '').trim().slice(0, 80);
      const useDate = aiNormDate(k.useDate, ctx);
      let cat = String(k.category || '').toLowerCase().trim();
      if (catSet.indexOf(cat) < 0) cat = 'ticket';
      if (!title && !code && !place) return;
      tickets.push({ title: title || code || place || '티켓', category: cat, useDate: useDate, place: place, code: code, memo: memo });
    });
    let passType = String(out.passType || '').toLowerCase().trim();
    if (passType !== 'flight' && passType !== 'ticket' && passType !== 'mixed') passType = (legs.length && tickets.length) ? 'mixed' : (legs.length ? 'flight' : 'ticket');
    if (legs.length && tickets.length && passType === 'flight') passType = 'mixed';
    if (legs.length && !tickets.length) passType = 'flight';
    if (!legs.length && tickets.length) passType = 'ticket';
    if (!legs.length && !tickets.length) {
      const e = new Error('empty');
      e.code = 'empty';
      throw finalize(e);
    }
    return { passType: passType, legs: legs, tickets: tickets };
  }

  /* ---------------------------------------------------------- ③ 추천 일정 (v1.3.0)
     여행 조건·기존 일정·숙소 글자만 Gemini에 보내 추천 장소 JSON을 받아온다 (사진 없음) */
  function normTime(v, slot) {
    const s = String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
    let h = null, mi = 0;
    let m = /^(\d{1,2})\s*[:.]\s*(\d{2})/.exec(s);
    if (m) { h = +m[1]; mi = +m[2]; }
    else {
      m = /^(\d{1,2})\s*(?:시|:00|00)?/.exec(s);
      if (m) h = +m[1];
    }
    if (h == null) h = slot === '오전' ? 10 : slot === '저녁' ? 18 : 14;
    if (h < 12 && /pm|오후|저녁/.test(s)) h += 12;
    if (h === 12 && /am|오전/.test(s)) h = 0;
    if (h < 0 || h > 23) h = 10;
    if (mi < 0 || mi > 59) mi = 0;
    return String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0');
  }
  function slotOfTime(time) {
    const h = Number(String(time || '').slice(0, 2));
    if (!isFinite(h)) return '오후';
    if (h < 12) return '오전';
    if (h < 18) return '오후';
    return '저녁';
  }
  function recommendItinerary(opts) {
    const o = opts || {};
    const themes = (o.themes || []).join(', ') || '아이 동반';
    const days = Array.isArray(o.days) ? o.days : [];
    const dayList = days.map((d) => d.date + ' (' + (d.weekday || '') + ')' + (d.label ? ' ' + d.label : '')).join('\n');
    const existing = Array.isArray(o.existing) ? o.existing : [];
    const existingText = existing.length
      ? existing.map((x) => x.date + ' ' + (x.time || '') + ' ' + x.place + (x.memo ? ' — ' + x.memo : '')).join('\n')
      : '(아직 없음)';
    const stays = Array.isArray(o.stays) ? o.stays : [];
    const stayText = stays.length
      ? stays.map((x) => x.name + ' (' + x.checkIn + ' ~ ' + x.checkOut + (x.place ? ', ' + x.place : '') + (x.memo ? ', ' + x.memo : '') + ')').join('\n')
      : '(정해진 숙소 없음)';
    const prompt = [
      '너는 가족 여행 일정을 추천하는 여행 플래너야. 아래 조건에 맞춰 "실제로 있는" 장소만 추천해.',
      '',
      '[여행 조건]',
      '- 지역: ' + (o.region || ''),
      '- 시기: ' + (o.periodLabel || ''),
      '- 기간: ' + (o.start || '') + ' ~ ' + (o.end || ''),
      '- 테마: ' + themes,
      '- 인원: ' + (o.people || ''),
      '- 추가 요청: ' + (o.extra || '(없음)'),
      '',
      '[여행 날짜들 — 이 날짜만 사용]',
      dayList || '(없음)',
      '',
      '[이미 넣은 일정]',
      existingText,
      '',
      '[숙소]',
      stayText,
      '',
      o.includeExisting
        ? '위에 이미 넣은 일정은 빼고, 빈 시간대와 숙소 동선에 맞춰 추천해.'
        : '이미 넣은 일정은 참고만 하고, 빈 시간대와 숙소 동선에 맞춰 추천해.',
      '',
      '[규칙]',
      '- date 는 위 여행 날짜들 중 하나(YYYY-MM-DD)만.',
      '- 하루를 오전(09:00~11:59)·오후(12:00~17:59)·저녁(18:00~21:00)으로 나눠 빈 시간대에 맞는 시간(HH:MM 24시간)으로 하루 2~3곳, 모두 6~12곳.',
      '- place: 한국어 장소 이름(짧게, 25자 이내).',
      '- tags: 테마 중에서 고른 짧은 태그 1~2개(예: 실내, 맛집, 자연).',
      '- memo: 짧은 한국어 팁(예: 아이 메뉴 있어요, 예약 불필요). 25자 이내.',
      '- route: 숙소나 앞 장소에서의 이동·동선 한마디(예: 숙소(하카타)에서 20분).',
      '- 이모지는 넣지 말고, 확실한 실제 장소 위주로.',
      '- 응답은 JSON 하나만.'
    ].join('\n');
    const schema = {
      type: 'OBJECT',
      properties: {
        places: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              date: { type: 'STRING' },
              time: { type: 'STRING' },
              place: { type: 'STRING' },
              tags: { type: 'ARRAY', items: { type: 'STRING' } },
              memo: { type: 'STRING' },
              route: { type: 'STRING' }
            },
            required: ['date', 'time', 'place']
          }
        }
      },
      required: ['places']
    };
    return callGemini([{ text: prompt }], schema, { temperature: 0.55 }).then((out) => {
      const raw = out && Array.isArray(out.places) ? out.places : [];
      const dayDates = days.map((d) => d.date);
      const byMmdd = {};
      dayDates.forEach((d) => { byMmdd[String(d).slice(5, 7) + String(d).slice(8, 10)] = d; });
      const seen = new Set();
      const list = [];
      raw.forEach((r) => {
        if (!r || typeof r !== 'object') return;
        let date = String(r.date || '').trim();
        if (dayDates.indexOf(date) < 0) {
          const m = /(\d{4})[-./](\d{1,2})[-./](\d{1,2})/.exec(date) || /(\d{1,2})[-./](\d{1,2})/.exec(date);
          if (m) {
            const mm = String(m.length === 4 ? m[2] : m[1]).padStart(2, '0');
            const dd = String(m.length === 4 ? m[3] : m[2]).padStart(2, '0');
            date = byMmdd[mm + dd] || '';
          } else date = '';
        }
        if (!date) return;
        const place = String(r.place || '').trim().slice(0, 40);
        if (!place) return;
        const time = normTime(r.time, String(r.slot || ''));
        const key = date + '|' + place;
        if (seen.has(key)) return;
        seen.add(key);
        const tags = (Array.isArray(r.tags) ? r.tags : (r.tags ? [r.tags] : []))
          .map((x) => String(x || '').trim()).filter(Boolean).slice(0, 2);
        list.push({
          date: date, time: time, slot: slotOfTime(time), place: place,
          tags: tags, memo: String(r.memo || '').trim().slice(0, 60), route: String(r.route || '').trim().slice(0, 60)
        });
      });
      list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
      return list.slice(0, 14);
    });
  }

  FT.AI = {
    hasKey: hasKey,
    listModels: listModels,
    analyzeShoppingCapture: analyzeShoppingCapture,
    analyzeProductPhoto: analyzeProductPhoto,
    searchProductByName: searchProductByName,
    priceFromAiText: priceFromAiText,
    searchProductPriceJpy: searchProductPriceJpy,
    recognizeReceipt: recognizeReceipt,
    analyzeTravelPass: analyzeTravelPass,
    recommendItinerary: recommendItinerary,
    aiErrText: aiErrText,
    extractJsonText: extractJsonText
  };
})(window.FT = window.FT || {});
