import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const root = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  base: "/vienna-trip/",
  build: {
    rollupOptions: {
      input: {
        main: resolve(root, "index.html"),
        shopping: resolve(root, "shopping.html"),
        food: resolve(root, "food.html"),
        deals: resolve(root, "deals.html"),
        map: resolve(root, "map.html"),
      },
    },
  },
});
