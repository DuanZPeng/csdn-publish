# publish-article-skills

把一篇文章从「参考内容」做到「发上 CSDN / 同步到其它平台」的两段式工具集，拆成两个职责单一的技能：

| 技能 | 管什么 | 不管什么 |
|---|---|---|
| **article-writer** | 读参考内容 → 拆骨架 → 重写（不许原文整句）→ 画配图 → 生成封面 → 产出「一篇文一个目录」的文章包 | 不发布、不碰账号 |
| **article-publish** | 把文章包发出去：CSDN 走站内 bizapi（两段式 + 封面数组），其它平台走 `csdn-article-sync` MCP 存草稿；发完核对 `og:image` / `<pre>` | 不写稿、不画图 |

`csdn-publish` 只剩一个兼容指路页，防止旧链接 404。

## 目录

```
skills/
├─ article-writer/
│  ├─ SKILL.md
│  ├─ scripts/cover.html        # 封面模板（HTML→图片）
│  ├─ scripts/make-cover.py     # Pillow 备用（无生图插件时）
│  └─ examples/meta.example.json
├─ article-publish/
│  ├─ SKILL.md
│  └─ scripts/{api-publish.mjs, cover-publish.mjs}
└─ csdn-publish/SKILL.md        # 仅指路
mcp/                            # 同能力的独立 stdio MCP（可选）
```

文章包的结构（由 article-writer 产出）：

```
<文章目录>/
├─ 正文.md      Markdown 正文
├─ 配图/        图1.png、图2.png…（与正文引用顺序一致）
├─ 封面.png
├─ 参考/        原文截图等素材（不发布）
└─ meta.json    发布参数
```

安装：把 `skills/` 下的目录拷到 `~/.dsh/skills/`（或 `%USERPROFILE%\.dsh\skills\`）。

## 前置

1. **CSDN Cookie**：`~/.dsh/csdn-cookie.txt`（一行，必须含 `UserToken`、`UserName`）。
   拿法：浏览器打开 `editor.csdn.net` → F12 → Network → 任一请求 → 复制整行 `Cookie:`。
   只发布纯文本也需要它；**不要**提交进仓库。
2. **Node >= 18**（两个脚本零依赖）。
3. **ego-browser**（可选）：只在「传图到 CSDN 图床 / 走编辑器对话框设封面」时需要。
4. 其它平台：对应浏览器已登录该平台。

## 快速开始

写作（article-writer）：

```
1. 取参考内容（web_fetch；被 WAF 挡就用浏览器读，正文图片要下载逐张看）
2. 拆「论点 → 证据 → 案例 → 结论」，标出哪些数据可复用、哪些表达必须重写
3. 换结构、换标题、换比喻，重写正文
4. 配图：流程图用 drawio，对比/分层/卡片用 HTML→图片（render_html_image），无插件时用 Pillow
5. 封面：画面文字 ≤5 个汉字、全中文、概括全文
6. 自检：配图数=引用数、无外链、无原文特征短语、代码块语言标注、标题 5~100 字
```

发布（article-publish）：

```powershell
# 1) 配图/封面先传到 CSDN 图床，拿到 i-blog.csdnimg.cn/direct/… 地址，回填正文与 meta
# 2) 发布
$env:CSDN_META = "D:\我的文章\2026-12-27-示例\meta.json"
node "$env:USERPROFILE\.dsh\skills\article-publish\scripts\api-publish.mjs"
# 3) 校验（带 Cookie，否则会被 WAF 拦成 521）
$ck = Get-Content "$env:USERPROFILE\.dsh\csdn-cookie.txt" -Raw
curl.exe -sSL -A "Mozilla/5.0" -H "Cookie: $ck" "https://blog.csdn.net/<用户名>/article/details/<id>"
```

`meta.json` 字段：

| 字段 | 说明 | 必填 |
|---|---|---|
| `markdown` | 正文文件；相对路径按 meta.json 所在目录解析 | ✅ |
| `title` | CSDN 线上标题（5~100 字），不是正文里的 `# 一级标题` | ✅ |
| `tags` / `column` | 标签；专栏名（不存在会自动建） | 可选 |
| `publish` | `true` 发布；`false`/省略 = 只存草稿 | 可选 |
| `articleId` | 填了 = 更新这篇；不填 = 新建 | 可选 |
| `coverUrl` + `coverArray` | 封面图床地址；必须数组形式才生效 | 可选 |

## 关键事实（都踩过）

- `saveArticle` 传 `status=1` + 空 `id` 是**空操作**：回 `{"code":200,"data":"成功"}` 但什么都不写。必须两段式（`status=0` 建草稿拿 `id` → 带 `id` 发 `status=1`）。
- `content` 必须是**渲染后的 HTML**，`markdowncontent` 才是 Markdown 原文。
- `cover_images` 传 **JSON 字符串无效**，必须数组 `["<url>"]` + `cover_type: 1`。
- 任何一次 `saveArticle` 都会**覆盖**封面状态 → 顺序是「先正文，最后一次落库带封面」，之后别再重跑正文发布。
- CSDN **日发限额 3 篇**（自然日），超了连草稿都存不进。
- 判断有没有封面：看文章页 `og:image` 是不是 `i-blog.csdnimg.cn/direct/…`；默认的 `img-bss` 图 = 没封面。
- 正文图片必须是绝对地址；CSDN 图床地址通过编辑器上传拿（`input.cfw-file-input`）。

## 状态

| 环节 | 状态 |
|---|---|
| Cookie 认证 | ✅ |
| 正文发布 / 更新（两段式） | ✅ |
| 自动建专栏、带标签 | ✅ |
| 封面（图床地址 + 数组字段） | ✅ |
| 其它平台草稿同步 | ✅（走 csdn-article-sync MCP，产物是草稿） |
| 图片正文内联 | ✅（先传图床再写进正文） |

仓库不含任何凭据；`csdn-cookie.txt` 已在 `.gitignore` 里。
