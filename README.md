# csdn-publish（MCP 服务端）

> **技能本身已迁出本仓库。** 本仓库现在只保留独立的 CSDN MCP 服务端（`mcp/`）。

## 技能去哪了

每个技能现在是**一个独立仓库**，可以单独克隆、单独使用：

| 技能 | 仓库 | 克隆到 |
|---|---|---|
| 写稿（参考→重写→配图→封面→文章包） | https://github.com/DuanZPeng/dsh-article-writer | `~/.dsh/skills/article-writer` |
| 分发编排（选目标、调适配器、汇总校验） | https://github.com/DuanZPeng/dsh-article-publish | `~/.dsh/skills/article-publish` |
| CSDN 适配器（两段式发布、封面、草稿、定时、校验） | https://github.com/DuanZPeng/dsh-csdn-publish | `~/.dsh/skills/csdn-publish` |
| ego-browser（第三方 Citro Labs，仅供查阅） | https://github.com/DuanZPeng/dsh-ego-browser | 不要覆盖 ego lite 自带的那份 |

一键安装见 https://github.com/DuanZPeng/csdn-publish-bundle （其 `install.sh` 从上面这些仓库拉取，不再自带技能副本）。

## 本仓库保留的内容

```
mcp/
├─ index.mjs      # stdio MCP 服务端：把 CSDN 发布能力暴露成 MCP 工具
└─ package.json
```

启动方式（需 Node ≥ 18，且本机已有 `~/.dsh/csdn-cookie.txt`）：

```bash
node mcp/index.mjs
```

在 DSH 里注册为 stdio MCP：

```yaml
- insert:
    - id: csdn-publish-mcp
      name: "@deepseek-ai/dsh-mcp-client"
      config:
        serverName: csdn
        transport: stdio
        command: node
        args: ["<本仓库绝对路径>/mcp/index.mjs"]
```

## 为什么这么拆

- 技能要能被**单独安装、单独引用**，所以一个技能一个仓库；
- 这份仓库里原来的 `skills/` 目录与上表四个仓库内容重复，改一处就会漂移，因此已删除。

历史提交里仍可查到旧结构（`git log -- skills/`）。凭据（Cookie / token）从不进入任何仓库。
