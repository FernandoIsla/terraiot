import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AlertRecord,
  CloudSettings,
  HabitatConfig,
  HabitatTelemetry,
  HistoryPoint,
} from '../types/habitat';
import { PET_PRESETS } from '../constants/petPresets';

const STORAGE_CLOUD_SETTINGS_KEY = '@terraalert/cloud_settings_v1';
const STORAGE_CONFIG_CACHE_KEY = '@terraalert/config_cache_v1';
const STORAGE_ALERTS_CACHE_KEY = '@terraalert/alerts_cache_v1';
const STORAGE_HISTORY_CACHE_KEY = '@terraalert/history_cache_v1';

export const DEFAULT_HABITAT_CONFIG: HabitatConfig = {
  petProfile: 'iguana',
  petName: PET_PRESETS.iguana.name,
  minTemp: PET_PRESETS.iguana.minTemp,
  maxTemp: PET_PRESETS.iguana.maxTemp,
  minHumidity: PET_PRESETS.iguana.minHumidity,
  maxHumidity: PET_PRESETS.iguana.maxHumidity,
  ledMode: 'AUTO',
  manualLeds: {
    green: false,
    blue: false,
    red: false,
  },
  alertAcknowledged: false,
  futureClimate: {
    hardwareInstalled: false,
    mode: 'AUTO',
    manualFan: false,
    manualHeater: false,
  },
};

export function obtenerCloudSettingsIniciales(): CloudSettings {
  const envUrl = process.env.EXPO_PUBLIC_FIREBASE_DB_URL || '';
  const envToken = process.env.EXPO_PUBLIC_FIREBASE_AUTH_TOKEN || '';
  const envHabitat = process.env.EXPO_PUBLIC_HABITAT_ID || 'habitat_01';

  return {
    databaseUrl: normalizarUrlFirebase(envUrl),
    authToken: envToken.trim(),
    habitatId: envHabitat.trim() || 'habitat_01',
  };
}

export function normalizarUrlFirebase(rawUrl: string): string {
  let clean = rawUrl.trim();
  if (!clean) return '';
  if (!clean.startsWith('http://') && !clean.startsWith('https://')) {
    clean = `https://${clean}`;
  }
  while (clean.endsWith('/')) {
    clean = clean.slice(0, -1);
  }
  return clean;
}

export function esUrlFirebaseValida(url: string): boolean {
  const clean = normalizarUrlFirebase(url);
  return (
    clean.startsWith('https://') &&
    clean.length > 16 &&
    !clean.includes('TU-PROYECTO') &&
    (clean.includes('firebaseio.com') || clean.includes('firebasedatabase.app'))
  );
}

function construirEndpoint(settings: CloudSettings, subpath: string, queryExtra = ''): string {
  const base = normalizarUrlFirebase(settings.databaseUrl);
  const habitat = encodeURIComponent(settings.habitatId || 'habitat_01');
  const params: string[] = [];
  if (settings.authToken.trim()) {
    params.push(`auth=${encodeURIComponent(settings.authToken.trim())}`);
  }
  if (queryExtra) {
    params.push(queryExtra);
  }
  const qs = params.length > 0 ? `?${params.join('&')}` : '';
  return `${base}/habitats/${habitat}/${subpath}.json${qs}`;
}

export async function cargarCloudSettingsGuardados(): Promise<CloudSettings> {
  const raw = await AsyncStorage.getItem(STORAGE_CLOUD_SETTINGS_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as CloudSettings;
      return {
        databaseUrl: normalizarUrlFirebase(parsed.databaseUrl || ''),
        authToken: (parsed.authToken || '').trim(),
        habitatId: (parsed.habitatId || 'habitat_01').trim(),
      };
    } catch {

    }
  }
  return obtenerCloudSettingsIniciales();
}

export async function guardarCloudSettings(settings: CloudSettings): Promise<CloudSettings> {
  const normalized: CloudSettings = {
    databaseUrl: normalizarUrlFirebase(settings.databaseUrl),
    authToken: settings.authToken.trim(),
    habitatId: settings.habitatId.trim() || 'habitat_01',
  };
  await AsyncStorage.setItem(STORAGE_CLOUD_SETTINGS_KEY, JSON.stringify(normalized));
  return normalized;
}

export async function cargarConfigLocal(): Promise<HabitatConfig> {
  const raw = await AsyncStorage.getItem(STORAGE_CONFIG_CACHE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<HabitatConfig>;
      return {
        ...DEFAULT_HABITAT_CONFIG,
        ...parsed,
        manualLeds: {
          ...DEFAULT_HABITAT_CONFIG.manualLeds,
          ...(parsed.manualLeds || {}),
        },
        futureClimate: {
          ...DEFAULT_HABITAT_CONFIG.futureClimate,
          ...(parsed.futureClimate || {}),
        },
      };
    } catch {

    }
  }
  return DEFAULT_HABITAT_CONFIG;
}

export async function guardarConfigLocal(config: HabitatConfig): Promise<void> {
  await AsyncStorage.setItem(STORAGE_CONFIG_CACHE_KEY, JSON.stringify(config));
}

export async function cargarAlertasLocales(): Promise<AlertRecord[]> {
  const raw = await AsyncStorage.getItem(STORAGE_ALERTS_CACHE_KEY);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as AlertRecord[];
  } catch {
    return [];
  }
}

export async function guardarAlertasLocales(alerts: AlertRecord[]): Promise<void> {
  await AsyncStorage.setItem(STORAGE_ALERTS_CACHE_KEY, JSON.stringify(alerts.slice(0, 60)));
}

export async function cargarHistorialLocal(): Promise<HistoryPoint[]> {
  const raw = await AsyncStorage.getItem(STORAGE_HISTORY_CACHE_KEY);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as HistoryPoint[];
  } catch {
    return [];
  }
}

export async function guardarHistorialLocal(points: HistoryPoint[]): Promise<void> {
  await AsyncStorage.setItem(STORAGE_HISTORY_CACHE_KEY, JSON.stringify(points.slice(0, 60)));
}

export async function limpiarDatosHistoricosLocales(settings?: CloudSettings): Promise<void> {
  await AsyncStorage.multiRemove([STORAGE_ALERTS_CACHE_KEY, STORAGE_HISTORY_CACHE_KEY]);
  if (settings && esUrlFirebaseValida(settings.databaseUrl)) {
    try {
      await fetch(construirEndpoint(settings, 'alerts'), { method: 'DELETE' });
    } catch {

    }
  }
}

export async function probarConexionFirebase(
  settings: CloudSettings
): Promise<{ ok: boolean; mensaje: string }> {
  if (!esUrlFirebaseValida(settings.databaseUrl)) {
    return {
      ok: false,
      mensaje:
        'Ingrese una URL HTTPS válida de Firebase Realtime Database (ej: https://mi-proyecto-default-rtdb.firebaseio.com).',
    };
  }

  try {
    const res = await fetch(construirEndpoint(settings, 'telemetry'));
    if (!res.ok) {
      return {
        ok: false,
        mensaje: `Firebase respondió con código HTTP ${res.status}. Verifique las reglas de seguridad o el token.`,
      };
    }
    const data = await res.json();
    if (data && typeof data.temperature === 'number') {
      return {
        ok: true,
        mensaje: `¡Conexión exitosa! ESP32 detectado reportando ${data.temperature.toFixed(1)} °C y ${data.humidity}% de humedad.`,
      };
    }
    return {
      ok: true,
      mensaje:
        '¡Conexión HTTPS con Firebase exitosa! Base de datos lista; esperando la primera lectura del ESP32.',
    };
  } catch (err) {
    return {
      ok: false,
      mensaje: `Error de red al conectar con Firebase: ${err instanceof Error ? err.message : 'Sin red'}.`,
    };
  }
}

export async function enviarConfiguracionAFirebase(
  settings: CloudSettings,
  config: HabitatConfig
): Promise<boolean> {
  await guardarConfigLocal(config);
  if (!esUrlFirebaseValida(settings.databaseUrl)) {
    return false;
  }
  try {
    const res = await fetch(construirEndpoint(settings, 'config'), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function obtenerEstadoDesdeFirebase(settings: CloudSettings): Promise<{
  telemetry: HabitatTelemetry | null;
  alerts: AlertRecord[];
  history: HistoryPoint[];
}> {
  if (!esUrlFirebaseValida(settings.databaseUrl)) {
    return { telemetry: null, alerts: [], history: [] };
  }

  const [telRes, alertsRes, histRes] = await Promise.all([
    fetch(construirEndpoint(settings, 'telemetry')),
    fetch(construirEndpoint(settings, 'alerts', 'orderBy=%22%24key%22&limitToLast=25')),
    fetch(construirEndpoint(settings, 'history', 'orderBy=%22%24key%22&limitToLast=25')),
  ]);

  let telemetry: HabitatTelemetry | null = null;
  if (telRes.ok) {
    const rawTel = await telRes.json();
    if (rawTel && typeof rawTel.temperature === 'number') {
      telemetry = {
        temperature: Number(rawTel.temperature),
        humidity: Number(rawTel.humidity ?? 0),
        sensorValid: Boolean(rawTel.sensorValid ?? true),
        status: rawTel.status ?? 'NORMAL',
        alertActive: Boolean(rawTel.alertActive),
        alertType: rawTel.alertType ?? 'NONE',
        alertMessage: rawTel.alertMessage ?? 'Datos recibidos desde ESP32',
        ledState: {
          green: Boolean(rawTel.ledState?.green),
          blue: Boolean(rawTel.ledState?.blue),
          red: Boolean(rawTel.ledState?.red),
          blinking: Boolean(rawTel.ledState?.blinking),
        },
        futureActuators: {
          enabledInFirmware: Boolean(rawTel.futureActuators?.enabledInFirmware),
          fanRecommended: Boolean(rawTel.futureActuators?.fanRecommended),
          heaterRecommended: Boolean(rawTel.futureActuators?.heaterRecommended),
          fanActive: Boolean(rawTel.futureActuators?.fanActive),
          heaterActive: Boolean(rawTel.futureActuators?.heaterActive),
        },
        rssi: Number(rawTel.rssi ?? -60),
        uptimeSec: Number(rawTel.uptimeSec ?? 0),
        source: 'ESP32',
        updatedAt: typeof rawTel.updatedAt === 'number' ? rawTel.updatedAt : Date.now(),
      };
    }
  }

  const alerts: AlertRecord[] = [];
  if (alertsRes.ok) {
    const rawAlerts = await alertsRes.json();
    if (rawAlerts && typeof rawAlerts === 'object') {
      Object.entries(rawAlerts).forEach(([id, val]) => {
        const item = val as Record<string, unknown>;
        alerts.push({
          id,
          type: (item.type as AlertRecord['type']) || 'HIGH_TEMP',
          severity: item.severity === 'WARNING' ? 'WARNING' : 'CRITICAL',
          petName: String(item.petName || 'Mascota'),
          message: String(item.message || 'Alerta registrada'),
          temperature: Number(item.temperature || 0),
          humidity: Number(item.humidity || 0),
          source: 'ESP32',
          timestamp: typeof item.timestamp === 'number' ? item.timestamp : Date.now(),
        });
      });
      alerts.sort((a, b) => b.timestamp - a.timestamp);
    }
  }

  const history: HistoryPoint[] = [];
  if (histRes.ok) {
    const rawHist = await histRes.json();
    if (rawHist && typeof rawHist === 'object') {
      Object.entries(rawHist).forEach(([id, val]) => {
        const item = val as Record<string, unknown>;
        history.push({
          id,
          temperature: Number(item.temperature || 0),
          humidity: Number(item.humidity || 0),
          status: (item.status as HistoryPoint['status']) || 'NORMAL',
          petName: String(item.petName || 'Mascota'),
          timestamp: typeof item.timestamp === 'number' ? item.timestamp : Date.now(),
        });
      });
      history.sort((a, b) => b.timestamp - a.timestamp);
    }
  }

  if (alerts.length > 0) await guardarAlertasLocales(alerts);
  if (history.length > 0) await guardarHistorialLocal(history);

  return { telemetry, alerts, history };
}
