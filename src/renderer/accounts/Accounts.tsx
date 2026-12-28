import { useState } from 'react'
import { IconBuildingBank as Landmark, IconPencil as Pencil, IconPlus as Plus } from '@tabler/icons-react'
import { twMerge } from 'tailwind-merge'
import { amount, cents, GROUP, GROUPS, money, since, type Account } from '../format'
import { PlaceMark } from '../connections/logos'
import { Button, Card, ColorDot, EmptyState, Modal, Metric, Table, Badge } from '../ui'
import { useStateData } from '../store'
import { AccountForm } from './AccountForm'
import { useTransactions, TransactionRow } from '../activity/transactions'

const letters = (a: Account) =>
    (a.institution || a.name)
        .replace(/[^\p{L}\p{N} ]/gu, '')
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((w: string) => w[0])
        .join('')
        .toUpperCase() || '•'
export function Accounts() {
    const s = useStateData(),
        [open, setOpen] = useState<number | null>(null),
        [edit, setEdit] = useState<Partial<Account> | null>(null),
        a = s.accounts.find((x) => x.id === open),
        tx = useTransactions()
    const total = (g: string) => s.accounts.filter((x) => x.grp === g && x.counted).reduce((t, x) => t + x.my_value, 0)
    const groups = ([...GROUPS, 'debt'] as const)
            .map((g) => [g, s.accounts.filter((x) => x.grp === g)] as const)
            .filter(([, l]) => l.length),
        held = a ? s.holdings.filter((h) => h.account_id === a.id).sort((x, y) => (y.my_value ?? 0) - (x.my_value ?? 0)) : [],
        mine = tx?.filter((t) => t.account_id === open).slice(0, 25) ?? []
    return (
        <div className="space-y-4">
            <Card className="flex flex-wrap items-center justify-between gap-6">
                <div className="flex flex-wrap gap-10">
                    <Metric
                        label="You own"
                        value={money(s.now.owned - s.now.by_group.physical_assets)}
                        note="Not counting physical assets"
                    />
                    <Metric
                        label="You owe"
                        value={money(s.now.debts)}
                    />
                </div>
                <Button
                    variant="main"
                    icon={<Plus />}
                    onClick={() => setEdit({})}
                >
                    Add by hand
                </Button>
            </Card>
            {groups.map(([g, list]) => (
                <Card
                    key={g}
                    className="px-2 pt-5 pb-2"
                >
                    <div className="mb-2 flex items-center gap-2.5 px-3">
                        <ColorDot color={g} />
                        <h2 className="flex-1 text-[15px] font-semibold tracking-[-0.01em]">{GROUP[g]}</h2>
                        <span className="num font-semibold">{money(total(g))}</span>
                    </div>
                    {list.map((x) => (
                        <button
                            key={x.id}
                            type="button"
                            onClick={() => setOpen(x.id)}
                            className={twMerge(
                                'flex w-full items-center gap-3.5 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-fill',
                                !x.counted && 'opacity-55',
                            )}
                        >
                            <PlaceMark name={x.institution}>{letters(x)}</PlaceMark>
                            <span className="min-w-0 flex-1">
                                <span className="flex items-center gap-2">
                                    <span className="truncate text-[13px] font-medium">{x.name}</span>
                                    {x.wrapper && <Badge>{x.wrapper}</Badge>}
                                </span>
                                <span className="block truncate text-xs text-soft">
                                    {[
                                        x.institution,
                                        x.interest_rate != null && `${x.interest_rate}% interest`,
                                        x.share_pct < 100 && `your share ${x.share_pct}%`,
                                        x.gone ? 'no longer at the bank' : !x.counted && 'not counted',
                                    ]
                                        .filter(Boolean)
                                        .join(' · ') || 'Entered by hand'}
                                </span>
                            </span>
                            <span className="text-right">
                                <span className="num block text-[13px] font-semibold">
                                    {x.my_value == null ? cents(x.balance, x.currency) : cents(x.my_value)}
                                </span>
                                <span className="block text-xs text-soft">{since(x.as_of)}</span>
                            </span>
                        </button>
                    ))}
                </Card>
            ))}
            {!groups.length && (
                <Card>
                    <EmptyState
                        icon={<Landmark />}
                        title="No accounts yet"
                        action={
                            <Button
                                variant="main"
                                onClick={() => setEdit({})}
                            >
                                Add by hand
                            </Button>
                        }
                    >
                        Connect a bank on the Connections page, or add an account by hand.
                    </EmptyState>
                </Card>
            )}
            <Modal
                variant="side"
                open={!!a}
                close={() => setOpen(null)}
                title={a?.name ?? ''}
                note={a && [a.institution, a.wrapper].filter(Boolean).join(' · ')}
            >
                {a && (
                    <>
                        <div className="mb-6 flex items-end justify-between">
                            <div>
                                <div className="num text-3xl font-semibold tracking-[-0.03em]">
                                    {cents(a.balance, a.currency)}
                                </div>
                                <div className="mt-1 text-xs text-soft">
                                    {a.grp === 'debt' ? 'Owed' : 'Balance'}, updated {since(a.as_of)}
                                </div>
                            </div>
                            <Button
                                icon={<Pencil />}
                                onClick={() => {
                                    setOpen(null)
                                    setEdit(a)
                                }}
                            >
                                Edit
                            </Button>
                        </div>
                        {held.length > 0 && (
                            <div className="mb-6">
                                <h3 className="mb-2 text-[13px] font-semibold">Holdings</h3>
                                <Table
                                    heads={['Name', 'Units', 'Value']}
                                    rows={held.map((h) => [
                                        <span
                                            key="name"
                                            title={h.name}
                                        >{a.source === 'coinbase' && /^staked\b/i.test(h.name) ? h.name : h.symbol || h.name}</span>,
                                        amount(h.units),
                                        cents(h.units * h.price, h.currency || undefined),
                                    ])}
                                />
                            </div>
                        )}
                        <h3 className="text-[13px] font-semibold">Transactions</h3>
                        {mine.length ? (
                            <div className="divide-y divide-line">
                                {mine.map((t) => (
                                    <TransactionRow
                                        key={t.id}
                                        t={t}
                                        account={false}
                                        date
                                    />
                                ))}
                            </div>
                        ) : (
                            <p className="mt-1 text-[13px] text-soft">None for this account.</p>
                        )}
                    </>
                )}
            </Modal>
            <AccountForm
                a={edit}
                close={() => setEdit(null)}
            />
        </div>
    )
}
