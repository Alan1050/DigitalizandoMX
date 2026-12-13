import React from 'react';
import { Bot, Minimize2, Sparkles, X } from 'lucide-react';

export function AssistantBubble({ businessName }: { businessName: string }) {
  const [open, setOpen] = React.useState(false);
  const [minimized, setMinimized] = React.useState(false);
  return <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 flex flex-col items-end gap-3">
    {open && !minimized && <section aria-label="Asistente de DigitalizandoMX" className="w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-border bg-surface shadow-2xl overflow-hidden animate-in fade-in slide-in-from-bottom-2">
      <header className="flex items-center gap-3 px-4 py-3 bg-rail text-rail-fg"><div className="w-9 h-9 rounded-xl bg-brand-gradient grid place-items-center"><Sparkles className="w-4 h-4 text-white" /></div><div className="min-w-0 flex-1"><h2 className="text-sm font-semibold">Asistente</h2><p className="text-[11px] text-rail-muted truncate">{businessName}</p></div><button type="button" onClick={() => setMinimized(true)} aria-label="Minimizar asistente" className="p-1.5 rounded-lg hover:bg-white/10"><Minimize2 className="w-4 h-4" /></button><button type="button" onClick={() => setOpen(false)} aria-label="Cerrar asistente" className="p-1.5 rounded-lg hover:bg-white/10"><X className="w-4 h-4" /></button></header>
      <div className="p-5"><div className="w-10 h-10 rounded-xl bg-brand-soft text-brand grid place-items-center mb-3"><Bot className="w-5 h-5" /></div><p className="text-sm font-semibold text-ink">La conexión del asistente todavía no está habilitada.</p><p className="text-xs text-ink-muted mt-1 leading-relaxed">Cuando se configure un proveedor de IA, podrá ayudarte con información de {businessName}. Por ahora no se generan respuestas automáticas.</p></div>
    </section>}
    {open && minimized && <button type="button" onClick={() => setMinimized(false)} className="rounded-full px-4 py-2.5 bg-rail text-white shadow-lg text-sm">Asistente minimizado · {businessName}</button>}
    <button type="button" onClick={() => { setOpen((value) => !value); setMinimized(false); }} aria-label={open ? 'Cerrar asistente' : 'Abrir asistente'} className="w-14 h-14 rounded-full text-white bg-brand-gradient shadow-lg shadow-brand/25 grid place-items-center hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand transition-transform"><Sparkles className="w-6 h-6" /></button>
  </div>;
}
