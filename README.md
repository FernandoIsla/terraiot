# TerraAlert IoT

Sistema de monitoreo y alerta climática para hábitats de mascotas basado en ESP32, sensor DHT22, indicadores LED y aplicación móvil en React Native (Expo) sincronizada con Firebase Realtime Database.

## Componentes del Proyecto

- `firmware-esp32/`: Código del microcontrolador ESP32 (`firmware-esp32.ino`, `config_hardware.h`, `secrets.example.h`).
- `mobile-app/`: Aplicación móvil y web desarrollada en React Native, Expo y TypeScript.

### Hardware
- Microcontrolador ESP32 DevKit V1 (30 pines).
- Sensor digital de temperatura y humedad DHT22 (`GPIO 4`).
- 3 LEDs indicadores/actuadores con resistencias de 220–330 Ω (`GPIO 18` verde, `GPIO 19` azul, `GPIO 21` rojo).

## Dependencias

### Firmware (Arduino IDE)
- Soporte de placa `esp32` (Espressif Systems).
- `DHT sensor library` (Adafruit).
- `Adafruit Unified Sensor`.
- `ArduinoJson`.

### Aplicación Móvil
- Node.js (LTS o superior) y npm.
- Expo / React Native (gestionado vía `package.json`).

## Instalación y Ejecución

### 1. Firmware ESP32
1. Copia `firmware-esp32/secrets.example.h` como `firmware-esp32/secrets.h` y completa tus credenciales WiFi (2.4 GHz) y la URL de Firebase Realtime Database.
2. Abre `firmware-esp32/firmware-esp32.ino` en Arduino IDE.
3. Selecciona la placa **ESP32 Dev Module**, el puerto serie correspondiente y sube el programa.
4. Verifica las lecturas en el Monitor Serie a `115200` baud.

### 2. Aplicación Móvil
```bash
cd mobile-app
npm install
npx expo start
```
Para abrir la versión web en el navegador:
```bash
npm run web
```
- **Credenciales de acceso inicial:** `dueno@terraalert.cl` / `Mascota2026!`
