import { Select as Base } from '@base-ui/react/select'
import type { ReactNode } from 'react'
import { IconChevronDown, IconCheck } from '@tabler/icons-react'
import { twMerge } from 'tailwind-merge'
import type { UIComponentProps } from './props'
import { FIELD } from './fieldStyles'

type SelectProps = UIComponentProps<
    Base.Trigger.Props,
    {
        value: string;
        options: [string, ReactNode][];
        onValueChange(v: string): void
    }
>

export function Select({ value, options, onValueChange, className, ...props }: SelectProps) {
    return (
        <Base.Root
            items={options.map(([v, t]) => ({
                value: v,
                label: t,
            }))}
            value={value}
            onValueChange={(v) => onValueChange(v as string)}
        >
            <Base.Trigger
                {...props}
                className={twMerge(
                    FIELD,
                    `
                        flex items-center justify-between gap-2
                        text-left
                        data-popup-open:border-accent
                    `,
                    className,
                )}
            >
                <Base.Value className="truncate" />
                <Base.Icon>
                    <IconChevronDown
                        size={14}
                        className="text-soft"
                    />
                </Base.Icon>
            </Base.Trigger>
            <Base.Portal>
                <Base.Positioner
                    sideOffset={6}
                    alignItemWithTrigger={false}
                    className="z-50 outline-none"
                >
                    <Base.Popup className={`
                        min-w-(--anchor-width)
                        p-1
                        glass-raised rounded-xl outline-none
                        appear origin-(--transform-origin)
                    `}>
                        <Base.List className="max-h-(--available-height) overflow-y-auto">
                            {options.map(([v, t]) => (
                                <Base.Item
                                    key={v}
                                    value={v}
                                    className={`
                                        h-8
                                        flex items-center justify-between gap-6
                                        px-2.5
                                        rounded-lg outline-none
                                        text-[13px]
                                        data-highlighted:bg-fill
                                    `}
                                >
                                    <Base.ItemText>{t}</Base.ItemText>
                                    <Base.ItemIndicator>
                                        <IconCheck
                                            size={14}
                                            className="text-accent"
                                        />
                                    </Base.ItemIndicator>
                                </Base.Item>
                            ))}
                        </Base.List>
                    </Base.Popup>
                </Base.Positioner>
            </Base.Portal>
        </Base.Root>
    )
}
