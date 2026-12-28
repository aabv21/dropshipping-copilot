/** The columns of the file of orders of Shopify: https://help.shopify.com/en/manual/fulfillment/managing-orders/exporting-orders, read on 2026-12-24. */
export const SHOP_HEADERS = [
  'Name', 'Email', 'Financial Status', 'Paid at', 'Fulfillment Status', 'Fulfilled at', 'Accepts Marketing', 'Currency', 'Subtotal', 'Shipping', 'Taxes', 'Total', 'Discount Code', 'Discount Amount',
  'Shipping Method', 'Created at', 'Lineitem quantity', 'Lineitem name', 'Lineitem price', 'Lineitem compare at price', 'Lineitem sku', 'Lineitem requires shipping', 'Lineitem taxable',
  'Lineitem fulfillment status', 'Billing Name', 'Billing Address1', 'Billing Phone', 'Shipping Name', 'Shipping Address1', 'Shipping City', 'Shipping Phone', 'Notes', 'Note Attributes', 'Cancelled at',
  'Payment Method', 'Payment Reference', 'Refunded Amount', 'Vendor', 'Id', 'Tags', 'Risk Level', 'Source', 'Lineitem discount', 'Phone',
];
type Cells = Readonly<Record<string, string>>;

/** What the file says of who buys. It is there on purpose: the tests look for it afterwards. */
export const CUSTOMER = { 'Email': 'laura@example.com', 'Billing Name': 'Laura Gomez', 'Shipping Name': 'Laura Gomez', 'Shipping Address1': 'Calle 1 # 2-3', 'Shipping City': 'Barranquilla', 'Shipping Phone': '3000000000', 'Phone': '3000000000', 'Notes': 'dejar en la porteria' };
export const LAMP_ROW = { 'Lineitem name': 'Lámpara de luna', 'Lineitem price': '99900.00', 'Lineitem quantity': '1' };
export const ROLLER_ROW = { 'Lineitem name': 'Rodillo quitapelos', 'Lineitem price': '39900.00', 'Lineitem quantity': '1' };

/** The rows of an order as Shopify writes them: the first says everything, and the others only their product. */
export const shopRows = (name: string, more: Cells = {}, ...others: Cells[]): Cells[] => [
  { ...CUSTOMER, ...LAMP_ROW, 'Name': name, 'Financial Status': 'pending', 'Fulfillment Status': 'unfulfilled', 'Currency': 'COP', 'Total': '99900.00', 'Refunded Amount': '0.00', 'Created at': '2026-12-05 23:40:00 -0500', ...more },
  ...others.map((row) => ({ 'Name': name, 'Email': CUSTOMER.Email, ...row })),
];
export const shopCells = (rows: readonly Cells[], headers: readonly string[] = SHOP_HEADERS) => rows.map((row) => headers.map((header) => row[header] ?? ''));
/** The file itself, as text. */
export const shopCsv = (rows: readonly Cells[]) => [SHOP_HEADERS, ...shopCells(rows)].map((cells) => cells.map((cell) => `"${cell}"`).join(',')).join('\n');
