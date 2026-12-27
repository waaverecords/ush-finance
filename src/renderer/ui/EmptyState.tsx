import type { ReactNode } from 'react'
import { twMerge } from 'tailwind-merge'
import type { UIComponentProps } from './props'

type EmptyStateProps = UIComponentProps<
    React.ComponentProps<'div'>,
    {
        icon: ReactNode;
        title: string;
        children: ReactNode;
        action?: ReactNode
    }
>

export function EmptyState({ icon, title, children, action, className, ...props }: EmptyStateProps) {
    return (
        <div
            className={twMerge(
                `
                    flex flex-col items-center
                    px-6 py-10
                    text-center
                `,
                className,
            )}
            {...props}
        >
            <div className={`
                mb-3
                size-11
                grid place-items-center
                rounded-2xl bg-fill
                text-soft
                [&>svg]:size-5 [&>svg]:[stroke-width:1.7]
            `}>
                {icon}
            </div>
            <h3 className="font-semibold">{title}</h3>
            <p className="mt-1 max-w-[46ch] text-[13px] text-soft">{children}</p>
            {action && <div className="mt-4 flex gap-2">{action}</div>}
        </div>
    )
}
