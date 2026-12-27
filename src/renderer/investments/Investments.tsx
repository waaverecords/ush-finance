import { useState } from 'react'
import { IconChartHistogram as ChartNoAxesCombined } from '@tabler/icons-react'
import { Mix } from '../overview/charts'
import { amount, cents, GROUP, money, percent, plural } from '../format'
import { Button, Card, ColorDot, EmptyState, CardHeader, SegmentedControl } from '../ui'
import { go, useStateData } from '../store'

export function Investments() {
    const s = useStateData(),
        [group, setGroup] = useState('all'),
        groups = ['investments', 'retirement', 'crypto'] as const,
        inGroup = (g: string) => (group === 'all' ? groups.some((x) => x === g) : g === group)
    const accounts = s.accounts.filter((a) => a.counted && inGroup(a.grp)),
        total = accounts.reduce((t, a) => t + a.my_value, 0),
        share = new Map(accounts.map((a) => [a.id, a]))
    const merged = new Map<
        string,
        {
            symbol: string;
            name: string;
            units: number;
            value: number;
            in: Set<string>;
            group: string
        }
    >()
    for (const h of s.holdings) {
        const a = share.get(h.account_id)
        if (!a || h.my_value == null) continue
        const key = h.symbol || h.name,
            part = a.share_pct / 100,
            m = merged.get(key) ?? {
                symbol: key,
                name: h.name,
                units: 0,
                value: 0,
                in: new Set<string>(),
                group: a.grp,
            }
        m.units += h.units * part
        m.value += h.my_value * part
        m.in.add(a.name)
        merged.set(key, m)
    }
    const list = [...merged.values()].sort((a, b) => b.value - a.value),
        known = list.reduce((t, h) => t + h.value, 0),
        detailed = new Set(s.holdings.map((h) => h.account_id)),
        silent = accounts.filter((a) => !detailed.has(a.id))
    if (!s.accounts.some((a) => groups.includes(a.grp)))
        return (
            <Card>
                <EmptyState
                    icon={<ChartNoAxesCombined />}
                    title="No investments yet"
                    action={
                        <Button
                            variant="main"
                            onClick={() => go('connections')}
                        >
                            Connect an account
                        </Button>
                    }
                >
                    Stocks, funds, retirement savings and crypto from every account come together here.
                </EmptyState>
            </Card>
        )
    return (
        <div className="space-y-4">
            <Card>
                <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
                    <div>
                        <div className="text-[13px] text-soft">Invested</div>
                        <div className="num mt-1 text-[34px] leading-none font-semibold tracking-[-0.03em]">{money(total)}</div>
                        <div className="mt-2 text-xs text-soft">In {plural(accounts.length, 'account')}</div>
                    </div>
                    <SegmentedControl
                        aria-label="Kind"
                        value={group}
                        onValueChange={setGroup}
                        options={[
                            ['all', 'All'],
                            ...groups.filter((g) => s.now.by_group[g]).map((g) => [g, GROUP[g]] as [string, string]),
                        ]}
                    />
                </div>
                <Mix
                    tall
                    groups={Object.fromEntries(groups.filter(inGroup).map((g) => [g, s.now.by_group[g]]))}
                />
                <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1">
                    {groups
                        .filter((g) => inGroup(g) && s.now.by_group[g])
                        .map((g) => (
                            <span
                                key={g}
                                className="flex items-center gap-2 text-[13px]"
                            >
                                <ColorDot color={g} />
                                {GROUP[g]}
                                <span className="num text-soft">{money(s.now.by_group[g])}</span>
                            </span>
                        ))}
                </div>
            </Card>
            <Card>
                <CardHeader
                    title="Holdings"
                    note="The same holding in several accounts is added together."
                />
                {list.length ? (
                    list.map((h) => (
                        <div
                            key={h.symbol}
                            className="grid grid-cols-[minmax(0,1fr)_7rem_7rem_6.5rem] items-center gap-4 border-t border-line py-3 max-md:grid-cols-[minmax(0,1fr)_6.5rem]"
                        >
                            <div className="min-w-0">
                                <div className="truncate text-[13px] font-semibold">{h.symbol}</div>
                                <div className="truncate text-xs text-soft">
                                    {[h.name !== h.symbol && h.name, [...h.in].join(', ')].filter(Boolean).join(' · ')}
                                </div>
                            </div>
                            <div className="num text-right text-[13px] text-soft max-md:hidden">
                                {percent((100 * h.value) / (known || 1))}
                            </div>
                            <div className="num text-right text-[13px] text-soft max-md:hidden">{amount(h.units)} units</div>
                            <div className="num text-right text-[13px] font-semibold">{cents(h.value)}</div>
                        </div>
                    ))
                ) : (
                    <p className="text-[13px] text-soft">These accounts share only their balance, not what is inside.</p>
                )}
                {list.length > 0 && silent.length > 0 && (
                    <p className="mt-3 border-t border-line pt-3 text-xs text-soft">
                        Only the balance is shared by: {silent.map((a) => a.name).join(', ')}.
                    </p>
                )}
            </Card>
        </div>
    )
}
