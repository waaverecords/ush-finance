import { invoke } from './ipc'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeImage, nativeTheme, session, shell, Tray } from 'electron'
import { place } from './pricing/ai'
import { createApi, type Context } from './api'
import * as db from './db'
import * as demo from './demo/seed'
import * as money from './finance/money'

const DEMO = process.argv.includes('--demo'), HIDDEN = process.argv.includes('--hidden')
const PAGE = join(import.meta.dirname, '../renderer/index.html'), ICON = join(import.meta.dirname, '../../build/icon.ico')
let win: BrowserWindow | null = null, tray: Tray | null = null, quitting = false

app.setAppUserModelId('local.ush-finance')
if (DEMO) app.setPath('userData', join(app.getPath('appData'), 'ush-finance-demo'))
if (!app.requestSingleInstanceLock()) app.quit()
else void app.whenReady().then(start)

/** Our own page, or the development server's. */
const ours = (url: string) => (process.env.ELECTRON_RENDERER_URL ? url.startsWith(process.env.ELECTRON_RENDERER_URL) : url.split(/[?#]/)[0] === pathToFileURL(PAGE).href)
/** Only secure web pages go to the browser. Links can come from outside. */
function openLink(url: string) { if (URL.canParse(url) && new URL(url).protocol === 'https:') void shell.openExternal(url) }

const autostart = {
    options: () => ({
        path: process.execPath,
        args: app.isPackaged ? ['--hidden'] : [`"${app.getAppPath()}"`, '--hidden'],
    }),
    get: () => !DEMO && app.getLoginItemSettings(autostart.options()).openAtLogin,
    set(on: boolean) { app.setLoginItemSettings({
        openAtLogin: on,
        ...autostart.options(),
    }); setTray(on) },
}

/** With "start with my computer" on, closing the window leaves the app by the clock, so it can keep prices fresh. */
function setTray(on: boolean) {
    if (!on) { tray?.destroy(); tray = null; return }
    if (tray) return
    tray = new Tray(nativeImage.createFromPath(ICON).resize({
        width: 16,
        height: 16,
    }))
    tray.setToolTip('Ush Finance')
    tray.setContextMenu(Menu.buildFromTemplate([{
        label: 'Open Ush Finance',
        click: show,
    }, { type: 'separator' }, {
        label: 'Quit',
        click: () => app.quit(),
    },]))
    tray.on('click', show)
}

const bar = () => (nativeTheme.shouldUseDarkColors ? {
    color: '#00000000',
    symbolColor: '#c9d1dc',
    height: 44,
} : {
    color: '#00000000',
    symbolColor: '#3c4654',
    height: 44,
})
function show() {
    if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); return }
    win = new BrowserWindow({
        width: 1360,
        height: 880,
        minWidth: 760,
        minHeight: 560,
        show: false,
        icon: ICON,
        title: 'Ush Finance',
        backgroundColor: nativeTheme.shouldUseDarkColors ? '#0b0f16' : '#eef2f7',
        titleBarStyle: 'hidden',
        ...(process.platform === 'darwin' ? { trafficLightPosition: {
            x: 18,
            y: 16,
        }, } : { titleBarOverlay: bar() }),
        webPreferences: {
            preload: join(import.meta.dirname, '../preload/index.cjs'),
            contextIsolation: true,
            sandbox: true,
            nodeIntegration: false,
        },
    })
    win.once('ready-to-show', () => { win?.maximize(); win?.show() })
    win.on('close', e => { if (tray && !quitting) { e.preventDefault(); win?.hide() } })
    win.on('closed', () => { win = null })
    win.webContents.setWindowOpenHandler(({ url }) => { openLink(url); return { action: 'deny' } })
    win.webContents.on('will-navigate', (e, url) => { if (!ours(url)) e.preventDefault() })
    if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL)
    else void win.loadFile(PAGE)
}

function start() {
    Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]) : null)
    session.defaultSession.setPermissionRequestHandler((_, __, done) => done(false))
    place.models = join(app.getPath('userData'), 'models')
    const opened = DEMO ? demo.build() : db.connect()
    if (opened.isErr()) {
        dialog.showErrorBox('Could not open Ush Finance', opened.error)
        app.quit()
        return
    }
    const con = opened.value
    const theme = () => { nativeTheme.themeSource = {
        light: 'light',
        dark: 'dark',
    }[db.settings(con).theme as string] as 'light' | 'dark' | undefined ?? 'system' }
    theme()
    const changed: Context['changed'] = message => { theme(); win?.webContents.send('changed', message) }
    const { handlers, background } = createApi({
        con,
        demo: DEMO,
        openLink,
        autostart,
        changed,
        async copy(text) {
            await clipboard.writeText(text)
            if ((await clipboard.readText()).replaceAll('\r\n', '\n') !== text.replaceAll('\r\n', '\n'))
                throw new Error('Could not copy the setup. Select the text and copy it manually.')
        },
        claudeConfig: () => ({ mcpServers: { 'ush-finance': {
            command: process.execPath,
            args: [join(import.meta.dirname, 'mcp.js'), '--data', db.paths.data],
            env: { ELECTRON_RUN_AS_NODE: '1' },
        }, }, }),
    })
    ipcMain.handle('api', async (e, name: string, body: unknown) => {
        if (!e.senderFrame || !ours(e.senderFrame.url)) return { error: 'Not allowed.' }
        return invoke(handlers, name, body)
    })
    nativeTheme.on('updated', () => { if (process.platform !== 'darwin') win?.setTitleBarOverlay(bar()); win?.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#0b0f16' : '#eef2f7') })
    app.on('second-instance', show)
    app.on('activate', show)
    app.on('before-quit', () => { quitting = true })
    app.on('will-quit', () => { try { con.close() } catch { /* already closed */ } })
    app.on('window-all-closed', () => { if (!tray) app.quit() })
    money.snapshot(con)
    if (autostart.get()) setTray(true)
    if (!HIDDEN) show()
    setTimeout(background, 15_000)
    setInterval(background, 3600e3)
    // An LLM can change the data through the MCP server while the window is open.
    const outside = db.outsideChanges(con)
    setInterval(() => { if (win?.isVisible() && outside()) changed() }, 1000)
}
