# Milestone 17: Windows NSIS Installer Verification, Build Exclusions, Icon & Buyer-Ready README Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finalize Milestone 17 by verifying Windows NSIS installer output, ensuring personal `.env`, `.sqlite`, and `omniroute` files are strictly excluded from the build via electron-builder configuration, validating `resources/icon.ico`, and creating a buyer-ready `README.md` for Gumroad distribution.

**Architecture:** Electron desktop build configured via `electron-builder` in `package.json`. Exclusions are guaranteed via builder `files` patterns and `.gitignore`/extra exclusion rules. The buyer-ready README provides clear, professional documentation for installation, provider setup, and license activation.

**Tech Stack:** Electron, Electron-Builder, React 18, TypeScript, Tailwind CSS.

**Spec:** Milestone 17 Requirements (Windows NSIS installer verification, build exclusions, icon.ico verification, buyer-ready README.md).

## Global Constraints

- Strict isolation: Exclude all personal `.env`, `*.sqlite`, `.db`, and local log files from production builds.
- Windows NSIS target must build successfully and produce an installer executable in `release/`.
- `resources/icon.ico` must be valid and correctly referenced in `package.json`.
- README.md must be clear, professional, and tailored for Gumroad customers.

## Review Focus

1. **Sensitive Data Leakage:** Ensure no local `.env` or SQLite database files are bundled in the NSIS installer.
2. **Icon Integrity:** Verify `resources/icon.ico` exists and is properly formatted for Windows desktop branding.
3. **Build Success:** Verify `npm run dist:win` completes cleanly without errors.
4. **README Completeness:** Ensure Gumroad buyers have clear instructions for installation, licensing, and AI provider setup.

---

### Task 1: Verify `resources/icon.ico` and Update `package.json` Build Exclusions

**Files:**
- Check: `resources/icon.ico`
- Modify: `package.json`

**Interfaces:**
- Consumes: Existing electron-builder config in `package.json`.
- Produces: Hardened build configuration ensuring sensitive files are excluded.

- [ ] **Step 1: Check existence and format of `resources/icon.ico`**
```bash
powershell -Command "if (Test-Path 'resources/icon.ico') { Write-Host 'Icon exists' } else { Write-Error 'Icon missing' }"
```

- [ ] **Step 2: Update `package.json` build configuration to explicitly exclude `.env`, `*.sqlite`, and local logs**

Modify `package.json` build property:
```json
    "files": [
      "out/**/*",
      "resources/**/*"
    ],
    "asarUnpack": [
      "resources/**/*"
    ],
    "extraResources": [],
```
And add explicit file filters or ensure `.env`, `*.sqlite`, `*.db`, `logs/` are excluded by electron-builder defaults and explicit overrides.

- [ ] **Step 3: Run type check and verify build configuration syntax**
```bash
npm run typecheck
```
Expected: PASS

- [ ] **Step 4: Commit build hardening and icon verification**
```bash
git add package.json
git commit -m "feat(milestone-17): harden electron-builder exclusions and verify icon configuration"
```

---

### Task 2: Create Buyer-Ready `README.md` for Gumroad Distribution

**Files:**
- Create: `README.md` (or update/verify root `README.md`)

**Interfaces:**
- Consumes: Project features from milestones 1-16.
- Produces: Professional buyer-ready README.md.

- [ ] **Step 1: Write comprehensive README.md in project root**

Create `README.md` covering:
- Introduction & Value Proposition (TIYAN AI Desktop Companion)
- Key Features (Multi-provider AI, Local Memory & RAG, PDF Extraction, Voice STT, Secure License Activation)
- System Requirements (Windows 11 x64)
- Installation via Windows NSIS Installer
- Activating Your Gumroad License Key
- Configuring AI Providers (OpenAI, Anthropic, Ollama, OmniRoute)
- Support & Documentation

- [ ] **Step 2: Verify Markdown formatting and completeness**
Review README.md contents against user requirements.

- [ ] **Step 3: Commit README.md**
```bash
git add README.md
git commit -m "docs(milestone-17): add professional buyer-ready README.md for Gumroad distribution"
```

---

### Task 3: Perform Test Build (`npm run dist:win`) and Verify Output

**Files:**
- Check: `release/` directory output.

**Interfaces:**
- Consumes: Hardened `package.json` and build scripts.
- Produces: Windows NSIS installer executable in `release/`.

- [ ] **Step 1: Run production build and Windows NSIS packaging**
```bash
npm run dist:win
```

- [ ] **Step 2: Verify installer artifact exists in `release/`**
```powershell
powershell -Command "Get-ChildItem -Path 'release' -Filter '*.exe'"
```
Expected: List of generated installer `.exe` files.

- [ ] **Step 3: Final Commit for Milestone 17 Completion**
```bash
git add release/.gitignore
git commit -m "release(milestone-17): finalize Windows NSIS build verification and release artifacts"
```
