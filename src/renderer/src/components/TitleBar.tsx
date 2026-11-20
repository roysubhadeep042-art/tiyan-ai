import React from 'react'

export default function TitleBar(): React.JSX.Element {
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
      className="flex items-center justify-between px-4 h-9 bg-navy-900 border-b border-navy-700 flex-shrink-0"
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
    >
      {/* App name */}
      <div className="flex items-center gap-2">
        <div className="w-5 h-5">
          <svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle cx="10" cy="10" r="9" stroke="#06b6d4" strokeWidth="1" opacity="0.5" />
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
        <span className="text-xs font-semibold tracking-widest text-slate-400 uppercase">
          TIYAN AI
        </span>
      </div>

      {/* Window controls */}
      <div
        className="flex items-center gap-1"
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      >
        <button
          onClick={minimize}
          className="w-7 h-7 rounded flex items-center justify-center text-slate-500 hover:text-slate-300 hover:bg-navy-700 transition-colors"
          title="Minimize"
        >
          <svg width="10" height="2" viewBox="0 0 10 2" fill="currentColor">
            <rect width="10" height="2" rx="1" />
          </svg>
        </button>
        <button
          onClick={maximize}
          className="w-7 h-7 rounded flex items-center justify-center text-slate-500 hover:text-slate-300 hover:bg-navy-700 transition-colors"
          title="Maximize"
        >
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.5">
            <rect x="0.75" y="0.75" width="8.5" height="8.5" rx="1.5" />
          </svg>
        </button>
        <button
          onClick={close}
          className="w-7 h-7 rounded flex items-center justify-center text-slate-500 hover:text-red-400 hover:bg-red-500/10 transition-colors"
          title="Close"
        >
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            <line x1="1" y1="1" x2="9" y2="9" />
            <line x1="9" y1="1" x2="1" y2="9" />
          </svg>
        </button>
      </div>
    </div>
  )
}
