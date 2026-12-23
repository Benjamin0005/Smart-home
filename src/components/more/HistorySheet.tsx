import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { HVAC_MODES, label } from "../../labels";
import { ChartIcon } from "../icons";
import { Segmented, Sheet } from "../ui";
import { errorText, fmtDuration, fmtTime, rangeBounds, stateIsOn, toMs, type Range, type SectionProps } from "./common";

interface HistoryPoint {
  s: string;
  lu?: number | string;
  lc?: number | string;
  a?: { current_temperature?: number; temperature?: number };
}
type HistoryResult = Record<string, HistoryPoint[]>;

interface Segment {
  from: number;
  to: number;
  on: boolean;
}

const pointTime = (p: HistoryPoint) => toMs((p.lu ?? p.lc ?? 0) as number | string);

function toSegments(entityId: string, points: HistoryPoint[], start: number, end: number): Segment[] {
  const sorted = [...points].sort((a, b) => pointTime(a) - pointTime(b));
  return sorted
    .map((p, i) => ({
      from: Math.max(start, pointTime(p)),
      to: i + 1 < sorted.length ? Math.min(end, pointTime(sorted[i + 1])) : end,
      on: stateIsOn(entityId, p.s),
    }))
    .filter((s) => s.to > s.from);
}

function ticks(start: number, end: number): { t: number; text: string }[] {
  const span = end - start;
  const out: { t: number; text: string }[] = [];
  if (span > 2 * 86_400_000) {
    const d = new Date(start);
    d.setHours(24, 0, 0, 0);
    for (; d.getTime() < end; d.setDate(d.getDate() + 1))
      out.push({ t: d.getTime(), text: d.toLocaleDateString("es", { weekday: "short" }) });
  } else {
    const d = new Date(start);
    d.setMinutes(0, 0, 0);
    d.setHours(Math.ceil((d.getHours() + (start > d.getTime() ? 1 : 0)) / 6) * 6);
    for (; d.getTime() < end; d.setHours(d.getHours() + 6)) out.push({ t: d.getTime(), text: `${String(d.getHours()).padStart(2, "0")}:00` });
  }
  return out;
}

/** Historial: cuándo estuvo encendido cada aparato y la temperatura del aire. */
export function HistorySheet({ backend, devices, onClose }: SectionProps) {
  const [range, setRange] = useState<Range>("today");
  const [data, setData] = useState<{ switches: HistoryResult; climate: HistoryResult } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { start, end } = useMemo(() => rangeBounds(range), [range]);

  const switchIds = devices.filter((d) => d.domain !== "climate").map((d) => d.id);
  const climateIds = devices.filter((d) => d.domain === "climate").map((d) => d.id);
  const key = [...switchIds, ...climateIds].join(",");

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(null);
    const base = { type: "history/history_during_period", start_time: start.toISOString(), end_time: end.toISOString(), significant_changes_only: false };
    Promise.all([
      switchIds.length
        ? backend.sendMessage<HistoryResult>({ ...base, entity_ids: switchIds, minimal_response: true, no_attributes: true })
        : Promise.resolve({}),
      climateIds.length
        ? backend.sendMessage<HistoryResult>({ ...base, entity_ids: climateIds, minimal_response: false, no_attributes: false })
        : Promise.resolve({}),
    ])
      .then(([switches, climate]) => !cancelled && setData({ switches, climate }))
      .catch((e) => !cancelled && setError(errorText(e)));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backend, key, start, end]);

  const s = start.getTime();
  const e = end.getTime();

  return (
    <Sheet tall title="Historial" onClose={onClose} right={<button type="button" className="nav-btn nav-btn--end" onClick={onClose}>Listo</button>}>
      <Segmented<Range> label="Periodo" value={range} onChange={setRange}
        options={[{ value: "today", label: "Hoy" }, { value: "yesterday", label: "Ayer" }, { value: "week", label: "7 días" }]} />
      {error && <p className="form-error">No se pudo cargar el historial: {error}</p>}
      {!error && !data && <p className="hint">Cargando…</p>}

      {data &&
        climateIds.map((id) => {
          const points = (data.climate[id] ?? [])
            .map((p) => ({ t: pointTime(p), current: p.a?.current_temperature, target: p.a?.temperature, mode: p.s }))
            .filter((p) => p.t >= s - 3_600_000)
            .sort((a, b) => a.t - b.t);
          const name = devices.find((d) => d.id === id)?.name ?? id;
          return <TemperatureChart key={id} name={name} points={points} start={s} end={e} />;
        })}

      {data && switchIds.length > 0 && (
        <section className="card glass history">
          <header className="card__head">
            <h3>Encendido</h3>
          </header>
          {switchIds.map((id) => (
            <Timeline key={id} name={devices.find((d) => d.id === id)?.name ?? id}
              segments={toSegments(id, data.switches[id] ?? [], s, e)} start={s} end={e} />
          ))}
          <div className="tl__axis" aria-hidden="true">
            {ticks(s, e).map((t) => (
              <span key={t.t} style={{ left: `${((t.t - s) / (e - s)) * 100}%` }}>{t.text}</span>
            ))}
          </div>
        </section>
      )}

      {data && switchIds.length === 0 && climateIds.length === 0 && (
        <div className="empty-state">
          <ChartIcon width={40} height={40} />
          <p>Sin dispositivos</p>
        </div>
      )}
    </Sheet>
  );
}

/* ---------- Línea de tiempo encendido/apagado ---------- */

function Timeline({ name, segments, start, end }: { name: string; segments: Segment[]; start: number; end: number }) {
  const [selected, setSelected] = useState<Segment | null>(null);
  const on = segments.filter((s) => s.on);
  const total = on.reduce((sum, s) => sum + (s.to - s.from), 0);
  const pct = (t: number) => ((t - start) / (end - start)) * 100;

  return (
    <div className="tl">
      <div className="tl__head">
        <span className="tl__name">{name}</span>
        <span className="tl__total">{total ? `Encendido ${fmtDuration(total)}` : "No se encendió"}</span>
      </div>
      <div className="tl__bar" role="img" aria-label={`${name}: encendido ${fmtDuration(total)}`}>
        {on.map((s) => (
          <button
            key={s.from}
            type="button"
            className={`tl__seg ${selected === s ? "tl__seg--sel" : ""}`}
            style={{ left: `${pct(s.from)}%`, width: `max(4px, calc(${pct(s.to) - pct(s.from)}% - 2px))` }}
            aria-label={`Encendido de ${fmtTime(s.from)} a ${fmtTime(s.to)}`}
            onClick={() => setSelected(selected === s ? null : s)}
          />
        ))}
      </div>
      {selected && (
        <p className="tl__detail">
          Encendido de {fmtTime(selected.from)} a {fmtTime(selected.to)} · {fmtDuration(selected.to - selected.from)}
        </p>
      )}
    </div>
  );
}

/* ---------- Gráfico de temperatura del aire ---------- */

interface TempPoint {
  t: number;
  current?: number;
  target?: number;
  mode: string;
}

const W = 340;
const H = 200;
const PAD = { l: 30, r: 70, t: 14, b: 26 };

function TemperatureChart({ name, points, start, end }: { name: string; points: TempPoint[]; start: number; end: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);

  const values = points.flatMap((p) => [p.current, p.target]).filter((v): v is number => typeof v === "number");
  if (values.length === 0) {
    return (
      <section className="card glass history">
        <header className="card__head"><h3>{name}</h3></header>
        <p className="card__empty">Sin datos de temperatura en este periodo.</p>
      </section>
    );
  }
  const yMin = Math.floor(Math.min(...values) - 1);
  const yMax = Math.ceil(Math.max(...values) + 1);
  const x = (t: number) => PAD.l + ((Math.max(start, t) - start) / (end - start)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + ((yMax - v) / (yMax - yMin)) * (H - PAD.t - PAD.b);

  const withCurrent = points.filter((p) => typeof p.current === "number");
  const withTarget = points.filter((p) => typeof p.target === "number");
  const currentPath = withCurrent.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.current!).toFixed(1)}`).join(" ");
  // Objetivo: escalón (cambia de golpe cuando alguien lo ajusta).
  const targetPath = withTarget
    .map((p, i) => (i ? `H${x(p.t).toFixed(1)} V${y(p.target!).toFixed(1)}` : `M${x(p.t).toFixed(1)},${y(p.target!).toFixed(1)}`))
    .join(" ") + (withTarget.length ? ` H${x(end).toFixed(1)}` : "");

  const gridValues = Array.from({ length: 4 }, (_, i) => yMin + ((yMax - yMin) * i) / 3).map((v) => Math.round(v));
  const lastCurrent = withCurrent[withCurrent.length - 1];
  const lastTarget = withTarget[withTarget.length - 1];
  let labelCurrentY = lastCurrent ? y(lastCurrent.current!) : 0;
  let labelTargetY = lastTarget ? y(lastTarget.target!) : 0;
  if (lastCurrent && lastTarget && Math.abs(labelCurrentY - labelTargetY) < 14) {
    const mid = (labelCurrentY + labelTargetY) / 2;
    const up = labelCurrentY <= labelTargetY;
    labelCurrentY = mid + (up ? -8 : 8);
    labelTargetY = mid + (up ? 8 : -8);
  }

  const onMove = (ev: PointerEvent<SVGRectElement>) => {
    const rect = svgRef.current!.getBoundingClientRect();
    const vx = ((ev.clientX - rect.left) / rect.width) * W;
    const t = start + ((vx - PAD.l) / (W - PAD.l - PAD.r)) * (end - start);
    let best = 0;
    points.forEach((p, i) => {
      if (Math.abs(p.t - t) < Math.abs(points[best].t - t)) best = i;
    });
    setHover(best);
  };
  const h = hover !== null ? points[hover] : null;
  const sampled = points.filter((_, i) => i % Math.max(1, Math.ceil(points.length / 48)) === 0);

  return (
    <section className="card glass history">
      <header className="card__head">
        <div>
          <h3>{name}</h3>
          <span>Temperatura</span>
        </div>
        <button type="button" className="link-btn" onClick={() => setTable(!table)}>
          {table ? "Ver gráfico" : "Ver como tabla"}
        </button>
      </header>

      <div className="legend">
        <span><i className="legend__line legend__line--current" /> Interior</span>
        <span><i className="legend__line legend__line--target" /> Objetivo</span>
      </div>

      {table ? (
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Hora</th><th>Interior</th><th>Objetivo</th><th>Aire</th></tr></thead>
            <tbody>
              {sampled.map((p) => (
                <tr key={p.t}>
                  <td>{new Date(p.t).toLocaleString("es", { weekday: "short", hour: "2-digit", minute: "2-digit" })}</td>
                  <td>{p.current ?? "—"}°</td>
                  <td>{p.target ?? "—"}°</td>
                  <td>{p.mode === "off" ? "Apagado" : label(HVAC_MODES, p.mode)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="chart">
          <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Temperatura de ${name}`}>
            {gridValues.map((v) => (
              <g key={v}>
                <line className="chart__grid" x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} />
                <text className="chart__axis" x={PAD.l - 6} y={y(v) + 4} textAnchor="end">{v}°</text>
              </g>
            ))}
            {ticks(start, end).map((t) => (
              <text key={t.t} className="chart__axis" x={x(t.t)} y={H - 8} textAnchor="middle">{t.text}</text>
            ))}
            <path className="chart__target" d={targetPath} />
            <path className="chart__current" d={currentPath} />
            {lastCurrent && (
              <text className="chart__label" x={x(lastCurrent.t) + 6} y={labelCurrentY + 4}>Interior {lastCurrent.current}°</text>
            )}
            {lastTarget && (
              <text className="chart__label" x={x(end) + 6} y={labelTargetY + 4}>Objetivo {lastTarget.target}°</text>
            )}
            {h && (
              <g>
                <line className="chart__cross" x1={x(h.t)} x2={x(h.t)} y1={PAD.t} y2={H - PAD.b} />
                {typeof h.current === "number" && <circle className="chart__dot chart__dot--current" cx={x(h.t)} cy={y(h.current)} r={4} />}
                {typeof h.target === "number" && <circle className="chart__dot chart__dot--target" cx={x(h.t)} cy={y(h.target)} r={4} />}
              </g>
            )}
            <rect className="chart__hit" x={PAD.l} y={0} width={W - PAD.l - PAD.r} height={H}
              onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)} />
          </svg>
          {h && (
            <div className="chart__tip glass glass--thick" style={{ left: `${(x(h.t) / W) * 100}%` }}>
              <b>{new Date(h.t).toLocaleString("es", { weekday: "short", hour: "2-digit", minute: "2-digit" })}</b>
              <span>Interior: {h.current ?? "—"}°C</span>
              <span>Objetivo: {h.target ?? "—"}°C</span>
              <span>{h.mode === "off" ? "Aire apagado" : `Aire en ${label(HVAC_MODES, h.mode)}`}</span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
