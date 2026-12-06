// Content lives in data/: JSON lists, Markdown pages and uploaded files.
// Files are small, so every request reads them fresh; writes go to a temp file
// first and are renamed into place, so a crash never leaves half a file.
// (Node 10 compatible: no optional chaining, no fs.promises.)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA = path.join(__dirname, '..', 'data');
const UPLOADS = path.join(DATA, 'uploads');
const PAGES = ['historia', 'nosotros'];
const UPLOAD_KINDS = {
  cancionero: ['.pdf'],
  descargas: ['.pdf', '.doc', '.docx', '.mp3', '.zip', '.jpg', '.png'],
  fotos: ['.jpg', '.jpeg', '.png', '.webp'],
};

function writeAtomic(file, text) {
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

function readJson(name, fallback) {
  try {
    return JSON.parse(fs.readFileSync(path.join(DATA, name + '.json'), 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return fallback;
    throw e;
  }
}

function writeJson(name, value) {
  writeAtomic(path.join(DATA, name + '.json'), JSON.stringify(value, null, 2) + '\n');
}

// A page is Markdown whose first "# " line is its title
function readPage(name) {
  let text = '';
  try { text = fs.readFileSync(path.join(DATA, 'pages', name + '.md'), 'utf8'); } catch (e) { /* empty page */ }
  const m = /^#\s+(.+)\n?/.exec(text);
  return { title: m ? m[1].trim() : '', body: m ? text.slice(m[0].length).trim() : text.trim() };
}

function writePage(name, title, body) {
  writeAtomic(path.join(DATA, 'pages', name + '.md'), '# ' + title.trim() + '\n\n' + body.trim() + '\n');
}

function slug(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'archivo';
}

// Saves an upload under a readable, unused name: "la-hiedra.pdf", "la-hiedra-2.pdf"
function saveUpload(kind, originalName, buffer) {
  const allowed = UPLOAD_KINDS[kind];
  if (!allowed) throw new Error('Tipo de archivo desconocido');
  const ext = path.extname(originalName).toLowerCase();
  if (allowed.indexOf(ext) === -1) throw new Error('Formato no permitido (' + allowed.join(', ') + ')');
  const dir = path.join(UPLOADS, kind);
  fs.mkdirSync(dir, { recursive: true });
  const base = slug(path.basename(originalName, ext));
  let name = base + ext;
  for (let i = 2; fs.existsSync(path.join(dir, name)); i++) name = base + '-' + i + ext;
  fs.writeFileSync(path.join(dir, name), buffer);
  return name;
}

// Removes the files that a list referenced before a save and no longer does
function removeOrphans(kind, before, after) {
  const keep = {};
  after.forEach(function (item) { if (item.file) keep[item.file] = true; });
  before.forEach(function (item) {
    if (item.file && !keep[item.file]) {
      const file = path.join(UPLOADS, kind, path.basename(item.file));
      fs.unlink(file, function () { /* already gone is fine */ });
    }
  });
}

function fileSize(kind, file) {
  try { return fs.statSync(path.join(UPLOADS, kind, path.basename(file))).size; } catch (e) { return 0; }
}

function newId() { return crypto.randomBytes(4).toString('hex'); }

module.exports = {
  DATA, UPLOADS, PAGES, UPLOAD_KINDS,
  readJson, writeJson, readPage, writePage, saveUpload, removeOrphans, fileSize, newId, slug,
};
