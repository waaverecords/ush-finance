import { useMemo, useState } from 'react'
import {
    IconArrowDownRight as ArrowDownRight,
    IconArrowUpRight as ArrowUpRight,
    IconChartHistogram as ChartNoAxesCombined,
    IconBuildingBank as Landmark,
    IconTarget as Target,
    IconAlertTriangle as TriangleAlert,
} from '@tabler/icons-react'
import { twMerge } from 'tailwind-merge'
import { Mix, TrendChart } from './charts'
import { day, GROUP, GROUPS, money, percent, signed } from '../format'
import { ProgressBar, Button, Card, ColorDot, EmptyState, CardHeader, SegmentedControl, Metric } from '../ui'
import { go, useApp, useStateData } from '../store'
import { AccountForm } from '../accounts/AccountForm'
import { useTransactions, TransactionRow } from '../activity/transactions'

type Range = '1M' | '3M' | '6M' | '1Y' | 'All'
const DAYS: Record<Range, number> = {
    '1M': 31,
    '3M': 92,
    '6M': 183,
    '1Y': 366,
    All: 1e6,
}

export function Overview() {
    const s = useStateData(),
        n = s.now,
        [range, setRange] = useState<Range>('6M'),
        tx = useTransactions(),
        [adding, setAdding] = useState(false)
    const timestamp = useApp(state => state.now)
    const rows = useMemo(
        () =>
            (s.history as {
                date: string;
                net_worth: number
            }[]).filter(
                (r) => timestamp - Date.parse(r.date) <= DAYS[range] * 864e5,
            ),
        [s, range, timestamp],
    )
    if (!s.accounts.length && !s.physical_assets.length)
        return (
            <Card>
                <EmptyState
                    icon={<Landmark />}
                    title="Start with your accounts"
                    action={
                        <>
                            <Button
                                variant="main"
                                onClick={() => go('connections')}
                            >
                                Connect accounts
                            </Button>
                            <Button onClick={() => setAdding(true)}>Type in a balance</Button>
                        </>
                    }
                >
                    Connect a bank, load a file from AccèsD, or type in a balance. Your net worth shows up here.
                </EmptyState>
                <AccountForm
                    a={adding ? {} : null}
                    close={() => setAdding(false)}
                />
            </Card>
        )
    const diff = rows.length > 1 ? n.net_worth - rows[0].net_worth : null,
        base = rows[0]?.net_worth,
        up = (diff ?? 0) >= 0,
        Arrow = up ? ArrowUpRight : ArrowDownRight
    const flow = s.cash_flow,
        now = flow.months.at(-1)!,
        spend = Object.entries(flow.this_month_by_category).slice(0, 4),
        most = Math.max(...spend.map(([, v]) => v), 1)
    return (
        <div className="grid grid-cols-12 gap-4">
            {n.warnings.length > 0 && (
                <div className="glass col-span-12 flex gap-3 rounded-2xl px-5 py-3.5 text-[13px]">
                    <TriangleAlert
                        size={17}
                        className="mt-0.5 shrink-0 text-warn"
                    />
                    <ul className="space-y-1">
                        {n.warnings.map((w) => (
                            <li key={w}>{w}</li>
                        ))}
                    </ul>
                </div>
            )}
            <Card className="col-span-12 xl:col-span-8">
                <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
                    <div>
                        <div className="text-[13px] text-soft">Net worth</div>
                        <div className="num mt-1 text-[44px] leading-none font-semibold tracking-[-0.035em]">
                            {money(n.net_worth)}
                        </div>
                        {diff != null && (
                            <div className={twMerge(
                                    'num mt-3 inline-flex items-center gap-1 text-[13px] font-medium',
                                    up ? 'text-good' : 'text-bad',
                                )}>
                                <Arrow size={16} />
                                {signed(diff)}
                                {base ? ` (${percent((100 * Math.abs(diff)) / Math.abs(base))})` : ''}
                                <span className="ml-1 font-normal text-soft">since {day(rows[0].date)}</span>
                            </div>
                        )}
                    </div>
                    {s.history.length > 1 && (
                        <SegmentedControl<Range>
                            aria-label="Time range"
                            value={range}
                            onValueChange={setRange}
                            options={(Object.keys(DAYS) as Range[]).map((r) => [r, r])}
                        />
                    )}
                </div>
                {rows.length > 1 ? (
                    <TrendChart rows={rows} />
                ) : (
                    <div className="grid h-[200px] place-items-center rounded-xl bg-fill">
                        <EmptyState
                            icon={<ChartNoAxesCombined />}
                            title="Your trend starts here"
                        >
                            The app saves one point on each day you open it. The line appears from the second day.
                        </EmptyState>
                    </div>
                )}
            </Card>
            <Card className="col-span-12 xl:col-span-4">
                <CardHeader
                    title="Balance sheet"
                    trailing={
                        <Button
                            variant="plain"
                            className="-mt-1.5 -mr-2"
                            onClick={() => go('accounts')}
                        >
                            All accounts
                        </Button>
                    }
                />
                <div className="mb-2.5 flex items-baseline justify-between">
                    <span className="text-[13px] text-soft">You own</span>
                    <span className="num text-lg font-semibold tracking-[-0.02em]">{money(n.owned)}</span>
                </div>
                <Mix
                    groups={n.by_group}
                    tall
                />
                <ul className="mt-3">
                    {GROUPS.filter((g) => n.by_group[g]).map((g) => (
                        <li
                            key={g}
                            className="flex items-center gap-2.5 py-1.5 text-[13px]"
                        >
                            <ColorDot color={g} />
                            <span className="flex-1">{GROUP[g]}</span>
                            <span className="num text-xs text-soft">{percent((100 * n.by_group[g]) / (n.owned || 1), 0)}</span>
                            <span className="num w-24 text-right font-medium">{money(n.by_group[g])}</span>
                        </li>
                    ))}
                </ul>
                <div className="mt-3 flex items-baseline justify-between border-t border-line pt-3.5">
                    <span className="text-[13px] text-soft">You owe</span>
                    <span className="num text-lg font-semibold tracking-[-0.02em]">{money(n.debts)}</span>
                </div>
                <ul className="mt-1">
                    {s.accounts
                        .filter((a) => a.grp === 'debt' && a.counted)
                        .slice(0, 4)
                        .map((a) => (
                            <li
                                key={a.id}
                                className="flex items-center gap-2.5 py-1.5 text-[13px]"
                            >
                                <ColorDot color="debt" />
                                <span className="min-w-0 flex-1 truncate">{a.name}</span>
                                <span className="num font-medium">{money(a.my_value)}</span>
                            </li>
                        ))}
                </ul>
            </Card>
            <Card className="col-span-12 md:col-span-6 xl:col-span-4">
                <CardHeader
                    title="This month"
                    trailing={
                        <Button
                            variant="plain"
                            className="-mt-1.5 -mr-2"
                            onClick={() => go('activity')}
                        >
                            Activity
                        </Button>
                    }
                />
                <div className="grid grid-cols-3 gap-3">
                    <Metric
                        label="In"
                        value={money(now.in)}
                    />
                    <Metric
                        label="Out"
                        value={money(now.out)}
                    />
                    <Metric
                        label="Left over"
                        value={money(now.left)}
                        color={now.left >= 0 ? 'good' : 'bad'}
                    />
                </div>
                <div className="mt-5 space-y-3">
                    {spend.length ? (
                        spend.map(([k, v]) => (
                            <div key={k}>
                                <div className="mb-1.5 flex justify-between text-[13px]">
                                    <span>{k}</span>
                                    <span className="num text-soft">{money(v)}</span>
                                </div>
                                <ProgressBar
                                    part={v / most}
                                    color="investments"
                                />
                            </div>
                        ))
                    ) : (
                        <p className="text-[13px] text-soft">No spending yet this month.</p>
                    )}
                </div>
            </Card>
            <Card className="col-span-12 md:col-span-6 xl:col-span-4">
                <CardHeader title="Latest transactions" />
                <div className="-my-2 divide-y divide-line">
                    {tx?.length ? (
                        tx.slice(0, 6).map((t) => (
                            <TransactionRow
                                key={t.id}
                                t={t}
                                account={false}
                                date
                            />
                        ))
                    ) : (
                        <p className="py-2 text-[13px] text-soft">{tx ? 'None yet.' : ''}</p>
                    )}
                </div>
            </Card>
            <Card className="col-span-12 xl:col-span-4">
                <CardHeader
                    title="Goals"
                    trailing={
                        <Button
                            variant="plain"
                            className="-mt-1.5 -mr-2"
                            onClick={() => go('goals')}
                        >
                            All goals
                        </Button>
                    }
                />
                {s.goals.length ? (
                    <div className="space-y-4">
                        {s.goals.slice(0, 4).map((g) => (
                            <div key={g.id}>
                                <div className="mb-1.5 flex justify-between gap-3 text-[13px]">
                                    <span className="truncate font-medium">{g.name}</span>
                                    <span className="num text-soft">
                                        {money(g.saved_now)} of {money(g.target)}
                                    </span>
                                </div>
                                <ProgressBar
                                    part={g.saved_now / g.target}
                                    color="retirement"
                                />
                            </div>
                        ))}
                    </div>
                ) : (
                    <EmptyState
                        icon={<Target />}
                        title="No goals yet"
                        action={<Button onClick={() => go('goals')}>Add a goal</Button>}
                    >
                        Save for a trip or a house and see what it takes each month.
                    </EmptyState>
                )}
            </Card>
        </div>
    )
}
