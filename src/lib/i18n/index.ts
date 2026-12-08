import ja from "./ja";
import type { Translation } from "./types";
import type { Language } from "./config";

export const translations: Record<Language, Translation> = {
	ja,
};

export function getTranslation(lang: Language): Translation {
	return translations[lang] || translations.ja;
}

export * from "./types";
export * from "./config";
