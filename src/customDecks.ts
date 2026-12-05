import { useEffect, useState } from 'react'
import type { LineupSubstitution } from './library'

export const deckCardGroups = [
  { id: 'cardIds', label: '核心卡牌', title: '核心随从', category: 'core' },
  { id: 'transitionCardIds', label: '过渡卡牌', title: '过渡牌', category: 'core' },
  { id: 'timewarpCardIds', label: '时空扭曲', title: '时光', category: 'timewarp' },
  { id: 'spellCardIds', label: '酒馆法术', title: '酒馆法术', category: 'spell' },
] as const

export const MAX_CORE_CARDS = 7

export const deckScoreFields = [
  { id: 'difficulty', label: '成型难度' },
  { id: 'operationDifficulty', label: '操作难度' },
  { id: 'strength', label: '模型强度' },
] as const

export type DeckCardGroup = typeof deckCardGroups[number]['id']
export type DeckScore = typeof deckScoreFields[number]['id']

export type DeckDraft = Record<Exclude<DeckCardGroup, 'cardIds'>, string[]> & Partial<Record<DeckScore, number>> & {
  cardIds: (string | null)[]
  substitutions?: LineupSubstitution[]
  name: string
  notes: string
}

export type CustomDeck = DeckDraft & { id: string }

const STORAGE_KEY = 'tavern-companion.custom-decks'
const VALID_ID = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/

export function emptyDeck(): DeckDraft {
  return { name: '', notes: '', cardIds: [], transitionCardIds: [], spellCardIds: [], timewarpCardIds: [] }
}

export function deckCardCount(deck: DeckDraft): number {
  const alternatives = deck.substitutions?.reduce((count, entry) => count + entry.options.length, 0) ?? 0
  return deckCardGroups.reduce((count, group) => count + deck[group.id].filter(id => id !== null).length, alternatives)
}

export function replaceDeckSlot(deck: DeckDraft, group: DeckCardGroup, index: number, cardId: string | null): DeckDraft {
  if (group === 'cardIds') {
    const cardIds = Array.from({ length: Math.max(deck.cardIds.length, index + 1) }, (_, slot) =>
      slot === index ? cardId : deck.cardIds[slot] ?? null)
    while (cardIds.at(-1) === null) cardIds.pop()
    const substitutions = deck.substitutions?.filter(entry => cardIds.includes(entry.cardId))
    return { ...deck, cardIds, substitutions: substitutions?.length ? substitutions : undefined }
  }
  const ids = [...deck[group]]
  if (cardId === null) ids.splice(index, 1)
  else ids.splice(index, 1, cardId)
  return { ...deck, [group]: ids }
}

export function moveDeckSlot(deck: DeckDraft, group: DeckCardGroup, from: number, to: number): DeckDraft {
  const card = deck[group][from]
  if (!card || from === to) return deck
  const occupied = deck[group][to] ?? null
  if (group === 'cardIds') {
    const cardIds = Array.from({ length: Math.max(deck.cardIds.length, to + 1) }, (_, slot) => deck.cardIds[slot] ?? null)
    cardIds[to] = card
    cardIds[from] = occupied
    while (cardIds.at(-1) === null) cardIds.pop()
    return { ...deck, cardIds }
  }
  if (occupied !== null) {
    return replaceDeckSlot(replaceDeckSlot(deck, group, to, card), group, from, occupied)
  }
  const withoutCard = replaceDeckSlot(deck, group, from, null)
  return replaceDeckSlot(withoutCard, group, withoutCard[group].length, card)
}

export function setDeckSubstitution(deck: DeckDraft, coreId: string, optionId: string, notes: string | null): DeckDraft {
  if (coreId === optionId || !deck.cardIds.includes(coreId)) return deck

  const substitutions = [...(deck.substitutions ?? [])]
  const index = substitutions.findIndex(entry => entry.cardId === coreId)
  const options = [...(substitutions[index]?.options ?? [])]
  const optionIndex = options.findIndex(option => option.cardId === optionId)
  if (notes === null) {
    if (optionIndex === -1) return deck
    options.splice(optionIndex, 1)
  } else if (optionIndex === -1) {
    options.push({ cardId: optionId, notes })
  } else {
    options[optionIndex] = { cardId: optionId, notes }
  }

  if (index === -1) substitutions.push({ cardId: coreId, options })
  else if (options.length) substitutions[index] = { cardId: coreId, options }
  else substitutions.splice(index, 1)
  return { ...deck, substitutions: substitutions.length ? substitutions : undefined }
}

function asObject(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  return value as Record<string, unknown>
}

function readSubstitutions(value: unknown, core: (string | null)[], label: string): LineupSubstitution[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) throw new Error(`${label}的平替卡牌需要使用列表。`)

  const sources = new Set<string>()
  const substitutions = value.map(item => {
    const entry = asObject(item)
    if (!entry || typeof entry.cardId !== 'string' || !core.includes(entry.cardId) || sources.has(entry.cardId)) {
      throw new Error(`${label}的平替需要关联不同的核心卡牌。`)
    }
    const cardId = entry.cardId
    sources.add(cardId)
    if (!Array.isArray(entry.options) || !entry.options.length) throw new Error(`${label}的核心牌平替需要至少一张卡牌。`)

    const optionIds = new Set<string>()
    const options = entry.options.map(item => {
      const option = asObject(item)
      if (!option || typeof option.cardId !== 'string' || !VALID_ID.test(option.cardId) || option.cardId === cardId ||
        optionIds.has(option.cardId) || (option.notes !== undefined && typeof option.notes !== 'string')) {
        throw new Error(`${label}的平替卡牌或备注格式不正确。`)
      }
      optionIds.add(option.cardId)
      return { cardId: option.cardId, notes: option.notes?.trim() ?? '' }
    })
    return { cardId, options }
  })
  return substitutions.length ? substitutions : undefined
}

function readDeck(value: unknown, label: string): CustomDeck {
  const fields = asObject(value)
  if (!fields || typeof fields.id !== 'string' || !VALID_ID.test(fields.id)) {
    throw new Error(`${label}的卡组 ID 格式不正确。`)
  }
  if (typeof fields.name !== 'string' || !fields.name.trim()) {
    throw new Error(`${label}缺少卡组名称。`)
  }
  if (fields.notes !== undefined && typeof fields.notes !== 'string') {
    throw new Error(`${label}的打法备注需要是文字。`)
  }

  const deck: CustomDeck = { id: fields.id, ...emptyDeck(), name: fields.name.trim(), notes: fields.notes?.trim() ?? '' }
  if (!Array.isArray(fields.cardIds) || fields.cardIds.some(card => card !== null && (
    typeof card !== 'string' || !VALID_ID.test(card)
  ))) throw new Error(`${label}的核心卡牌需要使用卡牌 ID 列表。`)
  if (fields.cardIds.length > MAX_CORE_CARDS) throw new Error(`${label}最多可使用 ${MAX_CORE_CARDS} 张核心卡牌。`)
  deck.cardIds = [...fields.cardIds]
  while (deck.cardIds.at(-1) === null) deck.cardIds.pop()
  const substitutions = readSubstitutions(fields.substitutions, deck.cardIds, label)
  if (substitutions) deck.substitutions = substitutions

  for (const { id, label: groupLabel } of deckCardGroups) {
    if (id === 'cardIds') continue
    const cards = fields[id]
    if (cards === undefined) continue
    if (!Array.isArray(cards) || !cards.every(card => typeof card === 'string' && VALID_ID.test(card))) {
      throw new Error(`${label}的${groupLabel}需要使用卡牌 ID 列表。`)
    }
    deck[id] = cards
  }
  if (deckCardCount(deck) === 0) throw new Error(`${label}至少需要一张卡牌。`)
  for (const { id, label: scoreLabel } of deckScoreFields) {
    const score = fields[id]
    if (score === undefined) continue
    if (typeof score !== 'number' || !Number.isInteger(score * 10) || score < 1 || score > 10) {
      throw new Error(`${label}的${scoreLabel}需要在 1 至 10 分之间，最多一位小数。`)
    }
    deck[id] = score
  }
  return deck
}

function parseBackup(json: string): CustomDeck[] {
  let value: unknown
  try {
    value = JSON.parse(json.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('备份内容不是有效的 JSON。')
  }
  const fields = asObject(value)
  if (!fields || fields.schemaVersion !== 1 || !Array.isArray(fields.decks)) {
    throw new Error('请使用由酒馆战棋速查导出的卡组备份（版本 1）。')
  }

  const seen = new Set<string>()
  return fields.decks.map((item, index) => {
    const deck = readDeck(item, `第 ${index + 1} 套卡组`)
    if (seen.has(deck.id)) throw new Error(`备份中有重复的卡组 ID「${deck.id}」。`)
    seen.add(deck.id)
    return deck
  })
}

function backupJson(decks: readonly CustomDeck[]): string {
  return JSON.stringify({ schemaVersion: 1, decks }, null, 2)
}

function readStoredDecks(): CustomDeck[] {
  try {
    const json = window.localStorage.getItem(STORAGE_KEY)
    return json === null ? [] : parseBackup(json)
  } catch {
    throw new Error('无法读取当前浏览器的本地卡组。')
  }
}

function writeStoredDecks(decks: CustomDeck[]) {
  try {
    window.localStorage.setItem(STORAGE_KEY, backupJson(decks))
  } catch {
    throw new Error('无法保存本地卡组，请检查浏览器的站点存储设置或剩余空间。')
  }
}

function newId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
}

function initialStore() {
  try {
    return { decks: readStoredDecks(), loadError: '' }
  } catch (error) {
    return { decks: [], loadError: (error as Error).message }
  }
}

export function useCustomDecks() {
  const [snapshot, setSnapshot] = useState(initialStore)

  useEffect(() => {
    function synchronize(event: StorageEvent) {
      if (event.key !== null && event.key !== STORAGE_KEY) return
      try {
        setSnapshot({ decks: readStoredDecks(), loadError: '' })
      } catch (error) {
        setSnapshot(previous => ({ ...previous, loadError: (error as Error).message }))
      }
    }

    window.addEventListener('storage', synchronize)
    return () => window.removeEventListener('storage', synchronize)
  }, [])

  function commit(decks: CustomDeck[]) {
    writeStoredDecks(decks)
    setSnapshot({ decks, loadError: '' })
  }

  function saveDeck(draft: DeckDraft, id?: string) {
    const deck = readDeck({ ...draft, id: id ?? newId() }, '当前卡组')
    const local = readStoredDecks()
    const index = local.findIndex(item => item.id === deck.id)
    if (index === -1) local.push(deck)
    else local[index] = deck
    commit(local)
    return deck
  }

  function deleteDeck(id: string) {
    commit(readStoredDecks().filter(deck => deck.id !== id))
  }

  function importBackup(json: string) {
    const imported = parseBackup(json)
    const local = readStoredDecks()
    const byId = new Map(local.map(deck => [deck.id, deck]))
    const added: CustomDeck[] = []
    let duplicates = 0
    let conflicts = 0

    for (const deck of imported) {
      const existing = byId.get(deck.id)
      if (!existing) added.push(deck)
      else if (JSON.stringify(existing) === JSON.stringify(deck)) duplicates++
      else conflicts++
    }

    if (added.length > 0) commit([...local, ...added])
    else setSnapshot({ decks: local, loadError: '' })

    return { added: added.length, duplicates, conflicts }
  }

  function exportBackup() {
    return backupJson(readStoredDecks())
  }

  return { ...snapshot, saveDeck, deleteDeck, importBackup, exportBackup }
}

export type CustomDeckStore = ReturnType<typeof useCustomDecks>
