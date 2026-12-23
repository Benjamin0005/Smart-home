import { useState } from "react";
import type { Choices } from "../privacy/consent";
import { Sheet, Toggle } from "./ui";

/** Descripción de cada categoría: lo que se muestra en el banner, la configuración y la pestaña Privacidad. */
export const CATEGORIES: { key: keyof Choices | "necessary"; title: string; text: string }[] = [
  {
    key: "necessary",
    title: "Necesarias",
    text: "Dirección y token de Home Assistant, identificador aleatorio del dispositivo y esta decisión. Sin ellas la app no puede conectarse a tu casa. Siempre activas.",
  },
  {
    key: "preferences",
    title: "Preferencias",
    text: "Recordar la última pestaña y habitación que abriste. Se guarda solo en este dispositivo.",
  },
  {
    key: "analytics",
    title: "Análisis",
    text: "Contar de forma anónima qué funciones se usan (por ejemplo «se encendió un dispositivo»), sin nombres de dispositivos ni de tu casa. Se guarda 90 días en el servidor de Casa de tu homelab.",
  },
];

interface BannerProps {
  onAcceptAll: () => void;
  onRejectAll: () => void;
  onConfigure: () => void;
  onPolicy: () => void;
}

export function CookieBanner({ onAcceptAll, onRejectAll, onConfigure, onPolicy }: BannerProps) {
  return (
    <section className="cookie-banner glass glass--thick" role="region" aria-labelledby="cookie-title">
      <h2 id="cookie-title">Tu privacidad</h2>
      <p>
        Casa guarda en este dispositivo lo necesario para conectarse a tu casa. Con tu permiso, también recordará tus
        preferencias y medirá el uso de forma anónima para mejorar la app. Nunca registramos nombres de dispositivos ni
        de tu casa, y no compartimos nada con terceros.
      </p>
      {/* Rechazar es tan fácil como aceptar: mismo tamaño y mismo estilo. */}
      <div className="cookie-banner__actions">
        <button type="button" className="btn btn--choice" onClick={onRejectAll}>
          Rechazar
        </button>
        <button type="button" className="btn btn--choice" onClick={onAcceptAll}>
          Aceptar todo
        </button>
      </div>
      <div className="cookie-banner__links">
        <button type="button" className="link-btn" onClick={onConfigure}>
          Configurar
        </button>
        <button type="button" className="link-btn" onClick={onPolicy}>
          Política de privacidad
        </button>
      </div>
    </section>
  );
}

interface ConsentSheetProps {
  initial: Choices;
  onSave: (choices: Choices) => void;
  onClose: () => void;
  onPolicy: () => void;
}

/** Configuración por categorías. Nada viene marcado de antemano. */
export function ConsentSheet({ initial, onSave, onClose, onPolicy }: ConsentSheetProps) {
  const [choices, setChoices] = useState<Choices>(initial);
  return (
    <Sheet
      title="Configurar cookies"
      onClose={onClose}
      left={
        <button type="button" className="nav-btn" onClick={onClose}>
          Cancelar
        </button>
      }
    >
      <CategoryList choices={choices} onChange={setChoices} />
      <button type="button" className="btn btn--primary" onClick={() => onSave(choices)}>
        Guardar elección
      </button>
      <button type="button" className="link-btn" onClick={onPolicy}>
        Leer la política de privacidad
      </button>
    </Sheet>
  );
}

export function CategoryList({ choices, onChange }: { choices: Choices; onChange: (c: Choices) => void }) {
  return (
    <div className="list glass">
      {CATEGORIES.map((c) => {
        const locked = c.key === "necessary";
        const checked = locked ? true : choices[c.key as keyof Choices];
        return (
          <div key={c.key} className="category">
            <div className="category__head">
              <span className="row__title">{c.title}</span>
              <Toggle
                label={c.title}
                checked={checked}
                disabled={locked}
                onChange={(v) => !locked && onChange({ ...choices, [c.key]: v })}
              />
            </div>
            <p className="category__text">{c.text}</p>
          </div>
        );
      })}
    </div>
  );
}
