"""Refresh the app's Chinese 37.2 Solo card catalog from the pinned card dump."""

import argparse
import html
import json
import re
from pathlib import Path
from urllib.request import urlopen


CATALOG_PATH = Path(__file__).resolve().parents[1] / "src" / "data" / "37.2.json"
CARD_DATA_URL = "https://api.hearthstonejson.com/v1/258741/zhCN/cards.json"

# The prerelease notes list new and returning Timewarp offers in six sections.
# https://hs.blizzard.cn/news/24316976/
# The live snapshot also records Timewarped Murcules (BG34_Giant_207) returning.
# https://hsbg.cards/card/timewarped-murcules
TIMEWARP_IDS = {
    "lesser-timewarp": """
        BG37_HeroPowerSpell_003 BG37_HeroPowerSpell_001 BG37_HeroPowerSpell_004 BG37_HeroPowerSpell_000
        BG37_HeroPowerSpell_005 BG37_Giant_911 BG37_Giant_304 BG37_Giant_836 BG37_Giant_230 BG37_Giant_891
        BG37_Giant_806 BG37_Giant_302 BG37_516 BG37_Giant_523 BG37_Giant_301 BG37_Giant_825 BG37_Giant_910
        BG37_Giant_899 BG37_170 BG37_Giant_805 BG37_Giant_520 BG37_Giant_835 BG37_Giant_305 BG37_Giant_880
        BG37_Giant_815 BG37_Giant_170 BG37_Giant_896 BG37_Giant_306 BG37_Giant_524 BG37_Giant_300
        BG37_Giant_816 BG37_Giant_521 BG37_Giant_895 BG37_Giant_882 BG37_Giant_307 BG37_Giant_525
        BG37_Giant_522 BG34_HeroPowerSpell_003 BG34_HeroPowerSpell_005 BG34_HeroPowerSpell_008
        BG34_HeroPowerSpell_017 BG34_HeroPowerSpell_009 BG34_HeroPowerSpell_012 BG34_HeroPowerSpell_010
        BG34_Giant_591 BG34_Giant_009 BG34_Giant_007 BG34_Giant_071 BG34_Treasure_301 BG34_Treasure_606
        BG34_Giant_201 BG34_Giant_594 BG34_Giant_679 BG34_Giant_302 BG34_Giant_081 BG34_Giant_038
        BG34_Treasure_900 BG34_Giant_590 BG34_Giant_041 BG34_Giant_593 BG34_Treasure_300 BG34_Giant_306
        BG34_Giant_584 BG34_Treasure_609 BG34_Giant_602 BG34_Giant_598 BG34_Giant_074t BG34_Treasure_917
        BG34_Giant_207 BG34_Giant_208 BG34_Giant_204 BG34_Giant_069 BG34_Giant_580 BG34_Giant_082 BG34_Giant_589
        BG34_Giant_017
        BG34_Treasure_610 BG34_Giant_067 BG34_Giant_360 BG34_Giant_072 BG34_Giant_586 BG34_Treasure_607
        BG34_Giant_605 BG34_Giant_585 BG34_Giant_039 BG34_Giant_671 BG34_HeroPowerSpell_006
        BG34_HeroPowerSpell_015 BG34_Giant_001 BG34_Giant_583 BG34_Giant_305 BG34_Giant_581 BG34_Giant_066
        BG34_Giant_300 BG34_Giant_202 BG34_Giant_209 BG34_Giant_604 BG34_Giant_064
    """,
    "greater-timewarp": """
        BG37_Giant_900 BG37_Giant_901 BG37_Giant_532 BG37_Giant_172 BG37_Giant_303 BG37_Giant_533 BG37_Giant_231
        BG37_Giant_528 BG37_Giant_232 BG37_Giant_811 BG37_Giant_401 BG37_Giant_534 BG37_Giant_810 BG37_Giant_885
        BG37_Giant_402 BG37_Giant_812 BG37_176 BG37_Giant_500 BG37_Giant_526 BG37_Giant_233 BG37_181
        BG37_Giant_826 BG37_Giant_502 BG37_Giant_400 BG37_Giant_893 BG37_Giant_831 BG37_Giant_822 BG37_Giant_894
        BG37_515 BG37_Giant_886 BG37_Giant_823 BG37_Giant_171 BG37_Giant_820 BG37_Giant_801 BG37_Giant_531
        BG37_Giant_889 BG37_Giant_535 BG37_Giant_503 BG37_Giant_830 BG37_Giant_897 BG37_Giant_902 BG37_Giant_529
        BG37_Giant_892 BG37_Giant_887 BG34_PreMadeChamp_083 BG34_Giant_596 BG34_Treasure_934 BG34_Giant_801
        BG34_Treasure_912 BG34_Giant_777 BG34_Giant_102 BG34_PreMadeChamp_200 BG34_Giant_042 BG34_Treasure_940
        BG34_Treasure_937 BG34_Treasure_933 BG34_Giant_644 BG34_Giant_609 BG34_Giant_035 BG34_Treasure_955
        BG34_Giant_342 BG34_Giant_370 BG34_Giant_597 BG34_Giant_120 BG34_PreMadeChamp_004 BG34_Giant_313
        BG34_Treasure_902 BG34_Giant_006 BG34_Giant_321 BG34_Giant_318 BG34_Giant_206 BG34_Giant_320 BG34_Giant_684
        BG34_Treasure_903 BG34_PreMadeChamp_011 BG34_Giant_327 BG34_PreMadeChamp_067 BG34_Giant_314
        BG34_PreMadeChamp_065 BG34_Treasure_905 BG34_Treasure_953 BG34_Treasure_919 BG34_Giant_333
        BG34_Giant_110 BG34_Treasure_625 BG34_Giant_311 BG34_PreMadeChamp_049 BG34_PreMadeChamp_031
        BG34_Treasure_932 BG34_PreMadeChamp_032 BG34_Giant_324 BG34_Giant_595 BG34_Treasure_966 BG34_Giant_328
        BG34_Giant_676 BG34_Giant_677 BG34_Giant_331 BG34_PreMadeChamp_078 BG34_PreMadeChamp_076 BG34_Giant_618
        BG34_Giant_680 BG34_Giant_362 BG34_PreMadeChamp_013 BG34_Giant_608 BG34_Giant_205 BG34_Giant_032
        BG34_Giant_319 BG34_PreMadeChamp_022
    """,
}

# The live ban list names Power of Sylvanas and Timewarped Looter.
# https://us.forums.blizzard.com/en/hearthstone/t/372-highlights-known-issues/153567
TEMPORARILY_BANNED = {"BG34_HeroPowerSpell_017", "BG37_Giant_233"}

# Spells restricted to the rotated Naga tribe still have the Tavern pool flag.
# https://battlebytes.net/spells/
ROTATED_LOBBY_TRIBES = {"NAGA"}

# Generated cards referenced by supported strategies.
SPECIAL_IDS = {"BG36_305"}  # 成长软泥怪


def clean_card_text(text):
    plain = html.unescape(re.sub(r"<[^>]+>", "", text))
    # A numeric marker after punctuation starts an alternate live-state description.
    primary = re.split(r"(?<=[。！）])\d+(?=[\u3400-\u9fff])", plain, maxsplit=1)[0]
    return primary.strip()


def normalize_card(card, pool, cards_by_dbf):
    if card["type"] == "MINION":
        kind = "minion"
    elif cards_by_dbf.get(card.get("battlegroundsRelatedCard"), {}).get("type") == "HERO_POWER":
        kind = "skill"
    elif card["type"] == "BATTLEGROUND_SPELL":
        kind = "spell"
    else:
        raise ValueError(f"Unsupported card type {card['type']} for {card['id']}")

    tribes = [race.lower() for race in card.get("races", [])]
    result = {
        "id": card["id"],
        "name": card["name"],
        "kind": kind,
        "tribeIds": "all" if "all" in tribes else tribes,
    }
    if pool != "tavern":
        result["pool"] = pool
    if pool == "tavern":
        result["tier"] = card["techLevel"]
    if card.get("battlegroundsAssociatedRaces"):
        result["poolTribeIds"] = [race.lower() for race in card["battlegroundsAssociatedRaces"]]
    text = clean_card_text(card.get("text", ""))
    if text:
        result["text"] = text
    if kind == "minion":
        for stat in ("attack", "health"):
            if stat in card:
                result[stat] = card[stat]
    if (kind != "minion" or pool.endswith("-timewarp")) and "cost" in card:
        result["cost"] = card["cost"]
    return result


def import_catalog(raw_cards):
    by_id = {card["id"]: card for card in raw_cards}
    by_dbf = {card["dbfId"]: card for card in raw_cards if "dbfId" in card}
    membership = {
        card["id"]: "tavern"
        for card in raw_cards
        if (card.get("isBattlegroundsPoolMinion") or card.get("isBattlegroundsPoolSpell"))
        and not card.get("isBattlegroundsDuosExclusive")
        and not (card.get("battlegroundsAssociatedRaces") and
                 ROTATED_LOBBY_TRIBES.issuperset(card["battlegroundsAssociatedRaces"]))
    }
    for pool, ids in TIMEWARP_IDS.items():
        membership.update((card_id, pool) for card_id in ids.split())
    membership.update((card_id, "special") for card_id in SPECIAL_IDS)
    return [
        normalize_card(by_id[card_id], pool, by_dbf)
        for card_id, pool in sorted(membership.items())
        if card_id not in TEMPORARILY_BANNED
    ]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, help="Local zhCN cards.json for build 258741")
    args = parser.parse_args()

    if args.source:
        raw_cards = json.loads(args.source.read_bytes())
    else:
        with urlopen(CARD_DATA_URL, timeout=60) as response:
            raw_cards = json.load(response)

    cards = import_catalog(raw_cards)
    text = CATALOG_PATH.read_text(encoding="utf-8")
    data = json.loads(text)
    tribes = [tribe for tribe in data["tribes"] if tribe["id"] != "naga"]
    tribes.append({"id": "naga", "name": "纳迦", "active": False})

    for section, items in (("tribes", tribes), ("cards", cards)):
        rows = ",\n".join(f"    {json.dumps(item, ensure_ascii=False)}" for item in items)
        start = text.index(f'  "{section}": [\n')
        end = text.index("\n  ],", start)
        text = text[:start] + f'  "{section}": [\n{rows}' + text[end:]
    CATALOG_PATH.write_text(text, encoding="utf-8")
    print(f"Imported {len(cards)} cards into {CATALOG_PATH}")


if __name__ == "__main__":
    main()
