import { useState } from "react";
import type { HassEntities } from "home-assistant-js-websocket";
import type { Backend, Registry } from "../../backend/types";
import type { PrivacyApi } from "../../privacy/usePrivacy";
import { POLICY_VERSION } from "../../privacy/consent";
import type { Settings } from "../../settings";
import { DocIcon, ExternalIcon, HomeIcon, PersonIcon, PlugIcon, ServerIcon, ShieldIcon, SparkIcon } from "../icons";
import { PrivacyView } from "../PrivacyView";
import { Row, Sheet } from "../ui";
import { CONTROLLABLE, domainOf, type SettingsProps } from "./common";
import { DevicesSheet } from "./DevicesSheet";
import { IntegrationsSheet } from "./IntegrationsSheet";
import { PeopleSheet } from "./PeopleSheet";
import { RoomsSheet } from "./RoomsSheet";
import { SystemSheet } from "./SystemSheet";

type Section = "rooms" | "devices" | "integrations" | "people" | "system" | "privacy";

interface Props {
  backend: Backend | null;
  entities: HassEntities | null;
  registry: Registry;
  reloadRegistry: () => Promise<void>;
  config: Settings | null;
  online: boolean;
  haUrl: string | null;
  notify: SettingsProps["notify"];
  onOpenConnection: () => void;
  privacy: PrivacyApi;
  onPurgeHistory: (keepDays: number) => Promise<void>;
  onShowPolicy: () => void;
}

const METHOD_TEXT: Record<string, string> = {
  accept_all: "Aceptaste todo",
  reject_all: "Solo lo necesario",
  custom: "Elección personalizada",
  withdraw: "Consentimiento retirado",
};

/** Ajustes: una sola pantalla para la conexión, la casa, Home Assistant y la privacidad. */
export function SettingsView(props: Props) {
  const { backend, entities, registry, config, online, haUrl, privacy } = props;
  const [section, setSection] = useState<Section | null>(null);
  const connected = Boolean(backend && entities);
  const close = () => setSection(null);
  const sectionProps: SettingsProps | null =
    backend && entities
      ? { backend, entities, registry, reloadRegistry: props.reloadRegistry, haUrl, notify: props.notify, onClose: close }
      : null;

  const devices = registry.entities.filter((e) => CONTROLLABLE.has(domainOf(e.entity_id)) && !e.disabled_by && !e.entity_category);
  const hidden = devices.filter((e) => e.hidden_by).length;
  const people = Object.values(entities ?? {}).filter((e) => e.entity_id.startsWith("person."));
  const updates = Object.values(entities ?? {}).filter((e) => e.entity_id.startsWith("update.") && e.state === "on").length;
  const needs = connected ? undefined : () => props.notify("Conéctate a Home Assistant para usar esta sección");

  return (
    <>
      <header className="topbar">
        <div>
          <h1>Ajustes</h1>
          <p className="subtitle">Todo en un solo lugar</p>
        </div>
      </header>

      <div className="list glass">
        <Row icon={<ServerIcon width={18} height={18} />}
          tone={backend?.kind === "ha" ? (online ? "green" : "orange") : "gray"}
          title="Conexión a Home Assistant"
          detail={backend?.kind === "demo" ? "Modo demo" : config?.url ? `${config.url}${online ? "" : " · reconectando"}` : "Sin conectar"}
          onClick={props.onOpenConnection} />
      </div>

      <h2 className="room__title">Tu casa</h2>
      <div className="list glass">
        <Row icon={<HomeIcon width={18} height={18} />} tone="blue" title="Habitaciones" detail={`${registry.areas.length} habitaciones`}
          onClick={needs ?? (() => setSection("rooms"))} />
        <Row icon={<PlugIcon width={18} height={18} />} tone="orange" title="Dispositivos"
          detail={`${devices.length} dispositivos${hidden ? ` · ${hidden} ocultos` : ""}`} onClick={needs ?? (() => setSection("devices"))} />
        <Row icon={<PersonIcon width={18} height={18} />} tone="green" title="Personas" detail={`${people.length} persona${people.length === 1 ? "" : "s"}`}
          onClick={needs ?? (() => setSection("people"))} />
      </div>

      <h2 className="room__title">Home Assistant</h2>
      <div className="list glass">
        <Row icon={<ServerIcon width={18} height={18} />} tone="purple" title="Integraciones" detail="Tuya, Gree y las demás · agregar nuevas"
          onClick={needs ?? (() => setSection("integrations"))} />
        <Row icon={<SparkIcon width={18} height={18} />} tone={updates ? "orange" : "gray"} title="Sistema"
          detail={updates ? `${updates} actualización${updates === 1 ? "" : "es"} disponible${updates === 1 ? "" : "s"}` : "Ubicación, zona horaria, reiniciar"}
          onClick={needs ?? (() => setSection("system"))} />
        {haUrl && (
          <Row icon={<ExternalIcon width={18} height={18} />} tone="gray" title="Abrir Home Assistant" detail="Opciones avanzadas"
            onClick={() => window.open(`${haUrl}/config/dashboard`, "_blank", "noopener")} />
        )}
      </div>

      <h2 className="room__title">Privacidad</h2>
      <div className="list glass">
        <Row icon={<ShieldIcon width={18} height={18} />} tone="blue" title="Privacidad y cookies"
          detail={privacy.consent ? METHOD_TEXT[privacy.consent.method] : "Aún no decides"} onClick={() => setSection("privacy")} />
        <Row icon={<DocIcon width={18} height={18} />} tone="gray" title="Política de privacidad" detail={`Versión ${POLICY_VERSION}`} onClick={props.onShowPolicy} />
      </div>

      {sectionProps && section === "rooms" && <RoomsSheet {...sectionProps} />}
      {sectionProps && section === "devices" && <DevicesSheet {...sectionProps} />}
      {sectionProps && section === "people" && <PeopleSheet {...sectionProps} />}
      {sectionProps && section === "integrations" && <IntegrationsSheet {...sectionProps} />}
      {sectionProps && section === "system" && <SystemSheet {...sectionProps} />}
      {section === "privacy" && (
        <Sheet tall title="Privacidad y cookies" onClose={close} right={<button type="button" className="nav-btn nav-btn--end" onClick={close}>Listo</button>}>
          <PrivacyView embedded privacy={privacy} canPurgeHistory={backend?.kind === "ha"} onPurgeHistory={props.onPurgeHistory}
            onShowPolicy={props.onShowPolicy} notify={props.notify} />
        </Sheet>
      )}
    </>
  );
}
