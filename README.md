# hearth — long-term memory for Claude Code

[![test](https://github.com/BIrdsssa/claude-code-hearth/actions/workflows/test.yml/badge.svg)](https://github.com/BIrdsssa/claude-code-hearth/actions/workflows/test.yml)
![dependencies: none](https://img.shields.io/badge/dependencies-none-brightgreen)
![license: MIT](https://img.shields.io/badge/license-MIT-blue)

English | [简体中文](README.zh-CN.md)

Claude Code forgets everything when a session ends. **hearth** quietly archives every conversation on your
machine into a local full-text index, so Claude can look things up the moment you say *"remember what we
decided last time?"*. It costs close to zero tokens until then.

- **Archives everything, automatically.** Every message from every session, synced incrementally after each reply.
- **Full-text search** across all your past sessions, filtered by date, speaker or project. Works for CJK text too.
- **Near-zero token cost.** Nothing is injected into your context by default. Claude searches only when it needs to.
- **Zero dependencies.** One Node script that uses Node's built-in SQLite. No `npm install`, no services, no API keys.
- **Local only.** Nothing leaves your machine.
- **Safe under load.** Many sessions open at once, half-written transcript lines and corrupt files are all handled. If the index is ever lost, it can be rebuilt from Claude Code's own transcripts in seconds.

## Install

Requires **Node.js 22.13+** on your `PATH` (`node --version`).

In Claude Code:

```
/plugin marketplace add BIrdsssa/claude-code-hearth
/plugin install hearth@hearth
```

Start a new session. On first run hearth archives all your existing history (a few seconds).

## Use

Just ask Claude in plain words:

> "What did we decide about the cache layer last week?"
> "Find the command we used to fix the migration."
> "Continue what I was doing in the other window."

The bundled `recall` skill searches the archive and quotes what it finds, with dates.

You can also search it yourself from the command line. The path to the script is printed at the top of the archive's `INDEX.md`:

```bash
node --no-warnings <plugin>/skills/recall/scripts/hearth.mjs search sqlite migration
node --no-warnings <plugin>/skills/recall/scripts/hearth.mjs search deploy --from 2026-01-01 --who user
node --no-warnings <plugin>/skills/recall/scripts/hearth.mjs show <session-id-prefix> --at "2026-01-15 21:30"
```

| Command | What it does |
|---|---|
| `search WORDS… [--from D] [--to D] [--who user\|assistant] [--project P] [--limit N]` | Full-text search; all words must match |
| `show SESSION [--at "YYYY-MM-DD HH:MM"] [--n N]` | Show messages around a point in a session |
| `rebuild` | Recreate the index from raw transcripts |

## How it keeps token cost low

| Hook | When | Tokens added to your context |
|---|---|---|
| `Stop`, `SessionEnd` | after each reply / when a session closes | **0**: archives silently |
| `SessionStart` | new session | **0** usually. One line (~50 tokens) only if *another* session in the same project was active in the last hour, so Claude knows there is something to pick up |
| `UserPromptSubmit` | each message you send | **0** usually. One line (~20 tokens) only when your message refers to the past ("last time", "remember", "earlier"…), reminding Claude to search instead of guessing. Adds about 60 ms per message |

The `recall` skill itself costs one line in the skill list until it is used.

## Configure

Optional. Create `~/.claude/hearth/config.json`:

```json
{
  "lang": "en",
  "userName": "Alex",
  "assistantName": "Claude",
  "hint": true,
  "hintMinutes": 60,
  "nudge": true,
  "recent": false,
  "dataDir": "~/.claude/hearth/archive"
}
```

| Key | Default | Meaning |
|---|---|---|
| `lang` | system locale | `en` or `zh` for messages and the archive |
| `userName` / `assistantName` | `User` / `Claude` | Speaker names in the archive and in search results |
| `hint` | `true` | One-line note at session start when another session in the project was recently active |
| `hintMinutes` | `60` | How recent "recently" is |
| `nudge` | `true` | One-line reminder when your message refers to an earlier conversation |
| `recent` | `false` | Inject a full recap of recent sessions at every session start. Gives more continuity but costs roughly 1–4k tokens per session |
| `dataDir` | `~/.claude/hearth/archive` | Where the archive lives |

## Where your data is

```
~/.claude/hearth/archive/
├── INDEX.md        every session: date, project, opening line
├── sessions/*.md   readable transcripts, one file per session
├── hearth.db       SQLite full-text index
└── error.log       only if a hook ever failed
```

**Privacy:** the archive is a plain copy of your conversations. If you ever pasted a password or API key into
Claude Code, it is in there too, just as it already is in Claude Code's own transcripts under `~/.claude/projects/`.
hearth never sends anything anywhere. Don't sync the archive folder to a public place.

To uninstall: `/plugin uninstall hearth@hearth`, then delete `~/.claude/hearth/` if you also want the archive gone.

## Development

```bash
node --no-warnings test/smoke.mjs
```

The smoke test builds a fake `~/.claude` in a temp directory and covers syncing, search, concurrency,
partial lines, rebuild, the hooks and the manifests. CI runs it on Linux, macOS and Windows.

## License

MIT
