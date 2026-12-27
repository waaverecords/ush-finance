import type { ResultAsync } from 'neverthrow'
import { say } from './ui/Toasts'

export type Job = () => ResultAsync<unknown, string>

export async function attempt(job: Job) {
    const result = await job()
    if (result.isErr()) say(result.error)
    return result.isOk()
}
