import type { OrderState } from '../../supabase/functions/_shared/kpis.ts';
import type { EntryType } from '../../supabase/functions/_shared/ledger.ts';
import type { MessageKey } from '../i18n/index.ts';
import { simple } from './table.ts';

export type ImportKind = 'orders' | 'expenses' | 'ads';
/** What a column can be. `kind` is what an expense was. */
export type Field = 'number' | 'shop' | 'day' | 'product' | 'units' | 'amount' | 'shipping' | 'state' | 'ended' | 'kind' | 'note' | 'ad' | 'contacts';

export const FIELDS: Record<ImportKind, ReadonlyMap<Field, MessageKey>> = {
  orders: new Map([['number', 'import.number'], ['shop', 'import.shop'], ['day', 'import.day'], ['product', 'import.product'], ['units', 'import.units'], ['amount', 'import.amount'], ['shipping', 'import.shipping'], ['state', 'import.state'], ['ended', 'import.ended']]),
  expenses: new Map([['day', 'import.expense.day'], ['amount', 'import.expense.amount'], ['kind', 'import.kind'], ['product', 'import.product'], ['note', 'import.note']]),
  ads: new Map([['ad', 'import.ad'], ['day', 'import.expense.day'], ['amount', 'import.ad.amount'], ['contacts', 'import.ad.contacts']]),
};

/** What an expense can be. A refund and a sale belong to an order. */
export const EXPENSES = ['product_cost', 'shipping', 'return_shipping', 'import_cost', 'ad_spend', 'payment_fee', 'platform_fee', 'tax', 'tool', 'other'] as const satisfies readonly EntryType[];

type Expense = (typeof EXPENSES)[number];
/** Other names of each one, besides the one it has on screen. "Return" isn't here: it may be the parcel, or the money given back. */
const EXPENSE_WORDS: Record<Expense, readonly string[]> = {
  product_cost: ['productos', 'proveedor', 'pago al proveedor', 'pago a proveedor', 'compra de producto', 'compra de productos', 'costo del producto', 'mercancia', 'inventario', 'products', 'supplier'],
  shipping: ['envios', 'flete', 'fletes', 'shipping'],
  return_shipping: ['envios de devolucion', 'flete de devolucion', 'fletes de devolucion'],
  import_cost: ['importaciones', 'aduana', 'customs'],
  ad_spend: ['anuncio', 'anuncios', 'pauta', 'pauta digital', 'facebook ads', 'meta ads', 'tiktok ads', 'google ads', 'ads', 'advertising'],
  payment_fee: ['comision de pago', 'comision por pago', 'comision por recaudo', 'comision de recaudo', 'comision de la pasarela', 'pasarela de pago', 'pasarela', 'payment fee', 'payment fees'],
  platform_fee: ['comision de plataforma', 'comision plataforma', 'platform fee', 'platform fees'],
  tax: ['impuestos', 'iva', 'tax', 'taxes'],
  tool: ['herramientas', 'aplicacion', 'aplicaciones', 'apps', 'software', 'tool', 'tools'],
  other: ['otro', 'otros', 'otros gastos', 'empaque', 'empaques', 'bolsas', 'papeleria', 'packaging', 'other'],
};

const WORDS: Record<OrderState, readonly string[]> = {
  placed: ['pendiente', 'pendiente confirmacion', 'por confirmar', 'confirmado', 'nuevo', 'pagado', 'preparando', 'en preparacion', 'por enviar', 'guia generada', 'pending', 'paid', 'unfulfilled', 'processing'],
  shipped: ['enviado', 'despachado', 'en camino', 'en transito', 'en reparto', 'en ruta', 'en distribucion', 'en bodega transportadora', 'shipped', 'in transit', 'out for delivery', 'fulfilled'],
  delivered: ['entregado', 'entregada', 'delivered', 'completado', 'completada', 'completed'],
  returned: ['devolucion', 'devuelto', 'devuelta', 'returned', 'return'],
  cancelled: ['cancelado', 'cancelada', 'anulado', 'anulada', 'cancelled', 'canceled', 'voided'],
};
const byWord = <Kind extends string>(words: Record<Kind, readonly string[]>): ReadonlyMap<string, Kind> => new Map((Object.keys(words) as Kind[]).flatMap((kind) => words[kind].map((word) => [word, kind] as const)));
/** What the reports call each state, and what people call each expense. A word that isn't here is asked. */
export const STATES = byWord(WORDS);
export const KINDS = byWord(EXPENSE_WORDS);

/** The names that the reports of the shops and carriers of here give to each one, the surest first. */
const DAY = [/^(fecha|dia|date|day)$/, /^(fecha|dia) (de |del |de la )?(pedido|orden|venta|creacion|compra|gasto|pago)$/, /^(created at|order date|inicio del informe|reporting starts)$/];
const PRODUCT = [/^productos?$/, /^(nombre|titulo) (de |del |de la )?(producto|publicacion|articulo)$/, /^(product|product name|lineitem name|articulo|item)$/];
const NAMES: Record<ImportKind, Partial<Record<Field, readonly RegExp[]>>> = {
  orders: {
    number: [/^(id|numero|nro|no|#|codigo) (de |del |de la )?(pedido|orden|venta|compra)$/, /^(pedido|orden|order) (id|number|no|numero)$/, /^(id|pedido|orden|order|#)$/],
    // The one that the shop gave it: it tells which of the sales of the shop this parcel is.
    shop: [/^(numero|nro|no|id|codigo) (de |del )?(pedido|orden) (en |de )?(la )?(shopify|tienda)$/, /^(pedido|orden|order) (en |de )?(la )?(shopify|tienda)$/, /^shopify (order|pedido|orden)( (id|number|name|no))?$/],
    day: DAY,
    product: PRODUCT,
    units: [/^(cantidad|unidades|quantity|qty|units|lineitem quantity)$/],
    amount: [/^ingresos por productos( cop)?$/, /^(total|valor|precio) (de |del |de la |a )?(pedido|orden|venta|cliente|pagar|recaudar)( cop)?$/, /^(total|valor facturado|valor total|precio total|recaudo|valor|monto|importe|precio|amount|price)( cop)?$/],
    // Not "Shipping" alone: in the report of a shop, that is what the customer paid for it.
    shipping: [/^(precio|valor|costo|costos|total) (de |del )?(flete|envio|envios)( cop)?$/, /^flete$/, /^shipping cost$/],
    state: [/^(estatus|estado|status)$/, /^(estatus|estado) (de |del |de la )?(pedido|orden|venta|envio|guia)$/, /^(order|fulfillment|delivery) status$/],
    ended: [/^fecha (de |del )?(entrega|entregado|devolucion|ultimo movimiento)$/, /^delivered at$/],
  },
  expenses: {
    day: DAY,
    amount: [/^(importe gastado|amount spent)( cop)?$/, /^(valor|monto|importe|total|costo|gasto|precio|cuanto|amount|cost)( cop)?$/],
    kind: [/^(tipo|categoria|type|category|que fue)( de gasto)?$/],
    product: PRODUCT,
    note: [/^(descripcion|detalle|concepto|nota|description|note|nombre de la campana|campaign name)$/],
  },
  ads: {
    ad: [/^(nombre del anuncio|anuncio|ad name|ad)$/],
    // Not the first day of the report: without a row for each day, all the spending would fall on it.
    day: [/^(fecha|dia|date|day)$/],
    amount: [/^(importe gastado|amount spent)( (cop|usd|eur))?$/, /^(gasto|spend)$/],
    contacts: [/^conversaciones (con mensajes )?iniciadas$/, /^(messaging )?conversations started$/, /^(resultados|results)$/, /^(clics en el enlace|link clicks)$/],
  },
};

/** The currency that Meta writes beside the amounts, if it isn't pesos of here. */
export const isForeign = (header: string) => /\((?!COP)[A-Z]{3}\)|\bUSD\b/.test(header);

/** Who bought it, and where they live. The app never needs it. */
const PERSONAL = /\b(cliente|comprador|destinatario|customer|buyer|telefono|tel|celular|movil|whatsapp|phone|mobile|correo|e ?mail|direccion|address|ciudad|city|municipio|departamento|barrio|provincia|cedula|documento|identificacion|nit|dni|apellidos?|billing|zip|postal)\b|^(nombre|nombres|name)$/;
/** "TOTAL CLIENTE" is what they pay, not who they are. */
export const isPersonal = (header: string) => PERSONAL.test(simple(header)) && !/^(total|valor|precio)\b/.test(simple(header));

/** What each column seems to be. The person sees it and corrects it. */
export function guessColumns(kind: ImportKind, headers: readonly string[]): Map<number, Field> {
  const found = new Map<number, Field>();
  const names = headers.map((header) => (isPersonal(header) ? '' : simple(header)));
  for (const field of FIELDS[kind].keys()) {
    const at = (NAMES[kind][field] ?? []).map((name) => names.findIndex((header, index) => !found.has(index) && name.test(header))).find((index) => index !== -1);
    if (at !== undefined) found.set(at, field);
  }
  return found;
}
