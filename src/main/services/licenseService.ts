import { net } from 'electron'
import { createHmac } from 'crypto'
import os from 'os'
import { memoryService } from './memoryService'

export interface LicenseRecord {
  licenseKey: string
  instanceId: string
  productId: string
  email: string
  status: string
  signature: string
  verifiedAt: string
  testMode?: boolean
}

export class LicenseService {
  private secretKey = 'tiyan-ai-desktop-license-secret-2026'
  public static readonly DODO_PRODUCT_ID = 'pdt_0NsdQshlK53MIzmJfFNL'
  private static readonly ALLOWED_PRODUCT_IDS = new Set([
    'pdt_0NsdQshlK53MIzmJfFNL',
    'pdt_0NsdQshlK53MIZsmJfFNL'
  ])

  private computeSignature(key: string, email: string, instanceId: string): string {
    return createHmac('sha256', this.secretKey).update(`${key}:${email}:${instanceId}`).digest('hex')
  }

  public async verifyAndActivate(
    licenseKey: string,
    productId: string = LicenseService.DODO_PRODUCT_ID,
    testMode: boolean = false
  ): Promise<{ success: boolean; data?: any; error?: string }> {
    const cleanKey = (licenseKey || '').trim()
    if (!cleanKey) {
      return { success: false, error: 'License key cannot be empty.' }
    }

    const hostName = os.hostname() || 'windows-pc'
    const baseUrl = testMode ? 'https://test.dodopayments.com' : 'https://live.dodopayments.com'

    try {
      // 1. Initial Activation via Dodo Payments API
      const res = await net.fetch(`${baseUrl}/licenses/activate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          license_key: cleanKey,
          name: hostName
        })
      })

      const data = (await res.json()) as any

      if (res.ok && data) {
        // Dodo returns license object or product info
        const returnedProductId = data.product?.product_id || data.product_id || productId
        const instanceId = data.license_key_instance_id || data.instance_id || `inst_${Date.now()}`
        const email = data.customer?.email || data.email || 'user@tiyan.ai'
        const status = data.status || 'active'

        // Validate product ID matches expected DODO_PRODUCT_ID (unless in testMode)
        if (!testMode && returnedProductId && !LicenseService.ALLOWED_PRODUCT_IDS.has(returnedProductId)) {
          return {
            success: false,
            error: `Product ID mismatch. Expected ${LicenseService.DODO_PRODUCT_ID}, got ${returnedProductId}.`
          }
        }

        const signature = this.computeSignature(cleanKey, email, instanceId)

        // Save to SQLite via memoryService
        memoryService.saveMemory({
          id: 'license_activation_record',
          category: 'approved',
          key: 'dodo_license',
          value: JSON.stringify({
            licenseKey: cleanKey,
            instanceId,
            productId: returnedProductId,
            email,
            status,
            signature,
            verifiedAt: new Date().toISOString(),
            testMode
          }),
          updatedAt: new Date().toISOString()
        })

        return {
          success: true,
          data: {
            email,
            instanceId,
            productId: returnedProductId,
            tier: 'Pro',
            status
          }
        }
      } else {
        return {
          success: false,
          error: data?.message || data?.error || 'Invalid Dodo Payments license key.'
        }
      }
    } catch (err: any) {
      // Offline fallback: check cached signature
      const cached = this.getCachedLicense()
      if (cached && cached.licenseKey === cleanKey) {
        return {
          success: true,
          data: {
            email: cached.email,
            instanceId: cached.instanceId,
            productId: cached.productId,
            tier: 'Pro (Offline Mode)',
            status: cached.status
          }
        }
      }
      return {
        success: false,
        error: `Network error verifying Dodo license: ${err.message || err}. Ensure you are online or have activated previously.`
      }
    }
  }

  public async validateCachedLicense(): Promise<boolean> {
    const cached = this.getCachedLicense()
    if (!cached) return false

    const baseUrl = cached.testMode ? 'https://test.dodopayments.com' : 'https://live.dodopayments.com'
    try {
      const res = await net.fetch(`${baseUrl}/licenses/validate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          license_key: cached.licenseKey,
          license_key_instance_id: cached.instanceId
        })
      })
      const data = (await res.json()) as any
      if (res.ok && data && (data.valid || data.status === 'active')) {
        return true
      }
    } catch {
      // Network unreachable; offline fallback remains valid if signature matches
    }
    return !!cached
  }

  public getCachedLicense(): LicenseRecord | null {
    try {
      const memories = memoryService.getMemories()
      const mem = memories.find((m) => m.key === 'dodo_license')
      if (!mem) return null
      const parsed = JSON.parse(mem.value) as LicenseRecord
      const expectedSig = this.computeSignature(parsed.licenseKey, parsed.email, parsed.instanceId)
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
