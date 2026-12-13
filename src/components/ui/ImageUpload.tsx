import React from 'react';
import { ImagePlus, LoaderCircle, Trash2, Upload } from 'lucide-react';
import { Button } from './Button';
import { deleteBusinessImage, uploadBusinessImage, type StoredImageReference } from '../../services/storage/CloudflareStorageService';

const MAX_SIZE = 8 * 1024 * 1024;
const MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];

interface ImageUploadProps {
  label: string; businessId: string; imageType: 'cover' | 'gallery'; value?: StoredImageReference;
  onChange: (image?: StoredImageReference) => void | Promise<void>;
}

export function ImageUpload({ label, businessId, imageType, value, onChange }: ImageUploadProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [file, setFile] = React.useState<File>();
  const [preview, setPreview] = React.useState<string>();
  const [progress, setProgress] = React.useState(0);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const [dragging, setDragging] = React.useState(false);

  React.useEffect(() => () => { if (preview?.startsWith('blob:')) URL.revokeObjectURL(preview); }, [preview]);

  const select = (candidate?: File) => {
    setError('');
    if (!candidate) return;
    const validExtension = EXTENSIONS.some((ext) => candidate.name.toLowerCase().endsWith(ext));
    if (!MIME_TYPES.includes(candidate.type) || !validExtension) { setError('Formato no permitido. Selecciona JPEG, PNG o WebP.'); return; }
    if (candidate.size > MAX_SIZE) { setError('La imagen supera el máximo de 8 MB.'); return; }
    setFile(candidate);
    setPreview(URL.createObjectURL(candidate));
    setProgress(0);
  };

  const upload = async () => {
    if (!file) return;
    setBusy(true); setError('');
    try {
      const reference = await uploadBusinessImage(businessId, imageType, file, setProgress);
      const previous = value;
      try { await onChange(reference); }
      catch (cause) {
        try { await deleteBusinessImage(businessId, reference.objectKey); }
      catch { console.warn('R2 orphan cleanup required', { businessId, objectKey: reference.objectKey }); }
        throw cause;
      }
      if (previous?.objectKey) await deleteBusinessImage(businessId, previous.objectKey);
      setFile(undefined); setPreview(reference.publicUrl);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Falló la carga.'); }
    finally { setBusy(false); }
  };

  const clear = async () => {
    if (value?.objectKey) {
      setBusy(true); setError('');
      try { await onChange(undefined); await deleteBusinessImage(businessId, value.objectKey); }
      catch (cause) { setError(cause instanceof Error ? cause.message : 'No fue posible eliminar la imagen.'); setBusy(false); return; }
      finally { setBusy(false); }
    }
    setFile(undefined); setPreview(undefined); setProgress(0); if (inputRef.current) inputRef.current.value = '';
  };

  return <div className="space-y-2">
    <span className="block text-xs font-medium text-ink">{label}</span>
    <div onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); select(event.dataTransfer.files[0]); }} className={`rounded-xl border border-dashed p-4 ${dragging ? 'border-brand bg-brand-soft' : 'border-border'} `}>
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" className="sr-only" onChange={(event) => select(event.target.files?.[0])} />
      {preview ? <div className="flex flex-col sm:flex-row gap-4 items-start">
        <img src={preview} alt={`Vista previa: ${label}`} className="w-full sm:w-40 h-32 object-cover rounded-lg bg-surface-subtle" />
        <div className="min-w-0 flex-1 space-y-2 text-xs text-ink-muted"><p className="truncate font-medium text-ink">{file?.name ?? value?.fileName}</p><p>{file ? `${(file.size / 1024 / 1024).toFixed(2)} MB` : value ? `${(value.size / 1024 / 1024).toFixed(2)} MB` : ''}</p>
          {busy && <progress className="w-full" max={100} value={progress} aria-label="Progreso de subida" />}
          <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" size="sm" onClick={() => inputRef.current?.click()} disabled={busy}>Cambiar</Button>{file && <Button type="button" size="sm" onClick={upload} disabled={busy} leftIcon={busy ? <LoaderCircle className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}>{busy ? 'Subiendo…' : 'Subir fotografía'}</Button>}<button type="button" onClick={clear} disabled={busy} aria-label="Eliminar fotografía seleccionada" className="p-2 text-ink-muted hover:text-danger"><Trash2 className="w-4 h-4" /></button></div>
        </div>
      </div> : <button type="button" onClick={() => inputRef.current?.click()} className="w-full min-h-24 flex flex-col items-center justify-center gap-2 text-sm text-ink-muted"><ImagePlus className="w-6 h-6 text-brand" />Seleccionar o arrastrar una imagen<span className="text-xs">JPEG, PNG o WebP · Máximo 8 MB</span></button>}
    </div>
    {error && <p role="alert" className="text-xs text-danger">{error}</p>}
  </div>;
}
