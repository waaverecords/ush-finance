import { useState } from 'react'
import {
    type Icon,
    IconCar as Car,
    IconCreditCard as CreditCard,
    IconDiamond as Gem,
    IconHome as House,
    IconPackage as Package,
    IconPlus as Plus,
    IconRefresh as RefreshCw,
    IconSofa as Sofa,
    IconLego as ToyBrick,
    IconDeviceTv as Tv,
} from '@tabler/icons-react'
import { twMerge } from 'tailwind-merge'
import { cap, day, money, percent, plural, signed, type PhysicalAsset } from '../format'
import { AsyncButton, Button, Card, EmptyState, CardHeader, Badge } from '../ui'
import { useStateData } from '../store'
import { call } from '../ipc'
import { PhysicalAssetForm } from './PhysicalAssetForm'

const KIND: Record<string, Icon> = {
    car: Car,
    electronics: Tv,
    furniture: Sofa,
    lego: ToyBrick,
    'trading cards': CreditCard,
    'jewelry or watch': Gem,
    home: House,
}
const colors = ['bg-cash', 'bg-investments', 'bg-retirement', 'bg-crypto', 'bg-physical-assets', 'bg-violet-500', 'bg-cyan-500', 'bg-debt']
const difference = (a: PhysicalAsset) => a.purchase_price == null ? 0 : a.current_value - a.purchase_price

export function PhysicalAssets() {
    const s = useStateData(),
        [edit, setEdit] = useState<Partial<PhysicalAsset> | null>(null),
        [selected, setSelected] = useState<string | null>(null),
        [count, setCount] = useState(false),
        [excludeLarge, setExcludeLarge] = useState(false),
        waiting = s.physical_assets.filter((a) => a.pending),
        total = s.physical_assets.reduce((t, a) => t + a.current_value, 0)
    const large = (a: PhysicalAsset) => a.category === 'home' || a.category === 'car'
    const canExclude = s.physical_assets.some(large) && s.physical_assets.some(a => !large(a))
    const included = canExclude && excludeLarge ? s.physical_assets.filter(a => !large(a)) : s.physical_assets
    const groups = s.categories.map((category, i) => {
        const items = included.filter(a => a.category === category)
        const value = items.reduce((sum, a) => sum + a.current_value, 0)
        return {
            category,
            value,
            size: items.length,
            weight: count ? items.length : value,
            color: colors[i],
        }
    }).filter(g => g.size).sort((a, b) => b.weight - a.weight)
    const weight = groups.reduce((sum, g) => sum + g.weight, 0)
    const active = groups.some(g => g.category === selected) ? selected : null
    const visible = active ? included.filter(a => a.category === active) : included
    const priced = visible.filter(a => a.purchase_price != null)
    const paid = priced.reduce((sum, a) => sum + a.purchase_price, 0)
    const delta = priced.reduce((sum, a) => sum + difference(a), 0)
    const maxChange = priced.reduce((max, a) => Math.max(max, Math.abs(difference(a))), 0)
    const answer = (a: PhysicalAsset, use: boolean) => () => call('answerPending', {
        id: a.id,
        use,
    })
    return (
        <div className="space-y-4">
            {waiting.length > 0 && (
                <Card>
                    <CardHeader
                        title="Does this look right?"
                        note="These prices are far from what you had, or are less certain, so they wait for you."
                    />
                    {waiting.map((a) => (
                        <div
                            key={a.id}
                            className="flex flex-wrap items-center gap-4 border-t border-line py-3"
                        >
                            <div className="min-w-52 flex-1">
                                <div className="text-[13px] font-medium">{a.name}</div>
                                <div className="line-clamp-4 text-xs break-words text-soft">{a.pending.source}</div>
                            </div>
                            <div className="num text-[13px]">
                                <span className="text-soft">{money(a.current_value)} →</span>{' '}
                                <span className="font-semibold">{money(a.pending.value)}</span>{' '}
                                <span className="text-soft">{s.settings.currency}</span>
                            </div>
                            <div className="flex gap-2">
                                <AsyncButton
                                    variant="main"
                                    job={answer(a, true)}
                                >
                                    Use it
                                </AsyncButton>
                                <AsyncButton job={answer(a, false)}>Keep mine</AsyncButton>
                            </div>
                        </div>
                    ))}
                </Card>
            )}
            <Card>
                <CardHeader
                    title="Physical assets"
                    note={
                        s.physical_assets.length
                            ? `${money(total)} in ${plural(s.physical_assets.length, 'item')}${s.settings.count_physical_assets ? '' : ', not counted in your net worth'}`
                            : undefined
                    }
                    trailing={
                        <>
                            {s.physical_assets.length > 0 && (
                                <AsyncButton
                                    icon={<RefreshCw />}
                                    busy={s.checking}
                                    disabled={s.demo}
                                    title="Skip homes, prices awaiting review and items checked in the last 24 hours"
                                    job={() => call('checkPrices')}
                                >
                                    {s.checking ? 'Checking prices' : 'Check prices'}
                                </AsyncButton>
                            )}
                            <Button
                                variant="main"
                                icon={<Plus />}
                                onClick={() => setEdit({})}
                            >
                                Add a physical asset
                            </Button>
                        </>
                    }
                />
                {s.physical_assets.length > 0 && (
                    <div className="mb-2 space-y-3 border-y border-line py-4 text-xs">
                        <div className="flex flex-wrap items-center gap-3">
                            <h3 className="mr-auto text-[13px] font-medium">By category</h3>
                            {canExclude && (
                                <label className="flex items-center gap-1.5 text-soft">
                                    <input
                                        type="checkbox"
                                        checked={excludeLarge}
                                        onChange={e => {
                                            setExcludeLarge(e.target.checked)
                                            setSelected(null)
                                        }}
                                    />
                                    Hide homes and cars
                                </label>
                            )}
                            <div className="flex rounded-lg bg-fill p-0.5">
                                {['Value', 'Item count'].map((label, i) => (
                                    <button
                                        key={label}
                                        type="button"
                                        aria-pressed={count === !!i}
                                        className="rounded-md px-2.5 py-1 text-soft aria-pressed:bg-raised aria-pressed:text-ink"
                                        onClick={() => setCount(!!i)}
                                    >{label}</button>
                                ))}
                            </div>
                        </div>
                        {weight > 0 && (
                            <div className="flex h-5 overflow-hidden rounded-lg">
                                {groups.filter(g => g.weight > 0).map(g => (
                                    <button
                                        key={g.category}
                                        type="button"
                                        title={`${cap(g.category)} · ${money(g.value)} · ${plural(g.size, 'item')}`}
                                        aria-pressed={active === g.category}
                                        onClick={() => setSelected(active === g.category ? null : g.category)}
                                        className={twMerge('min-w-0 transition-opacity hover:opacity-80', g.color, active && active !== g.category && 'opacity-30')}
                                        style={{ width: (100 * g.weight / weight) + '%' }}
                                    />
                                ))}
                            </div>
                        )}
                        <div className="flex flex-wrap gap-x-3 gap-y-1">
                            {groups.map(g => (
                                <button
                                    type="button"
                                    key={g.category}
                                    aria-pressed={active === g.category}
                                    title={`${money(g.value)} · ${plural(g.size, 'item')}`}
                                    onClick={() => setSelected(active === g.category ? null : g.category)}
                                    className="flex items-center gap-1.5 rounded-md px-1 py-1 hover:bg-fill aria-pressed:bg-fill"
                                >
                                    <span className={twMerge('size-2 rounded-full', g.color)} />
                                    {cap(g.category)}
                                    <span className="num text-soft">{weight ? percent(100 * g.weight / weight) : '—'}</span>
                                </button>
                            ))}
                            {active && <button
                                type="button"
                                className="text-accent"
                                onClick={() => setSelected(null)}
                            >Clear filter</button>}
                        </div>
                        <div className="grid grid-cols-3 gap-3 text-soft">
                            <div>Current value · {plural(visible.length, 'item')}
                                <div className="num text-base font-semibold text-ink">{money(visible.reduce((sum, a) => sum + a.current_value, 0))}</div>
                            </div>
                            <div>Price paid · {plural(priced.length, 'item')}
                                <div className="num text-base font-semibold text-ink">{priced.length ? money(paid) : '—'}</div>
                            </div>
                            <div>Change since purchase
                                <div className={twMerge('num text-base font-semibold', delta > 0 && 'text-good', delta < 0 && 'text-bad')}>
                                    {priced.length ? signed(delta) : '—'} {paid > 0 && <span className="text-xs">({percent(100 * delta / paid)})</span>}
                                </div>
                            </div>
                        </div>
                        {priced.length < visible.length && <p className="text-soft">Only items with a price paid are included in purchase cost and change.</p>}
                    </div>
                )}
                {s.physical_assets.length ? (
                    visible.map((a) => {
                        const I = KIND[a.category] ?? Package,
                            last = a.checks[0],
                            change = a.purchase_price
                                ? Math.round((1000 * (a.current_value - a.purchase_price)) / a.purchase_price) / 10
                                : null
                        return (
                            <div
                                key={a.id}
                                className="flex items-center gap-2"
                            >
                                <button
                                    type="button"
                                    onClick={() => setEdit(a)}
                                    className="-ml-2 flex min-w-0 flex-1 items-center gap-3.5 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-fill"
                                >
                                    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-fill text-soft">
                                        <I
                                            size={17}
                                            strokeWidth={1.8}
                                        />
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="flex items-center gap-2">
                                            <span className="truncate text-[13px] font-medium">{a.name}</span>
                                            {a.category !== 'home' && a.check_due && !a.pending && (
                                                <Badge color="warn">{last ? 'Price is old' : 'No price yet'}</Badge>
                                            )}
                                        </span>
                                        <span className="block truncate text-xs text-soft">
                                            {a.last_message || a.details || cap(a.category)}
                                        </span>
                                    </span>
                                    <span className="w-32 shrink-0 text-right">
                                        {a.purchase_price != null && (
                                            <span className="block">
                                                <span className="num text-xs">{signed(difference(a))} </span>
                                                {change != null && (
                                                    <span className={twMerge(
                                                            'num text-xs font-medium',
                                                            change > 0 ? 'text-good' : change < 0 ? 'text-bad' : 'text-soft',
                                                        )}>
                                                        {change > 0 ? '+' : ''}
                                                        {percent(change)}
                                                    </span>
                                                )}
                                                <span className="relative mt-1.5 block h-1.5 rounded-full bg-fill">
                                                    <span className="absolute -top-0.5 left-1/2 h-2.5 w-px bg-soft" />
                                                    <span
                                                        className={twMerge('absolute h-full rounded-full', difference(a) < 0 ? 'right-1/2 bg-bad' : 'left-1/2 bg-good')}
                                                        style={{ width: (maxChange ? 50 * Math.abs(difference(a)) / maxChange : 0) + '%' }}
                                                    />
                                                </span>
                                            </span>
                                        )}
                                    </span>
                                    <span className="w-36 shrink-0 text-right">
                                        <span className="num block text-[13px] font-semibold">{money(a.current_value)}</span>
                                        <span className="block text-xs text-soft">
                                            {last ? `Checked ${day(last.date)}` : 'Your guess'}
                                        </span>
                                    </span>
                                </button>
                                {a.category !== 'home' && !a.pending ? (
                                    <AsyncButton
                                        variant="plain"
                                        icon={<RefreshCw />}
                                        disabled={s.checking || s.demo}
                                        title={`Check price now for ${a.name}`}
                                        aria-label={`Check price now for ${a.name}`}
                                        job={() => call('checkPrices', { id: a.id })}
                                    />
                                ) : <span className="w-9" />}
                            </div>
                        )
                    })
                ) : (
                    <EmptyState
                        icon={<Package />}
                        title="Nothing here yet"
                    >
                        Add your car, TV, LEGO, Pokémon cards or furniture. The app looks up what they sell for used, and keeps
                        the values up to date.
                    </EmptyState>
                )}
            </Card>
            <PhysicalAssetForm
                a={edit}
                close={() => setEdit(null)}
            />
        </div>
    )
}
