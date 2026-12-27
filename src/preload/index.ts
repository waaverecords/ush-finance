import type { Context } from '../main/api'
import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('ush-finance', {
    call: (name: string, body?: unknown) => ipcRenderer.invoke('api', name, body),
    onChanged(listener: Context['changed']) {
        const f = (_: unknown, ...args: Parameters<Context['changed']>) => listener(...args)
        ipcRenderer.on('changed', f)
        return () => { ipcRenderer.off('changed', f) }
    },
    platform: process.platform,
})
