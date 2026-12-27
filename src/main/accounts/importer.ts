/** Reads the CSV and OFX files that AccèsD lets you download. No password involved. */
import { createHash } from 'node:crypto'
import * as db from '../db'
import type { Con } from '../db'
import { checkDay, r2 } from '../finance/money'

/** Deposit accounts in Desjardins' CSV: chequing (EOP) and savings (ES, ET, CS). */
const DEPOSIT_TYPES: Record<string, string> = {
    EOP: 'Chequing',
    ES: 'Savings',
    ET: 'Savings',
    CS: 'Savings',
}
interface Parsed {
    name: string;
    grp: string;
    currency: string;
    balance: number;
    as_of: string;
    tx: {
        id: string;
        date: string;
        description: string;
        amount: number
    }[];
    last?: [string, number]
}
type Result = {
    out: Map<string, Parsed>;
    skipped: number
}
const sha = (s: string, n: number) => createHash('sha256').update(s, 'utf8').digest('hex').slice(0, n)

function decode(raw: Uint8Array): string {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(raw) } catch { return new TextDecoder('windows-1252').decode(raw) }
}

function num(s = ''): number {
    s = s.replace(/[\s\u00a0]/g, '')
    if (/^-?\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.')
    const n = s ? Number(s.replace(/,/g, '')) : 0
    if (Number.isNaN(n)) throw new Error('Not a number')
    return n
}

/** Python wrote 5.0 and 12.5 where JavaScript writes 5 and 12.5. The ids of old transactions depend on it. */
const pyFloat = (n: number) => (Object.is(n, -0) ? '-0.0' : Number.isInteger(n) ? `${n}.0` : String(n))

function csvRows(text: string): string[][] {
    const out: string[][] = []
    let row: string[] = [], cell = '', quoted = false
    for (let i = 0; i < text.length; i++) {
        const c = text[i]
        if (quoted) {
            if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ } else if (c === '"') quoted = false
            else cell += c
        } else if (c === '"') quoted = true
        else if (c === ',') { row.push(cell); cell = '' }
        else if (c === '\n') { row.push(cell); out.push(row); row = []; cell = '' }
        else if (c !== '\r') cell += c
    }
    if (cell || row.length) { row.push(cell); out.push(row) }
    return out
}

export function importFile(con: Con, filename: string, raw: Uint8Array) {
    const text = decode(raw), ofx = text.toUpperCase().includes('<OFX>')
    if (!ofx && !filename.toLowerCase().endsWith('.csv')) throw new Error("This isn't a CSV or OFX file from AccèsD.")
    const { out: parsed, skipped } = ofx ? parseOfx(text) : parseCsv(text)
    if (!parsed.size) throw new Error('No accounts could be read. In AccèsD, download the same period as OFX and try that file.')
    // The same account has a different number in each format, so mixing them would count it twice.
    if ([...parsed.values()].some(a => a.grp === 'cash') && db.one(con, "SELECT id FROM accounts WHERE source='file' AND grp='cash' AND external_id LIKE :external_id", { external_id: (ofx ? 'desj-' : 'ofx-') + '%' })) {
        const [used, now] = ofx ? ['CSV', 'OFX'] : ['OFX', 'CSV']
        throw new Error(`Your earlier files were ${used} and this one is ${now}. Mixing them would count the same account twice. Use ${used} again, or remove the old accounts first.`)
    }
    return db.tx(con, () => {
        const accounts = [...parsed].map(([key, a]) => {
            const old = db.one(con, "SELECT * FROM accounts WHERE source='file' AND external_id=:external_id", { external_id: key }), newer = !old || a.as_of >= old.as_of.slice(0, 10)
            const id = db.upsertAccount(con, {
                source: 'file',
                external_id: key,
                name: a.name,
                institution: 'Desjardins',
                grp: a.grp,
                currency: a.currency,
                balance: newer ? a.balance : old!.balance,
                as_of: newer ? a.as_of : old!.as_of,
            })
            let added = 0
            for (const t of a.tx) added += db.run(con, 'INSERT OR IGNORE INTO transactions(account_id,external_id,date,description,amount) VALUES(:account_id,:external_id,:date,:description,:amount)', {
                account_id: id,
                external_id: t.id,
                date: t.date,
                description: t.description,
                amount: t.amount,
            }).changes
            return {
                account_id: id,
                account: a.name,
                balance: a.balance,
                as_of: a.as_of,
                new_transactions: added,
                balance_used: newer,
                is_debt: a.grp === 'debt',
            }
        })
        return {
            accounts,
            skipped_rows: skipped,
        }
    })
}

/** caisse, folio, type, date, seq, description, cheque, out, in, -, -, -, -, balance */
function parseCsv(text: string): Result {
    const out = new Map<string, Parsed>()
    let skipped = 0
    for (const r of csvRows(text)) {
        if (!r.some(c => c.trim())) continue
        try {
            const kind = r[2].trim().toUpperCase()
            if (r.length !== 14 || !(kind in DEPOSIT_TYPES)) throw new Error()
            const day = checkDay(r[3].trim().replaceAll('/', '-')), amount = r2(num(r[8]) - num(r[7])), seq = Number(r[4]), balance = num(r[13])
            if (!Number.isInteger(seq)) throw new Error()
            const caisse = r[0].trim(), folio = r[1].trim(), key = 'desj-' + sha(`${caisse}|${folio}|${kind}`, 16)
            const a: Parsed = out.get(key) ?? {
                name: `${DEPOSIT_TYPES[kind]} ${kind} ••${folio.slice(-3)}`,
                grp: 'cash',
                currency: 'CAD',
                balance: 0,
                as_of: day,
                tx: [],
            }
            out.set(key, a)
            a.tx.push({
                id: sha(`${day}|${seq}|${pyFloat(amount)}|${r[5].trim()}`, 24),
                date: day,
                description: r[5].trim(),
                amount,
            })
            if (!a.last || day > a.last[0] || (day === a.last[0] && seq >= a.last[1])) { a.last = [day, seq]; a.balance = balance; a.as_of = day }
        } catch { skipped++ }
    }
    return {
        out,
        skipped,
    }
}

function parseOfx(text: string): Result {
    const tag = (block: string, name: string) => block.match(new RegExp(`<${name}>([^<\\r\\n]*)`, 'i'))?.[1].trim() ?? ''
    const day = (s: string) => checkDay(`${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`)
    const out = new Map<string, Parsed>()
    let skipped = 0
    const parts = text.split(/<(STMTRS|CCSTMTRS)>/i) // each statement starts at its own tag and runs to the next one
    for (let i = 1; i < parts.length; i += 2) {
        const card = parts[i].toUpperCase() === 'CCSTMTRS', block = parts[i + 1], number = tag(block, 'ACCTID'), kind = tag(block, 'ACCTTYPE').toUpperCase()
        const ledger = block.match(/<LEDGERBAL>([\s\S]*?)(?:<\/LEDGERBAL>|<AVAILBAL>|<\/STMTRS>|<\/CCSTMTRS>|$)/i)
        let balance: number, as_of: string
        try { balance = num(tag(ledger![1], 'BALAMT')); as_of = day(tag(ledger![1], 'DTASOF')) } catch { skipped++; continue }
        const debt = card || kind === 'CREDITLINE'
        const label = card ? 'Credit card' : ({
            CREDITLINE: 'Line of credit',
            SAVINGS: 'Savings',
        }[kind] ?? 'Chequing')
        const a: Parsed = {
            name: `${label} ••${number.slice(-4)}`,
            grp: debt ? 'debt' : 'cash',
            currency: tag(block, 'CURDEF') || 'CAD',
            balance: debt ? Math.abs(balance) : balance,
            as_of,
            tx: [],
        }
        for (const t of block.split(/<STMTTRN>/i).slice(1)) {
            try {
                const d = day(tag(t, 'DTPOSTED')), amount = num(tag(t, 'TRNAMT'))
                const description = [tag(t, 'NAME'), tag(t, 'MEMO')].filter(Boolean).join(' ').replaceAll('&amp;', '&')
                a.tx.push({
                    id: tag(t, 'FITID') || sha(`${d}|${pyFloat(amount)}|${description}`, 24),
                    date: d,
                    description,
                    amount,
                })
            } catch { skipped++ }
        }
        out.set('ofx-' + sha(`${tag(block, 'BANKID')}|${number}|${kind}|${card ? 'True' : 'False'}`, 16), a)
    }
    return {
        out,
        skipped,
    }
}
