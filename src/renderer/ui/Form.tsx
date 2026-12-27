import { IconRotate, IconTrash } from '@tabler/icons-react'
import { useState, type SubmitEvent, type ReactNode } from 'react'
import { twMerge } from 'tailwind-merge'
import type { UIComponentProps } from './props'
import { attempt, type Job } from '../attempt'
import { Button } from './Button'
import { ConfirmDialog } from './ConfirmDialog'
import { Input } from './Input'
import { Select } from './Select'
import { SwitchRow } from './SwitchRow'
import { FIELD } from './fieldStyles'

type FormProps = UIComponentProps<
    React.ComponentProps<'form'>,
    {
        fields: FieldSpec[]
        save(v: Values): ReturnType<Job>
        close(): void
        extra?: (v: Values, set: (more: Values) => void) => ReactNode
        remove?: {
            text: string;
            job: Job
        }
        reset?: Values
        submitLabel?: string
    }
>
export interface FieldSpec {
    key: string
    label: string
    value?: unknown
    kind?: 'text' | 'number' | 'date' | 'password' | 'area' | 'secretArea' | 'select' | 'switch'
    options?: [string, string][]
    note?: string
    hint?: string
    required?: boolean
    wide?: boolean
}
export type Values = Record<string, any>

export function Form({ fields, save, close, extra, remove, reset, submitLabel = 'Save', onSubmit, ...props }: FormProps) {
    const [v, setV] = useState<Values>(() =>
            Object.fromEntries(fields.map((f) => [f.key, f.kind === 'switch' ? !!f.value : String(f.value ?? '')])),
        ),
        [busy, setBusy] = useState(false)
    const set = (more: Values) => setV((old) => ({
        ...old,
        ...more,
    }))
    const submit = async (e: SubmitEvent<HTMLFormElement>) => {
        onSubmit?.(e)
        if (e.defaultPrevented) return
        e.preventDefault()
        setBusy(true)
        const ok = await attempt(() => save(v))
        setBusy(false)
        if (ok) close()
    }
    return (
        <form
            {...props}
            onSubmit={submit}
        >
            {extra?.(v, set)}
            <div className="grid grid-cols-2 gap-x-4 gap-y-4">
                {fields.map((f) =>
                    f.kind === 'switch' ? (
                        <div
                            key={f.key}
                            className="col-span-2"
                        >
                            <SwitchRow
                                label={f.label}
                                note={f.note}
                                checked={v[f.key]}
                                onCheckedChange={(x) => set({ [f.key]: x })}
                            />
                        </div>
                    ) : (
                        <label
                            key={f.key}
                            className={twMerge(
                                'flex flex-col gap-1.5',
                                (f.wide || !['number', 'date', 'select'].includes(f.kind ?? 'text')) && 'col-span-2',
                            )}
                        >
                            <span className="text-[13px] font-medium">{f.label}</span>
                            {f.kind === 'select' ? (
                                <Select
                                    aria-label={f.label}
                                    value={v[f.key]}
                                    options={f.options!}
                                    onValueChange={(x) => set({ [f.key]: x })}
                                />
                            ) : f.kind === 'area' || f.kind === 'secretArea' ? (
                                <textarea
                                    spellCheck={f.kind === 'secretArea' ? false : undefined}
                                    autoComplete={f.kind === 'secretArea' ? 'off' : undefined}
                                    required={f.required}
                                    value={v[f.key]}
                                    onChange={(e) => set({ [f.key]: e.target.value })}
                                    className={twMerge(FIELD, 'h-32 py-2 font-mono text-xs resize-none',
                                        f.kind === 'secretArea' && '[-webkit-text-security:disc]')}
                                />
                            ) : (
                                <Input
                                    type={f.kind ?? 'text'}
                                    required={f.required}
                                    placeholder={f.hint}
                                    value={v[f.key]}
                                    onChange={(e) => set({ [f.key]: e.target.value })}
                                    className={f.kind === 'number' ? 'num' : ''}
                                />
                            )}
                            {f.note && <span className="text-xs text-soft">{f.note}</span>}
                        </label>
                    ),
                )}
            </div>
            <div className="mt-6 flex items-center gap-2">
                {remove && (
                    <ConfirmDialog
                        title="Delete this?"
                        text={remove.text}
                        action="Delete"
                        job={() => remove.job().map(close)}
                        trigger={
                            <Button
                                variant="danger"
                                icon={<IconTrash />}
                            >
                                Delete
                            </Button>
                        }
                    />
                )}
                {reset && (
                    <Button
                        variant="plain"
                        icon={<IconRotate />}
                        onClick={() =>
                            set(
                                Object.fromEntries(
                                    fields.map((f) => [f.key, f.kind === 'switch' ? !!reset[f.key] : String(reset[f.key] ?? '')]),
                                ),
                            )
                        }
                    >
                        Reset
                    </Button>
                )}
                <span className="flex-1" />
                <Button onClick={close}>Cancel</Button>
                <Button
                    variant="main"
                    type="submit"
                    busy={busy}
                >
                    {submitLabel}
                </Button>
            </div>
        </form>
    )
}
