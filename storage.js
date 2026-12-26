/* ==========================================================================
   SEGC Student Portal — Local Storage & IndexedDB PDF Store
   ========================================================================== */

(function (global) {
  const STATE_KEY = 'segc_portal_state_v1';
  const DB_NAME = 'segc_pdf_store_v1';
  const DB_VERSION = 1;
  const STORE_NAME = 'pdfs';

  const DEFAULT_STATE = {
    theme: 'light',
    selectedLevel: 'ALL',
    readerFontScale: 1,
    completedLessons: [],
    reviewedPractice: [],
    bookmarks: [], // array of "lesson:id", "practice:id", "pdf:id"
    notes: {},     // { lessonId: "note text" }
    quizHistory: [] // [{ id, date, label, score, total, score20, level, subject }]
  };

  function cloneDefaults() {
    return JSON.parse(JSON.stringify(DEFAULT_STATE));
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STATE_KEY);
      if (!raw) return cloneDefaults();
      const parsed = JSON.parse(raw);
      return {
        theme: parsed.theme === 'dark' ? 'dark' : 'light',
        selectedLevel: ['ALL', 'L1', 'L2', 'L3'].includes(parsed.selectedLevel) ? parsed.selectedLevel : 'ALL',
        readerFontScale: typeof parsed.readerFontScale === 'number'
          ? Math.min(1.35, Math.max(0.85, parsed.readerFontScale))
          : 1,
        completedLessons: Array.isArray(parsed.completedLessons) ? parsed.completedLessons : [],
        reviewedPractice: Array.isArray(parsed.reviewedPractice) ? parsed.reviewedPractice : [],
        bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : [],
        notes: parsed.notes && typeof parsed.notes === 'object' ? parsed.notes : {},
        quizHistory: Array.isArray(parsed.quizHistory) ? parsed.quizHistory.slice(0, 40) : []
      };
    } catch {
      return cloneDefaults();
    }
  }

  function saveState(state) {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(state));
    } catch {
      // Storage quota or privacy mode fallback
    }
  }

  function clearState() {
    try {
      localStorage.removeItem(STATE_KEY);
    } catch {
      // ignore
    }
    return cloneDefaults();
  }

  /* ---------------- IndexedDB PDF Store ---------------- */
  let dbPromise = null;

  function openDb() {
    if (!('indexedDB' in global)) {
      return Promise.reject(new Error('المتصفح لا يدعم IndexedDB لتخزين ملفات PDF محلياً.'));
    }
    if (dbPromise) return dbPromise;

    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('createdAt', 'createdAt', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('تعذر فتح قاعدة بيانات الملفات.'));
    });

    return dbPromise;
  }

  async function savePdf(record) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve(record);
      tx.onerror = () => reject(tx.error || new Error('تعذر حفظ ملف PDF.'));
    });
  }

  async function listPdfMeta() {
    try {
      const db = await openDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => {
          const items = (req.result || []).map((rec) => ({
            id: rec.id,
            title: rec.title,
            level: rec.level,
            semester: rec.semester,
            category: rec.category,
            subject: rec.subject,
            description: rec.description || '',
            fileName: rec.fileName,
            size: rec.size,
            createdAt: rec.createdAt
          }));
          items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
          resolve(items);
        };
        req.onerror = () => reject(req.error);
      });
    } catch {
      return [];
    }
  }

  async function getPdfRecord(id) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function deletePdf(id) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  global.SEGC_STORAGE = {
    loadState,
    saveState,
    clearState,
    savePdf,
    listPdfMeta,
    getPdfRecord,
    deletePdf
  };
})(window);
