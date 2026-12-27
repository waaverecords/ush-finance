import { useEffect, useState } from 'react'
import { twMerge } from 'tailwind-merge'
import { cents, day, type Transaction } from '../format'
import { useStateData } from '../store'
import { call } from '../ipc'

/** Transactions stay out of the main state, because there can be thousands. */
export function useTransactions() {
    const s = useStateData(),
        [list, setList] = useState<Transaction[] | null>(null)
    useEffect(() => {
        let on = true
        void call('transactions').then((t) => {
            if (on) setList(t.unwrapOr([]) as Transaction[])
        })
        return () => {
            on = false
        }
    }, [s])
    return list
}
export const TransactionRow = ({ t, account = true, date }: {
    t: Transaction;
    account?: boolean;
    date?: boolean
}) => (
    <div className="flex items-center gap-3 py-2">
        <div className="min-w-0 flex-1">
            <div className={twMerge('truncate text-[13px] font-medium', t.own_move && 'text-soft')}>{t.description}</div>
            <div className="truncate text-xs text-soft">
                {[
                    date && day(t.date),
                    t.own_move ? 'Between your accounts' : (t.category ?? 'Uncategorized'),
                    account && t.account,
                ]
                    .filter(Boolean)
                    .join(' · ')}
            </div>
        </div>
        <div className={twMerge('num text-[13px] font-medium', t.own_move ? 'text-soft' : t.mine > 0 && 'text-good')}>
            {t.mine > 0 ? '+' : ''}
            {cents(t.mine)}
        </div>
    </div>
)
