import { err, ok } from 'neverthrow'
/** All the arithmetic, so that an LLM never has to do sums itself. */
import * as db from '../db'
import type { Con, Row } from '../db'

export const GROUPS = ['cash', 'investments', 'retirement', 'crypto', 'physical_assets']

/** Rule-of-thumb yearly change, in %. Each physical asset can override it. */
export const CATEGORIES: Record<string, number> = {
    car: -15,
    electronics: -25,
    furniture: -15,
    lego: 0,
    'trading cards': 0,
    'jewelry or watch': 0,
    home: 0,
    other: -10,
}

/** Settings that a category can have its own value for. */
export const OVERRIDABLE = ['days_between_checks', 'asking_discount_pct'] as const
export const settingFor = (s: Row, category: string, key: (typeof OVERRIDABLE)[number]): number => s.overrides[category]?.[key] ?? s[key]

/** The question can't be answered until the user fills something in. */
export class NeedsInput extends Error {}

export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
const DAY = 864e5
export const dayMs = (d: string) => Date.parse(d.slice(0, 10) + 'T00:00:00Z')
export const daysBetween = (a: string, b: string) => Math.round((dayMs(b) - dayMs(a)) / DAY)
export const yearsBetween = (a: string, b: string) => daysBetween(a, b) / 365.25

/** A real calendar day, or a clear error. */
export function checkDay(d: string): string {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(dayMs(d)) || new Date(dayMs(d)).toISOString().slice(0, 10) !== d)
        throw new Error('Dates look like 2027-06-30.')
    return d
}

/** fx.rates holds how many units of a currency one CAD buys. null when a rate is missing. */
export function convert(amount: number, source: string, target: string, fx: Row | null): number | null {
    if (source === target) return amount
    const rate = (c: string) => (c === 'CAD' ? 1 : Number(fx?.rates?.[c] ?? 0))
    const a = rate(source), b = rate(target)
    return a > 0 && b > 0 ? (amount / a) * b : null
}

/** Show and type everything in another currency. Amounts already typed in, and past net worth, move at today's rate. */
export function changeCurrency(con: Con, next: string) {
    const s = db.settings(con)
    if (s.currency === next) return
    const f = convert(1, s.currency, next, s.fx)
    if (f == null) throw new NeedsInput('Exchange rates are not loaded yet. Press Refresh first.')
    db.tx(con, () => {
        db.run(con, 'UPDATE physical_assets SET value=value*:factor, purchase_price=purchase_price*:factor', { factor: f })
        db.run(con, 'UPDATE valuations SET value=value*:factor, low=low*:factor, high=high*:factor', { factor: f })
        for (const a of db.rows(con, 'SELECT id, pending FROM physical_assets WHERE pending IS NOT NULL')) {
            const p = JSON.parse(a.pending)
            for (const k of ['value', 'low', 'high']) if (p[k] != null) p[k] *= f
            db.run(con, 'UPDATE physical_assets SET pending=:pending WHERE id=:id', {
                pending: JSON.stringify(p),
                id: a.id,
            })
        }
        db.run(con, 'UPDATE goals SET target=target*:factor, saved=saved*:factor, monthly=monthly*:factor', { factor: f })
        for (const k of ['retirement_income_yearly', 'pensions_yearly', 'retirement_monthly']) if (s[k]) db.setSetting(con, k, r2(s[k] * f))
        for (const r of db.rows(con, 'SELECT * FROM snapshots')) {
            const data = Object.fromEntries(Object.entries(JSON.parse(r.data)).map(([k, v]) => [k, r2((v as number) * f)]))
            db.run(con, 'UPDATE snapshots SET data=:data WHERE date=:date', {
                data: JSON.stringify(data),
                date: r.date,
            })
        }
        db.setSetting(con, 'currency', next)
    })
}

/** Last checked value, drifted by the physical asset's yearly change since that check. */
export function physicalAssetValue(a: Row, on = db.today()): number {
    return a.value * (1 + a.yearly_change_pct / 100) ** Math.max(0, yearsBetween(a.valued_on, on))
}

export function listPhysicalAssets(con: Con): Row[] {
    const s = db.settings(con)
    return db.rows(con, 'SELECT * FROM physical_assets ORDER BY name').map(a => {
        const age = daysBetween(a.valued_on, db.today()), recheck_days = settingFor(s, a.category, 'days_between_checks')
        const checks = db.rows(con, 'SELECT date,value,low,high,source,note FROM valuations WHERE physical_asset_id=:physical_asset_id ORDER BY date DESC, id DESC', { physical_asset_id: a.id })
        return {
            ...a,
            recheck_days,
            pending: JSON.parse(a.pending ?? 'null'),
            lookup: JSON.parse(a.lookup ?? '{}'),
            current_value: r2(physicalAssetValue(a)),
            days_since_check: age,
            check_due: age >= recheck_days || !checks.length,
            checks,
        }
    })
}

export function listAccounts(con: Con): Row[] {
    const s = db.settings(con)
    return db.rows(con, 'SELECT * FROM accounts ORDER BY gone, grp, institution, name').map(a => {
        const mine = convert(a.balance, a.currency, s.currency, s.fx)
        return {
            ...a,
            my_value: mine == null ? null : r2((mine * a.share_pct) / 100),
            counted: !!(a.included && !a.gone && mine != null),
        }
    })
}

export function netWorth(con: Con) {
    const totals: Record<string, number> = Object.fromEntries(GROUPS.map(g => [g, 0]))
    const warnings: string[] = [], s = db.settings(con)
    let debts = 0
    for (const a of listAccounts(con)) {
        if (a.included && !a.gone && a.my_value == null) warnings.push(`${a.name} is in ${a.currency} and has no exchange rate yet, so it is not counted.`)
        if (!a.counted) continue
        if (a.grp === 'debt') debts += a.my_value
        else totals[a.grp] += a.my_value
        const age = daysBetween(a.as_of, db.today())
        if (age > 35) warnings.push(`${a.name} was last updated ${age} days ago.`)
    }
    if (s.count_physical_assets) for (const a of db.rows(con, 'SELECT * FROM physical_assets')) totals.physical_assets += physicalAssetValue(a)
    for (const name of ['Desjardins', 'Wealthsimple', 'Coinbase']) {
        const n = db.one(con, `SELECT COUNT(DISTINCT source) AS n FROM accounts WHERE included AND NOT gone AND source!='manual' AND institution LIKE :institution`, { institution: `%${name}%` })!.n
        if (n > 1) warnings.push(`${name} is connected in more than one way, so it may be counted twice. Disconnect one on the Connections page, or stop counting the extra accounts.`)
    }
    for (const c of db.rows(con, "SELECT * FROM connections WHERE status!='ok'")) warnings.push(`${c.name || c.kind}: ${c.message}`)
    const owned = Object.values(totals).reduce((a, b) => a + b, 0)
    return {
        date: db.today(),
        currency: s.currency as string,
        net_worth: r2(owned - debts),
        owned: r2(owned),
        debts: r2(debts),
        by_group: Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, r2(v)])),
        warnings,
    }
}

export function snapshot(con: Con) {
    const n = netWorth(con)
    if (n.owned || n.debts)
        db.run(con, 'INSERT INTO snapshots VALUES(:date,:data) ON CONFLICT(date) DO UPDATE SET data=excluded.data', {
            date: db.today(),
            data: JSON.stringify({
                net_worth: n.net_worth,
                debts: n.debts,
                ...n.by_group,
            }),
        })
}

export const history = (con: Con): Row[] =>
    db.rows(con, 'SELECT * FROM snapshots ORDER BY date').map(r => ({
        date: r.date,
        ...JSON.parse(r.data),
    }))

// ---------- cash flow ----------

/** Transactions since a day, in the user's currency, with moves between their own accounts marked. */
export function markedTransactions(con: Con, since: string): Row[] {
    const s = db.settings(con), tx: Row[] = []
    for (const t of db.rows(con, `SELECT t.*, a.currency, a.share_pct, a.name AS account FROM transactions t JOIN accounts a ON a.id=t.account_id
                                WHERE a.included=1 AND t.date>=:date ORDER BY t.date`, { date: since })) {
        const amount = convert(t.amount, t.currency, s.currency, s.fx)
        if (amount != null) tx.push({
            ...t,
            mine: (amount * t.share_pct) / 100,
            own_move: false,
        })
    }
    // An equal and opposite amount in another own account within 4 days is a transfer or card payment.
    const waiting = new Map<number, Row[]>()
    for (const t of tx) {
        const key = r2(Math.abs(t.amount)), list = waiting.get(key) ?? []
        const other = list.find(o => !o.own_move && o.account_id !== t.account_id && o.amount * t.amount < 0 && daysBetween(o.date, t.date) <= 4)
        if (other) t.own_move = other.own_move = true
        list.push(t)
        waiting.set(key, list)
    }
    return tx
}

/** Money in and out per calendar month. Moves between the user's own accounts cancel out. */
export function cashFlow(con: Con, months = 6) {
    const [y, m] = db.today().split('-').map(Number)
    const keys = Array.from({ length: months + 1 }, (_, i) => db.isoDay(new Date(y, m - 1 - (months - i), 1)).slice(0, 7))
    const tx = markedTransactions(con, keys[0] + '-01')
    const by = new Map(keys.map(k => [k, {
        month: k,
        in: 0,
        out: 0,
    },]))
    const full = new Set(keys.slice(0, -1)), cats = new Map<string, number>(), nowCats = new Map<string, number>() // the current month is not over
    let moved = 0
    for (const t of tx) {
        if (t.own_move) { moved += Math.abs(t.mine) / 2; continue }
        const k = t.date.slice(0, 7), month = by.get(k)
        if (!month) continue
        month[t.mine > 0 ? 'in' : 'out'] += Math.abs(t.mine)
        if (t.mine < 0) {
            const into = full.has(k) ? cats : nowCats, name = t.category || 'Uncategorized'
            into.set(name, (into.get(name) ?? 0) - t.mine)
        }
    }
    const have = [...new Set(tx.map(t => t.date.slice(0, 7)))].filter(k => full.has(k)), n = have.length
    const sum = (side: 'in' | 'out') => have.reduce((a, k) => a + by.get(k)![side], 0)
    const sorted = (map: Map<string, number>, per: number) => Object.fromEntries([...map].sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, r2(v / per)]))
    return {
        months: [...by.values()].map(v => ({
            ...v,
            in: r2(v.in),
            out: r2(v.out),
            left: r2(v.in - v.out),
        })),
        full_months_with_data: n,
        average_in: n ? r2(sum('in') / n) : null,
        average_out: n ? r2(sum('out') / n) : null,
        average_spending_by_category: n ? sorted(cats, n) : {},
        this_month_by_category: sorted(nowCats, 1),
        moved_between_own_accounts: r2(moved),
        note: 'Averages use full past months that have transactions. The first of them may be only partly covered.',
    }
}

// ---------- goals and projections ----------

const monthlyRate = (yearly: number) => (1 + yearly / 100) ** (1 / 12) - 1

export function futureValue(start: number, monthly: number, yearly: number, n: number) {
    const r = monthlyRate(yearly), growth = (1 + r) ** n
    return start * growth + (Math.abs(r) < 1e-12 ? monthly * n : (monthly * (growth - 1)) / r)
}

export function monthlyNeeded(start: number, target: number, yearly: number, n: number) {
    if (n <= 0) return Math.max(0, target - start)
    const r = monthlyRate(yearly), growth = (1 + r) ** n
    return Math.max(0, (target - start * growth) / (Math.abs(r) < 1e-12 ? n : (growth - 1) / r))
}

export function goalPlan(con: Con, g: Row): Row {
    let saved = g.saved
    if (g.account_id) {
        const acc = listAccounts(con).find(a => a.id === g.account_id)
        saved = acc?.counted && acc.grp !== 'debt' ? acc.my_value : 0
    }
    const n = Math.max(0, Math.ceil(yearsBetween(db.today(), g.target_date) * 12))
    const ends = futureValue(saved, g.monthly, g.return_pct, n)
    return {
        ...g,
        saved_now: r2(saved),
        months_left: n,
        monthly_needed: r2(monthlyNeeded(saved, g.target, g.return_pct, n)),
        on_track: ends >= g.target - 0.5,
        projected_at_date: r2(ends),
        gap_at_date: r2(Math.max(0, g.target - ends)),
    }
}

export const listGoals = (con: Con) => db.rows(con, 'SELECT * FROM goals ORDER BY target_date').map(g => goalPlan(con, g))

export function saveGoal(con: Con, g: {
    name: string;
    target: number;
    target_date: string;
    monthly?: number;
    saved?: number;
    account_id?: number | null;
    return_pct?: number;
    id?: number | null
}): Row {
    if (!g.name.trim() || !(g.target > 0)) throw new Error('Give the goal a name and an amount above zero.')
    const v = {
        name: g.name.trim(),
        target: g.target,
        target_date: checkDay(g.target_date),
        saved: g.saved ?? 0,
        account_id: g.account_id ?? null,
        monthly: g.monthly ?? 0,
        return_pct: g.return_pct ?? 2.5,
    }
    let id = g.id
    if (id) {
        if (!db.run(con, 'UPDATE goals SET name=:name,target=:target,target_date=:target_date,saved=:saved,account_id=:account_id,monthly=:monthly,return_pct=:return_pct WHERE id=:id', {
            ...v,
            id,
        }).changes) throw new Error('No such goal.')
    } else id = db.run(con, 'INSERT INTO goals(name,target,target_date,saved,account_id,monthly,return_pct) VALUES(:name,:target,:target_date,:saved,:account_id,:monthly,:return_pct)', v).id
    return db.one(con, 'SELECT * FROM goals WHERE id=:id', { id })!
}

/** A repeatable random source, so that the same plan always shows the same numbers. */
export function seeded(seed: number) {
    return () => {
        seed = (seed + 0x6d2b79f5) | 0
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

/** Random market paths, in today's dollars. Deposits are assumed to grow with inflation. */
export function simulate(start: number, monthly: number, years: number, returnPct: number, volatilityPct: number, inflationPct: number, target?: number | null, runs = 2000, seed = 7) {
    const n = Math.max(1, Math.round(years * 12)), rand = seeded(seed)
    const real = (1 + returnPct / 100) / (1 + inflationPct / 100) - 1
    const sigma = volatilityPct / 100 / Math.sqrt(12), mu = Math.log(1 + real) / 12 - (sigma * sigma) / 2 // keeps the average return at `real`
    const ends = new Float64Array(runs), marks = Math.max(1, Math.ceil(n / 12)), path = Array.from({ length: marks + 1 }, () => new Float64Array(runs))
    let spare: number | null = null
    const gauss = () => {
        if (spare != null) { const g = spare; spare = null; return g }
        const u = Math.sqrt(-2 * Math.log(1 - rand())), v = 2 * Math.PI * rand()
        spare = u * Math.sin(v)
        return u * Math.cos(v)
    }
    for (let i = 0; i < runs; i++) {
        let v = start
        path[0][i] = v
        for (let k = 1; k <= n; k++) {
            v = v * Math.exp(mu + sigma * gauss()) + monthly
            if (k % 12 === 0 || k === n) path[Math.ceil(k / 12)][i] = Math.max(0, v)
        }
        ends[i] = Math.max(0, v)
    }
    ends.sort()
    const pick = (a: Float64Array, q: number) => r2(a[Math.min(runs - 1, Math.floor(q * runs))])
    return {
        in_todays_dollars: true,
        years,
        start: r2(start),
        monthly,
        bad_markets_10pct: pick(ends, 0.1),
        middle: pick(ends, 0.5),
        good_markets_90pct: pick(ends, 0.9),
        total_deposited: r2(start + monthly * n),
        assumptions: {
            return_pct: returnPct,
            volatility_pct: volatilityPct,
            inflation_pct: inflationPct,
        },
        ...(target ? {
            target,
            chance_of_reaching_target_pct: Math.round((1000 * ends.reduce((a, e) => a + (e >= target ? 1 : 0), 0)) / runs) / 10,
        } : {}),
        by_year: path.map((p, year) => { p.sort(); return {
            year,
            bad: pick(p, 0.1),
            middle: pick(p, 0.5),
            good: pick(p, 0.9),
        } }),
    }
}

/** Retirement accounts plus investments, minus accounts set aside for a goal. */
export function retirementStart(con: Con): number {
    const forGoals = new Set(db.rows(con, 'SELECT account_id FROM goals WHERE account_id IS NOT NULL').map(g => g.account_id))
    return listAccounts(con).filter(a => a.counted && ['retirement', 'investments'].includes(a.grp) && !forGoals.has(a.id)).reduce((t, a) => t + a.my_value, 0)
}

export function retirement(con: Con, override: Row = {}) {
    const s: Row = {
        ...db.settings(con),
        ...Object.fromEntries(Object.entries(override).filter(([, v]) => v != null)),
    }
    const missing = [['birth_year', 'birth year'], ['retirement_income_yearly', 'yearly retirement income wanted']].filter(([k]) => !s[k]).map(([, l]) => l)
    if (missing.length) return err('Fill in: ' + missing.join(', '))
    const age = new Date().getFullYear() - s.birth_year, years = s.retirement_age - age
    if (years <= 0) return err('The retirement age has already been reached. Set a later one to see a plan.')
    const start = retirementStart(con), fromSavings = Math.max(0, s.retirement_income_yearly - s.pensions_yearly), target = fromSavings / (s.withdrawal_pct / 100)
    const real = ((1 + s.return_pct / 100) / (1 + s.inflation_pct / 100) - 1) * 100
    return ok({
        age_now: age,
        retire_at: s.retirement_age as number,
        years_left: years,
        counted_savings: r2(start),
        savings_needed: r2(target),
        income_from_savings_yearly: r2(fromSavings),
        monthly_now: s.retirement_monthly as number,
        monthly_needed: r2(monthlyNeeded(start, target, real, years * 12)),
        projection: simulate(start, s.retirement_monthly, years, s.return_pct, s.volatility_pct, s.inflation_pct, target || null),
        method: `Savings needed = yearly income from savings / ${s.withdrawal_pct}% withdrawal rate. Before tax, in today's dollars. Counts retirement and investment accounts not tied to a goal.`,
    })
}

/** How long a debt takes, and what an extra payment saves. Interest compounds monthly. */
export function payoff(balance: number, yearlyRate: number, payment: number, extra = 0) {
    if (balance <= 0 || payment <= 0) return err('Balance and monthly payment must be above zero.')
    const r = yearlyRate / 1200
    const go = (pay: number) => {
        let bal = balance, interest = 0, n = 0
        if (pay <= bal * r) return null
        while (bal > 0.005 && n < 1200) {
            const i = bal * r
            interest += i
            bal = Math.max(0, bal + i - pay)
            n++
        }
        return {
            months: n,
            interest: r2(interest),
        }
    }
    const base = go(payment), faster = go(payment + extra)
    if (!base) return ok({
        never_paid_off_at_this_payment: true,
        with_extra: faster,
        monthly_interest: r2(balance * r),
    })
    if (!faster) return err('The adjusted payment must cover the monthly interest.')
    return ok({
        as_is: base,
        with_extra: faster,
        months_saved: base.months - faster.months,
        interest_saved: r2(base.interest - faster.interest),
    })
}

// ---------- physical assets ----------

export interface NewPhysicalAsset {
    name: string;
    category: string;
    value: number;
    details?: string | null;
    purchase_price?: number | null
    purchase_date?: string | null;
    yearly_change_pct?: number | null;
    valued_on?: string | null
}
export function addPhysicalAsset(con: Con, a: NewPhysicalAsset): number {
    if (!(a.category in CATEGORIES)) throw new Error('Category must be one of: ' + Object.keys(CATEGORIES).join(', '))
    if (!(a.value >= 0)) throw new Error("Value can't be negative.")
    for (const d of [a.purchase_date, a.valued_on]) if (d) checkDay(d)
    const rate = a.yearly_change_pct ?? CATEGORIES[a.category]
    if (rate <= -100) throw new Error('Yearly change must be above -100%.')
    return db.run(con, 'INSERT INTO physical_assets(name,category,details,purchase_price,purchase_date,value,valued_on,yearly_change_pct,recheck_days) VALUES(:name,:category,:details,:purchase_price,:purchase_date,:value,:valued_on,:yearly_change_pct,:recheck_days)', {
        name: a.name,
        category: a.category,
        details: a.details ?? null,
        purchase_price: a.purchase_price ?? null,
        purchase_date: a.purchase_date ?? null,
        value: a.value,
        valued_on: a.valued_on ?? db.today(),
        yearly_change_pct: rate,
        recheck_days: db.DEFAULTS.days_between_checks,
    }).id
}

export function recordValuation(con: Con, id: number, value: number, source: string, low?: number | null, high?: number | null, note?: string | null) {
    if (!db.one(con, 'SELECT id FROM physical_assets WHERE id=:id', { id })) throw new Error('No such physical asset.')
    if (!(value >= 0) || (low != null && low > value) || (high != null && high < value)) throw new Error('Needs low <= value <= high, none negative.')
    if (!source.trim()) throw new Error('Say where the price comes from.')
    db.tx(con, () => {
        db.run(con, 'INSERT INTO valuations(physical_asset_id,date,value,low,high,source,note) VALUES(:physical_asset_id,:date,:value,:low,:high,:source,:note)', {
            physical_asset_id: id,
            date: db.today(),
            value,
            low: low ?? null,
            high: high ?? null,
            source,
            note: note ?? null,
        })
        db.run(con, 'UPDATE physical_assets SET value=:value, valued_on=:valued_on WHERE id=:id', {
            value,
            valued_on: db.today(),
            id,
        })
    })
}
