import React, { useState } from 'react'
import { motion } from 'framer-motion'
import { AppSettings } from '../../shared/types/dashboard'

interface ModelsTabProps {
  settings: AppSettings
  onUpdateSettings: (settings: AppSettings) => void
}

export default function ModelsTab({
  settings,
  onUpdateSettings
}: ModelsTabProps): React.JSX.Element {
  const [ollamaModels, setOllamaModels] = useState<string[]>(['qwen2.5-coder:3b'])
  const [omniRouteModels, setOmniRouteModels] = useState<string[]>([
    'tiyan-coding',
    'claude-sonnet-4-6',
    'multiengine'
  ])
  const [loading, setLoading] = useState(false)

  const handleRefreshModels = async (): Promise<void> => {
    setLoading(true)
    try {
      const oModels = await window.tiyan.ai.listModels('ollama')
      if (oModels && oModels.length > 0) setOllamaModels(oModels)

      const rModels = await window.tiyan.ai.listModels('omniroute')
      if (rModels && rModels.length > 0) setOmniRouteModels(rModels)
    } catch {
      // fallback
    }
    setLoading(false)
  }

  return (
    <div className="flex-1 flex flex-col p-6 overflow-y-auto gap-6 bg-navy-900">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-100">AI Model &amp; Provider Selector</h2>
          <p className="text-xs text-slate-400">Manage local Ollama models and cloud OmniRoute gateways.</p>
        </div>
        <button
          onClick={handleRefreshModels}
          disabled={loading}
          className="flex items-center gap-2 bg-navy-800 border border-navy-700 hover:border-cyan-500 text-slate-200 px-4 py-2 rounded-xl text-xs font-semibold transition-all"
        >
          <span>{loading ? 'Scanning...' : '🔄 Refresh Models'}</span>
        </button>
      </div>

      {/* Provider Switcher */}
      <div className="bg-navy-800 border border-navy-700 rounded-2xl p-6 flex flex-col gap-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Active AI Provider</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div
            onClick={() => onUpdateSettings({ ...settings, activeProvider: 'ollama' })}
            className={`p-4 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${
              settings.activeProvider === 'ollama'
                ? 'bg-cyan-500/10 border-cyan-500 shadow-[0_0_20px_rgba(6,182,212,0.15)] text-cyan-300'
                : 'bg-navy-900/60 border-navy-700 text-slate-400 hover:border-slate-600'
            }`}
          >
            <div className="flex items-center gap-3">
              <span className="text-2xl">⚡</span>
              <div>
                <div className="text-sm font-bold text-slate-100">Ollama (Local)</div>
                <div className="text-xs text-slate-400 font-mono">http://localhost:11434</div>
              </div>
            </div>
            {settings.activeProvider === 'ollama' && (
              <span className="text-xs font-mono bg-cyan-500/20 text-cyan-300 px-2.5 py-1 rounded-full border border-cyan-500/30">
                Active
              </span>
            )}
          </div>

          <div
            onClick={() => onUpdateSettings({ ...settings, activeProvider: 'omniroute' })}
            className={`p-4 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${
              settings.activeProvider === 'omniroute'
                ? 'bg-cyan-500/10 border-cyan-500 shadow-[0_0_20px_rgba(6,182,212,0.15)] text-cyan-300'
                : 'bg-navy-900/60 border-navy-700 text-slate-400 hover:border-slate-600'
            }`}
          >
            <div className="flex items-center gap-3">
              <span className="text-2xl">🌐</span>
              <div>
                <div className="text-sm font-bold text-slate-100">OmniRoute (Cloud Gateway)</div>
                <div className="text-xs text-slate-400 font-mono">http://localhost:20128</div>
              </div>
            </div>
            {settings.activeProvider === 'omniroute' && (
              <span className="text-xs font-mono bg-cyan-500/20 text-cyan-300 px-2.5 py-1 rounded-full border border-cyan-500/30">
                Active
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Ollama Models */}
      <div className="bg-navy-800 border border-navy-700 rounded-2xl p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Local Ollama Models</h3>
          <span className="text-xs font-mono text-emerald-400">Endpoint: http://localhost:11434</span>
        </div>
        <div className="flex flex-col gap-3">
          {ollamaModels.map((modelName) => {
            const isSelected = settings.ollamaModel === modelName
            return (
              <motion.div
                key={modelName}
                onClick={() => onUpdateSettings({ ...settings, ollamaModel: modelName })}
                className={`p-4 rounded-xl border flex items-center justify-between transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-navy-900 border-cyan-500/60 shadow-md'
                    : 'bg-navy-900/60 border-navy-700 hover:border-slate-600'
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <span className="text-xl">🦙</span>
                  <div>
                    <div className="text-sm font-bold text-slate-200">{modelName}</div>
                    <div className="text-xs text-slate-500 font-mono">Local Ollama Runtime</div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  {isSelected && (
                    <span className="text-xs font-mono bg-cyan-500/20 text-cyan-300 px-3 py-1 rounded-full border border-cyan-500/30">
                      Selected
                    </span>
                  )}
                </div>
              </motion.div>
            )
          })}
        </div>
      </div>

      {/* OmniRoute Models */}
      <div className="bg-navy-800 border border-navy-700 rounded-2xl p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">OmniRoute Cloud Models &amp; Combos</h3>
          <span className="text-xs font-mono text-cyan-400">Endpoint: http://localhost:20128/v1/messages</span>
        </div>
        <div className="flex flex-col gap-3">
          {omniRouteModels.map((modelName) => {
            const isSelected = settings.omniRouteModel === modelName
            return (
              <motion.div
                key={modelName}
                onClick={() => onUpdateSettings({ ...settings, omniRouteModel: modelName })}
                className={`p-4 rounded-xl border flex items-center justify-between transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-navy-900 border-cyan-500/60 shadow-md'
                    : 'bg-navy-900/60 border-navy-700 hover:border-slate-600'
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <span className="text-xl">🌐</span>
                  <div>
                    <div className="text-sm font-bold text-slate-200">{modelName}</div>
                    <div className="text-xs text-slate-500 font-mono">OmniRoute Gateway / Multiengine</div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  {isSelected && (
                    <span className="text-xs font-mono bg-cyan-500/20 text-cyan-300 px-3 py-1 rounded-full border border-cyan-500/30">
                      Selected
                    </span>
                  )}
                </div>
              </motion.div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
