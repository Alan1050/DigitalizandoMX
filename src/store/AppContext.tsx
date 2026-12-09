import React from 'react';
import { GUIDE_RESOURCES } from '../data/guides';
import type {
  AIConversation,
  BusinessCartGroup,
  BusinessProductItem,
  CartItem,
  CustomerContactInfo,
  DemoUser,
  DirectoryBusiness,
  FinanceTransaction,
  GuideResource,
  MarketplaceOrder,
  NotificationItem,
  POSProduct,
  POSSaleDraftRecord,
  PaymentContext,
  SelectedVariantOption,
} from '../types';
import {
  buildCartLineKey,
  isProductPurchasable,
  resolveProductUnitPrice,
  validateAndGroupCart,
} from '../utils/commerce';
import {
  cancelOrderAndPayment,
  createOrderWithPeyPreparation,
  loadPersistedOrders,
  persistOrders,
  refreshOrderPayment,
} from '../services/orders/OrderService';


const EMPTY_USER_PROFILE: DemoUser = {
  id: '',
  firstName: '',
  lastName: '',
  email: '',
  businessName: '',
  businessCategory: '',
  city: '',
  plan: 'Estándar',
  emailVerified: false,
};

interface CartActionResult {
  ok: boolean;
  error?: string;
}

interface AppContextValue {
  user: DemoUser;
  isAuthenticated: boolean;
  loginDemo: (overrides?: Partial<DemoUser>) => void;
  logoutDemo: () => void;
  updateUserProfile: (updates: Partial<DemoUser>) => void;

  notifications: NotificationItem[];
  markAllNotificationsRead: () => void;
  toggleNotificationRead: (id: string) => void;

  businesses: DirectoryBusiness[];
  addBusiness: (business: DirectoryBusiness) => void;
  favoriteBusinessIds: string[];
  toggleFavoriteBusiness: (businessId: string) => void;
  selectedLocation: string;
  setSelectedLocation: (city: string) => void;

  // Marketplace Cart
  cartItems: CartItem[];
  cartGroups: BusinessCartGroup[];
  cartTotalItems: number;
  cartTotalAmount: number;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  addToCart: (
    businessId: string,
    product: BusinessProductItem,
    selectedVariants?: SelectedVariantOption[],
    quantity?: number
  ) => CartActionResult;
  updateCartQuantity: (lineKey: string, nextQuantity: number) => CartActionResult;
  removeFromCart: (lineKey: string) => void;
  syncCartPricesForBusiness: (businessId: string) => void;
  clearBusinessCart: (businessId: string) => void;

  // Marketplace Orders & Pey Integration Preparation
  orders: MarketplaceOrder[];
  submitMarketplaceOrder: (params: {
    businessId: string;
    contact: CustomerContactInfo;
    idempotencyKey: string;
    context?: PaymentContext;
  }) => Promise<{ order: MarketplaceOrder; isDuplicate: boolean }>;
  refreshMarketplaceOrderPayment: (orderId: string) => Promise<MarketplaceOrder | undefined>;
  cancelMarketplaceOrder: (orderId: string) => Promise<MarketplaceOrder | undefined>;

  guides: GuideResource[];
  toggleChecklistItem: (guideId: string, itemId: string) => void;

  transactions: FinanceTransaction[];
  addTransaction: (tx: FinanceTransaction) => void;

  posProducts: POSProduct[];
  addPOSProduct: (product: POSProduct) => void;
  updatePOSProductStock: (productId: string, newStock: number) => void;
  posHistory: POSSaleDraftRecord[];
  addPOSSaleDraft: (draft: POSSaleDraftRecord) => void;
  updatePOSSaleRecord: (id: string, updates: Partial<POSSaleDraftRecord>) => void;

  aiConversations: AIConversation[];
  setAIConversations: React.Dispatch<React.SetStateAction<AIConversation[]>>;
}

const AppContext = React.createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<DemoUser>(EMPTY_USER_PROFILE);
  const [isAuthenticated, setIsAuthenticated] = React.useState<boolean>(false);
  const [notifications, setNotifications] = React.useState<NotificationItem[]>([]);
  const [businesses, setBusinesses] = React.useState<DirectoryBusiness[]>([]);
  const [favoriteBusinessIds, setFavoriteBusinessIds] = React.useState<string[]>([]);
  const [selectedLocation, setSelectedLocation] = React.useState<string>('Todas');
  const [cartItems, setCartItems] = React.useState<CartItem[]>([]);
  const [isCartOpen, setIsCartOpen] = React.useState<boolean>(false);
  const [orders, setOrders] = React.useState<MarketplaceOrder[]>(() => loadPersistedOrders());
  const [guides, setGuides] = React.useState<GuideResource[]>(GUIDE_RESOURCES);
  const [transactions, setTransactions] = React.useState<FinanceTransaction[]>([]);
  const [posProducts, setPosProducts] = React.useState<POSProduct[]>([]);
  const [posHistory, setPosHistory] = React.useState<POSSaleDraftRecord[]>([]);
  const [aiConversations, setAIConversations] = React.useState<AIConversation[]>([]);

  React.useEffect(() => {
    persistOrders(orders);
  }, [orders]);

  const cartGroups = React.useMemo(
    () => validateAndGroupCart(cartItems, businesses),
    [cartItems, businesses]
  );

  const cartTotalItems = React.useMemo(
    () => cartItems.reduce((sum, item) => sum + item.quantity, 0),
    [cartItems]
  );

  const cartTotalAmount = React.useMemo(
    () =>
      Math.round(
        cartGroups.reduce((sum, group) => sum + group.total, 0) * 100
      ) / 100,
    [cartGroups]
  );

  const addToCart = React.useCallback(
    (
      businessId: string,
      product: BusinessProductItem,
      selectedVariants: SelectedVariantOption[] = [],
      quantity = 1
    ): CartActionResult => {
      const biz = businesses.find((b) => b.id === businessId);
      if (!biz) {
        return { ok: false, error: 'Establecimiento no encontrado.' };
      }

      const purchasable = isProductPurchasable(product);
      if (!purchasable.purchasable) {
        return { ok: false, error: purchasable.reason ?? 'Producto no disponible.' };
      }

      if (product.variants && product.variants.length > 0) {
        for (const group of product.variants) {
          if (group.required !== false) {
            const picked = selectedVariants.some((v) => v.groupId === group.id);
            if (!picked) {
              return { ok: false, error: `Selecciona una opción para ${group.name}.` };
            }
          }
        }
      }

      const unitPrice = resolveProductUnitPrice(product, selectedVariants);
      if (unitPrice === null) {
        return { ok: false, error: 'El producto no cuenta con un precio fijo válido.' };
      }

      const qtyToAdd = Math.max(1, Math.floor(quantity));
      const lineKey = buildCartLineKey(businessId, product.id, selectedVariants);
      const existing = cartItems.find((i) => i.lineKey === lineKey);
      const currentQty = existing?.quantity ?? 0;
      const maxStock = typeof product.stock === 'number' ? product.stock : undefined;

      if (maxStock !== undefined && currentQty + qtyToAdd > maxStock) {
        return {
          ok: false,
          error:
            currentQty >= maxStock
              ? `Ya agregaste el máximo disponible (${maxStock} unidades).`
              : `Solo quedan ${maxStock} unidades disponibles.`,
        };
      }

      setCartItems((prev) => {
        const idx = prev.findIndex((i) => i.lineKey === lineKey);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = {
            ...copy[idx],
            unitPrice,
            maxStock,
            quantity: copy[idx].quantity + qtyToAdd,
          };
          return copy;
        }
        return [
          ...prev,
          {
            lineKey,
            businessId: biz.id,
            businessName: biz.name,
            businessCity: biz.city,
            productId: product.id,
            productName: product.name,
            productImage: product.image,
            selectedVariants,
            unitPrice,
            quantity: qtyToAdd,
            maxStock,
            addedAt: new Date().toISOString(),
          },
        ];
      });

      return { ok: true };
    },
    [businesses, cartItems]
  );

  const updateCartQuantity = React.useCallback(
    (lineKey: string, nextQuantity: number): CartActionResult => {
      const normalized = Math.floor(nextQuantity);
      if (!Number.isFinite(normalized) || normalized < 1) {
        return { ok: false, error: 'La cantidad mínima es 1 unidad.' };
      }

      const target = cartItems.find((item) => item.lineKey === lineKey);
      if (!target) return { ok: false, error: 'Artículo no encontrado en el carrito.' };

      const biz = businesses.find((b) => b.id === target.businessId);
      const catalogProd = biz?.products.find((p) => p.id === target.productId);
      const maxStock =
        typeof catalogProd?.stock === 'number' ? catalogProd.stock : target.maxStock;

      if (typeof maxStock === 'number' && normalized > maxStock) {
        return {
          ok: false,
          error: `Inventario máximo disponible: ${maxStock} unidades.`,
        };
      }

      setCartItems((prev) =>
        prev.map((item) =>
          item.lineKey === lineKey ? { ...item, quantity: normalized, maxStock } : item
        )
      );
      return { ok: true };
    },
    [businesses, cartItems]
  );

  const removeFromCart = React.useCallback((lineKey: string) => {
    setCartItems((prev) => prev.filter((item) => item.lineKey !== lineKey));
  }, []);

  const syncCartPricesForBusiness = React.useCallback(
    (businessId: string) => {
      const biz = businesses.find((b) => b.id === businessId);
      if (!biz) return;
      setCartItems((prev) =>
        prev.map((item) => {
          if (item.businessId !== businessId) return item;
          const prod = biz.products.find((p) => p.id === item.productId);
          if (!prod) return item;
          const latestPrice = resolveProductUnitPrice(prod, item.selectedVariants);
          if (latestPrice === null) return item;
          return {
            ...item,
            unitPrice: latestPrice,
            maxStock: typeof prod.stock === 'number' ? prod.stock : item.maxStock,
          };
        })
      );
    },
    [businesses]
  );

  const clearBusinessCart = React.useCallback((businessId: string) => {
    setCartItems((prev) => prev.filter((item) => item.businessId !== businessId));
  }, []);

  const submitMarketplaceOrder = React.useCallback(
    async (params: {
      businessId: string;
      contact: CustomerContactInfo;
      idempotencyKey: string;
      context?: PaymentContext;
    }) => {
      const businessLines = cartItems.filter((i) => i.businessId === params.businessId);
      const result = await createOrderWithPeyPreparation({
        businessId: params.businessId,
        cartItems: businessLines,
        businesses,
        existingOrders: orders,
        contact: params.contact,
        idempotencyKey: params.idempotencyKey,
        context: params.context,
      });

      if (!result.isDuplicate) {
        setOrders((prev) => [result.order, ...prev]);
        setCartItems((prev) => prev.filter((item) => item.businessId !== params.businessId));
      }

      return result;
    },
    [businesses, cartItems, orders]
  );

  const refreshMarketplaceOrderPayment = React.useCallback(
    async (orderId: string) => {
      const target = orders.find((o) => o.id === orderId);
      if (!target) return undefined;
      const updated = await refreshOrderPayment(target);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
      return updated;
    },
    [orders]
  );

  const cancelMarketplaceOrder = React.useCallback(
    async (orderId: string) => {
      const target = orders.find((o) => o.id === orderId);
      if (!target) return undefined;
      const updated = await cancelOrderAndPayment(target);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
      return updated;
    },
    [orders]
  );

  const loginDemo = React.useCallback((overrides?: Partial<DemoUser>) => {
    if (overrides) {
      setUser((prev) => ({ ...prev, ...overrides }));
    }
    setIsAuthenticated(true);
  }, []);

  const logoutDemo = React.useCallback(() => {
    setIsAuthenticated(false);
    setUser(EMPTY_USER_PROFILE);
  }, []);

  const updateUserProfile = React.useCallback((updates: Partial<DemoUser>) => {
    setUser((prev) => ({ ...prev, ...updates }));
  }, []);

  const markAllNotificationsRead = React.useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  const toggleNotificationRead = React.useCallback((id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: !n.read } : n))
    );
  }, []);

  const addBusiness = React.useCallback((business: DirectoryBusiness) => {
    setBusinesses((prev) => [business, ...prev]);
  }, []);

  const toggleFavoriteBusiness = React.useCallback((businessId: string) => {
    setFavoriteBusinessIds((prev) =>
      prev.includes(businessId)
        ? prev.filter((id) => id !== businessId)
        : [...prev, businessId]
    );
  }, []);

  const toggleChecklistItem = React.useCallback((guideId: string, itemId: string) => {
    setGuides((prev) =>
      prev.map((guide) => {
        if (guide.id !== guideId) return guide;
        return {
          ...guide,
          checklist: guide.checklist.map((item) =>
            item.id === itemId ? { ...item, completed: !item.completed } : item
          ),
        };
      })
    );
  }, []);

  const addTransaction = React.useCallback((tx: FinanceTransaction) => {
    setTransactions((prev) => [tx, ...prev]);
  }, []);

  const addPOSProduct = React.useCallback((product: POSProduct) => {
    setPosProducts((prev) => [product, ...prev]);
  }, []);

  const updatePOSProductStock = React.useCallback((productId: string, newStock: number) => {
    setPosProducts((prev) =>
      prev.map((prod) =>
        prod.id === productId ? { ...prod, stock: Math.max(0, newStock) } : prod
      )
    );
  }, []);

  const addPOSSaleDraft = React.useCallback((draft: POSSaleDraftRecord) => {
    setPosHistory((prev) => [draft, ...prev]);
  }, []);

  const updatePOSSaleRecord = React.useCallback(
    (id: string, updates: Partial<POSSaleDraftRecord>) => {
      setPosHistory((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...updates } : item))
      );
    },
    []
  );

  const value: AppContextValue = {
    user,
    isAuthenticated,
    loginDemo,
    logoutDemo,
    updateUserProfile,
    notifications,
    markAllNotificationsRead,
    toggleNotificationRead,
    businesses,
    addBusiness,
    favoriteBusinessIds,
    toggleFavoriteBusiness,
    selectedLocation,
    setSelectedLocation,
    cartItems,
    cartGroups,
    cartTotalItems,
    cartTotalAmount,
    isCartOpen,
    setIsCartOpen,
    addToCart,
    updateCartQuantity,
    removeFromCart,
    syncCartPricesForBusiness,
    clearBusinessCart,
    orders,
    submitMarketplaceOrder,
    refreshMarketplaceOrderPayment,
    cancelMarketplaceOrder,
    guides,
    toggleChecklistItem,
    transactions,
    addTransaction,
    posProducts,
    addPOSProduct,
    updatePOSProductStock,
    posHistory,
    addPOSSaleDraft,
    updatePOSSaleRecord,
    aiConversations,
    setAIConversations,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useApp(): AppContextValue {
  const ctx = React.useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp debe utilizarse dentro de AppProvider');
  }
  return ctx;
}
