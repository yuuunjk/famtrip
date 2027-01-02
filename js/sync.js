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
   · v1.12.0-r7: ☁️ 자동 실시간 동기화(Auto Pull) — 앱으로 돌아올 때(visibilitychange · focus · online)와
     화면이 보이는 동안 20초마다 가볍게 family_load 로 확인한다 (기존 Apps Script 재배포 없이 family_save / family_load 만 사용)
     · 이 기기에 아직 안 올라간 수정이 없으면(dirty=false) 팝업 없이 조용히 최신 기록을 반영 + 가벼운 토스트
     · 미전송 수정이 있을 때만 기존 확인 팝업 · 같은 원격 기록으로 팝업을 반복하지 않음 · 모달·입력 중에는 닫힐 때까지 대기
     · push 디바운스 3초 → 1.2초 · lastPushedAt(마지막으로 드라이브에 올라간 local updatedAt) · lastRev 로 최신 여부를 판정해
       시계 오차(다른 기기 시각)와 무관하게 로컬 기록이 유실되지 않게 한다
   ============================================================ */
(function (FT) {
  'use strict';

  let pushTimer = null;
  let pushing = false;
  let status = { state: 'off', message: '', at: 0 };

  /* v1.12.0-r7 — 자동 실시간 동기화(Auto Pull) 상태 */
  const PUSH_DEBOUNCE_MS = 1200;          // 사용자가 고친 뒤 드라이브로 보내기까지 (3초 → 1.2초)
  const AUTO_MIN_GAP_MS = 4000;           // 앱 복귀·포커스·온라인 이벤트 확인 최소 간격
  const AUTO_POLL_MS = 20000;             // 화면이 보이는 동안 주기 확인
  const DEFER_WATCH_MS = 1500;            // 모달·입력이 끝났는지 살펴보는 간격
  const DEFER_WATCH_MAX_MS = 5 * 60 * 1000;
  let autoStarted = false;
  let remoteHandler = null;               // app.js 가 넘기는 처리기 (원격이 더 새로울 때 호출)
  let autoTimer = null;
  let pollTimer = null;
  let checking = false;
  let promptActive = false;               // 확인 팝업이 떠 있는 동안
  let lastAutoCheckAt = 0;
  let deferredWatch = null;
  let deferredUntil = 0;
  let deferredPending = false;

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
    const pushedAt = Number(st.updatedAt) || Date.now();
    let okPush = false;
    setStatus('pushing', '드라이브로 보내는 중…');
    try {
      const settings = FT.Store.getSettings();
      const data = await postJson({
        action: 'family_save',
        device: settings.deviceId || '',
        updatedAt: pushedAt,
        state: payloadState()
      });
      /* r7 — 지금 올린 local updatedAt(lastPushedAt)과 서버 rev 를 기억해 '미전송 수정(dirty)'과 '원격이 더 새로움'을 정확히 가린다 */
      FT.Store.setSettings({ lastSyncAt: Date.now(), lastRev: Number(data.rev || 0), lastPushedAt: pushedAt, promptedRemoteAt: 0 });
      okPush = true;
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
      /* 보내는 사이에 이 기기에서 또 고쳤으면 이어서 한 번 더 올린다 */
      if (okPush && !pushTimer && isLocalDirty()) schedulePush();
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
      if (FT.Store.isDemo() || !isConfigured()) return;
      pushNow({ silent: true }).then((r) => {
        if (r && r.error === 'busy') { schedulePush(); return; }
        if (r && r.ok && isLocalDirty() && !pushTimer) schedulePush();
      });
    }, PUSH_DEBOUNCE_MS);
  }

  /* ============================================================ v1.12.0-r7 ☁️ 자동 실시간 동기화 (Auto Pull)
     · 이 기기에 아직 안 올라간 수정이 있는지(dirty)
       = 이 기기의 마지막 저장 시각(real.updatedAt) > 마지막으로 드라이브에 올라간 시각(lastPushedAt, 없으면 lastSyncAt) */
  function isLocalDirty() {
    const st = FT.Store.realState();
    const localAt = Number((st && st.updatedAt) || 0);
    if (!localAt) return false;                       // 아직 아무것도 없는 기기
    const s = FT.Store.getSettings();
    const syncedAt = Number(s.lastPushedAt || 0) || Number(s.lastSyncAt || 0);
    return localAt > syncedAt;
  }

  function markSynced(info) {
    const patch = { lastSyncAt: Date.now() };
    if (info && info.rev != null) patch.lastRev = Number(info.rev) || 0;
    if (info && info.updatedAt != null) patch.lastPushedAt = Number(info.updatedAt) || 0;
    if (info && info.resetPrompt) patch.promptedRemoteAt = 0;
    FT.Store.setSettings(patch);
  }

  /** 원격 기록을 이 기기에 반영한 직후(app.js) — 이제 이 기기 기록과 드라이브가 같은 상태 */
  function markRemoteApplied(remote) {
    const st = FT.Store.realState();
    const localAt = Number((st && st.updatedAt) || 0);
    const remoteAt = Number((remote && (remote.updatedAt || (remote.state && remote.state.updatedAt))) || 0);
    const remoteRev = Number((remote && remote.rev) || 0);
    FT.Store.setSettings({
      lastPushedAt: localAt || remoteAt,
      lastRev: remoteRev || Number(FT.Store.getSettings().lastRev || 0),
      lastSyncAt: Date.now(),
      promptedRemoteAt: 0
    });
  }

  function remoteKey(remote) {
    return Number((remote && (remote.updatedAt || (remote.state && remote.state.updatedAt))) || 0);
  }
  /** 같은 원격 기록(updatedAt)으로 팝업을 이미 띄웠는지 — 닫은 뒤 같은 팝업을 반복하지 않는다 */
  function isRemotePrompted(remote) {
    const at = remoteKey(remote);
    return !!at && at === Number(FT.Store.getSettings().promptedRemoteAt || 0);
  }
  function markRemotePrompted(remote) {
    const at = remoteKey(remote);
    if (at) FT.Store.setSettings({ promptedRemoteAt: at });
  }

  /** 원격이 이 기기보다 새로운 기록인지 — dirty 면 확실히 다른 기기가 그 뒤에 저장했을 때만 true */
  function isRemoteNewerThanLocal(remoteAt, remoteRev, localAt, settings) {
    const s = settings || FT.Store.getSettings();
    const lastRev = Number(s.lastRev || 0);
    const syncedAt = Number(s.lastPushedAt || 0) || Number(s.lastSyncAt || 0);
    if (!isLocalDirty()) {
      /* 미전송 수정 없음: 서버 rev 가 이 기기가 마지막으로 올린 rev 보다 크면 다른 기기가 그 뒤에 저장한 것 (시계 오차 무관) */
      if (remoteRev > 0 && lastRev > 0) return remoteRev > lastRev;
      return remoteAt > localAt + 1500;
    }
    /* 미전송 수정 있음: 다른 기기가 내 마지막 동기화 이후에 저장했을 때만 '더 새 기록'으로 본다 */
    if (remoteRev > 0 && lastRev > 0) return remoteRev > lastRev && remoteAt > syncedAt;
    return remoteAt > localAt + 1500;
  }

  async function checkRemoteNewer() {
    if (!isConfigured()) return null;
    if (isOffline()) { setStatus('offline', '오프라인 저장됨'); return null; }
    try {
      const r = await pullNow();
      if (!r.exists || !r.state) return null;
      const local = FT.Store.realState();
      const localAt = Number((local && local.updatedAt) || 0);
      const remoteAt = Number(r.updatedAt || (r.state && r.state.updatedAt) || 0);
      const remoteRev = Number(r.rev || 0);
      const s = FT.Store.getSettings();
      /* 이 기기와 원격이 같은 마지막 저장을 가리키면(updatedAt 동일) 이미 같은 기록 → 동기화 표시만 맞춘다 (예전 버전에서 불러오기만 한 기기) */
      if (Number(s.lastRev || 0) !== remoteRev && remoteAt && remoteAt === localAt && !pushing && !pushTimer) {
        markSynced({ rev: remoteRev, updatedAt: localAt, resetPrompt: true });
        return null;
      }
      if (isRemoteNewerThanLocal(remoteAt, remoteRev, localAt, s)) return r;
      return null;
    } catch (e) {
      if (isOfflineError(e)) setStatus('offline', '오프라인 저장됨');
      else setStatus('error', e.message || String(e));
      return null;
    }
  }

  /* ------------------------------------------------ 자동 확인 스케줄러 */
  function isPageVisible() {
    return typeof document === 'undefined' || document.visibilityState === 'visible';
  }
  /** 입력 중인 모달·시트가 열려 있는지 (#modalRoot 안의 시트 · 사진 크게 보기) */
  function hasOpenModal() {
    if (typeof document === 'undefined') return false;
    const root = document.getElementById('modalRoot');
    if (root && root.children && root.children.length) return true;
    if (FT.PhotoModal && FT.PhotoModal.isOpen && FT.PhotoModal.isOpen()) return true;
    return false;
  }
  /** 글자를 입력하는 칸에 커서가 있는지 (일기 쓰는 중 등) */
  function isTyping() {
    if (typeof document === 'undefined') return false;
    const a = document.activeElement;
    if (!a) return false;
    const tag = String(a.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    return !!a.isContentEditable;
  }
  function isUiBusy() { return hasOpenModal() || isTyping(); }

  function canAutoRun() {
    if (!autoStarted) return false;
    if (!isConfigured()) return false;
    if (FT.Store.isDemo()) return false;
    if (isOffline()) return false;
    if (pushing || pushTimer) return false;
    if (checking || promptActive) return false;
    return true;
  }

  function scheduleAutoTick(delay) {
    if (autoTimer) return;
    autoTimer = setTimeout(() => { autoTimer = null; autoPullTick('timer'); }, Math.max(0, delay || 0));
  }

  /** 앱 복귀(visibilitychange · focus · online) 등 이벤트 → 최소 4초 간격을 지켜 한 번 확인 */
  function requestAutoCheck(trigger) {
    if (!autoStarted) return;
    if (!isConfigured() || FT.Store.isDemo() || isOffline()) return;
    if (!isPageVisible()) return;
    if (autoTimer) return;
    const wait = Math.max(0, AUTO_MIN_GAP_MS - (Date.now() - lastAutoCheckAt));
    scheduleAutoTick(wait);
  }

  function stopDeferredWatch() {
    if (deferredWatch) { clearInterval(deferredWatch); deferredWatch = null; }
  }
  /** 모달·입력·push 때문에 지금 반영할 수 없을 때 — 끝나면 바로 확인하도록 잠깐 살펴본다 */
  function noteDeferred() {
    deferredPending = true;
    if (deferredWatch) return;
    deferredUntil = Date.now() + DEFER_WATCH_MAX_MS;
    deferredWatch = setInterval(() => {
      if (!deferredPending || Date.now() > deferredUntil || !isConfigured() || FT.Store.isDemo() || isOffline()) {
        if (Date.now() > deferredUntil) deferredPending = false;
        stopDeferredWatch();
        return;
      }
      if (pushing || pushTimer || isUiBusy()) return;
      deferredPending = false;
      stopDeferredWatch();
      requestAutoCheck('deferred');
    }, DEFER_WATCH_MS);
  }

  /** 한 번 자동 확인: 원격이 더 새로우면 remoteHandler(앱)로 넘긴다. opts.force 면 최소 간격을 건너뛴다 */
  async function autoPullTick(trigger, opts) {
    const force = !!(opts && opts.force);
    if (!canAutoRun()) return null;
    if (!isPageVisible()) return null;
    if (isUiBusy()) { noteDeferred(); return null; }
    const now = Date.now();
    const since = now - lastAutoCheckAt;
    if (!force && since < AUTO_MIN_GAP_MS - 100) { scheduleAutoTick(AUTO_MIN_GAP_MS - since); return null; }
    lastAutoCheckAt = now;
    checking = true;
    let remote = null;
    try { remote = await checkRemoteNewer(); }
    catch (e) { remote = null; }
    finally { checking = false; }
    if (pushing || pushTimer) { noteDeferred(); return null; }
    if (remote) {
      if (isUiBusy()) { noteDeferred(); return null; }
      if (!remoteHandler) return remote;
      if (isRemotePrompted(remote)) {
        /* 이미 같은 원격 기록으로 물어본 뒤 — 이 기기에 밀린 수정이 있으면 그대로 올려 본다 */
        if (isLocalDirty() && !pushing && !pushTimer) schedulePush();
        return null;
      }
      promptActive = true;
      try { await remoteHandler(remote, trigger || 'auto'); }
      catch (e) { console.error(e); }
      finally { promptActive = false; }
      return remote;
    }
    /* 원격이 더 새롭지 않은데 미전송 수정이 남아 있으면(보내기 실패 등) 다시 올려 본다 */
    if (isLocalDirty() && !pushing && !pushTimer) schedulePush();
    deferredPending = false;
    return null;
  }

  /** 자동 확인 시작 — app.js init 에서 처리기를 넘겨 한 번만 부른다 */
  function startAutoSync(handler) {
    if (typeof handler === 'function') remoteHandler = handler;
    if (autoStarted) return;
    autoStarted = true;
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') requestAutoCheck('visible');
      });
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', () => requestAutoCheck('focus'));
    }
    if (!pollTimer) {
      pollTimer = setInterval(() => {
        if (isPageVisible()) autoPullTick('poll');
      }, AUTO_POLL_MS);
    }
  }

  /* 오프라인이 되면 차분한 '오프라인 저장됨' 상태로, 인터넷이 돌아오면 밀린 기록을 다시 보낸다 */
  if (typeof window !== 'undefined') {
    window.addEventListener('offline', () => {
      if (isConfigured() && !FT.Store.isDemo()) setStatus('offline', '오프라인 저장됨');
    });
    window.addEventListener('online', () => {
      if (isConfigured() && !FT.Store.isDemo()) schedulePush();
      requestAutoCheck('online');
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
    /* v1.12.0-r7 ☁️ 자동 실시간 동기화 (Auto Pull) */
    startAutoSync: startAutoSync, requestAutoCheck: requestAutoCheck, autoPullNow: autoPullTick,
    isLocalDirty: isLocalDirty, isRemoteNewerThanLocal: isRemoteNewerThanLocal,
    isRemotePrompted: isRemotePrompted, markRemotePrompted: markRemotePrompted, markRemoteApplied: markRemoteApplied,
    hasOpenModal: hasOpenModal, isUiBusy: isUiBusy,
    autoState: function () {
      return { started: autoStarted, checking: checking, promptActive: promptActive, lastAutoCheckAt: lastAutoCheckAt,
        deferredPending: deferredPending, hasTimer: !!autoTimer, hasPoll: !!pollTimer, pushing: pushing, hasPushTimer: !!pushTimer };
    },
    /* v1.12.0 쇼핑 사진 동기화 */
    uploadCaptureNow: uploadCaptureNow, fetchCaptureNow: fetchCaptureNow,
    ensureCapturesForTrip: ensureCapturesForTrip, syncCaptures: syncCaptures,
    queueCaptureDeletes: queueCaptureDeletes, flushCaptureDeletes: flushCaptureDeletes,
    referencedCaptureIds: referencedCaptureIds, isCapUnsupported: isCapUnsupported,
    clearCaptureMissCache: clearCaptureMissCache
  };
})(window.FT = window.FT || {});
