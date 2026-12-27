import { AlertDialog } from '@base-ui/react/alert-dialog'
import { IconTrash } from '@tabler/icons-react'
import { useState } from 'react'
import { twMerge } from 'tailwind-merge'
import { AsyncButton, Button } from './Button'
import type { Job } from '../attempt'
import type { UIComponentProps } from './props'

type ConfirmDialogProps = UIComponentProps<
    AlertDialog.Popup.Props,
    {
        title: string;
        text: string;
        action: string;
        job: Job;
        trigger: React.ReactElement<Record<string, unknown>>
    }
>

export function ConfirmDialog({ title, text, action, job, trigger, className, ...props }: ConfirmDialogProps) {
    const [open, setOpen] = useState(false)
    return (
        <AlertDialog.Root
            open={open}
            onOpenChange={setOpen}
        >
            <AlertDialog.Trigger render={trigger} />
            <AlertDialog.Portal>
                <AlertDialog.Backdrop className={`
                    fixed inset-0 z-40
                    bg-scrim/35
                    transition-opacity duration-200
                    data-ending-style:opacity-0
                    data-starting-style:opacity-0
                `} />
                <AlertDialog.Viewport className={`
                    fixed inset-0 z-40
                    flex items-center justify-center
                    p-6
                `}>
                    <AlertDialog.Popup
                        className={twMerge(
                            `
                                w-full max-w-sm
                                p-6
                                glass-raised rounded-2xl outline-none
                                appear
                            `,
                            className,
                        )}
                        {...props}
                    >
                        <AlertDialog.Title className="font-semibold">{title}</AlertDialog.Title>
                        <AlertDialog.Description className="mt-1.5 text-[13px] text-soft">{text}</AlertDialog.Description>
                        <div className="mt-5 flex justify-end gap-2">
                            <AlertDialog.Close render={<Button>Cancel</Button>} />
                            <AsyncButton
                                variant="danger"
                                icon={<IconTrash />}
                                job={() => job().map(() => setOpen(false))}
                            >
                                {action}
                            </AsyncButton>
                        </div>
                    </AlertDialog.Popup>
                </AlertDialog.Viewport>
            </AlertDialog.Portal>
        </AlertDialog.Root>
    )
}
