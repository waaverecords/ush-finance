import { useCallback, useEffect, useRef, useState } from 'react'
import {
    type Icon,
    IconRobot as Bot,
    IconCheck as Check,
    IconCircleDashed as CircleDashed,
    IconCopy as Copy,
    IconDownload as Download,
    IconFileUpload as FileUp,
    IconLink as Link2,
    IconPlus as Plus,
    IconRefresh as RefreshCw,
    IconTrash as Trash2,
} from '@tabler/icons-react'
import { twMerge } from 'tailwind-merge'
import { ClaudeCodeLogo, CodexLogo, OllamaLogo, PlaceMark } from './logos'
import type { AiStatus } from '../../main/api'
import { cap, cents, plural, since } from '../format'
import { AsyncButton, ProgressBar, Button, Card, ConfirmDialog, EmptyState, CardHeader, Modal, Select, Badge, say } from '../ui'
import { useStateData } from '../store'
import { call } from '../ipc'
import { attempt } from '../attempt'
import { KeyForm } from './KeyForm'
import { ResultAsync } from 'neverthrow'

const Ext = ({ to, children }: {
    to: string;
    children: string
}) => (
    <a
        href={to}
        target="_blank"
        rel="noreferrer"
        className="text-accent hover:underline"
    >
        {children}
    </a>
)
type Connection = {
    id: string
    kind: string
    name: string | null
    status: string
    message: string | null
    last_ok: string | null
}
function ConnectionRow({ c }: { c: Connection }) {
    const ok = c.status === 'ok'
    return (
        <div className="flex items-center gap-3.5 border-t border-line py-3 first:border-0">
            <PlaceMark name={c.name}>{(c.name ?? '?').slice(0, 2).toUpperCase()}</PlaceMark>
            <div className="min-w-0 flex-1">
                <div className="text-[13px] font-medium">{c.name}</div>
                <div className={twMerge('truncate text-xs', ok ? 'text-soft' : 'text-bad')}>
                    {ok ? `Updated ${since(c.last_ok)}` : c.message}
                </div>
            </div>
            {ok && <Badge color="good">Connected</Badge>}
            {c.status === 'needs_login' && c.kind === 'plaid' && (
                <AsyncButton
                    variant="main"
                    job={() =>
                        call('connect', {
                            kind: 'plaid',
                            item: c.id,
                        }).map(() =>
                            say("Finish signing in on Plaid's page. This updates when you're done."),
                        )
                    }
                >
                    Sign in again
                </AsyncButton>
            )}
            <ConfirmDialog
                title={`Disconnect ${c.name}?`}
                text="Its accounts leave the app. Your net worth history stays."
                action="Disconnect"
                job={() => call('disconnect', { id: c.id })}
                trigger={
                    <Button
                        variant="plain"
                        icon={<Trash2 />}
                    >
                        Disconnect
                    </Button>
                }
            />
        </div>
    )
}

const copy = (kind: 'json' | 'terminal') => () => call('copySetup', kind).map(() => say('Copied.'))

export function Connections() {
    const s = useStateData(),
        [key, setKey] = useState<string | null>(null),
        [config, setConfig] = useState<{
            json: string;
            terminal: string
        } | null>(null),
        k = s.has_keys as Record<string, boolean>,
        off = s.demo,
        file = useRef<HTMLInputElement>(null)
    const list = s.connections as Connection[],
        main = list.filter((c) => c.kind === 'plaid'),
        other = list.filter((c) => c.kind !== 'plaid')
    const load = (files: FileList) =>
        ResultAsync.fromPromise(
            Promise.all([...files].map(async (f) => ({
                name: f.name,
                data: new Uint8Array(await f.arrayBuffer()),
            }))),
            () => 'The file could not be read.',
        )
            .andThen((data) => call('importFiles', data))
            .map((r) =>
                say(
                    r
                        .flatMap((x) => x.accounts)
                        .map((a) => `${a.account}: ${cents(a.balance)}, ${plural(a.new_transactions, 'new transaction')}`)
                        .join('. ') + (r.some((x) => x.skipped_rows) ? '. Some lines could not be read.' : ''),
                ),
            )
    return (
        <div className="space-y-4">
            <Card>
                <CardHeader
                    title="Banks, investments and crypto"
                    note={`Connected through Plaid, read-only. Your numbers are saved on this computer. Plaid is contacted ${s.settings.auto_refresh ? 'once a day, or' : 'only'} when you press Refresh.`}
                    trailing={
                        k.plaid && (
                            <AsyncButton
                                variant="main"
                                icon={<Plus />}
                                disabled={off}
                                job={() =>
                                    call('connect', { kind: 'plaid' }).map(() =>
                                        say("Finish signing in on Plaid's page. This updates when you're done."),
                                    )
                                }
                            >
                                Connect an account
                            </AsyncButton>
                        )
                    }
                />
                {main.map((c) => (
                    <ConnectionRow
                        key={c.id}
                        c={c}
                    />
                ))}
                {!main.length && (
                    <EmptyState
                        icon={<Link2 />}
                        title={k.plaid ? 'Nothing connected yet' : 'Add your Plaid keys first'}
                        action={
                            !k.plaid && (
                                <Button
                                    variant="main"
                                    disabled={off}
                                    onClick={() => setKey('plaid')}
                                >
                                    Enter Plaid keys
                                </Button>
                            )
                        }
                    >
                        {off
                            ? 'Connections are off in the demo.'
                            : k.plaid
                              ? 'Connect each place once, such as Desjardins or Wealthsimple.'
                              : 'They are free. Sign up at dashboard.plaid.com and choose the Trial plan.'}
                    </EmptyState>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-3 text-xs text-soft">
                    <span className="min-w-60 flex-1">
                        The Trial plan allows 10 connections in total, and disconnecting one doesn't give it back. Desjardins
                        tells members never to share their password, and it could refuse to refund a fraud if you did.
                    </span>
                    {k.plaid && (
                        <Button
                            variant="plain"
                            onClick={() => setKey('plaid')}
                        >
                            Change keys
                        </Button>
                    )}
                </div>
            </Card>
            <Card>
                <CardHeader
                    title="Other ways to connect"
                    note="For what Plaid can't reach. Use one way per place, or it counts twice."
                />
                {other.map((c) => (
                    <ConnectionRow
                        key={c.id}
                        c={c}
                    />
                ))}
                <div className="grid gap-3 md:grid-cols-3">
                    <div className="flex flex-col rounded-xl bg-fill p-4">
                        <h3 className="text-[13px] font-semibold">Desjardins file</h3>
                        <p className="mt-1 mb-4 flex-1 text-xs text-soft">
                            In AccèsD, open Search transactions, download up to three months as OFX, then load it here. No
                            password shared.
                        </p>
                        <input
                            ref={file}
                            type="file"
                            hidden
                            multiple
                            accept=".csv,.ofx,.qfx"
                            onChange={async (e) => {
                                if (e.target.files?.length) await attempt(() => load(e.target.files!))
                                e.target.value = ''
                            }}
                        />
                        <Button
                            icon={<FileUp />}
                            onClick={() => file.current?.click()}
                        >
                            Load a file
                        </Button>
                    </div>
                    <div className="flex flex-col rounded-xl bg-fill p-4">
                        <h3 className="text-[13px] font-semibold">Wealthsimple, SnapTrade</h3>
                        <p className="mt-1 mb-4 flex-1 text-xs text-soft">
                            Read access only. Free keys at <Ext to="https://snaptrade.com/personal">snaptrade.com</Ext>.
                        </p>
                        <div className="flex gap-2">
                            <Button
                                disabled={off}
                                className="flex-1"
                                onClick={() => setKey('snaptrade')}
                            >
                                {k.snaptrade ? 'Change keys' : 'Enter keys'}
                            </Button>
                            {k.snaptrade && (
                                <AsyncButton
                                    variant="main"
                                    job={() =>
                                        call('connect', { kind: 'snaptrade' }).map(() =>
                                            say("When you're done on that page, press Refresh."),
                                        )
                                    }
                                >
                                    Connect
                                </AsyncButton>
                            )}
                        </div>
                    </div>
                    <div className="flex flex-col rounded-xl bg-fill p-4">
                        <h3 className="text-[13px] font-semibold">Coinbase key</h3>
                        <p className="mt-1 mb-4 flex-1 text-xs text-soft">
                            Create one at <Ext to="https://portal.cdp.coinbase.com">portal.cdp.coinbase.com</Ext> with View only
                            using Ed25519 (recommended) or ECDSA.
                        </p>
                        <Button
                            disabled={off}
                            onClick={() => setKey('coinbase')}
                        >
                            {k.coinbase ? 'Change key' : 'Enter key'}
                        </Button>
                    </div>
                </div>
            </Card>
            <AiCard />
            <Card>
                <CardHeader
                    title="Price sources"
                    note="They see the name and details of an item, never your balances. Pokémon cards need no key."
                />
                {(
                    [
                        [
                            'tavily',
                            'Web search, Tavily',
                            'https://app.tavily.com',
                            'Finds used prices for most physical assets. When it finds too little, Claude Code or Codex searches instead, if you have one.',
                        ],
                        [
                            'marketcheck',
                            'Cars, MarketCheck',
                            'https://developers.marketcheck.com',
                            'Dealer listings in Canada and the US.',
                        ],
                    ] as const
                ).map(([id, name, url, what]) => (
                    <div
                        key={id}
                        className="flex items-center gap-4 border-t border-line py-3"
                    >
                        <div className="flex-1">
                            <div className="text-[13px] font-medium">{name}</div>
                            <div className="text-xs text-soft">
                                {what} Free key at <Ext to={url}>{new URL(url).hostname}</Ext>.
                            </div>
                        </div>
                        {k[id] && <Badge color="good">Key saved</Badge>}
                        <Button
                            disabled={off}
                            onClick={() => setKey(id)}
                        >
                            {k[id] ? 'Change' : 'Add key'}
                        </Button>
                    </div>
                ))}
            </Card>
            <Card>
                <CardHeader
                    title="Ask Claude about your money"
                    note="An MCP server that lets the Claude desktop app or Claude Code query everything here and run projections. What it reads is sent to Claude to answer you. It never sees your keys and can't move money."
                    trailing={
                        <AsyncButton
                            icon={<Bot />}
                            job={() => call('claudeConfig').map(setConfig)}
                        >
                            Show the setup
                        </AsyncButton>
                    }
                />
            </Card>
            <KeyForm
                kind={key}
                close={() => setKey(null)}
            />
            <Modal
                open={!!config}
                close={() => setConfig(null)}
                title="Connect Claude"
            >
                <h3 className="mb-1 text-[13px] font-semibold">Claude desktop app</h3>
                <ol className="mb-4 list-decimal space-y-1 pl-5 text-[13px]">
                    <li>In the Claude desktop app, open Settings, Developer, Edit Config.</li>
                    <li>Paste this in. If the file already has "mcpServers", add only the "ush-finance" part inside it.</li>
                    <li>Quit Claude fully and open it again.</li>
                </ol>
                <pre className="mb-4 overflow-x-auto rounded-xl bg-fill p-4 text-xs select-text">{config?.json}</pre>
                <AsyncButton
                    variant="main"
                    icon={<Copy />}
                    job={copy('json')}
                >
                    Copy
                </AsyncButton>
                <h3 className="mt-6 mb-1 text-[13px] font-semibold">Claude Code</h3>
                <p className="mb-3 text-[13px] text-soft">Run this once in a terminal.</p>
                <pre className="mb-4 overflow-x-auto rounded-xl bg-fill p-4 text-xs select-text">{config?.terminal}</pre>
                <AsyncButton
                    icon={<Copy />}
                    job={copy('terminal')}
                >
                    Copy
                </AsyncButton>
            </Modal>
        </div>
    )
}

const AI: Record<AiStatus['providers'][number]['id'], {
    name: string;
    icon: Icon;
    logo?: string;
    note: string
}> = {
    claude: {
        name: 'Claude Code',
        icon: ClaudeCodeLogo,
        logo: 'bg-fill',
        note: 'Uses your subscription, and can search the web. Web pages about the item go to Anthropic.',
    },
    codex: {
        name: 'Codex',
        icon: CodexLogo,
        logo: 'bg-white',
        note: 'Uses your subscription, and can search the web. Web pages about the item go to OpenAI.',
    },
    ollama: {
        name: 'Ollama',
        icon: OllamaLogo,
        logo: 'bg-white text-black',
        note: 'Runs on this computer.',
    },
    builtin: {
        name: 'Built into this app',
        icon: Download,
        note: 'Runs on this computer, with nothing else to install.',
    },
}
function sizeLabel({ gpu, model }: AiStatus, { size, needs }: AiStatus['models'][number]) {
    if (size === model.recommended) return `${size} (recommended)`
    return gpu.memory_gb && gpu.memory_gb < needs - 0.3 ? `${size} (needs ${needs} GB)` : size
}
function AiCard() {
    const s = useStateData(),
        [m, setM] = useState<AiStatus | null>(null),
        look = useCallback((fresh = false) => call('aiStatus', { fresh }).map(setM), [setM])
    useEffect(() => {
        void attempt(look)
    }, [look, s])
    useEffect(() => {
        if (!m?.pull.running) return
        const t = setTimeout(() => void attempt(look), 1500)
        return () => clearTimeout(t)
    }, [m, look])
    const pick = (ai: string) => attempt(() => call('saveSettings', { ai }).andThen(() => look()))
    // The recommended size is saved as no choice, so it still follows the graphics card.
    const pickSize = (size: string) => void attempt(() => call('saveSettings', { model: size === m?.model.recommended ? '' : size }).andThen(() => look()))
    return (
        <Card>
            <CardHeader
                title="AI that reads prices"
                note="Only used to look up what your physical assets sell for. Your accounts work without it."
                trailing={
                    <AsyncButton
                        variant="plain"
                        icon={<RefreshCw />}
                        aria-label="Look again"
                        job={() => look(true)}
                    />
                }
            />
            {m ? (
                <>
                    {m.providers.map((p) => {
                        const a = AI[p.id],
                            on = m.active === p.id,
                            loading = m.pull.running && m.pull.into === p.id,
                            canDownload = !!p.downloaded && !p.downloaded.includes(m.model.size)
                        return (
                            <div
                                key={p.id}
                                className="flex flex-wrap items-center gap-3.5 border-t border-line py-3"
                            >
                                <span className={twMerge(
                                        'grid size-9 shrink-0 place-items-center rounded-xl',
                                        a.logo ?? (on ? 'bg-button text-white' : 'bg-fill text-soft'),
                                    )}>
                                    <a.icon
                                        size={a.logo ? 26 : 17}
                                        strokeWidth={1.8}
                                    />
                                </span>
                                <div className="min-w-40 flex-1">
                                    <div className="flex items-center gap-2 text-[13px] font-medium">
                                        {a.name}
                                        {p.plan && <Badge>{cap(p.plan)} plan</Badge>}
                                    </div>
                                    <div className="text-xs text-soft">
                                        {p.detail}. {(p.ready || p.id === 'builtin' || p.id === 'ollama') && a.note}
                                    </div>
                                    {p.downloaded && (
                                        <div className="text-xs text-soft">
                                            {m.gpu.memory_gb
                                                ? `${m.model.recommended} suits your ${m.gpu.name}, ${m.gpu.memory_gb} GB.`
                                                : `Your graphics card couldn't be read, so the smallest is recommended.`}
                                        </div>
                                    )}
                                    {loading && (
                                        <div className="mt-2 max-w-72">
                                            <ProgressBar
                                                part={m.pull.percent / 100}
                                                color="accent"
                                            />
                                        </div>
                                    )}
                                </div>
                                <div className="ml-auto flex shrink-0 items-center gap-3.5">
                                    {p.downloaded && (
                                        <Select
                                            aria-label={`Model size for ${a.name}`}
                                            className="w-44"
                                            disabled={m.pull.running}
                                            value={m.model.size}
                                            onValueChange={pickSize}
                                            options={m.models.map((x) => [x.size, sizeLabel(m, x)])}
                                        />
                                    )}
                                    {loading ? (
                                        <span className="num text-xs text-soft">{m.pull.percent}%</span>
                                    ) : canDownload && (
                                        <AsyncButton
                                            icon={<Download />}
                                            disabled={s.demo || m.pull.running}
                                            job={() => call('aiDownload', { into: p.id }).andThen(() => look())}
                                        >
                                            Download {p.id === 'ollama' ? m.model.ollama_gb : m.model.download_gb} GB
                                        </AsyncButton>
                                    )}
                                    {on ? (
                                        <Badge color="good">
                                            <Check
                                                size={12}
                                                className="mr-1"
                                            />
                                            In use
                                        </Badge>
                                    ) : p.ready ? (
                                        <Badge>Ready</Badge>
                                    ) : !p.downloaded && (
                                        <CircleDashed
                                            size={16}
                                            className="text-soft"
                                        />
                                    )}
                                </div>
                            </div>
                        )
                    })}
                    {m.pull.error && <p className="mt-2 text-[13px] text-bad">{m.pull.error}</p>}
                    <div className="flex flex-wrap items-center gap-3.5 border-t border-line pt-4">
                        <div className="min-w-52 flex-1">
                            <div className="text-[13px] font-medium">Which one to use</div>
                            <div className="text-xs text-soft">Automatic takes the first one in this list that's ready.</div>
                        </div>
                        <Select
                            aria-label="Which AI to use"
                            className="w-60"
                            value={m.choice}
                            onValueChange={pick}
                            options={[
                                ['auto', 'Automatic (recommended)'],
                                ...m.providers.map((p) => [p.id, AI[p.id].name] as [string, string]),
                            ]}
                        />
                    </div>
                </>
            ) : (
                <p className="border-t border-line pt-3 text-[13px] text-soft">Looking for what's installed…</p>
            )}
        </Card>
    )
}

/** Categories with their own values. Anything left empty follows the default. */
