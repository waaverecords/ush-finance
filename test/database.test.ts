import { mkdirSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { beforeEach, expect, test } from 'vitest'
import { connect, databasePath, defaultData, one, paths, rows, run, setSetting, settings } from '../src/main/db'
import { useStore } from '../src/main/secrets'

let file: string
let key: string | null
beforeEach(() => {
    file = join(mkdtempSync(join(tmpdir(), 'ush-finance-test-')), 'test.db')
    key = null
    useStore({
        get: () => key,
        set: (_, value) => { key = value },
        drop: () => { key = null },
    })
})

test('a migrated database takes precedence over the retained original', () => {
    const home = dirname(file), current = join(home, 'ush-finance-data'), legacy = join(home, 'NetWorthData')
    expect(defaultData(home)).toBe(current)
    mkdirSync(legacy)
    connect(join(legacy, 'networth.db'))._unsafeUnwrap().close()
    expect(defaultData(home)).toBe(legacy)
    mkdirSync(current)
    expect(defaultData(home)).toBe(legacy)
    connect(join(current, 'ush-finance.db'))._unsafeUnwrap().close()
    expect(defaultData(home)).toBe(current)
})

test('new installs use ush-finance.db and existing installs reopen their encrypted database', () => {
    const original = paths.data
    paths.data = dirname(file)
    try {
        expect(databasePath()).toBe(join(paths.data, 'ush-finance.db'))
        const old = connect(join(paths.data, 'networth.db'))._unsafeUnwrap()
        setSetting(old, 'region', 'ON')
        old.close()
        const reopened = connect()._unsafeUnwrap()
        try {
            expect(settings(reopened).region).toBe('ON')
        } finally {
            reopened.close()
        }
    } finally {
        paths.data = original
    }
})

test('encrypted database and WAL protect saved values and reopen with the same key', () => {
    const con = connect(file)._unsafeUnwrap()
    setSetting(con, 'region', 'private-marker')
    for (const path of [file, file + '-wal']) expect(readFileSync(path).includes('private-marker')).toBe(false)
    con.close()
    expect(readFileSync(file).includes('private-marker')).toBe(false)
    const plain = new DatabaseSync(file, { readOnly: true })
    expect(() => plain.prepare('SELECT * FROM settings').all()).toThrow()
    plain.close()
    const saved = key
    key = null
    expect(connect(file)._unsafeUnwrapErr()).toMatch(/missing/)
    expect(key).toBeNull()
    key = '0'.repeat(64)
    expect(connect(file).isErr()).toBe(true)
    key = saved
    const reopened = connect(file)._unsafeUnwrap()
    expect(settings(reopened).region).toBe('private-marker')
    reopened.close()
})

test('partial legacy schema upgrades once and preserves existing columns and data', () => {
    const old = new DatabaseSync(file)
    old.exec("PRAGMA journal_mode=WAL; CREATE TABLE assets(id INTEGER PRIMARY KEY, lookup TEXT); INSERT INTO assets VALUES(1,'legacy-marker')")
    old.close()
    for (let i = 0; i < 2; i++) {
        const con = connect(file)._unsafeUnwrap()
        expect(one(con, 'SELECT lookup FROM physical_assets')?.lookup).toBe('legacy-marker')
        expect(rows(con, 'PRAGMA table_info(physical_assets)').map(r => r.name)).toEqual(expect.arrayContaining(['lookup', 'last_try', 'last_message', 'pending']))
        expect(one(con, 'PRAGMA integrity_check')?.integrity_check).toBe('ok')
        expect(rows(con, 'SELECT name FROM migrations').length).toBeGreaterThanOrEqual(5)
        con.close()
        expect(readFileSync(file).includes('legacy-marker')).toBe(false)
    }
})

test('a database from before the rename keeps its physical assets, prices, history and setting', () => {
    const old = new DatabaseSync(file), folder = join(__dirname, '../src/main/migrations')
    for (const name of readdirSync(folder).sort().filter(n => n < '007')) {
        old.exec(readFileSync(join(folder, name), 'utf8'))
        if (name !== '000_migrations.sql') old.prepare('INSERT INTO migrations VALUES(?)').run(name)
    }
    old.exec(`INSERT INTO assets(id,name,category,value,valued_on,yearly_change_pct,recheck_days) VALUES(4,'Car','car',9000,'2026-01-01',-15,30);
        INSERT INTO valuations(asset_id,date,value,source) VALUES(4,'2026-01-01',9000,'x');
        INSERT INTO settings VALUES('count_things','false');
        INSERT INTO snapshots VALUES('2026-01-01','{"net_worth":150.25,"cash":100,"things":50.25}'),('2026-01-02','{"net_worth":7}')`)
    old.close()
    for (let i = 0; i < 2; i++) {
        const con = connect(file)._unsafeUnwrap()
        expect(settings(con).count_physical_assets).toBe(false)
        expect(settings(con)).not.toHaveProperty('count_things')
        expect(one(con, 'SELECT p.name, v.value FROM physical_assets p JOIN valuations v ON v.physical_asset_id=p.id')).toEqual({
            name: 'Car',
            value: 9000,
        })
        expect(rows(con, 'SELECT data FROM snapshots ORDER BY date').map(r => JSON.parse(r.data))).toEqual([
            {
                net_worth: 150.25,
                cash: 100,
                physical_assets: 50.25,
            },
            { net_worth: 7 },
        ])
        if (i) {
            run(con, 'DELETE FROM physical_assets')
            expect(rows(con, 'SELECT * FROM valuations')).toEqual([])
        }
        con.close()
    }
})

test('upgrading drops goals and the retirement plan, and keeps the account a goal used', () => {
    const old = new DatabaseSync(file), folder = join(__dirname, '../src/main/migrations')
    for (const name of readdirSync(folder).sort().filter(n => n < '008')) {
        old.exec(readFileSync(join(folder, name), 'utf8'))
        if (name !== '000_migrations.sql') old.prepare('INSERT INTO migrations VALUES(?)').run(name)
    }
    old.exec(`INSERT INTO accounts(id,source,external_id,name,grp,balance,as_of) VALUES(3,'manual','s','Savings','cash',500,'2026-01-01');
        INSERT INTO goals(name,target,target_date,account_id) VALUES('Trip',9000,'2028-01-01',3);
        INSERT INTO settings VALUES('birth_year','1990'),('retirement_monthly','500'),('return_pct','6'),('region','"QC"')`)
    old.close()
    const con = connect(file)._unsafeUnwrap()
    expect(rows(con, "SELECT name FROM sqlite_master WHERE name='goals'")).toEqual([])
    expect(rows(con, 'SELECT key FROM settings')).toEqual([{ key: 'region' }])
    expect(one(con, 'SELECT name, balance FROM accounts')).toEqual({
        name: 'Savings',
        balance: 500,
    })
    con.close()
})

test('failed key storage leaves a legacy file readable', () => {
    const old = new DatabaseSync(file)
    old.exec('CREATE TABLE assets(id INTEGER PRIMARY KEY)')
    old.close()
    useStore({
        get: () => null,
        set() {},
        drop() {},
    })
    expect(connect(file)._unsafeUnwrapErr()).toMatch(/save the database key/)
    expect(readFileSync(file).includes('SQLite format 3')).toBe(true)
})
