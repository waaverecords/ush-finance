import { useState } from 'react'
import { Form, Modal, SegmentedControl, type FieldSpec } from '../ui'
import { call } from '../ipc'

export function KeyForm({ kind, close }: {
    kind: string | null;
    close(): void
}) {
    const pair = {
        plaid: ['Plaid keys', 'Client ID', 'Production secret'],
        snaptrade: ['SnapTrade keys', 'Client ID', 'Consumer key'],
    }[kind ?? ''],
        one = {
            coinbase: 'Coinbase key',
            tavily: 'Web search key',
            marketcheck: 'Car price key',
        }[kind ?? '']
    const fields: FieldSpec[] = pair
        ? [
              {
                  key: 'id',
                  label: pair[1],
                  required: true,
              },
              {
                  key: 'secret',
                  label: pair[2],
                  kind: 'password',
                  required: true,
              },
          ]
        : [
              {
                  key: 'key',
                  label: 'Key',
                  kind: 'password',
                  required: true,
              },
          ]
    return (
        <Modal
            open={!!kind}
            close={close}
            title={pair?.[0] ?? one ?? ''}
            note="Saved in your computer's password store, never in a file."
        >
            {kind === 'coinbase' ? <CoinbaseForm close={close} /> : kind && (
                <Form
                    key={kind}
                    fields={fields}
                    close={close}
                    save={(v) => call('saveKeys', {
                        kind,
                        ...v,
                    })}
                />
            )}
        </Modal>
    )
}

function CoinbaseForm({ close }: { close(): void }) {
    const [mode, setMode] = useState('manual')
    return (
        <>
            <SegmentedControl
                aria-label="Coinbase key entry"
                className="mb-4"
                value={mode}
                options={[['manual', 'Enter manually'], ['json', 'Paste JSON']]}
                onValueChange={setMode}
            />
            <Form
                key={mode}
                close={close}
                fields={mode === 'json' ? [{
                    key: 'key',
                    label: 'Coinbase key JSON',
                    kind: 'secretArea',
                    note: 'Paste the complete JSON file for a View-only Ed25519 or ECDSA key.',
                    required: true,
                },] : [
                    {
                        key: 'id',
                        label: 'API key ID',
                        required: true,
                    },
                    {
                        key: 'secret',
                        label: 'API key secret',
                        kind: 'secretArea',
                        note: 'Paste the Ed25519 secret or the full ECDSA key including the BEGIN and END lines.',
                        required: true,
                    },
                ]}
                save={(v) => call('saveKeys', {
                    kind: 'coinbase',
                    ...v,
                })}
            />
        </>
    )
}
