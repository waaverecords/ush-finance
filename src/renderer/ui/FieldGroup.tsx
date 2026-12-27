import type { ReactNode } from 'react'
import { twMerge } from 'tailwind-merge'
import type { UIComponentProps } from './props'

type FieldGroupProps = UIComponentProps<
    React.ComponentProps<'div'>,
    {
        label: string;
        note?: string;
        children: ReactNode
    }
>

export function FieldGroup({ label, note, children, className, ...props }: FieldGroupProps) {
    return (
        <div
            className={twMerge('flex flex-col gap-1.5', className)}
            {...props}
        >
            <span className="text-[13px] font-medium">{label}</span>
            {children}
            {note && <span className="text-xs text-soft">{note}</span>}
        </div>
    )
}
