/* ============================================================
   vault.js — v1.6.0
     · 🎫 티켓 · 바우처 보관함 (항공권 · 교통패스 · 입장권 · QR/바코드 캡처 오프라인 크게 보기)
     · 💴 환전 현금 지갑 (초기 환전 + 중간 인출(수입) 기록 · 현금 지출 자동 차감)
     · 🛍️ 쇼핑 구매 확정 (실제 가격 · 통화 · 결제 수단을 고쳐 경비에 자동 추가)
     · 🛒 일본 쇼핑리스트(japan-shopping)에서 가져오기 (같은 주소 localStorage 읽기)
   ============================================================ */
(function (FT) {
  'use strict';
  const S = FT.Store;
  const esc = S.esc;
  const A = FT.Actions = FT.Actions || {};

  /* v1.8.0-r1 — 🏨 숙소 카테고리 추가 (호텔 바우처 · 예약서 PDF 보관) */
  const TICKET_KINDS = [
    { key: 'flight', label: '항공권', ico: '✈️' },
    { key: 'pass', label: '교통패스', ico: '🚃' },
    { key: 'ticket', label: '입장권', ico: '🎟️' },
    { key: 'stay', label: '숙소', ico: '🏨' },
    { key: 'etc', label: '기타', ico: '🎫' }
  ];
  function kindOf(k) {
    return TICKET_KINDS.find((x) => x.key === k) || TICKET_KINDS[4];
  }
  function ticketSrc(k) {
    if (!k) return '';
    if (k.captureSrc) return k.captureSrc;
    if (k.captureId) return FT.Photos.peekCapture(k.captureId) || '';
    return '';
  }
  /* v1.8.0-r1 — QR 캡처가 없으면 첨부한 이미지 예약서를 카드 썸네일로 */
  function ticketThumbSrc(k) {
    const s = ticketSrc(k);
    if (s) return s;
    const img = ((k && k.attachments) || []).find((a) => a && a.kind === 'image' && a.dataUrl);
    return img ? img.dataUrl : '';
  }
  function attCount(k) { return Array.isArray(k && k.attachments) ? k.attachments.length : 0; }
  function whenText(k) {
    const bits = [];
    if (k.date) bits.push(S.longDate(k.date));
    if (k.time) bits.push(k.time);
    return bits.join(' ');
  }
  function sortTickets(list) {
    return (list || []).slice().sort((a, b) => {
      const da = a.date || '9999-12-31';
      const db = b.date || '9999-12-31';
      if (da !== db) return da < db ? -1 : 1;
      return String(a.time || '99:99').localeCompare(String(b.time || '99:99'));
    });
  }

  /* ========================================================== 🎫 티켓 · 바우처 보관함 */
  function openTickets() {
    const t = S.currentTrip();
    if (!t) return;
    const sh = FT.UI.openSheet({
      kicker: '🎫 티켓 · 바우처 보관함',
      title: '티켓 · 바우처 보관함',
      body: '<div class="tk-top">' +
          '<button class="btn primary" type="button" id="tkAdd">＋ 티켓 · 바우처 추가</button>' +
          '<button class="btn soft" type="button" id="tkAi">📸 이미지로 자동 등록</button>' +
        '</div>' +
        '<p class="tk-note">📴 인터넷이 없어도 앱에 저장된 QR · 바코드 캡처를 <b>한 번에 크게</b> 띄워 볼 수 있어요.</p>' +
        '<div id="tkList" class="tk-list"></div>'
    });
    function draw() {
      const list = sortTickets(t.tickets);
      const box = sh.body.querySelector('#tkList');
      if (!list.length) {
        box.innerHTML = '<div class="tk-empty"><div class="tke-ico">🎫</div><b>아직 보관한 티켓이 없어요</b>' +
          '<span>항공권 · 교통패스 · 입장권의 예약번호와 QR·바코드 캡처를<br>여기에 모아 두면 입장할 때 바로 꺼내 보여 줄 수 있어요.</span></div>';
        return;
      }
      box.innerHTML = list.map((k) => {
        const kd = kindOf(k.kind);
        const src = ticketThumbSrc(k);
        const when = whenText(k);
        const an = attCount(k);
        return '<article class="tk-card" data-id="' + esc(k.id) + '">' +
          '<button class="tk-shot' + (src ? '' : ' empty') + '" type="button" data-tk="view" data-id="' + esc(k.id) + '" aria-label="' + esc(k.title) + ' 크게 보기">' +
            (src ? '<img src="' + esc(src) + '" alt="' + esc(k.title) + ' QR·바코드 캡처">' : '<span>🎫</span>') +
          '</button>' +
          '<div class="tk-main">' +
            '<span class="tk-kind k-' + kd.key + '">' + kd.ico + ' ' + kd.label + '</span>' +
            '<b class="tk-title">' + esc(k.title) + '</b>' +
            '<div class="tk-meta">' +
              (k.bookingRef ? '<span class="tk-ref">예약번호 <b>' + esc(k.bookingRef) + '</b></span>' : '') +
              (when ? '<span class="tk-when">📅 ' + esc(when) + '</span>' : '') +
              (k.memo ? '<span class="tk-memo">' + esc(k.memo) + '</span>' : '') +
            '</div>' +
            '<div class="tk-btns">' +
              '<button class="btn soft sm" type="button" data-tk="view" data-id="' + esc(k.id) + '">🔍 크게 보기</button>' +
              (an ? '<button class="btn soft sm tk-attbtn" type="button" data-tk="att" data-id="' + esc(k.id) + '" aria-label="' + esc(k.title) + ' 예약서 ' + an + '개 보기">📄 예약서 ' + an + '</button>' : '') +
              '<button class="btn ghost sm" type="button" data-tk="edit" data-id="' + esc(k.id) + '">✎ 고치기</button>' +
              '<button class="btn danger sm" type="button" data-tk="del" data-id="' + k.id + '">삭제</button>' +
            '</div>' +
          '</div>' +
        '</article>';
      }).join('');
    }
    // 저장된 QR 캡처를 IndexedDB 에서 불러와 채운다
    (async function preloadCaps() {
      let changed = false;
      for (const k of (t.tickets || [])) {
        if (k.captureId && !FT.Photos.peekCapture(k.captureId)) {
          try { const d = await FT.Photos.getCapture(k.captureId); if (d) changed = true; } catch (e) { /* ignore */ }
        }
      }
      if (changed && !sh.closed) draw();
    })();
    draw();
    sh.body.addEventListener('click', async (e) => {
      if (e.target.closest('#tkAdd')) { sh.close(); openTicketForm(null); return; }
      /* v1.9.0 — 📸 항공권 · 티켓 이미지로 자동 등록 (왕복이면 가는편·오는편 한 번에) */
      if (e.target.closest('#tkAi')) {
        if (FT.Adult && FT.Adult.pickTravelPassImages) FT.Adult.pickTravelPassImages({ source: 'tickets', onDone: function () { openTickets(); } });
        return;
      }
      const b = e.target.closest('[data-tk]');
      if (!b) return;
      const act = b.getAttribute('data-tk');
      const id = b.getAttribute('data-id');
      const k = (t.tickets || []).find((x) => x.id === id);
      if (!k) return;
      if (act === 'view') { openTicketView(k.id); return; }
      if (act === 'att') { FT.Attach.openViewer({ attachments: k.attachments, kicker: '🎫 티켓 · 바우처 첨부', title: k.title }); return; }
      if (act === 'edit') { sh.close(); openTicketForm(k.id); return; }
      if (act === 'del') {
        const ok = await FT.UI.confirm({
          title: '티켓을 지울까요?',
          message: '「' + k.title + '」' + (k.captureId ? ' · 보관한 QR·바코드 캡처도 함께 지워져요' : '') + (attCount(k) ? ' · 첨부한 예약서 ' + attCount(k) + '개도 함께 지워져요' : ''),
          okLabel: '지우기', danger: true
        });
        if (!ok) return;
        if (k.captureId) { try { await FT.Photos.deleteCapture(k.captureId); } catch (err) { /* ignore */ } }
        S.deleteTicket(t, k.id);
        draw();
        FT.UI.toast('티켓을 지웠어요');
      }
    });
  }

  /* ------------------------------------------------ 크게 보기 (오프라인 OK) */
  async function openTicketView(ticketId) {
    const t = S.currentTrip();
    const k = t && (t.tickets || []).find((x) => x.id === ticketId);
    if (!k) return;
    if (k.captureId && !FT.Photos.peekCapture(k.captureId)) {
      try { await FT.Photos.getCapture(k.captureId); } catch (e) { /* ignore */ }
    }
    const kd = kindOf(k.kind);
    const src = ticketSrc(k);
    const when = whenText(k);
    const atts = Array.isArray(k.attachments) ? k.attachments : [];
    const sh = FT.UI.openSheet({
      kicker: '🎫 ' + kd.ico + ' ' + kd.label,
      title: k.title,
      body: '<div class="tkv">' +
          '<div class="tkv-top">' +
            '<span class="tk-kind k-' + kd.key + '">' + kd.ico + ' ' + kd.label + '</span>' +
            (k.bookingRef ? '<span class="tkv-ref"><small>예약번호</small><b>' + esc(k.bookingRef) + '</b></span>' : '') +
          '</div>' +
          (when ? '<div class="tkv-when">📅 ' + esc(when) + '</div>' : '') +
          '<div class="tkv-img' + (src ? '' : ' empty') + '">' +
            (src ? '<img src="' + esc(src) + '" alt="' + esc(k.title) + ' QR·바코드 캡처">' : '<span class="tkv-noimg">🖼<br>보관한 QR·바코드 캡처가 없어요<br><small>고치기에서 캡처를 올려 두면 여기서 크게 열려요</small></span>') +
          '</div>' +
          (atts.length ? '<div class="tkv-atts">' +
            '<div class="tkv-atts-head">📄 예약서 · 첨부 파일 <b>' + atts.length + '개</b> <small>눌러서 바로 열람</small></div>' +
            atts.map((a, i) => '<button class="tkv-att" type="button" data-tkvatt="' + i + '" aria-label="' + esc(a.name) + ' 열기">' +
              '<span class="att-ic ' + (a.kind === 'pdf' ? 'pdf' : 'img') + '" aria-hidden="true">' + (a.kind === 'pdf' ? '📄' : '🖼️') + '</span>' +
              '<span class="tkv-att-tx"><b>' + esc(a.name) + '</b><small>' + (a.kind === 'pdf' ? 'PDF' : '이미지') + ' · ' + esc(FT.Attach.fmtSize(a)) + '</small></span>' +
              '<span class="tkv-att-go" aria-hidden="true">보기 ›</span></button>').join('') +
          '</div>' : '') +
          (k.memo ? '<div class="tkv-memo">' + esc(k.memo) + '</div>' : '') +
          '<p class="tkv-offline">📴 인터넷이 없어도 이 화면은 앱 안에 저장된 이미지로 그대로 열려요</p>' +
          '<div class="sheet-foot split">' +
            '<button class="btn soft" type="button" id="tkvEdit">✎ 고치기</button>' +
            '<button class="btn primary" type="button" id="tkvClose">닫기</button>' +
          '</div>' +
        '</div>'
    });
    sh.body.querySelector('#tkvClose').addEventListener('click', () => sh.close());
    sh.body.querySelector('#tkvEdit').addEventListener('click', () => { sh.close(); openTicketForm(k.id); });
    sh.body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tkvatt]');
      if (!b) return;
      const a = atts[Number(b.getAttribute('data-tkvatt'))];
      if (!a) return;
      FT.Attach.openViewer({ attachments: atts, startId: a.id, kicker: '🎫 티켓 · 바우처 첨부', title: k.title });
    });
  }

  /* ------------------------------------------------ 티켓 추가 · 고치기 */
  function openTicketForm(ticketId) {
    const t = S.currentTrip();
    if (!t) return;
    const tk = ticketId ? (t.tickets || []).find((x) => x.id === ticketId) : null;
    const editing = !!tk;
    const base = tk || { kind: 'ticket', title: '', bookingRef: '', date: '', time: '', memo: '', captureId: null };
    const baseSrc = tk ? ticketSrc(tk) : '';
    let kind = base.kind || 'ticket';
    let cap = null; // { dataUrl, kb, w, h } 새로 고른 캡처
    let removed = false;
    /* v1.8.0-r1 — 📄 예약서 · 바우처 파일(PDF · 이미지) 첨부 목록 */
    let atts = (tk && Array.isArray(tk.attachments)) ? tk.attachments.slice() : [];
    const sh = FT.UI.openSheet({
      kicker: editing ? '✎ 티켓 · 바우처 고치기' : '🎫 티켓 · 바우처 추가',
      title: editing ? '티켓 · 바우처 고치기' : '티켓 · 바우처 추가',
      body: '' +
        '<div class="field"><span>종류</span><div class="seg sm tk-kinds" id="tkKind">' +
          TICKET_KINDS.map((x) => '<button type="button" data-v="' + x.key + '" class="' + (kind === x.key ? 'on' : '') + '">' + x.ico + ' ' + x.label + '</button>').join('') +
        '</div></div>' +
        '<label class="field"><span>제목 (필수)</span><input class="input" id="tkTitle" maxlength="40" placeholder="예: 디즈니랜드 1일권 · 스카이라이너 왕복" value="' + esc(base.title) + '"></label>' +
        '<div class="row2">' +
          '<label class="field"><span>예약번호 (선택)</span><input class="input" id="tkRef" maxlength="30" placeholder="예: ABC123" value="' + esc(base.bookingRef) + '"></label>' +
          '<label class="field"><span>사용 시간 (선택)</span><input class="input" id="tkTime" inputmode="numeric" placeholder="예: 09:00" value="' + esc(base.time) + '"></label>' +
        '</div>' +
        '<label class="field"><span>사용일 (선택)</span><input class="input" id="tkDate" type="date" value="' + esc(base.date || '') + '"></label>' +
        '<div class="field"><span>QR · 바코드 캡처 이미지 (선택)</span>' +
          '<div class="tk-cap' + (baseSrc ? '' : ' empty') + '" id="tkCap">' +
            '<div class="tk-cap-img" id="tkCapImg">' + (baseSrc ? '<img src="' + esc(baseSrc) + '" alt="보관한 캡처">' : '<span>🖼</span>') + '</div>' +
            '<div class="tk-cap-btns">' +
              '<button class="btn soft sm" type="button" id="tkCapPick">📷 캡처 올리기</button>' +
              '<button class="btn ghost sm" type="button" id="tkCapDel"' + ((baseSrc || cap) ? '' : ' hidden') + '>지우기</button>' +
            '</div>' +
          '</div>' +
          '<small class="hint">사진첩에서 QR·바코드 화면을 캡처해 고르면 앱 안에 가볍게 줄여 저장돼요 — 인터넷이 없어도 크게 띄워 볼 수 있어요.</small>' +
        '</div>' +
        FT.Attach.fieldHTML(atts, {
          label: '예약서 · 바우처 파일 (선택 · PDF · 이미지 여러 개)',
          hint: 'PDF는 2MB까지 · 이미지는 가볍게 줄여 앱 안에 저장돼요 · 숙소 예약 확인서 PDF도 여기에 보관할 수 있어요'
        }) +
        '<label class="field"><span>메모 (선택)</span><input class="input" id="tkMemo" maxlength="60" placeholder="예: 인천 T2 → 나리타 T1 · 좌석 3열" value="' + esc(base.memo) + '"></label>' +
        (editing ? '<button class="btn danger sm" type="button" id="tkDel" style="margin-top:9px">이 티켓 지우기</button>' : '') +
        (editing
          ? '<div class="sheet-foot">' +
            '<button class="btn primary" type="button" id="tkSave">저장</button>' +
            '<button class="btn ghost" type="button" id="tkCancel">취소</button></div>'
          : '<div class="sheet-foot split">' +
            '<button class="btn soft" type="button" id="tkMore">저장 후 계속 추가</button>' +
            '<button class="btn primary" type="button" id="tkSave">추가하기</button>' +
            '</div>')
    });
    const $ = (s) => sh.body.querySelector(s);
    /* v1.8.0-r1 — 📄 예약서 · 바우처 첨부 영역 */
    const attBox = sh.body.querySelector('[data-att-box]');
    function refreshAtts() { if (attBox) attBox.innerHTML = FT.Attach.listHTML(atts); }
    if (attBox) {
      attBox.addEventListener('click', (e) => {
        const v = e.target.closest('[data-att="view"]');
        if (v) {
          FT.Attach.openViewer({ attachments: atts, startId: v.getAttribute('data-id'), kicker: '🎫 티켓 · 바우처 첨부', title: $('#tkTitle').value.trim() || (editing ? tk.title : '티켓 · 바우처') });
          return;
        }
        const d = e.target.closest('[data-att="del"]');
        if (d) {
          const id = d.getAttribute('data-id');
          atts = atts.filter((x) => x.id !== id);
          refreshAtts();
          FT.UI.toast('첨부를 지웠어요 · 저장을 누르면 반영돼요', { ms: 2200 });
        }
      });
    }
    const attPick = sh.body.querySelector('[data-att-pick]');
    if (attPick) {
      attPick.addEventListener('click', async () => {
        const res = await FT.Attach.pickAndTake(atts);
        if (res.items.length) {
          atts = atts.concat(res.items);
          refreshAtts();
          FT.UI.toast('첨부 ' + res.items.length + '개를 올렸어요 · 저장을 누르면 반영돼요', { ms: 2400 });
        }
        if (res.errors.length) FT.UI.toast(res.errors[0], { ms: 4400 });
      });
    }
    $('#tkKind').addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      kind = b.getAttribute('data-v');
      sh.body.querySelectorAll('#tkKind button').forEach((x) => x.classList.toggle('on', x === b));
    });
    function refreshCap() {
      const box = $('#tkCap');
      const img = $('#tkCapImg');
      const del = $('#tkCapDel');
      const src = cap ? cap.dataUrl : (removed ? '' : baseSrc);
      box.classList.toggle('empty', !src);
      img.innerHTML = src ? '<img src="' + esc(src) + '" alt="보관한 캡처">' : '<span>🖼</span>';
      del.hidden = !src;
    }
    $('#tkCapPick').addEventListener('click', async () => {
      const files = await FT.UI.pickFiles({ accept: 'image/*', multiple: false });
      if (!files.length) return;
      FT.UI.toast('캡처를 가볍게 줄여 저장하는 중…');
      try {
        const th = await FT.Photos.makeThumb(files[0], 1280, 0.85);
        cap = th; removed = false;
        refreshCap();
      } catch (e) { FT.UI.toast('캡처 이미지를 읽지 못했어요'); }
    });
    $('#tkCapDel').addEventListener('click', () => {
      cap = null;
      if (baseSrc) removed = true;
      refreshCap();
    });
    if (editing) $('#tkCancel').addEventListener('click', () => sh.close());
    async function saveOne(more) {
      const title = $('#tkTitle').value.trim();
      if (!title) { FT.UI.toast('티켓 제목을 넣어 주세요'); return; }
      const timeRaw = $('#tkTime').value.trim();
      let captureId = editing ? (tk.captureId || null) : null;
      if (cap) {
        if (!captureId) captureId = S.uid('cap');
        await FT.Photos.putCapture(captureId, cap.dataUrl, t.id);
      } else if (removed) {
        if (captureId) { try { await FT.Photos.deleteCapture(captureId); } catch (e) { /* ignore */ } }
        captureId = null;
      }
      const data = {
        kind: kind, title: title, bookingRef: $('#tkRef').value.trim(), date: $('#tkDate').value || '',
        time: timeRaw, memo: $('#tkMemo').value.trim(), captureId: captureId, attachments: atts
      };
      if (editing) S.updateTicket(t, tk.id, data);
      else S.addTicket(t, Object.assign({ captureSrc: null }, data));
      if (more) {
        $('#tkTitle').value = ''; $('#tkRef').value = ''; $('#tkDate').value = ''; $('#tkTime').value = ''; $('#tkMemo').value = '';
        cap = null; removed = false; refreshCap();
        atts = []; refreshAtts();
        const kick = sh.sheet.querySelector('.sheet-kicker');
        if (kick) kick.textContent = '🎫 티켓 · 바우처 추가';
        $('#tkTitle').focus();
        FT.UI.toast('티켓을 추가했어요 · 계속 추가할 수 있어요');
        return;
      }
      sh.close();
      FT.UI.toast(editing ? '티켓을 고쳤어요' : '티켓을 보관함에 넣었어요');
    }
    $('#tkSave').addEventListener('click', () => saveOne(false));
    if (!editing) $('#tkMore').addEventListener('click', () => saveOne(true));
    if (editing) {
      $('#tkDel').addEventListener('click', async () => {
        const ok = await FT.UI.confirm({ title: '티켓을 지울까요?', message: '「' + tk.title + '」' + (tk.captureId ? ' · 보관한 QR·바코드 캡처도 함께 지워져요' : '') + (attCount(tk) ? ' · 첨부한 예약서 ' + attCount(tk) + '개도 함께 지워져요' : ''), okLabel: '지우기', danger: true });
        if (!ok) return;
        if (tk.captureId) { try { await FT.Photos.deleteCapture(tk.captureId); } catch (e) { /* ignore */ } }
        S.deleteTicket(t, tk.id);
        sh.close();
        FT.UI.toast('티켓을 지웠어요');
      });
    }
  }

  /* ========================================================== 💴 환전 현금 지갑 */
  function openWallet() {
    const t = S.currentTrip();
    if (!t) return;
    const defCur = (FT.Rates && FT.Rates.currencyForTrip && FT.Rates.currencyForTrip(t)) || (t.kind === 'domestic' ? 'KRW' : 'JPY');
    let kind = 'withdraw';
    const sh = FT.UI.openSheet({
      kicker: '💴 환전 현금 지갑 · ' + t.title,
      title: '환전 · 인출(수입) 기록',
      body: '<div id="wlTop" class="wl-top"></div>' +
        '<div class="wl-add">' +
          '<div class="field"><span>기록 종류</span><div class="seg sm two" id="wlKind">' +
            '<button type="button" data-v="exchange">💱 환전 (초기 · 추가 환전)</button>' +
            '<button type="button" data-v="withdraw" class="on">🏧 인출 (수입)</button>' +
          '</div></div>' +
          '<div class="row2">' +
            '<label class="field"><span>금액</span><input class="input" id="wlAmt" inputmode="decimal" placeholder="예: 60000" autocomplete="off"></label>' +
            '<label class="field"><span>통화</span><select class="input" id="wlCur">' +
              S.CURRENCIES.map((c) => '<option value="' + c.code + '"' + (c.code === defCur ? ' selected' : '') + '>' + c.sym + ' ' + c.name + ' (' + c.code + ')</option>').join('') +
            '</select></label>' +
          '</div>' +
          '<div class="row2">' +
            '<label class="field"><span>날짜</span><select class="input" id="wlDate">' +
              t.days.map((d) => '<option value="' + d + '"' + (d === S.todayIso() ? ' selected' : '') + '>' + S.dateWithWeek(d) + '</option>').join('') +
            '</select></label>' +
            '<label class="field"><span>메모 (선택)</span><input class="input" id="wlMemo" maxlength="40" placeholder="예: 편의점 ATM 인출"></label>' +
          '</div>' +
          '<button class="btn primary" type="button" id="wlAdd" style="margin-top:9px">＋ 기록 추가</button>' +
        '</div>' +
        '<div class="sec-head wl-sechead"><h2>기록 내역</h2><span id="wlCnt"></span></div>' +
        '<div id="wlList" class="wl-list"></div>'
    });
    const $ = (s) => sh.body.querySelector(s);
    function drawTop() {
      const wb = S.walletBalances(t);
      $('#wlTop').innerHTML = wb.length
        ? wb.map((w) => '<div class="wl-bal' + (w.balance < 0 ? ' neg' : '') + '"><span>' + esc(S.curName(w.cur)) + ' 남은 현금</span>' +
            '<b>' + esc(S.money(w.cur, w.balance)) + '</b>' +
            '<small>환전 ' + esc(S.money(w.cur, w.exchange)) + ' + 인출(수입) ' + esc(S.money(w.cur, w.withdraw)) + ' − 현금 지출 ' + esc(S.money(w.cur, w.spent)) + '</small></div>').join('')
        : '<div class="wl-empty">아직 환전·인출 기록이 없어요 — 처음 환전한 금액을 넣어 두면 현금 지출이 자동으로 차감돼요.</div>';
    }
    function drawList() {
      const list = (t.wallet || []).slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.createdAt || 0) - (b.createdAt || 0)));
      $('#wlCnt').textContent = list.length + '건';
      $('#wlList').innerHTML = list.length ? list.map((w) =>
        '<div class="wl-item' + (w.kind === 'withdraw' ? ' withdraw' : '') + '" data-id="' + esc(w.id) + '">' +
          '<span class="wl-k">' + (w.kind === 'withdraw' ? '🏧 인출(수입)' : '💱 환전') + '</span>' +
          '<div class="wl-txt"><b>' + esc(S.money(w.cur, w.amount)) + (w.kind === 'withdraw' ? ' <em>+ 수입</em>' : '') + '</b>' +
            '<small>' + esc(S.dateWithWeek(w.date)) + (w.memo ? ' · ' + esc(w.memo) : '') + '</small></div>' +
          '<button class="wl-x" type="button" data-wl="del" data-id="' + esc(w.id) + '" aria-label="이 기록 지우기">✕</button>' +
        '</div>').join('')
        : '<div class="wl-empty">아직 기록이 없어요</div>';
    }
    function drawAll() { drawTop(); drawList(); }
    drawAll();
    $('#wlKind').addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      kind = b.getAttribute('data-v') === 'exchange' ? 'exchange' : 'withdraw';
      sh.body.querySelectorAll('#wlKind button').forEach((x) => x.classList.toggle('on', x === b));
    });
    $('#wlAdd').addEventListener('click', () => {
      const raw = String($('#wlAmt').value || '').replace(/[,\s₩¥$€₫]/g, '');
      const amt = Number(raw);
      if (!(amt > 0)) { FT.UI.toast('금액을 숫자로 넣어 주세요'); return; }
      const item = S.addWalletEntry(t, { kind: kind, cur: $('#wlCur').value, amount: amt, date: $('#wlDate').value, memo: $('#wlMemo').value.trim() });
      if (!item) { FT.UI.toast('기록을 넣지 못했어요'); return; }
      $('#wlAmt').value = ''; $('#wlMemo').value = '';
      drawAll();
      FT.UI.toast((kind === 'withdraw' ? '🏧 인출(수입) ' : '💱 환전 ') + S.money(item.cur, item.amount) + '을 기록했어요');
    });
    sh.body.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-wl="del"]');
      if (!b) return;
      const w = (t.wallet || []).find((x) => x.id === b.getAttribute('data-id'));
      if (!w) return;
      const ok = await FT.UI.confirm({ title: '이 기록을 지울까요?', message: (w.kind === 'withdraw' ? '인출(수입)' : '환전') + ' ' + S.money(w.cur, w.amount) + ' 기록을 지워요.', okLabel: '지우기', danger: true });
      if (!ok) return;
      S.deleteWalletEntry(t, w.id);
      drawAll();
      FT.UI.toast('기록을 지웠어요');
    });
  }

  /* ========================================================== 🛍️ 쇼핑 구매 확정 */
  function openShopBuy(t, shopId) {
    const s = t && (t.shopping || []).find((x) => x.id === shopId);
    if (!s) return;
    if (s.bought) {
      FT.UI.confirm({
        title: '구매 표시를 풀까요?',
        message: '「' + s.nameKo + '」을(를) 아직 안 샀다면 표시를 풀어요.' + (s.expenseId ? '<br>구매 확정 때 경비에 넣은 항목도 함께 지워져요.' : ''),
        okLabel: '표시 풀기', danger: true
      }).then((ok) => {
        if (!ok) return;
        const removed = S.unpurchaseShopping(t, s.id);
        FT.UI.toast('↩️ 위시리스트로 되돌렸어요' + (removed ? ' · 경비에서도 지웠어요' : ''), { ms: 3000 });
      });
      return;
    }
    const defaultPay = (FT.App && FT.App.ui && FT.App.ui.lastPay) || 'cash';
    const defaultBudget = (FT.App && FT.App.ui && FT.App.ui.expScope === 'kid') ? 'kid' : 'family';
    const day0 = (t.days.includes(S.todayIso()) ? S.todayIso() : t.days[0]) || S.todayIso();
    let pay = S.payKey(defaultPay);
    let budget = defaultBudget;
    let unsubRates = null;
    let totalEdited = false;
    const unit0 = (s.price != null && s.price !== '' && Number.isFinite(Number(s.price))) ? String(Number(s.price)) : '';
    const sh = FT.UI.openSheet({
      kicker: '🛍️ 구매 확정 · ' + s.store,
      title: s.nameKo,
      onClose: function () { if (unsubRates) { try { unsubRates(); } catch (e) { /* ignore */ } unsubRates = null; } },
      body: '' +
        '<div class="sb-head">' +
          '<span class="tk-kind k-etc">' + esc(s.store) + '</span>' +
          (s.price != null ? '<span class="sb-est">적어 둔 가격 <b>' + esc(S.money(s.cur, s.price)) + '</b></span>' : '<span class="sb-est">적어 둔 가격 없음</span>') +
        '</div>' +
        '<p class="sb-hint">실제로 낸 <b>단가 · 개수</b>를 넣으면 <b>총 금액</b>이 바로 계산돼요.<br>결제 수단을 고쳐서 확정하면 <b>경비에 자동으로 추가</b>돼요.</p>' +
        '<div class="sb-calc" id="sbCalc">' +
          '<div class="row2">' +
            '<label class="field"><span>단가</span><input class="input" id="sbUnit" inputmode="decimal" autocomplete="off" placeholder="예: 1320" value="' + esc(unit0) + '"></label>' +
            '<label class="field"><span>통화</span><select class="input" id="sbCur">' +
              S.CURRENCIES.map((c) => '<option value="' + c.code + '"' + (c.code === (s.cur || defaultCur(t)) ? ' selected' : '') + '>' + c.sym + ' ' + c.name + ' (' + c.code + ')</option>').join('') +
            '</select></label>' +
          '</div>' +
          '<div class="row2">' +
            '<div class="field"><span>개수</span><div class="qty-step" role="group" aria-label="개수">' +
              '<button type="button" id="sbQtyMinus" aria-label="개수 1 줄이기">−</button>' +
              '<input id="sbQty" inputmode="numeric" autocomplete="off" value="1" aria-label="개수">' +
              '<button type="button" id="sbQtyPlus" aria-label="개수 1 늘리기">＋</button>' +
            '</div></div>' +
            '<label class="field"><span>총 금액 <em class="sb-auto" id="sbAuto">단가 × 개수</em></span><input class="input sb-total" id="sbTotal" inputmode="decimal" autocomplete="off" placeholder="0" value="' + esc(unit0) + '"></label>' +
          '</div>' +
          '<div class="ex-preview sb-preview" id="sbPreview" hidden></div>' +
        '</div>' +
        '<div class="field"><span>결제 수단</span><div class="seg sm four payseg" id="sbPay">' +
          S.PAY_METHODS.map((m) => '<button type="button" data-v="' + m.key + '" class="' + (pay === m.key ? 'on' : '') + '">' + m.ico + ' ' + esc(m.label) + '</button>').join('') +
        '</div></div>' +
        '<div class="row2">' +
          '<div class="field"><span>지출 구분</span><div class="seg sm" id="sbBudget">' +
            '<button type="button" data-v="family" class="' + (budget !== 'kid' ? 'on' : '') + '">가족 경비</button>' +
            '<button type="button" data-v="kid" class="' + (budget === 'kid' ? 'on' : '') + '">아이 용돈</button>' +
          '</div></div>' +
          '<label class="field"><span>산 날</span><select class="input" id="sbDate">' +
            t.days.map((d) => '<option value="' + d + '"' + (d === day0 ? ' selected' : '') + '>' + S.dateWithWeek(d) + '</option>').join('') +
          '</select></label>' +
        '</div>' +
        '<label class="field"><span>경비 메모 (선택)</span><input class="input" id="sbMemo" maxlength="50" placeholder="예: 돈키호테 3층 · 면세" value="' + esc([s.store, s.memo].filter(Boolean).join(' · ')) + '"></label>' +
        '<div class="note-box sb-note">확정하면 「쇼핑」 경비로 넣고, 쇼핑 항목을 <b>샀어요</b>로 바꿔요. 개수가 2개 이상이면 경비 이름에 <b>× N개</b>가 함께 남아요.<br>같은 버튼을 다시 누르면 표시와 경비를 함께 풀 수 있어요.</div>' +
        '<div class="sheet-foot split">' +
          '<button class="btn ghost" type="button" id="sbCancel">취소</button>' +
          '<button class="btn primary" type="button" id="sbSave">✓ 구매 확정 · 경비에 넣기</button>' +
        '</div>'
    });
    const $ = (q) => sh.body.querySelector(q);
    function defaultCur(tr) { return tr.kind === 'domestic' ? 'KRW' : ((FT.Rates && FT.Rates.currencyForTrip && FT.Rates.currencyForTrip(tr)) || 'JPY'); }
    function parseAmt(v) {
      const raw = String(v == null ? '' : v).replace(/[,\s₩¥$€₫]/g, '');
      if (raw === '') return null;
      const n = Number(raw);
      return (Number.isFinite(n) && n >= 0) ? n : null;
    }
    function round2(n) { return Math.round(n * 100) / 100; }
    function readQty() {
      const digits = String($('#sbQty').value || '').replace(/[^\d]/g, '');
      const n = Math.floor(Number(digits));
      return (digits !== '' && Number.isFinite(n) && n >= 1) ? n : null;
    }
    function applyQty(n) {
      const q = Math.max(1, Math.floor(Number(n) || 1));
      $('#sbQty').value = String(q);
      const minus = $('#sbQtyMinus');
      minus.disabled = q <= 1;
      minus.setAttribute('aria-disabled', q <= 1 ? 'true' : 'false');
      return q;
    }
    function calcTotalFromUnit() {
      const u = parseAmt($('#sbUnit').value);
      const q = readQty();
      if (u == null || q == null) return null;
      return round2(u * q);
    }
    function setTotal(v) { $('#sbTotal').value = v == null ? '' : String(v); }
    function recalcTotal() {
      const u = parseAmt($('#sbUnit').value);
      if (u == null) { updatePreview(); return; } // 단가가 비어 있으면 사용자가 넣은 총 금액을 그대로 둔다
      totalEdited = false;
      setTotal(calcTotalFromUnit());
      updatePreview();
    }
    function updatePreview() {
      const box = $('#sbPreview');
      const cur = $('#sbCur').value;
      const total = parseAmt($('#sbTotal').value);
      const unit = parseAmt($('#sbUnit').value);
      const qty = readQty();
      if (!(total > 0)) { box.hidden = true; box.innerHTML = ''; return; }
      let line = '총 ' + S.money(cur, total);
      let rateLine = '';
      if (cur !== 'KRW' && FT.Rates) {
        const r = FT.Rates.convert(t, total, cur, { date: $('#sbDate').value });
        if (r.krw > 0) {
          line += ' ≈ ' + FT.Rates.krwText(r.krw);
          rateLine = FT.Rates.rateLine(cur, $('#sbDate').value);
        }
      }
      const bits = [];
      if (unit != null && qty != null) bits.push('단가 ' + S.money(cur, unit) + ' × ' + qty + '개');
      if (totalEdited) bits.push('총 금액 직접 입력');
      box.hidden = false;
      box.innerHTML = '<b>' + esc(line) + '</b>' +
        (bits.length ? '<small class="sb-pform">' + esc(bits.join(' · ')) + '</small>' : '') +
        (rateLine ? '<small>' + esc(rateLine) + '</small>' : '');
    }
    /* 단가 · 개수 → 총 금액 자동 계산 · 총 금액을 직접 고치면 그 값을 그대로 쓴다 */
    $('#sbUnit').addEventListener('input', recalcTotal);
    $('#sbTotal').addEventListener('input', () => { totalEdited = true; updatePreview(); });
    $('#sbQty').addEventListener('input', (e) => {
      const digits = String(e.target.value || '').replace(/[^\d]/g, '');
      if (digits !== e.target.value) e.target.value = digits;
      if (digits === '') { $('#sbQtyMinus').disabled = true; updatePreview(); return; }
      const q = Math.max(1, Math.floor(Number(digits)) || 1);
      $('#sbQtyMinus').disabled = q <= 1;
      recalcTotal();
    });
    $('#sbQty').addEventListener('blur', () => {
      applyQty(readQty() || 1);
      recalcTotal();
    });
    $('#sbQtyMinus').addEventListener('click', () => {
      applyQty((readQty() || 1) - 1);
      recalcTotal();
    });
    $('#sbQtyPlus').addEventListener('click', () => {
      applyQty((readQty() || 1) + 1);
      recalcTotal();
    });
    $('#sbCur').addEventListener('change', updatePreview);
    $('#sbDate').addEventListener('change', updatePreview);
    if (FT.Rates) unsubRates = FT.Rates.subscribe(updatePreview);
    applyQty(1);
    updatePreview();
    $('#sbPay').addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      pay = S.payKey(b.getAttribute('data-v'));
      sh.body.querySelectorAll('#sbPay button').forEach((x) => x.classList.toggle('on', x === b));
      if (pay === 'kid') {
        budget = 'kid';
        sh.body.querySelectorAll('#sbBudget button').forEach((x) => x.classList.toggle('on', x.getAttribute('data-v') === 'kid'));
      }
    });
    $('#sbBudget').addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      budget = b.getAttribute('data-v') === 'kid' ? 'kid' : 'family';
      sh.body.querySelectorAll('#sbBudget button').forEach((x) => x.classList.toggle('on', x === b));
    });
    $('#sbCancel').addEventListener('click', () => sh.close());
    $('#sbSave').addEventListener('click', () => {
      const cur = $('#sbCur').value;
      const total = parseAmt($('#sbTotal').value);
      if (total == null) { FT.UI.toast('총 금액을 숫자로 넣어 주세요'); return; }
      const qty = applyQty(readQty() || 1);
      let unit = parseAmt($('#sbUnit').value);
      if (unit == null && total > 0) unit = round2(total / qty);
      const ex = S.purchaseShopping(t, s.id, {
        amount: total, unit: unit, qty: qty, cur: cur, pay: pay, budget: budget, date: $('#sbDate').value, memo: $('#sbMemo').value.trim()
      });
      if (!ex) { FT.UI.toast('구매 확정을 저장하지 못했어요'); return; }
      if (FT.App && FT.App.ui) { FT.App.ui.lastPay = pay; FT.App.ui.shopView = 'done'; FT.App.ui.shopSub = 'list'; }
      sh.close();
      if (FT.App && FT.App.render) FT.App.render();
      FT.UI.toast('구매 확정! 경비에 ' + S.money(cur, total) + (qty > 1 ? ' (' + qty + '개)' : '') + ' · ' + S.payLabel(pay) + '로 넣고 구매완료로 옮겼어요', { ms: 3400 });
    });
  }

  /* ========================================================== 🛒 일본 쇼핑리스트에서 가져오기 */
  const JP_STORE_MAP = {
    kaldi: '칼디', donki: '돈키호테', drug: '드럭스토어', seven: '세븐일레븐', lawson: '로손',
    famima: '패밀리마트', muji: '무인양품', daiso: '다이소', standard: '스탠다드 프로덕츠',
    uniqlo: '유니클로', loft: '로프트', etc: '기타', conv: '기타'
  };
  function parseJpPrice(v) {
    const m = String(v == null ? '' : v).replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
    return m ? Number(m[1]) : null;
  }
  function readJpLocal() {
    const rd = (key, fb) => { try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v == null ? fb : v; } catch (e) { return fb; } };
    const items = rd('jp_shop_user_items_v1', []);
    const checks = rd('jp_shop_checked_v1', {});
    const memos = rd('jp_shop_memo_v1', {});
    return {
      items: Array.isArray(items) ? items.filter((i) => i && i.id && i.name) : [],
      checks: (checks && typeof checks === 'object') ? checks : {},
      memos: (memos && typeof memos === 'object') ? memos : {}
    };
  }
  async function loadJpDefaults() {
    // 같은 주소(yuuunjk.github.io)의 japan-shopping 기본 목록(공식)을 읽어 본다 — 실패하면 조용히 건너뜀
    if (!/(^|\.)yuuunjk\.github\.io$/.test(location.hostname)) return [];
    try {
      const res = await fetch('/japan-shopping/index.html', { cache: 'force-cache' });
      if (!res.ok) return [];
      const html = await res.text();
      const m = html.match(/const DEFAULT_ITEMS\s*=\s*(\[[\s\S]*?\n\]);/);
      if (!m) return [];
      const arr = (new Function('return (' + m[1] + ');'))();
      return Array.isArray(arr) ? arr.filter((x) => x && x.id && x.name) : [];
    } catch (e) { return []; }
  }
  async function openJpShopImport(t) {
    if (!t) return;
    const local = readJpLocal();
    const defaults = await loadJpDefaults();
    const checks = local.checks || {};
    const memos = local.memos || {};
    const userIds = new Set(local.items.map((i) => i.id));
    const all = local.items.map((i) => Object.assign({}, i, { _official: false }))
      .concat(defaults.filter((d) => !userIds.has(d.id) && checks[d.id]).map((d) => Object.assign({}, d, { _official: true })));
    const existingNames = new Set((t.shopping || []).map((s) => (s.nameKo || '').trim()));
    const rows = all.map((it) => {
      const store = JP_STORE_MAP[it.cat] || '기타';
      const nameKo = String(it.name || '').trim();
      const price = parseJpPrice(it.price);
      const memo = String(memos[it.id] || it.sub || '').trim();
      const exists = existingNames.has(nameKo);
      return { id: it.id, nameKo: nameKo, nameOrig: String(it.nameJa || '').trim(), store: store, price: price, cur: 'JPY', memo: memo, checkedJp: !!checks[it.id], exists: exists };
    }).filter((r) => r.nameKo);
    const fresh = rows.filter((r) => !r.exists);

    const sh = FT.UI.openSheet({
      kicker: '🛒 일본 쇼핑리스트(japan-shopping)에서 가져오기',
      title: '쇼핑리스트 불러오기',
      body: '' +
        (rows.length
          ? '<p class="jpi-hint">이 기기의 <b>일본 쇼핑리스트</b>에서 찾은 물건이에요. 담아 둔 뒤 <b>샀어요</b>를 누르면 실제 가격 · 결제 수단을 고쳐 경비에 넣을 수 있어요.</p>' +
            (fresh.length
              ? '<div class="jpi-list" id="jpiList">' + fresh.map((r, i) =>
                  '<label class="jpi-row"><input type="checkbox" data-i="' + i + '" checked>' +
                    '<span class="jpi-txt"><b>' + esc(r.nameKo) + '</b><small>' + esc([r.nameOrig, r.store, (r.price != null ? S.money(r.cur, r.price) : ''), (r.checkedJp ? '🛒 샀어요 표시됨' : '')].filter(Boolean).join(' · ')) + '</small>' +
                    (r.memo ? '<em>' + esc(r.memo) + '</em>' : '') + '</span></label>').join('') + '</div>' +
                (rows.length > fresh.length ? '<p class="jpi-skip">이미 famtrip 쇼핑리스트에 있는 ' + (rows.length - fresh.length) + '개는 건너뛰어요.</p>' : '') +
                '<div class="sheet-foot split">' +
                  '<button class="btn ghost" type="button" id="jpiCancel">닫기</button>' +
                  '<button class="btn primary" type="button" id="jpiAdd">선택한 ' + fresh.length + '개 담기</button>' +
                '</div>'
              : '<div class="note-box">' + rows.length + '개가 모두 이미 famtrip 쇼핑리스트에 있어요.</div><div class="sheet-foot"><button class="btn ghost" type="button" id="jpiCancel">닫기</button></div>')
          : '<div class="jpi-empty"><div class="jpie-ico">🛒</div><b>가져올 물건을 찾지 못했어요</b>' +
            '<span>같은 브라우저에서 <b>일본 쇼핑리스트</b>(japan-shopping)에 물건을 직접 추가해 두면<br>여기로 가져와 famtrip 쇼핑리스트에 담을 수 있어요.<br><small>※ 공식 목록에서 「샀어요」만 체크한 항목은 이름을 읽을 수 없으면 건너뛰어요.</small></span>' +
            '<button class="btn ghost sm" type="button" id="jpiCancel" style="margin-top:10px">닫기</button></div>')
    });
    sh.body.addEventListener('change', (e) => {
      if (!e.target.closest('#jpiList')) return;
      const btn = sh.body.querySelector('#jpiAdd');
      if (!btn) return;
      const n = sh.body.querySelectorAll('#jpiList input[type=checkbox]:checked').length;
      btn.textContent = '선택한 ' + n + '개 담기';
    });
    sh.body.addEventListener('click', (e) => {
      if (e.target.closest('#jpiCancel')) { sh.close(); return; }
      if (e.target.closest('#jpiAdd')) {
        const picked = [];
        sh.body.querySelectorAll('#jpiList input[type=checkbox]:checked').forEach((cb) => {
          const r = fresh[Number(cb.getAttribute('data-i'))];
          if (r) picked.push(r);
        });
        if (!picked.length) { FT.UI.toast('담을 물건을 하나 이상 골라 주세요'); return; }
        let added = 0;
        picked.forEach((r) => {
          if (!t.stores.includes(r.store)) t.stores.push(r.store);
          t.shopping.push({
            id: S.uid('sh'), store: r.store, nameOrig: r.nameOrig, nameKo: r.nameKo,
            price: r.price, cur: r.cur, bought: false, vote: null,
            captureId: null, captureSrc: null, memo: r.memo || ''
          });
          added++;
        });
        t.updatedAt = Date.now();
        if (FT.App && FT.App.ui && picked.length) { FT.App.ui.store = picked[0].store; FT.App.ui.shopAll = false; FT.App.ui.shopView = 'wish'; }
        S.save('shopping');
        sh.close();
        FT.UI.toast('쇼핑리스트에 ' + added + '개 담았어요 · 샀으면 샀어요를 눌러 경비로 확정해요', { ms: 3400 });
      }
    });
  }

  /* ========================================================== 셸 동작 등록 */
  Object.assign(A, {
    'open-tickets': function () { openTickets(); },
    'open-wallet': function () { openWallet(); }
  });

  FT.Vault = {
    openTickets: openTickets, openTicketView: openTicketView, openTicketForm: openTicketForm,
    openWallet: openWallet, openShopBuy: openShopBuy, openJpShopImport: openJpShopImport
  };
})(window.FT = window.FT || {});
