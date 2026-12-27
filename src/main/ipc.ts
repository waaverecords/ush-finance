import type { ResultAsync } from 'neverthrow'
import type { Handlers } from './api'

export type Reply<T> = { ok: T } | { error: string }

export function invoke(handlers: Handlers, name: string, body?: unknown): Promise<Reply<unknown>> {
    if (!Object.hasOwn(handlers, name)) return Promise.resolve({ error: 'Not allowed.' })
    const handle = handlers[name as keyof Handlers] as (body: unknown) => ResultAsync<unknown, string>
    return handle(body ?? {}).match(ok => ({ ok }), error => ({ error }))
}
