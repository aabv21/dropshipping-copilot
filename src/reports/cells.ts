/** What a cell holds, so that in any spreadsheet a number is a number and a day is a day. Null is an empty cell. */
export type Cell = string | null | { kind: 'pesos' | 'dollars' | 'count' | 'decimal' | 'percent'; value: number } | { kind: 'day'; value: string };

/** `width` is in characters. */
export type Sheet = { name: string; columns: readonly { title: string; width: number }[]; rows: readonly (readonly Cell[])[] };
