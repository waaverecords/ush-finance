/**
 * Keys live in the computer's own password store (Credential Manager on Windows, Keychain on Mac), never in a file or the database.
 *
 * Keep reading keys from previous versions. On Windows the Python version kept
 * the last key it saved under the bare name "networth-app" and every other one under "<key>@networth-app".
 */
import { execFileSync } from 'node:child_process'
import { Entry } from '@napi-rs/keyring'

const SERVICE = 'ush-finance'
const LEGACY = 'networth-app'
export interface Store {
    get(name: string): string | null;
    set(name: string, value: string): void;
    drop(name: string): void
}

const windows = process.platform === 'win32'
const entry = (name: string, service = SERVICE) =>
    windows ? Entry.withTarget(`${name}@${service}`, service, name) : new Entry(service, name)

let owner: string | null | undefined
/** Whose key sits under the bare name. cmdkey lists names only, never values. */
function bareOwner(): string | null {
    if (owner !== undefined) return owner
    try {
        const text = execFileSync('cmdkey', [`/list:${LEGACY}`], {
            encoding: 'utf8',
            windowsHide: true,
        })
        owner = text.match(/:\s*(plaid:\S+|(?:plaid|snaptrade)_[a-z_]+|(?:tavily|marketcheck|coinbase)_key)\s*$/m)?.[1] ?? null
    } catch { owner = null }
    return owner
}

const system: Store = {
    get(name) {
        const own = entry(name).getPassword() ?? entry(name, LEGACY).getPassword()
        if (own != null || !windows || bareOwner() !== name) return own ?? null
        return Entry.withTarget(LEGACY, LEGACY, name).getPassword() ?? null
    },
    set(name, value) { entry(name).setPassword(value) },
    drop(name) {
        try { entry(name).deletePassword() } catch { /* it wasn't there */ }
        try { entry(name, LEGACY).deletePassword() } catch { /* it wasn't there */ }
        if (windows && bareOwner() === name) {
            try { Entry.withTarget(LEGACY, LEGACY, name).deletePassword() } catch { /* same */ }
            owner = null
        }
    },
}

let store: Store = system
export const useStore = (s: Store) => { store = s } // tests bring their own
export const getSecret = (name: string) => store.get(name)
export const saveSecret = (name: string, value: string) => store.set(name, value)
export const dropSecret = (name: string) => store.drop(name)
