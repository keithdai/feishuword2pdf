---
name: lark-doc2pdf
version: 1.0.0
description: "飞书云文档转 PDF（排版优化版）：将飞书 Docx/Wiki 文档转换为排版友好的 PDF，解决表格跨页、图片跨页、标题与内容分离等排版问题。当用户需要将飞书文档导出为高质量 PDF、或遇到默认导出排版问题时使用。不支持电子表格、多维表格、画板的直接转换，需先提取内容再处理。"
metadata:
  requires:
    bins: ["lark-cli", "node"]
  cliHelp: "lark-cli docs +fetch --help; lark-cli drive +export --help"
---

# 飞书云文档转 PDF（排版优化）

将飞书文档转换为排版友好的 PDF，核心解决三类跨页问题：
- **表格跨页**：表头自动重复，单行不被截断
- **图片跨页**：整图优先放在同一页，超大图自动缩放适配
- **标题孤儿**：章节标题不会单独留在页底，至少带一行正文

## 前置条件

```bash
# 确认当前身份
lark-cli whoami

# 用户身份首次使用时按最小业务域授权（文档读取 + 素材下载）
lark-cli auth login --domain docs --domain drive --no-wait --json

# 安装 Node.js 依赖（首次使用）
cd <skill-dir>/scripts && npm install
```

## 使用方式

### 基础用法

```bash
# 从 URL 或 token 转换
node <skill-dir>/scripts/doc2pdf.mjs --doc "https://xxx.feishu.cn/docx/Z1Fj...tnAc" --output ./output.pdf

# 指定 Wiki token
node <skill-dir>/scripts/doc2pdf.mjs --wiki-token "WIKI_TOKEN" --output ./output.pdf
```

### 高级选项

```bash
# 自定义 CSS 模板（覆盖默认排版规则）
node <skill-dir>/scripts/doc2pdf.mjs --doc DOC_TOKEN --css ./custom.css --output ./output.pdf

# 调整页面边距（单位 mm）
node <skill-dir>/scripts/doc2pdf.mjs --doc DOC_TOKEN --margin-top 20 --margin-bottom 20 --output ./output.pdf

# 预览 HTML 中间产物（调试用）
node <skill-dir>/scripts/doc2pdf.mjs --doc DOC_TOKEN --keep-html --output ./output.pdf

# 文档图片权限不足时保留正文并插入可见占位提示
node <skill-dir>/scripts/doc2pdf.mjs --doc DOC_TOKEN --missing-images placeholder --output ./output.pdf
```

## 工作流程

1. **获取文档内容**：调用 `lark-cli docs +fetch --doc-format markdown` 获取 Markdown 格式内容
2. **下载素材**：解析 Markdown 中的图片引用，调用 `lark-cli docs +media-download` 下载到本地临时目录；所有 CLI 参数以参数数组传递，不经过 shell 拼接
3. **HTML 转换**：将 Markdown 转为带语义类名的 HTML，注入分页控制 CSS
4. **PDF 渲染**：使用 Puppeteer 渲染 HTML 为 PDF，应用 `@media print` 样式
5. **清理**：删除临时素材文件；`--keep-html` 仅保留中间 HTML 便于调试

## 图片权限策略

- 默认 `--missing-images error`：任意图片无法读取时终止导出，避免生成缺图但看似成功的 PDF。
- `--missing-images placeholder`：允许导出，但在原图片位置插入带“Image unavailable / 权限不足或素材已失效”提示的占位图，并在日志中报告失败数量。
- 图片下载失败通常意味着当前身份缺少素材读取权限、文档/素材已失效，或素材不再可访问；占位模式不会把素材 token 写入输出 HTML/PDF。

## 排版策略说明

本 Skill 采用 **"保完整性优先"** 策略：
- 表格、图片、代码块等块级元素默认 `break-inside: avoid`
- 若元素高度超过单页可用区域，表格允许按行拆分并重复表头，图片自动缩放至 fit
- 标题后至少保留 2 行正文空间，否则整体移至下一页
- 可能产生少量页面空白，但确保内容不被机械截断

如需紧凑排版，可通过 `--css` 传入自定义样式覆盖默认规则。

## 故障排查

| 问题 | 原因 | 解决方案 |
|------|------|----------|
| 图片显示空白 | 素材未下载或路径错误 | 默认会终止导出；如需保留正文，使用 `--missing-images placeholder` 并检查日志 |
| 表格仍被截断 | 单行高度 > 页面高度 | 手动拆分超长表格，或减小字体/边距 |
| 中文乱码/宽度异常 | 缺少中文字体 | 在自定义 CSS 中声明 `@font-face` 或使用系统安全字体 |
| 权限报错 | 未登录或业务域权限不足 | 用户身份运行 `lark-cli auth login --domain docs --domain drive --no-wait --json`；Bot 身份需在开发者后台开通对应 scope，不要执行 `auth login` |

## 限制

- 仅支持 Docx 和 Wiki 文档，不支持 Sheet/Base/Slides 直接转换
- 嵌入的电子表格、多维表格以截图形式呈现（调用对应 skill 获取数据后另行处理）
- 复杂公式、手写批注可能渲染不完整
- PDF 输出为 A4 尺寸，暂不支持自定义纸张大小

## 参考

- [lark-doc](../lark-doc/SKILL.md) — 文档内容获取
- [lark-drive](../lark-drive/SKILL.md) — 文件导出与素材下载
- [CSS Paged Media Spec](https://www.w3.org/TR/css-page-3/) — 分页样式标准
