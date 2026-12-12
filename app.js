/* ==========================================================================
   Fiatalok az Emberi Jogokért Magyarország – 2026 E-Learning App Engine
   Zárt Pilot belépés (admin / 12345678) + Azonnali tanulási visszajelzés
   ========================================================================== */

(function () {
  "use strict";

  const AUTH_KEY = "ej2026_pilot_auth";
  const STATE_KEY = "ej2026_learner_state_v1";

  const DEFAULT_STATE = {
    studentName: "",
    studentClass: "",
    completedLessons: [],
    completedOriginal11: [],
    original11Notes: {},
    exploredRights: [],
    xp: 0,
    preTest: null,   // { score, total, pct, pillarScores: {}, answers: [], date }
    postTest: null,  // { score, total, pct, pillarScores: {}, answers: [], date }
    lessonQuizScores: {},
    societyBudget: { munka: 20, lakhatas: 20, egeszseg: 20, elelem: 15, pihenes: 10, vedohalo: 15 },
    selectedCountryRights: [],
    successStory: { takeaway: "", action: "", feedbackRating: "5" }
  };

  let state = loadState();
  let currentView = "home";
  let lessonTrack = "modern6"; // 'modern6' | 'original11'
  let activeLessonId = null;
  let activeOriginal11Id = null;
  let original11Reveals = {};
  let rightsFilterGroup = 0;
  let rightsSearch = "";

  // Ephemeral interactive quiz runners
  let activeAssessmentMode = null; // 'pre' | 'post' | null
  let assessmentStep = 0;
  let assessmentAnswers = [];
  let assessmentLocked = false;

  // Lesson-specific ephemeral trackers
  let l1Answers = {};
  let l2Answers = {};
  let l3Answers = {};
  let l4NeedsAnswers = {};
  let l5DominoIdx = 0;
  let l6CaseAnswers = {};
  let l6QuickAnswers = {};
  let photoStoryAnswers = {};

  const ORIG11_IMAGES = {
    1: "assets/hero_youth_rights.jpg",
    2: "assets/photo_community_action.jpg",
    3: "assets/lesson1_dignity.jpg",
    4: "assets/photo_school_chat.jpg",
    5: "assets/lesson2_justice.jpg",
    6: "assets/lesson3_privacy.jpg",
    7: "assets/lesson4_society.jpg",
    8: "assets/lesson5_domino.jpg",
    9: "assets/lesson6_united.jpg",
    10: "assets/student_workbook_cover.jpg",
    11: "assets/teacher_guide_cover.jpg"
  };

  const BRAND_SVGS = {
    youtube: `<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><rect x="1.5" y="4.5" width="21" height="15" rx="4.2" fill="#FF0000"/><path d="M10 8.8l5.6 3.2-5.6 3.2V8.8z" fill="#fff"/></svg>`,
    facebook: `<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#1877F2"/><path d="M15.1 12.8l.4-2.5h-2.4V8.7c0-.7.3-1.4 1.4-1.4h1.1V5.2s-1-.2-1.9-.2c-2 0-3.2 1.2-3.2 3.3v2H8.3v2.5h2.2V19h2.6v-6.2h2z" fill="#fff"/></svg>`,
    school: `<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M12 3L2 8l10 5 10-5-10-5z" fill="#1E40AF"/><path d="M6 10.5v5.2c0 1.4 2.7 2.8 6 2.8s6-1.4 6-2.8v-5.2l-6 3-6-3z" fill="#0D9488"/></svg>`,
    un: `<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><circle cx="12" cy="12" r="10.5" fill="#009EDB"/><circle cx="12" cy="11.5" r="5.5" fill="none" stroke="#fff" stroke-width="1.3"/><ellipse cx="12" cy="11.5" rx="2.7" ry="5.5" fill="none" stroke="#fff" stroke-width="1.2"/><line x1="6.5" y1="11.5" x2="17.5" y2="11.5" stroke="#fff" stroke-width="1.2"/></svg>`
  };

  function brandLink(url, label, kind) {
    let icon = "";
    if (kind === "youtube") icon = BRAND_SVGS.youtube;
    else if (kind === "facebook") icon = BRAND_SVGS.facebook;
    else if (kind === "un") icon = BRAND_SVGS.un;
    else if (kind === "yhri") icon = `<img src="assets/logos/yhri-icon.png" alt="Fiatalok az Emberi Jogokért">`;
    return `<a class="inline-brand-link" href="${url}" target="_blank" rel="noopener">${icon}<span>${esc(label)}</span><span>↗</span></a>`;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STATE_KEY);
      if (!raw) return structuredClone(DEFAULT_STATE);
      return Object.assign(structuredClone(DEFAULT_STATE), JSON.parse(raw));
    } catch {
      return structuredClone(DEFAULT_STATE);
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(state));
    } catch { /* ignore storage quota errors */ }
    updateXpBadge();
  }

  function addXp(points) {
    state.xp = (state.xp || 0) + points;
    saveState();
  }

  function updateXpBadge() {
    const el = document.getElementById("xpBadge");
    if (el) el.textContent = `⭐ ${state.xp} pont`;
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* ========================================================================
     PILOT AUTHENTICATION (admin / 12345678)
     ======================================================================== */
  function isAuthed() {
    return sessionStorage.getItem(AUTH_KEY) === "granted";
  }

  function showApp() {
    document.getElementById("loginGate").classList.add("hidden");
    document.getElementById("appShell").classList.remove("hidden");
    updateXpBadge();
    render();
  }

  function showLogin() {
    document.getElementById("appShell").classList.add("hidden");
    document.getElementById("loginGate").classList.remove("hidden");
  }

  function initAuth() {
    const form = document.getElementById("loginForm");
    const err = document.getElementById("loginError");
    if (form) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const u = document.getElementById("loginUser").value.trim();
        const p = document.getElementById("loginPass").value;
        if (u === "admin" && p === "12345678") {
          err.classList.add("hidden");
          sessionStorage.setItem(AUTH_KEY, "granted");
          showApp();
        } else {
          err.classList.remove("hidden");
          document.getElementById("loginPass").value = "";
          document.getElementById("loginPass").focus();
        }
      });
    }
    if (isAuthed()) showApp();
    else showLogin();
  }

  /* ========================================================================
     NAVIGATION
     ======================================================================== */
  function navigate(view, opts = {}) {
    currentView = view;
    if (opts.track) lessonTrack = opts.track;
    activeLessonId = opts.lessonId ?? null;
    activeOriginal11Id = opts.originalId ?? null;
    if (view !== "assessment") activeAssessmentMode = null;
    window.scrollTo({ top: 0, behavior: "smooth" });
    render();
  }

  function syncNav() {
    document.querySelectorAll(".nav-tab, .mob-tab").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === currentView);
    });
  }

  function render() {
    syncNav();
    const root = document.getElementById("mainContent");
    if (!root) return;

    if (currentView === "home") root.innerHTML = renderHome();
    else if (currentView === "lessons") {
      if (lessonTrack === "original11") {
        root.innerHTML = activeOriginal11Id ? renderOriginal11Detail(activeOriginal11Id) : renderLessonsIndex();
      } else {
        root.innerHTML = activeLessonId ? renderLessonDetail(activeLessonId) : renderLessonsIndex();
      }
    }
    else if (currentView === "rights") root.innerHTML = renderRightsAtlas();
    else if (currentView === "assessment") root.innerHTML = renderAssessmentHub();
    else if (currentView === "teacher") root.innerHTML = renderTeacherHub();
  }

  /* ========================================================================
     VIEW 1: HOME DASHBOARD
     ======================================================================== */
  function renderHome() {
    const doneCount = state.completedLessons.length;
    const rightsCount = state.exploredRights.length;
    const prePct = state.preTest ? `${state.preTest.pct}%` : "Még nincs";
    const postPct = state.postTest ? `${state.postTest.pct}%` : "Még nincs";
    const progressPct = Math.round(((doneCount / 6) * 60) + ((rightsCount / 30) * 20) + (state.preTest ? 10 : 0) + (state.postTest ? 10 : 0));

    return `
      <section class="hero-card">
        <div class="hero-body">
          <div style="display:flex; flex-wrap:wrap; gap:8px;">
            <span class="chip">🇭🇺 2026 Magyar Ifjúsági Kiadás</span>
            <span class="chip chip-teal">YHRI Standard</span>
          </div>
          <h1>Ismerd meg a <mark class="hl-mark">30 emberi jogodat</mark> – a saját valóságodban!</h1>
          <p>6 interaktív tanóra, 30 hivatalos magyar kisfilm, valós budapesti és iskolai fotóhelyzetek, valamint azonnali tudásmérés (Előtte–Utána visszajelzés).</p>

          <div style="display:flex; flex-wrap:wrap; gap:10px; align-items:center; background:var(--bg); padding:12px 14px; border-radius:12px; border:1px solid var(--border);">
            <input id="homeStudentName" class="text-input" style="flex:1; min-width:170px; padding:9px 12px;" placeholder="Neved (az oklevélhez)" value="${esc(state.studentName)}" onchange="EJApp.setProfile('studentName', this.value)">
            <input id="homeStudentClass" class="text-input" style="width:130px; padding:9px 12px;" placeholder="Osztály (pl. 9.B)" value="${esc(state.studentClass)}" onchange="EJApp.setProfile('studentClass', this.value)">
          </div>

          <div class="hero-actions">
            ${!state.preTest
              ? `<button class="btn btn-primary" onclick="EJApp.startAssessment('pre')">🎯 1. lépés: Előzetes villámmérés (3 perc)</button>`
              : `<button class="btn btn-primary" onclick="EJApp.navigate('lessons')">📚 Folytatás: 6 Tanóra →</button>`
            }
            <button class="btn btn-secondary" onclick="EJApp.navigate('rights')">🎬 30 Kisfilm & Atlasz</button>
          </div>
        </div>
        <div class="hero-image-wrap">
          <img src="assets/hero_youth_rights.jpg" alt="Fiatalok az Emberi Jogokért 2026">
        </div>
      </section>

      <section class="kpi-strip">
        <div class="kpi-card">
          <span class="kpi-label">Teljes haladás</span>
          <span class="kpi-value">${progressPct}%</span>
          <div class="progress-bar-track" style="margin-top:6px;"><div class="progress-bar-fill" style="width:${progressPct}%"></div></div>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Elvégzett tanórák</span>
          <span class="kpi-value">${doneCount} / 6</span>
          <span class="kpi-note">6 × 45 perces magyar modul</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Megismert jogok</span>
          <span class="kpi-value">${rightsCount} / 30</span>
          <span class="kpi-note">Hivatalos kisfilmekkel</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Előtte → Utána</span>
          <span class="kpi-value" style="font-size:21px; margin-top:4px;">${prePct} → ${postPct}</span>
          <span class="kpi-note">${state.preTest && state.postTest ? `Változás: ${state.postTest.pct - state.preTest.pct >= 0 ? "+" : ""}${state.postTest.pct - state.preTest.pct}%` : "Mérd le a fejlődésed!"}</span>
        </div>
      </section>

      <div class="section-header">
        <div>
          <h2 class="section-title">Két kötelező indító kisfilm</h2>
          <p class="section-sub">A Fiatalok az Emberi Jogokért hivatalos nemzetközi és magyar alapfilmjei</p>
        </div>
      </div>

      <section class="grid-2" style="margin-bottom:28px;">
        <div class="card">
          <span class="chip" style="margin-bottom:10px;">1. Főfilm · 9:30 perc</span>
          <h3 style="margin-bottom:8px;">Mik az emberi jogok?</h3>
          <p style="font-size:14px; color:var(--ink-secondary); margin-bottom:14px;">Kürosz hengerétől a Magna Cartán át az 1948-as ENSZ Nyilatkozatig – látványos történelmi áttekintés.</p>
          <div class="video-frame">
            <iframe src="https://www.youtube-nocookie.com/embed/${EJ_DATA.meta.mainHistoryVideoId}?rel=0" title="Mik az emberi jogok?" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen loading="lazy"></iframe>
          </div>
          <div style="margin-top:12px; display:flex; flex-wrap:wrap; gap:8px;">
            ${brandLink(`https://www.youtube.com/watch?v=${EJ_DATA.meta.mainHistoryVideoId}`, "Megnyitás YouTube-on", "youtube")}
            ${brandLink("https://www.un.org/en/about-us/universal-declaration-of-human-rights", "ENSZ 1948 forrás", "un")}
          </div>
        </div>

        <div class="card">
          <span class="chip chip-emerald" style="margin-bottom:10px;">2. Közösségi klip · UNITED</span>
          <h3 style="margin-bottom:8px;">UNITED – Tanuljunk meg összefogni</h3>
          <p style="font-size:14px; color:var(--ink-secondary); margin-bottom:14px;">A világszerte több tízmillió fiatal által ismert díjnyertes emberi jogi zenei kisfilm magyar kiadása.</p>
          <div class="video-frame">
            <video controls playsinline preload="metadata" src="${EJ_DATA.meta.unitedVideoUrl}"></video>
          </div>
          <div style="margin-top:12px; display:flex; flex-wrap:wrap; gap:8px;">
            ${brandLink("https://www.emberijogokert.hu/united-videoklip/", "emberijogokert.hu", "yhri")}
            ${brandLink("https://www.facebook.com/fiatalokazemberijogokert/", "Közösség a Facebookon", "facebook")}
          </div>
        </div>
      </section>

      <div class="section-header">
        <div>
          <span class="chip chip-amber" style="margin-bottom:6px;">📸 Valós magyar életképek · Kattints és dönts!</span>
          <h2 class="section-title">Mai magyar valóság – Interaktív fotóhelyzetek</h2>
          <p class="section-sub">Kattints bármelyik fotóra a gyors emberi jogi kihíváshoz (+15 pont / eset)!</p>
        </div>
      </div>

      <section class="photo-story-grid">
        ${(EJ_DATA.photoStories || []).map((ps) => {
          const solved = photoStoryAnswers[ps.id] !== undefined;
          return `
            <article class="photo-story-card" onclick="EJApp.openPhotoStory('${ps.id}')">
              <div class="photo-story-img">
                <img src="${ps.image}" alt="${esc(ps.title)}" loading="lazy">
                <span class="photo-story-cta">${solved ? "✓ Megoldva" : "▶ Kihívás"}</span>
              </div>
              <div class="photo-story-content">
                <span style="font-size:11.5px; font-weight:800; color:var(--primary-bright);">${esc(ps.tag)}</span>
                <strong style="font-size:14.5px; line-height:1.25;">${esc(ps.title)}</strong>
                <span style="font-size:12.5px; color:var(--ink-secondary);">${esc(ps.caption.slice(0, 74))}…</span>
              </div>
            </article>
          `;
        }).join("")}
      </section>

      <div class="section-header">
        <div>
          <h2 class="section-title">A 6 tanórás tanulási út</h2>
          <p class="section-sub">Kattints bármelyik modulra a kisfilmekhez és interaktív játékokhoz!</p>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:8px;">
          <button class="btn btn-secondary btn-sm" onclick="EJApp.navigate('lessons', { track: 'original11' })">🏛️ Eredeti 11 alkalmas YHRI kézikönyv</button>
          <button class="btn btn-secondary btn-sm" onclick="EJApp.navigate('teacher')">🖨️ Nyomtatható PDF csomag</button>
        </div>
      </div>

      <section class="grid-3" style="margin-bottom:24px;">
        ${EJ_DATA.lessons.map(renderLessonCard).join("")}
      </section>

      <section class="original-edition-banner" style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:14px;">
        <div style="max-width:680px;">
          <span class="original-tag" style="margin-bottom:8px;">🏛️ Eredeti YHRI Standard · I–XI. foglalkozás</span>
          <h3 style="font-size:20px; margin-bottom:4px;">Elérhető a teljes, eredeti 11 alkalmas Tanári Kézikönyv is!</h3>
          <p style="font-size:14px; color:var(--ink-secondary); margin:0;">Dr. Mary Shuttleworth &amp; Michele Kirkland klasszikus 11 foglalkozása (Claire története, Színes jelvények, John Howard Griffin, Kengurubíróság, Tudor rovat, Konfucius, Lolona, Kreatív műhely, Bemutató, Sikerbeszámoló) – modernizált, beágyazott videókkal és nyomtatható PDF kiadásban.</p>
        </div>
        <button class="btn btn-primary" onclick="EJApp.navigate('lessons', { track: 'original11' })">📘 Megnyitás: Eredeti 11 alkalom →</button>
      </section>
    `;
  }

  function renderLessonCard(l) {
    const done = state.completedLessons.includes(l.id);
    return `
      <article class="lesson-card lesson-card-visual card-interactive" onclick="EJApp.navigate('lessons', { track: 'modern6', lessonId: ${l.id} })">
        <div class="lesson-card-cover">
          <img src="${l.image || "assets/hero_youth_rights.jpg"}" alt="${esc(l.title)}" loading="lazy">
          <span class="lesson-cover-badge" style="color:${l.color};">${l.id}. tanóra · ${l.range}</span>
          <span class="lesson-cover-status ${done ? "done" : ""}">${done ? "✓ Teljesítve" : `⏱️ ${l.duration}`}</span>
        </div>
        <div class="lesson-card-body">
          <h3 style="font-size:18px;">${esc(l.title)}</h3>
          <p style="font-size:13.8px; color:var(--ink-secondary); margin:0; flex:1;">${esc(l.subtitle)}</p>
          <div style="display:flex; justify-content:space-between; align-items:center; padding-top:8px; border-top:1px solid var(--border); font-size:13.5px; font-weight:700; color:${l.color};">
            <span>Belépés az órába</span>
            <span>→</span>
          </div>
        </div>
      </article>
    `;
  }

  /* ========================================================================
     VIEW 2: 6 LESSONS INDEX & INTERACTIVE LESSON DETAIL
     ======================================================================== */
  function renderLessonsIndex() {
    const isOrig = lessonTrack === "original11";
    const origDone = (state.completedOriginal11 || []).length;
    const modDone = state.completedLessons.length;

    const switcherHtml = `
      <div class="track-switcher" role="tablist" aria-label="Tananyag változat választó">
        <button class="track-btn ${!isOrig ? "active" : ""}" role="tab" aria-selected="${!isOrig}" onclick="EJApp.setLessonTrack('modern6')">
          <strong>🇭🇺 6 Tanórás Modern Magyar Modul (2026)</strong>
          <span>6 × 45 perces tömörített, játékosított osztálytermi változat (${modDone}/6 kész)</span>
        </button>
        <button class="track-btn ${isOrig ? "active" : ""}" role="tab" aria-selected="${isOrig}" onclick="EJApp.setLessonTrack('original11')">
          <strong>🏛️ Eredeti YHRI 11 Alkalmas Kézikönyv (Modernizált)</strong>
          <span>Az eredeti I–XI. foglalkozásos nemzetközi standard kiadás (${origDone}/11 kész)</span>
        </button>
      </div>
    `;

    if (!isOrig) {
      return `
        <div class="section-header">
          <div>
            <span class="chip" style="margin-bottom:8px;">30 Emberi Jog – 6 × 45 perc (2026)</span>
            <h1 class="section-title">6 Élményalapú Tanóra</h1>
            <p class="section-sub">Minden modul tartalmazza a vonatkozó hivatalos kisfilmeket, magyar ifjúsági példákat és azonnali visszajelzéses interaktív gyakorlatot.</p>
          </div>
        </div>
        ${switcherHtml}
        <section class="grid-2">
          ${EJ_DATA.lessons.map(renderLessonCard).join("")}
        </section>
      `;
    }

    const meta = EJ_DATA.originalElevenMeta;
    return `
      <div class="section-header">
        <div>
          <span class="original-tag" style="margin-bottom:8px;">${esc(meta.badge)}</span>
          <h1 class="section-title">Eredeti 11 Alkalmas Tanári Kézikönyv (I–XI.)</h1>
          <p class="section-sub">${esc(meta.authors)} · ${esc(meta.publisher)}</p>
        </div>
        <a class="btn btn-secondary btn-sm" href="print/Eredeti_YHRI_11_Alkalmas_Tanari_Kezikonyv_Modernizalt_2026.pdf" target="_blank">📄 Eredeti 11 alkalom PDF</a>
      </div>
      ${switcherHtml}
      <div class="original-edition-banner">
        <strong style="display:block; color:#92400E; margin-bottom:4px;">🏛️ Fontos jelölés – Ez az eredeti 11 alkalmas YHRI kézikönyv modernizált kiadása</strong>
        <p style="font-size:14px; color:var(--ink-secondary); margin:0;">${esc(meta.note)}</p>
      </div>
      <section class="grid-2">
        ${EJ_DATA.originalElevenSessions.map(renderOriginal11Card).join("")}
      </section>
    `;
  }

  function renderOriginal11Card(s) {
    const done = (state.completedOriginal11 || []).includes(s.id);
    const img = ORIG11_IMAGES[s.id] || "assets/hero_youth_rights.jpg";
    return `
      <article class="lesson-card lesson-card-visual card-interactive" onclick="EJApp.navigate('lessons', { track: 'original11', originalId: ${s.id} })">
        <div class="lesson-card-cover">
          <img src="${img}" alt="${esc(s.title)}" loading="lazy">
          <span class="lesson-cover-badge" style="background:#FEF3C7; color:#92400E;">🏛️ Eredeti ${s.roman} · ${esc(s.range)}</span>
          <span class="lesson-cover-status ${done ? "done" : ""}">${done ? "✓ Teljesítve" : esc(s.duration)}</span>
        </div>
        <div class="lesson-card-body">
          <h3 style="font-size:17.5px;">${s.roman} foglalkozás: ${esc(s.title)}</h3>
          <p style="font-size:13.5px; color:var(--ink-secondary); margin:0; flex:1;">${esc(s.goal)}</p>
          <div style="font-size:12.5px; color:var(--ink-muted); background:var(--bg); padding:8px 10px; border-radius:8px;">
            <strong>Klasszikus elem:</strong> ${esc(s.originalHookTitle)}
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; padding-top:8px; border-top:1px solid var(--border); font-size:13.5px; font-weight:700; color:${s.color};">
            <span>Foglalkozás megnyitása</span>
            <span>→</span>
          </div>
        </div>
      </article>
    `;
  }

  function renderOriginal11Detail(id) {
    const s = EJ_DATA.originalElevenSessions.find((x) => x.id === id);
    if (!s) return renderLessonsIndex();
    const done = (state.completedOriginal11 || []).includes(s.id);
    const sessionRights = EJ_DATA.rights.filter((r) => (s.rightsRange || []).includes(r.num));
    const savedNote = (state.original11Notes && state.original11Notes[s.id]) || "";
    const revealed = Boolean(original11Reveals[s.id]);

    let videoHtml = "";
    if (s.video) {
      videoHtml = `
        <section class="card" style="margin-bottom:20px;">
          <span class="chip" style="margin-bottom:8px;">🎬 Modernizált online filmvetítés (DVD helyett)</span>
          <h3 style="margin-bottom:10px;">${esc(s.video.title)}</h3>
          <div class="video-frame">
            ${s.video.type === "youtube"
              ? `<iframe src="https://www.youtube-nocookie.com/embed/${s.video.id}?rel=0" title="${esc(s.video.title)}" allowfullscreen loading="lazy"></iframe>`
              : `<video controls playsinline preload="metadata" src="${s.video.url}"></video>`
            }
          </div>
        </section>
      `;
    }

    let interactiveHtml = "";
    if (s.interactivePrompt) {
      if (s.interactivePrompt.type === "reveal") {
        interactiveHtml = `
          <section class="card" style="margin-bottom:20px; background:var(--bg);">
            <span class="original-tag" style="margin-bottom:8px;">🧩 Interaktív feldolgozás · Eredeti ${s.roman} foglalkozás</span>
            <h3 style="font-size:18px; margin-bottom:10px;">${esc(s.interactivePrompt.question)}</h3>
            ${!revealed
              ? `<button class="btn btn-primary btn-sm" onclick="EJApp.revealOriginal11(${s.id})">${esc(s.interactivePrompt.buttonLabel)}</button>`
              : `<div class="feedback-panel feedback-correct"><strong>🏛️ Eredeti tanári kulcs:</strong> ${esc(s.interactivePrompt.revealText)}</div>`
            }
          </section>
        `;
      } else {
        interactiveHtml = `
          <section class="card" style="margin-bottom:20px; background:var(--bg);">
            <span class="original-tag" style="margin-bottom:8px;">✍️ Interaktív reflexió · Eredeti ${s.roman} foglalkozás</span>
            <h3 style="font-size:18px; margin-bottom:10px;">${esc(s.interactivePrompt.question)}</h3>
            <textarea id="origNote_${s.id}" class="textarea-input" rows="3" placeholder="${esc(s.interactivePrompt.placeholder)}">${esc(savedNote)}</textarea>
            <div style="margin-top:10px; display:flex; align-items:center; justify-content:space-between; gap:10px;">
              <span style="font-size:12.5px; color:var(--ink-muted);">${savedNote ? "✓ Elmentve ebben a böngészőben" : "Jegyezd fel a gondolatodat vagy válaszodat!"}</span>
              <button class="btn btn-primary btn-sm" onclick="EJApp.saveOriginal11Note(${s.id})">💾 Válasz mentése (+15 pont)</button>
            </div>
          </section>
        `;
      }
    }

    return `
      <div style="margin-bottom:16px; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px;">
        <button class="btn btn-secondary btn-sm" onclick="EJApp.navigate('lessons', { track: 'original11' })">← Vissza az eredeti 11 alkalomhoz</button>
        <div style="display:flex; gap:8px;">
          ${s.id > 1 ? `<button class="btn btn-ghost btn-sm" onclick="EJApp.navigate('lessons', { track: 'original11', originalId: ${s.id - 1} })">← ${EJ_DATA.originalElevenSessions[s.id - 2].roman} alkalom</button>` : ""}
          ${s.id < 11 ? `<button class="btn btn-ghost btn-sm" onclick="EJApp.navigate('lessons', { track: 'original11', originalId: ${s.id + 1} })">${EJ_DATA.originalElevenSessions[s.id].roman} alkalom →</button>` : ""}
        </div>
      </div>

      <div class="original-edition-banner" style="padding:12px 16px; margin-bottom:16px; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px;">
        <span class="original-tag">🏛️ EREDETI YHRI 11 ALKALMAS TANÁRI KÉZIKÖNYV · ${s.roman} FOGLALKOZÁS</span>
        <span style="font-size:12.5px; color:#92400E; font-weight:700;">Dr. Mary Shuttleworth &amp; Michele Kirkland · 2026-os modernizált kiadás</span>
      </div>

      <section class="lesson-detail-hero">
        <div class="lesson-detail-banner">
          <img src="${ORIG11_IMAGES[s.id] || "assets/hero_youth_rights.jpg"}" alt="${esc(s.title)}">
          <div class="lesson-detail-banner-overlay">
            <div style="display:flex; flex-wrap:wrap; gap:8px;">
              <span class="pilot-pill" style="background:rgba(180,83,9,0.88);">🏛️ Eredeti ${s.roman} foglalkozás · ${esc(s.range)}</span>
              <span class="pilot-pill">⏱️ ${esc(s.duration)}</span>
              ${done ? `<span class="pilot-pill" style="background:rgba(5,150,105,0.88);">✓ Teljesítve</span>` : ""}
            </div>
            <h1>${s.roman} foglalkozás: ${esc(s.title)}</h1>
          </div>
        </div>
        <div style="padding:22px 24px;">
          <p style="font-size:15px; color:var(--ink-secondary); margin-bottom:16px;"><strong>Eredeti cél:</strong> ${esc(s.goal)}</p>

          <div style="background:var(--amber-soft); border-left:4px solid var(--amber); padding:15px; border-radius:12px; margin-bottom:16px;">
            <strong style="display:block; color:#92400E; margin-bottom:4px;">📖 ${esc(s.originalHookTitle)}</strong>
            <p style="margin:0; font-size:14.5px; color:var(--ink);">${esc(s.originalHookText)}</p>
          </div>

          <div style="background:var(--teal-soft); border-left:4px solid var(--teal); padding:14px; border-radius:12px;">
            <strong style="display:block; color:#0F766E; margin-bottom:4px;">✨ 2026-os modernizált adaptáció</strong>
            <p style="margin:0; font-size:14px; color:var(--ink-secondary);">${esc(s.modern2026Note)}</p>
          </div>
        </div>
      </section>

      ${videoHtml}

      <section class="card" style="margin-bottom:20px;">
        <h2 style="font-size:19px; margin-bottom:10px;">🗝️ Eredeti kulcsszavak &amp; óramenet</h2>
        <div class="grid-2" style="margin-bottom:16px;">
          ${s.keywords.map((k) => `
            <div style="background:var(--bg); padding:12px 14px; border-radius:10px; border:1px solid var(--border);">
              <strong style="color:${s.color};">${esc(k.term)}:</strong>
              <span style="font-size:13.5px; color:var(--ink-secondary);">${esc(k.def)}</span>
            </div>
          `).join("")}
        </div>
        <table class="schedule-table">
          <thead><tr><th style="width:18%;">Időkeret</th><th style="width:28%;">Eredeti szakasz</th><th>Leírás és tanári lépések</th></tr></thead>
          <tbody>
            ${s.schedule.map(([t, st, desc]) => `<tr><td><strong>${esc(t)}</strong></td><td><strong>${esc(st)}</strong></td><td>${esc(desc)}</td></tr>`).join("")}
          </tbody>
        </table>
      </section>

      ${sessionRights.length > 0 ? `
        <section class="card" style="margin-bottom:20px;">
          <h2 style="font-size:19px; margin-bottom:6px;">🎬 Kapcsolódó hivatalos kisfilmek (${esc(s.range)})</h2>
          <p style="font-size:14px; color:var(--ink-secondary); margin-bottom:14px;">A régi DVD helyett kattints bármelyik jogra a beágyazott magyar kisfilm azonnali lejátszásához!</p>
          <div class="rights-grid">
            ${sessionRights.map((r) => renderRightMiniCard(r, s.color)).join("")}
          </div>
        </section>
      ` : ""}

      ${interactiveHtml}

      <section class="card" style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:14px; background:var(--primary-soft); border-color:#BFDBFE;">
        <div>
          <h3 style="font-size:18px; color:var(--primary);">${done ? `🎉 Az eredeti ${s.roman} foglalkozás teljesítve!` : `Elvégezted az eredeti ${s.roman} foglalkozást?`}</h3>
          <p style="font-size:14px; color:var(--ink-secondary); margin:4px 0 0;">Jelöld teljesítettnek, vagy lépj tovább a következő foglalkozásra!</p>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:10px;">
          <button class="btn ${done ? "btn-secondary" : "btn-emerald"}" onclick="EJApp.toggleOriginal11Complete(${s.id})">
            ${done ? "✓ Teljesítve (visszavonás)" : "✓ Foglalkozás teljesítése (+35 pont)"}
          </button>
          ${s.id < 11
            ? `<button class="btn btn-primary" onclick="EJApp.navigate('lessons', { track: 'original11', originalId: ${s.id + 1} })">Következő: ${EJ_DATA.originalElevenSessions[s.id].roman} alkalom →</button>`
            : `<button class="btn btn-primary" onclick="EJApp.startAssessment('post')">🏆 Záró mérés &amp; Oklevél →</button>`
          }
        </div>
      </section>
    `;
  }

  function renderLessonDetail(lessonId) {
    const l = EJ_DATA.lessons.find((x) => x.id === lessonId);
    if (!l) return renderLessonsIndex();
    const done = state.completedLessons.includes(l.id);
    const lessonRights = EJ_DATA.rights.filter((r) => l.rightsRange.includes(r.num));

    let featuredHtml = "";
    if (l.featuredVideo) {
      featuredHtml = `
        <div class="card" style="margin-bottom:20px;">
          <span class="chip" style="margin-bottom:8px;">🎬 Kiemelt tanórai film</span>
          <h3 style="margin-bottom:6px;">${esc(l.featuredVideo.title)}</h3>
          <p style="font-size:14px; color:var(--ink-secondary); margin-bottom:14px;">${esc(l.featuredVideo.caption)}</p>
          <div class="video-frame">
            ${l.featuredVideo.type === "youtube"
              ? `<iframe src="https://www.youtube-nocookie.com/embed/${l.featuredVideo.id}?rel=0" title="${esc(l.featuredVideo.title)}" allowfullscreen loading="lazy"></iframe>`
              : `<video controls playsinline preload="metadata" src="${l.featuredVideo.url}"></video>`
            }
          </div>
        </div>
      `;
    }

    return `
      <div style="margin-bottom:16px; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px;">
        <button class="btn btn-secondary btn-sm" onclick="EJApp.navigate('lessons')">← Vissza a 6 tanórához</button>
        <div style="display:flex; gap:8px;">
          ${l.id > 1 ? `<button class="btn btn-ghost btn-sm" onclick="EJApp.navigate('lessons', {lessonId:${l.id - 1}})">← ${l.id - 1}. óra</button>` : ""}
          ${l.id < 6 ? `<button class="btn btn-ghost btn-sm" onclick="EJApp.navigate('lessons', {lessonId:${l.id + 1}})">${l.id + 1}. óra →</button>` : ""}
        </div>
      </div>

      <section class="lesson-detail-hero">
        <div class="lesson-detail-banner">
          <img src="${l.image || "assets/hero_youth_rights.jpg"}" alt="${esc(l.title)}">
          <div class="lesson-detail-banner-overlay">
            <div style="display:flex; flex-wrap:wrap; gap:8px;">
              <span class="pilot-pill">${l.id}. tanóra · ${l.range}</span>
              <span class="pilot-pill">⏱️ ${l.duration}</span>
              ${done ? `<span class="pilot-pill" style="background:rgba(5,150,105,0.85);">✓ Teljesítve</span>` : ""}
            </div>
            <h1>${esc(l.title)}</h1>
          </div>
        </div>
        <div style="padding:22px 24px;">
          <p style="color:var(--ink-secondary); font-size:15.5px; margin-bottom:16px;">${esc(l.subtitle)}</p>

          <div style="background:var(--bg); padding:16px; border-radius:12px; border-left:4px solid ${l.color}; margin-bottom:16px;">
            <strong style="display:block; margin-bottom:4px; color:${l.color};">💡 Az óra kulcsüzenete</strong>
            <span>${esc(l.keyMessage)}</span>
          </div>

          <strong style="display:block; font-size:14px; margin-bottom:6px;">Tanulási célok:</strong>
          <ul style="margin:0; padding-left:20px; color:var(--ink-secondary); font-size:14.5px;">
            ${l.goals.map((g) => `<li style="margin-bottom:4px;">${esc(g)}</li>`).join("")}
          </ul>
        </div>
      </section>

      ${featuredHtml}

      ${l.id !== 6 ? `
      <section class="card" style="margin-bottom:20px;">
        <h2 style="font-size:20px; margin-bottom:6px;">🎬 Az óra emberi jogai és 1 perces kisfilmjei (${l.range})</h2>
        <p style="font-size:14px; color:var(--ink-secondary); margin-bottom:16px;">Kattints bármelyik jogra a hivatalos magyar videó lejátszásához és a 2026-os ifjúsági példákhoz!</p>
        <div class="rights-grid">
          ${lessonRights.map((r) => renderRightMiniCard(r, l.color)).join("")}
        </div>
      </section>
      ` : ""}

      <section class="card" style="margin-bottom:24px;">
        ${renderLessonActivity(l)}
      </section>

      <section class="card" style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:14px; background:var(--primary-soft); border-color:#BFDBFE;">
        <div>
          <h3 style="font-size:18px; color:var(--primary);">${done ? "🎉 Ezt a tanórát már teljesítetted!" : "Kész vagy ezzel a tanórával?"}</h3>
          <p style="font-size:14px; color:var(--ink-secondary); margin:4px 0 0;">Jelöld teljesítettnek, hogy frissüljön a haladásod és az XP pontszámod!</p>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:10px;">
          <button class="btn ${done ? "btn-secondary" : "btn-emerald"}" onclick="EJApp.toggleLessonComplete(${l.id})">
            ${done ? "✓ Teljesítve (visszavonás)" : "✓ Tanóra teljesítése (+50 pont)"}
          </button>
          ${l.id < 6
            ? `<button class="btn btn-primary" onclick="EJApp.navigate('lessons', {lessonId:${l.id + 1}})">Következő: ${l.id + 1}. óra →</button>`
            : `<button class="btn btn-primary" onclick="EJApp.startAssessment('post')">🏆 Záró mérés & Oklevél →</button>`
          }
        </div>
      </section>
    `;
  }

  function renderRightMiniCard(r, color) {
    const explored = state.exploredRights.includes(r.num);
    return `
      <div class="right-card card-interactive" onclick="EJApp.openRightModal(${r.num})">
        <div style="display:flex; align-items:center; gap:12px;">
          <div class="right-num" style="background:${color};">${r.num}</div>
          <div style="flex:1;">
            <div style="font-weight:800; font-size:15px; line-height:1.25;">${esc(r.title)}</div>
            <div style="font-size:12px; color:${explored ? "var(--emerald)" : "var(--ink-muted)"}; font-weight:700; margin-top:2px;">
              ${explored ? "✓ Megnézve" : "▶ 1 perces kisfilm + példa"}
            </div>
          </div>
        </div>
        <p style="font-size:13.5px; color:var(--ink-secondary); margin:0;">${esc(r.youthExample)}</p>
      </div>
    `;
  }

  /* ========================================================================
     INTERACTIVE ACTIVITIES FOR EACH OF THE 6 LESSONS
     ======================================================================== */
  function renderLessonActivity(l) {
    // LESSON 1: Timeline + 1-5 Instant Quiz
    if (l.activityType === "match-1-5") {
      return `
        <span class="chip" style="margin-bottom:10px;">⏳ Idővonal + Villámjáték (1–5. jog)</span>
        <h2 style="font-size:21px; margin-bottom:12px;">Honnan jönnek az emberi jogok?</h2>
        <div class="grid-4" style="margin-bottom:24px;">
          ${l.timeline.map((t) => `
            <div style="background:var(--bg); padding:14px; border-radius:12px; border:1px solid var(--border);">
              <div style="font-weight:800; color:var(--primary-bright); font-size:13px;">${esc(t.year)}</div>
              <div style="font-weight:800; font-size:15px; margin:4px 0;">${esc(t.title)}</div>
              <div style="font-size:13px; color:var(--ink-secondary);">${esc(t.text)}</div>
            </div>
          `).join("")}
        </div>

        <h3 style="font-size:18px; margin-bottom:12px;">⚡ Interaktív esetgyakorló – Melyik jog sérül?</h3>
        ${l.quiz.map((q, idx) => {
          const picked = l1Answers[idx];
          const answered = picked !== undefined;
          const isOk = picked === q.correct;
          return `
            <div style="padding:18px; border-radius:14px; border:1px solid var(--border); background:var(--bg); margin-bottom:14px;">
              <p style="font-weight:700; margin-bottom:12px;">${idx + 1}. helyzet: „${esc(q.scenario)}”</p>
              ${q.options.map((opt, oi) => {
                let cls = "quiz-option";
                if (answered) {
                  if (oi === q.correct) cls += " selected-correct";
                  else if (oi === picked) cls += " selected-wrong";
                }
                return `
                  <button class="${cls}" ${answered ? "disabled" : ""} onclick="EJApp.answerL1(${idx}, ${oi})">
                    <span class="quiz-option-letter">${String.fromCharCode(65 + oi)}</span>
                    <span>${esc(opt)}</span>
                  </button>
                `;
              }).join("")}
              ${answered ? `
                <div class="feedback-panel ${isOk ? "feedback-correct" : "feedback-wrong"}">
                  <strong>${isOk ? "✅ Szuper válasz!" : "💡 Nézzük meg közelebbről:"}</strong> ${esc(q.feedback)}
                </div>
              ` : ""}
            </div>
          `;
        }).join("")}
      `;
    }

    // LESSON 2: Mini-Trial (Tény vs. Feltételezés)
    if (l.activityType === "mini-trial") {
      const mt = l.miniTrial;
      const correctCount = mt.items.filter((it, i) => l2Answers[i] === it.type).length;
      const answeredCount = Object.keys(l2Answers).length;
      return `
        <span class="chip chip-teal" style="margin-bottom:10px;">⚖️ Interaktív Mini-tárgyalás (6–11. jog)</span>
        <h2 style="font-size:21px; margin-bottom:8px;">${esc(mt.title)}</h2>
        <div style="background:var(--teal-soft); border:1px solid #99F6E4; padding:16px; border-radius:12px; margin-bottom:18px; font-size:15px;">
          <strong>Az ügy:</strong> ${esc(mt.story)}
        </div>
        <p style="font-size:14px; color:var(--ink-secondary); margin-bottom:14px;">
          Döntsd el az alábbi 5 állításról: <strong>ellenőrizhető TÉNY</strong> vagy <strong>FELTÉTELEZÉS / GYANÚ</strong>?
          ${answeredCount > 0 ? `<strong style="color:var(--teal); margin-left:8px;">Találatok: ${correctCount} / ${answeredCount}</strong>` : ""}
        </p>

        ${mt.items.map((it, idx) => {
          const picked = l2Answers[idx];
          const answered = picked !== undefined;
          const ok = picked === it.type;
          return `
            <div style="padding:16px; border-radius:14px; border:1px solid var(--border); background:var(--bg); margin-bottom:12px;">
              <p style="font-weight:700; margin-bottom:10px;">${idx + 1}. „${esc(it.text)}”</p>
              <div style="display:flex; flex-wrap:wrap; gap:10px;">
                <button class="btn btn-sm ${picked === "fact" ? (ok ? "btn-emerald" : "btn-primary") : "btn-secondary"}" ${answered ? "disabled" : ""} onclick="EJApp.answerL2(${idx}, 'fact')">🔍 Ellenőrizhető TÉNY</button>
                <button class="btn btn-sm ${picked === "assumption" ? (ok ? "btn-emerald" : "btn-primary") : "btn-secondary"}" ${answered ? "disabled" : ""} onclick="EJApp.answerL2(${idx}, 'assumption')">💭 FELTÉTELEZÉS / GYANÚ</button>
              </div>
              ${answered ? `
                <div class="feedback-panel ${ok ? "feedback-correct" : "feedback-wrong"}">
                  <strong>${ok ? "✅ Pontos ítélet!" : "⚖️ Óvatosan a következtetéssel!"}</strong> ${esc(it.explain)}
                </div>
              ` : ""}
            </div>
          `;
        }).join("")}
      `;
    }

    // LESSON 3: Boundary Cases (Jog vs. Szülői felelősség)
    if (l.activityType === "boundary-cases") {
      return `
        <span class="chip chip-violet" style="margin-bottom:10px;">🧭 Határhelyzetek (12–18. jog)</span>
        <h2 style="font-size:21px; margin-bottom:8px;">Jogsértés vagy felelős szülői/közösségi határ?</h2>
        <div class="scenario-photo-banner">
          <img src="assets/photo_family_talk.jpg" alt="Családi beszélgetés és bizalom">
        </div>
        <p style="font-size:14px; color:var(--ink-secondary); margin-bottom:16px;">Elemezd a 4 mai magyar kamasz helyzetet – azonnal látod a visszajelzést!</p>
        ${l.boundaryCases.map((c, idx) => {
          const picked = l3Answers[idx];
          const answered = picked !== undefined;
          const chosenOpt = answered ? c.options[picked] : null;
          return `
            <div style="padding:18px; border-radius:14px; border:1px solid var(--border); background:var(--bg); margin-bottom:14px;">
              <h3 style="font-size:16px; margin-bottom:6px; color:var(--violet);">${esc(c.title)}</h3>
              <p style="font-size:14.5px; margin-bottom:12px;">${esc(c.story)}</p>
              ${c.options.map((opt, oi) => {
                let cls = "quiz-option";
                if (answered) {
                  if (opt.isBest) cls += " selected-correct";
                  else if (oi === picked) cls += " selected-wrong";
                }
                return `
                  <button class="${cls}" ${answered ? "disabled" : ""} onclick="EJApp.answerL3(${idx}, ${oi})">
                    <span class="quiz-option-letter">${oi + 1}</span>
                    <span>${esc(opt.label)}</span>
                  </button>
                `;
              }).join("")}
              ${answered ? `
                <div class="feedback-panel ${chosenOpt.isBest ? "feedback-correct" : "feedback-wrong"}">
                  <strong>${chosenOpt.isBest ? "✅ Kiegyensúlyozott megítélés!" : "🔎 Gondoljuk át:"}</strong> ${esc(chosenOpt.feedback)}
                </div>
              ` : ""}
            </div>
          `;
        }).join("")}
      `;
    }

    // LESSON 4: 100-Point Society Builder + Needs vs. Wants
    if (l.activityType === "society-100") {
      const b = state.societyBudget;
      const sum = Object.values(b).reduce((a, c) => a + c, 0);
      const minVal = Math.min(...Object.values(b));
      let budgetFeedback = "";
      if (sum !== 100) {
        budgetFeedback = `<div class="feedback-panel feedback-wrong"><strong>⚠️ Jelenlegi összeg: ${sum} / 100 pont.</strong> Állítsd be a csúszkákat úgy, hogy pontosan 100 pontot ossz szét (most ${sum > 100 ? `${sum - 100} ponttal több` : `${100 - sum} pont még szabad`})!</div>`;
      } else if (minVal < 10) {
        budgetFeedback = `<div class="feedback-panel feedback-info"><strong>⚖️ 100 pont megvan, de egy terület alulfinanszírozott (&lt;10 pont)!</strong> Ha pl. a pihenés vagy a szociális védőháló majdnem 0, hamar kiégéshez vagy szegénységhez vezet. Próbálj egyensúlyt találni!</div>`;
      } else {
        budgetFeedback = `<div class="feedback-panel feedback-correct"><strong>🌟 Kiegyensúlyozott, emberhez méltó 100 pontos társadalom!</strong> Minden 22–25. jog alappillére (munka, lakhatás, egészség, élelem, pihenés, szolidaritás) megkapta a szükséges támogatást.</div>`;
      }

      const fields = [
        ["munka", "💼 Tisztességes munka (23. jog)"],
        ["lakhatas", "🏠 Biztonságos lakhatás (25. jog)"],
        ["egeszseg", "🩺 Egészségügyi ellátás (25. jog)"],
        ["elelem", "🍎 Élelem és tiszta ivóvíz (25. jog)"],
        ["pihenes", "⚽ Pihenés, sport, szabadidő (24. jog)"],
        ["vedohalo", "🤝 Szociális védőháló (22. jog)"]
      ];

      return `
        <span class="chip chip-amber" style="margin-bottom:10px;">🏙️ Szimulátor: 100 pontos társadalomtervező (19–25. jog)</span>
        <h2 style="font-size:21px; margin-bottom:8px;">Tervezz egy emberhez méltó társadalmat 100 pontból!</h2>
        <p style="font-size:14px; color:var(--ink-secondary); margin-bottom:14px;">Oszd el a 100 pontot a 6 alapvető terület között, és nézd meg az azonnali társadalmi visszajelzést!</p>

        <div style="background:var(--bg); padding:18px; border-radius:14px; border:1px solid var(--border); margin-bottom:24px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
            <strong>Felhasznált keret:</strong>
            <span class="chip ${sum === 100 ? "chip-emerald" : "chip-coral"}" style="font-size:15px;">${sum} / 100 pont</span>
          </div>
          ${fields.map(([k, label]) => `
            <div class="slider-row">
              <label for="sl_${k}" style="font-weight:700; font-size:14px;">${label}</label>
              <input id="sl_${k}" type="range" min="0" max="50" step="5" value="${b[k]}" oninput="EJApp.updateBudget('${k}', Number(this.value))">
              <strong style="text-align:right;">${b[k]} p</strong>
            </div>
          `).join("")}
          ${budgetFeedback}
        </div>

        <h3 style="font-size:18px; margin-bottom:10px;">🔎 Szükséglet (emberi jog) vagy Kívánság?</h3>
        <div class="grid-2">
          ${l.needsVsWants.map((nw, idx) => {
            const picked = l4NeedsAnswers[idx];
            const ok = picked === nw.type;
            return `
              <div style="padding:14px; border-radius:12px; border:1px solid var(--border); background:var(--bg);">
                <div style="font-weight:700; margin-bottom:10px;">${esc(nw.item)}</div>
                <div style="display:flex; gap:8px;">
                  <button class="btn btn-sm ${picked === "need" ? (ok ? "btn-emerald" : "btn-primary") : "btn-secondary"}" ${picked ? "disabled" : ""} onclick="EJApp.answerL4Need(${idx}, 'need')">Alapszükséglet</button>
                  <button class="btn btn-sm ${picked === "want" ? (ok ? "btn-emerald" : "btn-primary") : "btn-secondary"}" ${picked ? "disabled" : ""} onclick="EJApp.answerL4Need(${idx}, 'want')">Kívánság</button>
                </div>
                ${picked ? `<div style="margin-top:8px; font-size:13px; font-weight:700; color:${ok ? "var(--emerald)" : "var(--coral)"};">${ok ? "✅ Helyes!" : "❌ Nem egészen."} (${esc(nw.right)})</div>` : ""}
              </div>
            `;
          }).join("")}
        </div>
      `;
    }

    // LESSON 5: Domino Chain + Build a New Country (pick 5)
    if (l.activityType === "domino-country") {
      const chain = l.dominoChains[l5DominoIdx];
      const picks = state.selectedCountryRights || [];
      return `
        <span class="chip chip-amber" style="margin-bottom:10px;">🁢 Emberi Jogi Dominó & Új Ország (26–30. jog)</span>
        <h2 style="font-size:21px; margin-bottom:8px;">1. Emberi jogi dominó – mi történik, ha egyetlen jog sérül?</h2>
        <div class="filter-bar">
          ${l.dominoChains.map((dc, i) => `
            <button class="filter-pill ${i === l5DominoIdx ? "active" : ""}" onclick="EJApp.selectDomino(${i})">Eset #${i + 1}: ${i === 0 ? "26. Oktatás" : i === 1 ? "19. Szólásszabadság" : "29. Felelősség"}</button>
          `).join("")}
        </div>
        <div style="background:var(--amber-soft); border:1px solid #FDE68A; padding:18px; border-radius:14px; margin-bottom:26px;">
          <div style="font-weight:800; font-size:16px; color:#92400E;">${esc(chain.trigger)}</div>
          <div class="domino-chain">
            ${chain.steps.map((st, idx) => `<div class="domino-step">➡️ ${idx + 1}. dominó: ${esc(st)}</div>`).join("")}
          </div>
          <div style="margin-top:12px; font-weight:700; color:#78350F;">💡 Tanulság: ${esc(chain.takeaway)}</div>
        </div>

        <h2 style="font-size:21px; margin-bottom:6px;">2. „Ha mi alapítanánk egy új országot…”</h2>
        <p style="font-size:14px; color:var(--ink-secondary); margin-bottom:10px;">
          Képzeld el, hogy első körben csak <strong>5 emberi jogot</strong> vihetsz magaddal! Válassz 5-öt (${picks.length}/5 kiválasztva):
        </p>
        <div class="country-grid">
          ${l.countryCandidates.map((c) => {
            const isPicked = picks.includes(c.num);
            return `<button class="country-pill ${isPicked ? "picked" : ""}" onclick="EJApp.toggleCountryRight(${c.num})">${isPicked ? "✓ " : "+ "}${esc(c.label)}</button>`;
          }).join("")}
        </div>
        ${picks.length === 5 ? `
          <div class="feedback-panel feedback-correct">
            <strong>🌍 Izgalmas alkotmány!</strong> Az 5 kiválasztott jogod erős alapot ad – de vedd észre, mennyi fontos dolog maradt ki a másik 5-ből (és a többi 25-ből)! Pontosan ezért mondta ki 1948-ban az ENSZ, hogy <strong>mind a 30 emberi jog összetartozik és elválaszthatatlan egymástól (30. jog)</strong>.
          </div>
        ` : ""}
      `;
    }

    // LESSON 6: 6 Real-Life Cases + 10-item "Jog vagy nem jog?" Quiz
    if (l.activityType === "final-cases") {
      const quickDone = Object.keys(l6QuickAnswers).length;
      const quickRight = l.rightOrNot.filter((it, i) => l6QuickAnswers[i] === it.isRight).length;
      return `
        <span class="chip chip-emerald" style="margin-bottom:10px;">🎭 6 valós magyar élethelyzet + Villámpróba</span>
        <h2 style="font-size:21px; margin-bottom:6px;">1. „Mi történik itt?” – 6 valódi iskolai és online helyzet</h2>
        <p style="font-size:14px; color:var(--ink-secondary); margin-bottom:16px;">A 6. tanóra záró elemzése: válaszd ki a legérettebb emberi jogi választ!</p>

        ${l.realCases.map((rc, idx) => {
          const picked = l6CaseAnswers[rc.id];
          const answered = picked !== undefined;
          const ok = picked === rc.correct;
          return `
            <div style="padding:18px; border-radius:14px; border:1px solid var(--border); background:var(--bg); margin-bottom:14px;">
              <span class="chip chip-coral" style="margin-bottom:8px;">${idx + 1}. eset · ${esc(rc.tag)}</span>
              <p style="font-size:15px; margin-bottom:8px;">${esc(rc.story)}</p>
              <p style="font-weight:700; font-size:14px; margin-bottom:10px;">${esc(rc.question)}</p>
              ${rc.options.map((opt, oi) => {
                let cls = "quiz-option";
                if (answered) {
                  if (oi === rc.correct) cls += " selected-correct";
                  else if (oi === picked) cls += " selected-wrong";
                }
                return `
                  <button class="${cls}" ${answered ? "disabled" : ""} onclick="EJApp.answerL6Case('${rc.id}', ${oi})">
                    <span class="quiz-option-letter">${String.fromCharCode(65 + oi)}</span>
                    <span>${esc(opt)}</span>
                  </button>
                `;
              }).join("")}
              ${answered ? `
                <div class="feedback-panel ${ok ? "feedback-correct" : "feedback-wrong"}">
                  <strong>${ok ? "✅ Kiváló döntés!" : "🧭 Nézzük a megoldást:"}</strong> ${esc(rc.explain)}
                </div>
              ` : ""}
            </div>
          `;
        }).join("")}

        <hr style="border:0; border-top:1px solid var(--border); margin:28px 0;">

        <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:10px; margin-bottom:14px;">
          <div>
            <h2 style="font-size:21px;">2. „Jog vagy nem jog?” – 10 állításos villámpróba</h2>
            <p style="font-size:14px; color:var(--ink-secondary); margin:4px 0 0;">Döntsd el minden állításról, hogy IGAZ (valódi emberi jogi elv) vagy HAMIS (tévhit)!</p>
          </div>
          <span class="chip chip-emerald" style="font-size:14px;">Eredmény: ${quickRight} / ${quickDone} (összesen 10)</span>
        </div>

        ${l.rightOrNot.map((item, idx) => {
          const picked = l6QuickAnswers[idx];
          const answered = picked !== undefined;
          const ok = picked === item.isRight;
          return `
            <div style="padding:14px 16px; border-radius:12px; border:1px solid var(--border); background:var(--bg); margin-bottom:10px;">
              <div style="font-weight:700; margin-bottom:10px;">${idx + 1}. ${esc(item.statement)}</div>
              <div style="display:flex; gap:10px;">
                <button class="btn btn-sm ${picked === true ? (ok ? "btn-emerald" : "btn-primary") : "btn-secondary"}" ${answered ? "disabled" : ""} onclick="EJApp.answerL6Quick(${idx}, true)">👍 IGAZ / JOG</button>
                <button class="btn btn-sm ${picked === false ? (ok ? "btn-emerald" : "btn-primary") : "btn-secondary"}" ${answered ? "disabled" : ""} onclick="EJApp.answerL6Quick(${idx}, false)">👎 HAMIS / NEM JOG</button>
              </div>
              ${answered ? `
                <div style="margin-top:8px; font-size:13.5px; font-weight:600; color:${ok ? "#065F46" : "#9F1239"};">
                  ${ok ? "✅ Helyes!" : "❌ Tévhit!"} ${esc(item.explain)}
                </div>
              ` : ""}
            </div>
          `;
        }).join("")}
      `;
    }

    return "";
  }

  /* ========================================================================
     VIEW 3: 30 RIGHTS ATLAS & OFFICIAL MP4 VIDEOS + HUMANITARIANS
     ======================================================================== */
  function renderRightsAtlas() {
    const q = rightsSearch.toLowerCase().trim();
    const filtered = EJ_DATA.rights.filter((r) => {
      if (rightsFilterGroup > 0 && r.group !== rightsFilterGroup) return false;
      if (q && !(
        r.title.toLowerCase().includes(q) ||
        r.summary.toLowerCase().includes(q) ||
        r.youthExample.toLowerCase().includes(q) ||
        String(r.num) === q
      )) return false;
      return true;
    });

    return `
      <div class="section-header">
        <div>
          <span class="chip" style="margin-bottom:8px;">ENSZ 1948 · 30 Cikkely · 30 Hivatalos Magyar Kisfilm</span>
          <h1 class="section-title">A 30 Emberi Jog Interaktív Atlasza</h1>
          <p class="section-sub">Kattints bármelyik kártyára az 1 perces hivatalos videó lejátszásához, mai magyar ifjúsági példákhoz és határhelyzetekhez! Megismert jogok: <strong>${state.exploredRights.length} / 30</strong>.</p>
        </div>
      </div>

      <div class="card" style="margin-bottom:20px; padding:16px;">
        <input class="text-input" style="margin-bottom:12px;" type="search" placeholder="🔎 Keresés szám vagy kulcsszó alapján (pl. magánélet, 19, telefon, diákmunka, bántalmazás)..." value="${esc(rightsSearch)}" oninput="EJApp.setRightsSearch(this.value)">
        <div class="filter-bar" style="margin-bottom:0;">
          <button class="filter-pill ${rightsFilterGroup === 0 ? "active" : ""}" onclick="EJApp.setRightsFilter(0)">Mind a 30 jog</button>
          ${EJ_DATA.groups.slice(0, 5).map((g) => `
            <button class="filter-pill ${rightsFilterGroup === g.id ? "active" : ""}" onclick="EJApp.setRightsFilter(${g.id})">${g.icon} ${g.range}</button>
          `).join("")}
        </div>
      </div>

      <section class="rights-grid" style="margin-bottom:36px;">
        ${filtered.map((r) => {
          const g = EJ_DATA.groups.find((x) => x.id === r.group);
          const explored = state.exploredRights.includes(r.num);
          return `
            <article class="right-card card-interactive" onclick="EJApp.openRightModal(${r.num})">
              <div style="display:flex; align-items:center; gap:12px;">
                <div class="right-num" style="background:${g.color};">${r.num}</div>
                <div style="flex:1;">
                  <div style="font-weight:800; font-size:15.5px; line-height:1.25;">${esc(r.title)}</div>
                  <div style="font-size:12px; font-weight:700; color:${explored ? "var(--emerald)" : g.color}; margin-top:2px;">
                    ${explored ? "✓ Megismerve" : "▶ Kisfilm lejátszása"}
                  </div>
                </div>
              </div>
              <p style="font-size:13.5px; color:var(--ink-secondary); margin:0; flex:1;">${esc(r.officialShort)}</p>
              <div style="font-size:12.5px; background:var(--bg); padding:8px 10px; border-radius:8px; color:var(--ink-secondary);">
                <strong>2026 példa:</strong> ${esc(r.youthExample.slice(0, 95))}${r.youthExample.length > 95 ? "…" : ""}
              </div>
            </article>
          `;
        }).join("")}
      </section>

      <div class="section-header">
        <div>
          <h2 class="section-title">🌟 Emberi jogi példaképek (YHRI kánon)</h2>
          <p class="section-sub">Emberek, akik erőszakmentesen, kitartással megváltoztatták a világot</p>
        </div>
      </div>

      <section class="grid-3">
        ${EJ_DATA.humanitarians.map((h) => `
          <article class="card">
            <span class="chip chip-amber" style="margin-bottom:8px;">${esc(h.rights)}</span>
            <h3 style="font-size:18px;">${esc(h.name)}</h3>
            <div style="font-size:12.5px; font-weight:700; color:var(--ink-muted); margin:2px 0 10px;">${esc(h.years)} · ${esc(h.badge)}</div>
            <p style="font-size:14px; color:var(--ink-secondary); margin:0;">${esc(h.summary)}</p>
          </article>
        `).join("")}
      </section>
    `;
  }

  function openRightModal(num) {
    const r = EJ_DATA.rights.find((x) => x.num === num);
    if (!r) return;
    const g = EJ_DATA.groups.find((x) => x.id === r.group);
    if (!state.exploredRights.includes(num)) {
      state.exploredRights.push(num);
      addXp(10);
    }

    const sheet = document.getElementById("modalSheet");
    sheet.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px; margin-bottom:14px;">
        <div style="display:flex; align-items:center; gap:12px;">
          <div class="right-num" style="background:${g.color}; width:44px; height:44px; font-size:18px;">${r.num}</div>
          <div>
            <span class="chip" style="background:${g.color}18; color:${g.color}; margin-bottom:4px;">${g.range} · ${esc(g.title)}</span>
            <h2 style="font-size:21px;">${esc(r.title)}</h2>
          </div>
        </div>
        <button class="btn btn-ghost btn-sm" onclick="EJApp.closeModal()" aria-label="Bezárás">✕ Bezárás</button>
      </div>

      <div class="video-frame" style="margin-bottom:16px;">
        <video controls playsinline preload="metadata" src="${r.videoUrl}"></video>
      </div>

      <p style="font-size:15px; font-weight:700; color:var(--primary); margin-bottom:8px;">„${esc(r.officialShort)}”</p>
      <p style="font-size:14.5px; color:var(--ink-secondary); margin-bottom:16px;">${esc(r.summary)}</p>

      <div class="grid-2" style="margin-bottom:14px;">
        <div style="background:var(--primary-soft); padding:14px; border-radius:12px;">
          <strong style="display:block; font-size:13px; color:var(--primary); margin-bottom:4px;">🎒 2026-os magyar diák példa</strong>
          <span style="font-size:14px;">${esc(r.youthExample)}</span>
        </div>
        <div style="background:var(--teal-soft); padding:14px; border-radius:12px;">
          <strong style="display:block; font-size:13px; color:#0F766E; margin-bottom:4px;">🏢 Felnőttkori párhuzam</strong>
          <span style="font-size:14px;">${esc(r.adultExample)}</span>
        </div>
      </div>

      <div style="background:var(--amber-soft); border-left:4px solid var(--amber); padding:14px; border-radius:10px; margin-bottom:18px; font-size:14px;">
        <strong style="color:#92400E;">⚖️ Jog + Határ + Felelősség:</strong> ${esc(r.boundary)}
      </div>

      <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:10px; padding-top:12px; border-top:1px solid var(--border);">
        ${brandLink(EJ_DATA.meta.videosPage, "Hivatalos forrás: emberijogokert.hu", "yhri")}
        <div style="display:flex; gap:8px;">
          ${num > 1 ? `<button class="btn btn-secondary btn-sm" onclick="EJApp.openRightModal(${num - 1})">← ${num - 1}. jog</button>` : ""}
          ${num < 30 ? `<button class="btn btn-primary btn-sm" onclick="EJApp.openRightModal(${num + 1})">${num + 1}. jog →</button>` : ""}
        </div>
      </div>
    `;
    document.getElementById("modalBackdrop").classList.remove("hidden");
    if (currentView === "rights" || currentView === "lessons") render();
  }

  function openPhotoStory(psId) {
    const ps = (EJ_DATA.photoStories || []).find((x) => x.id === psId);
    if (!ps) return;
    const picked = photoStoryAnswers[psId];
    const answered = picked !== undefined;
    const isOk = picked === ps.correct;

    const sheet = document.getElementById("modalSheet");
    sheet.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:12px;">
        <span class="chip chip-amber">📸 Interaktív fotóhelyzet · ${esc(ps.tag)}</span>
        <button class="btn btn-ghost btn-sm" onclick="EJApp.closeModal()">✕ Bezárás</button>
      </div>
      <div style="border-radius:14px; overflow:hidden; margin-bottom:14px; border:1px solid var(--border);">
        <img src="${ps.image}" alt="${esc(ps.title)}" style="width:100%; aspect-ratio:16/9; object-fit:cover;">
      </div>
      <h2 style="font-family:var(--font-serif); font-size:22px; margin-bottom:6px;">${esc(ps.title)}</h2>
      <p style="font-size:14.5px; color:var(--ink-secondary); margin-bottom:14px;">${esc(ps.caption)}</p>
      <p style="font-weight:700; font-size:15px; margin-bottom:12px;">${esc(ps.question)}</p>

      <div>
        ${ps.options.map((opt, oi) => {
          let cls = "quiz-option";
          if (answered) {
            if (oi === ps.correct) cls += " selected-correct";
            else if (oi === picked) cls += " selected-wrong";
          }
          return `
            <button class="${cls}" ${answered ? "disabled" : ""} onclick="EJApp.answerPhotoStory('${ps.id}', ${oi})">
              <span class="quiz-option-letter">${String.fromCharCode(65 + oi)}</span>
              <span>${esc(opt)}</span>
            </button>
          `;
        }).join("")}
      </div>

      ${answered ? `
        <div class="feedback-panel ${isOk ? "feedback-correct" : "feedback-wrong"}">
          <strong>${isOk ? "✅ Kiváló felismerés! (+15 pont)" : "💡 Nézzük együtt:"}</strong> ${esc(ps.explain)}
        </div>
      ` : ""}
    `;
    document.getElementById("modalBackdrop").classList.remove("hidden");
  }

  function closeModal() {
    const backdrop = document.getElementById("modalBackdrop");
    backdrop.classList.add("hidden");
    document.getElementById("modalSheet").innerHTML = "";
  }

  /* ========================================================================
     VIEW 4: PRE/POST ASSESSMENT, INSTANT FEEDBACK ANALYTICS & CERTIFICATE
     ======================================================================== */
  function renderAssessmentHub() {
    if (activeAssessmentMode) return renderAssessmentRunner();

    const pre = state.preTest;
    const post = state.postTest;
    const delta = pre && post ? post.pct - pre.pct : null;
    const canCert = Boolean(post || state.completedLessons.length >= 4);

    return `
      <div class="section-header">
        <div>
          <span class="chip chip-emerald" style="margin-bottom:8px;">YHRI Standard Előtte–Utána Mérés · Azonnali Visszajelzés</span>
          <h1 class="section-title">Tanulási Eredmények & Oklevél</h1>
          <p class="section-sub">A Fiatalok az Emberi Jogokért nemzetközi értékelési standardja alapján azonnal mérhető a fejlődés a program előtt és után.</p>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:8px;" class="no-print">
          <button class="btn btn-secondary btn-sm" onclick="EJApp.exportCSV()">📥 Eredmények CSV</button>
          <button class="btn btn-secondary btn-sm" onclick="EJApp.exportJSON()">📥 JSON riport</button>
          <button class="btn btn-secondary btn-sm" onclick="window.print()">🖨️ Riport nyomtatása</button>
        </div>
      </div>

      <section class="grid-2" style="margin-bottom:22px;">
        <div class="card">
          <span class="chip" style="margin-bottom:8px;">1. Lépés · Program előtt</span>
          <h3 style="font-size:20px; margin-bottom:6px;">Előzetes felmérés (Pre-Test)</h3>
          <p style="font-size:14px; color:var(--ink-secondary); margin-bottom:14px;">10 gyors kérdés az órák megkezdése előtt – megmutatja, honnan indulsz.</p>
          ${pre
            ? `<div style="font-size:28px; font-weight:800; color:var(--primary); margin-bottom:8px;">${pre.pct}% <span style="font-size:15px; font-weight:600; color:var(--ink-muted);">(${pre.score}/${pre.total} helyes)</span></div>
               <button class="btn btn-secondary btn-sm" onclick="EJApp.startAssessment('pre')">Újrakitöltés</button>`
            : `<button class="btn btn-primary" onclick="EJApp.startAssessment('pre')">🎯 Előzetes mérés indítása →</button>`
          }
        </div>

        <div class="card">
          <span class="chip chip-emerald" style="margin-bottom:8px;">2. Lépés · A 6 óra után</span>
          <h3 style="font-size:20px; margin-bottom:6px;">Záró felmérés (Post-Test)</h3>
          <p style="font-size:14px; color:var(--ink-secondary); margin-bottom:14px;">Ugyanaz a 10 terület a 6 óra végén – azonnal látható a tudásnövekedés és megnyílik az Oklevél!</p>
          ${post
            ? `<div style="font-size:28px; font-weight:800; color:var(--emerald); margin-bottom:8px;">${post.pct}% <span style="font-size:15px; font-weight:600; color:var(--ink-muted);">(${post.score}/${post.total} helyes)</span>
               ${delta !== null ? `<span class="chip ${delta >= 0 ? "chip-emerald" : "chip-amber"}" style="margin-left:8px;">${delta >= 0 ? "+" : ""}${delta}% fejlődés</span>` : ""}</div>
               <button class="btn btn-secondary btn-sm" onclick="EJApp.startAssessment('post')">Újrakitöltés</button>`
            : `<button class="btn btn-emerald" onclick="EJApp.startAssessment('post')">🏆 Záró mérés indítása →</button>`
          }
        </div>
      </section>

      <section class="card" style="margin-bottom:22px;">
        <h3 style="font-size:19px; margin-bottom:6px;">📈 Témakörönkénti fejlődési visszajelzés (6 pillér)</h3>
        <p style="font-size:13.5px; color:var(--ink-secondary); margin-bottom:18px;">Szürke sáv = Előtte mérés · Zöld sáv = Utána mérés</p>
        ${EJ_DATA.groups.map((g) => {
          const preVal = pre?.pillarScores?.[g.id] ?? 0;
          const postVal = post?.pillarScores?.[g.id] ?? 0;
          return `
            <div class="delta-bar-row">
              <div class="delta-label">
                <span>${g.icon} ${g.range} – ${esc(g.title)}</span>
                <span>${pre ? `${preVal}%` : "–"} → <strong style="color:var(--emerald);">${post ? `${postVal}%` : "–"}</strong></span>
              </div>
              <div class="dual-bar">
                <div class="bar-line"><div class="bar-pre" style="width:${preVal}%"></div></div>
                <div class="bar-line"><div class="bar-post" style="width:${postVal}%"></div></div>
              </div>
            </div>
          `;
        }).join("")}
      </section>

      <section class="card" style="margin-bottom:22px;">
        <h3 style="font-size:19px; margin-bottom:6px;">💬 Sikerbeszámoló & Saját vállalás (YHRI visszajelzés)</h3>
        <p style="font-size:14px; color:var(--ink-secondary); margin-bottom:14px;">Írd meg, mit viszel magaddal a 6 tanórából – ez bekerül az exportálható pedagógusi visszajelzésbe is!</p>
        <div class="grid-2">
          <div class="field-group">
            <label class="field-label" for="ssTakeaway">Mi volt a legfontosabb felismerésed az emberi jogokról?</label>
            <textarea id="ssTakeaway" class="textarea-input" rows="3" placeholder="Pl. Hogy a szólásszabadság nem jogosít fel mások megalázására...">${esc(state.successStory.takeaway)}</textarea>
          </div>
          <div class="field-group">
            <label class="field-label" for="ssAction">Mit teszel másképp a mindennapokban (iskolában, online, otthon)?</label>
            <textarea id="ssAction" class="textarea-input" rows="3" placeholder="Pl. Nem küldök tovább bántó mémeket, és kiállok másokért...">${esc(state.successStory.action)}</textarea>
          </div>
        </div>
        <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px;">
          <div style="display:flex; align-items:center; gap:10px;">
            <label class="field-label" style="margin:0;" for="ssRating">Mennyire volt hasznos és érthető a tananyag?</label>
            <select id="ssRating" class="select-input" style="width:auto; padding:8px 12px;">
              <option value="5" ${state.successStory.feedbackRating === "5" ? "selected" : ""}>⭐⭐⭐⭐⭐ 5 – Szuper, nagyon hasznos!</option>
              <option value="4" ${state.successStory.feedbackRating === "4" ? "selected" : ""}>⭐⭐⭐⭐ 4 – Jó volt</option>
              <option value="3" ${state.successStory.feedbackRating === "3" ? "selected" : ""}>⭐⭐⭐ 3 – Közepes</option>
              <option value="2" ${state.successStory.feedbackRating === "2" ? "selected" : ""}>⭐⭐ 2 – Lehetne érthetőbb</option>
            </select>
          </div>
          <button class="btn btn-primary btn-sm" onclick="EJApp.saveSuccessStory()">💾 Visszajelzés mentése (+20 pont)</button>
        </div>
      </section>

      <section class="card">
        <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:10px; margin-bottom:16px;">
          <div>
            <h3 style="font-size:19px;">🏅 Személyre szabott Oklevél</h3>
            <p style="font-size:14px; color:var(--ink-secondary); margin:2px 0 0;">${canCert ? "Gratulálunk! Az okleveled készen áll a nyomtatásra vagy PDF mentésre." : "Teljesítsd a Záró mérést vagy legalább 4 tanórát az Oklevél aktiválásához!"}</p>
          </div>
          ${canCert ? `<button class="btn btn-emerald btn-sm no-print" onclick="window.print()">🖨️ Oklevél nyomtatása / PDF</button>` : ""}
        </div>

        <div class="certificate-box" style="${canCert ? "" : "opacity:0.55; filter:grayscale(0.35);"}">
          <div style="font-size:13px; font-weight:800; letter-spacing:0.12em; color:var(--teal); text-transform:uppercase;">Egy Toleránsabb Világért Alapítvány · Fiatalok az Emberi Jogokért Magyarország</div>
          <h2 style="margin-top:8px;">Elismerő Oklevél</h2>
          <p style="margin:12px 0 0; color:var(--ink-secondary);">Igazoljuk, hogy</p>
          <div class="cert-name">${esc(state.studentName || "Diák Neve (írd be a Főoldalon)")}</div>
          <p style="max-width:560px; margin:0 auto 14px; font-size:15px;">
            sikeresen elvégezte a <strong>„30 Emberi Jog – 6 Tanóra (2026)”</strong> interaktív emberi jogi oktatási programot${state.studentClass ? ` (${esc(state.studentClass)})` : ""}, és elsajátította az ENSZ Emberi Jogok Egyetemes Nyilatkozatának 30 cikkelyét.
          </p>
          <div style="font-size:13px; color:var(--ink-muted); margin-top:18px;">
            Záró mérés: <strong>${post ? `${post.pct}%` : "Folyamatban"}</strong> · Dátum: <strong>${new Date().toLocaleDateString("hu-HU")}</strong> · www.emberijogokert.hu
          </div>
        </div>
      </section>
    `;
  }

  function renderAssessmentRunner() {
    const questions = EJ_DATA.assessment;
    const q = questions[assessmentStep];
    const pct = Math.round(((assessmentStep) / questions.length) * 100);
    const chosen = assessmentAnswers[assessmentStep];
    const answered = chosen !== undefined;
    const isOk = chosen === q.correct;

    return `
      <div class="quiz-shell">
        <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:14px;">
          <button class="btn btn-ghost btn-sm" onclick="EJApp.cancelAssessment()">✕ Kilépés</button>
          <span class="chip ${activeAssessmentMode === "pre" ? "" : "chip-emerald"}">
            ${activeAssessmentMode === "pre" ? "Előzetes mérés (Pre-Test)" : "Záró mérés (Post-Test)"} · ${assessmentStep + 1} / ${questions.length}
          </span>
        </div>

        <div class="progress-bar-track" style="margin-bottom:20px;">
          <div class="progress-bar-fill" style="width:${pct}%"></div>
        </div>

        <div class="card">
          <h2 style="font-size:21px; margin-bottom:20px; line-height:1.35;">${esc(q.question)}</h2>
          <div>
            ${q.options.map((opt, idx) => {
              let cls = "quiz-option";
              if (answered) {
                if (idx === q.correct) cls += " selected-correct";
                else if (idx === chosen) cls += " selected-wrong";
              }
              return `
                <button class="${cls}" ${answered ? "disabled" : ""} onclick="EJApp.pickAssessmentOption(${idx})">
                  <span class="quiz-option-letter">${String.fromCharCode(65 + idx)}</span>
                  <span>${esc(opt)}</span>
                </button>
              `;
            }).join("")}
          </div>

          ${answered ? `
            <div class="feedback-panel ${isOk ? "feedback-correct" : "feedback-wrong"}">
              <strong style="display:block; font-size:16px; margin-bottom:4px;">${isOk ? "✅ Helyes válasz!" : "❌ Most nem talált – nézd meg, miért:"}</strong>
              <p style="margin:0 0 14px; font-size:14.5px;">${esc(q.explain)}</p>
              <button class="btn ${isOk ? "btn-emerald" : "btn-primary"} btn-block" onclick="EJApp.nextAssessmentStep()">
                ${assessmentStep + 1 < questions.length ? "Következő kérdés →" : "Eredmények megtekintése 🎉"}
              </button>
            </div>
          ` : ""}
        </div>
      </div>
    `;
  }

  /* ========================================================================
     VIEW 5: TEACHER HUB, OFFLINE PRINTABLES & HUNGARIAN CHILD SAFETY MAP
     ======================================================================== */
  function renderTeacherHub() {
    return `
      <div class="section-header">
        <div>
          <span class="chip chip-violet" style="margin-bottom:8px;">Pedagógusoknak & Megrendelőnek · 2026</span>
          <h1 class="section-title">Nyomtatható Offline Csomag & Pedagógus Központ</h1>
          <p class="section-sub">A teljes kinyomtatható A4 tananyagcsomag (HTML + nyomdakész PDF), gyermekvédelmi háttérvideó és magyar segítő térkép.</p>
        </div>
      </div>

      <section class="grid-2" style="margin-bottom:28px;">
        <article class="card" style="display:flex; flex-direction:column; gap:12px;">
          <img src="assets/student_workbook_cover.jpg" alt="Diák Munkafüzet borító" style="border-radius:12px; aspect-ratio:16/10; object-fit:cover; object-position:center 60%;">
          <span class="chip">1. Kiadvány · A4 Nyomtatható (22 oldal)</span>
          <h3 style="font-size:19px;">Diák Munkafüzet 2026</h3>
          <p style="font-size:14px; color:var(--ink-secondary); flex:1;">Mai magyar fiatalkonform tananyag, 30 emberi jog, 1948 idővonal, UNITED dalszöveg + papírrepülő + fogadalom, feladatlapok és oklevél.</p>
          <div style="display:flex; flex-wrap:wrap; gap:8px;">
            <a class="btn btn-primary btn-sm" href="print/Fiatalok_Emberi_Jogok_Diak_Munkafuzet_2026.pdf" target="_blank">📄 PDF megnyitása</a>
            <a class="btn btn-secondary btn-sm" href="print/diak-munkafuzet.html" target="_blank">🌐 HTML nyomtatás</a>
          </div>
        </article>

        <article class="card" style="display:flex; flex-direction:column; gap:12px;">
          <img src="assets/teacher_guide_cover.jpg" alt="Pedagógus Kézikönyv borító" style="border-radius:12px; aspect-ratio:16/10; object-fit:cover; object-position:center 55%;">
          <span class="chip chip-violet">2. Kiadvány · 6 Tanórás Végleges (13 oldal)</span>
          <h3 style="font-size:19px;">Pedagógus Kézikönyv 2026 (6 órás modul)</h3>
          <p style="font-size:14px; color:var(--ink-secondary); flex:1;">A 6 × 45 perces magyar gyakorlati óratervek percre bontva, NAT 2020/2026 mátrix, megoldókulcs, gyermekvédelmi protokoll és szójegyzék.</p>
          <div style="display:flex; flex-wrap:wrap; gap:8px;">
            <a class="btn btn-primary btn-sm" href="print/Fiatalok_Emberi_Jogok_Pedagogus_Kezikonyv_2026.pdf" target="_blank">📄 PDF megnyitása</a>
            <a class="btn btn-secondary btn-sm" href="print/pedagogus-kezikonyv.html" target="_blank">🌐 HTML nyomtatás</a>
          </div>
        </article>

        <article class="card" style="display:flex; flex-direction:column; gap:12px; border:1.5px solid #F59E0B; background:linear-gradient(180deg, #FFFDF7 0%, #FFFFFF 100%);">
          <div style="border-radius:12px; aspect-ratio:16/10; background:linear-gradient(135deg, #92400E 0%, #1E3A8A 100%); color:#FFF; padding:18px; display:flex; flex-direction:column; justify-content:space-between;">
            <span class="pilot-pill">🏛️ EREDETI YHRI STANDARD · I–XI. ALKALOM</span>
            <div>
              <div style="font-family:var(--font-display); font-size:21px; font-weight:800;">Eredeti 11 Alkalmas Tanári Kézikönyv</div>
              <div style="font-size:12.5px; opacity:0.9; margin-top:4px;">Dr. Mary Shuttleworth &amp; Michele Kirkland · 2026-os modernizált kiadás</div>
            </div>
          </div>
          <span class="original-tag" style="align-self:flex-start;">3. Kiadvány · Eredeti 11 alkalom (Modernizált)</span>
          <h3 style="font-size:19px;">Eredeti YHRI 11 Alkalmas Kézikönyv (Modernizált)</h3>
          <p style="font-size:14px; color:var(--ink-secondary); flex:1;">Az eredeti I–XI. foglalkozás teljes, modernizált kiadása (Claire, Jelvények, John Howard Griffin, Kengurubíróság, Tudor, Konfucius, Lolona, Kreatív műhely, Bemutató, Sikerbeszámoló) online videólinkekkel.</p>
          <div style="display:flex; flex-wrap:wrap; gap:8px;">
            <button class="btn btn-primary btn-sm" onclick="EJApp.navigate('lessons', { track: 'original11' })">💻 Online interaktív nézet</button>
            <a class="btn btn-secondary btn-sm" href="print/Eredeti_YHRI_11_Alkalmas_Tanari_Kezikonyv_Modernizalt_2026.pdf" target="_blank">📄 PDF megnyitása</a>
            <a class="btn btn-secondary btn-sm" href="print/eredeti-11-alkalmas-kezikonyv.html" target="_blank">🌐 HTML</a>
          </div>
        </article>

        <article class="card" style="display:flex; flex-direction:column; gap:12px;">
          <div style="border-radius:12px; aspect-ratio:16/10; background:linear-gradient(135deg, #1E40AF 0%, #0D9488 55%, #D97706 100%); color:#FFF; padding:18px; display:flex; flex-direction:column; justify-content:space-between;">
            <span class="pilot-pill">✂️ 6 × 5 színes kártya · 5 A4 oldal</span>
            <div>
              <div style="font-family:var(--font-display); font-size:22px; font-weight:800;">30 Kivágható Emberi Jog Kártya</div>
              <div style="font-size:12.5px; opacity:0.9; margin-top:4px;">Színkódolt csoportok, vágójelek, 2026-os példák és 6. órai kérdések</div>
            </div>
          </div>
          <span class="chip chip-emerald">4. Kiadvány · Kártyacsomag (5 oldal)</span>
          <h3 style="font-size:19px;">30 Kivágható Kártya (A4)</h3>
          <p style="font-size:14px; color:var(--ink-secondary); flex:1;">Azonnal nyomtatható, laminálható tantermi kártyák mind a 30 emberi joghoz, csoportbontó színkóddal és kérdésekkel.</p>
          <div style="display:flex; flex-wrap:wrap; gap:8px;">
            <a class="btn btn-primary btn-sm" href="print/30_Emberi_Jog_Kivaghato_Kartyak_A4.pdf" target="_blank">📄 PDF megnyitása</a>
            <a class="btn btn-secondary btn-sm" href="print/30-emberi-jog-kartyak.html" target="_blank">🌐 HTML nyomtatás</a>
          </div>
        </article>
      </section>

      <section class="grid-2" style="margin-bottom:24px;">
        <div class="card">
          <span class="chip chip-coral" style="margin-bottom:10px;">🛡️ Gyermekvédelmi szakmai videó</span>
          <h3 style="font-size:19px; margin-bottom:6px;">Gyermekvédelem a jelzésen túl</h3>
          <p style="font-size:14px; color:var(--ink-secondary); margin-bottom:14px;">Résztvevői vélemények a III. Gyermekvédelmi Konferenciáról – miért a megelőzés és a jogtudatosság a legerősebb védőháló.</p>
          <div class="video-frame">
            <iframe src="https://www.youtube-nocookie.com/embed/${EJ_DATA.meta.childProtectionVideoId}?rel=0" title="Gyermekvédelem a jelzésen túl" allowfullscreen loading="lazy"></iframe>
          </div>
          <div style="margin-top:12px; display:flex; flex-wrap:wrap; gap:8px;">
            ${brandLink(`https://www.youtube.com/watch?v=${EJ_DATA.meta.childProtectionVideoId}`, "Megnyitás YouTube-on", "youtube")}
            ${brandLink("https://www.facebook.com/fiatalokazemberijogokert/", "Fiatalok az Emberi Jogokért Facebook", "facebook")}
          </div>
        </div>

        <div class="card">
          <span class="chip chip-teal" style="margin-bottom:10px;">📞 Magyar Segítő Térkép (2026)</span>
          <h3 style="font-size:19px; margin-bottom:12px;">Hová fordulhat a diák és a pedagógus?</h3>
          <div style="display:grid; gap:12px;">
            ${EJ_DATA.hungarianHelpMap.map((h) => `
              <a class="partner-card-row" href="${h.url || "https://www.emberijogokert.hu/"}" target="_blank" rel="noopener" style="text-decoration:none; color:inherit;">
                <div class="partner-logo-box">
                  ${h.logo
                    ? `<img src="${h.logo}" alt="${esc(h.name)} logó">`
                    : BRAND_SVGS.school
                  }
                </div>
                <div style="flex:1;">
                  <div style="font-weight:800; font-size:14.5px; color:var(--ink);">${esc(h.name)} <span style="font-size:12px; color:var(--primary-bright);">↗</span></div>
                  <div style="font-size:13px; font-weight:700; color:var(--primary-bright); margin:2px 0;">${esc(h.contact)}</div>
                  <div style="font-size:13px; color:var(--ink-secondary);">${esc(h.desc)}</div>
                </div>
              </a>
            `).join("")}
          </div>
        </div>
      </section>

      <section class="card" style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px;">
        <div>
          <strong style="display:block;">Copyright & YHRI Standard megfelelőség</strong>
          <span style="font-size:13.5px; color:var(--ink-secondary);">© ${esc(EJ_DATA.meta.organization)} · Az eredeti nemzetközi standardok (30 cikkely, UNITED, előtte–utána mérés, példaképek, oklevél) teljes megőrzésével, 2026-os lokális magyar adaptációval.</span>
        </div>
        <button class="btn btn-secondary btn-sm" onclick="EJApp.resetProgress()">🔄 Tesztadatok törlése</button>
      </section>
    `;
  }

  /* ========================================================================
     PUBLIC INTERACTIVE HANDLERS
     ======================================================================== */
  window.EJApp = {
    navigate,
    openRightModal,
    openPhotoStory,
    closeModal,

    answerPhotoStory(psId, oi) {
      const ps = (EJ_DATA.photoStories || []).find((x) => x.id === psId);
      if (!ps) return;
      photoStoryAnswers[psId] = oi;
      if (oi === ps.correct) addXp(15);
      openPhotoStory(psId);
      render();
    },

    logout() {
      sessionStorage.removeItem(AUTH_KEY);
      showLogin();
    },

    setProfile(field, value) {
      state[field] = value.trim();
      saveState();
    },

    toggleLessonComplete(id) {
      const idx = state.completedLessons.indexOf(id);
      if (idx === -1) {
        state.completedLessons.push(id);
        addXp(50);
      } else {
        state.completedLessons.splice(idx, 1);
        saveState();
      }
      render();
    },

    setLessonTrack(track) {
      lessonTrack = track;
      activeLessonId = null;
      activeOriginal11Id = null;
      render();
    },

    toggleOriginal11Complete(id) {
      if (!Array.isArray(state.completedOriginal11)) state.completedOriginal11 = [];
      const idx = state.completedOriginal11.indexOf(id);
      if (idx === -1) {
        state.completedOriginal11.push(id);
        addXp(35);
      } else {
        state.completedOriginal11.splice(idx, 1);
        saveState();
      }
      render();
    },

    revealOriginal11(id) {
      original11Reveals[id] = true;
      addXp(10);
      render();
    },

    saveOriginal11Note(id) {
      if (!state.original11Notes) state.original11Notes = {};
      const val = document.getElementById(`origNote_${id}`)?.value.trim() || "";
      state.original11Notes[id] = val;
      addXp(15);
      saveState();
      render();
    },

    answerL1(idx, oi) {
      l1Answers[idx] = oi;
      const q = EJ_DATA.lessons[0].quiz[idx];
      if (oi === q.correct) addXp(15);
      render();
    },

    answerL2(idx, val) {
      l2Answers[idx] = val;
      if (EJ_DATA.lessons[1].miniTrial.items[idx].type === val) addXp(15);
      render();
    },

    answerL3(idx, oi) {
      l3Answers[idx] = oi;
      if (EJ_DATA.lessons[2].boundaryCases[idx].options[oi].isBest) addXp(15);
      render();
    },

    updateBudget(key, val) {
      state.societyBudget[key] = val;
      saveState();
      render();
    },

    answerL4Need(idx, val) {
      l4NeedsAnswers[idx] = val;
      if (EJ_DATA.lessons[3].needsVsWants[idx].type === val) addXp(10);
      render();
    },

    selectDomino(idx) {
      l5DominoIdx = idx;
      render();
    },

    toggleCountryRight(num) {
      const arr = state.selectedCountryRights || [];
      const i = arr.indexOf(num);
      if (i !== -1) arr.splice(i, 1);
      else if (arr.length < 5) arr.push(num);
      state.selectedCountryRights = arr;
      if (arr.length === 5) addXp(25);
      saveState();
      render();
    },

    answerL6Case(cid, oi) {
      l6CaseAnswers[cid] = oi;
      const c = EJ_DATA.lessons[5].realCases.find((x) => x.id === cid);
      if (c && oi === c.correct) addXp(15);
      render();
    },

    answerL6Quick(idx, val) {
      l6QuickAnswers[idx] = val;
      if (EJ_DATA.lessons[5].rightOrNot[idx].isRight === val) addXp(10);
      render();
    },

    setRightsFilter(groupId) {
      rightsFilterGroup = groupId;
      render();
    },

    setRightsSearch(val) {
      rightsSearch = val;
      render();
    },

    startAssessment(mode) {
      currentView = "assessment";
      activeAssessmentMode = mode;
      assessmentStep = 0;
      assessmentAnswers = [];
      assessmentLocked = false;
      window.scrollTo({ top: 0, behavior: "smooth" });
      render();
    },

    cancelAssessment() {
      activeAssessmentMode = null;
      render();
    },

    pickAssessmentOption(idx) {
      if (assessmentLocked) return;
      assessmentLocked = true;
      assessmentAnswers[assessmentStep] = idx;
      if (idx === EJ_DATA.assessment[assessmentStep].correct) addXp(10);
      render();
    },

    nextAssessmentStep() {
      assessmentLocked = false;
      if (assessmentStep + 1 < EJ_DATA.assessment.length) {
        assessmentStep++;
        render();
        return;
      }
      // Compute final result + per-pillar scores
      const questions = EJ_DATA.assessment;
      let score = 0;
      const pillarTotals = {};
      const pillarHits = {};
      questions.forEach((q, i) => {
        pillarTotals[q.pillar] = (pillarTotals[q.pillar] || 0) + 1;
        if (assessmentAnswers[i] === q.correct) {
          score++;
          pillarHits[q.pillar] = (pillarHits[q.pillar] || 0) + 1;
        }
      });
      const pillarScores = {};
      Object.keys(pillarTotals).forEach((p) => {
        pillarScores[p] = Math.round(((pillarHits[p] || 0) / pillarTotals[p]) * 100);
      });
      const result = {
        score,
        total: questions.length,
        pct: Math.round((score / questions.length) * 100),
        pillarScores,
        answers: assessmentAnswers.slice(),
        date: new Date().toISOString()
      };
      if (activeAssessmentMode === "pre") state.preTest = result;
      else state.postTest = result;
      addXp(40);
      activeAssessmentMode = null;
      saveState();
      render();
    },

    saveSuccessStory() {
      state.successStory = {
        takeaway: document.getElementById("ssTakeaway")?.value.trim() || "",
        action: document.getElementById("ssAction")?.value.trim() || "",
        feedbackRating: document.getElementById("ssRating")?.value || "5"
      };
      addXp(20);
      alert("Köszönjük! A sikerbeszámolód és visszajelzésed elmentve.");
      render();
    },

    exportCSV() {
      const rows = [
        ["Nev", "Osztaly", "Elotte_%", "Utana_%", "Fejlodes_%", "Elvegzett_orak", "Megismert_jogok", "XP", "Ertekeles", "Felismeres", "Vallalas"],
        [
          state.studentName || "Nevtelen",
          state.studentClass || "-",
          state.preTest ? state.preTest.pct : "",
          state.postTest ? state.postTest.pct : "",
          state.preTest && state.postTest ? state.postTest.pct - state.preTest.pct : "",
          `${state.completedLessons.length}/6`,
          `${state.exploredRights.length}/30`,
          state.xp,
          state.successStory.feedbackRating,
          state.successStory.takeaway.replace(/\n/g, " "),
          state.successStory.action.replace(/\n/g, " ")
        ]
      ];
      const csv = "\uFEFF" + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(";")).join("\n");
      downloadBlob(csv, "emberi-jogok-2026-eredmeny.csv", "text/csv;charset=utf-8");
    },

    exportJSON() {
      const payload = { exportedAt: new Date().toISOString(), program: EJ_DATA.meta.title, learner: state };
      downloadBlob(JSON.stringify(payload, null, 2), "emberi-jogok-2026-riport.json", "application/json");
    },

    resetProgress() {
      if (!confirm("Biztosan törlöd a jelenlegi böngészőben tárolt tesztadatokat?")) return;
      state = structuredClone(DEFAULT_STATE);
      l1Answers = {}; l2Answers = {}; l3Answers = {}; l4NeedsAnswers = {}; l6CaseAnswers = {}; l6QuickAnswers = {};
      saveState();
      render();
    }
  };

  function downloadBlob(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  document.addEventListener("DOMContentLoaded", initAuth);
})();
