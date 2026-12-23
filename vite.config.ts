import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base "./" para que el build funcione servido desde Home Assistant en /local/casa/
export default defineConfig({
  base: "./",
  plugins: [react()],
});
