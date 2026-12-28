import { command } from './errors'
import type { ResultAsync } from 'neverthrow'
/** Everything the window can ask for. Opening the app only reads the local database: banks are contacted by `sync` and nothing else. */
import { randomUUID } from 'node:crypto'
import * as ai from './pricing/ai'
import * as connectors from './accounts/connectors'
import * as db from './db'
import type { Con, Row } from './db'
import { importFile } from './accounts/importer'
import * as money from './finance/money'
import * as places from './settings/places'
import * as prices from './pricing/prices'
import { getSecret, saveSecret } from './secrets'

export interface Context {
    con: Con
    demo: boolean
    /** Tells the window that something changed, with an optional message to show. */
    changed(message?: string | { prices: Awaited<ReturnType<typeof prices.run>> | null }): void
    openLink(url: string): void
    autostart: {
        get(): boolean;
        set(on: boolean): void
    }
    copy(text: string): Promise<void>
    claudeConfig(): Row
}

const ACCOUNT_GROUPS = ['cash', 'investments', 'retirement', 'crypto', 'debt']
const LIMITS: Record<string, [number, number]> = {
    birth_year: [1900, 2020],
    retirement_age: [30, 90],
    retirement_income_yearly: [0, 1e7],
    pensions_yearly: [0, 1e7],
    retirement_monthly: [0, 1e6],
    return_pct: [-5, 20],
    volatility_pct: [0, 60],
    inflation_pct: [-2, 20],
    withdrawal_pct: [1, 15],
    asking_discount_pct: [0, 50],
    days_between_checks: [1, 3650],
    confirm_pct: [5, 500],
}
const CHOICES: Record<string, string[]> = {
    country: Object.keys(places.COUNTRIES),
    currency: places.CURRENCIES,
    distance: ['', 'km', 'miles'],
    theme: ['auto', 'light', 'dark'],
    ai: ['auto', ...ai.ORDER],
    model: ['', ...ai.MODELS.map(m => m.size)],
}
const WHOLE = ['birth_year', 'retirement_age', 'days_between_checks']
const SWITCHES = ['count_physical_assets', 'auto_prices', 'hide_amounts', 'auto_refresh']

const empty = (v: unknown) => v === undefined || v === null || v === ''
/** A number typed by the user, or null when left empty. */
function number(v: unknown, label: string): number | null {
    if (empty(v)) return null
    const n = Number(v)
    if (!Number.isFinite(n)) throw new Error(`${label} should be a number.`)
    return n
}
function needed(v: unknown, label: string): number {
    const n = number(v, label)
    if (n == null) throw new Error(`${label} is missing.`)
    return n
}
/** A setting within its limits. */
function limited(k: string, v: unknown): number {
    const label = k.replace(/_pct$/, '').replaceAll('_', ' '), typed = needed(v, label), n = WHOLE.includes(k) ? Math.trunc(typed) : typed, [lo, hi] = LIMITS[k]
    if (n < lo || n > hi) throw new Error(`${label[0].toUpperCase() + label.slice(1)} should be between ${lo} and ${hi}.`)
    return n
}
const words = (v: unknown, label: string) => { const s = String(v ?? '').trim(); if (!s) throw new Error(`${label} is missing.`); return s }

export function createApi(ctx: Context) {
    const { con } = ctx
    let syncing: Promise<Record<string, string>> | null = null, checking = false
    const realOnly = () => { if (ctx.demo) throw new Error('This is off in the demo.') }
    const saved = <T>(out: T): T => { money.snapshot(con); ctx.changed(); return out }

    function state() {
        const s = db.settings(con), { fx, ...rest } = s, shown: Row = {
            ...rest,
            distance_now: prices.distance(s),
        }
        const plan = money.retirement(con)
        const retirement: Row = plan.isOk() ? plan.value : { needs: plan.error }
        return {
            demo: ctx.demo,
            now: money.netWorth(con),
            history: money.history(con),
            accounts: money.listAccounts(con),
            holdings: db.rows(con, 'SELECT h.* FROM holdings h JOIN accounts a ON a.id=h.account_id WHERE a.gone=0').map((h): Row => ({
                ...h,
                my_value: money.convert(h.units * h.price, h.currency || s.currency, s.currency, fx),
            })),
            physical_assets: money.listPhysicalAssets(con),
            goals: money.listGoals(con),
            retirement,
            cash_flow: money.cashFlow(con),
            settings: shown,
            defaults: db.DEFAULTS,
            countries: Object.fromEntries(Object.entries(places.COUNTRIES).map(([k, v]) => [k, v.name])),
            currencies: places.CURRENCIES,
            categories: Object.keys(money.CATEGORIES),
            connections: db.rows(con, 'SELECT id,kind,name,status,message,last_ok FROM connections ORDER BY name'),
            checking,
            syncing: !!syncing,
            autostart: ctx.autostart.get(),
            has_keys: ctx.demo ? {} : {
                plaid: !!getSecret('plaid_secret'),
                snaptrade: !!getSecret('snaptrade_consumer_key'),
                coinbase: !!getSecret('coinbase_key'),
                tavily: !!getSecret('tavily_key'),
                marketcheck: !!getSecret('marketcheck_key'),
            } as Record<string, boolean>,
        }
    }

    /** The only way banks get contacted, apart from connecting a new one. */
    function sync() {
        realOnly()
        syncing ??= connectors.syncAll(con).finally(() => { syncing = null; money.snapshot(con); ctx.changed() })
        ctx.changed()
        return syncing
    }

    const queued = new Set<number>()
    async function checkPrices(manual = false) {
        if (checking) return
        const todo = queued.size
            ? Array.from(queued, id => db.one(con, 'SELECT * FROM physical_assets WHERE id=:id', { id }))
                .filter((a): a is Row => a != null && !a.pending && a.category !== 'home')
            : prices.due(con, manual)
        queued.clear()
        if (!todo.length) return {
            saved: 0,
            waiting: 0,
            failed: 0,
        }
        checking = true
        ctx.changed()
        try {
            await prices.freshRates(con)
            return await prices.run(con, todo)
        } finally {
            checking = false
            money.snapshot(con)
            ctx.changed()
            if (queued.size) requestPrices()
        }
    }

    function requestPrices(id?: number) {
        if (id != null) queued.add(id)
        if (!checking) void checkPrices(true)
            .then(r => r && ctx.changed({ prices: r }), () => ctx.changed({ prices: null }))
    }

    function saveAccount(b: Row) {
        const share = number(b.share_pct, 'Your share') ?? 100, rate = number(b.interest_rate, 'Interest rate'), name = words(b.name, 'The name'), wrapper = String(b.wrapper ?? '').trim() || null
        if (!ACCOUNT_GROUPS.includes(b.grp) || !(share > 0 && share <= 100)) throw new Error('Check the type and your share (1 to 100).')
        if (b.id) {
            const old = db.one(con, 'SELECT * FROM accounts WHERE id=:id', { id: b.id }), balance = number(b.balance, 'Balance')
            if (!old) throw new Error('No such account.')
            db.run(con, 'UPDATE accounts SET name=:name,grp=:grp,wrapper=:wrapper,share_pct=:share_pct,interest_rate=:interest_rate,included=:included,edited=1 WHERE id=:id', {
                name,
                grp: b.grp,
                wrapper,
                share_pct: share,
                interest_rate: rate,
                included: b.included === false ? 0 : 1,
                id: old.id,
            })
            if (old.source === 'manual' && balance != null && balance !== old.balance) db.run(con, 'UPDATE accounts SET balance=:balance,as_of=:as_of WHERE id=:id', {
                balance,
                as_of: db.now(),
                id: old.id,
            })
            return saved({ id: old.id as number })
        }
        const id = db.upsertAccount(con, {
            source: 'manual',
            external_id: randomUUID().replaceAll('-', ''),
            name,
            institution: b.institution || null,
            grp: b.grp,
            wrapper,
            balance: needed(b.balance, 'Balance'),
            currency: places.CURRENCIES.includes(b.currency) ? b.currency : db.settings(con).currency,
        })
        db.run(con, 'UPDATE accounts SET share_pct=:share_pct,interest_rate=:interest_rate WHERE id=:id', {
            share_pct: share,
            interest_rate: rate,
            id,
        })
        return saved({ id })
    }

    function lookupOf(b: Row): string | null {
        const keep: Row = {}
        for (const k of ['card_id', 'variant', 'year', 'make', 'model', 'km']) if (!empty(b[k])) keep[k] = String(b[k]).trim()
        for (const k of ['year', 'km']) if (k in keep) keep[k] = Math.trunc(needed(String(keep[k]).replace(/[\s,]/g, ''), k === 'km' ? 'The distance' : 'The year'))
        return Object.keys(keep).length ? JSON.stringify(keep) : null
    }

    function savePhysicalAsset(b: Row) {
        const name = words(b.name, 'The name'), details = b.details || null, paid = number(b.purchase_price, 'Price paid'), rate = number(b.yearly_change_pct, 'Change per year'), lookup = lookupOf(b)
        if (b.purchase_date) money.checkDay(b.purchase_date)
        if (!b.id) {
            const id = money.addPhysicalAsset(con, {
                name,
                category: b.category,
                value: needed(b.value, 'What it is worth'),
                details,
                purchase_price: paid,
                purchase_date: b.purchase_date || null,
                yearly_change_pct: rate,
            })
            db.run(con, 'UPDATE physical_assets SET lookup=:lookup WHERE id=:id', {
                lookup,
                id,
            })
            if (!ctx.demo && b.category !== 'home') requestPrices(id)
            return saved({ id })
        }
        const old = db.one(con, 'SELECT * FROM physical_assets WHERE id=:id', { id: b.id }), value = number(b.value, 'What it is worth')
        if (!old) throw new Error('No such item.')
        if (rate != null && rate <= -100) throw new Error('Yearly change must be above -100%.')
        // Changed details deserve a fresh try, and make a parked price meaningless.
        db.run(con, 'UPDATE physical_assets SET name=:name,details=:details,purchase_price=:purchase_price,purchase_date=:purchase_date,yearly_change_pct=:yearly_change_pct,lookup=:lookup,last_message=NULL,pending=NULL WHERE id=:id', {
            name,
            details,
            purchase_price: paid,
            purchase_date: b.purchase_date || null,
            yearly_change_pct: rate ?? old.yearly_change_pct,
            lookup,
            id: old.id,
        })
        if (value != null && Math.abs(value - money.r2(money.physicalAssetValue(old))) > 0.005) money.recordValuation(con, old.id, value, 'Typed in by you')
        return saved({ id: old.id as number })
    }

    async function saveSettings(b: Row) {
        if (b.currency && !db.settings(con).fx) await connectors.refreshFx(con)
        db.tx(con, () => {
            for (const [k, v] of Object.entries(b)) {
                if (k in CHOICES) {
                    if (!CHOICES[k].includes(v)) throw new Error(`Unknown ${k}.`)
                    if (k === 'currency') money.changeCurrency(con, v)
                    else db.setSetting(con, k, v || null)
                } else if (SWITCHES.includes(k)) db.setSetting(con, k, !!v)
                else if (k === 'region') db.setSetting(con, k, String(v).trim().slice(0, 80))
                else if (k === 'overrides') { // only what changed: null removes a category, an empty value goes back to the default
                    const all: Row = { ...db.settings(con).overrides }
                    for (const [c, own] of Object.entries(v as Record<string, Row | null>)) {
                        if (!Object.hasOwn(money.CATEGORIES, c)) throw new Error('Unknown category.')
                        if (!own) { delete all[c]; continue }
                        all[c] = { ...all[c] }
                        for (const [key, n] of Object.entries(own)) {
                            if (!(money.OVERRIDABLE as readonly string[]).includes(key)) throw new Error('Unknown setting.')
                            if (empty(n)) delete all[c][key]
                            else all[c][key] = limited(key, n)
                        }
                    }
                    db.setSetting(con, k, all)
                } else if (!(k in LIMITS)) throw new Error('Unknown setting.')
                else if (empty(v)) db.setSetting(con, k, db.DEFAULTS[k])
                else db.setSetting(con, k, limited(k, v))
            }
            if ('ai' in b || 'model' in b) { db.setSetting(con, 'model_fit', null); ai.forget(); db.run(con, 'UPDATE physical_assets SET last_try=NULL WHERE last_message IS NOT NULL') }
        })
        return saved({})
    }

    async function connect(b: Row) {
        realOnly()
        if (b.kind === 'snaptrade') { ctx.openLink((await connectors.snaptradeLink()).url); return {} }
        const d = await connectors.plaidLink(con, b.item)
        ctx.openLink(d.url)
        void (async () => { // the user signs in on Plaid's page; ask now and then whether they are done
            for (let i = 0; i < 200; i++) {
                await new Promise(r => setTimeout(r, 6000))
                try {
                    if (await connectors.plaidFinish(con, d.link_token, d.item)) { money.snapshot(con); ctx.changed('Connected.'); return }
                } catch (e) { ctx.changed((e as Error).message); return }
            }
        })()
        return {}
    }

    async function saveKeys(b: Row) {
        realOnly()
        if (b.kind === 'coinbase') {
            await connectors.saveCoinbaseKey(con, b.key !== undefined ? words(b.key, 'The key JSON') : {
                id: words(b.id, 'The API key ID'),
                secret: words(b.secret, 'The API key secret'),
            })
            return sync()
        }
        if (b.kind === 'tavily' || b.kind === 'marketcheck') {
            saveSecret(b.kind + '_key', words(b.key, 'The key'))
            db.run(con, 'UPDATE physical_assets SET last_try=NULL, last_message=NULL WHERE last_message IS NOT NULL') // retry failed lookups
        } else if (b.kind === 'plaid' || b.kind === 'snaptrade') {
            const id = words(b.id, 'The client ID'), secret = words(b.secret, 'The secret')
            saveSecret(b.kind + '_client_id', id)
            saveSecret(b.kind === 'plaid' ? 'plaid_secret' : 'snaptrade_consumer_key', secret)
        } else throw new Error('Unknown key.')
        ctx.changed()
        return {}
    }

    const actions = {
        transactions: () => money.markedTransactions(con, `${new Date().getFullYear() - 2}-01-01`).reverse()
            .map(({ id, date, activity_date, description, mine, category, account, account_id, own_move }) =>
                ({
                    id,
                    date: activity_date ?? date,
                    description,
                    mine,
                    category,
                    account,
                    account_id,
                    own_move,
                }))
            .sort((a, b) => b.date.localeCompare(a.date)),
        saveGoal: (b: Row) => saved(money.saveGoal(con, {
            id: b.id,
            name: words(b.name, 'The name'),
            target: needed(b.target, 'The amount'),
            target_date: words(b.target_date, 'The date'),
            monthly: number(b.monthly, 'Monthly amount') ?? 0,
            saved: number(b.saved, 'Saved so far') ?? 0,
            account_id: b.account_id ? Number(b.account_id) : null,
            return_pct: number(b.return_pct, 'Growth') ?? 2.5,
        })),
        remove(b: Row) {
            if (!['accounts', 'physical_assets', 'goals'].includes(b.table)) throw new Error('Unknown.')
            if (b.table === 'accounts') {
                const a = db.one(con, 'SELECT source, gone FROM accounts WHERE id=:id', { id: b.id })
                if (a && !['manual', 'file'].includes(a.source) && !a.gone) throw new Error('This account comes from a connection and would return. Turn off "Count it in my net worth" instead.')
            }
            db.run(con, `DELETE FROM ${b.table} WHERE id=:id`, { id: b.id })
            return saved({})
        },
        importFiles: (files: {
            name: string;
            data: Uint8Array
        }[]) => saved(files.map(f => importFile(con, f.name, f.data))),
        async disconnect(b: Row) { realOnly(); await connectors.disconnect(con, b.id); return saved({}) },
        checkPrices(b: Row) {
            realOnly()
            if (checking) throw new Error('Prices are already being checked.')
            requestPrices(b.id == null ? undefined : Number(b.id))
            return {}
        },
        answerPending(b: Row) {
            const a = db.one(con, 'SELECT * FROM physical_assets WHERE id=:id', { id: b.id })
            if (!a?.pending) throw new Error('There is nothing waiting for this item.')
            if (b.use) prices.accept(con, a.id, JSON.parse(a.pending))
            else { // keep the old value and look again at the usual interval
                money.recordValuation(con, a.id, money.r2(money.physicalAssetValue(a)), 'You kept your own value')
                db.run(con, 'UPDATE physical_assets SET pending=NULL, last_message=NULL WHERE id=:id', { id: a.id })
            }
            return saved({})
        },
        findCards: (b: Row) => { realOnly(); return prices.findCards(String(b.text ?? '')) },
        aiStatus: (b?: Row) => ai.status(con, !!b?.fresh),
        aiDownload(b: Row) { realOnly(); void ai.download(con, b.into === 'ollama' ? 'ollama' : 'builtin').then(() => ctx.changed()); return {} },
        setAutostart(b: Row) { realOnly(); ctx.autostart.set(!!b.on); ctx.changed(); return {} },
        claudeConfig() {
            const config = ctx.claudeConfig()
            const { command, args } = config.mcpServers['ush-finance']
            const terminal = `claude mcp add --scope user ush-finance -e ELECTRON_RUN_AS_NODE=1 -- ${[command, ...args].map(a => `"${a}"`).join(' ')}`
            return {
                json: JSON.stringify(config, null, 2),
                terminal,
            }
        },
        copySetup(kind: 'json' | 'terminal') {
            if (kind !== 'json' && kind !== 'terminal') throw new Error('Unknown setup format.')
            return ctx.copy(actions.claudeConfig()[kind])
        },
    }

    /** Runs hourly. Prices of physical assets are looked up when old; banks only if the user turned on the daily refresh. */
    async function background() {
        if (ctx.demo) return
        const s = db.settings(con), age = s.last_sync ? Date.now() - Date.parse(s.last_sync) : Infinity
        if (s.auto_refresh && age > 24 * 3600e3 && db.one(con, 'SELECT id FROM connections LIMIT 1')) try { await sync() } catch { /* the connection shows its own problem */ }
        if (s.auto_prices) try { await checkPrices() } catch { /* each item keeps its own message */ }
    }
    const handlers = {
        state: command(state),
        sync: command(sync),
        connect: command(connect),
        saveKeys: command(saveKeys),
        saveAccount: command(saveAccount),
        savePhysicalAsset: command(savePhysicalAsset),
        saveSettings: command(saveSettings),
        transactions: command(actions.transactions),
        saveGoal: command(actions.saveGoal),
        remove: command(actions.remove),
        importFiles: command(actions.importFiles),
        disconnect: command(actions.disconnect),
        checkPrices: command(actions.checkPrices),
        answerPending: command(actions.answerPending),
        findCards: command(actions.findCards),
        aiStatus: command(actions.aiStatus),
        aiDownload: command(actions.aiDownload),
        setAutostart: command(actions.setAutostart),
        claudeConfig: command(actions.claudeConfig),
        copySetup: command(actions.copySetup),
    }
    return {
        handlers,
        background: command(background),
    }
}
export type Handlers = ReturnType<typeof createApi>['handlers']
export type Value<K extends keyof Handlers> = ReturnType<Handlers[K]> extends ResultAsync<infer T, string> ? T : never
export type State = Value<'state'>
export type AiStatus = Value<'aiStatus'>
