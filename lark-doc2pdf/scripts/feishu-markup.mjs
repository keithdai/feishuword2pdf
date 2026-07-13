const TABLE_WITHOUT_CLASS = /<table\b(?![^>]*\bclass\s*=)([^>]*)>/gi;
const GRID_OPEN = /<grid\b[^>]*>/gi;
const GRID_CLOSE = /<\/grid>/gi;
const COLUMN_OPEN = /<column\b([^>]*)>/gi;
const COLUMN_CLOSE = /<\/column>/gi;
const CALLOUT = /<callout\b([^>]*)>([\s\S]*?)<\/callout>/gi;
const GRID = /<grid\b[^>]*>([\s\S]*?)<\/grid>/gi;
const COLUMN = /<column\b([^>]*)>([\s\S]*?)<\/column>/gi;
const PLACEHOLDER = 'FEISHU_PLACEHOLDER_';
const HEADING = /<h([1-6])\b[^>]*>[\s\S]*?<\/h\1>/gi;

function readAttribute(attributes, name) {
  const pattern = new RegExp("\\b" + name + "\\s*=\\s*[\"']([^\"']*)[\"']", 'i');
  const match = attributes.match(pattern);
  return match ? match[1] : null;
}

function escapeAttribute(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function normalizeRatio(value) {
  const ratio = Number(value);
  return Number.isFinite(ratio) && ratio > 0 ? String(ratio) : '1';
}

function normalizeTables(markdown) {
  return markdown.replace(TABLE_WITHOUT_CLASS, '<table class="feishu-table"$1>');
}

function separateInlineMarkdownImages(source) {
  return source.replace(/>(?=!\[[^\]]*\]\()/g, '>\n\n');
}

function removeEmptyTables(html) {
  return html.replace(/<table\b[\s\S]*?<\/table>/gi, (table) => {
    return /<(?:tr|th|td)\b/i.test(table) ? table : '';
  });
}

function stripHtml(html) {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractFeishuDocumentTitle(source) {
  const match = source.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  return match ? stripHtml(match[1]) : null;
}

export function removeFeishuDocumentTitle(source) {
  return source.replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, '');
}

function findMatchingElementEnd(html, start, tag) {
  if (tag === 'hr') return html.slice(start).match(/^<hr\b[^>]*>/i)?.[0].length + start;

  const token = new RegExp(`<\\/?${tag}\\b[^>]*>`, 'gi');
  token.lastIndex = start;
  let depth = 0;
  let match;

  while ((match = token.exec(html)) !== null) {
    if (/^<\//.test(match[0])) {
      depth -= 1;
      if (depth === 0) return token.lastIndex;
    } else {
      depth += 1;
    }
  }

  return html.length;
}

function scanTopLevelBlocks(html) {
  const blocks = [];
  let cursor = 0;
  const openBlock = /^<(h[1-6]|p|ul|ol|table|figure|div|aside|pre|blockquote|hr)\b[^>]*>/i;

  while (cursor < html.length) {
    const whitespace = html.slice(cursor).match(/^\s*/)[0];
    const start = cursor + whitespace.length;
    if (start >= html.length) break;

    const opening = html.slice(start).match(openBlock);
    if (!opening) {
      cursor = html.indexOf('<', start + 1);
      if (cursor === -1) break;
      continue;
    }

    const tag = opening[1].toLowerCase();
    const end = findMatchingElementEnd(html, start, tag);
    blocks.push({ start, end, tag, html: html.slice(start, end) });
    cursor = end;
  }

  return blocks;
}

function isHeadingBlock(block) {
  return /^h[1-6]$/.test(block.tag);
}

function isVisualBlock(block) {
  return block.tag === 'table' ||
    /class=["'][^"']*\b(?:feishu-image|feishu-grid)\b/i.test(block.html);
}

function isTableBlock(block) {
  return block.tag === 'table';
}

function isSupportingBlock(block) {
  if (block.tag === 'blockquote' || /class=["'][^"']*\bfeishu-callout\b/i.test(block.html)) {
    return true;
  }

  if (isShortLabelList(block) || isShortLead(block)) return true;

  // A previously grouped, text-only unit can still be explanatory content
  // for the next visual. Do not treat a group containing images/tables as soft.
  return /class=["'][^"']*\bfeishu-content-group\b/i.test(block.html) &&
    !/<(?:img|table)\b/i.test(block.html) && stripHtml(block.html).length <= 320;
}

function isShortLabelList(block) {
  if (!['ul', 'ol'].includes(block.tag)) return false;
  const text = stripHtml(block.html);
  const itemCount = (block.html.match(/<li\b/gi) || []).length;
  return text.length > 0 && text.length <= 100 && itemCount <= 3 &&
    (/<strong\b/i.test(block.html) || /[：:]$/.test(text));
}

function isShortLead(block) {
  return block.tag === 'p' && !isVisualBlock(block) && stripHtml(block.html).length <= 140;
}

function isSubsectionLeadList(block) {
  if (!['ul', 'ol'].includes(block.tag)) return false;
  const itemCount = (block.html.match(/<li\b/gi) || []).length;
  return itemCount === 1 && /<strong\b/i.test(block.html);
}

function wrapContentGroups(html, groups) {
  let result = '';
  let cursor = 0;

  for (const group of groups) {
    result += html.slice(cursor, group.start);
    result += `<div class="${group.className}">`;
    result += html.slice(group.start, group.end);
    result += '</div>';
    cursor = group.end;
  }

  return result + html.slice(cursor);
}

export function groupFeishuContent(html) {
  const cleanedHtml = removeEmptyTables(html);
  const blocks = scanTopLevelBlocks(cleanedHtml);
  const groups = [];
  let index = 0;

  while (index < blocks.length) {
    const current = blocks[index];

    if (isHeadingBlock(current)) {
      let nextIndex = index + 1;
      let softBlockCount = 0;
      let grouped = false;

      while (nextIndex < blocks.length && softBlockCount < 3) {
        const next = blocks[nextIndex];
        if (isVisualBlock(next) || isTableBlock(next)) {
          let groupEnd = next.end;
          let trailingIndex = nextIndex + 1;
          let trailingSupportCount = 0;
          while (trailingIndex < blocks.length && trailingSupportCount < 1 &&
            isSupportingBlock(blocks[trailingIndex])) {
            groupEnd = blocks[trailingIndex].end;
            trailingIndex += 1;
            trailingSupportCount += 1;
          }
          groups.push({
            start: current.start,
            end: groupEnd,
            className: 'feishu-content-group',
          });
          index = trailingIndex;
          grouped = true;
          break;
        }
        if (isSupportingBlock(next)) {
          softBlockCount += 1;
          nextIndex += 1;
          continue;
        }
        break;
      }

      if (!grouped) index += 1;
      continue;
    }

    if ((isShortLabelList(current) || isSubsectionLeadList(current)) && index + 1 < blocks.length &&
      (isVisualBlock(blocks[index + 1]) || isTableBlock(blocks[index + 1]))) {
      groups.push({
        start: current.start,
        end: blocks[index + 1].end,
        className: 'feishu-content-group',
      });
      index += 2;
      continue;
    }

    index += 1;
  }

  return wrapContentGroups(cleanedHtml, groups);
}

function findMatchingDivEnd(html, start) {
  const divToken = /<div\b[^>]*>|<\/div\s*>/gi;
  divToken.lastIndex = start;
  let depth = 0;
  let match;

  while ((match = divToken.exec(html)) !== null) {
    if (/^<\/div/i.test(match[0])) {
      depth -= 1;
      if (depth === 0) return divToken.lastIndex;
    } else {
      depth += 1;
    }
  }

  return null;
}

function findVisualBlock(html, start) {
  const paragraph = html.slice(start).match(/^<p\b[^>]*>[\s\S]*?<\/p>/i);
  if (paragraph && /<figure\b[^>]*class=["'][^"']*\bfeishu-image\b[^"']*["']/i.test(paragraph[0])) {
    return { end: start + paragraph[0].length, html: paragraph[0] };
  }

  const grid = html.slice(start).match(/^<div\b[^>]*class=["'][^"']*\bfeishu-grid\b[^"']*["'][^>]*>/i);
  if (grid) {
    const end = findMatchingDivEnd(html, start);
    if (end !== null) return { end, html: html.slice(start, end) };
  }

  return null;
}

export function groupHeadingsWithVisuals(html) {
  let result = '';
  let cursor = 0;
  let match;

  HEADING.lastIndex = 0;
  while ((match = HEADING.exec(html)) !== null) {
    result += html.slice(cursor, match.index);

    const headingEnd = HEADING.lastIndex;
    const whitespace = html.slice(headingEnd).match(/^\s*/)[0];
    const visualStart = headingEnd + whitespace.length;
    const visual = findVisualBlock(html, visualStart);

    if (visual) {
      result += '<div class="feishu-heading-visual-group">' +
        match[0] + whitespace + visual.html +
        '</div>';
      cursor = visual.end;
      HEADING.lastIndex = visual.end;
    } else {
      result += match[0];
      cursor = headingEnd;
    }
  }

  return result + html.slice(cursor);
}

export function normalizeFeishuMarkup(markdown) {
  let result = normalizeTables(markdown);

  result = result.replace(CALLOUT, (_, attributes, content) => {
    const emoji = readAttribute(attributes, 'emoji');
    const emojiHtml = emoji
      ? '<span class="feishu-callout-emoji">' + escapeAttribute(emoji) + '</span>'
      : '';
    return '<aside class="feishu-callout">' + emojiHtml + '\n' +
      content.trim() + '\n</aside>';
  });

  result = result.replace(GRID_OPEN, '<div class="feishu-grid">');
  result = result.replace(GRID_CLOSE, '</div>');
  result = result.replace(COLUMN_OPEN, (_, attributes) => {
    const ratio = normalizeRatio(readAttribute(attributes, 'width-ratio'));
    return '<div class="feishu-column" style="--column-ratio:' +
      escapeAttribute(ratio) + '">';
  });
  return result.replace(COLUMN_CLOSE, '</div>');
}

export function renderFeishuMarkup(markdown, renderMarkdown) {
  const blocks = [];
  let blockIndex = 0;

  function protect(html) {
    const index = blockIndex++;
    blocks[index] = html;
    return '\n\n' + PLACEHOLDER + index + '\n\n';
  }

  function restore(html) {
    return html.replace(
      new RegExp('<p>\\s*' + PLACEHOLDER + '(\\d+)\\s*<\\/p>', 'g'),
      (_, index) => blocks[Number(index)],
    ).replace(
      new RegExp(PLACEHOLDER + '(\\d+)', 'g'),
      (_, index) => blocks[Number(index)],
    );
  }

  function renderContent(source) {
    let protectedSource = source.replace(CALLOUT, (_, attributes, content) => {
      const emoji = readAttribute(attributes, 'emoji');
      const emojiHtml = emoji
        ? '<span class="feishu-callout-emoji">' + escapeAttribute(emoji) + '</span>'
        : '';
      const innerHtml = renderContent(content.trim());
      return protect('<aside class="feishu-callout">' + emojiHtml + innerHtml + '</aside>');
    });

    protectedSource = protectedSource.replace(GRID, (_, content) => {
      const columns = [...content.matchAll(COLUMN)];
      const columnHtml = columns.length > 0
        ? columns.map((match) => {
          const ratio = normalizeRatio(readAttribute(match[1], 'width-ratio'));
          const innerHtml = renderContent(match[2].trim());
          return '<div class="feishu-column" style="--column-ratio:' +
            escapeAttribute(ratio) + '">' + innerHtml + '</div>';
        }).join('\n')
        : renderContent(content.trim());
      return protect('<div class="feishu-grid">' + columnHtml + '</div>');
    });

    return restore(renderMarkdown(normalizeTables(separateInlineMarkdownImages(protectedSource))));
  }

  return renderContent(markdown);
}
