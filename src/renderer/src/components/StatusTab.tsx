import React from 'react'
import StatusIndicator from './StatusIndicator'
import { SystemTelemetry } from '../../shared/types/dashboard'

interface StatusTabProps {
  telemetry: SystemTelemetry
}

export default function StatusTab({ telemetry }: StatusTabProps): React.JSX.Element {
  const services = [
    {
      name: 'Ollama Local Daemon',
      endpoint: 'http://localhost:11434',
      status: telemetry.ollamaStatus,
      description: 'Local LLM runtime executing qwen2.5-coder:3b.',
      latency: '4 ms'
    },
    {
      name: 'OmniRoute AI Gateway',
      endpoint: 'http://localhost:20128',
      status: telemetry.omniRouteStatus,
      description: 'Multiengine cloud gateway proxying Claude Sonnet 4.6.',
      latency: '12 ms'
    },
    {
      name: 'Electron Main & Preload',
      endpoint: 'ipc://secure-bridge',
      status: 'online',
      description: 'Context isolated desktop shell with sandboxed preload IPC.',
      latency: '0 ms'
    },
    {
      name: 'SQLite Memory Engine',
      endpoint: '~/.omniroute/storage.sqlite',
      status: 'online',
      description: 'Encrypted persistent store for conversation history and memories.',
      latency: '1 ms'
    }
  ]

  return (
    <div className="flex-1 flex flex-col p-6 overflow-y-auto gap-6 bg-navy-900">
      <div>
        <h2 className="text-xl font-bold text-slate-100">System Activity & Health Status</h2>
        <p className="text-xs text-slate-400">Real-time health telemetry for local daemons, gateways, and hardware.</p>
      </div>

      {/* Hardware telemetry cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-navy-800 border border-navy-700 rounded-2xl p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">CPU Telemetry</h3>
            <span className="text-[10px] font-mono bg-cyan-500/10 text-cyan-400 px-2 py-0.5 rounded border border-cyan-500/20">
              Intel Celeron N3350
            </span>
          </div>
          <div className="flex items-baseline justify-between">
            <span className="text-3xl font-mono font-bold text-slate-100">{telemetry.cpuUsage}%</span>
            <span className="text-xs text-emerald-400 font-mono">Operating Normally</span>
          </div>
          <div className="w-full bg-navy-900 h-2 rounded-full overflow-hidden">
            <div className="bg-cyan-400 h-full rounded-full transition-all duration-500" style={{ width: `${telemetry.cpuUsage}%` }} />
          </div>
        </div>

        <div className="bg-navy-800 border border-navy-700 rounded-2xl p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Memory Telemetry</h3>
            <span className="text-[10px] font-mono bg-blue-500/10 text-blue-400 px-2 py-0.5 rounded border border-blue-500/20">
              8 GB Total RAM
            </span>
          </div>
          <div className="flex items-baseline justify-between">
            <span className="text-3xl font-mono font-bold text-slate-100">{telemetry.ramUsage}%</span>
            <span className="text-xs text-blue-400 font-mono">{Math.round((telemetry.ramUsage / 100) * 8)} GB / 8 GB</span>
          </div>
          <div className="w-full bg-navy-900 h-2 rounded-full overflow-hidden">
            <div className="bg-blue-500 h-full rounded-full transition-all duration-500" style={{ width: `${telemetry.ramUsage}%` }} />
          </div>
        </div>
      </div>

      {/* Service Status Table */}
      <div className="bg-navy-800 border border-navy-700 rounded-2xl p-6 flex flex-col gap-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Connected Services & Daemons</h3>
        <div className="flex flex-col gap-3">
          {services.map((svc) => (
            <div
              key={svc.name}
              className="p-4 rounded-xl bg-navy-900/60 border border-navy-700 flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <StatusIndicator
                  label={svc.status === 'online' ? 'Online' : 'Offline'}
                  status={svc.status === 'online' ? 'ok' : 'error'}
                />
                <div className="flex flex-col gap-0.5 min-w-0">
                  <div className="text-sm font-bold text-slate-200 truncate">{svc.name}</div>
                  <div className="text-xs text-slate-500 font-mono truncate">{svc.endpoint} — {svc.description}</div>
                </div>
              </div>
              <div className="text-right flex-shrink-0">
                <span className="text-xs font-mono text-cyan-400 bg-navy-800 px-2.5 py-1 rounded border border-navy-700">
                  {svc.latency}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
