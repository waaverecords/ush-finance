import { Switch } from '@base-ui/react/switch'
import { twMerge } from 'tailwind-merge'
import type { UIComponentProps } from './props'

type SwitchRowProps = UIComponentProps<
    Switch.Root.Props,
    {
        label: string;
        note?: string
    }
>

export function SwitchRow({ label, note, disabled, className, ...props }: SwitchRowProps) {
    return (
        <label className={twMerge('flex items-center justify-between gap-6 py-2.5', disabled && 'opacity-50')}>
            <span>
                <span className="block text-[13px] font-medium">{label}</span>
                {note && <span className="block max-w-[62ch] text-xs text-soft">{note}</span>}
            </span>
            <Switch.Root
                disabled={disabled}
                className={twMerge(
                    `
                        shrink-0
                        h-6 w-10
                        flex
                        p-0.5
                        rounded-full bg-line
                        transition-colors
                        data-checked:bg-button
                    `,
                    className,
                )}
                {...props}
            >
                <Switch.Thumb className={`
                    size-5
                    rounded-full bg-on-button shadow-sm
                    transition-transform duration-200
                    data-checked:translate-x-4
                `} />
            </Switch.Root>
        </label>
    )
}
