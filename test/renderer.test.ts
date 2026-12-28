import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { createApi } from '../src/main/api'
import { paths } from '../src/main/db'
import { build } from '../src/main/demo/seed'
import { invoke } from '../src/main/ipc'
import { useStore } from '../src/main/secrets'
import { Accounts } from '../src/renderer/accounts/Accounts'
import { Activity } from '../src/renderer/activity/Activity'
import { Connections } from '../src/renderer/connections/Connections'
import { day, longDay } from '../src/renderer/format'
import { Goals } from '../src/renderer/goals/Goals'
import { Investments } from '../src/renderer/investments/Investments'
import { Overview } from '../src/renderer/overview/Overview'
import { Settings } from '../src/renderer/settings/Settings'
import { PhysicalAssets } from '../src/renderer/physical-assets/PhysicalAssets'
import { reload, useApp } from '../src/renderer/store'

// Server rendering reads the initial snapshot. Use the just-loaded demo snapshot instead.
vi.mock('../src/renderer/store', async importOriginal => {
    const store = await importOriginal<typeof import('../src/renderer/store')>()
    return {
        ...store,
        useStateData: () => store.useApp.getState().s,
    }
})

test('all feature pages render the encrypted demo through the IPC and Zustand state flow', async () => {
    let key: string | null = null
    useStore({
        get: () => key,
        set: (_, value) => { key = value },
        drop() {},
    })
    paths.data = mkdtempSync(join(tmpdir(), 'ush-finance-demo-'))
    const con = build()._unsafeUnwrap()
    try {
        const { handlers } = createApi({
            con,
            demo: true,
            copy: async () => {},
            changed() {},
            openLink() {},
            autostart: {
                get: () => false,
                set() {},
            },
            claudeConfig: () => ({}),
        })
        vi.stubGlobal('window', { 'ush-finance': { call: (name: string) => invoke(handlers, name) } })
        expect((await reload()).isOk()).toBe(true)
        expect(useApp.getState().s?.accounts.length).toBeGreaterThan(0)
        for (const Page of [Overview, Accounts, Investments, Activity, Goals, PhysicalAssets, Connections, Settings])
            expect(renderToStaticMarkup(createElement(Page))).toContain('<section')
    } finally {
        vi.unstubAllGlobals()
        con.close()
    }
})

test('Activity formats calendar dates without shifting the day at timezone or DST boundaries', () => {
    expect(longDay('2026-12-23')).toContain('Wednesday, December 23')
    expect(day('2026-03-08')).toContain('Mar 8')
    expect(day('2026-11-01')).toContain('Nov 1')
})
