import { Toggle } from '@base-ui/react/toggle'
import { ToggleGroup } from '@base-ui/react/toggle-group'
import { twMerge } from 'tailwind-merge'
import type { UIComponentProps } from './props'

type SegmentedControlProps<T extends string> = UIComponentProps<
    React.ComponentProps<typeof ToggleGroup>,
    {
        value: T
        options: [T, string][]
        onValueChange(v: T): void
    }
>

export function SegmentedControl<T extends string>({ value, options, onValueChange, className, ...props }: SegmentedControlProps<T>) {
    return (
        <ToggleGroup
            value={[value]}
            onValueChange={(v) => v[0] && onValueChange(v[0] as T)}
            className={twMerge('inline-flex p-1 rounded-xl bg-fill', className)}
            {...props}
        >
            {options.map(([v, text]) => (
                <Toggle
                    key={v}
                    value={v}
                    className={`
                        h-7
                        px-2.5
                        rounded-lg
                        text-xs font-medium text-soft
                        transition
                        hover:text-ink
                        data-pressed:bg-raised data-pressed:shadow-sm data-pressed:text-ink
                    `}
                >
                    {text}
                </Toggle>
            ))}
        </ToggleGroup>
    )
}
