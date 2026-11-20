# TIYAN AI

**Your Personal AI Companion**

A premium Windows 11 desktop AI assistant built with Electron, React, TypeScript, and Tailwind CSS.

---

## Technology Stack

| Technology | Version | Role |
|------------|---------|------|
| Electron | ^32 | Desktop application shell |
| React | ^18 | UI framework |
| Vite | ^5 | Development server and build tool |
| TypeScript | ^5 | Application language |
| Tailwind CSS | ^3 | Styling |
| Framer Motion | ^11 | Animations |
| electron-vite | ^2 | Electron + Vite integration |

---

## Project Structure

```
D:\Tiyan
│
├── src
│   ├── main              ← Electron main process (Node.js)
│   │   ├── index.ts      ← Window creation, IPC handlers
│   │   └── services      ← AI providers, system tools (future milestones)
│   │
│   ├── preload           ← Preload script (contextBridge API)
│   │   └── index.ts      ← Validated IPC bridge — safe APIs only
│   │
│   ├── renderer          ← React application (browser process)
│   │   ├── index.html    ← HTML entry point
│   │   └── src
│   │       ├── App.tsx           ← Root component
│   │       ├── main.tsx          ← React entry point
│   │       ├── components        ← UI components
│   │       ├── pages             ← Page-level components (future)
│   │       ├── hooks             ← Custom React hooks (future)
│   │       ├── styles            ← Global CSS
│   │       └── assets            ← Static assets
│   │
│   └── shared
│       └── types         ← Types shared between main and renderer
│
├── resources             ← App icons and native assets
├── public                ← Static files for renderer
├── electron.vite.config.ts
├── tailwind.config.js
├── postcss.config.js
├── tsconfig.json
├── tsconfig.main.json
├── tsconfig.preload.json
├── tsconfig.renderer.json
├── .gitignore
├── .env.example
└── README.md
```

---

## Installation

```bash
# Install all dependencies
npm install
```

---

## Commands

### Start development (Electron + hot reload)
```bash
npm run dev
```
This starts the Vite development server and launches the Electron window simultaneously. Changes to renderer code reload instantly.

### Type check all processes
```bash
npm run typecheck
```

### Production build
```bash
npm run build
```
Compiles TypeScript and bundles the application into the `dist/` folder.

### Package for Windows (creates installer)
```bash
npm run preview
```

---

## Security Architecture

TIYAN AI follows Electron security best practices:

- **contextIsolation: true** — renderer and main process are completely separate
- **nodeIntegration: false** — renderer cannot access Node.js APIs directly
- **sandbox: true** — renderer runs in a sandboxed browser environment
- **Preload bridge** — the only communication channel is through a validated `contextBridge` API
- **IPC validation** — all IPC channels are explicitly registered in main; arbitrary calls are rejected
- **No secrets in renderer** — API keys and credentials are handled exclusively in the main process

---

## Environment Configuration

Copy `.env.example` to `.env` and fill in your values:

```bash
copy .env.example .env
```

Never commit `.env` to Git. It is excluded in `.gitignore`.

---

## Milestones

| # | Name | Status |
|---|------|--------|
| 1 | Environment inspection | ✅ Complete |
| 2 | Project initialization | ✅ Complete |
| 3 | Futuristic UI dashboard | ⏳ Pending |
| 4 | Ollama integration | ⏳ Pending |
| 5 | OmniRoute integration | ⏳ Pending |
| 6 | Conversational AI | ⏳ Pending |
| 7 | Speech recognition | ⏳ Pending |
| 8 | Voice synthesis | ⏳ Pending |
| 9 | Desktop automation | ⏳ Pending |
| 10 | Persistent memory | ⏳ Pending |
| 11 | Wake word detection | ⏳ Pending |
| 12 | Advanced integrations | ⏳ Pending |
| 13 | Testing and optimization | ⏳ Pending |
| 14 | Windows installer | ⏳ Pending |
