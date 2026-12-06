// One shared admin password (same idea as cad-pelequen). It is read from the
// ADMIN_KEY environment variable or, if unset, from the .adminkey file at the
// project root (not in git; deploy.sh uploads it). Logging in sets a cookie
// for 30 days holding a hash of the password, so changing it logs everyone out.
// (Node 10 compatible: no cookie-parser dependency.)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function loadKey() {
  if (process.env.ADMIN_KEY) return process.env.ADMIN_KEY.trim();
  try { return fs.readFileSync(path.join(__dirname, '..', '.adminkey'), 'utf8').trim(); } catch (e) { return ''; }
}

const ADMIN_KEY = loadKey();
const COOKIE = 'tuna_admin';
const MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
const TOKEN = crypto.createHash('sha256').update('tuna-udec:' + ADMIN_KEY).digest('hex');

// `npm run local` sets ADMIN_OPEN=1 to skip the password on this computer only
const OPEN = process.env.ADMIN_OPEN === '1';

function same(a, b) {
  return a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

function readCookie(req, name) {
  const parts = (req.headers.cookie || '').split(';');
  for (let i = 0; i < parts.length; i++) {
    const eq = parts[i].indexOf('=');
    if (eq > -1 && parts[i].slice(0, eq).trim() === name) {
      return decodeURIComponent(parts[i].slice(eq + 1).trim());
    }
  }
  return '';
}

function isAdmin(req) {
  if (OPEN) return true;
  return Boolean(ADMIN_KEY) && same(readCookie(req, COOKIE), TOKEN);
}

function requirePage(req, res, next) {
  if (isAdmin(req)) return next();
  res.redirect('/ingresar');
}

function requireApi(req, res, next) {
  if (isAdmin(req)) return next();
  res.status(401).json({ error: 'La sesión expiró. Vuelve a ingresar.', login: true });
}

// An easy password needs a brake on guessing: 10 failures per IP, 15 minutes
const failures = {};
const WINDOW_MS = 15 * 60 * 1000;

function login(req, res) {
  const ip = req.ip;
  const now = Date.now();
  const entry = failures[ip];
  if (entry && now - entry.since > WINDOW_MS) delete failures[ip];
  if (failures[ip] && failures[ip].count >= 10) {
    return res.status(429).json({ error: 'Demasiados intentos. Espera unos minutos.' });
  }
  const key = String((req.body && req.body.key) || '').trim();
  if (!ADMIN_KEY || !same(key, ADMIN_KEY)) {
    failures[ip] = failures[ip] || { count: 0, since: now };
    failures[ip].count++;
    return res.status(401).json({ error: ADMIN_KEY ? 'Contraseña incorrecta' : 'No hay contraseña configurada en el servidor' });
  }
  delete failures[ip];
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader('Set-Cookie',
    COOKIE + '=' + TOKEN + '; Path=/; Max-Age=' + MAX_AGE_SECONDS + '; HttpOnly; SameSite=Lax' + (secure ? '; Secure' : ''));
  res.json({ ok: true });
}

function logout(req, res) {
  res.setHeader('Set-Cookie', COOKIE + '=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax');
  res.redirect('/');
}

module.exports = { OPEN, hasKey: Boolean(ADMIN_KEY), isAdmin, requirePage, requireApi, login, logout };
