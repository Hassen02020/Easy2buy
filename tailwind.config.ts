import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        forest: {
          50: "#f0fdf4",
          100: "#dcfce7",
          200: "#bbf7d0",
          300: "#86efac",
          400: "#4ade80",
          500: "#22c55e",
          600: "#16a34a",
          700: "#15803d",
          800: "#166534",
          900: "#14532d",
          950: "#052e16",
        },
        // Identité Easy2Buy : bleu principal #003878 (brand-700) et accent orange chaleureux.
        // Le texte blanc sur brand-700 : 12,2:1 ; sur accent-600 : 5,2:1 (AA).
        brand: {
          50: "#eef4fb", 100: "#d9e6f5", 200: "#b3cdea", 300: "#7fa8d6", 400: "#4a7fbc",
          500: "#1f5a9e", 600: "#0a4789", 700: "#003878", 800: "#002d61", 900: "#00214a",
        },
        accent: {
          50: "#fff7ed", 100: "#ffedd5", 200: "#fed7aa", 300: "#fdba74", 400: "#fb923c",
          500: "#f97316", 600: "#c2410c", 700: "#9a3412",
        },
        cream: {
          50: "#fefdf8",
          100: "#fdf9ec",
          200: "#faf0cc",
          300: "#f5e2a0",
        },
      },
      fontFamily: {
        // Pile système compatible arabe : aucune police distante (rapide sur réseau mobile)
        sans: ["var(--font-geist-sans)", "system-ui", "-apple-system", "Segoe UI", "Noto Sans Arabic", "Tahoma", "sans-serif"],
      },
      animation: {
        "fade-up": "fadeUp 0.6s ease-out forwards",
        "float": "float 3s ease-in-out infinite",
      },
      keyframes: {
        fadeUp: {
          "0%": { opacity: "0", transform: "translateY(20px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        float: {
          "0%, 100%": { transform: "translateY(0px)" },
          "50%": { transform: "translateY(-8px)" },
        },
      },
    },
  },
  plugins: [],
};

export default config;
