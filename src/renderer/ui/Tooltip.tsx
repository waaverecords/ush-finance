import { Tooltip as Base } from '@base-ui/react/tooltip'
import { twMerge } from 'tailwind-merge'
import type { UIComponentProps } from './props'

type TooltipProps = UIComponentProps<
    Base.Popup.Props,
    {
        text: string;
        side?: 'top' | 'right';
        trigger: React.ReactElement<Record<string, unknown>>
    }
>

export function Tooltip({ text, side, className, trigger, ...props }: TooltipProps) {
    return (
        <Base.Root>
            <Base.Trigger render={trigger} />
            <Base.Portal>
                <Base.Positioner
                    side={side}
                    sideOffset={8}
                    className="z-50"
                >
                    <Base.Popup
                        {...props}
                        className={twMerge(
                            `
                                max-w-64
                                px-2.5 py-1.5
                                glass-raised rounded-lg
                                text-xs
                                appear
                            `,
                            className,
                        )}
                    >
                        {text}
                    </Base.Popup>
                </Base.Positioner>
            </Base.Portal>
        </Base.Root>
    )
}
