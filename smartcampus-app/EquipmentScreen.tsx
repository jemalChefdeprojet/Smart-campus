import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { authHeaders } from './LoginScreen';
import type { Role } from './roles';
import { Badge, Bubble, Card, G, Grid, Hero, T, useCols } from './ui';

type Status = 'ok' | 'fault' | 'maintenance';
type Item = {
  id: number;
  name: string;
  type: string;
  room: string;
  status: Status;
  description: string | null;
  reportedBy: string | null;
  updatedAt: string;
};

// [libellé, couleur]
const STATUS_INFO: Record<Status, [string, string]> = {
  fault: ['En panne', T.red],
  maintenance: ['Maintenance', T.amber],
  ok: ['Fonctionnel', T.green],
};

const TYPES: [string, string, string][] = [
  ['projector', 'Projecteur', '📽️'],
  ['aircon', 'Climatiseur', '❄️'],
  ['light', 'Éclairage', '💡'],
  ['sensor', 'Capteur', '📡'],
  ['computer', 'Ordinateur', '💻'],
  ['audio', 'Audio', '🔊'],
  ['other', 'Autre', '🔧'],
];
const typeIcon = (type: string) => TYPES.find(([key]) => key === type)?.[2] ?? '🔧';

const FILTERS: [string, string][] = [
  ['all', 'Tous'],
  ['fault', 'En panne'],
  ['maintenance', 'Maintenance'],
  ['ok', 'Fonctionnels'],
];

const when = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

// Équipements du campus et leurs pannes : visible par le technicien et l'administration
export function EquipmentScreen({
  apiUrl,
  role,
  onChange,
}: {
  apiUrl: string;
  role: Role;
  onChange?: () => void;
}) {
  const cols = useCols();
  const [items, setItems] = useState<Item[]>([]);
  const [filter, setFilter] = useState('all');
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [room, setRoom] = useState('');
  const [type, setType] = useState('projector');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmId, setConfirmId] = useState<number | null>(null);

  const call = useCallback(
    async (method: string, path: string, body?: unknown) => {
      const res = await fetch(`${apiUrl}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message = Array.isArray(data.message) ? data.message.join(' ') : data.message;
        throw new Error(typeof message === 'string' ? message : `Erreur ${res.status}`);
      }
      return data;
    },
    [apiUrl],
  );

  const load = useCallback(async () => {
    try {
      setItems(await call('GET', '/equipment'));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [call]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 20000);
    return () => clearInterval(timer);
  }, [load]);

  const run = async (action: () => Promise<unknown>, success: string) => {
    setBusy(true);
    setError('');
    setInfo('');
    try {
      await action();
      setInfo(success);
      await load();
      onChange?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const report = () =>
    run(async () => {
      await call('POST', '/equipment', { name, room, type, description, status: 'fault' });
      setName('');
      setRoom('');
      setDescription('');
      setShowForm(false);
    }, 'Panne signalée.');

  const setStatus = (id: number, status: Status, success: string) =>
    run(() => call('PATCH', `/equipment/${id}`, { status }), success);

  const askDelete = (id: number) => {
    if (confirmId !== id) {
      setConfirmId(id);
      return;
    }
    setConfirmId(null);
    run(() => call('DELETE', `/equipment/${id}`), 'Équipement supprimé.');
  };

  const count = (s: Status) => items.filter((i) => i.status === s).length;
  const faults = count('fault');
  const shown = filter === 'all' ? items : items.filter((i) => i.status === filter);

  return (
    <View style={{ gap: 14 }}>
      <Hero
        colors={faults > 0 ? G.red : G.blue}
        icon="🛠️"
        label="Équipements en panne"
        value={`${faults} / ${items.length}`}
        sub={faults > 0 ? 'Intervention nécessaire' : 'Tout fonctionne correctement'}
      />

      <View style={styles.stats}>
        {(['fault', 'maintenance', 'ok'] as Status[]).map((s) => (
          <View key={s} style={[styles.stat, { borderColor: STATUS_INFO[s][1] + '66' }]}>
            <Text style={[styles.statValue, { color: STATUS_INFO[s][1] }]}>{count(s)}</Text>
            <Text style={styles.statLabel}>{STATUS_INFO[s][0]}</Text>
          </View>
        ))}
      </View>

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}
      {info ? (
        <View style={styles.infoBox}>
          <Text style={styles.infoText}>{info}</Text>
        </View>
      ) : null}

      <Pressable onPress={() => setShowForm(!showForm)} style={styles.btnWrap}>
        <LinearGradient
          colors={['#2f7bff', '#d9577f']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.btn}
        >
          <Text style={styles.btnText}>
            {showForm ? 'Fermer le formulaire' : '＋ Signaler une panne'}
          </Text>
        </LinearGradient>
      </Pressable>

      {showForm ? (
        <Card accent={T.rose}>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="Équipement (ex. Projecteur vidéo)"
            placeholderTextColor={T.muted}
          />
          <TextInput
            style={styles.input}
            value={room}
            onChangeText={setRoom}
            placeholder="Salle ou lieu (ex. B07 01)"
            placeholderTextColor={T.muted}
          />
          <Text style={styles.label}>Type</Text>
          <View style={styles.chips}>
            {TYPES.map(([key, label, icon]) => (
              <Pressable
                key={key}
                onPress={() => setType(key)}
                style={[styles.chip, type === key && styles.chipActive]}
              >
                <Text style={[styles.chipText, type === key && { color: '#ffffff' }]}>
                  {icon} {label}
                </Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            style={[styles.input, styles.multiline]}
            value={description}
            onChangeText={setDescription}
            placeholder="Description du problème"
            placeholderTextColor={T.muted}
            multiline
          />
          <Pressable onPress={report} disabled={busy} style={[styles.btnWrap, busy && { opacity: 0.6 }]}>
            <LinearGradient colors={G.blue} style={styles.btn}>
              <Text style={styles.btnText}>Enregistrer la panne</Text>
            </LinearGradient>
          </Pressable>
        </Card>
      ) : null}

      <View style={styles.chips}>
        {FILTERS.map(([key, label]) => (
          <Pressable
            key={key}
            onPress={() => setFilter(key)}
            style={[styles.chip, filter === key && styles.chipActive]}
          >
            <Text style={[styles.chipText, filter === key && { color: '#ffffff' }]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {shown.length === 0 ? <Text style={styles.empty}>Aucun équipement.</Text> : null}

      <Grid cols={cols > 1 ? 2 : 1}>
        {shown.map((item) => {
          const [label, color] = STATUS_INFO[item.status] ?? STATUS_INFO.ok;
          return (
            <Card key={item.id} accent={color}>
              <View style={styles.head}>
                <Bubble icon={typeIcon(item.type)} color={color} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{item.name}</Text>
                  <Text style={styles.muted}>📍 {item.room}</Text>
                </View>
                <Badge text={label} color={color} />
              </View>

              {item.description ? <Text style={styles.desc}>{item.description}</Text> : null}
              <Text style={styles.muted}>
                Mis à jour le {when(item.updatedAt)}
                {item.reportedBy ? ` · ${item.reportedBy}` : ''}
              </Text>

              <View style={styles.actions}>
                {item.status !== 'fault' ? (
                  <Pressable
                    style={[styles.action, { backgroundColor: T.red + '26', borderColor: T.red + '66' }]}
                    onPress={() => setStatus(item.id, 'fault', 'Équipement signalé en panne.')}
                    disabled={busy}
                  >
                    <Text style={[styles.actionText, { color: T.red }]}>Signaler en panne</Text>
                  </Pressable>
                ) : null}
                {item.status !== 'maintenance' ? (
                  <Pressable
                    style={[styles.action, { backgroundColor: T.amber + '26', borderColor: T.amber + '66' }]}
                    onPress={() => setStatus(item.id, 'maintenance', 'Équipement en maintenance.')}
                    disabled={busy}
                  >
                    <Text style={[styles.actionText, { color: T.amber }]}>En maintenance</Text>
                  </Pressable>
                ) : null}
                {item.status !== 'ok' ? (
                  <Pressable
                    style={[styles.action, { backgroundColor: T.green + '26', borderColor: T.green + '66' }]}
                    onPress={() => setStatus(item.id, 'ok', 'Équipement réparé.')}
                    disabled={busy}
                  >
                    <Text style={[styles.actionText, { color: T.green }]}>Marquer réparé</Text>
                  </Pressable>
                ) : null}
              </View>

              {role === 'admin' ? (
                <Pressable onPress={() => askDelete(item.id)} style={{ alignSelf: 'flex-start' }}>
                  <Text style={styles.deleteText}>
                    {confirmId === item.id ? 'Confirmer la suppression' : 'Supprimer'}
                  </Text>
                </Pressable>
              ) : null}
            </Card>
          );
        })}
      </Grid>
    </View>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', gap: 10 },
  stat: {
    flex: 1,
    backgroundColor: T.card,
    borderWidth: 1,
    borderRadius: 18,
    paddingVertical: 12,
    alignItems: 'center',
    gap: 2,
  },
  statValue: { fontSize: 22, fontWeight: '800' },
  statLabel: { fontSize: 11, fontWeight: '700', color: T.muted },

  btnWrap: { borderRadius: 16, overflow: 'hidden' },
  btn: { paddingVertical: 14, alignItems: 'center' },
  btnText: { color: '#ffffff', fontSize: 15, fontWeight: '800' },

  input: {
    backgroundColor: T.field,
    borderWidth: 1,
    borderColor: T.line,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: T.text,
  },
  multiline: { minHeight: 70, textAlignVertical: 'top' },
  label: { fontSize: 12, fontWeight: '700', color: T.muted },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    backgroundColor: T.card,
    borderWidth: 1,
    borderColor: T.line,
    borderRadius: 18,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  chipActive: { backgroundColor: T.blue, borderColor: T.blue },
  chipText: { fontSize: 12, fontWeight: '700', color: T.muted },

  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { fontSize: 16, fontWeight: '800', color: T.text },
  muted: { fontSize: 12, color: T.muted },
  desc: { fontSize: 14, color: T.text },

  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 },
  actionText: { fontSize: 12, fontWeight: '800' },
  deleteText: { color: T.red, fontSize: 12, fontWeight: '800' },

  empty: { color: T.muted, textAlign: 'center', paddingVertical: 16, fontSize: 13 },
  errorBox: { backgroundColor: '#3a1630', borderRadius: 12, padding: 10 },
  errorText: { color: T.red, fontSize: 13 },
  infoBox: { backgroundColor: '#0f3a33', borderRadius: 12, padding: 10 },
  infoText: { color: T.green, fontSize: 13 },
});
