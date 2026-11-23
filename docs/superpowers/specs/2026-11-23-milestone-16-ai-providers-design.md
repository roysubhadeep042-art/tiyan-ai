# Milestone 16 Design: User-Facing Primary & Fallback AI Provider Settings

## 1. Intent & Why
To empower end users with complete control over their AI experience without editing code or config files. Milestone 16 introduces user-facing configuration for **Primary AI Provider & Model**, **Fallback AI Provider & Model**, and **Direct Cloud API Keys** (Anthropic, OpenAI, Google Gemini) alongside Ollama and OmniRoute, backed by robust automatic failover and visual toast notifications.

## 2. Goals & Non-Goals
### Goals
- **Primary & Fallback Selection**: Add intuitive UI controls in `SettingsTab` and `ModelsTab` to choose primary and fallback providers (`ollama`, `omniroute`, `anthropic`, `openai`, `gemini`) and their respective models.
- **Direct Cloud API Key Management**: Securely store and manage API keys for Anthropic, OpenAI, and Google Gemini alongside OmniRoute in SQLite/memory.
- **Automatic Failover Engine**: In `AIProviderManager`, if the primary provider fails (timeout, network error, HTTP 5xx/401), automatically retry/failover to the configured fallback provider and model.
- **Visual Failover Toast**: Show a clear status toast/badge in the chat UI when a failover event occurs.
- **Persistence**: Persist provider settings to `AppSettings` state and local storage.

### Non-Goals
- Changing core Electron security policies.
- Modifying offline HMAC Gumroad license verification (already established in Milestone 15).

## 3. Approaches Considered
1. **OmniRoute-Only Gateway**: Keep all cloud traffic routed strictly through OmniRoute gateway. *(Rejected: user specifically requested support for direct cloud API keys alongside local Ollama and OmniRoute).*
2. **Fixed Fallback Chain**: Hardcode Ollama as fallback for OmniRoute. *(Rejected: users want flexible provider pairing where either can be primary or fallback).*
3. **Flexible Primary/Fallback Pairing with Direct Cloud APIs (Selected)**: Allow configuring any provider as primary and any as fallback, with support for direct API keys and automatic failover with visual toast notification.

## 4. Key Architectural Changes
- **`src/shared/types/dashboard.ts`**: Update `AppSettings` type with `primaryProvider`, `primaryModel`, `fallbackProvider`, `fallbackModel`, `anthropicApiKey`, `openaiApiKey`, `geminiApiKey`.
- **`src/main/services/aiProvider.ts`**: Implement intelligent failover logic in `chatStream` and manage direct API keys for Anthropic, OpenAI, and Gemini.
- **`src/renderer/src/components/ModelsTab.tsx`**: Add dedicated UI sections for Primary Provider/Model selection, Fallback Provider/Model selection, and direct API keys.
- **`src/renderer/src/components/SettingsTab.tsx`**: Add direct API key input fields and failover preferences.
- **`src/renderer/src/components/ChatTab.tsx`**: Display visual failover toast when fallback is triggered.
