import { err, ok, type Result, ResultAsync } from 'neverthrow'
import type { Context, Handlers, Value } from '../main/api'
import type { Reply } from '../main/ipc'

declare global {
    interface Window {
        'ush-finance': {
            call<K extends keyof Handlers>(name: K, body?: unknown): Promise<Reply<Value<K>>>
            onChanged(f: Context['changed']): () => void
            platform: string
        }
    }
}

export function call<K extends keyof Handlers>(name: K, body?: unknown): ResultAsync<Value<K>, string> {
    return ResultAsync.fromThrowable(
        async () => window['ush-finance'].call(name, body),
        (cause) => (cause instanceof Error ? cause.message : 'Could not reach the app.'),
    )().andThen((reply): Result<Value<K>, string> => ('error' in reply ? err(reply.error) : ok(reply.ok)))
}
