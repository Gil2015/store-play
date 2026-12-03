export interface Tribe {
  id: string;
  name: string;
}

export interface Card {
  id: string;
  name: string;
  tier: number;
  kind: 'minion' | 'spell';
  tribeIds: string[];
  poolTribeIds?: string[];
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

export interface ImportPreview {
  mode: 'append' | 'replace';
  dataset: Dataset;
  added: Lineup[];
  updated: Lineup[];
  unchanged: number;
  removed: number;
  addedCards: number;
  updatedCards: number;
  changed: boolean;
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
    // Report the same import error for invalid URLs and unsupported protocols.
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
    const cardTribes = readReferences(card.tribeIds, `「${name}」的入池种族`, knownTribes);
    checkDistinct(cardTribes, `「${name}」的入池种族`);
    if (card.poolTribeIds === undefined) return { id, name, tier, kind, tribeIds: cardTribes };
    const poolTribeIds = readReferences(card.poolTribeIds, `「${name}」的额外入池条件`, knownTribes);
    checkDistinct(poolTribeIds, `「${name}」的额外入池条件`);
    return { id, name, tier, kind, tribeIds: cardTribes, poolTribeIds };
  });
  const cardIds = cards.map(({ id }) => id);
  checkDistinct(cardIds, '卡牌');
  const knownCards = new Set(cardIds);

  const lineups = readList(fields.lineups, '阵容', (item, index): Lineup => {
    const label = `第 ${index + 1} 套阵容`;
    const lineup = readObject(item, label);
    const id = readId(lineup.id, `${label} ID`);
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

function mergeById<T extends { id: string }>(current: readonly T[], incoming: readonly T[]) {
  const merged = new Map(current.map((item) => [item.id, item]));
  const added: T[] = [];
  const updated: T[] = [];

  for (const item of incoming) {
    const existing = merged.get(item.id);
    if (existing === undefined) {
      added.push(item);
    } else if (JSON.stringify(existing) !== JSON.stringify(item)) {
      updated.push(item);
    }
    merged.set(item.id, item);
  }

  return { items: [...merged.values()], added, updated };
}

export function previewImport(current: Dataset | null, incoming: Dataset): ImportPreview {
  if (!current || current.patch !== incoming.patch) {
    return {
      mode: 'replace',
      dataset: incoming,
      added: incoming.lineups,
      updated: [],
      unchanged: 0,
      removed: current?.lineups.length ?? 0,
      addedCards: incoming.cards.length,
      updatedCards: 0,
      changed: true,
    };
  }

  const tribes = mergeById(current.tribes, incoming.tribes);
  const cards = mergeById(current.cards, incoming.cards);
  const lineups = mergeById(current.lineups, incoming.lineups);
  return {
    mode: 'append',
    dataset: { ...current, tribes: tribes.items, cards: cards.items, lineups: lineups.items },
    added: lineups.added,
    updated: lineups.updated,
    unchanged: incoming.lineups.length - lineups.added.length - lineups.updated.length,
    removed: 0,
    addedCards: cards.added.length,
    updatedCards: cards.updated.length,
    changed: [tribes, cards, lineups].some(({ added, updated }) => added.length + updated.length > 0),
  };
}

export function filterLineups(
  dataset: Dataset,
  lobbyTribeIds: Iterable<string>,
  flowTribeIds: Iterable<string> = [],
): Lineup[] {
  const lobby = new Set(lobbyTribeIds);
  const flow = new Set(flowTribeIds);
  const cardsById = new Map(dataset.cards.map((card) => [card.id, card]));

  return dataset.lineups.filter((lineup) => {
    if (flow.size > 0 && !lineup.tribeIds.some((id) => flow.has(id))) return false;
    if (lobby.size === 0) return true;
    return lineup.cardIds.every((cardId) => {
      const card = cardsById.get(cardId);
      if (!card) return false;
      const poolTribes = card.poolTribeIds ?? card.tribeIds;
      return poolTribes.length === 0 || poolTribes.some((id) => lobby.has(id));
    });
  });
}

export function availableFlowTribes(dataset: Dataset, lobbyLineups: readonly Lineup[]): Tribe[] {
  const usedTribes = new Set(lobbyLineups.flatMap((lineup) => lineup.tribeIds));
  return dataset.tribes.filter((tribe) => usedTribes.has(tribe.id));
}

export function countCards(dataset: Dataset, lineups: readonly Lineup[]): { card: Card; count: number }[] {
  const counts = new Map<string, number>();
  for (const lineup of lineups) {
    for (const cardId of new Set(lineup.cardIds)) {
      counts.set(cardId, (counts.get(cardId) ?? 0) + 1);
    }
  }

  return dataset.cards.flatMap((card) => {
    const count = counts.get(card.id);
    return count === undefined ? [] : [{ card, count }];
  }).sort((left, right) => right.count - left.count);
}
