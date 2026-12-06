// Admin panel. Lists (videos, songs, downloads, photos) save on every change;
// texts and contact info save with their button.
(function () {
  'use strict';

  var state = null;
  var panel = document.getElementById('panel');
  var current = 'videos';
  var unsaved = false;

  // ---------- helpers ----------

  function h(tag, attrs) {
    var el = document.createElement(tag);
    var children = Array.prototype.slice.call(arguments, 2);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = v;
      else el.setAttribute(k, v === true ? '' : v);
    });
    append(el, children);
    return el;
  }

  // Appends children, flattening nested arrays and skipping null/false
  function append(el, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) return c.forEach(function (x) { append(el, x); });
    el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }

  // Replaces an element's content
  function fill(el) {
    el.textContent = '';
    append(el, Array.prototype.slice.call(arguments, 1));
  }

  var toastTimer;
  function toast(message, isError) {
    var t = document.getElementById('toast');
    t.textContent = message;
    t.className = 'toast show' + (isError ? ' error' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.className = 'toast'; }, isError ? 6000 : 1800);
  }

  function handle(res) {
    return res.json().catch(function () { return {}; }).then(function (data) {
      if (res.status === 401) { location.href = '/ingresar'; throw new Error('Sesión expirada'); }
      if (!res.ok) throw new Error(data.error || 'Error ' + res.status);
      return data;
    });
  }

  function api(method, url, body) {
    return fetch('/api/admin' + url, {
      method: method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
    }).then(handle);
  }

  function upload(kind, blob, name) {
    return fetch('/api/admin/upload/' + kind + '?name=' + encodeURIComponent(name), {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: blob,
      credentials: 'same-origin',
    }).then(handle).then(function (d) { return d.file; });
  }

  function fail(err) { toast(err.message, true); }

  // Saves a whole list; on error reloads it from the server
  function saveList(name, message) {
    var list = state[name];
    return api('PUT', '/' + name, list).then(function (saved) {
      // Keep the same objects (rows on screen point at them); just take new ids
      saved.forEach(function (item, i) { if (list[i]) list[i].id = item.id; });
      toast(message || 'Guardado');
    }).catch(function (err) {
      fail(err);
      return api('GET', '/content').then(function (c) { state = c; render(); });
    });
  }

  function move(list, i, delta) {
    var j = i + delta;
    if (j < 0 || j >= list.length) return false;
    var tmp = list[i]; list[i] = list[j]; list[j] = tmp;
    return true;
  }

  // Delete with an inline "¿Eliminar? Sí / No" instead of a browser dialog
  function deleteButton(onConfirm) {
    var wrap = h('span', { class: 'del' });
    var ask = h('button', { type: 'button', class: 'btn btn-quiet', onclick: function () {
      fill(wrap, h('span', { class: 'del-q' }, '¿Eliminar?'),
        h('button', { type: 'button', class: 'btn btn-danger', onclick: onConfirm }, 'Sí'),
        h('button', { type: 'button', class: 'btn btn-quiet', onclick: function () { fill(wrap, ask); } }, 'No'));
    } }, 'Eliminar');
    wrap.appendChild(ask);
    return wrap;
  }

  function moveButtons(list, i, name) {
    return h('span', { class: 'move' },
      h('button', { type: 'button', class: 'btn btn-quiet', title: 'Subir', disabled: i === 0, onclick: function () {
        if (move(list, i, -1)) { render(); saveList(name, 'Orden guardado'); }
      } }, '↑'),
      h('button', { type: 'button', class: 'btn btn-quiet', title: 'Bajar', disabled: i === list.length - 1, onclick: function () {
        if (move(list, i, 1)) { render(); saveList(name, 'Orden guardado'); }
      } }, '↓'));
  }

  function filePicker(accept, onPick, label) {
    var input = h('input', { type: 'file', accept: accept, hidden: true, onchange: function () {
      if (input.files[0]) onPick(input.files[0]);
      input.value = '';
    } });
    return h('span', {}, input, h('button', { type: 'button', class: 'btn', onclick: function () { input.click(); } }, label));
  }

  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }

  function youtubeId(text) {
    text = String(text || '').trim();
    if (/^[\w-]{11}$/.test(text)) return text;
    var m = /(?:youtu\.be\/|v=|\/embed\/|\/shorts\/|\/live\/)([\w-]{11})/.exec(text);
    return m ? m[1] : '';
  }

  function plain(s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }

  function section(title, intro) {
    return [h('h1', {}, title), intro ? h('p', { class: 'intro' }, intro) : null];
  }

  // ---------- Videos ----------

  function renderVideos() {
    var list = state.videos;
    var link = h('input', { type: 'url', placeholder: 'https://www.youtube.com/watch?v=…', required: true });
    var title = h('input', { type: 'text', placeholder: 'Canción - Evento', required: true });
    var date = h('input', { type: 'date', value: today() });
    var desc = h('input', { type: 'text', placeholder: 'Opcional' });
    var preview = h('div', { class: 'yt-preview' });

    link.addEventListener('input', function () {
      var id = youtubeId(link.value);
      fill(preview, id ? h('img', { src: 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg', alt: '' }) : '');
      // Fill the title from YouTube when possible (fails quietly)
      if (id && !title.value) {
        fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id))
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (d) { if (d && d.title && !title.value) title.value = d.title; })
          .catch(function () {});
      }
    });

    var form = h('form', { class: 'add', onsubmit: function (e) {
      e.preventDefault();
      var id = youtubeId(link.value);
      if (!id) return toast('Ese enlace de YouTube no se reconoce', true);
      list.unshift({ youtubeId: id, title: title.value.trim(), date: date.value, description: desc.value.trim(), hidden: false });
      saveList('videos', 'Video agregado').then(render);
    } },
      h('h2', {}, 'Agregar video'),
      h('div', { class: 'add-grid' },
        h('label', { class: 'wide' }, 'Enlace de YouTube', link),
        h('label', { class: 'wide' }, 'Título', title, h('small', {}, 'Usa "Canción - Evento" y el sitio separa ambas partes.')),
        h('label', {}, 'Fecha', date),
        h('label', {}, 'Descripción', desc)),
      preview,
      h('button', { type: 'submit', class: 'btn btn-primary' }, 'Agregar arriba de todo'));

    var rows = list.map(function (v, i) {
      function field(key, type) {
        return h('input', { type: type || 'text', value: v[key], onchange: function (e) {
          v[key] = e.target.value; saveList('videos');
        } });
      }
      return h('li', { class: 'row video-row' + (v.hidden ? ' is-hidden' : '') },
        h('a', { href: 'https://www.youtube.com/watch?v=' + v.youtubeId, target: '_blank', class: 'thumb' },
          h('img', { src: 'https://i.ytimg.com/vi/' + v.youtubeId + '/mqdefault.jpg', alt: '', loading: 'lazy' })),
        h('div', { class: 'row-fields' },
          h('label', {}, 'Título', field('title')),
          h('div', { class: 'two' },
            h('label', {}, 'Fecha', field('date', 'date')),
            h('label', {}, 'Descripción', field('description')))),
        h('div', { class: 'row-actions' },
          i === 0 ? h('span', { class: 'tag' }, 'Destacado') : null,
          moveButtons(list, i, 'videos'),
          h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: v.hidden, onchange: function (e) {
            v.hidden = e.target.checked; render(); saveList('videos', v.hidden ? 'Video oculto' : 'Video visible');
          } }), 'Ocultar'),
          deleteButton(function () { list.splice(i, 1); render(); saveList('videos', 'Video eliminado'); })));
    });

    return [section('Videos', 'El primero de la lista aparece grande en el inicio. Los cambios se guardan solos.'),
      form, h('h2', {}, list.length + ' videos'), h('ol', { class: 'rows' }, rows)];
  }

  // ---------- Cancionero ----------

  var songFilter = '';
  function renderSongs() {
    var list = state.songs;
    var title = h('input', { type: 'text', placeholder: 'Nombre de la canción', required: true });
    var file = h('input', { type: 'file', accept: '.pdf,application/pdf' });
    var form = h('form', { class: 'add add-inline', onsubmit: function (e) {
      e.preventDefault();
      var t = title.value.trim();
      if (!t) return;
      var f = file.files[0];
      (f ? upload('cancionero', f, t + '.pdf') : Promise.resolve('')).then(function (name) {
        list.push({ title: t, file: name });
        return saveList('songs', 'Canción agregada');
      }).then(function () { songFilter = ''; render(); }).catch(fail);
    } },
      h('h2', {}, 'Agregar canción'),
      h('label', {}, 'Nombre', title),
      h('label', {}, 'Partitura (PDF)', file),
      h('button', { type: 'submit', class: 'btn btn-primary' }, 'Agregar'));

    var search = h('input', { type: 'search', placeholder: 'Buscar en el cancionero', value: songFilter, oninput: function (e) {
      songFilter = e.target.value;
      var q = plain(songFilter);
      ul.querySelectorAll('li').forEach(function (li) { li.hidden = Boolean(q) && plain(li.dataset.title).indexOf(q) === -1; });
    } });

    var sorted = list.map(function (s, i) { return { s: s, i: i }; }).sort(function (a, b) {
      return a.s.title.localeCompare(b.s.title, 'es', { sensitivity: 'base' });
    });
    var ul = h('ul', { class: 'rows rows-compact' }, sorted.map(function (x) {
      var s = x.s;
      var q = plain(songFilter);
      return h('li', { class: 'row song-row', 'data-title': s.title, hidden: Boolean(q) && plain(s.title).indexOf(q) === -1 },
        h('input', { type: 'text', value: s.title, 'aria-label': 'Nombre', onchange: function (e) {
          s.title = e.target.value; saveList('songs');
        } }),
        s.file ? h('a', { href: '/archivos/cancionero/' + encodeURIComponent(s.file), target: '_blank', class: 'file-link' }, 'PDF')
          : h('span', { class: 'tag tag-warn' }, 'Sin PDF'),
        filePicker('.pdf,application/pdf', function (f) {
          upload('cancionero', f, s.title + '.pdf').then(function (name) {
            s.file = name; return saveList('songs', 'PDF actualizado');
          }).then(render).catch(fail);
        }, s.file ? 'Reemplazar PDF' : 'Subir PDF'),
        deleteButton(function () { list.splice(x.i, 1); render(); saveList('songs', 'Canción eliminada'); }));
    }));

    return [section('Cancionero', 'Se ordena alfabéticamente solo. Al reemplazar o eliminar, el PDF anterior se borra.'),
      form, h('div', { class: 'list-head' }, h('h2', {}, list.length + ' canciones'), search), ul];
  }

  // ---------- Descargas ----------

  function renderDownloads() {
    var list = state.downloads;
    var groups = [];
    list.forEach(function (d) { if (d.group && groups.indexOf(d.group) === -1) groups.push(d.group); });
    var datalist = h('datalist', { id: 'groups' }, groups.map(function (g) { return h('option', { value: g }); }));

    var title = h('input', { type: 'text', required: true });
    var group = h('input', { type: 'text', list: 'groups', value: groups[0] || '' });
    var file = h('input', { type: 'file', accept: '.pdf,.doc,.docx,.mp3,.zip,.jpg,.png' });
    var url = h('input', { type: 'url', placeholder: 'https://… (si no subes archivo)' });
    var form = h('form', { class: 'add', onsubmit: function (e) {
      e.preventDefault();
      var f = file.files[0];
      if (!f && !url.value.trim()) return toast('Sube un archivo o escribe un enlace', true);
      (f ? upload('descargas', f, f.name) : Promise.resolve('')).then(function (name) {
        list.push({ title: title.value.trim(), group: group.value.trim(), file: name, url: name ? '' : url.value.trim() });
        return saveList('downloads', 'Descarga agregada');
      }).then(render).catch(fail);
    } },
      h('h2', {}, 'Agregar descarga'),
      h('div', { class: 'add-grid' },
        h('label', {}, 'Nombre', title),
        h('label', {}, 'Sección', group, h('small', {}, 'Elige una existente o escribe una nueva.')),
        h('label', {}, 'Archivo', file, h('small', {}, 'PDF, Word, MP3 (se muestra con reproductor), ZIP o imagen.')),
        h('label', {}, 'o Enlace', url)),
      h('button', { type: 'submit', class: 'btn btn-primary' }, 'Agregar'));

    var rows = list.map(function (d, i) {
      return h('li', { class: 'row dl-row' },
        h('div', { class: 'row-fields two' },
          h('label', {}, 'Nombre', h('input', { type: 'text', value: d.title, onchange: function (e) { d.title = e.target.value; saveList('downloads'); } })),
          h('label', {}, 'Sección', h('input', { type: 'text', list: 'groups', value: d.group, onchange: function (e) { d.group = e.target.value; saveList('downloads'); render(); } }))),
        h('div', { class: 'row-actions' },
          d.file ? h('a', { href: '/archivos/descargas/' + encodeURIComponent(d.file), target: '_blank', class: 'file-link' }, d.file.split('.').pop().toUpperCase())
            : d.url ? h('a', { href: d.url, target: '_blank', class: 'file-link' }, 'Enlace') : h('span', { class: 'tag tag-warn' }, 'Sin archivo'),
          filePicker('', function (f) {
            upload('descargas', f, f.name).then(function (name) {
              d.file = name; delete d.url; return saveList('downloads', 'Archivo actualizado');
            }).then(render).catch(fail);
          }, d.file ? 'Reemplazar' : 'Subir'),
          moveButtons(list, i, 'downloads'),
          deleteButton(function () { list.splice(i, 1); render(); saveList('downloads', 'Descarga eliminada'); })));
    });

    return [section('Descargas', 'Se agrupan por sección, en el orden de esta lista.'), datalist, form,
      h('h2', {}, list.length + ' descargas'), h('ol', { class: 'rows' }, rows)];
  }

  // ---------- Fotos ----------

  // Photos are scaled down in the browser (max 1800 px, JPEG) before upload
  function shrink(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        var scale = Math.min(1, 1800 / Math.max(img.width, img.height));
        var canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(img.src);
        canvas.toBlob(function (b) { b ? resolve(b) : reject(new Error('No se pudo procesar la imagen')); }, 'image/jpeg', 0.85);
      };
      img.onerror = function () { reject(new Error(file.name + ': no es una imagen válida')); };
      img.src = URL.createObjectURL(file);
    });
  }

  function renderPhotos() {
    var list = state.photos;
    var input = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: function () {
      var files = Array.prototype.slice.call(input.files);
      input.value = '';
      var done = 0;
      toast('Subiendo ' + files.length + ' foto(s)…');
      files.reduce(function (p, f) {
        return p.then(function () {
          return shrink(f).then(function (blob) {
            return upload('fotos', blob, f.name.replace(/\.[^.]+$/, '') + '.jpg');
          }).then(function (name) {
            list.push({ file: name, caption: '' });
            done++;
          });
        });
      }, Promise.resolve()).catch(fail).then(function () {
        if (done) return saveList('photos', done + ' foto(s) agregada(s)').then(render);
      });
    } });

    var grid = h('ul', { class: 'photo-grid' }, list.map(function (p, i) {
      return h('li', { class: 'photo-card' },
        h('img', { src: '/archivos/fotos/' + encodeURIComponent(p.file), alt: '', loading: 'lazy' }),
        h('input', { type: 'text', placeholder: 'Pie de foto (opcional)', value: p.caption, onchange: function (e) {
          p.caption = e.target.value; saveList('photos');
        } }),
        h('div', { class: 'row-actions' }, moveButtons(list, i, 'photos'),
          deleteButton(function () { list.splice(i, 1); render(); saveList('photos', 'Foto eliminada'); })));
    }));

    return [section('Fotos', 'Se muestran en la página Nosotros, en este orden. Se reducen automáticamente al subirlas.'),
      input, h('p', {}, h('button', { type: 'button', class: 'btn btn-primary', onclick: function () { input.click(); } }, 'Subir fotos')),
      list.length ? grid : h('p', { class: 'empty' }, 'Todavía no hay fotos.')];
  }

  // ---------- Textos ----------

  var pageName = 'nosotros';
  function renderPages() {
    var page = state.pages[pageName];
    var title = h('input', { type: 'text', value: page.title });
    var body = h('textarea', { rows: 22, value: page.body });
    var preview = h('div', { class: 'preview prose' });
    var timer;
    function refresh() {
      api('POST', '/preview', { body: body.value }).then(function (d) { preview.innerHTML = d.html; }).catch(function () {});
    }
    function dirty() { unsaved = true; clearTimeout(timer); timer = setTimeout(refresh, 300); }
    title.addEventListener('input', function () { unsaved = true; });
    body.addEventListener('input', dirty);
    refresh();

    var save = h('button', { type: 'button', class: 'btn btn-primary', onclick: function () {
      api('PUT', '/pages/' + pageName, { title: title.value, body: body.value }).then(function (saved) {
        state.pages[pageName] = saved; unsaved = false; toast('Texto guardado');
      }).catch(fail);
    } }, 'Guardar texto');

    var picker = h('div', { class: 'seg' }, ['nosotros', 'historia'].map(function (name) {
      return h('button', { type: 'button', class: name === pageName ? 'on' : '', onclick: function () {
        if (unsaved && !window.confirm('Hay cambios sin guardar. ¿Descartarlos?')) return;
        unsaved = false; pageName = name; render();
      } }, state.pages[name].title || name);
    }));

    return [section('Textos', null), picker,
      h('div', { class: 'editor' },
        h('div', {},
          h('label', {}, 'Título', title),
          h('label', {}, 'Texto', body),
          h('details', { class: 'help' }, h('summary', {}, 'Formato'),
            h('ul', {},
              h('li', {}, 'Deja una línea en blanco entre párrafos.'),
              h('li', {}, h('code', {}, '## Subtítulo'), ' para un subtítulo.'),
              h('li', {}, h('code', {}, '**negrita**'), ' y ', h('code', {}, '*cursiva*'), '.'),
              h('li', {}, h('code', {}, '- elemento'), ' para listas.'),
              h('li', {}, h('code', {}, '> cita'), ' para una cita destacada.'),
              h('li', {}, h('code', {}, '[texto](https://…)'), ' para un enlace.'))),
          save),
        h('div', {}, h('p', { class: 'preview-label' }, 'Vista previa'), preview)),
      pageName === 'nosotros' ? h('p', { class: 'intro' }, 'Las fotos de Nosotros se administran en la pestaña Fotos.') : null];
  }

  // ---------- Contacto (settings) ----------

  function renderSettings() {
    var s = JSON.parse(JSON.stringify(state.settings));
    if (typeof s.footerText !== 'string') {
      s.footerText = 'Ensayamos ' + s.rehearsal.days.charAt(0).toLowerCase() + s.rehearsal.days.slice(1) +
        ', ' + s.rehearsal.time + ' · ' + s.rehearsal.place;
    }
    function bind(obj, key, tag, attrs) {
      var el = h(tag || 'input', Object.assign({ type: 'text', value: obj[key] }, attrs || {}));
      el.addEventListener('input', function () { obj[key] = el.value; unsaved = true; });
      return el;
    }
    function editableList(items, fields, empty) {
      var wrap = h('div', { class: 'mini-list' });
      function draw() {
        fill(wrap, items.map(function (item, i) {
          return h('div', { class: 'mini-row' },
            fields.map(function (f) { return bind(item, f.key, 'input', { placeholder: f.label, 'aria-label': f.label, type: f.type || 'text' }); }),
            h('button', { type: 'button', class: 'btn btn-quiet', onclick: function () { items.splice(i, 1); unsaved = true; draw(); } }, 'Quitar'));
        }), h('button', { type: 'button', class: 'btn', onclick: function () { items.push(Object.assign({}, empty)); draw(); } }, 'Agregar'));
      }
      draw();
      return wrap;
    }

    var form = h('form', { class: 'settings', onsubmit: function (e) {
      e.preventDefault();
      api('PUT', '/settings', s).then(function (saved) {
        state.settings = saved; unsaved = false; toast('Datos guardados'); render();
      }).catch(fail);
    } },
      h('fieldset', {}, h('legend', {}, 'Contrataciones'),
        h('label', {}, 'Texto de introducción', bind(s, 'contactIntro', 'textarea', { rows: 3 })),
        h('p', { class: 'label' }, 'Contactos'),
        editableList(s.contacts, [{ key: 'name', label: 'Nombre' }, { key: 'phone', label: 'Teléfono', type: 'tel' }], { name: '', phone: '' }),
        h('label', {}, 'Correo', bind(s, 'email', 'input', { type: 'email' }))),
      h('fieldset', {}, h('legend', {}, 'Ensayos'),
        h('div', { class: 'two' },
          h('label', {}, 'Días', bind(s.rehearsal, 'days')),
          h('label', {}, 'Horario', bind(s.rehearsal, 'time'))),
        h('label', {}, 'Lugar', bind(s.rehearsal, 'place')),
        h('label', {}, 'Invitación a unirse', bind(s, 'joinText', 'textarea', { rows: 3 }))),
      h('fieldset', {}, h('legend', {}, 'Redes sociales'),
        editableList(s.social, [{ key: 'name', label: 'Nombre' }, { key: 'url', label: 'https://…', type: 'url' }], { name: '', url: '' })),
      h('fieldset', {}, h('legend', {}, 'Sitio'),
        h('label', {}, 'Nombre', bind(s, 'siteName')),
        h('label', {}, 'Lema bajo el nombre', bind(s, 'tagline')),
        h('label', {}, 'Texto del pie de página', bind(s, 'footerText'),
          h('small', {}, 'Aparece al pie de todas las páginas, sobre el correo y las redes. Déjalo vacío para ocultarlo.'))),
      h('button', { type: 'submit', class: 'btn btn-primary' }, 'Guardar'));

    return [section('Contacto y datos generales', 'Aparecen en la página Contacto, en el inicio y al pie de todas las páginas.'), form];
  }

  // ---------- tabs ----------

  var views = { videos: renderVideos, songs: renderSongs, downloads: renderDownloads, photos: renderPhotos, pages: renderPages, settings: renderSettings };

  function render() {
    var y = window.scrollY;
    fill(panel, views[current]());
    document.querySelectorAll('.tabs button').forEach(function (b) {
      b.setAttribute('aria-selected', b.dataset.tab === current ? 'true' : 'false');
    });
    window.scrollTo(0, y);
  }

  document.querySelectorAll('.tabs button').forEach(function (b) {
    b.addEventListener('click', function () {
      if (b.dataset.tab === current) return;
      if (unsaved && !window.confirm('Hay cambios sin guardar. ¿Descartarlos?')) return;
      unsaved = false;
      current = b.dataset.tab;
      location.hash = current;
      render();
      window.scrollTo(0, 0);
    });
  });

  window.addEventListener('beforeunload', function (e) {
    if (unsaved) { e.preventDefault(); e.returnValue = ''; }
  });

  if (views[location.hash.slice(1)]) current = location.hash.slice(1);
  api('GET', '/content').then(function (c) { state = c; render(); }).catch(fail);
})();
