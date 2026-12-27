import type { ReactNode } from 'react'
import { twMerge } from 'tailwind-merge'
import type { UIComponentProps } from './props'
import { colors } from './colors'

type MetricProps = UIComponentProps<
    React.ComponentProps<'div'>,
    {
        label: string;
        value: ReactNode;
        note?: ReactNode;
        color?: 'good' | 'bad'
    }
>

export function Metric({ label, value, note, color, className, ...props }: MetricProps) {
    return (
        <div
            className={twMerge('min-w-0', className)}
            {...props}
        >
            <div className="text-[13px] text-soft">{label}</div>
            <div className={twMerge(
                `
                    mt-0.5
                    num truncate text-xl font-semibold tracking-[-0.02em]
                `,
                color && colors[color],
            )}>
                {value}
            </div>
            {note && <div className="mt-0.5 text-xs text-soft">{note}</div>}
        </div>
    )
}
