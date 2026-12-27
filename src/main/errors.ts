import { ResultAsync } from 'neverthrow'

export const message = (cause: unknown) =>
    cause instanceof Error && cause.message ? cause.message : 'Something went wrong.'

export function command<A extends unknown[], T>(work: (...args: A) => T) {
    return ResultAsync.fromThrowable(async (...args: A): Promise<Awaited<T>> => await work(...args), message)
}
