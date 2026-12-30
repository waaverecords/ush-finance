import { Fragment, type ReactNode } from 'react'
import { AU, BE, CA, CH, DE, ES, EU, FR, GB, IE, IT, NL, NZ, US } from 'country-flag-icons/react/3x2'
import { IconTrash as Trash2 } from '@tabler/icons-react'
import { cap } from '../format'
import { Button, Card, CardHeader, Input, FieldGroup, SegmentedControl, Select, SwitchRow } from '../ui'
import { reload, useStateData } from '../store'
import { call } from '../ipc'
import { attempt } from '../attempt'
import { ThemePicker } from './ThemePicker'

const countryFlags: Record<string, typeof CA> = {
    AU,
    BE,
    CA,
    CH,
    DE,
    ES,
    FR,
    GB,
    IE,
    IT,
    NL,
    NZ,
    US,
}
const currencyFlags: Record<string, typeof CA> = {
    CAD: CA,
    USD: US,
    EUR: EU,
    GBP: GB,
    AUD: AU,
    NZD: NZ,
    CHF: CH,
}
const currencyNames = new Intl.DisplayNames('en', { type: 'currency' })

function flagLabel(Flag: typeof CA | undefined, text: ReactNode) {
    return (
        <span className="flex items-center gap-2.5">
            {Flag && <Flag
                aria-hidden="true"
                className="h-[14px] w-[21px] shrink-0 rounded-[3px] ring-1 ring-line"
            />}
            {text}
        </span>
    )
}

function currencyLabel(code: string) {
    return flagLabel(
        currencyFlags[code],
        <>
            <span className="font-semibold">{code}</span>
            <span className="truncate text-xs text-soft">{currencyNames.of(code)}</span>
        </>,
    )
}

function Overrides({ save }: { save(b: object): unknown }) {
    const s = useStateData(),
        x = s.settings as Record<string, any>,
        own = x.overrides as Record<string, Record<string, number>>,
        left = s.categories.filter((c) => !own[c])
    const field = (c: string, key: string, label: string) => (
        <Input
            key={`${key} ${own[c][key]}`}
            type="number"
            placeholder={`${x[key]} (default)`}
            aria-label={`${cap(c)}: ${label}`}
            defaultValue={own[c][key] ?? ''}
            onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur()
            }}
            onBlur={(e) => {
                if (e.target.value !== String(own[c][key] ?? '')) void save({ overrides: { [c]: { [key]: e.target.value } } })
            }}
        />
    )
    return (
        <div className="mt-5 border-t border-line pt-4">
            <div className="flex items-center justify-between gap-4">
                <div>
                    <div className="text-[13px] font-medium">Different for some categories</div>
                    <div className="text-xs text-soft">Anything left empty uses the default above.</div>
                </div>
                {left.length > 0 && (
                    <Select
                        aria-label="Add a category"
                        className="max-w-48"
                        value=""
                        onValueChange={(c) => {
                            if (c) void save({ overrides: { [c]: {} } })
                        }}
                        options={[['', 'Add a category'], ...left.map((c) => [c, cap(c)] as [string, string])]}
                    />
                )}
            </div>
            {Object.keys(own).length > 0 && (
                <div className="mt-4 grid grid-cols-[1fr_1fr_1fr_auto] items-center gap-x-4 gap-y-2 text-[13px]">
                    <span className="text-xs text-soft">Category</span>
                    <span className="text-xs text-soft">Days between price checks</span>
                    <span className="text-xs text-soft">Take off asking prices, %</span>
                    <span />
                    {Object.keys(own).map((c) => (
                        <Fragment key={c}>
                            <span className="font-medium">{cap(c)}</span>
                            {field(c, 'days_between_checks', 'days between price checks')}
                            {c === 'home' ? (
                                <span className="text-xs text-soft">Homes aren't looked up online.</span>
                            ) : (
                                field(c, 'asking_discount_pct', 'take off asking prices, %')
                            )}
                            <Button
                                variant="plain"
                                icon={<Trash2 />}
                                aria-label={`Remove ${cap(c)}`}
                                onClick={() => void save({ overrides: { [c]: null } })}
                            />
                        </Fragment>
                    ))}
                </div>
            )}
        </div>
    )
}

export function Settings() {
    const s = useStateData(),
        x = s.settings as Record<string, any>
    const save = (b: object) =>
        attempt(() => call('saveSettings', b)).then((ok) => {
            if (!ok) void attempt(reload)
        })
    const text = (key: string, label: string, note: string, type = 'number', hint?: string) => (
        <FieldGroup
            label={label}
            note={note}
        >
            <Input
                key={String(x[key])}
                type={type}
                placeholder={hint}
                aria-label={label}
                defaultValue={x[key] ?? ''}
                onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur()
                }}
                onBlur={(e) => {
                    if (e.target.value !== String(x[key] ?? '')) void save({ [key]: e.target.value })
                }}
            />
        </FieldGroup>
    )
    return (
        <div className="space-y-4">
            <Card>
                <CardHeader title="Appearance" />
                <div className="flex items-center justify-between gap-6 pb-2">
                    <span className="text-[13px] font-medium">Color scheme</span>
                    <SegmentedControl
                        aria-label="Color scheme"
                        value={x.theme ?? 'auto'}
                        onValueChange={(theme) => void save({ theme })}
                        options={[
                            ['auto', 'System'],
                            ['light', 'Light'],
                            ['dark', 'Dark'],
                        ]}
                    />
                </div>
                <div className="mt-2 text-[13px] font-medium">Themes</div>
                <div className="mt-2 mb-3 grid gap-3 sm:grid-cols-2">
                    <ThemePicker
                        mode="light"
                        value={x.light_theme}
                        themes={s.themes}
                        onValueChange={(light_theme) => void save({ light_theme })}
                    />
                    <ThemePicker
                        mode="dark"
                        value={x.dark_theme}
                        themes={s.themes}
                        onValueChange={(dark_theme) => void save({ dark_theme })}
                    />
                </div>
                <SwitchRow
                    label="Hide amounts"
                    note="For when someone can see your screen."
                    checked={x.hide_amounts}
                    onCheckedChange={(hide_amounts) => void save({ hide_amounts })}
                />
            </Card>
            <Card>
                <CardHeader title="Refreshing" />
                <SwitchRow
                    label="Refresh accounts once a day"
                    note="Off, your banks are contacted only when you press Refresh. On, the app also does it when balances are more than a day old."
                    checked={x.auto_refresh}
                    disabled={s.demo}
                    onCheckedChange={(auto_refresh) => void save({ auto_refresh })}
                />
                <SwitchRow
                    label="Look up old prices of my physical assets"
                    checked={x.auto_prices}
                    onCheckedChange={(auto_prices) => void save({ auto_prices })}
                />
                <SwitchRow
                    label="Start quietly with my computer"
                    note="Keeps prices fresh. Closing the window then leaves the app next to the clock."
                    checked={s.autostart}
                    disabled={s.demo}
                    onCheckedChange={(on) => void attempt(() => call('setAutostart', { on }))}
                />
            </Card>
            <Card>
                <CardHeader title="Where you live" />
                <div className="grid gap-4 sm:grid-cols-2">
                    <FieldGroup
                        label="Country"
                        note="Prices of your physical assets come from here."
                    >
                        <Select
                            aria-label="Country"
                            value={x.country}
                            onValueChange={(country) => void save({ country })}
                            options={Object.entries(s.countries).map(([code, name]) => [
                                code,
                                flagLabel(countryFlags[code], <span className="truncate">{name}</span>),
                            ])}
                        />
                    </FieldGroup>
                    {text(
                        'region',
                        'City or region',
                        'Optional. Finds furniture, TVs and cars near you.',
                        'text',
                        'Montréal, Quebec',
                    )}
                    <FieldGroup
                        label="Currency"
                        note="For everything you see and type. Accounts keep their own."
                    >
                        <Select
                            aria-label="Currency"
                            value={x.currency}
                            onValueChange={(currency) => void save({ currency })}
                            options={s.currencies.map((c) => [c, currencyLabel(c)])}
                        />
                    </FieldGroup>
                    <FieldGroup
                        label="Car distance"
                        note="If you change this, update the distance on your car too."
                    >
                        <Select
                            aria-label="Car distance"
                            value={x.distance ?? ''}
                            onValueChange={(distance) => void save({ distance })}
                            options={[
                                ['', 'Usual for my country'],
                                ['km', 'Kilometres'],
                                ['miles', 'Miles'],
                            ]}
                        />
                    </FieldGroup>
                </div>
            </Card>
            <Card>
                <CardHeader title="Physical assets" />
                <SwitchRow
                    label="Count my physical assets in my net worth"
                    checked={x.count_physical_assets}
                    onCheckedChange={(count_physical_assets) => void save({ count_physical_assets })}
                />
                <div className="mt-3 grid gap-4 sm:grid-cols-3">
                    {text('days_between_checks', 'Days between price checks', 'How often prices are looked up again.')}
                    {text(
                        'asking_discount_pct',
                        'Take off asking prices, %',
                        'Items usually sell for less than the listed price.',
                    )}
                    {text('confirm_pct', 'Ask me when a price moves more than, %', 'Bigger changes wait for your OK.')}
                </div>
                <Overrides save={save} />
            </Card>
        </div>
    )
}
