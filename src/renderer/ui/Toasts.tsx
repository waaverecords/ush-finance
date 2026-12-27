import { Toast } from '@base-ui/react/toast'
import { IconTag, IconCircleCheck, IconAlertCircle, IconX } from '@tabler/icons-react'
import { twMerge } from 'tailwind-merge'
import type { UIComponentProps } from './props'

type ToastsProps = UIComponentProps<Toast.Viewport.Props>

export const toasts = Toast.createToastManager()
export const say = (title: string) => {
    toasts.add({
        title,
        timeout: 6000,
    })
}

export const Toasts = ({ className, ...props }: ToastsProps) => (
    <Toast.Provider
        toastManager={toasts}
        limit={3}
    >
        <Toast.Portal>
            <Toast.Viewport
                className={twMerge(
                    `
                        fixed right-5 bottom-5 z-50
                        w-88
                        flex flex-col
                    `,
                    className,
                )}
                {...props}
            >
                <ToastList />
            </Toast.Viewport>
        </Toast.Portal>
    </Toast.Provider>
)

function ToastList() {
    const { toasts, close } = Toast.useToastManager()
    return toasts.map((t) => (
        <Toast.Root
            key={t.id}
            toast={t}
            className="mt-2 glass-raised rounded-xl slide"
        >
            <Toast.Content className={`
                flex items-start gap-3
                py-3 pr-2 pl-4
            `}>
                {t.actionProps && (
                    <span
                        aria-hidden
                        className={twMerge(
                            `
                                mt-1 shrink-0
                                size-9
                                grid place-items-center
                                rounded-xl
                            `,
                            t.type === 'success' ? 'bg-good/12 text-good' : 'bg-warn/12 text-warn',
                        )}
                    >
                        {t.type === 'review' ? (
                            <IconTag size={18} />
                        ) : t.type === 'success' ? (
                            <IconCircleCheck size={18} />
                        ) : (
                            <IconAlertCircle size={18} />
                        )}
                    </span>
                )}
                <div className="flex-1 pt-0.5 text-[13px]">
                    <Toast.Title className={t.actionProps ? 'text-sm font-semibold' : undefined} />
                    <Toast.Description className="mt-0.5 text-soft" />
                    {t.actionProps && (
                        <Toast.Action
                            className={`
                                mt-3 mb-1
                                h-8
                                inline-flex items-center gap-2
                                px-3
                                rounded-lg bg-accent/12
                                font-semibold text-accent
                                transition-colors
                                hover:bg-accent/20
                                active:bg-accent/25
                            `}
                            onClick={() => close(t.id)}
                        />
                    )}
                </div>
                <Toast.Close
                    aria-label="Close"
                    className={`
                        size-6
                        grid place-items-center
                        rounded-md
                        text-soft
                        hover:bg-fill hover:text-ink
                    `}
                >
                    <IconX size={15} />
                </Toast.Close>
            </Toast.Content>
        </Toast.Root>
    ))
}
