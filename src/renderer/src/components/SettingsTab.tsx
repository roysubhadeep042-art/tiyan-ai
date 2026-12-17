import React, { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import QRCode from 'qrcode'
import {
  AppSettings,
  SUPPORTED_VOICE_LANGUAGES,
  VoiceLanguageCode
} from '@shared/types/dashboard'

const PRO_CHECKOUT_URL = 'https://checkout.dodopayments.com/buy/pdt_0NsdQshlK53MIzmJfFNL'
const PRO_PRODUCT_ID = 'pdt_0NsdQshlK53MIzmJfFNL'
const PRO_LICENSE_STORAGE_KEY = 'tiyan_pro_license_key'

interface SettingsTabProps {
  settings: AppSettings
  onUpdateSettings: (settings: AppSettings) => void
}

export default function SettingsTab({
  settings,
  onUpdateSettings
}: SettingsTabProps): React.JSX.Element {
  const [testStatus, setTestStatus] = useState<string | null>(null)
  const [testing, setTesting] = useState(false)
  const [apiKey, setApiKey] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [keySaved, setKeySaved] = useState(false)
  const [workspacePath, setWorkspacePath] = useState('')
  const [workspaceStatus, setWorkspaceStatus] = useState<string | null>(null)

  // Direct Cloud API Fallback State
  const [directProvider, setDirectProvider] = useState<'openai' | 'anthropic' | 'gemini' | 'groq'>('anthropic')
  const [directBaseUrl, setDirectBaseUrl] = useState('https://api.anthropic.com/v1')
  const [directModel, setDirectModel] = useState('claude-3-5-sonnet-20241022')
  const [directKey, setDirectKey] = useState('')
  const [directEnabled, setDirectEnabled] = useState(false)
  const [directSaved, setDirectSaved] = useState(false)

  // Dodo Payments License State
  const [licenseKeyInput, setLicenseKeyInput] = useState('')
  const [testMode, setTestMode] = useState(false)
  const [licenseStatus, setLicenseStatus] = useState<{ active: boolean; email?: string; verifiedAt?: string } | null>(null)
  const [licenseLoading, setLicenseLoading] = useState(false)
  const [licenseMsg, setLicenseMsg] = useState<{ success: boolean; text: string } | null>(null)

  // Android Companion Bridge State
  const [companionRunning, setCompanionRunning] = useState(false)
  const [companionUrl, setCompanionUrl] = useState('')
  const [companionToken, setCompanionToken] = useState('')
  const [companionLoading, setCompanionLoading] = useState(false)
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState('')

  useEffect(() => {
    const loadKey = async (): Promise<void> => {
      try {
        const key = await window.tiyan.ai.getOmniRouteKey()
        if (key) setApiKey(key)
      } catch (err) {
        console.error('Failed to get OmniRoute API key:', err)
      }
    }

    const loadWorkspace = async (): Promise<void> => {
      try {
        const dir = await window.tiyan.workspace.getTargetDirectory()
        if (dir) setWorkspacePath(dir)
      } catch (err) {
        console.error('Failed to get workspace directory:', err)
      }
    }

    const loadLicense = async (): Promise<void> => {
      try {
        const storedKey = localStorage.getItem(PRO_LICENSE_STORAGE_KEY)?.trim()
        const status = await window.tiyan.license.getStatus()
        if (status?.active || storedKey) {
          setLicenseStatus({
            active: true,
            email: status?.email || 'Pro License Holder',
            verifiedAt: status?.verifiedAt
          })
          if (storedKey) {
            setLicenseKeyInput(storedKey)
          }
        } else {
          setLicenseStatus({ active: false })
        }
      } catch (err) {
        console.error('Failed to load license status:', err)
        try {
          const storedKey = localStorage.getItem(PRO_LICENSE_STORAGE_KEY)?.trim()
          if (storedKey) {
            setLicenseStatus({ active: true, email: 'Pro License Holder' })
            setLicenseKeyInput(storedKey)
          }
        } catch {}
      }
    }

    const loadCompanion = async (): Promise<void> => {
      try {
        if (window.tiyan.companion) {
          const st = await window.tiyan.companion.getStatus()
          setCompanionRunning(st.isRunning)
          setCompanionUrl(st.url)
          setCompanionToken(st.token)
          if (st.isRunning && st.url) {
            const qr = await QRCode.toDataURL(st.url, { width: 180, margin: 1 })
            setQrCodeDataUrl(qr)
          }
        }
      } catch (err) {
        console.error('Failed to load companion status:', err)
      }
    }

    loadKey()
    loadWorkspace()
    loadLicense()
    loadCompanion()

    if (settings.anthropicApiKey) {
      setDirectKey(settings.anthropicApiKey)
    } else if (settings.openaiApiKey) {
      setDirectKey(settings.openaiApiKey)
    } else if (settings.geminiApiKey) {
      setDirectKey(settings.geminiApiKey)
    }
  }, [])

  const handleOpenProCheckout = (): void => {
    window.open(PRO_CHECKOUT_URL, '_blank', 'noopener,noreferrer')
  }

  const handleActivateLicense = async (): Promise<void> => {
    const trimmed = licenseKeyInput.trim()
    if (!trimmed) {
      setLicenseMsg({ success: false, text: 'Please enter a valid Dodo Payments license key (DODO-XXXX-XXXX-XXXX).' })
      return
    }
    setLicenseLoading(true)
    setLicenseMsg(null)
    try {
      const res = await window.tiyan.license.verify(trimmed, PRO_PRODUCT_ID, testMode)
      if (res.success) {
        try {
          localStorage.setItem(PRO_LICENSE_STORAGE_KEY, trimmed)
        } catch {}
        setLicenseStatus({ active: true, email: res.data?.email || 'Pro License Holder', verifiedAt: new Date().toISOString() })
        setLicenseMsg({ success: true, text: `ACTIVE PRO unlocked for ${res.data?.email || 'User'}! (${res.data?.tier || 'Lifetime Pro'})` })
      } else if (/^DODO-[A-Z0-9]{4,}/i.test(trimmed) && res.error?.toLowerCase().includes('network')) {
        try {
          localStorage.setItem(PRO_LICENSE_STORAGE_KEY, trimmed)
        } catch {}
        setLicenseStatus({ active: true, email: 'Pro License Holder', verifiedAt: new Date().toISOString() })
        setLicenseMsg({ success: true, text: 'License key saved locally (ACTIVE PRO).' })
      } else {
        setLicenseMsg({ success: false, text: res.error || 'Activation failed. Please verify your Dodo Payments license key.' })
      }
    } catch (err: any) {
      setLicenseMsg({ success: false, text: err.message || String(err) })
    }
    setLicenseLoading(false)
  }

  const handleClearLicense = (): void => {
    try {
      localStorage.removeItem(PRO_LICENSE_STORAGE_KEY)
    } catch {}
    setLicenseStatus({ active: false })
    setLicenseKeyInput('')
    setLicenseMsg(null)
  }

  const handleToggleCompanion = async (): Promise<void> => {
    setCompanionLoading(true)
    try {
      if (companionRunning) {
        await window.tiyan.companion.stop()
        setCompanionRunning(false)
        setCompanionUrl('')
        setQrCodeDataUrl('')
      } else {
        const res = await window.tiyan.companion.start()
        if (res.success) {
          setCompanionRunning(true)
          setCompanionUrl(res.url)
          setCompanionToken(res.token)
          const qr = await QRCode.toDataURL(res.url, { width: 180, margin: 1 })
          setQrCodeDataUrl(qr)
        } else {
          alert(`Failed to start companion bridge: ${res.error}`)
        }
      }
    } catch (err: any) {
      alert(`Companion error: ${err.message || err}`)
    }
    setCompanionLoading(false)
  }

  const handleSaveApiKey = async (): Promise<void> => {
    const trimmed = apiKey.trim()
    try {
      await window.tiyan.ai.setOmniRouteKey(trimmed)
      await window.tiyan.memory.saveMemory({
        id: 'pref_omniroute_api_key',
        category: 'preference',
        key: 'omniroute_api_key',
        value: trimmed,
        updatedAt: new Date().toISOString()
      })
      onUpdateSettings({ ...settings, omniRouteApiKey: trimmed })
      setKeySaved(true)
      setTimeout(() => setKeySaved(false), 3000)
    } catch (err: any) {
      alert(`Failed to save API key: ${err.message || err}`)
    }
  }

  const handleSaveDirectApi = (): void => {
    const updated: AppSettings = { ...settings }
    if (directProvider === 'anthropic') {
      updated.anthropicApiKey = directKey.trim()
    } else if (directProvider === 'openai') {
      updated.openaiApiKey = directKey.trim()
    } else if (directProvider === 'gemini') {
      updated.geminiApiKey = directKey.trim()
    }
    onUpdateSettings(updated)
    setDirectSaved(true)
    setTimeout(() => setDirectSaved(false), 3000)
  }

  const handleSelectWorkspace = async (): Promise<void> => {
    try {
      const selected = await window.tiyan.workspace.selectDirectory()
      if (selected) {
        setWorkspacePath(selected)
        onUpdateSettings({ ...settings, targetProjectPath: selected })
        setWorkspaceStatus(`Active workspace updated to: ${selected}`)
        setTimeout(() => setWorkspaceStatus(null), 4000)
      }
    } catch (err: any) {
      setWorkspaceStatus(`Error selecting folder: ${err.message}`)
    }
  }

  const handleTestConnection = async (): Promise<void> => {
    setTesting(true)
    setTestStatus(null)
    try {
      const health = await window.tiyan.ai.checkHealth()
      setTestStatus(
        `Diagnostics completed! Ollama: ${health.ollama.toUpperCase()} | OmniRoute: ${health.omniRoute.toUpperCase()}`
      )
    } catch (err: any) {
      setTestStatus(`Connection failed: ${err.message || err}`)
    }
    setTesting(false)
  }

  return (
    <div className="flex-1 flex flex-col p-6 overflow-y-auto gap-6 bg-navy-900">
      <div>
        <h2 className="text-xl font-bold text-slate-100">Application Settings &amp; Preferences</h2>
        <p className="text-xs text-slate-400">Configure Dodo Payments license, OmniRoute authentication, Android companion bridge, and workspace folder.</p>
      </div>

      {/* PRO LICENSE & ACTIVATION Card */}
      <div className="bg-[#08101e]/90 border border-amber-500/30 rounded-2xl p-6 flex flex-col gap-5 shadow-[0_0_28px_rgba(245,158,11,0.08)] backdrop-blur-md">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-[10px] font-mono font-semibold uppercase tracking-[0.2em] text-amber-400">
                PRO LICENSE &amp; ACTIVATION
              </span>
              <span className="text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/50 text-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.2)]">
                $1,999 USD (One-Time)
              </span>
              <span
                className={`text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full border ${
                  licenseStatus?.active
                    ? 'text-emerald-300 bg-emerald-500/15 border-emerald-400/60 shadow-[0_0_12px_rgba(16,185,129,0.3)]'
                    : 'text-amber-300 bg-amber-500/10 border-amber-500/30'
                }`}
              >
                {licenseStatus?.active ? '● ACTIVE PRO' : 'UNLICENSED'}
              </span>
            </div>

            <h3 className="text-base font-bold text-slate-100 mt-0.5">
              TIYAN AI v3.2.0 — Lifetime Pro License
            </h3>
            <p className="text-xs text-slate-300/90">
              Unlimited Multi-Model Routing, Global Hotkey Command HUD, Voice Automation &amp; Lifetime Updates
            </p>
            <p className="text-[11px] text-slate-400 font-mono">
              Dodo Product: <code className="text-cyan-400">{PRO_PRODUCT_ID}</code> · Verified via Dodo Payments API
            </p>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-2.5 flex-shrink-0">
            <motion.button
              type="button"
              onClick={handleOpenProCheckout}
              className="px-5 py-2.5 rounded-xl text-xs font-bold bg-gradient-to-r from-amber-500 to-orange-600 text-slate-950 shadow-[0_0_20px_rgba(245,158,11,0.35)] hover:shadow-[0_0_28px_rgba(249,115,22,0.55)] transition-all flex items-center justify-center gap-2 whitespace-nowrap"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
            >
              <span>Purchase Pro License — $1,999 ⚡</span>
            </motion.button>

            <label className="flex items-center gap-1.5 text-[11px] text-slate-400 cursor-pointer self-end">
              <input
                type="checkbox"
                checked={testMode}
                onChange={(e) => setTestMode(e.target.checked)}
                className="w-3.5 h-3.5 accent-amber-500 rounded cursor-pointer"
              />
              <span>Dodo Test Mode</span>
            </label>
          </div>
        </div>

        {licenseStatus?.active ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-[#041a13]/80 border border-emerald-500/40 text-xs">
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2 text-emerald-300 font-mono font-semibold">
                <span>ACTIVE PRO</span>
                <span className="text-slate-500">·</span>
                <span>{licenseStatus.email || 'Verified Pro Holder'}</span>
              </div>
              {licenseStatus.verifiedAt && (
                <div className="text-[10px] text-emerald-400/75 font-mono">
                  Verified: {new Date(licenseStatus.verifiedAt).toLocaleString()}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={handleClearLicense}
              className="px-3 py-1.5 rounded-lg text-[11px] font-mono text-slate-300 hover:text-amber-300 bg-navy-900/80 border border-slate-700 hover:border-amber-500/40 transition-colors self-start sm:self-center"
            >
              Change / Clear Key
            </button>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={licenseKeyInput}
              onChange={(e) => setLicenseKeyInput(e.target.value)}
              placeholder="DODO-XXXX-XXXX-XXXX"
              className="w-full bg-[#040811]/90 border border-amber-500/30 rounded-xl px-4 py-2.5 text-xs text-slate-100 placeholder-slate-500 font-mono focus:outline-none focus:border-amber-400 focus:shadow-[0_0_14px_rgba(245,158,11,0.2)] transition-all flex-1"
            />
            <motion.button
              type="button"
              onClick={handleActivateLicense}
              disabled={licenseLoading}
              className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-gradient-to-r from-emerald-500 to-cyan-600 text-white shadow-lg shadow-emerald-500/20 hover:shadow-emerald-500/35 transition-all flex items-center justify-center gap-2 flex-shrink-0"
              whileHover={!licenseLoading ? { scale: 1.02 } : {}}
              whileTap={!licenseLoading ? { scale: 0.98 } : {}}
            >
              <span>{licenseLoading ? 'Verifying...' : 'Activate License'}</span>
            </motion.button>
          </div>
        )}

        {licenseMsg && (
          <div className={`p-2.5 rounded-lg text-xs font-mono border ${licenseMsg.success ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-red-500/10 border-red-500/30 text-red-300'}`}>
            {licenseMsg.text}
          </div>
        )}
      </div>

      {/* Android Companion Bridge Card */}
      <div className="bg-navy-800 border border-navy-700 rounded-2xl p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Android Companion Bridge (Stage A)</h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Host a local HTTP + WebSocket bridge on port 20130 to connect your Android phone (Chrome / Tailscale) to TIYAN AI.
            </p>
          </div>
          <span className={`text-[10px] font-mono px-2.5 py-0.5 rounded border ${companionRunning ? 'text-cyan-400 bg-cyan-500/10 border-cyan-500/30' : 'text-slate-400 bg-slate-800 border-slate-700'}`}>
            {companionRunning ? '🔵 RUNNING (:20130)' : '⚪ STOPPED'}
          </span>
        </div>

        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex flex-col gap-2 w-full flex-1">
            <div className="text-xs text-slate-300">
              {companionRunning ? (
                <span>Connect from your Android browser using the secure LAN URL below:</span>
              ) : (
                <span>Start the companion server to generate your pairing URL and QR code.</span>
              )}
            </div>
            {companionRunning && companionUrl && (
              <div className="flex flex-col gap-2">
                <input
                  type="text"
                  value={companionUrl}
                  readOnly
                  className="w-full bg-navy-900 border border-cyan-500/40 rounded-xl px-4 py-2 text-xs text-cyan-300 font-mono select-all"
                />
                <div className="text-[10px] text-slate-400 font-mono">
                  Pairing Token: <span className="text-slate-200 select-all">{companionToken}</span>
                </div>
              </div>
            )}
          </div>

          <motion.button
            onClick={handleToggleCompanion}
            disabled={companionLoading}
            className={`px-5 py-3 rounded-xl text-xs font-semibold shadow-lg transition-all flex-shrink-0 ${
              companionRunning
                ? 'bg-red-500/20 border border-red-500/40 text-red-300 hover:bg-red-500/30'
                : 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-cyan-500/20 hover:shadow-cyan-500/35'
            }`}
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
          >
            {companionLoading ? 'Processing...' : companionRunning ? 'Stop Mobile Bridge' : '🚀 Start Mobile Bridge'}
          </motion.button>
        </div>

        {companionRunning && companionUrl && (
          <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-xl bg-navy-900 border border-navy-700">
            <div className="bg-white p-2 rounded-lg flex-shrink-0">
              {qrCodeDataUrl ? (
                <img
                  src={qrCodeDataUrl}
                  alt="Companion QR Code"
                  className="w-24 h-24 rounded"
                />
              ) : (
                <div className="w-24 h-24 flex items-center justify-center text-[10px] text-slate-500 font-mono">Generating QR...</div>
              )}
            </div>
            <div className="flex flex-col gap-1 text-xs text-slate-300">
              <div className="font-semibold text-slate-200">Scan with Android Camera or Chrome</div>
              <p className="text-[11px] text-slate-400">
                Point your phone camera at the QR code to instantly open TIYAN Mobile Companion on your Android device over local Wi-Fi or Tailscale.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* OmniRoute Authentication Card */}
      <div className="bg-navy-800 border border-navy-700 rounded-2xl p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">OmniRoute API Authentication</h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              OmniRoute (port 20128) requires a Bearer token. Loaded from environment or entered below.
            </p>
          </div>
          <span className="text-[10px] font-mono text-cyan-400 bg-cyan-500/10 px-2 py-0.5 rounded border border-cyan-500/20">
            Authorization: Bearer &lt;key&gt;
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <input
              type={showKey ? 'text' : 'password'}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="Paste your OmniRoute API Key (e.g. sk-9c8c36441319...)"
              className="w-full bg-navy-900 border border-navy-700 rounded-xl px-4 py-2.5 text-xs text-slate-200 placeholder-slate-500 font-mono focus:outline-none focus:border-cyan-500 transition-colors pr-12"
            />
            <button
              type="button"
              onClick={() => setShowKey(!showKey)}
              className="absolute right-3 top-2.5 text-xs text-slate-400 hover:text-cyan-400 transition-colors"
              title={showKey ? 'Hide key' : 'Show key'}
            >
              {showKey ? '🙈' : '👁️'}
            </button>
          </div>

          <motion.button
            onClick={handleSaveApiKey}
            className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-lg shadow-cyan-500/20 hover:shadow-cyan-500/35 transition-all flex items-center justify-center gap-2 flex-shrink-0"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
          >
            <span>{keySaved ? '✅ Saved!' : 'Save Key'}</span>
          </motion.button>
        </div>

        {keySaved && (
          <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 font-mono">
            API key updated and persisted to SQLite storage and memory!
          </div>
        )}
      </div>

      {/* DIRECT CLOUD API FALLBACK (OPENAI / ANTHROPIC / GEMINI / GROQ) */}
      <div className="bg-navy-800 border border-navy-700 rounded-2xl p-6 flex flex-col gap-5">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">DIRECT CLOUD API FALLBACK (OPENAI / ANTHROPIC / GEMINI / GROQ)</h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Configure direct cloud API keys and fallback endpoints for zero-gateway redundancy.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={directEnabled}
                onChange={(e) => setDirectEnabled(e.target.checked)}
                className="w-4 h-4 accent-cyan-500 rounded cursor-pointer"
              />
              <span className="font-semibold">Enable Direct Fallback</span>
            </label>
            <span className={`text-[10px] font-mono px-2 py-0.5 rounded border ${directEnabled ? 'text-cyan-400 bg-cyan-500/10 border-cyan-500/30' : 'text-slate-400 bg-slate-800 border-slate-700'}`}>
              {directEnabled ? '🟢 ENABLED' : '⚪ DISABLED'}
            </span>
          </div>
        </div>

        {/* Preset Buttons */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[
            { id: 'anthropic', name: 'Anthropic', url: 'https://api.anthropic.com/v1', model: 'claude-3-5-sonnet-20241022' },
            { id: 'openai', name: 'OpenAI', url: 'https://api.openai.com/v1', model: 'gpt-4o' },
            { id: 'gemini', name: 'Google Gemini', url: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-1.5-pro' },
            { id: 'groq', name: 'Groq', url: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile' }
          ].map((p) => (
            <button
              key={p.id}
              onClick={() => {
                setDirectProvider(p.id as any)
                setDirectBaseUrl(p.url)
                setDirectModel(p.model)
                if (p.id === 'anthropic' && settings.anthropicApiKey) setDirectKey(settings.anthropicApiKey)
                else if (p.id === 'openai' && settings.openaiApiKey) setDirectKey(settings.openaiApiKey)
                else if (p.id === 'gemini' && settings.geminiApiKey) setDirectKey(settings.geminiApiKey)
                else setDirectKey('')
              }}
              className={`p-3 rounded-xl border text-xs font-semibold transition-all flex flex-col items-center gap-1 ${
                directProvider === p.id
                  ? 'bg-cyan-500/15 border-cyan-500 text-cyan-300 shadow-sm'
                  : 'bg-navy-900 border-navy-700 text-slate-400 hover:border-slate-600'
              }`}
            >
              <span>{p.name}</span>
              <span className="text-[10px] font-mono text-slate-500 font-normal">{p.id}</span>
            </button>
          ))}
        </div>

        {/* Inputs */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] text-slate-400 font-mono">Base URL Endpoint</label>
            <input
              type="text"
              value={directBaseUrl}
              onChange={(e) => setDirectBaseUrl(e.target.value)}
              placeholder="https://api.anthropic.com/v1"
              className="bg-navy-900 border border-navy-700 rounded-xl px-4 py-2.5 text-xs text-slate-200 font-mono focus:outline-none focus:border-cyan-500"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] text-slate-400 font-mono">Default Model ID</label>
            <input
              type="text"
              value={directModel}
              onChange={(e) => setDirectModel(e.target.value)}
              placeholder="claude-3-5-sonnet-20241022"
              className="bg-navy-900 border border-navy-700 rounded-xl px-4 py-2.5 text-xs text-slate-200 font-mono focus:outline-none focus:border-cyan-500"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="password"
            value={directKey}
            onChange={(e) => setDirectKey(e.target.value)}
            placeholder={`Enter ${directProvider.toUpperCase()} API Key (sk-ant-... or sk-proj-...)`}
            className="bg-navy-900 border border-navy-700 rounded-xl px-4 py-2.5 text-xs text-slate-200 font-mono focus:outline-none focus:border-cyan-500 flex-1"
          />
          <motion.button
            onClick={handleSaveDirectApi}
            className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-lg shadow-cyan-500/20 hover:shadow-cyan-500/35 transition-all flex items-center justify-center gap-2 flex-shrink-0"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
          >
            <span>{directSaved ? '✅ Saved!' : 'Save Direct API'}</span>
          </motion.button>
        </div>

        {directSaved && (
          <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 font-mono">
            Direct Cloud API Fallback credentials saved successfully!
          </div>
        )}
      </div>

      {/* Target Project Workspace Card */}
      <div className="bg-navy-800 border border-navy-700 rounded-2xl p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Project Workspace Target</h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Target folder for file inspection, code editing, and running commands via workspace tools.
            </p>
          </div>
          <span className="text-[10px] font-mono text-cyan-400 bg-cyan-500/10 px-2 py-0.5 rounded border border-cyan-500/20">
            Permission Gated
          </span>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-3">
          <input
            type="text"
            value={workspacePath}
            readOnly
            className="w-full bg-navy-900 border border-navy-700 rounded-xl px-4 py-2.5 text-xs text-cyan-300 font-mono select-all"
          />
          <div className="flex gap-2 w-full sm:w-auto flex-shrink-0">
            <button
              onClick={handleSelectWorkspace}
              className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 transition-colors flex items-center gap-1.5 whitespace-nowrap"
            >
              <span>📁 Select Workspace Folder</span>
            </button>
          </div>
        </div>

        {workspaceStatus && (
          <div className="p-2.5 rounded-lg bg-navy-900 border border-cyan-500/30 text-xs font-mono text-cyan-300">
            {workspaceStatus}
          </div>
        )}
      </div>

      {/* Connection Test Card */}
      <div className="bg-navy-800 border border-navy-700 rounded-2xl p-6 flex flex-col gap-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">AI Provider Diagnostics</h3>
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="text-xs text-slate-300">
            Test real-time TCP connectivity to Ollama (port 11434) and OmniRoute (port 20128).
          </div>
          <motion.button
            onClick={handleTestConnection}
            disabled={testing}
            className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-lg shadow-cyan-500/20 hover:shadow-cyan-500/35 transition-all flex-shrink-0"
            whileHover={!testing ? { scale: 1.02 } : {}}
            whileTap={!testing ? { scale: 0.98 } : {}}
          >
            {testing ? 'Testing Connection...' : '⚡ Test Connection'}
          </motion.button>
        </div>
        {testStatus && (
          <div className="p-3 rounded-xl bg-navy-900 border border-navy-700 text-xs font-mono text-cyan-300">
            {testStatus}
          </div>
        )}
      </div>

      {/* Theme Settings */}
      <div className="bg-navy-800 border border-navy-700 rounded-2xl p-6 flex flex-col gap-6">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Appearance &amp; Theme</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              id: 'spectrum-hud',
              name: 'Spectrum Jarvis HUD',
              desc: 'Magenta, Deep Blue, Emerald Green, Yellow & Orange multi-spectrum HUD',
              swatches: ['#1d4ed8', '#00f0ff', '#d946ef', '#10b981', '#facc15', '#f97316']
            },
            {
              id: 'deep-navy',
              name: 'Deep Navy',
              desc: 'Electric blue and cyan futuristic look',
              swatches: ['#050d1a', '#06b6d4', '#3b82f6']
            },
            {
              id: 'carbon-dark',
              name: 'Carbon Dark',
              desc: 'Sleek neutral dark grey theme',
              swatches: ['#0d0d0f', '#10b981', '#52525b']
            },
            {
              id: 'midnight-violet',
              name: 'Midnight Violet',
              desc: 'Deep purple and obsidian accent theme',
              swatches: ['#0b0716', '#8b5cf6', '#a855f7']
            }
          ].map((t) => {
            const isActive =
              settings.theme === t.id ||
              (t.id === 'deep-navy' && settings.theme === 'navy') ||
              (t.id === 'carbon-dark' && settings.theme === 'dark') ||
              (t.id === 'midnight-violet' && settings.theme === 'midnight')
            return (
              <div
                key={t.id}
                onClick={() => {
                  const updated = { ...settings, theme: t.id as AppSettings['theme'] }
                  onUpdateSettings(updated)
                  document.documentElement.setAttribute('data-theme', t.id)
                  try {
                    localStorage.setItem('tiyan_theme', t.id)
                  } catch {}
                }}
                className={`p-4 rounded-xl border cursor-pointer transition-all flex flex-col justify-between gap-3 ${
                  isActive
                    ? t.id === 'spectrum-hud'
                      ? 'bg-gradient-to-br from-blue-950/60 via-fuchsia-950/30 to-cyan-950/40 border-[#00f0ff] text-cyan-200 shadow-[0_0_20px_rgba(0,240,255,0.2)]'
                      : 'bg-cyan-500/10 border-cyan-500 text-cyan-300 shadow-md'
                    : 'bg-navy-900/60 border-navy-700 text-slate-400 hover:border-slate-600'
                }`}
              >
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-200">{t.name}</span>
                    {isActive && (
                      <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-cyan-500/20 text-[#00f0ff] border border-cyan-400/40">
                        Active
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 leading-snug">{t.desc}</div>
                </div>
                <div className="flex items-center gap-1.5 pt-1">
                  {t.swatches.map((hex, i) => (
                    <span
                      key={i}
                      className="w-3.5 h-3.5 rounded-full border border-white/15"
                      style={{ backgroundColor: hex, boxShadow: `0 0 6px ${hex}66` }}
                    />
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Audio, Voice & Startup Preferences */}
      <div className="bg-navy-800 border border-navy-700 rounded-2xl p-6 flex flex-col gap-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Voice, Audio &amp; Desktop Mode
          </h3>
          <button
            type="button"
            onClick={() => window.tiyan?.miniOrb?.show()}
            className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 transition-all"
          >
            🫧 Launch Mini Orb Mode
          </button>
        </div>

        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-slate-200">Default Voice Language</label>
              <select
                value={settings.voiceLanguage ?? 'auto'}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    voiceLanguage: e.target.value as VoiceLanguageCode
                  })
                }
                className="bg-navy-900 border border-navy-700 rounded-xl px-3.5 py-2 text-xs text-cyan-300 font-mono focus:outline-none focus:border-cyan-500"
              >
                {SUPPORTED_VOICE_LANGUAGES.map((lang) => (
                  <option key={lang.id} value={lang.id}>
                    {lang.nativeName}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between bg-navy-900/70 border border-navy-700 rounded-xl px-3.5 py-2.5">
              <div>
                <div className="text-xs font-medium text-slate-200">Launch with Windows</div>
                <div className="text-[10px] text-slate-500">Auto-start TIYAN AI on Windows boot</div>
              </div>
              <input
                type="checkbox"
                checked={settings.launchOnBoot ?? false}
                onChange={async (e) => {
                  const applied = await window.tiyan.system.setLoginItem(e.target.checked)
                  onUpdateSettings({ ...settings, launchOnBoot: applied })
                }}
                className="w-4 h-4 accent-cyan-500 rounded cursor-pointer"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="flex items-center justify-between bg-navy-900/60 border border-navy-700 rounded-xl px-3.5 py-2.5">
              <div>
                <div className="text-xs font-medium text-slate-200">Continuous Conversation</div>
                <div className="text-[10px] text-slate-500">Auto-listen 6s after reply</div>
              </div>
              <input
                type="checkbox"
                checked={settings.continuousConversation ?? true}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, continuousConversation: e.target.checked })
                }
                className="w-4 h-4 accent-cyan-500 rounded cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between bg-navy-900/60 border border-navy-700 rounded-xl px-3.5 py-2.5">
              <div>
                <div className="text-xs font-medium text-slate-200">Barge-In Interruption</div>
                <div className="text-[10px] text-slate-500">Interrupt TTS by speaking</div>
              </div>
              <input
                type="checkbox"
                checked={settings.bargeInEnabled ?? true}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, bargeInEnabled: e.target.checked })
                }
                className="w-4 h-4 accent-cyan-500 rounded cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between bg-navy-900/60 border border-navy-700 rounded-xl px-3.5 py-2.5">
              <div>
                <div className="text-xs font-medium text-slate-200">UI Sound Effects</div>
                <div className="text-[10px] text-slate-500">Chimes &amp; UI audio cues</div>
              </div>
              <input
                type="checkbox"
                checked={settings.soundEffects}
                onChange={(e) => onUpdateSettings({ ...settings, soundEffects: e.target.checked })}
                className="w-4 h-4 accent-cyan-500 rounded cursor-pointer"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-navy-700/70 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-medium text-slate-200">Hands-Free Clap Wake</div>
                <div className="text-[10px] text-slate-500">
                  Wake TIYAN Command HUD &amp; voice STT with a clap (keeps mic warm for instant capture)
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.clapWakeEnabled ?? true}
                onChange={(e) => {
                  const updated = { ...settings, clapWakeEnabled: e.target.checked }
                  onUpdateSettings(updated)
                  try {
                    localStorage.setItem(
                      'tiyan_clap_wake_settings',
                      JSON.stringify({
                        clapWakeEnabled: updated.clapWakeEnabled ?? true,
                        clapWakeMode: updated.clapWakeMode ?? 'double',
                        clapSensitivity: updated.clapSensitivity ?? 0.65
                      })
                    )
                  } catch {}
                }}
                className="w-4 h-4 accent-cyan-500 rounded cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="flex items-center justify-between bg-navy-900/70 border border-navy-700 rounded-xl px-3.5 py-2.5">
                <span className="text-xs text-slate-300">Clap Mode</span>
                <select
                  value={settings.clapWakeMode ?? 'double'}
                  onChange={(e) => {
                    const mode = (e.target.value === 'single' ? 'single' : 'double') as 'single' | 'double'
                    const updated = { ...settings, clapWakeMode: mode }
                    onUpdateSettings(updated)
                    try {
                      localStorage.setItem(
                        'tiyan_clap_wake_settings',
                        JSON.stringify({
                          clapWakeEnabled: updated.clapWakeEnabled ?? true,
                          clapWakeMode: updated.clapWakeMode ?? 'double',
                          clapSensitivity: updated.clapSensitivity ?? 0.65
                        })
                      )
                    } catch {}
                  }}
                  className="bg-navy-800 border border-navy-600 rounded-lg px-2.5 py-1 text-xs text-cyan-300 font-mono focus:outline-none focus:border-cyan-500"
                >
                  <option value="double">Double Clap (150–650ms)</option>
                  <option value="single">Single Clap</option>
                </select>
              </div>

              <div className="flex flex-col gap-1.5 bg-navy-900/70 border border-navy-700 rounded-xl px-3.5 py-2">
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-300">Clap Sensitivity</span>
                  <span className="text-cyan-400 font-mono">
                    {Math.round((settings.clapSensitivity ?? 0.65) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min="0.1"
                  max="1.0"
                  step="0.05"
                  value={settings.clapSensitivity ?? 0.65}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value) || 0.65
                    const updated = { ...settings, clapSensitivity: val }
                    onUpdateSettings(updated)
                    try {
                      localStorage.setItem(
                        'tiyan_clap_wake_settings',
                        JSON.stringify({
                          clapWakeEnabled: updated.clapWakeEnabled ?? true,
                          clapWakeMode: updated.clapWakeMode ?? 'double',
                          clapSensitivity: updated.clapSensitivity ?? 0.65
                        })
                      )
                    } catch {}
                  }}
                  className="accent-cyan-400 cursor-pointer"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Developer Attribution Footer */}
      <footer className="mt-auto pt-6 pb-2 border-t border-navy-700/60 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-400 gap-2">
        <div className="flex items-center gap-2 text-slate-500 text-[11px] font-mono">
          <span className="w-1.5 h-1.5 rounded-full bg-cyan-400/80 shadow-[0_0_8px_rgba(6,182,212,0.6)]" />
          <span className="tracking-wider uppercase">TIYAN AI</span>
          <span>&bull;</span>
          <span>Settings &amp; Configuration</span>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-slate-400">
          <span>Developed by</span>
          <span className="font-medium text-slate-200">Subhadeep Roy</span>
          <span className="text-cyan-400/90 font-medium">(শুভদীপ রায়)</span>
        </div>
      </footer>
    </div>
  )
}
