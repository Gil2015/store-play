import { Anchor, Bird, ChartNoAxesColumnIncreasing, ChevronDown, CircleDot, Cog, Database, Fish, Flame, Ghost, Layers3, PawPrint, RotateCcw, Skull, Sparkles, Star, Swords, Zap } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { LibraryDialog } from './LibraryDialog'
import { availableFlowTribes, countCards, filterLineups, parseDataset } from './library'
import type { Card, Lineup, Tribe } from './library'
import { initializeLibrary } from './storage'
import type { LibrarySnapshot } from './storage'
import seedData from './data/37.2.json'

const seed = parseDataset(JSON.stringify(seedData))
const localArtwork = import.meta.glob<string>('./assets/cards/*.webp', { eager: true, import: 'default', query: '?url&no-inline' })

const tribeIcons = new Map<string, LucideIcon>([
  ['beast', PawPrint], ['demon', Flame], ['dragon', Bird], ['elemental', Zap],
  ['mechanical', Cog], ['murloc', Fish], ['pirate', Anchor], ['quilboar', Swords],
  ['undead', Skull], ['aberration', Ghost],
])

function toggleSelection(selection: string[], id: string) {
  return selection.includes(id) ? selection.filter(selected => selected !== id) : [...selection, id]
}

function TribeButtons({ tribes, selected, onToggle }: {
  tribes: Tribe[]
  selected: string[]
  onToggle: (id: string) => void
}) {
  return tribes.map(tribe => {
    const Icon = tribeIcons.get(tribe.id) ?? CircleDot
    return (
      <button key={tribe.id} className="tribe-chip" data-tribe={tribe.id}
        type="button" aria-pressed={selected.includes(tribe.id)} onClick={() => onToggle(tribe.id)}>
        <Icon size={16} aria-hidden="true" /> {tribe.name}
      </button>
    )
  })
}

function CardPortrait({ card }: { card: Card }) {
  const [failedLocal, setFailedLocal] = useState(false)
  const [failedRemote, setFailedRemote] = useState(false)
  const tribe = card.tribeIds[0]
  const Icon = card.kind === 'spell' ? Sparkles : tribeIcons.get(tribe) ?? Swords
  const localUrl = localArtwork[`./assets/cards/${card.id}.webp`]
  const useLocal = localUrl && !failedLocal
  const url = useLocal ? localUrl : `https://art.hearthstonejson.com/v1/256x/${encodeURIComponent(card.id)}.webp`

  return (
    <span className="card-portrait" data-tribe={tribe} data-kind={card.kind} aria-hidden="true">
      <Icon className="portrait-mark" size={28} strokeWidth={1.35} />
      {!failedRemote && (
        <img src={url} alt="" loading="lazy" decoding="async" draggable="false"
          onError={() => useLocal ? setFailedLocal(true) : setFailedRemote(true)} />
      )}
    </span>
  )
}

function cardLabel(card: Card, tribalNames: Map<string, string>) {
  const names = card.tribeIds.map(id => tribalNames.get(id)).join(' / ')
  if (card.kind === 'spell') return names ? `酒馆法术 · ${names}` : '酒馆法术'
  return names || '中立'
}

function LineupPanel({ lineup, cards, tribalNames }: {
  lineup: Lineup
  cards: Map<string, Card>
  tribalNames: Map<string, string>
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
      </div>
      <ul className="lineup-cards" aria-label="阵容卡牌">
        {orderedCards.map((card, index) => (
          <li key={`${card.id}-${index}`} className="card-tile">
            <div className="tile-art">
              <CardPortrait card={card} />
              <span className="tier" aria-label={`${card.tier}星`}><Star size={10} fill="currentColor" aria-hidden="true" />{card.tier}</span>
            </div>
            <div className="tile-caption">
              <span className="card-name">{card.name}</span>
              <span className="card-tribe">{cardLabel(card, tribalNames)}</span>
            </div>
          </li>
        ))}
      </ul>
      {(lineup.notes || lineup.author || lineup.sourceUrl) && (
        <details className="lineup-details">
          <summary>打法与来源 <ChevronDown size={14} aria-hidden="true" /></summary>
          {lineup.notes && <p>{lineup.notes}</p>}
          {(lineup.author || lineup.sourceUrl) && (
            <div className="lineup-source">
              {lineup.author && <span>作者 {lineup.author}</span>}
              {lineup.sourceUrl && <a href={lineup.sourceUrl} target="_blank" rel="noreferrer">查看原帖</a>}
            </div>
          )}
        </details>
      )}
    </article>
  )
}

export function App() {
  const [snapshot, setSnapshot] = useState<LibrarySnapshot>()
  const [storageError, setStorageError] = useState(false)
  const [lobby, setLobby] = useState<string[]>([])
  const [flow, setFlow] = useState<string[]>([])
  const [pane, setPane] = useState<'lineups' | 'cards'>('lineups')
  const [managing, setManaging] = useState(false)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    initializeLibrary(seed).then(setSnapshot, () => {
      setStorageError(true)
      setSnapshot({ revision: 0, dataset: seed })
    })
  }, [])

  useEffect(() => {
    if (!notice) return
    const dismissal = window.setTimeout(() => setNotice(''), 3300)
    return () => window.clearTimeout(dismissal)
  }, [notice])

  const dataset = snapshot?.dataset
  const tribes = dataset?.tribes ?? []
  const tribalNames = new Map(tribes.map(tribe => [tribe.id, tribe.name]))
  const cards = new Map(dataset?.cards.map(card => [card.id, card]))
  const lobbyLineups = dataset ? filterLineups(dataset, lobby) : []
  const flowTribes = dataset ? availableFlowTribes(dataset, lobbyLineups) : []
  const lineups = dataset ? filterLineups(dataset, lobby, flow) : []
  const frequencies = dataset ? countCards(dataset, lineups) : []

  function resetMatch() {
    setLobby([])
    setFlow([])
    setPane('lineups')
  }

  function updateLobby(id: string) {
    if (!dataset) return
    const nextLobby = toggleSelection(lobby, id)
    const nextFlow = new Set(availableFlowTribes(dataset, filterLineups(dataset, nextLobby)).map(tribe => tribe.id))
    setLobby(nextLobby)
    setFlow(current => current.filter(id => nextFlow.has(id)))
  }

  function updateLibrary(next: LibrarySnapshot) {
    if (!next.dataset || next.dataset.patch !== dataset?.patch) resetMatch()
    if (next.dataset && next.dataset.patch === dataset?.patch) {
      const nextDataset = next.dataset
      const tribeIds = new Set(nextDataset.tribes.map(tribe => tribe.id))
      const nextLobby = lobby.filter(id => tribeIds.has(id))
      const nextFlow = new Set(availableFlowTribes(nextDataset, filterLineups(nextDataset, nextLobby)).map(tribe => tribe.id))
      setLobby(nextLobby)
      setFlow(current => current.filter(id => nextFlow.has(id)))
    }
    setStorageError(false)
    setSnapshot(next)
  }

  return (
    <>
      <header className="site-header">
        <div className="site-header-inner">
          <div className="site-brand">
            <span className="brand-mark"><Flame size={24} strokeWidth={1.65} aria-hidden="true" /></span>
            <h1>酒馆战棋速查</h1>
            {dataset && <span className="patch" aria-label={`补丁 ${dataset.patch}`}>{dataset.patch}</span>}
          </div>
          <button className="button button-secondary manage-button" type="button" disabled={!snapshot}
            onClick={() => setManaging(true)}>
            <Database size={15} aria-hidden="true" /> 资料管理
          </button>
        </div>
      </header>

      <main className="workspace">
        {storageError && <p className="storage-error" role="alert">浏览器暂时无法访问本地资料。当前显示内置阵容。</p>}
        {!snapshot && <p className="empty-state" role="status">正在读取资料…</p>}
        {snapshot && !dataset && (
          <div className="empty-state empty-library">
            <Database size={30} aria-hidden="true" />
            <h2>资料库为空</h2>
            <button className="button button-primary" onClick={() => setManaging(true)}>导入资料</button>
          </div>
        )}
        {dataset && (
          <>
            <section className="filters" aria-labelledby="lobby-heading">
              <div className="section-heading filter-heading">
                <h2 id="lobby-heading">本局种族</h2>
                <button className="button button-quiet" onClick={resetMatch} type="button">
                  <RotateCcw size={15} aria-hidden="true" /> 新对局
                </button>
              </div>
              <div className="lobby-picks" role="group" aria-label="本局种族筛选">
                <TribeButtons tribes={tribes} selected={lobby} onToggle={updateLobby} />
              </div>
              {flowTribes.length > 0 && (
                <div className="flow-picks" role="group" aria-label="流派种族筛选">
                  <span className="flow-label">流派种族</span>
                  <button className="tribe-chip all-chip" type="button" aria-pressed={flow.length === 0}
                    onClick={() => setFlow([])}>全部</button>
                  <TribeButtons tribes={flowTribes} selected={flow} onToggle={id => setFlow(current => toggleSelection(current, id))} />
                </div>
              )}
            </section>

            <div className="mobile-nav" role="group" aria-label="查看内容">
              <button type="button" aria-pressed={pane === 'lineups'} onClick={() => setPane('lineups')}>
                <Layers3 size={16} aria-hidden="true" /> 阵容 <span>{lineups.length}</span>
              </button>
              <button type="button" aria-pressed={pane === 'cards'} onClick={() => setPane('cards')}>
                <ChartNoAxesColumnIncreasing size={16} aria-hidden="true" /> 单卡 <span>{frequencies.length}</span>
              </button>
            </div>

            <div className="results">
              <section className="results-pane" data-active={pane === 'lineups'} aria-labelledby="lineup-heading">
                <div className="section-heading result-heading">
                  <h2 id="lineup-heading"><Layers3 size={20} aria-hidden="true" /> 推荐阵容</h2>
                  <span aria-live="polite">{lineups.length} 套</span>
                </div>
                {lineups.length > 0 ? (
                  <div className="lineup-list">
                    {lineups.map(lineup => <LineupPanel key={`${dataset.patch}-${lineup.id}`} lineup={lineup} cards={cards} tribalNames={tribalNames} />)}
                  </div>
                ) : (
                  <div className="empty-state"><Layers3 size={24} aria-hidden="true" /><p>当前筛选下没有阵容</p></div>
                )}
              </section>

              <section className="results-pane" data-active={pane === 'cards'} aria-labelledby="frequency-heading">
                <div className="section-heading result-heading">
                  <h2 id="frequency-heading"><ChartNoAxesColumnIncreasing size={20} aria-hidden="true" /> 单卡频次</h2>
                  <span>{frequencies.length} 张</span>
                </div>
                {frequencies.length > 0 ? (
                  <ol className="frequency-list">
                    {frequencies.map(({ card, count }) => (
                      <li className="frequency-row" key={card.id}>
                        <CardPortrait card={card} />
                        <div className="frequency-info">
                          <span className="card-name">{card.name}</span>
                          <span className="card-tribe">{card.tier} 星 · {cardLabel(card, tribalNames)}</span>
                        </div>
                        <div className="frequency-value">
                          <span aria-label={`出现于 ${count} / ${lineups.length} 套`}><strong>{count}</strong> / {lineups.length} 套</span>
                          <span className="frequency-track" aria-hidden="true"><span style={{ width: `${count / lineups.length * 100}%` }} /></span>
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : <div className="empty-state"><ChartNoAxesColumnIncreasing size={24} aria-hidden="true" /><p>当前没有单卡统计</p></div>}
              </section>
            </div>
          </>
        )}
      </main>

      <div className="notice" role="status">{notice && <span>{notice}</span>}</div>
      {managing && snapshot && (
        <LibraryDialog snapshot={snapshot} builtIn={seed} onClose={() => setManaging(false)} onOutdated={updateLibrary}
          onSaved={(next, message) => {
            updateLibrary(next)
            setManaging(false)
            setNotice(message)
          }} />
      )}
    </>
  )
}
