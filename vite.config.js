import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base: "./" ทำให้ asset path ใช้ได้ทั้งบน GitHub Pages (sub-path) และ hosting อื่น
export default defineConfig({
  plugins: [react()],
  base: "./",
});
