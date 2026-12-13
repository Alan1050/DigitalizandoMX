export type UserRole = 'emprendedor' | 'microempresa' | 'pyme';

export interface DemoUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  businessName: string;
  businessCategory: string;
  city: string;
  plan: string;
  emailVerified: boolean;
}

export interface NotificationItem {
  id: string;
  title: string;
  description: string;
  time: string;
  read: boolean;
  module: 'pos' | 'finance' | 'directory' | 'guide' | 'ai';
}

export type BusinessCategoryId =
  | 'restaurantes'
  | 'cafeterias'
  | 'supermercados'
  | 'tiendas'
  | 'moda'
  | 'belleza'
  | 'salud'
  | 'tecnologia'
  | 'hogar'
  | 'servicios-profesionales'
  | 'educacion'
  | 'entretenimiento'
  | 'turismo'
  | 'otros-servicios';

export type BusinessType =
  | 'Establecimiento físico'
  | 'Tienda local'
  | 'Servicios especializados'
  | 'Negocio digital'
  | 'Emprendimiento';

export type BusinessModality = 'Presencial' | 'Digital' | 'Presencial y digital';

export interface ProductVariantOption {
  id: string;
  label: string;
  priceDelta?: number;
}

export interface ProductVariantGroup {
  id: string;
  name: string;
  required?: boolean;
  options: ProductVariantOption[];
}

export interface SelectedVariantOption {
  groupId: string;
  groupName: string;
  optionId: string;
  optionLabel: string;
  priceDelta: number;
}

export interface BusinessProductItem {
  id: string;
  name: string;
  description: string;
  category: string;
  price?: string;
  unitPrice?: number;
  available?: boolean;
  stock?: number;
  image?: string;
  variants?: ProductVariantGroup[];
}

export interface BusinessServiceItem {
  id: string;
  name: string;
  description: string;
  features: string[];
  price?: string;
  requestInstructions: string;
}

export interface BusinessSocialLinks {
  instagram?: string;
  facebook?: string;
  tiktok?: string;
  linkedin?: string;
}

export interface DirectoryBusiness {
  id: string;
  name: string;
  categoryId: BusinessCategoryId;
  categoryLabel: string;
  businessType?: BusinessType;
  modality?: BusinessModality;
  city: string;
  state: string;
  zone: string;
  address: string;
  location?: import('./location').BusinessLocation;
  /** Optional real rating only when actual data exists; omitted on demo listings */
  rating?: number;
  reviewsCount?: number;
  /** Visual showcase highlight for demo marketplace layout */
  featured?: boolean;
  isDemoData?: boolean;
  openNow?: boolean;
  phone: string;
  whatsapp: string;
  email: string;
  website?: string;
  socials?: BusinessSocialLinks;
  shortDescription: string;
  about: string;
  features: string[];
  schedule: { day: string; hours: string }[];
  products: BusinessProductItem[];
  services: BusinessServiceItem[];
  tags: string[];
  coverImage: string;
  galleryImages: string[];
  createdAt: string;
}

export interface GuideChecklistItem {
  id: string;
  label: string;
  completed: boolean;
}

export interface GuideResource {
  id: string;
  title: string;
  summary: string;
  category: 'Formalización' | 'Finanzas y SAT' | 'Operación' | 'Ventas Digitales' | 'Marketing Local';
  format: 'Guía paso a paso' | 'Artículo' | 'Checklist' | 'Plantilla';
  duration: string;
  level: 'Inicial' | 'Intermedio' | 'Crecimiento';
  recommended?: boolean;
  steps: { title: string; detail: string }[];
  checklist: GuideChecklistItem[];
}

export type TransactionType = 'in' | 'out';

export interface FinanceTransaction {
  id: string;
  title: string;
  category: string;
  date: string; // ISO YYYY-MM-DD
  displayDate: string;
  amount: number;
  type: TransactionType;
  paymentMethod: 'Efectivo' | 'Transferencia SPEI' | 'Pey' | 'Tarjeta';
  reference?: string;
}

export interface POSProduct {
  id: string;
  sku: string;
  name: string;
  category: string;
  price: number;
  stock: number;
  minStock: number;
  active: boolean;
  image: string;
}

export interface POSCartItem extends POSProduct {
  qty: number;
}

export type PaymentContext =
  | 'web_checkout'
  | 'mobile_app_checkout'
  | 'digital_cart_checkout'
  | 'pos_in_person';

export type PaymentMethodFlow = 'pey_payment_link' | 'pey_qr';

export type PaymentTransactionStatus =
  | 'pending'
  | 'processing'
  | 'paid'
  | 'failed'
  | 'cancelled'
  | 'expired';

export type PaymentUIState =
  | 'not_enabled'
  | 'preparing'
  | 'awaiting_payment'
  | 'confirmed'
  | 'rejected'
  | 'cancelled'
  | 'expired'
  | 'provider_error';

export type POSPaymentChannel = 'pey_qr' | 'manual_counter';

export interface POSSaleDraftRecord {
  id: string;
  folio: string;
  createdAt: string;
  itemsCount: number;
  subtotal: number;
  discount: number;
  iva: number;
  total: number;
  channel: POSPaymentChannel;
  paymentFlow?: PaymentMethodFlow;
  paymentStatus: PaymentTransactionStatus;
  paymentReference?: string;
  statusLabel: string;
}

export interface AIMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  suggestions?: string[];
}

export interface AIConversation {
  id: string;
  title: string;
  updatedAt: string;
  category: string;
  messages: AIMessage[];
}

/* =========================================================
 * MARKETPLACE CART, ORDERS & PEY PAYMENT ARCHITECTURE TYPES
 * ========================================================= */

export type MarketplacePaymentStatus = PaymentTransactionStatus;

export type MarketplaceOrderStatus =
  | 'pending_payment'
  | 'awaiting_confirmation'
  | 'confirmed'
  | 'cancelled'
  | 'expired';

export interface CartItem {
  lineKey: string;
  businessId: string;
  businessName: string;
  businessCity: string;
  productId: string;
  productName: string;
  productImage?: string;
  selectedVariants: SelectedVariantOption[];
  unitPrice: number;
  quantity: number;
  maxStock?: number;
  addedAt: string;
}

export interface ValidatedCartItem extends CartItem {
  available: boolean;
  unavailableReason?: string;
  currentUnitPrice: number | null;
  priceChanged: boolean;
  effectiveUnitPrice: number;
  lineSubtotal: number;
  exceedsStock: boolean;
  maxAllowedQuantity?: number;
}

export interface BusinessCartGroup {
  businessId: string;
  businessName: string;
  businessCity: string;
  items: ValidatedCartItem[];
  totalUnits: number;
  subtotal: number;
  additionalCosts: number;
  total: number;
  hasUnavailableItems: boolean;
  hasPriceChanges: boolean;
  hasStockIssues: boolean;
}

export interface CustomerContactInfo {
  fullName: string;
  phone: string;
  email: string;
  deliveryMethod: 'pickup' | 'local_delivery';
  address?: string;
  notes?: string;
}

export interface OrderLineItem {
  productId: string;
  productName: string;
  productImage?: string;
  selectedVariants: SelectedVariantOption[];
  quantity: number;
  unitPrice: number;
  subtotal: number;
}

export interface PaymentIntentSnapshot {
  provider: 'pey';
  flow: PaymentMethodFlow;
  integrationConfigured: boolean;
  status: PaymentTransactionStatus;
  uiState: PaymentUIState;
  externalReference?: string;
  paymentReference?: string;
  paymentUrl?: string;
  qrPayload?: string;
  qrImageUrl?: string;
  expiresAt?: string;
  statusMessage: string;
  updatedAt: string;
}

export interface MarketplaceOrder {
  id: string;
  orderNumber: string;
  idempotencyKey: string;
  businessId: string;
  businessName: string;
  businessCity: string;
  items: OrderLineItem[];
  subtotal: number;
  additionalCosts: number;
  total: number;
  currency: 'MXN';
  contact: CustomerContactInfo;
  createdAt: string;
  orderStatus: MarketplaceOrderStatus;
  paymentStatus: PaymentTransactionStatus;
  paymentFlow: PaymentMethodFlow;
  paymentReference?: string;
  paymentProvider: 'pey';
  paymentDetails: PaymentIntentSnapshot;
}

export type OrderCommercialStatus = 'pending' | 'accepted' | 'preparing' | 'ready' | 'out_for_delivery' | 'delivered' | 'cancelled';
export type OrderFinancialStatus = 'unpaid' | 'pending' | 'partially_paid' | 'paid' | 'overpaid' | 'failed' | 'expired' | 'late_payment_review' | 'refunded';
/** Server-owned Firestore order snapshot. Money fields ending in Minor are integer centavos. */
export interface PersistedMarketplaceOrder {
  id: string;
  orderId: string;
  orderNumber: string;
  checkoutId: string;
  customerId: string;
  businessId: string;
  businessName: string;
  ownerId: string;
  items: { productId: string; productName: string; productImage?: string; selectedVariants: SelectedVariantOption[]; quantity: number; unitPriceMinor: number; subtotalMinor: number }[];
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
  currency: 'MXN';
  contact: CustomerContactInfo;
  orderStatus: OrderCommercialStatus;
  paymentStatus: OrderFinancialStatus;
  reservationId: string;
  reservationExpiresAt: string;
  createdAt: string;
  updatedAt: string;
}
