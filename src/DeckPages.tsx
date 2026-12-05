import { ArrowLeftRight, Copy, Download, GripVertical, Layers3, LibraryBig, Plus, RotateCcw, Search, Trash2, Upload, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent, PointerEvent, ReactNode } from 'react'
import { CardTile } from './CardTile'
import { MultiSelect } from './MultiSelect'
import { deckCardCount, deckCardGroups, deckScoreFields, emptyDeck, MAX_CORE_CARDS, moveDeckSlot, replaceDeckSlot, setDeckSubstitution } from './customDecks'
import type { CustomDeck, CustomDeckStore, DeckCardGroup, DeckDraft, DeckScore } from './customDecks'
import { timewarpRound } from './library'
import type { Card, Tribe } from './library'
import './decks.css'

type Status = { text: string; error?: boolean }
type ScoreInputs = Partial<Record<DeckScore, string>>
type DeckGroup = typeof deckCardGroups[number]
type CatalogueGroup = DeckCardGroup | 'substitutions'
type FilterKey = 'tier' | 'kind' | 'tribe'
type CatalogueFilters = Record<FilterKey, string[]>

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

function scoreInputsFor(deck: DeckDraft): ScoreInputs {
  const inputs: ScoreInputs = {}
  for (const { id } of deckScoreFields) {
    const score = deck[id]
    if (score !== undefined) inputs[id] = String(score)
  }
  return inputs
}

function statusMessage(error: unknown): Status {
  return { text: error instanceof Error ? error.message : '操作未完成，请重试。', error: true }
}

function matchesGroup(card: Card, group: CatalogueGroup): boolean {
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
  copyLineup?: (id: string) => DeckDraft | undefined
}

export function CustomDeckPage({ store, cards, tribes, renderCard, openCard, copyLineup }: CustomDeckPageProps) {
  const [editing, setEditing] = useState<CustomDeck | null>(null)
  const [draft, setDraft] = useState(emptyDeck)
  const [scoreInputs, setScoreInputs] = useState<ScoreInputs>({})
  const [group, setGroup] = useState<CatalogueGroup>('cardIds')
  const [targetIndex, setTargetIndex] = useState<number | null>(null)
  const [substitutionTarget, setSubstitutionTarget] = useState('')
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [openFilter, setOpenFilter] = useState<FilterKey | null>(null)
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [status, setStatus] = useState<Status | null>(null)
  const [copyId, setCopyId] = useState('')
  const [copyError, setCopyError] = useState('')
  const [copyStatus, setCopyStatus] = useState('')
  const titleInput = useRef<HTMLInputElement>(null)
  const copyDialog = useRef<HTMLDialogElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const catalogueList = useRef<HTMLUListElement>(null)
  const filterRow = useRef<HTMLDivElement>(null)
  const openCoreIndex = draft.cardIds.indexOf(null)
  const nextSlot = group === 'substitutions' ? 0
    : targetIndex ?? (group === 'cardIds' && openCoreIndex !== -1 ? openCoreIndex : draft[group].length)
  const coreFull = group === 'cardIds' && nextSlot >= MAX_CORE_CARDS
  const substitutionTargets = [...new Set(draft.cardIds.filter(id => id !== null))]
  const activeSubstitutionTarget = substitutionTargets.includes(substitutionTarget) ? substitutionTarget : substitutionTargets[0]
  const activeSubstitutions = draft.substitutions?.find(entry => entry.cardId === activeSubstitutionTarget)?.options

  const cardsById = useMemo(() => new Map(cards.map(card => [card.id, card])), [cards])
  const groupCards = useMemo(() => cards.filter(card => matchesGroup(card, group) &&
    (group !== 'substitutions' || (activeSubstitutionTarget && card.id !== activeSubstitutionTarget))),
  [cards, group, activeSubstitutionTarget])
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

  function chooseGroup(nextGroup: CatalogueGroup, index: number | null = null) {
    if (nextGroup !== group) resetFilters()
    setGroup(nextGroup)
    setTargetIndex(index)
    if (index !== null) searchInput.current?.focus()
  }

  function canChangeDeck() {
    const ratingsChanged = deckScoreFields.some(({ id }) => (scoreInputs[id] ?? '') !== String(editing?.[id] ?? ''))
    const hasChanges = ratingsChanged || JSON.stringify(draft) !== JSON.stringify(editing ?? emptyDeck())
    return !hasChanges || window.confirm('放弃当前卡组的未保存修改？')
  }

  function loadDeck(nextDraft: DeckDraft, savedDeck: CustomDeck | null) {
    setEditing(savedDeck)
    setDraft(nextDraft)
    setScoreInputs(scoreInputsFor(nextDraft))
    setGroup('cardIds')
    setTargetIndex(null)
    setSubstitutionTarget('')
    setQuery('')
    resetFilters()
    setStatus(null)
    setCopyStatus('')
    titleInput.current?.focus()
  }

  function editDeck(deck: CustomDeck | null) {
    if (canChangeDeck()) loadDeck(deck ?? emptyDeck(), deck)
  }

  function showCopyDialog() {
    setCopyId('')
    setCopyError('')
    copyDialog.current?.showModal()
  }

  function copyDeck(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const id = copyId.trim().replace(/^#\s*/, '')
    if (!id) {
      setCopyError('请输入要复制的卡组 ID。')
      return
    }

    let template = store.decks.find(deck => deck.id === id) ?? copyLineup?.(id)
    if (!template && id.length >= 8) {
      const matches = store.decks.filter(deck => deck.id.startsWith(id))
      if (matches.length > 1) {
        setCopyError('此 ID 对应多个卡组，请输入完整 ID。')
        return
      }
      template = matches[0]
    }
    if (!template) {
      setCopyError('找不到该 ID 对应的卡组。')
      return
    }
    if (!canChangeDeck()) return

    const { id: _sourceId, ...fields } = template as DeckDraft & { id?: string }
    const copy = structuredClone(fields)
    copy.name = `${copy.name}（副本）`
    copyDialog.current?.close()
    loadDeck(copy, null)
  }

  async function copySavedId(id: string) {
    try {
      await navigator.clipboard.writeText(id)
      setCopyStatus('已复制卡组 ID。')
    } catch {
      setCopyStatus('剪贴板不可用，可长按或选中 ID 手动复制。')
    }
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
      setCopyStatus('')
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
        setSubstitutionTarget('')
        setCopyStatus('')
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
        <div className="deck-heading-title">
          <h2 id="custom-decks-heading"><Layers3 size={22} aria-hidden="true" /> 自定义卡组</h2>
          <p className="deck-muted">数据只保存在本地缓存中,可到设置页导出.</p>
        </div>
        <div className="deck-heading-actions">
          <button className="button button-secondary" type="button" onClick={showCopyDialog}>
            <Copy size={15} aria-hidden="true" /> 复制卡组
          </button>
          <button className="button button-secondary" type="button" onClick={() => editDeck(null)}>
            <Plus size={16} aria-hidden="true" /> 新建卡组
          </button>
        </div>
      </div>

      <dialog ref={copyDialog} className="card-dialog deck-copy-dialog" aria-labelledby="deck-copy-heading"
        onClick={event => { if (event.target === event.currentTarget) copyDialog.current?.close() }}>
        <div className="card-dialog-header">
          <h2 id="deck-copy-heading">复制卡组</h2>
          <button className="dialog-close" type="button" aria-label="关闭复制卡组" onClick={() => copyDialog.current?.close()}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <form className="deck-copy-form" onSubmit={copyDeck}>
          <label className="deck-field">
            <span>卡组 ID</span>
            <input type="text" autoFocus value={copyId} autoComplete="off" autoCapitalize="off" spellCheck={false}
              aria-invalid={Boolean(copyError)} aria-describedby={copyError ? 'deck-copy-error' : undefined}
              onChange={event => { setCopyId(event.target.value); setCopyError('') }} />
          </label>
          {copyError && <p className="deck-storage-error" id="deck-copy-error" role="alert">{copyError}</p>}
          <div className="deck-actions">
            <button className="button button-secondary" type="button" onClick={() => copyDialog.current?.close()}>取消</button>
            <button className="button deck-button-primary" type="submit">确认复制</button>
          </div>
        </form>
      </dialog>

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
            <div className="deck-editor-title">
              <h3 id="deck-editor-heading">{editing ? '编辑卡组' : '新卡组'}</h3>
              {editing ? <div className="deck-current-id">
                <code title={`卡组 ID ${editing.id}`}>{editing.id}</code>
                <button type="button" aria-label="复制卡组 ID" className="deck-copy-id" onClick={() => void copySavedId(editing.id)}>
                  <Copy size={12} aria-hidden="true" />
                </button>
              </div> : <span className="deck-current-id" title="首次保存后生成 ID">ID 无效</span>}
            </div>
            <span aria-live="polite">{deckCardCount(draft)} 张</span>
          </div>
          {copyStatus && <p className="deck-muted" role="status">{copyStatus}</p>}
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
            <button type="button" className="button button-secondary deck-group-pick" aria-pressed={group === 'substitutions'}
              onClick={() => chooseGroup('substitutions')}><ArrowLeftRight size={14} aria-hidden="true" /> 平替卡牌</button>
          </div>
          {targetIndex !== null && <p className="deck-muted">添加到第 {targetIndex + 1} 位</p>}
          {group === 'substitutions' && (activeSubstitutionTarget ? (
            <label className="deck-field">
              <span>要替换的核心卡</span>
              <select value={activeSubstitutionTarget} onChange={event => {
                setSubstitutionTarget(event.target.value)
                resetCatalogue()
              }}>
                {substitutionTargets.map(id => <option key={id} value={id}>{cardsById.get(id)?.name ?? id}</option>)}
              </select>
            </label>
          ) : <p className="deck-muted">先添加一张核心卡牌，再为它选平替。</p>)}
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
              <MultiSelect key={id} label={label} options={options} selected={filters[id]} expanded={openFilter === id}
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
                    disabled={coreFull || (group === 'substitutions' && activeSubstitutions?.some(option => option.cardId === card.id))}
                    onClick={() => {
                      if (group === 'substitutions') {
                        if (activeSubstitutionTarget) setDraft(current => setDeckSubstitution(current, activeSubstitutionTarget, card.id, ''))
                        return
                      }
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
          {draft.substitutions?.length ? (
            <div className="deck-substitutions" role="group" aria-label="已添加的平替卡牌">
              <h4><ArrowLeftRight size={15} aria-hidden="true" /> 平替卡牌</h4>
              {draft.substitutions.map(entry => {
                const coreName = cardsById.get(entry.cardId)?.name ?? entry.cardId
                return <div className="deck-substitution-group" key={entry.cardId}>
                  <h5>{coreName}</h5>
                  {entry.options.map(option => {
                    const card = cardsById.get(option.cardId)
                    const name = card?.name ?? option.cardId
                    const description = `${name}替换${coreName}`
                    return <div className="deck-substitution-row" key={option.cardId}>
                      {card ? (
                        <button type="button" className="deck-catalogue-card deck-substitution-card" onClick={() => openCard(card)}
                          aria-label={`查看${name}详情`}>
                          <span className="deck-card-art">{renderCard(card)}</span><span>{name}</span>
                        </button>
                      ) : <span className="deck-muted">{name} · 当前补丁无此卡</span>}
                      <button type="button" className="button button-quiet deck-icon-button" aria-label={`移除${description}`}
                        onClick={() => setDraft(current => setDeckSubstitution(current, entry.cardId, option.cardId, null))}>
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                      <label className="deck-field deck-substitution-note">
                        <input value={option.notes} placeholder="适用条件或取舍（选填）" aria-label={`${description}的备注`}
                          onChange={event => setDraft(current => setDeckSubstitution(current, entry.cardId, option.cardId, event.target.value))} />
                      </label>
                    </div>
                  })}
                </div>
              })}
            </div>
          ) : null}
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
  const textInput = useRef<HTMLTextAreaElement>(null)
  const [status, setStatus] = useState<Status | null>(null)
  const [importing, setImporting] = useState(false)
  const [backupText, setBackupText] = useState('')
  const hasBackupText = Boolean(backupText.trim())

  function exportFile() {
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

  function importBackup(json: string) {
    const { added, duplicates, conflicts } = store.importBackup(json)
    setStatus({ text: `已导入 ${added} 套，已有相同卡组 ${duplicates} 套，保留本地冲突卡组 ${conflicts} 套。` })
  }

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setImporting(true)
    setStatus(null)
    try {
      importBackup(await file.text())
    } catch (error) {
      setStatus(statusMessage(error))
    } finally {
      setImporting(false)
    }
  }

  function exportText() {
    try {
      setBackupText(store.exportBackup())
      setStatus({ text: 'JSON 文本已生成。' })
    } catch (error) {
      setStatus(statusMessage(error))
    }
  }

  async function copyText() {
    try {
      await navigator.clipboard.writeText(backupText)
      setStatus({ text: '已复制 JSON 文本。' })
    } catch {
      textInput.current?.focus()
      textInput.current?.select()
      setStatus({ text: '已选中 JSON 文本，请手动复制。' })
    }
  }

  function importText(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!hasBackupText || importing) return
    try {
      importBackup(backupText.trim())
    } catch (error) {
      setStatus(statusMessage(error))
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
          <button type="button" className="button button-secondary" onClick={exportFile}>
            <Download size={17} aria-hidden="true" /> 导出 JSON 文件
          </button>
          <button type="button" className="button button-secondary" onClick={() => fileInput.current?.click()} disabled={importing}>
            <Upload size={17} aria-hidden="true" /> {importing ? '正在导入…' : '导入 JSON 文件'}
          </button>
          <input type="file" accept=".json,application/json" hidden ref={fileInput} onChange={importFile} />
        </div>
        <form className="deck-backup-text" onSubmit={importText}>
          <label className="deck-field">
            <span>JSON 文本</span>
            <textarea ref={textInput} rows={5} value={backupText} placeholder="粘贴备份 JSON，或点击下方按钮导出。"
              spellCheck={false} autoCapitalize="off" autoComplete="off" onChange={event => {
                setBackupText(event.target.value)
                setStatus(null)
              }} />
          </label>
          <div className="deck-actions">
            <button type="button" className="button button-secondary" onClick={exportText}>导出文本</button>
            <button type="button" className="button button-secondary" onClick={copyText} disabled={!hasBackupText}>
              <Copy size={15} aria-hidden="true" /> 复制文本
            </button>
            <button type="submit" className="button button-secondary" disabled={importing || !hasBackupText}>导入文本</button>
          </div>
        </form>
        <DeckStatus status={status} />
      </section>
    </section>
  )
}
