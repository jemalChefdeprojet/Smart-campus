import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { authHeaders, getSession } from './LoginScreen';
import { PROFILES, ROLE_LABELS, type Role } from './roles';
import { Badge, Bubble, Card, G, Grid, T, Title, useCols } from './ui';

type UserRow = { id: number; name: string; email: string; role: Role };

const ROLE_COLORS: Record<Role, string> = {
  admin: T.blue,
  technician: T.cyan,
  teacher: T.copper,
  student: T.rose,
};

// Gestion des comptes : visible uniquement par le personnel administratif
export function UsersScreen({ apiUrl }: { apiUrl: string }) {
  const cols = useCols();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('teacher');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const myEmail = getSession()?.email;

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
      setUsers(await call('GET', '/users'));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [call]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (action: () => Promise<unknown>, success: string) => {
    setBusy(true);
    setError('');
    setInfo('');
    try {
      await action();
      setInfo(success);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const create = () =>
    run(async () => {
      await call('POST', '/users', { name, email, password, role });
      setName('');
      setEmail('');
      setPassword('');
    }, 'Compte créé.');

  const askDelete = (id: number) => {
    if (confirmId !== id) {
      setConfirmId(id);
      return;
    }
    setConfirmId(null);
    run(() => call('DELETE', `/users/${id}`), 'Compte supprimé.');
  };

  const roleChips = (current: Role, onPick: (r: Role) => void) => (
    <View style={styles.chips}>
      {PROFILES.map((p) => (
        <Pressable
          key={p}
          onPress={() => onPick(p)}
          style={[styles.chip, current === p && styles.chipActive]}
        >
          <Text style={[styles.chipText, current === p && { color: '#ffffff' }]}>
            {ROLE_LABELS[p]}
          </Text>
        </Pressable>
      ))}
    </View>
  );

  return (
    <View style={{ gap: 14 }}>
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

      <Title sub="Enseignants, techniciens et personnel administratif sont créés ici">
        Créer un compte
      </Title>
      <Card accent={T.rose}>
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={setName}
          placeholder="Nom"
          placeholderTextColor={T.muted}
        />
        <TextInput
          style={styles.input}
          value={email}
          onChangeText={setEmail}
          placeholder="Adresse e-mail"
          placeholderTextColor={T.muted}
          autoCapitalize="none"
          keyboardType="email-address"
        />
        <TextInput
          style={styles.input}
          value={password}
          onChangeText={setPassword}
          placeholder="Mot de passe (6 caractères minimum)"
          placeholderTextColor={T.muted}
          autoCapitalize="none"
        />
        <Text style={styles.label}>Profil</Text>
        {roleChips(role, setRole)}
        <Pressable onPress={create} disabled={busy} style={[styles.btnWrap, busy && { opacity: 0.6 }]}>
          <LinearGradient
            colors={['#2f7bff', '#d9577f']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.btn}
          >
            <Text style={styles.btnText}>Créer le compte</Text>
          </LinearGradient>
        </Pressable>
      </Card>

      <Title>{`Comptes (${users.length})`}</Title>
      <Grid cols={cols > 1 ? 2 : 1}>
        {users.map((u) => {
          const isMe = u.email === myEmail;
          const color = ROLE_COLORS[u.role] ?? T.muted;
          return (
            <Card key={u.id} accent={color}>
              <View style={styles.head}>
                <Bubble icon={u.name.trim().charAt(0).toUpperCase() || '?'} color={color} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>
                    {u.name}
                    {isMe ? ' (vous)' : ''}
                  </Text>
                  <Text style={styles.muted}>{u.email}</Text>
                </View>
                <Badge text={ROLE_LABELS[u.role] ?? u.role} color={color} />
              </View>
              {roleChips(u.role, (p) =>
                run(() => call('PATCH', `/users/${u.id}`, { role: p }), 'Profil modifié.'),
              )}
              {!isMe ? (
                <Pressable onPress={() => askDelete(u.id)} style={{ alignSelf: 'flex-start' }}>
                  <Text style={styles.deleteText}>
                    {confirmId === u.id ? 'Confirmer la suppression' : 'Supprimer'}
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
  label: { fontSize: 12, fontWeight: '700', color: T.muted },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { fontSize: 16, fontWeight: '800', color: T.text },
  muted: { fontSize: 12, color: T.muted },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    backgroundColor: T.field,
    borderWidth: 1,
    borderColor: T.line,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipActive: { backgroundColor: T.blue, borderColor: T.blue },
  chipText: { fontSize: 12, fontWeight: '700', color: T.muted },

  btnWrap: { borderRadius: 16, overflow: 'hidden' },
  btn: { paddingVertical: 14, alignItems: 'center' },
  btnText: { color: '#ffffff', fontSize: 15, fontWeight: '800' },
  deleteText: { color: T.red, fontSize: 12, fontWeight: '800' },

  errorBox: { backgroundColor: '#3a1630', borderRadius: 12, padding: 10 },
  errorText: { color: T.red, fontSize: 13 },
  infoBox: { backgroundColor: '#0f3a33', borderRadius: 12, padding: 10 },
  infoText: { color: T.green, fontSize: 13 },
});
