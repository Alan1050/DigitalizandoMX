import React from 'react';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Download,
  Plus,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  CashflowBarChart,
  CategoryBreakdownChart,
  EmptyState,
  Input,
  Modal,
  Select,
  Table,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Tabs,
  useToast,
} from '../../../components/ui';
import { useApp } from '../../../store/AppContext';
import type { FinanceTransaction, TransactionType } from '../../../types';
import { formatMXN } from '../../../utils/format';

const MONTH_LABELS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

function formatMonthBucket(ym: string): string {
  const [year, monthStr] = ym.split('-');
  const monthIdx = Number(monthStr) - 1;
  if (Number.isNaN(monthIdx) || monthIdx < 0 || monthIdx > 11) return ym;
  return `${MONTH_LABELS[monthIdx]} ${year.slice(-2)}`;
}

const INCOME_CATEGORIES = ['Ventas mostrador', 'Ventas B2B', 'Ventas en línea', 'Otros ingresos'];
const EXPENSE_CATEGORIES = [
  'Insumos y mercancía',
  'Renta y servicios',
  'Nómina',
  'Marketing y envíos',
  'Otros gastos',
];

const FinancePage = () => {
  const { transactions, addTransaction } = useApp();
  const { showToast } = useToast();

  const [typeFilter, setTypeFilter] = React.useState<'all' | TransactionType>('all');
  const [categoryFilter, setCategoryFilter] = React.useState<string>('Todas');
  const [dateRange, setDateRange] = React.useState<'all' | 'last30' | 'thisMonth'>('all');
  const [isModalOpen, setIsModalOpen] = React.useState(false);

  // Form state for new income or expense
  const [txType, setTxType] = React.useState<TransactionType>('in');
  const [txTitle, setTxTitle] = React.useState('');
  const [txAmount, setTxAmount] = React.useState('');
  const [txCategory, setTxCategory] = React.useState(INCOME_CATEGORIES[0]);
  const [txMethod, setTxMethod] =
    React.useState<FinanceTransaction['paymentMethod']>('Transferencia SPEI');
  const [txDate, setTxDate] = React.useState(() => new Date().toISOString().slice(0, 10));

  const allCategories = React.useMemo(() => {
    const set = new Set(transactions.map((t) => t.category));
    return ['Todas', ...Array.from(set)];
  }, [transactions]);

  const filteredTransactions = React.useMemo(() => {
    const now = new Date();
    const currentMonthPrefix = now.toISOString().slice(0, 7);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    return transactions.filter((t) => {
      const matchesType = typeFilter === 'all' || t.type === typeFilter;
      const matchesCat = categoryFilter === 'Todas' || t.category === categoryFilter;
      const matchesDate =
        dateRange === 'all' ||
        (dateRange === 'last30' && t.date >= thirtyDaysAgo) ||
        (dateRange === 'thisMonth' && t.date.startsWith(currentMonthPrefix));
      return matchesType && matchesCat && matchesDate;
    });
  }, [transactions, typeFilter, categoryFilter, dateRange]);

  const monthlyCashflow = React.useMemo(() => {
    const buckets = new Map<string, { income: number; expenses: number }>();
    filteredTransactions.forEach((tx) => {
      const key = tx.date.slice(0, 7);
      const current = buckets.get(key) || { income: 0, expenses: 0 };
      if (tx.type === 'in') {
        current.income += tx.amount;
      } else {
        current.expenses += Math.abs(tx.amount);
      }
      buckets.set(key, current);
    });
    return Array.from(buckets.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-6)
      .map(([monthKey, vals]) => ({
        month: formatMonthBucket(monthKey),
        income: vals.income,
        expenses: vals.expenses,
      }));
  }, [filteredTransactions]);

  const summary = React.useMemo(() => {
    const income = filteredTransactions
      .filter((t) => t.type === 'in')
      .reduce((acc, t) => acc + t.amount, 0);
    const expenses = filteredTransactions
      .filter((t) => t.type === 'out')
      .reduce((acc, t) => acc + Math.abs(t.amount), 0);
    const profit = income - expenses;
    const margin = income > 0 ? Math.round((profit / income) * 100) : 0;
    return { income, expenses, profit, margin };
  }, [filteredTransactions]);

  const expenseBreakdown = React.useMemo(() => {
    const map = new Map<string, number>();
    filteredTransactions
      .filter((t) => t.type === 'out')
      .forEach((t) => {
        map.set(t.category, (map.get(t.category) || 0) + Math.abs(t.amount));
      });
    const palette = [
      'var(--color-brand-solid)',
      'var(--color-accent)',
      'var(--color-cyan)',
      'var(--color-ink)',
      'var(--color-ink-muted)',
    ];
    return Array.from(map.entries()).map(([label, amount], idx) => ({
      label,
      amount,
      color: palette[idx % palette.length],
    }));
  }, [filteredTransactions]);

  const openModalWithType = (type: TransactionType) => {
    setTxType(type);
    setTxCategory(type === 'in' ? INCOME_CATEGORIES[0] : EXPENSE_CATEGORIES[0]);
    setIsModalOpen(true);
  };

  const handleAddTransaction = (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(txAmount);
    if (!txTitle.trim() || Number.isNaN(numeric) || numeric <= 0) {
      showToast({
        variant: 'danger',
        title: 'Datos inválidos',
        description: 'Ingresa una descripción y un monto mayor a cero.',
      });
      return;
    }

    const newTx: FinanceTransaction = {
      id: `tx-${Date.now()}`,
      title: txTitle.trim(),
      category: txCategory,
      date: txDate,
      displayDate: txDate,
      amount: txType === 'in' ? numeric : -numeric,
      type: txType,
      paymentMethod: txMethod,
      reference: `MOV-${Date.now().toString().slice(-5)}`,
    };

    addTransaction(newTx);
    setIsModalOpen(false);
    setTxTitle('');
    setTxAmount('');
    showToast({
      variant: 'success',
      title: `${txType === 'in' ? 'Ingreso' : 'Gasto'} registrado`,
      description: 'El movimiento se guardó en tu control financiero local.',
    });
  };

  const handleExportCSV = () => {
    if (filteredTransactions.length === 0) {
      showToast({
        variant: 'info',
        title: 'Sin movimientos para exportar',
        description: 'Registra al menos un ingreso o gasto antes de descargar el reporte.',
      });
      return;
    }
    const header = 'Fecha,Concepto,Categoría,Método,Tipo,Monto MXN';
    const rows = filteredTransactions.map(
      (t) =>
        `"${t.date}","${t.title.replace(/"/g, '""')}","${t.category}","${t.paymentMethod}","${
          t.type === 'in' ? 'Ingreso' : 'Gasto'
        }",${t.amount.toFixed(2)}`
    );
    const csv = [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'digitalizandomx-finanzas.csv';
    a.click();
    URL.revokeObjectURL(url);

    showToast({
      variant: 'success',
      title: 'Reporte CSV descargado',
      description: `Se exportaron ${filteredTransactions.length} movimientos.`,
    });
  };

  return (
    <div className="space-y-6">
      <Alert variant="warning" title="Este registro todavía no es persistente">Los movimientos se conservan solo durante la sesión actual y no son un libro contable ni información sincronizada con Firestore.</Alert>
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink">
              Finanzas empresariales
            </h1>
            <Badge variant="neutral">Registro local</Badge>
          </div>
          <p className="text-sm text-ink-muted mt-1">
            Control de ingresos, gastos, flujo de efectivo y reportes financieros en MXN.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="md"
            leftIcon={<Download className="w-4 h-4" />}
            onClick={handleExportCSV}
          >
            Exportar reporte
          </Button>
          <Button
            variant="secondary"
            size="md"
            leftIcon={<Plus className="w-4 h-4" />}
            onClick={() => openModalWithType('out')}
          >
            Registrar gasto
          </Button>
          <Button
            variant="brand"
            size="md"
            leftIcon={<Plus className="w-4 h-4" />}
            onClick={() => openModalWithType('in')}
          >
            Registrar ingreso
          </Button>
        </div>
      </div>

      <Alert variant="info" title="Almacenamiento local activo">
        Registra tus ingresos y gastos del negocio. Los datos permanecen guardados localmente en este dispositivo mientras se integra la sincronización en servidor.
      </Alert>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card padding="md" className="bg-rail text-rail-fg border-rail-border">
          <div className="flex items-center justify-between text-xs text-rail-muted mb-2">
            <span>Flujo neto del periodo</span>
            <Wallet className="w-4 h-4 text-cyan" />
          </div>
          <div className="font-display text-2xl font-bold tabular-nums">
            {formatMXN(summary.profit)}
          </div>
          <div className="text-xs text-rail-muted mt-2">
            Margen operativo estimado: <strong className="text-rail-fg">{summary.margin}%</strong>
          </div>
        </Card>

        <Card padding="md">
          <div className="flex items-center justify-between text-xs text-ink-muted mb-2">
            <span>Ingresos</span>
            <ArrowUpCircle className="w-4 h-4 text-success" />
          </div>
          <div className="font-display text-2xl font-bold text-ink tabular-nums">
            {formatMXN(summary.income)}
          </div>
          <div className="text-xs text-ink-muted mt-2">
            {filteredTransactions.filter((t) => t.type === 'in').length} registros filtrados
          </div>
        </Card>

        <Card padding="md">
          <div className="flex items-center justify-between text-xs text-ink-muted mb-2">
            <span>Gastos</span>
            <ArrowDownCircle className="w-4 h-4 text-accent" />
          </div>
          <div className="font-display text-2xl font-bold text-ink tabular-nums">
            {formatMXN(summary.expenses)}
          </div>
          <div className="text-xs text-ink-muted mt-2">
            {filteredTransactions.filter((t) => t.type === 'out').length} egresos filtrados
          </div>
        </Card>

        <Card padding="md">
          <div className="flex items-center justify-between text-xs text-ink-muted mb-2">
            <span>Ganancia sobre ventas</span>
            <TrendingUp className="w-4 h-4 text-brand" />
          </div>
          <div className="font-display text-2xl font-bold text-ink tabular-nums">
            {summary.margin}%
          </div>
          <div className="text-xs text-ink-muted mt-2">
            Referencia saludable PyME: &gt; 20%
          </div>
        </Card>
      </div>

      {/* Charts Row */}
      <div className="grid lg:grid-cols-12 gap-6">
        <Card padding="lg" className="lg:col-span-7">
          <CardHeader>
            <div>
              <CardTitle>Flujo de efectivo mensual</CardTitle>
              <p className="text-xs text-ink-muted mt-0.5">
                Comparativa mensual calculada a partir de tus movimientos registrados
              </p>
            </div>
          </CardHeader>
          {monthlyCashflow.length === 0 ? (
            <EmptyState
              icon={<Wallet className="w-5 h-5" />}
              title="Sin movimientos para graficar"
              description="Registra al menos un ingreso o gasto para visualizar el comparativo mensual."
            />
          ) : (
            <CashflowBarChart data={monthlyCashflow} />
          )}
        </Card>

        <Card padding="lg" className="lg:col-span-5">
          <CardHeader>
            <div>
              <CardTitle>Distribución de gastos por categoría</CardTitle>
              <p className="text-xs text-ink-muted mt-0.5">
                Calculado sobre los movimientos filtrados
              </p>
            </div>
          </CardHeader>
          {expenseBreakdown.length === 0 ? (
            <EmptyState
              icon={<ArrowDownCircle className="w-5 h-5" />}
              title="Sin gastos en la selección"
              description="Cambia el filtro de tipo o fechas para ver el desglose por categoría."
            />
          ) : (
            <CategoryBreakdownChart items={expenseBreakdown} />
          )}
        </Card>
      </div>

      {/* Filters + Movements Table */}
      <Card padding="none">
        <div className="p-5 border-b border-border flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-ink">
              Historial de movimientos
            </h2>
            <p className="text-xs text-ink-muted">
              Filtra por tipo, categoría o rango de fechas
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Tabs
              value={typeFilter}
              onChange={setTypeFilter}
              options={[
                { id: 'all', label: 'Todos', count: transactions.length },
                {
                  id: 'in',
                  label: 'Ingresos',
                  count: transactions.filter((t) => t.type === 'in').length,
                },
                {
                  id: 'out',
                  label: 'Gastos',
                  count: transactions.filter((t) => t.type === 'out').length,
                },
              ]}
            />

            <Select
              aria-label="Filtrar por categoría"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-9 text-xs"
            >
              {allCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>

            <Select
              aria-label="Filtrar por fechas"
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value as typeof dateRange)}
              className="h-9 text-xs"
            >
              <option value="all">Todo el periodo</option>
              <option value="thisMonth">Mes actual</option>
              <option value="last30">Últimos 30 días</option>
            </Select>
          </div>
        </div>

        {filteredTransactions.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Wallet className="w-5 h-5" />}
              title={
                transactions.length === 0
                  ? 'Aún no hay movimientos financieros'
                  : 'No hay movimientos que coincidan'
              }
              description={
                transactions.length === 0
                  ? 'Comienza registrando un ingreso o gasto con los botones superiores.'
                  : 'Ajusta los filtros de tipo, categoría o fechas para ver otros registros.'
              }
            />
          </div>
        ) : (
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Concepto</TableHeaderCell>
                <TableHeaderCell>Categoría</TableHeaderCell>
                <TableHeaderCell>Fecha</TableHeaderCell>
                <TableHeaderCell>Método</TableHeaderCell>
                <TableHeaderCell className="text-right">Monto</TableHeaderCell>
              </TableRow>
            </TableHead>
            <tbody>
              {filteredTransactions.map((tx) => (
                <TableRow key={tx.id}>
                  <TableCell>
                    <div className="font-medium text-ink">{tx.title}</div>
                    {tx.reference && (
                      <div className="text-[11px] font-mono text-ink-muted">
                        Ref: {tx.reference}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant="neutral">{tx.category}</Badge>
                  </TableCell>
                  <TableCell className="text-xs text-ink-muted whitespace-nowrap">
                    {tx.displayDate}
                  </TableCell>
                  <TableCell className="text-xs text-ink-muted whitespace-nowrap">
                    {tx.paymentMethod}
                  </TableCell>
                  <TableCell
                    className={`text-right font-semibold tabular-nums whitespace-nowrap ${
                      tx.type === 'in' ? 'text-success' : 'text-ink'
                    }`}
                  >
                    {tx.type === 'in' ? '+' : ''}
                    {formatMXN(tx.amount)}
                  </TableCell>
                </TableRow>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      {/* New Transaction Modal */}
      <Modal
        open={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={txType === 'in' ? 'Registrar ingreso' : 'Registrar gasto'}
        description="El movimiento se guardará en tu historial financiero local."
      >
        <form onSubmit={handleAddTransaction} className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant={txType === 'in' ? 'brand' : 'outline'}
              onClick={() => {
                setTxType('in');
                setTxCategory(INCOME_CATEGORIES[0]);
              }}
            >
              Ingreso
            </Button>
            <Button
              type="button"
              variant={txType === 'out' ? 'primary' : 'outline'}
              onClick={() => {
                setTxType('out');
                setTxCategory(EXPENSE_CATEGORIES[0]);
              }}
            >
              Gasto
            </Button>
          </div>

          <Input
            label="Concepto o descripción"
            value={txTitle}
            onChange={(e) => setTxTitle(e.target.value)}
            placeholder={
              txType === 'in'
                ? 'Ej. Venta de paquete corporativo'
                : 'Ej. Compra de empaques y bolsas'
            }
            required
          />

          <div className="grid sm:grid-cols-2 gap-3">
            <Input
              label="Monto (MXN)"
              type="number"
              min="1"
              step="0.01"
              value={txAmount}
              onChange={(e) => setTxAmount(e.target.value)}
              placeholder="0.00"
              required
            />
            <Input
              label="Fecha"
              type="date"
              value={txDate}
              onChange={(e) => setTxDate(e.target.value)}
              required
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <Select
              label="Categoría"
              value={txCategory}
              onChange={(e) => setTxCategory(e.target.value)}
            >
              {(txType === 'in' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>

            <Select
              label="Método"
              value={txMethod}
              onChange={(e) =>
                setTxMethod(e.target.value as FinanceTransaction['paymentMethod'])
              }
            >
              <option value="Transferencia SPEI">Transferencia SPEI</option>
              <option value="Pey">Pey</option>
              <option value="Tarjeta">Tarjeta</option>
              <option value="Efectivo">Efectivo</option>
            </Select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setIsModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" variant="brand">
              Agregar movimiento
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default FinancePage;
