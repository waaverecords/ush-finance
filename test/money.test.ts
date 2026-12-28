import { beforeEach, expect, test } from 'vitest'
import * as db from '../src/main/db'
import { importFile } from '../src/main/accounts/importer'
import * as money from '../src/main/finance/money'
import { acc, ago, fresh } from './helpers'

let con: db.Con
beforeEach(() => { con = fresh() })

test('net worth adds, converts and subtracts', () => {
    acc(con, 'a', 'cash', 1000); acc(con, 'u', 'investments', 720, { currency: 'USD' }); acc(con, 'd', 'debt', 300)
    expect(money.netWorth(con)).toMatchObject({
        net_worth: 1700,
        debts: 300,
    })
})
test('an unknown currency is reported, not counted', () => {
    acc(con, 'x', 'cash', 500, { currency: 'ZZZ' })
    const n = money.netWorth(con)
    expect(n.net_worth).toBe(0)
    expect(n.warnings[0]).toContain('ZZZ')
})
test('one place connected twice is flagged', () => {
    acc(con, 'a', 'cash', 1, {
        source: 'plaid',
        institution: 'Desjardins',
    }); acc(con, 'b', 'cash', 1, {
        source: 'file',
        institution: 'Desjardins',
    })
    expect(money.netWorth(con).warnings.join()).toContain('counted twice')
})
test('physical assets lose value until they are checked', () => {
    const id = money.addPhysicalAsset(con, {
        name: 'Car',
        category: 'car',
        value: 10000,
        valued_on: ago(365),
    })
    let a = money.listPhysicalAssets(con)[0]
    expect(a.current_value).toBeGreaterThan(8490); expect(a.current_value).toBeLessThan(8510); expect(a.check_due).toBe(true)
    money.recordValuation(con, id, 9000, 'two listings', 8500, 9500)
    a = money.listPhysicalAssets(con)[0]
    expect([a.current_value, a.check_due]).toEqual([9000, false])
    expect(() => money.recordValuation(con, id, 9000, 'x', 9500)).toThrow()
})
test('goal maths round-trips', () => {
    const need = money.monthlyNeeded(1000, 20000, 4, 36)
    expect(money.futureValue(1000, need, 4, 36)).toBeCloseTo(20000, 2)
    expect(money.monthlyNeeded(0, 1200, 0, 12)).toBeCloseTo(100, 6)
    expect(() => money.saveGoal(con, {
        name: 'x',
        target: 1,
        target_date: '2027-02-31',
    })).toThrow()
})
test('the simulation matches the formula when markets are flat, and spreads out when they are not', () => {
    const flat = money.simulate(10000, 200, 20, 5, 0, 2), want = money.futureValue(10000, 200, (1.05 / 1.02 - 1) * 100, 240)
    expect(Math.abs(flat.middle / want - 1)).toBeLessThan(0.002)
    const s = money.simulate(10000, 200, 20, 5, 12, 2, 80000)
    expect(s.bad_markets_10pct).toBeLessThan(s.middle); expect(s.middle).toBeLessThan(s.good_markets_90pct)
    expect(s.by_year).toHaveLength(21); expect(s.by_year.at(-1)).toMatchObject({
        year: 20,
        middle: s.middle,
    }); expect(s.by_year[0].middle).toBe(10000)
})
test('paying off a debt', () => {
    const r = money.payoff(1000, 12, 100, 100)._unsafeUnwrap()
    if (!('as_is' in r)) throw new Error('Expected a payoff schedule')
    expect(r.as_is.months).toBe(11); expect(r.interest_saved).toBeGreaterThan(0)
    expect(money.payoff(1000, 24, 10)._unsafeUnwrap()).toMatchObject({ never_paid_off_at_this_payment: true })
    expect(money.payoff(0, 12, 100).isErr()).toBe(true)
})
test('moves between own accounts cancel out', () => {
    const a = acc(con, 'a', 'cash', 1), b = acc(con, 'b', 'cash', 1), first = new Date(), d = db.isoDay(new Date(first.getFullYear(), first.getMonth(), -9))
    ;([[a, -400], [b, 400], [a, 2000], [a, -50]] as const).forEach(([x, amount], i) => db.run(con, 'INSERT INTO transactions(account_id,external_id,date,description,amount) VALUES(:account_id,:external_id,:date,:description,:amount)', {
        account_id: x,
        external_id: String(i),
        date: d,
        description: 't',
        amount,
    }))
    expect(money.cashFlow(con)).toMatchObject({
        average_in: 2000,
        average_out: 50,
        moved_between_own_accounts: 400,
    })
})
test('changing the currency moves everything, and back', () => {
    money.addPhysicalAsset(con, {
        name: 'TV',
        category: 'electronics',
        value: 1000,
        yearly_change_pct: 0,
    }); acc(con, 'a', 'cash', 100)
    money.saveGoal(con, {
        name: 'g',
        target: 500,
        target_date: '2030-01-01',
    }); money.snapshot(con)
    money.changeCurrency(con, 'USD')
    expect([money.netWorth(con).net_worth, money.listGoals(con)[0].target, money.history(con)[0].net_worth]).toEqual([792, 360, 792])
    money.changeCurrency(con, 'CAD')
    expect(money.netWorth(con).net_worth).toBe(1100)
})

const CSV = Buffer.from(`"Caisse A","123456","EOP","2026/11/02",00001,"Achat \xc9picerie","",52.10,"","","","","",947.90
"Caisse A","123456","EOP","2026/11/03",00002,"Paie","","",1000.00,"","","","",1947.90
"Caisse A","123456","XX9","2026/11/03",00002,"Autre","","",1.00,"","","","",1.00
`, 'latin1')
const OFX = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>CAD<BANKACCTFROM><BANKID>815<ACCTID>9876543<ACCTTYPE>CHECKING</BANKACCTFROM>
<BANKTRANLIST><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261103120000<TRNAMT>-20.50<FITID>A1<NAME>Tim &amp; Co</STMTTRN></BANKTRANLIST>
<LEDGERBAL><BALAMT>500.25<DTASOF>20261104</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1>
<CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS><CURDEF>CAD<CCACCTFROM><ACCTID>4540111122223333</CCACCTFROM>
<LEDGERBAL><BALAMT>-321.00<DTASOF>20261104</LEDGERBAL></CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1></OFX>`
test('Desjardins CSV, loaded twice, then mixed with OFX', () => {
    const r = importFile(con, 'releve.csv', CSV)
    expect(r).toMatchObject({
        skipped_rows: 1,
        accounts: [{
            balance: 1947.9,
            new_transactions: 2,
        },],
    })
    expect(importFile(con, 'releve.csv', CSV).accounts[0].new_transactions).toBe(0)
    expect(db.one(con, 'SELECT description FROM transactions ORDER BY date')!.description).toBe('Achat Épicerie')
    expect(() => importFile(con, 'x.ofx', Buffer.from(OFX))).toThrow('twice')
})
test('ids match the ones the Python version made', () => { // made with app/importer.py
    importFile(con, 'x.csv', CSV)
    expect([db.one(con, 'SELECT external_id AS x FROM accounts')!.x, ...db.rows(con, 'SELECT external_id AS x FROM transactions ORDER BY date').map(r => r.x)]).toEqual(PY_IDS)
})
const PY_IDS: string[] = ['desj-96f4a37f7b0ccd06', '4509095a674d00293bd1ac73', 'aaa30e1c155646169855cb18']
test('OFX, and an older file does not roll the balance back', () => {
    importFile(con, 'x.ofx', Buffer.from(OFX))
    expect(money.netWorth(con)).toMatchObject({
        owned: 500.25,
        debts: 321,
    })
    importFile(con, 'x.ofx', Buffer.from(OFX.replaceAll('20261104', '20260904').replace('500.25', '9.00')))
    expect(money.netWorth(con).owned).toBe(500.25)
})
test('changes saved by another program are noticed once, and our own are not', () => {
    const other = db.connect(db.one(con, 'PRAGMA database_list')!.file)._unsafeUnwrap(), changed = db.outsideChanges(con)
    expect(changed()).toBe(false)
    money.addPhysicalAsset(con, {
        name: 'TV',
        category: 'furniture',
        value: 200,
    })
    expect(changed()).toBe(false)
    money.addPhysicalAsset(other, {
        name: 'Couch',
        category: 'furniture',
        value: 300,
    })
    expect([changed(), changed()]).toEqual([true, false])
    other.close()
})
