import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { t } from '../../i18n/index.js';

export interface MonthPoint {
  /** 1-12 */
  month: number;
  year: number;
  total: number;
}

interface MonthChartProps {
  /** Names the chart for assistive tech. */
  title: string;
  /** One point per calendar month, oldest first, no gaps. */
  points: MonthPoint[];
  /** Months drawn at full strength; the others are dimmed. */
  active: boolean[];
  onSelect: (index: number) => void;
  formatValue: (value: number) => string;
  /** Compact form for the axis, the peak label and the average. */
  formatTick: (value: number) => string;
}

/** Minimum height; the chart grows to fill a taller container. */
const HEIGHT = 340;
const TOP = 26;
const BOTTOM = 46;
const LEFT = 46;
const RIGHT = 6;
const monthKey = (point: MonthPoint) => `${point.year}/${point.month}`;

/** A round axis top and step, giving three to five gridlines. */
function axis(max: number): { top: number; step: number } {
  if (max <= 0) return { top: 1, step: 1 };
  const pow = 10 ** Math.floor(Math.log10(max));
  const lead = max / pow;
  const step = (lead <= 1 ? 0.25 : lead <= 2 ? 0.5 : lead <= 5 ? 1 : 2) * pow;
  return { top: Math.ceil(max / step) * step, step };
}

/**
 * Net spend per month as bars: years are banded on the axis, the peak is labelled, a dashed line
 * marks the average month (every month shown, empty ones included), hovering or
 * arrowing to a month shows its figure and Enter/click picks it. Drawn in SVG so it follows the
 * theme tokens and the UI typeface without a chart library.
 */
export function MonthChart({ title, points, active, onSelect, formatValue, formatTick }: MonthChartProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(760);
  const [height, setHeight] = useState(HEIGHT);
  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null);
  const hoverIndex = hoveredMonth === null ? -1 : points.findIndex(point => monthKey(point) === hoveredMonth);
  const hover = hoverIndex < 0 ? null : hoverIndex;

  useEffect(() => {
    if (hoveredMonth !== null && !points.some(point => monthKey(point) === hoveredMonth)) setHoveredMonth(null);
  }, [points, hoveredMonth]);

  useEffect(() => {
    const el = wrap.current;
    // jsdom has no ResizeObserver; the default width is fine there.
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.max(200, entry.contentRect.width));
      setHeight(Math.max(HEIGHT, entry.contentRect.height));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const geometry = useMemo(() => {
    const plotW = width - LEFT - RIGHT;
    const plotH = height - TOP - BOTTOM;
    const step = plotW / Math.max(points.length, 1);
    const barW = Math.min(34, Math.max(2, step - (step > 8 ? 2 : 1)));
    const { top, step: tickStep } = axis(Math.max(0, ...points.map(p => p.total)));
    const ticks = Array.from({ length: Math.round(top / tickStep) + 1 }, (_, i) => i * tickStep);
    const y = (value: number) => TOP + plotH * (1 - value / top);
    // Consecutive months of one year form a band that carries the year label.
    const years: { year: number; from: number; to: number }[] = [];
    points.forEach((p, i) => {
      const last = years.at(-1);
      if (last?.year === p.year) last.to = i;
      else years.push({ year: p.year, from: i, to: i });
    });
    let peak = -1;
    points.forEach((p, i) => {
      if (active[i] && p.total > 0 && (peak < 0 || p.total > points[peak].total)) peak = i;
    });
    const average = points.reduce((sum, p) => sum + p.total, 0) / Math.max(points.length, 1);
    return { plotW, plotH, step, barW, ticks, y, years, peak, average };
  }, [width, height, points, active]);

  const { plotH, step, barW, ticks, y, years, peak, average } = geometry;
  const centre = (i: number) => LEFT + i * step + step / 2;
  const baseline = TOP + plotH;
  const labelEvery = Math.max(1, Math.ceil(22 / step));

  const onKeyDown = (e: KeyboardEvent) => {
    if (points.length === 0) {
      setHoveredMonth(null);
      return;
    }
    const last = points.length - 1;
    const at = hover ?? last;
    if (e.key === 'ArrowLeft') setHoveredMonth(monthKey(points[Math.max(0, at - 1)]));
    else if (e.key === 'ArrowRight') setHoveredMonth(monthKey(points[Math.min(last, at + 1)]));
    else if (e.key === 'Home') setHoveredMonth(monthKey(points[0]));
    else if (e.key === 'End') setHoveredMonth(monthKey(points[last]));
    else if ((e.key === 'Enter' || e.key === ' ') && hover !== null) onSelect(hover);
    else return;
    e.preventDefault();
  };

  const shown = hover !== null ? points[hover] : null;

  return (
    <div
      ref={wrap}
      role="group"
      tabIndex={0}
      aria-label={t('dash.chart.keys', { title })}
      onKeyDown={onKeyDown}
      onMouseLeave={() => setHoveredMonth(null)}
      onBlur={() => setHoveredMonth(null)}
      className="relative min-h-[340px] flex-1 rounded-lg"
    >
      {/* Absolute, so the drawing never props its container open: the container's own height drives it. */}
      <svg
        role="img"
        aria-label={t('dash.chart.summary', { title, count: points.length, average: formatValue(Math.round(average)) })}
        width={width}
        height={height}
        className="absolute inset-0 block"
      >
        {ticks.map(tick => (
          <g key={tick}>
            <line x1={LEFT} x2={width - RIGHT} y1={y(tick)} y2={y(tick)} stroke="var(--line)" strokeWidth={1} />
            <text x={LEFT - 8} y={y(tick) + 4} textAnchor="end" fontSize={11} fill="var(--muted)">{formatTick(tick)}</text>
          </g>
        ))}

        {years.map((band, i) => {
          const x0 = LEFT + band.from * step;
          const x1 = LEFT + (band.to + 1) * step;
          return (
            <g key={band.year}>
              {i > 0 && <line x1={x0} x2={x0} y1={TOP} y2={baseline + 30} stroke="var(--line)" strokeWidth={1} />}
              {/* A band too narrow for the full year (side-panel width) gets the short form, ’26; the newest year
                  always shows, flush with the right edge when its band is narrower than the label. */}
              {(x1 - x0 >= 16 || i === years.length - 1) && (
                <text
                  x={x1 - x0 >= 16 ? (x0 + x1) / 2 : x1}
                  y={baseline + 34}
                  textAnchor={x1 - x0 >= 16 ? 'middle' : 'end'}
                  fontSize={12}
                  fontWeight={600}
                  fill="var(--fg)"
                >
                  {x1 - x0 >= 34 ? band.year : `’${String(band.year).slice(2)}`}
                </text>
              )}
            </g>
          );
        })}

        {hover !== null && <rect x={LEFT + hover * step} y={TOP} width={step} height={plotH} fill="var(--fg)" opacity={0.06} />}

        {points.map((p, i) => {
          const h = Math.max(p.total > 0 ? 2 : 0, baseline - y(p.total));
          const r = Math.min(4, barW / 2, h);
          const x = centre(i) - barW / 2;
          return (
            <g key={`${p.month}/${p.year}`}>
              {h > 0 && (
                <path
                  d={`M${x},${baseline}v${-(h - r)}q0,${-r} ${r},${-r}h${barW - 2 * r}q${r},0 ${r},${r}v${h - r}z`}
                  fill={hover === i ? 'var(--accent-strong)' : 'var(--accent-fill)'}
                  opacity={active[i] ? 1 : 0.28}
                />
              )}
              {(points.length - 1 - i) % labelEvery === 0 && (
                <text x={centre(i)} y={baseline + 15} textAnchor="middle" fontSize={10} fill="var(--muted)">{p.month}</text>
              )}
            </g>
          );
        })}

        {peak >= 0 && hover === null && (
          <text
            x={Math.min(width - RIGHT - 24, Math.max(LEFT + 24, centre(peak)))}
            y={y(points[peak].total) - 7}
            textAnchor="middle"
            fontSize={11}
            fontWeight={600}
            fill="var(--fg)"
          >
            {formatTick(points[peak].total)}
          </text>
        )}

        {average > 0 && (
          <g data-testid="chart-average">
            <line x1={LEFT} x2={width - RIGHT} y1={y(average)} y2={y(average)} stroke="var(--fg)" strokeWidth={1.25} strokeDasharray="5 4" opacity={0.7} />
            {/* The halo keeps the label legible where it crosses a bar. */}
            <text x={LEFT + 6} y={y(average) - 6} fontSize={11} fontWeight={600} fill="var(--fg)" stroke="var(--card)" strokeWidth={4} paintOrder="stroke">
              {t('dash.chart.average', { amount: formatTick(average) })}
            </text>
          </g>
        )}

        {/* Hit targets: the whole column, not just the bar. */}
        {points.map((p, i) => (
          <rect
            key={`${p.month}/${p.year}`}
            data-month={`${p.month}/${p.year}`}
            x={LEFT + i * step}
            y={TOP}
            width={step}
            height={plotH + BOTTOM}
            fill="transparent"
            className="cursor-pointer"
            onMouseEnter={() => setHoveredMonth(monthKey(p))}
            onClick={() => onSelect(i)}
          />
        ))}
      </svg>

      {shown && hover !== null && (
        <div
          role="status"
          data-testid="chart-tip"
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg border border-line bg-card px-3 py-2 text-xs shadow-lg"
          style={{ left: Math.min(width - 84, Math.max(84, centre(hover))), top: Math.max(54, y(shown.total) - 8) }}
        >
          <p className="text-muted">{t('dash.chart.monthOf', { month: shown.month, year: shown.year })}</p>
          <p className="num text-sm font-semibold">{formatValue(shown.total)}</p>
        </div>
      )}
    </div>
  );
}

/** Below this width the twelve month columns would scroll sideways, so the grid turns on its side. */
const WIDE_MATRIX = 736;

/**
 * The same figures as a grid, the busier cells tinted: one row per year and twelve month columns,
 * or, when narrow, one row per month and a column per year.
 */
export function MonthMatrix({ title, points, formatTick }: Pick<MonthChartProps, 'title' | 'points' | 'formatTick'>) {
  const box = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => setNarrow(entry.contentRect.width < WIDE_MATRIX));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const years = [...new Set(points.map(p => p.year))];
  const byKey = new Map(points.map(p => [`${p.year}-${p.month}`, p.total]));
  const max = Math.max(1, ...points.map(p => p.total));
  const months = Array.from({ length: 12 }, (_, i) => i + 1);
  const yearTotal = (year: number) => formatTick(points.reduce((sum, p) => (p.year === year ? sum + p.total : sum), 0));
  const monthName = (m: number) => t('analysis.heatmap.month', { n: m });
  const cell = (year: number, m: number) => {
    const value = byKey.get(`${year}-${m}`);
    return (
      <td
        key={`${year}-${m}`}
        className={`rounded-md py-2 text-right ${narrow ? 'px-2' : 'px-1'} ${value ? '' : 'text-muted'}`}
        style={value ? { background: `color-mix(in srgb, var(--accent) ${Math.round(6 + 34 * (value / max))}%, transparent)` } : undefined}
      >
        {value === undefined ? '' : value === 0 ? '–' : formatTick(value)}
      </td>
    );
  };
  return (
    // Still a scroller as a fallback, for many years of history in a narrow card.
    <div ref={box} role="region" aria-label={title} tabIndex={0} className="relative overflow-x-auto rounded-lg">
      {narrow ? (
        <table className="num w-full border-separate border-spacing-0.5 text-xs">
          <caption className="sr-only">{title}</caption>
          <thead>
            <tr className="text-muted">
              <th scope="col" className="px-2 py-1.5 text-left font-medium">{t('dash.chart.month')}</th>
              {years.map(year => (
                <th key={year} scope="col" className="px-2 py-1.5 text-right text-sm font-semibold text-fg">{year}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {months.map(m => (
              <tr key={m}>
                <th scope="row" className="px-2 py-1.5 text-left font-medium text-muted">{monthName(m)}</th>
                {years.map(year => cell(year, m))}
              </tr>
            ))}
            <tr>
              <th scope="row" className="px-2 py-2 text-left font-medium text-muted">{t('dash.chart.yearTotal')}</th>
              {years.map(year => (
                <td key={year} className="px-2 py-2 text-right text-sm font-semibold">{yearTotal(year)}</td>
              ))}
            </tr>
          </tbody>
        </table>
      ) : (
        <table className="num w-full min-w-[46rem] border-separate border-spacing-0.5 text-xs">
          <caption className="sr-only">{title}</caption>
          <thead>
            <tr className="text-muted">
              <th scope="col" className="px-2 py-1.5 text-left font-medium">{t('dash.chart.year')}</th>
              {months.map(m => (
                <th key={m} scope="col" className="px-1 py-1.5 text-right font-medium">{monthName(m)}</th>
              ))}
              <th scope="col" className="px-2 py-1.5 text-right font-medium">{t('dash.chart.yearTotal')}</th>
            </tr>
          </thead>
          <tbody>
            {years.map(year => (
              <tr key={year}>
                <th scope="row" className="px-2 py-2 text-left text-sm font-semibold">{year}</th>
                {months.map(m => cell(year, m))}
                <td className="px-2 py-2 text-right text-sm font-semibold">{yearTotal(year)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
