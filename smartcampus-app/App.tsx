import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import {
  Image,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { io } from 'socket.io-client';
import { EquipmentScreen } from './EquipmentScreen';
import { LoginScreen, authHeaders, getSession, setSession, type Session } from './LoginScreen';
import { ROLE_LABELS, tabsFor, type Tab } from './roles';
import {
  AlertsScreen,
  EnergyScreen,
  HomeScreen,
  ParkingScreen,
  RoomsScreen,
  type AlertItem,
  type EnergyRow,
  type ParkingState,
  type RoomState,
  type Values,
} from './Screens';
import { G, T } from './ui';
import { UsersScreen } from './UsersScreen';

// Adresse du serveur (backend), par ordre de priorité :
// 1. EXPO_PUBLIC_API_URL (utilisée pour l'application téléchargeable, voir eas.json)
// 2. navigateur : localhost
// 3. téléphone (Expo Go) : adresse IPv4 de votre ordinateur (commande ipconfig)
declare const process: { env: Record<string, string | undefined> };
const LAN_IP = '192.168.X.X';
const IS_WEB = Platform.OS === 'web';
const ENV_URL = process.env.EXPO_PUBLIC_API_URL;
const API_URL = ENV_URL ?? (IS_WEB ? 'http://localhost:3000' : `http://${LAN_IP}:3000`);
const NOT_CONFIGURED = !ENV_URL && !IS_WEB && LAN_IP.includes('X.X');

// ---------- Outils ----------

async function get<T>(path: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${API_URL}${path}`, {
      signal: controller.signal,
      headers: authHeaders(),
    });
    if (res.status === 401) {
      throw new Error('Session expirée : déconnectez-vous puis reconnectez-vous.');
    }
    // Accès refusé pour ce profil : liste vide (le serveur reste le garde)
    if (res.status === 403) return [] as unknown as T;
    if (!res.ok) throw new Error(`HTTP ${res.status} sur ${path}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function describe(e: unknown): string {
  const err = e as { name?: string; message?: string };
  if (err?.name === 'AbortError') {
    return "Délai dépassé : le serveur ne répond pas. Vérifiez l'adresse IP et le Wi-Fi.";
  }
  const message = err?.message ?? String(e);
  if (message.includes('Network request failed') || message.includes('Failed to fetch')) {
    return "Impossible de joindre le serveur. Vérifiez l'adresse IP, le Wi-Fi et que le backend tourne.";
  }
  return `Erreur : ${message}`;
}

// ---------- Application ----------

export default function App() {
  const [session, setSessionState] = useState<Session | null>(getSession());

  const handleLogin = (s: Session) => {
    setSession(s);
    setSessionState(s);
  };
  const handleLogout = () => {
    setSession(null);
    setSessionState(null);
  };

  return session ? (
    <Dashboard session={session} onLogout={handleLogout} />
  ) : (
    <LoginScreen apiUrl={API_URL} onLogin={handleLogin} />
  );
}

function Dashboard({ session, onLogout }: { session: Session; onLogout: () => void }) {
  const [tab, setTab] = useState<Tab>(tabsFor(session.role)[0][0]);
  const [rooms, setRooms] = useState<Record<string, RoomState>>({});
  const [parking, setParking] = useState<Record<string, ParkingState>>({});
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [energy, setEnergy] = useState<EnergyRow[]>([]);
  const [faults, setFaults] = useState(0);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const canSeeEquipment = session.role === 'admin' || session.role === 'technician';

  const loadEnergy = useCallback(async () => {
    try {
      const data = await get<{ rooms: EnergyRow[] }>('/energy/summary');
      setEnergy(data.rooms ?? []);
    } catch {
      // non bloquant : les statistiques 24 h sont un complément
    }
  }, []);

  // Nombre d'équipements en panne (pastille sur l'onglet Pannes)
  const loadFaults = useCallback(async () => {
    if (!canSeeEquipment) return;
    try {
      const items = await get<{ status: string }[]>('/equipment');
      setFaults(items.filter((i) => i.status === 'fault').length);
    } catch {
      // non bloquant
    }
  }, [canSeeEquipment]);

  const loadAll = useCallback(async () => {
    if (NOT_CONFIGURED) {
      setError('Adresse IP non configurée : modifiez LAN_IP tout en haut du fichier App.tsx.');
      return;
    }

    // Chaque route est chargée séparément : une erreur sur l'une n'empêche pas les autres
    const [roomsRes, parkingRes, alertsRes] = await Promise.allSettled([
      get<{ code: string; name: string; building: string | null; values: Values }[]>(
        '/rooms/latest',
      ),
      get<{ zones: { code: string; name: string; capacity: number; occupied: number }[] }>(
        '/parking',
      ),
      get<{ id: number; category: string; message: string; createdAt: string }[]>('/alerts'),
    ]);
    const problems: string[] = [];

    if (roomsRes.status === 'fulfilled') {
      const next: Record<string, RoomState> = {};
      roomsRes.value.forEach((r) => {
        next[r.code] = { name: r.name, building: r.building, values: r.values };
      });
      setRooms(next);
    } else {
      problems.push(describe(roomsRes.reason));
    }

    if (parkingRes.status === 'fulfilled') {
      const next: Record<string, ParkingState> = {};
      (parkingRes.value.zones ?? []).forEach((z) => {
        next[z.code] = { name: z.name, capacity: z.capacity, occupied: z.occupied };
      });
      setParking(next);
    } else {
      problems.push(describe(parkingRes.reason));
    }

    if (alertsRes.status === 'fulfilled') {
      setAlerts(
        alertsRes.value.map((a) => ({
          key: `db-${a.id}`,
          category: a.category,
          message: a.message,
          at: a.createdAt,
        })),
      );
    } else {
      problems.push(describe(alertsRes.reason));
    }

    setError(problems.join('\n'));
    loadEnergy();
    loadFaults();
  }, [loadEnergy, loadFaults]);

  useEffect(() => {
    loadAll();
    if (NOT_CONFIGURED) return;

    const timer = setInterval(() => {
      loadEnergy();
      loadFaults();
    }, 20000);

    // Temps réel (Socket.IO)
    const socket = io(API_URL, {
      transports: ['websocket'],
      auth: { token: getSession()?.token },
    });
    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on('reading', (d: { room: string; type: string; value: number }) => {
      setRooms((prev) => ({
        ...prev,
        [d.room]: {
          name: prev[d.room]?.name ?? d.room,
          building: prev[d.room]?.building ?? null,
          values: { ...(prev[d.room]?.values ?? {}), [d.type]: d.value },
        },
      }));
    });
    socket.on(
      'parking',
      (d: { code: string; name: string; capacity: number; occupied: number }) => {
        setParking((prev) => ({
          ...prev,
          [d.code]: { name: d.name, capacity: d.capacity, occupied: d.occupied },
        }));
      },
    );
    socket.on('alert', (d: { category: string; message: string }) => {
      const at = new Date().toISOString();
      setAlerts((prev) =>
        [
          { key: `live-${at}-${Math.random()}`, category: d.category, message: d.message, at },
          ...prev,
        ].slice(0, 50),
      );
    });

    return () => {
      clearInterval(timer);
      socket.disconnect();
    };
  }, [loadAll, loadEnergy, loadFaults]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadAll();
    setRefreshing(false);
  };

  const oneHourAgo = Date.now() - 3600 * 1000;
  const alertsLastHour = alerts.filter((a) => new Date(a.at).getTime() > oneHourAgo).length;

  const badgeFor = (key: Tab) => (key === 'alerts' ? alertsLastHour : key === 'equipment' ? faults : 0);

  return (
    <View style={styles.page}>
      <StatusBar style="light" />

      <LinearGradient
        colors={['#0b1b3a', '#20407f', '#7a4b3a', '#d9577f']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.header}
      >
        <View style={styles.headerInner}>
          <View style={styles.rowBetween}>
            <View style={styles.brand}>
              <View style={styles.logoBox}>
                <Image
                  source={require('./assets/ud-logo.png')}
                  style={styles.logo}
                  resizeMode="contain"
                />
              </View>
              <View style={{ flexShrink: 1 }}>
                <Text style={styles.title}>Smart Campus</Text>
                <Text style={styles.subtitle}>Le campus connecté, en temps réel</Text>
              </View>
            </View>
            <View style={styles.statusPill}>
              <View style={[styles.dot, { backgroundColor: connected ? T.green : T.red }]} />
              <Text style={styles.statusText}>{connected ? 'En direct' : 'Déconnecté'}</Text>
            </View>
          </View>

          <View style={styles.userRow}>
            <LinearGradient colors={G.rose} style={styles.avatar}>
              <Text style={styles.avatarText}>{session.name.trim().charAt(0).toUpperCase() || '?'}</Text>
            </LinearGradient>
            <View style={{ flex: 1 }}>
              <Text style={styles.userName} numberOfLines={1}>
                {session.name}
              </Text>
              <Text style={styles.userRole}>{ROLE_LABELS[session.role]}</Text>
            </View>
            <Pressable onPress={onLogout} style={styles.logout}>
              <Text style={styles.logoutText}>Déconnexion</Text>
            </Pressable>
          </View>
        </View>
      </LinearGradient>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={T.rose} />}
      >
        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
            <Pressable style={styles.retry} onPress={onRefresh}>
              <Text style={styles.retryText}>Réessayer</Text>
            </Pressable>
          </View>
        ) : null}

        {tab === 'home' && <HomeScreen apiUrl={API_URL} />}
        {tab === 'rooms' && <RoomsScreen rooms={rooms} />}
        {tab === 'energy' && <EnergyScreen rooms={rooms} energy={energy} />}
        {tab === 'parking' && <ParkingScreen zones={parking} />}
        {tab === 'alerts' && <AlertsScreen alerts={alerts} />}
        {tab === 'equipment' && (
          <EquipmentScreen apiUrl={API_URL} role={session.role} onChange={loadFaults} />
        )}
        {tab === 'users' && <UsersScreen apiUrl={API_URL} />}
      </ScrollView>

      <View style={styles.tabBar}>
        {tabsFor(session.role).map(([key, label, icon]) => {
          const active = tab === key;
          const badge = badgeFor(key);
          return (
            <Pressable key={key} style={styles.tabItem} onPress={() => setTab(key)}>
              {active ? (
                <LinearGradient
                  colors={['#2f7bff', '#d9577f']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.tabIconWrap}
                >
                  <Text style={styles.tabIcon}>{icon}</Text>
                </LinearGradient>
              ) : (
                <View style={styles.tabIconWrap}>
                  <Text style={styles.tabIcon}>{icon}</Text>
                </View>
              )}
              {badge > 0 ? (
                <View style={styles.tabBadge}>
                  <Text style={styles.tabBadgeText}>{badge > 9 ? '9+' : badge}</Text>
                </View>
              ) : null}
              <Text style={[styles.tabText, active && styles.tabTextActive]} numberOfLines={1}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: T.bg },

  header: {
    paddingTop: IS_WEB ? 20 : 52,
    paddingHorizontal: 18,
    paddingBottom: 18,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  headerInner: { width: '100%', maxWidth: 1100, alignSelf: 'center', gap: 14 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 12, flexShrink: 1 },
  logoBox: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 4,
    shadowColor: '#000000',
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  logo: { width: 52, height: 43 },
  title: { fontSize: 24, fontWeight: '800', color: '#ffffff' },
  subtitle: { fontSize: 13, color: '#f2d4de', marginTop: 2 },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { fontSize: 12, color: '#ffffff', fontWeight: '700' },

  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(10,17,40,0.35)',
    borderRadius: 18,
    padding: 10,
  },
  avatar: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#ffffff', fontWeight: '800', fontSize: 16 },
  userName: { color: '#ffffff', fontWeight: '700', fontSize: 14 },
  userRole: { color: '#f2d4de', fontSize: 12, marginTop: 1 },
  logout: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  logoutText: { color: '#ffffff', fontSize: 12, fontWeight: '700' },

  content: { padding: 16, paddingBottom: 28, width: '100%', maxWidth: 1100, alignSelf: 'center', gap: 14 },

  errorBox: { backgroundColor: '#3a1630', borderRadius: 14, padding: 12, gap: 8 },
  errorText: { color: T.red, fontSize: 13 },
  retry: {
    alignSelf: 'flex-start',
    backgroundColor: T.rose,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  retryText: { color: '#ffffff', fontWeight: '700', fontSize: 13 },

  tabBar: {
    flexDirection: 'row',
    backgroundColor: T.card,
    borderTopWidth: 1,
    borderTopColor: T.line,
    paddingTop: 8,
    paddingBottom: IS_WEB ? 8 : 22,
    paddingHorizontal: 4,
  },
  tabItem: { flex: 1, alignItems: 'center', gap: 2 },
  tabIconWrap: { width: 48, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  tabIcon: { fontSize: 17 },
  tabBadge: {
    position: 'absolute',
    top: -4,
    right: '14%',
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: T.red,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  tabBadgeText: { color: '#ffffff', fontSize: 10, fontWeight: '800' },
  tabText: { fontSize: 10.5, color: T.muted },
  tabTextActive: { color: '#ffffff', fontWeight: '800' },
});
