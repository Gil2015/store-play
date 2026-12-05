import { ChevronDown } from 'lucide-react'
import { useId, useRef } from 'react'
import type { ComponentPropsWithoutRef } from 'react'

export function Select(props: ComponentPropsWithoutRef<'select'>) {
  return <span className="single-select">
    <select {...props} />
    <ChevronDown className="select-chevron" size={13} aria-hidden="true" />
  </span>
}

type FilterOption = { id: string; label: string }

type MultiSelectProps = {
  label: string
  options: readonly FilterOption[]
  selected: readonly string[]
  expanded: boolean
  onExpandedChange: (expanded: boolean) => void
  onToggle: (id: string) => void
}

export function MultiSelect({ label, options, selected, expanded, onExpandedChange, onToggle }: MultiSelectProps) {
  const optionsId = useId()
  const trigger = useRef<HTMLButtonElement>(null)

  return (
    <div className="multi-select" onBlur={event => {
      if (expanded && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) onExpandedChange(false)
    }} onKeyDown={event => {
      if (expanded && event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onExpandedChange(false)
        trigger.current?.focus()
      }
    }}>
      <button type="button" className="multi-select-trigger" ref={trigger} disabled={options.length === 0}
        aria-label={label} aria-describedby={selected.length ? `${optionsId}-count` : undefined}
        aria-expanded={expanded} aria-controls={optionsId} data-selected={selected.length > 0 || undefined}
        onClick={() => onExpandedChange(!expanded)}>
        <span>{label}</span>
        {selected.length > 0 && <span className="multi-select-count" aria-hidden="true">{selected.length}</span>}
        <ChevronDown className="select-chevron" size={13} aria-hidden="true" />
      </button>
      {selected.length > 0 && <span className="multi-select-description" id={`${optionsId}-count`}>已选 {selected.length} 项</span>}
      <div className="multi-select-options" id={optionsId} role="group" aria-label={`${label}选项`} hidden={!expanded}>
        {options.map(({ id, label: option }) => (
          <label className="multi-select-option" key={id}>
            <input type="checkbox" checked={selected.includes(id)} onChange={() => onToggle(id)} />
            <span>{option}</span>
          </label>
        ))}
      </div>
    </div>
  )
}
