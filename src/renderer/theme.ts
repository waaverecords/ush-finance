const dark = window.matchMedia('(prefers-color-scheme: dark)')
let chosen: {
    light: string;
    dark: string
} = {
    light: localStorage.getItem('light-theme') ?? 'default',
    dark: localStorage.getItem('dark-theme') ?? 'default',
}

function paint() {
    document.documentElement.dataset.theme = dark.matches ? chosen.dark : chosen.light
}

/** Remembers the choice in the window too, so the next start has the right colors before the settings arrive. */
export function showThemes(light: string, darkTheme: string) {
    chosen = {
        light,
        dark: darkTheme,
    }
    localStorage.setItem('light-theme', light)
    localStorage.setItem('dark-theme', darkTheme)
    paint()
}

dark.addEventListener('change', paint)
paint()
