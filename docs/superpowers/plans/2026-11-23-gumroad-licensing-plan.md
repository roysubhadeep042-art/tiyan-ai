# Milestone 15: Gumroad License Activation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement Gumroad license key activation (`https://api.gumroad.com/v2/licenses/verify`), local HMAC-signed SQLite caching for offline validation, and UI integration in SettingsTab.

**Architecture:** Add a backend license service in the Electron main process (`src/main/services/licenseService.ts`) that handles Gumroad API verification, HMAC signing, and SQLite storage in `tiyan.db`. Expose IPC handlers (`license:verify`, `license:status`, `license:deactivate`). Update `SettingsTab.tsx` with a License Activation card.

**Tech Stack:** Electron IPC, Node.js `crypto` (HMAC), `sql.js` (SQLite), React, Tailwind CSS, TypeScript.

**Spec:** `docs/superpowers/specs/2026-11-23-gumroad-licensing-design.md`

## Global Constraints
- Product ID or lookup configured securely.
- Offline support via HMAC signature verification against device/app secret.
- Non-blocking asynchronous checks.

## Review Focus
1. **Network Timeout / Offline Launch:** When offline, app must successfully validate cached HMAC signature without throwing network errors.
2. **Invalid License Key:** Clear error message when Gumroad API returns `success: false`.
3. **Re-activation / Incremented Uses:** First activation passes `increment_uses_count=true`, subsequent background checks pass `false`.

---

### Task 1: License Service & HMAC Caching in Main Process

**Files:**
- Create: `src/main/services/licenseService.ts`
- Modify: `src/main/services/memoryService.ts` (add license table if needed)
- Modify: `src/main/index.ts` (add IPC handlers for license)

**Interfaces:**
- Consumes: `memoryService` DB connection
- Produces: `licenseService.verifyLicense(key)`, `licenseService.getCachedStatus()`

- [ ] **Step 1: Create `src/main/services/licenseService.ts` with HMAC signing and Gumroad API verification**

```typescript
import { net } from 'electron'
import { createHmac } from 'crypto'
import { memoryService } from './memoryService'

export interface LicenseRecord {
  licenseKey: string
  productId: string
  email: string
  uses: number
  signature: string
  verifiedAt: string
}

export class LicenseService {
  private secretKey = 'tiyan-ai-desktop-license-secret-2026'

  private computeSignature(key: string, email: string): string {
    return createHmac('sha256', this.secretKey).update(`${key}:${email}`).digest('hex')
  }

  public async verifyAndActivate(licenseKey: string, productId: string = 'tiyan_ai_pro'): Promise<{ success: boolean; data?: any; error?: string }> {
    const cleanKey = (licenseKey || '').trim()
    if (!cleanKey) {
      return { success: false, error: 'License key cannot be empty.' }
    }

    try {
      // Call Gumroad API with increment_uses_count=true for first activation
      const params = new URLSearchParams({
        product_id: productId,
        license_key: cleanKey,
        increment_uses_count: 'true'
      })

      const res = await net.fetch(`https://api.gumroad.com/v2/licenses/verify?${params.toString()}`, {
        method: 'POST'
      })

      const data = await res.json() as any
      if (data && data.success) {
        const purchase = data.purchase || {}
        const email = purchase.email || 'user@tiyan.ai'
        const uses = purchase.uses || 1
        const signature = this.computeSignature(cleanKey, email)

        // Save to SQLite
        memoryService.saveMemory({
          id: 'license_activation_record',
          category: 'approved',
          key: 'gumroad_license',
          value: JSON.stringify({ licenseKey: cleanKey, productId, email, uses, signature, verifiedAt: new Date().toISOString() }),
          updatedAt: new Date().toISOString()
        })

        return { success: true, data: { email, uses, tier: 'Pro' } }
      } else {
        return { success: false, error: data?.message || 'Invalid license key or product ID.' }
      }
    } catch (err: any) {
      // Offline fallback: check cached signature
      const cached = this.getCachedLicense()
      if (cached && cached.licenseKey === cleanKey) {
        return { success: true, data: { email: cached.email, uses: cached.uses, tier: 'Pro (Offline Mode)' } }
      }
      return { success: false, error: `Network error verifying license: ${err.message || err}. Ensure you are online or have activated previously.` }
    }
  }

  public getCachedLicense(): LicenseRecord | null {
    try {
      const memories = memoryService.getMemories()
      const mem = memories.find((m) => m.key === 'gumroad_license')
      if (!mem) return null
      const parsed = JSON.parse(mem.value) as LicenseRecord
      const expectedSig = this.computeSignature(parsed.licenseKey, parsed.email)
      if (parsed.signature === expectedSig) {
        return parsed
      }
    } catch {
      // invalid cache
    }
    return null
  }
}

export const licenseService = new LicenseService()
```

- [ ] **Step 2: Add IPC handlers in `src/main/index.ts`**

```typescript
import { licenseService } from './services/licenseService'

ipcMain.handle('license:verify', async (_, key: string, productId?: string) => {
  return await licenseService.verifyAndActivate(key, productId)
})

ipcMain.handle('license:status', () => {
  const cached = licenseService.getCachedLicense()
  if (!cached) return { active: false }
  return { active: true, email: cached.email, verifiedAt: cached.verifiedAt }
})
```

- [ ] **Step 3: Update `src/preload/index.ts` to expose license bridge**

```typescript
  license: {
    verify: (key: string, productId?: string) => ipcRenderer.invoke('license:verify', key, productId),
    getStatus: () => ipcRenderer.invoke('license:status')
  },
```

- [ ] **Step 4: Build app to verify TypeScript compilation**

Run: `npm run build`
Expected: Success with zero type errors.

- [ ] **Step 5: Commit**

```bash
git add src/main/services/licenseService.ts src/main/index.ts src/preload/index.ts
git commit -m "feat(milestone-15): add licenseService with Gumroad API verification and SQLite HMAC caching"
```

---

### Task 2: Settings UI Integration for License Activation

**Files:**
- Modify: `src/renderer/src/components/SettingsTab.tsx`

- [ ] **Step 1: Add License Activation card to `SettingsTab.tsx`**

Add state for license key, activation status, error/success messages, and check initial status on mount.

- [ ] **Step 2: Build app to verify UI compilation**

Run: `npm run build`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src/renderer/src/components/SettingsTab.tsx
git commit -m "feat(milestone-15): add Gumroad license activation card and status display in SettingsTab"
```
