# hearth：给 Claude Code 的长期记忆

[English](README.md) | 简体中文

Claude Code 的会话一结束，聊过的东西就都忘了。**hearth** 会在后台把你本机的每一段对话存进本地的全文索引。
等你问"还记得上次我们怎么定的吗"，Claude 当场就能翻出来；在用到之前，它几乎不花 token。

- **自动存档**：所有会话的每一句话，每次回复后增量同步
- **全文检索**：跨所有历史会话搜索，可以按日期、谁说的、项目筛选，中文也能搜
- **几乎不花 token**：默认不往上下文里注入任何东西，Claude 需要时才去搜
- **零依赖**：一个 Node 脚本，用的是 Node 自带的 SQLite。不用 `npm install`，不用跑服务，不要 API key
- **只在本地**：不往任何地方发数据
- **扛得住**：同时开很多会话、写了一半的行、损坏的文件都能处理；索引丢了，几秒就能从 Claude Code 自己的记录重建

## 安装

需要 **Node.js 22.13+**，并且在 `PATH` 里（`node --version` 能看到版本）。

在 Claude Code 里：

```
/plugin marketplace add BIrdsssa/claude-code-hearth
/plugin install hearth@hearth
```

然后开一个新会话。第一次运行会把你已有的历史全部存档，几秒钟就好。

## 使用

直接用大白话问 Claude：

> "上周我们缓存层是怎么定的？"
> "把我们上次修迁移用的那条命令找出来。"
> "接着我在另一个窗口里干的活继续。"

插件自带的 `recall` skill 会去搜存档，并带上日期引用原话。

也可以自己在命令行里搜，脚本路径写在存档 `INDEX.md` 的开头：

```bash
node --no-warnings <插件目录>/skills/recall/scripts/hearth.mjs search 缓存 迁移
node --no-warnings <插件目录>/skills/recall/scripts/hearth.mjs search 部署 --from 2026-01-01 --who user
node --no-warnings <插件目录>/skills/recall/scripts/hearth.mjs show <会话ID前缀> --at "2026-01-15 21:30"
```

| 命令 | 作用 |
|---|---|
| `search 关键词… [--from 日期] [--to 日期] [--who user\|assistant] [--project 项目] [--limit N]` | 全文检索，所有词都要出现 |
| `show 会话 [--at "YYYY-MM-DD HH:MM"] [--n N]` | 看某个会话某个时间点前后的对话 |
| `rebuild` | 从原始记录重建索引 |

## 怎么做到几乎不花 token

| Hook | 什么时候 | 往上下文里加多少 |
|---|---|---|
| `Stop`、`SessionEnd` | 每次回复后 / 会话关闭时 | **0**，只在后台存档 |
| `SessionStart` | 开新会话 | 通常 **0**。只有同项目最近一小时里有*另一个*会话在聊，才加一行（约 50 token），让 Claude 知道有东西可以接上 |
| `UserPromptSubmit` | 你每发一句话 | 通常 **0**。只有你的话在说以前的事（"上次""还记得""刚才"……），才加一行（约 20 token），提醒 Claude 去搜，别凭印象答。每句话大约多花 60 毫秒 |

`recall` skill 在被用到之前，只在技能列表里占一行。

## 配置

可选。新建 `~/.claude/hearth/config.json`：

```json
{
  "lang": "zh",
  "userName": "我",
  "assistantName": "Claude",
  "hint": true,
  "hintMinutes": 60,
  "nudge": true,
  "recent": false,
  "dataDir": "~/.claude/hearth/archive"
}
```

| 键 | 默认 | 含义 |
|---|---|---|
| `lang` | 跟系统语言 | `zh` 或 `en`，提示语和存档用的语言 |
| `userName` / `assistantName` | `用户` / `Claude` | 存档和搜索结果里显示的称呼 |
| `hint` | `true` | 同项目最近有别的会话时，开会话加一行便签 |
| `hintMinutes` | `60` | "最近"指多少分钟内 |
| `nudge` | `true` | 你的话在说以前的事时，加一行提醒 |
| `recent` | `false` | 每次开会话都注入最近几段对话的结尾。连续性更好，但每个会话要多花约 1～4k token |
| `dataDir` | `~/.claude/hearth/archive` | 存档放在哪 |

## 数据在哪

```
~/.claude/hearth/archive/
├── INDEX.md        所有会话：日期、项目、开头一句
├── sessions/*.md   可直接阅读的对话原文，一个会话一个文件
├── hearth.db       SQLite 全文索引
└── error.log       hook 出过错才会有
```

**隐私**：存档就是你对话的原样副本。如果你在 Claude Code 里贴过密码或 API key，存档里也有。其实 Claude Code
自己的 `~/.claude/projects/` 里本来就有。hearth 不往任何地方发数据，但别把存档文件夹同步到公开的地方。

卸载：`/plugin uninstall hearth@hearth`。如果连存档也不要了，再删掉 `~/.claude/hearth/`。

## 开发

```bash
node --no-warnings test/smoke.mjs
```

自测会在临时目录里造一个假的 `~/.claude`，覆盖同步、检索、并发、半行、重建、hooks 和插件清单。CI 会在 Linux、macOS、Windows 上各跑一遍。

## 许可

MIT
