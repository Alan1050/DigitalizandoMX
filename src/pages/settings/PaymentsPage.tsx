import React from 'react';
import { Banknote, RefreshCw, ShieldCheck, WalletCards, ChevronDown, ChevronUp } from 'lucide-react';
import { Alert, Badge, Button, Card, CardDescription, CardHeader, CardTitle, Input, Select, Table, TableCell, TableHead, TableHeaderCell, TableRow, useToast } from '../../components/ui';
import { useApp } from '../../store/AppContext';
import { confirmPeyAccountConsent, getPeyAccount, getPeyPaymentDetail, listPeyPayments, reconcilePeyPayment, refreshPeyAccount, registerPeyAccount, setPeyCodiEnabled, type PeyAccountView, type PeyPaymentDetailView, type PeyPaymentView } from '../../services/payments/PeyPaymentsService';
import { formatMXN } from '../../utils/format';

const labels: Record<string, string> = { PENDING: 'Pendiente de envío', PROCESSING: 'En validación', ACTIVE: 'Activa', ERROR: 'Requiere atención', registration_pending: 'Enviando registro', registration_unknown: 'Confirmación pendiente', registration_failed: 'No registrada', linked: 'Vinculada' };
const paymentLabels: Record<string, string> = { pending: 'Pendiente', processing: 'Procesando', paid: 'Pagado', partially_paid: 'Pago parcial', overpaid: 'Excedente por conciliar', failed: 'Fallido', expired: 'Expirado', cancelled: 'Cancelado', refunded: 'Reembolsado' };
const operationLabels: Record<string, string> = { prepared: 'Preparada', request_sent: 'Solicitud enviada', result_unknown: 'Resultado desconocido', provider_reference_recovered: 'Referencia recuperada', reconciliation_pending: 'Conciliación pendiente', qr_confirmed: 'QR confirmado por Pey', payment_received: 'Pago recibido', resolved: 'Resuelta', manual_intervention_required: 'Requiere intervención' };

export default function PaymentsPage() {
  const { activeBusiness } = useApp();
  const { showToast } = useToast();
  const [account, setAccount] = React.useState<PeyAccountView>();
  const [payments, setPayments] = React.useState<PeyPaymentView[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [reconcilingId, setReconcilingId] = React.useState('');
  const [alias, setAlias] = React.useState('');
  const [name, setName] = React.useState('');
  const [clabe, setClabe] = React.useState('');
  const [entity, setEntity] = React.useState<'BUSINESS' | 'PERSON'>('BUSINESS');
  const [taxId, setTaxId] = React.useState('');
  const [acknowledgedPeyTermsRead, setAcceptedPeyTerms] = React.useState(false);
  const [accountOwnershipConfirmed, setAccountOwnershipConfirmed] = React.useState(false);
  const [consentSaving, setConsentSaving] = React.useState(false);
  const [paymentFilter, setPaymentFilter] = React.useState('all');
  const [paymentSearch, setPaymentSearch] = React.useState('');
  const [paymentStart, setPaymentStart] = React.useState('');
  const [paymentEnd, setPaymentEnd] = React.useState('');
  const [expandedPaymentId, setExpandedPaymentId] = React.useState('');
  const [paymentDetail, setPaymentDetail] = React.useState<PeyPaymentDetailView>();
  const [detailLoading, setDetailLoading] = React.useState(false);

  const load = React.useCallback(async () => {
    if (!activeBusiness) return;
    setLoading(true);
    try {
      const [accountResponse, paymentResponse] = await Promise.all([getPeyAccount(activeBusiness.businessId), listPeyPayments(activeBusiness.businessId, 100)]);
      setAccount(accountResponse.data);
      setPayments(paymentResponse.data);
    } catch (error) {
      showToast({ variant: 'danger', title: 'No se pudo cargar la configuración de cobros', description: error instanceof Error ? error.message : 'Comprueba la conexión e inténtalo de nuevo.' });
    } finally { setLoading(false); }
  }, [activeBusiness, showToast]);

  React.useEffect(() => { void Promise.resolve().then(load); }, [load]);


const submitAccount = async (
  event: React.FormEvent<HTMLFormElement>,
): Promise<void> => {
  event.preventDefault();

  if (!activeBusiness || saving) return;

  if (!account?.canRegister) {
    showToast({
      variant: "warning",
      title: "Registro bloqueado",
      description: "Pey todavía no está habilitado para recibir registros.",
    });
    return;
  }

  if (!acknowledgedPeyTermsRead || !accountOwnershipConfirmed) {
    showToast({
      variant: "warning",
      title: "Faltan confirmaciones",
      description: "Debes completar ambas confirmaciones antes de continuar.",
    });
    return;
  }

  if (!/^\d{18}$/.test(clabe)) {
    showToast({
      variant: "warning",
      title: "CLABE inválida",
      description: "La CLABE debe contener exactamente 18 dígitos.",
    });
    return;
  }

  if (!alias.trim() || !name.trim()) {
    showToast({
      variant: "warning",
      title: "Información incompleta",
      description: "Completa el alias y el titular de la cuenta.",
    });
    return;
  }

  setSaving(true);

  try {
    const response = await registerPeyAccount(activeBusiness.businessId, {
      alias: alias.trim(),
      name: name.trim(),
      clabe,
      entity,
      acknowledgedPeyTermsRead,
      accountOwnershipConfirmed,
      ...(taxId.trim() ? { taxId: taxId.trim().toUpperCase() } : {}),
    });

    setAccount(response.data);

    setClabe("");
    setTaxId("");
    setAcceptedPeyTerms(false);
    setAccountOwnershipConfirmed(false);

    showToast({
      variant: "success",
      title: "Solicitud enviada a Pey",
      description:
        "La cuenta quedó pendiente de validación. Los pagos seguirán deshabilitados hasta que Pey la active.",
    });
  } catch (error) {
    showToast({
      variant: "danger",
      title: "No se pudo registrar la cuenta",
      description:
        error instanceof Error
          ? error.message
          : "Comprueba los datos e inténtalo de nuevo.",
    });
  } finally {
    setSaving(false);
  }
};


  const confirmConsent = async () => {
    if (!activeBusiness || consentSaving) return;
    setConsentSaving(true);
    try {
      const response = await confirmPeyAccountConsent(activeBusiness.businessId);
      setAccount(response.data);
      setAcceptedPeyTerms(false); setAccountOwnershipConfirmed(false);
      showToast({ variant: 'success', title: 'Autorización registrada', description: 'Quedó registrada para este negocio y su propietario.' });
    } catch (error) {
      showToast({ variant: 'danger', title: 'No se pudo registrar la autorización', description: error instanceof Error ? error.message : 'Inténtalo de nuevo.' });
    } finally { setConsentSaving(false); }
  };

  const changeCodi = async (enabled: boolean) => {
    if (!activeBusiness) return;
    setSaving(true);
    try { const response = await setPeyCodiEnabled(
      activeBusiness.businessId,
      enabled,
      enabled,
    ); setAccount(response.data); }
    catch (error) { showToast({ variant: 'danger', title: 'No se pudo actualizar CoDi', description: error instanceof Error ? error.message : 'Inténtalo de nuevo.' }); }
    finally { setSaving(false); }
  };

  const refreshAccount = async () => {
    if (!activeBusiness) return;
    setSaving(true);
    try { const response = await refreshPeyAccount(activeBusiness.businessId); setAccount(response.data); }
    catch (error) { showToast({ variant: 'danger', title: 'No se pudo consultar Pey', description: error instanceof Error ? error.message : 'Inténtalo de nuevo.' }); }
    finally { setSaving(false); }
  };

  const reconcile = async (paymentId: string) => {
    if (!activeBusiness) return;
    setReconcilingId(paymentId);
    try {
      const result = await reconcilePeyPayment(activeBusiness.businessId, paymentId);
      await load();
      if (result.reconciliation === 'manual_review_required') showToast({ variant: 'warning', title: 'Revisión manual requerida', description: 'No existe una referencia de QR que Pey permita consultar. La reserva permanece retenida; contacta a Pey antes de resolverla.' });
      else showToast({ variant: 'success', title: 'Conciliación consultada', description: 'Se consultaron las transacciones disponibles del QR registrado.' });
    } catch (error) { showToast({ variant: 'danger', title: 'No se pudo conciliar con Pey', description: error instanceof Error ? error.message : 'Inténtalo de nuevo.' }); }
    finally { setReconcilingId(''); }
  };

  const showPaymentDetail = async (paymentId: string) => {
    if (!activeBusiness) return;
    if (expandedPaymentId === paymentId) { setExpandedPaymentId(''); setPaymentDetail(undefined); return; }
    setExpandedPaymentId(paymentId); setPaymentDetail(undefined); setDetailLoading(true);
    try { const response = await getPeyPaymentDetail(activeBusiness.businessId, paymentId); setPaymentDetail(response.data); }
    catch (error) { showToast({ variant: 'danger', title: 'No se pudo cargar el detalle', description: error instanceof Error ? error.message : 'Inténtalo de nuevo.' }); }
    finally { setDetailLoading(false); }
  };

  if (!activeBusiness) return <Alert variant="warning" title="Selecciona un negocio">La configuración de cobros se administra por negocio.</Alert>;
  const active = account?.canCharge === true;
  const accountDisplayStatus = account?.codiStatus ?? account?.internalStatus ?? '';
  const visiblePayments = payments.filter((payment) => {
    const statusMatches = paymentFilter === 'all' || payment.status === paymentFilter;
    const q = paymentSearch.trim().toLowerCase();
    const searchMatches = !q || payment.paymentId.toLowerCase().includes(q) || (payment.providerReference ?? '').toLowerCase().includes(q);
    const date = Date.parse(payment.createdAt);
    const startMatches = !paymentStart || date >= Date.parse(`${paymentStart}T00:00:00`);
    const endMatches = !paymentEnd || date < Date.parse(`${paymentEnd}T23:59:59.999`);
    return statusMatches && searchMatches && startMatches && endMatches;
  });

  return <div className="space-y-6 max-w-6xl mx-auto">
    <header><div className="text-xs uppercase tracking-[.18em] text-brand font-semibold">Pagos del negocio</div><h1 className="text-2xl font-bold text-ink mt-2">CoDi y transacciones</h1><p className="text-sm text-ink-muted mt-1">Los cobros CoDi se envían a la cuenta vinculada al negocio. DigitalizandoMX no recibe ni concentra los fondos.</p></header>
    {!loading && account?.paymentLinkBlocker && <Alert variant="warning" title="Enlaces de pago deshabilitados">{account.paymentLinkBlocker}</Alert>}
    <Card><div className="p-5 sm:p-6"><h2 className="font-semibold text-ink">Conectar Pey</h2><p className="text-sm text-ink-muted mt-1">Vincula una cuenta de depósito titularidad de este negocio o de su propietario autorizado. Los pagos CoDi se liquidan directamente a la cuenta destino; DigitalizandoMX no recibe ni redistribuye fondos.</p><ol className="grid gap-3 mt-5 sm:grid-cols-4 text-sm">{[['1', 'Revisa la información', 'Confirma titularidad y autorización.'], ['2', 'Registra la cuenta', 'Pey recibe alias, titular, CLABE y tipo de entidad.'], ['3', 'Espera validación', 'Pey informa PENDING, PROCESSING, ACTIVE o ERROR.'], ['4', 'Verifica el alta', 'Una cuenta ACTIVE aún requiere confirmar el proceso de comercio con Pey.']].map(([number, title, description]) => <li key={number} className="rounded-xl border border-border bg-canvas p-3"><span className="text-xs font-bold text-brand">PASO {number}</span><div className="font-medium text-ink mt-1">{title}</div><div className="text-xs text-ink-muted mt-1">{description}</div></li>)}</ol><p className="text-xs text-ink-subtle mt-4">La casilla registra una confirmación local de lectura, titularidad y autorización. No demuestra por sí sola que Pey haya recibido la aceptación de sus términos, completado el alta del comercio o aprobado sus requisitos. Los cobros permanecerán bloqueados hasta verificarlo.</p></div></Card>
    <Card><CardHeader><div className="flex items-start justify-between gap-3"><div className="flex gap-3"><div className="w-10 h-10 rounded-xl grid place-items-center bg-brand/10 text-brand"><WalletCards className="w-5 h-5" /></div><div><CardTitle>Cuenta bancaria CoDi</CardTitle><CardDescription>Vinculación y estado de validación de Pey para {activeBusiness.name}.</CardDescription></div></div><Badge variant={active ? 'success' : 'neutral'}>{loading ? 'Consultando…' : active ? 'Cobros habilitados' : account?.accountRegistered ? (labels[accountDisplayStatus] ?? 'Cuenta registrada · cobros bloqueados') : 'No configurada'}</Badge></div></CardHeader>
      <div className="px-5 pb-5 space-y-4">
        {account?.configured ? <div className="rounded-xl border border-border bg-canvas p-4 flex flex-wrap items-center justify-between gap-3"><div><div className="font-semibold text-ink">{account.alias || 'Cuenta vinculada'}</div><div className="text-sm text-ink-muted">Titular: {account.accountName || 'No disponible'} · CLABE protegida</div><div className="text-xs text-ink-subtle mt-1">Vinculada: {account.createdAt ? new Date(account.createdAt).toLocaleDateString('es-MX') : 'fecha no disponible'} · Última validación: {account.lastValidatedAt ? new Date(account.lastValidatedAt).toLocaleString('es-MX') : 'sin consulta reciente'} · CoDi: {account.enabledMethods.codiQr ? 'habilitado' : 'deshabilitado'}</div>{account.statusMessage && <p className="text-sm text-warning mt-2">{account.statusMessage}</p>}</div><Button variant="outline" isLoading={saving} disabled={!account.canOperate} onClick={refreshAccount}><RefreshCw className="w-4 h-4 mr-2" />Consultar estado</Button></div> : <form onSubmit={submitAccount} className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {!account?.canRegister && <div className="md:col-span-2"><Alert variant="info" title="Registro bloqueado">El backend mantiene desactivadas las operaciones Pey hasta configurar sus secretos y confirmar los requisitos operativos: aceptación de términos por cada comercio, validación y titularidad de la cuenta, e informar a Pey de DigitalizandoMX como proveedor tecnológico. No envíes datos bancarios hasta habilitarlo.</Alert></div>}
          <Input label="Alias de la cuenta" value={alias} onChange={(e) => setAlias(e.target.value)} required disabled={!account?.canRegister || saving} />
          <Input label="Titular de la cuenta" value={name} onChange={(e) => setName(e.target.value)} required disabled={!account?.canRegister || saving} />
          <Input label="CLABE (18 dígitos)" inputMode="numeric" autoComplete="off" value={clabe} onChange={(e) => setClabe(e.target.value.replace(/\D/g, '').slice(0, 18))} required disabled={!account?.canRegister || saving} />
          <Select label="Tipo de titular" value={entity} onChange={(e) => setEntity(e.target.value as 'BUSINESS' | 'PERSON')} disabled={!account?.canRegister || saving}><option value="BUSINESS">Negocio</option><option value="PERSON">Persona</option></Select>
          <Input label="RFC (opcional)" value={taxId} onChange={(e) => setTaxId(e.target.value)} disabled={!account?.canRegister || saving} />
          <div className="md:col-span-2 space-y-3 rounded-xl border border-border bg-canvas p-4">
            <label className="flex items-start gap-2 text-sm text-ink"><input type="checkbox" checked={acknowledgedPeyTermsRead} onChange={(event) => setAcceptedPeyTerms(event.target.checked)} disabled={!account?.canRegister || saving} className="mt-1 accent-brand" /><span>He leído los <a href="https://pey.mx/legal/terminos-api" target="_blank" rel="noreferrer" className="text-brand underline">Términos y Condiciones del API de Pey</a>. Entiendo que esta confirmación local no representa aceptación ante Pey ni completa el alta del comercio.</span></label>
            <label className="flex items-start gap-2 text-sm text-ink"><input type="checkbox" checked={accountOwnershipConfirmed} onChange={(event) => setAccountOwnershipConfirmed(event.target.checked)} disabled={!account?.canRegister || saving} className="mt-1 accent-brand" /><span>Confirmo que la cuenta destino es titularidad de este negocio o de su propietario autorizado y autorizo enviar los datos del formulario a Pey para su registro.</span></label>
            <Button type="submit" variant="brand" isLoading={saving} disabled={!account?.canRegister || !acknowledgedPeyTermsRead || !accountOwnershipConfirmed}>Enviar a validación de Pey</Button>
          </div>
        </form>}
        {account?.configured && !account.localConsentRecorded && <div className="rounded-xl border border-warning/40 bg-warning/5 p-4 space-y-3"><Alert variant="warning" title="Falta confirmación local">Registra la lectura de la información y confirma que tienes autorización sobre la cuenta. Esto no sustituye el proceso de aceptación o validación que Pey requiera para el comercio.</Alert><label className="flex items-start gap-2 text-sm text-ink"><input type="checkbox" checked={acknowledgedPeyTermsRead} onChange={(event) => setAcceptedPeyTerms(event.target.checked)} disabled={consentSaving} className="mt-1 accent-brand" /><span>He leído los <a href="https://pey.mx/legal/terminos-api" target="_blank" rel="noreferrer" className="text-brand underline">Términos y Condiciones del API de Pey</a>. Entiendo que esta confirmación local no representa aceptación ante Pey ni completa el alta del comercio.</span></label><label className="flex items-start gap-2 text-sm text-ink"><input type="checkbox" checked={accountOwnershipConfirmed} onChange={(event) => setAccountOwnershipConfirmed(event.target.checked)} disabled={consentSaving} className="mt-1 accent-brand" /><span>Confirmo que la cuenta destino pertenece a este negocio o a su propietario autorizado.</span></label><Button variant="brand" isLoading={consentSaving} disabled={!acknowledgedPeyTermsRead || !accountOwnershipConfirmed} onClick={() => void confirmConsent()}>Guardar confirmación local</Button></div>}
        {account?.configured && !account.providerOnboardingVerified && <Alert variant="warning" title="Alta del comercio con Pey sin verificar">La cuenta de depósito puede estar activa, pero DigitalizandoMX todavía no tiene evidencia confiable de que este comercio completó los requisitos y la aceptación exigidos por Pey. CoDi no se habilitará hasta verificarlo mediante el proceso autorizado.</Alert>}
        {account?.configured && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4"><div className="flex items-center gap-2 text-sm text-ink"><ShieldCheck className="w-4 h-4 text-brand" />Cobros CoDi en POS</div><Button variant={account.enabledMethods.codiQr ? 'outline' : 'brand'} isLoading={saving} disabled={!account.canManageCodi} onClick={() => void changeCodi(!account.enabledMethods.codiQr)}>{account.enabledMethods.codiQr ? 'Deshabilitar CoDi' : 'Habilitar CoDi'}</Button></div>}
        {account?.configured && !account.canOperate && <p className="text-xs text-warning">La cuenta está registrada, pero el Worker mantiene bloqueadas las operaciones hasta completar su configuración y la revisión del modelo de plataforma. No se generarán cobros.</p>}
        <div className="text-xs text-ink-subtle">Pey informa que la activación bancaria puede tardar hasta cinco días hábiles. No se almacenan CLABEs completas en Firestore.</div>
      </div>
    </Card>
    <Card><CardHeader><div className="flex gap-3"><div className="w-10 h-10 rounded-xl grid place-items-center bg-brand/10 text-brand"><Banknote className="w-5 h-5" /></div><div><CardTitle>Transacciones Pey</CardTitle><CardDescription>Pagos asociados a este negocio y sus referencias.</CardDescription></div></div></CardHeader>
      <div className="px-5 pb-4 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3 items-end"><Input label="Buscar referencia" value={paymentSearch} onChange={(event) => setPaymentSearch(event.target.value)} placeholder="ID interno o referencia Pey" /><Select label="Estado" value={paymentFilter} onChange={(event) => setPaymentFilter(event.target.value)}><option value="all">Todos</option>{Object.entries(paymentLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select><Input type="date" label="Desde" value={paymentStart} onChange={(event) => setPaymentStart(event.target.value)} /><Input type="date" label="Hasta" value={paymentEnd} onChange={(event) => setPaymentEnd(event.target.value)} /><div className="text-xs text-ink-subtle sm:pb-2">Filtros sobre las {payments.length} operaciones recientes cargadas.</div></div>
      {visiblePayments.length > 0 && <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 px-5 pb-5"><div className="rounded-xl border border-border p-3"><div className="text-xs text-ink-muted">Recibido confirmado</div><div className="text-lg font-bold text-ink mt-1">{formatMXN(visiblePayments.reduce((sum, payment) => sum + payment.receivedAmountMinor, 0) / 100)}</div></div><div className="rounded-xl border border-border p-3"><div className="text-xs text-ink-muted">Transacciones</div><div className="text-lg font-bold text-ink mt-1">{visiblePayments.length}</div></div><div className="rounded-xl border border-border p-3"><div className="text-xs text-ink-muted">Pagos confirmados</div><div className="text-lg font-bold text-ink mt-1">{visiblePayments.filter((payment) => ['paid', 'overpaid'].includes(payment.status)).length}</div></div><div className="rounded-xl border border-border p-3"><div className="text-xs text-ink-muted">Pagos pendientes</div><div className="text-lg font-bold text-ink mt-1">{visiblePayments.filter((payment) => ['pending', 'processing', 'partially_paid'].includes(payment.status)).length}</div></div><div className="col-span-full text-xs text-ink-subtle">Importes efectivamente confirmados por transacciones Pey, antes de cualquier devolución externa. Este panel no verifica liquidaciones ni reembolsos bancarios; las reversas comerciales se consultan en el historial POS.</div></div>}
      {visiblePayments.length ? <div className="overflow-x-auto"><Table><TableHead><TableRow><TableHeaderCell>Fecha</TableHeaderCell><TableHeaderCell>Referencia</TableHeaderCell><TableHeaderCell>Esperado</TableHeaderCell><TableHeaderCell>Recibido</TableHeaderCell><TableHeaderCell>Estado</TableHeaderCell><TableHeaderCell>Conciliación</TableHeaderCell><TableHeaderCell>Detalle / acción</TableHeaderCell></TableRow></TableHead><tbody>{visiblePayments.map((payment) => <React.Fragment key={payment.paymentId}><TableRow><TableCell>{new Date(payment.createdAt).toLocaleString('es-MX')}</TableCell><TableCell className="font-mono text-xs">{payment.providerReference || payment.paymentId.slice(0, 12)}</TableCell><TableCell>{formatMXN(payment.expectedAmountMinor / 100)}</TableCell><TableCell>{formatMXN(payment.receivedAmountMinor / 100)}</TableCell><TableCell>{paymentLabels[payment.status] ?? payment.status}</TableCell><TableCell>{operationLabels[payment.qrOperationState ?? ''] ?? (payment.manualReviewRequired ? 'Revisión manual requerida' : payment.fulfillmentStatus || '—')}</TableCell><TableCell><div className="flex gap-2">{['pending', 'processing', 'partially_paid', 'expired'].includes(payment.status) && payment.flow === 'pey_qr' && <Button variant="outline" size="sm" isLoading={reconcilingId === payment.paymentId} disabled={Boolean(reconcilingId)} onClick={() => void reconcile(payment.paymentId)}>Consultar</Button>}<Button variant="ghost" size="sm" onClick={() => void showPaymentDetail(payment.paymentId)}>{expandedPaymentId === payment.paymentId ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}<span className="ml-1">Detalle</span></Button></div></TableCell></TableRow>{payment.manualReviewRequired && <TableRow><TableCell colSpan={7}><div className="rounded-lg border border-warning/40 bg-warning/5 p-3 text-xs text-warning">Resultado incierto. La reserva se mantiene; no vuelvas a crear el QR ni liberes inventario. {payment.statusMessage || 'Requiere conciliación con evidencia del proveedor.'} {payment.providerRequestStartedAt && <span>Solicitud: {new Date(payment.providerRequestStartedAt).toLocaleString('es-MX')} · desde {new Date(payment.providerRequestStartedAt).toLocaleString('es-MX')}.</span>}</div></TableCell></TableRow>}{expandedPaymentId === payment.paymentId && <TableRow><TableCell colSpan={7}><div className="rounded-lg bg-canvas p-4 space-y-3">{detailLoading ? <p className="text-sm text-ink-muted">Cargando historial…</p> : paymentDetail ? <><div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-sm"><div><span className="text-ink-muted">ID interno:</span> <span className="font-mono">{payment.paymentId}</span></div><div><span className="text-ink-muted">Canal:</span> {payment.flow === 'pey_qr' ? 'CoDi QR · POS' : 'Payment Link'}</div><div><span className="text-ink-muted">Estado:</span> {operationLabels[payment.qrOperationState ?? ''] ?? payment.reconciliationStatus ?? payment.fulfillmentStatus ?? 'Pendiente'} · intentos de consulta: {payment.reconciliationAttemptCount ?? 0}{payment.lastReconciledAt ? ` · última consulta ${new Date(payment.lastReconciledAt).toLocaleString('es-MX')}` : ''}</div></div>{payment.manualReviewRequired && <p className="text-xs text-warning">No se confirma el pago mediante intervención visual. No se libera inventario sin estado autoritativo verificable del proveedor.</p>}<div className="font-medium text-ink">Transacciones individuales ({paymentDetail.transactions.length})</div>{paymentDetail.transactions.length ? paymentDetail.transactions.map((transaction) => <div key={String(transaction.transactionId)} className="flex flex-wrap justify-between gap-2 border-t border-border pt-2 text-xs"><span className="font-mono">{String(transaction.transactionId)}</span><span>{formatMXN(Number(transaction.amountMinor ?? 0) / 100)} · {String(transaction.paymentMethod ?? '—')}</span><span>{String(transaction.status)} · {transaction.datePaid ? new Date(String(transaction.datePaid)).toLocaleString('es-MX') : 'fecha no disponible'}</span></div>) : <p className="text-xs text-ink-muted">Aún no hay transacciones confirmadas para esta solicitud.</p>}<div className="font-medium text-ink pt-2">Eventos</div>{paymentDetail.events.length ? paymentDetail.events.map((event) => <div key={String(event.eventId)} className="border-t border-border pt-2 text-xs flex justify-between gap-2"><span>{String(event.type)}</span><span>{String(event.status ?? event.codiStatus ?? '—')}</span><span>{event.createdAt ? new Date(String(event.createdAt)).toLocaleString('es-MX') : '—'}</span></div>) : <p className="text-xs text-ink-muted">No hay eventos registrados.</p>}</> : <p className="text-sm text-danger">No fue posible cargar el detalle.</p>}</div></TableCell></TableRow>}</React.Fragment>)}</tbody></Table></div> : <div className="px-5 pb-5"><div className="rounded-xl border border-dashed border-border p-7 text-center text-sm text-ink-muted">{loading ? 'Cargando transacciones…' : payments.length ? 'No hay transacciones que coincidan con los filtros.' : 'Aún no hay transacciones Pey para este negocio.'}</div></div>}
    </Card>
  </div>;
}
