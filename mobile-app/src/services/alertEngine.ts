import { Platform, Vibration } from 'react-native';
import {
  AlertType,
  HabitatConfig,
  HabitatStatus,
  HabitatTelemetry,
  LedState,
} from '../types/habitat';

export function construirTelemetriaEvaluada(
  temperature: number,
  humidity: number,
  config: HabitatConfig,
  blinkTick: boolean,
  testStep: number,
  uptimeSec: number
): HabitatTelemetry {
  let status: HabitatStatus = 'NORMAL';
  let alertType: AlertType = 'NONE';
  let alertActive = false;
  let alertMessage = `Hábitat seguro y estable para ${config.petName}`;

  if (temperature > config.maxTemp) {
    status = 'CRITICAL_HEAT';
    alertType = 'HIGH_TEMP';
    alertActive = true;
    alertMessage = `¡PELIGRO CALOR! ${temperature.toFixed(1)} °C supera el máximo seguro (${config.maxTemp.toFixed(1)} °C) para ${config.petName}.`;
  } else if (temperature < config.minTemp) {
    status = 'CRITICAL_COLD';
    alertType = 'LOW_TEMP';
    alertActive = true;
    alertMessage = `¡PELIGRO FRÍO! ${temperature.toFixed(1)} °C está bajo el mínimo seguro (${config.minTemp.toFixed(1)} °C) para ${config.petName}.`;
  } else if (humidity < config.minHumidity) {
    status = 'WARNING_HUMIDITY';
    alertType = 'LOW_HUMIDITY';
    alertActive = true;
    alertMessage = `Humedad baja (${humidity.toFixed(0)}%). Mínimo recomendado para ${config.petName}: ${config.minHumidity.toFixed(0)}%.`;
  } else if (humidity > config.maxHumidity) {
    status = 'WARNING_HUMIDITY';
    alertType = 'HIGH_HUMIDITY';
    alertActive = true;
    alertMessage = `Humedad excesiva (${humidity.toFixed(0)}%). Máximo recomendado para ${config.petName}: ${config.maxHumidity.toFixed(0)}%.`;
  }

  const ledState: LedState = {
    green: false,
    blue: false,
    red: false,
    blinking: false,
  };

  if (config.ledMode === 'OFF' && status !== 'CRITICAL_HEAT' && status !== 'CRITICAL_COLD') {
    ledState.green = false;
    ledState.blue = false;
    ledState.red = false;
  } else if (config.ledMode === 'TEST') {
    ledState.green = testStep % 3 === 0;
    ledState.blue = testStep % 3 === 1;
    ledState.red = testStep % 3 === 2;
  } else if (config.ledMode === 'MANUAL') {
    ledState.green = config.manualLeds.green;
    ledState.blue = config.manualLeds.blue;
    ledState.red = config.manualLeds.red;
  } else {
    if (status === 'NORMAL') {
      ledState.green = true;
    } else if (status === 'WARNING_HUMIDITY') {
      ledState.blue = true;
    } else if (status === 'CRITICAL_COLD') {
      ledState.blue = true;
      if (config.alertAcknowledged) {
        ledState.red = true;
      } else {
        ledState.blinking = true;
        ledState.red = blinkTick;
      }
    } else {
      if (config.alertAcknowledged) {
        ledState.red = true;
      } else {
        ledState.blinking = true;
        ledState.red = blinkTick;
      }
    }
  }

  const fanRecommended =
    config.futureClimate.mode === 'MANUAL'
      ? config.futureClimate.manualFan
      : temperature > config.maxTemp;

  const heaterRecommended =
    config.futureClimate.mode === 'MANUAL'
      ? config.futureClimate.manualHeater
      : temperature < config.minTemp;

  return {
    temperature,
    humidity,
    sensorValid: true,
    status,
    alertActive,
    alertType,
    alertMessage,
    ledState,
    futureActuators: {
      enabledInFirmware: config.futureClimate.hardwareInstalled,
      fanRecommended,
      heaterRecommended,
      fanActive: config.futureClimate.hardwareInstalled && fanRecommended,
      heaterActive: config.futureClimate.hardwareInstalled && heaterRecommended,
    },
    rssi: -52,
    uptimeSec,
    source: 'SIMULATOR',
    updatedAt: Date.now(),
  };
}

export function dispararAvisoUrgenteDueno(
  titulo: string,
  mensaje: string,
  severidad: 'CRITICAL' | 'WARNING',
  sonidoHabilitado: boolean
): void {
  if (Platform.OS !== 'web') {
    try {
      if (severidad === 'CRITICAL') {
        Vibration.vibrate([0, 400, 200, 400]);
      } else {
        Vibration.vibrate(250);
      }
    } catch {

    }
  }

  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    if (sonidoHabilitado) {
      reproducirTonoAlertaWeb(severidad);
    }
    try {
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(titulo, { body: mensaje });
      }
    } catch {

    }
  }
}

let sharedAudioCtx: AudioContext | null = null;

function reproducirTonoAlertaWeb(severidad: 'CRITICAL' | 'WARNING'): void {
  try {
    const win = window as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    const AudioCtx = win.AudioContext || win.webkitAudioContext;
    if (!AudioCtx) return;

    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }

    const ctx = sharedAudioCtx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = severidad === 'CRITICAL' ? 'sawtooth' : 'sine';
    const frecBase = severidad === 'CRITICAL' ? 880 : 587;
    osc.frequency.setValueAtTime(frecBase, ctx.currentTime);
    if (severidad === 'CRITICAL') {
      osc.frequency.setValueAtTime(660, ctx.currentTime + 0.16);
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.32);
    }

    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.48);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.5);
  } catch {

  }
}
