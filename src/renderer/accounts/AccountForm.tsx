import { GROUP, type Account } from '../format'
import { Form, Modal, type FieldSpec } from '../ui'
import { useStateData } from '../store'
import { call } from '../ipc'

export function AccountForm({ a, close }: {
    a: Partial<Account> | null;
    close(): void
}) {
    const s = useStateData(),
        linked = !!a?.source && a.source !== 'manual',
        removable = a?.id && (!linked || a.source === 'file' || a.gone)
    const fields: (FieldSpec | false)[] = a
        ? [
              {
                  key: 'name',
                  label: 'Name',
                  value: a.name,
                  required: true,
              },
              {
                  key: 'grp',
                  label: 'Type',
                  kind: 'select',
                  value: a.grp ?? 'cash',
                  options: ['cash', 'investments', 'retirement', 'crypto', 'debt'].map((g) => [
                      g,
                      g === 'debt' ? 'Debt' : GROUP[g],
                  ]),
              },
              !a.id && {
                  key: 'currency',
                  label: 'Currency',
                  kind: 'select',
                  value: s.settings.currency,
                  options: s.currencies.map((c) => [c, c]),
              },
              !linked && {
                  key: 'balance',
                  label: a.id ? `Balance (${a.currency})` : 'Balance',
                  kind: 'number',
                  value: a.balance,
                  required: true,
                  note: 'For a debt, type what you owe.',
              },
              {
                  key: 'share_pct',
                  label: 'Your share, %',
                  kind: 'number',
                  value: a.share_pct ?? 100,
                  note: 'Use 50 if you split it with someone.',
              },
              {
                  key: 'interest_rate',
                  label: 'Interest, % a year',
                  kind: 'number',
                  value: a.interest_rate,
                  note: 'For debts and savings.',
              },
              {
                  key: 'wrapper',
                  label: 'Registered plan, if any',
                  value: a.wrapper,
                  hint: 'TFSA, RRSP, FHSA',
              },
              !!a.id && {
                  key: 'included',
                  label: 'Count it in my net worth',
                  kind: 'switch',
                  value: a.included,
              },
          ]
        : []
    return (
        <Modal
            open={!!a}
            close={close}
            title={a?.id ? 'Edit account' : 'Add an account or debt'}
            note={a?.id ? undefined : "For anything that can't be connected, such as a retirement plan at work."}
        >
            {a && (
                <Form
                    key={a.id ?? 0}
                    fields={fields.filter((f) => f !== false)}
                    save={(v) => call('saveAccount', {
                        id: a.id,
                        ...v,
                    })}
                    close={close}
                    remove={
                        removable
                            ? {
                                text: 'It leaves the app with its transactions. Your net worth history stays.',
                                job: () => call('remove', {
                                    table: 'accounts',
                                    id: a.id,
                                }),
                            }
                            : undefined
                    }
                />
            )}
        </Modal>
    )
}
