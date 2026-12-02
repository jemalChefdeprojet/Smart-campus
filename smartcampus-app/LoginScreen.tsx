import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { PROFILES, ROLE_LABELS, type Role } from './roles';

export type Session = { token: string; name: string; email: string; role: Role };

// ---------- Session ----------
// Gardée en mémoire ; dans le navigateur, elle est aussi conservée (localStorage).
// Sur téléphone, il faut se reconnecter à chaque ouverture de l'application.

const STORAGE_KEY = 'smartcampus-session-v2';
const HAS_STORAGE = Platform.OS === 'web' && typeof localStorage !== 'undefined';

function readStored(): Session | null {
  try {
    if (HAS_STORAGE) {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw) as Session;
    }
  } catch {
    // stockage indisponible : on ignore
  }
  return null;
}

let current: Session | null = readStored();

export function getSession(): Session | null {
  return current;
}

export function setSession(session: Session | null) {
  current = session;
  try {
    if (HAS_STORAGE) {
      if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
      else localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // stockage indisponible : on ignore
  }
}

export function authHeaders(): Record<string, string> {
  return current ? { Authorization: `Bearer ${current.token}` } : {};
}

// ---------- Écran de connexion ----------

export function LoginScreen({
  apiUrl,
  onLogin,
}: {
  apiUrl: string;
  onLogin: (session: Session) => void;
}) {
  const [profile, setProfile] = useState<Role>('student');
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // L'inscription libre n'existe que pour les étudiants : les autres comptes sont créés par un administrateur
  const canRegister = profile === 'student';
  const isRegister = mode === 'register' && canRegister;

  const submit = async () => {
    setError('');
    if (!email.trim() || !password) {
      setError('Saisissez votre e-mail et votre mot de passe.');
      return;
    }
    if (isRegister && !name.trim()) {
      setError('Saisissez votre nom.');
      return;
    }

    setLoading(true);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const payload = isRegister
        ? { name: name.trim(), email: email.trim(), password }
        : { email: email.trim(), password, profile };
      const res = await fetch(`${apiUrl}/auth/${isRegister ? 'register' : 'login'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message = Array.isArray(data.message) ? data.message.join(' ') : data.message;
        setError(typeof message === 'string' ? message : `Erreur ${res.status}`);
        return;
      }
      onLogin({
        token: data.token,
        name: data.user.name,
        email: data.user.email,
        role: data.user.role,
      });
    } catch {
      setError("Impossible de joindre le serveur. Vérifiez l'adresse IP, le Wi-Fi et que le backend tourne.");
    } finally {
      clearTimeout(timer);
      setLoading(false);
    }
  };

  return (
    <LinearGradient
      colors={['#0b1b3a', '#20407f', '#7a4b3a', '#d9577f']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.page}
    >
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.container}>
          <View style={styles.hero}>
            <View style={styles.logoBox}>
              <Image
                source={require('./assets/ud-logo.png')}
                style={styles.logo}
                resizeMode="contain"
              />
            </View>
            <Text style={styles.title}>Smart Campus</Text>
            <Text style={styles.subtitle}>Supervision du campus</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>{isRegister ? 'Créer un compte étudiant' : 'Connexion'}</Text>

            <View style={styles.field}>
              <Text style={styles.label}>Se connecter en tant que</Text>
              <View style={styles.chips}>
                {PROFILES.map((p) => (
                  <Pressable
                    key={p}
                    onPress={() => {
                      setProfile(p);
                      setError('');
                    }}
                    style={[styles.chip, profile === p && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, profile === p && styles.chipTextActive]}>
                      {ROLE_LABELS[p]}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            {isRegister ? (
              <View style={styles.field}>
                <Text style={styles.label}>Nom</Text>
                <TextInput
                  style={styles.input}
                  value={name}
                  onChangeText={setName}
                  placeholder="Votre nom"
                  placeholderTextColor="#b0a0a8"
                />
              </View>
            ) : null}

            <View style={styles.field}>
              <Text style={styles.label}>Adresse e-mail</Text>
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                placeholder="vous@exemple.com"
                placeholderTextColor="#b0a0a8"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Mot de passe</Text>
              <View style={styles.passwordRow}>
                <TextInput
                  style={[styles.input, styles.passwordInput]}
                  value={password}
                  onChangeText={setPassword}
                  placeholder={isRegister ? '6 caractères minimum' : 'Votre mot de passe'}
                  placeholderTextColor="#b0a0a8"
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  onSubmitEditing={submit}
                />
                <Pressable onPress={() => setShowPassword(!showPassword)} style={styles.eye}>
                  <Text style={styles.eyeText}>{showPassword ? 'Masquer' : 'Afficher'}</Text>
                </Pressable>
              </View>
            </View>

            {error ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            <Pressable
              style={[styles.buttonWrap, loading && styles.buttonDisabled]}
              onPress={submit}
              disabled={loading}
            >
              <LinearGradient
                colors={['#20407f', '#d9577f']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.button}
              >
                {loading ? (
                  <ActivityIndicator color="#ffffff" />
                ) : (
                  <Text style={styles.buttonText}>{isRegister ? 'Créer mon compte' : 'Se connecter'}</Text>
                )}
              </LinearGradient>
            </Pressable>

            {canRegister ? (
              <Pressable onPress={() => setMode(isRegister ? 'login' : 'register')} style={styles.switch}>
                <Text style={styles.switchText}>
                  {isRegister ? 'Déjà un compte ? ' : 'Pas de compte ? '}
                  <Text style={styles.switchLink}>{isRegister ? 'Se connecter' : 'Créer un compte'}</Text>
                </Text>
              </Pressable>
            ) : (
              <Text style={styles.note}>
                Ce profil est créé par un administrateur de l'université.
              </Text>
            )}
          </View>

          <Text style={styles.server}>{apiUrl}</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
    </LinearGradient>
  );
}

const shadow = {
  shadowColor: '#4a2c22',
  shadowOpacity: 0.12,
  shadowRadius: 16,
  shadowOffset: { width: 0, height: 6 },
  elevation: 4,
};

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#0b1b3a' },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 20 },
  container: { width: '100%', maxWidth: 420, alignSelf: 'center', gap: 20 },

  hero: { alignItems: 'center', gap: 4 },
  logoBox: {
    backgroundColor: '#ffffff',
    borderRadius: 22,
    padding: 8,
    shadowColor: '#000000',
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  logo: { width: 96, height: 79 },
  title: { fontSize: 30, fontWeight: '800', color: '#ffffff' },
  subtitle: { fontSize: 14, color: '#f2d4de' },

  card: { backgroundColor: '#ffffff', borderRadius: 24, padding: 22, gap: 14, ...shadow },
  cardTitle: { fontSize: 20, fontWeight: '800', color: '#241a2e' },

  field: { gap: 6 },
  label: { fontSize: 12, fontWeight: '600', color: '#7a6a74' },
  input: {
    backgroundColor: '#f6eeea',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: '#241a2e',
  },
  passwordRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  passwordInput: { flex: 1 },
  eye: { paddingHorizontal: 6, paddingVertical: 8 },
  eyeText: { fontSize: 12, fontWeight: '600', color: '#24408e' },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: '#eadfd8', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7 },
  chipActive: { backgroundColor: '#24408e' },
  chipText: { fontSize: 13, fontWeight: '600', color: '#6b5560' },
  chipTextActive: { color: '#ffffff' },

  errorBox: { backgroundColor: '#fdecef', borderRadius: 12, padding: 10 },
  errorText: { color: '#991b1b', fontSize: 13 },

  buttonWrap: { borderRadius: 14, overflow: 'hidden', marginTop: 4 },
  button: { paddingVertical: 14, alignItems: 'center' },
  buttonDisabled: { opacity: 0.7 },
  buttonText: { color: '#ffffff', fontSize: 16, fontWeight: '700' },

  switch: { alignItems: 'center', paddingVertical: 4 },
  switchText: { fontSize: 13, color: '#7a6a74' },
  switchLink: { color: '#24408e', fontWeight: '700' },
  note: { fontSize: 12, color: '#7a6a74', textAlign: 'center' },

  server: { fontSize: 10, color: 'rgba(255,255,255,0.4)', textAlign: 'center' },
});
