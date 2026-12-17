import React from 'react'

interface HeaderProps {
  activeTab: string
  setActiveTab: (tab: string) => void
  ollamaStatus: 'online' | 'offline'
  omniRouteStatus: 'online' | 'offline'
}

const navItems = [
  { id: 'dashboard', label: 'Dashboard', icon: '⚡' },
  { id: 'chat', label: 'AI Chat', icon: '💬' },
  { id: 'history', label: 'History', icon: '📜' },
  { id: 'models', label: 'Models', icon: '🧠' },
  { id: 'status', label: 'Status', icon: '🟢' },
  { id: 'memory', label: 'Memory', icon: '💾' },
  { id: 'voice', label: 'Voice', icon: '🎙️' },
  { id: 'settings', label: 'Settings', icon: '⚙️' }
]

export default function Header({
  activeTab,
  setActiveTab,
  ollamaStatus,
  omniRouteStatus
}: HeaderProps): React.JSX.Element {
  const minimize = (): void => {
    window.tiyan.window.minimize()
  }
  const maximize = (): void => {
    window.tiyan.window.maximize()
  }
  const close = (): void => {
    window.tiyan.window.close()
  }

  return (
    <div
      className="flex flex-col bg-navy-900 border-b border-navy-700 flex-shrink-0 select-none"
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
    >
      {/* Top titlebar row */}
      <div className="flex items-center justify-between px-4 h-9 border-b border-navy-800">
        <div className="flex items-center gap-2">
          <div className="w-5 h-5">
            <svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
              <circle cx="10" cy="10" r="9" stroke="#06b6d4" strokeWidth="1" opacity="0.6" />
              <circle cx="10" cy="10" r="5" fill="url(#tb-grad)" />
              <circle cx="10" cy="10" r="2" fill="#e2eaf8" opacity="0.9" />
              <defs>
                <radialGradient id="tb-grad" cx="40%" cy="35%" r="70%">
                  <stop offset="0%" stopColor="#06b6d4" />
                  <stop offset="100%" stopColor="#1e40af" />
                </radialGradient>
              </defs>
            </svg>
          </div>
          <span className="text-xs font-semibold tracking-widest text-slate-300 uppercase">
            TIYAN AI <span className="text-cyan-400 font-normal ml-1">V3.2.0</span>
          </span>
        </div>

        {/* Status badges & window controls */}
        <div
          className="flex items-center gap-3"
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        >
          <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400">
            <span className="flex items-center gap-1">
              <span className={`w-2 h-2 rounded-full ${ollamaStatus === 'online' ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]' : 'bg-red-400'}`} />
              Ollama
            </span>
            <span className="text-navy-600">|</span>
            <span className="flex items-center gap-1">
              <span className={`w-2 h-2 rounded-full ${omniRouteStatus === 'online' ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]' : 'bg-red-400'}`} />
              OmniRoute
            </span>
          </div>

          <button
            type="button"
            onClick={() => window.tiyan?.miniOrb?.show()}
            title="Switch to Floating Mini 3D Orb Mode"
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 hover:border-cyan-400 text-[11px] font-medium text-cyan-300 transition-all shadow-[0_0_10px_rgba(0,240,255,0.12)]"
          >
            <span className="w-2 h-2 rounded-full bg-[#00f0ff] shadow-[0_0_6px_#00f0ff]" />
            <span>Mini Orb</span>
          </button>

          <div className="h-4 w-[1px] bg-navy-700" />

          <div className="flex items-center gap-1">
            <button
              onClick={minimize}
              className="w-7 h-7 rounded flex items-center justify-center text-slate-400 hover:text-slate-200 hover:bg-navy-800 transition-colors"
              title="Minimize"
            >
              <svg width="10" height="2" viewBox="0 0 10 2" fill="currentColor">
                <rect width="10" height="2" rx="1" />
              </svg>
            </button>
            <button
              onClick={maximize}
              className="w-7 h-7 rounded flex items-center justify-center text-slate-400 hover:text-slate-200 hover:bg-navy-800 transition-colors"
              title="Maximize"
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.5">
                <rect x="0.75" y="0.75" width="8.5" height="8.5" rx="1.5" />
              </svg>
            </button>
            <button
              onClick={close}
              className="w-7 h-7 rounded flex items-center justify-center text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-colors"
              title="Close"
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                <line x1="1" y1="1" x2="9" y2="9" />
                <line x1="9" y1="1" x2="1" y2="9" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      {/* Navigation tabs row */}
      <div
        className="flex items-center px-4 h-11 gap-1 overflow-x-auto no-scrollbar"
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      >
        {navItems.map((item) => {
          const active = activeTab === item.id
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
                active
                  ? 'bg-gradient-to-r from-cyan-500/20 to-blue-500/20 text-cyan-300 border border-cyan-500/40 shadow-[0_0_15px_rgba(6,182,212,0.15)]'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-navy-800 border border-transparent'
              }`}
            >
              <span>{item.icon}</span>
              <span>{item.label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
