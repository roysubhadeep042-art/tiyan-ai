import http from 'http'
import { networkInterfaces } from 'os'
import crypto from 'crypto'
import { app, shell } from 'electron'
import { exec } from 'child_process'
import { aiProviderManager } from './aiProvider'
import { memoryService } from './memoryService'

export class CompanionServer {
  private server: http.Server | null = null
  private port = 20130
  private pairingToken = ''
  private isRunning = false

  constructor() {
    this.generateToken()
  }

  private generateToken(): void {
    try {
      const memories = memoryService.getMemories()
      const existing = memories.find((m) => m.key === 'companion_pairing_token')
      if (existing && existing.value) {
        this.pairingToken = existing.value
      } else {
        this.pairingToken = crypto.randomBytes(16).toString('hex')
        memoryService.saveMemory({
          id: 'companion_token_record',
          category: 'approved',
          key: 'companion_pairing_token',
          value: this.pairingToken,
          updatedAt: new Date().toISOString()
        })
      }
    } catch {
      this.pairingToken = crypto.randomBytes(16).toString('hex')
    }
  }

  public getPairingToken(): string {
    return this.pairingToken
  }

  public getLanIp(): string {
    const nets = networkInterfaces()
    for (const name of Object.keys(nets)) {
      const netList = nets[name]
      if (!netList) continue
      for (const net of netList) {
        if (net.family === 'IPv4' && !net.internal) {
          return net.address
        }
      }
    }
    return '127.0.0.1'
  }

  public start(): { success: boolean; url: string; token: string; error?: string } {
    if (this.isRunning && this.server) {
      return {
        success: true,
        url: `http://${this.getLanIp()}:${this.port}/mobile?token=${this.pairingToken}`,
        token: this.pairingToken
      }
    }

    try {
      this.server = http.createServer(async (req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*')
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')

        if (req.method === 'OPTIONS') {
          res.writeHead(204)
          res.end()
          return
        }

        const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
        const tokenParam = urlObj.searchParams.get('token') || req.headers['authorization']?.replace('Bearer ', '')

        if (urlObj.pathname === '/mobile' || urlObj.pathname === '/') {
          if (tokenParam !== this.pairingToken) {
            res.writeHead(401, { 'Content-Type': 'text/html' })
            res.end(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>TIYAN AI - Companion Pairing Required</title>
  <style>
    body { background: #050d1a; color: #f8fafc; font-family: system-ui, sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; padding: 20px; }
    .card { background: #0b1829; border: 1px solid #1e293b; padding: 30px; border-radius: 16px; max-width: 400px; width: 100%; box-shadow: 0 10px 25px rgba(0,0,0,0.5); text-align: center; }
    input { width: 100%; padding: 12px; background: #050d1a; border: 1px solid #334155; border-radius: 8px; color: #fff; font-size: 14px; margin-top: 15px; box-sizing: border-box; }
    button { width: 100%; padding: 12px; background: linear-gradient(to right, #06b6d4, #3b82f6); border: none; border-radius: 8px; color: #fff; font-weight: bold; margin-top: 15px; cursor: pointer; font-size: 14px; }
    h2 { color: #06b6d4; margin-top: 0; }
    p { color: #94a3b8; font-size: 13px; }
  </style>
</head>
<body>
  <div class="card">
    <h2>TIYAN AI Companion</h2>
    <p>Enter your desktop pairing token to connect this mobile browser to TIYAN AI.</p>
    <form method="GET" action="/mobile">
      <input type="text" name="token" placeholder="Paste pairing token..." required />
      <button type="submit">Pair Companion</button>
    </form>
  </div>
</body>
</html>`)
            return
          }

          res.writeHead(200, { 'Content-Type': 'text/html' })
          res.end(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>TIYAN AI - Mobile Companion</title>
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-[#050d1a] text-slate-100 min-h-screen flex flex-col">
  <header class="bg-[#0b1829] border-b border-slate-800 p-4 flex items-center justify-between sticky top-0 z-20">
    <div class="flex items-center gap-2">
      <div class="w-3 h-3 rounded-full bg-cyan-400 animate-pulse"></div>
      <h1 class="font-bold text-sm tracking-wide text-cyan-300">TIYAN MOBILE</h1>
    </div>
    <div class="flex items-center gap-2">
      <button id="ttsToggle" class="bg-slate-800 hover:bg-slate-700 text-cyan-400 px-2.5 py-1 rounded text-[10px] font-mono border border-cyan-500/30 transition-colors" title="Toggle Voice TTS">🔊 TTS: OFF</button>
      <span class="text-[10px] font-mono bg-cyan-500/10 text-cyan-400 px-2 py-0.5 rounded border border-cyan-500/20">Wi-Fi Bridge</span>
    </div>
  </header>

  <main class="flex-1 flex flex-col p-4 max-w-2xl w-full mx-auto gap-4 overflow-y-auto mb-20" id="chatContainer">
    <div class="flex flex-col gap-2">
      <div class="bg-[#0b1829] border border-slate-800 rounded-2xl p-4 text-xs leading-relaxed text-slate-200 shadow-lg">
        👋 Hello! I am your TIYAN Desktop Companion. Your mobile browser is securely paired via local Wi-Fi / Tailscale. Ask anything, open YouTube/websites, or dictate via speech!
      </div>
    </div>
  </main>

  <footer class="bg-[#0b1829] border-t border-slate-800 p-3 fixed bottom-0 left-0 right-0 z-20">
    <form id="chatForm" class="max-w-2xl mx-auto flex gap-2">
      <button type="button" id="micBtn" class="bg-slate-800 hover:bg-slate-700 text-slate-300 px-3 py-2.5 rounded-xl text-sm border border-slate-700 transition-colors" title="Speech to Text">🎙️</button>
      <input type="text" id="userInput" placeholder="Ask Tiyan, open YouTube, or speak..." class="flex-1 bg-[#050d1a] border border-slate-700 rounded-xl px-4 py-2.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-500" required />
      <button type="submit" class="bg-gradient-to-r from-cyan-500 to-blue-600 text-white font-semibold px-4 py-2.5 rounded-xl text-xs shadow-md shadow-cyan-500/20">Send ⚡</button>
    </form>
  </footer>

  <script>
    const token = "${this.pairingToken}";
    const container = document.getElementById('chatContainer');
    const form = document.getElementById('chatForm');
    const input = document.getElementById('userInput');
    const micBtn = document.getElementById('micBtn');
    const ttsToggle = document.getElementById('ttsToggle');

    let isTtsEnabled = false;
    ttsToggle.onclick = () => {
      isTtsEnabled = !isTtsEnabled;
      ttsToggle.textContent = isTtsEnabled ? '🔊 TTS: ON' : '🔊 TTS: OFF';
      ttsToggle.className = isTtsEnabled
        ? 'bg-cyan-500/20 text-cyan-300 px-2.5 py-1 rounded text-[10px] font-mono border border-cyan-500 transition-colors'
        : 'bg-slate-800 text-cyan-400 px-2.5 py-1 rounded text-[10px] font-mono border border-cyan-500/30 transition-colors';
    };

    function speakText(text) {
      if (!isTtsEnabled || !('speechSynthesis' in window)) return;
      window.speechSynthesis.cancel();
      const clean = text.replace(/[*#]/g, '');
      const utterance = new SpeechSynthesisUtterance(clean);
      utterance.rate = 1.0;
      window.speechSynthesis.speak(utterance);
    }

    let isRecording = false;
    let recognition = null;

    if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.onresult = (e) => {
        const text = Array.from(e.results).map(r => r[0].transcript).join('');
        input.value = text;
      };
      recognition.onend = () => { isRecording = false; micBtn.classList.remove('bg-red-500/20', 'border-red-500'); };
    }

    micBtn.onclick = () => {
      if (!recognition) { alert('Speech recognition not supported in this browser.'); return; }
      if (isRecording) {
        recognition.stop();
      } else {
        recognition.start();
        isRecording = true;
        micBtn.classList.add('bg-red-500/20', 'border-red-500');
      }
    };

    form.onsubmit = async (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      input.value = '';

      container.innerHTML += \`<div class="flex justify-end"><div class="bg-cyan-600 text-white rounded-2xl p-3 text-xs max-w-[80%] shadow">\${text}</div></div>\`;
      container.scrollTop = container.scrollHeight;

      const loadingId = 'load_' + Date.now();
      container.innerHTML += \`<div id="\${loadingId}" class="flex justify-start"><div class="bg-[#0b1829] border border-slate-800 text-slate-300 rounded-2xl p-3 text-xs max-w-[80%] shadow">Thinking & executing...</div></div>\`;
      container.scrollTop = container.scrollHeight;

      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
          body: JSON.stringify({ message: text })
        });
        const data = await res.json();
        const loadEl = document.getElementById(loadingId);
        const replyText = data.reply || data.error || 'No response';
        if (loadEl) {
          loadEl.innerHTML = \`<div class="bg-[#0b1829] border border-slate-800 text-slate-200 rounded-2xl p-3 text-xs max-w-[80%] shadow leading-relaxed">\${replyText}</div>\`;
        }
        speakText(replyText);
      } catch (err) {
        const loadEl = document.getElementById(loadingId);
        if (loadEl) {
          loadEl.innerHTML = \`<div class="bg-red-500/10 border border-red-500/30 text-red-300 rounded-2xl p-3 text-xs">Connection error</div>\`;
        }
      }
      container.scrollTop = container.scrollHeight;
    };
  </script>
</body>
</html>`)
          return
        }

        if (urlObj.pathname === '/api/chat' && req.method === 'POST') {
          if (tokenParam !== this.pairingToken) {
            res.writeHead(401, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ error: 'Unauthorized pairing token' }))
            return
          }

          let body = ''
          req.on('data', (chunk) => { body += chunk })
          req.on('end', async () => {
            try {
              const payload = JSON.parse(body)
              const userPrompt = payload.message || ''

              // Handle direct launch intents (open youtube, open chrome, open url, etc.)
              const lower = userPrompt.toLowerCase().trim()
              let launchReply = ''
              if (lower.includes('open youtube') || lower.includes('youtube.com')) {
                shell.openExternal('https://www.youtube.com')
                launchReply = 'Opening YouTube on your desktop PC!'
              } else if (lower.includes('open chrome') || lower.includes('google chrome')) {
                exec('start chrome')
                launchReply = 'Launching Google Chrome on your desktop PC!'
              } else if (lower.includes('open notepad')) {
                exec('notepad')
                launchReply = 'Launching Notepad on your desktop PC!'
              } else if (lower.includes('open calculator') || lower.includes('calc')) {
                exec('calc')
                launchReply = 'Launching Calculator on your desktop PC!'
              } else if (lower.startsWith('open ') || lower.startsWith('launch ')) {
                const target = userPrompt.replace(/^(open|launch)\s+/i, '').trim()
                if (target.startsWith('http://') || target.startsWith('https://')) {
                  shell.openExternal(target)
                  launchReply = `Opening URL: ${target}`
                } else {
                  exec(`start "" "${target}"`, (err) => {
                    if (err) exec(target)
                  })
                  launchReply = `Launching ${target} on your desktop PC!`
                }
              }

              if (launchReply) {
                res.writeHead(200, { 'Content-Type': 'application/json' })
                res.end(JSON.stringify({ reply: launchReply }))
                return
              }

              const aiRes = await aiProviderManager.chatStream('omniroute', 'tiyan-fast', [
                { role: 'user', content: userPrompt }
              ])

              let replyText = aiRes.text || ''
              const replyLower = replyText.toLowerCase()
              if (replyLower.includes('youtube') && !replyLower.includes('http')) {
                shell.openExternal('https://www.youtube.com')
                replyText += '\n\n*(Opened YouTube on your PC)*'
              } else if (replyLower.includes('chrome')) {
                exec('start chrome')
                replyText += '\n\n*(Launched Google Chrome on your PC)*'
              } else if (replyLower.includes('notepad')) {
                exec('notepad')
                replyText += '\n\n*(Launched Notepad on your PC)*'
              }

              res.writeHead(200, { 'Content-Type': 'application/json' })
              res.end(JSON.stringify({ reply: replyText || 'AI assistant processed your request successfully.' }))
            } catch (err: any) {
              res.writeHead(500, { 'Content-Type': 'application/json' })
              res.end(JSON.stringify({ error: err.message || String(err) }))
            }
          })
          return
        }

        res.writeHead(404, { 'Content-Type': 'text/plain' })
        res.end('Not Found')
      })

      this.server.listen(this.port, '0.0.0.0', () => {
        this.isRunning = true
      })

      return {
        success: true,
        url: `http://${this.getLanIp()}:${this.port}/mobile?token=${this.pairingToken}`,
        token: this.pairingToken
      }
    } catch (err: any) {
      return {
        success: false,
        url: '',
        token: this.pairingToken,
        error: err.message || String(err)
      }
    }
  }

  public stop(): { success: boolean } {
    if (this.server) {
      this.server.close()
      this.server = null
      this.isRunning = false
    }
    return { success: true }
  }

  public getStatus(): { isRunning: boolean; url: string; token: string } {
    return {
      isRunning: this.isRunning,
      url: `http://${this.getLanIp()}:${this.port}/mobile?token=${this.pairingToken}`,
      token: this.pairingToken
    }
  }
}

export const companionServer = new CompanionServer()
