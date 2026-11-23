# User-Facing Primary & Fallback AI Provider Settings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement user-facing primary and fallback AI provider/model settings, direct cloud API key management (Anthropic, OpenAI, Gemini), and automatic failover with visual toast notifications in TIYAN AI.

**Architecture:** Extend `AppSettings` and `AIProviderManager` to support primary and fallback provider/model pairing, direct cloud API keys, and intelligent failover with toast notification triggers. Update `SettingsTab` and `ModelsTab` UI to provide full configuration controls.

**Tech Stack:** Electron (Node.js main process, IPC bridge), React 18, TypeScript, Tailwind CSS, Framer Motion.

**Spec:** `docs/superpowers/specs/2026-11-23-milestone-16-ai-providers-design.md`

## Global Constraints
- Electron security best practices: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.
- Type safety across main, preload, and renderer processes.
- Persistent configuration across restarts.

## Review Focus
1. **API Key Security**: Direct API keys (Anthropic, OpenAI, Gemini) must be handled securely in main process and persisted correctly.
2. **Failover Resilience**: If primary provider times out or returns HTTP 5xx/401, automatic failover to fallback provider must execute seamlessly without crashing chat stream.
3. **UI State Synchronization**: Settings updated in `ModelsTab` and `SettingsTab` must correctly sync with main process `AIProviderManager`.

---

## Task 1: Type Definitions & IPC Bridge for Primary/Fallback & Cloud API Keys

**Files:**
- Modify: `src/shared/types/dashboard.ts`
- Modify: `src/preload/index.ts`
- Modify: `src/main/index.ts`

**Interfaces:**
- Consumes: Existing `AppSettings` interface.
- Produces: Updated `AppSettings` with `primaryProvider`, `primaryModel`, `fallbackProvider`, `fallbackModel`, `anthropicApiKey`, `openaiApiKey`, `geminiApiKey`.

- [ ] **Step 1: Update `AppSettings` in `src/shared/types/dashboard.ts`**

Add properties for primary/fallback provider/model and direct cloud API keys.

- [ ] **Step 2: Update Preload bridge in `src/preload/index.ts`**

Expose IPC methods for setting/getting direct cloud API keys (`setApiKey`, `getKey`) and provider configuration.

- [ ] **Step 3: Update Main IPC Handlers in `src/main/index.ts`**

Register IPC handlers for cloud API keys and provider management.

- [ ] **Step 4: Typecheck and Verify**

Run: `npm run typecheck`
Expected: PASS

---

## Task 2: AIProviderManager Failover & Direct Cloud API Support

**Files:**
- Modify: `src/main/services/aiProvider.ts`

**Interfaces:**
- Consumes: Updated `AppSettings` and IPC bridge.
- Produces: Resilient `chatStream` with automatic failover and multi-provider support (Ollama, OmniRoute, Anthropic, OpenAI, Gemini).

- [ ] **Step 1: Add API key managers for Anthropic, OpenAI, and Gemini in `AIProviderManager`**

Support initializing from `.env` or secure storage.

- [ ] **Step 2: Implement automatic failover logic in `chatStream`**

If primary provider throws an error or fails, attempt fallback provider and model, emitting a failover event.

- [ ] **Step 3: Typecheck and Verify**

Run: `npm run typecheck:main`
Expected: PASS

---

## Task 3: UI Updates in ModelsTab and SettingsTab

**Files:**
- Modify: `src/renderer/src/components/ModelsTab.tsx`
- Modify: `src/renderer/src/components/SettingsTab.tsx`
- Modify: `src/renderer/src/components/ChatTab.tsx`

**Interfaces:**
- Consumes: Updated `AppSettings` and window API bridge.
- Produces: Fully interactive UI for primary/fallback provider selection, model configuration, direct cloud API key inputs, and visual failover toasts.

- [ ] **Step 1: Update `ModelsTab.tsx` with Primary & Fallback Selector cards**

Allow users to select primary provider/model and fallback provider/model.

- [ ] `SettingsTab.tsx` with secure inputs for Anthropic, OpenAI, and Gemini API keys.
- [ ] `ChatTab.tsx` with visual failover toast notification when fallback is triggered.

- [ ] **Step 3: Typecheck and Verify**

Run: `npm run typecheck`
Expected: PASS

---

## Task 4: End-to-End Build and Verification

**Files:**
- Test: Build application

- [ ] **Step 1: Run full typecheck**

Run: `npm run typecheck`
Expected: PASS

- [ ] **Step 2: Build project**

Run: `npm run build`
Expected: PASS
