import { useMemo, useState } from 'react'
import { IconReceipt as Receipt, IconSearch as Search } from '@tabler/icons-react'
import { FlowChart } from '../overview/charts'
import { day, longDay, money, percent, plural } from '../format'
import { ProgressBar, Button, Card, EmptyState, CardHeader, Input, CollapsibleSection, Select, Metric, Table } from '../ui'
import { useStateData } from '../store'
import { useTransactions, TransactionRow } from './transactions'

export function Activity() {
    const s = useStateData(),
        f = s.cash_flow,
        tx = useTransactions(),
        [text, setText] = useState(''),
        [account, setAccount] = useState(''),
        [category, setCategory] = useState(''),
        [show, setShow] = useState(60)
    const cats = Object.entries(f.average_spending_by_category),
        most = Math.max(...cats.map(([, v]) => v), 1),
        names = useMemo(() => [...new Set(tx?.map((t) => t.category ?? 'Uncategorized'))].sort(), [tx])
    const found = useMemo(
        () =>
            (tx ?? []).filter(
                (t) =>
                    (!account || String(t.account_id) === account) &&
                    (!category || (t.category ?? 'Uncategorized') === category) &&
                    (!text || t.description.toLowerCase().includes(text.toLowerCase())),
            ),
        [tx, text, account, category],
    )
    const days = [...Map.groupBy(found.slice(0, show), (t) => t.date)],
        left = (f.average_in ?? 0) - (f.average_out ?? 0)
    if (tx && !tx.length)
        return (
            <Card>
                <EmptyState
                    icon={<Receipt />}
                    title="No transactions yet"
                >
                    They arrive when you connect a bank or load a file from AccèsD.
                </EmptyState>
            </Card>
        )
    return (
        <div className="grid grid-cols-12 gap-4">
            <Card className="col-span-12 lg:col-span-7">
                <CardHeader
                    title="Money in and out"
                    note="Moves between your own accounts are left out."
                />
                {f.full_months_with_data > 0 && (
                    <div className="mb-5 grid grid-cols-3 gap-4">
                        <Metric
                            label="Average in"
                            value={money(f.average_in!)}
                        />
                        <Metric
                            label="Average out"
                            value={money(f.average_out!)}
                        />
                        <Metric
                            label="Left over"
                            value={money(left)}
                            color={left >= 0 ? 'good' : 'bad'}
                            note={f.average_in ? `${percent((100 * left) / f.average_in, 0)} of what comes in` : undefined}
                        />
                    </div>
                )}
                <FlowChart rows={f.months} />
                <div className="mt-2">
                    <CollapsibleSection label="Show the numbers">
                        <Table
                            heads={['Month', 'In', 'Out', 'Left over']}
                            rows={f.months.map((m, i) => [
                                day(m.month + '-01').replace(/ 1,/, '') + (i === f.months.length - 1 ? ' (so far)' : ''),
                                money(m.in),
                                money(m.out),
                                money(m.left),
                            ])}
                        />
                    </CollapsibleSection>
                </div>
            </Card>
            <Card className="col-span-12 lg:col-span-5">
                <CardHeader
                    title="Where it goes"
                    note="Average per month, over the full months shown."
                />
                <div className="space-y-3">
                    {cats.length ? (
                        cats.slice(0, 9).map(([k, v]) => (
                            <button
                                key={k}
                                type="button"
                                onClick={() => {
                                    setCategory(k)
                                    setShow(60)
                                }}
                                className="block w-full rounded-lg text-left"
                            >
                                <span className="mb-1.5 flex justify-between text-[13px]">
                                    <span>{k}</span>
                                    <span className="num text-soft">{money(v)}</span>
                                </span>
                                <ProgressBar
                                    part={v / most}
                                    color="investments"
                                />
                            </button>
                        ))
                    ) : (
                        <p className="text-[13px] text-soft">This fills in after one full month.</p>
                    )}
                </div>
            </Card>
            <Card className="col-span-12">
                <CardHeader
                    title="Transactions"
                    note={tx ? plural(found.length, 'transaction') : undefined}
                />
                <div className="mb-3 flex flex-wrap gap-2">
                    <div className="relative min-w-56 flex-1">
                        <Search
                            size={15}
                            className="absolute top-2.5 left-3 text-soft"
                        />
                        <Input
                            className="pl-9"
                            placeholder="Search"
                            aria-label="Search transactions"
                            value={text}
                            onChange={(e) => {
                                setText(e.target.value)
                                setShow(60)
                            }}
                        />
                    </div>
                    <div className="w-52">
                        <Select
                            aria-label="Account"
                            value={account}
                            onValueChange={(v) => {
                                setAccount(v)
                                setShow(60)
                            }}
                            options={[['', 'All accounts'], ...s.accounts.map((a) => [String(a.id), a.name] as [string, string])]}
                        />
                    </div>
                    <div className="w-52">
                        <Select
                            aria-label="Category"
                            value={category}
                            onValueChange={(v) => {
                                setCategory(v)
                                setShow(60)
                            }}
                            options={[['', 'All categories'], ...names.map((c) => [c, c] as [string, string])]}
                        />
                    </div>
                </div>
                {days.map(([d, list]) => (
                    <div
                        key={d}
                        className="mt-4"
                    >
                        <h3 className="border-b border-line pb-1.5 text-xs font-medium text-soft">{longDay(d)}</h3>
                        {list.map((t) => (
                            <TransactionRow
                                key={t.id}
                                t={t}
                            />
                        ))}
                    </div>
                ))}
                {tx && !found.length && <p className="py-6 text-center text-[13px] text-soft">Nothing matches.</p>}
                {found.length > show && (
                    <div className="mt-4 text-center">
                        <Button onClick={() => setShow(show + 100)}>Show more</Button>
                    </div>
                )}
            </Card>
        </div>
    )
}
