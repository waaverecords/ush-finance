import { Form, Modal, type FieldSpec } from '../ui'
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
                  label: kind === 'coinbase' ? 'Paste the whole key file' : 'Key',
                  kind: kind === 'coinbase' ? 'area' : 'password',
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
            {kind && (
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
