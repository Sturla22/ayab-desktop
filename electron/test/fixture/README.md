# AYAB Uno bench tests

These tests use the production Electron controller and a KH930 job. The normal npm tests and Renode runners never open a USB port. The physical runner selects only an exact Uno R3 USB serial number with VID 2341 or 2a03 and PID 0043. Run from the Electron directory with dependencies installed. List identifiers using `node -e "require('serialport').SerialPort.list().then(console.table)"`.

## One bare Uno R3

Disconnect the shield and the knitting machine. Opening a port resets the Uno. Close other serial applications. Substitute your USB serial for TARGET.

```sh
npm run test:physical -- TARGET probe
npm run test:physical -- TARGET test
```

Probe requests the installed API and firmware version. Test runs three serial sessions, including startup, invalid CRC, short and unknown packets, unexpected state transitions, a deliberate timeout and successful recovery, diagnostic entry, Hall and encoder replies, quit, reinitialization, and 1,020 version round trips. Unconnected input **values** are meaningless. Only response structure is checked. Official 1.0.1 left the last padding byte of the version response unspecified. The runner compares the first 21 bytes on that release and the entire 22-byte packet on the patched build.

Only the following `flash` commands replace the target sketch. Back up any work you need first. Build the desktop flash helper with `python build-tools.py` and install avrdude on Linux. The first command checks the fork's latest release and verifies the download with the same code used by the app. The second uses a local build. Both run the USB suite afterward.

```sh
npm run test:physical -- TARGET flash release
npm run test:physical -- TARGET flash ../../ayab-main/.pio/build/uno/firmware.hex
```

To exercise the desktop hardware test window, set `AYAB_USB_SERIAL` to TARGET and run `npm run smoke` after building. Set `CHECK_RELEASES=1` to include GitHub. The smoke test opens the port, runs read commands and closes the port. It never flashes or submits feedback.

## Second Uno as the carriage and expanders

**Experimental.** The fixture sketch has been compiled. Physical wiring has not been validated. Use two 5 V Uno R3 boards without shields, machine or solenoids. Power off to wire. Use separate USB connections to the same host with common ground. Leave their 5 V rails separate.

| Fixture Uno | AYAB target Uno |
| --- | --- |
| GND | GND |
| D2, D3, D4 | D2, D3, D4 respectively, with 1 kΩ series resistors |
| D5 through 1 kΩ | A1 left Hall input |
| A4, A5 | A4 SDA, A5 SCL respectively |

Give **each** target input A0 and A1 its own voltage divider with 10 kΩ to target 5 V and 10 kΩ to ground. Both should idle near midscale. Fixture D5 goes high for left alignment and then becomes high impedance. Add 4.7 kΩ pull-ups to target 5 V for SDA and SCL. The fixture holds D4 low for regular belt shift.

Build with `pio run -d test/fixture`. Install **only on the spare board** with `pio run -d test/fixture -t upload --upload-port PORT_OF_SPARE`. Use distinct USB serial numbers in the following commands. The runner verifies the fixture greeting before opening the target. Use firmware with the reversal fix on TARGET.

```sh
npm run test:physical -- TARGET fixture SPARE
npm run test:physical -- TARGET fixture SPARE --soak
```

The test drops one line response, checks retry, reverses one step at the vulnerable edge, and expects active-low 0xAA and 0xFA across the two banks. It then checks all 68 passes of the 391 slip fixture and six Classic ribber passes at two speeds. The optional soak adds 2,000 alternating passes, including repeated 8-bit counter rollover. Each job opens a fresh target session. Firmware requests are checked after needle selection. This rig does not knit fabric.

The spare uses the ATmega328P address mask to acknowledge 0x20 and 0x21. Arduino Wire hides the address on receipt, so it relies on the R3 driver always writing low then high register 9 in pairs. Renode independently observes each address. This is a write monitor, not a complete MCP23008 emulator.

## Checks requiring a shield and knitting machine

Record machine model, board revision, firmware, carriage, direction and working width. Confirm the pinout against the matching board drawings. Remove the test fixture before attaching real hardware.

1. **Calibration and signals.** Use Tools → Test AYAB device. Compare Hall readings at rest and at each turn mark. Confirm A and B change as the carriage moves and C follows belt shift. On a KH910 compare right lace detection with the D7/D8 connection on that board revision.
2. **Selection and speed.** Follow the machine's setup procedure. Compare the first swatch chart with selected needles in both directions at slow and normal speeds. Check both banks when many needles change together. Verify one row advance per completed traverse. Avoid deliberately reversing a loaded carriage.
3. **Color and recovery.** Swatch an original three-color slip image. Check paired passes and changes against the left margin. Stop at a known pass, clear the work as appropriate for the machine, confirm the last completed pass and selection side in Recover, and compare the resumed row with the chart.
4. **Ribber edges.** With the three-color mushroom sample at L18–R18 and working needles L21–R21, compare Classic, Heart of Pluto and Middle Colors Twice. Check for even edge height and unselected blank returns. Separately check any needles outside the configured range.
5. **Completion.** Confirm the final knitting pass, then check that ending or cancelling leaves no unintended selection before starting the next job.
