# Limites consolidées crafting — 20 décembre 2026

Remplace les listes intermédiaires. Matrice exhaustive pour les 684 entrées des 15 catalogues conservés : Assets crafting-coverage.md/.json, générés par scripts/crafting-coverage.mjs. Présence catalogue, disponibilité en drop, prix et simulation restent distincts.

Résolus depuis les anciens rapports : parseur gemmes et sockets, 26 catalyseurs, 318 définitions augments, Jewellers/Prism/Infusers, 760 recettes dont 284 uniques et quatre minerais, Thaumaturgic Flux 5–20 sur 22 compétences Kalguuran. Les anciens 404 Thaumaturgic et blocages d'extraction des recettes ne sont plus des blocages actuels.

| Mécanisme encore partiel | Limite et comportement |
|---|---|
| Divine Orb et modificateur Fractured | Non établi : le texte du Divine Orb dit « Randomises the numeric values of modifiers on an item », celui du Fracturing Orb « locking it in place ». L'app relance aussi les valeurs du modificateur fracturé (comportement laissé tel quel le 22 décembre 2026, aucune source ne tranche). |
| Necromancy (Sinistral/Dextral), côté demandé plein et l'autre libre | Non établi ; l'app refuse. Texte officiel : « your next Desecration attempt will add only prefix/suffix modifiers », rien sur un côté plein. |
| Putrefaction | Révélation possible sur l'objet corrompu, un modificateur caché après l'autre. Nombre de modificateurs cachés laissés (« up to 6 ») inconnu : l'usage du présage lui-même reste non simulé. |
| Limites « +1 Prefix/Suffix Modifier allowed » | Comptées par côté sur un objet rare. Effet sur un objet magique inconnu (1/1 gardé). Modificateur retiré alors que son côté dépasse la limite : suite arrêtée. Chances du Chaos Orb non affichées si ce modificateur peut partir. |
| Essences parfaites/corrompues, os avec Necromancy sur objet plein | Aucune chance affichée dès qu'un retrait ne laisse pas de place au nouveau modificateur : on ne sait pas si le jeu écarte ces retraits ou refuse. |
| Alliages/émotions Crafted existant | Remplacement non établi ; arrêt explicite. Diamond/Time-Lost Diamond sans résultats importés, aucune assimilation aux autres joyaux. |
| Qualité ordinaire/catalyseurs | Cibles/type/plafond, sans gain numérique par usage ni recalcul de stats ; Prism +5 plafonné20 est simulé. Maximum traduit inconnu reste conditionnel. |
| Copies française et espagnole | Qualité maximale, taille de pile et compétences accordées lues d'après les textes officiels (site de trade et données du dépôt). Libellés des types de catalyseur (« Modificadores de vida »…) sans source : type dit inconnu, résultat saisi par l'utilisateur. Gemmes : seules les copies anglaises sont reconnues comme gemmes. |
| Sockets/augments | Plafond, sockets libres et limites personnage explicitement supposés puis réinitialisés au nouvel objet. Plafond par classe d'objet : aucune source dans les données du dépôt, champ laissé vide. Remplacement d'un augment installé possible (22 décembre 2026) : le texte officiel de 130 augments dit « cannot be retrieved but can be replaced by other Augment items », celui de 89 autres « cannot be retrieved or replaced » (refusés) ; l'utilisateur dit lequel part, par son effet. Non établi : remplacement d'un augment Socket-Bound, identité des augments copiés, valeur restante d'un effet additionné. Pas de recalcul final. |
| Vaal Orb sur équipement | Seuls les enchantements de corruption sont dans les données. Châsse ajoutée et modificateurs remplacés : saisis par l'utilisateur, étiquetés comme tels, sans chance ; liste dite incomplète. « Sans changement » retiré si un Soul Core d'Atziri dit « Corrupting will always result in change ». |
| Extraction | Destruction indiquée, identités/Socket-Bound installés inconnus ; aucun retour/prix de récupération inventé. |
| Infusers/corruption | Seuils, plage conservatrice, cibles/risques ; pas de poids ni résultat RNG exact. |
| Sacrifice/enchantement | Cibles/retrait/effet décrits ; identité, plafond et éligibilité complète de l'enchantement inconnus. |
| Cultivation/Siphoner | Identité Vaal Unique/progression kills inconnues ; branches/étape différée seulement. |
| Résistance Flux | Branches simples reconnues ; équivalence numérique/groupes/poids non établis, surtout Chaos. |
| Runeforging | Recettes/matériaux/quantités vérifiés, bench supposé ; projection de base, pas de stats/variants uniques finaux. |
| Perfect/Thaumaturgic Flux | Niveaux projetés ; niveaux augmentés/ambigus limités et origine contrôlée ; pas de stats de compétence recalculées. |
| Lock/Mirror | Copie Mirrored représentée, original inchangé ; contenu Socket-Bound et futur RNG de Lock inconnus. |
| Chance et omens Chance/Ancients | Pool actuel d'uniques et poids non établis, sélecteur désactivé. |
| Instilling amulette/Raven-Touched | Modélisé dans Advanced Crafting : 960 passifs, trois émotions **ordonnées** (`scripts/build-instilling.mjs` : export GGG `poe2-skilltree-export` 73854d1d, 1.0.0, 2026-12-11 ; mêmes 960 identifiants et noms que les enchantements « Allocates » du site de trade ; 959/959 recettes de poe2db identiques). Un seul passif par objet, sauf « Can have N additional Instilled Modifiers » : déduit de ce modificateur. Non établis : sort du passif déjà présent (remplacement déduit, dit dans la vue), objets corrompus/dupliqués/sanctifiés/non identifiés (« ? »). Raven-Touched reconnu en anglais seulement. |
| Progression Uncut/Lineage gems, fragments, accès, identification | Hors workflow affixes ; prix/échange ne signifient pas simulation de progression/assemblage. |
| Omens hors équipement | Rencontre/marchand/récupération/Waystones hors modèle ; Recombination retirée GGG0.5. Chaotic Waystone/Vision Runes signalés retirés en miroir communautaire1.0, corps officiel1.0 non lisible, pas de confirmation officielle directe revendiquée. |
| OCR Skill/Support rewards | Pas de cote spécifique ni niveaux/tiers/qualité de chaque ligne ; statut sans cote, jamais zéro. Tooltip séparé non transféré aux lignes. Trade d'une gemme copiée corrigé. |

Données RePoE1.0.0.5.3 et descriptions publiques, sources détaillées dans les rapports de lots et bilan final. Pas de poids inventés ni action jeu réelle.
