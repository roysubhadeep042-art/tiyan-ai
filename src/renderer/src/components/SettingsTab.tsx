import React, { useState } from 'react'
import { motion } from 'framer-motion'
import { AppSettings } from '../../shared/types/dashboard'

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

  const handleTestConnection = async (): Promise<void> => {
    setTesting(true)
    setTestStatus(null)
    try {
      const health = await window.tiyan.ai.checkHealth()
      setTestStatus(
        `Connection successful! Ollama: ${health.ollama.toUpperCase()} | OmniRoute: ${health.omniRoute.toUpperCase()}`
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
        <p className="text-xs text-slate-400">Customize appearance, audio feedback, and test AI connectivity.</p>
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
