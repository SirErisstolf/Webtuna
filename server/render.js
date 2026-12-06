// Server-rendered public pages. Plain template strings, no view engine.
const store = require('./store');
const md = require('./markdown');

const esc = md.escapeHtml;
const ASSET_VERSION = Date.now().toString(36); // busts the CSS/JS cache on each restart

const NAV = [
  { href: '/', label: 'Inicio' },
  { href: '/historia', label: 'Historia' },
  { href: '/nosotros', label: 'Nosotros' },
  { href: '/cancionero', label: 'Cancionero' },
  { href: '/descargas', label: 'Descargas' },
  { href: '/contacto', label: 'Contacto' },
];

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
  'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

function formatDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!m) return '';
  return Number(m[3]) + ' de ' + MONTHS[Number(m[2]) - 1] + ' de ' + m[1];
}

function formatSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + ' KB';
  return (bytes / 1024 / 1024).toFixed(1).replace('.', ',') + ' MB';
}

// "La Hiedra - Gala Aniversario ..." → { name: "La Hiedra", event: "Gala Aniversario ..." }
function splitTitle(title) {
  const i = title.indexOf(' - ');
  return i === -1 ? { name: title, event: '' } : { name: title.slice(0, i), event: title.slice(i + 3) };
}

// Digits with country code for tel:/WhatsApp links. Chilean numbers are often
// written without it ("9 9395 6559"), so 9-digit numbers get +56.
function phoneDigits(phone) {
  const digits = String(phone).replace(/\D/g, '');
  return '+' + (digits.length === 9 ? '56' + digits : digits);
}

function layout(opts) {
  const s = opts.settings;
  const year = new Date().getFullYear();
  const nav = NAV.map(function (n) {
    const current = n.href === opts.path;
    return '<a href="' + n.href + '"' + (current ? ' aria-current="page"' : '') + '>' + n.label + '</a>';
  }).join('');
  const title = opts.title ? esc(opts.title) + ' · ' + esc(s.siteName) : esc(s.siteName);
  const description = esc(opts.description || s.tagline);

  return '<!doctype html>\n<html lang="es">\n<head>\n' +
    '<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    '<title>' + title + '</title>\n' +
    '<meta name="description" content="' + description + '">\n' +
    '<meta property="og:title" content="' + title + '">\n' +
    '<meta property="og:description" content="' + description + '">\n' +
    (opts.image ? '<meta property="og:image" content="' + esc(opts.image) + '">\n' : '') +
    '<meta name="theme-color" content="#17121c">\n' +
    '<link rel="icon" href="/favicon.svg" type="image/svg+xml">\n' +
    '<link rel="preconnect" href="https://fonts.googleapis.com">\n' +
    '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n' +
    '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Grenze+Gotisch:wght@500;700&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;1,8..60,400&display=swap">\n' +
    '<link rel="stylesheet" href="/css/site.css?v=' + ASSET_VERSION + '">\n' +
    // Links from the old site looked like /#/historia
    '<script>if(/^#\\/./.test(location.hash))location.replace(location.hash.slice(1));</script>\n' +
    '</head>\n<body class="page-' + opts.page + '">\n' +
    '<header class="masthead">\n' +
    '  <div class="beca" aria-hidden="true"></div>\n' +
    '  <div class="masthead-inner">\n' +
    '    <a class="wordmark" href="/"><span class="wordmark-small">Tuna de la</span> Universidad de Concepción</a>\n' +
    '    <p class="since">' + esc(s.tagline) + '</p>\n' +
    '  </div>\n' +
    '  <nav class="nav" aria-label="Secciones"><div class="nav-inner">' + nav + '</div></nav>\n' +
    '</header>\n' +
    '<main id="contenido">\n' + opts.body + '\n</main>\n' +
    '<footer class="foot">\n' +
    '  <div class="foot-inner">\n' +
    '    <p class="foot-name">' + esc(s.siteName) + '</p>\n' +
    (footerText(s) ? '    <p>' + esc(footerText(s)) + '</p>\n' : '') +
    '    <p><a href="mailto:' + esc(s.email) + '">' + esc(s.email) + '</a>' +
    s.social.map(function (x) { return ' · <a href="' + esc(x.url) + '" rel="noopener" target="_blank">' + esc(x.name) + '</a>'; }).join('') +
    '</p>\n' +
    '    <p class="foot-copy">© ' + year + ' ' + esc(s.siteName) + '</p>\n' +
    '  </div>\n' +
    '</footer>\n' +
    '<script src="/js/site.js?v=' + ASSET_VERSION + '" defer></script>\n' +
    '</body>\n</html>\n';
}

// The footer line is editable in the admin; until it's set, it's built from
// the rehearsal info. Saved empty, the line is hidden.
function footerText(s) {
  if (typeof s.footerText === 'string') return s.footerText;
  return 'Ensayamos ' + lower(s.rehearsal.days) + ', ' + s.rehearsal.time + ' · ' + s.rehearsal.place;
}

function lower(s) { return String(s || '').charAt(0).toLowerCase() + String(s || '').slice(1); }

function videoFrame(v, big) {
  const t = splitTitle(v.title);
  return '<div class="player' + (big ? ' player-big' : '') + '" data-yt="' + esc(v.youtubeId) + '" data-title="' + esc(v.title) + '">' +
    '<img src="https://i.ytimg.com/vi/' + esc(v.youtubeId) + '/' + (big ? 'maxresdefault' : 'hqdefault') + '.jpg" alt="" loading="' + (big ? 'eager' : 'lazy') + '"' +
    // Not every video has the HD thumbnail; YouTube then sends a 120px gray
    // placeholder (not always an error), so fall back on either signal
    (big ? ' onload="if(this.naturalWidth<200)this.onerror()" onerror="this.onerror=this.onload=null;this.src=\'https://i.ytimg.com/vi/' + esc(v.youtubeId) + '/hqdefault.jpg\'"' : '') + '>' +
    '<button type="button" class="play" aria-label="Reproducir ' + esc(t.name) + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg></button>' +
    '</div>';
}

function home(settings) {
  const videos = store.readJson('videos', []).filter(function (v) { return !v.hidden; });
  const first = videos[0];
  const rest = videos.slice(1);
  const r = settings.rehearsal;

  let body = '<section class="lead wrap">';
  if (first) {
    const t = splitTitle(first.title);
    body += '<div class="lead-video">' + videoFrame(first, true) +
      '<div class="caption"><h1 class="caption-title">' + esc(t.name) + '</h1>' +
      '<p class="meta">' + [esc(t.event || first.description), formatDate(first.date)].filter(Boolean).join(' · ') + '</p></div></div>';
  }
  body += '<aside class="lead-aside">' +
    '<div class="notice">' +
    '<h2>Ensayos</h2>' +
    '<p class="notice-when">' + esc(r.days) + '<br>' + esc(r.time) + '</p>' +
    '<p>' + esc(r.place) + '</p>' +
    '<p class="notice-small">' + esc(settings.joinText) + '</p>' +
    '</div>' +
    '<div class="notice notice-alt">' +
    '<h2>Serenatas y eventos</h2>' +
    '<p>Cumpleaños, matrimonios, aniversarios o una serenata a quien tú quieras.</p>' +
    '<p><a class="more" href="/contacto">Contáctanos →</a></p>' +
    '</div>' +
    '</aside></section>';

  if (rest.length) {
    body += '<section class="wrap reel"><h2 class="section-title">Videos</h2><ol class="reel-grid">' +
      rest.map(function (v) {
        const t = splitTitle(v.title);
        return '<li class="reel-item">' + videoFrame(v, false) +
          '<h3>' + esc(t.name) + '</h3>' +
          '<p class="meta">' + [esc(t.event || v.description), formatDate(v.date)].filter(Boolean).join('<br>') + '</p></li>';
      }).join('') +
      '</ol></section>';
  }
  return layout({ settings: settings, path: '/', page: 'home', body: body,
    image: first ? 'https://i.ytimg.com/vi/' + first.youtubeId + '/hqdefault.jpg' : '' });
}

function textPage(settings, name, pathName, extra) {
  const page = store.readPage(name);
  const body = '<article class="wrap prose">' +
    '<h1 class="page-title">' + esc(page.title) + '</h1>' +
    md.render(page.body) +
    '</article>' + (extra || '');
  const firstPara = page.body.split(/\n\s*\n/)[0] || '';
  return layout({ settings: settings, path: pathName, page: name, title: page.title, body: body,
    description: firstPara.replace(/[*#>\[\]]/g, '').slice(0, 160) });
}

function historia(settings) { return textPage(settings, 'historia', '/historia'); }

function nosotros(settings) {
  const photos = store.readJson('photos', []);
  const gallery = photos.length ? '<section class="wrap gallery"><h2 class="section-title">Fotografías</h2><ul class="gallery-grid">' +
    photos.map(function (p) {
      const src = '/archivos/fotos/' + encodeURIComponent(p.file);
      return '<li><figure><a href="' + src + '" class="photo" data-caption="' + esc(p.caption) + '">' +
        '<img src="' + src + '" alt="' + esc(p.caption) + '" loading="lazy"></a>' +
        (p.caption ? '<figcaption>' + esc(p.caption) + '</figcaption>' : '') + '</figure></li>';
    }).join('') + '</ul></section>' : '';
  return textPage(settings, 'nosotros', '/nosotros', gallery);
}

function cancionero(settings) {
  const songs = store.readJson('songs', []).slice().sort(function (a, b) {
    return a.title.localeCompare(b.title, 'es', { sensitivity: 'base' });
  });
  const groups = [];
  songs.forEach(function (s) {
    const letter = s.title.normalize('NFD').charAt(0).toUpperCase();
    if (!groups.length || groups[groups.length - 1].letter !== letter) groups.push({ letter: letter, songs: [] });
    groups[groups.length - 1].songs.push(s);
  });

  const body = '<section class="wrap songbook">' +
    '<h1 class="page-title">Cancionero</h1>' +
    '<p class="lede">Letras y acordes de nuestro repertorio: ' + songs.length + ' canciones. Cada una se abre en PDF.</p>' +
    '<div class="songbook-tools">' +
    '<label class="search"><span>Buscar</span><input type="search" id="song-search" placeholder="Nombre de la canción" autocomplete="off"></label>' +
    '<nav class="letters" aria-label="Ir a la letra">' + groups.map(function (g) {
      return '<a href="#letra-' + esc(g.letter) + '">' + esc(g.letter) + '</a>';
    }).join('') + '</nav></div>' +
    '<p class="no-results" hidden>No encontramos esa canción.</p>' +
    '<div class="song-columns">' + groups.map(function (g) {
      return '<div class="song-group" id="letra-' + esc(g.letter) + '"><h2>' + esc(g.letter) + '</h2><ul>' +
        g.songs.map(function (s) {
          return '<li>' + (s.file
            ? '<a href="/archivos/cancionero/' + encodeURIComponent(s.file) + '" target="_blank" rel="noopener">' + esc(s.title) + '</a>'
            : '<span class="unavailable" title="Partitura no disponible">' + esc(s.title) + '</span>') + '</li>';
        }).join('') + '</ul></div>';
    }).join('') + '</div></section>';
  return layout({ settings: settings, path: '/cancionero', page: 'cancionero', title: 'Cancionero', body: body,
    description: 'Cancionero de la Tuna de la Universidad de Concepción: ' + songs.length + ' canciones en PDF.' });
}

function descargas(settings) {
  const items = store.readJson('downloads', []);
  const groups = [];
  items.forEach(function (d) {
    const name = d.group || 'Otros';
    let g = groups.filter(function (x) { return x.name === name; })[0];
    if (!g) { g = { name: name, items: [] }; groups.push(g); }
    g.items.push(d);
  });

  const body = '<section class="wrap downloads">' +
    '<h1 class="page-title">Descargas</h1>' +
    groups.map(function (g) {
      return '<h2 class="section-title">' + esc(g.name) + '</h2><ul class="file-list">' +
        g.items.map(function (d) {
          if (!d.file && !d.url) return '<li class="file"><span class="file-name unavailable">' + esc(d.title) + '</span></li>';
          const href = d.file ? '/archivos/descargas/' + encodeURIComponent(d.file) : d.url;
          const ext = (d.file || d.url).split('.').pop().toLowerCase();
          if (ext === 'mp3' && d.file) {
            return '<li class="file file-audio"><span class="file-name">' + esc(d.title) + '</span>' +
              '<audio controls preload="none" src="' + href + '"></audio></li>';
          }
          const size = d.file ? formatSize(store.fileSize('descargas', d.file)) : '';
          return '<li class="file"><a class="file-name" href="' + esc(href) + '" target="_blank" rel="noopener">' + esc(d.title) + '</a>' +
            '<span class="file-meta">' + esc(ext.toUpperCase()) + (size ? ' · ' + size : '') + '</span></li>';
        }).join('') + '</ul>';
    }).join('') + '</section>';
  return layout({ settings: settings, path: '/descargas', page: 'descargas', title: 'Descargas', body: body });
}

function contacto(settings) {
  const r = settings.rehearsal;
  const body = '<section class="wrap contact">' +
    '<h1 class="page-title">Contacto</h1>' +
    '<div class="contact-grid">' +
    '<div class="contact-block">' +
    '<h2>Contrataciones</h2>' +
    '<p>' + esc(settings.contactIntro) + '</p>' +
    '<ul class="people">' + settings.contacts.map(function (c) {
      const digits = phoneDigits(c.phone);
      return '<li><span class="person">' + esc(c.name) + '</span>' +
        '<a href="tel:' + esc(digits) + '">' + esc(c.phone) + '</a>' +
        '<a class="wa" href="https://wa.me/' + esc(digits.replace('+', '')) + '" target="_blank" rel="noopener">WhatsApp</a></li>';
    }).join('') + '</ul>' +
    '<p>O escríbenos a <a href="mailto:' + esc(settings.email) + '">' + esc(settings.email) + '</a>.</p>' +
    '</div>' +
    '<div class="contact-block">' +
    '<h2>Únete a la Tuna</h2>' +
    '<p>' + esc(settings.joinText) + '</p>' +
    '<dl class="facts"><dt>Días</dt><dd>' + esc(r.days) + '</dd><dt>Horario</dt><dd>' + esc(r.time) + '</dd><dt>Lugar</dt><dd>' + esc(r.place) + '</dd></dl>' +
    '<h2>Redes</h2><ul class="social">' + settings.social.map(function (x) {
      return '<li><a href="' + esc(x.url) + '" target="_blank" rel="noopener">' + esc(x.name) + '</a></li>';
    }).join('') + '</ul>' +
    '</div></div></section>';
  return layout({ settings: settings, path: '/contacto', page: 'contacto', title: 'Contacto', body: body,
    description: 'Contrata a la Tuna de la Universidad de Concepción para serenatas y eventos, o únete a nuestros ensayos.' });
}

function notFound(settings) {
  return layout({ settings: settings, path: '', page: 'notfound', title: 'Página no encontrada',
    body: '<section class="wrap prose"><h1 class="page-title">Por aquí no pasó la ronda</h1>' +
      '<p>La página que buscas no existe. <a href="/">Volver al inicio</a>.</p></section>' });
}

module.exports = { home, historia, nosotros, cancionero, descargas, contacto, notFound, layout };
