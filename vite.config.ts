import { defineConfig } from 'vite';
import pkg from './package.json';

export default defineConfig({
  base: '/ridge-run/',
  // タイトル画面の隅に出すバージョン番号
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
});
