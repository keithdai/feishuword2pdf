# lark-doc2pdf

将飞书 Docx/Wiki 云文档转换为排版友好的 A4 PDF。

这个 Skill 面向需要批量或稳定导出飞书文档的场景，重点处理默认导出中常见的跨页问题：表格被截断、图片与说明分离、标题落在页底，以及原生 HTML/飞书扩展布局无法正确打印。

## 特性

- 表格自动适配页面，表头可跨页重复，单行尽量保持完整
- 图片优先与关联标题、说明和视觉卡片放在同一页
- 内容感知分页，避免标题、表格、图片和说明被机械拆开
- 保留文档标题，并写入 PDF 标题元数据
- 支持 Markdown 表格、原生 HTML 表格、`grid`、`column` 和 `callout`
- 图片权限不足时默认严格失败，也可选择生成带提示的占位图
- 通过安全的参数数组调用 `lark-cli`，不拼接 shell 命令

## 前置条件

- Node.js
- 已安装并登录 `lark-cli`
- 当前身份具备读取文档和下载素材的权限

检查当前身份：

```bash
lark-cli whoami
```

用户身份首次使用时，可按最小业务域授权：

```bash
lark-cli auth login --domain docs --domain drive --no-wait --json
```

如果使用 Bot 身份，应在飞书开发者后台开通对应 scope，不要对 Bot 执行 `auth login`。

## 安装

在仓库根目录执行：

```bash
npm --prefix lark-doc2pdf/scripts install
```

首次使用 Puppeteer 时，如果本机没有可用的 Chrome，可按 Puppeteer 提示安装浏览器运行时。

## 快速开始

从 Docx URL 或 token 导出：

```bash
node lark-doc2pdf/scripts/doc2pdf.mjs \
  --doc "https://example.feishu.cn/docx/DOC_TOKEN" \
  --output ./output.pdf
```

从 Wiki token 导出：

```bash
node lark-doc2pdf/scripts/doc2pdf.mjs \
  --wiki-token "WIKI_TOKEN" \
  --output ./output.pdf
```

生成的 PDF 只包含当前输入文档内容，请注意本地保存和分享权限。

## 图片权限策略

默认策略是严格模式：

```bash
node lark-doc2pdf/scripts/doc2pdf.mjs \
  --doc "https://example.feishu.cn/docx/DOC_TOKEN" \
  --missing-images error \
  --output ./output.pdf
```

任意图片无法读取时，命令会以非零状态退出，避免生成看似成功但缺图的 PDF。

如果希望保留正文并在缺图位置插入可见提示：

```bash
node lark-doc2pdf/scripts/doc2pdf.mjs \
  --doc "https://example.feishu.cn/docx/DOC_TOKEN" \
  --missing-images placeholder \
  --output ./output.pdf
```

占位模式会显示 `Image unavailable` 等提示，不会把素材 token 写入输出 HTML/PDF。

## 命令参数

| 参数 | 说明 |
| --- | --- |
| `--doc <token\|url>` | Docx 文档 token 或 URL，与 `--wiki-token` 二选一 |
| `--wiki-token <token>` | Wiki 文档 token |
| `--output <path>` | 输出 PDF 路径，默认 `./output.pdf` |
| `--css <path>` | 自定义 CSS，覆盖默认排版样式 |
| `--margin-top <mm>` | 上边距，默认 20mm |
| `--margin-bottom <mm>` | 下边距，默认 20mm |
| `--margin-left <mm>` | 左边距，默认 18mm |
| `--margin-right <mm>` | 右边距，默认 18mm |
| `--keep-html` | 保留中间 HTML，便于调试 |
| `--missing-images <mode>` | 图片失败策略：`error`（默认）或 `placeholder` |
| `--help` | 查看命令帮助 |

## 排版策略

转换器采用“保完整性优先”的策略：

- 语义相关的标题、说明、图片和表格会被识别为内容组
- 内容组如果接近页面底部且无法完整放下，会整体移动到下一页
- 表格允许按行分页，并尽量重复表头
- 图片会优先保持完整；超大图片会缩放到可用页面区域
- 可能产生少量页面空白，但会减少跨页面造成的阅读断裂

如需更紧凑的结果，可通过 `--css` 传入自定义样式。

## 支持范围与限制

支持：

- 飞书 Docx 文档
- 飞书 Wiki 文档
- Markdown 和常见原生 HTML 内容
- 图片、表格、代码块、飞书扩展布局标签

暂不支持：

- Sheet、Base、Slides、画板的直接转换
- 复杂公式和部分手写批注的完整还原
- 自定义纸张尺寸（当前固定为 A4）

## 开发与验证

```bash
cd lark-doc2pdf/scripts
npm install
npm test
npm run check
```

测试使用 Node.js 内置测试框架，覆盖布局分组、表格渲染、图片处理、权限占位策略和 CLI 安全调用。

## 目录结构

```text
lark-doc2pdf/
├── SKILL.md                 # Codex Skill 描述
├── scripts/
│   ├── doc2pdf.mjs          # CLI 入口
│   ├── image-policy.mjs     # 图片失败策略
│   ├── layout-engine.mjs    # 内容组分页决策
│   ├── feishu-markup.mjs    # 飞书扩展标签规范化
│   ├── markdown-renderer.mjs
│   ├── pdf-assets.mjs
│   └── test/                 # 自动化测试
└── styles/default.css       # 默认 PDF 样式
```

## 安全与隐私

- 文档 URL、token 和导出内容只应通过本地命令传入，不要提交到 Git
- `output/`、临时素材和依赖目录已加入忽略规则
- 导出结果可能包含原文中的敏感信息，请按原文档权限保存和分享
- CLI 参数通过参数数组传递，不经过 shell 拼接
