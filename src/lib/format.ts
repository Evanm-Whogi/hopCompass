// Formatters shared by server and client components. Fixed locale and time zone, so server and browser render the same text.

export const formatNumber = (value: number) => value.toLocaleString("en-US");
export const formatDate = (date: Date) => date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
export const formatTime = (date: Date) => date.toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";
export const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
