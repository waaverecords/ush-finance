import { Toggle } from '@base-ui/react/toggle'
import { ToggleGroup } from '@base-ui/react/toggle-group'
import { IconMoon as Moon, IconSun as Sun } from '@tabler/icons-react'
import { twMerge } from 'tailwind-merge'
import { cap } from '../format'
import { Tooltip } from '../ui'

type ThemePickerProps = {
    mode: 'light' | 'dark'
    value: string
    themes: string[]
    onValueChange(theme: string): void
}

const schemes = {
    light: 'scheme-light',
    dark: 'scheme-dark',
}

/** A tiny drawing of the app in a theme's own colors. */
function Preview({ mode, theme }: Pick<ThemePickerProps, 'mode'> & { theme: string }) {
    return (
        <div
            aria-hidden="true"
            data-theme={theme}
            className={twMerge(
                `
                    theme-window
                    h-26 w-full
                    flex gap-1.5
                    p-2
                    rounded-xl
                `,
                schemes[mode],
            )}
        >
            <div className="theme-pane w-1/5 space-y-1.5 rounded-md p-1.5">
                <div className="h-1 rounded-full bg-accent" />
                <div className="h-1 rounded-full bg-soft/50" />
                <div className="h-1 rounded-full bg-soft/50" />
            </div>
            <div className="flex flex-1 flex-col gap-1.5">
                <div className="theme-pane flex-1 rounded-md p-2">
                    <div className="h-1.5 w-1/3 rounded-full bg-ink" />
                    <div className="mt-1.5 h-1 w-1/2 rounded-full bg-soft/50" />
                </div>
                <div className="theme-pane flex flex-1 items-end justify-end rounded-md p-1.5">
                    <div className="h-2 w-7 rounded-full bg-button" />
                </div>
            </div>
        </div>
    )
}

export function ThemePicker({ mode, value, themes, onValueChange }: ThemePickerProps) {
    const Icon = mode === 'light' ? Sun : Moon
    return (
        <div className="flex justify-center rounded-xl bg-fill p-4">
            <div className="w-64">
                <div className="mb-2 flex items-center gap-1.5 text-[13px]">
                    <Icon
                        size={15}
                        className="text-soft"
                    />
                    <span className="font-medium">{cap(mode)}</span>
                    <span className="ml-auto text-xs text-soft">{cap(value)}</span>
                </div>
                <Preview
                    mode={mode}
                    theme={value}
                />
                <ToggleGroup
                    aria-label={`${cap(mode)} theme`}
                    value={[value]}
                    onValueChange={(v) => v[0] && onValueChange(v[0])}
                    className="mt-3 flex justify-between"
                >
                    {themes.map((theme) => (
                        <Tooltip
                            key={theme}
                            text={cap(theme)}
                            trigger={
                                <Toggle
                                    value={theme}
                                    aria-label={cap(theme)}
                                    className={`
                                        p-[3px]
                                        rounded-full border-2 border-transparent
                                        transition-colors
                                        hover:border-line
                                        data-pressed:border-accent
                                    `}
                                >
                                    <span
                                        data-theme={theme}
                                        className={twMerge('theme-orb block size-7 rounded-full', schemes[mode])}
                                    />
                                </Toggle>
                            }
                        />
                    ))}
                </ToggleGroup>
            </div>
        </div>
    )
}
