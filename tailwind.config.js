/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      colors: {
        ink: "#0a0a0f",
        panel: "#13131c",
        win: "#22c55e",
        loss: "#ef4444",
        accent: "#a855f7",
      },
    },
  },
  plugins: [],
};
