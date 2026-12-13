import React from 'react';
import { createPortal } from 'react-dom';
import { Printer, Search, X } from 'lucide-react';
import type { POSProduct } from '../../../types';
import { formatMXN } from '../../../utils/format';
import './product-list-print.css';

type SortField = 'name' | 'sku';
type PaperSize = 'letter' | 'a4';

interface ProductListPrintProps {
  open: boolean;
  onClose: () => void;
  businessName: string;
  products: POSProduct[];
  generatedAt: Date;
}

export function ProductListPrint({ open, onClose, businessName, products, generatedAt }: ProductListPrintProps) {
  const [query, setQuery] = React.useState('');
  const [category, setCategory] = React.useState('all');
  const [sortBy, setSortBy] = React.useState<SortField>('name');
  const [paperSize, setPaperSize] = React.useState<PaperSize>('letter');
  const [includeStock, setIncludeStock] = React.useState(true);
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(() => new Set());

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const categories = React.useMemo(
    () => [...new Set(products.map((product) => product.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')),
    [products],
  );

  const filteredProducts = React.useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase('es-MX');
    return products
      .filter((product) => category === 'all' || product.category === category)
      .filter((product) => !normalizedQuery
        || product.name.toLocaleLowerCase('es-MX').includes(normalizedQuery)
        || product.sku.toLocaleLowerCase('es-MX').includes(normalizedQuery))
      .sort((a, b) => a[sortBy].localeCompare(b[sortBy], 'es', { sensitivity: 'base', numeric: true }));
  }, [category, products, query, sortBy]);

  const printProducts = React.useMemo(() => {
    if (selectedIds.size === 0) return filteredProducts;
    return filteredProducts.filter((product) => selectedIds.has(product.id));
  }, [filteredProducts, selectedIds]);

  if (!open || typeof document === 'undefined') return null;

  const allFilteredSelected = filteredProducts.length > 0 && filteredProducts.every((product) => selectedIds.has(product.id));
  const generatedLabel = new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeStyle: 'short' }).format(generatedAt);

  const toggleProduct = (productId: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  const toggleFiltered = () => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (allFilteredSelected) filteredProducts.forEach((product) => next.delete(product.id));
      else filteredProducts.forEach((product) => next.add(product.id));
      return next;
    });
  };

  return createPortal(
    <div className="pos-product-print-portal">
      <div className="pos-product-print-backdrop" onMouseDown={onClose} aria-hidden="true" />
      <section className="pos-product-print-dialog" role="dialog" aria-modal="true" aria-labelledby="product-print-title">
        <header className="pos-product-print-header">
          <div>
            <h2 id="product-print-title">Imprimir lista de productos</h2>
            <p>Prepara una lista del catálogo de {businessName}.</p>
          </div>
          <button className="pos-product-print-close" type="button" onClick={onClose} aria-label="Cerrar vista previa"><X size={20} /></button>
        </header>

        <div className="pos-product-print-controls">
          <label className="pos-product-print-search">
            <Search size={17} aria-hidden="true" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por nombre o SKU" aria-label="Buscar productos por nombre o SKU" />
          </label>
          <div className="pos-product-print-control-grid">
            <label> Categoría
              <select value={category} onChange={(event) => setCategory(event.target.value)}>
                <option value="all">Todas</option>
                {categories.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </label>
            <label>Ordenar por
              <select value={sortBy} onChange={(event) => setSortBy(event.target.value as SortField)}>
                <option value="name">Nombre</option>
                <option value="sku">SKU</option>
              </select>
            </label>
            <label>Tamaño de papel
              <select value={paperSize} onChange={(event) => setPaperSize(event.target.value as PaperSize)}>
                <option value="letter">Carta</option>
                <option value="a4">A4</option>
              </select>
            </label>
          </div>
          <div className="pos-product-print-selection-row">
            <label className="pos-product-print-check">
              <input type="checkbox" checked={includeStock} onChange={(event) => setIncludeStock(event.target.checked)} />
              Incluir existencias
            </label>
            <button type="button" className="pos-product-print-text-button" onClick={toggleFiltered} disabled={filteredProducts.length === 0}>
              {allFilteredSelected ? 'Quitar selección visible' : 'Seleccionar resultados'}
            </button>
            {selectedIds.size > 0 && <button type="button" className="pos-product-print-text-button" onClick={() => setSelectedIds(new Set())}>Limpiar selección</button>}
            <span>{selectedIds.size > 0 ? `${printProducts.length} seleccionados para imprimir` : `${filteredProducts.length} productos en la lista`}</span>
          </div>
          <p className="pos-product-print-hint">Marca productos para imprimir solo una selección. Si no marcas ninguno, se imprimirán todos los resultados filtrados.</p>
          <div className="pos-product-print-product-picker" aria-label="Seleccionar productos para imprimir">
            {filteredProducts.map((product) => (
              <label className="pos-product-print-product-option" key={product.id}>
                <input type="checkbox" checked={selectedIds.has(product.id)} onChange={() => toggleProduct(product.id)} />
                <span className="pos-product-print-option-sku">{product.sku}</span>
                <span className="pos-product-print-option-name">{product.name}</span>
              </label>
            ))}
            {filteredProducts.length === 0 && <span className="pos-product-print-hint">No hay coincidencias para seleccionar.</span>}
          </div>
        </div>

        <div className="pos-product-print-preview-wrap">
          <article className="pos-product-print-sheet" data-paper={paperSize}>
            <div className="pos-product-print-document-heading">
              <div>
                <h1>{businessName}</h1>
                <p>Lista de productos</p>
              </div>
              <time>{generatedLabel}</time>
            </div>
            {printProducts.length === 0 ? (
              <p className="pos-product-print-empty">No hay productos para mostrar con los filtros actuales.</p>
            ) : (
              <table>
                <thead><tr><th>SKU</th><th>Producto</th><th className="pos-product-print-price">Precio de venta</th>{includeStock && <th className="pos-product-print-stock">Existencias</th>}</tr></thead>
                <tbody>{printProducts.map((product) => (
                  <tr key={product.id}>
                    <td className="pos-product-print-sku">{product.sku}</td>
                    <td>{product.name}</td>
                    <td className="pos-product-print-price">{formatMXN(product.price)}</td>
                    {includeStock && <td className="pos-product-print-stock">{product.stock}</td>}
                  </tr>
                ))}</tbody>
              </table>
            )}
            <footer>{printProducts.length} {printProducts.length === 1 ? 'producto' : 'productos'}</footer>
          </article>
        </div>

        <footer className="pos-product-print-actions">
          <button type="button" className="pos-product-print-secondary" onClick={onClose}>Cerrar</button>
          <button type="button" className="pos-product-print-primary" onClick={() => window.print()} disabled={printProducts.length === 0}><Printer size={16} /> Imprimir o guardar como PDF</button>
        </footer>
      </section>
    </div>,
    document.body,
  );
}
