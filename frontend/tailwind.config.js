/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        'zama-primary': '#0ea5e9',
        'zama-accent': '#06b6d4',
        'zama-dark-card': '#191919',
        'zama-dark-border': '#333333',
        'zama-dark-hover': '#252525',
      },
      animation: {
        'in': 'fadeIn 0.2s ease-in',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
      },
    },
  },
  plugins: [],
}

