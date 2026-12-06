// A small Markdown subset for the text pages, so the admin can write plain
// text: paragraphs, "## subtitles", "- lists", "> quotes", **bold**, *italic*
// and [links](https://...). Everything is HTML-escaped first.
function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function inline(text) {
  return escapeHtml(text)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]*|mailto:[^\s)]+)\)/g, function (m, label, url) {
      const external = /^https?:/.test(url);
      return '<a href="' + url + '"' + (external ? ' rel="noopener" target="_blank"' : '') + '>' + label + '</a>';
    })
    .replace(/\n/g, '<br>');
}

function render(md) {
  const blocks = String(md || '').replace(/\r\n/g, '\n').split(/\n\s*\n/);
  return blocks.map(function (block) {
    block = block.trim();
    if (!block) return '';
    let m = /^(#{2,3})\s+(.+)$/.exec(block);
    if (m) return '<h' + m[1].length + '>' + inline(m[2]) + '</h' + m[1].length + '>';
    const lines = block.split('\n');
    if (lines.every(function (l) { return /^\s*[-*]\s+/.test(l); })) {
      return '<ul>' + lines.map(function (l) {
        return '<li>' + inline(l.replace(/^\s*[-*]\s+/, '')) + '</li>';
      }).join('') + '</ul>';
    }
    if (lines.every(function (l) { return /^>\s?/.test(l); })) {
      return '<blockquote><p>' + inline(lines.map(function (l) { return l.replace(/^>\s?/, ''); }).join('\n')) + '</p></blockquote>';
    }
    return '<p>' + inline(block) + '</p>';
  }).join('\n');
}

module.exports = { render, escapeHtml };
