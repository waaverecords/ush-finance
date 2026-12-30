import { readdirSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { createApi, THEMES } from '../src/main/api'
import * as db from '../src/main/db'
import { fresh } from './helpers'

const folder = new URL('../src/renderer/themes/', import.meta.url)
const tokens = (name: string) => [...readFileSync(new URL(`${name}.css`, folder), 'utf8').matchAll(/^ {4}(--[\w-]+):/gm)].map(m => m[1])

test('every theme has an imported stylesheet that sets the same colors', () => {
    expect(readdirSync(folder).sort()).toEqual(THEMES.map(name => `${name}.css`).sort())
    const shared = readFileSync(new URL('../style.css', folder), 'utf8')
    for (const name of THEMES) {
        expect(shared).toContain(`@import './themes/${name}.css'`)
        expect(readFileSync(new URL(`${name}.css`, folder), 'utf8')).toContain(`[data-theme='${name}']`)
        expect(tokens(name)).toEqual(tokens('default'))
    }
})

test('the light and dark themes are chosen separately', async () => {
    const con = fresh()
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
    expect((await handlers.saveSettings({ dark_theme: 'hush' })).isOk()).toBe(true)
    expect(db.settings(con)).toMatchObject({
        theme: 'auto',
        light_theme: 'default',
        dark_theme: 'hush',
    })
    expect((await handlers.saveSettings({ light_theme: 'nope' })).isErr()).toBe(true)
    con.close()
})
