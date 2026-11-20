import React, { useState } from 'react'
import { motion } from 'framer-motion'
import { MemoryItem } from '../../shared/types/dashboard'

interface MemoryTabProps {
  memories: MemoryItem[]
  onAddMemory: (mem: MemoryItem) => void
  onDeleteMemory: (id: string) => void
}

export default function MemoryTab({
  memories,
  onAddMemory,
  onDeleteMemory
}: MemoryTabProps): React.JSX.Element {
  const [searchQuery, setSearchQuery] = useState('')
  const [showAddModal, setShowAddModal] = useState(false)
  const [newKey, setNewKey] = useState('')
  const [newValue, setNewValue] = useState('')
  const [newCategory, setNewCategory] = useState<'preference' | 'fact' | 'instruction' | 'approved'>('preference')

  const filtered = memories.filter(
    (m) =>
      m.key.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.value.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.category.toLowerCase().includes(searchQuery.toLowerCase())
  )

  const handleCreate = (e: React.FormEvent): void => {
    e.preventDefault()
    if (!newKey.trim() || !newValue.trim()) return

    onAddMemory({
      id: Date.now().toString(),
      key: newKey,
      value: newValue,
      category: newCategory,
      updatedAt: 'Just now'
    })

    setNewKey('')
    setNewValue('')
    setShowAddModal(false)
  }

  return (
    <div className="flex-1 flex flex-col p-6 overflow-y-auto gap-6 bg-navy-900">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-100">Persistent Memory Management</h2>
          <p className="text-xs text-slate-400">Inspect, search, and manage stored preferences, instructions, and facts.</p>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="flex items-center gap-2 bg-gradient-to-r from-cyan-500 to-blue-600 text-white px-4 py-2.5 rounded-xl text-xs font-semibold shadow-lg shadow-cyan-500/25 hover:shadow-cyan-500/40 transition-all"
        >
          <span>+ Add Memory</span>
        </button>
      </div>

      {/* Search Bar */}
      <div className="relative">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search memories by key, value, or category..."
          className="w-full bg-navy-800 border border-navy-700 rounded-xl px-4 py-3 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500 transition-colors shadow-inner"
        />
        <span className="absolute right-4 top-3.5 text-slate-500 text-sm">🔍</span>
      </div>

      {/* Add Memory Modal / Form */}
      {showAddModal && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-navy-800 border border-cyan-500/50 rounded-2xl p-5 flex flex-col gap-4 shadow-xl shadow-cyan-500/10"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-cyan-400">Add New Memory Entry</h3>
            <button
              onClick={() => setShowAddModal(false)}
              className="text-slate-400 hover:text-slate-200 text-xs"
            >
              ✕ Close
            </button>
          </div>
          <form onSubmit={handleCreate} className="flex flex-col gap-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-medium text-slate-400">Memory Key</label>
                <input
                  type="text"
                  value={newKey}
                  onChange={(e) => setNewKey(e.target.value)}
                  placeholder="e.g. user_preferred_language"
                  className="bg-navy-900 border border-navy-700 rounded-xl px-3.5 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-medium text-slate-400">Category</label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as any)}
                  className="bg-navy-900 border border-navy-700 rounded-xl px-3.5 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-cyan-500"
                >
                  <option value="preference">Preference</option>
                  <option value="fact">Fact</option>
                  <option value="instruction">Instruction</option>
                  <option value="approved">Approved</option>
                </select>
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-medium text-slate-400">Memory Value / Context</label>
              <textarea
                value={newValue}
                onChange={(e) => setNewValue(e.target.value)}
                placeholder="e.g. TypeScript and React with Tailwind CSS"
                rows={2}
                className="bg-navy-900 border border-navy-700 rounded-xl px-3.5 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-cyan-500"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-navy-900 text-slate-400 border border-navy-700 hover:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-md shadow-cyan-500/20"
              >
                Save Memory 💾
              </button>
            </div>
          </form>
        </motion.div>
      )}

      {/* Memory List */}
      <div className="flex flex-col gap-3">
        {filtered.length === 0 ? (
          <div className="text-center py-12 text-slate-500 text-sm">
            No memories found matching "{searchQuery}"
          </div>
        ) : (
          filtered.map((mem) => (
            <motion.div
              key={mem.id}
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              className="p-4 rounded-xl bg-navy-800 border border-navy-700 flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-navy-900 border border-navy-700 flex items-center justify-center flex-shrink-0 text-lg">
                  💾
                </div>
                <div className="flex flex-col gap-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-bold text-cyan-400 truncate">{mem.key}</span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-navy-900 text-slate-400 border border-navy-700 uppercase">
                      {mem.category}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 break-words">{mem.value}</p>
                  <span className="text-[10px] text-slate-500 font-mono">Updated: {mem.updatedAt}</span>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-shrink-0">
                <button
                  onClick={() => onDeleteMemory(mem.id)}
                  className="p-2 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                  title="Delete memory"
                >
                  🗑️
                </button>
              </div>
            </motion.div>
          ))
        )}
      </div>
    </div>
  )
}
