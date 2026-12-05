import { Clock3, Star } from 'lucide-react'
import type { ReactNode } from 'react'
import { timewarpRound } from './library'
import type { Card } from './library'

export type CardTileCategory = 'core' | 'timewarp' | 'spell'

type CardTileProps = {
  card: Card
  category: CardTileCategory
  onOpen: () => void
  renderPortrait: (card: Card) => ReactNode
  caption?: string
  unavailable?: boolean
  required?: boolean
}

export function CardTile({ card, category, onOpen, renderPortrait, caption, unavailable, required }: CardTileProps) {
  const round = timewarpRound(card)
  const availability = unavailable ? '（本局不可用）' : ''

  return (
    <button type="button" className="card-tile-button" data-category={category}
      data-unavailable={unavailable || undefined} data-required={required || undefined} title={`${card.name}${availability}`}
      aria-label={`查看${card.name}详情${availability}`} onClick={onOpen}>
      <span className="tile-art">
        {renderPortrait(card)}
        {round ? <span className="tier tier-timewarp" title={`第 ${round} 回合${card.cost === undefined ? '' : ` · ${card.cost} 枚时光标记`}`}>
          <Clock3 size={10} aria-hidden="true" />{round}
        </span> : card.tier !== undefined && <span className="tier" title={`${card.tier} 星`}>
          <Star size={10} fill="currentColor" aria-hidden="true" />{card.tier}
        </span>}
      </span>
      <span className="tile-caption">
        <span className="card-name">{card.name}</span>
        {caption && <span className="card-tribe">{required ? '必需 · ' : ''}{caption}</span>}
      </span>
    </button>
  )
}
