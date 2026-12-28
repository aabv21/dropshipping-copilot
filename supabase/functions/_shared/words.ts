/** With no accents, capitals or characters that can't be seen, so that nothing can hide in them. */
export const plain = (text: string) => text.normalize('NFKC').replace(/\p{Cf}/gu, '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
