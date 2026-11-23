# TIYAN AI — Windows Desktop AI Assistant

Welcome to **TIYAN AI**, a powerful, secure, and feature-rich desktop AI assistant built specifically for Windows 11. Designed for privacy, flexibility, and high productivity, TIYAN AI brings multi-provider cloud AI (OpenAI, Anthropic), local AI runtimes (Ollama), private vector/RAG memory, voice speech-to-text, and live web search right to your desktop.

---

## 🌟 Key Features

- **Multi-Provider AI & Automatic Failover**: Seamlessly switch between primary and fallback AI providers (OpenAI, Anthropic, or custom endpoints like OmniRoute), complete with automatic failover and direct cloud API key support.
- **Local Memory & SQLite Storage**: Keep your context and personal notes secure with local SQLite database storage and intelligent RAG memory service.
- **Voice Speech-to-Text (STT)**: Direct audio transcription built into your workflow with forced English STT language support.
- **Advanced Tools & PDF Extraction**: Extract text from PDFs, perform live web search, and execute multi-step tool chaining safely within Electron.
- **Secure Licensing**: Built-in Gumroad license verification with HMAC SQLite caching.
- **Modern Windows UI**: Crafted with React 18, TypeScript, Tailwind CSS, and Framer Motion for smooth, dark-mode first desktop interactions.

---

## 💻 System Requirements

- **Operating System**: Windows 11 (64-bit) or Windows 10 (64-bit)
- **Memory**: 4 GB RAM minimum (8 GB recommended for local Ollama models)
- **Disk Space**: 200 MB for app installation + space for local models if using Ollama.

---

## 📦 Installation Guide

1. **Download the Installer**: Download the latest `TIYAN-AI-Setup-X.X.X.exe` from your Gumroad purchase delivery link or release page.
2. **Run the Installer**: Double-click the installer executable. You can choose whether to install for just yourself or all users, and select your installation directory.
3. **Launch the App**: Once installed, launch TIYAN AI from your desktop shortcut or Windows Start Menu.

---

## 🔑 Activating Your Gumroad License

1. Open **TIYAN AI** and navigate to the **Settings** tab.
2. Enter your **Gumroad License Key** provided in your purchase receipt.
3. Click **Verify License**. The license status will activate instantly and cache securely on your machine.

---

## ⚙️ Configuring AI Providers & API Keys

TIYAN AI allows you to bring your own API keys or use local models:
- **Cloud Providers**: Head to **Settings -> AI Providers** to input your OpenAI or Anthropic API keys, configure primary/fallback models, and set failover rules.
- **Local Ollama**: Ensure Ollama is running locally (`http://localhost:11434`) to leverage fully offline models without data leaving your machine.
- **OmniRoute**: Configure custom router endpoints effortlessly in Settings.

---

## 🛠️ Development & Source Build (For Advanced Users)

If you have received access to the source code repository and wish to build from source:

```bash
# Clone the repository
git clone https://github.com/roysubhadeep042-art/tiyan-ai.git
cd tiyan-ai

# Install dependencies
npm install

# Run in development mode (Electron + Vite)
npm run dev

# Build production Windows NSIS installer
npm run dist:win
```

---

## 👨‍💻 Author & Attribution

Developed by **Subhadeep Roy (শুভদীপ রায়)**.

---

## 📄 License

Copyright © TIYAN AI. All rights reserved. Distributed under the terms specified in your purchase agreement.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
