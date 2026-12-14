---
name: recall
description: Search the user's full local archive of past Claude Code conversations. Use when the user asks "do you remember…", "what did we decide about…", "last time we…", refers to earlier work from another session, or when you need an exact earlier quote, decision, command or detail instead of guessing.
---

# Recall past conversations

hearth archives every Claude Code conversation on this machine into a local SQLite full-text index.
The tool lives next to this file: `scripts/hearth.mjs` in this skill's base directory. Run it with
`node --no-warnings "<base dir>/scripts/hearth.mjs" <command>`. Every query syncs the newest messages first.

## 1. Search — try several phrasings

```
hearth.mjs search sqlite migration            # all words must appear
hearth.mjs search "exact phrase"
hearth.mjs search deploy --from 2026-01-01 --to 2026-01-31
hearth.mjs search pricing --who user          # only what the user said (or --who assistant)
hearth.mjs search bug --project my-app --limit 50
```

- Terms of 3+ characters use the full-text index; 1–2 character terms (common in Chinese/Japanese) fall back to substring match, so they still work.
- If nothing comes back, try synonyms, the user's likely wording, the other language, or a wider date range before concluding.

## 2. Read the context around a hit

```
hearth.mjs show <session file or id prefix> --at "2026-01-15 21:30" --n 8
```

Shows the messages just before and after that time. Without `--at` it starts from the beginning of the session.

## 3. Browse by time

`INDEX.md` in the archive directory lists every session with its date and opening line;
full transcripts are in `sessions/`. The archive directory is `~/.claude/hearth/archive/` unless the
user set `dataDir` in `~/.claude/hearth/config.json`.

## Answering

- Quote what you found with its date. If the archive has nothing, say so plainly; do not reconstruct from guesswork.
- Only local Claude Code sessions are archived. Conversations on claude.ai, mobile, or other machines are not here.
- If the index looks broken, `hearth.mjs rebuild` recreates it from the raw transcripts in seconds. Hook errors are logged to `error.log` in the archive directory.
