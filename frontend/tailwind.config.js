/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        surface: {
          950: '#090c10',
          900: '#0d1117',
          850: '#131922',
          800: '#161b22',
          700: '#21262d',
        },
        risk: {
          high: '#ef4444',
          medium: '#f97316',
          caution: '#eab308',
          resolved: '#22c55e',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
