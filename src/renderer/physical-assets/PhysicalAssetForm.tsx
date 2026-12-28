import { useState } from 'react'
import { IconSearch as Search } from '@tabler/icons-react'
import { cap, day, money, type PhysicalAsset } from '../format'
import { AsyncButton, Button, Form, Input, Modal, type FieldSpec } from '../ui'
import { useStateData } from '../store'
import { call } from '../ipc'

const HINT: Record<string, string> = {
    car: '2021 Mazda3',
    electronics: 'LG C3 65 inch OLED TV',
    lego: 'LEGO 75192 Millennium Falcon',
    'trading cards': 'Charizard, Base Set 4/102',
    furniture: 'IKEA Kivik 3-seat sofa, grey',
}
export function PhysicalAssetForm({ a, close }: {
    a: Partial<PhysicalAsset> | null;
    close(): void
}) {
    const s = useStateData(),
        [kind, setKind] = useState<string | null>(null),
        cat: string | null = a?.category ?? kind,
        l = a?.lookup ?? {},
        last = a?.checks?.[0]
    const done = () => {
        setKind(null)
        close()
    }
    const fields: FieldSpec[] =
        !cat || !a
            ? []
            : [
                  {
                      key: 'name',
                      label: 'What is it?',
                      value: a.name,
                      required: true,
                      hint: HINT[cat],
                  },
                  ...(cat === 'car'
                      ? ([
                            {
                                key: 'make',
                                label: 'Make',
                                value: l.make,
                                hint: 'Mazda',
                            },
                            {
                                key: 'model',
                                label: 'Model',
                                value: l.model,
                                hint: 'Mazda3',
                            },
                            {
                                key: 'year',
                                label: 'Year',
                                kind: 'number',
                                value: l.year,
                            },
                            {
                                key: 'km',
                                label: s.settings.distance_now === 'km' ? 'Kilometres now' : 'Miles now',
                                kind: 'number',
                                value: l.km,
                                note: 'Update it now and then: it moves the price.',
                            },
                        ] as FieldSpec[])
                      : []),
                  {
                      key: 'details',
                      label: 'Details for the price search',
                      value: a.details,
                      note:
                          cat === 'trading cards'
                              ? 'For a graded card, add the grade, such as PSA 9.'
                              : 'Exact model, size, set number and condition give a better price.',
                  },
                  {
                      key: 'value',
                      label: `Worth today, ${s.settings.currency}`,
                      kind: 'number',
                      value: a.current_value,
                      required: true,
                      note: !a.id && cat !== 'home' && !s.demo
                          ? 'Start with your best guess. We’ll check the price automatically when you add it.'
                          : 'Your best guess is fine to start.',
                  },
                  {
                      key: 'yearly_change_pct',
                      label: 'Change per year, %',
                      kind: 'number',
                      value: a.yearly_change_pct,
                      note: 'Used between price checks. Empty means the usual rate.',
                  },
                  {
                      key: 'purchase_price',
                      label: 'Price paid',
                      kind: 'number',
                      value: a.purchase_price,
                  },
                  {
                      key: 'purchase_date',
                      label: 'Bought on',
                      kind: 'date',
                      value: a.purchase_date,
                  },
              ]
    return (
        <Modal
            open={!!a}
            close={done}
            title={!cat ? 'What kind of physical asset is it?' : a?.id ? a.name : `Add: ${cat}`}
            note={
                last &&
                `Last price, ${day(last.date)}: ${money(last.value)}${last.low != null && last.high != null ? ` (most between ${money(last.low)} and ${money(last.high)})` : ''}. ${last.source.slice(0, 220)}`
            }
        >
            {a && !cat && (
                <div className="grid grid-cols-2 gap-2">
                    {s.categories.map((c) => (
                        <Button
                            key={c}
                            className="h-11 justify-start"
                            onClick={() => setKind(c)}
                        >
                            {cap(c)}
                        </Button>
                    ))}
                </div>
            )}
            {a && cat && (
                <Form
                    key={`${a.id ?? 0}${cat}`}
                    fields={fields}
                    close={done}
                    save={(v) => call('savePhysicalAsset', {
                        id: a.id,
                        category: cat,
                        card_id: l.card_id,
                        variant: l.variant,
                        ...v,
                    })}
                    extra={
                        cat === 'trading cards'
                            ? (v, set) => (
                                  <CardPicker
                                      now={
                                          v.picked ??
                                          (l.card_id ? `Linked to card ${l.card_id}${l.variant ? `, ${l.variant}` : ''}.` : null)
                                      }
                                      pick={(card_id, variant, label) =>
                                          set({
                                              card_id,
                                              variant,
                                              picked: `Picked: ${label}.`,
                                              ...(v.name ? {} : { name: label }),
                                          })
                                      }
                                  />
                              )
                            : undefined
                    }
                    remove={
                        a.id
                            ? {
                                text: 'It leaves the app with its price history.',
                                job: () => call('remove', {
                                    table: 'physical_assets',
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

function CardPicker({ now, pick }: {
    now: string | null;
    pick(id: string, variant: string, label: string): void
}) {
    const [text, setText] = useState(''),
        [found, setFound] = useState<{
            id: string;
            name: string;
            number: string;
            set: string;
            variants: string[]
        }[] | null>(null)
    const find = () => call('findCards', { text }).map(setFound)
    return (
        <div className="mb-5 rounded-xl bg-fill p-4">
            <p className="mb-2 text-[13px]">
                Pick your exact Pokémon card to follow its market price. Skip this for other cards, or graded ones.
            </p>
            <div className="flex gap-2">
                <Input
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="Charizard 4"
                    aria-label="Card name and number"
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') e.preventDefault()
                    }}
                />
                <AsyncButton
                    icon={<Search />}
                    job={find}
                    disabled={!text.trim()}
                >
                    Find
                </AsyncButton>
            </div>
            {found && (
                <div className="mt-2 max-h-44 overflow-y-auto">
                    {found.length ? (
                        found.flatMap((c) =>
                            (c.variants.length ? c.variants : ['']).map((v) => (
                                <button
                                    type="button"
                                    key={c.id + v}
                                    className="flex w-full justify-between gap-3 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-fill"
                                    onClick={() => {
                                        pick(c.id, v, `${c.name}, ${c.set} ${c.number}${v ? `, ${v}` : ''}`)
                                        setFound(null)
                                    }}
                                >
                                    <span>
                                        {c.name}{' '}
                                        <span className="text-soft">
                                            {c.set} {c.number}
                                        </span>
                                    </span>
                                    <span className="text-soft">{v}</span>
                                </button>
                            )),
                        )
                    ) : (
                        <p className="py-1 text-[13px] text-soft">No card found. Try only the name and number.</p>
                    )}
                </div>
            )}
            {now && <p className="mt-2 text-xs text-soft">{now}</p>}
        </div>
    )
}
