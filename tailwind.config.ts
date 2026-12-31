import type { Config } from 'tailwindcss';

export default {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // palette carried over from the community-navigator build
        navy:  { DEFAULT: '#1e3a8a', dark: '#1e40af', deep: '#172554' },
        // deep: gold that passes WCAG AA (5.0:1) as text on white; DEFAULT/dark are for fills
        gold:  { DEFAULT: '#fbbf24', dark: '#f59e0b', deep: '#b45309' },
        steel: '#336699',
        cream: '#F8F8F6',
        // The public site takes its colors from the crest. The CRM keeps the ones above.
        crest: {
          ink: '#131c4f',    // text and dark panels
          royal: '#28309b',  // the ribbon
          sky: '#74aaf0',    // the stripes
          haze: '#dbe8fb',
          mist: '#eef4fd',
          sun: '#f7c51e',    // the border, for fills
          gold: '#855700',   // the border's gold as text on white (6:1)
        },
      },
      fontFamily: { display: ['var(--font-display)', 'ui-sans-serif', 'system-ui', 'sans-serif'] },
    },
  },
  plugins: [],
} satisfies Config;
