import React from "react";

import {
  Building2,
  Save,
  MapPin,
  Phone,
  Globe,
  Image as ImageIcon,
  Eye,
  EyeOff,
  Store,
  Info,
  LockKeyhole,
} from "lucide-react";

import { Alert, Badge, Button, Card, useToast } from "../../components/ui";

import { ImageUpload } from "../../components/ui/ImageUpload";
import { useApp } from "../../store/AppContext";

import { saveBusiness } from "../../services/firestore/businesses";

import type { StoredImageReference } from "../../services/storage/CloudflareStorageService";

const fieldClass =
  "w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/15";

export default function BusinessProfilePage() {
  const { activeBusiness } = useApp();

  if (!activeBusiness) {
    return (
      <Alert variant="warning" title="No hay un negocio seleccionado">
        Selecciona un negocio activo para administrar su perfil.
      </Alert>
    );
  }

  return (
    <BusinessProfileEditor
      key={activeBusiness.businessId}
      business={activeBusiness}
    />
  );
}

type BusinessProfileEditorProps = {
  business: NonNullable<ReturnType<typeof useApp>["activeBusiness"]>;
};

function BusinessProfileEditor({ business }: BusinessProfileEditorProps) {
  const { user, refreshOwnedBusinesses } = useApp();
  const { showToast } = useToast();

  // Información comercial
  const [name, setName] = React.useState<string>(business.name ?? "");

  const [shortDescription, setShortDescription] = React.useState<string>(
    business.shortDescription ?? "",
  );

  const [about, setAbout] = React.useState<string>(business.about ?? "");

  // Ubicación
  const [address, setAddress] = React.useState<string>(business.address ?? "");
  const [city, setCity] = React.useState<string>(business.city ?? "");
  const [state, setState] = React.useState<string>(business.state ?? "");

  // Contacto
  const [phone, setPhone] = React.useState<string>(business.phone ?? "");
  const [whatsapp, setWhatsapp] = React.useState<string>(
    business.whatsapp ?? "",
  );
  const [email, setEmail] = React.useState<string>(business.email ?? "");
  const [website, setWebsite] = React.useState<string>(business.website ?? "");

  // Estado de la interfaz
  const [saving, setSaving] = React.useState<boolean>(false);
  const [error, setError] = React.useState<string>("");

  // Estado provisional del interruptor.
  // Todavía no se conecta con Firestore.
  const [publicationEnabled, setPublicationEnabled] = React.useState<boolean>(
    business.publicationEnabled ?? true,
  );

  // Fotografías
  const coverImage: StoredImageReference | undefined =
    business.coverImage &&
    typeof business.coverImage === "object" &&
    "objectKey" in business.coverImage
      ? (business.coverImage as unknown as StoredImageReference)
      : undefined;

  const galleryImage: StoredImageReference | undefined =
    Array.isArray(business.galleryImages) &&
    business.galleryImages[0] &&
    typeof business.galleryImages[0] === "object" &&
    "objectKey" in business.galleryImages[0]
      ? (business.galleryImages[0] as unknown as StoredImageReference)
      : undefined;

  // Estado de aprobación
  const isPublished = business.status === "published";

  const canManagePublication = isPublished;

  const statusLabel =
    business.status === "published"
      ? "Publicado"
      : business.status === "pending_review"
        ? "En revisión"
        : "Borrador";

  const statusVariant: "success" | "warning" | "neutral" =
    business.status === "published"
      ? "success"
      : business.status === "pending_review"
        ? "warning"
        : "neutral";

  // Guardar información comercial
  const saveProfile = async (): Promise<void> => {
    if (!user.id) {
      setError("Tu sesión no está disponible. Inicia sesión nuevamente.");
      return;
    }

    if (!name.trim()) {
      setError("El nombre comercial es obligatorio.");
      return;
    }

    setSaving(true);
    setError("");

    try {
      await saveBusiness(user.id, business.businessId, {
        name: name.trim(),
        shortDescription: shortDescription.trim(),
        about: about.trim(),
        address: address.trim(),
        city: city.trim(),
        state: state.trim(),
        phone: phone.trim(),
        whatsapp: whatsapp.trim(),
        email: email.trim(),
        website: website.trim(),
      });

      await refreshOwnedBusinesses();

      showToast({
        variant: "success",
        title: "Perfil actualizado",
        description: "Los cambios se guardaron correctamente.",
      });
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No fue posible guardar el perfil.",
      );
    } finally {
      setSaving(false);
    }
  };

  // Actualizar fotografía principal
  const updateCover = async (image?: StoredImageReference): Promise<void> => {
    if (!user.id) {
      throw new Error("Inicia sesión nuevamente.");
    }

    await saveBusiness(user.id, business.businessId, {
      coverImage: image ?? null,
    });

    await refreshOwnedBusinesses();
  };

  // Actualizar fotografía adicional
  const updateGallery = async (image?: StoredImageReference): Promise<void> => {
    if (!user.id) {
      throw new Error("Inicia sesión nuevamente.");
    }

    await saveBusiness(user.id, business.businessId, {
      galleryImages: image ? [image] : [],
    });

    await refreshOwnedBusinesses();
  };

  // Interruptor visual provisional
  const handlePublicationToggle = (): void => {
    if (!canManagePublication) {
      return;
    }

    setPublicationEnabled((current: boolean) => !current);

    showToast({
      variant: "info",
      title: "Cambio visual",
      description:
        "El interruptor todavía no está conectado al servicio de publicación.",
    });
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-8">
      {/* Encabezado */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-soft text-brand">
            <Building2 className="h-5 w-5" />
          </span>

          <div>
            <h1 className="font-display text-2xl font-bold text-ink">
              Mi negocio
            </h1>

            <p className="text-sm text-ink-muted">
              Administra la información de tu establecimiento.
            </p>
          </div>
        </div>

        <Badge variant={statusVariant}>{statusLabel}</Badge>
      </header>

      {/* Publicación */}
      <Card padding="lg" className="space-y-5 rounded-2xl">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
            <Store className="h-5 w-5" />
          </span>

          <div>
            <h2 className="font-semibold text-ink">
              Publicación de mi negocio
            </h2>

            <p className="mt-1 text-sm text-ink-muted">
              Controla si tu establecimiento aparece en el directorio de
              DigitalizandoMX.
            </p>
          </div>
        </div>

        <div
          className={`rounded-xl border p-4 ${
            publicationEnabled && isPublished
              ? "border-emerald-500/30 bg-emerald-500/5"
              : "border-border bg-surface-secondary"
          }`}
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <span
                className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${
                  publicationEnabled && isPublished
                    ? "bg-emerald-500/10 text-emerald-600"
                    : "bg-surface-tertiary text-ink-muted"
                }`}
              >
                {publicationEnabled && isPublished ? (
                  <Eye className="h-5 w-5" />
                ) : (
                  <EyeOff className="h-5 w-5" />
                )}
              </span>

              <div>
                <p className="font-semibold text-ink">
                  {publicationEnabled && isPublished
                    ? "Tu negocio está visible"
                    : "Tu negocio no está visible"}
                </p>

                <p className="text-sm text-ink-muted">
                  {publicationEnabled && isPublished
                    ? "Los clientes pueden encontrar tu negocio."
                    : "Tu negocio no se mostrará públicamente."}
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={publicationEnabled}
              aria-label="Habilitar publicación del negocio"
              disabled={!canManagePublication}
              onClick={handlePublicationToggle}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-brand focus:ring-offset-2 ${
                publicationEnabled && isPublished
                  ? "bg-emerald-500"
                  : "bg-gray-400"
              } ${
                !canManagePublication
                  ? "cursor-not-allowed opacity-40"
                  : "cursor-pointer"
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  publicationEnabled ? "translate-x-6" : "translate-x-1"
                }`}
              />
            </button>
          </div>
        </div>

        {!canManagePublication && (
          <div className="flex items-start gap-3 rounded-xl border border-border bg-surface-secondary p-4">
            <LockKeyhole className="mt-0.5 h-5 w-5 shrink-0 text-ink-muted" />

            <div>
              <p className="text-sm font-semibold text-ink">
                Publicación todavía no disponible
              </p>

              <p className="mt-1 text-sm text-ink-muted">
                {business.status === "pending_review"
                  ? "Tu negocio está pendiente de revisión. Cuando sea aprobado podrás controlar su visibilidad."
                  : "Primero debes completar el proceso de revisión y aprobación."}
              </p>
            </div>
          </div>
        )}

        {canManagePublication && (
          <div className="flex items-start gap-2 text-sm text-ink-muted">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />

            <p>
              Deshabilitar la publicación oculta temporalmente tu negocio. No
              elimina tu información ni modifica su aprobación.
            </p>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-border pt-4">
          <span className="text-sm text-ink-muted">Estado de aprobación</span>

          <Badge variant={statusVariant}>{statusLabel}</Badge>
        </div>
      </Card>

      {/* Información comercial */}
      <Card padding="lg" className="space-y-5 rounded-2xl">
        <div>
          <h2 className="font-semibold text-ink">Información comercial</h2>

          <p className="text-sm text-ink-muted">
            Estos datos describen tu negocio en DigitalizandoMX.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5 text-sm font-medium text-ink">
            Nombre comercial *
            <input
              className={fieldClass}
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={100}
              required
            />
          </label>

          <label className="space-y-1.5 text-sm font-medium text-ink">
            Categoría
            <input
              className={`${fieldClass} opacity-70`}
              value={business.categoryLabel ?? ""}
              disabled
            />
          </label>

          <label className="space-y-1.5 text-sm font-medium text-ink sm:col-span-2">
            Descripción breve
            <textarea
              className={fieldClass}
              rows={2}
              value={shortDescription}
              onChange={(event) => setShortDescription(event.target.value)}
              maxLength={240}
            />
          </label>

          <label className="space-y-1.5 text-sm font-medium text-ink sm:col-span-2">
            Acerca de tu negocio
            <textarea
              className={fieldClass}
              rows={5}
              value={about}
              onChange={(event) => setAbout(event.target.value)}
              maxLength={3000}
            />
          </label>
        </div>
      </Card>

      {/* Ubicación */}
      <Card padding="lg" className="space-y-5 rounded-2xl">
        <div className="flex items-center gap-2">
          <MapPin className="h-5 w-5 text-brand" />
          <h2 className="font-semibold text-ink">Ubicación</h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5 text-sm font-medium text-ink sm:col-span-2">
            Dirección
            <input
              className={fieldClass}
              value={address}
              onChange={(event) => setAddress(event.target.value)}
            />
          </label>

          <label className="space-y-1.5 text-sm font-medium text-ink">
            Localidad o municipio
            <input
              className={fieldClass}
              value={city}
              onChange={(event) => setCity(event.target.value)}
            />
          </label>

          <label className="space-y-1.5 text-sm font-medium text-ink">
            Estado
            <input
              className={fieldClass}
              value={state}
              onChange={(event) => setState(event.target.value)}
            />
          </label>
        </div>
      </Card>

      {/* Contacto */}
      <Card padding="lg" className="space-y-5 rounded-2xl">
        <div className="flex items-center gap-2">
          <Phone className="h-5 w-5 text-brand" />
          <h2 className="font-semibold text-ink">Contacto</h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5 text-sm font-medium text-ink">
            Teléfono
            <input
              className={fieldClass}
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
          </label>

          <label className="space-y-1.5 text-sm font-medium text-ink">
            WhatsApp
            <input
              className={fieldClass}
              value={whatsapp}
              onChange={(event) => setWhatsapp(event.target.value)}
            />
          </label>

          <label className="space-y-1.5 text-sm font-medium text-ink">
            Correo electrónico
            <input
              type="email"
              className={fieldClass}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>

          <label className="space-y-1.5 text-sm font-medium text-ink">
            Sitio web
            <span className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-ink-muted" />

              <input
                type="url"
                className={fieldClass}
                value={website}
                onChange={(event) => setWebsite(event.target.value)}
                placeholder="https://"
              />
            </span>
          </label>
        </div>
      </Card>

      {/* Fotografías */}
      <Card padding="lg" className="space-y-5 rounded-2xl">
        <div className="flex items-center gap-2">
          <ImageIcon className="h-5 w-5 text-brand" />
          <h2 className="font-semibold text-ink">Fotografías</h2>
        </div>

        <p className="text-sm text-ink-muted">
          Las imágenes se almacenan en Cloudflare R2. Puedes reemplazarlas desde
          aquí.
        </p>

        <ImageUpload
          label="Fotografía principal del negocio"
          businessId={business.businessId}
          imageType="cover"
          value={coverImage}
          onChange={updateCover}
        />

        <div className="border-t border-border pt-5">
          <ImageUpload
            label="Fotografía adicional"
            businessId={business.businessId}
            imageType="gallery"
            value={galleryImage}
            onChange={updateGallery}
          />
        </div>
      </Card>

      {/* Mensajes de error */}
      {error && (
        <Alert variant="danger" title="No se pudieron guardar los cambios">
          {error}
        </Alert>
      )}

      {/* Guardar */}
      <div className="flex justify-end">
        <Button
          variant="brand"
          isLoading={saving}
          disabled={saving}
          onClick={() => void saveProfile()}
          leftIcon={<Save className="h-4 w-4" />}
        >
          Guardar cambios
        </Button>
      </div>
    </div>
  );
}
