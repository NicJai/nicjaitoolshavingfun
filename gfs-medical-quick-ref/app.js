(function () {
  "use strict";

  const DATA = window.QUICK_REF_DATA;
  const CONFIG = window.GFS_CONFIG || {};
  const STORAGE_RECORD_KEY = "gfs_clinical_record_url";
  const STORAGE_THEME_KEY = "gfs_quick_ref_theme";

  if (!DATA) {
    document.body.innerHTML = "<p style='padding:24px;color:#fff'>Missing data.js</p>";
    return;
  }

  // Custom compartment/bag SVG artwork inspired by IMG_4256 equipment checklist cards
  const KIT_COVERS = {
    "jump-kit": {
      bg: "#263238",
      svg: `<svg viewBox="0 0 220 120" fill="none">
        <rect x="20" y="14" width="180" height="92" rx="10" fill="#B91C1C" stroke="#FCA5A5" stroke-width="2"/>
        <rect x="30" y="24" width="76" height="32" rx="5" fill="#FFFFFF"/>
        <rect x="114" y="24" width="76" height="32" rx="5" fill="#FFFFFF"/>
        <rect x="30" y="64" width="160" height="32" rx="5" fill="#FEF3C7"/>
        <text x="68" y="44" text-anchor="middle" font-size="10" font-weight="700" fill="#1E293B">AIRWAY / BVM</text>
        <text x="152" y="44" text-anchor="middle" font-size="10" font-weight="700" fill="#1E293B">MONITOR / AED</text>
        <text x="110" y="84" text-anchor="middle" font-size="10" font-weight="700" fill="#92400E">JUMP KIT INVENTORY</text>
      </svg>`,
    },
    "mrb": {
      bg: "#1E293B",
      svg: `<svg viewBox="0 0 220 120" fill="none">
        <rect x="20" y="14" width="180" height="92" rx="10" fill="#0F4C81" stroke="#93C5FD" stroke-width="2"/>
        <rect x="32" y="24" width="48" height="72" rx="5" fill="#FFFFFF"/>
        <rect x="86" y="24" width="48" height="72" rx="5" fill="#E0F2FE"/>
        <rect x="140" y="24" width="48" height="72" rx="5" fill="#FFFFFF"/>
        <text x="56" y="64" text-anchor="middle" font-size="9.5" font-weight="700" fill="#0F172A">O2</text>
        <text x="110" y="64" text-anchor="middle" font-size="9.5" font-weight="700" fill="#0369A1">MRB</text>
        <text x="164" y="64" text-anchor="middle" font-size="9.5" font-weight="700" fill="#0F172A">IV</text>
      </svg>`,
    },
    "trauma-kit": {
      bg: "#2D2A24",
      svg: `<svg viewBox="0 0 220 120" fill="none">
        <rect x="20" y="14" width="180" height="92" rx="10" fill="#FFFFFF" stroke="#E5E7EB" stroke-width="2"/>
        <rect x="28" y="22" width="52" height="34" rx="4" fill="#F8FAFC" stroke="#CBD5E1"/>
        <rect x="84" y="22" width="52" height="34" rx="4" fill="#F8FAFC" stroke="#CBD5E1"/>
        <rect x="140" y="22" width="52" height="34" rx="4" fill="#F8FAFC" stroke="#CBD5E1"/>
        <rect x="28" y="62" width="164" height="36" rx="4" fill="#FEE2E2" stroke="#FCA5A5"/>
        <text x="54" y="42" text-anchor="middle" font-size="8.5" font-weight="700" fill="#1E293B">N.S.</text>
        <text x="110" y="42" text-anchor="middle" font-size="8.5" font-weight="700" fill="#1E293B">WoundStop</text>
        <text x="166" y="42" text-anchor="middle" font-size="8.5" font-weight="700" fill="#1E293B">Bandage</text>
        <text x="110" y="84" text-anchor="middle" font-size="10" font-weight="800" fill="#991B1B">TRAUMA KIT</text>
      </svg>`,
    },
    "drug-kit": {
      bg: "#1F2E2A",
      svg: `<svg viewBox="0 0 220 120" fill="none">
        <rect x="20" y="14" width="180" height="92" rx="10" fill="#065F46" stroke="#6EE7B7" stroke-width="2"/>
        <rect x="34" y="26" width="152" height="34" rx="5" fill="#ECFDF5"/>
        <rect x="34" y="66" width="152" height="28" rx="5" fill="#D1FAE5"/>
        <text x="110" y="47" text-anchor="middle" font-size="10.5" font-weight="800" fill="#065F46">DRUG KIT + 7C</text>
        <text x="110" y="84" text-anchor="middle" font-size="9.5" font-weight="700" fill="#047857">AMPOULES / INHALERS</text>
      </svg>`,
    },
  };

  const state = {
    route: "home",
    eqFilter: "all",
    query: "",
  };

  // DOM refs
  const homeView = document.getElementById("homeView");
  const clinicalView = document.getElementById("clinicalView");
  const equipmentView = document.getElementById("equipmentView");
  const sarView = document.getElementById("sarView");
  const searchView = document.getElementById("searchView");

  const clinicalGrid = document.getElementById("clinicalGrid");
  const checklistGrid = document.getElementById("checklistGrid");
  const equipmentGrid = document.getElementById("equipmentGrid");
  const sarGrid = document.getElementById("sarGrid");
  const searchGrid = document.getElementById("searchGrid");
  const searchInput = document.getElementById("searchInput");
  const clearSearchBtn = document.getElementById("clearSearchBtn");
  const searchTitle = document.getElementById("searchTitle");
  const searchSub = document.getElementById("searchSub");

  const previewModal = document.getElementById("previewModal");
  const modalTitle = document.getElementById("modalTitle");
  const modalBadges = document.getElementById("modalBadges");
  const modalPartSwitcher = document.getElementById("modalPartSwitcher");
  const modalNewTab = document.getElementById("modalNewTab");
  const modalDownload = document.getElementById("modalDownload");
  const previewFrame = document.getElementById("previewFrame");

  const recordModal = document.getElementById("recordModal");
  const recordUrlInput = document.getElementById("recordUrlInput");
  const recordStatusPill = document.getElementById("recordStatusPill");
  const recordTileHint = document.getElementById("recordTileHint");

  function encodePath(relPath) {
    return relPath.split("/").map(encodeURIComponent).join("/");
  }

  function esc(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getClinicalRecordUrl() {
    const fromConfig = (CONFIG.clinicalRecordUrl || "").trim();
    if (fromConfig) return fromConfig;
    try {
      return (localStorage.getItem(STORAGE_RECORD_KEY) || "").trim();
    } catch {
      return "";
    }
  }

  function updateRecordTileMeta() {
    const url = getClinicalRecordUrl();
    if (url) {
      recordStatusPill.textContent = "Linked App ↗";
      recordTileHint.textContent = "Opens GFS Clinical Record directly";
    } else {
      recordStatusPill.textContent = "Set URL ↗";
      recordTileHint.textContent = "Click to link your GFS Clinical Record";
    }
  }

  function openPreview({ title, badgesHtml, filePath, parts, activePartIndex = 0 }) {
    const url = encodePath(filePath);
    modalTitle.textContent = title;
    modalBadges.innerHTML = badgesHtml || "";
    modalNewTab.href = url;
    modalDownload.href = url;
    modalDownload.setAttribute("download", filePath.split("/").pop());
    previewFrame.src = url;

    if (parts && parts.length > 1) {
      modalPartSwitcher.classList.remove("hidden");
      modalPartSwitcher.innerHTML = parts
        .map(
          (p, idx) =>
            `<button type="button" class="part-tab ${idx === activePartIndex ? "active" : ""}" data-part-idx="${idx}">${esc(p.label)}</button>`
        )
        .join("");
      modalPartSwitcher.querySelectorAll(".part-tab").forEach((btn) => {
        btn.addEventListener("click", () => {
          const i = parseInt(btn.dataset.partIdx, 10);
          const part = parts[i];
          openPreview({
            title: `${title.split(" — ")[0]} — ${part.label}`,
            badgesHtml: `<span class="pill pill-pdf">${esc(part.format)}</span><span class="pill pill-code">${esc(part.sizeLabel)}</span>`,
            filePath: part.filePath,
            parts,
            activePartIndex: i,
          });
        });
      });
    } else {
      modalPartSwitcher.classList.add("hidden");
      modalPartSwitcher.innerHTML = "";
    }

    previewModal.classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }

  function closePreview() {
    previewModal.classList.add("hidden");
    previewFrame.src = "about:blank";
    document.body.style.overflow = "";
  }

  function renderClinicalGuidelines() {
    clinicalGrid.innerHTML = DATA.clinicalGuidelines
      .map(
        (doc) => `
      <article class="doc-card" data-cg-id="${esc(doc.id)}">
        <div>
          <div class="doc-top">
            <div class="badges">
              <span class="pill pill-code">${esc(doc.badge)}</span>
              <span class="pill pill-pdf">${esc(doc.format)}</span>
            </div>
            <span class="doc-size">${esc(doc.sizeLabel)}</span>
          </div>
          <h3 class="doc-title">${esc(doc.title)}</h3>
          <p class="doc-sub">${esc(doc.subtitle)}</p>
        </div>
      </article>`
      )
      .join("");
  }

  function renderEquipment() {
    checklistGrid.innerHTML = DATA.equipmentChecklists
      .map((kit) => {
        const art = KIT_COVERS[kit.kitIcon] || KIT_COVERS["jump-kit"];
        const badge = kit.pendingChecklist
          ? `<span class="pill pill-pending">Drug Ref</span>`
          : `<span class="pill pill-pdf">${esc(kit.sizeLabel)}</span>`;
        return `
        <button type="button" class="kit-card" data-chk-id="${esc(kit.id)}">
          <div class="kit-cover" style="background:${art.bg}">${art.svg}</div>
          <div class="kit-body">
            <div class="kit-title-row">
              <span class="kit-title">${esc(kit.title)}</span>
              ${badge}
            </div>
            <span class="kit-sub">${esc(kit.subtitle)}</span>
          </div>
        </button>`;
      })
      .join("");

    const items = DATA.equipmentGuides.filter(
      (g) => state.eqFilter === "all" || g.kind === state.eqFilter
    );
    equipmentGrid.innerHTML = items
      .map((item) => {
        const fmtClass = item.format === "PDF" ? "pill-pdf" : "pill-guide";
        const draftPill = item.status === "draft" ? `<span class="pill pill-draft">DRAFT</span>` : "";
        return `
        <article class="doc-card" data-eq-id="${esc(item.id)}">
          <div>
            <div class="doc-top">
              <div class="badges">
                <span class="pill pill-code">${esc(item.code)}</span>
                <span class="pill ${fmtClass}">${esc(item.format)}</span>
                ${draftPill}
              </div>
              <span class="doc-size">${esc(item.sizeLabel)}</span>
            </div>
            <h3 class="doc-title">${esc(item.title)}</h3>
            <p class="doc-sub">${esc(item.summary)}</p>
          </div>
        </article>`;
      })
      .join("");
  }

  function renderSarCases() {
    sarGrid.innerHTML = DATA.sarCases
      .map((c) => {
        const multiButtons =
          c.parts.length > 1
            ? `<div class="doc-actions-row">${c.parts
                .map(
                  (p, idx) =>
                    `<button type="button" class="part-btn" data-sar-id="${esc(c.id)}" data-part-idx="${idx}">${esc(p.label)} (${esc(p.sizeLabel)})</button>`
                )
                .join("")}</div>`
            : "";
        return `
        <article class="doc-card" data-sar-id="${esc(c.id)}" data-part-idx="0">
          <div>
            <div class="doc-top">
              <div class="badges">
                <span class="pill pill-code">CASE ${c.caseNumber}</span>
                <span class="pill pill-pdf">${c.parts.length > 1 ? `${c.parts.length} FILES` : "PDF"}</span>
              </div>
              <span class="doc-size">${esc(c.sizeLabel)}</span>
            </div>
            <h3 class="doc-title">${esc(c.title)}</h3>
            <p class="doc-sub">${esc(c.topic)} — ${esc(c.summary)}</p>
          </div>
          ${multiButtons}
        </article>`;
      })
      .join("");
  }

  function renderSearch(q) {
    const tokens = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const results = [];

    DATA.clinicalGuidelines.forEach((d) => {
      const hay = `${d.title} ${d.badge} ${d.subtitle} ${d.tags.join(" ")}`.toLowerCase();
      if (tokens.every((t) => hay.includes(t))) {
        results.push({ section: "Clinical Guideline", title: d.title, sub: d.subtitle, size: d.sizeLabel, format: d.format, filePath: d.filePath, badge: d.badge });
      }
    });
    DATA.equipmentChecklists.forEach((d) => {
      const hay = `${d.title} checklist ${d.subtitle} ${d.tags.join(" ")}`.toLowerCase();
      if (tokens.every((t) => hay.includes(t))) {
        results.push({ section: "Equipment Checklist", title: `${d.title} Checklist`, sub: d.subtitle, size: d.sizeLabel, format: d.format, filePath: d.filePath, badge: "CHECKLIST" });
      }
    });
    DATA.equipmentGuides.forEach((d) => {
      const hay = `${d.code} ${d.title} ${d.summary} ${d.tags.join(" ")}`.toLowerCase();
      if (tokens.every((t) => hay.includes(t))) {
        results.push({ section: "Equipment", title: d.title, sub: d.summary, size: d.sizeLabel, format: d.format, filePath: d.filePath, badge: d.code });
      }
    });
    DATA.sarCases.forEach((c) => {
      const hay = `case ${c.caseNumber} ${c.title} ${c.topic} ${c.summary} ${c.tags.join(" ")}`.toLowerCase();
      if (tokens.every((t) => hay.includes(t))) {
        results.push({ section: "SAR Case Studies", title: `Case ${c.caseNumber}: ${c.title}`, sub: c.summary, size: c.sizeLabel, format: "PDF", filePath: c.parts[0].filePath, parts: c.parts, badge: `CASE ${c.caseNumber}` });
      }
    });

    searchTitle.textContent = `Search: “${q}”`;
    searchSub.textContent = `${results.length} matching reference${results.length === 1 ? "" : "s"}`;

    if (results.length === 0) {
      searchGrid.innerHTML = `<div class="empty-box">No matching documents found for “${esc(q)}”.</div>`;
      return;
    }

    searchGrid.innerHTML = results
      .map(
        (r, idx) => `
      <article class="doc-card" data-search-idx="${idx}">
        <div>
          <div class="doc-top">
            <div class="badges">
              <span class="pill pill-code">${esc(r.badge)}</span>
              <span class="pill ${r.format === "PDF" ? "pill-pdf" : "pill-guide"}">${esc(r.section)}</span>
            </div>
            <span class="doc-size">${esc(r.size)}</span>
          </div>
          <h3 class="doc-title">${esc(r.title)}</h3>
          <p class="doc-sub">${esc(r.sub)}</p>
        </div>
      </article>`
      )
      .join("");

    searchGrid._results = results;
  }

  function renderView() {
    document.getElementById("countClinical").textContent = `${DATA.clinicalGuidelines.length} Docs`;
    document.getElementById("countEquipment").textContent = `${DATA.equipmentChecklists.length + DATA.equipmentGuides.length} Docs`;
    document.getElementById("countSar").textContent = `${DATA.sarCases.length} Cases`;
    document.getElementById("footerInfo").textContent = `Updated ${DATA.generatedAt}`;
    updateRecordTileMeta();

    homeView.classList.toggle("hidden", state.route !== "home");
    clinicalView.classList.toggle("hidden", state.route !== "clinical-guideline");
    equipmentView.classList.toggle("hidden", state.route !== "equipment");
    sarView.classList.toggle("hidden", state.route !== "sar-cases");
    searchView.classList.toggle("hidden", state.route !== "search");

    if (state.route === "clinical-guideline") renderClinicalGuidelines();
    else if (state.route === "equipment") renderEquipment();
    else if (state.route === "sar-cases") renderSarCases();
    else if (state.route === "search") renderSearch(state.query);
  }

  function navigate(route, pushHash = true) {
    state.route = route;
    if (pushHash && route !== "search") {
      location.hash = `#${route}`;
    }
    renderView();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function syncHash() {
    const h = (location.hash || "#home").replace(/^#/, "");
    if (["home", "clinical-guideline", "equipment", "sar-cases"].includes(h)) {
      state.route = h;
    } else {
      state.route = "home";
    }
    renderView();
  }

  // Theme init & toggle (defaults to Notion Dark)
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    document.getElementById("themeIconSun").classList.toggle("hidden", theme === "light");
    document.getElementById("themeIconMoon").classList.toggle("hidden", theme !== "light");
  }
  try {
    applyTheme(localStorage.getItem(STORAGE_THEME_KEY) || "dark");
  } catch {
    applyTheme("dark");
  }
  document.getElementById("themeToggleBtn").addEventListener("click", () => {
    const next = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
    applyTheme(next);
    try { localStorage.setItem(STORAGE_THEME_KEY, next); } catch {}
  });

  // Home gallery navigation
  document.getElementById("mainGallery").addEventListener("click", (e) => {
    const tile = e.target.closest("[data-route]");
    if (tile) navigate(tile.dataset.route);
  });

  document.querySelectorAll(".back-btn[data-route]").forEach((btn) => {
    btn.addEventListener("click", () => navigate(btn.dataset.route));
  });

  document.getElementById("brandLink").addEventListener("click", (e) => {
    e.preventDefault();
    searchInput.value = "";
    state.query = "";
    clearSearchBtn.classList.add("hidden");
    navigate("home");
  });

  // Clinical Record external jump
  document.getElementById("clinicalRecordTile").addEventListener("click", () => {
    const url = getClinicalRecordUrl();
    if (url) {
      window.open(url, "_blank", "noopener");
      return;
    }
    recordUrlInput.value = "";
    recordModal.classList.remove("hidden");
    recordUrlInput.focus();
  });

  document.getElementById("recordForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const url = recordUrlInput.value.trim();
    if (!url) return;
    try { localStorage.setItem(STORAGE_RECORD_KEY, url); } catch {}
    updateRecordTileMeta();
    recordModal.classList.add("hidden");
    window.open(url, "_blank", "noopener");
  });

  document.getElementById("recordClearBtn").addEventListener("click", () => {
    try { localStorage.removeItem(STORAGE_RECORD_KEY); } catch {}
    recordUrlInput.value = "";
    updateRecordTileMeta();
  });

  document.getElementById("recordCloseBtn").addEventListener("click", () => recordModal.classList.add("hidden"));
  document.getElementById("recordBackdrop").addEventListener("click", () => recordModal.classList.add("hidden"));

  // Document card clicks
  clinicalGrid.addEventListener("click", (e) => {
    const card = e.target.closest("[data-cg-id]");
    if (!card) return;
    const doc = DATA.clinicalGuidelines.find((d) => d.id === card.dataset.cgId);
    if (doc) {
      openPreview({
        title: doc.title,
        badgesHtml: `<span class="pill pill-code">${esc(doc.badge)}</span><span class="pill pill-pdf">${esc(doc.format)} · ${esc(doc.sizeLabel)}</span>`,
        filePath: doc.filePath,
      });
    }
  });

  checklistGrid.addEventListener("click", (e) => {
    const card = e.target.closest("[data-chk-id]");
    if (!card) return;
    const kit = DATA.equipmentChecklists.find((k) => k.id === card.dataset.chkId);
    if (kit) {
      openPreview({
        title: `${kit.title} — Equipment Checklist`,
        badgesHtml: `<span class="pill pill-code">CHECKLIST</span><span class="pill pill-pdf">${esc(kit.format)} · ${esc(kit.sizeLabel)}</span>`,
        filePath: kit.filePath,
      });
    }
  });

  equipmentGrid.addEventListener("click", (e) => {
    const card = e.target.closest("[data-eq-id]");
    if (!card) return;
    const item = DATA.equipmentGuides.find((g) => g.id === card.dataset.eqId);
    if (item) {
      openPreview({
        title: item.title,
        badgesHtml: `<span class="pill pill-code">${esc(item.code)}</span><span class="pill ${item.format === "PDF" ? "pill-pdf" : "pill-guide"}">${esc(item.format)} · ${esc(item.sizeLabel)}</span>`,
        filePath: item.filePath,
      });
    }
  });

  document.getElementById("eqFilterChips").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-eq-filter]");
    if (!chip) return;
    document.querySelectorAll("#eqFilterChips .chip").forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");
    state.eqFilter = chip.dataset.eqFilter;
    renderEquipment();
  });

  sarGrid.addEventListener("click", (e) => {
    const target = e.target.closest("[data-sar-id]");
    if (!target) return;
    const c = DATA.sarCases.find((item) => item.id === target.dataset.sarId);
    if (!c) return;
    const partIdx = parseInt(target.dataset.partIdx || "0", 10);
    const part = c.parts[partIdx] || c.parts[0];
    openPreview({
      title: `Case ${c.caseNumber}: ${c.title}${c.parts.length > 1 ? " — " + part.label : ""}`,
      badgesHtml: `<span class="pill pill-code">CASE ${c.caseNumber}</span><span class="pill pill-pdf">${esc(part.format)} · ${esc(part.sizeLabel)}</span>`,
      filePath: part.filePath,
      parts: c.parts,
      activePartIndex: partIdx,
    });
  });

  searchGrid.addEventListener("click", (e) => {
    const card = e.target.closest("[data-search-idx]");
    if (!card || !searchGrid._results) return;
    const r = searchGrid._results[parseInt(card.dataset.searchIdx, 10)];
    if (!r) return;
    openPreview({
      title: r.title,
      badgesHtml: `<span class="pill pill-code">${esc(r.badge)}</span><span class="pill ${r.format === "PDF" ? "pill-pdf" : "pill-guide"}">${esc(r.format)} · ${esc(r.size)}</span>`,
      filePath: r.filePath,
      parts: r.parts,
    });
  });

  // Search box
  searchInput.addEventListener("input", () => {
    state.query = searchInput.value.trim();
    clearSearchBtn.classList.toggle("hidden", !state.query);
    if (state.query) {
      navigate("search", false);
    } else {
      syncHash();
    }
  });

  const resetSearch = () => {
    searchInput.value = "";
    state.query = "";
    clearSearchBtn.classList.add("hidden");
    navigate("home");
  };
  clearSearchBtn.addEventListener("click", resetSearch);
  document.getElementById("searchBackBtn").addEventListener("click", resetSearch);

  // Modal close + keyboard shortcuts
  document.getElementById("modalCloseBtn").addEventListener("click", closePreview);
  document.getElementById("modalBackdrop").addEventListener("click", closePreview);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!previewModal.classList.contains("hidden")) closePreview();
      if (!recordModal.classList.contains("hidden")) recordModal.classList.add("hidden");
    } else if (e.key === "/" && document.activeElement !== searchInput && document.activeElement !== recordUrlInput) {
      e.preventDefault();
      searchInput.focus();
    }
  });

  window.addEventListener("hashchange", syncHash);
  syncHash();
})();
