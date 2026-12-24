/** A text without the emails and the cell phones of Colombia it has. Nobody needs them to answer a message, or in the note of an expense. */
export const masked = (text: string): string => text.replace(/[^\s@<>]{1,64}@[^\s@<>]{1,255}/g, '(…@…)').replace(/(?<!\d)3\d{2}[ -]?\d{3}[ -]?\d{4}(?!\d)/g, '(…)');
