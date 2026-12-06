// One-time migration from the old AngularJS site: reads the content that lived
// in js/controllers/MainCtrl.js, writes it as JSON under data/, and downloads
// the songbook PDFs, the downloads and the album demos from the old UdeC host.
//
//   node scripts/import-legacy.js            (skips files already downloaded)
//
// Run on this computer only (modern Node); the app itself stays Node 10 safe.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'data');
const OLD_HOST = 'http://www2.udec.cl/~webtuna/';

const id = () => crypto.randomBytes(4).toString('hex');
const slug = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const write = (file, value) =>
  fs.writeFileSync(path.join(DATA, file), JSON.stringify(value, null, 2) + '\n');

// --- Evaluate MainCtrl.js with a fake angular to get its $scope ------------
const scope = {};
const chain = {
  controller: (name, fn) => { fn(scope); return chain; },
  directive: () => chain,
};
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'legacy/js/controllers/MainCtrl.js'), 'utf8'), {
  angular: { module: () => chain }, Date, console,
});

// --- Downloads with progress, skipping what is already here ----------------
async function fetchTo(url, dest) {
  if (fs.existsSync(dest)) return true;
  const res = await fetch(encodeURI(url));
  if (!res.ok) { console.warn(`  ✗ ${res.status} ${url}`); return false; }
  fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
  console.log(`  ✓ ${path.relative(ROOT, dest)}`);
  return true;
}

(async () => {
  // Settings (contacts, rehearsal, social)
  write('settings.json', {
    siteName: 'Tuna de la Universidad de Concepción',
    tagline: 'Tuna universitaria desde 1992',
    email: 'webtuna@udec.cl',
    contacts: scope.contact,
    contactIntro: 'Si deseas contratar los servicios de la Tuna, ya sea para una serenata, cumpleaños, bautizo, matrimonio, etc., no dudes en contactar a estos hidalgos caballeros:',
    rehearsal: {
      days: scope.trainningDays,
      time: scope.trainningTime,
      place: 'Segundo piso de la Casa del Deporte, Universidad de Concepción',
    },
    joinText: 'Si te interesa sumarte a nuestras filas, ven a un ensayo. El único requisito es ser estudiante de la Universidad de Concepción.',
    social: scope.social.map(s => ({ name: s.name, url: s.url })),
  });

  // Videos: dd-mm-yyyy → yyyy-mm-dd. The repeated "ensayamos..." line is now
  // shown once from the settings, so only textTop is kept as the description.
  write('videos.json', scope.news.map(n => {
    const [d, m, y] = n.date.split('-');
    return {
      id: id(), youtubeId: n.embedCode, title: n.tittle.trim(),
      date: `${y}-${m}-${d}`, description: n.textTop.trim(), hidden: false,
    };
  }));

  // Songbook
  console.log('Cancionero');
  const songs = [];
  for (const s of scope.songs) {
    const title = s.tittle.trim();
    const file = `${slug(title)}.pdf`;
    const ok = await fetchTo(OLD_HOST + s.url, path.join(DATA, 'uploads/cancionero', file));
    songs.push({ id: id(), title, file: ok ? file : '' });
  }
  write('songs.json', songs);

  // Downloads: readings, plus the album demos that lived in discotuna.html
  console.log('Descargas');
  const downloads = [];
  for (const d of scope.downloads) {
    if (d.url.endsWith('discotuna.html')) continue;
    const ext = path.extname(d.url);
    const file = `${slug(d.name)}${ext}`;
    const url = /^https?:/.test(d.url) ? d.url : OLD_HOST + d.url;
    const ok = await fetchTo(url, path.join(DATA, 'uploads/descargas', file));
    downloads.push({ id: id(), title: d.name, group: 'Lecturas', file: ok ? file : '' });
  }
  const disco = new TextDecoder('latin1').decode(
    await (await fetch(OLD_HOST + 'contenido_descargas/discotuna.html')).arrayBuffer());
  const tracks = [...disco.matchAll(/<a href="([^"]+\.mp3)"\s*>([^<]+)<\/a>/g)];
  for (const [, url, name] of tracks) {
    const title = name.trim();
    const file = `${slug(title)}.mp3`;
    const ok = await fetchTo(url, path.join(DATA, 'uploads/descargas', file));
    downloads.push({ id: id(), title, group: 'Disco XV Aniversario (demo)', file: ok ? file : '' });
  }
  write('downloads.json', downloads);

  if (!fs.existsSync(path.join(DATA, 'photos.json'))) write('photos.json', []);
  console.log('Listo');
})();
