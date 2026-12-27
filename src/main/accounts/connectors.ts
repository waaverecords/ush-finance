/** Read-only links to the outside. Nothing here can move money or place a trade. */
import { createPrivateKey, createPublicKey, randomBytes, sign } from 'node:crypto'
import * as db from '../db'
import type { Con, Row } from '../db'
import { r2 } from '../finance/money'
import { dropSecret, getSecret, saveSecret } from '../secrets'

const PLAID = 'https://production.plaid.com'
const COINBASE_HOST = 'api.coinbase.com'
const TIMEOUT = 60_000

export class ConnectorError extends Error {
    constructor(message: string, public code?: string) { super(message) }
}

const http = (url: string, init: RequestInit = {}) => fetch(url, {
    ...init,
    signal: AbortSignal.timeout(TIMEOUT),
    redirect: 'error',
})
const json = async (r: Response): Promise<any> => { try { return await r.json() } catch { return {} } }

export function setStatus(con: Con, id: string, kind: string, name: string | null, status = 'ok', message: string | null = null) {
    db.run(con, `INSERT INTO connections(id,kind,name,status,message,last_ok) VALUES(:id,:kind,:name,:status,:message,:last_ok)
      ON CONFLICT(id) DO UPDATE SET name=COALESCE(excluded.name,name), status=excluded.status, message=excluded.message, last_ok=COALESCE(excluded.last_ok,last_ok)`, {
          id,
          kind,
          name,
          status,
          message,
          last_ok: status === 'ok' ? db.now() : null,
      })
}

/** Spot a registered plan in an account's name or type. */
export function wrapperOf(text: string): [string | null, boolean] {
    const t = text.toUpperCase().replaceAll('_', ' ')
    for (const [words, label, retirement] of [
        ['TFSA|CELI', 'TFSA', false], ['FHSA|CELIAPP', 'FHSA', false], ['RESP|REEE', 'RESP', false], ['LIRA|CRI', 'LIRA', true],
        ['RRIF|FERR', 'RRIF', true], ['DPSP|RPDB', 'DPSP', true], ['RRSP|REER|SRRSP', 'RRSP', true],] as [string, string, boolean][])
        if (new RegExp(`\\b(${words})\\b`).test(t)) return [label, retirement]
    return [null, false]
}

interface Holding {
    symbol: string;
    name: string;
    units: number;
    price: number;
    currency: string | null
}
function replaceHoldings(con: Con, account: number, list: Holding[]) {
    db.run(con, 'DELETE FROM holdings WHERE account_id=:account_id', { account_id: account })
    for (const h of list) db.run(con, 'INSERT INTO holdings(account_id,symbol,name,units,price,currency) VALUES(:account_id,:symbol,:name,:units,:price,:currency)', {
        account_id: account,
        symbol: h.symbol,
        name: h.name,
        units: h.units,
        price: h.price,
        currency: h.currency,
    })
}

// ---------- exchange rates and coin prices (public, no key) ----------

export async function refreshFx(con: Con) {
    const r = await http(`https://${COINBASE_HOST}/v2/exchange-rates?currency=CAD`)
    if (!r.ok) throw new ConnectorError(`The exchange rate service answered ${r.status}`)
    db.setSetting(con, 'fx', {
        date: db.today(),
        rates: (await r.json()).data.rates,
    })
}

// ---------- Plaid (the main way to connect: banks, brokers, crypto) ----------

async function plaid(path: string, body: Row): Promise<any> {
    const client_id = getSecret('plaid_client_id'), secret = getSecret('plaid_secret')
    if (!client_id || !secret) throw new ConnectorError('Plaid keys are not set up yet.')
    const r = await http(PLAID + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            client_id,
            secret,
            ...body,
        }),
    })
    const data = await json(r)
    if (!r.ok) throw new ConnectorError(data.error_message || `Plaid answered ${r.status}`, data.error_code)
    return data
}

/** A one-time page on Plaid's site where the user signs in to the bank. */
export async function plaidLink(con: Con, item?: string | null) {
    const body: Row = {
        client_name: 'Ush Finance',
        language: 'en',
        country_codes: [db.settings(con).country],
        user: { client_user_id: 'local-user' },
        hosted_link: {},
    }
    // Only "products" decides which institutions are offered, so investments must stay optional: Desjardins doesn't support it.
    if (item) body.access_token = getSecret(item)
    else Object.assign(body, {
        products: ['transactions'],
        optional_products: ['investments'],
        transactions: { days_requested: 365 },
    })
    let d
    try { d = await plaid('/link/token/create', body) } catch (e) { // these Plaid keys may not include investments
        if (!(e instanceof ConnectorError) || e.code !== 'INVALID_PRODUCT' || !body.optional_products) throw e
        delete body.optional_products
        d = await plaid('/link/token/create', body)
    }
    return {
        url: d.hosted_link_url as string,
        link_token: d.link_token as string,
        item: item ?? null,
    }
}

export async function plaidFinish(con: Con, linkToken: string, item?: string | null): Promise<boolean> {
    const sessions: Row[] = (await plaid('/link/token/get', { link_token: linkToken })).link_sessions ?? []
    if (item) { // signing in again gives no new token
        if (!sessions.some(s => s.finished_at)) return false
        await syncPlaid(con, item)
        return true
    }
    const added: string[] = []
    for (const res of sessions.flatMap(s => s.results?.item_add_results ?? [])) {
        const x = await plaid('/item/public_token/exchange', { public_token: res.public_token }), id = 'plaid:' + x.item_id
        saveSecret(id, x.access_token)
        setStatus(con, id, 'plaid', res.institution?.name || 'Bank')
        added.push(id)
    }
    for (const id of added) await syncPlaid(con, id)
    return added.length > 0
}

export function plaidGroup(a: Row, institution = ''): [string, string | null] {
    const sub = a.subtype ?? '', [wrapper, retirement] = wrapperOf(`${sub} ${a.official_name ?? ''} ${a.name}`)
    if (['credit', 'loan'].includes(a.type)) return ['debt', null]
    if (retirement) return ['retirement', wrapper]
    if (['crypto exchange', 'non-custodial wallet'].includes(sub) || /coinbase/i.test(institution) || /\bcrypto/i.test(a.name)) return ['crypto', wrapper]
    return [['investment', 'brokerage'].includes(a.type) ? 'investments' : 'cash', wrapper]
}

/** What is inside investment accounts. A detail: balances still count when an institution doesn't share it. */
async function plaidHoldings(token: string): Promise<Row | null> {
    try { return await plaid('/investments/holdings/get', { access_token: token }) } catch (e) {
        if (e instanceof ConnectorError && e.code !== 'ITEM_LOGIN_REQUIRED') return null
        throw e
    }
}

async function plaidTransactions(token: string, start: string | null): Promise<{
    pages: Row[];
    cursor: string | null
}> {
    for (let tries = 0; ; tries++) {
        const pages: Row[] = []
        let cursor = start
        try {
            while (true) {
                const d = await plaid('/transactions/sync', {
                    access_token: token,
                    count: 500,
                    ...(cursor ? { cursor } : {}),
                })
                pages.push(d)
                cursor = d.next_cursor
                if (!d.has_more) return {
                    pages,
                    cursor,
                }
            }
        } catch (e) {
            const code = e instanceof ConnectorError ? e.code : ''
            if (code === 'PRODUCTS_NOT_SUPPORTED' || code === 'NO_ACCOUNTS') return {
                pages: [],
                cursor: start,
            } // only investments or crypto here
            if (code !== 'TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION' || tries >= 3) throw e
        }
    }
}

export async function syncPlaid(con: Con, id: string) {
    const token = getSecret(id)
    if (!token) throw new ConnectorError('The saved bank link is missing from this computer. Connect it again.')
    const conn = db.one(con, 'SELECT * FROM connections WHERE id=:id', { id })!
    const accounts: Row[] = (await plaid('/accounts/get', { access_token: token })).accounts
    const invested = new Set(accounts.filter(a => ['investment', 'brokerage'].includes(a.type)).map(a => a.account_id))
    const inside = invested.size ? await plaidHoldings(token) : null
    // Replay history once for existing rows without losing removals from the live cursor.
    const legacy = conn.cursor && db.one(con, `SELECT 1 FROM transactions t JOIN accounts a ON a.id=t.account_id
    WHERE a.connection=:id AND t.activity_date IS NULL LIMIT 1`, { id })
    const history = legacy ? await plaidTransactions(token, null) : null
    const { pages, cursor } = await plaidTransactions(token, conn.cursor)
    db.tx(con, () => {
        const ids = new Map<string, number>()
        for (const a of accounts) {
            const [grp, wrapper] = plaidGroup(a, conn.name ?? ''), amount = a.balances.current ?? a.balances.available
            if (amount == null) continue
            ids.set(a.account_id, db.upsertAccount(con, {
                source: 'plaid',
                connection: id,
                external_id: a.account_id,
                name: a.mask ? `${a.name} ••${a.mask}` : a.name,
                institution: conn.name,
                grp,
                wrapper,
                currency: a.balances.iso_currency_code || a.balances.unofficial_currency_code || 'CAD',
                balance: amount,
            }))
        }
        db.markGone(con, 'plaid', id, new Set(ids.keys()))
        if (inside) {
            const securities = new Map((inside.securities as Row[]).map(s => [s.security_id, s]))
            for (const ext of invested) {
                const account = ids.get(ext)
                if (account) replaceHoldings(con, account, (inside.holdings as Row[]).filter(h => h.account_id === ext).map(h => {
                    const s = securities.get(h.security_id)
                    return {
                        symbol: s?.ticker_symbol || s?.name || '',
                        name: s?.name || '',
                        units: Number(h.quantity ?? 0),
                        price: Number(h.institution_price ?? 0),
                        currency: h.iso_currency_code || h.unofficial_currency_code || null,
                    }
                }))
            }
        }
        if (history?.pages.length) {
            const update = con.prepare(`UPDATE transactions SET activity_date=:date
        WHERE account_id=:account AND external_id=:transaction AND activity_date IS NULL`)
            for (const page of history.pages) {
                for (const t of [...page.added, ...page.modified]) {
                    const account = ids.get(t.account_id)
                    if (account && t.authorized_date)
                        update.run({
                            date: t.authorized_date,
                            account,
                            transaction: t.transaction_id,
                        })
                }
            }
            // Older rows outside the bank's available history retain their posting date.
            db.run(con, `UPDATE transactions SET activity_date=date WHERE activity_date IS NULL
        AND account_id IN (SELECT id FROM accounts WHERE connection=:id)`, { id })
        }
        for (const d of pages) {
            for (const t of [...d.added, ...d.modified]) {
                const account = ids.get(t.account_id)
                if (!account) continue
                const cat: string | undefined = t.personal_finance_category?.primary?.replaceAll('_', ' ').toLowerCase()
                db.run(con, `INSERT INTO transactions(account_id,external_id,date,activity_date,description,amount,category)
          VALUES(:account_id,:external_id,:date,:activity_date,:description,:amount,:category)
          ON CONFLICT(account_id,external_id) DO UPDATE SET date=excluded.date, activity_date=excluded.activity_date,
            description=excluded.description, amount=excluded.amount, category=excluded.category`, {
                account_id: account,
                external_id: t.transaction_id,
                date: t.date,
                activity_date: t.authorized_date || t.date,
                description: t.merchant_name || t.name,
                amount: -t.amount, // Plaid: positive = money out
                category: cat ? cat[0].toUpperCase() + cat.slice(1) : null,
            })
            }
            for (const t of d.removed) db.run(con, 'DELETE FROM transactions WHERE external_id=:external_id', { external_id: t.transaction_id })
        }
        db.run(con, 'UPDATE connections SET cursor=:cursor WHERE id=:id', {
            cursor: cursor || null,
            id,
        })
        setStatus(con, id, 'plaid', null)
    })
}

// ---------- SnapTrade (Wealthsimple, if Plaid can't) ----------

export const snap = {
    async client(): Promise<any> {
        const clientId = getSecret('snaptrade_client_id'), consumerKey = getSecret('snaptrade_consumer_key')
        if (!clientId || !consumerKey) throw new ConnectorError('SnapTrade keys are not set up yet.')
        const { Snaptrade, SnaptradeAuth } = await import('snaptrade-typescript-sdk') // slow import, only when used
        return new Snaptrade({ auth: SnaptradeAuth.personalApiKey({
            clientId,
            consumerKey,
        }), })
    },
}

export async function snaptradeLink() {
    const { data } = await (await snap.client()).authentication.loginSnapTradeUser({ connectionType: 'read' })
    return { url: data.redirectURI as string }
}

export async function syncSnaptrade(con: Con) {
    const api = await snap.client()
    const connections = new Map<string, Row>((await api.connections.listBrokerageAuthorizations()).data.map((c: Row) => [String(c.id), c]))
    const accounts: Row[] = (await api.accountInformation.listAllUserAccounts()).data.results
    const direct = !!getSecret('coinbase_key'), off = new Set<string>(), seen = new Set<string>(), found: {
        a: db.Synced;
        holdings: Holding[] | null
    }[] = []
    for (const a of accounts) {
        const c = connections.get(String(a.connection_id)), broker: string = c?.brokerage?.display_name || c?.brokerage?.name || 'Brokerage'
        if (a.is_paper || (direct && /coinbase/i.test(broker))) continue
        const ext = String(a.id)
        seen.add(ext)
        if (c?.disabled) off.add(broker)
        if (a.net_value?.amount == null) continue
        const label = String(a.display_name || a.raw_type || broker), [wrapper, retirement] = wrapperOf(`${a.raw_type} ${label}`)
        const grp = ['line_of_credit', 'mortgage'].includes(a.kind) ? 'debt' : retirement ? 'retirement' : a.kind === 'deposit' ? 'cash' : /crypto|coinbase/i.test(`${a.raw_type} ${broker} ${label}`) ? 'crypto' : 'investments'
        const amount = Number(a.net_value.amount)
        const holdings = a.kind !== 'investment' ? null : ((await api.accountInformation.getAllAccountPositions({ accountId: ext })).data.results as Row[]).map(p => ({
            symbol: String(p.instrument.symbol || p.instrument.code || ''),
            name: String(p.instrument.description || ''),
            units: Number(p.units || 0),
            price: Number(p.price || 0),
            currency: p.currency || p.instrument.currency || null,
        }))
        found.push({
            a: {
                source: 'snaptrade',
                connection: 'snaptrade',
                external_id: ext,
                name: label,
                institution: broker,
                grp,
                wrapper,
                currency: a.net_value.currency || 'CAD',
                balance: grp === 'debt' ? Math.abs(amount) : amount,
            },
            holdings,
        })
    }
    db.tx(con, () => {
        for (const { a, holdings } of found) {
            const id = db.upsertAccount(con, a)
            if (holdings) replaceHoldings(con, id, holdings)
        }
        db.markGone(con, 'snaptrade', 'snaptrade', seen)
        if (off.size) setStatus(con, 'snaptrade', 'snaptrade', 'Wealthsimple', 'needs_login', `${[...off].sort().join(', ')} needs you to sign in again. Balances shown are old.`)
        else setStatus(con, 'snaptrade', 'snaptrade', 'Wealthsimple')
    })
}

// ---------- Coinbase (its own key, if Plaid can't) ----------

interface CoinbaseKey {
    name: string;
    privateKey: string
}
type CoinbaseInput = string | {
    id: string;
    secret: string
}

export function parseCoinbaseKey(input: CoinbaseInput): CoinbaseKey {
    if (typeof input === 'string') {
        try {
            const data = JSON.parse(input)
            const id = data.name ?? data.id ?? data.apiKeyId
            const secret = data.privateKey ?? data.secret ?? data.apiKeySecret ?? data.keySecret
            if (typeof id !== 'string' || !id.trim() || typeof secret !== 'string') throw new Error()
            input = {
                id: id.trim(),
                secret,
            }
        } catch { throw new ConnectorError('Paste the full Coinbase JSON file with name or id and privateKey.') }
    }
    const { id: name, secret } = input
    const raw = secret.trim().replace(/^"([\s\S]*)"$/, '$1').replace(/\\r\\n|\\n|\r\n?/g, '\n').trim()
    const compact = raw.replace(/\s/g, '')
    if (/^[A-Za-z0-9+/_-]{86}(==)?$/.test(compact)) {
        // Coinbase exports an Ed25519 seed followed by its public key.
        const bytes = Buffer.from(compact, 'base64')
        const key = createPrivateKey({
            format: 'jwk',
            key: {
                kty: 'OKP',
                crv: 'Ed25519',
                d: bytes.subarray(0, 32).toString('base64url'),
                x: bytes.subarray(32).toString('base64url'),
            },
        })
        if (createPublicKey(key).export({ format: 'jwk' }).x !== bytes.subarray(32).toString('base64url')) {
            throw new ConnectorError('The Ed25519 secret is inconsistent. Copy the entire secret again.')
        }
        return {
            name,
            privateKey: key.export({
                format: 'pem',
                type: 'pkcs8',
            }).toString(),
        }
    }
    const pem = raw.match(/^-----BEGIN (EC PRIVATE KEY|PRIVATE KEY)-----([\s\S]+?)-----END \1-----$/)
    if (!pem) throw new ConnectorError('Paste the full Ed25519 secret or ECDSA private key, or use Paste JSON.')
    const body = pem[2].replace(/\s/g, '').replace(/.{64}(?=.)/g, '$&\n')
    const privateKey = '-----BEGIN ' + pem[1] + '-----\n' + body + '\n-----END ' + pem[1] + '-----\n'
    let parsed
    try {
        parsed = createPrivateKey(privateKey)
    } catch { throw new ConnectorError('Could not read the Coinbase private key. Check for missing or extra characters in the key text.') }
    if (parsed.asymmetricKeyType !== 'ed25519' && !(parsed.asymmetricKeyType === 'ec' && parsed.asymmetricKeyDetails?.namedCurve === 'prime256v1')) {
        throw new ConnectorError('Use an Ed25519 or ECDSA P-256 key.')
    }
    return {
        name,
        privateKey,
    }
}

async function coinbase(path: string, key: CoinbaseKey | null = JSON.parse(getSecret('coinbase_key') ?? 'null'), params: Row = {}): Promise<any> {
    if (!key) throw new ConnectorError('The Coinbase key is not set up yet.')
    const signingKey = createPrivateKey(key.privateKey)
    const ed = signingKey.asymmetricKeyType === 'ed25519'
    const t = Math.floor(Date.now() / 1000), b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url')
    const body = `${b64({
        alg: ed ? 'EdDSA' : 'ES256',
        typ: 'JWT',
        kid: key.name,
        nonce: randomBytes(32).toString('hex'),
    })}.${b64({
        sub: key.name,
        iss: 'cdp',
        ...(ed ? { aud: ['cdp_service'] } : {}),
        nbf: t,
        exp: t + 120,
        uri: `GET ${COINBASE_HOST}${path}`,
    })}`
    const signature = ed ? sign(null, Buffer.from(body), signingKey) : sign('sha256', Buffer.from(body), {
        key: signingKey,
        dsaEncoding: 'ieee-p1363',
    })
    const token = `${body}.${signature.toString('base64url')}`
    const q = new URLSearchParams(params as Record<string, string>).toString()
    const r = await http(`https://${COINBASE_HOST}${path}${q ? '?' + q : ''}`, { headers: { Authorization: `Bearer ${token}` } })
    if (r.status === 401) throw new ConnectorError('Coinbase refused the key. It may have been deleted or limited to another internet address.')
    if (!r.ok) throw new ConnectorError(`Coinbase answered ${r.status}`)
    return r.json()
}

export async function saveCoinbaseKey(con: Con, input: CoinbaseInput) {
    const key = parseCoinbaseKey(input), p = await coinbase('/api/v3/brokerage/key_permissions', key)
    if (p.can_trade || p.can_transfer) throw new ConnectorError('This key can trade or move money, so it was not saved. Create a new one with only the View permission.')
    if (!p.can_view) throw new ConnectorError("This key can't view accounts. Create one with the View permission.")
    saveSecret('coinbase_key', JSON.stringify(key))
    setStatus(con, 'coinbase', 'coinbase', 'Coinbase')
}

export async function syncCoinbase(con: Con) {
    const portfolios = new Set<string>()
    const coins = new Map<string, {
        symbol: string;
        name: string;
        units: number
    }>()
    let cursor = ''
    while (true) {
        const d = await coinbase('/api/v3/brokerage/accounts', undefined, {
            limit: '250',
            ...(cursor ? { cursor } : {}),
        })
        for (const a of d.accounts) {
            const units = Number(a.available_balance?.value ?? 0) + Number(a.hold?.value ?? 0)
            if (a.retail_portfolio_id) portfolios.add(a.retail_portfolio_id)
            coins.set(a.uuid, {
                symbol: a.currency,
                name: a.name ?? '',
                units,
            })
        }
        cursor = d.cursor
        if (!d.has_next || !cursor) break
    }
    // Staking wallets can appear only in the portfolio. A position total
    // already includes the available and held units for that same wallet.
    if (!portfolios.size) {
        const list = await coinbase('/api/v3/brokerage/portfolios')
        for (const p of list.portfolios) if (!p.deleted && p.uuid) portfolios.add(p.uuid)
    }
    for (const id of portfolios) {
        const { breakdown } = await coinbase(`/api/v3/brokerage/portfolios/${encodeURIComponent(id)}`)
        if (!Array.isArray(breakdown?.spot_positions)) throw new ConnectorError('Coinbase did not return portfolio holdings.')
        for (const p of breakdown.spot_positions) {
            const units = Number(p.total_balance_crypto)
            if (!p.account_uuid || !p.asset || !(units > 0)) continue
            const wallet = coins.get(p.account_uuid)
            coins.set(p.account_uuid, {
                symbol: p.asset,
                name: /(^|_)stak(ed|ing)(_|$)/i.test(p.account_type) ? `Staked ${p.asset}` : wallet?.name ?? '',
                units,
            })
        }
    }
    const rates = db.settings(con).fx?.rates ?? {}, held: Holding[] = [], unpriced: string[] = []
    for (const c of coins.values()) {
        if (!(c.units > 0)) continue
        if (c.symbol === 'ETH2') {
            c.symbol = 'ETH'
            c.name = 'Staked ETH'
        }
        const rate = c.symbol === 'CAD' ? 1 : Number(rates[c.symbol] ?? 0)
        if (rate > 0) held.push({
            ...c,
            price: 1 / rate,
            currency: 'CAD',
        })
        else unpriced.push(c.symbol)
    }
    db.tx(con, () => {
        const id = db.upsertAccount(con, {
            source: 'coinbase',
            connection: 'coinbase',
            external_id: 'coinbase',
            name: 'Coinbase',
            institution: 'Coinbase',
            grp: 'crypto',
            balance: r2(held.reduce((t, h) => t + h.units * h.price, 0)),
        })
        replaceHoldings(con, id, held)
        if (unpriced.length) setStatus(con, 'coinbase', 'coinbase', 'Coinbase', 'partial', `No price found for ${unpriced.join(', ')}, so not counted.`)
        else setStatus(con, 'coinbase', 'coinbase', 'Coinbase')
    })
}

// ---------- everything at once ----------

/** Refresh what is connected. One failing service never blocks or erases another. */
export async function syncAll(con: Con): Promise<Record<string, string>> {
    const jobs: [string, string | null, () => Promise<unknown>][] = [['Exchange rates', null, () => refreshFx(con)]]
    for (const c of db.rows(con, "SELECT * FROM connections WHERE kind='plaid'")) jobs.push([c.name, c.id, () => syncPlaid(con, c.id)])
    if (getSecret('snaptrade_client_id')) jobs.push(['Wealthsimple', 'snaptrade', () => syncSnaptrade(con)])
    if (getSecret('coinbase_key')) jobs.push(['Coinbase', 'coinbase', () => syncCoinbase(con)])
    const results: Record<string, string> = {}
    for (const [name, id, job] of jobs) {
        try { await job(); results[name] = 'ok' } catch (e) { // each service fails in its own ways; report and go on
            const login = e instanceof ConnectorError && e.code === 'ITEM_LOGIN_REQUIRED'
            const msg = login ? 'Sign in again to keep this up to date.' : e instanceof ConnectorError ? e.message : 'Could not be reached.'
            results[name] = msg
            if (id) setStatus(con, id, id.split(':')[0], id.startsWith('plaid:') ? null : name, login ? 'needs_login' : 'error', msg)
        }
    }
    db.setSetting(con, 'last_sync', db.now())
    return results
}

/** Cut the link, forget its key and remove its accounts. Net worth history stays. */
export async function disconnect(con: Con, id: string) {
    if (id.startsWith('plaid:')) {
        const token = getSecret(id)
        if (token) await plaid('/item/remove', { access_token: token })
        dropSecret(id)
    } else if (id === 'snaptrade') { dropSecret('snaptrade_client_id'); dropSecret('snaptrade_consumer_key') }
    else if (id === 'coinbase') dropSecret('coinbase_key')
    db.tx(con, () => {
        db.run(con, 'DELETE FROM connections WHERE id=:id', { id })
        db.run(con, 'DELETE FROM accounts WHERE connection=:connection', { connection: id })
    })
}
