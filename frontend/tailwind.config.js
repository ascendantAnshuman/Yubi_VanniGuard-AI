/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      fontSize: {
        "vg-xs": ["12px", { lineHeight: "16px" }],
        "vg-sm": ["13px", { lineHeight: "18px" }],
        "vg-base": ["14px", { lineHeight: "20px" }],
        "vg-md": ["16px", { lineHeight: "22px" }],
        "vg-lg": ["20px", { lineHeight: "26px" }],
        "vg-xl": ["24px", { lineHeight: "30px" }],
      },
      borderRadius: {
        card: "6px",
        control: "4px",
      },
      colors: {
        vg: {
          bg: "var(--vg-bg)",
          surface: "var(--vg-surface)",
          muted: "var(--vg-surface-muted)",
          sidebar: "var(--vg-sidebar)",
          border: "var(--vg-border)",
          text: "var(--vg-text)",
          "text-muted": "var(--vg-text-muted)",
          "text-subtle": "var(--vg-text-subtle)",
          accent: "#0F766E",
          "accent-hover": "#0D655E",
          safe: "#15803D",
          warn: "#B45309",
          crit: "#B91C1C",
        },
      },
    },
  },
  plugins: [],
};
