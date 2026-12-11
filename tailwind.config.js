/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Geist Variable"', '-apple-system', '"Segoe UI"', 'system-ui', 'sans-serif'],
        // Bedragen gebruiken Geist met vaste cijferbreedte (zie index.css) — rustiger dan een echte monospace
        mono: ['"Geist Variable"', '-apple-system', 'system-ui', 'sans-serif'],
        receipt: ['"Geist Mono Variable"', 'ui-monospace', 'monospace'],
      },
      colors: {
        accent: 'var(--accent)',
        label: 'var(--label)',
        'label-2': 'var(--label-2)',
        'label-3': 'var(--label-3)',
        separator: 'var(--separator)',
        surface: 'var(--surface)',
      },
      borderRadius: {
        '4xl': '28px',
      },
    },
  },
  darkMode: 'class',
}
