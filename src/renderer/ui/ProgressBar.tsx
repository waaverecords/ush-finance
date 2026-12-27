import { twMerge } from 'tailwind-merge'
import type { UIComponentProps } from './props'
import { fills } from './colors'

type ProgressBarProps = UIComponentProps<
    React.ComponentProps<'div'>,
    {
        part: number;
        color: keyof typeof fills
    }
>

export const ProgressBar = ({ part, color, className, ...props }: ProgressBarProps) => (
    <div
        className={twMerge('h-1.5 overflow-hidden rounded-full bg-fill', className)}
        {...props}
    >
        <div
            className={twMerge('h-full rounded-full transition-[width] duration-500', fills[color])}
            style={{ width: Math.max(0, Math.min(100, part * 100)) + '%' }}
        />
    </div>
)
