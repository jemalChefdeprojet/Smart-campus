import { LinearGradient } from 'expo-linear-gradient';
import { Children, type ReactNode, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

// ---------- Thème : bleu nuit, bleu électrique, rose et cuivre ----------

export const T = {
  bg: '#0a1128',
  card: '#14224a',
  field: '#0d1838',
  line: '#27396f',
  text: '#eef2ff',
  muted: '#93a4cf',
  blue: '#2f7bff',
  cyan: '#22d3ee',
  rose: '#f472b6',
  copper: '#d08a5b',
  violet: '#8b5cf6',
  amber: '#fbbf24',
  green: '#34d399',
  red: '#fb7185',
};

type Pair = [string, string];
export const G: Record<
  'blue' | 'cyan' | 'rose' | 'violet' | 'copper' | 'red' | 'green' | 'night',
  Pair
> = {
  blue: ['#2f7bff', '#1d3fbf'],
  cyan: ['#22d3ee', '#2563eb'],
  rose: ['#f472b6', '#be185d'],
  violet: ['#8b5cf6', '#4338ca'],
  copper: ['#d08a5b', '#8a4b2f'],
  red: ['#fb7185', '#be123c'],
  green: ['#34d399', '#0f766e'],
  night: ['#1d2f6f', '#0a1128'],
};
export const SERIES = [T.blue, T.rose, T.cyan, T.copper, T.violet, T.amber];

export const fmtW = (w: number) => (w >= 1000 ? `${(w / 1000).toFixed(2)} kW` : `${Math.round(w)} W`);
export const fmtVal = (v: number) => (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1));
export const fmt1 = (n: number | undefined, unit: string) =>
  n === undefined ? '—' : `${n.toFixed(1)}${unit}`;
export const time = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR');

// Nombre de colonnes selon la largeur de l'écran (1 sur téléphone, 2 ou 3 sur grand écran)
export function useCols() {
  const { width } = useWindowDimensions();
  const w = Math.min(width, 1100);
  return w >= 900 ? 3 : w >= 600 ? 2 : 1;
}

// ---------- Briques ----------

export function Card({ children, accent }: { children: ReactNode; accent?: string }) {
  return (
    <View style={[styles.card, accent ? { borderLeftColor: accent, borderLeftWidth: 4 } : null]}>
      {children}
    </View>
  );
}

export function Title({ children, sub }: { children: ReactNode; sub?: string }) {
  return (
    <View style={{ gap: 2, marginTop: 6 }}>
      <Text style={styles.title}>{children}</Text>
      {sub ? <Text style={styles.sub}>{sub}</Text> : null}
    </View>
  );
}

export function Bubble({ icon, color }: { icon: string; color: string }) {
  return (
    <View style={[styles.bubble, { backgroundColor: color + '26', borderColor: color + '55' }]}>
      <Text style={{ fontSize: 18 }}>{icon}</Text>
    </View>
  );
}

export function Badge({ text, color }: { text: string; color: string }) {
  return (
    <View style={[styles.badge, { backgroundColor: color + '26', borderColor: color + '66' }]}>
      <Text style={[styles.badgeText, { color }]}>{text}</Text>
    </View>
  );
}

export function Meter({ pct, colors }: { pct: number; colors: Pair }) {
  const w = Math.min(100, Math.max(0, pct));
  return (
    <View style={styles.meter}>
      <LinearGradient
        colors={colors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={{ width: `${w}%`, height: '100%', borderRadius: 6 }}
      />
    </View>
  );
}

export function Hero({
  colors,
  icon,
  label,
  value,
  sub,
}: {
  colors: Pair;
  icon: string;
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
      <Text style={styles.heroLabel}>
        {icon} {label}
      </Text>
      <Text style={styles.heroValue}>{value}</Text>
      {sub ? <Text style={styles.heroSub}>{sub}</Text> : null}
    </LinearGradient>
  );
}

export function Kpi({
  colors,
  icon,
  label,
  value,
  sub,
}: {
  colors: Pair;
  icon: string;
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.kpi}>
      <View style={styles.kpiIcon}>
        <Text style={{ fontSize: 18 }}>{icon}</Text>
      </View>
      <Text style={styles.kpiLabel}>{label}</Text>
      <Text style={styles.kpiValue}>{value}</Text>
      <Text style={styles.kpiSub}>{sub ?? ' '}</Text>
    </LinearGradient>
  );
}

// Petite jauge : icône, valeur et barre de niveau
export function Gauge({
  icon,
  label,
  value,
  pct,
  colors,
  danger,
}: {
  icon: string;
  label: string;
  value: string;
  pct: number;
  colors: Pair;
  danger?: boolean;
}) {
  return (
    <View style={[styles.gauge, danger && styles.gaugeDanger]}>
      <Text style={styles.gaugeLabel}>
        {icon} {label}
      </Text>
      <Text style={[styles.gaugeValue, danger && { color: T.red }]}>{value}</Text>
      <Meter pct={pct} colors={danger ? G.red : colors} />
    </View>
  );
}

export function Grid({ cols, children }: { cols: number; children: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6 }}>
      {Children.toArray(children).map((child, i) => (
        <View key={i} style={{ width: `${100 / cols}%`, padding: 6 }}>
          {child}
        </View>
      ))}
    </View>
  );
}

// Carte qui mesure sa largeur pour que les graphiques s'y adaptent
export function ChartCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: (width: number) => ReactNode;
}) {
  const [w, setW] = useState(0);
  return (
    <View style={styles.card} onLayout={(e) => setW(e.nativeEvent.layout.width - 34)}>
      <Text style={styles.chartTitle}>{title}</Text>
      {subtitle ? <Text style={styles.sub}>{subtitle}</Text> : null}
      {w > 0 ? children(w) : null}
    </View>
  );
}

export function LineChart({
  width,
  series,
  threshold,
  unit,
  height = 170,
}: {
  width: number;
  series: { name: string; color: string; values: number[] }[];
  threshold?: number;
  unit: string;
  height?: number;
}) {
  const all = series.flatMap((s) => s.values);
  if (all.length < 2) {
    return <Text style={styles.empty}>Pas encore assez de mesures pour tracer la courbe.</Text>;
  }

  const padL = 34;
  const padR = 10;
  const padT = 10;
  const padB = 10;
  const w = Math.max(width, 140);
  let min = Math.min(...all, threshold ?? Infinity);
  let max = Math.max(...all, threshold ?? -Infinity);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const margin = (max - min) * 0.1;
  min -= margin;
  max += margin;

  const n = Math.max(...series.map((s) => s.values.length));
  // Les mesures les plus récentes sont à droite
  const x = (i: number, len: number) =>
    padL + (n <= 1 ? 0 : ((n - len + i) / (n - 1)) * (w - padL - padR));
  const y = (v: number) => padT + (1 - (v - min) / (max - min)) * (height - padT - padB);

  const pathFor = (vals: number[]) =>
    vals
      .map((v, i) => {
        const px = x(i, vals.length);
        const py = y(v);
        if (i === 0) return `M ${px.toFixed(1)} ${py.toFixed(1)}`;
        const prevX = x(i - 1, vals.length);
        const prevY = y(vals[i - 1]);
        const mid = ((prevX + px) / 2).toFixed(1);
        return `C ${mid} ${prevY.toFixed(1)} ${mid} ${py.toFixed(1)} ${px.toFixed(1)} ${py.toFixed(1)}`;
      })
      .join(' ');

  const ticks = [0, 1, 2, 3].map((k) => min + (k / 3) * (max - min));
  const span = max - min;

  return (
    <View style={{ gap: 8 }}>
      <Svg width={w} height={height}>
        {ticks.map((t) => (
          <Line key={`g${t}`} x1={padL} x2={w - padR} y1={y(t)} y2={y(t)} stroke={T.line} strokeWidth={1} />
        ))}
        {ticks.map((t) => (
          <SvgText key={`l${t}`} x={padL - 6} y={y(t) + 3} fontSize={9} fill={T.muted} textAnchor="end">
            {span < 10 ? t.toFixed(1) : t.toFixed(0)}
          </SvgText>
        ))}
        {threshold !== undefined ? (
          <Line
            x1={padL}
            x2={w - padR}
            y1={y(threshold)}
            y2={y(threshold)}
            stroke={T.red}
            strokeWidth={1.5}
            strokeDasharray="5,4"
          />
        ) : null}
        {series.map((s) =>
          s.values.length > 1 ? (
            <Path
              key={s.name}
              d={pathFor(s.values)}
              stroke={s.color}
              strokeWidth={2.5}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null,
        )}
        {series.map((s) =>
          s.values.length > 0 ? (
            <Circle
              key={`d${s.name}`}
              cx={x(s.values.length - 1, s.values.length)}
              cy={y(s.values[s.values.length - 1])}
              r={4}
              fill={s.color}
            />
          ) : null,
        )}
      </Svg>
      <View style={styles.legend}>
        {series.map((s) => (
          <View key={s.name} style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: s.color }]} />
            <Text style={styles.legendText}>
              {s.name}
              {s.values.length ? ` · ${fmtVal(s.values[s.values.length - 1])} ${unit}` : ''}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function arcPath(cx: number, cy: number, r: number, fraction: number) {
  const f = Math.min(Math.max(fraction, 0), 0.9999);
  const start = -Math.PI / 2;
  const end = start + f * 2 * Math.PI;
  const x1 = cx + r * Math.cos(start);
  const y1 = cy + r * Math.sin(start);
  const x2 = cx + r * Math.cos(end);
  const y2 = cy + r * Math.sin(end);
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${f > 0.5 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

export function Donut({
  fraction,
  color,
  center,
  caption,
  size = 150,
}: {
  fraction: number;
  color: string;
  center: string;
  caption: string;
  size?: number;
}) {
  const stroke = 16;
  const r = (size - stroke) / 2;
  const c = size / 2;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size}>
        <Circle cx={c} cy={c} r={r} stroke={T.line} strokeWidth={stroke} fill="none" />
        {fraction > 0.001 ? (
          <Path
            d={arcPath(c, c, r, fraction)}
            stroke={color}
            strokeWidth={stroke}
            fill="none"
            strokeLinecap="round"
          />
        ) : null}
      </Svg>
      <View style={{ position: 'absolute', alignItems: 'center' }}>
        <Text style={styles.donutValue}>{center}</Text>
        <Text style={styles.sub}>{caption}</Text>
      </View>
    </View>
  );
}

const glow = {
  shadowColor: '#000000',
  shadowOpacity: 0.35,
  shadowRadius: 14,
  shadowOffset: { width: 0, height: 6 },
  elevation: 6,
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: T.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: T.line,
    padding: 16,
    gap: 12,
    ...glow,
  },
  title: { fontSize: 18, fontWeight: '800', color: T.text },
  chartTitle: { fontSize: 16, fontWeight: '800', color: T.text },
  sub: { fontSize: 12, color: T.muted },
  empty: { color: T.muted, textAlign: 'center', paddingVertical: 12, fontSize: 13 },

  bubble: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { fontSize: 12, fontWeight: '800' },
  meter: { height: 8, borderRadius: 6, backgroundColor: T.field, overflow: 'hidden' },

  hero: { borderRadius: 26, padding: 22, gap: 4, ...glow },
  heroLabel: { fontSize: 14, color: 'rgba(255,255,255,0.85)', fontWeight: '700' },
  heroValue: { fontSize: 40, fontWeight: '800', color: '#ffffff' },
  heroSub: { fontSize: 13, color: 'rgba(255,255,255,0.85)' },

  kpi: { borderRadius: 22, padding: 16, minHeight: 132, gap: 2, ...glow },
  kpiIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  kpiLabel: { fontSize: 12, color: 'rgba(255,255,255,0.85)', fontWeight: '700' },
  kpiValue: { fontSize: 26, fontWeight: '800', color: '#ffffff' },
  kpiSub: { fontSize: 12, color: 'rgba(255,255,255,0.8)' },

  gauge: { flex: 1, backgroundColor: T.field, borderRadius: 16, padding: 12, gap: 6 },
  gaugeDanger: { backgroundColor: '#3a1630' },
  gaugeLabel: { fontSize: 11, color: T.muted, fontWeight: '600' },
  gaugeValue: { fontSize: 18, fontWeight: '800', color: T.text },

  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { fontSize: 12, color: T.muted, fontWeight: '600' },
  donutValue: { fontSize: 28, fontWeight: '800', color: T.text },
});
