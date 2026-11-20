/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/renderer/index.html',
    './src/renderer/src/**/*.{js,ts,jsx,tsx}'
  ],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#020b18',
          900: '#050d1a',
          800: '#0a1628',
          700: '#0d1f38',
          600: '#102848'
        },
        electric: {
          blue: '#3b82f6',
          'blue-dim': '#2563eb',
          cyan: '#06b6d4',
          'cyan-bright': '#22d3ee'
        }
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace']
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'spin-slow': 'spin 8s linear infinite'
      }
    }
  },
  plugins: []
}
