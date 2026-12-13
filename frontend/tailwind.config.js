/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        surface: {
          950: '#090e1c',
          900: '#0b1122',
          850: '#121a2f',
          800: '#162038',
          700: '#24304d',
        },
        sakura: {
          blush: '#ffe4ef',
          soft: '#fbcfe8',
          glow: '#f472b6',
          hot: '#ec4899',
          deep: '#be185d',
        },
        risk: {
          high: '#ef4444',
          medium: '#f97316',
          caution: '#eab308',
          resolved: '#22c55e',
        },
      },
      fontFamily: {
        sans: ['Plus Jakarta Sans', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
    },
  },
  plugins: [],
}
