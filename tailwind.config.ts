import type { Config } from 'tailwindcss'

const config: Config = {
  darkMode: 'class',
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        bw: {
          bg:            'var(--bw-bg)',
          'surface-1':   'var(--bw-surface-1)',
          'surface-2':   'var(--bw-surface-2)',
          'surface-3':   'var(--bw-surface-3)',
          border:        'var(--bw-border)',
          'border-muted':'var(--bw-border-muted)',
          text:          'var(--bw-text)',
          'text-muted':  'var(--bw-text-muted)',
          'text-subtle': 'var(--bw-text-subtle)',
          primary:       'var(--bw-primary)',
          'primary-hover':'var(--bw-primary-hover)',
          'primary-muted':'var(--bw-primary-muted)',
          teal:          'var(--bw-teal)',
          'teal-muted':  'var(--bw-teal-muted)',
          glow:          'var(--bw-glow)',
        },
        aqi: {
          good:       '#10B981',
          satisfactory:'#84CC16',
          moderate:   '#F59E0B',
          poor:       '#F97316',
          'very-poor':'#EF4444',
          severe:     '#991B1B',
        },
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'monospace'],
      },
      boxShadow: {
        'glow-sm':  '0 0 12px var(--bw-glow)',
        'glow-md':  '0 0 24px var(--bw-glow)',
        'card':     '0 1px 3px rgba(0,0,0,0.3), 0 1px 2px rgba(0,0,0,0.2)',
        'card-hover':'0 4px 12px rgba(0,0,0,0.4)',
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'float':      'float 3s ease-in-out infinite',
      },
      keyframes: {
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%':      { transform: 'translateY(-4px)' },
        },
      },
      backdropBlur: {
        xs: '2px',
      },
    },
  },
  plugins: [],
}
export default config
