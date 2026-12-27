import './themes/default.css'
import appIcon from '../../build/icon.svg'
import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip'
import {
    type Icon,
    IconArrowsExchange as ArrowLeftRight,
    IconArrowRight as ArrowRight,
    IconChartHistogram as ChartNoAxesCombined,
    IconEye as Eye,
    IconEyeOff as EyeOff,
    IconBuildingBank as Landmark,
    IconLayoutDashboard as LayoutDashboard,
    IconLink as Link2,
    IconPackage as Package,
    IconRefresh as RefreshCw,
    IconSettings as Cog,
    IconTarget as Target,
} from '@tabler/icons-react'
import { twMerge } from 'tailwind-merge'
import { plural, since } from './format'
import { AsyncButton, Button, Badge, Tooltip, Toasts, say, toasts } from './ui'
import { go, reload, useApp, type Page } from './store'
import { call } from './ipc'
import { attempt } from './attempt'
import { Overview } from './overview/Overview'
import { Accounts } from './accounts/Accounts'
import { Investments } from './investments/Investments'
import { Activity } from './activity/Activity'
import { Goals } from './goals/Goals'
import { Things } from './things/Things'
import { Connections } from './connections/Connections'
import { Settings } from './settings/Settings'

const PAGES: Record<Page, [string, Icon, () => React.ReactNode]> = {
    overview: ['Overview', LayoutDashboard, Overview],
    accounts: ['Accounts', Landmark, Accounts],
    investments: ['Investments', ChartNoAxesCombined, Investments],
    activity: ['Activity', ArrowLeftRight, Activity],
    goals: ['Goals', Target, Goals],
    things: ['Things', Package, Things],
    connections: ['Connections', Link2, Connections],
    settings: ['Settings', Cog, Settings],
}
const mac = window['ush-finance'].platform === 'darwin'

const initial = location.hash.slice(1)
if (Object.hasOwn(PAGES, initial)) useApp.setState({ page: initial as Page })

function App() {
    const { s, page, now } = useApp()
    useEffect(() => {
        document.title = page === 'overview' ? 'Ush Finance' : `Ush Finance - ${PAGES[page][0]}`
    }, [page])
    useEffect(() => {
        const t = setInterval(() => useApp.setState({ now: Date.now() }), 60_000)
        return () => clearInterval(t)
    }, []) // keeps "5 min ago" true
    useEffect(() => {
        void attempt(reload)
        return window['ush-finance'].onChanged((message) => {
            if (typeof message === 'string') say(message)
            else if (message) {
                const { saved = 0, waiting = 0, failed = 0 } = message.prices ?? {}
                const title = !message.prices
                    ? 'Price check stopped'
                    : waiting
                      ? plural(waiting, 'price needs review', 'prices need review')
                      : saved
                        ? plural(saved, 'price updated', 'prices updated')
                        : failed
                          ? `${plural(failed, 'price')} unavailable`
                          : 'No prices to check'
                const description = [
                    waiting && saved && `${saved} updated`,
                    failed && (waiting || saved) && `${plural(failed, 'price')} unavailable`,
                ]
                    .filter(Boolean)
                    .join(' · ')
                toasts.add({
                    title,
                    description: description || undefined,
                    timeout: 12000,
                    type: waiting ? 'review' : failed || !message.prices ? 'warning' : 'success',
                    actionProps: {
                        children: (
                            <>
                                {waiting ? 'Review in Things' : 'View Things'}
                                <ArrowRight size={15} />
                            </>
                        ),
                        onClick: () => go('things'),
                    },
                })
            }
            void attempt(reload)
        })
    }, [])
    if (!s) return <div className="drag h-full" />
    const [title, , Body] = PAGES[page],
        old = s.settings.last_sync && now - Date.parse(s.settings.last_sync) > 864e5,
        hidden = s.settings.hide_amounts
    const refresh = () =>
        call('sync').map((data) => {
            const bad = Object.entries(data).filter(([, v]) => v !== 'ok')
            say(bad.length ? bad.map(([k, v]) => `${k}: ${v}`).join(' ') : 'Everything is up to date.')
        })
    const link = (p: Page) => {
        const [name, I] = PAGES[p]
        // The wide menu already shows the name.
        return (
            <Tooltip
                key={p}
                text={name}
                side="right"
                className="lg:hidden"
                trigger={
                    <button
                        type="button"
                        onClick={() => go(p)}
                        aria-current={page === p ? 'page' : undefined}
                        className={twMerge(
                            'no-drag flex h-9 w-full items-center gap-3 rounded-xl px-3 text-[13px] font-medium transition-colors max-lg:justify-center max-lg:px-0',
                            page === p ? 'bg-raised text-ink shadow-sm' : 'text-soft hover:bg-fill hover:text-ink',
                        )}
                    >
                        <I
                            size={17}
                            strokeWidth={1.9}
                            className={page === p ? 'text-accent' : ''}
                        />
                        <span className="max-lg:sr-only">{name}</span>
                        {p === 'connections' && s.connections.some((c) => c.status !== 'ok') && (
                            <span className="ml-auto size-2 rounded-full bg-warn max-lg:hidden" />
                        )}
                    </button>
                }
            />
        )
    }
    return (
        <BaseTooltip.Provider delay={400}>
            <div className="flex h-full">
                <aside className="drag flex w-56 shrink-0 flex-col p-3 pr-0 max-lg:w-[4.75rem]">
                    <div className={twMerge('glass flex flex-1 flex-col rounded-2xl p-2.5', mac && 'pt-10')}>
                        <div className="flex h-11 items-center gap-2.5 px-2.5 max-lg:justify-center max-lg:px-0">
                            <img
                                src={appIcon}
                                alt=""
                                width={30}
                                height={30}
                                draggable={false}
                            />
                            <span className="font-semibold tracking-[-0.01em] max-lg:hidden">Ush Finance</span>
                            {s.demo && (
                                <span className="max-lg:hidden">
                                    <Badge color="warn">Demo</Badge>
                                </span>
                            )}
                        </div>
                        <nav
                            aria-label="Pages"
                            className="mt-3 flex flex-1 flex-col gap-0.5"
                        >
                            {(['overview', 'accounts', 'investments', 'activity', 'goals', 'things'] as Page[]).map(link)}
                            <span className="flex-1" />
                            {(['connections', 'settings'] as Page[]).map(link)}
                        </nav>
                    </div>
                </aside>
                <div className="flex min-w-0 flex-1 flex-col [--bar-height:4.25rem]">
                    <header className={twMerge(
                            'top-bar drag relative z-10 flex h-(--bar-height) shrink-0 items-center gap-2 pt-3 pl-6',
                            mac ? 'pr-6' : 'pr-40',
                        )}>
                        <h1 className="flex-1 truncate text-xl font-semibold tracking-[-0.02em]">{title}</h1>
                        <span className={twMerge('text-xs max-md:hidden', old ? 'text-warn' : 'text-soft')}>
                            {s.syncing ? 'Refreshing…' : s.settings.last_sync ? `Updated ${since(s.settings.last_sync)}` : ''}
                        </span>
                        <Tooltip
                            text={hidden ? 'Show amounts' : 'Hide amounts'}
                            trigger={
                                <Button
                                    variant="plain"
                                    icon={hidden ? <EyeOff /> : <Eye />}
                                    aria-label={hidden ? 'Show amounts' : 'Hide amounts'}
                                    onClick={() => void attempt(() => call('saveSettings', { hide_amounts: !hidden }))}
                                />
                            }
                        />
                        {(s.connections.length > 0 || s.demo) && (
                            <AsyncButton
                                icon={<RefreshCw />}
                                busy={s.syncing}
                                disabled={s.demo}
                                job={refresh}
                            >
                                Refresh
                            </AsyncButton>
                        )}
                    </header>
                    <main className="min-h-0 flex-1 -mt-(--bar-height) scroll-pt-(--bar-height) overflow-y-auto pr-3.5 pl-6 pt-[calc(var(--bar-height)+0.5rem)] pb-8 [scrollbar-gutter:stable]">
                        <div className="mx-auto max-w-[1240px]">
                            <Body key={page} />
                        </div>
                    </main>
                </div>
            </div>
            <Toasts />
        </BaseTooltip.Provider>
    )
}

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <App />
    </StrictMode>,
)
