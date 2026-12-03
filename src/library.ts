export interface Tribe {
  id: string;
  name: string;
}

export interface Card {
  id: string;
  name: string;
  tier: number;
  kind: 'minion' | 'spell';
  tribeIds: string[] | 'all';
  poolTribeIds?: string[];
  text?: string;
  attack?: number;
  health?: number;
  cost?: number;
}

export interface Lineup {
  id: string;
  name: string;
  tribeIds: string[];
  cardIds: string[];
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
    return { id: readId(tribe.id, `${label} ID`), name: readText(tribe.name, `${label}名称`) };
  });
  const tribeIds = tribes.map(({ id }) => id);
  checkDistinct(tribeIds, '种族');
  const knownTribes = new Set(tribeIds);

  const cards = readList(fields.cards, '卡牌', (item, index): Card => {
    const label = `第 ${index + 1} 张卡牌`;
    const card = readObject(item, label);
    const id = readId(card.id, `${label} ID`);
    const name = readText(card.name, `${label}名称`);
    const { kind, tier } = card;
    if (kind !== 'minion' && kind !== 'spell') {
      throw new Error(`「${name}」的类型需要是 minion 或 spell。`);
    }
    if (typeof tier !== 'number' || !Number.isInteger(tier) || tier < 1 || tier > 7) {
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
    return {
      id,
      name,
      tribeIds: lineupTribes,
      cardIds: lineupCards,
      notes: readOptionalText(lineup.notes, `「${name}」的打法`),
      author: readOptionalText(lineup.author, `「${name}」的作者`),
      sourceUrl: readSourceUrl(lineup.sourceUrl, `「${name}」的来源链接`),
    };
  });
  checkDistinct(lineups.map(({ id }) => id), '阵容');

  return { schemaVersion: 1, patch, tribes, cards, lineups };
}

export function isCardAvailable(card: Card, lobby: ReadonlySet<string>): boolean {
  const poolTribes = card.poolTribeIds ?? card.tribeIds;
  return lobby.size === 0 || poolTribes === 'all' || poolTribes.length === 0 || poolTribes.some((id) => lobby.has(id));
}

export function filterLineups(dataset: Dataset, lobbyTribeIds: Iterable<string>): Lineup[] {
  const lobby = new Set(lobbyTribeIds);
  if (lobby.size === 0) return [...dataset.lineups];
  const cardsById = new Map(dataset.cards.map((card) => [card.id, card]));

  return dataset.lineups.filter((lineup) => lineup.cardIds.every((cardId) => {
    const card = cardsById.get(cardId);
    return card !== undefined && isCardAvailable(card, lobby);
  }));
}

export function findRelatedLineups(dataset: Dataset, lobby: ReadonlySet<string>): Lineup[] {
  if (lobby.size === 0) return [];

  const cardsById = new Map(dataset.cards.map((card) => [card.id, card]));
  const matchesTribe = (id: string) => lobby.has(id);
  const related: { lineup: Lineup; missingCount: number }[] = [];

  for (const lineup of dataset.lineups) {
    const lineupCards = lineup.cardIds.map((id) => cardsById.get(id)!);
    const missingCount = lineupCards.filter((card) => !isCardAvailable(card, lobby)).length;
    if (missingCount === 0 || missingCount > 3) continue;

    const matchesPrintedTribe = lineupCards.some((card) => card.tribeIds !== 'all' && card.tribeIds.some(matchesTribe));
    if (!matchesPrintedTribe && lineupCards.some((card) => card.tribeIds === 'all')) continue;

    const matches = matchesPrintedTribe || lineup.tribeIds.some(matchesTribe) ||
      lineupCards.some((card) => card.poolTribeIds?.some(matchesTribe));
    if (matches) related.push({ lineup, missingCount });
  }

  return related.sort((left, right) => left.missingCount - right.missingCount).map(({ lineup }) => lineup);
}

export type CardSort = 'frequency' | 'tier' | 'tribe';

export function countCards(dataset: Dataset, lineups: readonly Lineup[], sort: CardSort = 'frequency'): { card: Card; count: number }[] {
  const counts = new Map<string, number>();
  for (const lineup of lineups) {
    for (const cardId of new Set(lineup.cardIds)) {
      counts.set(cardId, (counts.get(cardId) ?? 0) + 1);
    }
  }

  const entries = dataset.cards.flatMap((card) => {
    const count = counts.get(card.id);
    return count === undefined ? [] : [{ card, count }];
  });

  const byFrequency = (left: (typeof entries)[number], right: (typeof entries)[number]) => right.count - left.count;
  if (sort === 'frequency') return entries.sort(byFrequency);

  const byTier = (left: (typeof entries)[number], right: (typeof entries)[number]) =>
    right.card.tier - left.card.tier || byFrequency(left, right);
  if (sort === 'tier') return entries.sort(byTier);

  const tribeOrder = new Map(dataset.tribes.map(({ id }, index) => [id, index]));
  const lastTribe = dataset.tribes.length;
  const cardTribeRank = (card: Card) => {
    if (card.kind === 'spell') return lastTribe + 2;
    if (card.tribeIds === 'all') return lastTribe;
    return Math.min(lastTribe + 1, ...card.tribeIds.map((id) => tribeOrder.get(id) ?? lastTribe + 1));
  };
  return entries.sort((left, right) => cardTribeRank(left.card) - cardTribeRank(right.card) || byTier(left, right));
}
