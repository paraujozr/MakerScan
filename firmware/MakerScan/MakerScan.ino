// ESP32 DevKit clássico (WROOM-32) + RC522 SPI, alimentação em 3V3.
#include <SPI.h>
#include <MFRC522.h>
#include <esp_system.h>
MFRC522 rfid(21, 22);
uint32_t bootId, seq = 0;
void setup() {
  Serial.begin(115200);
  SPI.begin(18, 19, 23, 21);
  rfid.PCD_Init();
  bootId = esp_random();
}
void loop() {
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) { delay(20); return; }
  Serial.printf("{\"reader\":\"%012llX\",\"event\":\"%012llX-%08lX-%lu\",\"ms\":%lu,\"uid\":\"", ESP.getEfuseMac(), ESP.getEfuseMac(), (unsigned long)bootId, (unsigned long)++seq, millis());
  for (byte i=0; i<rfid.uid.size; i++) Serial.printf("%02X",rfid.uid.uidByte[i]);
  Serial.println("\"}");
  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
}

