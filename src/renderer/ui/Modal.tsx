import { Dialog } from '@base-ui/react/dialog'
import { IconX } from '@tabler/icons-react'
import type { ReactNode } from 'react'
import { twMerge } from 'tailwind-merge'
import { Button } from './Button'
import type { UIComponentProps } from './props'

type ModalProps = UIComponentProps<
    Dialog.Popup.Props,
    {
        open: boolean
        close(): void
        title: string
        note?: ReactNode
        children: ReactNode
        variant?: keyof typeof variants
    }
>

const variants = {
    side: 'h-full max-w-md slide',
    center: 'max-w-lg appear',
}
const viewportClasses = {
    side: 'justify-end p-3 pt-12',
    center: 'items-center justify-center p-6 pt-12',
}

export function Modal({ open, close, title, note, children, variant = 'center', className, ...props }: ModalProps) {
    return (
        <Dialog.Root
            open={open}
            onOpenChange={(o) => !o && close()}
        >
            <Dialog.Portal>
                <Dialog.Backdrop className={`
                    fixed inset-0 z-30
                    bg-scrim/25
                    transition-opacity duration-200
                    data-ending-style:opacity-0
                    data-starting-style:opacity-0
                    dark:bg-scrim/50
                `} />
                <Dialog.Viewport className={twMerge('fixed inset-0 z-30 flex no-drag', viewportClasses[variant])}>
                    <Dialog.Popup
                        {...props}
                        className={twMerge(
                            `
                                max-h-full w-full
                                flex flex-col
                                glass-raised rounded-2xl outline-none
                            `,
                            variants[variant],
                            className,
                        )}
                    >
                        <div className={`
                            flex items-start justify-between gap-4
                            px-6 pt-5 pb-3
                        `}>
                            <div className="min-w-0">
                                <Dialog.Title className="truncate text-[17px] font-semibold tracking-[-0.01em]">
                                    {title}
                                </Dialog.Title>
                                {note && (
                                    <Dialog.Description
                                        render={<div />}
                                        className="mt-0.5 text-[13px] text-soft"
                                    >
                                        {note}
                                    </Dialog.Description>
                                )}
                            </div>
                            <Dialog.Close render={
                                    <Button
                                        variant="plain"
                                        icon={<IconX />}
                                        aria-label="Close"
                                        className="-mt-1 -mr-2"
                                    />
                                } />
                        </div>
                        <div className="min-h-0 overflow-y-auto px-6 pb-6">{children}</div>
                    </Dialog.Popup>
                </Dialog.Viewport>
            </Dialog.Portal>
        </Dialog.Root>
    )
}
