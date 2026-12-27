import { twMerge } from 'tailwind-merge'
import type { UIComponentProps } from './props'
import { FIELD } from './fieldStyles'

type InputProps = UIComponentProps<React.ComponentProps<'input'>>

export const Input = ({ className, ...props }: InputProps) => (
    <input
        autoComplete="off"
        step="any"
        className={twMerge(FIELD, className)}
        {...props}
    />
)
