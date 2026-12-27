import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { vi } from 'vitest'
import * as db from '../src/main/db'
import { useStore } from '../src/main/secrets'

export function fresh() {
    const kept = new Map<string, string>()
    useStore({
        get: n => kept.get(n) ?? null,
        set: (n, v) => { kept.set(n, v) },
        drop: n => { kept.delete(n) },
    })
    const con = db.connect(join(mkdtempSync(join(tmpdir(), 'ush-finance-test-')), 't.db'))._unsafeUnwrap()
    db.setSetting(con, 'fx', {
        date: db.today(),
        rates: {
            USD: '0.72',
            EUR: '0.62',
            BTC: '0.000008',
        },
    })
    return con
}
export const acc = (con: db.Con, name: string, grp: string, balance: number, more: Partial<db.Synced> = {}) => db.upsertAccount(con, {
    source: 'manual',
    external_id: name,
    name,
    grp,
    balance,
    ...more,
})
export const ago = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return db.isoDay(d) }

type Answer = [number, unknown] | object
/** A fake internet: every request goes to the handler, and nothing leaves the computer. */
export function net(handler: (url: URL, body: any, headers: Headers) => Answer) {
    const seen: string[] = []
    vi.stubGlobal('fetch', async (input: string, init: RequestInit = {}) => {
        const url = new URL(input)
        seen.push(url.host + url.pathname)
        const a = handler(url, init.body ? JSON.parse(String(init.body)) : {}, new Headers(init.headers)), [status, data] = Array.isArray(a) && typeof a[0] === 'number' ? a : [200, a]
        return new Response(JSON.stringify(data), { status: status as number })
    })
    return seen
}
