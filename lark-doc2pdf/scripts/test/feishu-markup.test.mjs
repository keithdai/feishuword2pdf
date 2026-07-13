import test from 'node:test';
import assert from 'node:assert/strict';
import { marked } from 'marked';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  extractFeishuDocumentTitle,
  groupFeishuContent,
  groupHeadingsWithVisuals,
  normalizeFeishuMarkup,
  removeFeishuDocumentTitle,
  renderFeishuMarkup,
} from '../feishu-markup.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const defaultCss = readFileSync(resolve(__dirname, '../../styles/default.css'), 'utf8');

test('adds the feishu table class to raw tables', () => {
  const result = normalizeFeishuMarkup('<table><tr><td>内容</td></tr></table>');
  assert.match(result, /<table class="feishu-table">/);
  assert.match(result, /<td>内容<\/td>/);
});

test('preserves an existing table class', () => {
  const result = normalizeFeishuMarkup('<table class="custom-table"><tr><td>内容</td></tr></table>');
  assert.match(result, /<table class="custom-table">/);
  assert.doesNotMatch(result, /feishu-table custom-table/);
});

test('converts grid columns and preserves ratios', () => {
  const result = normalizeFeishuMarkup(
    '<grid><column width-ratio="0.33">左</column><column width-ratio="0.67">右</column></grid>',
  );
  assert.match(result, /<div class="feishu-grid">/);
  assert.match(result, /class="feishu-column" style="--column-ratio:0.33"/);
  assert.match(result, /class="feishu-column" style="--column-ratio:0.67"/);
  assert.doesNotMatch(result, /<grid>|<column\b/);
});

test('converts callouts and preserves emoji plus inner markdown', () => {
  const result = normalizeFeishuMarkup('<callout emoji="💡">\n**重点**\n正文\n</callout>');
  assert.match(result, /<aside class="feishu-callout">/);
  assert.match(result, /<span class="feishu-callout-emoji">💡<\/span>/);
  assert.match(result, /\*\*重点\*\*/);
  assert.doesNotMatch(result, /<callout\b/);
});

test('leaves unknown HTML tags unchanged', () => {
  const source = '<custom-widget data-x="1">保留</custom-widget>';
  assert.equal(normalizeFeishuMarkup(source), source);
});

test('renders markdown inside custom containers before restoring the wrapper', () => {
  const result = renderFeishuMarkup(
    '<callout emoji="💡">**重点**</callout>',
    (source) => source.replaceAll('**重点**', '<strong>重点</strong>'),
  );

  assert.match(result, /<aside class="feishu-callout">/);
  assert.match(result, /<strong>重点<\/strong>/);
});

test('declares a macOS CJK font fallback for headless PDF rendering', () => {
  assert.match(defaultCss, /Hiragino Sans GB/);
});

test('extracts and removes the Feishu document title before body rendering', () => {
  const source = '<title>客户品牌 VOC 管理试点方案</title><h1>1 试点目标</h1>';

  assert.equal(extractFeishuDocumentTitle(source), '客户品牌 VOC 管理试点方案');
  assert.equal(removeFeishuDocumentTitle(source), '<h1>1 试点目标</h1>');
});

test('keeps a heading with its following image paragraph', () => {
  const result = groupHeadingsWithVisuals(
    '<h1>更多场景</h1>\n<p><figure class="feishu-image"><img src="data:image/png;base64,AA==" /></figure></p>',
  );

  assert.match(result, /<div class="feishu-heading-visual-group"><h1>更多场景<\/h1>/);
  assert.match(result, /<\/h1>\s*<p><figure class="feishu-image">/);
});

test('keeps a heading with a following visual grid', () => {
  const result = groupHeadingsWithVisuals(
    '<h2>预期结果</h2>\n<div class="feishu-grid"><div class="feishu-column">图</div></div>',
  );

  assert.match(result, /<div class="feishu-heading-visual-group"><h2>预期结果<\/h2>/);
  assert.match(result, /<\/h2>\s*<div class="feishu-grid">/);
});

test('does not group a heading with ordinary prose', () => {
  const result = groupHeadingsWithVisuals('<h2>说明</h2>\n<p>普通正文</p>');

  assert.equal(result, '<h2>说明</h2>\n<p>普通正文</p>');
});

test('groups a result heading, label list, and following image as one content unit', () => {
  const result = groupFeishuContent(
    '<h2>预期结果展示</h2>\n' +
    '<ul><li><strong>管理层视图（VOC总览）</strong></li></ul>\n' +
    '<p><figure class="feishu-image"><img src="data:image/png;base64,AA==" /></figure></p>',
  );

  assert.match(result, /<div class="feishu-content-group">[\s\S]*预期结果展示/);
  assert.match(result, /管理层视图（VOC总览）[\s\S]*feishu-image/);
});

test('groups a short visual label with the following image', () => {
  const result = groupFeishuContent(
    '<ul><li><strong>拜访后：</strong></li></ul>\n' +
    '<p><figure class="feishu-image"><img src="data:image/png;base64,AA==" /></figure></p>',
  );

  assert.match(result, /<div class="feishu-content-group"><ul>[\s\S]*拜访后：[\s\S]*feishu-image/);
});

test('removes empty placeholder tables before pagination grouping', () => {
  const result = groupFeishuContent(
    '<p>数据采集：</p><table class="feishu-table short-table"><thead></thead><tbody></tbody></table>',
  );

  assert.doesNotMatch(result, /<table\b/);
  assert.match(result, /数据采集/);
});

test('does not group a long ordinary list with a following image', () => {
  const result = groupFeishuContent(
    '<ul><li>这是一段较长的普通说明文字，用于描述背景、范围、目标和执行方式，不是图片标题。</li></ul>\n' +
    '<p><figure class="feishu-image"><img src="data:image/png;base64,AA==" /></figure></p>',
  );

  assert.doesNotMatch(result, /feishu-content-group/);
});

test('groups a detailed subsection list with its following visual grid', () => {
  const result = groupFeishuContent(
    '<ul><li><p><strong>开好店：缩短建店周期尽早开业</strong></p>' +
    '<pre>加盟商签约后，通过一店一群同步进度并提供主动服务。</pre></li></ul>' +
    '<div class="feishu-grid"><div class="feishu-column">图1</div></div>',
  );

  assert.match(result, /<div class="feishu-content-group"><ul>[\s\S]*开好店[\s\S]*feishu-grid[\s\S]*<\/div>/);
});

test('keeps section leads with the following table', () => {
  const result = groupFeishuContent(
    '<h2>方案设计</h2><p>数据采集：</p><p>分析过程：</p>' +
    '<table class="feishu-table"><tr><td>内容</td></tr></table>',
  );

  assert.match(result, /<div class="feishu-content-group"><h2>方案设计[\s\S]*分析过程：[\s\S]*<table/);
});

test('keeps a section heading, quote, callout, and main image together', () => {
  const result = groupFeishuContent(
    '<h1>一店一群：让沟通到业务的推进更加丝滑</h1>' +
    '<blockquote class="feishu-quote">如何解决店员不主动使用工具的问题？</blockquote>' +
    '<aside class="feishu-callout">以飞书群作为门店的协作基地</aside>' +
    '<figure class="feishu-image"><img src="data:image/png;base64,AA==" /></figure>',
  );

  assert.match(result, /<div class="feishu-content-group"><h1>一店一群[\s\S]*feishu-quote[\s\S]*feishu-callout[\s\S]*feishu-image/);
});

test('keeps a heading, explanatory card, and following main image together', () => {
  const result = groupFeishuContent(
    '<h1>美宜佳28年35000+店的秘诀</h1>' +
    '<p>标准化、数字化是规模化的基础</p>' +
    '<aside class="feishu-callout">从1家店到35000+店</aside>' +
    '<figure class="feishu-image"><img src="data:image/png;base64,AA==" /></figure>',
  );

  assert.match(result, /<div class="feishu-content-group"><h1>美宜佳28年35000\+店的秘诀[\s\S]*feishu-callout[\s\S]*feishu-image/);
});

test('keeps a supporting callout after the main image in the same section group', () => {
  const result = groupFeishuContent(
    '<h1>店长的一天</h1>' +
    '<blockquote class="feishu-quote">如何让工作更高效？</blockquote>' +
    '<figure class="feishu-image"><img src="data:image/png;base64,AA==" /></figure>' +
    '<aside class="feishu-callout">信息流说明</aside>',
  );

  assert.match(result, /<div class="feishu-content-group"><h1>店长的一天[\s\S]*feishu-image[\s\S]*feishu-callout[\s\S]*<\/div>/);
});

test('renders a markdown image after an HTML paragraph inside a custom column', () => {
  const result = renderFeishuMarkup(
    '<grid><column><p>一线业务员界面</p>![](data:image/png;base64,AA==)</column></grid>',
    (source) => marked.parse(source),
  );

  assert.match(result, /<img src="data:image\/png;base64,AA=="/);
  assert.doesNotMatch(result, /!\[\]\(data:image\/png/);
});
