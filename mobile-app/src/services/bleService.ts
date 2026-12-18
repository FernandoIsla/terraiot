import { Platform } from 'react-native';
import { HabitatStatus, HabitatTelemetry } from '../types/habitat';

export const BLE_SERVICE_UUID = '4fafc201-1fb5-459e-8fcc-c5c9c331914b';
export const BLE_TELEMETRY_UUID = 'beb5483e-36e1-4688-b7f5-ea07361b26a8';
export const BLE_COMMAND_UUID = 'beb5483e-36e1-4688-b7f5-ea07361b26a9';

interface WebBleChar {
  startNotifications: () => Promise<void>;
  readValue: () => Promise<DataView>;
  writeValue: (data: BufferSource) => Promise<void>;
  addEventListener: (event: string, cb: (ev: { target: { value: DataView } }) => void) => void;
}

let activeCommandChar: WebBleChar | null = null;
let activeDevice: { gatt?: { connected: boolean; disconnect: () => void } } | null = null;

export function soportaWebBluetooth(): boolean {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') return false;
  return 'bluetooth' in navigator;
}

function mapearCodigoEstado(code: string): HabitatStatus {
  switch (code) {
    case 'H':
      return 'CRITICAL_HEAT';
    case 'C':
      return 'CRITICAL_COLD';
    case 'W':
      return 'WARNING_HUMIDITY';
    case 'E':
      return 'SENSOR_ERROR';
    default:
      return 'NORMAL';
  }
}

export async function conectarDispositivoBLE(
  onTelemetry: (tel: HabitatTelemetry) => void,
  onDisconnect: () => void
): Promise<{ ok: boolean; mensaje: string }> {
  if (!soportaWebBluetooth()) {
    return {
      ok: false,
      mensaje:
        'Web Bluetooth requiere Chrome/Edge en PC (localhost) o Chrome Android con HTTPS (npx expo start --tunnel). También puedes usar nRF Connect hacia "TerraAlert-ESP32".',
    };
  }

  try {
    const navBle = (navigator as unknown as {
      bluetooth: {
        requestDevice: (opts: unknown) => Promise<{
          name?: string;
          addEventListener: (ev: string, cb: () => void) => void;
          gatt?: {
            connected: boolean;
            disconnect: () => void;
            connect: () => Promise<{
              getPrimaryService: (uuid: string) => Promise<{
                getCharacteristic: (uuid: string) => Promise<WebBleChar>;
              }>;
            }>;
          };
        }>;
      };
    }).bluetooth;

    const device = await navBle.requestDevice({
      filters: [{ services: [BLE_SERVICE_UUID] }, { namePrefix: 'TerraAlert' }],
      optionalServices: [BLE_SERVICE_UUID],
    });

    activeDevice = device;
    device.addEventListener('gattserverdisconnected', () => {
      activeCommandChar = null;
      onDisconnect();
    });

    const server = await device.gatt!.connect();
    const service = await server.getPrimaryService(BLE_SERVICE_UUID);
    const telChar = await service.getCharacteristic(BLE_TELEMETRY_UUID);
    const cmdChar = await service.getCharacteristic(BLE_COMMAND_UUID);
    activeCommandChar = cmdChar;

    const parseDataView = (dv: DataView) => {
      try {
        const bytes = new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
        const rawText = new TextDecoder('utf-8').decode(bytes).trim();
        if (!rawText) return;

        let temperature = 0;
        let humidity = 0;
        let sensorValid = true;
        let status: HabitatStatus = 'NORMAL';
        let green = false;
        let blue = false;
        let red = false;
        let blinking = false;

        if (rawText.startsWith('{')) {
          const parsed = JSON.parse(rawText) as {
            t: number;
            h: number;
            ok: number;
            st: HabitatStatus;
            g: number;
            b: number;
            r: number;
            bl: number;
          };
          temperature = Number(parsed.t ?? 0);
          humidity = Number(parsed.h ?? 0);
          sensorValid = parsed.ok === 1;
          status = parsed.st || 'NORMAL';
          green = parsed.g === 1;
          blue = parsed.b === 1;
          red = parsed.r === 1;
          blinking = parsed.bl === 1;
        } else {

          const parts = rawText.split(',');
          if (parts.length < 5) return;
          temperature = Number(parts[0]);
          humidity = Number(parts[1]);
          sensorValid = parts[2] === '1';
          status = mapearCodigoEstado(parts[3]);
          const ledsBits = parts[4];
          green = ledsBits[0] === '1';
          blue = ledsBits[1] === '1';
          red = ledsBits[2] === '1';
          blinking = ledsBits[3] === '1';
        }

        const alertActive = status !== 'NORMAL';
        const alertType =
          status === 'CRITICAL_HEAT'
            ? 'HIGH_TEMP'
            : status === 'CRITICAL_COLD'
            ? 'LOW_TEMP'
            : status === 'WARNING_HUMIDITY'
            ? 'LOW_HUMIDITY'
            : status === 'SENSOR_ERROR'
            ? 'SENSOR_FAIL'
            : 'NONE';

        onTelemetry({
          temperature,
          humidity,
          sensorValid,
          status,
          alertActive,
          alertType,
          alertMessage: alertActive
            ? `Alerta Bluetooth (${temperature.toFixed(1)} °C)`
            : 'En rango por Bluetooth',
          ledState: { green, blue, red, blinking },
          futureActuators: {
            enabledInFirmware: false,
            fanRecommended: status === 'CRITICAL_HEAT',
            heaterRecommended: status === 'CRITICAL_COLD',
            fanActive: false,
            heaterActive: false,
          },
          rssi: -50,
          uptimeSec: 0,
          source: 'ESP32',
          updatedAt: Date.now(),
        });
      } catch {

      }
    };

    await telChar.startNotifications();
    telChar.addEventListener('characteristicvaluechanged', (ev) => {
      parseDataView(ev.target.value);
    });

    const initialVal = await telChar.readValue();
    parseDataView(initialVal);

    return {
      ok: true,
      mensaje: `Conectado por Bluetooth a ${device.name || 'TerraAlert-ESP32'}.`,
    };
  } catch (err) {
    return {
      ok: false,
      mensaje: `No se emparejó por Bluetooth: ${err instanceof Error ? err.message : 'Cancelado'}.`,
    };
  }
}

export async function enviarComandoBLE(comando: string): Promise<boolean> {
  if (!activeCommandChar) return false;
  try {
    const encoder = new TextEncoder();
    await activeCommandChar.writeValue(encoder.encode(comando));
    return true;
  } catch {
    return false;
  }
}

export function desconectarBLE(): void {
  if (activeDevice?.gatt?.connected) {
    activeDevice.gatt.disconnect();
  }
  activeCommandChar = null;
}
