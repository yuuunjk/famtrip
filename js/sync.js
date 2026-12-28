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
    if (data.ok === false) throw new Error(errText(data));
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
    if (data.ok === false) throw new Error(errText(data));
    return data;
  }

  async function health() {
    const data = await getJson({ action: 'health' }, 25000);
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

  function statusText() {
    if (status.state === 'off') return '아직 연결 확인 전이에요';
    if (status.state === 'offline') return '오프라인 저장됨 — 이 기기에 저장했어요 (인터넷이 되면 드라이브로 보내요)';
    return status.message || '';
  }

  FT.Sync = {
    TIMEOUT_TEXT: TIMEOUT_TEXT,
    cfg: cfg, isConfigured: isConfigured, getStatus: getStatus, setStatus: setStatus, statusText: statusText,
    isOfflineError: isOfflineError,
    getJson: getJson, postJson: postJson,
    health: health, pushNow: pushNow, pullNow: pullNow, schedulePush: schedulePush,
    checkRemoteNewer: checkRemoteNewer
  };
})(window.FT = window.FT || {});
