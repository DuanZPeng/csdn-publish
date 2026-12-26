#!/usr/bin/env node
/**
 * csdn-publish-mcp
 * 通过 CSDN 站内 API（bizapi.csdn.net，HMAC 签名 + 登录 Cookie）发布 / 存草稿。
 * 纯 stdio MCP，零依赖，Node >= 18。
 */
import { createHmac, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';

const VERSION = '1.0.0';
const SERVER_NAME = 'csdn-publish';

// ── CSDN 开放平台网关参数（editor.csdn.net 前端使用同一套） ──
const APP_KEY = '203803574';
const APP_SECRET = '9znpamsyl2c7cdrr9sas0le9vbc3r6ba';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const COOKIE_FILE = path.join(os.homedir(), '.dsh', 'csdn-cookie.txt');

// ── Cookie 来源：环境变量 > 本地文件 > set_cookie 工具写入 ──
let cookie = (process.env.CSDN_COOKIE || '').trim();
function loadCookieFile() {
  if (cookie) return;
  try {
    const c = fs.readFileSync(COOKIE_FILE, 'utf8').trim();
    if (c) cookie = c;
  } catch {}
}
loadCookieFile();

function saveCookieFile(c) {
  try {
    fs.mkdirSync(path.dirname(COOKIE_FILE), { recursive: true });
    fs.writeFileSync(COOKIE_FILE, c, { encoding: 'utf8', mode: 0o600 });
    return true;
  } catch {
    return false;
  }
}

function sign(method, uri, accept, contentType) {
  const stringToSign = `${method}\n${accept}\n\n${contentType}\n\n${uri}`;
  return createHmac('sha256', APP_SECRET).update(stringToSign).digest('base64');
}

async function csdnCall(method, uri, body, query) {
  if (!cookie) {
    return { ok: false, text: '未设置 Cookie：先调用 csdn_set_cookie（或设置环境变量 CSDN_COOKIE）。' };
  }
  if (!/UserToken=/.test(cookie)) {
    return {
      ok: false,
      text: 'Cookie 中缺少 UserToken（HttpOnly）。请从浏览器 Network 面板复制完整 Cookie 请求头，document.cookie 拿不到它。',
    };
  }
  const accept = '*/*';
  const contentType = body ? 'application/json; charset=UTF-8' : '';
  const signedUri = query ? `${uri}?${query}` : uri;
  const url = `https://bizapi.csdn.net${signedUri}`;
  const headers = {
    Accept: accept,
    'User-Agent': UA,
    Cookie: cookie,
    Referer: 'https://editor.csdn.net/md/',
    Origin: 'https://editor.csdn.net',
    'X-Ca-Key': APP_KEY,
    'X-Ca-Nonce': randomUUID(),
    'X-Ca-Timestamp': Date.now().toString(),
    'X-Ca-Signature': sign(method, signedUri, accept, contentType),
  };
  if (contentType) headers['Content-Type'] = contentType;
  try {
    const res = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {}
    return { ok: !!json, status: res.status, json, text };
  } catch (e) {
    return { ok: false, text: `请求失败: ${e.message}` };
  }
}

// ── Markdown → HTML（够 CSDN 正文用的最小实现） ──
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function inline(s) {
  let t = esc(s);
  t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1" />');
  t = t.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
  t = t.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  return t;
}

function mdToHtml(md) {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let inCode = false;
  let codeLang = '';
  let codeBuf = [];
  let list = null; // 'ul' | 'ol'
  const closeList = () => {
    if (list) {
      out.push(`</${list}>`);
      list = null;
    }
  };
  for (let li = 0; li < lines.length; li++) {
    const raw = lines[li];
    const line = raw.replace(/\s+$/g, '');
    const fence = line.match(/^```(\w*)/);
    if (fence) {
      if (inCode) {
        out.push(`<pre><code class="language-${codeLang}">${esc(codeBuf.join('\n'))}</code></pre>`);
        inCode = false;
        codeBuf = [];
        codeLang = '';
      } else {
        closeList();
        inCode = true;
        codeLang = fence[1] || 'text';
      }
      continue;
    }
    if (inCode) {
      codeBuf.push(raw);
      continue;
    }
    // 表格（GitHub 风格）：连续的 | 行，第二行为 --- 分隔行
    if (/^\s*\|/.test(line)) {
      closeList();
      const rows = [];
      let j = li;
      while (j < lines.length && /^\s*\|/.test(lines[j])) {
        rows.push(lines[j].trim());
        j++;
      }
      const cells = rows.map((r) =>
        r.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim())
      );
      const isSep = (arr) => !!arr && arr.length > 0 && arr.every((c) => /^:?-{1,}:?$/.test(c));
      const head = cells[0] || [];
      const sep = isSep(cells[1]) ? cells[1] : null;
      const body = sep ? cells.slice(2) : cells.slice(1);
      const alignAttr = (idx) => {
        if (!sep) return '';
        const c = sep[idx] || '';
        if (/^:-+:$/.test(c)) return ' style="text-align:center"';
        if (/^:-+$/.test(c)) return ' style="text-align:left"';
        if (/^-+:$/.test(c)) return ' style="text-align:right"';
        return '';
      };
      out.push(
        '<table><thead><tr>' +
          head.map((c, k) => `<th${alignAttr(k)}>${inline(c)}</th>`).join('') +
          '</tr></thead><tbody>' +
          body.map((r) => '<tr>' + r.map((c, k) => `<td${alignAttr(k)}>${inline(c)}</td>`).join('') + '</tr>').join('') +
          '</tbody></table>'
      );
      li = j - 1;
      continue;
    }
    if (!line.trim()) {
      closeList();
      continue;
    }
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      closeList();
      out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`);
      continue;
    }
    if (/^>\s*/.test(line)) {
      closeList();
      out.push(`<blockquote>${inline(line.replace(/^>\s*/, ''))}</blockquote>`);
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
      closeList();
      out.push('<hr />');
      continue;
    }
    const ul = line.match(/^[-*]\s+(.*)$/);
    if (ul) {
      if (list !== 'ul') {
        closeList();
        out.push('<ul>');
        list = 'ul';
      }
      out.push(`<li>${inline(ul[1])}</li>`);
      continue;
    }
    const ol = line.match(/^\d+\.\s+(.*)$/);
    if (ol) {
      if (list !== 'ol') {
        closeList();
        out.push('<ol>');
        list = 'ol';
      }
      out.push(`<li>${inline(ol[1])}</li>`);
      continue;
    }
    closeList();
    out.push(`<p>${inline(line)}</p>`);
  }
  if (inCode && codeBuf.length) {
    out.push(`<pre><code class="language-${codeLang}">${esc(codeBuf.join('\n'))}</code></pre>`);
  }
  closeList();
  return out.join('\n');
}

function summarize(md, limit = 220) {
  const t = md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`[\]!()-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return t.slice(0, limit);
}

function usernameFromCookie(c) {
  const m = c.match(/UserName=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : '';
}

async function publish({ title, markdown, description, tags, categories, publish }) {
  if (!title || !markdown) return { ok: false, text: 'title 与 markdown 均为必填。' };
  const html = mdToHtml(markdown);
  const tagStr = Array.isArray(tags) ? tags.join(',') : String(tags || '');
  const baseBody = {
    title,
    content: html,
    markdowncontent: markdown,
    description: description || summarize(markdown),
    categories: categories || 'blog',
    tags: tagStr || 'blog',
    type: 'original',
    authorized_status: 0,
    read_type: 'public',
  };

  // 第一步：先保存为草稿（status=0）。直接用 id="" + status=1 是空操作，必须两段式。
  const d = await csdnCall('POST', '/blog-console-api/v3/mdeditor/saveArticle', {
    ...baseBody,
    status: 0,
    id: '',
  });
  if (!d.ok) return { ok: false, text: `保存草稿失败: ${d.text?.slice(0, 400) || d.status}` };
  if (d.json?.code !== 200) {
    return { ok: false, text: `保存草稿失败 (code=${d.json?.code}): ${d.json?.msg || d.text?.slice(0, 400)}` };
  }
  const data = d.json?.data || {};
  const id = data.id || data.article_id || '';
  const url =
    data.url ||
    (id ? `https://blog.csdn.net/${usernameFromCookie(cookie)}/article/details/${id}` : '');

  if (publish !== true) {
    return { ok: true, text: `已存为草稿：${title}\n文章ID: ${id || '(未返回)'}\n草稿链接: ${url || '(未返回)'}` };
  }

  if (!id) {
    return { ok: false, text: `草稿已保存但接口未返回 ID，无法继续发布。返回: ${JSON.stringify(data).slice(0, 300)}` };
  }

  // 第二步：带 id 把状态改成发布
  const p = await csdnCall('POST', '/blog-console-api/v3/mdeditor/saveArticle', {
    ...baseBody,
    status: 1,
    id: String(id),
  });
  if (!p.ok) return { ok: false, text: `草稿已建（ID ${id}），但发布失败: ${p.text?.slice(0, 300)}` };
  if (p.json?.code !== 200) {
    return {
      ok: false,
      text: `草稿已建（ID ${id}），但发布未成功 (code=${p.json?.code}): ${p.json?.msg || p.text?.slice(0, 300)}`,
    };
  }
  return { ok: true, text: `已发布：${title}\n文章ID: ${id}\n链接: ${url}` };
}

// ── MCP 工具定义 ──
const TOOLS = [
  {
    name: 'csdn_set_cookie',
    description:
      '设置并保存 CSDN 登录 Cookie（需包含 UserToken 与 UserName，从浏览器 Network 面板复制完整 Cookie 请求头）。仅保存在本机用户目录。',
    inputSchema: {
      type: 'object',
      properties: {
        cookie: { type: 'string', description: '完整 Cookie 字符串' },
        persist: { type: 'boolean', description: '是否写入本地文件以便后续复用，默认 true' },
      },
      required: ['cookie'],
    },
  },
  {
    name: 'csdn_check_login',
    description: '校验当前 Cookie 是否有效，返回登录用户名。',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'csdn_publish_article',
    description:
      '将 Markdown 文章发布到 CSDN。publish=false 只存草稿（默认），publish=true 直接发布。',

    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: '文章标题（5~100 字）' },
        markdown: { type: 'string', description: 'Markdown 正文' },
        description: { type: 'string', description: '摘要，留空自动截取' },
        tags: {
          type: 'array',
          items: { type: 'string' },
          description: '标签，CSDN 一般 1~5 个',
        },
        categories: { type: 'string', description: '分类专栏名，留空为 blog' },
        publish: { type: 'boolean', description: 'true=直接发布；false/省略=存草稿' },
      },
      required: ['title', 'markdown'],
    },
  },
];

async function callTool(name, args = {}) {
  switch (name) {
    case 'csdn_set_cookie': {
      const c = String(args.cookie || '').trim();
      if (!c.includes('UserToken=')) {
        return '已收到 Cookie 但缺少 UserToken；CSDN 的 UserToken 是 HttpOnly，请从 Network 请求头复制完整 Cookie。';
      }
      cookie = c;
      const saved = args.persist === false ? false : saveCookieFile(c);
      const user = usernameFromCookie(c) || '(未知)';
      return `Cookie 已${saved ? '保存到 ' + COOKIE_FILE : '仅本次进程有效'}，用户：${user}`;
    }
    case 'csdn_check_login': {
      loadCookieFile();
      if (!cookie) return '未设置 Cookie。';
      const r = await csdnCall('GET', '/blog-console-api/v1/user/info');
      if (r.ok && r.json?.code === 200 && r.json?.data) {
        const d = r.json.data;
        return `✅ 登录有效：${d.username || usernameFromCookie(cookie) || '(未知)'}${
          d.nickname ? '（' + d.nickname + '）' : ''
        }`;
      }
      return `⚠️ 校验未通过：${r.text?.slice(0, 300) || '无响应'}`;
    }
    case 'csdn_publish_article': {
      loadCookieFile();
      const r = await publish({
        title: args.title,
        markdown: args.markdown,
        description: args.description,
        tags: args.tags,
        categories: args.categories,
        publish: args.publish,
      });
      return r.text;
    }
    default:
      return `未知工具：${name}`;
  }
}

// ── 极简 MCP stdio 循环（换行分隔 JSON-RPC 2.0） ──
function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', async (line) => {
  const t = line.trim();
  if (!t) return;
  let req;
  try {
    req = JSON.parse(t);
  } catch {
    return;
  }
  const id = req.id;
  try {
    switch (req.method) {
      case 'initialize':
        send({
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: req.params?.protocolVersion || '2024-11-05',
            capabilities: { tools: {} },
            serverInfo: { name: SERVER_NAME, version: VERSION },
          },
        });
        break;
      case 'notifications/initialized':
        break;
      case 'ping':
        send({ jsonrpc: '2.0', id, result: {} });
        break;
      case 'tools/list':
        send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
        break;
      case 'tools/call': {
        const name = req.params?.name;
        const out = await callTool(name, req.params?.arguments || {});
        send({
          jsonrpc: '2.0',
          id,
          result: { content: [{ type: 'text', text: out }], isError: false },
        });
        break;
      }
      default:
        if (id !== undefined) {
          send({
            jsonrpc: '2.0',
            id,
            error: { code: -32601, message: `Method not found: ${req.method}` },
          });
        }
    }
  } catch (e) {
    send({
      jsonrpc: '2.0',
      id,
      error: { code: -32603, message: String(e && e.message ? e.message : e) },
    });
  }
});
