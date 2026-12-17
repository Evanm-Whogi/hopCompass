// Escapes LIKE wildcards so user text matches literally, as a substring.
export const likePattern = (text: string) => `%${text.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_")}%`;
