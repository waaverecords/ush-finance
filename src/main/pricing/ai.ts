/**
 * The reader: says what each price on a web page is for. In order, it uses whichever is there:
 * a Claude Code subscription, a Codex subscription, Ollama, or a model this app downloads and runs itself.
 *
 * The first two are harnesses: programs with a subscription that can also search the web. They look a price up themselves
 * when the normal search finds too little. To add one, write its find and open functions and list it in HARNESSES.
 *
 * Pages are untrusted, so harnesses run without settings or files of the user's, in an empty folder.
 * They get no tools to read pages we hand them, and only web tools to search.
 */
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir, totalmem } from 'node:os'
import { delimiter, join } from 'node:path'
import { spawn } from 'cross-spawn'
import * as db from '../db'
import type { Con, Row } from '../db'

export type HarnessId = 'claude' | 'codex'
export type Provider = HarnessId | 'ollama' | 'builtin'
export class ModelProblem extends Error {}

export interface Reader {
    id: Provider
    label: string
    /** Prices per question. Small models lose track of long lists. */
    batch: number
    parallel: number
    /** Its answers always wait for the user's OK. */
    shaky: boolean
    ask(system: string, user: string, schema: Row): Promise<Row>
    close(): Promise<void>
}
/** A reader that can also search the web on its own. */
export interface Harness extends Reader {
    id: HarnessId
    search(system: string, user: string, schema: Row): Promise<Row>
}

const OLLAMA = 'http://127.0.0.1:11434'
const CONTEXT = 4096
interface Local {
    size: string;
    ollama: string;
    file: string;
    ollamaGb: number;
    gb: number;
    needs: number
}
/** Largest first. `needs` is graphics memory in GB with this context. */
export const MODELS: Local[] = [
    {
        size: '9b',
        ollama: 'qwen3.5:9b',
        file: 'Qwen3.5-9B-Q4_K_M.gguf',
        ollamaGb: 7.6,
        gb: 5.3,
        needs: 10,
    },
    {
        size: '4b',
        ollama: 'qwen3.5:4b',
        file: 'Qwen3.5-4B-Q4_K_M.gguf',
        ollamaGb: 4,
        gb: 2.6,
        needs: 6,
    },
    {
        size: '2b',
        ollama: 'qwen3.5:2b',
        file: 'Qwen3.5-2B-Q4_K_M.gguf',
        ollamaGb: 3.1,
        gb: 1.2,
        needs: 4,
    },
]
const SMALLEST = MODELS.at(-1)!
export const place = { models: join(homedir(), '.ush-finance-models') } // the app points this at its own folder
export const pull = {
    running: false,
    percent: 0,
    error: null as string | null,
    into: null as Provider | null,
}

// ---------- running the coding tools ----------

const EXTRA = [join(homedir(), '.local', 'bin'), join(homedir(), '.claude', 'local'), join(process.env.APPDATA ?? homedir(), 'npm'), '/opt/homebrew/bin', '/usr/local/bin']
/** Apps opened from an icon don't always get the terminal's PATH, so the usual install folders are checked too. */
function findTool(name: string): string | null {
    const ends = process.platform === 'win32' ? ['.exe', '.cmd'] : ['']
    const dirs = [...(process.env.PATH ?? process.env.Path ?? '').split(delimiter), ...EXTRA]
    if (name === 'codex' && process.platform === 'win32' && process.env.LOCALAPPDATA)
        dirs.push(join(process.env.LOCALAPPDATA, 'Programs', 'OpenAI', 'Codex', 'bin'))
    for (const dir of dirs)
        for (const end of ends) {
            const p = join(dir, name + end)
            if (dir && existsSync(p) && statSync(p).isFile()) return p
        }
    return null
}

/** Without API keys, so that the subscription is used and nothing is billed per call. */
function cleanEnv(): NodeJS.ProcessEnv {
    const keep = new Set(['CLAUDE_CONFIG_DIR', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_GIT_BASH_PATH', 'CODEX_HOME'])
    return Object.fromEntries(Object.entries(process.env).filter(([k]) => keep.has(k) || !/^(CLAUDE|ANTHROPIC|CODEX|OPENAI|ELECTRON_RUN)/i.test(k)))
}

function run(file: string, args: string[], input: string, cwd: string, timeout: number): Promise<{
    code: number | null;
    out: string;
    err: string
}> {
    return new Promise((resolve, reject) => {
        const p = spawn(file, args, {
            cwd,
            env: cleanEnv(),
            windowsHide: true,
            stdio: 'pipe',
        })
        let out = '', err = '', late = false
        const timer = setTimeout(() => { late = true; p.kill() }, timeout)
        p.stdout!.setEncoding('utf8').on('data', d => { out += d })
        p.stderr!.setEncoding('utf8').on('data', d => { err += d })
        p.stdin!.on('error', () => {}) // it closed early; the exit code says why
        p.on('error', e => { clearTimeout(timer); reject(e) })
        p.on('close', code => { clearTimeout(timer); if (late) reject(new ModelProblem('The AI took too long to answer.')); else resolve({
            code,
            out,
            err,
        }) })
        p.stdin!.end(input)
    })
}

const tempDir = () => mkdtempSync(join(tmpdir(), 'ush-finance-'))
const cleanup = (dir: string) => { try { rmSync(dir, {
    recursive: true,
    force: true,
}) } catch { /* Windows can hold it for a moment */ } }

// ---------- what is available ----------

export interface Found {
    id: Provider;
    ready: boolean;
    detail: string;
    plan?: string;
    /** Sizes already on this computer. Only set when a model can be downloaded here. */
    downloaded?: string[]
}

async function findClaude(): Promise<Found> {
    const file = findTool('claude')
    if (!file) return {
        id: 'claude',
        ready: false,
        detail: 'Not installed',
    }
    try {
        const s = JSON.parse((await run(file, ['auth', 'status'], '', homedir(), 20_000)).out)
        if (!s.loggedIn) return {
            id: 'claude',
            ready: false,
            detail: 'Installed, but not signed in',
        }
        if (s.authMethod !== 'claude.ai' && !/oauth/i.test(s.authMethod ?? '')) return {
            id: 'claude',
            ready: false,
            detail: 'Signed in with an API key, not a subscription',
        }
        return {
            id: 'claude',
            ready: true,
            detail: 'Signed in',
            plan: s.subscriptionType,
        }
    } catch { return {
        id: 'claude',
        ready: false,
        detail: 'Installed, but its sign-in could not be checked',
    } }
}

async function findCodex(): Promise<Found> {
    const file = findTool('codex')
    if (!file) return {
        id: 'codex',
        ready: false,
        detail: 'Not installed',
    }
    try {
        const r = await run(file, ['login', 'status'], '', homedir(), 20_000), text = r.out + r.err
        if (r.code !== 0) return {
            id: 'codex',
            ready: false,
            detail: 'Installed, but not signed in',
        }
        return /chatgpt/i.test(text) ? {
            id: 'codex',
            ready: true,
            detail: 'Signed in',
        } : {
            id: 'codex',
            ready: false,
            detail: 'Signed in with an API key, not a subscription',
        }
    } catch { return {
        id: 'codex',
        ready: false,
        detail: 'Installed, but its sign-in could not be checked',
    } }
}

async function ollama(path: string, body?: Row, timeout = 10_000): Promise<any> {
    let r: Response
    try {
        r = await fetch(OLLAMA + path, {
            ...(body ? {
                method: 'POST',
                body: JSON.stringify(body),
            } : {}),
            signal: AbortSignal.timeout(timeout),
        })
    } catch (e) {
        throw new ModelProblem((e as Error).name === 'TimeoutError' ? 'The local model took too long to answer.' : "Ollama isn't running on this computer.")
    }
    if (!r.ok) throw new ModelProblem(`Ollama answered ${r.status}.`)
    return r.json()
}
const ollamaModels = async (): Promise<string[]> => (await ollama('/api/tags')).models.map((m: Row) => m.name)
const fileOf = (m: Local) => join(place.models, m.file)
const usable = (model: Local, have: (m: Local) => boolean) => MODELS.slice(MODELS.indexOf(model)).filter(have) // the chosen one, then smaller ones
const sizes = (have: (m: Local) => boolean) => MODELS.filter(have).map(m => m.size)

async function findOllama(model: Local): Promise<Found> {
    try {
        const have = await ollamaModels(), has = (x: Local) => have.includes(x.ollama), m = usable(model, has)[0], downloaded = sizes(has)
        return m ? {
            id: 'ollama',
            ready: true,
            detail: `Running, with ${m.ollama}`,
            downloaded,
        } : {
            id: 'ollama',
            ready: false,
            detail: 'Running, but the model is not downloaded',
            downloaded,
        }
    } catch { return {
        id: 'ollama',
        ready: false,
        detail: findTool('ollama') ? 'Installed, but not running' : 'Not installed',
    } }
}

function findBuiltin(model: Local): Found {
    const has = (x: Local) => existsSync(fileOf(x)), m = usable(model, has)[0], downloaded = sizes(has)
    return m ? {
        id: 'builtin',
        ready: true,
        detail: `Downloaded (${m.size})`,
        downloaded,
    } : {
        id: 'builtin',
        ready: false,
        detail: 'Not downloaded yet',
        downloaded,
    }
}

// ---------- the graphics card ----------

const output = (file: string, args: string[]) => new Promise<string>(done => execFile(file, args, {
    timeout: 10_000,
    windowsHide: true,
}, (e, out) => done(e ? '' : out)))
let card: Promise<{
    name: string | null;
    memory_gb: number | null
}> | null = null
export function gpu() {
    return (card ??= (async () => {
        let found: [number, string][] = (await output('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits'])).split('\n').filter(l => l.includes(','))
            .map(l => [Number(l.slice(l.lastIndexOf(',') + 1)) / 1024, l.slice(0, l.lastIndexOf(',')).trim()])
        if (!found.length && process.platform === 'win32') {
            const text = await output('reg', ['query', 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}', '/s', '/v', 'HardwareInformation.qwMemorySize'])
            found = [...text.matchAll(/REG_QWORD\s+0x([0-9a-f]+)/gi)].map(m => [parseInt(m[1], 16) / 2 ** 30, 'Graphics card'])
        }
        if (!found.length && process.platform === 'darwin' && process.arch === 'arm64') found = [[(totalmem() / 2 ** 30) * 0.66, 'Apple graphics (shared memory)']] // macOS lets graphics use about two thirds
        const best = found.filter(([gb]) => gb > 0).sort((a, b) => b[0] - a[0])[0]
        return best ? {
            name: best[1],
            memory_gb: Math.round(best[0] * 10) / 10,
        } : {
            name: null,
            memory_gb: null,
        }
    })())
}
/** Cards report slightly under their label (an 8 GB card can say 7.9), hence the small allowance. */
export const bestFor = (gb: number | null): Local => MODELS.find(m => gb && gb >= m.needs - 0.3) ?? SMALLEST
const chosen = async (con: Con) => MODELS.find(m => m.size === db.settings(con).model || m.ollama === db.settings(con).model) ?? bestFor((await gpu()).memory_gb)

let seen: {
    at: number;
    key: string;
    list: Promise<Found[]>
} | null = null
/** Everything that could read prices, in the order it would be used. Remembered for a minute, because asking takes a second. */
async function detect(con: Con, fresh = false): Promise<Found[]> {
    const model = await chosen(con)
    if (fresh || !seen || seen.key !== model.size || Date.now() - seen.at > 60_000)
        seen = {
            at: Date.now(),
            key: model.size,
            list: Promise.all(ORDER.map(async id => find[id](model))),
        }
    return seen.list
}
export const forget = () => { seen = null }

export async function status(con: Con, fresh = false) {
    const list = await detect(con, fresh), want = db.settings(con).ai as string, model = await chosen(con)
    const active = want === 'auto' ? list.find(p => p.ready) : list.find(p => p.id === want && p.ready)
    return {
        providers: list,
        choice: want,
        active: active?.id ?? null,
        gpu: await gpu(),
        pull: { ...pull },
        fit: db.settings(con).model_fit,
        model: {
            size: model.size,
            download_gb: model.gb,
            ollama_gb: model.ollamaGb,
            recommended: bestFor((await gpu()).memory_gb).size,
        },
        models: MODELS.map(m => ({
            size: m.size,
            gb: m.gb,
            needs: m.needs,
        })),
    }
}

// ---------- readers ----------

const SEARCH_TIME = 360_000

function claudeHarness(): Harness {
    const file = findTool('claude'), dir = tempDir()
    if (!file) throw new ModelProblem("Claude Code isn't installed on this computer.")
    const answer = async (tools: string[], model: string, timeout: number, system: string, user: string, schema: Row): Promise<Row> => {
        const r = await run(file, ['-p', '--output-format', 'json', '--json-schema', JSON.stringify(schema), '--system-prompt', system, ...tools, '--strict-mcp-config',
            '--safe-mode', '--disable-slash-commands', '--no-session-persistence', '--model', model,], user, dir, timeout)
        let d: Row
        try { d = JSON.parse(r.out) } catch { throw new ModelProblem('Claude Code gave an answer that could not be read.') }
        if (d.is_error || !d.structured_output) throw new ModelProblem(`Claude Code: ${String(d.result || 'no answer').slice(0, 160)}`)
        return d.structured_output
    }
    return {
        id: 'claude',
        label: 'Claude Code',
        batch: 40,
        parallel: 3,
        shaky: false,
        ask: (...q) => answer(['--tools', ''], 'haiku', 180_000, ...q),
        search: (...q) => answer(['--tools', 'WebSearch,WebFetch', '--allowedTools', 'WebSearch,WebFetch'], 'sonnet', SEARCH_TIME, ...q),
        async close() { cleanup(dir) },
    }
}

function codexHarness(): Harness {
    const file = findTool('codex'), dir = tempDir()
    if (!file) throw new ModelProblem("Codex isn't installed on this computer.")
    let n = 0
    const answer = async (web: 'disabled' | 'live', effort: string, timeout: number, system: string, user: string, schema: Row): Promise<Row> => {
        const id = ++n, shape = join(dir, `schema-${id}.json`), out = join(dir, `answer-${id}.json`)
        writeFileSync(shape, JSON.stringify(schema))
        const r = await run(file, ['exec', '--ephemeral', '--skip-git-repo-check', '--ignore-user-config', '--ignore-rules', '--sandbox', 'read-only', '--disable', 'shell_tool', '--disable', 'unified_exec', '--web-search', web,
            '--no-subagents', '--no-read-memories', '--effort', effort, '--color', 'never', '--output-schema', shape, '-o', out, '-',], `${system}\n\n${user}`, dir, timeout)
        try { return JSON.parse(readFileSync(out, 'utf8')) } catch { throw new ModelProblem(`Codex: ${r.err.trim().split('\n').at(-1)?.slice(0, 160) || 'no answer'}`) }
    }
    return {
        id: 'codex',
        label: 'Codex',
        batch: 40,
        parallel: 3,
        shaky: false,
        ask: (...q) => answer('disabled', 'low', 240_000, ...q),
        search: (...q) => answer('live', 'medium', SEARCH_TIME, ...q),
        async close() { cleanup(dir) },
    }
}

/** Load the model and measure how it runs. If it spills off the card and is slow, step down to a smaller one already here. */
async function ollamaReader(con: Con): Promise<Reader> {
    const have = await ollamaModels(), options = usable(await chosen(con), m => have.includes(m.ollama))
    if (!options.length) throw new ModelProblem("The local model isn't downloaded yet.")
    const unload = async (m: string) => { try { await ollama('/api/chat', {
        model: m,
        messages: [],
        stream: false,
        keep_alive: 0,
    }, 30_000) } catch { /* it closed by itself */ } }
    let pick = options.at(-1)!
    for (const m of options) {
        const d = await ollama('/api/chat', {
            model: m.ollama,
            messages: [{
                role: 'user',
                content: 'Count from 1 to 40.',
            },],
            stream: false,
            think: false,
            keep_alive: '2m',
            options: {
                num_ctx: CONTEXT,
                num_predict: 40,
            },
        }, 300_000)
        const speed = (d.eval_count ?? 0) / Math.max((d.eval_duration ?? 0) / 1e9, 0.001)
        const now = ((await ollama('/api/ps')).models as Row[]).find(x => x.name === m.ollama), share = now?.size ? (100 * now.size_vram) / now.size : 0
        db.setSetting(con, 'model_fit', {
            model: m.ollama,
            percent_on_gpu: Math.round(share),
            speed: Math.round(speed),
            size_gb: now ? Math.round((now.size / 2 ** 30) * 10) / 10 : null,
        })
        // Ollama keeps a small part in normal memory even when a model fits, so the speed has a say too.
        if (share >= 85 || speed >= 20) { pick = m; break }
        if (m !== options.at(-1)) await unload(m.ollama)
    }
    return {
        id: 'ollama',
        label: `Ollama, ${pick.ollama}`,
        batch: 8,
        parallel: 1,
        shaky: pick === SMALLEST,
        async ask(system, user, schema) {
            const d = await ollama('/api/chat', {
                model: pick.ollama,
                stream: false,
                think: false,
                format: schema,
                keep_alive: '2m',
                options: {
                    temperature: 0,
                    num_ctx: CONTEXT,
                    num_predict: 1500,
                },
                messages: [{
                    role: 'system',
                    content: system,
                }, {
                    role: 'user',
                    content: user,
                },],
            }, 300_000)
            try { return JSON.parse(d.message.content) } catch { throw new ModelProblem('The local model gave an answer that could not be read.') }
        },
        close: () => unload(pick.ollama),
    }
}

async function builtinReader(con: Con): Promise<Reader> {
    const pick = usable(await chosen(con), m => existsSync(fileOf(m)))[0]
    if (!pick) throw new ModelProblem("The app's own model isn't downloaded yet.")
    const { getLlama, LlamaChatSession, QwenChatWrapper } = await import('node-llama-cpp')
    let llama
    try { llama = await getLlama({
        build: 'never',
        logLevel: 'error' as any,
    }) } catch { throw new ModelProblem("This computer can't run the app's own model.") }
    try {
        const model = await llama.loadModel({ modelPath: fileOf(pick) }), context = await model.createContext({ contextSize: CONTEXT }), sequence = context.getSequence()
        return {
            id: 'builtin',
            label: `Built-in model, ${pick.size}`,
            batch: 8,
            parallel: 1,
            shaky: pick === SMALLEST,
            async ask(system, user, schema) {
                await sequence.clearHistory()
                const session = new LlamaChatSession({
                    contextSequence: sequence,
                    systemPrompt: system,
                    chatWrapper: new QwenChatWrapper({
                        variation: '3.5',
                        thoughts: 'discourage',
                    }),
                    autoDisposeSequence: false,
                })
                const grammar = await llama.createGrammarForJsonSchema(schema as any)
                try { return JSON.parse(await session.prompt(user, {
                    grammar,
                    temperature: 0,
                    maxTokens: 1500,
                })) } catch { throw new ModelProblem('The built-in model gave an answer that could not be read.') } finally { session.dispose() }
            },
            async close() { await llama.dispose() }, // gives the graphics memory back
        }
    } catch (e) {
        await llama.dispose()
        throw e instanceof ModelProblem ? e : new ModelProblem('The built-in model could not be loaded. It may need more memory than is free.')
    }
}

type Maybe<T> = T | Promise<T>
const HARNESSES: Record<HarnessId, {
    find(): Maybe<Found>;
    open(): Maybe<Harness>
}> = {
    claude: {
        find: findClaude,
        open: claudeHarness,
    },
    codex: {
        find: findCodex,
        open: codexHarness,
    },
}
const HARNESS_ORDER = Object.keys(HARNESSES) as HarnessId[]
export const isHarness = (id: Provider): id is HarnessId => id in HARNESSES
export const ORDER: Provider[] = [...HARNESS_ORDER, 'ollama', 'builtin']

const each = <T>(pick: (id: HarnessId) => T) => Object.fromEntries(HARNESS_ORDER.map(id => [id, pick(id)])) as Record<HarnessId, T>
// Tests replace these.
export const find: Record<Provider, (model: Local) => Maybe<Found>> = {
    ...each(id => HARNESSES[id].find),
    ollama: findOllama,
    builtin: findBuiltin,
}
export const open: Record<HarnessId, (con: Con) => Maybe<Harness>> & Record<'ollama' | 'builtin', (con: Con) => Maybe<Reader>> = {
    ...each(id => HARNESSES[id].open),
    ollama: ollamaReader,
    builtin: builtinReader,
}

/** The first reader that works. `skip` holds ones that already failed in this round. */
export async function prepare(con: Con, skip = new Set<Provider>()): Promise<Reader> {
    const want = db.settings(con).ai as 'auto' | Provider, list = await detect(con)
    let last: ModelProblem | null = null
    for (const p of list) {
        if (!p.ready || skip.has(p.id) || (want !== 'auto' && want !== p.id)) continue
        try { return await open[p.id](con) } catch (e) {
            last = e instanceof ModelProblem ? e : new ModelProblem(`${p.id} could not start.`)
            skip.add(p.id)
        }
    }
    throw last ?? new ModelProblem(want === 'auto' ? 'No AI is ready to read prices. Choose one on the Connections page.' : `The AI you chose isn't ready: ${list.find(p => p.id === want)?.detail.toLowerCase()}.`)
}

/**
 * The first harness that can search the web, or null when there is none. One the user picked is the only one used.
 * A local model picked for reading can't search, so then any harness will do.
 */
export async function prepareSearch(con: Con, skip: Set<HarnessId>): Promise<Harness | null> {
    const want = db.settings(con).ai as 'auto' | Provider, only = want !== 'auto' && isHarness(want) ? want : null
    for (const { id, ready } of await detect(con)) {
        if (!isHarness(id) || !ready || skip.has(id) || (only && only !== id)) continue
        try { return await open[id](con) } catch { skip.add(id) }
    }
    return null
}

// ---------- downloads ----------

/** Runs in the background; the page reads `pull` for progress. */
export async function download(con: Con, into: 'ollama' | 'builtin') {
    if (pull.running) return
    Object.assign(pull, {
        running: true,
        percent: 0,
        error: null,
        into,
    })
    try {
        const m = await chosen(con)
        if (into === 'builtin') {
            mkdirSync(place.models, { recursive: true })
            const { createModelDownloader } = await import('node-llama-cpp')
            const d = await createModelDownloader({
                modelUri: `https://huggingface.co/unsloth/Qwen3.5-${m.size.toUpperCase()}-GGUF/resolve/main/${m.file}`,
                dirPath: place.models,
                fileName: m.file,
                onProgress: p => { pull.percent = Math.round((100 * p.downloadedSize) / p.totalSize) },
            })
            await d.download()
        } else {
            const r = await fetch(OLLAMA + '/api/pull', {
                method: 'POST',
                body: JSON.stringify({ model: m.ollama }),
            })
            let rest = ''
            for await (const chunk of r.body!.pipeThrough(new TextDecoderStream())) {
                const lines = (rest + chunk).split('\n')
                rest = lines.pop()!
                for (const line of lines.filter(Boolean)) {
                    const d = JSON.parse(line)
                    if (d.error) throw new Error(d.error)
                    if (d.total) pull.percent = Math.round((100 * (d.completed ?? 0)) / d.total)
                }
            }
        }
    } catch (e) { pull.error = `The download stopped: ${(e as Error).message.slice(0, 160)}` } finally { pull.running = false; forget() }
}
