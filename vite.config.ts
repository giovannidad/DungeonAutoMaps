import { defineConfig } from 'vite';

// Su GitHub Pages l'app vive in /DungeonAutoMaps/; in locale e dentro Tauri in /.
export default defineConfig({
  base: process.env.GITHUB_PAGES ? '/DungeonAutoMaps/' : '/',
});
