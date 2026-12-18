#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <DHT.h>
#include <ArduinoJson.h>

#include "config_hardware.h"
#if __has_include("secrets.h")
  #include "secrets.h"
#else
  #include "secrets.example.h"
#endif

#if ENABLE_BLUETOOTH_BLE
  #include <BLEDevice.h>
  #include <BLEServer.h>
  #include <BLEUtils.h>
  #include <BLE2902.h>
#endif

#if ARDUINOJSON_VERSION_MAJOR >= 7
  #define DECLARE_JSON_DOC(name) JsonDocument name
#else
  #define DECLARE_JSON_DOC(name) StaticJsonDocument<768> name
#endif

DHT dht(DHT_PIN, DHT_TYPE);

String petName = "Iguana verde";
float minTemp = 26.0f;
float maxTemp = 35.0f;
float minHumidity = 60.0f;
float maxHumidity = 80.0f;
String ledMode = "AUTO";
bool alertAcknowledged = false;

float currentTemp = 29.5f;
float currentHum = 65.0f;
bool sensorOk = true;
String status = "NORMAL";
String alertType = "NONE";
String alertMsg = "Habitat en rango seguro";
bool alertActive = false;

bool ledGreen = true, ledBlue = false, ledRed = false, ledBlinking = false;
bool blinkState = false;
uint8_t testStep = 0;
String lastAlertSent = "NONE";
bool pendingResetAck = false;
uint8_t consecutiveSensorErrors = 0;

unsigned long lastSensorMs = 0;
unsigned long lastSyncMs = 0;
unsigned long lastBlinkMs = 0;
unsigned long lastWifiCheckMs = 0;

void leerYEvaluarClima();
void actualizarLEDs();

#if ENABLE_BLUETOOTH_BLE
BLEServer* pBleServer = nullptr;
BLECharacteristic* pTelemetryChar = nullptr;
bool bleClientConnected = false;

class BleServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer* s) override {
    bleClientConnected = true;
    Serial.println("[BLE] Celular conectado por Bluetooth.");
  }
  void onDisconnect(BLEServer* s) override {
    bleClientConnected = false;
    Serial.println("[BLE] Celular desconectado. Reiniciando anuncio BLE...");
    s->startAdvertising();
  }
};

class BleCommandCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* c) override {
    String cmd = String(c->getValue().c_str());
    cmd.trim();
    if (cmd.length() == 0) return;
    Serial.print("[BLE CMD] Recibido: ");
    Serial.println(cmd);

    if (cmd == "LED:AUTO") ledMode = "AUTO";
    else if (cmd == "LED:TEST") ledMode = "TEST";
    else if (cmd == "LED:OFF") ledMode = "OFF";
    else if (cmd == "ACK") { if (alertActive) alertAcknowledged = true; }
    else if (cmd == "PET:IGUANA") {
      petName = "Iguana verde"; minTemp = 26.0f; maxTemp = 35.0f; minHumidity = 60.0f; maxHumidity = 80.0f;
      alertAcknowledged = false;
    } else if (cmd == "PET:HAMSTER") {
      petName = "Hamster"; minTemp = 18.0f; maxTemp = 24.0f; minHumidity = 40.0f; maxHumidity = 60.0f;
      alertAcknowledged = false;
    } else if (cmd == "PET:ERIZO") {
      petName = "Erizo de tierra"; minTemp = 22.0f; maxTemp = 27.0f; minHumidity = 40.0f; maxHumidity = 65.0f;
      alertAcknowledged = false;
    } else if (cmd.startsWith("RANGE:")) {
      int s1 = cmd.indexOf(':', 6);
      if (s1 > 6) {
        int s2 = cmd.indexOf(':', s1 + 1);
        float mn = cmd.substring(6, s1).toFloat();
        float mx = (s2 > s1) ? cmd.substring(s1 + 1, s2).toFloat() : cmd.substring(s1 + 1).toFloat();
        if (mn < mx) { minTemp = mn; maxTemp = mx; alertAcknowledged = false; }
        if (s2 > s1) {
          int s3 = cmd.indexOf(':', s2 + 1);
          if (s3 > s2) {
            float hMin = cmd.substring(s2 + 1, s3).toFloat();
            float hMax = cmd.substring(s3 + 1).toFloat();
            if (hMin < hMax) { minHumidity = hMin; maxHumidity = hMax; }
          }
        }
      }
    }
    leerYEvaluarClima();
    actualizarLEDs();
  }
};

void notificarTelemetriaBLE();

void iniciarBluetoothBLE() {
  BLEDevice::init(BLE_DEVICE_NAME);
  BLEDevice::setMTU(185);
  pBleServer = BLEDevice::createServer();
  pBleServer->setCallbacks(new BleServerCallbacks());

  BLEService* service = pBleServer->createService(BLE_SERVICE_UUID);
  pTelemetryChar = service->createCharacteristic(
    BLE_TELEMETRY_UUID,
    BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY
  );
  pTelemetryChar->addDescriptor(new BLE2902());

  BLECharacteristic* cmdChar = service->createCharacteristic(
    BLE_COMMAND_UUID,
    BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR
  );
  cmdChar->setCallbacks(new BleCommandCallbacks());

  service->start();
  notificarTelemetriaBLE();

  BLEAdvertising* adv = BLEDevice::getAdvertising();
  adv->addServiceUUID(BLE_SERVICE_UUID);
  adv->setScanResponse(true);
  BLEDevice::startAdvertising();
  Serial.println("[BLE] Activo como: " BLE_DEVICE_NAME);
}

void notificarTelemetriaBLE() {
  if (!pTelemetryChar) return;

  char stCode = 'N';
  if (status == "CRITICAL_HEAT") stCode = 'H';
  else if (status == "CRITICAL_COLD") stCode = 'C';
  else if (status == "WARNING_HUMIDITY") stCode = 'W';
  else if (status == "SENSOR_ERROR") stCode = 'E';

  char payload[32];
  snprintf(
    payload,
    sizeof(payload),
    "%.1f,%.0f,%d,%c,%d%d%d%d",
    currentTemp, currentHum, sensorOk ? 1 : 0, stCode,
    ledGreen ? 1 : 0, ledBlue ? 1 : 0, ledRed ? 1 : 0, ledBlinking ? 1 : 0
  );
  pTelemetryChar->setValue((uint8_t*)payload, strlen(payload));
  if (bleClientConnected) {
    pTelemetryChar->notify();
  }
}
#endif

String cleanFirebaseHost() {
  String h = String(FIREBASE_HOST);
  h.trim();
  if (h.startsWith("https://")) h = h.substring(8);
  if (h.startsWith("http://"))  h = h.substring(7);
  while (h.endsWith("/")) h.remove(h.length() - 1);
  return h;
}

bool isFirebaseReady() {
  String h = cleanFirebaseHost();
  return h.length() > 8 && h.indexOf("TU-PROYECTO") == -1;
}

String firebaseUrl(const String& node) {
  String url = "https://" + cleanFirebaseHost() + "/habitats/" + String(HABITAT_ID) + "/" + node + ".json";
  String tok = String(FIREBASE_AUTH_TOKEN);
  tok.trim();
  if (tok.length() > 0) url += "?auth=" + tok;
  return url;
}

bool isWifiConfigured() {
  String ssid = String(WIFI_SSID);
  ssid.trim();
  return ssid.length() > 0;
}

void conectarWiFi() {
  if (!isWifiConfigured()) return;
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
}

void leerYEvaluarClima() {
  float h = dht.readHumidity();
  float t = dht.readTemperature();

  if (isnan(h) || isnan(t) || t < -40.0f || t > 85.0f || h < 0.0f || h > 100.0f) {
    if (consecutiveSensorErrors < 10) consecutiveSensorErrors++;

    if (consecutiveSensorErrors >= 3) {
      sensorOk = false;
      status = "SENSOR_ERROR";
      alertType = "SENSOR_FAIL";
      alertActive = true;
      alertMsg = "Error de lectura en DHT22 (revisar GPIO 4)";
    }
    return;
  }

  consecutiveSensorErrors = 0;
  sensorOk = true;
  currentTemp = t;
  currentHum = h;

  if (t > maxTemp) {
    status = "CRITICAL_HEAT";
    alertType = "HIGH_TEMP";
    alertActive = true;
    alertMsg = "Temperatura alta: " + String(t, 1) + " C";
  } else if (t < minTemp) {
    status = "CRITICAL_COLD";
    alertType = "LOW_TEMP";
    alertActive = true;
    alertMsg = "Temperatura baja: " + String(t, 1) + " C";
  } else if (h < minHumidity || h > maxHumidity) {
    status = "WARNING_HUMIDITY";
    alertType = (h < minHumidity) ? "LOW_HUMIDITY" : "HIGH_HUMIDITY";
    alertActive = true;
    alertMsg = "Humedad fuera de rango: " + String(h, 0) + "%";
  } else {
    status = "NORMAL";
    alertType = "NONE";
    alertActive = false;
    alertMsg = "Habitat en rango seguro";
    if (alertAcknowledged) {
      alertAcknowledged = false;
      pendingResetAck = true;
    }
  }

#if ENABLE_CLIMATE_ACTUATORS
  bool encenderFan = (t > maxTemp);
  digitalWrite(RELAY_FAN_PIN, encenderFan ? RELAY_ACTIVE_STATE : RELAY_INACTIVE_STATE);
#endif

  Serial.printf("[%s] Temp: %.1f C | Hum: %.0f%% | Estado: %s\n",
                petName.c_str(), currentTemp, currentHum, status.c_str());
}

void actualizarLEDs() {
  unsigned long now = millis();
  ledBlinking = false;

  if (ledMode == "OFF" && status != "CRITICAL_HEAT" && status != "CRITICAL_COLD") {
    ledGreen = false; ledBlue = false; ledRed = false;
  } else if (ledMode == "TEST") {
    if (now - lastBlinkMs >= TEST_SEQUENCE_STEP_MS) {
      lastBlinkMs = now;
      testStep = (testStep + 1) % 3;
    }
    ledGreen = (testStep == 0);
    ledBlue  = (testStep == 1);
    ledRed   = (testStep == 2);
  } else {
    if (status == "NORMAL") {
      ledGreen = true; ledBlue = false; ledRed = false;
    } else if (status == "WARNING_HUMIDITY") {
      ledGreen = false; ledBlue = true; ledRed = false;
    } else {
      ledGreen = false;
      ledBlue = (status == "CRITICAL_COLD");
      if (alertAcknowledged) {
        ledRed = true;
      } else {
        ledBlinking = true;
        if (now - lastBlinkMs >= CRITICAL_BLINK_INTERVAL_MS) {
          lastBlinkMs = now;
          blinkState = !blinkState;
        }
        ledRed = blinkState;
      }
    }
  }

  digitalWrite(LED_GREEN_PIN, ledGreen ? HIGH : LOW);
  digitalWrite(LED_BLUE_PIN,  ledBlue  ? HIGH : LOW);
  digitalWrite(LED_RED_PIN,   ledRed   ? HIGH : LOW);
}

void sincronizarFirebase() {
  if (WiFi.status() != WL_CONNECTED || !isFirebaseReady()) return;

  {
    WiFiClientSecure client;
    client.setInsecure();
    HTTPClient http;
    if (http.begin(client, firebaseUrl("config"))) {
      http.setTimeout(2500);
      if (http.GET() == HTTP_CODE_OK) {
        String body = http.getString();
        DECLARE_JSON_DOC(doc);
        if (body != "null" && !deserializeJson(doc, body)) {
          if (!doc["petName"].isNull()) petName = doc["petName"].as<String>();
          if (!doc["minTemp"].isNull() && !doc["maxTemp"].isNull()) {
            float mn = doc["minTemp"].as<float>();
            float mx = doc["maxTemp"].as<float>();
            if (mn < mx) { minTemp = mn; maxTemp = mx; }
          }
          if (!doc["minHumidity"].isNull() && !doc["maxHumidity"].isNull()) {
            minHumidity = doc["minHumidity"].as<float>();
            maxHumidity = doc["maxHumidity"].as<float>();
          }
          if (!doc["ledMode"].isNull()) ledMode = doc["ledMode"].as<String>();

          leerYEvaluarClima();
          if (!doc["alertAcknowledged"].isNull()) {
            bool ack = doc["alertAcknowledged"].as<bool>();
            alertAcknowledged = alertActive ? ack : false;
            if (!alertActive && ack) pendingResetAck = true;
          }
          actualizarLEDs();
        }
      }
      http.end();
    }
  }

  if (pendingResetAck) {
    WiFiClientSecure client;
    client.setInsecure();
    HTTPClient http;
    if (http.begin(client, firebaseUrl("config"))) {
      http.addHeader("Content-Type", "application/json");
      http.PATCH("{\"alertAcknowledged\":false}");
      http.end();
    }
    pendingResetAck = false;
  }

  {
    WiFiClientSecure client;
    client.setInsecure();
    HTTPClient http;
    if (http.begin(client, firebaseUrl("telemetry"))) {
      http.addHeader("Content-Type", "application/json");
      DECLARE_JSON_DOC(doc);
      doc["temperature"] = serialized(String(currentTemp, 1));
      doc["humidity"]    = serialized(String(currentHum, 1));
      doc["sensorValid"] = sensorOk;
      doc["status"]      = status;
      doc["alertActive"] = alertActive;
      doc["alertType"]   = alertType;
      doc["alertMessage"] = alertMsg;
      doc["ledState"]["green"]    = ledGreen;
      doc["ledState"]["blue"]     = ledBlue;
      doc["ledState"]["red"]      = ledRed;
      doc["ledState"]["blinking"] = ledBlinking;
      doc["rssi"]      = WiFi.RSSI();
      doc["uptimeSec"] = millis() / 1000UL;
      doc["source"]    = "ESP32";
      doc["updatedAt"][".sv"] = "timestamp";

      String out;
      serializeJson(doc, out);
      http.PUT(out);
      http.end();
    }
  }

  if (alertActive && alertType != lastAlertSent) {
    WiFiClientSecure client;
    client.setInsecure();
    HTTPClient http;
    if (http.begin(client, firebaseUrl("alerts"))) {
      http.addHeader("Content-Type", "application/json");
      DECLARE_JSON_DOC(doc);
      doc["type"]        = alertType;
      doc["severity"]    = status.startsWith("CRITICAL") ? "CRITICAL" : "WARNING";
      doc["petName"]     = petName;
      doc["message"]     = alertMsg;
      doc["temperature"] = serialized(String(currentTemp, 1));
      doc["humidity"]    = serialized(String(currentHum, 1));
      doc["source"]      = "ESP32";
      doc["timestamp"][".sv"] = "timestamp";

      String out;
      serializeJson(doc, out);
      http.POST(out);
      http.end();
    }
    lastAlertSent = alertType;
  } else if (!alertActive) {
    lastAlertSent = "NONE";
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(LED_GREEN_PIN, OUTPUT);
  pinMode(LED_BLUE_PIN, OUTPUT);
  pinMode(LED_RED_PIN, OUTPUT);

#if ENABLE_CLIMATE_ACTUATORS
  pinMode(RELAY_FAN_PIN, OUTPUT);
  digitalWrite(RELAY_FAN_PIN, RELAY_INACTIVE_STATE);
#endif

  dht.begin();
  delay(1200);
  leerYEvaluarClima();
  actualizarLEDs();

#if ENABLE_BLUETOOTH_BLE
  iniciarBluetoothBLE();
#endif

  conectarWiFi();
  Serial.println("TerraAlert ESP32 iniciado.");
}

void loop() {
  unsigned long now = millis();

  if (now - lastWifiCheckMs >= WIFI_RETRY_INTERVAL_MS) {
    lastWifiCheckMs = now;
    if (isWifiConfigured() && WiFi.status() != WL_CONNECTED) {
      WiFi.reconnect();
    }
  }

  if (now - lastSensorMs >= SENSOR_READ_INTERVAL_MS) {
    lastSensorMs = now;
    leerYEvaluarClima();
#if ENABLE_BLUETOOTH_BLE
    notificarTelemetriaBLE();
#endif
  }

  actualizarLEDs();

  if (now - lastSyncMs >= CLOUD_SYNC_INTERVAL_MS) {
    lastSyncMs = now;
    sincronizarFirebase();
  }
}
