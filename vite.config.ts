import { defineConfig } from 'vite';
import pkg from './package.json';
import { NEWS } from './src/data/news';

// お知らせのいちばん新しいバージョンと package.json の version がずれていたらビルドを止める
if (NEWS[0].version !== pkg.version) throw new Error(`お知らせ（src/data/news.ts）の最新 ${NEWS[0].version} と package.json の version ${pkg.version} が違います`);

export default defineConfig({
  base: '/ridge-run/',
  // タイトル画面の隅に出すバージョン番号
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
});
