/* ============================================================
   ai.js — 사용자가 직접 누르는 버튼에서만 쓰는 Gemini 호출

     ① 📷 쇼핑 캡쳐 올리기 (Gemini 분석)
     ② 📷 영수증 인식 (Gemini)
     ③ ✨ 추천 일정 찾아보기 (Gemini · v1.3.0)

   · 가족 여행 사진은 이 파일을 절대 거치지 않는다 (호출 경로 없음)
   · 사용자가 그 자리에서 고른 이미지 1장만, 버튼을 누른 그 순간에 보낸다
   · 추천 일정은 여행 조건·일정 글자만 보낸다 (사진·원본은 보내지 않는다)
   · API 키는 이 기기의 localStorage 에만 있고, 저장된 사진·원본은 보내지 않는다
   ============================================================ */
(function (FT) {
  'use strict';

  const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models/';
  const LIST_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';
  const MODELS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'];
  let modelCache = null;

  function apiKey() {
    const s = FT.Store.getSettings();
    return String((s && s.geminiKey) || '').trim();
  }
  function hasKey() { return !!apiKey(); }

  /* v1.3.0 — 동적 모델 조회: 이 키로 지금 쓸 수 있는 generateContent 모델을 받아와
     flash 계열 → 안정(stable) 모델 순으로 고른다. 실패하면 기본 목록을 그대로 쓴다. */
  function modelScore(n) {
    let s = 0;
    if (/gemini[- ]?2\.5[- ]?flash(?![- ]?lite)/i.test(n)) s += 100;
    if (/gemini[- ]?2\.0[- ]?flash(?![- ]?lite)/i.test(n)) s += 80;
    if (/flash/i.test(n)) s += 40;
    if (/lite/i.test(n)) s -= 10;
    if (/latest/i.test(n)) s += 12;
    if (/preview|exp|thinking|image|tts|audio|embedding|learnlm/i.test(n)) s -= 80;
    return s;
  }
  async function listModels(key) {
    if (modelCache && Date.now() - modelCache.at < 10 * 60 * 1000) return modelCache.names;
    try {
      const res = await fetch(LIST_ENDPOINT + '?key=' + encodeURIComponent(key) + '&pageSize=1000');
      if (!res.ok) return null;
      const data = await res.json();
      const names = (data && Array.isArray(data.models) ? data.models : [])
        .filter((m) => m && Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.indexOf('generateContent') >= 0)
        .map((m) => String(m.name || '').replace(/^models\//, ''))
        .filter((n) => /^gemini/i.test(n));
      if (!names.length) return null;
      names.sort((a, b) => modelScore(b) - modelScore(a));
      modelCache = { at: Date.now(), names: names };
      return names;
    } catch (e) { return null; }
  }
  async function candidateModels(key) {
    const dyn = await listModels(key);
    const out = [];
    const add = (n) => { if (n && out.indexOf(n) < 0) out.push(n); };
    if (dyn) dyn.slice(0, 4).forEach(add);
    MODELS.forEach(add);
    return out.slice(0, 6);
  }

  function friendly(status, detail) {
    const d = String(detail || '');
    if (status === 400 && /API key not valid|API_KEY_INVALID/i.test(d)) return 'Gemini API 키가 맞지 않아요. 설정(⚙️)에서 다시 확인해 주세요.';
    if (status === 403) return 'Gemini API 키 권한을 확인해 주세요 (Google AI Studio에서 키·API 사용 설정).';
    if (status === 429) return 'Gemini 무료 한도를 잠시 넘었어요. 조금 뒤 다시 해 보세요.';
    if (status === 0) return '인터넷에 연결하지 못했어요. 연결을 확인해 주세요.';
    return 'Gemini가 답하지 못했어요' + (status ? ' (' + status + ')' : '') + (d ? ' — ' + d.slice(0, 120) : '');
  }

  async function callOnce(model, key, parts, schema, temperature) {
    let res;
    try {
      res = await fetch(ENDPOINT + model + ':generateContent?key=' + encodeURIComponent(key), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: parts }],
          generationConfig: {
            temperature: temperature == null ? 0.1 : temperature,
            responseMimeType: 'application/json',
            responseSchema: schema
          }
        })
      });
    } catch (e) {
      const err = new Error(friendly(0, e && e.message));
      err.status = 0;
      throw err;
    }
    const raw = await res.text();
    let data = null;
    try { data = JSON.parse(raw); } catch (e) { data = null; }
    if (!res.ok) {
      const detail = data && data.error ? data.error.message : raw;
      const err = new Error(friendly(res.status, detail));
      err.status = res.status;
      throw err;
    }
    const cand = data && data.candidates && data.candidates[0];
    const text = cand && cand.content && cand.content.parts ? cand.content.parts.map((p) => p.text || '').join('') : '';
    return text || '';
  }

  /* v1.3.0 — 동적 모델 목록 + 404(모델 없음)·429(한도) 폴백 */
  async function callGemini(parts, schema, opts) {
    const key = apiKey();
    if (!key) throw new Error('먼저 설정(⚙️)에서 Gemini API 키를 넣어 주세요.');
    const models = await candidateModels(key);
    let lastErr = null;
    for (let i = 0; i < models.length; i++) {
      try {
        const text = await callOnce(models[i], key, parts, schema, opts && opts.temperature);
        return extractJson(text);
      } catch (e) {
        lastErr = e;
        if (e.status === 404) continue;
        if (e.status === 400 && /not found|not supported/i.test(e.message || '')) continue;
        if (e.status === 429) continue; // 무료 한도를 넘은 모델은 건너뛰고 다음 모델로
        if (e.status === 503 || e.status === 500) continue; // 잠깐 바쁜 모델도 건너뛴다
        throw e;
      }
    }
    throw lastErr || new Error('Gemini 모델을 찾지 못했어요');
  }

  function extractJson(text) {
    let t = String(text || '').trim();
    t = t.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
    try { return JSON.parse(t); } catch (e) { /* fallthrough */ }
    const a = t.indexOf('{');
    const b = t.lastIndexOf('}');
    if (a >= 0 && b > a) {
      try { return JSON.parse(t.slice(a, b + 1)); } catch (e2) { /* fallthrough */ }
    }
    throw new Error('Gemini의 답을 읽지 못했어요. 다시 한 번 해 보세요.');
  }

  function splitDataUrl(dataUrl) {
    const s = String(dataUrl || '');
    const i = s.indexOf(',');
    const m = /^data:([^;]+);base64,/.exec(s);
    return { mime: m ? m[1] : 'image/jpeg', base64: i >= 0 ? s.slice(i + 1) : s };
  }

  /* ---------------------------------------------------------- ① 쇼핑 캡쳐 분석 */
  async function analyzeShoppingCapture(opts) {
    const img = splitDataUrl(opts.dataUrl);
    const domestic = opts.tripKind === 'domestic';
    const storeHint = opts.store ? String(opts.store) : '';
    const prompt = [
      '너는 여행 쇼핑 캡처(상품 페이지·매장 사진·가격표)에서 상품 정보를 뽑는 도우미야.',
      '이미지에 보이는 대표 상품 하나에 대해 아래 JSON만 답해.',
      domestic
        ? '- 국내 여행이야: nameKo(우리말 상품명)만 채우고 nameOrig 는 빈 문자열로 둬.'
        : '- nameOrig: 이미지에 적힌 상품명 그대로(원문 언어, 번역하지 말 것). 한국어면 빈 문자열.',
      '- nameKo: 자연스럽고 짧은 한국어 상품명(예: "피카츄 키링").',
      '- price: 숫자만(쉼표·통화기호 없이). 이미지에 없으면 null.',
      '- currency: ISO 통화 코드(JPY, KRW, USD, EUR, CNY, TWD, THB, VND, HKD, SGD, GBP, AUD, PHP). 이미지에 통화 표시가 없으면 상품 언어·가게 이름으로 추정' + (domestic ? ' (국내 여행이면 KRW)' : '') + '.',
      '- store: 이미지에서 확인되는 구매처 이름(한국어로 알 수 있으면 한국어). 없으면 빈 문자열' + (storeHint ? ' (지금 보고 있는 구매처 힌트: ' + storeHint + ')' : '') + '.',
      '- memo: 상품의 짧은 특징 한 줄(선택, 없으면 빈 문자열).',
      '이미지에 상품이 여러 개면 가장 크게 보이는 하나만 골라.'
    ].join('\n');
    const schema = {
      type: 'OBJECT',
      properties: {
        nameOrig: { type: 'STRING' },
        nameKo: { type: 'STRING' },
        price: { type: 'NUMBER', nullable: true },
        currency: { type: 'STRING' },
        store: { type: 'STRING' },
        memo: { type: 'STRING' }
      },
      required: ['nameOrig', 'nameKo', 'currency', 'store']
    };
    const out = await callGemini([
      { inlineData: { mimeType: img.mime, data: img.base64 } },
      { text: prompt }
    ], schema);
    return {
      nameOrig: domestic ? '' : String(out.nameOrig || '').trim(),
      nameKo: String(out.nameKo || out.nameOrig || '').trim(),
      price: (out.price === null || out.price === undefined || out.price === '') ? null : (Number(out.price) || null),
      currency: String(out.currency || (domestic ? 'KRW' : 'JPY')).trim().toUpperCase().slice(0, 4),
      store: String(out.store || '').trim(),
      memo: String(out.memo || '').trim()
    };
  }

  /* ---------------------------------------------------------- ② 영수증 인식 */
  async function recognizeReceipt(opts) {
    const img = splitDataUrl(opts.dataUrl);
    const year = opts.tripYear || new Date().getFullYear();
    const cats = (opts.categories || ['식비', '교통', '숙소', '입장료']).join(', ');
    const prompt = [
      '너는 여행 영수증·계산서 사진을 읽는 도우미야. 영수증 1장에서 아래 JSON만 뽑아.',
      '- date: 영수증 날짜를 YYYY-MM-DD 로. 연도가 안 보이면 ' + year + '년으로. 못 읽으면 빈 문자열.',
      '- store: 가게·식당 이름(알 수 있으면 한국어로).',
      '- currency: ISO 통화 코드(JPY, KRW, USD, EUR, CNY, TWD, THB, VND, HKD, SGD, GBP, AUD, PHP) — 영수증의 통화 표시(¥, 円, ₩, $ 등)를 보고 정해.',
      '- total: 최종 결제 합계 금액(숫자만, 세금 포함 총액).',
      '- category: ' + cats + ', 기타 중 가장 알맞은 것 하나.',
      '- memo: 짧은 한국어 메모(예: "돈카츠 저녁", "공항 편의점").'
    ].join('\n');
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
    const out = await callGemini([
      { inlineData: { mimeType: img.mime, data: img.base64 } },
      { text: prompt }
    ], schema);
    return {
      date: /^\d{4}-\d{2}-\d{2}$/.test(String(out.date || '')) ? out.date : '',
      store: String(out.store || '').trim(),
      currency: String(out.currency || 'JPY').trim().toUpperCase().slice(0, 4),
      total: (out.total === null || out.total === undefined || out.total === '') ? null : (Number(out.total) || null),
      category: String(out.category || '').trim(),
      memo: String(out.memo || '').trim()
    };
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
    recognizeReceipt: recognizeReceipt,
    recommendItinerary: recommendItinerary
  };
})(window.FT = window.FT || {});
