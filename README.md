# csdn-publish

把 Markdown 发布 / 更新到 CSDN 的一套可复用工具，包含 **DeepSeek Harness 技能** 和 **独立 MCP Server** 两种用法。走的是 CSDN 编辑器自己用的站内接口（`bizapi.csdn.net` + HMAC 签名 + 登录 Cookie），不抓页面、不做 DOM 注入。

## 目录

```
skill/                 DSH 技能（放到 ~/.dsh/skills/csdn-publish/ 即生效）
├─ SKILL.md            流程、已踩过的坑、验证方法
└─ scripts/
   ├─ api-publish.mjs  阶段 A：建草稿 → 写 HTML 正文 → 发布（两段式）
   ├─ cover-publish.mjs 阶段 B：ego-browser 上传封面并落库（半自动）
   ├─ cover.html       封面模板（用 dsh-html-to-image 的 render_html_image 渲染，2400×1350）
   └─ make-cover.py     无插件时的 Pillow 备用版
mcp/                   独立 stdio MCP Server（零依赖，Node >= 18）
├─ index.mjs
└─ package.json
```

## 前置

1. **Cookie**：`~/.dsh/csdn-cookie.txt`（一行，必须含 `UserToken`、`UserName`）。从浏览器打开 `editor.csdn.net`，F12 → Network → 任一请求 → 复制整行 `Cookie:`。
2. **Node >= 18**（技能脚本与 MCP 都零依赖）。
3. **ego-browser**（仅封面需要）：`ego-browser --version`，且 lite 里已登录 CSDN。

## 用法 A：DSH 技能

把 `skill/` 拷到 `~/.dsh/skills/csdn-publish/`，然后：

```powershell
# 1) 写一个 meta 文件（中文标题放文件里，避免 PowerShell 把中文引号当字符串定界符）
#    csdn-meta.json
#    { "markdown": "E:/path/a.md", "title": "标题", "tags": ["a","b"],
#      "column": "人工智能", "publish": true, "articleId": "123" }
$env:CSDN_META = "E:\path\csdn-meta.json"
node "$env:USERPROFILE\.dsh\skills\csdn-publish\scripts\api-publish.mjs"

# 2) 封面（可选，最后一步）
#    %USERPROFILE%\.dsh\csdn-cover-task.json
#    { "articleId": "123", "cover": "E:/path/cover.png" }
ego-browser nodejs -e "await import('file:///C:/Users/<you>/.dsh/skills/csdn-publish/scripts/cover-publish.mjs')"
```

## 用法 B：MCP Server

```json
{
 "mcpServers": {
  "csdn-publish": { "command": "node", "args": ["<repo>/mcp/index.mjs"] }
 }
}
```

工具：`csdn_set_cookie` / `csdn_check_login` / `csdn_publish_article`。

## 关键实现细节（踩过的坑）

1. **`status=1` + 空 `id` 是空操作**：接口回 `{"code":200,"data":"成功"}`，但库里什么都不写。必须两段式：先 `status=0` 建草稿拿 `id`，再带 `id` 发 `status=1`。
2. **`content` 必须是渲染后的 HTML**，`markdowncontent` 才是 Markdown 原文；两者塞错，页面会把 `##`、`**` 原样显示。
3. **签名字符串是 6 行**：`METHOD\n*/*\n\n<content-type>\n\n<path>`，HMAC-SHA256；带 query 的 GET 要把 query 拼进签名路径。multipart 签名要把 boundary 一起签。
4. **`saveArticle` 会清掉编辑器里设的封面**，所以封面必须是最后一步，之后不要再跑阶段 A。
5. **ego 的 nodejs 运行器不继承 shell 环境变量**，配置只能通过文件传入。
6. **封面对话框的「确认上传」在小视口下判定不可见**，`page.click` 必超时；要 `page.evaluate` 只点一次（连点父节点会关掉弹窗）。
7. **`og:image` 不是文章封面**，它取的是专栏封面；判断封面是否生效只能重开编辑器看「添加封面」有没有缩略图。

## 当前状态

| 环节 | 状态 |
|---|---|
| Cookie 认证 | ✅ |
| 正文发布 / 更新 | ✅ 两段式，返回文章 id + url |
| 自动建专栏并收录 | ✅ |
| 封面生成 | ✅ |
| 封面生成（`cover.html` + render_html_image） | ✅ 推荐 |
| 封面上传拿到 CDN 地址 | ✅ |
| 封面落库到文章 | ⚠️ 未跑通，目前需在编辑器里手动「添加封面 → 从本地上传」 |

## 注意

- 只支持**草稿/发布文章**，不含图片正文内联、封面自动落库（见上）。
- Cookie 等同于账号凭据，不要提交进仓库；本仓库不含任何凭据。
