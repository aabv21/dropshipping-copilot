const EMAIL = /[^\s@<>]{1,64}@[^\s@<>]{1,255}/g;
/** With the code of the country or not, and with spaces, dots, dashes or parentheses. In pairs too, as many people say it: 300 123 45 67. */
const PHONE = /(?<!\d)(?=[(+\d])\(?(?:\+|00)?(?:57)?\)?[ \u00a0.-]{0,3}\(?3\d{2}\)?[ \u00a0.-]{0,3}\d{3}[ \u00a0.-]{0,3}\d{2}[ \u00a0.-]{0,3}\d{2}(?!\d)/g;

/** A text without the emails and the cell phones of Colombia it has. Nobody needs them to answer a message, or in the note of an expense. */
export const masked = (text: string): string => text.replace(EMAIL, '(…@…)').replace(PHONE, '(…)');
