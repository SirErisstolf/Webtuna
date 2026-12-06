// Tuna de la Universidad de Concepción: public site + /admin.
// Node 10 compatible (cPanel): no optional chaining, no ?? operator.
const fs = require('fs');
const path = require('path');

process.on('uncaughtException', function (err) {
  // On cPanel the console is hard to reach; leave the reason in a file (FTP)
  try { fs.appendFileSync(path.join(__dirname, '..', 'startup-error.log'), new Date().toISOString() + ' ' + (err.stack || err) + '\n'); } catch (e) { /* nothing else to do */ }
  console.error(err);
  process.exit(1);
});

const express = require('express');
const auth = require('./auth');
const store = require('./store');
const render = require('./render');
const adminApi = require('./admin-api');

const app = express();
const PORT = process.env.PORT || 3002;
const PUBLIC = path.join(__dirname, '..', 'public');

app.set('trust proxy', true);
app.disable('x-powered-by');

function settings() { return store.readJson('settings', {}); }

function page(fn) {
  return function (req, res, next) {
    try {
      res.set('Cache-Control', 'no-cache');
      res.send(fn(settings()));
    } catch (e) { next(e); }
  };
}

// Public pages
app.get('/', page(render.home));
app.get('/historia', page(render.historia));
app.get('/nosotros', page(render.nosotros));
app.get('/cancionero', page(render.cancionero));
app.get('/descargas', page(render.descargas));
app.get('/contacto', page(render.contacto));

// Uploaded files (songbook PDFs, downloads, photos)
app.use('/archivos', express.static(store.UPLOADS, { maxAge: '7d', index: false }));

// Admin
app.use(express.json({ limit: '1mb' }));
app.get('/ingresar', function (req, res) {
  if (auth.isAdmin(req)) return res.redirect('/admin');
  res.sendFile(path.join(PUBLIC, 'admin', 'login.html'));
});
app.post('/api/login', auth.login);
app.get('/salir', auth.logout);
app.get('/admin', auth.requirePage, function (req, res) {
  res.set('Cache-Control', 'no-store');
  res.sendFile(path.join(PUBLIC, 'admin', 'admin.html'));
});
app.use('/api/admin', auth.requireApi, adminApi);

app.get('/api/health', function (req, res) {
  res.json({ status: 'ok', uptime: Math.floor(process.uptime()) });
});

// Static assets (css, js, admin scripts); admin.html is only served above
app.use(function (req, res, next) {
  if (/^\/admin\/(admin|login)\.html$/.test(req.path)) return res.redirect('/admin');
  next();
});
app.use(express.static(PUBLIC, {
  maxAge: '1d',
  index: false,
  setHeaders: function (res, file) {
    if (file.indexOf(path.join(PUBLIC, 'admin')) === 0) res.setHeader('Cache-Control', 'no-cache');
  },
}));

app.use(function (req, res) {
  res.status(404).send(render.notFound(settings()));
});

app.use(function (err, req, res, next) {
  console.error(err);
  res.status(500).send('Error del servidor');
});

app.listen(PORT, function () {
  if (auth.OPEN) console.log('⚠️  ADMIN_OPEN=1: admin sin contraseña (solo para pruebas locales)');
  else if (!auth.hasKey) console.log('⚠️  Sin contraseña de admin: crea el archivo .adminkey o define ADMIN_KEY');
  console.log('Tuna UdeC en http://localhost:' + PORT + '  ·  admin: http://localhost:' + PORT + '/admin');
});
