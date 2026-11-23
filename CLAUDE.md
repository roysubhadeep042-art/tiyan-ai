# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands
- **Build / Dev**: `npm run dev` (starts Electron with hot reload)
- **Production Build**: `npm run build`
- **Package for Windows**: `npm run dist:win` (or `npm run build:win`)
- **Type Check**: 
  - All processes: `npm run typecheck`
  - Main process: `npm run typecheck:main`
  - Preload script: `npm run typecheck:preload`
  - Renderer UI: `npm run typecheck:renderer`

## High-Level Architecture & Structure
TIYAN AI is a Windows 11 desktop AI assistant built on **Electron**, **React 18**, **TypeScript**, and **Tailwind CSS**.

```
D:\Tiyan
├── src
│   ├── main              ← Electron main process (Node.js backend, AI providers, tools, DB)
│   │   ├── index.ts      ← Window creation, IPC handlers
│   │   └── services      ← aiProvider, desktopTools, memoryService, licenseService, voiceService
│   ├── preload           ← Preload script (contextBridge secure bridge)
│   │   └── index.ts      ← Validated IPC API exposed to renderer
│   ├── renderer          ← React 18 browser UI
│   │   └── src
│   │       ├── App.tsx           ← Main navigation & state container
│   │       ├── components        ← UI tabs (ChatTab, VoiceTab, DashboardTab, MemoryTab, ModelsTab, StatusTab, SettingsTab, HistoryTab)
│   │       └── styles            ← Tailwind / globals.css
│   └── shared            ← TypeScript types shared between main, preload, and renderer
```

### Key Security Principles
- Strict Electron hardening: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.
- Secure IPC bridging via `contextBridge` in `src/preload/index.ts`.
- No direct Node.js access in renderer; API calls and system tools run in the Electron main process (`src/main/services/`).
