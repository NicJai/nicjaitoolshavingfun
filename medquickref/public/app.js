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

  const KIT_COLORS = {
    "chk-mrb": "kit-mrb",
    "chk-jump-kit": "kit-jump",
    "chk-trauma-kit": "kit-trauma",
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

  const previewModal = document.getElementById("previewModal");
  const modalTitle = document.getElementById("modalTitle");
  const modalPartSwitcher = document.getElementById("modalPartSwitcher");
  const modalNewTab = document.getElementById("modalNewTab");
  const modalDownload = document.getElementById("modalDownload");
  const previewFrame = document.getElementById("previewFrame");

  const recordModal = document.getElementById("recordModal");
  const recordUrlInput = document.getElementById("recordUrlInput");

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

  function openPreview({ title, filePath, parts, activePartIndex = 0 }) {
    const url = encodePath(filePath);
    modalTitle.textContent = title;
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
        <h3 class="doc-title">${esc(doc.title)}</h3>
      </article>`
      )
      .join("");
  }

  function renderEquipment() {
    checklistGrid.innerHTML = DATA.equipmentChecklists
      .map((kit) => {
        const cls = KIT_COLORS[kit.id] || "kit-mrb";
        return `
        <button type="button" class="kit-tile ${cls}" data-chk-id="${esc(kit.id)}">
          <span class="kit-tile-label">${esc(kit.title)}</span>
        </button>`;
      })
      .join("");

    const items = DATA.equipmentGuides.filter(
      (g) => state.eqFilter === "all" || g.kind === state.eqFilter
    );
    equipmentGrid.innerHTML = items
      .map(
        (item) => `
      <article class="doc-card" data-eq-id="${esc(item.id)}">
        <h3 class="doc-title">${esc(item.title)}</h3>
      </article>`
      )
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
                    `<button type="button" class="part-btn" data-sar-id="${esc(c.id)}" data-part-idx="${idx}">${esc(p.label)}</button>`
                )
                .join("")}</div>`
            : "";
        const cover = c.coverImage
          ? `<div class="sar-cover"><img src="${esc(c.coverImage)}" alt="" loading="lazy"></div>`
          : "";
        return `
        <article class="doc-card sar-card" data-sar-id="${esc(c.id)}" data-part-idx="0">
          ${cover}
          <div class="sar-card-body">
            <h3 class="doc-title">Case ${c.caseNumber}: ${esc(c.title)}</h3>
            ${multiButtons}
          </div>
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
        results.push({ title: d.title, filePath: d.filePath });
      }
    });
    DATA.equipmentChecklists.forEach((d) => {
      const hay = `${d.title} checklist ${d.subtitle} ${d.tags.join(" ")}`.toLowerCase();
      if (tokens.every((t) => hay.includes(t))) {
        results.push({ title: `${d.title} Checklist`, filePath: d.filePath });
      }
    });
    DATA.equipmentGuides.forEach((d) => {
      const hay = `${d.code} ${d.title} ${d.summary} ${d.tags.join(" ")}`.toLowerCase();
      if (tokens.every((t) => hay.includes(t))) {
        results.push({ title: d.title, filePath: d.filePath });
      }
    });
    DATA.sarCases.forEach((c) => {
      const hay = `case ${c.caseNumber} ${c.title} ${c.topic} ${c.summary} ${c.tags.join(" ")}`.toLowerCase();
      if (tokens.every((t) => hay.includes(t))) {
        results.push({ title: `Case ${c.caseNumber}: ${c.title}`, filePath: c.parts[0].filePath, parts: c.parts });
      }
    });

    searchTitle.textContent = `Search: “${q}”`;

    if (results.length === 0) {
      searchGrid.innerHTML = `<div class="empty-box">No matching documents found for “${esc(q)}”.</div>`;
      return;
    }

    searchGrid.innerHTML = results
      .map(
        (r, idx) => `
      <article class="doc-card" data-search-idx="${idx}">
        <h3 class="doc-title">${esc(r.title)}</h3>
      </article>`
      )
      .join("");

    searchGrid._results = results;
  }

  function renderView() {
    document.getElementById("footerInfo").textContent = `Updated ${DATA.generatedAt}`;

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
    recordModal.classList.add("hidden");
    window.open(url, "_blank", "noopener");
  });

  document.getElementById("recordClearBtn").addEventListener("click", () => {
    try { localStorage.removeItem(STORAGE_RECORD_KEY); } catch {}
    recordUrlInput.value = "";
  });

  document.getElementById("recordCloseBtn").addEventListener("click", () => recordModal.classList.add("hidden"));
  document.getElementById("recordBackdrop").addEventListener("click", () => recordModal.classList.add("hidden"));

  // Document card clicks
  clinicalGrid.addEventListener("click", (e) => {
    const card = e.target.closest("[data-cg-id]");
    if (!card) return;
    const doc = DATA.clinicalGuidelines.find((d) => d.id === card.dataset.cgId);
    if (doc) {
      openPreview({ title: doc.title, filePath: doc.filePath });
    }
  });

  checklistGrid.addEventListener("click", (e) => {
    const card = e.target.closest("[data-chk-id]");
    if (!card) return;
    const kit = DATA.equipmentChecklists.find((k) => k.id === card.dataset.chkId);
    if (kit) {
      openPreview({ title: `${kit.title} — Equipment Checklist`, filePath: kit.filePath });
    }
  });

  equipmentGrid.addEventListener("click", (e) => {
    const card = e.target.closest("[data-eq-id]");
    if (!card) return;
    const item = DATA.equipmentGuides.find((g) => g.id === card.dataset.eqId);
    if (item) {
      openPreview({ title: item.title, filePath: item.filePath });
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
    openPreview({ title: r.title, filePath: r.filePath, parts: r.parts });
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
