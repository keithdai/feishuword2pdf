import test from 'node:test';
import assert from 'node:assert/strict';
import { renderFeishuTableToken } from '../markdown-renderer.mjs';

test('renders marked table token arrays into a non-empty HTML table', () => {
  const result = renderFeishuTableToken({
    header: [
      { text: '数据类型', tokens: [{ type: 'text', text: '数据类型' }] },
      { text: '数据来源', tokens: [{ type: 'text', text: '数据来源' }] },
    ],
    rows: [[
      { text: '**官方 APP**', tokens: [{ type: 'strong', text: '官方 APP' }] },
      { text: '客户提供', tokens: [{ type: 'text', text: '客户提供' }] },
    ]],
  }, (tokens) => tokens.map((token) => token.type === 'strong'
    ? `<strong>${token.text}</strong>`
    : token.text).join(''));

  assert.match(result, /<table class="feishu-table short-table">/);
  assert.match(result, /<th>数据类型<\/th>/);
  assert.match(result, /<td><strong>官方 APP<\/strong><\/td>/);
  assert.match(result, /客户提供/);
});
