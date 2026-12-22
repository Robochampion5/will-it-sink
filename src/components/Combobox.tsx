'use client'

import { useId, useState, type ReactNode } from 'react'

interface Props<T> {
  label: string
  placeholder: string
  selected: T | 'unlisted' | null
  unlistedLabel: string
  match: (text: string) => T[]
  text: (item: T) => string // shown in the box once chosen
  row: (item: T) => ReactNode
  optionKey: (item: T) => string
  onSelect: (choice: T | 'unlisted') => void
}

/** WAI-ARIA combobox with list autocomplete. "Not listed" is always the last option. */
export function Combobox<T>({ label, placeholder, selected, unlistedLabel, match, text, row, optionKey, onSelect }: Props<T>) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState<string | null>(null) // null: not typing, so the box shows the choice
  const [moved, setMoved] = useState<number | null>(null)

  const shown = selected === null ? '' : selected === 'unlisted' ? unlistedLabel : text(selected)
  const options: (T | 'unlisted')[] = open ? [...match(query ?? ''), 'unlisted'] : []
  // Enter takes only what the driver typed for or moved to: nothing (-1) for an empty box, a name with no match, or a word like "road" that fits them all.
  const narrowed = !!query && options.length > 1 && options.length <= match('').length
  const start = query === null && selected !== null ? options.indexOf(selected) : narrowed ? 0 : -1
  const active = moved ?? start

  const show = () => {
    setOpen(true)
    setMoved(null)
  }
  const close = () => {
    setOpen(false)
    setQuery(null)
    setMoved(null)
  }
  const choose = (choice: T | 'unlisted') => {
    close()
    if (choice !== selected) onSelect(choice)
  }

  return (
    <div className="fld pick">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className="box"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={`${id}list`}
        aria-activedescendant={open && active >= 0 ? `${id}${active}` : undefined}
        autoComplete="off"
        spellCheck={false}
        placeholder={placeholder}
        value={query ?? shown}
        onFocus={(e) => {
          e.target.select()
          show()
        }}
        onMouseUp={(e) => e.preventDefault()} // keeps the text selected, so typing replaces it
        onClick={() => !open && show()}
        onBlur={close}
        onChange={(e) => {
          setQuery(e.target.value)
          show()
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            if (!open) return show()
            const next = active + (e.key === 'ArrowDown' ? 1 : -1)
            setMoved(Math.max(0, Math.min(options.length - 1, next)))
          } else if (e.key === 'Enter' && open) {
            e.preventDefault()
            if (active >= 0) choose(options[active])
          } else if (e.key === 'Escape') close()
        }}
      />
      <ul id={`${id}list`} className="list" role="listbox" aria-label={label} tabIndex={-1} hidden={!open}>
        {options.map((option, i) => (
          <li
            key={option === 'unlisted' ? 'unlisted' : optionKey(option)}
            id={`${id}${i}`}
            role="option"
            aria-selected={i === active}
            ref={i === active ? (li) => li?.scrollIntoView?.({ block: 'nearest' }) : undefined}
            onMouseDown={(e) => e.preventDefault()} // the box keeps focus until the click lands
            onClick={(e) => {
              choose(option)
              e.currentTarget.closest('.fld')?.querySelector('input')?.blur() // puts the phone keyboard away
            }}
          >
            {option === 'unlisted' ? <b>{unlistedLabel}</b> : row(option)}
          </li>
        ))}
      </ul>
    </div>
  )
}
