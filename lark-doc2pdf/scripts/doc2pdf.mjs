#!/usr/bin/env node

/**
 * 飞书云文档转 PDF（排版优化版）
 *
 * 工作流：
 * 1. lark-cli docs +fetch 获取 Markdown
 * 2. 解析并下载图片到本地临时目录
 * 3. Markdown → 带语义类名的 HTML + 分页 CSS
 * 4. Puppeteer 渲染为 PDF
 */

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  extractFeishuDocumentTitle,
  groupFeishuContent,
  removeFeishuDocumentTitle,
  renderFeishuMarkup,
} from './feishu-markup.mjs';
import { extractImageReferences, toDataUrl } from './pdf-assets.mjs';
import { renderFeishuTableToken } from './markdown-renderer.mjs';
import { replaceMissingImageReferences } from './image-policy.mjs';
import {
  A4_PAGE_HEIGHT_PX,
  chooseAdaptiveBreak,
  millimetersToPixels,
} from './layout-engine.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SKILL_DIR = join(__dirname, '..');
const DEFAULT_CSS_PATH = join(SKILL_DIR, 'styles', 'default.css');

// ========== 参数解析 ==========
function parseArgs() {
  const args = process.argv.slice(2);
  const opts = {
    doc: null,
    wikiToken: null,
    output: './output.pdf',
    css: null,
    marginTop: 20,
    marginBottom: 20,
    marginLeft: 18,
    marginRight: 18,
    keepHtml: false,
    missingImages: 'error',
  };

  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case '--doc': opts.doc = args[++i]; break;
      case '--wiki-token': opts.wikiToken = args[++i]; break;
      case '--output': opts.output = args[++i]; break;
      case '--css': opts.css = args[++i]; break;
      case '--margin-top': opts.marginTop = Number(args[++i]); break;
      case '--margin-bottom': opts.marginBottom = Number(args[++i]); break;
      case '--margin-left': opts.marginLeft = Number(args[++i]); break;
      case '--margin-right': opts.marginRight = Number(args[++i]); break;
      case '--keep-html': opts.keepHtml = true; break;
      case '--missing-images': opts.missingImages = args[++i]; break;
      case '--help':
        console.log(`Usage: node doc2pdf.mjs [options]

Options:
  --doc <token|url>       飞书文档 token 或 URL（必填，与 --wiki-token 二选一）
  --wiki-token <token>    Wiki 文档 token
  --output <path>         输出 PDF 路径（默认 ./output.pdf）
  --css <path>            自定义 CSS 文件路径（覆盖默认样式）
  --margin-top <mm>       上边距，单位 mm（默认 20）
  --margin-bottom <mm>    下边距，单位 mm（默认 20）
  --margin-left <mm>      左边距，单位 mm（默认 18）
  --margin-right <mm>     右边距，单位 mm（默认 18）
  --keep-html             保留中间 HTML 文件（调试用）
  --missing-images <mode> 图片无法访问时的策略：error（默认）或 placeholder
`);
        process.exit(0);
    }
  }

  if (!opts.doc && !opts.wikiToken) {
    console.error('错误：必须指定 --doc 或 --wiki-token');
    process.exit(1);
  }

  if (!['error', 'placeholder'].includes(opts.missingImages)) {
    console.error('错误：--missing-images 只能是 error 或 placeholder');
    process.exit(1);
  }

  return opts;
}

// ========== 调用 lark-cli ==========
function runLarkCli(args, { throwOnError = true, timeoutMs = 60000, cwd = process.cwd() } = {}) {
  try {
    return execFileSync('lark-cli', args, {
      cwd,
      encoding: 'utf-8',
      maxBuffer: 50 * 1024 * 1024,
      timeout: timeoutMs,
    });
  } catch (e) {
    if (throwOnError) {
      console.error('lark-cli 命令失败');
      console.error(e.stderr || e.message);
      process.exit(1);
    }
    throw e;
  }
}

// ========== 获取文档 Markdown ==========
function fetchDocMarkdown(opts) {
  console.log('[1/4] 获取文档内容...');
  const raw = runLarkCli([
    'docs', '+fetch', opts.doc ? '--doc' : '--wiki-token', opts.doc || opts.wikiToken,
    '--doc-format', 'markdown', '--format', 'pretty',
  ]);

  // pretty 格式直接返回 markdown 文本；json 格式需解析
  // 尝试判断是否为 JSON
  try {
    const parsed = JSON.parse(raw);
    return parsed.content || parsed.markdown || raw;
  } catch {
    return raw;
  }
}

// ========== 下载图片 ==========
function downloadImages(markdown, tempDir, docToken, missingImages) {
  console.log('[2/4] 下载图片素材...');
  const replacements = [];
  const missingReferences = [];

  // 先从 XML 拿 file_token 列表
  let tokenList = [];
  try {
    const xml = runLarkCli(['docs', '+fetch', '--doc', docToken, '--detail', 'full', '--format', 'pretty']);
    // XML 中 img 标签的图片 token 在 src 属性（非 href/file_token）
    const tokenRegex = /<img[^>]*\ssrc="([a-zA-Z0-9_-]+)"[^>]*>/gi;
    let tm;
    const seenTokens = new Set();
    while ((tm = tokenRegex.exec(xml)) !== null) {
      if (!seenTokens.has(tm[1])) tokenList.push(tm[1]);
      seenTokens.add(tm[1]);
    }
  } catch (e) {
    console.warn('  ⚠ 无法从 XML 提取图片 token，尝试直接下载 markdown 中的链接');
  }

  // 按顺序下载每个 file_token，并与 markdown 中的图片按出现顺序对应
  const mdImages = extractImageReferences(markdown).filter(({ src }) =>
    !src.startsWith('data:') && !src.startsWith('/') && !src.startsWith('./'));

  // 策略：如果 tokenList 数量与 mdImages 数量一致，按序对应
  // 否则尝试用 +media-preview 获取可访问 URL 做匹配
  for (let i = 0; i < mdImages.length; i++) {
    const img = mdImages[i];
    const fileToken = tokenList[i];
    if (!fileToken) {
      console.warn(`  ⚠ 第 ${i + 1} 张图片无对应 file_token，跳过`);
      missingReferences.push(img);
      continue;
    }

    const localName = `${fileToken}.png`;
    const localPath = join(tempDir, localName);

    try {
      runLarkCli(
        ['docs', '+media-download', '--token', fileToken, '--output', `./${localName}`, '--overwrite'],
        { cwd: tempDir, throwOnError: false },
      );
      replacements.push({ from: img.fullMatch, to: `![${img.alt}](${toDataUrl(localPath)})` });
    } catch (e) {
      console.warn(`  ⚠ 图片下载失败 (${fileToken}): ${(e.stderr || e.message).split('\n')[0]}`);
      missingReferences.push(img);
    }
  }

  let result = markdown;
  for (const r of replacements) {
    result = result.replaceAll(r.from, r.to);
  }
  if (missingReferences.length > 0) {
    if (missingImages === 'error') {
      throw new Error(
        `有 ${missingReferences.length} 张图片无法访问，已停止导出。可使用 --missing-images placeholder 生成带占位提示的 PDF`,
      );
    }
    result = replaceMissingImageReferences(result, missingReferences);
  }
  console.log(`  ✓ 成功下载 ${replacements.length}/${mdImages.length} 张图片`);
  return result;
}

// ========== Markdown → HTML ==========
async function markdownToHtml(markdown, opts) {
  console.log('[3/4] 转换为 HTML...');
  const { marked } = await import('marked');
  const documentTitle = extractFeishuDocumentTitle(markdown);
  const contentMarkdown = removeFeishuDocumentTitle(markdown);

  // 自定义 renderer 添加语义类名
  const renderer = new marked.Renderer();

  renderer.table = function (token) {
    return renderFeishuTableToken(token, (tokens) => this.parser.parseInline(tokens));
  };

  renderer.image = function ({ href, title, text }) {
    const titleAttr = title ? ` title="${title}"` : '';
    return `<figure class="feishu-image"><img src="${href}" alt="${text}"${titleAttr} /><figcaption>${text || ''}</figcaption></figure>`;
  };

  renderer.code = function ({ text, lang }) {
    const langClass = lang ? ` data-lang="${lang}"` : '';
    return `<pre class="feishu-code"${langClass}><code>${escapeHtml(text)}</code></pre>`;
  };

  renderer.blockquote = function ({ text }) {
    return `<blockquote class="feishu-quote">${text}</blockquote>\n`;
  };

  marked.setOptions({ renderer, breaks: true, gfm: true });

  const bodyHtml = groupFeishuContent(
    renderFeishuMarkup(contentMarkdown, (source) => marked.parse(source)),
  );
  const titleHtml = documentTitle
    ? `<h1 class="feishu-document-title">${escapeHtml(documentTitle)}</h1>\n`
    : '';
  const htmlTitle = documentTitle
    ? `<title>${escapeHtml(documentTitle)}</title>\n`
    : '';
  const cssContent = opts.css
    ? readFileSync(opts.css, 'utf-8')
    : readFileSync(DEFAULT_CSS_PATH, 'utf-8');

  // 注入自定义 margin
  const pageMarginOverride = `
@page {
  margin: ${opts.marginTop}mm ${opts.marginRight}mm ${opts.marginBottom}mm ${opts.marginLeft}mm;
}
`;

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
${htmlTitle}
<style>
${cssContent}
${pageMarginOverride}
</style>
</head>
<body>
${titleHtml}
${bodyHtml}
</body>
</html>`;
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ========== HTML → PDF ==========
async function htmlToPdf(html, outputPath, opts) {
  console.log('[4/4] 渲染 PDF...');
  const puppeteer = await import('puppeteer');
  let browser;
  try {
    browser = await puppeteer.default.launch({ headless: true });
  } catch (error) {
    if (/Could not find Chrome|Could not find Chromium/i.test(error.message)) {
      throw new Error(
        `${error.message}\n请先在 scripts 目录执行：npx puppeteer browsers install chrome`,
      );
    }
    throw error;
  }
  const page = await browser.newPage();

  await page.setContent(html, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const failedImages = await page.evaluate(async () => {
    const images = Array.from(document.images);
    await Promise.all(images.map((image) => {
      if (image.complete) return Promise.resolve();
      return new Promise((resolve) => {
        image.addEventListener('load', resolve, { once: true });
        image.addEventListener('error', resolve, { once: true });
      });
    }));
    return images.filter((image) => !image.naturalWidth).length;
  });
  if (failedImages > 0) {
    throw new Error(`有 ${failedImages} 张图片加载失败，无法生成完整 PDF`);
  }

  await page.emulateMediaType('print');
  await applyAdaptivePageBreaks(page, opts);

  await page.pdf({
    path: outputPath,
    format: 'A4',
    printBackground: true,
    margin: {
      top: `${opts.marginTop}mm`,
      bottom: `${opts.marginBottom}mm`,
      left: `${opts.marginLeft}mm`,
      right: `${opts.marginRight}mm`,
    },
    displayHeaderFooter: false,
    preferCSSPageSize: false,
  });

  await browser.close();
}

async function applyAdaptivePageBreaks(page, opts) {
  const candidates = await page.evaluate(() => {
    return [...document.querySelectorAll('.feishu-content-group, .feishu-heading-visual-group')]
      .filter((element) => !element.parentElement?.closest('.feishu-content-group, .feishu-heading-visual-group'))
      .map((element, index) => {
        const id = `feishu-layout-candidate-${index}`;
        element.dataset.feishuLayoutCandidate = id;
        const rect = element.getBoundingClientRect();
        return {
          id,
          top: rect.top + window.scrollY,
          height: rect.height,
        };
      });
  });

  const topMargin = millimetersToPixels(opts.marginTop);
  const bottomMargin = millimetersToPixels(opts.marginBottom);
  const pageContentHeight = A4_PAGE_HEIGHT_PX - topMargin - bottomMargin;
  const selected = [];
  let pageShift = 0;

  for (const candidate of candidates) {
    const shiftedTop = candidate.top + pageShift;
    const rawOffset = ((shiftedTop % A4_PAGE_HEIGHT_PX) + A4_PAGE_HEIGHT_PX) % A4_PAGE_HEIGHT_PX;
    const pageOffset = Math.max(rawOffset, topMargin);
    const remainingHeight = A4_PAGE_HEIGHT_PX - bottomMargin - pageOffset;
    const decision = chooseAdaptiveBreak({
      remainingHeight,
      blockHeight: candidate.height,
      pageHeight: pageContentHeight,
    });

    if (!decision.breakBefore) continue;

    selected.push(candidate.id);
    // A forced break moves the next block to the next printable page. Keep a
    // virtual offset so later decisions account for this earlier intervention.
    pageShift += A4_PAGE_HEIGHT_PX - pageOffset + topMargin;
  }

  if (selected.length > 0) {
    await page.evaluate((ids) => {
      for (const id of ids) {
        document.querySelector(`[data-feishu-layout-candidate="${id}"]`)
          ?.classList.add('feishu-auto-page-break');
      }
    }, selected);
  }

  console.log(`  ✓ 自适应布局判断：检查 ${candidates.length} 个内容组，调整 ${selected.length} 处分页`);
}

// ========== 主流程 ==========
async function main() {
  const opts = parseArgs();
  // 使用项目目录下临时文件夹，避免 /tmp 路径被 lark-cli 拒绝
  const tempDir = join(process.cwd(), '..', '.doc2pdf-tmp');
  mkdirSync(tempDir, { recursive: true });

  try {
    // Step 1: 获取 Markdown
    const markdown = fetchDocMarkdown(opts);

    // Step 2: 下载图片
    const docId = opts.doc || opts.wikiToken;
    const processedMd = downloadImages(markdown, tempDir, docId, opts.missingImages);

    // Step 3: 转 HTML
    const html = await markdownToHtml(processedMd, opts);

    // 保存中间 HTML（调试或用户要求保留）
    const htmlPath = opts.output.replace(/\.pdf$/i, '.html');
    if (opts.keepHtml) {
      writeFileSync(htmlPath, html, 'utf-8');
      console.log(`  ✓ HTML 已保存: ${htmlPath}`);
    }

    // Step 4: 渲染 PDF
    await htmlToPdf(html, opts.output, opts);
    console.log(`✓ PDF 已生成: ${opts.output}`);
  } finally {
    // 清理临时目录
    if (!opts.keepHtml && existsSync(tempDir)) {
      rmSync(tempDir, { recursive: true, force: true });
    }
  }
}

main().catch(e => {
  console.error('转换失败:', e.message);
  process.exit(1);
});
