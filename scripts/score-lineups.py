#!/usr/bin/env python3
"""Score verified 37.2 lineups under published, deterministic model assumptions."""

import argparse
import json
import re
import sys
from collections import deque
from dataclasses import dataclass, field
from pathlib import Path

sys.dont_write_bytecode = True
from lineup_candidates import CANDIDATES, SUBSTITUTION_NOTES


ROOT = Path(__file__).resolve().parents[1]
DATASET = ROOT / 'src/data/37.2.json'
SCENARIOS = ((1, 0.25), (2, 0.50), (3, 0.25))
BOARD_LIMIT = 7
TURN_GOLD = 10
HAND_LIMIT = 10
REFERENCE_HIT = 20
TIMEWARP_DIFFICULTY = {'lesser-timewarp': 1, 'greater-timewarp': 2}
PRINTED_KEYWORDS = {'圣盾', '坚韧', '风怒', '复生', '嘲讽', '磁力', '烈毒'}


@dataclass
class Minion:
    card: dict
    attack: int
    health: int
    shield: bool = False
    resilient: bool = False
    windfury: bool = False
    reborn: bool = False

    @classmethod
    def from_card(cls, card):
        keywords = set()
        for segment in re.split(r'[。\s]+', card.get('text', '').strip()):
            if segment not in PRINTED_KEYWORDS:
                break
            keywords.add(segment)
        return cls(card, card['attack'], card['health'],
                   shield='圣盾' in keywords, resilient='坚韧' in keywords,
                   windfury='风怒' in keywords, reborn='复生' in keywords)

    def has_tribe(self, tribe):
        tribes = self.card['tribeIds']
        return tribes == 'all' or tribe in tribes

    def buff(self, attack, health):
        self.attack += attack
        self.health += health

    def value(self):
        return (self.attack + self.health + REFERENCE_HIT * self.shield
                + min(self.health, REFERENCE_HIT * 2) * self.resilient
                + min(self.attack, REFERENCE_HIT * 2) * self.windfury
                + (self.attack + 1) * self.reborn)


@dataclass
class Board:
    minions: list[Minion]
    turn: int = 0
    gold: int = TURN_GOLD
    modifiers: dict = field(default_factory=dict)
    combat_bonus: int = 0
    actions: int = 0
    permanent_deity_stats: int = 0

    def slots(self):
        return BOARD_LIMIT - len(self.minions)

    def copies(self, card_id):
        return sum(minion.card['id'] == card_id for minion in self.minions)

    def tribe(self, tribe):
        return [minion for minion in self.minions if minion.has_tribe(tribe)]

    def pick(self, card_id):
        return next(minion for minion in self.minions if minion.card['id'] == card_id)

    def spend(self, count, cost):
        possible = min(count, self.gold // cost) if cost else count
        self.gold -= possible * cost
        self.actions += possible
        return possible

    def act(self, count=1):
        self.actions += count

    def grow(self, attack, health, targets=None):
        for minion in self.minions if targets is None else targets:
            minion.buff(attack, health)

    def change(self, key, amount=1):
        self.modifiers[key] = self.modifiers.get(key, 0) + amount
        return self.modifiers[key]

    def stat_sum(self):
        return sum(minion.attack + minion.health for minion in self.minions) + self.permanent_deity_stats

    def combat_value(self):
        value = sum(minion.value() for minion in self.minions) + self.combat_bonus
        # Under a reference hit, cleave has one adjacent target and an excess
        # damage attack needs to defeat its primary target before spilling.
        if self.copies('BG26_817'):
            value += self.pick('BG26_817').attack
        if self.copies('BGS_126'):
            value += max(0, self.pick('BGS_126').attack - REFERENCE_HIT)
        return value


def ritual_summons(board, attempts):
    copies = 1 + board.copies('BG35_883')
    provided = board.spend(board.copies('BG37_871'), 1)
    bought = board.spend(attempts - 1, 1)
    rituals = board.change('rituals', (provided + bought) * copies)
    # The first Rally fires while the target is still alive. Subsequent
    # deaths may have opened one more space before the next trigger.
    summons_per_wave = 2 * rituals * (1 + board.copies('BG25_354'))
    available = board.slots() + (attempts - 1)
    total_summons = (1 + attempts) * summons_per_wave
    landed = min(available, total_summons)
    return landed, total_summons - landed


def overflow_undead(board, attempts):
    landed, overflow = ritual_summons(board, attempts)
    board.grow(2 * overflow, 2 * overflow)
    board.combat_bonus += 2 * landed


def abomination_undead(board, attempts):
    landed, overflow = ritual_summons(board, attempts)
    triggered_attack_and_health = 2 * landed + 6 * overflow
    board.pick('BG30_124').buff(triggered_attack_and_health, triggered_attack_and_health)
    board.combat_bonus += landed * 2


def deathrattle_attack_undead(board, attempts):
    deathrattle_copies = 1 + board.copies('BG25_354')
    undead = board.tribe('undead')
    deaths = min(len(undead), 2 + attempts)
    hand_summons = min(board.slots() + deaths, 2 * deathrattle_copies)
    quest_before = board.modifiers.get('friendly_deaths', 0)
    quest_after = board.change('friendly_deaths', deaths + hand_summons)
    quest_attack = 10 if quest_before < 18 <= quest_after else 0
    plague_triggers = deathrattle_copies
    permanent_gain = 2 * deaths + 2 * plague_triggers + quest_attack
    aura = board.change('undead_attack', permanent_gain)
    board.grow(permanent_gain, 0, undead)
    board.combat_bonus += hand_summons * (3 + aura)


def goldrinn_beasts(board, attempts):
    deathrattles = 1 + board.copies('BG25_354')
    gain = 5 * deathrattles * (1 + attempts)
    beast_buff = board.change('beast_buff', gain)
    board.grow(gain, gain, board.tribe('beast'))
    # The rat summoner occupies one of the slots freed before this wave.
    rats = min(board.slots() + 1, 2 * deathrattles)
    turtles = min(board.slots() + 1, rats * deathrattles)
    attack_multiplier = 2 ** board.copies('BG26_802')
    board.combat_bonus += rats * ((2 + beast_buff) * attack_multiplier + 2 + beast_buff)
    board.combat_bonus += turtles * ((2 + beast_buff) * attack_multiplier + 3 + beast_buff)


def quilboar_keywords(board, attempts):
    extra_keywords = 2
    # Only a limited number of new keywords can be gained on a single target.
    bonus_keyword_gains = min(5, extra_keywords + board.spend(attempts - 1, 1))
    gem_value = 1 + board.change('gem_power', attempts)
    end_triggers = 1 + board.copies('BG26_ICC_901')
    end_triggers += board.spend(board.copies('BG31_301'), 1)
    end_triggers += board.spend(board.copies('BG37_Giant_401'), 3)
    gems = 2 * bonus_keyword_gains + (1 + extra_keywords) * end_triggers
    board.grow(gems * gem_value, gems * gem_value)


def sovereign_dragons(board, attempts):
    dragon_targets = board.tribe('dragon')
    natural_ends = 1 + board.copies('BG26_ICC_901')
    # Interleave the initial Activate with affordable Dragon plays to reset it.
    dragon_plays = min(attempts - 1, natural_ends) if board.slots() else 0
    casts = board.spend(1, 2)
    for _ in range(dragon_plays):
        if board.spend(1, 3):
            casts += board.spend(1, 2)
    previous_spell_power = board.modifiers.get('spell_power', 0)
    board.change('storm_effects', casts * (2 + previous_spell_power))
    triggers = natural_ends
    triggers += board.spend(board.copies('BG31_301'), 1)
    triggers += board.spend(board.copies('BG37_Giant_401'), 3)
    power_triggers = natural_ends + board.copies('BG37_Giant_401')
    board.change('spell_power', power_triggers + board.copies('BG37_Giant_307'))
    gain = triggers * board.modifiers.get('storm_effects', 0)
    board.grow(gain, gain, dragon_targets)


def reverber_dragons(board, attempts):
    trigger_count = 1 + board.copies('BG26_ICC_901')
    battlecry_copies = 1 + board.copies('BG_LOE_077')
    triggered_spell = trigger_count * battlecry_copies
    paid_spells = board.spend(attempts - 1, 2)
    effects = board.change('echoes', triggered_spell + paid_spells)
    target = board.pick('BG24_003')
    target.buff(3 * effects * trigger_count, 3 * effects * trigger_count)
    for _ in range(trigger_count):
        amount = 1 + board.change('nether_drake')
        board.grow(amount, amount, board.tribe('dragon'))


def hand_murlocs(board, attempts):
    spells = board.spend(attempts, 2)
    board.grow(3 * spells, 4 * spells, board.tribe('murloc'))
    # Choral Mrrrglr copies the hand at the start of combat. One hand Murloc
    # can enter combat as soon as an open slot exists.
    hand_attack = 2 + board.change('hand_attack', 3 * spells)
    hand_health = 2 + board.change('hand_health', 4 * spells)
    board.combat_bonus += (hand_attack + hand_health) * (1 + int(board.slots() > 0))


def shields_mechs(board, attempts):
    magnetic = board.spend(attempts, 3)
    attached = board.change('magnetized', magnetic)
    target = board.pick('BG37_019')
    target.buff(2 * magnetic, 4 * magnetic)
    target.shield = target.shield or magnetic > 0

    shots = board.spend(attempts, 1)
    shield_targets = [unit for unit in board.minions if unit.shield]
    board.grow(4 * shots, 0, shield_targets)
    # Shields must be present to break, including up to one replacement per
    # Defender attack or a Bubble Bot's finite start-of-combat shields.
    added = min(attempts, board.slots() + 1) * board.copies('BG37_182')
    added += 2 * board.copies('BG37_Giant_172')
    shield_losses = len(shield_targets) + added
    board.combat_bonus += 2 * len(board.minions) * shield_losses * (1 + attached)
    board.combat_bonus += REFERENCE_HIT * added


BOUNTY_EFFECTS = ('gold', 'health', 'minion', 'attack', 'leftmost')


def cycle_bounties(board, intensity, on_cast, *, on_purchase=lambda _: None, on_gain=lambda: None):
    """Spend and recover Gold while resolving current-patch Pirate Prizes."""
    limit = 8 + 6 * intensity
    copies = 1 + board.copies('BG33_825')
    progress = board.modifiers.get('rogers_gold', 0)
    reward_index = board.modifiers.get('bounty_rewards', 0)
    shop_index = (board.turn - 1) * intensity
    pending = deque()
    cheap_remaining = 0
    casts = 0

    def pay(cost):
        nonlocal progress, reward_index
        if not board.spend(1, cost):
            return False
        board.change('total_spent', cost)
        progress += cost
        while progress >= 9:
            progress -= 9
            pending.append(BOUNTY_EFFECTS[reward_index % len(BOUNTY_EFFECTS)])
            reward_index += 1
            on_gain()
        return True

    # A purchased and sold Tracker seeds two prizes at one Gold each.
    if board.slots() and pay(3):
        on_gain()
        board.act(2)
        board.gold += 1
        cheap_remaining = 2

    while board.actions < limit:
        if not pending:
            # Refresh after the two discounted offers are used.
            if cheap_remaining:
                cost = 1
            else:
                if board.gold < 3 or board.actions > limit - 3:
                    break
                pay(1)
                cost = 2
            if board.actions > limit - 2 or not pay(cost):
                break
            on_purchase(cost)
            on_gain()
            pending.appendleft(BOUNTY_EFFECTS[shop_index % len(BOUNTY_EFFECTS)])
            shop_index += 1
            cheap_remaining = max(0, cheap_remaining - 1)
        effect = pending.popleft()
        board.act()
        for _ in range(copies):
            casts += 1
            on_cast(effect)
            if effect == 'gold':
                board.gold += 2
            elif effect == 'minion':
                on_gain()
                if board.slots() and board.actions <= limit - 2:
                    board.act(2)
                    board.gold += 1
            elif effect == 'leftmost':
                board.minions[0].buff(6, 6)
            elif effect in ('health', 'attack'):
                offset = (shop_index + reward_index) % len(board.minions)
                targets = (board.minions + board.minions)[offset:offset + min(4, len(board.minions))]
                board.grow(4 * (effect == 'attack'), 4 * (effect == 'health'), targets)

    board.modifiers['rogers_gold'] = progress
    board.modifiers['bounty_rewards'] = reward_index
    return casts


def consume_demons(board, attempts):
    # Use a bounded shop sample of 4/4 minions before Ash Corruptor bonuses.
    demons = board.tribe('demon')
    other_demons = [unit for unit in demons if unit.card['id'] != 'BG31_871']
    casts = 0

    def consume(_):
        nonlocal casts
        board.grow(1, 1, demons)
        target = other_demons[casts % len(other_demons)]
        casts += 1
        target.buff(4 + casts, 4 + 2 * casts)
        if board.copies('BG26_523'):
            board.grow(1 + board.turn, 1 + board.turn, demons)

    cycle_bounties(board, attempts, consume)


def bounty_pirates(board, attempts):
    pirates = board.tribe('pirate')

    def gain(effect):
        board.grow(3, 2, pirates)

    cycle_bounties(board, attempts, gain, on_purchase=lambda _: board.grow(4, 4, pirates))


def fireforge_dragons(board, attempts):
    casts = cycle_bounties(board, attempts, lambda _: None)
    spell_scale = 2 + board.change('fireforge_casts', casts)
    # The two Fireforged dragons border Poetic Pen Pal and retain the gain.
    board.grow(2 * spell_scale, 2 * spell_scale, board.tribe('dragon'))


def weaver_undead(board, attempts):
    casts = cycle_bounties(board, attempts, lambda _: None)
    growth = 3 * casts
    bonus = board.change('undead_attack', growth)
    board.grow(growth, 0, board.tribe('undead'))
    hand_summons = min(board.slots() + attempts, 2 * board.copies('BG25_010'))
    board.combat_bonus += hand_summons * (3 + bonus)


def bounty_gems(board, attempts):
    before = board.modifiers.get('total_spent', 0)
    cycle_bounties(board, attempts, lambda _: None)
    spent = board.modifiers['total_spent']
    gems = spent // 5 - before // 5
    gem_buff = 1 + board.change('gem_buff', attempts)
    board.grow(gems * gem_buff, gems * gem_buff, board.tribe('quilboar'))


def tichondrius_demons(board, attempts):
    bought = board.spend(attempts, 3) if board.slots() else 0
    refreshes = min(attempts, 2)
    health_purchase = int(attempts > 1)
    board.act(health_purchase)
    damage_events = bought + refreshes + health_purchase
    increase = board.modifiers.get('tichondrius', 0)
    buff = (2 + increase) * damage_events
    board.change('tichondrius', 1 + board.copies('BG26_ICC_901'))
    board.grow(buff, buff, board.tribe('demon'))
    board.pick('BGS_004').buff(2 * bought, 2 * bought)
    if board.copies('BG26_174'):
        board.pick('BG26_174').buff(0, 2 * damage_events)


def discard_oozes(board, discarded):
    for _ in range(discarded):
        previous = board.modifiers.get('discarded', 0)
        board.grow(2 + previous, 1 + previous)
        board.change('discarded')


def ooze_aberrations(board, attempts):
    discard_capacity = 3 + board.copies('BG37_512')
    copies = 1 + board.copies('BG25_354')
    hand = min(HAND_LIMIT, board.modifiers.get('oozes', 1))
    discarded = min(hand, discard_capacity, 1 + attempts)
    board.act(int(discarded > 0) + int(discarded > 3))
    discard_oozes(board, discarded)
    extra = min(3, discarded) * board.copies('BG37_Giant_529')
    deaths = 1 + int(board.copies('BG37_512') > 0)
    board.modifiers['oozes'] = hand - discarded + extra + (attempts + deaths) * copies
    board.combat_bonus += int(deaths > 1) * (board.pick('BG37_514').attack + 1)


def ooze_warden_aberrations(board, attempts):
    # Only the high-supply scenario finds and cycles a spare Ominous Ooze.
    cycle = board.spend(int(attempts == 3), 3) if board.slots() else 0
    board.act(2 * cycle)  # Play and sell the spare after the Battlecry.
    hand = min(HAND_LIMIT, board.modifiers.get('oozes', 1) + cycle)
    reborn = int(hand > 0)
    discarded = min(hand, reborn + 3, 1 + attempts)
    board.act(reborn + int(discarded > reborn))
    discard_oozes(board, discarded)

    deathrattles = 1 + board.copies('BG25_354')
    ooze_deaths = 1 + reborn
    board.modifiers['oozes'] = hand - discarded + ooze_deaths * deathrattles
    board.combat_bonus += reborn * (board.pick('BG37_514').attack + 1)

    # Model the reborn Ooze dying again, then the spender/Infestor frontline
    # falling before Warden. Limit the Infestor's wave to the freed spaces.
    frontline_deaths = ooze_deaths + attempts
    spores = min(board.slots() + frontline_deaths - reborn, 2 * deathrattles)
    board.combat_bonus += spores * (2 + board.pick('BG37_051').attack)
    deaths = frontline_deaths + min(spores, attempts)
    board.combat_bonus += (deaths // 4) * board.pick('BG37_510').attack


def timewarped_kthir_aberrations(board, attempts):
    # Representative non-Ooze cards cost two gold. On the seven-slot
    # recorded board, the optional Willbreaker can add another source.
    oozes = min(HAND_LIMIT, board.modifiers.get('oozes', 1))
    fodder = board.spend(min(attempts, HAND_LIMIT - oozes), 2)
    reborn = int(oozes + fodder > 0)
    kthir_discards = oozes + fodder - reborn
    board.act(reborn + int(kthir_discards > 0))

    board.grow(5 * kthir_discards, 5 * kthir_discards)
    ghursha = board.pick('BG36_097')
    discarded = reborn + kthir_discards
    board.grow(4 * discarded, 4 * discarded, [unit for unit in board.minions if unit is not ghursha])
    discard_oozes(board, oozes)

    ooze_deaths = 1 + reborn
    board.modifiers['oozes'] = ooze_deaths * (1 + board.copies('BG25_354'))
    board.combat_bonus += reborn * (board.pick('BG37_514').attack + 1)
    # Necromancer's printed Reborn is already part of its normal combat value.
    deaths = ooze_deaths + attempts
    board.combat_bonus += (deaths // 4) * board.pick('BG37_510').attack


def clan_trainer(board, attempts, *, golden=False):
    if golden and board.turn == 1:
        trainer = board.pick('BG37_Giant_891')
        trainer.buff(trainer.card['attack'], trainer.card['health'])
    activations = board.spend(min(attempts, board.copies('BG37_Giant_891')), 2)
    for index in range(activations):
        added_copies = 2 if golden and index == 0 else 1
        for unit in sorted(board.minions, key=lambda minion: minion.attack)[:2]:
            unit.buff(unit.attack * added_copies, unit.health * added_copies)


def golden_clan_trainer(board, attempts):
    clan_trainer(board, attempts, golden=True)


def eclectic_musician(board, attempts):
    triggers = 1 + board.copies('BG26_ICC_901')
    triggers += board.spend(board.copies('BG31_301'), 1)
    triggers += board.spend(board.copies('BG37_Giant_401'), 3)
    chosen = {}
    for minion in board.minions:
        tribes = minion.card['tribeIds']
        for tribe in () if tribes == 'all' else tribes:
            chosen.setdefault(tribe, minion)
    for _ in range(triggers):
        buff = 2 + board.change('music_buff')
        board.grow(buff, buff, chosen.values())


def discount_pirates(board, attempts):
    board.spend(board.copies('BG37_231'), 1)
    buys = board.spend(attempts + 1, 2)
    spell_buys = min(buys, attempts)
    pirates = board.tribe('pirate')
    board.grow(4 * buys + 3 * spell_buys, 4 * buys + 2 * spell_buys, pirates)


def bonus_elementals(board, attempts):
    # Temple Keeper supplies two keywords. Extra casts represent the distinct
    # keyword-granting Invocations produced by Surfer or played with Coins.
    new_keywords = 2 + board.spend(min(3, attempts), 2)
    board.grow(6 * new_keywords, 6 * new_keywords)
    triggers = 1 + board.copies('BG26_ICC_901')
    gain = 3 * (1 + new_keywords) * triggers
    board.grow(gain, gain, board.tribe('elemental'))


def low_tier_murlocs(board, attempts):
    limit = 8 + 6 * attempts
    minion_count = 0
    casts = 0
    low_tier_plays = 0
    free_minions = deque()
    hand_spells = 0
    progress = board.modifiers.get('played', 0)

    while board.actions <= limit - 3 and board.slots():
        if hand_spells:
            hand_spells -= 1
            board.act()
            casts += 1
            low_tier_plays += 1
            continue
        if free_minions:
            tier = free_minions.popleft()
        elif board.spend(1, 3):
            # A representative sequence of low-tier fish: Tad, then other
            # Tier 2 and Tier 3 fish as the Tavern is refreshed.
            tier = 2 if minion_count % 3 < 2 else 3
            if minion_count % 3 == 0:
                free_minions.append(3)  # selling Tad gives a random Murloc
        else:
            break
        minion_count += 1
        board.act(2)  # play and sell into the open cycling slot
        board.gold += 1
        low_tier_plays += int(tier <= 3)
        if tier == 2 and board.copies('BG34_Giant_072'):
            free_minions.append(1)
        progress += 1
        if progress == 3:
            progress = 0
            hand_spells += 1
    board.modifiers['played'] = progress
    targets = board.tribe('murloc')
    board.grow(4 * low_tier_plays + 3 * casts, 4 * low_tier_plays + 4 * casts, targets)
    if board.copies('BG26_354'):
        hand_attack = board.change('hand_attack', 3 * casts)
        hand_health = board.change('hand_health', 4 * casts)
        board.combat_bonus += hand_attack + hand_health


def magnetic_mechs(board, attempts):
    # Scrap Scraper contributes the first Magnetic piece through Deathrattle.
    bought = board.spend(max(0, attempts - 1), 3)
    pieces = 1 + bought + int(board.turn == 1)
    board.act(pieces)
    board.grow(5 * pieces, 5 * pieces)
    board.pick('BG37_019').buff(2 * pieces, 4 * pieces)
    attachments = board.change('magnetics', pieces)
    shield_losses = min(len(board.minions), 1 + attempts)
    board.combat_bonus += 2 * len(board.minions) * shield_losses * (1 + attachments)


def nether_drakes(board, attempts):
    natural_ends = 1 + board.copies('BG26_ICC_901')
    extra = board.spend(board.copies('BG31_301'), 1)
    simultaneous = natural_ends + board.spend(board.copies('BG37_Giant_401'), 3)
    dragons = board.tribe('dragon')
    for index in range(board.copies('BG24_003')):
        triggers = simultaneous + (extra if index == 0 else 0)
        gained = sum(1 + board.change(f'nether_{index}') for _ in range(triggers))
        board.grow(gained, gained, dragons)


def azerite_elementals(board, attempts):
    bought_spells = board.spend(attempts, 1)
    minions = board.spend(attempts, 3) if board.slots() else 0
    board.act(minions * 2)
    board.act(1)  # cast the Invocation given by Surfer
    cycle = board.modifiers.get('elements', 0) + minions
    board.modifiers['elements'] = cycle % 3
    spells = bought_spells + 1 + int(bought_spells + minions * 3 >= 7)
    tavern_bonus = board.change('tavern_elementals', 3 * spells)
    board.pick('BG36_352').buff(cycle // 3 * (4 + tavern_bonus), cycle // 3 * (4 + tavern_bonus))


def bloodfin_spells(board, attempts):
    board.act()  # Lurker's Activate costs zero, but still needs a target.
    splices = board.change('stored_spell_bonus', 3)
    spell_bonus = board.modifiers.get('global_spell_bonus', 0)
    ends = 1 + board.copies('BG26_ICC_901')
    casts = ends + board.spend(board.copies('BG31_301'), 1)
    amount = casts * (2 * (2 + splices + spell_bonus))
    board.grow(amount, amount)
    board.change('global_spell_bonus', ends)


def kalecgos_dragons(board, attempts):
    battlecry_multiplier = 1 + board.copies('BG_LOE_077')
    dragons = board.tribe('dragon')
    # Caretaker provides Chroma Drakes before the first modeled turn.
    supplied_drakes = battlecry_multiplier if board.turn == 1 else 0
    total_battlecries = 0
    while board.slots() and total_battlecries < (attempts + 1) * battlecry_multiplier:
        if supplied_drakes:
            supplied_drakes -= 1
        elif not board.spend(1, 3):
            break
        board.act(2)  # Play a Battlecry minion and sell it to reopen the slot.
        board.gold += 1
        total_battlecries += battlecry_multiplier
    drake_gain = 1 + board.change('kalecgos_nether_drake')
    gain = 2 * total_battlecries + drake_gain
    board.grow(gain, gain, dragons)


def battlecry_overflow_undead(board, attempts):
    battlecry_yield = 1 + board.copies('BG_LOE_077')
    supply = board.modifiers.get('held_rituals', battlecry_yield)
    casts = board.spend(min(supply, 2 * attempts), 1)
    spells_per_cast = 1 + board.copies('BG35_883')
    rituals_applied = board.change('applied_rituals', casts * spells_per_cast)
    end_triggers = 1 + board.copies('BG26_ICC_901')
    board.modifiers['held_rituals'] = min(HAND_LIMIT, supply - casts + battlecry_yield * end_triggers)

    deathrattle_triggers = 1 + board.copies('BG25_354')
    summon_attempts = 2 * rituals_applied * deathrattle_triggers
    # Gargoyle's natural death opens one slot and triggers all its Rituals.
    landed = min(board.slots() + 1, summon_attempts)
    board.grow(2 * (summon_attempts - landed), 2 * (summon_attempts - landed))
    board.combat_bonus += 2 * landed


def automaton_mechs(board, attempts):
    # One Prototype summon and repeated Accord-o-Scrap Deathrattles, limited
    # by the spaces released during combat.
    deathrattles = 1 + board.copies('BG25_354')
    summons = min(board.slots() + attempts, 1 + deathrattles)
    board.grow(3 * summons, 2 * summons, [
        unit for unit in board.minions if unit.card['id'] == 'BG_TTN_401'
    ])
    store_total = board.change('automatons', summons)
    board.combat_bonus += summons * (6 + 5 * max(0, store_total - 1))


def tarecgosa_dragons(board, attempts):
    # Runic Arcanist casts the Ring twice at start of combat.
    spell_bonus = board.change('ring_spell_bonus')
    combat_gain = 2 * (1 + spell_bonus)
    poet_slot = next(
        index for index, unit in enumerate(board.minions) if unit.card['id'] == 'BG29_813'
    )
    for index, unit in enumerate(board.minions):
        if unit.card['id'] == 'BG21_015' or (unit.has_tribe('dragon') and abs(index - poet_slot) == 1):
            unit.buff(combat_gain, combat_gain)
        else:
            board.combat_bonus += 2 * combat_gain


def owlbeast_spells(board, attempts):
    # Deathrattles supply two Bananas each, and one Gold caps spell spend.
    bananas = 2 * (1 + board.copies('BG25_354'))
    spells = board.spend(min(bananas, attempts + 1), 1)
    copies = 1 + board.copies('BG35_883')
    casts = spells * copies
    board.grow(2 * casts, 2 * casts, board.tribe('beast'))
    board.pick('BG37_328').buff(2 * casts, 2 * casts)
    ape_stats = 2 + board.change('owlbeast_spells', casts)
    monkeys = min(board.slots() + 1, 1 + board.copies('BG25_354'))
    board.combat_bonus += monkeys * ape_stats * 3


def deathrattle_gems(board, attempts):
    gem_value = 1 + board.change('piper_gems', attempts)
    # The core gem placements happen in combat and are temporary.
    casts = 1 + attempts
    copies = 1 + board.copies('BG25_354')
    warband = board.tribe('quilboar')
    three_pigs_gems = 3 * casts * copies
    board.combat_bonus += 2 * gem_value * three_pigs_gems * (len(warband) + 1)
    if board.spend(1, 1):
        board.pick('BG28_583').buff(gem_value, gem_value)


def fissuring_elementals(board, attempts):
    elemental_plays = min(attempts, 2 + board.spend(1, 3)) if board.slots() else 0
    board.act(2 * elemental_plays)
    turn_total = board.change('elementals_played', elemental_plays)
    casts = (1 + attempts) * (1 + board.copies('BG25_354'))
    # Temporary combat gains from Fissuring Elemental and one shop-phase Invocation.
    board.combat_bonus += 2 * casts * (2 + turn_total) * len(board.tribe('elemental'))
    if board.spend(1, 1):
        board.pick('BG37_014').buff(4, 4)


def sash_murlocs(board, attempts):
    battlecry_multiplier = 1 + board.copies('BG_LOE_077')
    finds = battlecry_multiplier
    buys = board.spend(attempts, 3) if board.slots() else 0
    used = finds + buys
    board.act(2 * used)
    hand_attack = board.change('sash_attack', 6 * used)
    hand_health = board.change('sash_health', 6 * used)
    spells = board.spend(1, 2)
    recruit_gain = (6 + spells) * battlecry_multiplier
    hand_attack = board.change('sash_attack', recruit_gain)
    hand_health = board.change('sash_health', recruit_gain)
    board.combat_bonus += (hand_attack + hand_health) * (1 + int(board.slots() > 0))


def spore_deities(board, attempts):
    deaths = 3 + attempts
    spores = min(board.slots() + deaths, 2 * (1 + board.copies('BG25_354')))
    sermons = deaths // 3
    # C'Thun or another awakened Deity turns persistent Deity development into
    # combat value. Its body is counted only after the four-death scenario.
    attack = board.change('deity_attack', 2 * spores + 7 * sermons + 4)
    health = board.change('deity_health', spores + 7 * sermons + 2)
    board.combat_bonus += spores * (1 + board.pick('BG37_051').attack + 1)
    if deaths >= 4:
        board.combat_bonus += attack + health


def nzoth_warden_aberrations(board, attempts):
    # Seed a few Shadowfiend discards from the transition. The retained
    # Necromancer supplies one discard per modeled recruit phase.
    if board.turn == 1:
        board.change('aberration_discards', 2 * attempts)
    new_discards = board.spend(1, 1)
    board.act(new_discards)
    discards = board.change('aberration_discards', new_discards)
    summoned_attack = 3 + discards

    deathrattles = 1 + board.copies('BG25_354')
    # Sacrifice dies twice. In longer combat, Necromancer can also die before
    # Infestor. Reserve the first Deity slot and resolve Infestor's Deathrattle
    # before its temporary Reborn, which can be crowded out.
    openings = board.slots() + 2 + int(attempts == 3)
    spores = min(openings - 1, 2 * deathrattles)
    frontline_deaths = 3 + (attempts - 1)
    non_deity_deaths = frontline_deaths + min(spores, attempts)
    awakenings = min(2, non_deity_deaths // 3)
    sacrificial_rattles = 2 * deathrattles
    deity_attack = 1 + board.change('nzoth_attack', 2 * sacrificial_rattles)
    deity_health = 1 + board.change('nzoth_health', sacrificial_rattles)

    board.combat_bonus += spores * (2 + board.pick('BG37_051').attack + summoned_attack)
    board.combat_bonus += awakenings * (deity_attack + deity_health + summoned_attack)
    board.combat_bonus += summoned_attack * (1 + int(attempts > 1))  # Printed Reborn summons.
    deaths = non_deity_deaths + int(awakenings > 1)
    board.combat_bonus += (deaths // 4) * board.pick('BG37_510').attack


def beatboxer_magnetics(board, attempts):
    ongoing_income = board.modifiers.get('accordion_income', 0)
    board.gold += 1 + ongoing_income
    bought = board.spend(attempts, 3)
    pieces = 1 + bought  # Scrap Scraper's Deathrattle supplies one piece.
    board.act(pieces)
    beatboxer = board.pick('BG26_149')
    duplicate_target = board.pick('BG29_503')
    # One Annoy-o-Module provides 2/4; other representative pieces are a
    # Humming Bot and Accordion Robot, whose income/health effects persist.
    health_stacks = board.change('humming_attachments', pieces // 2)
    if pieces >= 2:
        board.change('accordion_income')
    end_copies = 1 + board.copies('BG26_ICC_901')
    for unit in (beatboxer, duplicate_target):
        unit.buff(2 * pieces, 3 * pieces + health_stacks * end_copies)
        unit.shield = unit.shield or pieces >= 3


def devils_distraction(board, attempts):
    # Stat spells cast onto Distractor grow the Tavern before the Batty
    # Terrrorguard feeds a different Demon.
    copies = 1 + board.copies('BG35_883')
    spells = board.spend(attempts, 1) * copies
    distr = board.pick('BG36_762')
    for _ in range(spells):
        tavern_bonus = board.change('distractor_tavern')
        distr.buff(2, 2)
        distr.buff(4 + tavern_bonus, 4 + tavern_bonus)


def hooktusk_discoveries(board, attempts):
    delivery = board.spend(1, 2)
    extra = board.spend(attempts - 1, 2)
    goldens = board.modifiers.get('hooktusk_goldens', 0)
    current_buff = 2 + goldens
    board.act(delivery * 2)  # Resolve Discover and cycle the offered golden.
    board.change('hooktusk_goldens', delivery)
    pirates = [unit for unit in board.tribe('pirate') if unit.card['id'] != 'BG36_344']
    buff = delivery * current_buff + extra * (current_buff + delivery)
    board.grow(buff, buff, pirates)


def gem_smuggler(board, attempts):
    gem_value = 1 + board.change('smuggler_power', attempts)
    battlecry_copies = 1 + board.copies('BG_LOE_077')
    activations = board.spend(1, 0)   # Activate may be used once.
    casts = battlecry_copies + activations
    receivers = [unit for unit in board.minions if unit.card['id'] != 'BG37_Giant_812']
    board.grow(2 * casts * gem_value, 2 * casts * gem_value, receivers)
    # Roogug passes the received Gems to one other friend apiece.
    board.pick('BG22_403').buff(2 * casts * gem_value, 2 * casts * gem_value)


def hacker_keywords(board, attempts):
    keywords = min(5, 2 + attempts)
    board.spend(1, 0)  # Temple Keeper supplies two temporary keywords.
    repeats = 1 + keywords
    copies = (1 + board.copies('BG_LOE_077')) * (1 + board.copies('BG26_ICC_901'))
    board.grow(3 * repeats * copies, 2 * repeats * copies, [
        unit for unit in board.minions if unit.card['id'] != 'BG31_148'
    ])


def shadow_deity_combat(board, attempts):
    # The Sacrifice dies twice and the Infestor can spawn two Tentacles.
    # Low-frequency combat only has three deaths before the backline falls.
    deaths = 2 + attempts
    tentacles = min(2, board.slots() + 1)
    board.combat_bonus += tentacles * (2 + board.pick('BG37_051').attack)
    if deaths >= 4:
        board.combat_bonus += board.permanent_deity_stats + board.pick('BG37_510').attack


def pirate_shadow_deity(board, attempts):
    def card_entered_hand():
        board.permanent_deity_stats += 9

    # Casting the same Bounty twice does not itself put two cards into hand.
    # A Friendly Bounty, however, gets a new minion on each resolution.
    cycle_bounties(board, attempts, lambda _: None, on_gain=card_entered_hand)
    shadow_deity_combat(board, attempts)


def murloc_shadow_deity(board, attempts):
    played = 0
    for purchase in range(1 + attempts):
        if not board.slots() or not board.spend(1, 3):
            break
        # One Tad cycle is available per sample turn. The high-supply
        # scenario also finds a Scout after the first two purchases.
        gained = 2 if purchase == 0 or (attempts == 3 and purchase == 2) else 1
        played += gained
        board.act(2 * gained)
        board.gold += gained

    harvests, remainder = divmod(board.modifiers.get('gardener_plays', 0) + played, 3)
    board.modifiers['gardener_plays'] = remainder
    spells = harvests * board.copies('BG37_022')
    board.act(spells)  # Clear the spells while cycling through the hand.
    board.permanent_deity_stats += 9 * (played + spells)
    shadow_deity_combat(board, attempts)


MODELS = {
    '051': (overflow_undead, '邪恶仪式叠加、溢出召唤与永久全场增益'),
    '052': (goldrinn_beasts, '戈德林永久光环、召唤空位与香蕉猛猿'),
    '053': (quilboar_keywords, '新关键词触发的宝石与回合结束重复'),
    '054': (sovereign_dragons, '龙牌重置、巨龙风暴叠加和回合结束触发'),
    '055': (reverber_dragons, '战吼倍增、回响咆哮和虚空幼龙'),
    '056': (hand_murlocs, '鱼人法术成长、合唱鱼人复制与手牌召唤'),
    '057': (shields_mechs, '磁力成长、圣洁庇护和有限次数的补盾'),
    '058': (consume_demons, '自伤提高酒馆身材、施法触发吞食'),
    '059': (tichondrius_demons, '受伤次数、回溯和提克迪奥斯成长'),
    '060': (ooze_aberrations, '软泥来源、每回合弃牌上限和递增身材'),
    '061': (clan_trainer, '双普通训练官按每回合最多两次发动'),
    '062': (eclectic_musician, '每种族一个目标和回合结束反复触发'),
    '063': (discount_pirates, '购买低费牌、回合铸币上限与法术额外触发'),
    '064': (bonus_elementals, '额外关键词、群体增益与元素回合结束效果'),
    '065': (low_tier_murlocs, '低星随从买卖、补牌、园丁产出与画家收益'),
    '066': (abomination_undead, '憎恶的正常召唤和满场溢出分别结算'),
    '067': (deathrattle_attack_undead, '真实死亡、亡语与使命分别贡献永久攻击'),
    '068': (bounty_pirates, '买入悬赏令、回收铸币和回收随从后继续循环'),
    '069': (fireforge_dragons, '悬赏令倒转、火铸开场和诗心龙保留'),
    '070': (weaver_undead, '悬赏令倒转、纺织工永久加攻和召唤继承'),
    '071': (magnetic_mechs, '磁力获得、废铁枪骑士和失去圣盾的增益'),
    '072': (nether_drakes, '回合结束翻倍、额外发动和两只幼龙各自提升'),
    '073': (azerite_elementals, '法术养酒馆、元素买卖与无羁雷暴吸收'),
    '074': (bloodfin_spells, '滑滑逐次叠法术、血鳍智者重复复制'),
    '075': (bounty_gems, '悬赏令补钱和每花五枚铸币结算一次宝石'),
    '076': (kalecgos_dragons, '铜须使战吼触发两次，每次触发都使卡雷养龙'),
    '077': (battlecry_overflow_undead, '铜须双战吼、小瞎眼补仪式、法术或回合结束翻倍及召唤溢出'),
    '078': (automaton_mechs, '亡语补星元自动机、召唤空位和永久召唤次数'),
    '079': (tarecgosa_dragons, '奥术师开场法术、邪火法强和可保留属性的具体站位'),
    '080': (owlbeast_spells, '飞猴的法术供应、双倍结算和野兽永久增益'),
    '081': (deathrattle_gems, '战斗中可触发的亡语、宝石培养和鲁古格额外传递'),
    '082': (fissuring_elementals, '成功轮换的元素数量、裂地亡语和提图斯复制'),
    '083': (sash_murlocs, '鱼人周转、手牌永久养成及两种手牌兑现方式'),
    '084': (spore_deities, '召唤空位、实际死亡和神明在代表性战斗的属性'),
    '085': (beatboxer_magnetics, '每回合可买磁力、拳手复制和重复的结束回合收益'),
    '086': (devils_distraction, '每次定向施法的永久酒馆成长和狂蝠吞食'),
    '087': (hooktusk_discoveries, '发现费用、金色随从出牌和钩牙增益'),
    '088': (gem_smuggler, '走私商零费发动与回合结束战吼及鲁古格结算'),
    '089': (hacker_keywords, '可见关键词、铜须与达卡莱触发和非黑客受益对象'),
    '090': (ooze_warden_aberrations, '噩兆与复生补软泥、暗影魔弃牌、感染者召唤空位及看守复仇'),
    '091': (nzoth_warden_aberrations, '已有少量弃牌时的召唤攻击、恩佐斯反复唤醒与看守复仇'),
    '092': (pirate_shadow_deity, '悬赏令入手和获取随从提供的神明永久身材、代表性唤醒次数'),
    '093': (murloc_shadow_deity, '鱼人买卖、双园丁产出的神明永久身材、代表性唤醒次数'),
    '094': (timewarped_kthir_aberrations, '克熙尔弃置整手、古厄夏额外增益、软泥成长与看守复仇'),
}

POSITIONING_LOAD = {
    '051': 3, '052': 2, '053': 2, '054': 2, '055': 2,
    '056': 2, '057': 2, '058': 2, '059': 1, '060': 3,
    '062': 1, '063': 1, '064': 2, '065': 2, '066': 3,
    '067': 2, '068': 2, '069': 3, '070': 2, '071': 2,
    '072': 1, '073': 2, '074': 2, '075': 2,
    '076': 2, '077': 3, '078': 2, '079': 3, '080': 2, '081': 2,
    '082': 2, '083': 2, '084': 2, '085': 2, '086': 2, '087': 2,
    '088': 2, '089': 2, '090': 3, '091': 3, '092': 2, '093': 2, '094': 3,
}


def measure(model, cards):
    expected_growth = 0
    expected_combat = 0
    expected_actions = 0
    for frequency, weight in SCENARIOS:
        board = Board([Minion.from_card(card) for card in cards])
        starting_stats = board.stat_sum()
        for turn in range(1, 4):
            board.turn = turn
            board.gold = TURN_GOLD
            board.combat_bonus = 0
            board.actions = 0
            model(board, frequency)
            expected_actions += weight * board.actions / 3
        expected_growth += weight * (board.stat_sum() - starting_stats)
        expected_combat += weight * board.combat_value()
    return expected_growth, expected_combat, expected_actions


def difficulty(core, required):
    ordinary = [card['tier'] for card in core if card.get('pool', 'tavern') == 'tavern']
    high_tier = sum(tier >= 5 for tier in ordinary)
    stages = {card.get('pool') for card in (*core, *required)}
    base = max(ordinary, default=3)
    required_shops = sum(TIMEWARP_DIFFICULTY.get(stage, 0) for stage in stages)
    return min(10, base + max(0, high_tier - 1) + required_shops)


def operation_difficulty(candidate_id, expected_actions):
    positioning = POSITIONING_LOAD.get(candidate_id, 0)
    return min(10, round(1 + positioning + 0.35 * expected_actions))


def variants(candidate, card_catalog):
    yield candidate.cards
    for previous, compatible in candidate.substitutions.items():
        index = candidate.cards.index(previous)
        for card in validated_cards(candidate, card_catalog, compatible, kind='minion'):
            card_id = card['id']
            if card['id'] != previous and card.get('pool', 'tavern') != 'special':
                yield (*candidate.cards[:index], card_id, *candidate.cards[index + 1:])


def percentile(value, population):
    if len(population) < 2:
        return 100
    lower = sum(sample < value for sample in population)
    tied = sum(sample == value for sample in population)
    return 100 * (lower + (tied - 1) / 2) / (len(population) - 1)


def validated_cards(candidate, catalogue, ids, *, kind=None, timewarp=False):
    result = []
    for card_id in ids:
        card = catalogue.get(card_id)
        if card is None:
            raise ValueError(f'#{candidate.id} 引用了当前卡池中没有的牌 {card_id}')
        if kind and card['kind'] != kind:
            raise ValueError(f'#{candidate.id} 的 {card_id} 应为 {kind}')
        if timewarp and card.get('pool') not in TIMEWARP_DIFFICULTY:
            raise ValueError(f'#{candidate.id} 的 {card_id} 不属于时空扭曲酒馆')
        result.append(card)
    return result


def published_substitutions(candidate, catalogue, core_ids):
    groups = {}
    for (card_id, option_id), notes in SUBSTITUTION_NOTES.get(candidate.id, {}).items():
        cards = validated_cards(candidate, catalogue, (card_id, option_id), kind='minion')
        if card_id == option_id or any(card.get('pool') == 'special' for card in cards) or not notes.strip():
            raise ValueError(f'#{candidate.id} 的 {card_id} → {option_id} 不是有效替换建议')
        if card_id in core_ids and option_id not in core_ids:
            groups.setdefault(card_id, []).append({'cardId': option_id, 'notes': notes})
    return [{'cardId': card_id, 'options': options} for card_id, options in groups.items()]


def calculate(dataset):
    catalogue = {card['id']: card for card in dataset['cards']}
    evaluations = []
    for candidate in CANDIDATES:
        model, _ = MODELS[candidate.id]
        validated_cards(candidate, catalogue, candidate.transition, kind='minion')
        validated_cards(candidate, catalogue, candidate.spells, kind='spell')
        validated_cards(candidate, catalogue, candidate.timewarps, timewarp=True)
        required = validated_cards(candidate, catalogue, candidate.required_timewarps, timewarp=True)
        modeled = validated_cards(candidate, catalogue, candidate.modeled_timewarps, timewarp=True)
        for ids in variants(candidate, catalogue):
            core = validated_cards(candidate, catalogue, ids, kind='minion')
            required_minions = [card for card in required if card['kind'] == 'minion' and card['id'] not in ids]
            board = core + required_minions
            if not 1 <= len(board) <= BOARD_LIMIT:
                raise ValueError(f'#{candidate.id} 核心随从数量超出游戏限制')
            growth, combat, actions = measure(model, board)
            evaluations.append((candidate, ids, difficulty(core, required + modeled), growth, combat, actions))

    growths = [entry[3] for entry in evaluations]
    combats = [entry[4] for entry in evaluations]
    by_family = {}
    for candidate, ids, level, growth, combat, actions in evaluations:
        combined = 0.6 * percentile(growth, growths) + 0.4 * percentile(combat, combats)
        strength = round(1 + combined * 0.09, 1)
        operation = operation_difficulty(candidate.id, actions)
        rank = (-strength, level, ids)
        if candidate.id in by_family and by_family[candidate.id][0] <= rank:
            continue
        explanation = MODELS[candidate.id][1]
        lineup = {
            'id': candidate.id, 'name': candidate.name, 'tribeIds': candidate.tribes,
            'cardIds': ids, 'notes': candidate.notes, 'author': candidate.author,
            'sourceUrl': candidate.source, 'difficulty': level, 'strength': strength,
            'operationDifficulty': operation,
            'scoreExplanation': (f'三回合平均身材增量 {growth:,.0f}，期末战斗价值 {combat:,.0f}，'
                                 f'每回合约 {actions:.0f} 次关键操作。主要计入{explanation}。'),
        }
        if candidate.id == '061':
            _, golden_combat, _ = measure(golden_clan_trainer, [catalogue[ids[0]]])
            lineup['scoreExplanation'] += (
                f'单金路线另外估算，按牌面 8/8 起算，三回合合计身材 {golden_combat:,.0f}。'
                '已经有两张再点金时，每回合付 4 铸币可让目标合计变为 6 倍。'
            )
        substitutions = published_substitutions(candidate, catalogue, ids)
        if substitutions:
            lineup['substitutions'] = substitutions
        for key, values in (
            ('transitionCardIds', candidate.transition), ('spellIds', candidate.spells),
            ('timewarpIds', candidate.timewarps), ('requiredTimewarpIds', candidate.required_timewarps),
        ):
            suggestions = tuple(card_id for card_id in values if card_id not in ids)
            if suggestions:
                lineup[key] = suggestions
        by_family[candidate.id] = rank, lineup
    return sorted((lineup for _, lineup in by_family.values()), key=lambda lineup: lineup['id'])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dataset', type=Path, default=DATASET)
    output = parser.add_mutually_exclusive_group()
    output.add_argument('--write', action='store_true', help='replace the lineups in the dataset')
    output.add_argument('--check', action='store_true', help='verify that the saved lineups match')
    args = parser.parse_args()
    dataset = json.loads(args.dataset.read_text(encoding='utf-8'))
    if dataset.get('patch') != '37.2':
        parser.error('score models and card data must both use patch 37.2')
    lineups = json.loads(json.dumps(calculate(dataset), ensure_ascii=False))
    if args.check:
        if lineups != dataset['lineups']:
            parser.exit(1, '已保存的推荐和 37.2 评分结果不同。\n')
    elif args.write:
        dataset['lineups'] = lineups
        args.dataset.write_text(json.dumps(dataset, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    else:
        print(json.dumps(lineups, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
