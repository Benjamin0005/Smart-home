import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { HassEntities, HassEntity } from "home-assistant-js-websocket";
import type { AutomationConfig, Backend } from "../backend/types";
import {
  newAutomationId,
  readMeta,
  toConfig,
  type CasaMeta,
  type CountdownMeta,
  type Power,
  type ScheduleMeta,
} from "./casa";

export interface AutomationItem {
  /** Entidad automation.* de Home Assistant. */
  entity: HassEntity;
  /** Id de configuración (automations.yaml); null si la automatización no es editable. */
  configId: string | null;
  config: AutomationConfig | null;
  meta: CasaMeta | null;
  enabled: boolean;
}

export interface CountdownItem extends AutomationItem {
  meta: CountdownMeta;
  configId: string;
}

export interface ScheduleItem extends AutomationItem {
  meta: ScheduleMeta;
  configId: string;
}

/** Las cuentas atrás ya ejecutadas se borran pasado este margen. */
const EXPIRED_AFTER_MS = 5 * 60 * 1000;

export function useAutomations(
  backend: Backend | null,
  entities: HassEntities | null,
  names: (entityId: string) => string,
  /** Evento de uso anónimo (solo se envía si la persona aceptó Análisis). */
  track: (event: string) => void = () => {},
) {
  const [configs, setConfigs] = useState<Record<string, AutomationConfig | null>>({});
  const [timeZone, setTimeZone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  const namesRef = useRef(names);
  namesRef.current = names;
  const trackRef = useRef(track);
  trackRef.current = track;
  const deleting = useRef(new Set<string>());

  useEffect(() => {
    if (!backend) return;
    backend
      .getTimeZone()
      .then(setTimeZone)
      .catch(() => {
        /* Se usa la del navegador. */
      });
  }, [backend]);

  const automationEntities = useMemo(
    () => (entities ? Object.values(entities).filter((e) => e.entity_id.startsWith("automation.")) : []),
    [entities],
  );
  const idsKey = automationEntities
    .map((e) => (e.attributes.id ? String(e.attributes.id) : ""))
    .filter(Boolean)
    .sort()
    .join("|");

  // Carga la configuración de cada automatización cuando aparece o desaparece alguna.
  useEffect(() => {
    if (!backend) return;
    let cancelled = false;
    const ids = idsKey ? idsKey.split("|") : [];
    Promise.all(
      ids.map((id) =>
        backend
          .getAutomation(id)
          .then((c) => [id, c] as const)
          .catch(() => [id, null] as const),
      ),
    ).then((pairs) => {
      if (!cancelled) setConfigs(Object.fromEntries(pairs));
    });
    return () => {
      cancelled = true;
    };
  }, [backend, idsKey]);

  const items: AutomationItem[] = useMemo(
    () =>
      automationEntities.map((entity) => {
        const configId = entity.attributes.id ? String(entity.attributes.id) : null;
        const config = configId ? (configs[configId] ?? null) : null;
        return { entity, configId, config, meta: readMeta(config), enabled: entity.state === "on" };
      }),
    [automationEntities, configs],
  );

  const save = useCallback(
    async (meta: CasaMeta, id?: string | null) => {
      if (!backend) throw new Error("Sin conexión");
      const configId = id ?? newAutomationId(meta.kind);
      const config = toConfig(meta, timeZone, namesRef.current);
      await backend.saveAutomation(configId, config);
      setConfigs((prev) => ({ ...prev, [configId]: { ...config, id: configId } }));
      trackRef.current(`${meta.kind}_save`);
      return configId;
    },
    [backend, timeZone],
  );

  const remove = useCallback(
    async (configId: string) => {
      if (!backend) throw new Error("Sin conexión");
      await backend.deleteAutomation(configId);
      setConfigs(({ [configId]: _removed, ...rest }) => rest);
    },
    [backend],
  );

  const setEnabled = useCallback(
    (item: AutomationItem, on: boolean) =>
      backend?.callService("automation", on ? "turn_on" : "turn_off", { entity_id: item.entity.entity_id }),
    [backend],
  );

  const run = useCallback(
    (item: AutomationItem) => {
      trackRef.current("automation_run");
      return backend?.callService("automation", "trigger", { entity_id: item.entity.entity_id });
    },
    [backend],
  );

  const countdowns = useMemo(
    () => items.filter((i): i is CountdownItem => i.meta?.kind === "countdown" && i.configId !== null),
    [items],
  );
  const schedules = useMemo(
    () => items.filter((i): i is ScheduleItem => i.meta?.kind === "schedule" && i.configId !== null),
    [items],
  );
  /** Lo que se muestra en la pestaña Automatizaciones: todo menos cuentas atrás y horarios de un aparato. */
  const rules = useMemo(
    () => items.filter((i) => i.meta?.kind !== "countdown" && i.meta?.kind !== "schedule"),
    [items],
  );

  const activeCountdown = useCallback(
    (entityId: string): CountdownItem | undefined =>
      countdowns
        .filter((c) => c.meta.entity === entityId && c.enabled && new Date(c.meta.at).getTime() > Date.now())
        .sort((a, b) => a.meta.at.localeCompare(b.meta.at))[0],
    [countdowns],
  );

  const schedulesFor = useCallback(
    (entityId: string) =>
      schedules.filter((s) => s.meta.entity === entityId).sort((a, b) => a.meta.time.localeCompare(b.meta.time)),
    [schedules],
  );

  /** Programa una cuenta atrás (reemplaza la que hubiera para ese aparato). */
  const startCountdown = useCallback(
    async (entityId: string, action: Power, ms: number) => {
      for (const c of countdowns.filter((c) => c.meta.entity === entityId)) await remove(c.configId);
      await save({ kind: "countdown", entity: entityId, action, at: new Date(Date.now() + ms).toISOString() });
    },
    [countdowns, remove, save],
  );

  // Limpieza: borra las cuentas atrás que ya pasaron.
  useEffect(() => {
    for (const c of countdowns) {
      const expired = Date.now() - new Date(c.meta.at).getTime() > EXPIRED_AFTER_MS;
      const finished = !c.enabled && new Date(c.meta.at).getTime() < Date.now();
      if ((expired || finished) && !deleting.current.has(c.configId)) {
        deleting.current.add(c.configId);
        remove(c.configId)
          .catch(() => {
            /* Se reintenta la próxima vez. */
          })
          .finally(() => deleting.current.delete(c.configId));
      }
    }
  }, [countdowns, remove]);

  return { items, rules, save, remove, setEnabled, run, activeCountdown, schedulesFor, startCountdown, timeZone };
}

export type AutomationsApi = ReturnType<typeof useAutomations>;
