import { Anchor, Bird, ChartNoAxesColumnIncreasing, Check, ChevronDown, CircleDot, Cog, Fish, Flame, Ghost, Layers3, PawPrint, RotateCcw, Skull, Sparkles, Star, Swords, X, Zap } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { countCards, filterLineups, findRelatedLineups, isCardAvailable, parseDataset } from './library'
import type { Card, CardSort, Lineup } from './library'
import seedData from './data/37.2.json'

const dataset = parseDataset(JSON.stringify(seedData))
const tribalNames = new Map(dataset.tribes.map(tribe => [tribe.id, tribe.name]))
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
  const Icon = card.kind === 'spell' ? Sparkles : tribeIcon ?? Swords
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
  const names = card.tribeIds === 'all' ? '全部种族' : card.tribeIds.map(id => tribalNames.get(id)).join(' / ')
  if (card.kind === 'spell') return names ? `酒馆法术 · ${names}` : '酒馆法术'
  return names || '中立'
}

function CardDialog({ card, onClose }: { card: Card; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)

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
            <span>{card.tier} 星</span>
            <span>{cardLabel(card)}</span>
          </div>
          {(card.attack !== undefined || card.health !== undefined || card.cost !== undefined) && (
            <div className="card-dialog-stats">
              {card.attack !== undefined && <span>攻击力 {card.attack}</span>}
              {card.health !== undefined && <span>生命值 {card.health}</span>}
              {card.cost !== undefined && <span>{card.cost} 枚铸币</span>}
            </div>
          )}
          <p className="card-dialog-text">{card.text ?? '暂无卡牌效果'}</p>
        </div>
      </div>
    </dialog>
  )
}

function LineupPanel({ lineup, openCard, lobby }: {
  lineup: Lineup
  openCard: (card: Card) => void
  lobby?: ReadonlySet<string>
}) {
  const orderedCards = lineup.cardIds.map(id => cards.get(id)!).sort((left, right) => {
    if (left.kind !== right.kind) return left.kind === 'minion' ? -1 : 1
    return right.tier - left.tier
  })

  return (
    <article className="lineup">
      <div className="lineup-heading">
        <h3>{lineup.name}</h3>
        <div className="lineup-tags">
          {lineup.tribeIds.map(id => <span className="lineup-tag" data-tribe={id} key={id}>{tribalNames.get(id)}</span>)}
        </div>
        <span className="lineup-id" title={`阵容 ID ${lineup.id}`}>#{lineup.id}</span>
      </div>
      <ul className="lineup-cards" aria-label="阵容卡牌">
        {orderedCards.map((card, index) => {
          const unavailable = lobby !== undefined && !isCardAvailable(card, lobby)
          const availability = unavailable ? '（本局不可用）' : ''
          return (
            <li key={`${card.id}-${index}`} className="card-tile">
              <button type="button" className="card-tile-button" data-unavailable={unavailable || undefined}
                title={`${card.name}${availability}`} aria-label={`查看${card.name}详情${availability}`}
                onClick={() => openCard(card)}>
                <span className="tile-art">
                  <CardPortrait card={card} />
                  <span className="tier" aria-label={`${card.tier}星`}><Star size={10} fill="currentColor" aria-hidden="true" />{card.tier}</span>
                </span>
                <span className="tile-caption">
                  <span className="card-name">{card.name}</span>
                  <span className="card-tribe">{cardLabel(card)}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      {lineup.notes && (
        <details className="lineup-details">
          <summary>打法 <ChevronDown size={14} aria-hidden="true" /></summary>
          <p>{lineup.notes}</p>
        </details>
      )}
    </article>
  )
}

export function App() {
  const [lobby, setLobby] = useState<string[]>([])
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([])
  const [openCard, setOpenCard] = useState<Card | null>(null)
  const [pane, setPane] = useState<'lineups' | 'cards'>('lineups')
  const [cardSort, setCardSort] = useState<CardSort>('frequency')
  const lobbyFilters = useRef<HTMLElement>(null)

  const lobbyTribes = new Set(lobby)
  const lobbyLineups = filterLineups(dataset, lobbyTribes)
  const hasSelection = selectedCardIds.length > 0
  const matchesSelectedCards = (lineup: Lineup) => selectedCardIds.every(id => lineup.cardIds.includes(id))
  const lineups = lobbyLineups.filter(matchesSelectedCards)
  const relatedLineups = findRelatedLineups(dataset, lobbyTribes).filter(matchesSelectedCards)
  const frequencies = countCards(dataset, lobbyLineups, cardSort)

  function resetMatch() {
    setLobby([])
    setSelectedCardIds([])
    setPane('lineups')
  }

  function toggleTribe(id: string) {
    setLobby(current => current.includes(id) ? current.filter(tribe => tribe !== id) : [...current, id])
  }

  function toggleCard(id: string) {
    setSelectedCardIds(current => current.includes(id) ? current.filter(selected => selected !== id) : [...current, id])
  }

  function showPane(nextPane: typeof pane) {
    if (nextPane === pane) return
    const filtersBottom = lobbyFilters.current?.getBoundingClientRect().bottom ?? 0
    if (filtersBottom < 0) window.scrollBy(0, filtersBottom)
    setPane(nextPane)
  }

  return (
    <>
      <header className="site-header">
        <div className="site-header-inner">
          <div className="site-brand">
            <span className="brand-mark"><Flame size={24} strokeWidth={1.65} aria-hidden="true" /></span>
            <h1>酒馆战棋速查</h1>
            <span className="patch" aria-label={`补丁 ${dataset.patch}`}>{dataset.patch}</span>
          </div>
        </div>
      </header>

      <main className="workspace">
        <section className="filters" ref={lobbyFilters} aria-labelledby="lobby-heading">
          <div className="section-heading filter-heading">
            <h2 id="lobby-heading">本局种族</h2>
            <button className="button button-quiet" onClick={resetMatch} type="button">
              <RotateCcw size={15} aria-hidden="true" /> 重置
            </button>
          </div>
          <div className="lobby-picks" role="group" aria-label="本局种族筛选">
            <button type="button" className="tribe-chip" aria-pressed={lobby.length === 0} onClick={() => setLobby([])}>全部</button>
            {dataset.tribes.map(tribe => {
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
            <div className="section-heading result-heading">
              <h2 id="lineup-heading"><Layers3 size={20} aria-hidden="true" /> 推荐阵容</h2>
              <span aria-live="polite">{lineups.length} 套</span>
            </div>
            {lineups.length > 0 ? (
              <div className="lineup-list">
                {lineups.map(lineup => <LineupPanel key={lineup.id} lineup={lineup} openCard={setOpenCard} />)}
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
                  {relatedLineups.map(lineup => <LineupPanel key={lineup.id} lineup={lineup} lobby={lobbyTribes} openCard={setOpenCard} />)}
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
                          <span className="card-tribe">{card.tier} 星 · {cardLabel(card)}</span>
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
      </main>
      {openCard && <CardDialog card={openCard} onClose={() => setOpenCard(null)} />}
    </>
  )
}
