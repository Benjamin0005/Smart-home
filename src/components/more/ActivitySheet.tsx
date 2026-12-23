import { useEffect, useMemo, useState } from "react";
import { ActivityIcon, PersonIcon, PlugIcon, SnowIcon, SparkIcon, TvIcon } from "../icons";
import { Row, Segmented, Sheet } from "../ui";
import { describeChange, errorText, fmtDay, fmtTime, rangeBounds, toMs, type Range, type SectionProps } from "./common";

interface LogEntry {
  when: number | string;
  entity_id?: string;
  state?: string;
  name?: string;
  message?: string;
  context_entity_id?: string;
  context_name?: string;
  context_user_id?: string;
}

const ICONS: Record<string, { icon: JSX.Element; tone: string }> = {
  climate: { icon: <SnowIcon width={18} height={18} />, tone: "blue" },
  media_player: { icon: <TvIcon width={18} height={18} />, tone: "purple" },
  automation: { icon: <SparkIcon width={18} height={18} />, tone: "orange" },
  person: { icon: <PersonIcon width={18} height={18} />, tone: "green" },
};

/** Actividad: qué cambió, cuándo y por qué (persona o automatización). */
export function ActivitySheet({ backend, entities, devices, names, onClose }: SectionProps) {
  const [range, setRange] = useState<Range>("today");
  const [entries, setEntries] = useState<LogEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const entityIds = useMemo(
    () => [
      ...devices.map((d) => d.id),
      ...Object.keys(entities).filter((id) => id.startsWith("automation.") || id.startsWith("person.")),
    ],
    [devices, entities],
  );
  const people = useMemo(() => {
    const map = new Map<string, string>();
    Object.values(entities)
      .filter((e) => e.entity_id.startsWith("person.") && e.attributes.user_id)
      .forEach((e) => map.set(String(e.attributes.user_id), String(e.attributes.friendly_name)));
    return map;
  }, [entities]);
  const idsKey = entityIds.join(",");

  useEffect(() => {
    let cancelled = false;
    const { start, end } = rangeBounds(range);
    setEntries(null);
    setError(null);
    backend
      .sendMessage<LogEntry[]>({
        type: "logbook/get_events",
        start_time: start.toISOString(),
        end_time: end.toISOString(),
        entity_ids: idsKey.split(","),
      })
      .then((list) => !cancelled && setEntries([...list].sort((a, b) => toMs(b.when) - toMs(a.when)).slice(0, 300)))
      .catch((e) => !cancelled && setError(errorText(e)));
    return () => {
      cancelled = true;
    };
  }, [backend, range, idsKey]);

  const cause = (e: LogEntry) => {
    if (e.context_entity_id?.startsWith("automation.") || e.context_name)
      return `por la automatización «${e.context_name ?? names(e.context_entity_id!)}»`;
    if (e.context_user_id) return `por ${people.get(e.context_user_id) ?? "una persona"}`;
    return "";
  };

  const groups = useMemo(() => {
    const out: { day: string; items: LogEntry[] }[] = [];
    for (const e of entries ?? []) {
      if (!e.entity_id || e.state === "unknown") continue;
      const day = fmtDay(toMs(e.when));
      if (out[out.length - 1]?.day !== day) out.push({ day, items: [] });
      out[out.length - 1].items.push(e);
    }
    return out;
  }, [entries]);

  return (
    <Sheet tall title="Actividad" onClose={onClose} right={<button type="button" className="nav-btn nav-btn--end" onClick={onClose}>Listo</button>}>
      <Segmented<Range> label="Periodo" value={range} onChange={setRange}
        options={[{ value: "today", label: "Hoy" }, { value: "yesterday", label: "Ayer" }, { value: "week", label: "7 días" }]} />
      {error && <p className="form-error">No se pudo cargar la actividad: {error}</p>}
      {!error && entries === null && <p className="hint">Cargando…</p>}
      {entries && groups.length === 0 && (
        <div className="empty-state">
          <ActivityIcon width={40} height={40} />
          <p>Sin actividad</p>
          <span>No hubo cambios en este periodo.</span>
        </div>
      )}
      {groups.map((g) => (
        <section key={g.day}>
          <h3 className="section-title">{g.day}</h3>
          <div className="list glass">
            {g.items.map((e, i) => {
              const domain = e.entity_id!.split(".")[0];
              const look = ICONS[domain] ?? { icon: <PlugIcon width={18} height={18} />, tone: stateTone(e.state) };
              const name = e.name ?? names(e.entity_id!);
              return (
                <Row key={`${e.entity_id}-${e.when}-${i}`} icon={look.icon} tone={look.tone}
                  title={`${name} ${e.state ? describeChange(e.entity_id!, e.state) : "se ejecutó"}`}
                  detail={[fmtTime(toMs(e.when)), cause(e)].filter(Boolean).join(" · ")} />
              );
            })}
          </div>
        </section>
      ))}
    </Sheet>
  );
}

const stateTone = (state?: string) => (state === "on" ? "yellow" : "gray");
