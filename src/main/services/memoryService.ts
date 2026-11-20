import initSqlJs, { Database } from 'sql.js'
import { join } from 'path'
import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'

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
  private db: Database | null = null
  private dbPath: string = ''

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
      this.dbPath = join(dataDir, 'tiyan.db')

      // Locate sql-wasm.wasm binary in node_modules
      // In electron-vite main process, app.getAppPath() points to project root or unpacked path
      let wasmPath = join(app.getAppPath(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm')
      if (!existsSync(wasmPath)) {
        // Fallback for production or alternate layouts
        wasmPath = join(__dirname, '../../node_modules/sql.js/dist/sql-wasm.wasm')
      }

      const fileBuffer = existsSync(wasmPath) ? readFileSync(wasmPath) : undefined
      const wasmArrayBuffer = fileBuffer
        ? (fileBuffer.buffer.slice(fileBuffer.byteOffset, fileBuffer.byteOffset + fileBuffer.byteLength) as ArrayBuffer)
        : undefined

      initSqlJs({
        wasmBinary: wasmArrayBuffer,
        useOldExtensionFunctions: true
      }).then((SQL) => {
        let dbBuffer: Buffer | undefined = undefined
        if (existsSync(this.dbPath)) {
          try {
            dbBuffer = readFileSync(this.dbPath)
          } catch {
            // ignore
          }
        }

        this.db = dbBuffer ? new SQL.Database(dbBuffer) : new SQL.Database()

        // Create tables
        this.db.run(`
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
        this.persist()
      }).catch((err) => {
        console.error('[MemoryService] Failed to initialize sql.js WASM:', err)
      })
    } catch (error) {
      console.error('[MemoryService] Init database error:', error)
    }
  }

  private persist(): void {
    if (!this.db || !this.dbPath) return
    try {
      const data = this.db.export()
      const buffer = Buffer.from(data)
      writeFileSync(this.dbPath, buffer)
    } catch (error) {
      console.error('[MemoryService] Persist error:', error)
    }
  }

  // ── Conversations & Messages ──────────────────────────────────────────────
  getConversations(): Array<DbConversation & { messages: DbMessage[] }> {
    if (!this.db) return []
    try {
      const stmt = this.db.prepare('SELECT * FROM conversations ORDER BY rowid DESC')
      const convs: DbConversation[] = []
      while (stmt.step()) {
        convs.push(stmt.getAsObject() as unknown as DbConversation)
      }
      stmt.free()

      return convs.map((c) => {
        const msgStmt = this.db!.prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY rowid ASC')
        msgStmt.bind([c.id])
        const messages: DbMessage[] = []
        while (msgStmt.step()) {
          messages.push(msgStmt.getAsObject() as unknown as DbMessage)
        }
        msgStmt.free()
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
      this.db.run(
        `INSERT INTO conversations (id, title, model, updatedAt) VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET title = excluded.title, model = excluded.model, updatedAt = excluded.updatedAt`,
        [conv.id, conv.title, conv.model, conv.updatedAt]
      )

      this.db.run('DELETE FROM messages WHERE conversation_id = ?', [conv.id])
      for (const m of conv.messages) {
        this.db.run(
          `INSERT INTO messages (id, conversation_id, role, content, timestamp, model) VALUES (?, ?, ?, ?, ?, ?)`,
          [m.id, conv.id, m.role, m.content, m.timestamp, m.model || null]
        )
      }
      this.persist()
    } catch (error) {
      console.error('[MemoryService] saveConversation error:', error)
    }
  }

  deleteConversation(id: string): void {
    if (!this.db) return
    try {
      this.db.run('DELETE FROM messages WHERE conversation_id = ?', [id])
      this.db.run('DELETE FROM conversations WHERE id = ?', [id])
      this.persist()
    } catch (error) {
      console.error('[MemoryService] deleteConversation error:', error)
    }
  }

  // ── Memories ──────────────────────────────────────────────
  getMemories(): DbMemory[] {
    if (!this.db) return []
    try {
      const stmt = this.db.prepare('SELECT * FROM memories ORDER BY rowid DESC')
      const memories: DbMemory[] = []
      while (stmt.step()) {
        memories.push(stmt.getAsObject() as unknown as DbMemory)
      }
      stmt.free()
      return memories
    } catch (error) {
      console.error('[MemoryService] getMemories error:', error)
      return []
    }
  }

  saveMemory(mem: DbMemory): void {
    if (!this.db) return
    try {
      this.db.run(
        `INSERT INTO memories (id, category, key, value, updatedAt) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET category = excluded.category, key = excluded.key, value = excluded.value, updatedAt = excluded.updatedAt`,
        [mem.id, mem.category, mem.key, mem.value, mem.updatedAt]
      )
      this.persist()
    } catch (error) {
      console.error('[MemoryService] saveMemory error:', error)
    }
  }

  deleteMemory(id: string): void {
    if (!this.db) return
    try {
      this.db.run('DELETE FROM memories WHERE id = ?', [id])
      this.persist()
    } catch (error) {
      console.error('[MemoryService] deleteMemory error:', error)
    }
  }
}

export const memoryService = new MemoryService()
