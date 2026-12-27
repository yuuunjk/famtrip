/* ============================================================
   sheet.js — 부부 가계부 구글 시트 양방향 실시간 연동 (v1.2.0)
     · 부부 가계부 시트의 지정 탭(기본 '후쿠오카') 7열
         A 날짜(mmdd) | B 내용 | C 금액 | D 통화(JPY·KRW) | E 구분(가족 경비·아이 용돈) | F 메모 | G ID
     · 앱에서 추가·수정·삭제 → 시트에 바로 반영 (sheet_push)
     · 신랑이 시트에 직접 행을 추가·수정 → 12초마다 자동 폴링 + 탭 전환·새로고침 즉시 읽어 반영
     · 연결은 기존 가족 공유 Apps Script 주소 + 가족 코드를 그대로 쓴다
   ============================================================ */
(function (FT) {
  'use strict';
  const S = FT.Store;

  const POLL_MS = 12000;
  const PUSH_DELAY = 600;
  let pollTimer = null;
  let pushTimer = null;
  let syncSoonTimer = null;
  let inFlight = false;
  let again = false;
  let started = false;
  let lastSync = { at: 0, state: 'off', message: '', tab: '' };
  let listeners = [];

  function setStatus(state, message) {
    lastSync = { at: lastSync.at, state: state, message: message || '', tab: lastSync.tab };
    listeners.forEach((fn) => { try { fn(getStatus()); } catch (e) { /* ignore */ } });
  }
  function getStatus() {
    return { state: lastSync.state, message: lastSync.message, at: lastSync.at, tab: lastSync.tab };
  }
  function statusText() {
    if (!isConfigured()) return '아직 연결 전이에요 — Apps Script 주소와 가족 코드를 넣으면 시트와 자동으로 맞춰요';
    if (lastSync.state === 'off') return '시트와 연결 준비됐어요';
    if (lastSync.state === 'offline') return '오프라인 저장됨 — 인터넷이 되면 시트와 다시 맞춰요';
    if (lastSync.state === 'error') return lastSync.message || '시트와 맞추지 못했어요';
    if (lastSync.state === 'busy') return lastSync.message || '시트와 맞추는 중…';
    if (lastSync.state === 'ok' && lastSync.at) {
      const sec = Math.max(0, Math.round((Date.now() - lastSync.at) / 1000));
      const ago = sec < 5 ? '방금' : sec < 60 ? sec + '초 전' : Math.round(sec / 60) + '분 전';
      return (lastSync.message || '시트와 맞췄어요') + (lastSync.tab ? ' · 「' + lastSync.tab + '」 탭' : '') + ' · ' + ago;
    }
    return lastSync.message || '시트와 맞추는 중…';
  }

  function isConfigured() {
    return !!(FT.Sync && FT.Sync.isConfigured && FT.Sync.isConfigured());
  }
  function sheetIdSetting() {
    return String((S.getSettings() || {}).sheetId || '').trim();
  }
  function tabNameOf(trip) {
    const v = String((trip && trip.sheetTab) || '').trim();
    return v || '후쿠오카';
  }
  function isEnabledForTrip(trip) {
    return !!(trip && !S.isDemo() && isConfigured());
  }
  function isOffline() { return typeof navigator !== 'undefined' && navigator.onLine === false; }
  function isOfflineError(e) {
    if (FT.Sync && FT.Sync.isOfflineError) return FT.Sync.isOfflineError(e);
    return isOffline();
  }

  /* ------------------------------------------------ 행 ↔ 경비 항목 */
  function expenseFieldsFromRow(trip, r) {
    if (!r) return null;
    const date = S.resolveMmdd(r.date, trip) || (trip.days && trip.days[0]) || trip.start || '';
    const name = String(r.name == null ? '' : r.name).trim() || '경비';
    let amount = r.amount;
    if (typeof amount === 'string') amount = Number(amount.replace(/[,\s₩¥원엔]/g, ''));
    amount = Number(amount);
    if (!isFinite(amount) || amount < 0) amount = 0;
    const curRaw = String(r.cur == null ? '' : r.cur).trim().toUpperCase();
    const cur = (curRaw === 'KRW' || curRaw === 'JPY') ? curRaw : (trip.kind === 'domestic' ? 'KRW' : 'JPY');
    const bRaw = String(r.budget == null ? '' : r.budget).trim();
    const budget = (bRaw === '아이 용돈' || bRaw === 'kid' || bRaw === '아이') ? 'kid' : 'family';
    const memo = String(r.memo == null ? '' : r.memo).trim();
    return { date: date, name: name, amount: amount, cur: cur, budget: budget, memo: memo };
  }
  function rowFromExpense(trip, e) {
    return {
      id: e.id,
      date: S.mmddOf(e.date),
      name: e.name || '경비',
      amount: Number(e.amount) || 0,
      cur: e.cur || (trip.kind === 'domestic' ? 'KRW' : 'JPY'),
      budget: S.expBudgetLabel(S.expBudgetOf(e)),
      memo: e.memo || ''
    };
  }

  /* ------------------------------------------------ 시트 → 앱 반영 */
  function applyRows(trip, data) {
    const rows = (data && Array.isArray(data.rows)) ? data.rows : [];
    let changed = false;
    if (data && data.created) {
      // 시트에 탭을 새로 만들었다 — 이 여행의 경비를 모두 시트로 올린다
      trip.sheetDeletedIds = [];
      trip.expenses.forEach((e) => { e.sheet = false; e.sheetDirty = true; });
      if (trip.expenses.length) schedulePush();
      return { changed: false, added: 0, updated: 0, removed: 0, pushed: trip.expenses.length, created: true };
    }
    const byId = new Map();
    rows.forEach((r) => { if (r && r.id) byId.set(String(r.id), r); });
    const tombstones = trip.sheetDeletedIds || [];
    const seen = new Set();
    let added = 0, updated = 0, removed = 0;

    rows.forEach((r) => {
      if (!r) return;
      let id = String(r.id || '').trim();
      const fresh = !id;
      if (fresh) id = S.uid('ex');
      if (seen.has(id)) return;
      seen.add(id);
      if (tombstones.indexOf(id) >= 0) return; // 이 기기에서 지운 항목 — 시트에서도 곧 지운다
      const fields = expenseFieldsFromRow(trip, r);
      if (!fields) return;
      let e = trip.expenses.find((x) => x.id === id);
      if (!e) {
        e = Object.assign({
          id: id, cat: trip.expenseCats[0], pay: 'cash', rateMemo: '',
          sheet: !fresh, sheetDirty: fresh
        }, fields);
        trip.expenses.push(e);
        added++; changed = true;
        return;
      }
      if (e.sheetDirty && !fresh) return; // 이 기기에서 고친 내용이 먼저 — 곧 시트로 보낸다
      let diff = e.sheet !== true;
      Object.keys(fields).forEach((k) => {
        const a = fields[k], b = e[k];
        if (k === 'amount') { if (Number(a) !== Number(b)) diff = true; }
        else if (String(a == null ? '' : a) !== String(b == null ? '' : b)) diff = true;
      });
      if (diff) {
        Object.assign(e, fields, { sheet: true, sheetDirty: false });
        updated++; changed = true;
      }
    });

    // 시트에서 사라진 행(신랑이 지우거나 비운 행) → 이 기기에서도 지운다
    trip.expenses.slice().forEach((e) => {
      if (e.sheet === true && !byId.has(e.id) && !seen.has(e.id) && !e.sheetDirty) {
        const i = trip.expenses.indexOf(e);
        if (i >= 0) { trip.expenses.splice(i, 1); removed++; changed = true; }
      }
    });

    // 아직 시트에 없는 이 기기 경비 → 시트로 보낸다
    let toPush = 0;
    trip.expenses.forEach((e) => { if (e.sheet !== true) { e.sheetDirty = true; toPush++; } });
    if (toPush) schedulePush();

    if (changed) {
      trip.updatedAt = Date.now();
      S.saveQuiet();
      S.emit('sheet');
    }
    return { changed: changed, added: added, updated: updated, removed: removed, pushed: toPush, created: false };
  }

  /* ------------------------------------------------ 앱 → 시트 반영 (추가·수정·삭제) */
  async function doPush(trip) {
    const dirty = trip.expenses.filter((e) => e.sheetDirty === true || e.sheet !== true);
    const dels = (trip.sheetDeletedIds || []).slice();
    if (!dirty.length && !dels.length) return { ok: true, pushed: 0, deleted: 0 };
    const rows = dirty.map((e) => rowFromExpense(trip, e));
    const data = await FT.Sync.postJson({
      action: 'sheet_push',
      tab: tabNameOf(trip),
      sheetId: sheetIdSetting(),
      title: trip.title || '',
      start: trip.start || '',
      end: trip.end || '',
      days: (trip.days || []).join(','),
      rows: rows,
      deletes: dels
    }, 25000);
    // 시트에 반영된 항목만 깨끗한 상태로 표시
    const applied = (data && Array.isArray(data.applied)) ? data.applied : rows.map((r) => r.id);
    const appliedSet = new Set(applied.map(String));
    dirty.forEach((e) => {
      if (appliedSet.has(String(e.id)) && e.sheetDirty) { e.sheet = true; e.sheetDirty = false; }
      else if (appliedSet.has(String(e.id)) && e.sheet !== true) { e.sheet = true; e.sheetDirty = false; }
    });
    if (dels.length) {
      const left = (trip.sheetDeletedIds || []).filter((id) => dels.indexOf(id) < 0);
      trip.sheetDeletedIds = left;
    }
    S.saveQuiet();
    return { ok: true, pushed: rows.length, deleted: dels.length };
  }

  async function doPull(trip) {
    const data = await FT.Sync.getJson({
      action: 'sheet_pull',
      tab: tabNameOf(trip),
      sheetId: sheetIdSetting(),
      title: trip.title || '',
      start: trip.start || '',
      end: trip.end || '',
      days: (trip.days || []).join(',')
    }, 15000);
    const res = applyRows(trip, data);
    lastSync.tab = String(data.tab || tabNameOf(trip));
    return { ok: true, res: res, data: data };
  }

  async function runSync(trip, kind, opts) {
    if (!isEnabledForTrip(trip)) return { ok: false, error: 'not_configured' };
    if (isOffline()) {
      setStatus('offline', '오프라인 저장됨');
      return { ok: false, error: 'offline' };
    }
    if (inFlight) { again = true; return { ok: false, error: 'busy' }; }
    inFlight = true;
    setStatus('busy', kind === 'push' ? '가계부 시트로 보내는 중…' : '가계부 시트에서 읽는 중…');
    try {
      let pushRes = { ok: true, pushed: 0, deleted: 0 };
      if (kind !== 'pull') pushRes = await doPush(trip);
      let pullRes = null;
      if (kind !== 'push') {
        pullRes = await doPull(trip);
        const r = pullRes.res || {};
        let msg = '시트와 맞췄어요';
        const bits = [];
        if (r.added) bits.push('새 내역 ' + r.added + '건');
        if (r.updated) bits.push('고친 내역 ' + r.updated + '건');
        if (r.removed) bits.push('지운 내역 ' + r.removed + '건');
        if (bits.length) msg = '시트에서 ' + bits.join(' · ') + ' 반영했어요';
        else if (pushRes.pushed) msg = '앱의 경비 ' + pushRes.pushed + '건을 시트에 적었어요';
        setStatus('ok', msg);
        lastSync.at = Date.now();
      } else {
        setStatus('ok', pushRes.pushed ? '가계부 시트에 적었어요' : '가계부 시트와 같아요');
        lastSync.at = Date.now();
      }
      return { ok: true, push: pushRes, pull: pullRes };
    } catch (e) {
      if (isOfflineError(e)) {
        setStatus('offline', '오프라인 저장됨');
        return { ok: false, error: 'offline' };
      }
      setStatus('error', e.message || String(e));
      return { ok: false, error: e.message || String(e) };
    } finally {
      inFlight = false;
      if (again) {
        again = false;
        setTimeout(() => {
          const t = S.currentTrip();
          if (t) runSync(t, 'both');
        }, 400);
      }
    }
  }

  /* ------------------------------------------------ 로컬 변경 알림 */
  function onExpenseChanged(trip, item) {
    if (!isEnabledForTrip(trip)) return;
    schedulePush();
  }
  function onExpenseDeleted(trip, item) {
    if (!isEnabledForTrip(trip)) return;
    if (item && item.id) {
      trip.sheetDeletedIds = trip.sheetDeletedIds || [];
      if (trip.sheetDeletedIds.indexOf(item.id) < 0) trip.sheetDeletedIds.push(item.id);
    }
    schedulePush();
  }
  function schedulePush() {
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
      pushTimer = null;
      const t = S.currentTrip();
      if (t && isEnabledForTrip(t)) runSync(t, 'both');
    }, PUSH_DELAY);
  }
  /** 탭 전환·새로고침 등 바로 맞추고 싶을 때 (살짝 모아서 호출) */
  function syncSoon(delay) {
    const t = S.currentTrip();
    if (!isEnabledForTrip(t)) return;
    if (syncSoonTimer) clearTimeout(syncSoonTimer);
    syncSoonTimer = setTimeout(() => {
      syncSoonTimer = null;
      const cur = S.currentTrip();
      if (cur && isEnabledForTrip(cur)) runSync(cur, 'both');
    }, delay == null ? 250 : delay);
  }

  function onVisible() {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    syncSoon(200);
  }

  function start() {
    if (started) return;
    started = true;
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const t = S.currentTrip();
      if (t && isEnabledForTrip(t)) runSync(t, 'both');
    }, POLL_MS);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', () => { if (isConfigured()) syncSoon(200); });
    window.addEventListener('offline', () => { if (isConfigured()) setStatus('offline', '오프라인 저장됨'); });
    S.subscribe((reason) => {
      if (reason === 'sync' || reason === 'import') { if (isConfigured()) syncSoon(600); }
    });
    syncSoon(500);
  }
  function stop() {
    started = false;
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = null;
    if (pushTimer) clearTimeout(pushTimer);
    if (syncSoonTimer) clearTimeout(syncSoonTimer);
  }

  function subscribe(fn) { listeners.push(fn); }

  FT.Sheet = {
    POLL_MS: POLL_MS,
    isConfigured: isConfigured, isEnabledForTrip: isEnabledForTrip, tabNameOf: tabNameOf,
    getStatus: getStatus, statusText: statusText, subscribe: subscribe,
    start: start, stop: stop,
    syncNow: function (kind) { const t = S.currentTrip(); return runSync(t, kind || 'both'); },
    syncSoon: syncSoon, schedulePush: schedulePush,
    onExpenseChanged: onExpenseChanged, onExpenseDeleted: onExpenseDeleted,
    applyRows: applyRows, expenseFieldsFromRow: expenseFieldsFromRow, rowFromExpense: rowFromExpense
  };
})(window.FT = window.FT || {});
