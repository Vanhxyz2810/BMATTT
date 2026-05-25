/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "Inter",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "Roboto",
          "sans-serif",
        ],
        mono: [
          "JetBrains Mono",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Consolas",
          "monospace",
        ],
      },
      colors: {
        border: "rgb(226 232 240)",
        ring: "rgb(15 23 42)",
        background: "rgb(248 250 252)",
        foreground: "rgb(15 23 42)",
        muted: {
          DEFAULT: "rgb(241 245 249)",
          foreground: "rgb(100 116 139)",
        },
        accent: {
          DEFAULT: "rgb(241 245 249)",
          foreground: "rgb(15 23 42)",
        },
        primary: {
          DEFAULT: "rgb(15 23 42)",
          foreground: "rgb(248 250 252)",
        },
        success: {
          DEFAULT: "rgb(22 101 52)",
          bg: "rgb(220 252 231)",
        },
        danger: {
          DEFAULT: "rgb(153 27 27)",
          bg: "rgb(254 226 226)",
        },
        warn: {
          DEFAULT: "rgb(133 77 14)",
          bg: "rgb(254 249 195)",
        },
      },
    },
  },
  plugins: [],
};
