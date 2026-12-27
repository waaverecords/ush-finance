import { twMerge } from 'tailwind-merge'
import type { UIComponentProps } from './props'
import { fills } from './colors'

type ColorDotProps = UIComponentProps<
    React.ComponentProps<'span'>,
    {
        color: keyof typeof fills
    }
>
export const ColorDot = ({ color, className, ...props }: ColorDotProps) => (
    <span
        className={twMerge(
            'shrink-0 size-2.5 rounded-[4px]',
            fills[color],
            className,
        )}
        {...props}
    />
)
