import { type Goal } from '../format'
import { Form, Modal, type FieldSpec, type Values } from '../ui'
import { useStateData } from '../store'
import { call } from '../ipc'

export function GoalForm({ g, close }: {
    g: Partial<Goal> | null;
    close(): void
}) {
    const s = useStateData()
    return (
        <Modal
            open={!!g}
            close={close}
            title={g?.id ? g.name : 'Add a goal'}
        >
            {g && (
                <Form
                    key={g.id ?? 0}
                    close={close}
                    save={(v) => call('saveGoal', {
                        id: g.id,
                        ...v,
                    })}
                    remove={
                        g.id
                            ? {
                                text: 'Only the goal goes away. Your accounts stay.',
                                job: () => call('remove', {
                                    table: 'goals',
                                    id: g.id,
                                }),
                            }
                            : undefined
                    }
                    fields={[
                        {
                            key: 'name',
                            label: 'What is it for?',
                            value: g.name,
                            required: true,
                            hint: 'Trip to Japan',
                        },
                        {
                            key: 'target',
                            label: `Amount needed, ${s.settings.currency}`,
                            kind: 'number',
                            value: g.target,
                            required: true,
                        },
                        {
                            key: 'target_date',
                            label: 'By when',
                            kind: 'date',
                            value: g.target_date,
                            required: true,
                        },
                        {
                            key: 'account_id',
                            label: 'Where the money sits',
                            kind: 'select',
                            wide: true,
                            value: g.account_id ?? '',
                            options: [
                                ['', "I'll type the amount"],
                                ...s.accounts
                                    .filter((a) => a.grp !== 'debt' && a.counted)
                                    .map((a) => [String(a.id), a.name] as [string, string]),
                            ],
                        },
                        {
                            key: 'saved',
                            label: 'Saved so far',
                            kind: 'number',
                            value: g.saved,
                            note: 'Ignored if you pick an account.',
                        },
                        {
                            key: 'monthly',
                            label: 'I put in each month',
                            kind: 'number',
                            value: g.monthly,
                        },
                        {
                            key: 'return_pct',
                            label: 'Growth per year, %',
                            kind: 'number',
                            value: g.return_pct ?? 2.5,
                        },
                    ]}
                />
            )}
        </Modal>
    )
}

export function RetirementForm({ open, close }: {
    open: boolean;
    close(): void
}) {
    const s = useStateData(),
        f = (key: string, label: string, note?: string, wide?: boolean): FieldSpec => ({
            key,
            label,
            note,
            wide,
            kind: 'number',
            value: (s.settings as Values)[key],
        })
    return (
        <Modal
            open={open}
            close={close}
            title="Retirement plan"
            note="All amounts are before tax, in today's dollars."
        >
            {open && (
                <Form
                    close={close}
                    reset={s.defaults}
                    save={(v) => call('saveSettings', v)}
                    fields={[
                        f('birth_year', 'Birth year'),
                        f('retirement_age', 'Retire at age'),
                        f('retirement_income_yearly', 'Yearly income wanted'),
                        f('retirement_monthly', 'Saved each month', 'Include what your employer adds.'),
                        f(
                            'pensions_yearly',
                            'Yearly pensions expected',
                            'QPP or CPP, OAS and any pension from work. Your Retraite Québec or Service Canada account shows your estimate.',
                            true,
                        ),
                        f('return_pct', 'Growth per year, %'),
                        f('volatility_pct', 'Ups and downs, % a year'),
                        f('inflation_pct', 'Inflation, %'),
                        f('withdrawal_pct', 'Withdrawn each year, %', '4% is a common rule of thumb.'),
                    ]}
                />
            )}
        </Modal>
    )
}
