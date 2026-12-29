/* ============================================================
   attach.js — v1.8.0-r1 📄 예약서 · 바우처 파일(PDF · 이미지) 첨부 · 보관 · 바로 열람

   · 숙소(기간별 숙소)와 🎫 티켓 · 바우처에 PDF · 이미지 파일을 여러 개 첨부한다
   · 이미지는 가벼운 JPEG(긴 변 1400px)로 줄여 저장, PDF는 2MB 이하만 올린다
   · 첨부는 trip.stays[].attachments / trip.tickets[].attachments 에 dataUrl 로 들어가
     localStorage · 구글 드라이브 동기화(sync.js)와 그대로 호환된다
   · PDF는 pdf.js(vendor/pdf.min.js · 필요할 때만 불러옴)로 앱 안 모달에서 직접 그려 보여 주고,
     "새 탭에서 열기" · "저장" 은 Blob URL 로 열어 모바일 Chrome · 삼성 인터넷에서도 확실히 열린다
   ============================================================ */
(function (FT) {
  'use strict';
  const S = FT.Store;
  const esc = S.esc;

  const ACCEPT = 'image/*,application/pdf,.pdf';
  const MAX_PDF = 2 * 1024 * 1024;      /* PDF 한 개 2MB */
  const STORE_LIMIT = 4600000;          /* localStorage(약 5MB) 중 앱 상태에 둘 수 있는 문자 수 한도 */
  let pdfLibPromise = null;

  /* ---------------------------------------------------------- helpers */
  function fmtSize(a) {
    const kb = a && (a.kind === 'pdf' ? Math.round((a.size || 0) / 1024) : (a.kb || 0));
    const n = Math.max(1, Number(kb) || Math.max(1, Math.round((a && a.size || 0) / 1024)));
    if (a && a.kind === 'pdf' && (a.size || 0) >= 1024 * 1024) return ((a.size / 1024 / 1024).toFixed(1)) + 'MB';
    return n >= 1024 ? (n / 1024).toFixed(1) + 'MB' : n + 'KB';
  }
  function isPdfFile(file) {
    if (!file) return false;
    const t = String(file.type || '').toLowerCase();
    const n = String(file.name || '').toLowerCase();
    return t === 'application/pdf' || /\.pdf$/.test(n);
  }
  function isImageFile(file) {
    if (!file) return false;
    const t = String(file.type || '').toLowerCase();
    const n = String(file.name || '').toLowerCase();
    return /^image\//.test(t) || /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/.test(n);
  }
  function safeFileName(name) {
    return String(name || 'file').replace(/[\\/:*?"<>|]+/g, '_').trim().slice(0, 80) || 'file';
  }
  function stateChars() {
    try { return JSON.stringify(S.state()).length; } catch (e) { return 0; }
  }
  function readAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result || ''));
      fr.onerror = () => reject(new Error('파일을 읽지 못했어요'));
      fr.readAsDataURL(file);
    });
  }
  function b64ToBlob(b64, mime) {
    const bin = atob(b64 || '');
    const len = bin.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime || 'application/octet-stream' });
  }
  function dataUrlToBlob(dataUrl, mime) {
    const s = String(dataUrl || '');
    const i = s.indexOf(',');
    if (i < 0) return new Blob([], { type: mime || 'application/octet-stream' });
    const head = s.slice(0, i);
    const m = /^data:([^;,]+)/i.exec(head);
    const type = mime || (m ? m[1] : 'application/octet-stream');
    if (/;base64/i.test(head)) return b64ToBlob(s.slice(i + 1), type);
    return new Blob([decodeURIComponent(s.slice(i + 1))], { type: type });
  }

  /* ---------------------------------------------------------- 파일 → 첨부 항목 */
  /** 고른 파일들을 첨부 항목으로 만든다. currentList = 폼에 이미 담겨 있는(아직 저장 전) 목록 */
  async function addFiles(files, currentList) {
    const items = [];
    const errors = [];
    let pendingChars = (currentList || []).reduce((n, a) => n + String((a && a.dataUrl) || '').length, 0);
    const baseChars = stateChars();
    for (let i = 0; i < (files || []).length; i++) {
      const file = files[i];
      try {
        const pdf = isPdfFile(file);
        const img = !pdf && isImageFile(file);
        if (!pdf && !img) { errors.push((file.name || '파일') + ' — PDF·이미지 파일만 올릴 수 있어요'); continue; }
        if (pdf) {
          if (file.size > MAX_PDF) { errors.push((file.name || 'PDF') + ' — PDF는 2MB 이하만 올릴 수 있어요'); continue; }
          const raw = await readAsDataUrl(file);
          const comma = raw.indexOf(',');
          const b64 = comma >= 0 ? raw.slice(comma + 1) : '';
          if (!/^JVBER/i.test(b64)) { errors.push((file.name || '파일') + ' — 올바른 PDF 파일이 아니에요'); continue; }
          const dataUrl = 'data:application/pdf;base64,' + b64;
          if (baseChars + pendingChars + dataUrl.length + 1200 > STORE_LIMIT) {
            errors.push((file.name || 'PDF') + ' — 저장 공간이 부족해요 (큰 PDF는 화면 캡처 이미지로 올려 주세요)'); continue;
          }
          pendingChars += dataUrl.length;
          const size = file.size || Math.round(b64.length * 3 / 4);
          items.push({
            id: S.uid('att'), kind: 'pdf', mime: 'application/pdf',
            name: String(file.name || '예약서.pdf').slice(0, 80), dataUrl: dataUrl,
            size: size, kb: Math.max(1, Math.round(size / 1024)), w: 0, h: 0
          });
        } else {
          const th = await FT.Photos.makeThumb(file, 1400, 0.84);
          const dataUrl = th.dataUrl;
          if (baseChars + pendingChars + dataUrl.length + 1200 > STORE_LIMIT) {
            errors.push((file.name || '사진') + ' — 저장 공간이 부족해요 (다른 예약서를 정리하거나 사진을 줄여 주세요)'); continue;
          }
          pendingChars += dataUrl.length;
          items.push({
            id: S.uid('att'), kind: 'image', mime: 'image/jpeg',
            name: String(file.name || '예약서.jpg').slice(0, 80), dataUrl: dataUrl,
            size: (th.kb || 1) * 1024, kb: th.kb || 1, w: th.w || 0, h: th.h || 0
          });
        }
      } catch (e) {
        errors.push((file && file.name || '파일') + ' — 열지 못했어요');
      }
    }
    return { items: items, errors: errors };
  }

  /** 파일 고르기 창(accept=image/*,application/pdf,.pdf)을 열고 첨부 항목으로 돌려준다 */
  async function pickAndTake(currentList) {
    const files = await FT.UI.pickFiles({ accept: ACCEPT, multiple: true });
    if (!files.length) return { items: [], errors: [] };
    FT.UI.toast((files.length > 1 ? files.length + '개 파일' : '파일') + '을 가볍게 정리하는 중…', { ms: 1500 });
    return addFiles(files, currentList);
  }

  /* ---------------------------------------------------------- 첨부 목록 HTML (폼 안) */
  function label(list) {
    const n = Array.isArray(list) ? list.length : 0;
    return '📄 예약서 ' + n;
  }
  function rowHTML(a) {
    const pdf = a.kind === 'pdf';
    return '<div class="att-row" data-att-id="' + esc(a.id) + '">' +
        '<span class="att-ic ' + (pdf ? 'pdf' : 'img') + '" aria-hidden="true">' + (pdf ? '📄' : '🖼️') + '</span>' +
        '<span class="att-tx"><b>' + esc(a.name) + '</b><small>' + (pdf ? 'PDF' : '이미지') + ' · ' + esc(fmtSize(a)) + '</small></span>' +
        '<button class="att-b" type="button" data-att="view" data-id="' + esc(a.id) + '" aria-label="' + esc(a.name) + ' 크게 보기">보기</button>' +
        '<button class="att-x" type="button" data-att="del" data-id="' + esc(a.id) + '" aria-label="' + esc(a.name) + ' 지우기">✕</button>' +
      '</div>';
  }
  function listHTML(list) {
    if (!list || !list.length) {
      return '<div class="att-empty">아직 올린 예약서가 없어요 · PDF나 사진을 올려 두면 여행 중 바로 꺼내 볼 수 있어요</div>';
    }
    return list.map((a) => rowHTML(a)).join('');
  }
  /** 숙소 · 티켓 폼에 넣는 첨부 영역 전체 */
  function fieldHTML(list, opts) {
    const o = opts || {};
    return '<div class="field att-field" data-att-field>' +
        '<span>' + esc(o.label || '예약 확인서 · 예약 파일 (선택 · PDF · 이미지 여러 개)') + '</span>' +
        '<div class="att-box" data-att-box>' + listHTML(list) + '</div>' +
        '<div class="att-tools">' +
          '<button class="btn soft sm att-pick" type="button" data-att-pick>📎 PDF · 이미지 올리기</button>' +
        '</div>' +
        '<small class="hint">' + esc(o.hint || 'PDF는 2MB까지 · 사진은 가볍게 줄여 앱 안에 저장돼요 · 인터넷이 없어도 바로 열려요') + '</small>' +
      '</div>';
  }

  /* ---------------------------------------------------------- PDF (pdf.js · 필요할 때만) */
  function loadPdfLib() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (!pdfLibPromise) {
      pdfLibPromise = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = new URL('vendor/pdf.min.js', document.baseURI).href;
        s.async = true;
        s.onload = () => {
          if (!window.pdfjsLib) { reject(new Error('pdfjs')); return; }
          try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('vendor/pdf.worker.min.js', document.baseURI).href; } catch (e) { /* ignore */ }
          resolve(window.pdfjsLib);
        };
        s.onerror = () => reject(new Error('pdfjs load'));
        document.head.appendChild(s);
      }).catch((e) => { pdfLibPromise = null; throw e; });
    }
    return pdfLibPromise;
  }
  function pdfBytes(dataUrl) {
    const s = String(dataUrl || '');
    const i = s.indexOf(',');
    const bin = atob(i >= 0 ? s.slice(i + 1) : s);
    const bytes = new Uint8Array(bin.length);
    for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
    return bytes;
  }

  /* ---------------------------------------------------------- 크게 보기 모달 (이미지 · PDF) */
  function openViewer(opts) {
    const list = (opts && Array.isArray(opts.attachments)) ? opts.attachments : [];
    if (!list.length) { FT.UI.toast((opts && opts.emptyToast) || '첨부된 예약서가 없어요'); return null; }
    let idx = 0;
    if (opts && opts.startId) { const f = list.findIndex((a) => a.id === opts.startId); if (f >= 0) idx = f; }
    const blobUrls = new Map();
    let pdfDoc = null, pdfDocId = null, pdfPage = 1, renderSeq = 0;
    let closed = false;

    function urlFor(a) {
      if (blobUrls.has(a.id)) return blobUrls.get(a.id);
      let u = '';
      try { u = URL.createObjectURL(dataUrlToBlob(a.dataUrl, a.mime)); } catch (e) { u = a.dataUrl || ''; }
      blobUrls.set(a.id, u);
      return u;
    }
    function cleanup() {
      closed = true;
      renderSeq++;
      blobUrls.forEach((u) => { if (/^blob:/.test(u)) { try { URL.revokeObjectURL(u); } catch (e) { /* ignore */ } } });
      blobUrls.clear();
      if (pdfDoc) { try { pdfDoc.destroy(); } catch (e) { /* ignore */ } pdfDoc = null; pdfDocId = null; }
    }

    const sh = FT.UI.openSheet({
      kicker: (opts && opts.kicker) || '📄 예약서 보기',
      title: (opts && opts.title) || '예약서 보기',
      wide: true,
      onClose: cleanup,
      body: '<div class="attv" id="attv"></div>'
    });
    const root = sh.body.querySelector('#attv');
    const current = () => list[idx] || list[0];

    function draw() {
      const a = current();
      const pdf = a.kind === 'pdf';
      const url = urlFor(a);
      const chips = list.length > 1
        ? '<div class="attv-chips" aria-label="예약서 고르기">' + list.map((x, i) =>
            '<button type="button" class="attv-chip' + (i === idx ? ' on' : '') + '" data-attv="pick" data-i="' + i + '" aria-pressed="' + (i === idx) + '">' +
            (x.kind === 'pdf' ? '📄' : '🖼️') + ' <span>' + esc(x.name) + '</span></button>').join('') + '</div>'
        : '';
      root.innerHTML = chips +
        '<div class="attv-file">' +
          '<span class="att-ic ' + (pdf ? 'pdf' : 'img') + '" aria-hidden="true">' + (pdf ? '📄' : '🖼️') + '</span>' +
          '<div class="attv-tx"><b>' + esc(a.name) + '</b><small>' + (pdf ? 'PDF' : '이미지') + ' · ' + esc(fmtSize(a)) +
            (list.length > 1 ? ' · ' + (idx + 1) + ' / ' + list.length : '') + '</small></div>' +
        '</div>' +
        (pdf
          ? '<div class="attv-stage" id="attvStage">' +
              '<div class="attv-loading" id="attvLoading">📄 PDF 여는 중…</div>' +
              '<canvas class="attv-canvas" id="attvCanvas" hidden></canvas>' +
            '</div>' +
            '<div class="attv-pager" id="attvPager" hidden>' +
              '<button type="button" class="attv-pg" data-attv="prev" aria-label="이전 쪽">‹ 이전</button>' +
              '<span id="attvPage"></span>' +
              '<button type="button" class="attv-pg" data-attv="next" aria-label="다음 쪽">다음 ›</button>' +
            '</div>'
          : '<div class="attv-stage img"><img id="attvImg" src="' + esc(a.dataUrl) + '" alt="' + esc(a.name) + '"></div>') +
        '<div class="attv-btns">' +
          '<a class="btn primary" id="attvOpen" href="' + esc(url) + '" target="_blank" rel="noopener">↗ 새 탭에서 열기</a>' +
          '<a class="btn soft" id="attvSave" href="' + esc(url) + '" download="' + esc(safeFileName(a.name)) + '">⬇ 저장</a>' +
        '</div>' +
        '<p class="attv-note">' + (pdf
          ? '📴 PDF는 인터넷 없이도 앱 안에서 그려 보여 줘요 · 새 탭에서 열기 · 저장은 휴대폰 PDF 뷰어로 열려요'
          : '📴 인터넷이 없어도 앱 안에 저장된 이미지로 그대로 열려요') + '</p>';
      if (pdf) renderPdf(a);
    }

    async function renderPdf(a) {
      const seq = ++renderSeq;
      const stage = root.querySelector('#attvStage');
      const loading = root.querySelector('#attvLoading');
      const canvas = root.querySelector('#attvCanvas');
      const pager = root.querySelector('#attvPager');
      if (!stage || !canvas) return;
      try {
        const lib = await loadPdfLib();
        if (closed || seq !== renderSeq) return;
        let doc;
        if (pdfDoc && pdfDocId === a.id) doc = pdfDoc;
        else {
          if (pdfDoc) { try { pdfDoc.destroy(); } catch (e) { /* ignore */ } }
          doc = await lib.getDocument({ data: pdfBytes(a.dataUrl) }).promise;
          if (closed || seq !== renderSeq) { try { doc.destroy(); } catch (e) { /* ignore */ } return; }
          pdfDoc = doc; pdfDocId = a.id; pdfPage = 1;
        }
        if (pdfPage > doc.numPages) pdfPage = doc.numPages;
        if (pdfPage < 1) pdfPage = 1;
        const page = await doc.getPage(pdfPage);
        if (closed || seq !== renderSeq) return;
        const vp1 = page.getViewport({ scale: 1 });
        const maxW = Math.min(Math.max((stage.clientWidth || 320) - 16, 240), 680);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const vp = page.getViewport({ scale: (maxW * dpr) / (vp1.width || maxW) });
        canvas.width = Math.max(1, Math.round(vp.width));
        canvas.height = Math.max(1, Math.round(vp.height));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, canvas.width, canvas.height);
        loading.hidden = false; loading.textContent = '📄 PDF 그리는 중…';
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        if (closed || seq !== renderSeq) return;
        canvas.hidden = false;
        loading.hidden = true;
        if (pager) {
          if (doc.numPages > 1) {
            pager.hidden = false;
            const pgText = root.querySelector('#attvPage');
            if (pgText) pgText.textContent = pdfPage + ' / ' + doc.numPages + '쪽';
            const prev = root.querySelector('[data-attv="prev"]');
            const next = root.querySelector('[data-attv="next"]');
            if (prev) prev.disabled = pdfPage <= 1;
            if (next) next.disabled = pdfPage >= doc.numPages;
          } else { pager.hidden = true; }
        }
      } catch (e) {
        if (closed || seq !== renderSeq) return;
        if (loading) {
          loading.hidden = false;
          loading.innerHTML = '앱 안에서 PDF를 그리지 못했어요.<br>아래 <b>새 탭에서 열기</b>나 <b>저장</b>을 눌러 주세요.';
        }
      }
    }

    root.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-attv="pick"]');
      if (chip) {
        const i = Number(chip.getAttribute('data-i')) || 0;
        if (i !== idx) { idx = i; renderSeq++; draw(); }
        return;
      }
      const pg = e.target.closest('[data-attv="prev"], [data-attv="next"]');
      if (pg && pdfDoc && pdfDocId === current().id) {
        const step = pg.getAttribute('data-attv') === 'next' ? 1 : -1;
        const np = pdfPage + step;
        if (np >= 1 && np <= pdfDoc.numPages) { pdfPage = np; renderPdf(current()); }
      }
    });

    draw();
    return sh;
  }

  /* ---------------------------------------------------------- 내보내기 */
  FT.Attach = {
    ACCEPT: ACCEPT, MAX_PDF: MAX_PDF,
    fmtSize: fmtSize, isPdfFile: isPdfFile, isImageFile: isImageFile,
    addFiles: addFiles, pickAndTake: pickAndTake,
    label: label, rowHTML: rowHTML, listHTML: listHTML, fieldHTML: fieldHTML,
    openViewer: openViewer, dataUrlToBlob: dataUrlToBlob
  };
})(window.FT = window.FT || {});
