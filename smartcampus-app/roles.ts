export type Role = 'student' | 'teacher' | 'admin' | 'technician';
export type Tab = 'home' | 'rooms' | 'energy' | 'parking' | 'alerts' | 'equipment' | 'users';

export const ROLE_LABELS: Record<Role, string> = {
  student: 'Étudiant',
  admin: 'Personnel administratif',
  technician: 'Technicien',
  teacher: 'Enseignant',
};

// Ordre d'affichage sur l'écran de connexion
export const PROFILES: Role[] = ['student', 'admin', 'technician', 'teacher'];

// Palette du thème : bleu foncé, marron, rose
export const COLORS = {
  navy: '#0a1633',
  navy2: '#16296b',
  brown: '#5a3a31',
  brownSoft: '#f0e3dc',
  brownMid: '#8a5a48',
  rose: '#e8608f',
  roseSoft: '#fbd5e2',
  cream: '#fdf6f1',
  ink: '#1b1530',
  muted: '#7a6a70',
};

const TAB_INFO: Record<Tab, [string, string]> = {
  home: ['Accueil', '🏠'],
  rooms: ['Salles', '🏫'],
  energy: ['Énergie', '⚡'],
  parking: ['Parking', '🅿️'],
  alerts: ['Alertes', '🔔'],
  equipment: ['Pannes', '🛠️'],
  users: ['Comptes', '👥'],
};

// Écrans visibles selon le profil.
// Le tableau de bord « Accueil » et la gestion des comptes sont réservés au personnel administratif.
// Salles, énergie, parking et alertes sont visibles par tous.
// L'écran « Pannes » (équipements) est réservé au technicien et à l'administration.
const TABS_BY_ROLE: Record<Role, Tab[]> = {
  admin: ['home', 'rooms', 'energy', 'parking', 'alerts', 'equipment', 'users'],
  technician: ['equipment', 'rooms', 'energy', 'parking', 'alerts'],
  teacher: ['rooms', 'energy', 'parking', 'alerts'],
  student: ['rooms', 'energy', 'parking', 'alerts'],
};

export function tabsFor(role: Role): [Tab, string, string][] {
  return TABS_BY_ROLE[role].map((key): [Tab, string, string] => [
    key,
    TAB_INFO[key][0],
    TAB_INFO[key][1],
  ]);
}
