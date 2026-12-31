/* ============================================================
   sync.js — 가족 공유용 구글 드라이브 텍스트 동기화 (Apps Script)

   · 같은 URL + 가족 코드를 넣은 가족 모두가 같은 기록을 본다
   · 오직 사용자의 구글 드라이브(가족여행_백업)와만 이야기한다
   · 앱 설정(API 키·가족 코드)은 드라이브로 보내지 않는다
   · 연결이 없어도 앱은 localStorage 로 100% 동작한다
   · v1.4.0-r2: Apps Script 콜드 스타트·느린 응답을 넉넉히 기다리도록 타임아웃 확대
     (health 25초 · push/pull 35초) · 타임아웃(AbortError)은 영어 원문 대신 쉬운 안내로 바꿔 보여 준다
   · v1.5.0: trip.flights(✈️ 항공·교통) · trip.currency(기본 통화)도 다른 여행 기록과 함께
     trip 객체를 통째로 옮기므로 그대로 동기화된다 (불러올 때 store.ensureTrip 이 모양을 맞춘다)
   · v1.12.0: 🛍️ 쇼핑 사진(captures IndexedDB)도 같은 드라이브(「가족여행_백업」/사진/캡처)로 동기화
     · uploadCapture(최대 640px JPEG 0.72로 가벼운 압축 · 보통 30~60KB) · getCapture · deleteCapture · listCaptures
     · 기존 IndexedDB 사진 중 드라이브 표시(driveAt)가 없는 사진은 다음 동기화 때 자동 업로드(마이그레이션)
     · 다른 기기에서 state 를 받을 때 captureId 사진이 이 기기에 없으면 드라이브에서 자동으로 내려받아 카드에 바로 표시
     · 쇼핑 항목/여행을 지우면 captureId 를 삭제 대기열(capDelQueue)에 넣어 드라이브에서도 정리 · 하루 지난 고아 파일은 가끔 정리
     · 예전 Apps Script(unknown_action)면 사진 동기화만 조용히 쉬고 텍스트 동기화는 그대로 동작(우아한 폴백)
   ============================================================ */
(function (FT) {
  'use strict';

  let pushTimer = null;
  let pushing = false;
  let status = { state: 'off', message: '', at: 0 };

  function cfg() {
    const s = FT.Store.getSettings();
    return {
      url: String(s.appsUrl || '').trim().replace(/[?#].*$/, '').replace(/\/+$/, ''),
      code: String(s.familyCode || '').trim()
    };
  }
  function isConfigured() {
    const c = cfg();
    return !!(c.url && c.code);
  }
  function getStatus() { return status; }
  function setStatus(state, message) {
    status = { state: state, message: message || '', at: Date.now() };
    if (FT.Store.getSettings) FT.Store.setSettings({ syncState: state });
  }

  function errText(data) {
    const code = data && data.error;
    if (code === 'unauthorized') return '가족 코드가 맞지 않아요 (Apps Script의 FAMILY_CODE 확인)';
    if (code === 'unknown_action') return '웹 앱이 이 기능을 모릅니다 — famtrip Apps Script를 새로 배포해 주세요';
    if (code === 'not_found') return '드라이브에 아직 저장된 기록이 없어요';
    if (code === 'no_sheet') return '가계부 시트를 찾을 수 없어요 — 설정의 시트 주소나 배포 위치를 확인해 주세요';
    if (code === 'no_sheet_permission') return '가계부 시트에 접근할 수 없어요 — 시트를 연 상태에서 스크립트를 배포해 주세요';
    return '드라이브 오류' + (code ? ' — ' + code : '');
  }

  async function parseRes(res) {
    const raw = await res.text();
    if (!res.ok) {
      if (/<html/i.test(raw)) throw new Error('웹 앱이 HTML로 답했어요 — 배포 주소와 접근 권한(모든 사용자)을 확인해 주세요');
      throw new Error('드라이브 서버 오류 (' + res.status + ')');
    }
    let data = null;
    try { data = JSON.parse(raw); } catch (e) { data = null; }
    if (!data) {
      if (/<html/i.test(raw)) throw new Error('웹 앱이 HTML로 답했어요 — 배포 주소와 접근 권한(모든 사용자)을 확인해 주세요');
      throw new Error('웹 앱의 답을 읽지 못했어요');
    }
    return data;
  }
  const TIMEOUT_TEXT = '서버 응답이 지연되고 있어요 · 잠시 후 다시 한 번 눌러 주세요';
  function niceError(e) {
    const m = (e && e.message) ? e.message : String(e);
    const name = (e && e.name) || '';
    if (isOfflineError(e)) return '오프라인 저장됨 — 인터넷이 연결되면 다시 확인할 수 있어요';
    /* AbortController 타임아웃(DOMException 'signal is aborted without reason')을 그대로 보여 주지 않는다 */
    if (name === 'AbortError' || /AbortError|aborted|signal is aborted|The operation was aborted/i.test(m)) return TIMEOUT_TEXT;
    if (/Failed to fetch|NetworkError|Load failed|ERR_/i.test(m)) return '인터넷 연결과 웹 앱 주소를 확인해 주세요';
    return m;
  }
  /** 인터넷이 끊겨서 드라이브에 못 보내는 상황인지 (오류 대신 '오프라인 저장됨'으로 차분하게 표시) */
  function isOffline() { return typeof navigator !== 'undefined' && navigator.onLine === false; }
  function isOfflineError(e) {
    if (isOffline()) return true;
    const m = (e && e.message) ? e.message : String(e || '');
    return /Failed to fetch|NetworkError|Load failed|ERR_INTERNET_DISCONNECTED|ERR_NETWORK|ERR_CONNECTION/i.test(m);
  }

  async function getJson(params, timeoutMs) {
    const c = cfg();
    if (!c.url || !c.code) throw new Error('설정(⚙️)에서 Apps Script 주소와 가족 코드를 먼저 넣어 주세요.');
    if (isOffline()) throw new Error('오프라인 저장됨 — 인터넷이 연결되면 다시 확인할 수 있어요');
    const q = Object.assign({ code: c.code }, params || {});
    const qs = Object.keys(q).map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(q[k])).join('&');
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timedOut = false;
    const timer = ctrl ? setTimeout(() => { timedOut = true; try { ctrl.abort(); } catch (e) { /* ignore */ } }, timeoutMs || 30000) : null;
    let res;
    try {
      res = await fetch(c.url + '?' + qs, { method: 'GET', cache: 'no-store', redirect: 'follow', signal: ctrl ? ctrl.signal : undefined });
    } catch (e) {
      if (timer) clearTimeout(timer);
      if (timedOut) throw new Error(TIMEOUT_TEXT);
      throw new Error(niceError(e));
    }
    if (timer) clearTimeout(timer);
    const data = await parseRes(res);
    if (data.ok === false) {
      const err = new Error(errText(data));
      err.code = String(data.error || '');
      err.data = data;
      throw err;
    }
    return data;
  }

  async function postJson(body, timeoutMs) {
    const c = cfg();
    if (!c.url || !c.code) throw new Error('설정(⚙️)에서 Apps Script 주소와 가족 코드를 먼저 넣어 주세요.');
    if (isOffline()) throw new Error('오프라인 저장됨 — 인터넷이 연결되면 다시 확인할 수 있어요');
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timedOut = false;
    const timer = ctrl ? setTimeout(() => { timedOut = true; try { ctrl.abort(); } catch (e) { /* ignore */ } }, timeoutMs || 35000) : null;
    let res;
    try {
      res = await fetch(c.url, {
        method: 'POST',
        redirect: 'follow',
        // text/plain 이라 CORS 미리보내기(OPTIONS) 없이 Apps Script 로 바로 간다
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(Object.assign({ code: c.code, app: 'family-travel' }, body || {})),
        signal: ctrl ? ctrl.signal : undefined
      });
    } catch (e) {
      if (timer) clearTimeout(timer);
      if (timedOut) throw new Error(TIMEOUT_TEXT);
      throw new Error(niceError(e));
    }
    if (timer) clearTimeout(timer);
    const data = await parseRes(res);
    if (data.ok === false) {
      const err = new Error(errText(data));
      err.code = String(data.error || '');
      err.data = data;
      throw err;
    }
    return data;
  }

  async function health() {
    const data = await getJson({ action: 'health' }, 25000);
    /* v1.12.0 — 새 Apps Script(캡처 동기화 지원)면 capabilities 표시로 판단 */
    if (data && data.captures === true) markCapOk();
    else if (data && data.version) markCapUnsupported();
    setStatus('ok', '연결됐어요');
    return data;
  }

  function payloadState() {
    const st = FT.Store.realState();
    return { v: 1, trips: st.trips, currentTripId: st.currentTripId, updatedAt: st.updatedAt };
  }

  async function pushNow(opts) {
    if (!isConfigured()) return { ok: false, error: 'not_configured' };
    if (FT.Store.isDemo()) return { ok: false, error: 'demo' };
    // 오프라인이면 서버를 부르지 않고 기기에만 저장된 상태로 둔다 (에러 아님)
    if (isOffline()) { setStatus('offline', '오프라인 저장됨'); return { ok: false, error: 'offline' }; }
    const st = FT.Store.realState();
    if (!st.trips.length) return { ok: false, error: 'empty' };
    if (pushing) return { ok: false, error: 'busy' };
    pushing = true;
    setStatus('pushing', '드라이브로 보내는 중…');
    try {
      const settings = FT.Store.getSettings();
      const data = await postJson({
        action: 'family_save',
        device: settings.deviceId || '',
        updatedAt: st.updatedAt || Date.now(),
        state: payloadState()
      });
      FT.Store.setSettings({ lastSyncAt: Date.now(), lastRev: Number(data.rev || 0) });
      setStatus('ok', '드라이브에 저장했어요');
      /* v1.12.0 — 텍스트 저장이 끝나면 쇼핑 사진도 이어서 동기화 (사진이 실패해도 텍스트 저장은 성공) */
      try { await syncCaptures({ gc: true }); } catch (e) { /* 사진 동기화는 다음에 */ }
      if (opts && opts.silent !== true && FT.App && FT.App.refreshIfSettingsOpen) FT.App.refreshIfSettingsOpen();
      return { ok: true, rev: data.rev, updatedAt: data.updatedAt };
    } catch (e) {
      if (isOfflineError(e)) {
        setStatus('offline', '오프라인 저장됨');
        if (opts && opts.silent !== true && FT.App && FT.App.refreshIfSettingsOpen) FT.App.refreshIfSettingsOpen();
        return { ok: false, error: 'offline' };
      }
      setStatus('error', e.message || String(e));
      return { ok: false, error: e.message || String(e) };
    } finally {
      pushing = false;
    }
  }

  async function pullNow() {
    if (!isConfigured()) throw new Error('설정(⚙️)에서 Apps Script 주소와 가족 코드를 먼저 넣어 주세요.');
    const data = await getJson({ action: 'family_load' }, 35000);
    if (!data.exists || !data.state) return { ok: true, exists: false };
    return { ok: true, exists: true, rev: data.rev, updatedAt: data.updatedAt, state: data.state };
  }

  function schedulePush() {
    if (!isConfigured() || FT.Store.isDemo() || isOffline()) return;
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
      pushTimer = null;
      if (!FT.Store.isDemo() && isConfigured()) pushNow({ silent: true });
    }, 3000);
  }

  async function checkRemoteNewer() {
    if (!isConfigured()) return null;
    if (isOffline()) { setStatus('offline', '오프라인 저장됨'); return null; }
    try {
      const r = await pullNow();
      if (!r.exists) return null;
      const local = FT.Store.realState();
      const remoteAt = Number(r.updatedAt || (r.state && r.state.updatedAt) || 0);
      if (remoteAt > Number(local.updatedAt || 0) + 1500) return r;
      return null;
    } catch (e) {
      if (isOfflineError(e)) setStatus('offline', '오프라인 저장됨');
      else setStatus('error', e.message || String(e));
      return null;
    }
  }

  /* 오프라인이 되면 차분한 '오프라인 저장됨' 상태로, 인터넷이 돌아오면 밀린 기록을 다시 보낸다 */
  if (typeof window !== 'undefined') {
    window.addEventListener('offline', () => {
      if (isConfigured() && !FT.Store.isDemo()) setStatus('offline', '오프라인 저장됨');
    });
    window.addEventListener('online', () => {
      if (isConfigured() && !FT.Store.isDemo()) schedulePush();
    });
  }

  /* ============================================================ v1.12.0 🛍️ 쇼핑 사진(캡처) 드라이브 동기화
     · 텍스트(state)는 family_save 로 · 사진은 uploadCapture / getCapture / deleteCapture / listCaptures 로
     · 예전 Apps Script 는 capture 액션에 { ok:false, error:'unknown_action' } 를 돌려준다 → capSync:'unsupported' 로 표시하고
       사진 동기화만 조용히 쉰다 (텍스트 동기화는 전혀 영향 없음). 10분에 한 번 가볍게 다시 확인해 새 배포를 자동으로 알아챈다 */
  const CAP_ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
  const CAP_PROBE_GAP = 10 * 60 * 1000;
  const CAP_GC_GAP = 6 * 60 * 60 * 1000;
  const CAP_ORPHAN_AGE = 24 * 60 * 60 * 1000;
  const CAP_MAX_DIM = 640;
  const CAP_QUALITY = 0.72;
  let capSyncPromise = null;
  const capMissSeen = new Set();   // 이번 세션에 드라이브에도 없는 걸로 확인한 captureId (반복 요청 방지)

  function capSyncState() { return String(FT.Store.getSettings().capSync || ''); }
  function isCapUnsupported() { return capSyncState() === 'unsupported'; }
  function markCapUnsupported() {
    if (capSyncState() !== 'unsupported') FT.Store.setSettings({ capSync: 'unsupported', capProbeAt: Date.now() });
  }
  function markCapOk() {
    if (capSyncState() !== 'ok') FT.Store.setSettings({ capSync: 'ok' });
  }
  function capProbeDue() {
    return (Date.now() - Number(FT.Store.getSettings().capProbeAt || 0)) > CAP_PROBE_GAP;
  }

  function clearCaptureMissCache() { capMissSeen.clear(); }

  /** 현재 기록(real)의 쇼핑 항목들이 참조하는 captureId 목록 */
  function referencedCaptureIds(st) {
    const state = st || FT.Store.realState();
    const ids = [];
    const seen = {};
    ((state && state.trips) || []).forEach((t) => {
      (t.shopping || []).forEach((s) => {
        const id = s && s.captureId ? String(s.captureId) : '';
        if (id && CAP_ID_RE.test(id) && !seen[id]) { seen[id] = true; ids.push(id); }
      });
    });
    return ids;
  }

  /** 로컬 캡처 1장을 가볍게 줄여 드라이브에 올리고 driveAt 표시를 남긴다 */
  async function uploadCaptureNow(captureId, tripId) {
    if (isCapUnsupported()) return { ok: false, error: 'unsupported' };
    const id = String(captureId || '').trim();
    if (!CAP_ID_RE.test(id)) return { ok: false, error: 'bad_id' };
    const rec = await FT.Photos.getCaptureRecord(id);
    if (!rec || !rec.dataUrl) return { ok: false, error: 'no_local' };
    let packed;
    try { packed = await FT.Photos.shrinkDataUrl(rec.dataUrl, CAP_MAX_DIM, CAP_QUALITY); }
    catch (e) { return { ok: false, error: 'shrink_failed' }; }
    const data = await postJson({
      action: 'uploadCapture', captureId: id, tripId: tripId || rec.tripId || '',
      mime: packed.mime, w: packed.w, h: packed.h, kb: packed.kb, dataBase64: packed.base64
    }, 60000);
    await FT.Photos.patchCapture(id, {
      driveAt: Date.now(), driveKb: packed.kb, driveW: packed.w, driveH: packed.h, driveFileId: String(data.fileId || '')
    });
    capMissSeen.delete(id);
    markCapOk();
    return { ok: true, fileId: data.fileId, kb: packed.kb, existed: !!data.existed };
  }

  /** 드라이브에서 캡처 1장을 내려받아 IndexedDB 에 채운다 (없으면 null) */
  async function fetchCaptureNow(captureId, tripId) {
    if (isCapUnsupported()) return null;
    const id = String(captureId || '').trim();
    if (!CAP_ID_RE.test(id)) return null;
    const data = await getJson({ action: 'getCapture', captureId: id }, 25000);
    if (!data || !data.exists || !data.dataBase64) { capMissSeen.add(id); return null; }
    const mime = /^image\//i.test(String(data.mime || '')) ? data.mime : 'image/jpeg';
    const dataUrl = 'data:' + mime + ';base64,' + data.dataBase64;
    await FT.Photos.putCapture(id, dataUrl, tripId || '', {
      driveAt: Date.now(), driveFileId: String(data.fileId || ''), driveKb: Math.round(dataUrl.length * 3 / 4 / 1024)
    });
    capMissSeen.delete(id);
    markCapOk();
    return dataUrl;
  }

  /** 이 여행의 쇼핑 사진 중 이 기기에 없는 사진만 드라이브에서 내려받는다 (photos.preload 가 부른다) */
  async function ensureCapturesForTrip(trip) {
    if (!trip || FT.Store.isDemo()) return 0;
    if (!isConfigured() || isOffline()) return 0;
    if (isCapUnsupported() && !capProbeDue()) return 0;
    const ids = [];
    (trip.shopping || []).forEach((s) => {
      const id = s && s.captureId ? String(s.captureId) : '';
      if (id && CAP_ID_RE.test(id)) ids.push(id);
    });
    let got = 0;
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      try {
        if (await FT.Photos.getCapture(id)) continue;
        if (capMissSeen.has(id)) continue;
        const dl = await fetchCaptureNow(id, trip.id);
        if (dl) got++;
      } catch (e) {
        if (e && e.code === 'unknown_action') { markCapUnsupported(); break; }
        if (isOfflineError(e)) break;
        /* 그 밖의 일시 오류는 조용히 넘어간다 (사진이 없어도 앱은 그대로) */
      }
    }
    if (got > 0) markCapOk();
    return got;
  }

  /** 삭제 대기열(capDelQueue)에 captureId 들을 넣고 바로 한 번 정리해 본다 */
  function queueCaptureDeletes(ids) {
    const list = (Array.isArray(ids) ? ids : [ids]).map((x) => String(x || '').trim()).filter((x) => CAP_ID_RE.test(x));
    if (!list.length) return;
    const cur = (FT.Store.getSettings().capDelQueue || []).slice();
    let changed = false;
    list.forEach((id) => { if (cur.indexOf(id) < 0) { cur.push(id); changed = true; } });
    if (changed) FT.Store.setSettings({ capDelQueue: cur });
    if (isConfigured() && !FT.Store.isDemo() && !isOffline() && !isCapUnsupported()) {
      setTimeout(() => { flushCaptureDeletes().catch(() => {}); }, 60);
    }
  }

  async function flushCaptureDeletes() {
    const q = (FT.Store.getSettings().capDelQueue || []).slice();
    if (!q.length) return 0;
    if (isCapUnsupported()) return 0;
    if (!isConfigured() || isOffline()) return 0;
    const refs = {};
    referencedCaptureIds().forEach((id) => { refs[id] = true; });
    let n = 0;
    const remain = [];
    for (let i = 0; i < q.length; i++) {
      const id = q[i];
      try {
        if (refs[id]) continue;                                   /* 아직 다른 항목이 쓰고 있으면 그대로 */
        if (await FT.Photos.getCaptureRecord(id)) continue;        /* 이 기기에 아직 있으면 지우지 않는다 */
        await postJson({ action: 'deleteCapture', captureId: id }, 15000);
        n++;
      } catch (e) {
        if (e && e.code === 'unknown_action') { markCapUnsupported(); FT.Store.setSettings({ capDelQueue: [] }); throw e; }
        remain.push(id);
        if (isOfflineError(e)) break;
      }
    }
    const doneQueue = q.filter((id) => remain.indexOf(id) < 0);
    if (doneQueue.length) {
      const left = (FT.Store.getSettings().capDelQueue || []).filter((id) => remain.indexOf(id) >= 0);
      FT.Store.setSettings({ capDelQueue: left });
    }
    if (n > 0) markCapOk();
    return n;
  }

  /** 참조가 사라진 지 하루 넘은 드라이브 캡처 파일 정리 (6시간에 한 번) */
  async function cleanupOrphanCaptures(refSet) {
    const s = FT.Store.getSettings();
    const now = Date.now();
    if (now - Number(s.capGcAt || 0) < CAP_GC_GAP) return 0;
    const data = await getJson({ action: 'listCaptures' }, 25000);
    FT.Store.setSettings({ capGcAt: now });
    const files = (data && Array.isArray(data.files)) ? data.files : [];
    let n = 0;
    for (let i = 0; i < files.length; i++) {
      const f = files[i] || {};
      const id = String(f.captureId || '');
      if (!id || refSet[id]) continue;
      const at = Number(f.updatedAt || f.createdAt || 0);
      if (at && (now - at) < CAP_ORPHAN_AGE) continue;   /* 방금 올라온 사진은 다른 기기의 항목일 수 있어 하루 기다린다 */
      try { await postJson({ action: 'deleteCapture', fileId: String(f.fileId || ''), captureId: id }, 15000); n++; }
      catch (e) { if (e && e.code === 'unknown_action') { markCapUnsupported(); throw e; } }
    }
    return n;
  }

  /** 쇼핑 사진 동기화 한 바퀴: 삭제 정리 → 빠진 사진 내려받기 → 아직 안 올라간 사진 올리기(기존 사진 자동 마이그레이션) → 가끔 고아 정리 */
  async function syncCaptures(opts) {
    const o = opts || {};
    if (!isConfigured() || FT.Store.isDemo() || isOffline()) return { ok: false, error: 'skip' };
    if (capSyncPromise) return capSyncPromise;
    if (isCapUnsupported()) {
      if (!capProbeDue()) return { ok: false, error: 'unsupported' };
      FT.Store.setSettings({ capProbeAt: Date.now() });
      try { await getJson({ action: 'listCaptures' }, 12000); markCapOk(); }
      catch (e) {
        if (e && e.code === 'unknown_action') { markCapUnsupported(); return { ok: false, error: 'unsupported' }; }
        return { ok: false, error: 'probe_failed' };
      }
    }
    capSyncPromise = (async () => {
      const out = { ok: true, uploaded: 0, downloaded: 0, deleted: 0, orphaned: 0, unsupported: false };
      /* 1) 삭제 대기열 */
      try { out.deleted = await flushCaptureDeletes(); }
      catch (e) { if (e && e.code === 'unknown_action') { out.unsupported = true; markCapUnsupported(); } }
      if (isCapUnsupported()) { out.unsupported = true; return out; }
      const refs = referencedCaptureIds();
      const refSet = {};
      refs.forEach((id) => { refSet[id] = true; });
      /* 2) 이 기기에 없는 참조 사진 → 드라이브에서 내려받기 */
      for (let i = 0; i < refs.length; i++) {
        const id = refs[i];
        try {
          if (await FT.Photos.getCapture(id)) continue;
          if (capMissSeen.has(id)) continue;
          const dl = await fetchCaptureNow(id, '');
          if (dl) out.downloaded++;
        } catch (e) {
          if (e && e.code === 'unknown_action') { markCapUnsupported(); out.unsupported = true; break; }
          if (isOfflineError(e)) break;
        }
      }
      if (out.unsupported) return out;
      /* 3) 이 기기에는 있지만 아직 드라이브에 없는 사진 → 압축 업로드 (기존 IndexedDB 사진 자동 마이그레이션 포함) */
      for (let i = 0; i < refs.length; i++) {
        const id = refs[i];
        try {
          const rec = await FT.Photos.getCaptureRecord(id);
          if (!rec || !rec.dataUrl) continue;
          if (rec.driveAt) continue;
          const up = await uploadCaptureNow(id, rec.tripId || '');
          if (up && up.ok) out.uploaded++;
        } catch (e) {
          if (e && e.code === 'unknown_action') { markCapUnsupported(); out.unsupported = true; break; }
          if (isOfflineError(e)) break;
        }
      }
      if (out.unsupported) return out;
      /* 4) 가끔 고아 파일 정리 */
      if (o.gc !== false) {
        try { out.orphaned = await cleanupOrphanCaptures(refSet); }
        catch (e) { if (e && e.code === 'unknown_action') { markCapUnsupported(); out.unsupported = true; } }
      }
      if ((out.downloaded > 0 || out.deleted > 0 || out.orphaned > 0) && FT.App && FT.App.render) {
        try { FT.App.render(); } catch (e) { /* ignore */ }
      }
      if (out.uploaded > 0) setStatus('ok', '드라이브에 저장했어요 · 사진 ' + out.uploaded + '장 올림');
      if ((out.uploaded > 0 || out.deleted > 0) && FT.App && FT.App.refreshIfSettingsOpen) FT.App.refreshIfSettingsOpen();
      return out;
    })();
    try { return await capSyncPromise; } finally { capSyncPromise = null; }
  }

  function statusText() {
    if (status.state === 'off') return '아직 연결 확인 전이에요';
    if (status.state === 'offline') return '오프라인 저장됨 — 이 기기에 저장했어요 (인터넷이 되면 드라이브로 보내요)';
    let t = status.message || '';
    if (isCapUnsupported()) t += (t ? ' ' : '') + '· 쇼핑 사진 동기화는 famtrip Apps Script를 새 버전으로 다시 배포하면 켜져요';
    return t;
  }

  FT.Sync = {
    TIMEOUT_TEXT: TIMEOUT_TEXT,
    cfg: cfg, isConfigured: isConfigured, getStatus: getStatus, setStatus: setStatus, statusText: statusText,
    isOfflineError: isOfflineError,
    getJson: getJson, postJson: postJson,
    health: health, pushNow: pushNow, pullNow: pullNow, schedulePush: schedulePush,
    checkRemoteNewer: checkRemoteNewer,
    /* v1.12.0 쇼핑 사진 동기화 */
    uploadCaptureNow: uploadCaptureNow, fetchCaptureNow: fetchCaptureNow,
    ensureCapturesForTrip: ensureCapturesForTrip, syncCaptures: syncCaptures,
    queueCaptureDeletes: queueCaptureDeletes, flushCaptureDeletes: flushCaptureDeletes,
    referencedCaptureIds: referencedCaptureIds, isCapUnsupported: isCapUnsupported,
    clearCaptureMissCache: clearCaptureMissCache
  };
})(window.FT = window.FT || {});
