import { formatMXN } from '../../utils/format';

export interface MonthlyCashflowPoint {
  month: string;
  income: number;
  expenses: number;
}

export function CashflowBarChart({ data }: { data: MonthlyCashflowPoint[] }) {
  const maxVal = Math.max(
    1,
    ...data.flatMap((d) => [d.income, d.expenses])
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-brand-solid inline-block" />
            Ingresos
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-cyan inline-block" />
            Gastos
          </span>
        </div>
        <span className="text-ink-subtle">Cifras en MXN (datos de prueba)</span>
      </div>

      <div className="grid grid-cols-6 gap-2 sm:gap-4 items-end h-48 pt-4 border-b border-border">
        {data.map((point) => {
          const incomePct = Math.round((point.income / maxVal) * 100);
          const expensePct = Math.round((point.expenses / maxVal) * 100);
          return (
            <div key={point.month} className="flex flex-col items-center h-full justify-end gap-2 group">
              <div className="flex items-end justify-center gap-1 sm:gap-1.5 w-full h-full px-1">
                <div
                  title={`Ingresos ${point.month}: ${formatMXN(point.income)}`}
                  className="w-3 sm:w-5 bg-brand-solid rounded-t-sm transition-all"
                  style={{ height: `${Math.max(incomePct, 6)}%` }}
                />
                <div
                  title={`Gastos ${point.month}: ${formatMXN(point.expenses)}`}
                  className="w-3 sm:w-5 bg-cyan/85 rounded-t-sm transition-all"
                  style={{ height: `${Math.max(expensePct, 6)}%` }}
                />
              </div>
              <span className="text-[11px] font-medium text-ink-muted pb-1">
                {point.month}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export interface CategoryDistributionItem {
  label: string;
  amount: number;
  color: string;
}

export function CategoryBreakdownChart({ items }: { items: CategoryDistributionItem[] }) {
  const total = Math.max(
    1,
    items.reduce((acc, item) => acc + item.amount, 0)
  );

  return (
    <div className="space-y-3">
      {items.map((item) => {
        const pct = Math.round((item.amount / total) * 100);
        return (
          <div key={item.label} className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-ink">{item.label}</span>
              <span className="text-ink-muted tabular-nums">
                {formatMXN(item.amount)} ({pct}%)
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-surface-subtle overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${pct}%`, backgroundColor: item.color }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
