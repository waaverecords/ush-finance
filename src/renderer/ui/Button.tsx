import { useState, type ReactNode } from 'react'
import { twMerge } from 'tailwind-merge'
import { attempt, type Job } from '../attempt'
import type { UIComponentProps } from './props'

type ButtonProps = UIComponentProps<
    React.ComponentProps<'button'>,
    {
        variant?: keyof typeof variants
        icon?: ReactNode
        busy?: boolean
        children?: ReactNode
    }
>

const variants = {
    main: 'bg-button shadow-button text-on-button hover:brightness-110',
    quiet: 'bg-fill hover:bg-line',
    plain: 'text-soft hover:bg-fill hover:text-ink',
    danger: 'text-bad hover:bg-fill',
}

export function Button({ variant = 'quiet', icon, busy, children, className, disabled, ...props }: ButtonProps) {
    return (
        <button
            type="button"
            disabled={disabled || busy}
            className={twMerge(
                `
                    shrink-0
                    h-9
                    inline-flex items-center justify-center gap-2
                    rounded-xl
                    text-[13px] font-medium whitespace-nowrap
                    no-drag transition
                    disabled:pointer-events-none disabled:opacity-45
                `,
                children ? 'px-3.5' : 'w-9',
                variants[variant],
                className,
            )}
            {...props}
        >
            {icon && (
                <span className={twMerge('grid place-items-center [&>svg]:size-4 [&>svg]:[stroke-width:1.9]', busy && 'animate-spin')}>
                    {icon}
                </span>
            )}
            {children}
        </button>
    )
}

type AsyncButtonProps = UIComponentProps<ButtonProps, {
    job: Job;
    children?: ReactNode
}>
export function AsyncButton({ job, onClick, ...props }: AsyncButtonProps) {
    const [busy, setBusy] = useState(false)
    return (
        <Button
            {...props}
            busy={busy || props.busy}
            onClick={async (event) => {
                onClick?.(event)
                if (event.defaultPrevented) return
                setBusy(true)
                try {
                    await attempt(job)
                } finally {
                    setBusy(false)
                }
            }}
        />
    )
}
