// The game's own words of the languages kept in a file of their own (scripts/build-language-data.mjs).
// French and Spanish are part of mod-data.json, which installed apps download: see mod-data.ts.

import ko from "../data/local/ko.json";
import zhHant from "../data/local/zh-Hant.json";
import ru from "../data/local/ru.json";
import type { LocalData } from "./french";
import type { GameLanguage } from "./game-words";

export const LOCAL_FILES: Partial<Record<GameLanguage, LocalData>> = { ru: ru as unknown as LocalData, ko: ko as unknown as LocalData, "zh-Hant": zhHant as unknown as LocalData };
