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
