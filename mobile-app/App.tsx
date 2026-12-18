import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Feather } from '@expo/vector-icons';
import {
  useFonts,
  Outfit_400Regular,
  Outfit_500Medium,
  Outfit_600SemiBold,
  Outfit_700Bold,
} from '@expo-google-fonts/outfit';

import {
  AlertRecord,
  AuthSession,
  CloudSettings,
  ConnectionMode,
  HabitatConfig,
  HabitatTelemetry,
  LedMode,
  PetProfileId,
} from './src/types/habitat';
import { PET_PRESETS } from './src/constants/petPresets';
import { DARK_PALETTE, FONTS, LIGHT_PALETTE } from './src/theme/colors';
import { LoginScreen } from './src/components/LoginScreen';
import { CircularGauge } from './src/components/CircularGauge';
import { HumidityMeter } from './src/components/HumidityMeter';
import { LedDiodesWidget } from './src/components/LedDiodesWidget';
import {
  cerrarSesionSegura,
  restaurarSesionActiva,
  validarRangosHabitat,
} from './src/services/securityService';
import {
  construirTelemetriaEvaluada,
  dispararAvisoUrgenteDueno,
} from './src/services/alertEngine';
import {
  conectarDispositivoBLE,
  desconectarBLE,
  enviarComandoBLE,
} from './src/services/bleService';
import {
  DEFAULT_HABITAT_CONFIG,
  cargarAlertasLocales,
  cargarCloudSettingsGuardados,
  cargarConfigLocal,
  enviarConfiguracionAFirebase,
  esUrlFirebaseValida,
  guardarAlertasLocales,
  guardarCloudSettings,
  guardarConfigLocal,
  limpiarDatosHistoricosLocales,
  obtenerEstadoDesdeFirebase,
  probarConexionFirebase,
} from './src/services/firebaseService';

const THEME_STORAGE_KEY = '@terraalert/dark_mode_v1';
const webInputReset =
  Platform.OS === 'web' ? ({ outlineStyle: 'none' } as Record<string, unknown>) : {};

const PET_LIST: { id: PetProfileId; label: string }[] = [
  { id: 'iguana', label: 'Iguana' },
  { id: 'hamster', label: 'Hámster' },
  { id: 'erizo', label: 'Erizo' },
  { id: 'custom', label: 'Manual' },
];

export default function App() {
  const [fontsLoaded] = useFonts({
    Outfit_400Regular,
    Outfit_500Medium,
    Outfit_600SemiBold,
    Outfit_700Bold,
  });

  const [isDark, setIsDark] = useState(true);
  const palette = isDark ? DARK_PALETTE : LIGHT_PALETTE;

  const [session, setSession] = useState<AuthSession | null>(null);
  const [booting, setBooting] = useState(true);
  const [showSettings, setShowSettings] = useState(false);

  const [connectionMode, setConnectionMode] = useState<ConnectionMode>('SIMULATOR');
  const [cloudSettings, setCloudSettings] = useState<CloudSettings>({
    databaseUrl: '',
    authToken: '',
    habitatId: 'habitat_01',
  });
  const [cloudOnline, setCloudOnline] = useState(false);
  const [cloudFeedback, setCloudFeedback] = useState<string | null>(null);
  const [bleOnline, setBleOnline] = useState(false);
  const [bleFeedback, setBleFeedback] = useState<string | null>(null);
  const [bleTelemetry, setBleTelemetry] = useState<HabitatTelemetry | null>(null);

  const [config, setConfig] = useState<HabitatConfig>(DEFAULT_HABITAT_CONFIG);
  const [simTemp, setSimTemp] = useState<number>(29.5);
  const [simHumidity, setSimHumidity] = useState<number>(65);
  const [cloudTelemetry, setCloudTelemetry] = useState<HabitatTelemetry | null>(null);

  const [blinkTick, setBlinkTick] = useState(true);
  const [testStep, setTestStep] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [alertsLog, setAlertsLog] = useState<AlertRecord[]>([]);

  const [minTempInput, setMinTempInput] = useState(String(DEFAULT_HABITAT_CONFIG.minTemp));
  const [maxTempInput, setMaxTempInput] = useState(String(DEFAULT_HABITAT_CONFIG.maxTemp));
  const [rangeNotice, setRangeNotice] = useState<string | null>(null);
  const [dbUrlInput, setDbUrlInput] = useState('');

  const lastAlertTypeRef = useRef<string>('NONE');

  useEffect(() => {
    (async () => {
      try {
        const [savedTheme, savedSession, savedCloud, savedCfg, savedAlerts] =
          await Promise.all([
            AsyncStorage.getItem(THEME_STORAGE_KEY),
            restaurarSesionActiva(),
            cargarCloudSettingsGuardados(),
            cargarConfigLocal(),
            cargarAlertasLocales(),
          ]);

        if (savedTheme !== null) setIsDark(savedTheme !== 'false');
        if (savedSession) setSession(savedSession);

        setCloudSettings(savedCloud);
        setDbUrlInput(savedCloud.databaseUrl);
        if (esUrlFirebaseValida(savedCloud.databaseUrl)) {
          setConnectionMode('FIREBASE_CLOUD');
        }

        setConfig(savedCfg);
        setMinTempInput(String(savedCfg.minTemp));
        setMaxTempInput(String(savedCfg.maxTemp));

        setSimTemp(Number(((savedCfg.minTemp + savedCfg.maxTemp) / 2).toFixed(1)));
        setSimHumidity(Math.round((savedCfg.minHumidity + savedCfg.maxHumidity) / 2));

        if (savedAlerts.length > 0) setAlertsLog(savedAlerts);
      } finally {
        setBooting(false);
      }
    })();
  }, []);

  const toggleTheme = async () => {
    const next = !isDark;
    setIsDark(next);
    await AsyncStorage.setItem(THEME_STORAGE_KEY, String(next));
  };

  useEffect(() => {
    const timer = setInterval(() => {
      setBlinkTick((p) => !p);
      setTestStep((p) => (p + 1) % 3);
    }, 480);
    return () => clearInterval(timer);
  }, []);

  const simulatedTelemetry = useMemo(
    () => construirTelemetriaEvaluada(simTemp, simHumidity, config, blinkTick, testStep, 0),
    [simTemp, simHumidity, config, blinkTick, testStep]
  );

  const activeTelemetry: HabitatTelemetry = useMemo(() => {
    if (connectionMode === 'BLUETOOTH_BLE') {
      if (bleTelemetry) {
        if (bleTelemetry.ledState.blinking) {
          return {
            ...bleTelemetry,
            ledState: { ...bleTelemetry.ledState, red: blinkTick },
          };
        }
        return bleTelemetry;
      }
      return {
        ...simulatedTelemetry,
        alertActive: false,
        status: 'NORMAL',
        ledState: { green: true, blue: false, red: false, blinking: false },
        source: 'ESP32',
      };
    }
    if (connectionMode === 'FIREBASE_CLOUD') {
      if (cloudTelemetry) {
        if (cloudTelemetry.ledState.blinking) {
          return {
            ...cloudTelemetry,
            ledState: { ...cloudTelemetry.ledState, red: blinkTick },
          };
        }
        return cloudTelemetry;
      }
      return {
        ...simulatedTelemetry,
        alertActive: false,
        status: 'NORMAL',
        ledState: { green: true, blue: false, red: false, blinking: false },
        source: 'ESP32',
      };
    }
    return simulatedTelemetry;
  }, [connectionMode, bleTelemetry, cloudTelemetry, simulatedTelemetry, blinkTick]);

  useEffect(() => {
    if (!session) return;

    if (activeTelemetry.alertActive && activeTelemetry.alertType !== lastAlertTypeRef.current) {
      lastAlertTypeRef.current = activeTelemetry.alertType;
      const severity: 'CRITICAL' | 'WARNING' = activeTelemetry.status.startsWith('CRITICAL')
        ? 'CRITICAL'
        : 'WARNING';

      dispararAvisoUrgenteDueno(
        `Alerta · ${config.petName}`,
        activeTelemetry.alertMessage,
        severity,
        soundEnabled
      );

      if (connectionMode === 'SIMULATOR' || connectionMode === 'BLUETOOTH_BLE') {
        const record: AlertRecord = {
          id: `a_${Date.now()}`,
          type: activeTelemetry.alertType,
          severity,
          petName: config.petName,
          message: activeTelemetry.alertMessage,
          temperature: activeTelemetry.temperature,
          humidity: activeTelemetry.humidity,
          source: connectionMode === 'BLUETOOTH_BLE' ? 'ESP32' : 'SIMULATOR',
          timestamp: Date.now(),
        };
        setAlertsLog((prev) => {
          const next = [record, ...prev].slice(0, 25);
          guardarAlertasLocales(next);
          return next;
        });
      }
    } else if (!activeTelemetry.alertActive) {
      lastAlertTypeRef.current = 'NONE';
      if (config.alertAcknowledged) {
        const resetCfg = { ...config, alertAcknowledged: false };
        setConfig(resetCfg);
        guardarConfigLocal(resetCfg);
        if (esUrlFirebaseValida(cloudSettings.databaseUrl)) {
          enviarConfiguracionAFirebase(cloudSettings, resetCfg);
        }
      }
    }
  }, [session, activeTelemetry, config, cloudSettings, connectionMode, soundEnabled]);

  useEffect(() => {
    if (!session || connectionMode !== 'FIREBASE_CLOUD') return;
    let cancelled = false;

    const poll = async () => {
      if (!esUrlFirebaseValida(cloudSettings.databaseUrl)) {
        setCloudOnline(false);
        return;
      }
      try {
        const data = await obtenerEstadoDesdeFirebase(cloudSettings);
        if (cancelled) return;
        if (data.telemetry) {
          setCloudTelemetry(data.telemetry);
          const ageSec = Math.round((Date.now() - data.telemetry.updatedAt) / 1000);
          setCloudOnline(ageSec <= 15);
        } else {
          setCloudOnline(false);
        }
        if (data.alerts.length > 0) setAlertsLog(data.alerts);
      } catch {
        if (!cancelled) setCloudOnline(false);
      }
    };

    poll();
    const timer = setInterval(poll, 2500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [session, connectionMode, cloudSettings]);

  const syncConfig = useCallback(
    async (next: HabitatConfig) => {
      setConfig(next);
      await guardarConfigLocal(next);
      if (esUrlFirebaseValida(cloudSettings.databaseUrl)) {
        await enviarConfiguracionAFirebase(cloudSettings, next);
      }
      if (connectionMode === 'BLUETOOTH_BLE' && bleOnline) {
        if (next.petProfile === 'iguana') await enviarComandoBLE('PET:IGUANA');
        else if (next.petProfile === 'hamster') await enviarComandoBLE('PET:HAMSTER');
        else if (next.petProfile === 'erizo') await enviarComandoBLE('PET:ERIZO');
        await enviarComandoBLE(
          `RANGE:${next.minTemp.toFixed(1)}:${next.maxTemp.toFixed(1)}:${next.minHumidity.toFixed(0)}:${next.maxHumidity.toFixed(0)}`
        );
        await enviarComandoBLE(`LED:${next.ledMode}`);
        if (next.alertAcknowledged) {
          await enviarComandoBLE('ACK');
        }
      }
    },
    [cloudSettings, connectionMode, bleOnline]
  );

  const handleConectarBluetooth = async () => {
    setBleFeedback('Buscando TerraAlert-ESP32...');
    const res = await conectarDispositivoBLE(
      (tel) => {
        setBleTelemetry(tel);
        setBleOnline(true);
      },
      () => {
        setBleOnline(false);
        setBleFeedback('Bluetooth desconectado.');
      }
    );
    setBleFeedback(res.mensaje);
    if (res.ok) {
      setBleOnline(true);
      setConnectionMode('BLUETOOTH_BLE');

      if (config.petProfile === 'iguana') await enviarComandoBLE('PET:IGUANA');
      else if (config.petProfile === 'hamster') await enviarComandoBLE('PET:HAMSTER');
      else if (config.petProfile === 'erizo') await enviarComandoBLE('PET:ERIZO');
      await enviarComandoBLE(
        `RANGE:${config.minTemp.toFixed(1)}:${config.maxTemp.toFixed(1)}:${config.minHumidity.toFixed(0)}:${config.maxHumidity.toFixed(0)}`
      );
      await enviarComandoBLE(`LED:${config.ledMode}`);
    }
  };

  const elegirMascota = async (id: PetProfileId) => {
    const preset = PET_PRESETS[id];
    const next: HabitatConfig = {
      ...config,
      petProfile: id,
      petName: preset.name,
      minTemp: preset.minTemp,
      maxTemp: preset.maxTemp,
      minHumidity: preset.minHumidity,
      maxHumidity: preset.maxHumidity,
      alertAcknowledged: false,
    };
    setMinTempInput(String(preset.minTemp));
    setMaxTempInput(String(preset.maxTemp));
    setRangeNotice(null);
    if (connectionMode === 'SIMULATOR') {
      setSimTemp(Number(((preset.minTemp + preset.maxTemp) / 2).toFixed(1)));
      setSimHumidity(Math.round((preset.minHumidity + preset.maxHumidity) / 2));
    }
    await syncConfig(next);
  };

  const guardarRangoManual = async () => {
    if (!minTempInput.trim() || !maxTempInput.trim()) {
      setRangeNotice('Ingresa mínima y máxima.');
      return;
    }
    const minT = Number(minTempInput.trim().replace(',', '.'));
    const maxT = Number(maxTempInput.trim().replace(',', '.'));
    const err = validarRangosHabitat(minT, maxT, config.minHumidity, config.maxHumidity);
    if (err) {
      setRangeNotice(err);
      return;
    }
    setRangeNotice('Rango actualizado');
    await syncConfig({
      ...config,
      minTemp: minT,
      maxTemp: maxT,
      alertAcknowledged: false,
    });
  };

  const guardarFirebase = async () => {
    setCloudFeedback('Conectando...');
    const saved = await guardarCloudSettings({
      databaseUrl: dbUrlInput,
      authToken: cloudSettings.authToken,
      habitatId: 'habitat_01',
    });
    setCloudSettings(saved);
    setDbUrlInput(saved.databaseUrl);

    const res = await probarConexionFirebase(saved);
    setCloudFeedback(res.mensaje);
    if (res.ok) {
      setConnectionMode('FIREBASE_CLOUD');
      await enviarConfiguracionAFirebase(saved, config);
    }
  };

  if (booting || !fontsLoaded) {
    return <View style={[styles.screen, { backgroundColor: palette.bg }]} />;
  }

  if (!session) {
    return (
      <>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <LoginScreen
          palette={palette}
          onToggleTheme={toggleTheme}
          onAuthenticated={setSession}
        />
      </>
    );
  }

  const preset = PET_PRESETS[config.petProfile] || PET_PRESETS.custom;
  const isHeat = activeTelemetry.status === 'CRITICAL_HEAT';
  const isCold = activeTelemetry.status === 'CRITICAL_COLD';
  const isSensorErr = activeTelemetry.status === 'SENSOR_ERROR';
  const isCritical = isHeat || isCold || isSensorErr;

  const humRatio = Math.max(6, Math.min(100, activeTelemetry.humidity));
  const humOut =
    activeTelemetry.humidity < config.minHumidity ||
    activeTelemetry.humidity > config.maxHumidity;

  const ledWord = activeTelemetry.ledState.red
    ? 'Roja'
    : activeTelemetry.ledState.blue
    ? 'Azul'
    : activeTelemetry.ledState.green
    ? 'Verde'
    : 'Apagada';

  if (showSettings) {
    return (
      <View style={[styles.screen, { backgroundColor: palette.bg }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <ScrollView contentContainerStyle={styles.pageScroll}>
          <View style={styles.column}>
            <View style={styles.topHeader}>
              <Pressable
                style={[styles.pillNavBtn, { backgroundColor: palette.surface }]}
                onPress={() => setShowSettings(false)}
              >
                <Feather name="arrow-left" size={18} color={palette.text} />
                <Text style={[styles.pillNavText, { color: palette.text }]}>Volver</Text>
              </Pressable>

              <Pressable
                style={[styles.iconCircle, { backgroundColor: palette.surface }]}
                onPress={toggleTheme}
              >
                <Feather
                  name={isDark ? 'sun' : 'moon'}
                  size={18}
                  color={palette.textSec}
                />
              </Pressable>
            </View>

            <Text style={[styles.bigTitle, { color: palette.text }]}>Ajustes</Text>

            <View style={[styles.m3Card, { backgroundColor: palette.surface }]}>
              <Text style={[styles.cardHeading, { color: palette.text }]}>
                Mascota y límites
              </Text>

              <View style={styles.chipsWrap}>
                {PET_LIST.map((p) => {
                  const active = config.petProfile === p.id;
                  return (
                    <Pressable
                      key={p.id}
                      style={[
                        styles.m3Chip,
                        {
                          backgroundColor: active
                            ? palette.pillPrimaryBg
                            : palette.surfaceHigh,
                        },
                      ]}
                      onPress={() => elegirMascota(p.id)}
                    >
                      <Text
                        style={[
                          styles.m3ChipText,
                          {
                            color: active ? palette.pillPrimaryText : palette.textSec,
                          },
                        ]}
                      >
                        {p.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.inputsInline}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.fieldHint, { color: palette.textMuted }]}>
                    Mín °C
                  </Text>
                  <TextInput
                    style={[
                      styles.m3Input,
                      { backgroundColor: palette.surfaceHigh, color: palette.text },
                      webInputReset,
                    ]}
                    keyboardType="numeric"
                    value={minTempInput}
                    onChangeText={setMinTempInput}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.fieldHint, { color: palette.textMuted }]}>
                    Máx °C
                  </Text>
                  <TextInput
                    style={[
                      styles.m3Input,
                      { backgroundColor: palette.surfaceHigh, color: palette.text },
                      webInputReset,
                    ]}
                    keyboardType="numeric"
                    value={maxTempInput}
                    onChangeText={setMaxTempInput}
                  />
                </View>
                <Pressable
                  style={[
                    styles.pillSaveBtn,
                    { backgroundColor: palette.pillPrimaryBg },
                  ]}
                  onPress={guardarRangoManual}
                >
                  <Text
                    style={[styles.pillSaveText, { color: palette.pillPrimaryText }]}
                  >
                    Guardar
                  </Text>
                </Pressable>
              </View>

              {rangeNotice && (
                <Text style={[styles.feedbackNote, { color: palette.ok }]}>
                  {rangeNotice}
                </Text>
              )}
            </View>

            <View style={[styles.m3Card, { backgroundColor: palette.surface }]}>
              <Text style={[styles.cardHeading, { color: palette.text }]}>
                Luz del terrario
              </Text>
              <View style={styles.chipsWrap}>
                {(
                  [
                    { id: 'AUTO', label: 'Automática' },
                    { id: 'TEST', label: 'Probar luces' },
                    { id: 'OFF', label: 'Apagada' },
                  ] as { id: LedMode; label: string }[]
                ).map((m) => {
                  const active = config.ledMode === m.id;
                  return (
                    <Pressable
                      key={m.id}
                      style={[
                        styles.m3Chip,
                        {
                          backgroundColor: active
                            ? palette.pillPrimaryBg
                            : palette.surfaceHigh,
                        },
                      ]}
                      onPress={() => syncConfig({ ...config, ledMode: m.id })}
                    >
                      <Text
                        style={[
                          styles.m3ChipText,
                          {
                            color: active ? palette.pillPrimaryText : palette.textSec,
                          },
                        ]}
                      >
                        {m.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={[styles.m3Card, { backgroundColor: palette.surface }]}>
              <Text style={[styles.cardHeading, { color: palette.text }]}>
                Conexión y pruebas
              </Text>

              <View style={styles.chipsWrap}>
                <Pressable
                  style={[
                    styles.m3Chip,
                    {
                      backgroundColor:
                        connectionMode === 'SIMULATOR'
                          ? palette.pillPrimaryBg
                          : palette.surfaceHigh,
                    },
                  ]}
                  onPress={() => setConnectionMode('SIMULATOR')}
                >
                  <Text
                    style={[
                      styles.m3ChipText,
                      {
                        color:
                          connectionMode === 'SIMULATOR'
                            ? palette.pillPrimaryText
                            : palette.textSec,
                      },
                    ]}
                  >
                    Simulador
                  </Text>
                </Pressable>

                <Pressable
                  style={[
                    styles.m3Chip,
                    {
                      backgroundColor:
                        connectionMode === 'FIREBASE_CLOUD'
                          ? palette.pillPrimaryBg
                          : palette.surfaceHigh,
                    },
                  ]}
                  onPress={() => {
                    setConnectionMode('FIREBASE_CLOUD');
                    if (esUrlFirebaseValida(cloudSettings.databaseUrl)) {
                      enviarConfiguracionAFirebase(cloudSettings, config);
                    }
                  }}
                >
                  <Text
                    style={[
                      styles.m3ChipText,
                      {
                        color:
                          connectionMode === 'FIREBASE_CLOUD'
                            ? palette.pillPrimaryText
                            : palette.textSec,
                      },
                    ]}
                  >
                    ESP32 WiFi
                  </Text>
                </Pressable>

                <Pressable
                  style={[
                    styles.m3Chip,
                    {
                      backgroundColor:
                        connectionMode === 'BLUETOOTH_BLE'
                          ? palette.pillPrimaryBg
                          : palette.surfaceHigh,
                    },
                  ]}
                  onPress={() => setConnectionMode('BLUETOOTH_BLE')}
                >
                  <Text
                    style={[
                      styles.m3ChipText,
                      {
                        color:
                          connectionMode === 'BLUETOOTH_BLE'
                            ? palette.pillPrimaryText
                            : palette.textSec,
                      },
                    ]}
                  >
                    Bluetooth
                  </Text>
                </Pressable>
              </View>

              {connectionMode === 'SIMULATOR' ? (
                <View style={{ marginTop: 16 }}>
                  <View style={styles.simButtonsRow}>
                    <Pressable
                      style={[styles.simPill, { backgroundColor: palette.okContainer }]}
                      onPress={() => {
                        setSimTemp(Number(((config.minTemp + config.maxTemp) / 2).toFixed(1)));
                        setSimHumidity(Math.round((config.minHumidity + config.maxHumidity) / 2));
                        setShowSettings(false);
                      }}
                    >
                      <Text style={[styles.simPillText, { color: palette.okOnContainer }]}>
                        Ideal
                      </Text>
                    </Pressable>

                    <Pressable
                      style={[styles.simPill, { backgroundColor: palette.heatContainer }]}
                      onPress={() => {
                        setSimTemp(Number((config.maxTemp + 3.0).toFixed(1)));
                        setShowSettings(false);
                      }}
                    >
                      <Text
                        style={[styles.simPillText, { color: palette.heatOnContainer }]}
                      >
                        + Calor
                      </Text>
                    </Pressable>

                    <Pressable
                      style={[styles.simPill, { backgroundColor: palette.coldContainer }]}
                      onPress={() => {
                        setSimTemp(Number((config.minTemp - 3.0).toFixed(1)));
                        setShowSettings(false);
                      }}
                    >
                      <Text
                        style={[styles.simPillText, { color: palette.coldOnContainer }]}
                      >
                        - Frío
                      </Text>
                    </Pressable>
                  </View>

                  <View style={styles.adjustLine}>
                    <Text style={[styles.adjustLabel, { color: palette.textSec }]}>
                      Temperatura ({simTemp.toFixed(1)} °C)
                    </Text>
                    <View style={styles.adjustPair}>
                      <Pressable
                        style={[
                          styles.roundAdjustBtn,
                          { backgroundColor: palette.surfaceHigh },
                        ]}
                        onPress={() => setSimTemp((t) => Number((t - 0.5).toFixed(1)))}
                      >
                        <Feather name="minus" size={16} color={palette.text} />
                      </Pressable>
                      <Pressable
                        style={[
                          styles.roundAdjustBtn,
                          { backgroundColor: palette.surfaceHigh },
                        ]}
                        onPress={() => setSimTemp((t) => Number((t + 0.5).toFixed(1)))}
                      >
                        <Feather name="plus" size={16} color={palette.text} />
                      </Pressable>
                    </View>
                  </View>

                  <View style={styles.adjustLine}>
                    <Text style={[styles.adjustLabel, { color: palette.textSec }]}>
                      Humedad ({simHumidity}%)
                    </Text>
                    <View style={styles.adjustPair}>
                      <Pressable
                        style={[
                          styles.roundAdjustBtn,
                          { backgroundColor: palette.surfaceHigh },
                        ]}
                        onPress={() => setSimHumidity((h) => Math.max(5, h - 5))}
                      >
                        <Feather name="minus" size={16} color={palette.text} />
                      </Pressable>
                      <Pressable
                        style={[
                          styles.roundAdjustBtn,
                          { backgroundColor: palette.surfaceHigh },
                        ]}
                        onPress={() => setSimHumidity((h) => Math.min(99, h + 5))}
                      >
                        <Feather name="plus" size={16} color={palette.text} />
                      </Pressable>
                    </View>
                  </View>
                </View>
              ) : connectionMode === 'FIREBASE_CLOUD' ? (
                <View style={{ marginTop: 14 }}>
                  <Text style={[styles.fieldHint, { color: palette.textMuted }]}>
                    URL de Firebase Realtime Database
                  </Text>
                  <TextInput
                    style={[
                      styles.m3Input,
                      { backgroundColor: palette.surfaceHigh, color: palette.text },
                      webInputReset,
                    ]}
                    placeholder="https://proyecto-default-rtdb.firebaseio.com"
                    placeholderTextColor={palette.textMuted}
                    autoCapitalize="none"
                    value={dbUrlInput}
                    onChangeText={setDbUrlInput}
                  />
                  {cloudFeedback && (
                    <Text style={[styles.feedbackNote, { color: palette.textSec }]}>
                      {cloudFeedback}
                    </Text>
                  )}
                  <Pressable
                    style={[
                      styles.fullPillBtn,
                      { backgroundColor: palette.pillPrimaryBg, marginTop: 14 },
                    ]}
                    onPress={guardarFirebase}
                  >
                    <Text
                      style={[styles.pillSaveText, { color: palette.pillPrimaryText }]}
                    >
                      Conectar ESP32 por WiFi
                    </Text>
                  </Pressable>
                </View>
              ) : (
                <View style={{ marginTop: 14 }}>
                  <Text style={[styles.fieldHint, { color: palette.textMuted }]}>
                    Conexión directa BLE hacia "TerraAlert-ESP32"
                  </Text>
                  {bleFeedback && (
                    <Text style={[styles.feedbackNote, { color: palette.textSec }]}>
                      {bleFeedback}
                    </Text>
                  )}
                  <Pressable
                    style={[
                      styles.fullPillBtn,
                      {
                        backgroundColor: bleOnline
                          ? palette.heatContainer
                          : palette.pillPrimaryBg,
                        marginTop: 10,
                      },
                    ]}
                    onPress={
                      bleOnline
                        ? () => {
                            desconectarBLE();
                            setBleOnline(false);
                          }
                        : handleConectarBluetooth
                    }
                  >
                    <Text
                      style={[
                        styles.pillSaveText,
                        {
                          color: bleOnline
                            ? palette.heatOnContainer
                            : palette.pillPrimaryText,
                        },
                      ]}
                    >
                      {bleOnline ? 'Desconectar Bluetooth' : 'Emparejar por Bluetooth'}
                    </Text>
                  </Pressable>
                </View>
              )}
            </View>

            <View style={[styles.m3Card, { backgroundColor: palette.surface }]}>
              <View style={styles.accountRow}>
                <View>
                  <Text style={[styles.accountName, { color: palette.text }]}>
                    {session.ownerName}
                  </Text>
                  <Text style={[styles.accountMail, { color: palette.textMuted }]}>
                    {session.email}
                  </Text>
                </View>
                <Pressable
                  style={[styles.signOutPill, { backgroundColor: palette.heatContainer }]}
                  onPress={async () => {
                    await cerrarSesionSegura();
                    setShowSettings(false);
                    setSession(null);
                  }}
                >
                  <Text
                    style={[styles.signOutText, { color: palette.heatOnContainer }]}
                  >
                    Salir
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        </ScrollView>
      </View>
    );
  }

  const alertContainerBg = isCold
    ? palette.coldContainer
    : isCritical
    ? palette.heatContainer
    : palette.warnContainer;

  const alertOnContainer = isCold
    ? palette.coldOnContainer
    : isCritical
    ? palette.heatOnContainer
    : palette.warnOnContainer;

  const alertBtnBg = isCold
    ? palette.cold
    : isCritical
    ? palette.heat
    : palette.warn;

  return (
    <View style={[styles.screen, { backgroundColor: palette.bg }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <ScrollView contentContainerStyle={styles.pageScroll}>
        <View style={styles.column}>

          <View style={styles.homeHeader}>
            <Pressable onPress={() => setShowSettings(true)}>
              <Text style={[styles.roomSubtitle, { color: palette.textMuted }]}>
                {connectionMode === 'BLUETOOTH_BLE'
                  ? bleOnline
                    ? 'Terrario · Bluetooth activo'
                    : 'Terrario · Bluetooth sin enlace'
                  : connectionMode === 'FIREBASE_CLOUD'
                  ? cloudOnline
                    ? 'Terrario · WiFi en línea'
                    : 'Terrario · Esperando WiFi'
                  : 'Terrario · Simulación'}
              </Text>
              <Text style={[styles.homeTitle, { color: palette.text }]}>
                {config.petName}
              </Text>
            </Pressable>

            <View style={styles.headerActions}>
              <Pressable
                style={[styles.iconCircle, { backgroundColor: palette.surface }]}
                onPress={() => setSoundEnabled((s) => !s)}
              >
                <Feather
                  name={soundEnabled ? 'bell' : 'bell-off'}
                  size={18}
                  color={soundEnabled ? palette.text : palette.textMuted}
                />
              </Pressable>

              <Pressable
                style={[styles.iconCircle, { backgroundColor: palette.surface }]}
                onPress={toggleTheme}
              >
                <Feather
                  name={isDark ? 'sun' : 'moon'}
                  size={18}
                  color={palette.textSec}
                />
              </Pressable>

              <Pressable
                style={[styles.iconCircle, { backgroundColor: palette.surface }]}
                onPress={() => setShowSettings(true)}
              >
                <Feather name="sliders" size={18} color={palette.textSec} />
              </Pressable>
            </View>
          </View>

          {activeTelemetry.alertActive && (
            <View style={[styles.alertCard, { backgroundColor: alertContainerBg }]}>
              <Text style={[styles.alertHeading, { color: alertOnContainer }]}>
                {isSensorErr
                  ? 'Error de lectura en sensor DHT22'
                  : isHeat
                  ? `Temperatura alta (${activeTelemetry.temperature.toFixed(1)} °C)`
                  : isCold
                  ? `Temperatura baja (${activeTelemetry.temperature.toFixed(1)} °C)`
                  : `Humedad en ${activeTelemetry.humidity.toFixed(0)}%`}
              </Text>
              <Text style={[styles.alertDesc, { color: alertOnContainer }]}>
                {isSensorErr
                  ? 'Revisa que el pin DATA esté firme en GPIO 4, positivo en 3V3 y negativo en GND.'
                  : isCold
                  ? preset.coldActionAdvice
                  : isHeat
                  ? preset.heatActionAdvice
                  : 'Revisa la ventilación o humedad del hábitat.'}
              </Text>

              {isCritical && (
                <Pressable
                  style={[
                    styles.alertPillBtn,
                    {
                      backgroundColor: config.alertAcknowledged
                        ? palette.surface
                        : alertBtnBg,
                    },
                  ]}
                  onPress={() => syncConfig({ ...config, alertAcknowledged: true })}
                >
                  <Text
                    style={[
                      styles.alertPillBtnText,
                      {
                        color: config.alertAcknowledged
                          ? palette.textSec
                          : palette.isDark
                          ? '#111318'
                          : '#FFFFFF',
                      },
                    ]}
                  >
                    {config.alertAcknowledged
                      ? 'Luz silenciada'
                      : 'Silenciar luz de alarma'}
                  </Text>
                </Pressable>
              )}
            </View>
          )}

          <View style={[styles.thermostatCard, { backgroundColor: palette.surface }]}>
            <CircularGauge
              temperature={activeTelemetry.temperature}
              minTemp={config.minTemp}
              maxTemp={config.maxTemp}
              status={activeTelemetry.status}
              palette={palette}
            />
          </View>

          <View style={styles.tilesGrid}>
            <View style={[styles.tile, { backgroundColor: palette.surface }]}>
              <View style={styles.tileTop}>
                <Text style={[styles.tileLabel, { color: palette.textSec }]}>
                  Humedad
                </Text>
                <Feather
                  name="droplet"
                  size={16}
                  color={humOut ? palette.warn : palette.aqua}
                />
              </View>

              <Text style={[styles.tileValue, { color: palette.text }]}>
                {activeTelemetry.humidity.toFixed(0)}%
              </Text>

              <HumidityMeter
                humidity={activeTelemetry.humidity}
                minHumidity={config.minHumidity}
                maxHumidity={config.maxHumidity}
                palette={palette}
              />

              <Text style={[styles.tileCaption, { color: palette.textMuted }]}>
                Ideal {config.minHumidity}–{config.maxHumidity}%
              </Text>
            </View>

            <View style={[styles.tile, { backgroundColor: palette.surface }]}>
              <View style={styles.tileTop}>
                <Text style={[styles.tileLabel, { color: palette.textSec }]}>
                  Luz en jaula
                </Text>
                <Feather name="sun" size={16} color={palette.textSec} />
              </View>

              <Text style={[styles.tileWord, { color: palette.text }]}>
                {ledWord}
              </Text>

              <LedDiodesWidget
                ledState={activeTelemetry.ledState}
                palette={palette}
              />

              <Text style={[styles.tileCaption, { color: palette.textMuted }]}>
                {config.ledMode === 'AUTO'
                  ? 'Modo auto'
                  : config.ledMode === 'TEST'
                  ? 'Probando'
                  : 'Apagada'}
              </Text>
            </View>
          </View>

          <View style={[styles.m3Card, { backgroundColor: palette.surface }]}>
            <View style={styles.alertsTopRow}>
              <Text style={[styles.cardHeading, { color: palette.text, marginBottom: 0 }]}>
                Últimas alertas
              </Text>
              {alertsLog.length > 0 && (
                <Pressable
                  onPress={async () => {
                    await limpiarDatosHistoricosLocales(cloudSettings);
                    setAlertsLog([]);
                  }}
                >
                  <Text style={[styles.clearLabel, { color: palette.textMuted }]}>
                    Limpiar
                  </Text>
                </Pressable>
              )}
            </View>

            {alertsLog.length === 0 ? (
              <Text style={[styles.emptyMsg, { color: palette.textMuted }]}>
                Todo tranquilo. No hay alertas registradas.
              </Text>
            ) : (
              alertsLog.slice(0, 5).map((a, idx, arr) => {
                const dotColor =
                  a.type === 'LOW_TEMP'
                    ? palette.cold
                    : a.type === 'HIGH_TEMP' || a.type === 'SENSOR_FAIL'
                    ? palette.heat
                    : palette.warn;
                const title =
                  a.type === 'SENSOR_FAIL'
                    ? 'Falla en sensor DHT22'
                    : a.type === 'HIGH_TEMP'
                    ? `Calor alto · ${a.temperature.toFixed(1)} °C`
                    : a.type === 'LOW_TEMP'
                    ? `Temperatura baja · ${a.temperature.toFixed(1)} °C`
                    : `Humedad · ${a.humidity.toFixed(0)}%`;

                return (
                  <View
                    key={a.id}
                    style={[
                      styles.historyItem,
                      {
                        borderBottomColor: palette.divider,
                        borderBottomWidth: idx === arr.length - 1 ? 0 : 1,
                      },
                    ]}
                  >
                    <View style={[styles.historyDot, { backgroundColor: dotColor }]} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.historyTitle, { color: palette.text }]}>
                        {title}
                      </Text>
                      <Text style={[styles.historySub, { color: palette.textMuted }]}>
                        {a.petName}
                      </Text>
                    </View>
                    <Text style={[styles.historyTime, { color: palette.textMuted }]}>
                      {new Date(a.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </Text>
                  </View>
                );
              })
            )}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  pageScroll: {
    flexGrow: 1,
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingTop: Platform.OS === 'ios' ? 56 : Platform.OS === 'android' ? 42 : 26,
    paddingBottom: 36,
  },
  column: {
    width: '100%',
    maxWidth: 440,
  },
  homeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 18,
    paddingHorizontal: 4,
  },
  roomSubtitle: {
    fontFamily: FONTS.medium,
    fontSize: 13,
  },
  homeTitle: {
    fontFamily: FONTS.semibold,
    fontSize: 28,
    letterSpacing: -0.4,
    marginTop: 1,
  },
  headerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  iconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  pillNavBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    height: 42,
    borderRadius: 21,
    gap: 6,
  },
  pillNavText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
  },
  bigTitle: {
    fontFamily: FONTS.semibold,
    fontSize: 30,
    marginBottom: 16,
    paddingHorizontal: 4,
  },
  alertCard: {
    borderRadius: 28,
    padding: 20,
    marginBottom: 14,
  },
  alertHeading: {
    fontFamily: FONTS.semibold,
    fontSize: 17,
  },
  alertDesc: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 5,
    opacity: 0.9,
  },
  alertPillBtn: {
    marginTop: 14,
    borderRadius: 999,
    paddingVertical: 12,
    alignItems: 'center',
  },
  alertPillBtnText: {
    fontFamily: FONTS.semibold,
    fontSize: 14,
  },
  thermostatCard: {
    borderRadius: 32,
    paddingVertical: 18,
    paddingHorizontal: 16,
    marginBottom: 14,
    alignItems: 'center',
  },
  tilesGrid: {
    flexDirection: 'row',
    gap: 14,
    marginBottom: 14,
  },
  tile: {
    flex: 1,
    borderRadius: 28,
    padding: 20,
  },
  tileTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  tileLabel: {
    fontFamily: FONTS.medium,
    fontSize: 14,
  },
  tileValue: {
    fontFamily: FONTS.semibold,
    fontSize: 34,
    marginTop: 10,
    marginBottom: 10,
  },
  tileWord: {
    fontFamily: FONTS.semibold,
    fontSize: 26,
    marginTop: 14,
    marginBottom: 12,
  },
  barTrack: {
    height: 10,
    borderRadius: 999,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 999,
  },
  ledsBar: {
    flexDirection: 'row',
    gap: 6,
    height: 10,
  },
  ledSegment: {
    flex: 1,
    borderRadius: 999,
  },
  tileCaption: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    marginTop: 10,
  },
  m3Card: {
    borderRadius: 28,
    padding: 22,
    marginBottom: 14,
  },
  cardHeading: {
    fontFamily: FONTS.semibold,
    fontSize: 17,
    marginBottom: 14,
  },
  alertsTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  clearLabel: {
    fontFamily: FONTS.medium,
    fontSize: 13,
  },
  emptyMsg: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    paddingVertical: 6,
  },
  historyItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
  },
  historyDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 14,
  },
  historyTitle: {
    fontFamily: FONTS.medium,
    fontSize: 15,
  },
  historySub: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    marginTop: 2,
  },
  historyTime: {
    fontFamily: FONTS.medium,
    fontSize: 13,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  m3Chip: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
  },
  m3ChipText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
  },
  inputsInline: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    marginTop: 16,
  },
  fieldHint: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    marginBottom: 6,
    marginLeft: 4,
  },
  m3Input: {
    fontFamily: FONTS.regular,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  pillSaveBtn: {
    borderRadius: 999,
    paddingHorizontal: 20,
    paddingVertical: 13,
  },
  fullPillBtn: {
    borderRadius: 999,
    paddingVertical: 14,
    alignItems: 'center',
  },
  pillSaveText: {
    fontFamily: FONTS.semibold,
    fontSize: 14,
  },
  feedbackNote: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    marginTop: 10,
  },
  simButtonsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  simPill: {
    flex: 1,
    borderRadius: 999,
    paddingVertical: 11,
    alignItems: 'center',
  },
  simPillText: {
    fontFamily: FONTS.semibold,
    fontSize: 13,
  },
  adjustLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 14,
  },
  adjustLabel: {
    fontFamily: FONTS.regular,
    fontSize: 14,
  },
  adjustPair: {
    flexDirection: 'row',
    gap: 8,
  },
  roundAdjustBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  accountName: {
    fontFamily: FONTS.semibold,
    fontSize: 16,
  },
  accountMail: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    marginTop: 2,
  },
  signOutPill: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
  },
  signOutText: {
    fontFamily: FONTS.semibold,
    fontSize: 13,
  },
});
