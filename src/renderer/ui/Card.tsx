import type { ReactNode } from 'react'
import { twMerge } from 'tailwind-merge'
import type { UIComponentProps } from './props'

type CardProps = UIComponentProps<
    React.ComponentProps<'section'>,
    {
        children: ReactNode
    }
>

export const Card = ({ className, ...props }: CardProps) => (
    <section
        className={twMerge('p-5 glass rounded-2xl', className)}
        {...props}
    />
)

type CardHeaderProps = UIComponentProps<React.ComponentProps<'div'>, {
    title: string;
    note?: ReactNode;
    trailing?: ReactNode
}>
export function CardHeader({ title, note, trailing, className, ...props }: CardHeaderProps) {
    return (
        <div
            className={twMerge('mb-4 flex items-start justify-between gap-4', className)}
            {...props}
        >
            <div className="min-w-0">
                <h2 className="text-[15px] font-semibold tracking-[-0.01em]">{title}</h2>
                {note && <p className="mt-0.5 max-w-[68ch] text-[13px] text-soft">{note}</p>}
            </div>
            {trailing && <div className="shrink-0 flex items-center gap-2">{trailing}</div>}
        </div>
    )
}
