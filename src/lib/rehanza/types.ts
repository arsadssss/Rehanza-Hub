/**
 * Typed shapes for the REHANZA Commerce API (read-only WordPress/WooCommerce
 * bridge at https://rehanza.in/wp-json/rehanza/v1).
 *
 * Field mapping is verified against the live API (13 Nov 2026) and the
 * plugin source (rehanza-commerce-api v1.0.1):
 * - Order `customer.*` holds the WooCommerce BILLING contact (name/email/phone).
 * - Order `shipping.*` holds the SHIPPING address only.
 * - The API returns NO billing address object. Do not copy the shipping
 *   address into a billing address field — billing address is unavailable.
 * - `status_counts` is an object keyed by order status; the API serialises
 *   an empty set as `[]`, which the service layer normalises to `{}`.
 */

export interface RehanzaPagination {
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
}

export interface RehanzaSummary {
  date: string;
  orders_today: number;
  sales_today: number;
  currency: string;
  status_counts: Record<string, number>;
}

export interface RehanzaOrderCustomer {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
}

export interface RehanzaOrderShipping {
  first_name: string;
  last_name: string;
  address_1: string;
  address_2: string;
  city: string;
  state: string;
  postcode: string;
  country: string;
}

export interface RehanzaOrderItem {
  item_id: number;
  product_id: number;
  variation_id: number;
  name: string;
  sku: string;
  quantity: number;
  subtotal: number;
  total: number;
}

export interface RehanzaOrder {
  id: number;
  number: string;
  date_created: string;
  date_modified: string;
  status: string;
  currency: string;
  total: number;
  subtotal: number;
  discount_total: number;
  shipping_total: number;
  tax_total: number;
  payment_method: string;
  payment_method_title: string;
  transaction_id: string;
  /** Billing contact (WooCommerce billing name/email/phone). No billing address is provided. */
  customer: RehanzaOrderCustomer;
  /** Shipping address only. */
  shipping: RehanzaOrderShipping;
  items: RehanzaOrderItem[];
}

export interface RehanzaProduct {
  id: number;
  name: string;
  sku: string;
  type: string;
  status: string;
  price: number;
  regular_price: number;
  sale_price: number;
  stock_status: string;
  stock_quantity: number | null;
  permalink: string;
  image: string;
}

export interface RehanzaCustomer {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  phone: string;
  city: string;
  state: string;
  registered: string;
}

export interface RehanzaListResponse<T> {
  success: boolean;
  data: T[];
  pagination: RehanzaPagination;
}

export interface RehanzaItemResponse<T> {
  success: boolean;
  data: T;
}
