"""Source-backed 37.2 archetypes and supported substitutions.

The first list is the baseline board. A slot mapping lets the scoring script
try one published or text-verified substitution at a time.
"""

from dataclasses import dataclass, field


@dataclass(frozen=True)
class Candidate:
    id: str
    name: str
    tribes: tuple[str, ...]
    cards: tuple[str, ...]
    notes: str
    source: str
    transition: tuple[str, ...] = ()
    spells: tuple[str, ...] = ()
    timewarps: tuple[str, ...] = ()
    required_timewarps: tuple[str, ...] = ()
    substitutions: dict[str, tuple[str, ...]] = field(default_factory=dict)
    author: str = 'Battlegrounds Lab'
    modeled_timewarps: tuple[str, ...] = ()


CANDIDATES = (
    Candidate(
        '051', '亡灵 · 仪式溢出', ('undead', 'beast'),
        ('BG34_694', 'BGS_078', 'BG30_129', 'BG37_871', 'BG25_354', 'BG35_883'),
        '四本先拿萨隆邪铁巨怪，五本可用雷鸣憎恶承接溢出。用惊悚管理员把邪恶仪式多次叠给最左侧的冬拥食尸鬼。尽量填满场面，让鹦鹉触发它的亡语，把溢出转成古墓捣蛋鬼的永久加成。',
        'https://bg-lab.jp/en/decks/deck-84',
        ('BG37_039', 'BG30_124'), ('BG37_900', 'BG34_888'),
        ('BG34_HeroPowerSpell_009', 'BG37_Giant_500'),
    ),
    Candidate(
        '052', '野兽 · 戈德林召唤', ('beast',),
        ('BGS_018', 'BGS_078', 'BG35_604', 'BG25_354', 'BG26_802'),
        '没找到戈德林时，巨狼幼崽先供戈德林的祝福，猎头狮鹫补野兽。戈德林到手后把它放在其他亡语随从左侧，让鹦鹉尽早触发。老鼠头目提供多轮召唤，香蕉猛猿放大新召唤野兽的攻击。',
        'https://bg-lab.jp/en/decks/goldrinn-the-great-wolf-2',
        ('BG37_322', 'BG36_204'), ('BG37_320',),
        ('BG34_HeroPowerSpell_010', 'BG34_Giant_362'),
    ),
    Candidate(
        '053', '野猪人 · 关键词宝石', ('quilboar', 'dragon'),
        ('BG37_034', 'BG37_312', 'BG35_431', 'BG33_885', 'BG26_ICC_901', 'BG31_301'),
        '让神殿守卫给大地之歌萨满祭司补关键词，同时触发虚触大地祭司的全场宝石。进击和回合结束效果负责继续抬高宝石和盘面。',
        'https://bg-lab.jp/en/decks/deck-87',
        ('BG26_160', 'BG37_038'), ('BG28_698',),
        ('BG37_HeroPowerSpell_001', 'BG37_Giant_810', 'BG37_Giant_889'),
        substitutions={'BG31_301': ('BG31_301', 'BG37_Giant_401')},
    ),
    Candidate(
        '054', '龙 · 巨龙风暴', ('dragon',),
        ('BG37_011', 'BG32_821', 'BG37_012', 'BG26_ICC_901', 'BG31_301'),
        '鳞甲龙君到手前用混响幼龙或虚空幼龙养龙。暮光截击飞龙供给龙牌，留一个操作位轮流打龙和发动，让巨龙风暴尽早叠给准备长期保留的龙。',
        'https://bg-lab.jp/en/decks/deck-86',
        ('BG31_300', 'BG24_003'), ('BG37_311',),
        ('BG37_Giant_307', 'BG37_Giant_401'),
        substitutions={'BG31_301': ('BG31_301', 'BG37_Giant_401'),
                       'BG37_012': ('BG37_012', 'BG37_Giant_307')},
    ),
    Candidate(
        '055', '龙 · 混响战吼', ('dragon', 'murloc'),
        ('BG31_300', 'BG22_403', 'BG24_003', 'BG_LOE_077', 'BG26_ICC_901'),
        '把混响幼龙放在小瞎眼旁边，借铜须和达卡莱不断追加回响咆哮。保留身材集中的龙，并把虚空幼龙作为另一条全龙成长线。',
        'https://bg-lab.jp/en/decks/reverber-drake',
        ('BG37_012',), ('BG28_814',),
        ('BG34_Giant_041', 'BG34_Giant_318'),
        substitutions={'BG22_403': ('BG22_403', 'BG34_Giant_318')},
    ),
    Candidate(
        '056', '鱼人 · 手牌成长', ('murloc',),
        ('BG36_704', 'BG26_354', 'BG27_556', 'BG37_022', 'BG31_149'),
        '把深水族群或低费香蕉果盘指向鱼人，让萨满招潮者同时养场上和手里的鱼。早期可以用巨饿冬鳍鱼人养手牌，成型后由合唱鱼人复制身材、凶饿的觅食者在有空位时拉出手里最大的鱼。',
        'https://bg-lab.jp/en/patches/37.2/decks',
        ('BG29_300',), ('BG35_149', 'BG28_897'),
        ('BG34_Giant_321', 'BG37_Giant_231'),
        substitutions={'BG31_149': ('BG31_149', 'BGS_020')},
    ),
    Candidate(
        '057', '机械 · 圣盾法术', ('mechanical',),
        ('BG37_019', 'BGS_071', 'BG33_809', 'BG37_182', 'BG37_173'),
        '先用圣盾机械稳住，再用磁力提高硬锤英雄的加成。维修作业指向电涌圣洁庇护机可顺带施放圣洁庇护，防御机械体在战斗里补盾。',
        'https://bg-lab.jp/en/decks/deck-75',
        ('BG_BOT_911', 'BG31_177'), ('BG33_817', 'BG36_624'),
        ('BG34_HeroPowerSpell_006', 'BG37_Giant_172', 'BG37_Giant_171'),
        substitutions={'BG37_182': ('BG37_182', 'BG37_Giant_172')},
    ),
    Candidate(
        '058', '恶魔 · 自伤吞食', ('demon', 'pirate'),
        ('BG32_892', 'BG31_871', 'BG32_873', 'BG33_823', 'BG33_825'),
        '确认灰烬腐蚀者在场再大量施法。先用自伤抬高酒馆随从身材，再让狂蝠持续吞食，海盗悬赏令则负责增加施法机会。',
        'https://bg-lab.jp/en/decks/batty-terrorguard',
        ('BG26_174',), ('BG36_880',),
        ('BG37_Giant_231', 'BG34_Giant_583'),
        substitutions={'BG33_825': ('BG33_825', 'BG26_523')},
    ),
    Candidate(
        '059', '恶魔 · 提克迪奥斯自伤', ('demon',),
        ('BG26_523', 'BGS_004', 'BG26_174', 'BG26_524', 'BG26_ICC_901'),
        '编织者与舞蹈王子在回溯保护下提供受伤次数。有回溯效果在场时，拼命发掘也能用生命值买入并触发提克迪奥斯。拿到核心后优先保住回溯者和稳定的自伤来源。',
        'https://bg-lab.jp/en/decks/tichondrius',
        ('BG32_873',), ('BG28_571',),
        ('BG34_Giant_583',),
        substitutions={'BG26_174': ('BG26_174', 'BG32_873')},
    ),
    Candidate(
        '060', '畸变怪 · 软泥弃牌', ('aberration', 'beast'),
        ('BG37_514', 'BGS_078', 'BG37_052', 'BG37_512', 'BG25_354'),
        '粘稠软泥怪可以在三本通过进击提供成长软泥怪。拿到噩兆软泥怪后，让它站最左的亡语位，借鹦鹉和提图斯补牌。把软泥和需要弃掉的腐蚀铸币排在相邻手牌位置，再发动暗影魔。',
        'https://bg-lab.jp/en/decks/deck-89',
        ('BG37_521',), ('BG36_303',),
        ('BG34_HeroPowerSpell_009', 'BG37_Giant_525', 'BG37_Giant_529'),
        substitutions={'BG37_512': ('BG37_512', 'BG37_Giant_529')},
    ),
    Candidate(
        '061', '中立 · 时空氏族训练官', (),
        ('BG37_Giant_891', 'BG37_Giant_891'),
        '第 6 回合先找训练官，时空扭曲米罗克也能发现它。第 9 回合按已有牌和商店选择。点金术消耗 2 枚时光标记，单金每回合花 2 铸币发动后变为三倍。暴行祭礼消耗 1 枚时光标记，复制第二张后每回合花 4 铸币让两张各发动一次，合计变为四倍。已有两张时，点金其中一张可合计变为六倍。发动前让训练官占据最低攻击力位置，功能牌在发动完后再上场。',
        'https://bg-lab.jp/en/decks/clan-trainer',
        (), (), ('BG34_Treasure_955', 'BG37_Giant_886', 'BG37_Giant_899', 'BG34_Treasure_953'),
        modeled_timewarps=('BG37_Giant_886',),
    ),
    Candidate(
        '062', '混合 · 多面乐师', ('pirate', 'elemental', 'dragon'),
        ('BG37_318', 'BG26_ICC_901', 'BG31_301', 'BG26_817', 'BGS_126'),
        '给每种族留一个值得养的目标，乱放的茶具也能把过渡增益分给各族。后期让乐师把加成集中在劈砍、溢伤等随从上，反复触发回合结束效果。',
        'https://niumadiruan.com/zh/comps',
        ('BG31_149',), ('BG28_888',),
        ('BG34_Giant_205', 'BG37_Giant_401'),
        substitutions={'BG31_301': ('BG31_301', 'BG37_Giant_401')},
        author='战棋小酒馆',
    ),
    Candidate(
        '063', '海盗 · 低费买牌', ('pirate',),
        ('BG37_033', 'BG37_231', 'BG33_826', 'BG26_817'),
        '银行职员给酒馆降价后，再买实际费用不超过两枚铸币的牌。一费慎重投资能同时触发自由斗士和老迈的船长，并为下回合买牌留钱。财富悬赏令则在本回合回收铸币。',
        'https://bg-lab.jp/en/patches/37.2/decks',
        ('BG37_232',), ('BG28_800', 'BG33_815'),
        ('BG37_Giant_231',),
    ),
    Candidate(
        '064', '元素 · 额外关键词', ('elemental',),
        ('BG37_883', 'BG37_888', 'BG37_312', 'BG37_015', 'BG37_016'),
        '把神殿守卫的额外关键词给元素。用元素祈咒把不同关键词铺开，让观潮元素回合结束多次生效，同时触发沙漠决斗者。',
        'https://bg-lab.jp/en/patches/37.2/decks',
        ('BGS_123',), ('BG37_894',),
        ('BG37_Giant_830', 'BG37_Giant_889'),
        substitutions={'BG37_016': ('BG37_016', 'BG26_ICC_901')},
    ),
    Candidate(
        '065', '鱼人 · 低星倒转', ('murloc',),
        ('BG33_893', 'BG37_022', 'BG_LOE_077', 'BG31_149', 'BG36_704'),
        '原始鱼人画家到位后留一个周转位，优先买卖低星随从。善用塔德出售补牌和主厨甄选找鱼人。每使用三张随从牌触发园丁，再用香蕉果盘等低费指向法术触发招潮者。',
        'https://niumadiruan.com/zh/comps',
        ('BG22_202', 'BG29_300'), ('BG28_897', 'BG28_518'),
        ('BG34_Giant_072', 'BG34_Giant_321', 'BG37_Giant_231'),
        substitutions={'BG_LOE_077': ('BG_LOE_077', 'BG26_354'),
                       'BG31_149': ('BG31_149', 'BG34_Giant_072')},
        author='战棋小酒馆',
    ),
    Candidate(
        '066', '亡灵 · 五星憎恶溢出', ('undead', 'beast'),
        ('BG30_124', 'BG34_694', 'BG37_871', 'BGS_078', 'BG25_354', 'BG25_010'),
        '五本拿雷鸣憎恶就可以启动。邪恶仪式叠给左侧的冬拥食尸鬼，鹦鹉和提图斯重复触发亡语。每个正常登场的亡灵给憎恶加 +2/+2，放不下的给它加 +6/+6。成型时尽量填满盘面。',
        'https://niumadiruan.com/zh/comps/wang-ling-yi-chu',
        ('BG37_039', 'BG28_309'), ('BG37_900', 'BG28_882'),
        ('BG34_HeroPowerSpell_009', 'BG34_Giant_618'),
        author='战棋小酒馆',
    ),
    Candidate(
        '067', '亡灵 · 亡语频率叠攻', ('undead',),
        ('BG37_876', 'BG34_690', 'BG25_010', 'BG28_309', 'BG25_354', 'BG37_042'),
        '先用断手被遗忘者和复生制造死亡次数。被缚的影魔按友方亡语随从死亡次数永久加攻，疫病行尸的亡语再叠一层。地穴爬行者完成 18 个友方死亡后全体亡灵获得 10 攻。最后留频率随从继承已叠的攻击。',
        'https://bg-lab.jp/en/patches/37.2/decks',
        ('BG25_011',), ('BG28_882', 'BG34_888'),
        ('BG34_Giant_081', 'BG34_Giant_618', 'BG34_HeroPowerSpell_010'),
    ),
    Candidate(
        '068', '海盗 · 悬赏令倒转', ('pirate',),
        ('BG26_817', 'BG33_823', 'BG33_825', 'BG33_826', 'BG37_033'),
        '让刀剑收藏家站最左吃谋私悬赏令，罗杰斯和私掠者继续补钱或补随从。无情的追猎者卖掉后能找一费悬赏令。打出并卖掉补来的随从，继续买牌和刷新。老迈的船长和自由斗士把循环转成场上收益。',
        'https://niumadiruan.com/zh/comps',
        ('BG37_232',), ('BG33_815', 'BG33_814', 'BG33_813'),
        ('BG37_Giant_231',),
        author='战棋小酒馆',
    ),
    Candidate(
        '069', '龙 · 火铸双轴倒转', ('dragon', 'pirate'),
        ('BG32_822', 'BG29_813', 'BG32_822', 'BG33_823', 'BG33_825'),
        '火铸唤魔师放在执念诗心龙两侧。每回合用罗杰斯和私掠者循环施放悬赏令，抬高火铸的战斗开场加成；诗心龙让相邻的龙把战斗身材带到下一回合。',
        'https://niumadiruan.com/zh/comps/long-shou-su-huo-zhu-huan-mo-shi',
        ('BG37_232',), ('BG33_815', 'BG33_814', 'BG28_827'),
        ('BG34_Giant_314', 'BG37_Giant_231'),
        author='战棋小酒馆',
    ),
    Candidate(
        '070', '亡灵 · 施法倒转叠攻', ('undead', 'pirate'),
        ('BG34_692', 'BG33_823', 'BG33_825', 'BG25_010', 'BG25_010', 'BG28_309'),
        '保留被遗忘者纺织工和悬赏令引擎，每施放一个酒馆法术就给所有亡灵永久加攻。预留一个随从周转位，把断手被遗忘者等频率牌留到战斗，让每个召唤体继承攻击加成。',
        'https://hs.blizzard.cn/news/24316976/',
        ('BG37_232', 'BG25_011'), ('BG33_815', 'BG33_814', 'BG37_900'),
        ('BG34_Giant_618', 'BG37_Giant_822', 'BG34_PreMadeChamp_083'),
        author='酒馆战棋速查',
    ),
    Candidate(
        '071', '机械 · 废铁磁力', ('mechanical',),
        ('BG34_175', 'BG26_148', 'BG29_503', 'BG37_019', 'BGS_071'),
        '报废废铁回收机提供磁力来源，废铁残械战吼直接吸附。缺磁力牌时用快速浏览省刷新费用。靠废铁枪骑士把吸附转成全场身材，磁力也会提高硬锤英雄在友方失去圣盾时的战斗收益。',
        'https://tavern-link.pages.dev/',
        ('BG31_177', 'BG_BOT_911'), ('BG28_827',),
        ('BG37_Giant_533', 'BG37_Giant_532', 'BG37_Giant_172'),
        author='酒馆连线',
    ),
    Candidate(
        '072', '龙 · 虚空幼龙挂机', ('dragon',),
        ('BG24_003', 'BG24_003', 'BG26_ICC_901', 'BG31_301'),
        '虚空幼龙在回合结束为所有龙加身材，并逐次提高效果。优先给虚空幼龙补高效机师的额外触发，达卡莱让自然回合结束翻倍。幼龙没到齐前可用暮光截击飞龙稳定供牌。',
        'https://niumadiruan.com/zh/comps',
        ('BG37_012', 'BG31_300'), ('BG28_814',),
        ('BG37_Giant_307', 'BG37_Giant_401'),
        substitutions={'BG31_301': ('BG31_301', 'BG37_Giant_401')},
        author='战棋小酒馆',
    ),
    Candidate(
        '073', '元素 · 艾泽里特酒馆循环', ('elemental',),
        ('BG28_707', 'BG36_352', 'BG34_858', 'BG37_015', 'BG37_016'),
        '优先买意外之果等低费法术，把酒馆里的元素养大。用快速浏览找下一批元素，三张一次让无羁雷暴吸收酒馆中生命值最高的随从身材。空气亡魂和海啸冲浪者补充法术，场上留一个周转位。',
        'https://www.battlebytes.net/comps/',
        ('BGS_123', 'BG37_013'), ('BG28_966', 'BG28_827', 'BG37_894'),
        ('BG34_Giant_066', 'BG37_Giant_835'),
        author='BattleBytes',
    ),
    Candidate(
        '074', '混合 · 血鳍滑滑复制法术', ('murloc', 'dragon'),
        ('BG37_023', 'BG37_862', 'BG32_821', 'BG26_ICC_901', 'BG31_301'),
        '把艾泽里特强化留在手牌最左，每回合先用滑滑强化这张牌，再让血鳍智者复制。让达卡莱和高效机师追加回合结束次数，邪火咒龙继续积累增益型法术的身材加成。',
        'https://bg-lab.jp/en/decks/bloodfin-scholar',
        ('BG32_860',), ('BG28_169',),
        ('BG34_Giant_066', 'BG37_Giant_401'),
    ),
    Candidate(
        '075', '野猪人 · 悬赏宝石倒转', ('quilboar', 'pirate'),
        ('BG33_823', 'BG33_825', 'BG37_Giant_810', 'BG33_885', 'BG37_038'),
        '用罗杰斯和私掠者周转悬赏令。时空扭曲獠牙队长每花五枚铸币给所有野猪人用宝石。先用鲜血精研者把宝石养好，留一格打出和卖掉循环随从。',
        'https://www.bilibili.com/video/BV1pykazDEAp',
        ('BG26_160', 'BG37_232'), ('BG33_815', 'BG28_698'),
        ('BG37_HeroPowerSpell_001',),
        author='幻林',
    ),
    Candidate(
        '076', '龙 · 铜须卡雷战吼', ('dragon',),
        ('BG_LOE_077', 'BGS_041', 'BG34_633', 'BG24_003'),
        '拿到铜须和奥术守护者卡雷苟斯后，至少留一格买卖战吼牌。铜须使每个战吼触发两次，卡雷每次给场上的龙 +2/+2。龙族看护员的战吼提供多彩幼龙补后续战吼，虚空幼龙负责稳定成长。猎头招聘缺战吼牌时用，先凑双核心再继续升本。',
        'https://bg-lab.jp/en/patches/37.2/decks',
        ('BG31_300', 'BG37_012'), ('BG28_GIL_836',),
        ('BG37_Giant_307', 'BG34_HeroPowerSpell_008'),
    ),
    Candidate(
        '077', '亡灵 · 铜须战吼溢出', ('undead', 'murloc'),
        ('BG37_041', 'BG22_403', 'BG_LOE_077', 'BG30_129', 'BG25_354', 'BG35_883'),
        '二本的巡逻石像鬼先给第一张邪恶仪式。六本找到小瞎眼后让它贴着石像鬼，每回合重放战吼。铜须把每次战吼产出的仪式翻倍，巴琳达让指向石像鬼的每张仪式再施放一次。将石像鬼放在最左亡语位并尽量填满场，提图斯重复亡语后由古墓捣蛋鬼结算溢出。缺巴琳达时可用达卡莱增加小瞎眼的回合结束次数。',
        'https://bg-lab.jp/en/decks/catacomb-crasher-2',
        ('BG37_039', 'BG37_871'), ('BG37_900',),
        ('BG34_HeroPowerSpell_009', 'BG34_Giant_318'),
        substitutions={'BG35_883': ('BG35_883', 'BG26_ICC_901')},
    ),
)
