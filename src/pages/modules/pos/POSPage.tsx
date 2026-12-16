import React from "react";
import QRCode from "qrcode";
import {
  Search,
  Plus,
  Minus,
  Trash2,
  Banknote,
  ShoppingBag,
  Package,
  History,
  AlertTriangle,
  Printer,
} from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  MediaImage,
  Modal,
  Select,
  Table,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Tabs,
  useToast,
} from "../../../components/ui";
import { useApp } from "../../../store/AppContext";
import { COLLECTIONS } from "../../../services/firestore/collections";
import {
  adjustInventoryStock,
  createInventoryProduct,
  listBusinessRecords,
} from "../../../services/firestore/businessSystems";
import {
  createPosSale,
  getPosSale,
  listPosSales,
  reversePosSale,
  submitPosRefundEvidence,
  type PosPaymentMethod,
  type PosSale,
} from "../../../services/pos/POSService";
import type { POSCartItem, POSProduct } from "../../../types";
import { formatMXN } from "../../../utils/format";
import { ProductListPrint } from "./ProductListPrint";
import {
  createPeyQr,
  getPeyPayment,
  getPeyAccount,
  type PeyPaymentView,
} from "../../../services/payments/PeyPaymentsService";
import {
  PosPwaControls,
  type PosConnectionStatus,
} from "../../../components/pwa/PosPwaControls";

const POS_CATEGORIES = [
  "Todos",
  "Bebidas",
  "Alimentos",
  "Panadería",
  "Grano y Retail",
] as const;

type POSTab = "pos" | "inventory" | "history";
type CheckoutStep = "cart" | "method" | "manual_counter" | "pey_qr";

interface ProductRecord {
  id: string;
  sku?: string;
  name?: string;
  category?: string;
  unitPrice?: number;
  price?: number | string;
  stock?: number;
  reservedStock?: number;
  minStock?: number;
  status?: string;
  available?: boolean;
  active?: boolean;
  image?: string;
  images?: { publicUrl?: string }[];
  archived?: boolean;
}

function mapProduct(record: ProductRecord): POSProduct {
  const price = Number(record.unitPrice ?? record.price ?? 0);
  return {
    id: record.id,
    sku: record.sku ?? record.id,
    name: record.name ?? "Producto sin nombre",
    category: record.category ?? "General",
    price,
    stock: Math.max(
      0,
      Number(record.stock ?? 0) - Number(record.reservedStock ?? 0),
    ),
    minStock: Number(record.minStock ?? 0),
    active:
      record.archived !== true &&
      record.available !== false &&
      record.active !== false &&
      record.status !== "archived",
    image: record.image ?? record.images?.[0]?.publicUrl ?? "",
  };
}

function PeyQrPreview({ payload }: { payload: string }) {
  const [src, setSrc] = React.useState("");
  React.useEffect(() => {
    let cancelled = false;
    void QRCode.toDataURL(payload, {
      errorCorrectionLevel: "M",
      margin: 2,
      width: 280,
    }).then((url) => {
      if (!cancelled) setSrc(url);
    });
    return () => {
      cancelled = true;
    };
  }, [payload]);
  return src ? (
    <img
      src={src}
      alt="Código QR CoDi de Pey"
      className="mx-auto w-64 h-64 rounded-xl border border-border bg-white p-2"
    />
  ) : (
    <div className="mx-auto w-64 h-64 rounded-xl border border-border grid place-items-center text-sm text-ink-muted">
      Preparando QR…
    </div>
  );
}

function describeFailure(source: string, error: unknown) {
  const detail =
    error instanceof Error ? error.message : "Error de conexión desconocido.";
  const metadata =
    typeof error === "object" && error !== null
      ? (error as { code?: unknown; status?: unknown })
      : undefined;
  const code = typeof metadata?.code === "string" ? ` [${metadata.code}]` : "";
  const status =
    typeof metadata?.status === "number" ? ` HTTP ${metadata.status}` : "";
  return `${source}${status}${code}: ${detail}`;
}

const POSPage = () => {
  const { activeBusiness } = useApp();
  const activeBusinessIdRef = React.useRef(activeBusiness?.businessId);
  const { showToast } = useToast();

  const [posProducts, setPosProducts] = React.useState<POSProduct[]>([]);
  const [posHistory, setPosHistory] = React.useState<PosSale[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [isOnline, setIsOnline] = React.useState(() => navigator.onLine);
  const [connectionStatus, setConnectionStatus] =
    React.useState<PosConnectionStatus>(() =>
      navigator.onLine ? "online" : "offline",
    );
  const [loadError, setLoadError] = React.useState("");
  const [isSaving, setIsSaving] = React.useState(false);
  const [historyStartDate, setHistoryStartDate] = React.useState("");
  const [historyEndDate, setHistoryEndDate] = React.useState("");
  const [detailSale, setDetailSale] = React.useState<
    (PosSale & { events?: Record<string, unknown>[] }) | null
  >(null);
  const [isLoadingDetail, setIsLoadingDetail] = React.useState(false);
  const [idempotencyKey, setIdempotencyKey] = React.useState("");
  const [paymentMethod, setPaymentMethod] =
    React.useState<PosPaymentMethod>("cash");
  const [paymentReceivedConfirmed, setPaymentReceivedConfirmed] =
    React.useState(false);
  const [peyQrAvailability, setPeyQrAvailability] = React.useState<{
    businessId: string;
    enabled: boolean;
  } | null>(null);
  const [peyPayment, setPeyPayment] = React.useState<PeyPaymentView | null>(
    null,
  );
  const [confirmedPeySale, setConfirmedPeySale] =
    React.useState<PeyPaymentView | null>(null);
  const [peyQrError, setPeyQrError] = React.useState("");
  const peyQrEnabled = Boolean(
    peyQrAvailability &&
    peyQrAvailability.businessId === activeBusiness?.businessId &&
    peyQrAvailability.enabled,
  );

  const [activeTab, setActiveTab] = React.useState<POSTab>("pos");
  const [search, setSearch] = React.useState("");
  const [selectedCategory, setSelectedCategory] =
    React.useState<string>("Todos");
  const [cart, setCart] = React.useState<POSCartItem[]>([]);
  const [discountPct, setDiscountPct] = React.useState<number>(0);
  const [checkoutStep, setCheckoutStep] = React.useState<CheckoutStep>("cart");
  const [currentFolio, setCurrentFolio] = React.useState<string>("");
  const [isMobileCartOpen, setIsMobileCartOpen] = React.useState(false);

  // Add Product Modal state
  const [isProductModalOpen, setIsProductModalOpen] = React.useState(false);
  const [isProductPrintOpen, setIsProductPrintOpen] = React.useState(false);
  const [productPrintGeneratedAt, setProductPrintGeneratedAt] = React.useState(
    () => new Date(),
  );
  const [newSku, setNewSku] = React.useState("");
  const [newName, setNewName] = React.useState("");
  const [newCategory, setNewCategory] =
    React.useState<POSProduct["category"]>("Bebidas");
  const [newPrice, setNewPrice] = React.useState("");
  const [newStock, setNewStock] = React.useState("");
  const [newMinStock, setNewMinStock] = React.useState("");

  React.useLayoutEffect(() => {
    activeBusinessIdRef.current = activeBusiness?.businessId;
  }, [activeBusiness?.businessId]);

  React.useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      setConnectionStatus("reconnecting");
    };
    const onOffline = () => {
      setIsOnline(false);
      setConnectionStatus("offline");
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const loadProducts = React.useCallback(async () => {
    if (!activeBusiness) return [];
    const products = await listBusinessRecords<ProductRecord>(
      COLLECTIONS.products,
      activeBusiness.businessId,
      200,
    );
    return products
      .filter((product) => product.archived !== true)
      .map(mapProduct);
  }, [activeBusiness]);

  const loadSales = React.useCallback(async () => {
    if (!activeBusiness) return [];
    const response = await listPosSales(activeBusiness.businessId, {
      startDate: historyStartDate || undefined,
      endDate: historyEndDate || undefined,
      limit: 100,
    });
    return response.data;
  }, [activeBusiness, historyStartDate, historyEndDate]);

  const refreshPosData = React.useCallback(
    async (isCurrent: () => boolean = () => true) => {
      const [productsResult, salesResult] = await Promise.allSettled([
        loadProducts(),
        loadSales(),
      ]);
      if (!isCurrent()) return [];
      const errors: string[] = [];
      if (productsResult.status === "fulfilled")
        setPosProducts(productsResult.value);
      else {
        setPosProducts([]);
        errors.push(
          describeFailure(
            "Productos (Firestore Web SDK)",
            productsResult.reason,
          ),
        );
      }
      if (salesResult.status === "fulfilled") setPosHistory(salesResult.value);
      else {
        setPosHistory([]);
        errors.push(
          describeFailure("Historial (Worker → Firestore)", salesResult.reason),
        );
      }
      setLoadError(errors.join(" · "));
      return errors;
    },
    [loadProducts, loadSales],
  );

  const finishConfirmedPeySale = React.useCallback(
    (payment: PeyPaymentView) => {
      const businessId = payment.businessId;

      if (payment.status === "paid") {
        setConfirmedPeySale(payment);
      } else {
        showToast({
          variant: "warning",
          title: "Pago excedente por conciliar",
          description:
            "El pago superó el total esperado. Revisa la transacción en Pagos.",
        });
      }

      setCart([]);
      setDiscountPct(0);
      setIdempotencyKey("");
      setCheckoutStep("cart");
      setPeyPayment(null);
      setPaymentReceivedConfirmed(false);
      setIsMobileCartOpen(false);

      void refreshPosData(() => activeBusinessIdRef.current === businessId);
    },
    [refreshPosData, showToast],
  );

  React.useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      setIsLoading(true);
      setLoadError("");
      setPosProducts([]);
      setPosHistory([]);
      if (!isOnline) {
        setLoadError(
          "Sin conexión: el catálogo y el historial no se muestran porque podrían estar desactualizados.",
        );
        setIsLoading(false);
        return;
      }
      if (!activeBusiness) {
        setConnectionStatus("online");
        setIsLoading(false);
        return;
      }
      try {
        const errors = await refreshPosData(() => !cancelled);
        if (!cancelled) setConnectionStatus(errors.length ? "error" : "online");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    void refresh();
    return () => {
      cancelled = true;
    };
  }, [activeBusiness, refreshPosData, isOnline]);

  React.useEffect(() => {
    let cancelled = false;
    const businessId = activeBusiness?.businessId;
    if (!businessId) return;
    void getPeyAccount(businessId)
      .then(({ data }) => {
        if (!cancelled)
          setPeyQrAvailability({
            businessId,
            enabled:
              data.testAuthorization?.qr === true ||
              (data.codiStatus === "ACTIVE" && data.enabledMethods.codiQr),
          });
      })
      .catch(() => {
        if (!cancelled) setPeyQrAvailability({ businessId, enabled: false });
      });
    return () => {
      cancelled = true;
    };
  }, [activeBusiness?.businessId]);

  React.useEffect(() => {
    const businessId = activeBusiness?.businessId;
    const paymentId = peyPayment?.paymentId;
    const paymentStatus = peyPayment?.status;
    if (
      !businessId ||
      !paymentId ||
      !paymentStatus ||
      !["pending", "processing", "partially_paid"].includes(paymentStatus)
    )
      return;
    let cancelled = false;
    const poll = async () => {
      try {
        const response = await getPeyPayment(businessId, paymentId);
        if (!cancelled) {
          setPeyPayment(response.data);
          if (
            ["paid", "overpaid"].includes(response.data.status) &&
            response.data.saleId
          ) {
            finishConfirmedPeySale(response.data);
          }
        }
      } catch {
        /* A missed status read does not change or imply the payment state. */
      }
    };
    const timer = window.setInterval(() => {
      void poll();
    }, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [
    activeBusiness?.businessId,
    peyPayment?.paymentId,
    peyPayment?.status,
    finishConfirmedPeySale,
  ]);

  const filteredProducts = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return posProducts.filter((p) => {
      const matchesCat =
        selectedCategory === "Todos" || p.category === selectedCategory;
      const matchesQuery =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q);
      return matchesCat && matchesQuery;
    });
  }, [posProducts, selectedCategory, search]);

  const addToCart = (product: POSProduct) => {
    if (product.stock <= 0) {
      showToast({
        variant: "warning",
        title: "Sin existencias",
        description: `${product.name} no tiene inventario disponible.`,
      });
      return;
    }
    setCart((prev) => {
      const existing = prev.find((item) => item.id === product.id);
      if (existing) {
        if (existing.qty >= product.stock) {
          showToast({
            variant: "warning",
            title: "Tope de inventario",
            description: `Solo hay ${product.stock} unidades registradas de ${product.name}.`,
          });
          return prev;
        }
        return prev.map((item) =>
          item.id === product.id ? { ...item, qty: item.qty + 1 } : item,
        );
      }
      return [...prev, { ...product, qty: 1 }];
    });
  };

  const updateQty = (id: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.id !== id) return item;
          const nextQty = item.qty + delta;
          if (nextQty <= 0) return null;
          if (nextQty > item.stock) return item;
          return { ...item, qty: nextQty };
        })
        .filter((item): item is POSCartItem => item !== null),
    );
  };

  const removeFromCart = (id: string) => {
    setCart((prev) => prev.filter((item) => item.id !== id));
  };

  // Recalculate totals strictly against active posProducts prices
  const verifiedCart = cart.map((line) => {
    const authoritative = posProducts.find((p) => p.id === line.id);
    const unitPrice = authoritative ? authoritative.price : line.price;
    return { ...line, price: unitPrice };
  });

  const grossSubtotal = verifiedCart.reduce(
    (sum, item) => sum + item.price * item.qty,
    0,
  );
  const discountAmount = Number(
    ((grossSubtotal * discountPct) / 100).toFixed(2),
  );
  const total = Math.max(
    0,
    Number((grossSubtotal - discountAmount).toFixed(2)),
  );
  const subtotalNeto = Number((total / 1.16).toFixed(2));
  const ivaAmount = Number((total - subtotalNeto).toFixed(2));
  const totalItems = verifiedCart.reduce((sum, item) => sum + item.qty, 0);

  const operational = isOnline && connectionStatus === "online";

  const retryConnection = async () => {
    setConnectionStatus("reconnecting");
    setIsLoading(true);
    const errors = await refreshPosData();
    setConnectionStatus(errors.length ? "error" : "online");
    setIsLoading(false);
  };

  const startCheckout = () => {
    if (!operational) {
      showToast({
        variant: "warning",
        title: "Sin conexión",
        description:
          "Conéctate para validar existencias y completar una venta.",
      });
      return;
    }
    setCurrentFolio("Se asignará al guardar");
    setIdempotencyKey(crypto.randomUUID());
    setCheckoutStep("method");
  };

  const saveManualCounterRecord = async () => {
    if (
      !operational ||
      !activeBusiness ||
      !idempotencyKey ||
      cart.length === 0 ||
      isSaving ||
      !paymentReceivedConfirmed
    )
      return;
    const businessId = activeBusiness.businessId;
    setIsSaving(true);
    let savedSale: PosSale;
    let wasDuplicate: boolean;
    try {
      const response = await createPosSale(
        activeBusiness.businessId,
        idempotencyKey,
        {
          items: cart.map((item) => ({
            productId: item.id,
            quantity: item.qty,
          })),
          discountPercent: discountPct,
          paymentMethod,
        },
      );
      savedSale = response.data;
      wasDuplicate = Boolean(response.duplicate);
    } catch (error) {
      showToast({
        variant: "danger",
        title: "No se pudo guardar la venta",
        description:
          error instanceof Error
            ? error.message
            : "Comprueba tu conexión e inténtalo de nuevo.",
      });
      setIsSaving(false);
      return;
    }
    setCurrentFolio(savedSale.folio);
    setCart([]);
    setDiscountPct(0);
    setIdempotencyKey("");
    setPaymentReceivedConfirmed(false);
    setCheckoutStep("cart");
    setIsMobileCartOpen(false);
    showToast({
      variant: wasDuplicate ? "info" : "success",
      title: wasDuplicate ? "Venta ya registrada" : "Venta guardada",
      description: `Folio ${savedSale.folio} · ${formatMXN(savedSale.total)}.`,
    });
    try {
      const errors = await refreshPosData(
        () => activeBusinessIdRef.current === businessId,
      );
      if (errors.length)
        showToast({
          variant: "warning",
          title: "Venta guardada; hubo errores al actualizar",
          description: errors.join(" · "),
        });
    } finally {
      setIsSaving(false);
    }
  };

  const createQrCharge = async () => {
    if (
      !operational ||
      !activeBusiness ||
      !idempotencyKey ||
      !cart.length ||
      isSaving ||
      !peyQrEnabled
    )
      return;
    setIsSaving(true);
    setPeyQrError("");
    try {
      const response = await createPeyQr(
        activeBusiness.businessId,
        idempotencyKey,
        {
          items: cart.map((item) => ({
            productId: item.id,
            quantity: item.qty,
          })),
          discountPercent: discountPct,
        },
      );
      setPeyPayment(response.data);
      if (
        ["paid", "overpaid"].includes(response.data.status) &&
        response.data.saleId
      )
        finishConfirmedPeySale(response.data);
      else setCheckoutStep("pey_qr");
    } catch (error) {
      setPeyQrError(
        error instanceof Error
          ? error.message
          : "Pey no pudo preparar el cobro.",
      );
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "PEY_QR_CREATE_FAILED"
      )
        setIdempotencyKey(crypto.randomUUID());
    } finally {
      setIsSaving(false);
    }
  };

  const handleStockAdjustment = async (
    product: POSProduct,
    quantityDelta: number,
  ) => {
    if (!operational || !activeBusiness) return;
    const businessId = activeBusiness.businessId;
    try {
      await adjustInventoryStock({
        businessId: activeBusiness.businessId,
        productId: product.id,
        quantityDelta,
        reason:
          quantityDelta > 0
            ? "Ajuste manual desde el POS"
            : "Salida manual desde el POS",
      });
      const errors = await refreshPosData(
        () => activeBusinessIdRef.current === businessId,
      );
      if (errors.length)
        showToast({
          variant: "warning",
          title: "Ajuste guardado; hubo errores al actualizar",
          description: errors.join(" · "),
        });
    } catch (error) {
      showToast({
        variant: "danger",
        title: "No se pudo ajustar el inventario",
        description:
          error instanceof Error
            ? error.message
            : "Comprueba la conexión e inténtalo de nuevo.",
      });
    }
  };

  const handleReverseSale = async (
    sale: PosSale,
    action: "cancel" | "refund",
  ) => {
    if (!operational || !activeBusiness) return;
    const businessId = activeBusiness.businessId;
    if (
      action === "cancel" &&
      !window.confirm(
        "Esto registrará una reversa comercial y repondrá el inventario. El cobro original permanecerá como pagado y no se hará una devolución de dinero. ¿Continuar?",
      )
    )
      return;
    const reason = window.prompt(
      action === "cancel"
        ? "Motivo de cancelación comercial (mínimo 5 caracteres):"
        : "Motivo de devolución comercial (mínimo 5 caracteres):",
    );
    if (!reason) return;
    const answer =
      action === "refund"
        ? window.prompt(
            "Medio previsto para solicitar la devolución: cash o external_terminal",
          )
        : null;
    const refundMethod: PosPaymentMethod | undefined =
      answer === "cash" || answer === "external_terminal" ? answer : undefined;
    if (action === "refund" && !refundMethod) {
      showToast({
        variant: "warning",
        title: "Método de devolución inválido",
        description: "Usa cash o external_terminal.",
      });
      return;
    }
    if (
      action === "refund" &&
      !window.confirm(
        "Se registrará una solicitud de devolución y se repondrá el inventario. Esto no confirma que el dinero haya sido devuelto. ¿Continuar?",
      )
    )
      return;
    try {
      await reversePosSale(
        activeBusiness.businessId,
        sale.saleId,
        action,
        reason,
        refundMethod,
      );
      const errors = await refreshPosData(
        () => activeBusinessIdRef.current === businessId,
      );
      if (errors.length)
        showToast({
          variant: "warning",
          title: "Operación guardada; hubo errores al actualizar",
          description: errors.join(" · "),
        });
      showToast({
        variant: "success",
        title:
          action === "cancel"
            ? "Reversa comercial registrada"
            : "Solicitud de devolución registrada",
        description:
          "La venta y el pago originales permanecen en el historial; el inventario fue actualizado.",
      });
    } catch (error) {
      showToast({
        variant: "danger",
        title: "No se pudo completar la operación",
        description:
          error instanceof Error ? error.message : "Comprueba la conexión.",
      });
    }
  };

  const handleRefundEvidence = async (sale: PosSale) => {
    if (!operational || !activeBusiness) return;
    const externalReference = window
      .prompt("Referencia externa de la devolución realizada:")
      ?.trim();
    if (!externalReference) return;
    const amount = Number(
      window.prompt(
        `Importe devuelto (MXN). Esperado: ${formatMXN((sale.refundAmountMinor ?? Math.round(sale.total * 100)) / 100)}`,
      ),
    );
    if (!Number.isFinite(amount) || amount <= 0) return;
    try {
      await submitPosRefundEvidence(
        activeBusiness.businessId,
        sale.saleId,
        amount,
        externalReference,
      );
      await refreshPosData(
        () => activeBusinessIdRef.current === activeBusiness.businessId,
      );
      showToast({
        variant: "success",
        title: "Evidencia registrada",
        description:
          "Quedó pendiente de verificación; el sistema no confirma el reembolso bancario.",
      });
    } catch (error) {
      showToast({
        variant: "danger",
        title: "No se pudo registrar la evidencia",
        description:
          error instanceof Error ? error.message : "Comprueba la conexión.",
      });
    }
  };

  const handleViewSale = async (sale: PosSale) => {
    if (!operational || !activeBusiness) return;
    setIsLoadingDetail(true);
    try {
      const result = await getPosSale(activeBusiness.businessId, sale.saleId);
      if (activeBusinessIdRef.current === sale.businessId)
        setDetailSale(result.data);
    } catch (error) {
      showToast({
        variant: "danger",
        title: "No se pudo cargar el detalle",
        description:
          error instanceof Error ? error.message : "Comprueba la conexión.",
      });
    } finally {
      setIsLoadingDetail(false);
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!operational || !activeBusiness) return;
    const businessId = activeBusiness.businessId;
    const price = Number(newPrice);
    const stock = Number(newStock);
    const minStock = Number(newMinStock);
    if (
      !newName.trim() ||
      !Number.isFinite(price) ||
      price <= 0 ||
      !Number.isInteger(stock) ||
      stock < 0 ||
      !Number.isInteger(minStock) ||
      minStock < 0
    ) {
      showToast({
        variant: "danger",
        title: "Datos inválidos",
        description:
          "Ingresa un nombre, precio válido y existencias enteras no negativas.",
      });
      return;
    }

    try {
      const productId = await createInventoryProduct(
        activeBusiness.businessId,
        {
          sku: newSku.trim(),
          name: newName.trim(),
          category: newCategory,
          unitPrice: price,
          minStock,
          available: true,
        },
      );
      if (stock > 0)
        await adjustInventoryStock({
          businessId: activeBusiness.businessId,
          productId,
          quantityDelta: stock,
          reason: "Existencia inicial al registrar el producto en el POS",
        });
      const errors = await refreshPosData(
        () => activeBusinessIdRef.current === businessId,
      );
      if (errors.length)
        showToast({
          variant: "warning",
          title: "Producto guardado; hubo errores al actualizar",
          description: errors.join(" · "),
        });
    } catch (error) {
      showToast({
        variant: "danger",
        title: "No se pudo guardar el producto",
        description:
          error instanceof Error ? error.message : "Comprueba tu conexión.",
      });
      return;
    }

    setIsProductModalOpen(false);
    setNewSku("");
    setNewName("");
    setNewPrice("");
    setNewStock("");
    setNewMinStock("");
    showToast({
      variant: "success",
      title: "Producto agregado al catálogo POS",
      description: `${newName.trim()} ya está disponible en el mostrador.`,
    });
  };

  const renderCartPanel = () => (
    <Card padding="none" className="flex flex-col h-full overflow-hidden">
      <div className="px-5 py-4 bg-rail text-rail-fg border-b border-rail-border flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <ShoppingBag className="w-4 h-4 text-cyan" />
          <div>
            <h2 className="font-display text-sm font-bold">
              Orden de mostrador
            </h2>
            <p className="text-[11px] text-rail-muted">
              {checkoutStep === "cart"
                ? "Agrega productos del catálogo"
                : `Folio ${currentFolio}`}
            </p>
          </div>
        </div>
        <Badge
          variant="neutral"
          className="bg-white/10 text-rail-fg border-rail-border"
        >
          {totalItems} art.
        </Badge>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {checkoutStep === "cart" && (
          <>
            {verifiedCart.length === 0 ? (
              <div className="py-12 text-center space-y-2 text-ink-muted">
                <ShoppingBag className="w-8 h-8 mx-auto text-ink-subtle" />
                <p className="text-sm font-medium text-ink">
                  Tu orden está vacía
                </p>
                <p className="text-xs">
                  Selecciona artículos de tu catálogo para iniciar una venta
                  presencial.
                </p>
              </div>
            ) : (
              verifiedCart.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-3 p-2.5 rounded-xl bg-canvas border border-border"
                >
                  <div className="w-12 h-12 rounded-lg overflow-hidden bg-surface-subtle shrink-0">
                    <MediaImage
                      src={item.image}
                      alt={item.name}
                      fallbackLabel={item.sku}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-semibold text-ink truncate">
                      {item.name}
                    </div>
                    <div className="text-xs text-ink-muted tabular-nums">
                      {formatMXN(item.price)} c/u
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateQty(item.id, -1)}
                      aria-label={`Disminuir cantidad de ${item.name}`}
                      className="w-8 h-8 rounded-lg bg-surface border border-border flex items-center justify-center hover:bg-surface-subtle cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-6 text-center text-xs font-bold tabular-nums">
                      {item.qty}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateQty(item.id, 1)}
                      aria-label={`Aumentar cantidad de ${item.name}`}
                      className="w-8 h-8 rounded-lg bg-surface border border-border flex items-center justify-center hover:bg-surface-subtle cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeFromCart(item.id)}
                      aria-label={`Quitar ${item.name}`}
                      className="w-8 h-8 rounded-lg text-ink-muted hover:text-danger flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </>
        )}

        {checkoutStep === "method" && (
          <div className="space-y-3">
            {peyQrEnabled ? (
              <button
                type="button"
                disabled={!operational || isSaving}
                onClick={() => void createQrCharge()}
                className="w-full p-4 rounded-xl border border-brand/40 bg-brand/5 hover:bg-brand/10 text-left flex items-start gap-3 transition-colors disabled:opacity-60 cursor-pointer"
              >
                <div className="w-10 h-10 rounded-lg bg-brand text-white flex items-center justify-center shrink-0">
                  <Banknote className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-bold text-ink">
                    Cobrar con QR CoDi de Pey
                  </div>
                  <div className="text-xs text-ink-muted mt-0.5">
                    El Worker validará catálogo e inventario y esperará
                    confirmación firmada de Pey.
                  </div>
                </div>
              </button>
            ) : (
              <Alert variant="info" title="QR de Pey no habilitado">
                Para cobrar por CoDi, la cuenta del negocio debe estar aprobada
                por Pey y CoDi activado en Configuración de pagos.
              </Alert>
            )}
            {peyQrError && (
              <Alert variant="danger" title="No se pudo crear el cobro">
                {peyQrError}
              </Alert>
            )}

            <button
              type="button"
              disabled={!operational}
              onClick={() => setCheckoutStep("manual_counter")}
              className="w-full p-4 rounded-xl border border-border bg-canvas hover:border-brand text-left flex items-start gap-3 transition-colors cursor-pointer"
            >
              <div className="w-10 h-10 rounded-lg bg-surface-subtle text-ink flex items-center justify-center shrink-0">
                <Banknote className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-ink">
                  Registrar cobro recibido
                </div>
                <div className="text-xs text-ink-muted mt-0.5">
                  Elige efectivo o una terminal bancaria externa que ya haya
                  confirmado el cobro.
                </div>
              </div>
            </button>
          </div>
        )}

        {checkoutStep === "pey_qr" && peyPayment && (
          <div className="space-y-4 text-center">
            <Badge
              variant={
                peyPayment.status === "paid"
                  ? "success"
                  : peyPayment.status === "overpaid"
                    ? "warning"
                    : "neutral"
              }
            >
              {peyPayment.status === "paid"
                ? "Pago confirmado"
                : peyPayment.status === "overpaid"
                  ? "Pago excedente por conciliar"
                  : peyPayment.status === "partially_paid"
                    ? "Pago parcial recibido"
                    : peyPayment.status === "expired"
                      ? "Solicitud expirada"
                      : "Esperando pago de CoDi"}
            </Badge>
            {peyPayment.qrPayload ? (
              <PeyQrPreview
                key={peyPayment.paymentId}
                payload={peyPayment.qrPayload}
              />
            ) : (
              <div className="mx-auto w-64 h-64 rounded-xl border border-border grid place-items-center text-sm text-ink-muted">
                {peyQrError || "El Worker no devolvió un QR consultable."}
              </div>
            )}
            <div className="text-2xl font-bold text-ink tabular-nums">
              {formatMXN(peyPayment.expectedAmountMinor / 100)}
            </div>
            <div className="text-xs text-ink-muted">
              Referencia:{" "}
              <span className="font-mono">
                {peyPayment.providerReference || peyPayment.paymentId}
              </span>
            </div>
            {peyPayment.expiresAt && (
              <div className="text-xs text-ink-muted">
                Vence:{" "}
                {new Date(peyPayment.expiresAt).toLocaleTimeString("es-MX")}
              </div>
            )}
            {peyPayment.fulfillmentStatus === "inventory_conflict" && (
              <Alert
                variant="danger"
                title="Pago recibido; venta requiere conciliación"
              >
                Pey confirmó los fondos, pero el inventario cambió antes de
                completar la venta. No vuelvas a cobrar este pedido. Revisa
                Pagos y resuelve el surtido con el cliente.
              </Alert>
            )}
            {peyPayment.status === "partially_paid" && (
              <Alert variant="warning" title="Pago parcial recibido">
                Se recibieron {formatMXN(peyPayment.receivedAmountMinor / 100)}{" "}
                de {formatMXN(peyPayment.expectedAmountMinor / 100)}. El POS no
                ha completado la venta.
              </Alert>
            )}
            <Alert variant="info" title="Confirmación segura">
              La pantalla se actualizará cuando el Worker procese la
              notificación firmada de Pey. No marques la venta como pagada
              manualmente.
            </Alert>
            <div className="flex flex-col gap-2">
              <Button
                variant="outline"
                disabled={["paid", "overpaid"].includes(peyPayment.status)}
                onClick={() => setCheckoutStep("method")}
              >
                Volver a métodos de cobro
              </Button>
              {!["paid", "overpaid"].includes(peyPayment.status) && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setPeyPayment(null);
                    setPeyQrError("");
                    setCheckoutStep("cart");
                    setIdempotencyKey("");
                  }}
                >
                  Cerrar cobro
                </Button>
              )}
            </div>
          </div>
        )}

        {checkoutStep === "manual_counter" && (
          <div className="space-y-4">
            <Badge variant="neutral">Confirmación de cobro recibido</Badge>
            <Select
              label="Método de pago"
              value={paymentMethod}
              onChange={(event) => {
                setPaymentMethod(event.target.value as PosPaymentMethod);
                setPaymentReceivedConfirmed(false);
                if (idempotencyKey) setIdempotencyKey(crypto.randomUUID());
              }}
            >
              <option value="cash">Efectivo</option>
              <option value="external_terminal">
                Terminal bancaria externa
              </option>
            </Select>
            <div className="rounded-xl bg-canvas border border-border p-4 space-y-2 text-xs">
              <div className="font-semibold text-ink mb-2">
                Detalle de orden {currentFolio}
              </div>
              {verifiedCart.map((item) => (
                <div
                  key={item.id}
                  className="flex justify-between text-ink-muted"
                >
                  <span>
                    {item.qty}x {item.name}
                  </span>
                  <span className="tabular-nums text-ink">
                    {formatMXN(item.price * item.qty)}
                  </span>
                </div>
              ))}
            </div>
            <label className="flex items-start gap-2 text-xs text-ink-muted">
              <input
                type="checkbox"
                disabled={!operational}
                checked={paymentReceivedConfirmed}
                onChange={(event) =>
                  setPaymentReceivedConfirmed(event.target.checked)
                }
                className="mt-0.5 accent-brand"
              />
              Confirmo que ya recibí el importe indicado por el método
              seleccionado.
            </label>
            <div className="flex flex-col gap-2">
              <Button
                variant="brand"
                isLoading={isSaving}
                disabled={!operational || !paymentReceivedConfirmed}
                onClick={saveManualCounterRecord}
              >
                Confirmar cobro y registrar venta
              </Button>
              <Button
                variant="outline"
                onClick={() => setCheckoutStep("method")}
              >
                Regresar
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Totals & Checkout Footer */}
      <div className="p-4 border-t border-border bg-canvas/70 space-y-3 shrink-0">
        {checkoutStep === "cart" && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-ink-muted">Descuento aplicado</span>
            <div className="flex gap-1">
              {[0, 5, 10, 15].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setDiscountPct(pct)}
                  className={`px-2 py-1 rounded text-xs font-medium border cursor-pointer ${
                    discountPct === pct
                      ? "bg-primary text-primary-fg border-primary"
                      : "bg-surface text-ink-muted border-border hover:text-ink"
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-1.5 text-xs">
          <div className="flex justify-between text-ink-muted">
            <span>Subtotal (sin IVA)</span>
            <span className="tabular-nums">{formatMXN(subtotalNeto)}</span>
          </div>
          {discountAmount > 0 && (
            <div className="flex justify-between text-accent font-medium">
              <span>Descuento ({discountPct}%)</span>
              <span className="tabular-nums">-{formatMXN(discountAmount)}</span>
            </div>
          )}
          <div className="flex justify-between text-ink-muted">
            <span>IVA incluido (16%)</span>
            <span className="tabular-nums">{formatMXN(ivaAmount)}</span>
          </div>
          <div className="flex justify-between text-base font-bold text-ink pt-2 border-t border-border">
            <span>Total</span>
            <span className="tabular-nums">{formatMXN(total)}</span>
          </div>
        </div>

        {checkoutStep === "cart" ? (
          <Button
            variant="brand"
            size="lg"
            className="w-full"
            disabled={
              !operational ||
              verifiedCart.length === 0 ||
              isLoading ||
              Boolean(loadError)
            }
            onClick={startCheckout}
          >
            Continuar al cobro ({formatMXN(total)})
          </Button>
        ) : (
          checkoutStep === "method" && (
            <Button
              variant="outline"
              size="md"
              className="w-full"
              onClick={() => setCheckoutStep("cart")}
            >
              Editar productos del carrito
            </Button>
          )
        )}
      </div>
    </Card>
  );

  return (
    <>
      <style>{`
        @keyframes pey-success-check {
          from { stroke-dashoffset: 48; }
          to { stroke-dashoffset: 0; }
        }
        @keyframes pey-success-pop {
          0% { transform: scale(0.65); opacity: 0; }
          70% { transform: scale(1.08); opacity: 1; }
          100% { transform: scale(1); opacity: 1; }
        }
        @keyframes pey-success-ring {
          0% { transform: scale(0.75); opacity: 0.7; }
          100% { transform: scale(1.55); opacity: 0; }
        }
        .pey-success-check { stroke-dasharray: 48; stroke-dashoffset: 48; animation: pey-success-check 700ms ease-out 250ms forwards; }
        .pey-success-pop { animation: pey-success-pop 500ms cubic-bezier(.2,.8,.2,1) both; }
        .pey-success-ring { animation: pey-success-ring 1.2s ease-out infinite; }
        @media (prefers-reduced-motion: reduce) {
          .pey-success-check, .pey-success-pop, .pey-success-ring { animation: none !important; }
          .pey-success-check { stroke-dashoffset: 0; }
        }
      `}</style>

      {confirmedPeySale && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pey-success-title"
        >
          <div className="pey-success-pop w-full max-w-md overflow-hidden rounded-3xl bg-white p-8 text-center shadow-2xl dark:bg-neutral-900">
            <div className="relative mx-auto mb-7 flex h-32 w-32 items-center justify-center">
              <div className="pey-success-ring absolute inset-0 rounded-full bg-emerald-400/25" />
              <div className="relative flex h-28 w-28 items-center justify-center rounded-full bg-emerald-500 shadow-lg shadow-emerald-500/30">
                <svg
                  viewBox="0 0 52 52"
                  className="h-16 w-16 text-white"
                  aria-hidden="true"
                >
                  <path
                    d="M14 27 L23 36 L39 17"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    pathLength="48"
                    className="pey-success-check"
                  />
                </svg>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-600">
                Transacción exitosa
              </div>
              <h2
                id="pey-success-title"
                className="text-3xl font-extrabold text-emerald-600 sm:text-4xl"
              >
                ¡Pago recibido!
              </h2>
              <p className="text-sm text-ink-muted">
                Pey confirmó el pago y DigitalizandoMX registró la venta
                correctamente.
              </p>
            </div>

            <div className="my-8 rounded-2xl border border-emerald-200 bg-emerald-50 p-6 dark:border-emerald-800 dark:bg-emerald-950/40">
              <p className="text-sm font-medium text-emerald-700 dark:text-emerald-300">
                Importe recibido
              </p>
              <p className="mt-2 text-4xl font-extrabold tabular-nums text-emerald-600 sm:text-5xl">
                {formatMXN(confirmedPeySale.receivedAmountMinor / 100)}
              </p>
              <div className="mt-4 flex items-center justify-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                Pago confirmado por Pey
              </div>
            </div>

            <Button
              variant="brand"
              size="lg"
              className="w-full"
              onClick={() => setConfirmedPeySale(null)}
            >
              Nueva venta
            </Button>
            <p className="mt-4 text-xs text-ink-muted">
              Gracias por utilizar DigitalizandoMX.
            </p>
          </div>
        </div>
      )}

      <div className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink">
                Sistema Punto de Venta (POS)
              </h1>
              <Badge variant={loadError ? "danger" : "success"}>
                {loadError ? "Error de conexión" : "POS operativo"}
              </Badge>
            </div>
            <p className="text-sm text-ink-muted mt-1">
              Operaciones vinculadas a{" "}
              {activeBusiness?.name ?? "el negocio activo"}.
            </p>
          </div>

          <PosPwaControls compact status={connectionStatus} />

          <Tabs
            value={activeTab}
            onChange={setActiveTab}
            options={[
              {
                id: "pos",
                label: "Mostrador",
                icon: <ShoppingBag className="w-3.5 h-3.5" />,
              },
              {
                id: "inventory",
                label: "Productos e inventario",
                count: posProducts.length,
                icon: <Package className="w-3.5 h-3.5" />,
              },
              {
                id: "history",
                label: "Historial",
                count: posHistory.length,
                icon: <History className="w-3.5 h-3.5" />,
              },
            ]}
          />
        </div>

        {!isOnline && (
          <Alert variant="warning" title="POS sin conexión">
            El catálogo y el historial se ocultaron hasta reconectar. Puedes
            conservar el borrador del carrito mientras esta pestaña permanezca
            abierta, pero no se permiten ventas, cobros, cancelaciones ni
            ajustes de inventario sin conexión.
          </Alert>
        )}

        {loadError && (
          <Alert
            variant={isOnline ? "danger" : "warning"}
            title={
              isOnline
                ? "No se pudo cargar toda la información del POS"
                : "Datos actuales no disponibles"
            }
          >
            {loadError}
            {isOnline && (
              <Button
                variant="outline"
                size="sm"
                className="ml-3"
                onClick={() => {
                  void retryConnection();
                }}
              >
                Reintentar
              </Button>
            )}
          </Alert>
        )}
        {isLoading && (
          <Alert variant="info">
            Cargando productos, inventario e historial persistidos…
          </Alert>
        )}

        {/* TAB 1: Mostrador POS */}
        {activeTab === "pos" && (
          <div className="grid lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-7 xl:col-span-8 space-y-4">
              <Card padding="md" className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex-1">
                    <Input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Buscar producto o SKU..."
                      leftIcon={<Search className="w-4 h-4" />}
                      aria-label="Buscar producto POS"
                    />
                  </div>
                  <Button
                    variant="outline"
                    size="md"
                    leftIcon={<Plus className="w-4 h-4" />}
                    disabled={!operational}
                    onClick={() => setIsProductModalOpen(true)}
                  >
                    Nuevo producto
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {POS_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                        selectedCategory === cat
                          ? "bg-primary text-primary-fg border-primary"
                          : "bg-canvas text-ink-muted border-border hover:text-ink"
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </Card>

              {posProducts.length === 0 ? (
                <EmptyState
                  icon={<Package className="w-5 h-5" />}
                  title="Tu catálogo POS está vacío"
                  description="Agrega tus productos reales con precio y existencias para iniciar ventas en mostrador."
                  action={
                    <Button
                      variant="brand"
                      size="sm"
                      leftIcon={<Plus className="w-4 h-4" />}
                      disabled={!operational}
                      onClick={() => setIsProductModalOpen(true)}
                    >
                      Agregar primer producto
                    </Button>
                  }
                />
              ) : filteredProducts.length === 0 ? (
                <EmptyState
                  icon={<Package className="w-5 h-5" />}
                  title="No hay productos que coincidan"
                  description="Prueba con otro término de búsqueda o cambia la categoría."
                />
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4 pb-20 lg:pb-0">
                  {filteredProducts.map((product) => {
                    const lowStock = product.stock <= product.minStock;
                    const outOfStock = product.stock <= 0;
                    return (
                      <button
                        key={product.id}
                        type="button"
                        disabled={outOfStock}
                        onClick={() => addToCart(product)}
                        className="text-left bg-surface rounded-xl border border-border p-3 hover:border-brand active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex flex-col justify-between gap-2.5 min-h-[180px]"
                      >
                        <div>
                          <div className="aspect-[4/3] rounded-lg overflow-hidden bg-surface-subtle mb-2.5 relative">
                            <MediaImage
                              src={product.image}
                              alt={product.name}
                              fallbackLabel={product.sku}
                              className="w-full h-full object-cover"
                            />
                            {lowStock && (
                              <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-warning-soft text-warning text-[10px] font-semibold">
                                Stock: {product.stock}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-ink-subtle">
                            {product.sku}
                          </div>
                          <div className="text-xs sm:text-sm font-semibold text-ink line-clamp-2 mt-0.5">
                            {product.name}
                          </div>
                        </div>
                        <div className="flex items-center justify-between pt-1 border-t border-border">
                          <span className="font-display text-sm font-bold text-brand tabular-nums">
                            {formatMXN(product.price)}
                          </span>
                          <span className="text-[11px] text-ink-muted">
                            {outOfStock ? "Agotado" : `${product.stock} disp.`}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="hidden lg:block lg:col-span-5 xl:col-span-4 lg:sticky lg:top-4 lg:h-[calc(100vh-11rem)]">
              {renderCartPanel()}
            </div>

            <div className="lg:hidden fixed bottom-3 left-3 right-3 z-30">
              <button
                type="button"
                onClick={() => setIsMobileCartOpen(true)}
                className="w-full bg-rail text-rail-fg border border-rail-border rounded-xl px-4 py-3.5 shadow-lg flex items-center justify-between cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <ShoppingBag className="w-5 h-5 text-cyan" />
                  <span className="text-sm font-semibold">
                    Ver orden ({totalItems} artículos)
                  </span>
                </div>
                <span className="font-display text-base font-bold tabular-nums">
                  {formatMXN(total)}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* TAB 2: Products & Inventory */}
        {activeTab === "inventory" && (
          <Card padding="none">
            <div className="p-5 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-ink">
                  Catálogo e inventario del negocio
                </h2>
                <p className="text-xs text-ink-muted">
                  Administra tus productos, precios unitarios y existencias en
                  mostrador
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                leftIcon={<Printer className="w-4 h-4" />}
                onClick={() => {
                  setProductPrintGeneratedAt(new Date());
                  setIsProductPrintOpen(true);
                }}
                disabled={!operational || posProducts.length === 0}
              >
                Imprimir lista de productos
              </Button>
              <Button
                variant="brand"
                size="sm"
                leftIcon={<Plus className="w-4 h-4" />}
                onClick={() => setIsProductModalOpen(true)}
              >
                Agregar producto
              </Button>
            </div>

            {posProducts.length === 0 ? (
              <div className="p-8">
                <EmptyState
                  icon={<Package className="w-5 h-5" />}
                  title="Sin productos registrados en inventario"
                  description="Registra tu primer producto para empezar a operar en el POS."
                  action={
                    <Button
                      variant="brand"
                      size="sm"
                      disabled={!operational}
                      onClick={() => setIsProductModalOpen(true)}
                    >
                      Agregar producto
                    </Button>
                  }
                />
              </div>
            ) : (
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>SKU</TableHeaderCell>
                    <TableHeaderCell>Producto</TableHeaderCell>
                    <TableHeaderCell>Categoría</TableHeaderCell>
                    <TableHeaderCell>Precio</TableHeaderCell>
                    <TableHeaderCell>Existencias</TableHeaderCell>
                    <TableHeaderCell>Estado</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <tbody>
                  {posProducts.map((p) => {
                    const isLow = p.stock <= p.minStock;
                    return (
                      <TableRow key={p.id}>
                        <TableCell className="font-mono text-xs text-ink-muted">
                          {p.sku}
                        </TableCell>
                        <TableCell className="font-medium text-ink">
                          {p.name}
                        </TableCell>
                        <TableCell>
                          <Badge variant="neutral">{p.category}</Badge>
                        </TableCell>
                        <TableCell className="font-semibold tabular-nums">
                          {formatMXN(p.price)}
                        </TableCell>
                        <TableCell>
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={!operational}
                              onClick={() => handleStockAdjustment(p, -1)}
                              aria-label={`Restar inventario de ${p.name}`}
                              className="w-7 h-7 rounded border border-border hover:bg-surface-subtle flex items-center justify-center cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-8 text-center font-mono text-xs font-bold">
                              {p.stock}
                            </span>
                            <button
                              type="button"
                              disabled={!operational}
                              onClick={() => handleStockAdjustment(p, 1)}
                              aria-label={`Sumar inventario de ${p.name}`}
                              className="w-7 h-7 rounded border border-border hover:bg-surface-subtle flex items-center justify-center cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </TableCell>
                        <TableCell>
                          {isLow ? (
                            <Badge variant="warning">
                              <AlertTriangle className="w-3 h-3" />
                              Stock bajo (mín. {p.minStock})
                            </Badge>
                          ) : (
                            <Badge variant="success">Disponible</Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </tbody>
              </Table>
            )}
          </Card>
        )}

        {/* TAB 3: POS Sales History */}
        {activeTab === "history" && (
          <Card padding="none">
            <div className="p-5 border-b border-border">
              <h2 className="font-display text-base font-bold text-ink">
                Historial de ventas y solicitudes POS
              </h2>
              <p className="text-xs text-ink-muted">
                Ventas presenciales persistidas para el negocio activo.
              </p>
            </div>
            <div className="px-5 py-3 grid sm:grid-cols-2 gap-3 border-b border-border">
              <Input
                label="Desde"
                type="date"
                value={historyStartDate}
                onChange={(event) => setHistoryStartDate(event.target.value)}
              />
              <Input
                label="Hasta"
                type="date"
                value={historyEndDate}
                onChange={(event) => setHistoryEndDate(event.target.value)}
              />
            </div>
            {posHistory.length === 0 ? (
              <div className="p-8">
                <EmptyState
                  icon={<History className="w-5 h-5" />}
                  title="Aún no hay ventas registradas en el POS"
                  description="Las ventas confirmadas de este negocio aparecerán aquí y seguirán disponibles desde otros dispositivos."
                />
              </div>
            ) : (
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Folio</TableHeaderCell>
                    <TableHeaderCell>Fecha</TableHeaderCell>
                    <TableHeaderCell>Artículos</TableHeaderCell>
                    <TableHeaderCell>Pago / estado</TableHeaderCell>
                    <TableHeaderCell className="text-right">
                      Total
                    </TableHeaderCell>
                    <TableHeaderCell>Acciones</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <tbody>
                  {posHistory.map((item) => (
                    <TableRow key={item.saleId}>
                      <TableCell className="font-mono text-xs font-semibold">
                        {item.folio}
                      </TableCell>
                      <TableCell className="text-xs text-ink-muted">
                        {new Date(item.createdAt).toLocaleString("es-MX")}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {item.items.reduce(
                          (sum, line) => sum + line.quantity,
                          0,
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            item.status === "completed"
                              ? "success"
                              : item.status === "cancelled" ||
                                  item.status === "refunded"
                                ? "danger"
                                : "warning"
                          }
                        >
                          {item.paymentMethod === "cash"
                            ? "Efectivo"
                            : item.paymentMethod === "external_terminal"
                              ? "Terminal externa"
                              : "Pey QR"}{" "}
                          ·{" "}
                          {item.paymentStatus === "paid"
                            ? "Cobro original pagado"
                            : item.paymentStatus}
                          {item.commercialReversalStatus
                            ? item.commercialReversalStatus === "returned"
                              ? " · Devolución comercial"
                              : " · Cancelación comercial"
                            : ""}
                          {item.refundStatus === "requested"
                            ? " · Devolución solicitada"
                            : item.refundStatus === "evidence_submitted"
                              ? " · Evidencia sin verificar"
                              : ""}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">
                        {formatMXN(item.total)}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            isLoading={isLoadingDetail}
                            onClick={() => handleViewSale(item)}
                          >
                            Detalle
                          </Button>
                          {item.status === "completed" &&
                            !item.commercialReversalStatus && (
                              <>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    handleReverseSale(item, "cancel")
                                  }
                                >
                                  Reversa comercial
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    handleReverseSale(item, "refund")
                                  }
                                >
                                  Solicitar devolución
                                </Button>
                              </>
                            )}
                          {item.refundStatus === "requested" && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => void handleRefundEvidence(item)}
                            >
                              Registrar evidencia
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        )}

        {/* Mobile Cart Drawer Modal */}
        <Modal
          open={isMobileCartOpen}
          onClose={() => setIsMobileCartOpen(false)}
          title="Orden actual"
          size="md"
        >
          <div className="h-[70vh]">{renderCartPanel()}</div>
        </Modal>

        {/* New Product Modal */}
        <Modal
          open={isProductModalOpen}
          onClose={() => setIsProductModalOpen(false)}
          title="Nuevo producto en catálogo POS"
          description="Registra el producto con su precio unitario y existencias iniciales."
        >
          <form onSubmit={handleCreateProduct} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-3">
              <Input
                label="Código SKU"
                value={newSku}
                onChange={(e) => setNewSku(e.target.value)}
                placeholder="Ej. BEB-010"
              />
              <Select
                label="Categoría"
                value={newCategory}
                onChange={(e) =>
                  setNewCategory(e.target.value as POSProduct["category"])
                }
              >
                {POS_CATEGORIES.filter((c) => c !== "Todos").map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </Select>
            </div>
            <Input
              label="Nombre del producto"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Ej. Café en grano 500 g"
              required
            />
            <div className="grid grid-cols-3 gap-3">
              <Input
                label="Precio (MXN)"
                type="number"
                min="1"
                step="0.5"
                value={newPrice}
                onChange={(e) => setNewPrice(e.target.value)}
                placeholder="65.00"
                required
              />
              <Input
                label="Stock inicial"
                type="number"
                min="0"
                value={newStock}
                onChange={(e) => setNewStock(e.target.value)}
              />
              <Input
                label="Stock mínimo"
                type="number"
                min="1"
                value={newMinStock}
                onChange={(e) => setNewMinStock(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                onClick={() => setIsProductModalOpen(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" variant="brand">
                Agregar producto
              </Button>
            </div>
          </form>
        </Modal>

        <Modal
          open={detailSale !== null}
          onClose={() => setDetailSale(null)}
          title={detailSale ? `Venta ${detailSale.folio}` : "Detalle de venta"}
          size="md"
        >
          {detailSale && (
            <div className="space-y-4">
              <div className="text-sm text-ink-muted">
                {new Date(detailSale.createdAt).toLocaleString("es-MX")} ·{" "}
                {detailSale.paymentMethod === "cash"
                  ? "Efectivo"
                  : detailSale.paymentMethod === "external_terminal"
                    ? "Terminal externa"
                    : "Pey QR"}
              </div>
              <div className="divide-y divide-border">
                {detailSale.items.map((item) => (
                  <div
                    key={item.productId}
                    className="flex justify-between gap-4 py-2 text-sm"
                  >
                    <span>
                      {item.quantity} × {item.name}{" "}
                      <span className="text-ink-muted">({item.sku})</span>
                    </span>
                    <span className="font-medium tabular-nums">
                      {formatMXN(item.lineTotal)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="space-y-1 border-t border-border pt-3 text-sm">
                <div className="flex justify-between">
                  <span>Subtotal (precios con IVA incluido)</span>
                  <span>{formatMXN(detailSale.subtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Descuento</span>
                  <span>{formatMXN(detailSale.discount)}</span>
                </div>
                <div className="flex justify-between">
                  <span>IVA incluido, informativo</span>
                  <span>{formatMXN(detailSale.tax)}</span>
                </div>
                <div className="flex justify-between font-bold">
                  <span>Total cobrado</span>
                  <span>{formatMXN(detailSale.total)}</span>
                </div>
              </div>
              {detailSale.reversalReason && (
                <Alert variant="warning" title="Reversa comercial">
                  {detailSale.reversalReason}. El registro original conserva su
                  estado de pago: {detailSale.paymentStatus}. Inventario
                  repuesto: {detailSale.inventoryRestocked ? "sí" : "no"}.
                </Alert>
              )}
              {detailSale.refundStatus &&
                detailSale.refundStatus !== "not_requested" && (
                  <Alert
                    variant="info"
                    title={
                      detailSale.refundStatus === "requested"
                        ? "Devolución solicitada"
                        : detailSale.refundStatus === "evidence_submitted"
                          ? "Evidencia recibida, sin verificar"
                          : "Devolución confirmada"
                    }
                  >
                    Estado de devolución: {detailSale.refundStatus}. La
                    evidencia aportada por un operador no verifica por sí misma
                    una transferencia bancaria.
                  </Alert>
                )}
              {detailSale.events && detailSale.events.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-ink-muted">
                    Trazabilidad
                  </h3>
                  {detailSale.events.map((event) => (
                    <div
                      key={String(event.eventId)}
                      className="rounded-lg border border-border p-2 text-xs"
                    >
                      <span className="font-semibold">
                        {String(event.type)}
                      </span>{" "}
                      ·{" "}
                      {new Date(String(event.createdAt)).toLocaleString(
                        "es-MX",
                      )}
                      <p className="text-ink-muted">
                        {String(event.reason ?? "")}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </Modal>
        <ProductListPrint
          open={isProductPrintOpen}
          onClose={() => setIsProductPrintOpen(false)}
          businessName={activeBusiness?.name ?? "Negocio"}
          products={posProducts}
          generatedAt={productPrintGeneratedAt}
        />
      </div>
    </>
  );
};

export default POSPage;
