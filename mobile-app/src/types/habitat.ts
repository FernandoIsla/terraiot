export type PetProfileId = 'iguana' | 'hamster' | 'erizo' | 'gecko' | 'custom';

export type LedMode = 'AUTO' | 'TEST' | 'MANUAL' | 'OFF';

export type ClimateMode = 'AUTO' | 'MANUAL';

export type HabitatStatus =
  | 'NORMAL'
  | 'WARNING_HUMIDITY'
  | 'CRITICAL_COLD'
  | 'CRITICAL_HEAT'
  | 'SENSOR_ERROR';

export type AlertType =
  | 'NONE'
  | 'LOW_TEMP'
  | 'HIGH_TEMP'
  | 'LOW_HUMIDITY'
  | 'HIGH_HUMIDITY'
  | 'SENSOR_FAIL';

export type ConnectionMode = 'SIMULATOR' | 'FIREBASE_CLOUD' | 'BLUETOOTH_BLE';

export interface PetPreset {
  id: PetProfileId;
  name: string;
  shortName: string;
  iconName: string;
  emoji: string;
  speciesNote: string;
  minTemp: number;
  maxTemp: number;
  minHumidity: number;
  maxHumidity: number;
  coldActionAdvice: string;
  heatActionAdvice: string;
}

export interface LedState {
  green: boolean;
  blue: boolean;
  red: boolean;
  blinking: boolean;
}

export interface FutureActuatorsState {
  enabledInFirmware: boolean;
  fanRecommended: boolean;
  heaterRecommended: boolean;
  fanActive: boolean;
  heaterActive: boolean;
}

export interface HabitatTelemetry {
  temperature: number;
  humidity: number;
  sensorValid: boolean;
  status: HabitatStatus;
  alertActive: boolean;
  alertType: AlertType;
  alertMessage: string;
  ledState: LedState;
  futureActuators: FutureActuatorsState;
  rssi: number;
  uptimeSec: number;
  source: 'SIMULATOR' | 'ESP32';
  updatedAt: number;
}

export interface HabitatConfig {
  petProfile: PetProfileId;
  petName: string;
  minTemp: number;
  maxTemp: number;
  minHumidity: number;
  maxHumidity: number;
  ledMode: LedMode;
  manualLeds: {
    green: boolean;
    blue: boolean;
    red: boolean;
  };
  alertAcknowledged: boolean;
  futureClimate: {
    hardwareInstalled: boolean;
    mode: ClimateMode;
    manualFan: boolean;
    manualHeater: boolean;
  };
}

export interface AlertRecord {
  id: string;
  type: AlertType;
  severity: 'CRITICAL' | 'WARNING';
  petName: string;
  message: string;
  temperature: number;
  humidity: number;
  source: 'SIMULATOR' | 'ESP32';
  timestamp: number;
}

export interface HistoryPoint {
  id: string;
  temperature: number;
  humidity: number;
  status: HabitatStatus;
  petName: string;
  timestamp: number;
}

export interface CloudSettings {
  databaseUrl: string;
  authToken: string;
  habitatId: string;
}

export interface AuthSession {
  email: string;
  ownerName: string;
  loginAt: number;
}
