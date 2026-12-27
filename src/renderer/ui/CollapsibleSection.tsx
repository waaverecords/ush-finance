import { Collapsible } from '@base-ui/react/collapsible'
import { IconChevronRight } from '@tabler/icons-react'
import type { ReactNode } from 'react'
import type { UIComponentProps } from './props'

type CollapsibleSectionProps = UIComponentProps<
    Collapsible.Root.Props,
    {
        label: string;
        children: ReactNode
    }
>
export function CollapsibleSection({ label, children, ...props }: CollapsibleSectionProps) {
    return (
        <Collapsible.Root {...props}>
            <Collapsible.Trigger className={`
                -mx-1.5
                h-8
                inline-flex items-center gap-1
                px-1.5
                rounded-lg
                text-[13px] font-medium text-soft
                group
                hover:text-ink
            `}>
                <IconChevronRight
                    size={14}
                    className="transition-transform group-data-panel-open:rotate-90"
                />
                {label}
            </Collapsible.Trigger>
            <Collapsible.Panel className={`
                h-(--collapsible-panel-height)
                overflow-hidden
                transition-[height] duration-200
                data-ending-style:h-0
                data-starting-style:h-0
            `}>
                <div className="pt-3">{children}</div>
            </Collapsible.Panel>
        </Collapsible.Root>
    )
}
