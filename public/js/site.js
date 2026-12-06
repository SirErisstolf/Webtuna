// Small enhancements for the public pages. The site works without them.
(function () {
  // Video thumbnails turn into the YouTube player only when clicked, so the
  // home page doesn't load twenty players up front.
  document.querySelectorAll('.player').forEach(function (el) {
    el.addEventListener('click', function () {
      if (el.querySelector('iframe')) return;
      var frame = document.createElement('iframe');
      frame.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(el.dataset.yt) + '?autoplay=1&rel=0';
      frame.title = el.dataset.title || 'Video';
      frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      frame.allowFullscreen = true;
      el.appendChild(frame);
      var btn = el.querySelector('.play');
      if (btn) btn.remove();
    });
  });

  // Songbook search: filters as you type, ignoring accents
  var search = document.getElementById('song-search');
  if (search) {
    var plain = function (s) { return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };
    var groups = document.querySelectorAll('.song-group');
    var empty = document.querySelector('.no-results');
    search.addEventListener('input', function () {
      var q = plain(search.value.trim());
      var any = false;
      groups.forEach(function (g) {
        var shown = 0;
        g.querySelectorAll('li').forEach(function (li) {
          var match = !q || plain(li.textContent).indexOf(q) > -1;
          li.hidden = !match;
          if (match) shown++;
        });
        g.hidden = shown === 0;
        if (shown) any = true;
      });
      empty.hidden = any;
    });
  }

  // Photo lightbox
  var photos = document.querySelectorAll('a.photo');
  if (photos.length && window.HTMLDialogElement) {
    var dialog = document.createElement('dialog');
    dialog.className = 'lightbox';
    dialog.innerHTML = '<button type="button" aria-label="Cerrar">×</button><img alt=""><p></p>';
    document.body.appendChild(dialog);
    var img = dialog.querySelector('img');
    var cap = dialog.querySelector('p');
    dialog.addEventListener('click', function () { dialog.close(); });
    photos.forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        img.src = a.href;
        img.alt = a.dataset.caption || '';
        cap.textContent = a.dataset.caption || '';
        dialog.showModal();
      });
    });
  }
})();
