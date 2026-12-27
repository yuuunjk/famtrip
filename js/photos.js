/* ============================================================
   photos.js — 가족 사진 썸네일(IndexedDB) · 원본은 내 구글 드라이브에만

   · 평소 폰·패드에는 가벼운 압축 썸네일(10~20KB)만 IndexedDB 에 둔다
   · 원본은 사용자의 구글 드라이브(Apps Script)로만 올린다 (외부로 나가지 않음)
   · '원본 보기' 는 그때그때 드라이브에서 받아 메모리(ObjectURL)로만 보여 주고,
     사진 창을 닫을 때 URL.revokeObjectURL() 로 바로 비운다 (폰에 남는 원본 0MB)
   · 이 파일은 사진을 외부로 보내는 어떤 다른 연결도 갖지 않는다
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

  /** 사진 파일 → 가벼운 썸네일(기본 480px, JPEG 0.72 → 보통 10~25KB) */
  async function makeThumb(file, maxSide, quality) {
    const bmp = await loadBitmap(file);
    const { canvas, w, h } = drawToCanvas(bmp, maxSide || 480);
    if (bmp.close) { try { bmp.close(); } catch (e) { /* ignore */ } }
    const dataUrl = canvas.toDataURL('image/jpeg', quality || 0.72);
    return { dataUrl: dataUrl, w: w, h: h, kb: kbOfDataUrl(dataUrl) };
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
  async function putCapture(id, dataUrl, tripId) {
    captureCache.set(id, dataUrl);
    await idbPut('captures', { id: id, dataUrl: dataUrl, tripId: tripId || '', at: Date.now() });
  }
  async function getCapture(id) {
    if (captureCache.has(id)) return captureCache.get(id);
    const rec = await idbGet('captures', id);
    if (rec && rec.dataUrl) { captureCache.set(id, rec.dataUrl); return rec.dataUrl; }
    return null;
  }
  async function deleteCapture(id) {
    captureCache.delete(id);
    await idbDel('captures', id);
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
  }
  /** 이 여행에 남아 있는 사진·캡쳐(IndexedDB) 전부 지우기 (여행 삭제용) */
  async function purgeTrip(trip) {
    const ids = new Set(Object.keys((trip && trip.photos) || {}));
    const caps = new Set(((trip && trip.shopping) || []).map((s) => s.captureId).filter(Boolean));
    const allThumbs = await idbAll('thumbs');
    allThumbs.forEach((r) => { if (r.tripId === trip.id || ids.has(r.id)) ids.add(r.id); });
    for (const id of ids) { thumbCache.delete(id); await idbDel('thumbs', id); }
    const allCaps = await idbAll('captures');
    allCaps.forEach((r) => { if (r.tripId === trip.id || caps.has(r.id)) caps.add(r.id); });
    for (const id of caps) { captureCache.delete(id); await idbDel('captures', id); }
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
    makeThumb: makeThumb, fileToDataUrl: fileToDataUrl, kbOfDataUrl: kbOfDataUrl,
    peekThumb: peekThumb, peekCapture: peekCapture,
    putThumb: putThumb, getThumb: getThumb, putCapture: putCapture, getCapture: getCapture,
    deleteCapture: deleteCapture, preload: preload, purgeTrip: purgeTrip,
    addPhotosToItem: addPhotosToItem, uploadOriginal: uploadOriginal, getOriginalUrl: getOriginalUrl,
    deletePhoto: deletePhoto, addDiaryPhotos: addDiaryPhotos, deleteDiaryPhoto: deleteDiaryPhoto,
    releaseUrl: releaseUrl, releaseAll: releaseAll, openUrlCount: openUrlCount
  };
})(window.FT = window.FT || {});
