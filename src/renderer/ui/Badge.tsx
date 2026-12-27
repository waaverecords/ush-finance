import type { ReactNode } from 'react'
import { twMerge } from 'tailwind-merge'
import type { UIComponentProps } from './props'
import { colors } from './colors'

type BadgeProps = UIComponentProps<
    React.ComponentProps<'span'>,
    {
        children: ReactNode;
        color?: keyof typeof colors
    }
>

export const Badge = ({ color, className, ...props }: BadgeProps) => (
    <span
        className={twMerge(
            `
                shrink-0
                h-5
                inline-flex items-center
                px-1.5
                rounded-md bg-fill
                text-[11px] font-medium
            `,
            color ? colors[color] : 'text-soft',
            className,
        )}
        {...props}
    />
)
