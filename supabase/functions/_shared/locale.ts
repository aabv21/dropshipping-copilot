export type Locale = 'es' | 'en';

/** The region whose way of writing dates and amounts each language uses. */
export const REGION: Readonly<Record<Locale, string>> = { es: 'es-CO', en: 'en-US' };
