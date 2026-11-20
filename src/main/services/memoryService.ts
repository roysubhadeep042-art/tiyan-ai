import { DatabaseSync } from 'node:sqlite'
import { join } from 'path'
import { app } from 'electron'
import { existsSync, mkdirSync } from 'fs'

export interface DbConversation {
  id: string
  title: string
  model: string
  updatedAt: string
}

export interface DbMessage {
  id: string
  conversation_id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  timestamp: string
  model?: string
}

export interface DbMemory {
  id: string
  category: 'preference' | 'fact' | 'instruction' | 'approved'
  key: string
  value: string
  updatedAt: string
}

class MemoryService {
  private db: DatabaseSync | null = null

  constructor() {
    this.initDatabase()
  }

  private initDatabase(): void {
    try {
      const userDataPath = app.getPath('userData')
      const dataDir = join(userDataPath, 'data')
      if (!existsSync(dataDir)) {
        mkdirSync(dataDir, { recursive: true })
      }
      const dbPath = join(dataDir, 'tiyan.db')
      this.db = new DatabaseSync(dbPath)

      // Create tables using SQLite built into Node 22+
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS conversations (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          model TEXT NOT NULL,
          updatedAt TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS messages (
          id TEXT PRIMARY KEY,
          conversation_id TEXT NOT NULL,
          role TEXT NOT NULL,
          content TEXT NOT NULL,
          timestamp TEXT NOT NULL,
          model TEXT,
          FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS memories (
          id TEXT PRIMARY KEY,
          category TEXT NOT NULL,
          key TEXT NOT NULL,
          value TEXT NOT NULL,
          updatedAt TEXT NOT NULL
        );
      `)
    } catch (error) {
      console.error('[MemoryService] Init database error:', error)
    }
  }

  // ── Conversations & Messages ──────────────────────────────────────────────
  getConversations(): Array<DbConversation & { messages: DbMessage[] }> {
    if (!this.db) return []
    try {
      const stmt = this.db.prepare('SELECT * FROM conversations ORDER BY rowid DESC')
      const convs = stmt.all() as DbConversation[]
      return convs.map((c) => {
        const msgStmt = this.db!.prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY rowid ASC')
        const messages = msgStmt.all(c.id) as DbMessage[]
        return { ...c, messages }
      })
    } catch (error) {
      console.error('[MemoryService] getConversations error:', error)
      return []
    }
  }

  saveConversation(conv: {
    id: string
    title: string
    model: string
    updatedAt: string
    messages: Array<{
      id: string
      role: 'user' | 'assistant' | 'system'
      content: string
      timestamp: string
      model?: string
    }>
  }): void {
    if (!this.db) return
    try {
      const stmt = this.db.prepare(`
        INSERT INTO conversations (id, title, model, updatedAt)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET title = excluded.title, model = excluded.model, updatedAt = excluded.updatedAt
      `)
      stmt.run(conv.id, conv.title, conv.model, conv.updatedAt)

      // Replace messages
      this.db.prepare('DELETE FROM messages WHERE conversation_id = ?').run(conv.id)
      const msgStmt = this.db.prepare(`
        INSERT INTO messages (id, conversation_id, role, content, timestamp, model)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      for (const m of conv.messages) {
        msgStmt.run(m.id, conv.id, m.role, m.content, m.timestamp, m.model || null)
      }
    } catch (error) {
      console.error('[MemoryService] saveConversation error:', error)
    }
  }

  deleteConversation(id: string): void {
    if (!this.db) return
    try {
      this.db.prepare('DELETE FROM messages WHERE conversation_id = ?').run(id)
      this.db.prepare('DELETE FROM conversations WHERE id = ?').run(id)
    } catch (error) {
      console.error('[MemoryService] deleteConversation error:', error)
    }
  }

  // ── Memories ──────────────────────────────────────────────
  getMemories(): DbMemory[] {
    if (!this.db) return []
    try {
      const stmt = this.db.prepare('SELECT * FROM memories ORDER BY rowid DESC')
      return stmt.all() as DbMemory[]
    } catch (error) {
      console.error('[MemoryService] getMemories error:', error)
      return []
    }
  }

  saveMemory(mem: DbMemory): void {
    if (!this.db) return
    try {
      const stmt = this.db.prepare(`
        INSERT INTO memories (id, category, key, value, updatedAt)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET category = excluded.category, key = excluded.key, value = excluded.value, updatedAt = excluded.updatedAt
      `)
      stmt.run(mem.id, mem.category, mem.key, mem.value, mem.updatedAt)
    } catch (error) {
      console.error('[MemoryService] saveMemory error:', error)
    }
  }

  deleteMemory(id: string): void {
    if (!this.db) return
    try {
      this.db.prepare('DELETE FROM memories WHERE id = ?').run(id)
    } catch (error) {
      console.error('[MemoryService] deleteMemory error:', error)
    }
  }
}

export const memoryService = new MemoryService()
