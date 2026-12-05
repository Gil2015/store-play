import { ChevronDown, Download, GripVertical, Layers3, LibraryBig, Plus, RotateCcw, Search, Trash2, Upload, X } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent, PointerEvent, ReactNode } from 'react'
import { CardTile } from './CardTile'
import { deckCardCount, deckCardGroups, deckScoreFields, emptyDeck, MAX_CORE_CARDS, moveDeckSlot, replaceDeckSlot } from './customDecks'
import type { CustomDeck, CustomDeckStore, DeckCardGroup, DeckDraft, DeckScore } from './customDecks'
import { timewarpRound } from './library'
import type { Card, Tribe } from './library'
import './decks.css'

type Status = { text: string; error?: boolean }
type ScoreInputs = Partial<Record<DeckScore, string>>
type DeckGroup = typeof deckCardGroups[number]
type FilterKey = 'tier' | 'kind' | 'tribe'
type CatalogueFilters = Record<FilterKey, string[]>
type FilterOption = { id: string; label: string }

const PAGE_SIZE = 24
const TIER_OPTIONS = [
  ...[1, 2, 3, 4, 5, 6, 7].map(tier => ({ id: String(tier), label: `${tier} 星` })),
  { id: 'timewarp', label: '时光' },
  { id: 'untiered', label: '无星级' },
]
const CARD_KINDS = [
  { id: 'minion', label: '随从' }, { id: 'spell', label: '法术' }, { id: 'skill', label: '技能' },
] as const
const EMPTY_FILTERS: CatalogueFilters = { tier: [], kind: [], tribe: [] }

function scoreInputsFor(deck: CustomDeck | null): ScoreInputs {
  const inputs: ScoreInputs = {}
  for (const { id } of deckScoreFields) {
    const score = deck?.[id]
    if (score !== undefined) inputs[id] = String(score)
  }
  return inputs
}

function statusMessage(error: unknown): Status {
  return { text: error instanceof Error ? error.message : '操作未完成，请重试。', error: true }
}

function matchesGroup(card: Card, group: DeckCardGroup): boolean {
  if (group === 'spellCardIds') return card.kind === 'spell' && !timewarpRound(card) && card.pool !== 'special'
  if (group === 'timewarpCardIds') return timewarpRound(card) !== undefined
  return card.kind === 'minion'
}

function matchesTribe(card: Card, tribe: string): boolean {
  const tribes = card.kind === 'spell' && !timewarpRound(card) ? card.poolTribeIds ?? card.tribeIds : card.tribeIds
  if (tribe === 'all-tribes') return tribes === 'all'
  if (tribe === 'neutral') return tribes !== 'all' && tribes.length === 0
  return tribes === 'all' || tribes.includes(tribe)
}

function tierFilterId(card: Card): string {
  if (timewarpRound(card)) return 'timewarp'
  return card.tier === undefined ? 'untiered' : String(card.tier)
}

function cardMeta(card: Card): string {
  const kind = card.kind === 'minion' ? '随从' : card.kind === 'skill' ? '技能' : '法术'
  const round = timewarpRound(card)
  if (round !== undefined) {
    const cost = card.cost !== undefined ? `${card.cost} 枚时光标记` : null
    return [`第 ${round} 回合`, cost, kind].filter(Boolean).join(' · ')
  }
  const tier = card.tier !== undefined ? `${card.tier} 星` : null
  const cost = card.kind === 'spell' && card.cost !== undefined ? `${card.cost} 枚铸币` : null
  return [tier, cost, kind].filter(Boolean).join(' · ')
}

function DeckStatus({ status }: { status: Status | null }) {
  return <p className="deck-status" data-error={status?.error || undefined} role={status?.error ? 'alert' : 'status'}>{status?.text}</p>
}

type DeckFilterProps = {
  label: string
  options: readonly FilterOption[]
  selected: readonly string[]
  expanded: boolean
  onExpandedChange: (expanded: boolean) => void
  onToggle: (id: string) => void
}

function DeckFilter({ label, options, selected, expanded, onExpandedChange, onToggle }: DeckFilterProps) {
  const optionsId = useId()
  const trigger = useRef<HTMLButtonElement>(null)

  return (
    <div className="deck-filter" onBlur={event => {
      if (expanded && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) onExpandedChange(false)
    }} onKeyDown={event => {
      if (expanded && event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onExpandedChange(false)
        trigger.current?.focus()
      }
    }}>
      <button type="button" className="deck-filter-trigger" ref={trigger}
        aria-label={label} aria-describedby={selected.length ? `${optionsId}-count` : undefined}
        aria-expanded={expanded} aria-controls={optionsId} data-selected={selected.length > 0 || undefined}
        onClick={() => onExpandedChange(!expanded)}>
        <span>{label}</span>
        {selected.length > 0 && <span className="deck-filter-count" aria-hidden="true">{selected.length}</span>}
        <ChevronDown size={13} aria-hidden="true" />
      </button>
      {selected.length > 0 && <span className="deck-filter-description" id={`${optionsId}-count`}>已选 {selected.length} 项</span>}
      <div className="deck-filter-options" id={optionsId} role="group" aria-label={`${label}选项`} hidden={!expanded}>
        {options.map(({ id, label: option }) => (
          <label className="deck-filter-option" key={id}>
            <input type="checkbox" checked={selected.includes(id)} onChange={() => onToggle(id)} />
            <span>{option}</span>
          </label>
        ))}
      </div>
    </div>
  )
}

type DeckCardSlotsProps = {
  group: DeckGroup
  ids: DeckDraft[DeckCardGroup]
  cards: ReadonlyMap<string, Card>
  targetIndex: number | null
  renderCard: (card: Card) => ReactNode
  openCard: (card: Card) => void
  chooseSlot: (index: number) => void
  remove: (index: number) => void
  move: (from: number, to: number) => void
}

function DeckCardSlots({ group, ids, cards, targetIndex, renderCard, openCard, chooseSlot, remove, move }: DeckCardSlotsProps) {
  const [drag, setDrag] = useState<{ from: number; to: number | null } | null>(null)
  const activePointer = useRef<{ id: number; from: number } | null>(null)
  const list = useRef<HTMLUListElement>(null)
  const core = group.id === 'cardIds'
  const slotCount = core ? MAX_CORE_CARDS : ids.length + 1
  const cardCount = ids.filter(id => id !== null).length

  function pointerSlot(event: PointerEvent) {
    const slot = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-deck-slot]')
    return slot?.parentElement === list.current ? Number(slot?.dataset.deckSlot) : null
  }

  function startDrag(event: PointerEvent<HTMLButtonElement>, slot: number) {
    if (event.button !== 0 || activePointer.current) return
    event.currentTarget.focus({ preventScroll: true })
    event.currentTarget.setPointerCapture(event.pointerId)
    activePointer.current = { id: event.pointerId, from: slot }
    setDrag({ from: slot, to: slot })
  }

  function moveDrag(event: PointerEvent<HTMLButtonElement>) {
    const pointer = activePointer.current
    if (pointer?.id !== event.pointerId) return
    const to = pointerSlot(event)
    setDrag(current => current?.to === to ? current : { from: pointer.from, to })
  }

  function endDrag(event: PointerEvent<HTMLButtonElement>, cancelled = false) {
    const pointer = activePointer.current
    if (pointer?.id !== event.pointerId) return
    activePointer.current = null
    setDrag(null)
    if (cancelled) return
    const to = pointerSlot(event)
    if (to !== null) move(pointer.from, to)
  }

  return (
    <div className="lineup-card-group deck-slot-group" data-category={group.category} data-compact={!core || undefined}>
      <h4>{group.title} <span>{core ? `${cardCount} / ${MAX_CORE_CARDS}` : cardCount}</span></h4>
      <ul className="lineup-cards deck-slots" data-core={core || undefined} aria-label={group.title} ref={list}>
        {Array.from({ length: slotCount }, (_, index) => {
          const cardId = ids[index]
          const card = cardId ? cards.get(cardId) : undefined
          const name = card?.name ?? cardId
          return (
            <li key={index} className="card-tile deck-slot" data-deck-slot={index}
              data-drag-source={drag?.from === index || undefined}
              data-drag-target={drag?.to === index && drag.from !== index || undefined}>
              {cardId ? (
                <>
                  {card ? (
                    <CardTile card={card} category={group.category} onOpen={() => openCard(card)} renderPortrait={renderCard} />
                  ) : (
                    <div className="card-tile-button deck-missing-card">
                      <span title={cardId}>{cardId}</span><small>当前补丁无此卡</small>
                    </div>
                  )}
                  <button type="button" className="deck-slot-control deck-remove-card" aria-label={`从${group.label}移除${name}（第 ${index + 1} 位）`}
                    title="移除" onClick={() => remove(index)}><X size={14} aria-hidden="true" /></button>
                  <button type="button" className="deck-slot-control deck-drag-card"
                    aria-label={`移动${name}（第 ${index + 1} 位）`} title="拖动或按方向键移动"
                    onPointerDown={event => startDrag(event, index)} onPointerMove={moveDrag}
                    onPointerUp={event => endDrag(event)}
                    onPointerCancel={event => endDrag(event, true)}
                    onLostPointerCapture={event => endDrag(event, true)}
                    onKeyDown={event => {
                      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
                      event.preventDefault()
                      const to = index + (event.key === 'ArrowLeft' ? -1 : 1)
                      if (to < 0 || to >= slotCount) return
                      move(index, to)
                      requestAnimationFrame(() => list.current?.children[to]?.querySelector<HTMLButtonElement>('.deck-drag-card')?.focus())
                    }}>
                    <GripVertical size={14} aria-hidden="true" />
                  </button>
                </>
              ) : (
                <button type="button" className="deck-empty-slot" aria-pressed={targetIndex === index}
                  aria-label={`选择${group.title}第 ${index + 1} 位`} onClick={() => chooseSlot(index)}>
                  <Plus size={17} aria-hidden="true" />
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

type CustomDeckPageProps = {
  store: CustomDeckStore
  cards: readonly Card[]
  tribes: readonly Tribe[]
  renderCard: (card: Card) => ReactNode
  openCard: (card: Card) => void
}

export function CustomDeckPage({ store, cards, tribes, renderCard, openCard }: CustomDeckPageProps) {
  const [editing, setEditing] = useState<CustomDeck | null>(null)
  const [draft, setDraft] = useState(emptyDeck)
  const [scoreInputs, setScoreInputs] = useState<ScoreInputs>({})
  const [group, setGroup] = useState<DeckCardGroup>('cardIds')
  const [targetIndex, setTargetIndex] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [openFilter, setOpenFilter] = useState<FilterKey | null>(null)
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [status, setStatus] = useState<Status | null>(null)
  const titleInput = useRef<HTMLInputElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const catalogueList = useRef<HTMLUListElement>(null)
  const filterRow = useRef<HTMLDivElement>(null)
  const openCoreIndex = draft.cardIds.indexOf(null)
  const nextSlot = targetIndex ?? (group === 'cardIds' && openCoreIndex !== -1 ? openCoreIndex : draft[group].length)
  const coreFull = group === 'cardIds' && nextSlot >= MAX_CORE_CARDS

  const cardsById = useMemo(() => new Map(cards.map(card => [card.id, card])), [cards])
  const groupCards = useMemo(() => cards.filter(card => matchesGroup(card, group)), [cards, group])
  const filterOptions = useMemo(() => {
    const availableTiers = new Set(groupCards.map(tierFilterId))
    const availableKinds = new Set(groupCards.map(card => card.kind))
    return [
      { id: 'tier', label: '星级', options: TIER_OPTIONS.filter(option => availableTiers.has(option.id)) },
      { id: 'kind', label: '种类', options: CARD_KINDS.filter(option => availableKinds.has(option.id)) },
      { id: 'tribe', label: '种族', options: [...tribes.map(({ id, name }) => ({ id, label: name })),
        { id: 'all-tribes', label: '全部种族牌' }, { id: 'neutral', label: '无种族' }] },
    ] as const
  }, [groupCards, tribes])
  const hasFilters = Object.values(filters).some(values => values.length > 0)
  const matchingCards = useMemo(() => {
    const search = query.trim().toLowerCase()
    return groupCards.filter(card => {
      if (filters.kind.length && !filters.kind.includes(card.kind)) return false
      if (filters.tier.length && !filters.tier.includes(tierFilterId(card))) return false
      if (filters.tribe.length && !filters.tribe.some(tribe => matchesTribe(card, tribe))) return false
      return card.name.toLowerCase().includes(search) || card.id.toLowerCase().includes(search)
    }).sort((left, right) => (right.tier ?? 0) - (left.tier ?? 0) || left.name.localeCompare(right.name, 'zh-CN'))
  }, [groupCards, query, filters])

  useEffect(() => {
    if (openFilter === null) return
    function closeOutside(event: globalThis.PointerEvent) {
      if (!filterRow.current?.contains(event.target as Node)) setOpenFilter(null)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [openFilter])

  function resetCatalogue() {
    setVisibleCount(PAGE_SIZE)
    if (catalogueList.current) catalogueList.current.scrollTop = 0
  }

  function resetFilters() {
    setFilters(EMPTY_FILTERS)
    setOpenFilter(null)
    resetCatalogue()
  }

  function toggleFilter(key: FilterKey, id: string) {
    setFilters(current => {
      const values = current[key]
      return { ...current, [key]: values.includes(id) ? values.filter(value => value !== id) : [...values, id] }
    })
    resetCatalogue()
  }

  function chooseGroup(nextGroup: DeckCardGroup, index: number | null = null) {
    if (nextGroup !== group) resetFilters()
    setGroup(nextGroup)
    setTargetIndex(index)
    if (index !== null) searchInput.current?.focus()
  }

  function editDeck(deck: CustomDeck | null) {
    const ratingsChanged = deckScoreFields.some(({ id }) => (scoreInputs[id] ?? '') !== String(editing?.[id] ?? ''))
    const hasChanges = ratingsChanged || JSON.stringify(draft) !== JSON.stringify(editing ?? emptyDeck())
    if (hasChanges && !window.confirm('放弃当前卡组的未保存修改？')) return
    setEditing(deck)
    setDraft(deck ?? emptyDeck())
    setScoreInputs(scoreInputsFor(deck))
    setGroup('cardIds')
    setTargetIndex(null)
    setQuery('')
    resetFilters()
    setStatus(null)
    titleInput.current?.focus()
  }

  function saveDeck(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft.name.trim()) {
      setStatus({ text: '请填写卡组名称。', error: true })
      titleInput.current?.focus()
      return
    }
    try {
      const ratedDraft = { ...draft }
      for (const { id } of deckScoreFields) {
        const score = scoreInputs[id]?.trim()
        ratedDraft[id] = score ? Number(score) : undefined
      }
      const saved = store.saveDeck(ratedDraft, editing?.id)
      setEditing(saved)
      setDraft(saved)
      setScoreInputs(scoreInputsFor(saved))
      setStatus({ text: '卡组已保存到当前浏览器。' })
    } catch (error) {
      setStatus(statusMessage(error))
    }
  }

  function deleteDeck(deck: CustomDeck) {
    if (!window.confirm(`删除卡组「${deck.name}」？`)) return
    try {
      store.deleteDeck(deck.id)
      if (editing?.id === deck.id) {
        setEditing(null)
        setDraft(emptyDeck())
        setScoreInputs({})
        setTargetIndex(null)
      }
      setStatus({ text: `已删除「${deck.name}」。` })
    } catch (error) {
      setStatus(statusMessage(error))
    }
  }

  function renderGroup(slotGroup: DeckGroup) {
    const id = slotGroup.id
    return <DeckCardSlots key={id} group={slotGroup} ids={draft[id]} cards={cardsById}
      targetIndex={id === group ? targetIndex : null} renderCard={renderCard} openCard={openCard}
      chooseSlot={index => chooseGroup(id, index)}
      remove={index => {
        setDraft(current => replaceDeckSlot(current, id, index, null))
        if (id === group) setTargetIndex(null)
      }}
      move={(from, to) => {
        if (from === to) return
        setDraft(current => moveDeckSlot(current, id, from, to))
        if (id === group) setTargetIndex(null)
      }} />
  }

  return (
    <section className="workspace deck-page" aria-labelledby="custom-decks-heading">
      <div className="deck-page-heading">
        <h2 id="custom-decks-heading"><Layers3 size={22} aria-hidden="true" /> 自定义卡组</h2>
        <button className="button button-secondary" type="button" onClick={() => editDeck(null)}>
          <Plus size={16} aria-hidden="true" /> 新建卡组
        </button>
      </div>

      {store.loadError && <p className="deck-storage-error" role="alert">{store.loadError}</p>}

      <section className="deck-panel saved-decks" aria-labelledby="saved-decks-heading">
        <div className="deck-panel-heading">
          <h3 id="saved-decks-heading">已保存卡组</h3>
          <span>{store.decks.length} 套</span>
        </div>
        {store.decks.length > 0 ? (
          <ul className="saved-deck-list">
            {store.decks.map(deck => (
              <li key={deck.id} className="saved-deck" data-selected={editing?.id === deck.id || undefined}>
                <button type="button" className="saved-deck-title" aria-pressed={editing?.id === deck.id}
                  onClick={() => editDeck(deck)}>
                  <strong>{deck.name}</strong>
                  <span>{deckCardCount(deck)} 张</span>
                </button>
                <button type="button" className="button button-quiet deck-icon-button" aria-label={`删除${deck.name}`}
                  onClick={() => deleteDeck(deck)}>
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="deck-muted">暂无已保存卡组</p>}
      </section>

      <form className="deck-builder" onSubmit={saveDeck} aria-label="卡组编辑器">
        <section className="deck-panel deck-fields" aria-labelledby="deck-editor-heading">
          <div className="deck-panel-heading">
            <h3 id="deck-editor-heading">{editing ? '编辑卡组' : '新卡组'}</h3>
            <span aria-live="polite">{deckCardCount(draft)} 张</span>
          </div>
          <label className="deck-field">
            <span>卡组名称</span>
            <input type="text" ref={titleInput} value={draft.name}
              onChange={event => setDraft(current => ({ ...current, name: event.target.value }))} />
          </label>
          <fieldset className="deck-scores">
            <legend>卡组评分 <small>（选填，1–10 分）</small></legend>
            {deckScoreFields.map(({ id, label }) => (
              <label className="deck-field" key={id}>
                <span>{label}</span>
                <input type="number" inputMode="decimal" min={1} max={10} step={0.1} value={scoreInputs[id] ?? ''}
                  onChange={event => setScoreInputs(current => ({ ...current, [id]: event.target.value }))} />
              </label>
            ))}
          </fieldset>
        </section>

        <section className="deck-panel deck-catalogue" aria-labelledby="deck-catalogue-heading">
          <div className="deck-panel-heading">
            <h3 id="deck-catalogue-heading"><LibraryBig size={18} aria-hidden="true" /> 添加卡牌</h3>
            <span aria-live="polite">{matchingCards.length} 张可选</span>
          </div>
          <div className="deck-group-picks" role="group" aria-label="添加到">
            {deckCardGroups.map(({ id, label }) => (
              <button key={id} type="button" className="button button-secondary deck-group-pick" aria-pressed={group === id}
                onClick={() => chooseGroup(id)}>{label}</button>
            ))}
          </div>
          {targetIndex !== null && <p className="deck-muted">添加到第 {targetIndex + 1} 位</p>}
          <label className="deck-search">
            <Search size={17} aria-hidden="true" />
            <input type="search" ref={searchInput} aria-label="按名称或 ID 搜索卡牌" placeholder="搜索卡牌名称或 ID" value={query}
              onKeyDown={event => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault()
              }}
              onChange={event => {
                setQuery(event.target.value)
                resetCatalogue()
              }} />
          </label>
          <div className="deck-card-filters" role="group" aria-label="卡牌筛选" ref={filterRow}>
            {filterOptions.map(({ id, label, options }) => (
              <DeckFilter key={id} label={label} options={options} selected={filters[id]} expanded={openFilter === id}
                onExpandedChange={expanded => setOpenFilter(current => expanded ? id : current === id ? null : current)}
                onToggle={value => toggleFilter(id, value)} />
            ))}
            <button type="button" className="deck-clear-filters" aria-label="清除筛选" aria-disabled={!hasFilters}
              title="清除全部筛选" onClick={() => { if (hasFilters) resetFilters() }}>
              <RotateCcw size={16} aria-hidden="true" />
            </button>
          </div>
          {matchingCards.length > 0 ? (
            <ul className="deck-catalogue-list" ref={catalogueList}>
              {matchingCards.slice(0, visibleCount).map(card => (
                <li key={card.id} className="deck-catalogue-row">
                  <button type="button" className="deck-catalogue-card" onClick={() => openCard(card)}
                    aria-label={`查看${card.name}详情`}>
                    <span className="deck-card-art">{renderCard(card)}</span>
                    <span className="deck-card-info"><strong>{card.name}</strong><span>{cardMeta(card)}</span></span>
                  </button>
                  <button type="button" className="button button-secondary deck-icon-button" aria-label={`添加${card.name}`}
                    disabled={coreFull} onClick={() => {
                      setDraft(current => replaceDeckSlot(current, group, nextSlot, card.id))
                      setTargetIndex(null)
                    }}>
                    <Plus size={17} aria-hidden="true" />
                  </button>
                </li>
              ))}
              {visibleCount < matchingCards.length && (
                <li className="deck-more">
                  <button type="button" className="button button-quiet"
                    onClick={() => setVisibleCount(count => count + PAGE_SIZE)}>显示更多</button>
                </li>
              )}
            </ul>
          ) : <p className="deck-muted deck-no-cards">没有匹配的卡牌</p>}
        </section>

        <section className="deck-panel deck-selection" aria-label="已选卡牌及打法">
          <div className="deck-sections">
            {renderGroup(deckCardGroups[0])}
            <div className="lineup-card-extras">{deckCardGroups.slice(1).map(renderGroup)}</div>
          </div>
          <label className="deck-field">
            <span>打法备注 <small>（选填）</small></span>
            <textarea rows={3} value={draft.notes}
              onChange={event => setDraft(current => ({ ...current, notes: event.target.value }))} />
          </label>
          <div className="deck-actions">
            <button type="submit" className="button deck-button-primary">保存卡组</button>
            <DeckStatus status={status} />
          </div>
        </section>
      </form>
    </section>
  )
}

export function SettingsPage({ store }: { store: CustomDeckStore }) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [status, setStatus] = useState<Status | null>(null)
  const [importing, setImporting] = useState(false)

  function exportBackup() {
    try {
      const backup = new Blob([store.exportBackup()], { type: 'application/json' })
      const url = URL.createObjectURL(backup)
      const link = document.createElement('a')
      link.href = url
      link.download = '酒馆战棋自定义卡组.json'
      document.body.append(link)
      try {
        link.click()
      } finally {
        link.remove()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
      setStatus({ text: 'JSON 备份已生成。' })
    } catch (error) {
      setStatus(statusMessage(error))
    }
  }

  async function importBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setImporting(true)
    setStatus(null)
    try {
      const { added, duplicates, conflicts } = store.importBackup(await file.text())
      setStatus({ text: `已导入 ${added} 套，已有相同卡组 ${duplicates} 套，保留本地冲突卡组 ${conflicts} 套。` })
    } catch (error) {
      setStatus(statusMessage(error))
    } finally {
      setImporting(false)
    }
  }

  return (
    <section className="workspace deck-page" aria-labelledby="deck-settings-heading">
      <div className="deck-page-heading"><h2 id="deck-settings-heading">设置</h2></div>
      {store.loadError && <p className="deck-storage-error" role="alert">{store.loadError}</p>}
      <section className="deck-panel deck-settings" aria-labelledby="deck-backup-heading">
        <div className="deck-panel-heading">
          <h3 id="deck-backup-heading">自定义卡组备份</h3>
          <span>{store.decks.length} 套</span>
        </div>
        <p className="deck-muted">卡组保存在当前浏览器。导入会合并卡组，遇到冲突时保留本地版本。</p>
        <div className="deck-actions">
          <button type="button" className="button button-secondary" onClick={exportBackup}>
            <Download size={17} aria-hidden="true" /> 导出 JSON
          </button>
          <button type="button" className="button button-secondary" onClick={() => fileInput.current?.click()} disabled={importing}>
            <Upload size={17} aria-hidden="true" /> {importing ? '正在导入…' : '导入 JSON'}
          </button>
          <input type="file" accept=".json,application/json" hidden ref={fileInput} onChange={importBackup} />
        </div>
        <DeckStatus status={status} />
      </section>
    </section>
  )
}
