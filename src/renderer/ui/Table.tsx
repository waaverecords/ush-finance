import type { ReactNode } from 'react'
import { twMerge } from 'tailwind-merge'
import type { UIComponentProps } from './props'

type TableProps = UIComponentProps<
    React.ComponentProps<'table'>,
    {
        heads: string[];
        rows: ReactNode[][];
    }
>

export function Table({ heads, rows, className, ...props }: TableProps) {
    const side = (i: number) => (i ? 'text-right num' : 'text-left')
    return (
        <div className="overflow-x-auto">
            <table
                className={twMerge('w-full text-[13px]', className)}
                {...props}
            >
                <thead>
                    <tr className="text-xs text-soft">
                        {heads.map((h, i) => (
                            <th
                                key={h}
                                scope="col"
                                className={twMerge('pr-4 pb-2 font-medium last:pr-0', side(i))}
                            >
                                {h}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {rows.map((r, i) => (
                        <tr
                            key={i}
                            className="border-t border-line"
                        >
                            {r.map((c, j) => (
                                <td
                                    key={j}
                                    className={twMerge('py-2 pr-4 last:pr-0', side(j))}
                                >
                                    {c}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    )
}
