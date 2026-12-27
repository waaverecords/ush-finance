import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

/** The finished app may only load its own files. The development server needs more, so this is added at build time. */
const lockdown = {
    name: 'content-security-policy',
    apply: 'build' as const,
    transformIndexHtml: () => [{
        tag: 'meta',
        injectTo: 'head-prepend' as const,
        attrs: {
            'http-equiv': 'Content-Security-Policy',
            content: "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; base-uri 'none'; form-action 'none'",
        },
    },],
}

export default defineConfig({
    main: { build: { rollupOptions: { input: {
        index: 'src/main/main.ts',
        mcp: 'src/main/mcp/server.ts',
    }, }, }, },
    preload: { build: { rollupOptions: {
        input: 'src/preload/index.ts',
        output: {
            format: 'cjs',
            entryFileNames: 'index.cjs',
        },
    }, }, },
    renderer: {
        root: 'src/renderer',
        plugins: [react(), tailwindcss(), lockdown],
        build: { rollupOptions: { input: 'src/renderer/index.html' } },
    },
})
