// Admin API. Lists are saved whole (the admin edits them in the browser and
// sends the full list back), validated here first. Every route needs the
// admin cookie (mounted behind auth.requireApi in index.js).
const express = require('express');
const store = require('./store');
const md = require('./markdown');

const router = express.Router();

function str(v, max) { return String(v == null ? '' : v).trim().slice(0, max || 500); }
function fileName(v) { return str(v, 200).replace(/[\/\\]/g, ''); }
function isUrl(v) { return /^https?:\/\/\S+$/.test(v); }

class Invalid extends Error {}
function check(cond, message) { if (!cond) throw new Invalid(message); }

function list(body) {
  check(Array.isArray(body), 'Se esperaba una lista');
  return body;
}

const cleaners = {
  videos: function (body) {
    return list(body).map(function (v, i) {
      const youtubeId = str(v.youtubeId, 20);
      const title = str(v.title, 200);
      check(/^[\w-]{11}$/.test(youtubeId), 'Video ' + (i + 1) + ': el enlace de YouTube no es válido');
      check(title, 'Video ' + (i + 1) + ': falta el título');
      const date = str(v.date, 10);
      check(!date || /^\d{4}-\d{2}-\d{2}$/.test(date), 'Video ' + (i + 1) + ': fecha no válida');
      return { id: str(v.id, 20) || store.newId(), youtubeId: youtubeId, title: title, date: date,
        description: str(v.description, 500), hidden: Boolean(v.hidden) };
    });
  },
  songs: function (body) {
    return list(body).map(function (s, i) {
      const title = str(s.title, 200);
      check(title, 'Canción ' + (i + 1) + ': falta el nombre');
      return { id: str(s.id, 20) || store.newId(), title: title, file: fileName(s.file) };
    });
  },
  downloads: function (body) {
    return list(body).map(function (d, i) {
      const title = str(d.title, 200);
      check(title, 'Descarga ' + (i + 1) + ': falta el nombre');
      const url = str(d.url, 500);
      check(!url || isUrl(url), 'Descarga ' + (i + 1) + ': el enlace debe comenzar con https://');
      const item = { id: str(d.id, 20) || store.newId(), title: title, group: str(d.group, 100), file: fileName(d.file) };
      if (url && !item.file) item.url = url;
      return item;
    });
  },
  photos: function (body) {
    return list(body).map(function (p) {
      const file = fileName(p.file);
      check(file, 'Falta el archivo de una foto');
      return { id: str(p.id, 20) || store.newId(), file: file, caption: str(p.caption, 300) };
    });
  },
};

// Which upload folder each list's files live in, for orphan cleanup
const FILE_KIND = { songs: 'cancionero', downloads: 'descargas', photos: 'fotos' };

router.get('/content', function (req, res) {
  const pages = {};
  store.PAGES.forEach(function (p) { pages[p] = store.readPage(p); });
  res.json({
    settings: store.readJson('settings', {}),
    videos: store.readJson('videos', []),
    songs: store.readJson('songs', []),
    downloads: store.readJson('downloads', []),
    photos: store.readJson('photos', []),
    pages: pages,
  });
});

Object.keys(cleaners).forEach(function (name) {
  router.put('/' + name, function (req, res) {
    const clean = cleaners[name](req.body);
    const before = store.readJson(name, []);
    store.writeJson(name, clean);
    if (FILE_KIND[name]) store.removeOrphans(FILE_KIND[name], before, clean);
    res.json(clean);
  });
});

router.put('/settings', function (req, res) {
  const b = req.body || {};
  const r = b.rehearsal || {};
  const settings = {
    siteName: str(b.siteName, 120),
    tagline: str(b.tagline, 200),
    footerText: typeof b.footerText === 'string' ? str(b.footerText, 300) : store.readJson('settings', {}).footerText,
    email: str(b.email, 120),
    contacts: list(b.contacts || []).map(function (c) { return { name: str(c.name, 100), phone: str(c.phone, 40) }; })
      .filter(function (c) { return c.name || c.phone; }),
    contactIntro: str(b.contactIntro, 1000),
    rehearsal: { days: str(r.days, 100), time: str(r.time, 100), place: str(r.place, 300) },
    joinText: str(b.joinText, 1000),
    social: list(b.social || []).map(function (x) { return { name: str(x.name, 60), url: str(x.url, 300) }; })
      .filter(function (x) { return x.name && x.url; }),
  };
  check(settings.siteName, 'Falta el nombre del sitio');
  settings.social.forEach(function (x) { check(isUrl(x.url), x.name + ': el enlace debe comenzar con https://'); });
  store.writeJson('settings', settings);
  res.json(settings);
});

router.put('/pages/:name', function (req, res) {
  check(store.PAGES.indexOf(req.params.name) > -1, 'Página desconocida');
  const title = str(req.body && req.body.title, 200);
  check(title, 'Falta el título');
  store.writePage(req.params.name, title, String((req.body && req.body.body) || '').slice(0, 100000));
  res.json(store.readPage(req.params.name));
});

// Used by deploy.sh: touching tmp/restart.txt doesn't restart the app on this
// host, so the process exits and Passenger starts the new code on the next request
router.post('/restart', function (req, res) {
  res.json({ ok: true });
  setTimeout(function () { process.exit(0); }, 300);
});

router.post('/preview', function (req, res) {
  res.json({ html: md.render(String((req.body && req.body.body) || '')) });
});

// Raw file body; the original name comes in ?name=
router.post('/upload/:kind', express.raw({ type: '*/*', limit: '40mb' }), function (req, res) {
  check(Buffer.isBuffer(req.body) && req.body.length > 0, 'El archivo está vacío');
  const file = store.saveUpload(req.params.kind, str(req.query.name, 200), req.body);
  res.json({ file: file });
});

router.use(function (err, req, res, next) {
  if (err instanceof Invalid || /no permitido|desconocido/.test(err.message)) {
    return res.status(400).json({ error: err.message });
  }
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'El archivo es demasiado grande (máx. 40 MB)' });
  console.error(err);
  res.status(500).json({ error: 'Error del servidor: ' + err.message });
});

module.exports = router;
