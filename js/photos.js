/* ============================================================
   photos.js — 가족 사진 썸네일(IndexedDB) · 원본은 내 구글 드라이브에만

   · 평소 폰·패드에는 가벼운 압축 썸네일(10~20KB)만 IndexedDB 에 둔다
   · 원본은 사용자의 구글 드라이브(Apps Script)로만 올린다 (외부로 나가지 않음)
   · '원본 보기' 는 그때그때 드라이브에서 받아 메모리(ObjectURL)로만 보여 주고,
     사진 창을 닫을 때 URL.revokeObjectURL() 로 바로 비운다 (폰에 남는 원본 0MB)
   · 이 파일은 사진을 외부로 보내는 어떤 다른 연결도 갖지 않는다
   · v1.12.0: 🛍️ 쇼핑 사진(capture)도 드라이브로 함께 옮긴다 — 올리기 전에 최대 640px JPEG(0.72)로
     가볍게 줄이는 shrinkDataUrl · 드라이브에 올라간 표시(driveAt)를 IndexedDB 레코드에 남긴다
     (sync.js 가 읽고 씀 · 기존처럼 사진이 없어도 앱은 그대로 동작)
   ============================================================ */
(function (FT) {
  'use strict';

  const DB_NAME = 'family-travel-photos';
  const DB_VER = 1;
  let dbPromise = null;
  let useMemory = false;
  const mem = { thumbs: new Map(), captures: new Map() };
  const thumbCache = new Map();   // id → dataUrl
  const captureCache = new Map(); // id → dataUrl
  const openUrls = new Set();

  /* ------------------------------------------------ IndexedDB */
  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve) => {
      try {
        if (!window.indexedDB) { useMemory = true; resolve(null); return; }
        const req = indexedDB.open(DB_NAME, DB_VER);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('thumbs')) db.createObjectStore('thumbs', { keyPath: 'id' });
          if (!db.objectStoreNames.contains('captures')) db.createObjectStore('captures', { keyPath: 'id' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => { useMemory = true; resolve(null); };
        req.onblocked = () => { useMemory = true; resolve(null); };
      } catch (e) { useMemory = true; resolve(null); }
    });
    return dbPromise;
  }

  async function idbPut(storeName, obj) {
    if (useMemory) { mem[storeName].set(obj.id, obj); return; }
    const db = await openDb();
    if (!db || useMemory) { mem[storeName].set(obj.id, obj); return; }
    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).put(obj);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('저장 실패'));
      } catch (e) { reject(e); }
    });
  }
  async function idbGet(storeName, id) {
    if (useMemory) return mem[storeName].get(id) || null;
    const db = await openDb();
    if (!db || useMemory) return mem[storeName].get(id) || null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).get(id);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch (e) { resolve(null); }
    });
  }
  async function idbDel(storeName, id) {
    if (useMemory) { mem[storeName].delete(id); return; }
    const db = await openDb();
    if (!db || useMemory) { mem[storeName].delete(id); return; }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch (e) { resolve(); }
    });
  }
  async function idbAll(storeName) {
    if (useMemory) return Array.from(mem[storeName].values());
    const db = await openDb();
    if (!db || useMemory) return Array.from(mem[storeName].values());
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => resolve([]);
      } catch (e) { resolve([]); }
    });
  }

  /* ------------------------------------------------ image tools */
  function loadBitmap(file) {
    return new Promise((resolve, reject) => {
      if (typeof createImageBitmap === 'function') {
        createImageBitmap(file, { imageOrientation: 'from-image' }).then(resolve).catch(() => {
          const url = URL.createObjectURL(file);
          const img = new Image();
          img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
          img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('이 사진은 열 수 없어요')); };
          img.src = url;
        });
      } else {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('이 사진은 열 수 없어요')); };
        img.src = url;
      }
    });
  }
  function drawToCanvas(bmp, maxSide) {
    const w0 = bmp.width || bmp.naturalWidth;
    const h0 = bmp.height || bmp.naturalHeight;
    const scale = Math.min(1, maxSide / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * scale));
    const h = Math.max(1, Math.round(h0 * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFDFB';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bmp, 0, 0, w, h);
    return { canvas: canvas, w: w, h: h };
  }
  function kbOfDataUrl(dataUrl) {
    const i = dataUrl.indexOf(',');
    return Math.max(1, Math.round((dataUrl.length - i - 1) * 3 / 4 / 1024));
  }

  /** v1.12.0 — IndexedDB 에 저장된 캡처 dataUrl → 드라이브 동기화용 가벼운 JPEG (최대 640px · 0.72 → 보통 30~60KB)
     원본이 이미 그보다 작은 JPEG 이면 더 작은 쪽을 그대로 쓴다 */
  const CAP_MAX_DIM = 640;
  const CAP_QUALITY = 0.72;
  function shrinkDataUrl(dataUrl, maxDim, quality) {
    return new Promise((resolve, reject) => {
      if (!dataUrl || typeof dataUrl !== 'string') { reject(new Error('사진이 없어요')); return; }
      const img = new Image();
      img.onload = () => {
        try {
          const w0 = img.naturalWidth || img.width || 0;
          const h0 = img.naturalHeight || img.height || 0;
          if (!w0 || !h0) { reject(new Error('사진을 읽지 못했어요')); return; }
          const md = maxDim || CAP_MAX_DIM;
          const scale = Math.min(1, md / Math.max(w0, h0));
          const w = Math.max(1, Math.round(w0 * scale));
          const h = Math.max(1, Math.round(h0 * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#FFFDFB';
          ctx.fillRect(0, 0, w, h);
          ctx.imageSmoothingEnabled = true;
          try { ctx.imageSmoothingQuality = 'high'; } catch (e) { /* ignore */ }
          ctx.drawImage(img, 0, 0, w, h);
          const out = canvas.toDataURL('image/jpeg', quality || CAP_QUALITY);
          const origKb = kbOfDataUrl(dataUrl);
          const newKb = kbOfDataUrl(out);
          if (scale === 1 && /^data:image\/jpe?g/i.test(dataUrl) && origKb <= newKb) {
            resolve({ dataUrl: dataUrl, mime: 'image/jpeg', base64: dataUrl.slice(dataUrl.indexOf(',') + 1), w: w0, h: h0, kb: origKb, shrunk: false });
            return;
          }
          resolve({ dataUrl: out, mime: 'image/jpeg', base64: out.slice(out.indexOf(',') + 1), w: w, h: h, kb: newKb, shrunk: true });
        } catch (e) { reject(e); }
      };
      img.onerror = () => reject(new Error('사진을 읽지 못했어요'));
      img.src = dataUrl;
    });
  }

  /** 사진 파일 → 가벼운 썸네일(기본 480px, JPEG 0.72 → 보통 10~25KB) */
  async function makeThumb(file, maxSide, quality) {
    const bmp = await loadBitmap(file);
    const { canvas, w, h } = drawToCanvas(bmp, maxSide || 480);
    if (bmp.close) { try { bmp.close(); } catch (e) { /* ignore */ } }
    const dataUrl = canvas.toDataURL('image/jpeg', quality || 0.72);
    return { dataUrl: dataUrl, w: w, h: h, kb: kbOfDataUrl(dataUrl) };
  }

  /* v1.4.0-r2 — Gemini 로 보낼 캡처 준비 (항상 JPEG · 흰 배경 합성이라 PNG 투명도 없음 · 품질 0.85)
     · 보통 사진·캡처: 긴 변 ≤ 1600px 한 장
     · 휴대폰 긴 세로 스크린샷(세로 > 가로×1.6): 가로는 최대 1400px 까지 살리고 세로를 '가로×2' 이하 조각으로
       위에서 아래로 나눠(최대 6장) 글자가 작아지지 않게 보낸다 (긴 캡처도 읽힌다) */
  const AI_MAX_DIM = 1600;
  const AI_TALL_WIDTH = 1400;
  const AI_MAX_TILES = 6;
  const AI_TILE_ASPECT = 2;
  const AI_TILE_MAX_CHARS = 2800000; // 조각 하나 dataURL 최대(약 2MB) — 넘으면 품질을 조금 낮춰 다시 굽는다
  function sliceToJpeg(bmp, sx, sy, sw, sh, dw, dh, q) {
    const canvas = document.createElement('canvas');
    canvas.width = dw; canvas.height = dh;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, dw, dh);
    ctx.imageSmoothingEnabled = true;
    try { ctx.imageSmoothingQuality = 'high'; } catch (e) { /* ignore */ }
    ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, dw, dh);
    let quality = q;
    let url = canvas.toDataURL('image/jpeg', quality);
    while (url.length > AI_TILE_MAX_CHARS && quality > 0.5) {
      quality = Math.round((quality - 0.12) * 100) / 100;
      url = canvas.toDataURL('image/jpeg', quality);
    }
    return url;
  }
  /** 캡처 파일 → Gemini에 보낼 JPEG dataUrl 조각들 (긴 세로 캡처는 위→아래 조각으로 나눔) */
  async function fileToAiParts(file, quality) {
    const q = quality || 0.85;
    const openErr = () => new Error('이 이미지를 열 수 없어요. 다른 캡처로 다시 시도해 주세요.');
    let bmp;
    try { bmp = await loadBitmap(file); } catch (e) { throw openErr(); }
    const w0 = (bmp && (bmp.width || bmp.naturalWidth)) || 0;
    const h0 = (bmp && (bmp.height || bmp.naturalHeight)) || 0;
    if (!w0 || !h0) { if (bmp && bmp.close) { try { bmp.close(); } catch (e0) { /* ignore */ } } throw openErr(); }
    try {
      const urls = [];
      if (h0 <= w0 * 1.6) {
        /* 일반 사진·가로 캡처·영수증 사진: 긴 변 1600px 한 장 */
        const scale = Math.min(1, AI_MAX_DIM / Math.max(w0, h0));
        const w = Math.max(1, Math.round(w0 * scale));
        const h = Math.max(1, Math.round(h0 * scale));
        urls.push(sliceToJpeg(bmp, 0, 0, w0, h0, w, h, q));
        return { dataUrls: urls, mime: 'image/jpeg', tiles: 1, w: w, h: h, srcW: w0, srcH: h0, kb: kbOfDataUrl(urls[0]) };
      }
      /* 세로로 긴 스크린샷 */
      let scale = Math.min(1, AI_TALL_WIDTH / w0);
      let w = Math.max(1, Math.round(w0 * scale));
      let h = Math.max(1, Math.round(h0 * scale));
      const ratio = h0 / w0;
      if (ratio > AI_MAX_TILES * AI_TILE_ASPECT) {
        /* 아주 긴 전체 페이지 캡처: 6조각 안에 들어오도록 더 줄인다 */
        scale = Math.min(scale, (AI_MAX_TILES * AI_TILE_ASPECT) / ratio);
        w = Math.max(1, Math.round(w0 * scale));
        h = Math.max(1, Math.round(h0 * scale));
      }
      const maxTileH = Math.max(1, Math.round(w * AI_TILE_ASPECT));
      const n = Math.max(1, Math.min(AI_MAX_TILES, Math.ceil(h / maxTileH)));
      const tileH = Math.ceil(h / n);
      const syRatio = h0 / h;
      let kb = 0;
      for (let i = 0; i < n; i++) {
        const y0 = i * tileH;
        const th = Math.min(tileH, h - y0);
        if (th <= 0) break;
        const srcY = y0 * syRatio;
        const srcH = Math.max(1, Math.min(h0 - srcY, th * syRatio));
        const url = sliceToJpeg(bmp, 0, srcY, w0, srcH, w, th, q);
        urls.push(url);
        kb += kbOfDataUrl(url);
      }
      return { dataUrls: urls, mime: 'image/jpeg', tiles: urls.length, w: w, h: h, srcW: w0, srcH: h0, kb: kb };
    } finally {
      if (bmp && bmp.close) { try { bmp.close(); } catch (e1) { /* ignore */ } }
    }
  }

  /** 외부로 보내지 않고 이 기기 안에서만 읽기 위한 데이터 URL (용량 줄인 사본) */
  async function fileToDataUrl(file, maxSide, quality) {
    const bmp = await loadBitmap(file);
    const { canvas, w, h } = drawToCanvas(bmp, maxSide || 1400);
    if (bmp.close) { try { bmp.close(); } catch (e) { /* ignore */ } }
    const mime = 'image/jpeg';
    const dataUrl = canvas.toDataURL(mime, quality || 0.86);
    return { dataUrl: dataUrl, mime: mime, base64: dataUrl.slice(dataUrl.indexOf(',') + 1), w: w, h: h, kb: kbOfDataUrl(dataUrl) };
  }

  /** 큰 원본 파일은 2400px 이하로만 줄여 드라이브에 올린다 (원본이 그보다 작으면 그대로) */
  async function prepareOriginal(file) {
    const limit = 12 * 1024 * 1024;
    if (file.size <= limit) {
      const dataUrl = await new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result || ''));
        fr.onerror = () => reject(new Error('사진을 읽지 못했어요'));
        fr.readAsDataURL(file);
      });
      const mime = (file.type && file.type.indexOf('image/') === 0) ? file.type : 'image/jpeg';
      let base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
      // 이미지가 아니거나 data URL 이 아니면 그대로 base64 로
      if (dataUrl.indexOf(';base64,') < 0) base64 = dataUrl;
      return { base64: base64, mime: mime, kb: Math.round(file.size / 1024), name: file.name || 'photo.jpg' };
    }
    const small = await fileToDataUrl(file, 2400, 0.88);
    return { base64: small.base64, mime: small.mime, kb: small.kb, name: (file.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg' };
  }

  function blobToObjectUrl(blob) {
    const url = URL.createObjectURL(blob);
    openUrls.add(url);
    return url;
  }
  function b64ToBlob(base64, mime) {
    const bin = atob(base64 || '');
    const len = bin.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime || 'image/jpeg' });
  }
  function releaseUrl(url) {
    if (!url) return;
    try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ }
    openUrls.delete(url);
  }
  function releaseAll() {
    Array.from(openUrls).forEach((u) => { try { URL.revokeObjectURL(u); } catch (e) { /* ignore */ } });
    openUrls.clear();
  }
  function openUrlCount() { return openUrls.size; }

  /* ------------------------------------------------ thumbs & captures */
  function peekThumb(id) { return thumbCache.get(id) || ''; }
  function peekCapture(id) { return captureCache.get(id) || ''; }
  async function putThumb(id, dataUrl, tripId) {
    thumbCache.set(id, dataUrl);
    await idbPut('thumbs', { id: id, dataUrl: dataUrl, tripId: tripId || '', at: Date.now() });
  }
  async function getThumb(id) {
    if (thumbCache.has(id)) return thumbCache.get(id);
    const rec = await idbGet('thumbs', id);
    if (rec && rec.dataUrl) { thumbCache.set(id, rec.dataUrl); return rec.dataUrl; }
    return null;
  }
  async function putCapture(id, dataUrl, tripId, extra) {
    captureCache.set(id, dataUrl);
    const rec = Object.assign({ id: id, dataUrl: dataUrl, tripId: tripId || '', at: Date.now() }, extra || {});
    await idbPut('captures', rec);
  }
  async function getCapture(id) {
    if (captureCache.has(id)) return captureCache.get(id);
    const rec = await idbGet('captures', id);
    if (rec && rec.dataUrl) { captureCache.set(id, rec.dataUrl); return rec.dataUrl; }
    return null;
  }
  /* v1.12.0 — 캡처 레코드 전체(드라이브 동기화 표시 driveAt·driveKb 포함) 읽기/표시 남기기 */
  async function getCaptureRecord(id) {
    if (!id) return null;
    const rec = await idbGet('captures', id);
    if (rec && rec.dataUrl && !captureCache.has(id)) captureCache.set(id, rec.dataUrl);
    return rec || null;
  }
  async function patchCapture(id, patch) {
    const rec = await idbGet('captures', id);
    if (!rec) return null;
    const next = Object.assign({}, rec, patch || {});
    if (next.dataUrl) captureCache.set(id, next.dataUrl);
    await idbPut('captures', next);
    return next;
  }
  async function listCaptureRecords() { return await idbAll('captures'); }
  async function deleteCapture(id) {
    const rec = await idbGet('captures', id);
    captureCache.delete(id);
    await idbDel('captures', id);
    /* v1.12.0 — 드라이브에 올라간 쇼핑 사진이면 드라이브에서도 정리 요청 (sync.js 가 대기열에 넣고 처리) */
    if (rec && rec.driveAt && FT.Sync && FT.Sync.queueCaptureDeletes) {
      try { FT.Sync.queueCaptureDeletes([id]); } catch (e) { /* 정리는 다음 기회에 */ }
    }
  }
  async function preload(trip) {
    if (!trip) return;
    const ids = Object.keys(trip.photos || {});
    // v1.2.0 — 종이 여행일지·그림 사진 썸네일도 함께 읽어 둔다
    Object.keys(trip.diaryPhotos || {}).forEach((day) => {
      (trip.diaryPhotos[day] || []).forEach((p) => { if (p && p.id && ids.indexOf(p.id) < 0) ids.push(p.id); });
    });
    for (let i = 0; i < ids.length; i++) await getThumb(ids[i]);
    const caps = (trip.shopping || []).map((s) => s.captureId).filter(Boolean);
    for (let i = 0; i < caps.length; i++) await getCapture(caps[i]);
    /* v1.12.0-r6 — 다른 기기에서 올린 쇼핑 사진은 이 기기에 없으면 드라이브에서 자동으로 내려받되,
       첫 화면을 막지 않는다. 예전에는 여기서 await 해서 이 기기에 없는 사진이 많거나 드라이브 응답이
       느리면(사진 1장마다 최대 25초) 태블릿처럼 사진이 없는 기기에서 앱이 흰 화면으로 멈춰 있었다.
       이제 로컬(IndexedDB) 사진만 먼저 읽고 화면을 그린 뒤, 조용히 내려받아 새 사진이 있으면 다시 그린다.
       (sync.js syncCaptures 는 한 번에 하나만 돌고 끝나면 스스로 다시 그리므로 중복 요청도 생기지 않는다) */
    if (FT.Sync && FT.Sync.syncCaptures) {
      setTimeout(() => {
        Promise.resolve()
          .then(() => FT.Sync.syncCaptures())
          .catch(() => { /* 사진이 없어도 앱은 그대로 */ });
      }, 50);
    }
  }
  /** 이 여행에 남아 있는 사진·캡쳐(IndexedDB) 전부 지우기 (여행 삭제용) */
  async function purgeTrip(trip) {
    const ids = new Set(Object.keys((trip && trip.photos) || {}));
    const caps = new Set(((trip && trip.shopping) || []).map((s) => s.captureId).filter(Boolean));
    /* v1.6.0 — 🎫 티켓·바우처 QR 캡처도 함께 지운다 */
    ((trip && trip.tickets) || []).forEach((k) => { if (k && k.captureId) caps.add(k.captureId); });
    const allThumbs = await idbAll('thumbs');
    allThumbs.forEach((r) => { if (r.tripId === trip.id || ids.has(r.id)) ids.add(r.id); });
    for (const id of ids) { thumbCache.delete(id); await idbDel('thumbs', id); }
    const allCaps = await idbAll('captures');
    allCaps.forEach((r) => { if (r.tripId === trip.id || caps.has(r.id)) caps.add(r.id); });
    const remoteDel = [];
    for (const id of caps) {
      const rec = await idbGet('captures', id);
      if (rec && rec.driveAt) remoteDel.push(id);
      captureCache.delete(id); await idbDel('captures', id);
    }
    /* v1.12.0 — 이 여행에서 지운 쇼핑 사진도 드라이브에서 정리 요청 */
    if (remoteDel.length && FT.Sync && FT.Sync.queueCaptureDeletes) {
      try { FT.Sync.queueCaptureDeletes(remoteDel); } catch (e) { /* 정리는 다음 기회에 */ }
    }
  }

  /* ------------------------------------------------ Drive original (사용자 본인 드라이브만) */
  async function uploadOriginal(trip, date, photoId, file) {
    if (!FT.Sync || !FT.Sync.isConfigured()) return { ok: false, error: 'not_configured' };
    const packed = await prepareOriginal(file);
    const name = (date || '') + '__' + photoId + '__' + (packed.name || 'photo.jpg');
    const res = await FT.Sync.postJson({
      action: 'photo_upload',
      tripId: trip.id,
      tripTitle: trip.title,
      date: date || '',
      photoId: photoId,
      name: name,
      mime: packed.mime,
      dataBase64: packed.base64
    }, 180000);
    return { ok: true, fileId: res.fileId, name: res.name || name, kb: packed.kb, size: res.size || 0 };
  }

  /** 사진 1장 이상 올리기: 썸네일은 이 기기에, 원본은 (연결돼 있으면) 내 드라이브에 */
  async function addPhotosToItem(opts) {
    const trip = opts.trip;
    const itemId = opts.itemId;
    const files = Array.from(opts.files || []);
    const result = { added: 0, uploaded: 0, failed: 0, errors: [] };
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (opts.onProgress) opts.onProgress(i + 1, files.length);
      try {
        const thumb = await makeThumb(file, 480, 0.72);
        const photoId = FT.Store.uid('ph');
        await putThumb(photoId, thumb.dataUrl, trip.id);
        const date = (trip.itinerary.find((x) => x.id === itemId) || {}).date || '';
        FT.Store.addPhotoMeta(trip, itemId, {
          id: photoId, w: thumb.w, h: thumb.h, kb: thumb.kb, createdAt: Date.now(),
          driveFileId: null, driveName: '', origKb: Math.round((file.size || 0) / 1024), name: file.name || ''
        });
        result.added++;
        if (FT.Sync.isConfigured()) {
          try {
            const up = await uploadOriginal(trip, date, photoId, file);
            if (up.ok && up.fileId) {
              FT.Store.updatePhotoMeta(trip, photoId, { driveFileId: up.fileId, driveName: up.name, origKb: up.kb });
              result.uploaded++;
            }
          } catch (e) {
            result.failed++;
            result.errors.push(e.message || String(e));
          }
        }
      } catch (e) {
        result.failed++;
        result.errors.push(e.message || String(e));
      }
    }
    return result;
  }

  /** '원본 보기' — 드라이브에서 그때그때 받아 메모리 ObjectURL 로만 (닫으면 revoke) */
  async function getOriginalUrl(photo) {
    if (!photo) throw new Error('사진 정보가 없어요');
    if (photo.demo) throw new Error('예시 사진이라 원본은 없어요');
    if (!photo.driveFileId) throw new Error('이 사진은 드라이브에 원본이 없어서 썸네일만 볼 수 있어요');
    if (!FT.Sync.isConfigured()) throw new Error('설정(⚙️)에서 Apps Script 주소와 가족 코드를 넣으면 원본을 볼 수 있어요');
    const data = await FT.Sync.getJson({ action: 'photo_get', fileId: photo.driveFileId }, 90000);
    if (!data.dataBase64) throw new Error('드라이브에서 원본을 받지 못했어요');
    const blob = b64ToBlob(data.dataBase64, data.mime || 'image/jpeg');
    const url = blobToObjectUrl(blob);
    return { url: url, mime: data.mime || 'image/jpeg', kb: Math.round(blob.size / 1024), name: data.name || photo.driveName || '' };
  }

  async function deletePhoto(trip, itemId, photoId) {
    const photo = trip.photos ? trip.photos[photoId] : null;
    thumbCache.delete(photoId);
    await idbDel('thumbs', photoId);
    FT.Store.removePhotoMeta(trip, itemId, photoId);
    if (photo && photo.driveFileId && FT.Sync.isConfigured()) {
      try { await FT.Sync.postJson({ action: 'photo_delete', fileId: photo.driveFileId }, 15000); } catch (e) { /* 원본 정리는 다음에 */ }
    }
  }

  /* ------------------------------------------------ v1.2.0 종이 여행일지·그림 사진
     · 카메라·갤러리 사진을 900px 이하 JPEG(0.8)로 가볍게 줄여 IndexedDB 에만 둔다
     · 드라이브가 연결돼 있으면 원본만 내 드라이브에도 백업한다 (다른 사진과 같은 규칙) */
  async function addDiaryPhotos(trip, day, files) {
    const result = { added: 0, uploaded: 0, failed: 0, errors: [], items: [] };
    const list = Array.from(files || []);
    for (let i = 0; i < list.length; i++) {
      const file = list[i];
      try {
        const thumb = await makeThumb(file, 900, 0.8);
        const photoId = FT.Store.uid('dp');
        await putThumb(photoId, thumb.dataUrl, trip.id);
        const meta = {
          id: photoId, w: thumb.w, h: thumb.h, kb: thumb.kb, createdAt: Date.now(),
          driveFileId: null, driveName: '', origKb: Math.round((file.size || 0) / 1024), name: file.name || 'diary.jpg'
        };
        FT.Store.addDiaryPhotoMeta(trip, day, meta);
        result.added++;
        result.items.push(meta);
        if (FT.Sync.isConfigured()) {
          try {
            const up = await uploadOriginal(trip, day, photoId, file);
            if (up.ok && up.fileId) {
              FT.Store.updateDiaryPhotoMeta(trip, day, photoId, { driveFileId: up.fileId, driveName: up.name, origKb: up.kb });
              result.uploaded++;
            }
          } catch (e) {
            result.failed++;
            result.errors.push(e.message || String(e));
          }
        }
      } catch (e) {
        result.failed++;
        result.errors.push(e.message || String(e));
      }
    }
    return result;
  }

  async function deleteDiaryPhoto(trip, day, photoId) {
    const photo = FT.Store.removeDiaryPhotoMeta(trip, day, photoId);
    thumbCache.delete(photoId);
    await idbDel('thumbs', photoId);
    if (photo && photo.driveFileId && FT.Sync.isConfigured()) {
      try { await FT.Sync.postJson({ action: 'photo_delete', fileId: photo.driveFileId }, 15000); } catch (e) { /* 원본 정리는 다음에 */ }
    }
    return photo;
  }

  FT.Photos = {
    makeThumb: makeThumb, fileToDataUrl: fileToDataUrl, fileToAiParts: fileToAiParts, kbOfDataUrl: kbOfDataUrl,
    shrinkDataUrl: shrinkDataUrl,
    peekThumb: peekThumb, peekCapture: peekCapture,
    putThumb: putThumb, getThumb: getThumb, putCapture: putCapture, getCapture: getCapture,
    getCaptureRecord: getCaptureRecord, patchCapture: patchCapture, listCaptureRecords: listCaptureRecords,
    deleteCapture: deleteCapture, preload: preload, purgeTrip: purgeTrip,
    addPhotosToItem: addPhotosToItem, uploadOriginal: uploadOriginal, getOriginalUrl: getOriginalUrl,
    deletePhoto: deletePhoto, addDiaryPhotos: addDiaryPhotos, deleteDiaryPhoto: deleteDiaryPhoto,
    releaseUrl: releaseUrl, releaseAll: releaseAll, openUrlCount: openUrlCount
  };
})(window.FT = window.FT || {});
