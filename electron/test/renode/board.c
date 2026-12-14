// Test wiring only. The ELF owns the protocol, state machine and needle selection.
// Two PL011s connect the Arduino UART and the test carriage to host sockets.
#include <stdint.h>
#define LINK ((volatile uint32_t *)0x50000000)
#define CARRIAGE ((volatile uint32_t *)0x50001000)
static volatile int edge, reverse, hall, ticks;

int ignore(void) { return 0; }
int ack(void) { return 1; }
int digital(void *self, int pin) { return pin == 2 ? edge : pin == 3 ? edge ^ reverse : pin == 7 || pin == 14; }
int analog(void *self, int pin) { return pin == 15 ? hall : 512; }
int clock_ms(void) { return ticks; }
int available(void) { return !(LINK[6] & 16); }
int receive_byte(void) { return available() ? LINK[0] & 255 : -1; }
int transmit_byte(void *self, unsigned char byte) { LINK[0] = byte; return 1; }
int expander(void *self, int address, int reg, int value) {
    if ((address == 32 || address == 33) && reg == 10) {
        CARRIAGE[0] = address;
        CARRIAGE[0] = value;
    }
    return 1;
}

static void poll(void) {
    ticks++;
    LOOP();
}

void boot(void) {
    LINK[11] = CARRIAGE[11] = 0x70;
    LINK[12] = CARRIAGE[12] = 0x301;
    hall = 512;
    UART_INIT();
    SETUP();
    poll();
    poll();

    for (;;) {
        if (available()) {
            for (int i = 0; i < 4; i++) poll();
        }
        if (!(CARRIAGE[6] & 16)) {
            int count = CARRIAGE[0] & 255;
            reverse = count >> 7;
            count &= 127;
            if (count == 0) ticks += 600; // Simulate a lost line response.
            for (int i = 0; i < count; i++) {
                hall = (count == 4 && i == 0) ? 900 : 512;
                edge = 1;
                IRQ();
                edge = 0;
                IRQ();
                poll();
            }
            poll();
        }
        for (volatile int i = 0; i < 1000; ++i) {}
    }
}
