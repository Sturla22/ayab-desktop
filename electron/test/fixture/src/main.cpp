// Companion Uno only. No shield or machine. See test/fixture/README.md.
#include <Arduino.h>
#include <Wire.h>

constexpr byte A_PHASE = 2, B_PHASE = 3, BELT = 4, HALL = 5;
volatile byte gpio[2], bank;
volatile uint16_t pairs;

// The R3 firmware always writes register 9 in low/high pairs, in that order.
// Wire does not expose which of the two masked addresses received the byte.
void capture(int length) {
  const int reg = Wire.read();
  if (length == 2 && reg == 9) {
    gpio[bank] = Wire.read();
    bank ^= 1;
    if (!bank) ++pairs;
  }
  while (Wire.available()) Wire.read();
}
void respond() { Wire.write(byte(0)); }

void setup() {
  Serial.begin(115200);
  for (byte pin = A_PHASE; pin <= BELT; ++pin) pinMode(pin, OUTPUT);
  Wire.begin(0x20);
  TWAMR = 1 << 1; // respond to 0x20 and 0x21
  Wire.onReceive(capture);
  Wire.onRequest(respond);
}

void loop() {
  // Command, unsigned step count, half-period in milliseconds.
  if (Serial.available() < 3) return;
  const char op = Serial.read();
  const byte count = Serial.read(), ms = Serial.read();
  if (op == '?') {
    Serial.println(F("AYAB fixture 1"));
    return;
  }
  if (op != 'H' && op != 'R' && op != 'L') return;
  const bool right = op != 'L';
  for (byte i = 0; i < count; ++i) {
    if (op == 'H' && i == 0) {
      digitalWrite(HALL, HIGH);
      pinMode(HALL, OUTPUT);
      delay(1);
    }
    digitalWrite(B_PHASE, right);
    digitalWrite(A_PHASE, HIGH);
    delay(ms);
    digitalWrite(B_PHASE, !right);
    digitalWrite(A_PHASE, LOW);
    delay(ms);
    pinMode(HALL, INPUT);
    digitalWrite(HALL, LOW);
  }
  delay(3);
  noInterrupts();
  const byte lo = gpio[0], hi = gpio[1], pending = bank;
  const uint16_t writes = pairs;
  interrupts();
  Serial.print(writes);
  Serial.print(' ');
  Serial.print(pending);
  Serial.print(' ');
  Serial.print(lo);
  Serial.print(' ');
  Serial.println(hi);
}
