import ja from "./ja";
import type { Translation } from "./types";
import type { Language } from "./config";

export const translations: Record<Language, Translation> = {
	ja,
};

export function getTranslation(lang: Language): Translation {
	return translations[lang] || translations.ja;
}

export function formatMessage(
	template: string,
	params: Record<string, string | number>,
): string {
	return template.replace(/\{(\w+)\}/g, (match, key: string) =>
		Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : match,
	);
}

export * from "./types";
export * from "./config";
