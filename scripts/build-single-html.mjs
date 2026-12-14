import fs from 'node:fs';
import path from 'node:path';
import { transformSync } from 'esbuild';

const rootDir = process.cwd();
const distDir = path.join(rootDir, 'dist');
const distAssetsDir = path.join(distDir, 'assets');

if (!fs.existsSync(distDir) || !fs.existsSync(distAssetsDir)) {
  throw new Error('dist/ not found. Run "npm run build" first.');
}

const indexHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
const assetFiles = fs.readdirSync(distAssetsDir);
const cssFiles = assetFiles.filter((f) => f.endsWith('.css')).sort();
const jsFiles = assetFiles.filter((f) => f.endsWith('.js')).sort();

if (cssFiles.length === 0 || jsFiles.length === 0) {
  throw new Error('Expected built CSS and JS files inside dist/assets/.');
}

const combinedCss = cssFiles
  .map((file) => fs.readFileSync(path.join(distAssetsDir, file), 'utf8'))
  .join('\n')
  .replace(/<\/style/gi, '<\\/style');

let combinedJs = jsFiles
  .map((file) => fs.readFileSync(path.join(distAssetsDir, file), 'utf8'))
  .join('\n');

// Inline local image paths referenced in the React bundle as base64 data URIs
const embeddedImages = [
  ['/src/assets/images/wingo_game_thumb_1796022309128.jpg', 'src/assets/images/wingo_game_thumb_1796022309128.jpg', 'image/jpeg'],
  ['/src/assets/images/member_avatar_one_1796022309311.jpg', 'src/assets/images/member_avatar_one_1796022309311.jpg', 'image/jpeg'],
  ['/src/assets/images/member_avatar_two_1796022311208.jpg', 'src/assets/images/member_avatar_two_1796022311208.jpg', 'image/jpeg'],
  ['/src/assets/images/member_avatar_three_1796022308978.jpg', 'src/assets/images/member_avatar_three_1796022308978.jpg', 'image/jpeg'],
  ['/src/assets/images/member_avatar_four_1796022310686.jpg', 'src/assets/images/member_avatar_four_1796022310686.jpg', 'image/jpeg'],
  ['/assets/aistudio/redeemCrown-BVSxo-0H_2816ad1b.png', 'public/assets/aistudio/redeemCrown-BVSxo-0H_2816ad1b.png', 'image/png'],
  ['/assets/aistudio/IMG_20261130_155506_477_76758125.jpg', 'public/assets/aistudio/IMG_20261130_155506_477_76758125.jpg', 'image/jpeg'],
  ['/assets/aistudio/IMG_20261130_124549_369_38572401.jpg', 'public/assets/aistudio/IMG_20261130_124549_369_38572401.jpg', 'image/jpeg'],
  ['/assets/aistudio/IMG_20261130_125703_235_fb323ef5.jpg', 'public/assets/aistudio/IMG_20261130_125703_235_fb323ef5.jpg', 'image/jpeg'],
  ['/assets/wingo_balls_0_9.jpg', 'public/assets/wingo_balls_0_9.jpg', 'image/jpeg'],
];

for (const [webPath, relDiskPath, mime] of embeddedImages) {
  const fullPath = path.join(rootDir, relDiskPath);
  if (fs.existsSync(fullPath)) {
    const b64 = fs.readFileSync(fullPath).toString('base64');
    const dataUri = `data:${mime};base64,${b64}`;
    combinedJs = combinedJs.split(webPath).join(dataUri);
  }
}

// Transform ES module output into an IIFE so the single HTML file works both on HTTP(S) and file://
const iifeResult = transformSync(combinedJs, {
  format: 'iife',
  target: ['es2020'],
  minify: true,
});

const safeJs = iifeResult.code.replace(/<\/script/gi, '<\\/script');

// Strip Vite's external <script type="module" ...> and <link rel="stylesheet" ...> tags
let singleHtml = indexHtml
  .replace(/<script[^>]*type="module"[^>]*src="[^"]+"[^>]*><\/script>\s*/gi, '')
  .replace(/<link[^>]*rel="stylesheet"[^>]*href="\/assets\/[^"]+"[^>]*>\s*/gi, '');

const styleBlock = `<style>\n${combinedCss}\n</style>`;
const userScriptBlock = `<script>window.__ZYRO_SINGLE_FILE__ = true;</script>\n<script>\n${safeJs}\n</script>`;
const adminScriptBlock = `<script>window.__ZYRO_SINGLE_FILE__ = true;window.__ZYRO_ADMIN_APP__ = true;</script>\n<script>\n${safeJs}\n</script>`;

const userHtml = indexHtml
  .replace('</head>', `${styleBlock}\n  </head>`)
  .replace('</body>', `${userScriptBlock}\n  </body>`);

const adminHtml = indexHtml
  .replace(/<title>[\s\S]*?<\/title>/i, '<title>ZYRO ADMIN — Operator Console</title>')
  .replace('</head>', `${styleBlock}\n  </head>`)
  .replace('</body>', `${adminScriptBlock}\n  </body>`);

const outRoot = path.join(rootDir, 'zyrobet-single.html');
const outAdminRoot = path.join(rootDir, 'zyrobet-admin.html');
const outDir = path.join(rootDir, 'SINGLE_HTML');
fs.mkdirSync(outDir, { recursive: true });
const outFolderFile = path.join(outDir, 'index.html');
const outAdminFolderFile = path.join(outDir, 'admin.html');

fs.writeFileSync(outRoot, userHtml, 'utf8');
fs.writeFileSync(outFolderFile, userHtml, 'utf8');
fs.writeFileSync(outAdminRoot, adminHtml, 'utf8');
fs.writeFileSync(outAdminFolderFile, adminHtml, 'utf8');

const sizeMb = (Buffer.byteLength(userHtml, 'utf8') / (1024 * 1024)).toFixed(2);
console.log(`Single HTML generated (${sizeMb} MB):`);
console.log(` - ${outRoot}`);
console.log(` - ${outFolderFile}`);
console.log(` - ${outAdminRoot}`);
console.log(` - ${outAdminFolderFile}`);
