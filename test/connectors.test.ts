import { invoke } from '../src/main/ipc'
import { generateKeyPairSync, verify } from 'node:crypto'
import { beforeEach, expect, test, vi } from 'vitest'
import * as prices from '../src/main/pricing/prices'
import { createApi } from '../src/main/api'
import * as connectors from '../src/main/accounts/connectors'
import * as db from '../src/main/db'
import * as money from '../src/main/finance/money'
import { getSecret, saveSecret } from '../src/main/secrets'
import { acc, fresh, net } from './helpers'

let con: db.Con
beforeEach(() => { con = fresh() })
const api = (copy: (text: string) => void = () => {}) => createApi({
    con,
    copy: async text => { copy(text) },
    demo: false,
    changed() {},
    openLink() {},
    autostart: {
        get: () => false,
        set() {},
    },
    claudeConfig: () => ({ mcpServers: { 'ush-finance': {
        command: 'Ush Finance.exe',
        args: ['mcp.js', '--data', 'test data'],
    }, }, }),
})
const cad = (current: number) => ({
    current,
    iso_currency_code: 'CAD',
})

test('Plaid: connect, sync, and an expired sign-in keeps old numbers', async () => {
    saveSecret('plaid_client_id', 'c'); saveSecret('plaid_secret', 's')
    let broken = false
    net((u, b) => {
        if (u.pathname === '/v2/exchange-rates') return { data: { rates: { USD: '0.72' } } }
        if (broken) return [400, {
            error_code: 'ITEM_LOGIN_REQUIRED',
            error_message: 'x',
        },]
        if (u.pathname === '/investments/holdings/get') return [400, { error_code: 'PRODUCTS_NOT_SUPPORTED' }] // as Desjardins does
        return ({
            '/link/token/get': { link_sessions: [{ results: { item_add_results: [{
                public_token: 'p',
                institution: { name: 'Desjardins' },
            },], }, },], },
            '/item/public_token/exchange': {
                access_token: 'tok',
                item_id: 'i1',
            },
            '/accounts/get': { accounts: [
                {
                    account_id: '1',
                    name: 'Compte',
                    mask: '123',
                    type: 'depository',
                    subtype: 'checking',
                    balances: cad(100),
                },
                {
                    account_id: '2',
                    name: 'Visa',
                    mask: '9',
                    type: 'credit',
                    subtype: 'credit card',
                    balances: cad(40),
                },
                {
                    account_id: '3',
                    name: 'REER',
                    type: 'investment',
                    subtype: 'rrsp',
                    balances: cad(1000),
                },], },
            '/transactions/sync': {
                added: b.cursor ? [] : [{
                    account_id: '1',
                    transaction_id: 't',
                    date: '2026-11-01',
                    name: 'Shop',
                    amount: 12.5,
                    personal_finance_category: { primary: 'FOOD_AND_DRINK' },
                },],
                modified: [],
                removed: [],
                has_more: false,
                next_cursor: 'n1',
            },
        } as any)[u.pathname]
    })
    expect(await connectors.plaidFinish(con, 'link')).toBe(true)
    const n = money.netWorth(con)
    expect([n.by_group.cash, n.by_group.retirement, n.debts]).toEqual([100, 1000, 40])
    expect(db.one(con, 'SELECT amount, category FROM transactions')).toEqual({
        amount: -12.5,
        category: 'Food and drink',
    })
    expect(db.one(con, 'SELECT cursor FROM connections')!.cursor).toBe('n1')
    broken = true
    await connectors.syncAll(con)
    expect(money.netWorth(con).net_worth).toBe(1060)
    expect(money.netWorth(con).warnings.join()).toContain('Sign in again')
})

test('Plaid: holdings, crypto, and keys without investments', async () => {
    saveSecret('plaid_client_id', 'c'); saveSecret('plaid_secret', 's'); saveSecret('plaid:w', 'tok')
    connectors.setStatus(con, 'plaid:w', 'plaid', 'Wealthsimple')
    const asked: any[] = []
    let noHoldings = false
    net((u, b) => {
        if (u.pathname === '/link/token/create') { asked.push(b); return b.optional_products ? [400, { error_code: 'INVALID_PRODUCT' }] : {
            hosted_link_url: 'u',
            link_token: 'l',
        } }
        if (u.pathname === '/transactions/sync' || (u.pathname === '/investments/holdings/get' && noHoldings)) return [400, { error_code: 'PRODUCTS_NOT_SUPPORTED' }]
        return ({
            '/accounts/get': { accounts: [
                {
                    account_id: '1',
                    name: 'TFSA',
                    type: 'investment',
                    subtype: 'tfsa',
                    balances: cad(500),
                },
                {
                    account_id: '2',
                    name: 'Coins',
                    type: 'investment',
                    subtype: 'crypto exchange',
                    balances: {
                        current: 0.008,
                        iso_currency_code: null,
                        unofficial_currency_code: 'BTC',
                    },
                },], },
            '/investments/holdings/get': {
                securities: [{
                    security_id: 's',
                    ticker_symbol: 'XEQT',
                    name: 'All equity',
                },],
                holdings: [{
                    account_id: '1',
                    security_id: 's',
                    quantity: 10,
                    institution_price: 50,
                    iso_currency_code: 'CAD',
                },],
            },
        } as any)[u.pathname]
    })
    expect((await connectors.plaidLink(con)).url).toBe('u')
    expect(asked.map(a => a.products)).toEqual([['transactions'], ['transactions']])
    for (let i = 0; i < 2; i++) await connectors.syncPlaid(con, 'plaid:w') // twice: holdings are replaced, not added
    noHoldings = true
    await connectors.syncPlaid(con, 'plaid:w')
    expect(money.netWorth(con)).toMatchObject({
        by_group: {
            investments: 500,
            crypto: 1000,
        },
        warnings: [],
    })
    expect(db.rows(con, 'SELECT symbol, units FROM holdings')).toEqual([{
        symbol: 'XEQT',
        units: 10,
    },])
})

test('opening the app and its hourly work never contact the bank unless asked', async () => {
    saveSecret('plaid_client_id', 'c'); saveSecret('plaid_secret', 's'); saveSecret('plaid:w', 'tok')
    connectors.setStatus(con, 'plaid:w', 'plaid', 'Desjardins')
    const seen = net(u => (u.pathname === '/v2/exchange-rates' ? { data: { rates: {} } } : u.pathname === '/accounts/get' ? { accounts: [] } : {
        added: [],
        modified: [],
        removed: [],
        has_more: false,
        next_cursor: 'c',
    }))
    const { handlers, background } = api()
    expect((await handlers.state()).isOk()).toBe(true)
    expect((await handlers.transactions()).isOk()).toBe(true)
    await background()
    expect(seen).toEqual([])
    await handlers.sync()
    expect(seen).toContain('production.plaid.com/accounts/get')
    seen.length = 0
    await handlers.saveSettings({ auto_refresh: true }); await background()
    expect(seen).toEqual([]) // refreshed a moment ago
    db.setSetting(con, 'last_sync', '2026-01-01T00:00:00+00:00'); await background()
    expect(seen).toContain('production.plaid.com/accounts/get')
})

const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
test('Coinbase accepts quoted, escaped and flattened PEM in either form', () => {
    const id = 'example'
    const pem = privateKey.export({
        type: 'pkcs8',
        format: 'pem',
    }).toString()
    for (const secret of [JSON.stringify(pem), pem.replace(/\n/g, '\\r\\n'), pem.replace(/\n/g, '')]) {
        const input = {
            id,
            secret,
        }
        for (const value of [input, JSON.stringify(input)]) {
            expect(connectors.parseCoinbaseKey(value).privateKey).toBe(pem)
        }
    }
})

test('Coinbase signs with Ed25519 from both forms and after reloading the saved key', async () => {
    const pair = generateKeyPairSync('ed25519')
    const jwk = pair.privateKey.export({ format: 'jwk' })
    const secret = Buffer.concat([Buffer.from(jwk.d!, 'base64url'), Buffer.from(jwk.x!, 'base64url')]).toString('base64')
    const id = 'example'
    let transfer = true
    net((u, _, headers) => {
        const [h, p, s] = headers.get('authorization')!.slice(7).split('.')
        expect(JSON.parse(Buffer.from(h, 'base64url').toString()).alg).toBe('EdDSA')
        expect(JSON.parse(Buffer.from(p, 'base64url').toString()).sub).toBe(id)
        expect(verify(null, Buffer.from(`${h}.${p}`), pair.publicKey, Buffer.from(s, 'base64url'))).toBe(true)
        if (u.pathname.includes('key_permissions')) return {
            can_view: true,
            can_trade: false,
            can_transfer: transfer,
        }
        return {
            portfolios: [],
            accounts: [],
            has_next: false,
        }
    })
    await expect(connectors.saveCoinbaseKey(con, {
        id,
        secret,
    })).rejects.toThrow('move money')
    expect(getSecret('coinbase_key')).toBeNull()
    transfer = false
    await connectors.saveCoinbaseKey(con, JSON.stringify({
        id,
        privateKey: secret,
    }))
    await connectors.syncCoinbase(con)
})

test('Coinbase distinguishes inconsistent Ed25519, unsupported curves and damaged PEM', () => {
    const input = {
        id: 'example',
        secret: Buffer.alloc(64).toString('base64'),
    }
    expect(() => connectors.parseCoinbaseKey(input)).toThrow('Ed25519')
    expect(() => connectors.parseCoinbaseKey(JSON.stringify(input))).toThrow('Ed25519')
    input.secret = generateKeyPairSync('ec', { namedCurve: 'P-384' }).privateKey.export({
        type: 'sec1',
        format: 'pem',
    }).toString()
    expect(() => connectors.parseCoinbaseKey(input)).toThrow('P-256')
    input.secret = '-----BEGIN PRIVATE KEY-----broken-----END PRIVATE KEY-----'
    expect(() => connectors.parseCoinbaseKey(input)).toThrow('Could not read')
})

test('Coinbase: refuses a key that can trade, signs requests, and reports coins without a price', async () => {
    const id = 'organizations/o/apiKeys/k', secret = privateKey.export({
        type: 'sec1',
        format: 'pem',
    }), may = {
        can_view: true,
        can_trade: true,
        can_transfer: false,
    }
    net((u, _, headers) => {
        const [h, p, s] = headers.get('authorization')!.slice(7).split('.')
        expect(JSON.parse(Buffer.from(h, 'base64url').toString()).kid).toBe(id)
        expect(verify('sha256', Buffer.from(`${h}.${p}`), {
            key: publicKey,
            dsaEncoding: 'ieee-p1363',
        }, Buffer.from(s, 'base64url'))).toBe(true)
        expect(JSON.parse(Buffer.from(p, 'base64url').toString()).uri).toBe(`GET api.coinbase.com${u.pathname}`)
        if (u.pathname.includes('key_permissions')) return may
        if (u.pathname.endsWith('/portfolios')) return { portfolios: [] }
        return {
            has_next: false,
            cursor: '',
            accounts: [{
                uuid: 'btc',
                currency: 'BTC',
                name: 'BTC Wallet',
                available_balance: { value: '0.01' },
                hold: { value: '0.01' },
            }, {
                uuid: 'odd',
                currency: 'ODD',
                name: 'Odd',
                available_balance: { value: '5' },
            },],
        }
    })
    const file = JSON.stringify({
        name: id,
        privateKey: secret,
    })
    expect(connectors.parseCoinbaseKey(file.replace('"name"', '"id"'))).toEqual(JSON.parse(file))
    expect(() => connectors.parseCoinbaseKey('{}')).toThrow('JSON')
    await expect(connectors.saveCoinbaseKey(con, {
        id,
        secret: 'invalid',
    })).rejects.toThrow('ECDSA')
    await expect(connectors.saveCoinbaseKey(con, file)).rejects.toThrow('trade')
    expect(getSecret('coinbase_key')).toBeNull()
    may.can_trade = false
    await connectors.saveCoinbaseKey(con, {
        id,
        secret: secret.replace(/\n/g, '\\n'),
    })
    await connectors.syncCoinbase(con)
    expect(money.netWorth(con).by_group.crypto).toBe(2500)
    expect(money.netWorth(con).warnings.join()).toContain('ODD')
})

test('Coinbase includes staked ETH once and preserves holdings if the portfolio request fails', async () => {
    db.setSetting(con, 'fx', { rates: { ETH: '0.0004' } })
    let fail = false
    net(u => {
        if (u.pathname.endsWith('/key_permissions')) return {
            can_view: true,
            can_trade: false,
            can_transfer: false,
        }
        if (u.pathname.endsWith('/accounts')) return { accounts: [
            {
                uuid: 'cash',
                currency: 'CAD',
                available_balance: { value: '0.25' },
                retail_portfolio_id: 'default',
            },
            {
                uuid: 'wallet',
                currency: 'ETH',
                available_balance: { value: '0.0001742465' },
                retail_portfolio_id: 'default',
            },
        ], }
        expect(u.pathname).toBe('/api/v3/brokerage/portfolios/default')
        if (fail) return [403, {}]
        return { breakdown: { spot_positions: [
            {
                account_uuid: 'wallet',
                asset: 'ETH',
                total_balance_crypto: 0.0001742465,
            },
            {
                account_uuid: 'stake',
                asset: 'ETH',
                account_type: 'ACCOUNT_TYPE_STAKED',
                total_balance_crypto: 1.5,
            },
            {
                account_uuid: 'legacy',
                asset: 'ETH2',
                total_balance_crypto: 0.5,
            },
        ], }, }
    })
    await connectors.saveCoinbaseKey(con, {
        id: 'example',
        secret: privateKey.export({
            type: 'sec1',
            format: 'pem',
        }).toString(),
    })
    await connectors.syncCoinbase(con)
    expect(db.rows(con, "SELECT units FROM holdings WHERE name='Staked ETH' ORDER BY units")).toEqual([{ units: 0.5 }, { units: 1.5 }])
    expect(money.netWorth(con).by_group.crypto).toBe(5000.69)
    fail = true
    await expect(connectors.syncCoinbase(con)).rejects.toThrow('403')
    expect(money.netWorth(con).by_group.crypto).toBe(5000.69)
})

test('SnapTrade', async () => {
    const investment = {
        connection_id: 'c',
        kind: 'investment',
        is_paper: false,
    }
    connectors.snap.client = async () => ({
        connections: { listBrokerageAuthorizations: async () => ({ data: [{
            id: 'c',
            disabled: false,
            brokerage: { name: 'Wealthsimple' },
        },], }), },
        accountInformation: {
            listAllUserAccounts: async () => ({ data: { results: [{
                ...investment,
                id: 'a',
                raw_type: 'TFSA',
                display_name: 'My TFSA',
                net_value: {
                    amount: 500,
                    currency: 'CAD',
                },
            }, {
                ...investment,
                id: 'b',
                raw_type: 'SRRSP',
                net_value: {
                    amount: 200,
                    currency: 'CAD',
                },
            },], }, }),
            getAllAccountPositions: async () => ({ data: { results: [{
                instrument: { symbol: 'XEQT.TO' },
                units: '10',
                price: '50',
                currency: 'CAD',
            },], }, }),
        },
    })
    await connectors.syncSnaptrade(con)
    expect(money.netWorth(con).by_group).toMatchObject({
        investments: 500,
        retirement: 200,
    })
})

test('new items queue behind an active check and a single refresh bypasses the cooldown', async () => {
    const { handlers: h } = api()
    const run = vi.spyOn(prices, 'run')
    const gate = Promise.withResolvers<void>()
    const batches: number[][] = []
    run.mockImplementation(async (c, items) => {
        batches.push(items.map(a => a.id))
        await gate.promise
        for (const a of items) db.run(c, 'UPDATE physical_assets SET last_try=:now WHERE id=:id', {
            now: db.now(),
            id: a.id,
        })
        return {
            saved: items.length,
            failed: 0,
            waiting: 0,
        }
    })
    try {
        const add = async (name: string) => (await h.savePhysicalAsset({
            name,
            category: 'electronics',
            value: 100,
        }))._unsafeUnwrap().id
        const first = await add('TV'), second = await add('Phone')
        gate.resolve()
        const idle = () => vi.waitFor(async () => expect((await h.state())._unsafeUnwrap().checking).toBe(false))
        await idle()
        expect(batches).toEqual([[first], [second]])
        await h.checkPrices({})
        await idle()
        expect(run).toHaveBeenCalledTimes(2)
        await h.checkPrices({ id: second })
        await idle()
        expect(batches).toEqual([[first], [second], [second]])
    } finally {
        gate.resolve()
        run.mockRestore()
    }
})

test('settings and edits from the window are checked', async () => {
    const run = vi.spyOn(prices, 'run').mockResolvedValue({
        saved: 0,
        waiting: 0,
        failed: 1,
    })
    const { handlers: h } = api()
    await h.saveSettings({
        country: 'US',
        hide_amounts: true,
    })
    expect((await h.state())._unsafeUnwrap()).toMatchObject({ settings: {
        distance_now: 'miles',
        hide_amounts: true,
    }, })
    const { id } = (await h.savePhysicalAsset({
        name: 'c',
        category: 'car',
        value: 5,
    }))._unsafeUnwrap()
    const days = async () => (await h.state())._unsafeUnwrap().physical_assets.find(a => a.id === id)!.recheck_days
    run.mockRestore()
    expect(await days()).toBe(30)
    await h.saveSettings({ days_between_checks: 45 })
    expect(await days()).toBe(45)
    await h.saveSettings({ overrides: {
        car: { days_between_checks: '90' },
        lego: {},
    }, })
    await h.saveSettings({ overrides: { car: { asking_discount_pct: '0' } } })
    expect((await h.state())._unsafeUnwrap().settings.overrides).toEqual({
        car: {
            days_between_checks: 90,
            asking_discount_pct: 0,
        },
        lego: {},
    })
    expect(await days()).toBe(90)
    await h.saveSettings({ overrides: {
        car: { days_between_checks: '' },
        lego: null,
    }, })
    expect((await h.state())._unsafeUnwrap().settings.overrides).toEqual({ car: { asking_discount_pct: 0 } })
    expect(await days()).toBe(45)
    for (const bad of [{ country: 'XX' }, { confirm_pct: 1 }, { days_between_checks: 0 }, { overrides: { car: { days_between_checks: 0 } } }, { overrides: { car: { confirm_pct: 60 } } }, { overrides: { boat: {} } }, { fx: 1 }, { ai: 'x' }]) expect((await h.saveSettings(bad)).isErr()).toBe(true)
    const bank = acc(con, 'b', 'cash', 5, { source: 'plaid' })
    expect((await h.remove({
        table: 'accounts',
        id: bank,
    }))._unsafeUnwrapErr()).toContain('would return')
    await h.saveAccount({
        id: bank,
        name: 'Mine',
        grp: 'investments',
        balance: 99,
    })
    acc(con, 'b', 'cash', 7, { source: 'plaid' })
    expect(db.one(con, 'SELECT name, grp, balance FROM accounts WHERE id=:id', { id: bank })).toEqual({
        name: 'Mine',
        grp: 'investments',
        balance: 7,
    })
    expect((await h.saveAccount({
        name: 'x',
        grp: 'cash',
        balance: 'abc',
    }))._unsafeUnwrapErr()).toContain('number')
})

test('Connect Claude copies the displayed JSON and command separately', async () => {
    const clipboard: string[] = []
    const { handlers } = api(text => clipboard.push(text))
    const setup = (await handlers.claudeConfig())._unsafeUnwrap()
    await handlers.copySetup('json')
    await handlers.copySetup('terminal')
    expect(clipboard).toEqual([setup.json, setup.terminal])
    expect(JSON.parse(clipboard[0]).mcpServers['ush-finance'].command).toBe('Ush Finance.exe')
    expect(clipboard[1]).toContain('"Ush Finance.exe" "mcp.js" "--data" "test data"')
})

test('IPC reports failed clipboard writes and rejects unknown requests', async () => {
    const { handlers } = api(() => { throw new Error('Clipboard unavailable') })
    expect(await invoke(handlers, 'copySetup', 'json')).toEqual({ error: 'Clipboard unavailable' })
    expect(await invoke(handlers, 'toString')).toEqual({ error: 'Not allowed.' })
})

test('Activity backfills purchase dates once, keeps posting dates and applies cursor changes', async () => {
    saveSecret('plaid_client_id', 'c')
    saveSecret('plaid_secret', 's')
    saveSecret('plaid:card', 'token')
    connectors.setStatus(con, 'plaid:card', 'plaid', 'Bank')
    const account = acc(con, 'card', 'debt', 20, {
        source: 'plaid',
        connection: 'plaid:card',
    })
    db.run(con, "UPDATE connections SET cursor='current' WHERE id='plaid:card'")
    for (const id of ['grocery', 'removed'])
        db.run(con, "INSERT INTO transactions(account_id,external_id,date,description,amount) VALUES(:account,:id,'2026-12-25',:id,-7)", {
            account,
            id,
        })
    const cursors: string[] = []
    const item = (transaction_id: string, date: string, authorized_date: string | null) =>
        ({
            account_id: 'card',
            transaction_id,
            date,
            authorized_date,
            name: transaction_id,
            amount: 7,
        })
    net((url, body) => {
        if (url.pathname === '/accounts/get') return { accounts: [{
            account_id: 'card',
            name: 'Card',
            type: 'credit',
            balances: cad(20),
        },], }
        cursors.push(body.cursor ?? 'history')
        const page = {
            added: [],
            modified: [],
            removed: [],
            has_more: false,
            next_cursor: 'next',
        }
        if (!body.cursor) return {
            ...page,
            added: [item('grocery', '2026-12-25', '2026-12-23')],
        }
        if (body.cursor === 'current') return {
            ...page,
            added: [item('meal', '2026-12-24', '2026-12-23'), item('payment', '2026-12-25', null)],
            modified: [item('service', '2026-12-23', '2026-12-22')],
            removed: [{ transaction_id: 'removed' }],
        }
        return page
    })
    const { handlers } = api()
    await connectors.syncPlaid(con, 'plaid:card')
    await connectors.syncPlaid(con, 'plaid:card')
    expect(cursors).toEqual(['history', 'current', 'next'])
    const activity = (await handlers.transactions())._unsafeUnwrap()
    expect(activity.map(t => t.date)).toEqual(['2026-12-25', '2026-12-23', '2026-12-23', '2026-12-22'])
    expect(activity[0].description).toBe('payment')
    expect(money.markedTransactions(con, '2026-12-25').map(t => t.description).sort()).toEqual(['grocery', 'payment'])
})
