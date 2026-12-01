/** @type {import('tailwindcss').Config} */
// Esquema de cores original do WitHub (navy #003C5F, azul #0B5FFF, violeta do logo #6425F0).
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#0D1117",
        graphite: "#161B22",
        line: "#D7DCE3",
        "line-soft": "#E9ECF1",
        canvas: "#FFFFFF",
        cloud: "#F6F7F9",
        muted: "#57606A",
        navy: {
          DEFAULT: "#003C5F",
          900: "#002E49",
          800: "#003C5F",
          700: "#0A4D75",
          50: "#E8F0F5",
        },
        blue: {
          DEFAULT: "#0B5FFF",
          50: "#EDF3FF",
          100: "#DCE7FF",
          600: "#0B5FFF",
          700: "#0A4FD1",
        },
        violet: {
          DEFAULT: "#6425F0",
          50: "#F2EBFF",
          600: "#6425F0",
        },
        approved: "#166F45",
        "approved-bg": "#E6F5EC",
        review: "#8A5A0A",
        "review-bg": "#FCF0DC",
        draft: "#57606A",
        "draft-bg": "#EEF0F3",
      },
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"],
        display: ["'Familjen Grotesk'", "Inter", "ui-sans-serif", "sans-serif"],
        mono: ["IBM Plex Mono", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      backgroundImage: {
        "brand-gradient": "linear-gradient(180deg, #003C5F 0%, #003C5F 100%)",
        "logo-gradient": "linear-gradient(90deg, #0B5FFF 0%, #6425F0 100%)",
      },
      boxShadow: {
        card: "0 1px 2px rgba(13,17,23,0.04), 0 0 0 1px rgba(13,17,23,0.02)",
        raised: "0 12px 32px -8px rgba(0,60,95,0.18), 0 2px 6px rgba(13,17,23,0.06)",
        window: "0 40px 80px -24px rgba(0,46,73,0.35), 0 0 0 1px rgba(13,17,23,0.06)",
      },
      maxWidth: {
        content: "1240px",
      },
      keyframes: {
        enter: { from: { opacity: "0", transform: "translateY(14px)" }, to: { opacity: "1", transform: "none" } },
        pulseLine: { "0%": { offsetDistance: "0%" }, "100%": { offsetDistance: "100%" } },
      },
      animation: {
        enter: "enter .8s cubic-bezier(0.16,1,0.3,1) both",
      },
    },
  },
  plugins: [],
};
