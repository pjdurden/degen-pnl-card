import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base must match the GitHub Pages sub-path: https://<user>.github.io/degen-pnl-card/
export default defineConfig({
  base: "/degen-pnl-card/",
  plugins: [react()],
  test: {
    environment: "node",
  },
});
