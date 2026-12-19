/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: "#09090B",
        panel: "#0F0F11",
        raised: "#131316",
        line: "#1F1F23",
        line2: "#2A2A30",
        signal: "#C6F432",
      },
      fontFamily: {
        sans: ["Geist", "Inter", "Segoe UI", "sans-serif"],
        mono: ["JetBrains Mono", "Cascadia Code", "Consolas", "monospace"],
      },
      borderRadius: { md: "6px", lg: "8px" },
    },
  },
  plugins: [],
};
