/** Made-up numbers, so the app can be tried before connecting anything. */
import { Result } from 'neverthrow'
import { message } from '../errors'
import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import * as db from '../db'
import * as money from '../finance/money'

export const build = () => Result.fromThrowable(paths, message)()
    .andThen(() => db.connect())
    .andThen(Result.fromThrowable(seed, message))

function seed(con: db.Con) {
    const rand = money.seeded(3), uniform = (a: number, b: number) => a + (b - a) * rand(), ids: Record<string, number> = {}
    const [y, m, d] = db.today().split('-').map(Number), day = (n: number) => db.isoDay(new Date(y, m - 1, d + n))
    db.tx(con, () => {
        db.setSetting(con, 'fx', {
            date: db.today(),
            rates: {
                USD: '0.72',
                EUR: '0.62',
            },
        })
        for (const [name, institution, grp, wrapper, balance, rate] of [
            ['Chequing', 'Desjardins', 'cash', null, 4210.55, null], ['Savings', 'Desjardins', 'cash', null, 12800, null], ['Visa', 'Desjardins', 'debt', null, 1935.2, 20.9], ['Car loan', 'Desjardins', 'debt', null, 9400, 6.9],
            ['TFSA', 'Wealthsimple', 'investments', 'TFSA', 18450, null], ['Coinbase', 'Coinbase', 'crypto', null, 5320, null], ['Work retirement plan', 'Employer', 'retirement', 'RRSP', 31200, null],] as [string, string, string, string | null, number, number | null][]) {
            ids[name] = db.upsertAccount(con, {
                source: 'manual',
                external_id: name,
                name,
                institution,
                grp,
                wrapper,
                balance,
            })
            db.run(con, 'UPDATE accounts SET interest_rate=:interest_rate WHERE id=:id', {
                interest_rate: rate,
                id: ids[name],
            })
        }
        for (const [acc, symbol, name, units, price] of [['TFSA', 'XEQT', 'All-in-one equity ETF', 380, 40], ['TFSA', 'CASH', 'Savings ETF', 65, 50], ['Coinbase', 'BTC', 'Bitcoin', 0.032, 125000], ['Coinbase', 'ETH', 'Ethereum', 0.3, 4400]] as [string, string, string, number, number][])
            db.run(con, "INSERT INTO holdings(account_id,symbol,name,units,price,currency) VALUES(:account_id,:symbol,:name,:units,:price,'CAD')", {
                account_id: ids[acc],
                symbol,
                name,
                units,
                price,
            })
        let n = 0
        const tx = (when: Date, description: string, amount: number, category: string, account = 'Chequing') => {
            n++
            if (db.isoDay(when) <= db.today()) db.run(con, 'INSERT INTO transactions(account_id,external_id,date,description,amount,category) VALUES(:account_id,:external_id,:date,:description,:amount,:category)', {
                account_id: ids[account],
                external_id: String(n),
                date: db.isoDay(when),
                description,
                amount: money.r2(amount),
                category,
            })
        }
        for (let i = 6; i >= 0; i--) {
            const on = (k: number) => new Date(y, m - 1 - i, k)
            for (const k of [1, 15]) tx(on(k), 'Payroll', 2350, 'Income')
            tx(on(2), 'Rent', -1350, 'Rent and utilities')
            tx(on(5), 'Car loan payment', -310, 'Loan payments')
            tx(on(9), 'Hydro and internet', -uniform(140, 190), 'Rent and utilities')
            tx(on(16), 'Transfer to savings', -400, 'Transfer out')
            tx(on(16), 'Transfer from chequing', 400, 'Transfer in', 'Savings')
            for (const k of [3, 10, 17, 24]) { tx(on(k), 'Groceries', -uniform(95, 160), 'Food and drink'); tx(on(k), 'Restaurant', -uniform(35, 80), 'Food and drink', 'Visa') }
            tx(on(12), 'Transit pass', -104.5, 'Transportation')
            tx(on(20), 'Online shopping', -uniform(80, 260), 'General merchandise', 'Visa')
        }
        const value = (id: number, back: number, v: number, lo: number, hi: number) => db.run(con, "INSERT INTO valuations(physical_asset_id,date,value,low,high,source) VALUES(:physical_asset_id,:date,:value,:low,:high,'Made-up example')", {
            physical_asset_id: id,
            date: day(-back),
            value: v,
            low: lo,
            high: hi,
        })
        value(money.addPhysicalAsset(con, {
            name: '2021 Mazda3',
            category: 'car',
            value: 17500,
            details: 'GS, 68,000 km, good condition',
            purchase_price: 27000,
            purchase_date: '2021-06-10',
            valued_on: day(-120),
        }), 120, 17500, 16200, 18900)
        const tv = money.addPhysicalAsset(con, {
            name: '65" OLED TV',
            category: 'electronics',
            value: 1100,
            details: 'LG C3 65 inch',
            purchase_price: 2400,
            purchase_date: '2023-11-24',
            valued_on: day(-30),
        })
        value(tv, 30, 1100, 950, 1250)
        db.run(con, 'UPDATE physical_assets SET pending=:pending WHERE id=:id', {
            pending: JSON.stringify({
                value: 620,
                low: 540,
                high: 700,
                count: 7,
                source: '7 used prices (made-up example)',
            }),
            id: tv,
        })
        value(money.addPhysicalAsset(con, {
            name: 'LEGO sets',
            category: 'lego',
            value: 640,
            details: '75192 opened, complete with box',
            purchase_price: 850,
            purchase_date: '2022-05-04',
            valued_on: day(-12),
        }), 12, 640, 560, 720)
        money.saveGoal(con, {
            name: 'Japan trip',
            target: 9000,
            target_date: day(540),
            monthly: 250,
            saved: 2600,
        })
        money.saveGoal(con, {
            name: 'House down payment',
            target: 60000,
            target_date: day(1825),
            monthly: 600,
            account_id: ids.Savings,
        })
        for (const [k, v] of Object.entries({
            birth_year: y - 36,
            retirement_income_yearly: 55000,
            pensions_yearly: 20000,
            retirement_monthly: 500,
            last_sync: db.now(),
        })) db.setSetting(con, k, v)
        const net = money.netWorth(con)
        for (let i = 60; i > 0; i--) {
            const f = 1 - i * 0.0065 + uniform(-0.01, 0.01), g = Object.fromEntries(Object.entries(net.by_group).map(([k, v]) => [k, money.r2(v * f)])), debts = money.r2(net.debts * (1 + i * 0.012))
            db.run(con, 'INSERT INTO snapshots VALUES(:date,:data)', {
                date: day(-7 * i),
                data: JSON.stringify({
                    net_worth: money.r2(Object.values(g).reduce((a, b) => a + b, 0) - debts),
                    debts,
                    ...g,
                }),
            })
        }
        money.snapshot(con)
    })
    return con
}

/** Kept apart from the real numbers, and started over each time. */
function paths() {
    db.paths.data = join(db.paths.data, 'demo')
    mkdirSync(db.paths.data, { recursive: true })
    const database = db.databasePath()
    for (const end of ['', '-wal', '-shm']) rmSync(database + end, { force: true })
}
