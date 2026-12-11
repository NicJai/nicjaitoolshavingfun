(function () {
  "use strict";

  const STORAGE_THEME_KEY = "gfs_quick_ref_theme";
  const STORAGE_GH_SETTINGS = "gfs_admin_gh_settings";
  const STORAGE_GH_TOKEN = "gfs_admin_gh_token";

  if (!window.QUICK_REF_DATA) {
    document.body.innerHTML = "<p style='padding:24px;color:#fff'>Missing data.js</p>";
    return;
  }

  let data = JSON.parse(JSON.stringify(window.QUICK_REF_DATA));
  let config = Object.assign({ clinicalRecordUrl: "" }, window.GFS_CONFIG || {});
  let dirty = false;
  // Map<repoFilePath, { base64: string, sizeBytes: number, fileName: string }>
  const pendingUploads = new Map();

  // DOM refs
  const ghOwner = document.getElementById("ghOwner");
  const ghRepo = document.getElementById("ghRepo");
  const ghBranch = document.getElementById("ghBranch");
  const ghBasePath = document.getElementById("ghBasePath");
  const ghToken = document.getElementById("ghToken");
  const rememberTokenChk = document.getElementById("rememberTokenChk");
  const connStatus = document.getElementById("connStatus");
  const publishSummary = document.getElementById("publishSummary");
  const publishBtn = document.getElementById("publishBtn");
  const logPanel = document.getElementById("logPanel");
  const publishLog = document.getElementById("publishLog");

  const cgEditorList = document.getElementById("cgEditorList");
  const chkEditorList = document.getElementById("chkEditorList");
  const eqEditorList = document.getElementById("eqEditorList");
  const sarEditorList = document.getElementById("sarEditorList");
  const editRecordUrl = document.getElementById("editRecordUrl");

  // Theme sync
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

  // Auto-detect owner/repo/subfolder if hosted on GitHub Pages
  function initGhSettings() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(STORAGE_GH_SETTINGS) || "{}"); } catch {}
    let defaultOwner = "NicJai";
    let defaultRepo = "nicjaitoolshavingfun";
    let defaultBasePath = "gfs-medical-quick-ref";
    if (location.hostname.endsWith(".github.io")) {
      defaultOwner = location.hostname.split(".")[0] || defaultOwner;
      const segs = location.pathname.split("/").filter(Boolean);
      if (segs.length >= 1) defaultRepo = segs[0];
      if (segs.length >= 2 && !segs[1].includes(".")) defaultBasePath = segs[1];
    }
    ghOwner.value = saved.owner || defaultOwner;
    ghRepo.value = saved.repo || defaultRepo;
    ghBranch.value = saved.branch || "main";
    ghBasePath.value = saved.basePath !== undefined ? saved.basePath : defaultBasePath;

    try {
      const tok = localStorage.getItem(STORAGE_GH_TOKEN);
      if (tok) ghToken.value = tok;
    } catch {}
  }

  function saveGhSettings() {
    try {
      localStorage.setItem(
        STORAGE_GH_SETTINGS,
        JSON.stringify({
          owner: ghOwner.value.trim(),
          repo: ghRepo.value.trim(),
          branch: ghBranch.value.trim() || "main",
          basePath: ghBasePath.value.trim(),
        })
      );
      if (rememberTokenChk.checked && ghToken.value.trim()) {
        localStorage.setItem(STORAGE_GH_TOKEN, ghToken.value.trim());
      }
    } catch {}
  }

  [ghOwner, ghRepo, ghBranch, ghBasePath, ghToken].forEach((el) => el.addEventListener("change", saveGhSettings));
  rememberTokenChk.addEventListener("change", () => {
    try {
      if (!rememberTokenChk.checked) localStorage.removeItem(STORAGE_GH_TOKEN);
      else saveGhSettings();
    } catch {}
  });
  document.getElementById("clearTokenBtn").addEventListener("click", () => {
    ghToken.value = "";
    try { localStorage.removeItem(STORAGE_GH_TOKEN); } catch {}
    setConnStatus("Token cleared from browser.", true);
  });

  function setConnStatus(msg, ok) {
    connStatus.textContent = msg;
    connStatus.className = `status-msg ${ok ? "status-ok" : "status-err"}`;
  }

  function formatSize(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function sanitizeFilename(name) {
    return name.replace(/[\\/:*?"<>|#%?®]/g, "").replace(/\s+/g, " ").trim();
  }

  function bytesToBase64(bytes) {
    let bin = "";
    const chunk = 8192;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function utf8ToBase64(text) {
    return bytesToBase64(new TextEncoder().encode(text));
  }

  function base64ToUtf8(b64) {
    const bin = atob(b64.replace(/\s+/g, ""));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  async function readFileAsQueuedUpload(file, repoPath) {
    if (file.size > 90 * 1024 * 1024) {
      throw new Error(`File "${file.name}" is ${formatSize(file.size)}, exceeding GitHub's 100 MB limit.`);
    }
    if (file.size > 25 * 1024 * 1024) {
      alert(`Note: "${file.name}" is ${formatSize(file.size)} (>25 MB). It can still upload via GitHub API, but consider compressing for mobile users.`);
    }
    const buf = await file.arrayBuffer();
    const base64 = bytesToBase64(new Uint8Array(buf));
    pendingUploads.set(repoPath, { base64, sizeBytes: file.size, fileName: file.name });
    markDirty();
  }

  function markDirty() {
    dirty = true;
    const uploads = pendingUploads.size;
    publishSummary.textContent = `Unsaved changes ready${uploads ? ` (${uploads} PDF upload${uploads > 1 ? "s" : ""} queued)` : ""}.`;
  }

  function esc(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function moveItem(arr, index, delta) {
    const target = index + delta;
    if (target < 0 || target >= arr.length) return;
    const [moved] = arr.splice(index, 1);
    arr.splice(target, 0, moved);
    markDirty();
    renderAll();
  }

  // Render Clinical Guidelines Editor
  function renderClinicalEditor() {
    cgEditorList.innerHTML = data.clinicalGuidelines
      .map(
        (item, idx) => `
      <div class="ed-card" data-idx="${idx}">
        <div class="ed-head">
          <div class="ed-meta">
            <span class="pill pill-code">${esc(item.badge)}</span>
            <span class="pill pill-pdf">${esc(item.format)} · ${esc(item.sizeLabel)}</span>
            ${pendingUploads.has(item.filePath) ? '<span class="pill pill-draft">PDF Queued</span>' : ""}
          </div>
          <div class="ed-actions">
            <button type="button" class="btn-ghost" data-act="up">&uarr;</button>
            <button type="button" class="btn-ghost" data-act="down">&darr;</button>
            <button type="button" class="btn-danger" data-act="del">Delete</button>
          </div>
        </div>
        <div class="ed-fields">
          <label class="field"><span>Title</span><input type="text" data-k="title" value="${esc(item.title)}"></label>
          <label class="field"><span>Badge</span><input type="text" data-k="badge" value="${esc(item.badge)}"></label>
          <label class="field field-full"><span>Subtitle</span><input type="text" data-k="subtitle" value="${esc(item.subtitle)}"></label>
        </div>
        <div class="ed-file-row">
          <span>File: <code>${esc(item.filePath)}</code></span>
          <label class="upload-label">Replace PDF<input type="file" accept=".pdf,application/pdf" data-replace-cg="${idx}"></label>
        </div>
      </div>`
      )
      .join("");
  }

  // Render Checklists + Equipment Notices Editor
  function renderEquipmentEditor() {
    chkEditorList.innerHTML = data.equipmentChecklists
      .map(
        (kit, idx) => `
      <div class="ed-card" data-chk-idx="${idx}">
        <div class="ed-head">
          <div class="ed-meta">
            <strong>${esc(kit.title)}</strong>
            <span class="pill pill-pdf">${esc(kit.sizeLabel)}</span>
            ${kit.pendingChecklist ? '<span class="pill pill-pending">Using Drug Ref Fallback</span>' : ""}
            ${pendingUploads.has(kit.filePath) ? '<span class="pill pill-draft">PDF Queued</span>' : ""}
          </div>
          <div class="ed-actions">
            <button type="button" class="btn-ghost" data-act="up">&uarr;</button>
            <button type="button" class="btn-ghost" data-act="down">&darr;</button>
            <button type="button" class="btn-danger" data-act="del">Delete</button>
          </div>
        </div>
        <div class="ed-fields">
          <label class="field"><span>Kit Title</span><input type="text" data-k="title" value="${esc(kit.title)}"></label>
          <label class="field"><span>Subtitle</span><input type="text" data-k="subtitle" value="${esc(kit.subtitle)}"></label>
        </div>
        <div class="ed-file-row">
          <span>File: <code>${esc(kit.filePath)}</code></span>
          <label class="upload-label">Upload / Replace Checklist PDF<input type="file" accept=".pdf,application/pdf" data-replace-chk="${idx}"></label>
        </div>
      </div>`
      )
      .join("");

    eqEditorList.innerHTML = data.equipmentGuides
      .map(
        (item, idx) => `
      <div class="ed-card" data-eq-idx="${idx}">
        <div class="ed-head">
          <div class="ed-meta">
            <span class="pill pill-code">${esc(item.code)}</span>
            <span class="pill ${item.format === "PDF" ? "pill-pdf" : "pill-guide"}">${esc(item.format)} · ${esc(item.sizeLabel)}</span>
            ${pendingUploads.has(item.filePath) ? '<span class="pill pill-draft">PDF Queued</span>' : ""}
          </div>
          <div class="ed-actions">
            <button type="button" class="btn-ghost" data-act="up">&uarr;</button>
            <button type="button" class="btn-ghost" data-act="down">&darr;</button>
            <button type="button" class="btn-danger" data-act="del">Delete</button>
          </div>
        </div>
        <div class="ed-fields">
          <label class="field"><span>Title</span><input type="text" data-k="title" value="${esc(item.title)}"></label>
          <label class="field"><span>Code</span><input type="text" data-k="code" value="${esc(item.code)}"></label>
          <label class="field"><span>Type</span>
            <select data-k="kind">
              <option value="notice" ${item.kind === "notice" ? "selected" : ""}>MM Notice</option>
              <option value="guide" ${item.kind === "guide" ? "selected" : ""}>User Guide</option>
            </select>
          </label>
          <label class="field"><span>Status</span>
            <select data-k="status">
              <option value="active" ${item.status === "active" ? "selected" : ""}>Active</option>
              <option value="draft" ${item.status === "draft" ? "selected" : ""}>Draft</option>
            </select>
          </label>
          <label class="field field-full"><span>Summary</span><input type="text" data-k="summary" value="${esc(item.summary)}"></label>
        </div>
        <div class="ed-file-row">
          <span>File: <code>${esc(item.filePath)}</code></span>
          <label class="upload-label">Replace with PDF<input type="file" accept=".pdf,application/pdf" data-replace-eq="${idx}"></label>
        </div>
      </div>`
      )
      .join("");
  }

  // Render SAR Cases Editor
  function renderSarEditor() {
    sarEditorList.innerHTML = data.sarCases
      .map(
        (c, idx) => `
      <div class="ed-card" data-sar-idx="${idx}">
        <div class="ed-head">
          <div class="ed-meta">
            <span class="pill pill-code">CASE ${c.caseNumber}</span>
            <span class="pill pill-pdf">${c.parts.length} file${c.parts.length > 1 ? "s" : ""} · ${esc(c.sizeLabel)}</span>
          </div>
          <div class="ed-actions">
            <button type="button" class="btn-ghost" data-act="up">&uarr;</button>
            <button type="button" class="btn-ghost" data-act="down">&darr;</button>
            <button type="button" class="btn-danger" data-act="del">Delete Case</button>
          </div>
        </div>
        <div class="ed-fields">
          <label class="field"><span>Case Number</span><input type="number" data-k="caseNumber" value="${c.caseNumber}"></label>
          <label class="field"><span>Title</span><input type="text" data-k="title" value="${esc(c.title)}"></label>
          <label class="field"><span>Topic</span><input type="text" data-k="topic" value="${esc(c.topic)}"></label>
          <label class="field"><span>Summary</span><input type="text" data-k="summary" value="${esc(c.summary)}"></label>
        </div>
        <div class="sar-parts-box">
          ${c.parts
            .map(
              (p, pIdx) => `
            <div class="sar-part-row">
              <span><strong>${esc(p.label)}</strong> · <code>${esc(p.filePath)}</code> (${esc(p.sizeLabel)}) ${pendingUploads.has(p.filePath) ? '<span class="pill pill-draft">Queued</span>' : ""}</span>
              <div style="display:flex;gap:6px">
                <label class="upload-label">Replace PDF<input type="file" accept=".pdf,application/pdf" data-replace-sar="${idx}:${pIdx}"></label>
                ${c.parts.length > 1 ? `<button type="button" class="btn-danger" style="height:32px;padding:0 9px;font-size:12px" data-del-part="${idx}:${pIdx}">Remove</button>` : ""}
              </div>
            </div>`
            )
            .join("")}
          <div style="padding-top:4px">
            <label class="upload-label">+ Add Another Part PDF<input type="file" accept=".pdf,application/pdf" data-add-part="${idx}"></label>
          </div>
        </div>
      </div>`
      )
      .join("");
  }

  function renderAll() {
    renderClinicalEditor();
    renderEquipmentEditor();
    renderSarEditor();
    editRecordUrl.value = config.clinicalRecordUrl || "";
  }

  // Tabs
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const target = btn.dataset.tab;
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.add("hidden"));
      document.getElementById(`tab-${target}`).classList.remove("hidden");
    });
  });

  // Delegated edits for Clinical Guidelines
  cgEditorList.addEventListener("input", (e) => {
    const card = e.target.closest("[data-idx]");
    if (!card || !e.target.dataset.k) return;
    data.clinicalGuidelines[parseInt(card.dataset.idx, 10)][e.target.dataset.k] = e.target.value;
    markDirty();
  });
  cgEditorList.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    const idx = parseInt(btn.closest("[data-idx]").dataset.idx, 10);
    if (btn.dataset.act === "up") moveItem(data.clinicalGuidelines, idx, -1);
    else if (btn.dataset.act === "down") moveItem(data.clinicalGuidelines, idx, 1);
    else if (btn.dataset.act === "del" && confirm("Remove this guideline card?")) {
      data.clinicalGuidelines.splice(idx, 1);
      markDirty();
      renderAll();
    }
  });
  cgEditorList.addEventListener("change", async (e) => {
    const inp = e.target;
    if (inp.dataset.replaceCg === undefined || !inp.files[0]) return;
    const idx = parseInt(inp.dataset.replaceCg, 10);
    const file = inp.files[0];
    const rel = `docs/clinical-guideline/${sanitizeFilename(file.name)}`;
    try {
      await readFileAsQueuedUpload(file, rel);
      data.clinicalGuidelines[idx].filePath = rel;
      data.clinicalGuidelines[idx].format = "PDF";
      data.clinicalGuidelines[idx].sizeBytes = file.size;
      data.clinicalGuidelines[idx].sizeLabel = formatSize(file.size);
      renderAll();
    } catch (err) {
      alert(err.message);
    }
  });

  // Delegated edits for Checklists
  chkEditorList.addEventListener("input", (e) => {
    const card = e.target.closest("[data-chk-idx]");
    if (!card || !e.target.dataset.k) return;
    data.equipmentChecklists[parseInt(card.dataset.chkIdx, 10)][e.target.dataset.k] = e.target.value;
    markDirty();
  });
  chkEditorList.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    const idx = parseInt(btn.closest("[data-chk-idx]").dataset.chkIdx, 10);
    if (btn.dataset.act === "up") moveItem(data.equipmentChecklists, idx, -1);
    else if (btn.dataset.act === "down") moveItem(data.equipmentChecklists, idx, 1);
    else if (btn.dataset.act === "del" && confirm("Remove this kit checklist?")) {
      data.equipmentChecklists.splice(idx, 1);
      markDirty();
      renderAll();
    }
  });
  chkEditorList.addEventListener("change", async (e) => {
    const inp = e.target;
    if (inp.dataset.replaceChk === undefined || !inp.files[0]) return;
    const idx = parseInt(inp.dataset.replaceChk, 10);
    const file = inp.files[0];
    const rel = `docs/equipment/checklists/${sanitizeFilename(file.name)}`;
    try {
      await readFileAsQueuedUpload(file, rel);
      const kit = data.equipmentChecklists[idx];
      kit.filePath = rel;
      kit.format = "PDF";
      kit.sizeBytes = file.size;
      kit.sizeLabel = formatSize(file.size);
      kit.pendingChecklist = false;
      renderAll();
    } catch (err) {
      alert(err.message);
    }
  });

  // Delegated edits for Equipment Notices/Guides
  eqEditorList.addEventListener("input", (e) => {
    const card = e.target.closest("[data-eq-idx]");
    if (!card || !e.target.dataset.k) return;
    data.equipmentGuides[parseInt(card.dataset.eqIdx, 10)][e.target.dataset.k] = e.target.value;
    markDirty();
  });
  eqEditorList.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    const idx = parseInt(btn.closest("[data-eq-idx]").dataset.eqIdx, 10);
    if (btn.dataset.act === "up") moveItem(data.equipmentGuides, idx, -1);
    else if (btn.dataset.act === "down") moveItem(data.equipmentGuides, idx, 1);
    else if (btn.dataset.act === "del" && confirm("Remove this equipment item?")) {
      data.equipmentGuides.splice(idx, 1);
      markDirty();
      renderAll();
    }
  });
  eqEditorList.addEventListener("change", async (e) => {
    const inp = e.target;
    if (inp.dataset.replaceEq === undefined || !inp.files[0]) return;
    const idx = parseInt(inp.dataset.replaceEq, 10);
    const file = inp.files[0];
    const rel = `docs/equipment/guides/${sanitizeFilename(file.name)}`;
    try {
      await readFileAsQueuedUpload(file, rel);
      const eq = data.equipmentGuides[idx];
      eq.filePath = rel;
      eq.format = "PDF";
      eq.sizeBytes = file.size;
      eq.sizeLabel = formatSize(file.size);
      renderAll();
    } catch (err) {
      alert(err.message);
    }
  });

  // Delegated edits for SAR Cases
  sarEditorList.addEventListener("input", (e) => {
    const card = e.target.closest("[data-sar-idx]");
    if (!card || !e.target.dataset.k) return;
    const val = e.target.dataset.k === "caseNumber" ? parseInt(e.target.value, 10) || 1 : e.target.value;
    data.sarCases[parseInt(card.dataset.sarIdx, 10)][e.target.dataset.k] = val;
    markDirty();
  });
  sarEditorList.addEventListener("click", (e) => {
    const delPart = e.target.closest("[data-del-part]");
    if (delPart) {
      const [cIdx, pIdx] = delPart.dataset.delPart.split(":").map(Number);
      data.sarCases[cIdx].parts.splice(pIdx, 1);
      const tot = data.sarCases[cIdx].parts.reduce((s, p) => s + p.sizeBytes, 0);
      data.sarCases[cIdx].sizeLabel = formatSize(tot);
      markDirty();
      renderAll();
      return;
    }
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    const idx = parseInt(btn.closest("[data-sar-idx]").dataset.sarIdx, 10);
    if (btn.dataset.act === "up") moveItem(data.sarCases, idx, -1);
    else if (btn.dataset.act === "down") moveItem(data.sarCases, idx, 1);
    else if (btn.dataset.act === "del" && confirm("Remove this SAR Case Study?")) {
      data.sarCases.splice(idx, 1);
      markDirty();
      renderAll();
    }
  });
  sarEditorList.addEventListener("change", async (e) => {
    const inp = e.target;
    if (!inp.files[0]) return;
    const file = inp.files[0];
    const rel = `docs/sar-cases/${sanitizeFilename(file.name)}`;
    try {
      if (inp.dataset.replaceSar !== undefined) {
        const [cIdx, pIdx] = inp.dataset.replaceSar.split(":").map(Number);
        await readFileAsQueuedUpload(file, rel);
        const part = data.sarCases[cIdx].parts[pIdx];
        part.filePath = rel;
        part.sizeBytes = file.size;
        part.sizeLabel = formatSize(file.size);
        const tot = data.sarCases[cIdx].parts.reduce((s, p) => s + p.sizeBytes, 0);
        data.sarCases[cIdx].sizeLabel = formatSize(tot);
        renderAll();
      } else if (inp.dataset.addPart !== undefined) {
        const cIdx = parseInt(inp.dataset.addPart, 10);
        const c = data.sarCases[cIdx];
        const label = prompt("Label for this PDF part (e.g. Part 3 or Answer):", `Part ${c.parts.length + 1}`);
        if (!label) return;
        await readFileAsQueuedUpload(file, rel);
        c.parts.push({
          id: `${c.id}-p${Date.now()}`,
          label: label.trim(),
          format: "PDF",
          sizeBytes: file.size,
          sizeLabel: formatSize(file.size),
          filePath: rel,
        });
        const tot = c.parts.reduce((s, p) => s + p.sizeBytes, 0);
        c.sizeLabel = formatSize(tot);
        renderAll();
      }
    } catch (err) {
      alert(err.message);
    }
  });

  // Add New Forms toggles & submit handlers
  function wireToggle(btnId, formId, cancelId) {
    const form = document.getElementById(formId);
    document.getElementById(btnId).addEventListener("click", () => form.classList.toggle("hidden"));
    document.getElementById(cancelId).addEventListener("click", () => form.classList.add("hidden"));
  }
  wireToggle("toggleAddCgBtn", "addCgForm", "cancelAddCgBtn");
  wireToggle("toggleAddChkBtn", "addChkForm", "cancelAddChkBtn");
  wireToggle("toggleAddEqBtn", "addEqForm", "cancelAddEqBtn");
  wireToggle("toggleAddSarBtn", "addSarForm", "cancelAddSarBtn");

  document.getElementById("addCgForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const file = document.getElementById("newCgFile").files[0];
    if (!file) return;
    const rel = `docs/clinical-guideline/${sanitizeFilename(file.name)}`;
    try {
      await readFileAsQueuedUpload(file, rel);
      const title = document.getElementById("newCgTitle").value.trim();
      data.clinicalGuidelines.push({
        id: `cg-${Date.now()}`,
        title,
        badge: document.getElementById("newCgBadge").value.trim() || "SOP",
        subtitle: document.getElementById("newCgSub").value.trim(),
        tags: document.getElementById("newCgTags").value.split(",").map((s) => s.trim()).filter(Boolean),
        format: "PDF",
        sizeBytes: file.size,
        sizeLabel: formatSize(file.size),
        filePath: rel,
      });
      e.target.reset();
      e.target.classList.add("hidden");
      renderAll();
    } catch (err) {
      alert(err.message);
    }
  });

  document.getElementById("addChkForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const file = document.getElementById("newChkFile").files[0];
    if (!file) return;
    const rel = `docs/equipment/checklists/${sanitizeFilename(file.name)}`;
    try {
      await readFileAsQueuedUpload(file, rel);
      data.equipmentChecklists.push({
        id: `chk-${Date.now()}`,
        title: document.getElementById("newChkTitle").value.trim(),
        subtitle: document.getElementById("newChkSub").value.trim(),
        kitIcon: document.getElementById("newChkIcon").value,
        pendingChecklist: false,
        tags: ["Checklist", document.getElementById("newChkTitle").value.trim()],
        format: "PDF",
        sizeBytes: file.size,
        sizeLabel: formatSize(file.size),
        filePath: rel,
      });
      e.target.reset();
      e.target.classList.add("hidden");
      renderAll();
    } catch (err) {
      alert(err.message);
    }
  });

  document.getElementById("addEqForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const file = document.getElementById("newEqFile").files[0];
    if (!file) return;
    const rel = `docs/equipment/guides/${sanitizeFilename(file.name)}`;
    try {
      await readFileAsQueuedUpload(file, rel);
      data.equipmentGuides.unshift({
        id: `eq-${Date.now()}`,
        code: document.getElementById("newEqCode").value.trim() || "INFO",
        kind: document.getElementById("newEqKind").value,
        status: document.getElementById("newEqStatus").value,
        title: document.getElementById("newEqTitle").value.trim(),
        summary: document.getElementById("newEqSummary").value.trim(),
        tags: document.getElementById("newEqTags").value.split(",").map((s) => s.trim()).filter(Boolean),
        format: "PDF",
        sizeBytes: file.size,
        sizeLabel: formatSize(file.size),
        filePath: rel,
      });
      e.target.reset();
      e.target.classList.add("hidden");
      renderAll();
    } catch (err) {
      alert(err.message);
    }
  });

  document.getElementById("addSarForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const file = document.getElementById("newSarFile").files[0];
    if (!file) return;
    const rel = `docs/sar-cases/${sanitizeFilename(file.name)}`;
    try {
      await readFileAsQueuedUpload(file, rel);
      const num = parseInt(document.getElementById("newSarNum").value, 10) || data.sarCases.length + 1;
      const title = document.getElementById("newSarTitle").value.trim();
      const topic = document.getElementById("newSarTopic").value.trim();
      const label = document.getElementById("newSarPartLabel").value.trim() || "Case PDF";
      data.sarCases.push({
        id: `sar-case-${Date.now()}`,
        caseNumber: num,
        title,
        topic: topic || "SAR Medical Case",
        summary: document.getElementById("newSarSummary").value.trim(),
        tags: [`SAR Case ${num}`, topic].filter(Boolean),
        sizeLabel: formatSize(file.size),
        parts: [
          {
            id: `sar-p-${Date.now()}`,
            label,
            format: "PDF",
            sizeBytes: file.size,
            sizeLabel: formatSize(file.size),
            filePath: rel,
          },
        ],
      });
      e.target.reset();
      e.target.classList.add("hidden");
      renderAll();
    } catch (err) {
      alert(err.message);
    }
  });

  // Clinical Record link tab
  document.getElementById("applyRecordUrlBtn").addEventListener("click", () => {
    config.clinicalRecordUrl = editRecordUrl.value.trim();
    markDirty();
    alert("Clinical Record URL updated in draft. Click 'Publish to GitHub' or 'Download Updated Files' to save.");
  });
  document.getElementById("testRecordUrlBtn").addEventListener("click", () => {
    const u = editRecordUrl.value.trim();
    if (u) window.open(u, "_blank", "noopener");
    else alert("Please enter a URL first.");
  });

  // GitHub REST API Helpers
  async function ghRequest(url, options = {}) {
    const token = ghToken.value.trim();
    const headers = Object.assign(
      { Accept: "application/vnd.github+json" },
      token ? { Authorization: `Bearer ${token}` } : {},
      options.headers || {}
    );
    const res = await fetch(url, Object.assign({}, options, { headers }));
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`GitHub API ${res.status}: ${errBody}`);
    }
    return res.json();
  }

  function withBasePath(relPath) {
    const base = (ghBasePath.value || "").trim().replace(/^\/+|\/+$/g, "");
    const cleanRel = relPath.replace(/^\/+/, "");
    return base ? `${base}/${cleanRel}` : cleanRel;
  }

  async function githubGetFile(owner, repo, branch, path) {
    const repoPath = withBasePath(path);
    const encoded = repoPath.split("/").map(encodeURIComponent).join("/");
    const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encoded}?ref=${encodeURIComponent(branch)}`;
    const token = ghToken.value.trim();
    const res = await fetch(url, {
      headers: Object.assign(
        { Accept: "application/vnd.github+json" },
        token ? { Authorization: `Bearer ${token}` } : {}
      ),
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Failed reading ${repoPath}: HTTP ${res.status}`);
    return res.json();
  }

  async function githubPutFile(owner, repo, branch, path, base64Content, message) {
    const existing = await githubGetFile(owner, repo, branch, path);
    const repoPath = withBasePath(path);
    const encoded = repoPath.split("/").map(encodeURIComponent).join("/");
    const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encoded}`;
    const body = {
      message,
      content: base64Content,
      branch,
    };
    if (existing && existing.sha) body.sha = existing.sha;
    return ghRequest(url, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  document.getElementById("testConnBtn").addEventListener("click", async () => {
    const owner = ghOwner.value.trim();
    const repo = ghRepo.value.trim();
    if (!owner || !repo || !ghToken.value.trim()) {
      setConnStatus("Enter Owner, Repo, and Token first.", false);
      return;
    }
    saveGhSettings();
    setConnStatus("Testing connection...", true);
    try {
      const info = await ghRequest(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`);
      const canPush = info.permissions && info.permissions.push;
      setConnStatus(canPush ? `Connected to ${info.full_name} (Write access OK)` : `Connected to ${info.full_name} (Read-only token!)`, Boolean(canPush));
    } catch (err) {
      setConnStatus(err.message, false);
    }
  });

  document.getElementById("pullLatestBtn").addEventListener("click", async () => {
    const owner = ghOwner.value.trim();
    const repo = ghRepo.value.trim();
    const branch = ghBranch.value.trim() || "main";
    if (!owner || !repo) {
      setConnStatus("Enter Owner and Repo first.", false);
      return;
    }
    setConnStatus("Fetching data.json & config.js from GitHub...", true);
    try {
      const remoteData = await githubGetFile(owner, repo, branch, "data.json");
      if (remoteData && remoteData.content) {
        data = JSON.parse(base64ToUtf8(remoteData.content));
      }
      const remoteCfg = await githubGetFile(owner, repo, branch, "config.js");
      if (remoteCfg && remoteCfg.content) {
        const cfgText = base64ToUtf8(remoteCfg.content);
        const match = cfgText.match(/clinicalRecordUrl\s*:\s*["']([^"']*)["']/);
        if (match) config.clinicalRecordUrl = match[1];
      }
      pendingUploads.clear();
      dirty = false;
      publishSummary.textContent = "Synced with latest GitHub files.";
      setConnStatus("Pulled latest from GitHub.", true);
      renderAll();
    } catch (err) {
      setConnStatus(err.message, false);
    }
  });

  function buildOutputTexts() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    data.generatedAt = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const jsonText = JSON.stringify(data, null, 2);
    const dataJsText = `window.QUICK_REF_DATA = ${jsonText};\n`;
    const cfgUrl = (editRecordUrl.value.trim() || config.clinicalRecordUrl || "").replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    const configJsText = `// GFS Medical Quick Reference — Site Configuration\nwindow.GFS_CONFIG = {\n  clinicalRecordUrl: "${cfgUrl}",\n};\n`;
    return { jsonText, dataJsText, configJsText };
  }

  function appendLog(line) {
    logPanel.classList.remove("hidden");
    publishLog.textContent += `${line}\n`;
    publishLog.scrollTop = publishLog.scrollHeight;
  }

  publishBtn.addEventListener("click", async () => {
    const owner = ghOwner.value.trim();
    const repo = ghRepo.value.trim();
    const branch = ghBranch.value.trim() || "main";
    const token = ghToken.value.trim();
    if (!owner || !repo || !token) {
      alert("Please fill in GitHub Owner, Repository Name, and Personal Access Token.");
      return;
    }
    saveGhSettings();
    publishBtn.disabled = true;
    publishLog.textContent = "";
    appendLog(`Starting publish to ${owner}/${repo} (${branch})...`);

    try {
      for (const [repoPath, item] of pendingUploads.entries()) {
        appendLog(`Uploading PDF: ${repoPath} (${formatSize(item.sizeBytes)})...`);
        await githubPutFile(owner, repo, branch, repoPath, item.base64, `Upload ${item.fileName} via Admin Editor`);
        appendLog(`  OK: ${repoPath}`);
      }

      const { jsonText, dataJsText, configJsText } = buildOutputTexts();
      appendLog("Updating data.json...");
      await githubPutFile(owner, repo, branch, "data.json", utf8ToBase64(jsonText), "Update data.json via Admin Editor");
      appendLog("Updating data.js...");
      await githubPutFile(owner, repo, branch, "data.js", utf8ToBase64(dataJsText), "Update data.js via Admin Editor");
      appendLog("Updating config.js...");
      await githubPutFile(owner, repo, branch, "config.js", utf8ToBase64(configJsText), "Update config.js via Admin Editor");

      pendingUploads.clear();
      dirty = false;
      publishSummary.textContent = "Published! GitHub Pages will reflect changes in ~1 minute.";
      appendLog("DONE: All changes committed cleanly to GitHub.");
      setConnStatus("Publish succeeded!", true);
      renderAll();
    } catch (err) {
      appendLog(`ERROR: ${err.message}`);
      setConnStatus("Publish failed — check log.", false);
    } finally {
      publishBtn.disabled = false;
    }
  });

  // Offline / Local Download Fallback
  function triggerDownload(filename, text) {
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  document.getElementById("downloadFilesBtn").addEventListener("click", () => {
    const { jsonText, dataJsText, configJsText } = buildOutputTexts();
    triggerDownload("data.json", jsonText);
    setTimeout(() => triggerDownload("data.js", dataJsText), 150);
    setTimeout(() => triggerDownload("config.js", configJsText), 300);
    if (pendingUploads.size > 0) {
      alert(`Downloaded data.json, data.js, and config.js.\nRemember to also copy your ${pendingUploads.size} new PDF file(s) into docs/ if deploying manually.`);
    }
  });

  initGhSettings();
  renderAll();
})();
