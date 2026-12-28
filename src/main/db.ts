/** Local storage. Everything lives in one SQLite file in the user's home folder. */
import { existsSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3-multiple-ciphers'
import { Result } from 'neverthrow'
import { message } from './errors'
import { unlock } from './encryption'

export type Con = Database.Database
export type Row = Record<string, any>
type Params = Record<string, string | number | bigint | null | Uint8Array>

export function defaultData(home: string) {
    const current = join(home, 'ush-finance-data')
    const legacy = join(home, 'NetWorthData')
    if (existsSync(join(current, 'ush-finance.db'))) return current
    return existsSync(join(legacy, 'networth.db')) ? legacy : current
}

export const paths = { data: process.env.USH_FINANCE_HOME || process.env.NETWORTH_HOME || defaultData(homedir()) }

// Keep existing databases and their SQLite sidecar files together.
export function databasePath() {
    const current = join(paths.data, 'ush-finance.db')
    const legacy = join(paths.data, 'networth.db')
    return existsSync(current) || !existsSync(legacy) ? current : legacy
}

const migrations = import.meta.glob<string>('./migrations/*.sql', {
    eager: true,
    query: '?raw',
    import: 'default',
})

function migrate(con: Con) {
    tx(con, () => {
        con.exec(migrations['./migrations/000_migrations.sql'])
        const applied = new Set(rows(con, 'SELECT name FROM migrations').map(r => r.name))
        for (const path of Object.keys(migrations).sort()) {
            const name = path.split('/').pop()!
            if (name === '000_migrations.sql' || applied.has(name)) continue
            // Pre-migration databases may already have some or all of these columns.
            const legacy = /^00[2-5]_assets_(.+)\.sql$/.exec(name)
            if (!legacy || !rows(con, 'PRAGMA table_info(assets)').some(r => r.name === legacy[1]))
                con.exec(migrations[path])
            run(con, 'INSERT INTO migrations VALUES (:name)', { name })
        }
    })
}

/** Planning assumptions and preferences. All of them can be edited in the app. */
export const DEFAULTS: Row = {
    birth_year: null,
    retirement_age: 65,
    retirement_income_yearly: null, // wanted, before tax, in today's dollars
    pensions_yearly: 0, // QPP + OAS + employer pension, today's dollars
    retirement_monthly: 0,
    return_pct: 5,
    volatility_pct: 10,
    inflation_pct: 2.1,
    withdrawal_pct: 4,
    fx: null,
    last_sync: null,
    auto_refresh: false, // off: banks are asked only when the user presses Refresh
    country: 'CA',
    region: '',
    currency: 'CAD',
    distance: null, // km or miles; null = usual for the country
    count_physical_assets: true,
    auto_prices: true,
    confirm_pct: 50, // a bigger price change than this waits for the user
    days_between_checks: 30,
    theme: 'auto',
    hide_amounts: false,
    asking_discount_pct: 10,
    overrides: {}, // per category: { car: { days_between_checks: 90, asking_discount_pct: 5 } }, see money.settingFor
    ai: 'auto', // auto | claude | codex | ollama | builtin
    model: null, // local model; null = chosen from the graphics card
    model_fit: null,
}

const pad = (n: number) => String(n).padStart(2, '0')
export const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const today = () => isoDay(new Date())
export const now = () => new Date().toISOString().slice(0, 19) + '+00:00'

export const connect = Result.fromThrowable((path?: string): Con => {
    if (!path) {
        mkdirSync(paths.data, {
            recursive: true,
            mode: 0o700,
        })
        path = databasePath()
    }
    const con = new Database(path, { timeout: 20000 })
    try {
        if (path !== ':memory:') unlock(con, path)
        con.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;')
        migrate(con)
        return con
    } catch (error) {
        con.close()
        throw error
    }
}, message)

/** Returns a check that says whether another program, such as the MCP server, saved something since the last call. Our own changes don't count. */
export function outsideChanges(con: Con) {
    const version = () => one(con, 'PRAGMA data_version')!.data_version as number
    let seen = version()
    return () => { const v = version(), changed = v !== seen; seen = v; return changed }
}

export const rows = (con: Con, sql: string, params: Params = {}) =>
    con.prepare<Params, Row>(sql).all(params)

export const one = (con: Con, sql: string, params: Params = {}) =>
    con.prepare<Params, Row>(sql).get(params) ?? null

export function run(con: Con, sql: string, params: Params = {}) {
    const r = con.prepare(sql).run(params)
    return {
        changes: r.changes,
        id: Number(r.lastInsertRowid),
    }
}

export function tx<T>(con: Con, work: () => T): T {
    return con.inTransaction ? work() : con.transaction(work).immediate()
}

export function settings(con: Con): Row {
    const out: Row = { ...DEFAULTS }
    for (const r of rows(con, 'SELECT * FROM settings')) out[r.key] = JSON.parse(r.value)
    return out
}

export function setSetting(con: Con, key: string, value: unknown) {
    if (!(key in DEFAULTS)) throw new Error(`Unknown setting: ${key}`)
    run(con, 'INSERT INTO settings VALUES(:key,:value) ON CONFLICT(key) DO UPDATE SET value=excluded.value', {
        key,
        value: JSON.stringify(value),
    })
}

export interface Synced {
    source: string;
    external_id: string;
    name: string;
    institution?: string | null;
    grp: string;
    balance: number
    as_of?: string;
    connection?: string | null;
    wrapper?: string | null;
    currency?: string
}

/** Insert or refresh a synced account. A name or group the user changed is kept. */
export function upsertAccount(con: Con, a: Synced): number {
    run(con, `INSERT INTO accounts(source,connection,external_id,name,institution,grp,wrapper,currency,balance,as_of)
      VALUES(:source,:connection,:external_id,:name,:institution,:grp,:wrapper,:currency,:balance,:as_of)
      ON CONFLICT(source,external_id) DO UPDATE SET
        connection=excluded.connection, currency=excluded.currency, balance=excluded.balance, as_of=excluded.as_of, gone=0,
        name=CASE WHEN edited THEN name ELSE excluded.name END,
        grp=CASE WHEN edited THEN grp ELSE excluded.grp END,
        wrapper=CASE WHEN edited THEN wrapper ELSE excluded.wrapper END`, {
            source: a.source,
            connection: a.connection ?? null,
            external_id: a.external_id,
            name: a.name,
            institution: a.institution ?? null,
            grp: a.grp,
            wrapper: a.wrapper ?? null,
            currency: a.currency ?? 'CAD',
            balance: a.balance,
            as_of: a.as_of ?? now(),
        })
    return one(con, 'SELECT id FROM accounts WHERE source=:source AND external_id=:external_id', {
        source: a.source,
        external_id: a.external_id,
    })!.id
}

/** After a healthy sync, accounts the bank no longer returns stop counting. */
export function markGone(con: Con, source: string, connection: string, seen: Set<string>) {
    for (const r of rows(con, 'SELECT id, external_id FROM accounts WHERE source=:source AND connection=:connection', {
        source,
        connection,
    }))
        if (!seen.has(r.external_id)) run(con, 'UPDATE accounts SET gone=1 WHERE id=:id', { id: r.id })
}
