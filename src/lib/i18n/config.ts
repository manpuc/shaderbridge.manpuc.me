export const SUPPORTED_LANGUAGES = ["ja"] as const;
export type Language = (typeof SUPPORTED_LANGUAGES)[number];

export const LANG_NAMES: Record<Language, string> = {
	ja: "日本語",
};

export const DEFAULT_LANGUAGE: Language = "ja";
