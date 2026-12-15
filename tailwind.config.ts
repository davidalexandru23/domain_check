import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/client/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        panel: "#0d131f",
        panel2: "#131c2e",
        panel3: "#1a253b",
        ink: "#e2e8f0",
        muted: "#8b9bb4",
        line: "#1e293b",
        cyanx: "#38bdf8",
        greenx: "#10b981",
        amberx: "#f59e0b",
        redx: "#ef4444"
      }
    }
  },
  plugins: []
} satisfies Config;
