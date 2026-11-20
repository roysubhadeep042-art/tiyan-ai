import React, { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { AppSettings } from '@shared/types/dashboard'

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

  useEffect(() => {
    // Load current OmniRoute API key
    const loadKey = async (): Promise<void> => {
      try {
        const key = await window.tiyan.ai.getOmniRouteKey()
        if (key) {
          setApiKey(key)
        }
      } catch (err) {
        console.error('Failed to get OmniRoute API key:', err)
      }
    }

    const loadWorkspace = async (): Promise<void> => {
      try {
        const dir = await window.tiyan.workspace.getTargetDirectory()
        if (dir) {
          setWorkspacePath(dir)
        }
      } catch (err) {
        console.error('Failed to get workspace directory:', err)
      }
    }

    loadKey()
    loadWorkspace()
  }, [])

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

  const handleSetAshuAITosh = async (): Promise<void> => {
    const candidate = 'C:\\Users\\Lenovo\\Desktop\\AshuAItosh-source'
    try {
      const res = await window.tiyan.workspace.setTargetDirectory(candidate)
      if (res.success) {
        setWorkspacePath(res.path)
        onUpdateSettings({ ...settings, targetProjectPath: res.path })
        setWorkspaceStatus(`Workspace linked to AshuAITosh: ${res.path}`)
      } else {
        setWorkspaceStatus(`Warning: ${res.error}`)
      }
    } catch (err: any) {
      setWorkspaceStatus(`Error: ${err.message}`)
    }
    setTimeout(() => setWorkspaceStatus(null), 5000)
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
        <p className="text-xs text-slate-400">Configure OmniRoute authentication, AshuAITosh workspace, and appearance.</p>
      </div>

      {/* OmniRoute Authentication Card */}
      <div className="bg-navy-800 border border-navy-700 rounded-2xl p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">OmniRoute API Authentication</h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              OmniRoute (port 20128) requires a Bearer token. Loaded from <code className="text-cyan-400 font-mono">D:\Tiyan\.env</code> or entered below.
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

      {/* Target Project Workspace Card */}
      <div className="bg-navy-800 border border-navy-700 rounded-2xl p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Project Workspace Target</h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Target folder for file reading, code editing, and running commands (for AshuAITosh React/Vite project).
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
              className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-navy-700 hover:bg-navy-600 text-slate-200 border border-navy-600 transition-colors flex items-center gap-1.5 whitespace-nowrap"
            >
              <span>📁 Browse Folder</span>
            </button>
            <button
              onClick={handleSetAshuAITosh}
              className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 transition-colors flex items-center gap-1.5 whitespace-nowrap"
              title="Quickly point to AshuAITosh on Desktop"
            >
              <span>🚀 AshuAITosh</span>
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
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            { id: 'navy', name: 'Deep Navy (Default)', desc: 'Electric blue and cyan futuristic look' },
            { id: 'dark', name: 'Carbon Dark', desc: 'Sleek neutral dark grey theme' },
            { id: 'midnight', name: 'Midnight Violet', desc: 'Deep purple and indigo accent theme' }
          ].map((t) => (
            <div
              key={t.id}
              onClick={() => onUpdateSettings({ ...settings, theme: t.id as any })}
              className={`p-4 rounded-xl border cursor-pointer transition-all flex flex-col gap-2 ${
                settings.theme === t.id
                  ? 'bg-cyan-500/10 border-cyan-500 text-cyan-300 shadow-md'
                  : 'bg-navy-900/60 border-navy-700 text-slate-400 hover:border-slate-600'
              }`}
            >
              <div className="text-xs font-bold text-slate-200">{t.name}</div>
              <div className="text-[11px] text-slate-500">{t.desc}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Audio & Feedback */}
      <div className="bg-navy-800 border border-navy-700 rounded-2xl p-6 flex flex-col gap-6">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Audio &amp; Feedback</h3>
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-medium text-slate-200">UI Sound Effects</div>
              <div className="text-[10px] text-slate-500">Play subtle audio cues on button clicks and notifications</div>
            </div>
            <input
              type="checkbox"
              checked={settings.soundEffects}
              onChange={(e) => onUpdateSettings({ ...settings, soundEffects: e.target.checked })}
              className="w-4 h-4 accent-cyan-500 rounded cursor-pointer"
            />
          </div>
        </div>
      </div>
    </div>
  )
}
