// Route ids are positive 32-bit integers written canonically (no sign, no leading zeros); anything else is a 404.
export const parseId = (value: string) => (/^[1-9]\d{0,9}$/.test(value) && Number(value) <= 2147483647 ? Number(value) : null);
