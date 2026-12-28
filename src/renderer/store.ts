import { create } from 'zustand'
import type { State } from '../main/api'
import { call } from './ipc'

export type Page = 'overview' | 'accounts' | 'investments' | 'activity' | 'goals' | 'physical_assets' | 'connections' | 'settings'

export const useApp = create<{
    s: State | null;
    page: Page;
    now: number
}>(() => ({
    s: null,
    page: 'overview',
    now: Date.now(),
}))
export const useStateData = () => useApp((state) => state.s!)
export const reload = () => call('state').map((s) => useApp.setState({
    s,
    now: Date.now(),
}))
export function go(page: Page) {
    if (page === useApp.getState().page) document.querySelector('main')?.scrollTo(0, 0)
    else location.hash = page
}
