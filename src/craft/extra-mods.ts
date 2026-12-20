// Fork data, from the RePoE PoE2 export (version 1.0.0.5.3): modifiers the app's mod data leaves out.
// Kept here (not in mod-data.json, which upstream generates) so syncing with upstream stays clean.

/** Otherworldly modifiers: what an Altered Collarbone can add to a Rare amulet, ring or belt (revealed at the Well of Souls). */
export interface OtherworldlyMod {
  id: string;
  name: string;
  kind: "prefix" | "suffix";
  type: string;
  groups: string[];
  text: string;
  /** The one item class it rolls on. */
  cls: "amulet" | "ring" | "belt";
}

export const OTHERWORLDLY: OtherworldlyMod[] = [
  {"id": "GenesisTreeAmuletColdDamageAsPortionOfDamage", "name": "Tul's", "kind": "prefix", "type": "ColdDamageAsPortionOfDamage", "groups": ["ColdDamageAsPortionOfDamage"], "text": "Gain (10-20)% of Physical Damage as Extra Cold Damage", "cls": "amulet"},
  {"id": "GenesisTreeAmuletAnaemiaOnHit", "name": "Uul-Netol's", "kind": "prefix", "type": "AnaemiaOnHit", "groups": ["AnaemiaOnHit"], "text": "Inflict Anaemia on Hit, increasing additional Life Loss from Corrupted Blood by (2-3)%", "cls": "amulet"},
  {"id": "GenesisTreeFireSpellBaseCriticalChance", "name": "of Xoph", "kind": "suffix", "type": "FireSpellBaseCriticalChance", "groups": ["FireSpellBaseCriticalChance"], "text": "+(4-5)% to Fire Spell Critical Hit Chance", "cls": "amulet"},
  {"id": "GenesisTreeAdditionalMaximumSeals", "name": "of Esh", "kind": "suffix", "type": "AdditionalMaximumSeals", "groups": ["AdditionalMaximumSeals"], "text": "Sealed Skills have +1 to maximum Seals", "cls": "amulet"},
  {"id": "GenesisTreeBeltMinionAdditionalProjectileChance", "name": "of Scattering", "kind": "suffix", "type": "MinionAdditionalProjectileChance", "groups": ["MinionAdditionalProjectileChance"], "text": "Minions have +(50-100)% Surpassing chance to fire an additional Projectile", "cls": "belt"},
  {"id": "GenesisTreeRingMaximumElementalInfusion", "name": "of Amplification", "kind": "suffix", "type": "MaximumElementalInfusion", "groups": ["ElementalInfusion"], "text": "+1 to maximum number of Elemental Infusions", "cls": "ring"},
  {"id": "GenesisTreeBeltSealGainFrequency", "name": "of Expectation", "kind": "suffix", "type": "SealGainFrequency", "groups": ["SealGainFrequency"], "text": "Sealed Skills have (21-35)% increased Seal gain frequency", "cls": "belt"},
  {"id": "GenesisTreeRingOfferingEffect", "name": "Dedicated", "kind": "prefix", "type": "OfferingEffect", "groups": ["OfferingEffect"], "text": "Offering Skills have (23-30)% increased Buff effect", "cls": "ring"},
  {"id": "GenesisTreeRingTemporaryMinionLimit", "name": "of Multitudes", "kind": "suffix", "type": "TemporaryMinionLimit", "groups": ["TemporaryMinionLimit"], "text": "Temporary Minion Skills have +1 to Limit of Minions summoned", "cls": "ring"},
  {"id": "GenesisTreeRingMinionArmourBreak", "name": "Scratching", "kind": "prefix", "type": "MinionArmourBreak", "groups": ["MinionArmourBreak"], "text": "Minions Break Armour equal to (2-4)% of Physical damage dealt", "cls": "ring"},
  {"id": "GenesisTreeRingMinionAilmentMagnitude", "name": "Contaminating", "kind": "prefix", "type": "MinionDamagingAilments", "groups": ["MinionDamagingAilments"], "text": "Minions have (35-45)% increased Magnitude of Damaging Ailments", "cls": "ring"},
  {"id": "GenesisTreeRingCommandSkillSpeed", "name": "of Punctuality", "kind": "suffix", "type": "MinionCommandSkillSpeed", "groups": ["MinionCommandSkillSpeed"], "text": "Minions have (20-30)% increased Skill Speed with Command Skills", "cls": "ring"},
  {"id": "GenesisTreeRingMinionCooldownRecovery", "name": "of Invigoration", "kind": "suffix", "type": "MinionCooldownRecoveryRate", "groups": ["MinionCooldown"], "text": "Minions have (21-29)% increased Cooldown Recovery Rate", "cls": "ring"},
  {"id": "GenesisTreeRingMinionPuppetMaster", "name": "of the Cabal", "kind": "suffix", "type": "MinionGainPuppetMasterOnCommand", "groups": ["MinionGainPuppetMasterOnCommand"], "text": "(40-50)% Surpassing Chance to gain a Puppet Master stack whenever you use a Command Skill", "cls": "ring"},
  {"id": "GenesisTreeRingSpellDamageAsExtraLightning", "name": "Storm Chaser's", "kind": "prefix", "type": "SpellDamageGainedAsLightning", "groups": ["LightningDamage"], "text": "Gain (8-12)% of Damage as Extra Lightning Damage with Spells", "cls": "ring"},
  {"id": "GenesisTreeRingSpellDamageAsExtraFire", "name": "Fire Breather's", "kind": "prefix", "type": "SpellDamageGainedAsFire", "groups": ["FireDamage"], "text": "Gain (8-12)% of Damage as Extra Fire Damage with Spells", "cls": "ring"},
  {"id": "GenesisTreeRingSpellDamageAsExtraCold", "name": "Tempest Rider's", "kind": "prefix", "type": "SpellDamageGainedAsCold", "groups": ["ColdDamage"], "text": "Gain (8-12)% of Damage as Extra Cold Damage with Spells", "cls": "ring"},
  {"id": "GenesisTreeRingSpellDamageAsExtraChaos", "name": "Soul Stealer's", "kind": "prefix", "type": "SpellDamageGainedAsChaos", "groups": ["ChaosDamage"], "text": "Spells Gain (8-12)% of Damage as extra Chaos Damage", "cls": "ring"},
  {"id": "GenesisTreeRingDamageTakenFromManaBeforeLife", "name": "Burdensome", "kind": "prefix", "type": "DamageRemovedFromManaBeforeLife", "groups": ["DamageRemovedFromManaBeforeLife"], "text": "(8-12)% of Damage is taken from Mana before Life", "cls": "ring"},
  {"id": "GenesisTreeRingExposureEffect", "name": "of Drenching", "kind": "suffix", "type": "ElementalExposureEffect", "groups": ["ExposureEffect"], "text": "(25-35)% increased Exposure Effect", "cls": "ring"},
  {"id": "GenesisTreeRingMaximumInvocationEnergy", "name": "of Vastness", "kind": "suffix", "type": "InvocationMaximumEnergy", "groups": ["InvocationMaximumEnergy"], "text": "Invocated skills have (25-35)% increased Maximum Energy", "cls": "ring"},
  {"id": "GenesisTreeRingSpellImpaleEffect", "name": "of Lancing", "kind": "suffix", "type": "SpellImpaleEffect", "groups": ["ImpaleEffect"], "text": "(20-30)% increased Magnitude of Impales inflicted with Spells", "cls": "ring"},
  {"id": "GenesisTreeBeltFireDamageIfFireInfusionCollectedLast8Seconds", "name": "Erupting", "kind": "prefix", "type": "FireDamageIfFireInfusionCollectedLast8Seconds", "groups": ["FireDamageIfFireInfusionCollectedLast8Seconds"], "text": "(41-59)% increased Fire Damage if you've collected a Fire Infusion in the past 8 seconds", "cls": "belt"},
  {"id": "GenesisTreeBeltLightningDamageIfLightningInfusionCollectedLast8Seconds", "name": "Energising", "kind": "prefix", "type": "LightningDamageIfLightningInfusionCollectedLast8Seconds", "groups": ["LightningDamageIfLightningInfusionCollectedLast8Seconds"], "text": "(41-59)% increased Lightning Damage if you've collected a Lightning Infusion in the past 8 seconds", "cls": "belt"},
  {"id": "GenesisTreeBeltColdDamageIfColdInfusionCollectedLast8Seconds", "name": "Glacial", "kind": "prefix", "type": "ColdDamageIfColdInfusionCollectedLast8Seconds", "groups": ["ColdDamageIfColdInfusionCollectedLast8Seconds"], "text": "(41-59)% increased Cold Damage if you've collected a Cold Infusion in the past 8 seconds", "cls": "belt"},
  {"id": "GenesisTreeBeltArchonEffect", "name": "Unshackling", "kind": "prefix", "type": "ArchonEffect", "groups": ["ArchonEffect"], "text": "(20-39)% increased effect of Archon Buffs on you", "cls": "belt"},
  {"id": "GenesisTreeBeltChanceToNotConsumeInfusionIfLostArchonPast6Seconds", "name": "of Reverberation", "kind": "suffix", "type": "ChanceToNotConsumeInfusionIfLostArchonPast6Seconds", "groups": ["ChanceToNotConsumeInfusionIfLostArchonPast6Seconds"], "text": "Skills have (40-50)% chance to not remove Elemental Infusions but still count as consuming them if you've lost an Archon Buff in the past 6 seconds", "cls": "belt"},
  {"id": "GenesisTreeBeltSpellElementalAilmentMagnitude", "name": "of Imbuing", "kind": "suffix", "type": "SpellElementalAilmentMagnitude", "groups": ["SpellElementalAilmentMagnitude"], "text": "(30-40)% increased Magnitude of Elemental Ailments you inflict with Spells", "cls": "belt"},
  {"id": "GenesisTreeBeltArchonDuration", "name": "of Exertion", "kind": "suffix", "type": "ArchonDuration", "groups": ["ArchonDuration"], "text": "(40-50)% increased Archon Buff duration", "cls": "belt"},
  {"id": "GenesisTreeBeltArchonUndeathOnOfferingUse", "name": "of Unending", "kind": "suffix", "type": "ArchonUndeathOnOfferingUse", "groups": ["ArchonUndeathOnOfferingUse"], "text": "(35-50)% chance to gain Archon of Undeath when you create an Offering", "cls": "belt"},
  {"id": "GenesisTreeBeltMinionDamagePerDifferentCommandSkillUsedLast15Seconds", "name": "Instructor's", "kind": "prefix", "type": "MinionDamagePerDifferentCommandSkillUsedLast15Seconds", "groups": ["MinionDamagePerDifferentCommandSkillUsedLast15Seconds"], "text": "(7-12)% increased Minion Damage per different Command Skill used in the past 15 seconds", "cls": "belt"},
  {"id": "GenesisTreeBeltMinionsGiganticRevivedRecently", "name": "Monstrous", "kind": "prefix", "type": "MinionsGiganticRevivedRecently", "groups": ["MinionsGiganticRevivedRecently"], "text": "Your Minions are Gigantic if they have Revived Recently", "cls": "belt"},
  {"id": "GenesisTreeBeltDamageRemovedFromSpectres", "name": "Underling's", "kind": "prefix", "type": "DamageRemovedFromSpectres", "groups": ["DamageRemovedFromMinion"], "text": "5% of Damage from Hits is taken from your Spectres' Life before you", "cls": "belt"},
  {"id": "GenesisTreeBeltMinionReservationEfficiency", "name": "of Coherence", "kind": "suffix", "type": "MinionReservationEfficiency", "groups": ["MinionReservationEfficiency"], "text": "(7-10)% increased Reservation Efficiency of Minion Skills", "cls": "belt"},
  {"id": "GenesisTreeBeltMinionMeleeSplash", "name": "of Ravaging", "kind": "suffix", "type": "MinionMeleeSplash", "groups": ["MinionMeleeSplash"], "text": "Minions' Strikes have Melee Splash", "cls": "belt"},
  {"id": "GenesisTreeBeltMinionDuration", "name": "of Binding", "kind": "suffix", "type": "MinionDuration", "groups": ["MinionDuration"], "text": "(35-49)% increased Minion Duration", "cls": "belt"},
];

/** Families only essences give (not in the regular pool): their modifier name, groups and level, by type. */
export const ESSENCE_ONLY: Record<string, { name: string; groups: string[]; level: number }> = {
  LocalSocketItemsEffect: {"groups": ["SoulCore"], "name": "of the Essence", "level": 1},
  CorruptForTwoEnchantments: {"groups": ["CorruptionIntertactions"], "name": "of the Essence", "level": 1},
  LocalMaximumQuality: {"groups": ["LocalMaximumQuality"], "name": "Breachlord's", "level": 72},
  DamageasExtraPhysical: {"groups": ["MartialWeaponGainedDamage"], "name": "Essences", "level": 72},
  EssenceFireRecoupLife: {"groups": ["FireDamageTakenRecoupedAsLife"], "name": "of the Essence", "level": 72},
  EssenceColdRecoupLife: {"groups": ["ColdDamageTakenRecoupedAsLife"], "name": "of the Essence", "level": 72},
  EssenceLightningRecoupLife: {"groups": ["LightningDamageTakenRecoupedAsLife"], "name": "of the Essence", "level": 72},
  PhysicalDamageTakenAsChaos: {"groups": ["PhysicalDamageTakenAsChaos"], "name": "Essences", "level": 72},
  EssenceAttackSkillLevel: {"groups": ["IncreaseSocketedGemLevel"], "name": "of the Essence", "level": 72},
  EssenceOnslaughtonKill: {"groups": ["Onslaught"], "name": "of the Essence", "level": 72},
  ManaCostEfficiency: {"groups": ["ManaCostEfficiency"], "name": "of the Essence", "level": 72},
  EssenceReducedCriticalDamageAgainstYou: {"groups": ["ReducedCriticalStrikeDamageTaken"], "name": "of the Essence", "level": 72},
  EssenceGoldDropped: {"groups": ["EssenceGoldDropped"], "name": "of the Essence", "level": 72},
  EssenceAuraEffect: {"groups": ["AuraEffect"], "name": "of the Essence", "level": 72},
};
