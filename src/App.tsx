import { Anchor, Bird, ChartNoAxesColumnIncreasing, Check, ChevronDown, CircleDot, CircleHelp, Clock3, Cog, Fish, Flame, Ghost, Layers3, PawPrint, RotateCcw, Skull, Sparkles, Swords, X, Zap } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { CustomDeckPage, SettingsPage } from './DeckPages'
import { CardTile } from './CardTile'
import type { CardTileCategory } from './CardTile'
import { useCustomDecks } from './customDecks'
import type { CustomDeck } from './customDecks'
import { compareLineups, countCards, filterLineups, findRelatedLineups, isCardAvailable, isNeutralLineup, NEUTRAL_FILTER, parseDataset, requiredCardIds, timewarpRound } from './library'
import type { Card, CardSort, Lineup, LineupSort } from './library'
import seedData from './data/37.2.json'

const dataset = parseDataset(JSON.stringify(seedData))
const tribalNames = new Map(dataset.tribes.map(tribe => [tribe.id, tribe.name]))
const activeTribes = dataset.tribes.filter(tribe => tribe.active !== false)
const cards = new Map(dataset.cards.map(card => [card.id, card]))
const localArtwork = import.meta.glob<string>('./assets/cards/*.webp', { eager: true, import: 'default', query: '?url&no-inline' })

const tribeIcons = new Map<string, LucideIcon>([
  ['beast', PawPrint], ['demon', Flame], ['dragon', Bird], ['elemental', Zap],
  ['mechanical', Cog], ['murloc', Fish], ['pirate', Anchor], ['quilboar', Swords],
  ['undead', Skull], ['aberration', Ghost],
])

function CardPortrait({ card, enlarged = false }: { card: Card; enlarged?: boolean }) {
  const [failedLocal, setFailedLocal] = useState(false)
  const [failedRemote, setFailedRemote] = useState(false)
  const tribe = card.tribeIds === 'all' ? undefined : card.tribeIds[0]
  const tribeIcon = tribe ? tribeIcons.get(tribe) : undefined
  const Icon = card.kind === 'skill' ? Clock3 : card.kind === 'spell' ? Sparkles : tribeIcon ?? Swords
  const localUrl = localArtwork[`./assets/cards/${card.id}.webp`]
  const useLocal = localUrl && !failedLocal
  const url = useLocal ? localUrl : `https://art.hearthstonejson.com/v1/256x/${encodeURIComponent(card.id)}.webp`

  return (
    <span className="card-portrait" data-tribe={tribe} data-kind={card.kind} aria-hidden="true">
      <Icon className="portrait-mark" size={28} strokeWidth={1.35} />
      {!failedRemote && (
        <img src={url} alt="" loading={enlarged ? 'eager' : 'lazy'} decoding="async" draggable="false"
          onError={() => useLocal ? setFailedLocal(true) : setFailedRemote(true)} />
      )}
    </span>
  )
}

function cardLabel(card: Card) {
  const tribeIds = card.kind === 'spell' ? card.poolTribeIds ?? card.tribeIds : card.tribeIds
  const names = tribeIds === 'all' ? '全部种族' : tribeIds.map(id => tribalNames.get(id)).join(' / ')
  if (card.kind === 'skill') return '技能'
  if (card.kind === 'spell') {
    const label = timewarpRound(card) ? '时空扭曲法术' : '酒馆法术'
    return names ? `${label} · ${names}` : label
  }
  return names || '中立'
}

function cardAvailabilityLabel(card: Card) {
  const round = timewarpRound(card)
  if (round) return `第 ${round} 回合`
  return card.tier === undefined ? undefined : `${card.tier} 星`
}

function CardDialog({ card, onClose }: { card: Card; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const availability = cardAvailabilityLabel(card)

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  return (
    <dialog ref={dialog} className="card-dialog" aria-labelledby="card-dialog-title" onClose={onClose}
      onClick={event => {
        if (event.target === event.currentTarget) dialog.current?.close()
      }}>
      <div className="card-dialog-header">
        <h2 id="card-dialog-title">{card.name}</h2>
        <button type="button" className="dialog-close" aria-label="关闭卡牌详情" onClick={() => dialog.current?.close()}>
          <X size={17} aria-hidden="true" />
        </button>
      </div>
      <div className="card-dialog-body">
        <div className="card-dialog-art"><CardPortrait card={card} enlarged /></div>
        <div className="card-dialog-info">
          <div className="card-dialog-meta">
            {availability && <span>{availability}</span>}
            <span>{cardLabel(card)}</span>
          </div>
          {(card.attack !== undefined || card.health !== undefined || card.cost !== undefined) && (
            <div className="card-dialog-stats">
              {card.attack !== undefined && <span>攻击力 {card.attack}</span>}
              {card.health !== undefined && <span>生命值 {card.health}</span>}
              {card.cost !== undefined && <span>{card.cost} 枚{timewarpRound(card) ? '时光标记' : '铸币'}</span>}
            </div>
          )}
          <p className="card-dialog-text">{card.text ?? '暂无卡牌效果'}</p>
        </div>
      </div>
    </dialog>
  )
}

function LineupCards({ label, ids, category, openCard, lobby, compact, required }: {
  label: string
  ids: readonly (string | null)[]
  category: CardTileCategory
  openCard: (card: Card) => void
  lobby: ReadonlySet<string>
  compact?: boolean
  required?: ReadonlySet<string>
}) {
  if (ids.length === 0) return null
  return (
    <div className="lineup-card-group" data-compact={compact || undefined} data-category={category}>
      <h4>{label}</h4>
      <ul className="lineup-cards" aria-label={label}>
        {ids.map((id, index) => {
          if (id === null) return <li key={index} className="card-tile" aria-hidden="true" />
          const card = cards.get(id)
          return (
            <li key={`${id}-${index}`} className="card-tile">
              {card ? <CardTile card={card} category={category} onOpen={() => openCard(card)}
                renderPortrait={card => <CardPortrait card={card} />} caption={cardLabel(card)}
                unavailable={!isCardAvailable(card, lobby)} required={required?.has(id)} /> : (
                <div className="card-tile-button" data-category={category} data-unavailable="true" title={id}>
                  <span className="tile-art"><span className="card-portrait"><CircleHelp size={20} aria-hidden="true" /></span></span>
                  <span className="tile-caption">
                    <span className="card-name">{id}</span>
                    <span className="card-tribe">当前补丁无此卡</span>
                  </span>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function LineupPanel({ lineup, customDeck, openCard, lobby }: {
  lineup: Lineup
  customDeck?: CustomDeck
  openCard: (card: Card) => void
  lobby: ReadonlySet<string>
}) {
  const core = customDeck?.cardIds ?? lineup.cardIds.filter(id => cards.get(id)?.kind === 'minion').sort((left, right) =>
    (cards.get(right)?.tier ?? 0) - (cards.get(left)?.tier ?? 0))
  const legacySpells = customDeck ? [] : lineup.cardIds.filter(id => cards.get(id)?.kind === 'spell')
  const requiredTimewarps = lineup.requiredTimewarpIds ?? []
  const timewarps = customDeck?.timewarpCardIds ?? [...new Set([...requiredTimewarps, ...(lineup.timewarpIds ?? [])])]
  const scores = [
    { label: '成型难度', value: lineup.difficulty, title: '综合必需牌的酒馆星级与获取条件' },
    { label: '操作难度', value: lineup.operationDifficulty, title: '综合倒转等手动操作量与顺序要求' },
    { label: customDeck ? '强度' : '模型强度', value: lineup.strength, title: '成型后 3 回合成长和期末战斗价值的相对分数' },
  ].filter(score => score.value !== undefined)

  return (
    <article className="lineup">
      <div className="lineup-heading" data-custom={Boolean(customDeck) || undefined}>
        <h3>{lineup.name}</h3>
        <div className="lineup-tags">
          {lineup.tribeIds.map(id => <span className="lineup-tag" data-tribe={id} key={id}>{tribalNames.get(id)}</span>)}
          {isNeutralLineup(lineup, cards) && <span className="lineup-tag" data-tribe={NEUTRAL_FILTER}>中立</span>}
        </div>
        {customDeck ? (
          <span className="lineup-id" title={`自定义卡组 ID ${customDeck.id}`}>
            <Swords size={14} role="img" aria-label="自定义卡组" />#{customDeck.id.slice(0, 8)}
          </span>
        ) : <span className="lineup-id" title={`阵容 ID ${lineup.id}`}>#{lineup.id}</span>}
      </div>
      {scores.length > 0 && <div className="lineup-scores">
        {scores.map(({ label, value, title }) => <span key={label} title={customDeck ? '自定义评分' : title}>{label} <strong>{value}</strong><small>/10</small></span>)}
      </div>}
      <LineupCards label="核心随从" category="core" ids={core} lobby={lobby} openCard={openCard} />
      <div className="lineup-card-extras">
        <LineupCards label="过渡牌" category="core" ids={lineup.transitionCardIds ?? []} lobby={lobby} openCard={openCard} compact />
        <LineupCards label="时光" category="timewarp" ids={timewarps} lobby={lobby} openCard={openCard} compact required={new Set(requiredTimewarps)} />
        <LineupCards label="酒馆法术" category="spell" ids={[...legacySpells, ...(lineup.spellIds ?? [])]} lobby={lobby} openCard={openCard} compact />
      </div>
      {(lineup.notes || lineup.author || lineup.sourceUrl || lineup.scoreExplanation) && <details className="lineup-details">
        <summary>打法与评分 <ChevronDown size={14} aria-hidden="true" /></summary>
        {lineup.notes && <p>{lineup.notes}</p>}
        {lineup.scoreExplanation && <p>{lineup.scoreExplanation}</p>}
        {lineup.sourceUrl ? <p><a href={lineup.sourceUrl} target="_blank" rel="noreferrer">{lineup.author ? `${lineup.author}的原帖` : '查看原帖'}</a></p>
          : lineup.author && <p>{lineup.author}</p>}
      </details>}
    </article>
  )
}

function homeLineup(id: string, deck: CustomDeck): Lineup {
  const core = deck.cardIds.filter(cardId => cardId !== null)
  const cardIds = core.length ? core : [...deck.transitionCardIds, ...deck.spellCardIds, ...deck.timewarpCardIds]
  const tribeIds = new Set<string>()
  for (const cardId of cardIds) {
    const card = cards.get(cardId)
    if (card && card.tribeIds !== 'all') card.tribeIds.forEach(tribe => tribeIds.add(tribe))
  }
  return {
    id, name: deck.name, cardIds, tribeIds: [...tribeIds], notes: deck.notes,
    difficulty: deck.difficulty, operationDifficulty: deck.operationDifficulty, strength: deck.strength,
    transitionCardIds: deck.transitionCardIds, spellIds: deck.spellCardIds, timewarpIds: deck.timewarpCardIds,
  }
}

function RecommendationPage({ openCard, customDecks }: { openCard: (card: Card) => void; customDecks: readonly CustomDeck[] }) {
  const [lobby, setLobby] = useState<string[]>([])
  const [cardSelections, setSelectedCardIds] = useState<string[]>([])
  const [pane, setPane] = useState<'lineups' | 'cards'>('lineups')
  const [cardSort, setCardSort] = useState<CardSort>('frequency')
  const [lineupSort, setLineupSort] = useState<LineupSort>('id')
  const lobbyFilters = useRef<HTMLElement>(null)

  const customDecksById = new Map(customDecks.map(deck => [`custom:${deck.id}`, deck]))
  const homeDataset = { ...dataset, lineups: [...dataset.lineups, ...Array.from(customDecksById, ([id, deck]) => homeLineup(id, deck))] }
  const selectedCardIds = cardSelections.filter(id => homeDataset.lineups.some(lineup => requiredCardIds(lineup).includes(id)))
  const lobbyTribes = new Set(lobby.filter(id => id !== NEUTRAL_FILTER))
  const lobbyLineups = filterLineups(homeDataset, lobby)
  const hasSelection = selectedCardIds.length > 0
  const matchesSelectedCards = (lineup: Lineup) => {
    const required = requiredCardIds(lineup)
    return selectedCardIds.every(id => required.includes(id))
  }
  const lineups = lobbyLineups.filter(matchesSelectedCards).sort((left, right) => compareLineups(left, right, lineupSort))
  const relatedLineups = findRelatedLineups(homeDataset, lobbyTribes).filter(matchesSelectedCards)
  const frequencies = countCards(homeDataset, lobbyLineups, cardSort)

  function resetMatch() {
    setLobby([])
    setSelectedCardIds([])
    setPane('lineups')
  }

  function toggleTribe(id: string) {
    setLobby(current => current.includes(id) ? current.filter(tribe => tribe !== id) : [...current, id])
  }

  function toggleCard(id: string) {
    setSelectedCardIds(selectedCardIds.includes(id) ? selectedCardIds.filter(selected => selected !== id) : [...selectedCardIds, id])
  }

  function showPane(nextPane: typeof pane) {
    if (nextPane === pane) return
    const filtersBottom = lobbyFilters.current?.getBoundingClientRect().bottom ?? 0
    if (filtersBottom < 0) window.scrollBy(0, filtersBottom)
    setPane(nextPane)
  }

  return (
      <div className="workspace">
        <section className="filters" ref={lobbyFilters} aria-labelledby="lobby-heading">
          <div className="section-heading filter-heading">
            <h2 id="lobby-heading">本局种族</h2>
            <button className="button button-quiet" onClick={resetMatch} type="button">
              <RotateCcw size={15} aria-hidden="true" /> 重置
            </button>
          </div>
          <div className="lobby-picks" role="group" aria-label="本局种族筛选">
            <button type="button" className="tribe-chip" aria-pressed={lobby.length === 0} onClick={() => setLobby([])}>全部</button>
            <button type="button" className="tribe-chip" data-tribe={NEUTRAL_FILTER}
              aria-pressed={lobby.includes(NEUTRAL_FILTER)} onClick={() => toggleTribe(NEUTRAL_FILTER)}>
              <CircleDot size={16} aria-hidden="true" /> 中立
            </button>
            {activeTribes.map(tribe => {
              const Icon = tribeIcons.get(tribe.id) ?? CircleDot
              return (
                <button key={tribe.id} className="tribe-chip" data-tribe={tribe.id} type="button"
                  aria-pressed={lobby.includes(tribe.id)} onClick={() => toggleTribe(tribe.id)}>
                  <Icon size={16} aria-hidden="true" /> {tribe.name}
                </button>
              )
            })}
          </div>
        </section>

        <div className="results-controls" data-has-selection={hasSelection}>
          {hasSelection && (
            <div className="card-filter" role="group" aria-label="已勾选单卡">
              <div className="card-filter-chips">
                {selectedCardIds.map(id => {
                  const { name } = cards.get(id)!
                  return (
                    <button key={id} className="button button-secondary card-filter-chip" type="button"
                      title={name} aria-label={`取消勾选${name}`} onClick={() => toggleCard(id)}>
                      <span>{name}</span><X size={13} aria-hidden="true" />
                    </button>
                  )
                })}
              </div>
              <button className="button button-quiet clear-card-filter" type="button" onClick={() => setSelectedCardIds([])}>
                清除勾选
              </button>
            </div>
          )}

          <div className="mobile-nav" role="group" aria-label="查看内容">
            <button type="button" aria-pressed={pane === 'lineups'} onClick={() => showPane('lineups')}>
              <Layers3 size={16} aria-hidden="true" /> 阵容 <span aria-live="polite">{lineups.length}</span>
            </button>
            <button type="button" aria-pressed={pane === 'cards'} onClick={() => showPane('cards')}>
              <ChartNoAxesColumnIncreasing size={16} aria-hidden="true" /> 单卡 <span>{frequencies.length}</span>
            </button>
          </div>
        </div>

        <div className="results">
          <section className="results-pane" data-active={pane === 'lineups'} aria-labelledby="lineup-heading">
            <div className="section-heading result-heading lineup-result-heading">
              <h2 id="lineup-heading"><Layers3 size={20} aria-hidden="true" /> 推荐阵容</h2>
              <div className="lineup-sort-controls">
                <span aria-live="polite">{lineups.length} 套</span>
                <select className="card-sort" aria-label="阵容排序" value={lineupSort}
                  onChange={event => setLineupSort(event.target.value as LineupSort)}>
                  <option value="id">按 ID</option>
                  <option value="difficulty">按成型难度</option>
                  <option value="operationDifficulty">按操作难度</option>
                  <option value="strength">按强度</option>
                </select>
              </div>
            </div>
            {lineups.length > 0 ? (
              <div className="lineup-list">
                {lineups.map(lineup => <LineupPanel key={lineup.id} lineup={lineup} customDeck={customDecksById.get(lineup.id)}
                  lobby={lobbyTribes} openCard={openCard} />)}
              </div>
            ) : (
              <div className="empty-state"><Layers3 size={24} aria-hidden="true" /><p>{hasSelection ? '当前没有包含所选卡牌的可成型阵容' : '当前没有可成型的阵容'}</p></div>
            )}
            {relatedLineups.length > 0 && (
              <details className="related-lineups">
                <summary className="related-lineups-toggle">
                  <span className="related-lineups-title"><Layers3 size={17} aria-hidden="true" /> 相关阵容</span>
                  <span className="related-lineups-count">{relatedLineups.length} 套</span>
                  <ChevronDown className="related-lineups-chevron" size={16} aria-hidden="true" />
                </summary>
                <div className="lineup-list">
                  {relatedLineups.map(lineup => <LineupPanel key={lineup.id} lineup={lineup} customDeck={customDecksById.get(lineup.id)}
                    lobby={lobbyTribes} openCard={openCard} />)}
                </div>
              </details>
            )}
          </section>

          <section className="results-pane frequency-pane" data-active={pane === 'cards'} aria-labelledby="frequency-heading">
            <div className="section-heading result-heading frequency-heading">
              <h2 id="frequency-heading"><ChartNoAxesColumnIncreasing size={20} aria-hidden="true" /> 单卡</h2>
              <select className="card-sort" aria-label="单卡排序" value={cardSort}
                onChange={event => setCardSort(event.target.value as CardSort)}>
                <option value="frequency">按频次</option>
                <option value="tier">按星级</option>
                <option value="tribe">按种族</option>
              </select>
            </div>
            <div className="frequency-table">
              <div className="frequency-table-heading">
                <span>卡牌</span>
                <span aria-live="polite">{frequencies.length} 张</span>
              </div>
              {frequencies.length > 0 ? (
                <ol className="frequency-list">
                  {frequencies.map(({ card, count }) => (
                    <li key={card.id}>
                      <button className="frequency-row" type="button" aria-pressed={selectedCardIds.includes(card.id)}
                        onClick={() => toggleCard(card.id)}>
                        <span className="frequency-check" aria-hidden="true"><Check size={12} /></span>
                        <CardPortrait card={card} />
                        <span className="frequency-info">
                          <span className="card-name">{card.name}</span>
                          <span className="card-tribe">{[cardAvailabilityLabel(card), cardLabel(card)].filter(Boolean).join(' · ')}</span>
                        </span>
                        <span className="frequency-value">
                          <span aria-label={`出现于 ${count} / ${lobbyLineups.length} 套`}><strong>{count}</strong> / {lobbyLineups.length} 套</span>
                          <span className="frequency-track" aria-hidden="true"><span style={{ width: `${count / lobbyLineups.length * 100}%` }} /></span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
              ) : <div className="frequency-empty">当前没有单卡</div>}
            </div>
          </section>
        </div>
      </div>
  )
}

const pages = [
  { route: '#recommendations', label: '卡组推荐', icon: Layers3 },
  { route: '#custom-decks', label: '自定义卡组', icon: Swords },
  { route: '#settings', label: '设置', icon: Cog },
] as const

function currentPage() {
  return pages.find(page => page.route === window.location.hash)?.route ?? '#recommendations'
}

export function App() {
  const [page, setPage] = useState(currentPage)
  const [openCard, setOpenCard] = useState<Card | null>(null)
  const deckStore = useCustomDecks()

  useEffect(() => {
    const changePage = () => {
      setPage(currentPage())
      setOpenCard(null)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', changePage)
    return () => window.removeEventListener('hashchange', changePage)
  }, [])

  return (
    <>
      <header className="site-header">
        <div className="site-header-inner">
          <div className="site-brand">
            <span className="brand-mark"><Flame size={24} strokeWidth={1.65} aria-hidden="true" /></span>
            <h1>酒馆战棋速查</h1>
            <span className="patch" aria-label={`补丁 ${dataset.patch}`}>{dataset.patch}</span>
          </div>
          <nav className="site-nav" aria-label="主导航">
            {pages.map(({ route, label, icon: Icon }) => <a key={route} href={route} aria-current={page === route ? 'page' : undefined}>
              <Icon size={16} aria-hidden="true" />{label}
            </a>)}
          </nav>
        </div>
      </header>
      <main>
        <div hidden={page !== '#recommendations'}><RecommendationPage openCard={setOpenCard} customDecks={deckStore.decks} /></div>
        <div hidden={page !== '#custom-decks'}><CustomDeckPage store={deckStore} cards={dataset.cards} tribes={dataset.tribes}
          renderCard={card => <CardPortrait card={card} />} openCard={setOpenCard} /></div>
        <div hidden={page !== '#settings'}><SettingsPage store={deckStore} /></div>
      </main>
      {openCard && <CardDialog card={openCard} onClose={() => setOpenCard(null)} />}
    </>
  )
}
