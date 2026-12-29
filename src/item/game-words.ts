// The words the game writes on a copied item, in each language of its client: one entry per language,
// read by the parser and by the few rules that look at a line's own text. Everything else (names, stat
// texts) is data: see french.ts and src/data. To add a language: one entry here, one in
// scripts/build-language-data.mjs, one in i18n.ts.

import type { Element } from "./weapon";
import type { Defences } from "./parser";

export type GameLanguage = "en" | "fr" | "es" | "ru" | "ko" | "zh-Hant";

/** How a modifier's header is read when its layout varies: loosely, by its words in any order. */
export interface HeaderWords {
  prefix: RegExp;
  suffix: RegExp;
  implicit: RegExp;
  unique: RegExp;
  fractured: RegExp;
  desecrated: RegExp;
  crafted: RegExp;
  /** Added to a unique by a Vaal currency; unset where the word isn't known. */
  vaal?: RegExp;
  tier: RegExp;
}

export interface GameWords {
  itemClass: RegExp;
  rarity: RegExp;
  itemLevel: RegExp;
  quality: RegExp;
  corrupted: string[];
  sanctified: string;
  mirrored: string;
  unidentified: string;
  /** "(Tier 2)" of an unidentified item. */
  unidentifiedTier: RegExp;
  rarities: Record<string, string>;
  /** Classes of loose gems. */
  gems: Record<string, "skill" | "support">;
  /** Undefined in English, whose exact header is MOD_HEADER (parser.ts). */
  header?: HeaderWords;
  /** "Requires: Level 61, 42 Dex", its older form being a section with a line of its own. */
  requires: RegExp;
  requirements: RegExp;
  level: RegExp;
  stack: RegExp;
  sockets: RegExp;
  /** "Quality (Attack Modifiers): +20%". */
  catalyst: RegExp;
  /** Catalyst categories by their word, where it isn't the English one. */
  catalysts?: [RegExp, string][];
  /** "Grants Skill: Level 17 X": what follows the colon, then the level and the name (`levelFirst`) or the reverse. */
  skill: RegExp;
  skillLevel: RegExp;
  levelFirst: boolean;
  /** The level's number between what precedes and follows it. */
  skillNumber: RegExp;
  allocates: string;
  /** No space between that word and the name. */
  allocatesGlued?: boolean;
  hidden: RegExp;
  desecratedLine: RegExp;
  /** A hidden prefix's line, when its header doesn't say the side. */
  prefixLine: RegExp;
  /** "+1 Prefix Modifier allowed": the number, then the side; named `n` and `side` where they come in another order. */
  limit: RegExp;
  /** "Can have 1 additional Crafted Modifier": the number. */
  crafted: RegExp;
  instilled?: RegExp;
  ravenTouched?: RegExp;
  cap: { is: RegExp; more: RegExp; words: RegExp };
  resistances: Record<Element, RegExp>;
  unscalable: RegExp;
  /** A line with two values, a hit's lowest and highest ("Adds 1 to 5"). */
  adds: RegExp;
  defences: Record<keyof Defences, RegExp>;
  weapon: { physical: RegExp; elemental: RegExp; chaos: RegExp; attacksPerSecond: RegExp; elements: Record<Element, RegExp> };
  /** What a waystone shows, as [revives, item rarity, pack size, monster rarity, monster effectiveness, waystone
   *  drop chance]. The site gives these names, whole numbers included, on a listing's own properties (www, fr.,
   *  es., ru.pathofexile.com, 30 December 2026); Korean and Chinese ones come from real copies. */
  waystone: [string, string, string, string, string, string];
  /** The line put above the name of an item the character can't use. */
  cannotUse?: string;
  /** What the game adds after a line, in this language, where it isn't the English word ("(rune)"). */
  marks?: Record<string, string>;
}

export const GAME_WORDS: Record<GameLanguage, GameWords> = {
  en: {
    itemClass: /^Item Class: (.+)$/,
    rarity: /^Rarity: (.+)$/,
    itemLevel: /^Item Level: (\d+)/,
    quality: /^Quality: \+(\d+)%/,
    corrupted: ["Corrupted", "Twice Corrupted"],
    sanctified: "Sanctified",
    mirrored: "Mirrored",
    unidentified: "Unidentified",
    unidentifiedTier: /\(Tier ?:? ?(\d+)\)$/,
    rarities: {},
    gems: { "Skill Gems": "skill", "Support Gems": "support" },
    requires: /^(?:Requires|Requirements)\s*:?\s*Level\s*:?\s*(\d+)/i,
    requirements: /^Requirements/i,
    level: /^Level\s*:\s*(\d+)/i,
    stack: /^Stack Size\s*:\s*([\d\s.,\u00a0]+)\//,
    sockets: /^Sockets\s*:\s*(.*?)\s*$/,
    catalyst: /^Quality\s*\(([^)]+)\)\s*:\s*\+(\d+)%/,
    skill: /^Grants Skill\s*:\s*(.+)$/i,
    skillLevel: /^Level\s+(\d+)\s+(.+)$/i,
    levelFirst: true,
    skillNumber: /(Level\s+)\d+()/i,
    allocates: "Allocates",
    hidden: /Unrevealed|^Desecrated (?:Prefix|Suffix)$/i,
    desecratedLine: /Unrevealed|Desecrated/i,
    prefixLine: /prefix/i,
    limit: /^([+-]?\d+)(?:\([^)]*\))? (prefix|suffix) modifiers? allowed\b/i,
    // A rune a simulated step socketed starts with its target ("All Equipment: ").
    crafted: /^(?:All Equipment: )?Can have (\d+)(?:\([^)]*\))? additional Crafted Modifiers?$/i,
    instilled: /^Can have (\d+)(?:\([^)]*\))? additional Instilled Modifiers?$/,
    ravenTouched: /(?:^|: )Raven-Touched$/,
    cap: { is: /^Maximum Quality is (\d+) ?%/i, more: /^\+?(\d+)(?:\([^)]*\))? ?% to Maximum Quality/i, words: /maximum quality/i },
    resistances: { fire: /^to Fire Resistance$/i, cold: /^to Cold Resistance$/i, lightning: /^to Lightning Resistance$/i },
    unscalable: /\s*[—–-]\s*Unscalable Value$/i,
    waystone: ["Revives Available", "Item Rarity", "Pack Size", "Monster Rarity", "Monster Effectiveness", "Waystone Drop Chance"],
    adds: /\badds\b/i,
    defences: { armour: /^Armour ?: (\d+)/, evasion: /^(?:Evasion Rating|Evasion) ?: (\d+)/, energyShield: /^Energy Shield ?: (\d+)/ },
    weapon: {
      physical: /^Physical Damage ?: (.+)$/i,
      elemental: /^(?:Elemental|Fire|Cold|Lightning) Damage ?: (.+)$/i,
      chaos: /^Chaos Damage ?: (.+)$/i,
      attacksPerSecond: /^Attacks per Second ?: (\d+(?:[.,]\d+)?)/i,
      elements: { fire: /^Fire Damage ?:/i, cold: /^Cold Damage ?:/i, lightning: /^Lightning Damage ?:/i },
    },
    cannotUse: "You cannot use this item. Its stats will be ignored",
  },
  es: {
    itemClass: /^Clase de objeto: (.+)$/,
    rarity: /^Rareza: (.+)$/,
    itemLevel: /^Nivel de objeto: (\d+)/,
    quality: /^Calidad: \+(\d+)%/,
    corrupted: ["Corrupto"],
    sanctified: "Santificado",
    mirrored: "Reflejado",
    unidentified: "Sin identificar",
    unidentifiedTier: /\(Grado ?:? ?(\d+)\)$/,
    rarities: { Normal: "Normal", Mágico: "Magic", Raro: "Rare", Único: "Unique" },
    // The game files' own names of these classes, not yet seen on a real copy (French too).
    gems: { "Gemas de habilidad": "skill", "Gemas de asistencia": "support" },
    header: {
      prefix: /prefijo/i, suffix: /sufijo/i, implicit: /implícito/i, unique: /único/i,
      fractured: /fracturado/i, desecrated: /profanado/i, crafted: /fabricación/i, tier: /Grado ?: ?(\d+)/,
    },
    requires: /^Requiere\s*:?\s*Nivel\s*:?\s*(\d+)/i,
    requirements: /^(?!)/,
    level: /^Nivel\s*:\s*(\d+)/i,
    stack: /^Tamaño de la pila\s*:\s*([\d\s.,\u00a0]+)\//,
    sockets: /^Engarces\s*:\s*(.*?)\s*$/,
    catalyst: /^Calidad\s*\(([^)]+)\)\s*:\s*\+(\d+)%/,
    skill: /^Otorga la habilidad\s*:\s*(.+)$/i,
    skillLevel: /^(.+?) de nivel (\d+)(\s*\([^)]*\))?$/i,
    levelFirst: false,
    skillNumber: /(Nivel\s+)\d+()/i,
    allocates: "Asigna",
    hidden: /sin revelar/i,
    desecratedLine: /Profan|sin revelar/i,
    prefixLine: /prefijo/i,
    limit: /^([+-]?\d+)(?:\([^)]*\))? modificador(?:es)? de (prefijo|sufijo) permitidos?(?![\p{L}])/iu,
    crafted: /^Puede tener (\d+)(?:\([^)]*\))? modificador(?:es)? de fabricación adicional(?:es)?$/i,
    cap: { is: /^La calidad máxima es(?: de)? (\d+) ?%/i, more: /^\+?(\d+)(?:\([^)]*\))? ?% a la calidad máxima/i, words: /calidad máx/i },
    resistances: { fire: /^a la resistencia al fuego$/i, cold: /^a la resistencia al hielo$/i, lightning: /^a la resistencia al rayo$/i },
    // Its words aren't known: the English ones.
    unscalable: /\s*[—–-]\s*Unscalable Value$/i,
    waystone: ["Resurrecciones disponibles", "Rareza de objetos", "Tamaño de los grupos de monstruos", "Rareza de los monstruos", "Efectividad de los monstruos", "Probabilidad de que caigan piedras guía"],
    adds: /^Agrega de /i,
    defences: { armour: /^Armadura ?: (\d+)/, evasion: /^Índice de evasión ?: (\d+)/, energyShield: /^Escudo de energía ?: (\d+)/ },
    weapon: {
      physical: /^Daño físico ?: (.+)$/i,
      elemental: /^Daño (?:elemental|de fuego|de frío|de rayo) ?: (.+)$/i,
      chaos: /^Daño de caos ?: (.+)$/i,
      attacksPerSecond: /^Ataques por segundo ?: (\d+(?:[.,]\d+)?)/i,
      elements: { fire: /^Daño de fuego ?:/i, cold: /^Daño de frío ?:/i, lightning: /^Daño de rayo ?:/i },
    },
  },
  fr: {
    itemClass: /^Classe d['’]objet ?: (.+)$/,
    rarity: /^Raret[ée] ?: (.+)$/,
    itemLevel: /^Niveau de l['’]objet ?: (\d+)/,
    quality: /^Qualit[ée] ?: \+(\d+)%/,
    corrupted: ["Corrompu"],
    sanctified: "Sanctifié",
    mirrored: "Reflété",
    unidentified: "Non identifié",
    unidentifiedTier: /\((?:Palier|Rang) ?:? ?(\d+)\)$/,
    rarities: { Normal: "Normal", Magique: "Magic", Rare: "Rare", Unique: "Unique" },
    gems: { "Gemmes d'aptitude": "skill", "Gemmes de soutien": "support" },
    header: {
      prefix: /pr[ée]fixe/i, suffix: /suffixe/i, implicit: /implicite/i, unique: /unique/i,
      fractured: /fissur[ée]/i, desecrated: /profan[ée]/i, crafted: /artisanat/i, tier: /(?:Palier|Rang) ?: ?(\d+)/,
    },
    requires: /^(?:N[ée]cessite|Requiert|Pr[ée]requis)\s*:?\s*Niveau\s*:?\s*(\d+)/i,
    requirements: /^(?:Pr[ée]requis|N[ée]cessite)/i,
    level: /^Niveau\s*:\s*(\d+)/i,
    stack: /^(?:Taille de la pile|Taille de pile|Taille de l['’]ensemble)\s*:\s*([\d\s.,\u00a0]+)\//,
    sockets: /^Ch[âa]sses\s*:\s*(.*?)\s*$/,
    catalyst: /^Qualit[ée]\s*\(([^)]+)\)\s*:\s*\+(\d+)%/,
    skill: /^(?:Conf[èe]re la comp[ée]tence|Octroie l['’]Aptitude)\s*:\s*(.+)$/i,
    skillLevel: /^Niveau\s+(\d+)\s+(.+)$/i,
    levelFirst: true,
    skillNumber: /(Niveau\s+)\d+()/i,
    allocates: "Attribue",
    hidden: /non révél/i,
    desecratedLine: /Profan|non révél/i,
    prefixLine: /pr[ée]fixe?/i,
    limit: /^([+-]?\d+)(?:\([^)]*\))? modificateurs? (préfixe|suffixe) autorisés?(?![\p{L}])/iu,
    crafted: /^Peut avoir (\d+)(?:\([^)]*\))? Modificateurs? d['’]artisanat supplémentaires?$/i,
    cap: { is: /^La Qualit[ée] maximale est(?: de)? (\d+) ?%/i, more: /^\+?(\d+)(?:\([^)]*\))? ?% à la Qualit[ée] maximale/i, words: /qualit[ée] max/i },
    resistances: { fire: /^à la R[ée]sistance au feu$/i, cold: /^à la R[ée]sistance au froid$/i, lightning: /^à la R[ée]sistance à la foudre$/i },
    unscalable: /\s*[—–-]\s*Valeur non modulable$/i,
    waystone: ["Résurrections disponibles", "Rareté des objets", "Taille des Groupes", "Rareté des Monstres", "Efficacité des Monstres", "Chances de trouver des Pierres de téléportation"],
    adds: /ajoute/i,
    defences: { armour: /^Armure ?: (\d+)/, evasion: /^(?:Score d['’][ée]vasion|[ÉE]vasion) ?: (\d+)/, energyShield: /^Bouclier d['’][ée]nergie ?: (\d+)/ },
    weapon: {
      physical: /^D[ée]g[âa]ts physiques ?: (.+)$/i,
      elemental: /^D[ée]g[âa]ts (?:[ée]l[ée]mentaires|de feu|de froid|de foudre) ?: (.+)$/i,
      chaos: /^D[ée]g[âa]ts de chaos ?: (.+)$/i,
      attacksPerSecond: /^Attaques par seconde ?: (\d+(?:[.,]\d+)?)/i,
      elements: { fire: /^D[ée]g[âa]ts de feu ?:/i, cold: /^D[ée]g[âa]ts de froid ?:/i, lightning: /^D[ée]g[âa]ts de foudre ?:/i },
    },
  },
  // Labels seen on real copies of a Russian client; the others are the client's own texts, as Exiled
  // Exchange 2 extracts them (docs/russian-game-data.md says which).
  ru: {
    itemClass: /^Класс предмета: (.+)$/,
    rarity: /^Редкость: (.+)$/,
    itemLevel: /^Уровень предмета: (\d+)/,
    quality: /^Качество: \+(\d+)%/,
    corrupted: ["Осквернено", "Дважды осквернено"],
    sanctified: "Освящено",
    mirrored: "Отражено",
    unidentified: "Неопознано",
    unidentifiedTier: /\(Ранг ?:? ?(\d+)\)$/,
    rarities: { Обычный: "Normal", Волшебный: "Magic", Редкий: "Rare", Уникальный: "Unique", Камень: "Gem", Валюта: "Currency", "Гадальная карта": "Divination Card", Задание: "Quest" },
    gems: { "Камни умений": "skill", "Камни поддержки": "support" },
    header: {
      prefix: /префикс/i, suffix: /суффикс/i, implicit: /собственное свойство/i, unique: /уникальное свойство/i,
      fractured: /расколотое/i, desecrated: /очерн[её]нное/i, crafted: /ремесленное/i, vaal: /свойство ваал/i, tier: /(?:Уровень|Ранг) ?: ?(\d+)/,
    },
    requires: /^(?:Требуется|Требования)\s*:?\s*Уровень\s*:?\s*(\d+)/i,
    requirements: /^Требования/i,
    level: /^Уровень\s*:\s*(\d+)/i,
    stack: /^Размер стопки\s*:\s*([\d\s.,\u00a0]+)\//,
    sockets: /^Гн[её]зда\s*:\s*(.*?)\s*$/,
    catalyst: /^Качество\s*\(([^)]+)\)\s*:\s*\+(\d+)%/,
    // The words the game puts in its catalysts' own descriptions.
    catalysts: [
      [/здоровья/i, "life"], [/маны/i, "mana"], [/брони|уклонения|щита|защит/i, "defences"], [/физическ/i, "physical"], [/огня/i, "fire"], [/холода/i, "cold"],
      [/молнии/i, "lightning"], [/хаоса/i, "chaos"], [/атак/i, "attack"], [/чар/i, "caster"], [/скорост/i, "speed"], [/характеристик/i, "attribute"], [/приспешник/i, "minion"],
    ],
    skill: /^Дарует умение\s*:\s*(.+)$/i,
    skillLevel: /^(.+?) (\d+) уровня(\s*\([^)]*\))?$/i,
    levelFirst: false,
    skillNumber: /( )\d+( уровня)/i,
    allocates: "Активирует",
    hidden: /нераскрыт|^Очерн[её]нный (?:префикс|суффикс)$/i,
    desecratedLine: /нераскрыт|очерн[её]нн/i,
    prefixLine: /префикс/i,
    limit: /^([+-]?\d+)(?:\([^)]*\))? допустим\p{L}+ свойств\p{L}*-(префикс|суффикс)\p{L}*$/iu,
    crafted: /^Может иметь дополнительн\p{L}+ ремесленн\p{L}+ свойств\p{L}*: (\d+)(?:\([^)]*\))?$/iu,
    instilled: /^Может иметь (\d+)(?:\([^)]*\))? дополнительн\p{L}+ свойств\S* зачарования$/iu,
    ravenTouched: /(?:^|: )Касание ворона$/i,
    cap: { is: /^Максимальное качество равно (\d+) ?%/i, more: /^\+?(\d+)(?:\([^)]*\))? ?% к максимальному качеству/i, words: /максимальн\p{L}+ качеств/iu },
    resistances: { fire: /^к сопротивлению огню$/i, cold: /^к сопротивлению холоду$/i, lightning: /^к сопротивлению молнии$/i },
    unscalable: /\s*[—–-]\s*Неизменяемое значение$/i,
    waystone: ["Доступно возрождений", "Редкость предметов", "Размер групп монстров", "Редкость монстров", "Эффективность монстров", "Шанс выпадения путевого камня"],
    adds: /^Добавляет от /i,
    defences: { armour: /^Броня ?: (\d+)/, evasion: /^Уклонение ?: (\d+)/, energyShield: /^Энергетический щит ?: (\d+)/ },
    weapon: {
      physical: /^Физический урон ?: (.+)$/i,
      elemental: /^Урон от (?:стихий|огня|холода|молнии) ?: (.+)$/i,
      chaos: /^Урон (?:от хаоса|хаосом) ?: (.+)$/i,
      attacksPerSecond: /^Атак в секунду ?: (\d+(?:[.,]\d+)?)/i,
      elements: { fire: /^Урон от огня ?:/i, cold: /^Урон от холода ?:/i, lightning: /^Урон от молнии ?:/i },
    },
    cannotUse: "Вы не можете использовать этот предмет, его параметры не будут учтены",
  },
  // Labels seen on real copies of a Korean client; the others are the client's own texts, as two other tools
  // extract them (docs/korean-game-data.md says which).
  ko: {
    itemClass: /^아이템 종류: (.+)$/,
    rarity: /^아이템 희귀도: (.+)$/,
    itemLevel: /^아이템 레벨: (\d+)/,
    quality: /^퀄리티: \+(\d+)%/,
    corrupted: ["타락", "두 번 타락"],
    sanctified: "축성",
    mirrored: "복제",
    unidentified: "미확인",
    unidentifiedTier: /\(등급 ?:? ?(\d+)\)$/,
    rarities: { 일반: "Normal", 마법: "Magic", 희귀: "Rare", 고유: "Unique", 젬: "Gem", 화폐: "Currency", "점술 카드": "Divination Card", 퀘스트: "Quest" },
    gems: { "스킬 젬": "skill", "보조 젬": "support" },
    header: {
      prefix: /접두어 속성 부여/, suffix: /접미어 속성 부여/, implicit: /고정 속성 부여/, unique: /고유 속성/,
      fractured: /분열된/, desecrated: /훼손된/, crafted: /제작된/, vaal: /바알 고유 속성/, tier: /(?:등급|단계) ?: ?(\d+)/,
    },
    requires: /^요구 ?사항\s*:?\s*레벨\s*:?\s*(\d+)/,
    requirements: /^요구 ?사항/,
    level: /^레벨\s*:\s*(\d+)/,
    stack: /^중첩 개수\s*:\s*([\d\s.,\u00a0]+)\//,
    sockets: /^홈\s*:\s*(.*?)\s*$/,
    catalyst: /^퀄리티\s*\(([^)]+)\)\s*:\s*\+(\d+)%/,
    // The words the game puts in its catalysts' own descriptions.
    catalysts: [
      [/생명력/, "life"], [/마나/, "mana"], [/방어|회피|보호막/, "defences"], [/물리/, "physical"], [/화염/, "fire"], [/냉기/, "cold"],
      [/번개/, "lightning"], [/카오스/, "chaos"], [/공격/, "attack"], [/시전/, "caster"], [/속도/, "speed"], [/능력치/, "attribute"], [/소환수/, "minion"],
    ],
    skill: /^스킬 부여\s*:\s*(.+)$/,
    skillLevel: /^(\d+)\s*레벨\s+(.+)$/,
    levelFirst: true,
    skillNumber: /(: )\d+(\s*레벨)/,
    allocates: "할당",
    hidden: /^(?:훼손된|드러나지 않은) (?:접두어|접미어)$/,
    desecratedLine: /^(?:훼손된|드러나지 않은) (?:접두어|접미어)$/,
    prefixLine: /접두어/,
    limit: /^(?<side>접두어|접미어) 속성 부여의 최대 개수 (?<n>[+-]?\d+)(?:\([^)]*\))?개$/,
    crafted: /^제작 속성 부여 추가 (\d+)(?:\([^)]*\))?개 보유 가능$/,
    instilled: /^추가 속성 주입 (\d+)(?:\([^)]*\))?회 가능$/,
    ravenTouched: /(?:^|: )큰까마귀의 손길에 닿음$/,
    // The same words for both: only "+" says it is added to the maximum.
    cap: { is: /^최대 퀄리티 (\d+) ?%/, more: /^최대 퀄리티 \+(\d+)(?:\([^)]*\))? ?%/, words: /최대 퀄리티/ },
    resistances: { fire: /^화염 저항 \+?\(?\d[^%]*%$/, cold: /^냉기 저항 \+?\(?\d[^%]*%$/, lightning: /^번개 저항 \+?\(?\d[^%]*%$/ },
    unscalable: /\s*[—–-]\s*변경이 불가능한 값$/,
    waystone: ["부활 횟수", "아이템 희귀도", "무리 규모", "몬스터 희귀도", "몬스터 효율", "경로석 출현 확률"],
    adds: /~\S+ 추가(?![\p{L}])/u,
    defences: { armour: /^방어도 ?: (\d+)/, evasion: /^회피 ?: (\d+)/, energyShield: /^에너지 보호막 ?: (\d+)/ },
    weapon: {
      physical: /^물리 피해 ?: (.+)$/,
      elemental: /^(?:원소|화염|냉기|번개) 피해 ?: (.+)$/,
      chaos: /^카오스 피해 ?: (.+)$/,
      attacksPerSecond: /^초당 공격 횟수 ?: (\d+(?:[.,]\d+)?)/,
      elements: { fire: /^화염 피해 ?:/, cold: /^냉기 피해 ?:/, lightning: /^번개 피해 ?:/ },
    },
    cannotUse: "아이템 착용 불가. 아이템 효과 미적용",
    marks: { "고정 속성": "implicit", 룬: "rune", 인챈트: "enchant", "분열된": "fractured", "훼손된": "desecrated", "제작된": "crafted" },
  },
  // Labels seen on real copies of a Traditional Chinese client (src/item/fixtures/zh-Hant); the others are the
  // client's own texts, as Exiled Exchange 2 extracts them (docs/chinese-game-data.md says which).
  // Colons and brackets can be full width: "(階層：8)".
  "zh-Hant": {
    itemClass: /^物品種類[:：] ?(.+)$/,
    rarity: /^稀有度[:：] ?(.+)$/,
    itemLevel: /^物品等級[:：] ?(\d+)/,
    quality: /^品質[:：] ?\+(\d+)%/,
    corrupted: ["已汙染", "雙重 Corrupted", "雙重汙染", "雙重已汙染"],
    sanctified: "聖化的",
    mirrored: "已複製",
    unidentified: "未鑑定",
    unidentifiedTier: /[(（]階級 ?[:：]? ?(\d+)[)）]$/,
    // "中" is what the client writes for Normal.
    rarities: { 中: "Normal", 普通: "Normal", 魔法: "Magic", 稀有: "Rare", 傳奇: "Unique", 寶石: "Gem", 通貨: "Currency", 命運卡: "Divination Card", 任務: "Quest" },
    gems: { 技能寶石: "skill", 輔助寶石: "support" },
    header: {
      prefix: /前綴/, suffix: /後綴/, implicit: /固定詞綴/, unique: /傳奇詞綴|瓦爾傳奇/,
      fractured: /已破裂/, desecrated: /已褻瀆/, crafted: /已工藝/, vaal: /瓦爾傳奇/, tier: /階[層級] ?[:：] ?(\d+)/,
    },
    requires: /^需求\s*[:：]?\s*等級\s*[:：]?\s*(\d+)/,
    requirements: /^需求/,
    level: /^等級\s*[:：]\s*(\d+)/,
    stack: /^堆疊數量\s*[:：]\s*([\d\s.,\u00a0]+)\//,
    sockets: /^插槽\s*[:：]\s*(.*?)\s*$/,
    catalyst: /^品質\s*[(（]([^)）]+)[)）]\s*[:：]\s*\+(\d+)%/,
    catalysts: [
      [/生命/, "life"], [/魔力/, "mana"], [/防禦|護甲|閃避|護盾/, "defences"], [/物理/, "physical"], [/火焰/, "fire"], [/冰冷/, "cold"],
      [/閃電/, "lightning"], [/混沌/, "chaos"], [/攻擊/, "attack"], [/法術|施法/, "caster"], [/速度/, "speed"], [/能力/, "attribute"], [/召喚物/, "minion"],
    ],
    skill: /^賦予技能\s*[:：]\s*(.+)$/,
    skillLevel: /^等級\s*(\d+)\s+(.+?)(?:\s*[(（]最大等級 ?\d+[)）])?$/,
    levelFirst: true,
    skillNumber: /([:：]\s*等級\s*)\d+()/,
    // Nothing between it and the name: "配置真實打擊".
    allocates: "配置",
    allocatesGlued: true,
    hidden: /^(?:已?褻瀆|未揭露)的?(?:前綴|後綴)$/,
    desecratedLine: /^(?:已?褻瀆|未揭露)的?(?:前綴|後綴)$/,
    prefixLine: /前綴/,
    limit: /^允許(?<n>[+-]?\d+)(?:\([^)]*\))?條(?<side>前綴|後綴)$/,
    crafted: /^可以有(\d+)(?:\([^)]*\))?個額外工藝詞綴$/,
    instilled: /^可擁有額外(\d+)(?:\([^)]*\))?個滴注詞綴$/,
    ravenTouched: /(?:^|[:：] ?)渡鴉所觸$/,
    cap: { is: /^最大品質為(\d+) ?%/, more: /^\+?(\d+)(?:\([^)]*\))? ?%最大品質/, words: /最大品質/ },
    resistances: { fire: /^火焰抗性$/, cold: /^冰冷抗性$/, lightning: /^閃電抗性$/ },
    unscalable: /\s*[—–-]\s*無法變動的值$/,
    waystone: ["可用的復活數", "物品稀有度", "怪群大小", "怪物稀有度", "怪物效能", "換界石掉落機率"],
    adds: /附加\S*\d\S*至\S*\d/,
    defences: { armour: /^護甲值? ?[:：] ?(\d+)/, evasion: /^閃避值? ?[:：] ?(\d+)/, energyShield: /^能量護盾 ?[:：] ?(\d+)/ },
    weapon: {
      physical: /^物理傷害 ?[:：] ?(.+)$/,
      elemental: /^(?:元素|火焰|冰冷|閃電)傷害 ?[:：] ?(.+)$/,
      chaos: /^混沌傷害 ?[:：] ?(.+)$/,
      attacksPerSecond: /^每秒攻擊次數 ?[:：] ?(\d+(?:[.,]\d+)?)/,
      elements: { fire: /^火焰傷害 ?[:：]/, cold: /^冰冷傷害 ?[:：]/, lightning: /^閃電傷害 ?[:：]/ },
    },
    cannotUse: "你無法使用這項裝備，它的數值將被忽略",
  },
};

export const GAME_LANGUAGES = Object.keys(GAME_WORDS) as GameLanguage[];
export const ALL_WORDS = Object.values(GAME_WORDS);

/** The first match among the languages' own patterns: a line says by itself which one it is in. */
export function firstMatch(patterns: readonly RegExp[], text: string): RegExpExecArray | null {
  for (const re of patterns) {
    const m = re.exec(text);
    if (m) return m;
  }
  return null;
}
/** The trade site's filter of each thing a waystone shows, by its name in every language. "Magic Monsters" and
 *  "Rare Monsters", the names of the game's first versions, are left out: the site compares Monster Effectiveness
 *  and Monster Rarity under those ids today, and nothing says the old numbers mean the same. */
const WAYSTONE_FILTERS = ["map_revives", "map_iir", "map_packsize", "map_rare_monsters", "map_magic_monsters", "map_bonus"];
export const WAYSTONE_STATS = new Map([
  ...ALL_WORDS.flatMap((w) => w.waystone.map((name, i) => [name, WAYSTONE_FILTERS[i]!] as const)),
  // The first versions' name of the same line.
  ["Monster Pack Size", "map_packsize"] as const,
]);
/** One pattern of every language. */
export const everyWord = (pick: (words: GameWords) => RegExp | undefined): RegExp[] => ALL_WORDS.map(pick).filter((re): re is RegExp => !!re);

/** "賦予技能: 等級 16 錨落 (最大等級 18)". */
const MAX_LEVEL = /\s*[(（]最大等級 ?\d+[)）]$/;
const UNSCALABLE = everyWord((w) => w.unscalable);
/** The modifier line without the advanced copy's notes: "(...)" or "()", put after a choice drawn from a list
 *  ("Grants Lesser Molten Affinity(...)", "Passives in Radius of Emergency Aid() can be Allocated") where a
 *  number has its range, and " — Unscalable Value". */
export const withoutNotes = (line: string): string =>
  UNSCALABLE.reduce((text, re) => text.replace(re, ""), line.replace(/\s*\((?:\.\.\.|…)?\)/g, ""));
/** The line without what the game adds after it: "(implicit)", "(rune)"…, " — Unscalable Value". */
export const bareLine = (line: string): string =>
  UNSCALABLE.reduce((text, re) => text.replace(re, ""), line).replace(MAX_LEVEL, "").replace(/\s*\((?:implicit|implicite|rune|enchant|crafted|fractured|desecrated|augmented)\)$/i, "");
/** Whether a line is a prefix's, from the word the game uses for the side ("prefix", "préfixe", "префикс", "접두어", "前綴"). */
export const isPrefixWord = (word: string) => /^(?:pr|пр|접두|前)/i.test(word);
