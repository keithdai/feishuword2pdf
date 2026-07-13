function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function renderCell(cell, renderInline) {
  if (typeof cell === 'string') return cell;
  if (Array.isArray(cell?.tokens)) return renderInline(cell.tokens);
  return escapeHtml(cell?.text || '');
}

export function renderFeishuTableToken(token, renderInline) {
  const header = Array.isArray(token.header) ? token.header : [];
  const rows = Array.isArray(token.rows) ? token.rows : [];
  const rowCount = rows.length;
  const cls = rowCount <= 10 ? 'feishu-table short-table' : 'feishu-table';
  const headerHtml = header
    .map((cell) => `<th>${renderCell(cell, renderInline)}</th>`)
    .join('');
  const bodyHtml = rows
    .map((row) => `<tr>${row.map((cell) => `<td>${renderCell(cell, renderInline)}</td>`).join('')}</tr>`)
    .join('');

  return `<table class="${cls}">\n<thead><tr>${headerHtml}</tr></thead>\n<tbody>${bodyHtml}</tbody>\n</table>\n`;
}
