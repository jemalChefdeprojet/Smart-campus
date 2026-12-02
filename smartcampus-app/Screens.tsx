import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { authHeaders } from './LoginScreen';
import {
  Badge,
  Bubble,
  Card,
  ChartCard,
  Donut,
  G,
  Gauge,
  Grid,
  Hero,
  Kpi,
  LineChart,
  Meter,
  SERIES,
  T,
  Title,
  fmt1,
  fmtW,
  time,
  useCols,
} from './ui';

// Mêmes seuils que le backend
const MAX_TEMP = 30;
const MAX_HUM = 80;
const MAX_POWER = 3000;

export type Values = Record<string, number>;
export type RoomState = { name: string; building: string | null; values: Values };
export type ParkingState = { name: string; capacity: number; occupied: number };
export type AlertItem = { key: string; category: string; message: string; at: string };
export type EnergyRow = { room: string; avgW: number; maxW: number };

const CATEGORIES = [
  { key: 'room', label: 'Salles', icon: '🌡️', color: T.amber },
  { key: 'energy', label: 'Énergie', icon: '⚡', color: T.rose },
  { key: 'parking', label: 'Parking', icon: '🅿️', color: T.cyan },
];

// ---------- Salles ----------

export function RoomsScreen({ rooms }: { rooms: Record<string, RoomState> }) {
  const cols = useCols();
  const list = Object.entries(rooms).sort((a, b) => a[0].localeCompare(b[0]));
  const withPresence = list.filter(([, r]) => r.values.presence !== undefined);
  const busy = withPresence.filter(([, r]) => r.values.presence === 1).length;

  return (
    <View style={{ gap: 14 }}>
      <Hero
        colors={G.blue}
        icon="🏫"
        label="Salles du campus"
        value={`${list.length} salles`}
        sub={`${busy} occupées · ${withPresence.length - busy} libres`}
      />
      {list.length === 0 ? <Text style={styles.empty}>Aucune salle pour le moment.</Text> : null}
      <Grid cols={cols}>
        {list.map(([code, r]) => {
          const v = r.values;
          return (
            <Card key={code} accent={v.presence === 1 ? T.rose : T.green}>
              <View style={styles.rowBetween}>
                <View style={styles.row}>
                  <Bubble icon="🏫" color={T.blue} />
                  <View>
                    <Text style={styles.roomName}>{r.name}</Text>
                    {r.building ? <Text style={styles.muted}>{r.building}</Text> : null}
                  </View>
                </View>
                {v.presence !== undefined ? (
                  <Badge
                    text={v.presence === 1 ? 'Occupée' : 'Libre'}
                    color={v.presence === 1 ? T.rose : T.green}
                  />
                ) : null}
              </View>
              <View style={styles.pair}>
                <Gauge
                  icon="🌡️"
                  label="Température"
                  value={fmt1(v.temp, ' °C')}
                  pct={v.temp === undefined ? 0 : ((v.temp - 10) / 30) * 100}
                  colors={G.cyan}
                  danger={v.temp !== undefined && v.temp > MAX_TEMP}
                />
                <Gauge
                  icon="💧"
                  label="Humidité"
                  value={fmt1(v.hum, ' %')}
                  pct={v.hum ?? 0}
                  colors={G.blue}
                  danger={v.hum !== undefined && v.hum > MAX_HUM}
                />
              </View>
              <View style={styles.pair}>
                <Gauge
                  icon="⚡"
                  label="Consommation"
                  value={v.energy !== undefined ? fmtW(v.energy) : '—'}
                  pct={((v.energy ?? 0) / (MAX_POWER * 1.2)) * 100}
                  colors={G.violet}
                  danger={v.energy !== undefined && v.energy > MAX_POWER}
                />
                <Gauge
                  icon="💡"
                  label="Éclairage"
                  value={v.light === undefined ? '—' : v.light === 1 ? 'Allumé' : 'Éteint'}
                  pct={v.light === 1 ? 100 : 0}
                  colors={G.copper}
                  danger={v.light === 1 && v.presence === 0}
                />
              </View>
            </Card>
          );
        })}
      </Grid>
    </View>
  );
}

// ---------- Énergie ----------

export function EnergyScreen({
  rooms,
  energy,
}: {
  rooms: Record<string, RoomState>;
  energy: EnergyRow[];
}) {
  const cols = useCols();
  const list = Object.entries(rooms).sort(
    (a, b) => (b[1].values.energy ?? 0) - (a[1].values.energy ?? 0),
  );
  const total = list.reduce((sum, [, r]) => sum + (r.values.energy ?? 0), 0);
  const scale = Math.max(MAX_POWER, ...list.map(([, r]) => r.values.energy ?? 0));

  return (
    <View style={{ gap: 14 }}>
      <Hero
        colors={G.violet}
        icon="⚡"
        label="Consommation totale"
        value={fmtW(total)}
        sub={`en ce moment · ${list.length} salles`}
      />
      <Title sub="De la plus gourmande à la plus sobre">Consommation par salle</Title>
      <Grid cols={cols}>
        {list.map(([code, r]) => {
          const now = r.values.energy ?? 0;
          const stats = energy.find((e) => e.room === code);
          const high = now > MAX_POWER;
          return (
            <Card key={code} accent={high ? T.red : T.violet}>
              <View style={styles.rowBetween}>
                <View style={styles.row}>
                  <Bubble icon="⚡" color={high ? T.red : T.violet} />
                  <Text style={styles.roomName}>{r.name}</Text>
                </View>
                <Text style={[styles.big, high && { color: T.red }]}>
                  {r.values.energy !== undefined ? fmtW(now) : '—'}
                </Text>
              </View>
              <Meter pct={(now / scale) * 100} colors={high ? G.red : G.violet} />
              <Text style={styles.muted}>
                {stats
                  ? `Moyenne ${fmtW(stats.avgW)} · Maximum ${fmtW(stats.maxW)} (24 h)`
                  : 'Statistiques sur 24 h en cours de calcul'}
              </Text>
            </Card>
          );
        })}
      </Grid>
    </View>
  );
}

// ---------- Parking ----------

export function ParkingScreen({ zones }: { zones: Record<string, ParkingState> }) {
  const cols = useCols();
  const list = Object.entries(zones).sort((a, b) => a[0].localeCompare(b[0]));
  const capacity = list.reduce((sum, [, z]) => sum + z.capacity, 0);
  const occupied = list.reduce((sum, [, z]) => sum + z.occupied, 0);
  const free = Math.max(0, capacity - occupied);
  const pct = capacity > 0 ? (occupied / capacity) * 100 : 0;

  return (
    <View style={{ gap: 14 }}>
      <Hero
        colors={capacity > 0 && free === 0 ? G.red : G.cyan}
        icon="🅿️"
        label="Places libres"
        value={`${free} / ${capacity}`}
        sub={`${occupied} occupées · ${Math.round(pct)} %`}
      />
      {list.length === 0 ? <Text style={styles.empty}>Aucune zone de parking.</Text> : null}
      <Grid cols={cols}>
        {list.map(([code, z]) => {
          const zoneFree = Math.max(0, z.capacity - z.occupied);
          const zonePct = z.capacity > 0 ? (z.occupied / z.capacity) * 100 : 0;
          const color = zonePct >= 100 ? T.red : zonePct >= 80 ? T.amber : T.green;
          return (
            <Card key={code} accent={color}>
              <View style={styles.rowBetween}>
                <View style={styles.row}>
                  <Bubble icon="🅿️" color={T.cyan} />
                  <Text style={styles.roomName}>{z.name}</Text>
                </View>
                <Badge text={zoneFree === 0 ? 'Complet' : `${zoneFree} libres`} color={color} />
              </View>
              <Meter
                pct={zonePct}
                colors={zonePct >= 100 ? G.red : zonePct >= 80 ? G.copper : G.green}
              />
              <Text style={styles.muted}>
                {z.occupied} / {z.capacity} places occupées
              </Text>
            </Card>
          );
        })}
      </Grid>
    </View>
  );
}

// ---------- Alertes ----------

export function AlertsScreen({ alerts }: { alerts: AlertItem[] }) {
  const cols = useCols() > 1 ? 2 : 1;
  const [filter, setFilter] = useState('all');
  const shown = filter === 'all' ? alerts : alerts.filter((a) => a.category === filter);
  const count = (key: string) => alerts.filter((a) => a.category === key).length;
  const filters: [string, string, number][] = [
    ['all', 'Toutes', alerts.length],
    ...CATEGORIES.map((c): [string, string, number] => [c.key, c.label, count(c.key)]),
  ];

  return (
    <View style={{ gap: 14 }}>
      <Hero
        colors={G.rose}
        icon="🔔"
        label="Alertes"
        value={`${alerts.length}`}
        sub="Dépassements de seuil, gaspillage d'énergie, parking complet"
      />
      <View style={styles.chips}>
        {filters.map(([key, label, n]) => (
          <Pressable
            key={key}
            onPress={() => setFilter(key)}
            style={[styles.chip, filter === key && styles.chipActive]}
          >
            <Text style={[styles.chipText, filter === key && { color: '#ffffff' }]}>
              {label} · {n}
            </Text>
          </Pressable>
        ))}
      </View>
      {shown.length === 0 ? <Text style={styles.empty}>Aucune alerte.</Text> : null}
      <Grid cols={cols}>
        {shown.map((a) => {
          const cat = CATEGORIES.find((c) => c.key === a.category);
          const color = cat?.color ?? T.muted;
          return (
            <Card key={a.key} accent={color}>
              <View style={styles.rowBetween}>
                <View style={styles.row}>
                  <Bubble icon={cat?.icon ?? '🔔'} color={color} />
                  <Text style={[styles.alertTag, { color }]}>{cat?.label ?? a.category}</Text>
                </View>
                <Text style={styles.muted}>{time(a.at)}</Text>
              </View>
              <Text style={styles.alertText}>{a.message}</Text>
            </Card>
          );
        })}
      </Grid>
    </View>
  );
}

// ---------- Accueil : tableau de bord (réservé au personnel administratif) ----------

type Overview = {
  rooms: { total: number; occupied: number; free: number };
  avgTemp: number | null;
  energyNowW: number;
  parking: { capacity: number; occupied: number; free: number };
  alertsLastHour: number;
};
type RoomRow = { code: string; name: string };
type ZoneRow = { code: string; name: string; capacity: number; occupied: number; free: number };
type AlertRow = { id: number; category: string; message: string; createdAt: string };
type UserRow = { id: number; role: string };
type History = Record<string, { temp: number[]; energy: number[] }>;

const ROLE_COLORS: Record<string, string> = {
  admin: T.blue,
  technician: T.cyan,
  teacher: T.copper,
  student: T.rose,
};
const ROLE_LABELS: [string, string][] = [
  ['admin', 'Personnel administratif'],
  ['technician', 'Technicien'],
  ['teacher', 'Enseignant'],
  ['student', 'Étudiant'],
];

async function api<T>(apiUrl: string, path: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${apiUrl}${path}`, { headers: authHeaders(), signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status} sur ${path}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export function HomeScreen({ apiUrl }: { apiUrl: string }) {
  const cols = useCols();
  const [ov, setOv] = useState<Overview | null>(null);
  const [rooms, setRooms] = useState<RoomRow[]>([]);
  const [zones, setZones] = useState<ZoneRow[]>([]);
  const [alerts, setAlerts] = useState<AlertRow[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [hist, setHist] = useState<History>({});
  const [updated, setUpdated] = useState<Date | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [o, r, p, a, u] = await Promise.allSettled([
      api<Overview>(apiUrl, '/overview'),
      api<RoomRow[]>(apiUrl, '/rooms/latest'),
      api<{ zones: ZoneRow[] }>(apiUrl, '/parking'),
      api<AlertRow[]>(apiUrl, '/alerts'),
      api<UserRow[]>(apiUrl, '/users'),
    ]);
    const problems: string[] = [];
    const fail = (e: unknown) => problems.push(String((e as Error)?.message ?? e));

    if (o.status === 'fulfilled') setOv(o.value);
    else fail(o.reason);
    if (p.status === 'fulfilled') setZones(p.value.zones);
    else fail(p.reason);
    if (a.status === 'fulfilled') setAlerts(a.value);
    else fail(a.reason);
    if (u.status === 'fulfilled') setUsers(u.value);
    else fail(u.reason);

    if (r.status === 'fulfilled') {
      setRooms(r.value);
      // Historique récent (température et consommation) de chaque salle
      const next: History = {};
      await Promise.all(
        r.value.flatMap((room) =>
          (['temp', 'energy'] as const).map(async (type) => {
            try {
              const rows = await api<{ value: number }[]>(
                apiUrl,
                `/rooms/${encodeURIComponent(room.code)}/readings?type=${type}&limit=40`,
              );
              const current = next[room.code] ?? { temp: [], energy: [] };
              next[room.code] = { ...current, [type]: rows.map((x) => x.value).reverse() };
            } catch {
              // historique indisponible pour cette salle : on l'ignore
            }
          }),
        ),
      );
      setHist(next);
    } else {
      fail(r.reason);
    }

    setError(problems.join(' · '));
    setUpdated(new Date());
  }, [apiUrl]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [load]);

  const kpiCols = cols === 1 ? 2 : 3;
  const occupiedRooms = ov?.rooms.occupied ?? 0;
  const equipped = occupiedRooms + (ov?.rooms.free ?? 0);
  const occupancy = equipped > 0 ? occupiedRooms / equipped : 0;

  const counts: Record<string, number> = { room: 0, energy: 0, parking: 0 };
  alerts.forEach((al) => {
    counts[al.category] = (counts[al.category] ?? 0) + 1;
  });
  const alertsTotal = counts.room + counts.energy + counts.parking;

  const roleCounts: Record<string, number> = {};
  users.forEach((us) => {
    roleCounts[us.role] = (roleCounts[us.role] ?? 0) + 1;
  });

  return (
    <View style={{ gap: 14 }}>
      <LinearGradient
        colors={['#2f7bff', '#8b5cf6', '#f472b6']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.banner}
      >
        <Text style={styles.bannerTitle}>Tableau de bord</Text>
        <Text style={styles.bannerSub}>
          Vue d'ensemble du campus · mis à jour à {updated ? updated.toLocaleTimeString('fr-FR') : '…'}
        </Text>
      </LinearGradient>

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      <Grid cols={kpiCols}>
        <Kpi
          colors={G.blue}
          icon="🏫"
          label="Salles occupées"
          value={`${occupiedRooms} / ${equipped}`}
          sub={`${ov?.rooms.free ?? 0} libres`}
        />
        <Kpi
          colors={G.rose}
          icon="🌡️"
          label="Température moyenne"
          value={ov?.avgTemp != null ? `${ov.avgTemp.toFixed(1)} °C` : '—'}
          sub={`seuil ${MAX_TEMP} °C`}
        />
        <Kpi
          colors={G.violet}
          icon="⚡"
          label="Consommation"
          value={fmtW(ov?.energyNowW ?? 0)}
          sub="en ce moment"
        />
        <Kpi
          colors={G.copper}
          icon="🅿️"
          label="Places libres"
          value={`${ov?.parking.free ?? 0} / ${ov?.parking.capacity ?? 0}`}
          sub={`${ov?.parking.occupied ?? 0} occupées`}
        />
        <Kpi
          colors={G.red}
          icon="🔔"
          label="Alertes (1 h)"
          value={`${ov?.alertsLastHour ?? 0}`}
          sub="sur la dernière heure"
        />
        <Kpi
          colors={G.cyan}
          icon="👥"
          label="Comptes"
          value={`${users.length}`}
          sub={`${roleCounts.student ?? 0} étudiants`}
        />
      </Grid>

      <Grid cols={cols === 3 ? 2 : cols}>
        <ChartCard title="Température par salle" subtitle="Dernières mesures · seuil d'alerte en rouge">
          {(w) => (
            <LineChart
              width={w}
              unit="°C"
              threshold={MAX_TEMP}
              series={rooms.map((room, i) => ({
                name: room.name,
                color: SERIES[i % SERIES.length],
                values: hist[room.code]?.temp ?? [],
              }))}
            />
          )}
        </ChartCard>

        <ChartCard title="Consommation par salle" subtitle="Puissance en watts · seuil d'alerte en rouge">
          {(w) => (
            <LineChart
              width={w}
              unit="W"
              threshold={MAX_POWER}
              series={rooms.map((room, i) => ({
                name: room.name,
                color: SERIES[i % SERIES.length],
                values: hist[room.code]?.energy ?? [],
              }))}
            />
          )}
        </ChartCard>

        <ChartCard title="Occupation des salles" subtitle="Salles équipées d'un détecteur de présence">
          {() => (
            <View style={{ alignItems: 'center', gap: 10 }}>
              <Donut
                fraction={occupancy}
                color={T.rose}
                center={`${Math.round(occupancy * 100)} %`}
                caption="occupées"
              />
              <View style={styles.legend}>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: T.rose }]} />
                  <Text style={styles.legendText}>{occupiedRooms} occupées</Text>
                </View>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: T.line }]} />
                  <Text style={styles.legendText}>{ov?.rooms.free ?? 0} libres</Text>
                </View>
              </View>
            </View>
          )}
        </ChartCard>

        <ChartCard title="Parking par zone" subtitle="Taux d'occupation">
          {() => (
            <View style={{ gap: 14 }}>
              {zones.length === 0 ? <Text style={styles.empty}>Aucune zone de parking.</Text> : null}
              {zones.map((z) => {
                const pct = z.capacity > 0 ? (z.occupied / z.capacity) * 100 : 0;
                return (
                  <View key={z.code} style={{ gap: 6 }}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.rowTitle}>{z.name}</Text>
                      <Text style={styles.muted}>
                        {z.free} libres / {z.capacity}
                      </Text>
                    </View>
                    <Meter pct={pct} colors={pct >= 100 ? G.red : pct >= 80 ? G.copper : G.green} />
                  </View>
                );
              })}
            </View>
          )}
        </ChartCard>

        <ChartCard title="Alertes par catégorie" subtitle="Sur les 50 dernières alertes">
          {() => (
            <View style={{ gap: 12 }}>
              {alertsTotal === 0 ? (
                <Text style={styles.empty}>Aucune alerte.</Text>
              ) : (
                <View style={styles.stack}>
                  {CATEGORIES.map((cat) =>
                    counts[cat.key] > 0 ? (
                      <View key={cat.key} style={{ flex: counts[cat.key], backgroundColor: cat.color }} />
                    ) : null,
                  )}
                </View>
              )}
              <View style={styles.legend}>
                {CATEGORIES.map((cat) => (
                  <View key={cat.key} style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: cat.color }]} />
                    <Text style={styles.legendText}>
                      {cat.icon} {cat.label} · {counts[cat.key]}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          )}
        </ChartCard>

        <ChartCard title="Comptes par profil" subtitle={`${users.length} comptes au total`}>
          {() => (
            <View style={{ gap: 10 }}>
              {ROLE_LABELS.map(([key, label]) => (
                <View key={key} style={styles.rowBetween}>
                  <View style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: ROLE_COLORS[key] }]} />
                    <Text style={styles.rowTitle}>{label}</Text>
                  </View>
                  <Badge text={`${roleCounts[key] ?? 0}`} color={ROLE_COLORS[key]} />
                </View>
              ))}
            </View>
          )}
        </ChartCard>
      </Grid>

      <Title>Dernières alertes</Title>
      {alerts.length === 0 ? <Text style={styles.empty}>Aucune alerte.</Text> : null}
      <Grid cols={cols === 1 ? 1 : 2}>
        {alerts.slice(0, 4).map((al) => {
          const cat = CATEGORIES.find((c) => c.key === al.category);
          const color = cat?.color ?? T.muted;
          return (
            <Card key={al.id} accent={color}>
              <View style={styles.rowBetween}>
                <Text style={[styles.alertTag, { color }]}>
                  {cat?.icon ?? '🔔'} {cat?.label ?? al.category}
                </Text>
                <Text style={styles.muted}>{time(al.createdAt)}</Text>
              </View>
              <Text style={styles.alertText}>{al.message}</Text>
            </Card>
          );
        })}
      </Grid>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pair: { flexDirection: 'row', gap: 10 },
  roomName: { fontSize: 17, fontWeight: '800', color: T.text },
  rowTitle: { fontSize: 14, fontWeight: '700', color: T.text },
  muted: { fontSize: 12, color: T.muted },
  big: { fontSize: 20, fontWeight: '800', color: T.text },
  empty: { color: T.muted, textAlign: 'center', paddingVertical: 16, fontSize: 13 },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    backgroundColor: T.card,
    borderWidth: 1,
    borderColor: T.line,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  chipActive: { backgroundColor: T.blue, borderColor: T.blue },
  chipText: { fontSize: 13, fontWeight: '700', color: T.muted },

  alertTag: { fontSize: 13, fontWeight: '800' },
  alertText: { color: T.text, fontSize: 14 },

  banner: { borderRadius: 26, padding: 22, gap: 4 },
  bannerTitle: { fontSize: 26, fontWeight: '800', color: '#ffffff' },
  bannerSub: { fontSize: 13, color: 'rgba(255,255,255,0.88)' },
  errorBox: { backgroundColor: '#3a1630', borderRadius: 14, padding: 12 },
  errorText: { color: T.red, fontSize: 13 },

  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { fontSize: 12, color: T.muted, fontWeight: '600' },
  stack: { flexDirection: 'row', height: 16, borderRadius: 8, overflow: 'hidden' },
});
