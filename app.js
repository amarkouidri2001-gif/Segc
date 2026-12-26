/* ==========================================================================
   SEGC Student Portal — Application Logic (Vanilla JS, Zero Build Step)
   ========================================================================== */

(function () {
  'use strict';

  const DATA = window.SEGC_DATA;
  const STORE = window.SEGC_STORAGE;

  const ICONS = {
    bookmark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m19 21-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>',
    bookmarkFill: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m19 21-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
    eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>',
    pdf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>',
    book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>',
    empty: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>'
  };

  /* ---------------- App State ---------------- */
  let state = STORE.loadState();
  let pdfList = [];
  let currentView = 'home';
  let activeLessonId = null;
  let activePdfUrl = null;
  let deferredInstallPrompt = null;

  const filters = {
    lessons: { search: '', level: 'ALL', semester: 'ALL', subject: 'ALL', type: 'ALL' },
    practice: { tab: 'exercise', search: '', level: 'ALL', subject: 'ALL' },
    saved: { tab: 'bookmarks' }
  };

  let quizSession = null;
  let quizTimerHandle = null;

  /* ---------------- Helpers ---------------- */
  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normalizeText(str) {
    return String(str ?? '')
      .toLowerCase()
      .replace(/[أإآ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .replace(/[\u064B-\u0652]/g, '')
      .trim();
  }

  function matchesQuery(fields, query) {
    const q = normalizeText(query);
    if (!q) return true;
    return fields.some((f) => normalizeText(f).includes(q));
  }

  function formatSize(bytes) {
    if (!bytes && bytes !== 0) return '';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function formatDate(ts) {
    try {
      return new Intl.DateTimeFormat('ar-DZ', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(ts));
    } catch {
      return '';
    }
  }

  function showToast(message) {
    const container = $('toast-container');
    if (!container) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 220ms ease';
      setTimeout(() => el.remove(), 240);
    }, 2600);
  }

  function isBookmarked(kind, id) {
    return state.bookmarks.includes(`${kind}:${id}`);
  }

  function toggleBookmark(kind, id) {
    const key = `${kind}:${id}`;
    const idx = state.bookmarks.indexOf(key);
    let added = false;
    if (idx === -1) {
      state.bookmarks.push(key);
      added = true;
    } else {
      state.bookmarks.splice(idx, 1);
    }
    STORE.saveState(state);
    showToast(added ? 'تم الحفظ في المفضلة' : 'تمت الإزالة من المفضلة');
    refreshAllStats();
    return added;
  }

  function allSubjects(levelFilter = 'ALL') {
    const set = new Set();
    DATA.lessons.forEach((l) => {
      if (levelFilter === 'ALL' || l.level === levelFilter) set.add(l.subject);
    });
    DATA.practice.forEach((p) => {
      if (levelFilter === 'ALL' || p.level === levelFilter) set.add(p.subject);
    });
    DATA.questions.forEach((q) => {
      if (levelFilter === 'ALL' || q.level === levelFilter) set.add(q.subject);
    });
    pdfList.forEach((pdf) => {
      if (levelFilter === 'ALL' || pdf.level === levelFilter) set.add(pdf.subject);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ar'));
  }

  function populateSelectOptions(selectEl, subjects, defaultLabel) {
    const prev = selectEl.value;
    selectEl.innerHTML = `<option value="ALL">${escapeHtml(defaultLabel)}</option>` +
      subjects.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
    if (subjects.includes(prev)) {
      selectEl.value = prev;
    } else {
      selectEl.value = 'ALL';
    }
  }

  function updateAllSubjectDropdowns() {
    populateSelectOptions($('lessons-subject'), allSubjects(filters.lessons.level), 'كل المواد');
    populateSelectOptions($('practice-subject'), allSubjects(filters.practice.level), 'كل المواد');
    const qLevel = $('quiz-level').value;
    const quizSubjects = Array.from(new Set(
      DATA.questions.filter((q) => qLevel === 'ALL' || q.level === qLevel).map((q) => q.subject)
    )).sort((a, b) => a.localeCompare(b, 'ar'));
    populateSelectOptions($('quiz-subject'), quizSubjects, 'كل المواد');
    $('subjects-datalist').innerHTML = allSubjects('ALL')
      .map((s) => `<option value="${escapeHtml(s)}"></option>`)
      .join('');
    updateQuizAvailableNote();
  }

  function shuffle(list) {
    const arr = list.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  /* ---------------- Theme ---------------- */
  function applyTheme(theme) {
    state.theme = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', state.theme);
    $('theme-icon-moon').hidden = state.theme === 'dark';
    $('theme-icon-sun').hidden = state.theme !== 'dark';
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', state.theme === 'dark' ? '#151f35' : '#1948a4');
    STORE.saveState(state);
  }

  function applyReaderFontScale() {
    document.documentElement.style.setProperty('--reader-font-scale', String(state.readerFontScale));
  }

  /* ---------------- Navigation ---------------- */
  function navigateTo(view, opts = {}) {
    const valid = ['home', 'lessons', 'practice', 'quiz', 'saved'];
    if (!valid.includes(view)) view = 'home';
    currentView = view;

    document.querySelectorAll('.view-section').forEach((sec) => {
      sec.classList.toggle('active', sec.id === `view-${view}`);
    });
    document.querySelectorAll('[data-nav]').forEach((btn) => {
      if (btn.classList.contains('nav-item') || btn.classList.contains('side-nav-item')) {
        btn.classList.toggle('active', btn.dataset.nav === view);
      }
    });

    if (!opts.skipHash && location.hash !== `#${view}`) {
      history.replaceState(null, '', `#${view}`);
    }

    if (view === 'home') renderHome();
    if (view === 'lessons') renderLessons();
    if (view === 'practice') renderPractice();
    if (view === 'quiz') renderQuizLobby();
    if (view === 'saved') renderSaved();

    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  /* ---------------- Stats ---------------- */
  function refreshAllStats() {
    const totalLessons = DATA.lessons.length;
    const completedCount = state.completedLessons.filter((id) => DATA.lessons.some((l) => l.id === id)).length;
    const pct = totalLessons ? Math.round((completedCount / totalLessons) * 100) : 0;

    $('stat-lessons').textContent = `${completedCount} / ${totalLessons}`;
    $('stat-lessons-bar').style.width = `${pct}%`;

    const reviewedCount = state.reviewedPractice.filter((id) => DATA.practice.some((p) => p.id === id)).length;
    $('stat-practice').textContent = `${reviewedCount} / ${DATA.practice.length}`;
    $('stat-practice-hint').textContent = reviewedCount === 0 ? 'لم تراجع حلاً بعد' : 'موضوع تمت مراجعته';

    if (state.quizHistory.length > 0) {
      const avg = state.quizHistory.reduce((s, h) => s + h.score20, 0) / state.quizHistory.length;
      $('stat-quiz-avg').textContent = `${avg.toFixed(1)}/20`;
      $('stat-quiz-count').textContent = `${state.quizHistory.length} اختبار مكتمل`;
    } else {
      $('stat-quiz-avg').textContent = '—';
      $('stat-quiz-count').textContent = 'لم تبدأ اختباراً بعد';
    }

    $('stat-saved').textContent = String(state.bookmarks.length + pdfList.length);
    $('stat-pdf-count').textContent = `${pdfList.length} ملف PDF مرفوع`;

    $('sidebar-progress-pct').textContent = `${pct}%`;
    $('sidebar-progress-bar').style.width = `${pct}%`;
    $('sidebar-progress-text').textContent = completedCount === 0
      ? 'ابدأ بقراءة أول درس أو حل اختبار QCM'
      : `أكملت ${completedCount} من ${totalLessons} درساً وملخصاً`;
  }

  /* ---------------- HOME VIEW ---------------- */
  function renderHome() {
    refreshAllStats();
    const lvl = state.selectedLevel;

    document.querySelectorAll('#home-level-pills .level-pill').forEach((pill) => {
      pill.classList.toggle('active', pill.dataset.level === lvl);
    });

    const lessonCount = DATA.lessons.filter((l) => lvl === 'ALL' || l.level === lvl).length;
    const practiceCount = DATA.practice.filter((p) => lvl === 'ALL' || p.level === lvl).length;
    const quizCount = DATA.questions.filter((q) => lvl === 'ALL' || q.level === lvl).length;
    const pdfCount = pdfList.filter((p) => lvl === 'ALL' || p.level === lvl).length;

    $('hub-lessons-meta').textContent = `${lessonCount} درس وملخص${pdfCount ? ` + ${pdfCount} PDF` : ''} ←`;
    $('hub-practice-meta').textContent = `${practiceCount} تمرين وامتحان ←`;
    $('hub-quiz-meta').textContent = `${quizCount} سؤال QCM ←`;

    $('home-subjects-subtitle').textContent = lvl === 'ALL'
      ? 'تصفح جميع مواد الليسانس (L1 - L2 - L3)'
      : `مواد السنة ${lvl === 'L1' ? 'الأولى (L1)' : lvl === 'L2' ? 'الثانية (L2)' : 'الثالثة (L3)'}`;

    const subjects = allSubjects(lvl);
    $('home-subjects-grid').innerHTML = subjects.map((subject) => {
      const lCount = DATA.lessons.filter((l) => l.subject === subject && (lvl === 'ALL' || l.level === lvl)).length;
      const pCount = DATA.practice.filter((p) => p.subject === subject && (lvl === 'ALL' || p.level === lvl)).length;
      const qCount = DATA.questions.filter((q) => q.subject === subject && (lvl === 'ALL' || q.level === lvl)).length;
      const levelBadge = (DATA.lessons.find((l) => l.subject === subject) || DATA.practice.find((p) => p.subject === subject) || {}).level || '';
      return `
        <button type="button" class="subject-tile" data-open-subject="${escapeHtml(subject)}" data-subject-level="${escapeHtml(lvl)}">
          <div class="subject-tile-top">
            <h4>${escapeHtml(subject)}</h4>
            ${levelBadge ? `<span class="badge neutral">${escapeHtml(levelBadge)}</span>` : ''}
          </div>
          <span class="count">${lCount} دروس • ${pCount} تمارين/امتحانات • ${qCount} QCM</span>
        </button>
      `;
    }).join('');
  }

  function renderHomeSearch(query) {
    const q = query.trim();
    const box = $('home-search-results');
    const listEl = $('home-search-list');
    if (!q) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    const hits = [];
    DATA.lessons.forEach((l) => {
      if (matchesQuery([l.title, l.subject, l.summary, (l.tags || []).join(' ')], q)) {
        hits.push({ kind: 'lesson', item: l });
      }
    });
    DATA.practice.forEach((p) => {
      if (matchesQuery([p.title, p.subject, p.prompt, p.year || ''], q)) {
        hits.push({ kind: 'practice', item: p });
      }
    });
    pdfList.forEach((pdf) => {
      if (matchesQuery([pdf.title, pdf.subject, pdf.description, pdf.fileName], q)) {
        hits.push({ kind: 'pdf', item: pdf });
      }
    });

    if (hits.length === 0) {
      listEl.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">${ICONS.empty}<h3>لا توجد نتائج مطابقة لـ «${escapeHtml(q)}»</h3><p>جرّب كلمة أخرى مثل: الاقتصاد، المحاسبة، QCM، أو VAN.</p></div>`;
      return;
    }

    listEl.innerHTML = hits.slice(0, 8).map((hit) => {
      if (hit.kind === 'lesson') {
        const l = hit.item;
        return `
          <article class="resource-card">
            <div class="resource-card-head">
              <div class="resource-badges">
                <span class="badge">${escapeHtml(l.level)}</span>
                <span class="badge neutral">${escapeHtml(l.type)}</span>
              </div>
            </div>
            <h3>${escapeHtml(l.title)}</h3>
            <p class="resource-desc">${escapeHtml(l.summary)}</p>
            <div class="resource-actions">
              <span class="badge neutral">${escapeHtml(l.subject)}</span>
              <button type="button" class="btn btn-primary btn-sm" data-open-lesson="${escapeHtml(l.id)}">قراءة الدرس</button>
            </div>
          </article>`;
      }
      if (hit.kind === 'practice') {
        const p = hit.item;
        return `
          <article class="resource-card">
            <div class="resource-card-head">
              <div class="resource-badges">
                <span class="badge">${escapeHtml(p.level)}</span>
                <span class="badge ${p.kind === 'exam' ? 'warning' : 'success'}">${p.kind === 'exam' ? 'امتحان سابق' : 'تمرين'}</span>
              </div>
            </div>
            <h3>${escapeHtml(p.title)}</h3>
            <div class="resource-actions">
              <span class="badge neutral">${escapeHtml(p.subject)}</span>
              <button type="button" class="btn btn-soft btn-sm" data-jump-practice="${escapeHtml(p.kind)}" data-jump-subject="${escapeHtml(p.subject)}">عرض مع الحل</button>
            </div>
          </article>`;
      }
      return buildPdfCard(hit.item);
    }).join('');
  }

  /* ---------------- PDF Card Builder ---------------- */
  function buildPdfCard(pdf) {
    const catLabel = pdf.category === 'exam' ? 'امتحان PDF' : pdf.category === 'exercise' ? 'تمرين PDF' : 'ملف PDF';
    const saved = isBookmarked('pdf', pdf.id);
    return `
      <article class="resource-card">
        <div class="resource-card-head">
          <div class="resource-badges">
            <span class="badge">${escapeHtml(pdf.level)} • ${escapeHtml(pdf.semester)}</span>
            <span class="badge warning">${catLabel}</span>
          </div>
          <button type="button" class="bookmark-btn ${saved ? 'active' : ''}" data-bookmark-kind="pdf" data-bookmark-id="${escapeHtml(pdf.id)}" aria-label="حفظ في المفضلة">
            ${saved ? ICONS.bookmarkFill : ICONS.bookmark}
          </button>
        </div>
        <h3>${escapeHtml(pdf.title)}</h3>
        <p class="resource-desc">${escapeHtml(pdf.description || pdf.fileName)}</p>
        <div class="resource-meta">
          <span>${escapeHtml(pdf.subject)}</span>
          <span>${formatSize(pdf.size)}</span>
          <span>${formatDate(pdf.createdAt)}</span>
        </div>
        <div class="resource-actions">
          <button type="button" class="btn btn-primary btn-sm" data-view-pdf="${escapeHtml(pdf.id)}">${ICONS.pdf}<span>فتح الملف</span></button>
          <button type="button" class="btn btn-danger-soft btn-sm" data-delete-pdf="${escapeHtml(pdf.id)}" aria-label="حذف الملف">${ICONS.trash}<span>حذف</span></button>
        </div>
      </article>`;
  }

  /* ---------------- LESSONS VIEW ---------------- */
  function renderLessons() {
    const f = filters.lessons;
    $('lessons-level').value = f.level;
    $('lessons-semester').value = f.semester;
    $('lessons-search').value = f.search;
    populateSelectOptions($('lessons-subject'), allSubjects(f.level), 'كل المواد');
    if (f.subject !== 'ALL') $('lessons-subject').value = f.subject;

    document.querySelectorAll('#lessons-type-chips .chip').forEach((chip) => {
      chip.classList.toggle('active', chip.dataset.type === f.type);
    });

    const lessonItems = [];
    if (f.type !== 'PDF') {
      DATA.lessons.forEach((l) => {
        if (f.level !== 'ALL' && l.level !== f.level) return;
        if (f.semester !== 'ALL' && l.semester !== f.semester) return;
        if (f.subject !== 'ALL' && l.subject !== f.subject) return;
        if ((f.type === 'درس' || f.type === 'ملخص') && l.type !== f.type) return;
        if (f.type === 'COMPLETED' && !state.completedLessons.includes(l.id)) return;
        if (f.type === 'BOOKMARKED' && !isBookmarked('lesson', l.id)) return;
        if (!matchesQuery([l.title, l.subject, l.summary, (l.tags || []).join(' ')], f.search)) return;
        lessonItems.push({ kind: 'lesson', item: l });
      });
    }

    if (f.type === 'ALL' || f.type === 'PDF' || f.type === 'BOOKMARKED') {
      pdfList.forEach((pdf) => {
        if (f.type !== 'PDF' && pdf.category !== 'lesson') return;
        if (f.level !== 'ALL' && pdf.level !== f.level) return;
        if (f.semester !== 'ALL' && pdf.semester !== f.semester) return;
        if (f.subject !== 'ALL' && pdf.subject !== f.subject) return;
        if (f.type === 'BOOKMARKED' && !isBookmarked('pdf', pdf.id)) return;
        if (!matchesQuery([pdf.title, pdf.subject, pdf.description, pdf.fileName], f.search)) return;
        lessonItems.push({ kind: 'pdf', item: pdf });
      });
    }

    const hasFilter = f.search || f.level !== 'ALL' || f.semester !== 'ALL' || f.subject !== 'ALL' || f.type !== 'ALL';
    $('lessons-reset-btn').hidden = !hasFilter;
    $('lessons-count-label').textContent = `عرض ${lessonItems.length} مورد دراسي`;

    const grid = $('lessons-grid');
    if (lessonItems.length === 0) {
      grid.innerHTML = `
        <div class="empty-state" style="grid-column:1/-1;">
          ${ICONS.empty}
          <h3>لا توجد دروس مطابقة للتصفية الحالية</h3>
          <p>يمكنك تغيير معايير البحث أو إضافة ملفات PDF خاصة بك لهذا القسم.</p>
          <button type="button" class="btn btn-primary btn-sm" data-open-upload="lesson">إضافة ملف PDF</button>
        </div>`;
      return;
    }

    grid.innerHTML = lessonItems.map((entry) => {
      if (entry.kind === 'pdf') return buildPdfCard(entry.item);
      const l = entry.item;
      const done = state.completedLessons.includes(l.id);
      const saved = isBookmarked('lesson', l.id);
      const hasNote = Boolean((state.notes[l.id] || '').trim());
      return `
        <article class="resource-card">
          <div class="resource-card-head">
            <div class="resource-badges">
              <span class="badge">${escapeHtml(l.level)} • ${escapeHtml(l.semester)}</span>
              <span class="badge neutral">${escapeHtml(l.type)}</span>
              ${done ? `<span class="badge success">مكتمل ✓</span>` : ''}
            </div>
            <button type="button" class="bookmark-btn ${saved ? 'active' : ''}" data-bookmark-kind="lesson" data-bookmark-id="${escapeHtml(l.id)}" aria-label="حفظ في المفضلة">
              ${saved ? ICONS.bookmarkFill : ICONS.bookmark}
            </button>
          </div>
          <h3>${escapeHtml(l.title)}</h3>
          <p class="resource-desc">${escapeHtml(l.summary)}</p>
          <div class="resource-meta">
            <span>${escapeHtml(l.subject)}</span>
            <span>⏱ ${escapeHtml(l.duration)}</span>
            <span>معامل ${l.coeff}</span>
            ${hasNote ? '<span>📝 ملاحظة محفوظة</span>' : ''}
          </div>
          <div class="resource-actions">
            <button type="button" class="btn btn-primary btn-sm" data-open-lesson="${escapeHtml(l.id)}">${ICONS.book}<span>قراءة ${escapeHtml(l.type === 'ملخص' ? 'الملخص' : 'الدرس')}</span></button>
            <button type="button" class="btn btn-soft btn-sm" data-toggle-complete="${escapeHtml(l.id)}">${done ? 'مكتمل ✓' : 'تحديد كمكتمل'}</button>
          </div>
        </article>`;
    }).join('');
  }

  /* ---------------- LESSON READER MODAL ---------------- */
  function openLessonReader(lessonId) {
    const lesson = DATA.lessons.find((l) => l.id === lessonId);
    if (!lesson) return;
    activeLessonId = lesson.id;

    $('reader-title').textContent = lesson.title;
    $('reader-badges').innerHTML = `
      <span class="badge">${escapeHtml(lesson.level)} • ${escapeHtml(lesson.semester)}</span>
      <span class="badge neutral">${escapeHtml(lesson.subject)}</span>
      <span class="badge neutral">${escapeHtml(lesson.type)}</span>
    `;
    $('reader-article').innerHTML = lesson.content;
    $('reader-note-input').value = state.notes[lesson.id] || '';
    $('reader-note-status').textContent = '';

    updateReaderButtons();
    openModal('reader-modal');
  }

  function updateReaderButtons() {
    if (!activeLessonId) return;
    const done = state.completedLessons.includes(activeLessonId);
    const saved = isBookmarked('lesson', activeLessonId);
    const completeBtn = $('reader-complete-btn');
    completeBtn.textContent = done ? '✓ مكتمل (إلغاء)' : 'تحديد كمكتمل';
    completeBtn.className = done ? 'btn btn-soft btn-sm' : 'btn btn-primary btn-sm';

    const bmBtn = $('reader-bookmark-btn');
    bmBtn.textContent = saved ? '★ في المفضلة' : 'حفظ في المفضلة';
  }

  /* ---------------- PRACTICE VIEW (EXERCISES & EXAMS) ---------------- */
  function renderPractice() {
    const f = filters.practice;
    $('practice-level').value = f.level;
    $('practice-search').value = f.search;
    populateSelectOptions($('practice-subject'), allSubjects(f.level), 'كل المواد');
    if (f.subject !== 'ALL') $('practice-subject').value = f.subject;

    document.querySelectorAll('[data-practice-tab]').forEach((btn) => {
      const active = btn.dataset.practiceTab === f.tab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    const listEl = $('practice-list');

    if (f.tab === 'pdf') {
      const items = pdfList.filter((pdf) => {
        if (pdf.category !== 'exercise' && pdf.category !== 'exam') return false;
        if (f.level !== 'ALL' && pdf.level !== f.level) return false;
        if (f.subject !== 'ALL' && pdf.subject !== f.subject) return false;
        return matchesQuery([pdf.title, pdf.subject, pdf.description, pdf.fileName], f.search);
      });
      $('practice-count-label').textContent = `عرض ${items.length} ملف PDF للتمارين والامتحانات`;
      listEl.className = 'cards-grid';
      if (items.length === 0) {
        listEl.innerHTML = `
          <div class="empty-state" style="grid-column:1/-1;">
            ${ICONS.empty}
            <h3>لا توجد ملفات PDF مرفوعة للتمارين أو الامتحانات</h3>
            <p>ارفع سلاسل التمارين أو مواضيع الامتحانات بصيغة PDF لتصفحها هنا في أي وقت.</p>
            <button type="button" class="btn btn-primary btn-sm" data-open-upload="exam">رفع موضوع PDF</button>
          </div>`;
        return;
      }
      listEl.innerHTML = items.map(buildPdfCard).join('');
      return;
    }

    listEl.className = 'practice-list';
    const items = DATA.practice.filter((p) => {
      if (p.kind !== f.tab) return false;
      if (f.level !== 'ALL' && p.level !== f.level) return false;
      if (f.subject !== 'ALL' && p.subject !== f.subject) return false;
      return matchesQuery([p.title, p.subject, p.prompt, p.year || ''], f.search);
    });

    $('practice-count-label').textContent = f.tab === 'exam'
      ? `عرض ${items.length} موضوع امتحان سابق مع الحل`
      : `عرض ${items.length} سلسلة تمرين مع الحل`;

    if (items.length === 0) {
      listEl.innerHTML = `<div class="empty-state">${ICONS.empty}<h3>لا توجد مواضيع مطابقة</h3><p>جرّب اختيار سنة أخرى أو مسح نص البحث.</p></div>`;
      return;
    }

    listEl.innerHTML = items.map((p) => {
      const saved = isBookmarked('practice', p.id);
      const reviewed = state.reviewedPractice.includes(p.id);
      return `
        <article class="practice-card">
          <div class="resource-card-head">
            <div class="resource-badges">
              <span class="badge">${escapeHtml(p.level)} • ${escapeHtml(p.semester)}</span>
              <span class="badge ${p.kind === 'exam' ? 'warning' : 'success'}">${escapeHtml(p.kind === 'exam' ? `دورة ${p.year}` : p.difficulty)}</span>
              <span class="badge neutral">${escapeHtml(p.subject)}</span>
              ${reviewed ? '<span class="badge success">تمت المراجعة ✓</span>' : ''}
            </div>
            <button type="button" class="bookmark-btn ${saved ? 'active' : ''}" data-bookmark-kind="practice" data-bookmark-id="${escapeHtml(p.id)}" aria-label="حفظ في المفضلة">
              ${saved ? ICONS.bookmarkFill : ICONS.bookmark}
            </button>
          </div>
          <h3>${escapeHtml(p.title)}</h3>
          ${p.duration ? `<div class="resource-meta"><span>المدة: ${escapeHtml(p.duration)}</span><span>${escapeHtml(p.metaLabel)}</span></div>` : ''}
          <div class="practice-prompt">${p.prompt}</div>
          <div class="resource-actions" style="border-top:none;padding-top:4px;justify-content:flex-start;">
            <button type="button" class="btn btn-primary btn-sm" data-toggle-solution="${escapeHtml(p.id)}">${ICONS.eye}<span>عرض الحل النموذجي</span></button>
          </div>
          <div class="solution-box" id="solution-${escapeHtml(p.id)}" hidden>
            <div class="solution-title">${ICONS.check}<span>الحل النموذجي المفصّل</span></div>
            ${p.solution}
          </div>
        </article>`;
    }).join('');
  }

  /* ---------------- QCM QUIZ ENGINE ---------------- */
  function updateQuizAvailableNote() {
    const level = $('quiz-level').value;
    const subject = $('quiz-subject').value;
    const count = DATA.questions.filter((q) =>
      (level === 'ALL' || q.level === level) && (subject === 'ALL' || q.subject === subject)
    ).length;
    $('quiz-available-note').textContent = `عدد الأسئلة المتاحة لهذا الاختيار: ${count} سؤالاً`;
    $('start-custom-quiz-btn').disabled = count === 0;
  }

  function renderQuizLobby() {
    stopQuizTimer();
    $('quiz-lobby').hidden = false;
    $('quiz-active').hidden = true;
    $('quiz-results').hidden = true;
    updateQuizAvailableNote();

    // Group questions by subject + level for quick decks
    const deckMap = new Map();
    DATA.questions.forEach((q) => {
      if (!deckMap.has(q.subject)) {
        deckMap.set(q.subject, { subject: q.subject, level: q.level, count: 0 });
      }
      deckMap.get(q.subject).count += 1;
    });

    $('quiz-decks-grid').innerHTML = Array.from(deckMap.values()).map((deck) => {
      const best = state.quizHistory
        .filter((h) => h.subject === deck.subject)
        .reduce((max, h) => Math.max(max, h.score20), -1);
      return `
        <article class="quiz-deck-card">
          <div class="resource-badges">
            <span class="badge">${escapeHtml(deck.level)}</span>
            <span class="badge neutral">${deck.count} أسئلة</span>
            ${best >= 0 ? `<span class="badge success">أفضل: ${best.toFixed(1)}/20</span>` : ''}
          </div>
          <h3>${escapeHtml(deck.subject)}</h3>
          <p class="resource-desc">اختبار QCM مركّز مع تصحيح فوري وشرح لكل إجابة.</p>
          <button type="button" class="btn btn-soft btn-sm" style="margin-top:auto;" data-start-deck="${escapeHtml(deck.subject)}" data-deck-level="${escapeHtml(deck.level)}">بدء الاختبار ←</button>
        </article>`;
    }).join('');

    const histSec = $('quiz-history-section');
    if (state.quizHistory.length === 0) {
      histSec.hidden = true;
    } else {
      histSec.hidden = false;
      $('quiz-history-list').innerHTML = state.quizHistory.slice(0, 8).map((h) => `
        <div class="history-row">
          <div>
            <strong style="font-size:14px;">${escapeHtml(h.label)}</strong>
            <div style="font-size:12px;color:var(--ink-muted);">${formatDate(h.date)} • ${h.score} / ${h.total} إجابات صحيحة</div>
          </div>
          <span class="badge ${h.score20 >= 14 ? 'success' : h.score20 >= 10 ? 'warning' : 'danger'}" style="font-size:13px;">${h.score20.toFixed(1)} / 20</span>
        </div>`).join('');
    }
  }

  function startQuiz(questions, meta) {
    if (!questions || questions.length === 0) {
      showToast('لا توجد أسئلة متاحة لهذا الاختيار');
      return;
    }
    quizSession = {
      questions,
      meta,
      index: 0,
      answers: [], // { questionId, selected, correct, timedOut }
      answeredCurrent: false,
      timeLeft: meta.timerSec || 0
    };
    $('quiz-lobby').hidden = true;
    $('quiz-results').hidden = true;
    $('quiz-active').hidden = false;
    renderCurrentQuestion();
  }

  function stopQuizTimer() {
    if (quizTimerHandle) {
      clearInterval(quizTimerHandle);
      quizTimerHandle = null;
    }
  }

  function startQuestionTimer() {
    stopQuizTimer();
    const timerSec = quizSession && quizSession.meta.timerSec;
    if (!timerSec) return;
    quizSession.timeLeft = timerSec;
    const updateLabel = () => {
      const el = $('quiz-timer-badge');
      if (!el) return;
      el.textContent = `⏱ ${quizSession.timeLeft} ثانية`;
      el.classList.toggle('urgent', quizSession.timeLeft <= 7);
    };
    updateLabel();
    quizTimerHandle = setInterval(() => {
      if (!quizSession || quizSession.answeredCurrent) {
        stopQuizTimer();
        return;
      }
      quizSession.timeLeft -= 1;
      updateLabel();
      if (quizSession.timeLeft <= 0) {
        stopQuizTimer();
        answerCurrentQuestion(-1, true);
      }
    }, 1000);
  }

  function renderCurrentQuestion() {
    const s = quizSession;
    const q = s.questions[s.index];
    const progress = ((s.index) / s.questions.length) * 100;
    const letters = ['أ', 'ب', 'ج', 'د'];
    s.answeredCurrent = false;

    $('quiz-active').innerHTML = `
      <div class="quiz-runner">
        <div class="quiz-top">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="badge">${escapeHtml(q.level)} • ${escapeHtml(q.subject)}</span>
            <span style="font-size:13px;font-weight:700;color:var(--ink-secondary);">السؤال ${s.index + 1} من ${s.questions.length}</span>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            ${s.meta.timerSec ? `<span class="quiz-timer" id="quiz-timer-badge">⏱ ${s.meta.timerSec} ثانية</span>` : ''}
            <button type="button" class="btn btn-secondary btn-sm" id="quiz-quit-btn">إنهاء</button>
          </div>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${progress}%"></div></div>

        <h3 class="quiz-question">${escapeHtml(q.question)}</h3>

        <div class="quiz-options" id="quiz-options-list">
          ${q.options.map((opt, idx) => `
            <button type="button" class="quiz-option" data-option-idx="${idx}">
              <span class="option-letter">${letters[idx] || idx + 1}</span>
              <span>${escapeHtml(opt)}</span>
            </button>
          `).join('')}
        </div>

        <div id="quiz-explanation-box" hidden></div>

        <div class="quiz-footer">
          <span style="font-size:12.5px;color:var(--ink-muted);">اختصار: المفاتيح 1–4 للاختيار، Enter للتالي</span>
          <button type="button" class="btn btn-primary" id="quiz-next-btn" disabled>
            ${s.index + 1 === s.questions.length ? 'عرض النتيجة النهائية' : 'السؤال التالي ←'}
          </button>
        </div>
      </div>`;

    startQuestionTimer();
  }

  function answerCurrentQuestion(selectedIdx, timedOut = false) {
    if (!quizSession || quizSession.answeredCurrent) return;
    stopQuizTimer();
    quizSession.answeredCurrent = true;

    const q = quizSession.questions[quizSession.index];
    const isCorrect = selectedIdx === q.answer;
    quizSession.answers.push({
      questionId: q.id,
      question: q,
      selected: selectedIdx,
      correct: isCorrect,
      timedOut
    });

    document.querySelectorAll('#quiz-options-list .quiz-option').forEach((btn) => {
      const idx = Number(btn.dataset.optionIdx);
      btn.disabled = true;
      if (idx === q.answer) {
        btn.classList.add('correct');
      } else if (idx === selectedIdx && !isCorrect) {
        btn.classList.add('wrong');
      } else {
        btn.classList.add('dimmed');
      }
    });

    const exp = $('quiz-explanation-box');
    exp.hidden = false;
    exp.className = `quiz-explanation ${isCorrect ? 'is-correct' : 'is-wrong'}`;
    exp.innerHTML = `
      <strong>${isCorrect ? 'إجابة صحيحة! أحسنت.' : timedOut ? 'انتهى الوقت!' : 'إجابة غير صحيحة.'}</strong>
      <p style="margin-top:4px;">${escapeHtml(q.explanation)}</p>
    `;

    const nextBtn = $('quiz-next-btn');
    nextBtn.disabled = false;
    nextBtn.focus();
  }

  function finishQuiz() {
    stopQuizTimer();
    const s = quizSession;
    const total = s.questions.length;
    const correctCount = s.answers.filter((a) => a.correct).length;
    const score20 = (correctCount / total) * 20;
    const pct = Math.round((correctCount / total) * 100);
    const wrongQuestions = s.answers.filter((a) => !a.correct).map((a) => a.question);

    state.quizHistory.unshift({
      id: 'h-' + Date.now(),
      date: Date.now(),
      label: s.meta.label,
      score: correctCount,
      total,
      score20,
      level: s.meta.level,
      subject: s.meta.subject
    });
    state.quizHistory = state.quizHistory.slice(0, 40);
    STORE.saveState(state);
    refreshAllStats();

    const tone = score20 >= 14 ? 'good' : score20 >= 10 ? 'warn' : 'low';
    const message = score20 >= 16
      ? 'ممتاز! تحكم قوي جداً في هذه الوحدة.'
      : score20 >= 12
        ? 'نتيجة جيدة جداً! واصل المراجعة للوصول إلى الامتياز.'
        : score20 >= 10
          ? 'نتيجة مقبولة (فوق المعدل). راجع الإجابات الخاطئة لتعزيز مستواك.'
          : 'تحتاج إلى مراجعة إضافية للدروس قبل إعادة المحاولة.';

    $('quiz-active').hidden = true;
    $('quiz-results').hidden = false;
    $('quiz-results').innerHTML = `
      <div class="quiz-runner">
        <div class="result-hero">
          <div class="score-circle ${tone}">
            <span class="score-main">${score20.toFixed(1)}</span>
            <span class="score-sub">من 20</span>
          </div>
          <h3 style="font-size:21px;font-weight:800;">${escapeHtml(s.meta.label)}</h3>
          <p style="font-size:14.5px;color:var(--ink-secondary);margin-top:6px;">${message}</p>
          <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap;margin-top:12px;">
            <span class="badge success">صحيحة: ${correctCount}</span>
            <span class="badge danger">خاطئة: ${total - correctCount}</span>
            <span class="badge neutral">النسبة: ${pct}%</span>
          </div>
          <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap;margin-top:18px;">
            ${wrongQuestions.length > 0 ? `<button type="button" class="btn btn-primary" id="retry-wrong-btn">إعادة الأسئلة الخاطئة (${wrongQuestions.length})</button>` : ''}
            <button type="button" class="btn btn-secondary" id="retry-same-btn">إعادة نفس الاختبار</button>
            <button type="button" class="btn btn-soft" id="back-quiz-lobby-btn">العودة للاختبارات</button>
          </div>
        </div>

        <h4 style="font-size:16px;font-weight:800;">مراجعة الإجابات والتفسير</h4>
        <div class="review-list">
          ${s.answers.map((a, idx) => `
            <div class="review-item ${a.correct ? 'correct' : 'wrong'}">
              <div style="font-weight:700;margin-bottom:5px;">${idx + 1}. ${escapeHtml(a.question.question)}</div>
              <div style="font-size:13px;color:var(--ink-secondary);">
                إجابتك: <strong>${a.selected >= 0 ? escapeHtml(a.question.options[a.selected]) : 'انتهى الوقت'}</strong>
                ${!a.correct ? ` — الإجابة الصحيحة: <strong style="color:var(--success);">${escapeHtml(a.question.options[a.question.answer])}</strong>` : ''}
              </div>
              <p style="font-size:13px;margin-top:5px;color:var(--ink-secondary);">${escapeHtml(a.question.explanation)}</p>
            </div>
          `).join('')}
        </div>
      </div>`;

    const rwBtn = $('retry-wrong-btn');
    if (rwBtn) {
      rwBtn.addEventListener('click', () => {
        startQuiz(shuffle(wrongQuestions), {
          label: `مراجعة أخطاء: ${s.meta.label}`,
          level: s.meta.level,
          subject: s.meta.subject,
          timerSec: s.meta.timerSec
        });
      });
    }
    $('retry-same-btn').addEventListener('click', () => {
      startQuiz(shuffle(s.questions), s.meta);
    });
    $('back-quiz-lobby-btn').addEventListener('click', renderQuizLobby);
  }

  /* ---------------- SAVED VIEW ---------------- */
  function renderSaved() {
    document.querySelectorAll('[data-saved-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.savedTab === filters.saved.tab);
    });

    const listEl = $('saved-content-list');
    const tab = filters.saved.tab;

    if (tab === 'pdfs') {
      if (pdfList.length === 0) {
        listEl.innerHTML = `
          <div class="empty-state" style="grid-column:1/-1;">
            ${ICONS.pdf}
            <h3>مكتبة ملفات PDF فارغة حالياً</h3>
            <p>أضف ملفات الدروس أو الملخصات أو الامتحانات بصيغة PDF لتخزينها محلياً على جهازك.</p>
            <button type="button" class="btn btn-primary btn-sm" data-open-upload="lesson">إضافة أول ملف PDF</button>
          </div>`;
        return;
      }
      listEl.innerHTML = pdfList.map(buildPdfCard).join('');
      return;
    }

    if (tab === 'notes') {
      const noteEntries = Object.entries(state.notes).filter(([, text]) => (text || '').trim().length > 0);
      if (noteEntries.length === 0) {
        listEl.innerHTML = `
          <div class="empty-state" style="grid-column:1/-1;">
            ${ICONS.book}
            <h3>لا توجد ملاحظات محفوظة بعد</h3>
            <p>افتح أي درس أو ملخص واكتب ملاحظاتك في الأسفل ليتم حفظها تلقائياً هنا.</p>
          </div>`;
        return;
      }
      listEl.innerHTML = noteEntries.map(([lessonId, text]) => {
        const lesson = DATA.lessons.find((l) => l.id === lessonId);
        return `
          <article class="resource-card">
            <div class="resource-badges">
              <span class="badge">${lesson ? escapeHtml(lesson.level) : 'درس'}</span>
              <span class="badge neutral">${lesson ? escapeHtml(lesson.subject) : ''}</span>
            </div>
            <h3>${lesson ? escapeHtml(lesson.title) : 'درس'}</h3>
            <p class="resource-desc" style="white-space:pre-line;color:var(--ink);">${escapeHtml(text)}</p>
            <div class="resource-actions">
              ${lesson ? `<button type="button" class="btn btn-primary btn-sm" data-open-lesson="${escapeHtml(lesson.id)}">فتح الدرس وتعديل الملاحظة</button>` : ''}
            </div>
          </article>`;
      }).join('');
      return;
    }

    // Bookmarks tab
    const cards = [];
    state.bookmarks.forEach((key) => {
      const [kind, id] = key.split(':');
      if (kind === 'lesson') {
        const l = DATA.lessons.find((x) => x.id === id);
        if (!l) return;
        cards.push(`
          <article class="resource-card">
            <div class="resource-card-head">
              <div class="resource-badges"><span class="badge">${escapeHtml(l.level)}</span><span class="badge neutral">${escapeHtml(l.type)}</span></div>
              <button type="button" class="bookmark-btn active" data-bookmark-kind="lesson" data-bookmark-id="${escapeHtml(l.id)}" aria-label="إزالة من المفضلة">${ICONS.bookmarkFill}</button>
            </div>
            <h3>${escapeHtml(l.title)}</h3>
            <p class="resource-desc">${escapeHtml(l.summary)}</p>
            <div class="resource-actions">
              <span class="badge neutral">${escapeHtml(l.subject)}</span>
              <button type="button" class="btn btn-primary btn-sm" data-open-lesson="${escapeHtml(l.id)}">قراءة</button>
            </div>
          </article>`);
      } else if (kind === 'practice') {
        const p = DATA.practice.find((x) => x.id === id);
        if (!p) return;
        cards.push(`
          <article class="resource-card">
            <div class="resource-card-head">
              <div class="resource-badges"><span class="badge">${escapeHtml(p.level)}</span><span class="badge ${p.kind === 'exam' ? 'warning' : 'success'}">${p.kind === 'exam' ? 'امتحان' : 'تمرين'}</span></div>
              <button type="button" class="bookmark-btn active" data-bookmark-kind="practice" data-bookmark-id="${escapeHtml(p.id)}" aria-label="إزالة من المفضلة">${ICONS.bookmarkFill}</button>
            </div>
            <h3>${escapeHtml(p.title)}</h3>
            <div class="resource-actions">
              <span class="badge neutral">${escapeHtml(p.subject)}</span>
              <button type="button" class="btn btn-soft btn-sm" data-jump-practice="${escapeHtml(p.kind)}" data-jump-subject="${escapeHtml(p.subject)}">عرض الحل</button>
            </div>
          </article>`);
      } else if (kind === 'pdf') {
        const pdf = pdfList.find((x) => x.id === id);
        if (pdf) cards.push(buildPdfCard(pdf));
      }
    });

    if (cards.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state" style="grid-column:1/-1;">
          ${ICONS.bookmark}
          <h3>لم تضف أي عنصر إلى المفضلة بعد</h3>
          <p>اضغط على أيقونة الحفظ بجانب أي درس أو تمرين أو ملف PDF لتصل إليه بسرعة لاحقاً.</p>
          <button type="button" class="btn btn-primary btn-sm" data-nav="lessons">تصفح الدروس</button>
        </div>`;
      return;
    }
    listEl.innerHTML = cards.join('');
  }

  /* ---------------- MODALS & PDF HANDLING ---------------- */
  function openModal(id) {
    const el = $(id);
    if (!el) return;
    el.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeModal(id) {
    const el = $(id);
    if (!el) return;
    el.hidden = true;
    const anyOpen = Array.from(document.querySelectorAll('.modal-backdrop')).some((m) => !m.hidden);
    if (!anyOpen) document.body.style.overflow = '';

    if (id === 'pdf-viewer-modal' && activePdfUrl) {
      $('pdf-viewer-frame').src = 'about:blank';
      URL.revokeObjectURL(activePdfUrl);
      activePdfUrl = null;
    }
  }

  function openUploadModal(defaultCategory = 'lesson') {
    $('upload-pdf-form').reset();
    $('pdf-category-input').value = defaultCategory;
    $('pdf-file-label').textContent = 'اضغط لاختيار ملف PDF أو اسحبه هنا';
    openModal('upload-modal');
  }

  async function openPdfViewer(id) {
    try {
      const rec = await STORE.getPdfRecord(id);
      if (!rec || !rec.blob) {
        showToast('تعذر العثور على الملف في التخزين المحلي');
        return;
      }
      if (activePdfUrl) URL.revokeObjectURL(activePdfUrl);
      const blob = rec.blob instanceof Blob ? rec.blob : new Blob([rec.blob], { type: 'application/pdf' });
      activePdfUrl = URL.createObjectURL(blob);

      $('pdf-viewer-title').textContent = rec.title;
      $('pdf-viewer-meta').textContent = `${rec.level} • ${rec.semester} • ${rec.subject} • ${formatSize(rec.size)}`;
      $('pdf-viewer-frame').src = activePdfUrl;
      $('pdf-open-newtab').href = activePdfUrl;
      $('pdf-download-link').href = activePdfUrl;
      $('pdf-download-link').download = rec.fileName || `${rec.title}.pdf`;
      openModal('pdf-viewer-modal');
    } catch {
      showToast('حدث خطأ أثناء فتح ملف PDF');
    }
  }

  async function handleDeletePdf(id) {
    const rec = pdfList.find((p) => p.id === id);
    if (!rec) return;
    if (!window.confirm(`هل تريد حذف الملف «${rec.title}» نهائياً من جهازك؟`)) return;
    try {
      await STORE.deletePdf(id);
      pdfList = await STORE.listPdfMeta();
      state.bookmarks = state.bookmarks.filter((k) => k !== `pdf:${id}`);
      STORE.saveState(state);
      updateAllSubjectDropdowns();
      refreshAllStats();
      if (currentView === 'lessons') renderLessons();
      if (currentView === 'practice') renderPractice();
      if (currentView === 'saved') renderSaved();
      if (currentView === 'home') renderHome();
      showToast('تم حذف ملف PDF');
    } catch {
      showToast('تعذر حذف الملف');
    }
  }

  /* ---------------- Event Wiring ---------------- */
  function bindEvents() {
    // Theme toggle
    $('theme-toggle-btn').addEventListener('click', () => {
      applyTheme(state.theme === 'dark' ? 'light' : 'dark');
    });

    // Global click delegation
    document.addEventListener('click', (e) => {
      const navBtn = e.target.closest('[data-nav]');
      if (navBtn) {
        navigateTo(navBtn.dataset.nav);
        return;
      }

      const closeBtn = e.target.closest('[data-close-modal]');
      if (closeBtn) {
        closeModal(closeBtn.dataset.closeModal);
        return;
      }

      const openLessonBtn = e.target.closest('[data-open-lesson]');
      if (openLessonBtn) {
        openLessonReader(openLessonBtn.dataset.openLesson);
        return;
      }

      const bmBtn = e.target.closest('[data-bookmark-id]');
      if (bmBtn) {
        toggleBookmark(bmBtn.dataset.bookmarkKind, bmBtn.dataset.bookmarkId);
        if (currentView === 'lessons') renderLessons();
        if (currentView === 'practice') renderPractice();
        if (currentView === 'saved') renderSaved();
        if (currentView === 'home' && $('home-search-input').value.trim()) {
          renderHomeSearch($('home-search-input').value);
        }
        return;
      }

      const completeBtn = e.target.closest('[data-toggle-complete]');
      if (completeBtn) {
        const id = completeBtn.dataset.toggleComplete;
        const idx = state.completedLessons.indexOf(id);
        if (idx === -1) {
          state.completedLessons.push(id);
          showToast('تم تحديد الدرس كمكتمل ✓');
        } else {
          state.completedLessons.splice(idx, 1);
        }
        STORE.saveState(state);
        refreshAllStats();
        renderLessons();
        return;
      }

      const solBtn = e.target.closest('[data-toggle-solution]');
      if (solBtn) {
        const id = solBtn.dataset.toggleSolution;
        const box = $(`solution-${id}`);
        if (!box) return;
        const opening = box.hidden;
        box.hidden = !opening;
        solBtn.innerHTML = `${ICONS.eye}<span>${opening ? 'إخفاء الحل النموذجي' : 'عرض الحل النموذجي'}</span>`;
        if (opening && !state.reviewedPractice.includes(id)) {
          state.reviewedPractice.push(id);
          STORE.saveState(state);
          refreshAllStats();
        }
        return;
      }

      const openSubj = e.target.closest('[data-open-subject]');
      if (openSubj) {
        filters.lessons.subject = openSubj.dataset.openSubject;
        filters.lessons.level = state.selectedLevel;
        filters.lessons.type = 'ALL';
        navigateTo('lessons');
        return;
      }

      const jumpPractice = e.target.closest('[data-jump-practice]');
      if (jumpPractice) {
        filters.practice.tab = jumpPractice.dataset.jumpPractice;
        filters.practice.subject = jumpPractice.dataset.jumpSubject || 'ALL';
        filters.practice.level = 'ALL';
        filters.practice.search = '';
        navigateTo('practice');
        return;
      }

      const openUploadBtn = e.target.closest('[data-open-upload]');
      if (openUploadBtn) {
        openUploadModal(openUploadBtn.dataset.openUpload);
        return;
      }

      const viewPdfBtn = e.target.closest('[data-view-pdf]');
      if (viewPdfBtn) {
        openPdfViewer(viewPdfBtn.dataset.viewPdf);
        return;
      }

      const delPdfBtn = e.target.closest('[data-delete-pdf]');
      if (delPdfBtn) {
        handleDeletePdf(delPdfBtn.dataset.deletePdf);
        return;
      }

      const deckBtn = e.target.closest('[data-start-deck]');
      if (deckBtn) {
        const subject = deckBtn.dataset.startDeck;
        const qs = shuffle(DATA.questions.filter((q) => q.subject === subject));
        startQuiz(qs, {
          label: `اختبار: ${subject}`,
          level: deckBtn.dataset.deckLevel,
          subject,
          timerSec: Number($('quiz-timer-mode').value) || 0
        });
        return;
      }

      const optBtn = e.target.closest('#quiz-options-list .quiz-option');
      if (optBtn && !optBtn.disabled) {
        answerCurrentQuestion(Number(optBtn.dataset.optionIdx), false);
        return;
      }

      if (e.target.id === 'quiz-next-btn' || e.target.closest('#quiz-next-btn')) {
        if (!quizSession || !quizSession.answeredCurrent) return;
        if (quizSession.index + 1 >= quizSession.questions.length) {
          finishQuiz();
        } else {
          quizSession.index += 1;
          renderCurrentQuestion();
        }
        return;
      }

      if (e.target.id === 'quiz-quit-btn') {
        if (window.confirm('هل تريد إنهاء الاختبار الحالي والعودة إلى القائمة؟')) {
          renderQuizLobby();
        }
        return;
      }
    });

    // Backdrop click closes modals
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeModal(backdrop.id);
      });
    });

    // Keyboard shortcuts (Escape to close modal, 1-4 & Enter in QCM)
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.modal-backdrop').forEach((m) => {
          if (!m.hidden) closeModal(m.id);
        });
        return;
      }
      if (currentView === 'quiz' && quizSession && !$('quiz-active').hidden) {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
        if (!quizSession.answeredCurrent && ['1', '2', '3', '4'].includes(e.key)) {
          const idx = Number(e.key) - 1;
          const q = quizSession.questions[quizSession.index];
          if (q && idx < q.options.length) answerCurrentQuestion(idx, false);
        } else if (quizSession.answeredCurrent && e.key === 'Enter') {
          const btn = $('quiz-next-btn');
          if (btn && !btn.disabled) btn.click();
        }
      }
    });

    // Home level pills
    document.querySelectorAll('#home-level-pills .level-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        state.selectedLevel = pill.dataset.level;
        STORE.saveState(state);
        renderHome();
      });
    });

    // Home search
    $('home-search-input').addEventListener('input', (e) => renderHomeSearch(e.target.value));
    $('home-search-form').addEventListener('submit', (e) => {
      e.preventDefault();
      renderHomeSearch($('home-search-input').value);
    });
    $('home-search-clear-btn').addEventListener('click', () => {
      $('home-search-input').value = '';
      renderHomeSearch('');
    });

    // Upload buttons
    $('open-upload-top-btn').addEventListener('click', () => openUploadModal('lesson'));
    $('home-add-pdf-btn').addEventListener('click', () => openUploadModal('lesson'));
    $('lessons-upload-btn').addEventListener('click', () => openUploadModal('lesson'));
    $('practice-upload-btn').addEventListener('click', () => {
      openUploadModal(filters.practice.tab === 'exercise' ? 'exercise' : 'exam');
    });
    $('saved-upload-btn').addEventListener('click', () => openUploadModal('lesson'));

    // Lessons filters
    $('lessons-search').addEventListener('input', (e) => {
      filters.lessons.search = e.target.value;
      renderLessons();
    });
    $('lessons-level').addEventListener('change', (e) => {
      filters.lessons.level = e.target.value;
      filters.lessons.subject = 'ALL';
      renderLessons();
    });
    $('lessons-semester').addEventListener('change', (e) => {
      filters.lessons.semester = e.target.value;
      renderLessons();
    });
    $('lessons-subject').addEventListener('change', (e) => {
      filters.lessons.subject = e.target.value;
      renderLessons();
    });
    document.querySelectorAll('#lessons-type-chips .chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        filters.lessons.type = chip.dataset.type;
        renderLessons();
      });
    });
    $('lessons-reset-btn').addEventListener('click', () => {
      filters.lessons = { search: '', level: 'ALL', semester: 'ALL', subject: 'ALL', type: 'ALL' };
      renderLessons();
    });

    // Practice tabs & filters
    document.querySelectorAll('[data-practice-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        filters.practice.tab = btn.dataset.practiceTab;
        renderPractice();
      });
    });
    $('practice-search').addEventListener('input', (e) => {
      filters.practice.search = e.target.value;
      renderPractice();
    });
    $('practice-level').addEventListener('change', (e) => {
      filters.practice.level = e.target.value;
      filters.practice.subject = 'ALL';
      renderPractice();
    });
    $('practice-subject').addEventListener('change', (e) => {
      filters.practice.subject = e.target.value;
      renderPractice();
    });

    // Reader controls
    $('reader-font-inc').addEventListener('click', () => {
      state.readerFontScale = Math.min(1.35, Number((state.readerFontScale + 0.1).toFixed(2)));
      applyReaderFontScale();
      STORE.saveState(state);
    });
    $('reader-font-dec').addEventListener('click', () => {
      state.readerFontScale = Math.max(0.85, Number((state.readerFontScale - 0.1).toFixed(2)));
      applyReaderFontScale();
      STORE.saveState(state);
    });
    $('reader-print-btn').addEventListener('click', () => window.print());
    $('reader-complete-btn').addEventListener('click', () => {
      if (!activeLessonId) return;
      const idx = state.completedLessons.indexOf(activeLessonId);
      if (idx === -1) {
        state.completedLessons.push(activeLessonId);
        showToast('تم تحديد الدرس كمكتمل ✓');
      } else {
        state.completedLessons.splice(idx, 1);
      }
      STORE.saveState(state);
      updateReaderButtons();
      refreshAllStats();
      if (currentView === 'lessons') renderLessons();
    });
    $('reader-bookmark-btn').addEventListener('click', () => {
      if (!activeLessonId) return;
      toggleBookmark('lesson', activeLessonId);
      updateReaderButtons();
      if (currentView === 'lessons') renderLessons();
      if (currentView === 'saved') renderSaved();
    });
    $('reader-related-quiz-btn').addEventListener('click', () => {
      const lesson = DATA.lessons.find((l) => l.id === activeLessonId);
      closeModal('reader-modal');
      if (!lesson) return;
      const qs = shuffle(DATA.questions.filter((q) => q.subject === lesson.subject));
      navigateTo('quiz');
      if (qs.length > 0) {
        startQuiz(qs, {
          label: `اختبار: ${lesson.subject}`,
          level: lesson.level,
          subject: lesson.subject,
          timerSec: 0
        });
      }
    });

    // Auto-save reader note
    let noteSaveTimer = null;
    $('reader-note-input').addEventListener('input', (e) => {
      if (!activeLessonId) return;
      clearTimeout(noteSaveTimer);
      $('reader-note-status').textContent = 'جارٍ الحفظ...';
      noteSaveTimer = setTimeout(() => {
        const val = e.target.value;
        if (val.trim()) {
          state.notes[activeLessonId] = val;
        } else {
          delete state.notes[activeLessonId];
        }
        STORE.saveState(state);
        $('reader-note-status').textContent = 'تم الحفظ تلقائياً ✓';
        if (currentView === 'lessons') renderLessons();
      }, 300);
    });

    // Quiz setup controls
    $('quiz-level').addEventListener('change', updateAllSubjectDropdowns);
    $('quiz-subject').addEventListener('change', updateQuizAvailableNote);
    $('start-custom-quiz-btn').addEventListener('click', () => {
      const level = $('quiz-level').value;
      const subject = $('quiz-subject').value;
      const maxCount = Number($('quiz-count').value) || 10;
      const timerSec = Number($('quiz-timer-mode').value) || 0;
      const pool = DATA.questions.filter((q) =>
        (level === 'ALL' || q.level === level) && (subject === 'ALL' || q.subject === subject)
      );
      const selected = shuffle(pool).slice(0, maxCount);
      const label = subject !== 'ALL'
        ? `اختبار: ${subject}`
        : level === 'ALL' ? 'مراجعة شاملة (L1 - L3)' : `اختبار شامل — ${level}`;
      startQuiz(selected, { label, level, subject, timerSec });
    });
    $('clear-quiz-history-btn').addEventListener('click', () => {
      if (!window.confirm('هل تريد مسح سجل نتائج الاختبارات؟')) return;
      state.quizHistory = [];
      STORE.saveState(state);
      refreshAllStats();
      renderQuizLobby();
      showToast('تم مسح سجل النتائج');
    });

    // Saved tabs
    document.querySelectorAll('[data-saved-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        filters.saved.tab = btn.dataset.savedTab;
        renderSaved();
      });
    });

    // Backup export/import/reset
    $('export-data-btn').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `segc-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('تم تصدير النسخة الاحتياطية');
    });

    $('import-data-btn').addEventListener('click', () => $('import-data-input').click());
    $('import-data-input').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== 'object') throw new Error('invalid');
        localStorage.setItem('segc_portal_state_v1', JSON.stringify(parsed));
        state = STORE.loadState();
        applyTheme(state.theme);
        applyReaderFontScale();
        refreshAllStats();
        renderSaved();
        showToast('تم استيراد النسخة الاحتياطية بنجاح ✓');
      } catch {
        showToast('ملف النسخة الاحتياطية غير صالح');
      }
      e.target.value = '';
    });

    $('reset-progress-btn').addEventListener('click', () => {
      if (!window.confirm('سيتم مسح الدروس المكتملة، المفضلة، الملاحظات، وسجل الاختبارات. (ملفات PDF تبقى محفوظة). هل أنت متأكد؟')) return;
      state = STORE.clearState();
      applyTheme(state.theme);
      applyReaderFontScale();
      refreshAllStats();
      renderSaved();
      showToast('تم مسح التقدم المحلي');
    });

    // PDF file input & drag-and-drop
    const fileInput = $('pdf-file-input');
    const dropzone = $('pdf-dropzone');
    const updateSelectedFile = (file) => {
      if (!file) return;
      if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
        showToast('يرجى اختيار ملف بصيغة PDF فقط');
        fileInput.value = '';
        return;
      }
      $('pdf-file-label').textContent = `✓ ${file.name} (${formatSize(file.size)})`;
      if (!$('pdf-title-input').value.trim()) {
        $('pdf-title-input').value = file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ');
      }
    };

    fileInput.addEventListener('change', () => updateSelectedFile(fileInput.files[0]));
    ['dragenter', 'dragover'].forEach((ev) => {
      dropzone.addEventListener(ev, (e) => {
        e.preventDefault();
        dropzone.classList.add('dragover');
      });
    });
    ['dragleave', 'drop'].forEach((ev) => {
      dropzone.addEventListener(ev, (e) => {
        e.preventDefault();
        dropzone.classList.remove('dragover');
      });
    });
    dropzone.addEventListener('drop', (e) => {
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!file) return;
      const dt = new DataTransfer();
      dt.items.add(file);
      fileInput.files = dt.files;
      updateSelectedFile(file);
    });

    // PDF upload form submit
    $('upload-pdf-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const file = fileInput.files[0];
      if (!file) {
        showToast('اختر ملف PDF أولاً');
        return;
      }
      const btn = $('pdf-submit-btn');
      btn.disabled = true;
      btn.textContent = 'جارٍ الحفظ...';
      try {
        const record = {
          id: 'pdf-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
          title: $('pdf-title-input').value.trim(),
          level: $('pdf-level-input').value,
          semester: $('pdf-semester-input').value,
          category: $('pdf-category-input').value,
          subject: $('pdf-subject-input').value.trim(),
          description: $('pdf-desc-input').value.trim(),
          fileName: file.name,
          size: file.size,
          createdAt: Date.now(),
          blob: file
        };
        await STORE.savePdf(record);
        pdfList = await STORE.listPdfMeta();
        updateAllSubjectDropdowns();
        refreshAllStats();
        closeModal('upload-modal');
        showToast('تم حفظ ملف PDF محلياً بنجاح ✓');

        if (record.category === 'lesson') {
          filters.lessons.type = 'ALL';
          navigateTo('lessons');
        } else {
          filters.practice.tab = 'pdf';
          navigateTo('practice');
        }
      } catch (err) {
        showToast(err.message || 'تعذر حفظ الملف (قد تكون مساحة التخزين ممتلئة)');
      } finally {
        btn.disabled = false;
        btn.textContent = 'حفظ الملف';
      }
    });

    // PWA install prompt
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      $('install-app-btn').hidden = false;
    });
    $('install-app-btn').addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        showToast('جاري تثبيت تطبيق SEGC على جهازك');
      }
      deferredInstallPrompt = null;
      $('install-app-btn').hidden = true;
    });
    window.addEventListener('appinstalled', () => {
      $('install-app-btn').hidden = true;
      showToast('تم تثبيت تطبيق SEGC بنجاح ✓');
    });

    // Offline status
    const updateOnlineStatus = () => {
      $('offline-banner').hidden = navigator.onLine;
    };
    window.addEventListener('online', updateOnlineStatus);
    window.addEventListener('offline', updateOnlineStatus);
    updateOnlineStatus();

    // Hash change
    window.addEventListener('hashchange', () => {
      const target = location.hash.replace('#', '');
      if (['home', 'lessons', 'practice', 'quiz', 'saved'].includes(target)) {
        navigateTo(target, { skipHash: true });
      }
    });
  }

  /* ---------------- Service Worker Registration ---------------- */
  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
      return;
    }
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
        // Silent fallback when SW unavailable
      });
    });
  }

  /* ---------------- Init ---------------- */
  async function init() {
    applyTheme(state.theme);
    applyReaderFontScale();
    bindEvents();

    pdfList = await STORE.listPdfMeta();
    updateAllSubjectDropdowns();
    refreshAllStats();

    const initialHash = location.hash.replace('#', '');
    navigateTo(['home', 'lessons', 'practice', 'quiz', 'saved'].includes(initialHash) ? initialHash : 'home', { skipHash: true });
    registerServiceWorker();
  }

  init();
})();
