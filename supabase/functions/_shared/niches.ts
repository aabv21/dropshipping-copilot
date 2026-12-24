// The choices the profile offers, in the order they are shown. The table checks the same lists.

export const CHANNELS = ['shopify', 'mercado_libre', 'whatsapp', 'social', 'not_yet'] as const;

export const NICHES = [
  'home', 'kitchen', 'beauty', 'health', 'fitness', 'pets', 'baby', 'toys', 'fashion', 'accessories', 'electronics', 'car', 'garden', 'office', 'travel',
] as const;

/** The countries a product can be compared with. */
export const ORIGINS = ['US', 'MX', 'BR', 'ES'] as const;

export const EXPERIENCES = ['starting', 'some_sales', 'experienced'] as const;
