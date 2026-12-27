import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { twMerge } from 'tailwind-merge'
import { color, day, GROUP, isHidden, money, month, percent, short } from '../format'
import { ColorDot } from '../ui'

function useWidth() {
    const ref = useRef<HTMLDivElement>(null),
        [width, setWidth] = useState(0)
    useLayoutEffect(() => {
        const watch = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)))
        watch.observe(ref.current!)
        return () => watch.disconnect()
    }, [])
    return [ref, width] as const
}
function ticks(lo: number, hi: number, count = 4) {
    const span = hi - lo || Math.abs(hi) || 1,
        raw = span / count,
        p = 10 ** Math.floor(Math.log10(raw)),
        step = [1, 2, 2.5, 5, 10].find((m) => m * p >= raw)! * p,
        out: number[] = []
    for (let v = Math.floor(lo / step) * step; v < hi + step * 0.999; v += step) out.push(v)
    return out.length > 1 ? out : [out[0], out[0] + step]
}
const TEXT = 'fill-[var(--soft)] text-[11px] num'
function Bubble({ x, width, children }: {
    x: number;
    width: number;
    children: ReactNode
}) {
    const right = x > width / 2
    return (
        <div
            className="glass-raised pointer-events-none absolute top-0 z-10 rounded-xl px-3 py-2 text-xs whitespace-nowrap"
            style={right ? { right: width - x + 12 } : { left: x + 12 }}
        >
            {children}
        </div>
    )
}

/** Net worth over time. */
export function TrendChart({
    rows,
    height = 260,
}: {
    rows: {
        date: string;
        net_worth: number;
        debts?: number
    }[]
    height?: number
}) {
    const [ref, W] = useWidth(),
        [over, setOver] = useState<number | null>(null),
        id = useId()
    const t = rows.map((r) => Date.parse(r.date)),
        v = rows.map((r) => r.net_worth),
        scale = ticks(Math.min(...v), Math.max(...v)),
        lo = scale[0],
        hi = scale.at(-1)!
    const L = isHidden() ? 4 : 48,
        B = height - 24,
        X = (i: number) => L + ((t[i] - t[0]) / (t.at(-1)! - t[0] || 1)) * (W - L - 8),
        Y = (n: number) => B - ((n - lo) / (hi - lo)) * (B - 10)
    const line = 'M' + v.map((n, i) => `${X(i).toFixed(1)},${Y(n).toFixed(1)}`).join('L')
    return (
        <div
            ref={ref}
            className="relative"
            style={{ height }}
        >
            {W > 0 && (
                <svg
                    width={W}
                    height={height}
                    role="img"
                    aria-label={`Net worth from ${money(v[0])} to ${money(v.at(-1)!)}`}
                    onPointerLeave={() => setOver(null)}
                    onPointerMove={(e) => {
                        const x = e.clientX - e.currentTarget.getBoundingClientRect().left
                        setOver(t.reduce((best, _, i) => (Math.abs(X(i) - x) < Math.abs(X(best) - x) ? i : best), 0))
                    }}
                >
                    <defs>
                        <linearGradient
                            id={id}
                            x1="0"
                            x2="0"
                            y1="0"
                            y2="1"
                        >
                            <stop
                                offset="0"
                                stopColor="var(--accent)"
                                stopOpacity="0.24"
                            />
                            <stop
                                offset="1"
                                stopColor="var(--accent)"
                                stopOpacity="0"
                            />
                        </linearGradient>
                    </defs>
                    {scale.map((n) => (
                        <g key={n}>
                            <line
                                x1={L}
                                x2={W}
                                y1={Y(n)}
                                y2={Y(n)}
                                stroke="var(--line)"
                            />
                            <text
                                x={L - 10}
                                y={Y(n) + 4}
                                textAnchor="end"
                                className={TEXT}
                            >
                                {short(n)}
                            </text>
                        </g>
                    ))}
                    <text
                        x={L}
                        y={height - 4}
                        className={TEXT}
                    >
                        {day(rows[0].date)}
                    </text>
                    <text
                        x={W - 8}
                        y={height - 4}
                        textAnchor="end"
                        className={TEXT}
                    >
                        {day(rows.at(-1)!.date)}
                    </text>
                    <path
                        d={`${line}L${X(v.length - 1)},${B}L${X(0)},${B}Z`}
                        fill={`url(#${id})`}
                    />
                    <path
                        d={line}
                        fill="none"
                        stroke="var(--accent)"
                        strokeWidth="2"
                        strokeLinejoin="round"
                        strokeLinecap="round"
                    />
                    {over != null && (
                        <>
                            <line
                                x1={X(over)}
                                x2={X(over)}
                                y1={10}
                                y2={B}
                                stroke="var(--soft)"
                                strokeOpacity="0.5"
                            />
                            <circle
                                cx={X(over)}
                                cy={Y(v[over])}
                                r="5"
                                fill="var(--accent)"
                                stroke="var(--raised)"
                                strokeWidth="2"
                            />
                        </>
                    )}
                </svg>
            )}
            {over != null && (
                <Bubble
                    x={X(over)}
                    width={W}
                >
                    <div className="num text-sm font-semibold">{money(v[over])}</div>
                    <div className="text-soft">{day(rows[over].date)}</div>
                </Bubble>
            )}
        </div>
    )
}

/** Money in and out per month. */
export function FlowChart({
    rows,
    height = 200,
}: {
    rows: {
        month: string;
        in: number;
        out: number;
        left: number
    }[]
    height?: number
}) {
    const [ref, W] = useWidth(),
        [over, setOver] = useState<number | null>(null)
    const scale = ticks(0, Math.max(...rows.flatMap((r) => [r.in, r.out]), 1), 3),
        hi = scale.at(-1)!,
        L = isHidden() ? 4 : 44,
        B = height - 24,
        Y = (n: number) => B - (n / hi) * (B - 8),
        step = (W - L) / rows.length,
        w = Math.min(18, step / 3.4),
        C = (i: number) => L + step * (i + 0.5)
    const bar = (x: number, n: number) => {
        const y = Y(n),
            r = Math.min(4, B - y)
        return `M${x},${B}V${y + r}q0,${-r} ${r},${-r}h${w - 2 * r}q${r},0 ${r},${r}V${B}z`
    }
    return (
        <div>
            <div className="mb-3 flex gap-4 text-xs text-soft">
                <span className="flex items-center gap-1.5">
                    <ColorDot color="cash" />
                    In
                </span>
                <span className="flex items-center gap-1.5">
                    <ColorDot color="investments" />
                    Out
                </span>
            </div>
            <div
                ref={ref}
                className="relative"
                style={{ height }}
            >
                {W > 0 && (
                    <svg
                        width={W}
                        height={height}
                        role="img"
                        aria-label="Money in and out per month"
                        onPointerLeave={() => setOver(null)}
                    >
                        {scale.map((n) => (
                            <g key={n}>
                                <line
                                    x1={L}
                                    x2={W}
                                    y1={Y(n)}
                                    y2={Y(n)}
                                    stroke="var(--line)"
                                />
                                <text
                                    x={L - 10}
                                    y={Y(n) + 4}
                                    textAnchor="end"
                                    className={TEXT}
                                >
                                    {short(n)}
                                </text>
                            </g>
                        ))}
                        {rows.map((r, i) => (
                            <g
                                key={r.month}
                                onPointerEnter={() => setOver(i)}
                            >
                                <rect
                                    x={C(i) - step / 2}
                                    width={step}
                                    height={height}
                                    rx="8"
                                    fill={over === i ? 'var(--fill)' : 'transparent'}
                                />
                                {r.in > 0 && (
                                    <path
                                        d={bar(C(i) - w - 1, r.in)}
                                        fill="var(--cash)"
                                    />
                                )}
                                {r.out > 0 && (
                                    <path
                                        d={bar(C(i) + 1, r.out)}
                                        fill="var(--investments)"
                                    />
                                )}
                                <text
                                    x={C(i)}
                                    y={height - 6}
                                    textAnchor="middle"
                                    className={TEXT}
                                >
                                    {month(r.month)}
                                </text>
                            </g>
                        ))}
                    </svg>
                )}
                {over != null && (
                    <Bubble
                        x={C(over)}
                        width={W}
                    >
                        <div className="mb-1 font-semibold">{month(rows[over].month)}</div>
                        {(
                            [
                                ['In', rows[over].in],
                                ['Out', rows[over].out],
                                ['Left over', rows[over].left],
                            ] as const
                        ).map(([k, n]) => (
                            <div
                                key={k}
                                className="num flex justify-between gap-5"
                            >
                                <span className="text-soft">{k}</span>
                                {money(n)}
                            </div>
                        ))}
                    </Bubble>
                )}
            </div>
        </div>
    )
}

/** Retirement savings by year: the middle outcome, with bad to good markets shaded. */
export function RangeChart({
    rows,
    target,
    startAge,
    height = 230,
}: {
    rows: {
        year: number;
        bad: number;
        middle: number;
        good: number
    }[]
    target?: number
    startAge: number
    height?: number
}) {
    const [ref, W] = useWidth(),
        [over, setOver] = useState<number | null>(null),
        n = rows.length - 1
    const scale = ticks(0, Math.max(...rows.map((r) => r.good), target ?? 0)),
        hi = scale.at(-1)!,
        L = isHidden() ? 4 : 48,
        B = height - 24,
        X = (i: number) => L + (i / n) * (W - L - 8),
        Y = (v: number) => B - (v / hi) * (B - 10)
    const pts = (k: 'bad' | 'middle' | 'good') => rows.map((r, i) => `${X(i).toFixed(1)},${Y(r[k]).toFixed(1)}`)
    return (
        <div
            ref={ref}
            className="relative"
            style={{ height }}
        >
            {W > 0 && (
                <svg
                    width={W}
                    height={height}
                    role="img"
                    aria-label="Savings until retirement"
                    onPointerLeave={() => setOver(null)}
                    onPointerMove={(e) =>
                        setOver(
                            Math.max(
                                0,
                                Math.min(
                                    n,
                                    Math.round(
                                        ((e.clientX - e.currentTarget.getBoundingClientRect().left - L) / (W - L - 8)) * n,
                                    ),
                                ),
                            ),
                        )
                    }
                >
                    {scale.map((v) => (
                        <g key={v}>
                            <line
                                x1={L}
                                x2={W}
                                y1={Y(v)}
                                y2={Y(v)}
                                stroke="var(--line)"
                            />
                            <text
                                x={L - 10}
                                y={Y(v) + 4}
                                textAnchor="end"
                                className={TEXT}
                            >
                                {short(v)}
                            </text>
                        </g>
                    ))}
                    <text
                        x={L}
                        y={height - 4}
                        className={TEXT}
                    >
                        Age {startAge}
                    </text>
                    <text
                        x={W - 8}
                        y={height - 4}
                        textAnchor="end"
                        className={TEXT}
                    >
                        Age {startAge + n}
                    </text>
                    <path
                        d={`M${pts('good').join('L')}L${pts('bad').reverse().join('L')}Z`}
                        fill="var(--accent)"
                        fillOpacity="0.16"
                    />
                    <path
                        d={`M${pts('middle').join('L')}`}
                        fill="none"
                        stroke="var(--accent)"
                        strokeWidth="2"
                        strokeLinejoin="round"
                    />
                    {target && (
                        <>
                            <line
                                x1={L}
                                x2={W}
                                y1={Y(target)}
                                y2={Y(target)}
                                stroke="var(--soft)"
                                strokeDasharray="4 4"
                            />
                            <text
                                x={L + 6}
                                y={Y(target) - 6}
                                className={TEXT}
                            >
                                Needed
                            </text>
                        </>
                    )}
                    {over != null && (
                        <>
                            <line
                                x1={X(over)}
                                x2={X(over)}
                                y1={10}
                                y2={B}
                                stroke="var(--soft)"
                                strokeOpacity="0.5"
                            />
                            <circle
                                cx={X(over)}
                                cy={Y(rows[over].middle)}
                                r="5"
                                fill="var(--accent)"
                                stroke="var(--raised)"
                                strokeWidth="2"
                            />
                        </>
                    )}
                </svg>
            )}
            {over != null && (
                <Bubble
                    x={X(over)}
                    width={W}
                >
                    <div className="mb-1 font-semibold">Age {startAge + over}</div>
                    {(
                        [
                            ['Good markets', rows[over].good],
                            ['Middle', rows[over].middle],
                            ['Bad markets', rows[over].bad],
                        ] as const
                    ).map(([k, v]) => (
                        <div
                            key={k}
                            className="num flex justify-between gap-5"
                        >
                            <span className="text-soft">{k}</span>
                            {money(v)}
                        </div>
                    ))}
                </Bubble>
            )}
        </div>
    )
}

/** What you own, by kind, as one bar. The list under it names every part. */
export function Mix({ groups, tall }: {
    groups: Record<string, number>;
    tall?: boolean
}) {
    const parts = Object.entries(groups).filter(([, v]) => v > 0),
        total = parts.reduce((t, [, v]) => t + v, 0)
    return (
        <div
            className={twMerge('flex w-full gap-0.5', tall ? 'h-3' : 'h-2')}
            role="img"
            aria-label={parts.map(([k, v]) => `${GROUP[k]} ${percent((100 * v) / total, 0)}`).join(', ')}
        >
            {parts.map(([k, v]) => (
                <div
                    key={k}
                    title={`${GROUP[k]}: ${money(v)}`}
                    className="min-w-1 rounded-[3px] first:rounded-l-full last:rounded-r-full"
                    style={{
                        width: `${(100 * v) / total}%`,
                        background: color(k),
                    }}
                />
            ))}
        </div>
    )
}
