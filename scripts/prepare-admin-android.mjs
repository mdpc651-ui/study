import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const distIndexPath = path.join(root, 'dist', 'index.html');
const capConfigPath = path.join(root, 'capacitor.config.json');
const stringsXmlPath = path.join(root, 'android', 'app', 'src', 'main', 'res', 'values', 'strings.xml');
const buildGradlePath = path.join(root, 'android', 'app', 'build.gradle');

if (fs.existsSync(distIndexPath)) {
  let html = fs.readFileSync(distIndexPath, 'utf8');
  if (!html.includes('__ZYRO_ADMIN_APP__')) {
    html = html.replace('</head>', '<script>window.__ZYRO_ADMIN_APP__ = true;</script>\n  </head>');
  }
  html = html.replace(/<title>[\s\S]*?<\/title>/i, '<title>ZYRO ADMIN</title>');
  fs.writeFileSync(distIndexPath, html, 'utf8');
}

if (fs.existsSync(capConfigPath)) {
  const cap = JSON.parse(fs.readFileSync(capConfigPath, 'utf8'));
  cap.appId = 'com.zyrobet.admin';
  cap.appName = 'ZYRO ADMIN';
  fs.writeFileSync(capConfigPath, JSON.stringify(cap, null, 2) + '\n', 'utf8');
}

if (fs.existsSync(stringsXmlPath)) {
  const stringsXml = `<?xml version='1.0' encoding='utf-8'?>
<resources>
    <string name="app_name">ZYRO ADMIN</string>
    <string name="title_activity_main">ZYRO ADMIN</string>
    <string name="package_name">com.zyrobet.admin</string>
    <string name="custom_url_scheme">com.zyrobet.admin</string>
</resources>
`;
  fs.writeFileSync(stringsXmlPath, stringsXml, 'utf8');
}

if (fs.existsSync(buildGradlePath)) {
  let gradle = fs.readFileSync(buildGradlePath, 'utf8');
  gradle = gradle.replace(/applicationId\s+"com\.zyrobet\.app"/g, 'applicationId "com.zyrobet.admin"');
  fs.writeFileSync(buildGradlePath, gradle, 'utf8');
}

console.log('Prepared Android project for ZYRO ADMIN APK (com.zyrobet.admin).');
