import type { GuideResource } from '../types';

/**
 * Curated educational guides & operational checklists for entrepreneurs in Mexico.
 * All checklist progress starts uncompleted (0%) and tracks only the active user's progress.
 */
export const GUIDE_RESOURCES: GuideResource[] = [
  {
    id: 'guide-01',
    title: 'Cómo formalizar tu negocio en México paso a paso',
    summary:
      'Ruta práctica para elegir régimen fiscal (RESICO o Persona Moral), tramitar tu e.firma y habilitar tu cuenta bancaria empresarial.',
    category: 'Formalización',
    format: 'Guía paso a paso',
    duration: '15 min',
    level: 'Inicial',
    recommended: true,
    steps: [
      {
        title: 'Define tu figura legal y régimen en el SAT',
        detail:
          'Si inicias solo o con facturación anual menor a 3.5 millones de pesos, revisa si RESICO aplica para tu giro comercial o de servicios.',
      },
      {
        title: 'Obtén tu Constancia de Situación Fiscal y e.firma',
        detail:
          'Agenda cita en el portal del SAT con identificación oficial, comprobante de domicilio y memoria USB nueva.',
      },
      {
        title: 'Separa tus finanzas personales del negocio',
        detail:
          'Abre una cuenta bancaria dedicada para registrar entradas, salidas y pagos de proveedores sin mezclar gastos personales.',
      },
      {
        title: 'Configura tu emisión de CFDI 4.0',
        detail:
          'Ten listos tus certificados de sello digital (CSD) para emitir facturas a clientes corporativos y deducir insumos.',
      },
    ],
    checklist: [
      { id: 'c1-1', label: 'Validar actividad económica correcta en el catálogo del SAT', completed: false },
      { id: 'c1-2', label: 'Descargar Constancia de Situación Fiscal actualizada', completed: false },
      { id: 'c1-3', label: 'Separar cuenta bancaria comercial de la personal', completed: false },
      { id: 'c1-4', label: 'Activar Buzón Tributario con correo y teléfono vigentes', completed: false },
    ],
  },
  {
    id: 'guide-02',
    title: 'Control de flujo de efectivo y punto de equilibrio',
    summary:
      'Aprende a calcular cuánto debes vender cada mes para cubrir renta, nómina e insumos antes de comprometer capital.',
    category: 'Finanzas y SAT',
    format: 'Artículo',
    duration: '12 min',
    level: 'Inicial',
    recommended: true,
    steps: [
      {
        title: 'Lista tus costos fijos mensuales',
        detail:
          'Incluye renta, servicios, internet, sueldos base y suscripciones operativas aunque no haya ventas ese día.',
      },
      {
        title: 'Calcula tu margen de contribución por producto',
        detail:
          'Resta el costo directo de insumos o mercancía al precio de venta antes de IVA.',
      },
      {
        title: 'Establece una meta diaria de caja',
        detail:
          'Divide tu punto de equilibrio mensual entre los días hábiles de operación para monitorear avances reales desde el POS.',
      },
    ],
    checklist: [
      { id: 'c2-1', label: 'Registrar gastos fijos mensuales en el módulo de Finanzas', completed: false },
      { id: 'c2-2', label: 'Calcular margen unitario de los productos principales', completed: false },
      { id: 'c2-3', label: 'Definir meta semanal de ingresos en caja', completed: false },
    ],
  },
  {
    id: 'guide-03',
    title: 'Checklist para operar cobros digitales y presenciales',
    summary:
      'Prepara tu operación de mostrador y tienda en línea para conciliar ventas por enlace de pago y QR desde un mismo panel.',
    category: 'Ventas Digitales',
    format: 'Checklist',
    duration: '8 min',
    level: 'Inicial',
    recommended: false,
    steps: [
      {
        title: 'Verifica la titularidad bancaria de tu negocio',
        detail:
          'Asegúrate de contar con cuenta comercial activa y documentación fiscal lista para habilitar tu pasarela de cobro.',
      },
      {
        title: 'Muestra el importe y folio exactos en caja o checkout',
        detail:
          'Presenta al cliente el desglose transparente antes de iniciar cualquier solicitud de cobro.',
      },
      {
        title: 'Concilia la confirmación oficial antes de entregar',
        detail:
          'Espera siempre la confirmación acreditada del proveedor de pagos antes de marcar un pedido como pagado.',
      },
    ],
    checklist: [
      { id: 'c3-1', label: 'Confirmar requisitos de cuenta bancaria del negocio', completed: false },
      { id: 'c3-2', label: 'Capacitar al personal de mostrador en conciliación de pagos', completed: false },
      { id: 'c3-3', label: 'Definir políticas de entrega y recolección por pedido', completed: false },
    ],
  },
  {
    id: 'guide-04',
    title: 'Cómo destacar tu ficha en el directorio y atraer clientes locales',
    summary:
      'Optimiza fotografías reales, horarios actualizados y catálogo claro para convertir búsquedas en pedidos y contacto directo.',
    category: 'Marketing Local',
    format: 'Artículo',
    duration: '10 min',
    level: 'Intermedio',
    recommended: true,
    steps: [
      {
        title: 'Redacta una propuesta clara en las primeras dos líneas',
        detail:
          'Menciona qué vendes, en qué colonia o ciudad entregas y qué te diferencia (ej. facturación inmediata o envíos locales).',
      },
      {
        title: 'Publica precios de referencia transparentes',
        detail:
          'Los clientes avanzan más rápido al carrito cuando ven precios claros y disponibilidad actualizada.',
      },
    ],
    checklist: [
      { id: 'c4-1', label: 'Subir fotografías reales e iluminadas del establecimiento o producto', completed: false },
      { id: 'c4-2', label: 'Verificar horarios de fin de semana y días festivos', completed: false },
      { id: 'c4-3', label: 'Completar canales oficiales de contacto', completed: false },
    ],
  },
  {
    id: 'guide-05',
    title: 'Plantilla de inventario mínimo y punto de reorden',
    summary:
      'Evita quiebres de stock en temporada alta definiendo alertas de existencias mínimas para tus productos clave.',
    category: 'Operación',
    format: 'Plantilla',
    duration: '14 min',
    level: 'Crecimiento',
    recommended: false,
    steps: [
      {
        title: 'Clasifica tus productos por rotación (ABC)',
        detail:
          'Identifica el 20% de los artículos que generan el 80% de tu flujo semanal en el sistema POS.',
      },
      {
        title: 'Calcula el tiempo de entrega de cada proveedor',
        detail:
          'Si tu proveedor tarda 3 días en entregar, fija tu alerta mínima en al menos 5 días de venta promedio.',
      },
    ],
    checklist: [
      { id: 'c5-1', label: 'Definir stock mínimo en los productos activos del POS', completed: false },
      { id: 'c5-2', label: 'Documentar tiempos de entrega de proveedores clave', completed: false },
    ],
  },
];
