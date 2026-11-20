import React, { useState } from 'react'
import { motion } from 'framer-motion'
import { Conversation } from '../../shared/types/dashboard'

interface HistoryTabProps {
  conversations: Conversation[]
  currentConversationId: string
  onSelectConversation: (id: string) => void
  onDeleteConversation: (id: string) => void
  onNewConversation: () => void
}

export default function HistoryTab({
  conversations,
  currentConversationId,
  onSelectConversation,
  onDeleteConversation,
  onNewConversation
}: HistoryTabProps): React.JSX.Element {
  const [searchQuery, setSearchQuery] = useState('')

  const filtered = conversations.filter(
    (c) =>
      c.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (c.messages && c.messages.some((m) => m.content.toLowerCase().includes(searchQuery.toLowerCase())))
  )

  return (
    <div className="flex-1 flex flex-col p-6 overflow-y-auto gap-6 bg-navy-900">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-100">Conversation History (SQLite Persisted)</h2>
          <p className="text-xs text-slate-400">Browse, search, and manage your past AI sessions stored in SQLite.</p>
        </div>
        <button
          onClick={onNewConversation}
          className="flex items-center gap-2 bg-gradient-to-r from-cyan-500 to-blue-600 text-white px-4 py-2.5 rounded-xl text-xs font-semibold shadow-lg shadow-cyan-500/20 hover:shadow-cyan-500/35 transition-all"
        >
          <span>+ New Chat</span>
        </button>
      </div>

      <div className="relative">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search conversations by title or message content..."
          className="w-full bg-navy-800 border border-navy-700 rounded-xl px-4 py-3 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500 transition-colors shadow-inner"
        />
        <span className="absolute right-4 top-3.5 text-slate-500 text-sm">🔍</span>
      </div>

      <div className="flex flex-col gap-3">
        {filtered.length === 0 ? (
          <div className="text-center py-12 text-slate-500 text-sm">
            No conversations found matching "{searchQuery}"
          </div>
        ) : (
          filtered.map((conv) => {
            const isActive = conv.id === currentConversationId
            const msgCount = conv.messages ? conv.messages.length : 0
            return (
              <motion.div
                key={conv.id}
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                className={`p-4 rounded-xl border flex items-center justify-between transition-all cursor-pointer ${
                  isActive
                    ? 'bg-navy-800 border-cyan-500/50 shadow-lg shadow-cyan-500/5'
                    : 'bg-navy-800/60 border-navy-700 hover:border-slate-600 hover:bg-navy-800'
                }`}
                onClick={() => onSelectConversation(conv.id)}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 text-base ${isActive ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30' : 'bg-navy-900 text-slate-400 border border-navy-700'}`}>
                    💬
                  </div>
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-semibold text-slate-200 truncate">{conv.title}</h4>
                      {isActive && (
                        <span className="text-[10px] font-mono bg-cyan-500/20 text-cyan-300 px-2 py-0.5 rounded-full border border-cyan-500/30">
                          Active
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-xs text-slate-500 font-mono">
                      <span>{msgCount} messages</span>
                      <span>•</span>
                      <span>{conv.model}</span>
                      <span>•</span>
                      <span>{conv.updatedAt}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                  <button
                    onClick={() => onDeleteConversation(conv.id)}
                    className="p-2 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                    title="Delete conversation"
                  >
                    🗑️
                  </button>
                </div>
              </motion.div>
            )
          })
        )}
      </div>
    </div>
  )
}
