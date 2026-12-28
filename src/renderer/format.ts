import type { State } from '../main/api'
import { useApp } from './store'
export type Account = State['accounts'][number]
export type PhysicalAsset = State['physical_assets'][number]
export type Goal = State['goals'][number]
export type Transaction = {
    id: number
    date: string
    description: string
    mine: number
    category: string | null
    account: string
    account_id: number
    own_move: boolean
}

export const GROUP: Record<string, string> = {
    cash: 'Cash',
    investments: 'Investments',
    retirement: 'Retirement',
    crypto: 'Crypto',
    physical_assets: 'Physical assets',
    debt: 'Debts',
}
export const GROUPS = ['cash', 'investments', 'retirement', 'crypto', 'physical_assets'] as const
export const color = (group: string) => `var(--${group.replace('_', '-')})`

const currencyCode = () => useApp.getState().s?.settings.currency ?? 'CAD'
export const isHidden = () => useApp.getState().s?.settings.hide_amounts ?? false
const cached = new Map<string, Intl.NumberFormat>()
function format(n: number, options: Intl.NumberFormatOptions) {
    const key = JSON.stringify(options)
    if (!cached.has(key)) cached.set(key, new Intl.NumberFormat('en-CA', options))
    return cached
        .get(key)!
        .format(n || 0)
        .replace('-', '−')
}
export const money = (n: number) =>
    isHidden() ? '••••' : format(Math.round(n), {
        style: 'currency',
        currency: currencyCode(),
        maximumFractionDigits: 0,
    })
export const cents = (n: number, currency = currencyCode()) => {
    if (isHidden()) return '••••'
    try {
        return format(n, {
            style: 'currency',
            currency,
        })
    } catch {
        return `${format(n, { maximumFractionDigits: 6 })} ${currency}`
    } // coins aren't currencies to the computer
}
export const signed = (n: number) => (n > 0 ? '+' : '') + money(n)
export const short = (n: number) => (isHidden() ? '' : format(n, {
    notation: 'compact',
    maximumFractionDigits: 1,
}))
export const percent = (n: number, digits = 1) => format(n, { maximumFractionDigits: digits }) + '%'
export const amount = (n: number) => (isHidden() ? '••••' : format(n, { maximumSignificantDigits: 7 }))

const at = (d: string) => new Date(d.slice(0, 10) + 'T12:00')
export const day = (d: string) => at(d).toLocaleDateString('en-CA', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
})
export const longDay = (d: string) =>
    at(d).toLocaleDateString('en-CA', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: at(d).getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
    })
export const month = (m: string) => at(m + '-15').toLocaleDateString('en-CA', { month: 'short' })
export function since(iso: string | null): string {
    if (!iso) return 'never'
    const min = Math.floor((Date.now() - Date.parse(iso)) / 6e4)
    if (min < 2) return 'just now'
    if (min < 60) return `${min} min ago`
    if (min < 48 * 60) {
        const h = Math.round(min / 60)
        return `${h} hour${h === 1 ? '' : 's'} ago`
    }
    return `${Math.round(min / 1440)} days ago`
}
export const cap = (s: string) => (s === 'lego' ? 'LEGO' : s[0].toUpperCase() + s.slice(1))
export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`
