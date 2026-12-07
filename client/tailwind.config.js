import path from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = path.dirname(fileURLToPath(import.meta.url)).replace(/\\/g, '/');
/** @type {import('tailwindcss').Config} */
export default {
  content: [`${dir}/index.html`, `${dir}/src/**/*.{ts,tsx}`],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: '#12B76A', 600: '#0B9A57', 500: '#12B76A', 400: '#34D08A', mint: '#DDF5E8' },
        surface: { DEFAULT: '#FFFFFF', 2: '#F3F6FB' },
        line: '#E6EAF2',
        ink: { DEFAULT: '#12261E', 2: '#6B7A86' },
        night: '#0F2A20',
        lime: '#DDF77B',
        warn: '#F5A524',
        danger: '#F04E6B',
      },
      fontFamily: { sans: ['Inter', 'Lato', 'system-ui', 'Segoe UI', 'sans-serif'] },
      borderRadius: { '4xl': '28px' },
      boxShadow: {
        card: '0 1px 2px rgba(20,40,80,.04), 0 12px 32px -14px rgba(30,60,110,.18)',
        pop: '0 18px 50px -10px rgba(20,40,80,.28)',
        glow: '0 10px 30px -8px rgba(18,183,106,.55)',
      },
      backgroundImage: {
        'brand-grad': 'linear-gradient(135deg,#19C77B 0%,#0B9A6B 55%,#0A7F7A 100%)',
        'hero-grad': 'linear-gradient(135deg,#0F3D2C 0%,#0B7A57 55%,#18B890 100%)',
      },
    },
  },
  plugins: [],
};
