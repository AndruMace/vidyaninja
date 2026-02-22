import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#090f1f',
        panel: '#101a31',
        border: '#27344d',
        accent: '#82a8ff',
        accentSoft: '#b39dff',
      },
      boxShadow: {
        card: '0 20px 50px -28px rgba(130, 168, 255, 0.65)',
      },
    },
  },
  plugins: [],
} satisfies Config
