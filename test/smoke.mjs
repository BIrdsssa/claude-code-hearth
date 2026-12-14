// Smoke test: builds a fake ~/.claude in a temp dir, runs every command, checks the results.
//   node --no-warnings test/smoke.mjs
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(ROOT, 'skills/recall/scripts/hearth.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hearth-test-'));
const env = { ...process.env, CLAUDE_CONFIG_DIR: tmp, HEARTH_HOME: '', LANG: 'en_US.UTF-8' };
delete env.HEARTH_HOME;
fs.mkdirSync(path.join(tmp, 'hearth'), { recursive: true });
fs.writeFileSync(path.join(tmp, 'hearth/config.json'), JSON.stringify({ lang: 'en' }));
const proj = path.join(tmp, 'projects', 'demo-project');
fs.mkdirSync(proj, { recursive: true });

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) failed++; };
const run = (args, input) => execFileSync(process.execPath, ['--no-warnings', SCRIPT, ...args], { env, input: input ?? '', encoding: 'utf8' });
const db = () => fs.readdirSync(path.join(tmp, 'hearth/archive'));

const ts = m => new Date(Date.UTC(2026, 0, 15, 12, m)).toISOString();
const line = o => JSON.stringify(o) + '\n';
const user = (text, m, extra = {}) => line({ type: 'user', timestamp: ts(m), message: { role: 'user', content: text }, ...extra });
const asst = (text, m, tools = []) => line({ type: 'assistant', timestamp: ts(m), message: { role: 'assistant', content: [
  { type: 'text', text }, ...tools.map(t => ({ type: 'tool_use', name: 'Bash', input: { command: t } }))] } });

const A = path.join(proj, 'aaaaaaaa-1111.jsonl');
const B = path.join(proj, 'bbbbbbbb-2222.jsonl');
fs.writeFileSync(A,
  user('We should migrate the cache to SQLite', 1) +
  asst('Agreed, SQLite with WAL mode handles concurrent writers.', 2, ['npm test']) +
  user('<task-notification>build done</task-notification>', 3) +
  line({ type: 'user', isMeta: true, timestamp: ts(4), message: { content: 'meta noise' } }) +
  line({ type: 'assistant', isSidechain: true, timestamp: ts(4), message: { content: [{ type: 'text', text: 'sidechain noise' }] } }));
fs.writeFileSync(B, user('中文测试：画像训练', 10) + asst('好的，开始训练画像。', 11));

// 1. full sync
run(['sync', '--all']);
const index = fs.readFileSync(path.join(tmp, 'hearth/archive/INDEX.md'), 'utf8');
ok(index.includes('migrate the cache') && index.includes('画像训练'), 'INDEX lists both sessions');
ok(db().includes('hearth.db') && fs.readdirSync(path.join(tmp, 'hearth/archive/sessions')).length === 2, 'two session markdown files');
const mdA = fs.readFileSync(path.join(tmp, 'hearth/archive/sessions', fs.readdirSync(path.join(tmp, 'hearth/archive/sessions')).find(f => f.includes('aaaaaaaa'))), 'utf8');
ok(!mdA.includes('meta noise') && !mdA.includes('sidechain noise'), 'meta / sidechain messages skipped');
ok(mdA.includes('### System') && mdA.includes('> 🔧 Bash: npm test'), 'system notice labelled, tool calls kept');

// 2. search
let out = run(['search', 'SQLite']);
ok(/^2 hits/.test(out), 'FTS search finds both SQLite messages');
out = run(['search', 'SQLite', '--who', 'user']);
ok(/^1 hits/.test(out), '--who user filters to the user message');
out = run(['search', '画像']);
ok(/^2 hits/.test(out), 'short CJK term falls back to substring match');
out = run(['search', 'build', '--who', 'user']);
ok(/^0 hits/.test(out), 'system notices are not counted as the user');
out = run(['search', 'SQLite', '--from', '2026-01-16']);
ok(/^0 hits/.test(out), '--from date filter');

// 3. incremental sync through the hook path, including a half-written last line
fs.appendFileSync(A, user('Also add a full-text index please', 20) + '{"type":"user","timestamp":"');
run(['sync'], JSON.stringify({ transcript_path: A }));
ok(/^1 hits/.test(run(['search', 'full-text index'])), 'hook sync picks up new line');
fs.appendFileSync(A, `${ts(21)}","message":{"content":"finished line"}}\n`);
run(['sync'], JSON.stringify({ transcript_path: A }));
ok(/^1 hits/.test(run(['search', 'finished line'])), 'half-written line is picked up once complete');

// 4. concurrent hooks must not duplicate anything
fs.appendFileSync(A, user('concurrency marker', 30));
await Promise.all(Array.from({ length: 8 }, () => new Promise((res, rej) => {
  const p = spawn(process.execPath, ['--no-warnings', SCRIPT, 'sync'], { env });
  p.stdin.end(JSON.stringify({ transcript_path: A }));
  p.on('exit', c => c === 0 ? res() : rej(new Error('exit ' + c)));
})));
ok(/^1 hits/.test(run(['search', 'concurrency marker'])), '8 concurrent hooks: no duplicates');

// 5. rebuild gives the same result as incremental
const before = run(['search', 'the', '--limit', '1000']);
run(['rebuild']);
ok(run(['search', 'the', '--limit', '1000']) === before, 'rebuild matches incremental state');

// 6. recent + show
fs.appendFileSync(B, user('fresh message today', 0).replace(ts(0), new Date().toISOString()));
const hook = (sid, proj = 'demo-project') => JSON.stringify({ session_id: sid, transcript_path: path.join(tmp, 'projects', proj, sid + '.jsonl') });
out = run(['recent'], hook('bbbbbbbb-2222'));
ok(out === '', 'no note when the only recent session is this one (zero tokens)');
ok(/^1 hits/.test(run(['search', 'fresh message today'])), '...but still syncs at session start');
out = run(['recent'], hook('new-session'));
ok(out.trim().split('\n').length === 1 && out.includes('fresh message today') && out.length < 300,
  'one-line note about another recent session in the same project');
ok(run(['recent'], hook('new-session', 'other-project')) === '', 'no note for sessions in other projects');
fs.writeFileSync(path.join(tmp, 'hearth/config.json'), JSON.stringify({ lang: 'en', hint: false }));
ok(run(['recent'], hook('new-session')) === '', '"hint": false turns the note off');

// UserPromptSubmit nudge
const prompt = p => run(['prompt'], JSON.stringify({ prompt: p }));
ok(prompt('do you remember what we decided last time?').includes('recall'), 'nudge on "remember / last time"');
ok(prompt('上次我们定的名字是啥').includes('recall'), 'nudge on 上次');
ok(prompt('fix the bug in index.js') === '' && prompt('在提交之前跑一下测试') === '', 'no nudge on ordinary messages');
fs.writeFileSync(path.join(tmp, 'hearth/config.json'), JSON.stringify({ lang: 'en', nudge: false }));
ok(prompt('remember last time?') === '', '"nudge": false turns it off');
let t0 = performance.now(); for (let i = 0; i < 5; i++) prompt('remember last time?');
const ms = (performance.now() - t0) / 5;
ok(ms < 500, `prompt hook is fast (${ms.toFixed(0)} ms per message)`);
fs.writeFileSync(path.join(tmp, 'hearth/config.json'), JSON.stringify({ lang: 'en', recent: true }));
out = run(['recent'], '{}');
ok(out.includes('fresh message today') && out.includes('search') && !out.includes('WAL mode'),
  'recent: true injects only recent sessions, with a search hint');
out = run(['show', 'aaaaaaaa', '--n', '2']);
ok(out.includes('migrate the cache') && out.includes('WAL mode'), 'show prints the session');

// 7. a broken environment must not break the hook
fs.writeFileSync(path.join(proj, 'garbage.jsonl'), 'not json at all\n\u0000\n');
run(['sync', '--all']);
ok(true, 'garbage transcript does not crash sync');

// 8. plugin manifests are valid JSON with the expected shape
const plugin = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude-plugin/plugin.json'), 'utf8'));
const market = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude-plugin/marketplace.json'), 'utf8'));
const hooks = JSON.parse(fs.readFileSync(path.join(ROOT, 'hooks/hooks.json'), 'utf8'));
ok(plugin.name === 'hearth' && market.plugins[0].name === 'hearth', 'plugin + marketplace manifests');
ok(['SessionStart', 'Stop', 'SessionEnd'].every(k => hooks.hooks[k]?.[0]?.hooks?.[0]?.command.includes('${CLAUDE_PLUGIN_ROOT}')), 'hooks use ${CLAUDE_PLUGIN_ROOT}');
ok(/^---\nname: recall\ndescription: .+\n---/m.test(fs.readFileSync(path.join(ROOT, 'skills/recall/SKILL.md'), 'utf8').replace(/\r/g, '')), 'skill frontmatter');

fs.rmSync(tmp, { recursive: true, force: true });
console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
