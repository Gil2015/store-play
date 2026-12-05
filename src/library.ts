export interface Tribe {
  id: string;
  name: string;
  active?: boolean;
}

export interface Card {
  id: string;
  name: string;
  tier?: number;
  kind: 'minion' | 'spell' | 'skill';
  pool?: 'tavern' | 'lesser-timewarp' | 'greater-timewarp' | 'special';
  tribeIds: string[] | 'all';
  poolTribeIds?: string[];
  text?: string;
  attack?: number;
  health?: number;
  cost?: number;
}

export interface LineupSubstitution {
  cardId: string;
  options: { cardId: string; notes: string }[];
}

export interface Lineup {
  id: string;
  name: string;
  tribeIds: string[];
  cardIds: string[];
  transitionCardIds?: string[];
  spellIds?: string[];
  timewarpIds?: string[];
  requiredTimewarpIds?: string[];
  substitutions?: LineupSubstitution[];
  strength?: number;
  difficulty?: number;
  operationDifficulty?: number;
  scoreExplanation?: string;
  notes?: string;
  author?: string;
  sourceUrl?: string;
}

export interface Dataset {
  schemaVersion: 1;
  patch: string;
  tribes: Tribe[];
  cards: Card[];
  lineups: Lineup[];
}

type Fields = Record<string, unknown>;

function readObject(value: unknown, label: string): Fields {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label}需要是一个对象。`);
  }
  return value as Fields;
}

function readText(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`请填写${label}。`);
  }
  return value.trim();
}

function readOptionalText(value: unknown, label: string): string | undefined {
  if (value === undefined || value === '') return undefined;
  return readText(value, label);
}

function readOptionalStat(value: unknown, label: string): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${label}需要是非负整数。`);
  }
  return value;
}

function readOptionalScore(value: unknown, label: string): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 1 || value > 10) {
    throw new Error(`${label}需要在 1 至 10 之间。`);
  }
  return value;
}

function readId(value: unknown, label: string): string {
  const id = readText(value, label);
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(id)) {
    throw new Error(`${label}只接受英文字母、数字、连字符和下划线。`);
  }
  return id;
}

function readList<T>(
  value: unknown,
  label: string,
  readItem: (item: unknown, index: number) => T,
): T[] {
  if (!Array.isArray(value)) throw new Error(`${label}需要是列表。`);
  return value.map(readItem);
}

function checkDistinct(ids: readonly string[], label: string): void {
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) throw new Error(`${label}重复使用了 ID「${id}」。`);
    seen.add(id);
  }
}

function readReferences(
  value: unknown,
  label: string,
  available: ReadonlySet<string>,
): string[] {
  return readList(value, label, (item) => {
    const id = readId(item, label);
    if (!available.has(id)) throw new Error(`${label}引用了未定义的 ID「${id}」。`);
    return id;
  });
}

function readSourceUrl(value: unknown, label: string): string | undefined {
  const url = readOptionalText(value, label);
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.href;
  } catch {
    // Report the same validation error for invalid URLs and unsupported protocols.
  }
  throw new Error(`${label}需要是有效的 HTTP 或 HTTPS 链接。`);
}

export function parseDataset(json: string): Dataset {
  let value: unknown;
  try {
    value = JSON.parse(json.trim());
  } catch {
    throw new Error('JSON 格式有误，请检查内容后重试。');
  }

  const fields = readObject(value, '资料');
  if (fields.schemaVersion !== 1) {
    throw new Error('此资料需要使用 schemaVersion 1。');
  }
  const patch = readText(fields.patch, '游戏补丁版本');

  const tribes = readList(fields.tribes, '种族', (item, index): Tribe => {
    const label = `第 ${index + 1} 个种族`;
    const tribe = readObject(item, label);
    const { active } = tribe;
    if (active !== undefined && typeof active !== 'boolean') throw new Error(`${label}的启用状态需要是布尔值。`);
    return { id: readId(tribe.id, `${label} ID`), name: readText(tribe.name, `${label}名称`), active };
  });
  const tribeIds = tribes.map(({ id }) => id);
  checkDistinct(tribeIds, '种族');
  const knownTribes = new Set(tribeIds);

  const cards = readList(fields.cards, '卡牌', (item, index): Card => {
    const label = `第 ${index + 1} 张卡牌`;
    const card = readObject(item, label);
    const id = readId(card.id, `${label} ID`);
    const name = readText(card.name, `${label}名称`);
    const { kind, pool, tier } = card;
    if (kind !== 'minion' && kind !== 'spell' && kind !== 'skill') {
      throw new Error(`「${name}」的类型需要是随从、法术或技能。`);
    }
    if (pool !== undefined && pool !== 'tavern' && pool !== 'lesser-timewarp' && pool !== 'greater-timewarp' && pool !== 'special') {
      throw new Error(`「${name}」的卡池类型无效。`);
    }
    if ((tier === undefined && (pool === undefined || pool === 'tavern')) ||
      (tier !== undefined && (typeof tier !== 'number' || !Number.isInteger(tier) || tier < 1 || tier > 7))) {
      throw new Error(`「${name}」的酒馆等级需要是 1 至 7 的整数。`);
    }
    const cardTribes = card.tribeIds === 'all'
      ? 'all'
      : readReferences(card.tribeIds, `「${name}」的牌面种族`, knownTribes);
    if (cardTribes !== 'all') checkDistinct(cardTribes, `「${name}」的牌面种族`);
    const poolTribeIds = card.poolTribeIds === undefined
      ? undefined
      : readReferences(card.poolTribeIds, `「${name}」的额外入池条件`, knownTribes);
    if (poolTribeIds) checkDistinct(poolTribeIds, `「${name}」的额外入池条件`);
    return {
      id,
      name,
      tier,
      kind,
      pool,
      tribeIds: cardTribes,
      poolTribeIds,
      text: readOptionalText(card.text, `「${name}」的卡牌效果`),
      attack: readOptionalStat(card.attack, `「${name}」的攻击力`),
      health: readOptionalStat(card.health, `「${name}」的生命值`),
      cost: readOptionalStat(card.cost, `「${name}」的费用`),
    };
  });
  const cardIds = cards.map(({ id }) => id);
  checkDistinct(cardIds, '卡牌');
  const knownCards = new Set(cardIds);

  const lineups = readList(fields.lineups, '阵容', (item, index): Lineup => {
    const label = `第 ${index + 1} 套阵容`;
    const lineup = readObject(item, label);
    const id = readText(lineup.id, `${label} ID`);
    if (!/^[0-9]{3}$/.test(id) || id === '000') {
      throw new Error(`${label} ID 需要是 001 至 999 的三位数字字符串。`);
    }
    const name = readText(lineup.name, `${label}名称`);
    const lineupTribes = readReferences(lineup.tribeIds, `「${name}」的流派种族`, knownTribes);
    checkDistinct(lineupTribes, `「${name}」的流派种族`);
    const lineupCards = readReferences(lineup.cardIds, `「${name}」的卡牌`, knownCards);
    if (lineupCards.length === 0) throw new Error(`「${name}」至少需要一张卡牌。`);
    const optionalCards = (refs: unknown, label: string) => refs === undefined
      ? undefined
      : readReferences(refs, `「${name}」的${label}`, knownCards);
    const substitutions = lineup.substitutions === undefined ? undefined : readList(lineup.substitutions, `「${name}」的平替`, (item) => {
      const substitution = readObject(item, `「${name}」的平替`);
      const cardId = readId(substitution.cardId, '平替对应的核心牌 ID');
      if (!lineupCards.includes(cardId)) throw new Error(`「${name}」的平替引用了非核心牌「${cardId}」。`);
      const options = readList(substitution.options, `「${cardId}」的平替选项`, (item) => {
        const option = readObject(item, '平替选项');
        const id = readId(option.cardId, '平替牌 ID');
        if (!knownCards.has(id) || id === cardId) throw new Error(`「${cardId}」的平替牌「${id}」无效。`);
        return { cardId: id, notes: readText(option.notes, '平替说明') };
      });
      if (!options.length) throw new Error(`「${cardId}」至少需要一个平替选项。`);
      checkDistinct(options.map(option => option.cardId), `「${cardId}」的平替选项`);
      return { cardId, options };
    });
    if (substitutions) checkDistinct(substitutions.map(({ cardId }) => cardId), `「${name}」的平替`);
    return {
      id,
      name,
      tribeIds: lineupTribes,
      cardIds: lineupCards,
      transitionCardIds: optionalCards(lineup.transitionCardIds, '过渡牌'),
      spellIds: optionalCards(lineup.spellIds, '酒馆法术'),
      timewarpIds: optionalCards(lineup.timewarpIds, '时空扭曲选项'),
      requiredTimewarpIds: optionalCards(lineup.requiredTimewarpIds, '必需时空扭曲选项'),
      substitutions,
      strength: readOptionalScore(lineup.strength, `「${name}」的模型强度`),
      difficulty: readOptionalScore(lineup.difficulty, `「${name}」的成型难度`),
      operationDifficulty: readOptionalScore(lineup.operationDifficulty, `「${name}」的操作难度`),
      scoreExplanation: readOptionalText(lineup.scoreExplanation, `「${name}」的评分说明`),
      notes: readOptionalText(lineup.notes, `「${name}」的打法`),
      author: readOptionalText(lineup.author, `「${name}」的作者`),
      sourceUrl: readSourceUrl(lineup.sourceUrl, `「${name}」的来源链接`),
    };
  });
  checkDistinct(lineups.map(({ id }) => id), '阵容');

  return { schemaVersion: 1, patch, tribes, cards, lineups };
}

export function timewarpRound(card: Card): 6 | 9 | undefined {
  if (card.pool === 'lesser-timewarp') return 6;
  if (card.pool === 'greater-timewarp') return 9;
  return undefined;
}

export function isCardAvailable(card: Card, lobby: ReadonlySet<string>): boolean {
  const poolTribes = card.poolTribeIds ?? card.tribeIds;
  return lobby.size === 0 || poolTribes === 'all' || poolTribes.length === 0 || poolTribes.some((id) => lobby.has(id));
}

export function requiredCardIds(lineup: Lineup): readonly string[] {
  return lineup.requiredTimewarpIds?.length ? [...lineup.cardIds, ...lineup.requiredTimewarpIds] : lineup.cardIds;
}

export function substitutionCardIds(lineup: Lineup): string[] {
  return [...new Set(lineup.substitutions?.flatMap(entry => entry.options.map(option => option.cardId)))];
}

export function frequencyCardIds(lineup: Lineup, includeSupportingCards: boolean): readonly string[] {
  const required = requiredCardIds(lineup);
  if (!includeSupportingCards) return required;
  return [...required, ...(lineup.transitionCardIds ?? []), ...substitutionCardIds(lineup)];
}

export const NEUTRAL_FILTER = 'neutral';

export function isNeutralLineup(lineup: Lineup, cardsById: ReadonlyMap<string, Card>): boolean {
  return lineup.tribeIds.length === 0 && requiredCardIds(lineup).every((id) => {
    const card = cardsById.get(id);
    return card !== undefined && (card.tribeIds === 'all' || card.tribeIds.length === 0) && !card.poolTribeIds?.length;
  });
}

export function filterLineups(dataset: Dataset, lobbyTribeIds: Iterable<string>): Lineup[] {
  const lobby = new Set(lobbyTribeIds);
  if (lobby.size === 0) return [...dataset.lineups];
  const includeNeutral = lobby.delete(NEUTRAL_FILTER);
  const cardsById = new Map(dataset.cards.map((card) => [card.id, card]));

  return dataset.lineups.filter((lineup) => {
    if (isNeutralLineup(lineup, cardsById)) return includeNeutral;
    return lobby.size > 0 && requiredCardIds(lineup).every((cardId) => {
      const card = cardsById.get(cardId);
      return card !== undefined && isCardAvailable(card, lobby);
    });
  });
}

export function findRelatedLineups(dataset: Dataset, lobby: ReadonlySet<string>): Lineup[] {
  if (lobby.size === 0) return [];

  const cardsById = new Map(dataset.cards.map((card) => [card.id, card]));
  const matchesTribe = (id: string) => lobby.has(id);
  const related: { lineup: Lineup; missingCount: number }[] = [];

  for (const lineup of dataset.lineups) {
    const required = requiredCardIds(lineup);
    const lineupCards = required.map((id) => cardsById.get(id)).filter((card) => card !== undefined);
    const missingCount = required.length - lineupCards.filter((card) => isCardAvailable(card, lobby)).length;
    if (missingCount === 0 || missingCount > 2) continue;

    const matchesPrintedTribe = lineupCards.some((card) => card.tribeIds !== 'all' && card.tribeIds.some(matchesTribe));
    if (!matchesPrintedTribe && lineupCards.some((card) => card.tribeIds === 'all')) continue;

    const matches = matchesPrintedTribe || lineup.tribeIds.some(matchesTribe) ||
      lineupCards.some((card) => card.poolTribeIds?.some(matchesTribe));
    if (matches) related.push({ lineup, missingCount });
  }

  return related.sort((left, right) => left.missingCount - right.missingCount).map(({ lineup }) => lineup);
}

export type CardSort = 'frequency' | 'tier' | 'tribe';
export type LineupSort = 'id' | 'difficulty' | 'operationDifficulty' | 'strength';

export function compareLineups(left: Lineup, right: Lineup, sort: LineupSort): number {
  const byId = left.id.localeCompare(right.id);
  if (sort === 'difficulty' || sort === 'operationDifficulty') return (left[sort] ?? Infinity) - (right[sort] ?? Infinity) || byId;
  if (sort === 'strength') return (right.strength ?? -1) - (left.strength ?? -1) || byId;
  return byId;
}

export function countCards(
  dataset: Dataset, lineups: readonly Lineup[], sort: CardSort = 'frequency',
  includeSupportingCards = false, relatedLineups: readonly Lineup[] = [],
): { card: Card; count: number; total: number }[] {
  const frequencies = new Map<string, { count: number; total: number }>();
  const countedLineups = new Set<string>();

  function countLineups(entries: readonly Lineup[], recommended: boolean) {
    for (const lineup of entries) {
      if (countedLineups.has(lineup.id)) continue;
      countedLineups.add(lineup.id);
      for (const cardId of new Set(frequencyCardIds(lineup, includeSupportingCards))) {
        const frequency = frequencies.get(cardId) ?? { count: 0, total: 0 };
        if (recommended) frequency.count++;
        frequency.total++;
        frequencies.set(cardId, frequency);
      }
    }
  }

  countLineups(lineups, true);
  countLineups(relatedLineups, false);

  const entries = dataset.cards.flatMap((card) => {
    const frequency = frequencies.get(card.id);
    return frequency ? [{ card, ...frequency }] : [];
  });

  const byFrequency = (left: (typeof entries)[number], right: (typeof entries)[number]) => right.count - left.count;
  if (sort === 'frequency') return entries.sort(byFrequency);

  const byTier = (left: (typeof entries)[number], right: (typeof entries)[number]) =>
    (right.card.tier ?? 0) - (left.card.tier ?? 0) || byFrequency(left, right);
  if (sort === 'tier') return entries.sort(byTier);

  const tribeOrder = new Map(dataset.tribes.map(({ id }, index) => [id, index]));
  const lastTribe = dataset.tribes.length;
  const cardTribeRank = (card: Card) => {
    if (card.kind !== 'minion') return lastTribe + 2;
    if (card.tribeIds === 'all') return lastTribe;
    return Math.min(lastTribe + 1, ...card.tribeIds.map((id) => tribeOrder.get(id) ?? lastTribe + 1));
  };
  return entries.sort((left, right) => cardTribeRank(left.card) - cardTribeRank(right.card) || byTier(left, right));
}
