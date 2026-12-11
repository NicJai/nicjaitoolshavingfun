# GFS Medical Quick Reference (GitHub Pages Draft)

A clean, Notion-inspired static web portal for quickly locating GFS internal medical references across 4 main sections:

1. **Clinical Guideline** — ACMO Clinical Guidelines, Drug Uses (7C Procedures), IV Lines & Fluid Therapy (MM54), IV Protocol Implementation Plan
2. **Equipment** — Kit Checklists (`Jump Kit`, `MRB`, `Trauma Kit`, `Drug Kit`) + Active Equipment Notices & User Guides
3. **SAR Case Studies** — Operational SAR Medical Cases 1–10
4. **Clinical Record** — Direct external jump button to your **GFS Clinical Record** project

---

## 1. Set Your "GFS Clinical Record" Link

Open `config.js` and paste your URL inside `clinicalRecordUrl`:

```js
window.GFS_CONFIG = {
  clinicalRecordUrl: "https://your-username.github.io/gfs-clinical-record/",
};
```

*(If left empty, clicking **CLINICAL RECORD** lets you paste & test a URL right in the browser.)*

---

## 2. Publish as a Draft GitHub Pages Site

All files inside `gfs-medical-quick-ref/` total ~37 MB (every file is well under GitHub's 100 MB limit), and `.nojekyll` is already included.

### Option A — Upload via GitHub Web UI (Easiest)
1. Create a new repository on GitHub (e.g. `gfs-medical-quick-ref`).
2. Click **Add file → Upload files**, and drag the **contents inside** `gfs-medical-quick-ref/` (`index.html`, `styles.css`, `app.js`, `config.js`, `data.js`, `data.json`, `.nojekyll`, `docs/`) into the repo root.
3. Go to **Settings → Pages**.
4. Under **Build and deployment**, set **Source** = `Deploy from a branch`, **Branch** = `main` / `/ (root)`, then click **Save**.
5. Wait ~1 minute and open `https://<your-username>.github.io/gfs-medical-quick-ref/`.

### Option B — Push via Git CLI
```bash
cd gfs-medical-quick-ref
git init -b main
git add .
git commit -m "Initial GFS Medical Quick Reference draft"
git remote add origin https://github.com/<your-username>/gfs-medical-quick-ref.git
git push -u origin main
```

> **Security Note:** On GitHub Free accounts, GitHub Pages sites are **publicly accessible**. Before sharing or keeping internal SOPs/cases online, either use **GitHub Enterprise / Private Pages**, put **Cloudflare Access** in front, or deploy to your internal GFS server.

---

## 3. Editing Content Directly in Your Browser (`admin.html`)

You do **not** need code or an assistant to update the portal later. Once published on GitHub Pages, open:

`https://<your-username>.github.io/<your-repo>/admin.html` (or click **Edit Content (Admin)** in the footer).

1. On GitHub, create a **Fine-Grained Personal Access Token** restricted **only** to this repository with **Contents: Read and write**.
2. Paste your token into `admin.html` (stored locally in your browser only — never pushed to GitHub).
3. Add/edit/reorder/delete cards, upload new PDFs, or update the **GFS Clinical Record** URL, then click **Publish to GitHub**. GitHub Pages updates automatically in ~1 minute.

*(Alternatively, for local/offline edits, run `python3 gfs-medical-quick-ref/scripts/build_site.py` after updating files.)*
