import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthSession } from '../types/habitat';

const STORAGE_USERS_KEY = '@terraalert/users_v1';
const STORAGE_SESSION_KEY = '@terraalert/session_v1';
const STORAGE_LOCKOUT_KEY = '@terraalert/lockout_v1';

interface StoredUser {
  email: string;
  ownerName: string;
  passwordHash: string;
  salt: string;
}

interface LockoutState {
  failedAttempts: number;
  lockedUntil: number;
}

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 30_000;

export function sha256Hex(ascii: string): string {
  const rightRotate = (value: number, amount: number) =>
    (value >>> amount) | (value << (32 - amount));

  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = '';

  const utf8Str = unescape(encodeURIComponent(ascii));
  const words: number[] = [];
  const utf8BitLength = utf8Str.length * 8;

  const hash: number[] = [];
  const k: number[] = [];
  let primeCounter = 0;

  const isComposite: Record<number, boolean> = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) {
        isComposite[i] = true;
      }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  let padded = utf8Str + '\x80';
  while ((padded.length % 64) - 56) padded += '\x00';

  for (let i = 0; i < padded.length; i++) {
    const j = padded.charCodeAt(i);
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (utf8BitLength / maxWord) | 0;
  words[words.length] = utf8BitLength;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);

    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];

      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);

      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

      hash.unshift((temp1 + temp2) | 0);
      hash[4] = (hash[4] + temp1) | 0;
      hash.pop();
    }

    for (let i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

const DEFAULT_DEMO_SALT = 'TI3V42_INACAP_SALT_2026';

async function obtenerUsuariosRegistrados(): Promise<StoredUser[]> {
  const raw = await AsyncStorage.getItem(STORAGE_USERS_KEY);
  if (raw) {
    try {
      return JSON.parse(raw) as StoredUser[];
    } catch {

    }
  }
  const demoUser: StoredUser = {
    email: 'dueno@terraalert.cl',
    ownerName: 'Dueño Hábitat',
    salt: DEFAULT_DEMO_SALT,
    passwordHash: sha256Hex(`${DEFAULT_DEMO_SALT}:Mascota2026!`),
  };
  await AsyncStorage.setItem(STORAGE_USERS_KEY, JSON.stringify([demoUser]));
  return [demoUser];
}

export async function verificarEstadoBloqueo(): Promise<{ bloqueado: boolean; segundosRestantes: number }> {
  const raw = await AsyncStorage.getItem(STORAGE_LOCKOUT_KEY);
  if (!raw) return { bloqueado: false, segundosRestantes: 0 };
  try {
    const state = JSON.parse(raw) as LockoutState;
    const diff = state.lockedUntil - Date.now();
    if (diff > 0) {
      return { bloqueado: true, segundosRestantes: Math.ceil(diff / 1000) };
    }
  } catch {

  }
  return { bloqueado: false, segundosRestantes: 0 };
}

async function registrarIntentoFallido(): Promise<number> {
  const raw = await AsyncStorage.getItem(STORAGE_LOCKOUT_KEY);
  let state: LockoutState = { failedAttempts: 0, lockedUntil: 0 };
  if (raw) {
    try {
      state = JSON.parse(raw) as LockoutState;
      if (state.lockedUntil > 0 && state.lockedUntil < Date.now()) {
        state = { failedAttempts: 0, lockedUntil: 0 };
      }
    } catch {

    }
  }
  state.failedAttempts += 1;
  if (state.failedAttempts >= MAX_FAILED_ATTEMPTS) {
    state.lockedUntil = Date.now() + LOCKOUT_DURATION_MS;
  }
  await AsyncStorage.setItem(STORAGE_LOCKOUT_KEY, JSON.stringify(state));
  return Math.max(0, MAX_FAILED_ATTEMPTS - state.failedAttempts);
}

export async function iniciarSesionSegura(
  emailInput: string,
  passwordInput: string
): Promise<{ ok: boolean; session?: AuthSession; error?: string }> {
  const bloqueo = await verificarEstadoBloqueo();
  if (bloqueo.bloqueado) {
    return {
      ok: false,
      error: `Acceso bloqueado temporalmente por seguridad (ISO 27000). Reintente en ${bloqueo.segundosRestantes} s.`,
    };
  }

  const email = emailInput.trim().toLowerCase();
  if (!email || !email.includes('@') || passwordInput.length < 6) {
    return { ok: false, error: 'Ingrese un correo válido y contraseña de al menos 6 caracteres.' };
  }

  const users = await obtenerUsuariosRegistrados();
  const user = users.find((u) => u.email === email);

  if (!user || sha256Hex(`${user.salt}:${passwordInput}`) !== user.passwordHash) {
    const restantes = await registrarIntentoFallido();
    return {
      ok: false,
      error:
        restantes > 0
          ? `Credenciales inválidas. Intentos restantes antes de bloqueo: ${restantes}.`
          : 'Demasiados intentos fallidos. Cuenta protegida temporalmente por 30 segundos.',
    };
  }

  await AsyncStorage.removeItem(STORAGE_LOCKOUT_KEY);
  const session: AuthSession = {
    email: user.email,
    ownerName: user.ownerName,
    loginAt: Date.now(),
  };
  await AsyncStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(session));
  return { ok: true, session };
}

export async function registrarNuevoDueno(
  ownerNameInput: string,
  emailInput: string,
  passwordInput: string
): Promise<{ ok: boolean; session?: AuthSession; error?: string }> {
  const ownerName = ownerNameInput.trim();
  const email = emailInput.trim().toLowerCase();

  if (ownerName.length < 2) {
    return { ok: false, error: 'Ingrese su nombre (mínimo 2 caracteres).' };
  }
  if (!email.includes('@') || !email.includes('.')) {
    return { ok: false, error: 'Ingrese un correo electrónico válido.' };
  }
  if (passwordInput.length < 6) {
    return { ok: false, error: 'Por seguridad, la contraseña debe tener al menos 6 caracteres.' };
  }

  const users = await obtenerUsuariosRegistrados();
  if (users.some((u) => u.email === email)) {
    return { ok: false, error: 'Este correo ya está registrado. Inicie sesión.' };
  }

  const salt = `SALT_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const nuevo: StoredUser = {
    email,
    ownerName,
    salt,
    passwordHash: sha256Hex(`${salt}:${passwordInput}`),
  };

  users.push(nuevo);
  await AsyncStorage.setItem(STORAGE_USERS_KEY, JSON.stringify(users));

  const session: AuthSession = {
    email,
    ownerName,
    loginAt: Date.now(),
  };
  await AsyncStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(session));
  return { ok: true, session };
}

export async function restaurarSesionActiva(): Promise<AuthSession | null> {
  const raw = await AsyncStorage.getItem(STORAGE_SESSION_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthSession;
  } catch {
    return null;
  }
}

export async function cerrarSesionSegura(): Promise<void> {
  await AsyncStorage.removeItem(STORAGE_SESSION_KEY);
}

export function validarRangosHabitat(
  minTemp: number,
  maxTemp: number,
  minHumidity: number,
  maxHumidity: number
): string | null {
  if (Number.isNaN(minTemp) || Number.isNaN(maxTemp) || Number.isNaN(minHumidity) || Number.isNaN(maxHumidity)) {
    return 'Todos los umbrales deben ser valores numéricos válidos.';
  }
  if (minTemp < -10 || maxTemp > 55) {
    return 'El rango térmico permitido está entre -10 °C y 55 °C.';
  }
  if (minTemp >= maxTemp) {
    return 'La temperatura mínima debe ser menor que la temperatura máxima.';
  }
  if (maxTemp - minTemp < 1.5) {
    return 'Deje un margen mínimo de al menos 1.5 °C entre mínima y máxima.';
  }
  if (minHumidity < 0 || maxHumidity > 100 || minHumidity >= maxHumidity) {
    return 'La humedad debe estar entre 0% y 100%, con mínima menor a máxima.';
  }
  return null;
}
