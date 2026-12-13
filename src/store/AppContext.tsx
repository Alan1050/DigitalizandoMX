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
  PersistedMarketplaceOrder,
  NotificationItem,
  POSProduct,
  POSSaleDraftRecord,
  SelectedVariantOption,
} from '../types';
import {
  buildCartLineKey,
  isProductPurchasable,
  resolveProductUnitPrice,
  validateAndGroupCart,
} from '../utils/commerce';
import { createMarketplaceOrders } from '../services/orders/MarketplaceOrdersApi';
import { subscribeToAuthState, signOutUser } from '../lib/firebase/auth';
import { isBusinessConfigured, listOwnedBusinesses, type BusinessDocument } from '../services/firestore/businesses';
import { listPublishedBusinesses } from '../services/firestore/publicDirectory';
import { markNotificationRead, subscribeToUserNotifications } from '../services/firestore/notifications';
import { setFavoriteBusiness, subscribeToFavoriteBusinesses } from '../services/firestore/favorites';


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
  authReady: boolean;
  logoutUser: () => Promise<void>;
  updateUserProfile: (updates: Partial<DemoUser>) => void;

  notifications: NotificationItem[];
  markAllNotificationsRead: () => void;
  toggleNotificationRead: (id: string) => void;

  businesses: DirectoryBusiness[];
  directoryLoading: boolean;
  directoryError?: string;
  refreshPublicBusinesses: () => Promise<DirectoryBusiness[]>;
  ownedBusinesses: BusinessDocument[];
  activeBusiness?: BusinessDocument;
  businessesLoading: boolean;
  businessesError?: string;
  setActiveBusiness: (businessId: string) => void;
  refreshOwnedBusinesses: () => Promise<BusinessDocument[]>;
  favoriteBusinessIds: string[];
  toggleFavoriteBusiness: (businessId: string) => Promise<void>;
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
  orders: PersistedMarketplaceOrder[];
  submitMarketplaceOrder: (params: {
    contact: CustomerContactInfo;
    idempotencyKey: string;
  }) => Promise<{ orders: PersistedMarketplaceOrder[]; isDuplicate: boolean }>;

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
  const [authReady, setAuthReady] = React.useState(false);
  const [notifications, setNotifications] = React.useState<NotificationItem[]>([]);
  const [businesses, setBusinesses] = React.useState<DirectoryBusiness[]>([]);
  const [directoryLoading, setDirectoryLoading] = React.useState(true);
  const [directoryError, setDirectoryError] = React.useState<string>();
  const [ownedBusinesses, setOwnedBusinesses] = React.useState<BusinessDocument[]>([]);
  const [activeBusinessId, setActiveBusinessId] = React.useState('');
  const [businessesLoading, setBusinessesLoading] = React.useState(false);
  const [businessesError, setBusinessesError] = React.useState<string>();
  const [favoriteBusinessIds, setFavoriteBusinessIds] = React.useState<string[]>([]);
  const [selectedLocation, setSelectedLocation] = React.useState<string>('Todas');
  const [cartItems, setCartItems] = React.useState<CartItem[]>([]);
  const [isCartOpen, setIsCartOpen] = React.useState<boolean>(false);
  // Orders are not loaded from browser storage: only server-confirmed order
  // records may be presented as persisted purchases.
  const [orders, setOrders] = React.useState<PersistedMarketplaceOrder[]>([]);
  const [guides, setGuides] = React.useState<GuideResource[]>(GUIDE_RESOURCES);
  const [transactions, setTransactions] = React.useState<FinanceTransaction[]>([]);
  const [posProducts, setPosProducts] = React.useState<POSProduct[]>([]);
  const [posHistory, setPosHistory] = React.useState<POSSaleDraftRecord[]>([]);
  const [aiConversations, setAIConversations] = React.useState<AIConversation[]>([]);

  const refreshPublicBusinesses = React.useCallback(async () => {
    setDirectoryLoading(true);
    setDirectoryError(undefined);
    try {
      const records = await listPublishedBusinesses();
      setBusinesses(records);
      return records;
    } catch (error) {
      setDirectoryError(error instanceof Error ? error.message : 'No se pudo cargar el directorio.');
      return [];
    } finally { setDirectoryLoading(false); }
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    void listPublishedBusinesses().then((records) => {
      if (!cancelled) { setBusinesses(records); setDirectoryError(undefined); }
    }).catch((error: unknown) => {
      if (!cancelled) setDirectoryError(error instanceof Error ? error.message : 'No se pudo cargar el directorio.');
    }).finally(() => { if (!cancelled) setDirectoryLoading(false); });
    return () => { cancelled = true; };
  }, []);

  React.useEffect(() => {
    let stopNotifications: (() => void) | undefined;
    let stopFavorites: (() => void) | undefined;
    const stopAuth = subscribeToAuthState((firebaseUser) => {
    stopNotifications?.();
    stopFavorites?.();
    stopNotifications = undefined;
    stopFavorites = undefined;
    setIsAuthenticated(Boolean(firebaseUser));
    setAuthReady(true);
    setBusinessesLoading(Boolean(firebaseUser));
    setBusinessesError(undefined);
    if (!firebaseUser) { setOwnedBusinesses([]); setActiveBusinessId(''); setNotifications([]); setFavoriteBusinessIds([]); }
    else {
      stopNotifications = subscribeToUserNotifications(firebaseUser.uid, setNotifications, () => setNotifications([]));
      if (firebaseUser.emailVerified) stopFavorites = subscribeToFavoriteBusinesses(firebaseUser.uid, setFavoriteBusinessIds, () => setFavoriteBusinessIds([]));
      else setFavoriteBusinessIds([]);
    }
    setUser(firebaseUser ? {
      ...EMPTY_USER_PROFILE,
      id: firebaseUser.uid,
      firstName: firebaseUser.displayName?.split(' ')[0] ?? '',
      lastName: firebaseUser.displayName?.split(' ').slice(1).join(' ') ?? '',
      email: firebaseUser.email ?? '',
      emailVerified: firebaseUser.emailVerified,
    } : EMPTY_USER_PROFILE);
    });
    return () => { stopNotifications?.(); stopFavorites?.(); stopAuth(); };
  }, []);

  React.useEffect(() => {
    if (!authReady) return;
    if (!isAuthenticated || !user.id) return;
    let cancelled = false;
    void listOwnedBusinesses(user.id).then((records) => {
      if (cancelled) return;
      setOwnedBusinesses(records);
      setActiveBusinessId((current) => records.some((item) => item.businessId === current && isBusinessConfigured(item)) ? current : records.find(isBusinessConfigured)?.businessId ?? '');
    }).catch((error: unknown) => {
      if (!cancelled) setBusinessesError(error instanceof Error ? error.message : 'No se pudieron consultar los negocios.');
    }).finally(() => { if (!cancelled) setBusinessesLoading(false); });
    return () => { cancelled = true; };
  }, [authReady, isAuthenticated, user.id]);

  const refreshOwnedBusinesses = React.useCallback(async () => {
    if (!user.id) return [];
    const records = await listOwnedBusinesses(user.id);
    setOwnedBusinesses(records);
    setActiveBusinessId((current) => records.some((item) => item.businessId === current && isBusinessConfigured(item)) ? current : records.find(isBusinessConfigured)?.businessId ?? '');
    return records;
  }, [user.id]);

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
      contact: CustomerContactInfo;
      idempotencyKey: string;
    }) => {
      const result = await createMarketplaceOrders({
        items: cartItems.map((item) => ({ productId: item.productId, quantity: item.quantity, selectedVariants: item.selectedVariants })),
        contact: params.contact,
        idempotencyKey: params.idempotencyKey,
      });
      setOrders((prev) => [...result.data, ...prev.filter((order) => !result.data.some((created) => created.id === order.id))]);
      if (!result.duplicate) setCartItems([]);
      return { orders: result.data, isDuplicate: result.duplicate === true };
    },
    [cartItems]
  );

  const logoutUser = React.useCallback(async () => {
    await signOutUser();
  }, []);

  const updateUserProfile = React.useCallback((updates: Partial<DemoUser>) => {
    setUser((prev) => ({ ...prev, ...updates }));
  }, []);

  const markAllNotificationsRead = React.useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    void Promise.all(notifications.filter((item) => !item.read).map((item) => markNotificationRead(item.id).catch(() => undefined)));
  }, [notifications]);

  const toggleNotificationRead = React.useCallback((id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: !n.read } : n))
    );
    const current = notifications.find((item) => item.id === id);
    if (current) void markNotificationRead(id, !current.read).catch(() => undefined);
  }, [notifications]);

  const toggleFavoriteBusiness = React.useCallback(async (businessId: string) => {
    if (!user.id || !user.emailVerified) throw new Error('Inicia sesión y verifica tu correo para guardar favoritos.');
    await setFavoriteBusiness(user.id, businessId, !favoriteBusinessIds.includes(businessId));
  }, [user.id, user.emailVerified, favoriteBusinessIds]);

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

  const setActiveBusiness = React.useCallback((businessId: string) => {
    if (!ownedBusinesses.some((business) => business.businessId === businessId && isBusinessConfigured(business))) return;
    if (activeBusinessId === businessId) return;
    setTransactions([]); setPosProducts([]); setPosHistory([]);
    setActiveBusinessId(businessId);
  }, [ownedBusinesses, activeBusinessId]);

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
    authReady,
    logoutUser,
    updateUserProfile,
    notifications,
    markAllNotificationsRead,
    toggleNotificationRead,
    businesses,
    directoryLoading,
    directoryError,
    refreshPublicBusinesses,
    ownedBusinesses,
    activeBusiness: ownedBusinesses.find((business) => business.businessId === activeBusinessId),
    businessesLoading,
    businessesError,
    setActiveBusiness,
    refreshOwnedBusinesses,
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
