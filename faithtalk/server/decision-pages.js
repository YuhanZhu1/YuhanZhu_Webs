'use strict';
// Render builds from faithtalk/server. GitHub Pages publishes the repository root.
// Mirror only this explicit list of public assets. Never copy the server directory.
const fs = require('node:fs');
const path = require('node:path');
const source = path.join(__dirname, 'decision');
const target = path.resolve(__dirname, '../../decision');
const files = ['index.html', 'style.css', 'locales.js', 'format.js', 'endpoint.js', 'app.js'];

if (require.main === module) {
  fs.mkdirSync(target, { recursive: true });
  if (!fs.lstatSync(target).isDirectory()) throw Error('Invalid Pages output directory');
  for (const name of files) {
    const from = path.join(source, name);
    const to = path.join(target, name);
    if (!fs.lstatSync(from).isFile() || (fs.existsSync(to) && !fs.lstatSync(to).isFile())) {
      throw Error('Unexpected public asset type');
    }
    fs.copyFileSync(from, to);
  }
}
module.exports = { source, target, files };
