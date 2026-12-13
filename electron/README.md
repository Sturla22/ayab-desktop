# AYAB Electron

The fork publishes a Windows x64 portable executable and a Linux x86-64 AppImage. Both run alongside Qt Desktop.

An alternative desktop app for single-bed and ribber work on Brother machines using AYAB API 6. This is a preview. Start in **Simulation**. The controller has been exercised with virtual ports, compiled firmware in Renode and a physical bare Uno R3 running API 6. The Linux Uno installer and diagnostic commands were tested over USB. Physical knitting still needs testing.

![AYAB Electron showing the Nordic bloom sample](preview.png)

## Try a pattern

1. Open or drop a PNG, JPEG, WebP, GIF, BMP, TIFF, PAT, STP or CUT. Keep the matching PAL file beside a CUT file. **Library** includes bundled patterns and the five most recent files. **Edit** offers rotation, reflection, stretching, repeat, inversion, flips and undo/redo. Each pixel represents one stitch. Use flat colors and two to six yarns for predictable results. The finished pattern must be 2–200 stitches wide (112 on a KH-270) and at most 2,000 rows tall. JPEGs and larger pictures open the tracing window.
2. Select your Brother model, knitting mode, horizontal repeats, start row and needle offset. Check the range on the needle bed. Row 1 is the bottom of your artwork. In slip mode, yarn numbers follow first appearance from the bottom left. Mirroring preserves the numbers.
3. Choose a yarn swatch to change its color. **Fabric** approximates a knitted surface. **Chart** shows the exact grid. **Export PNG** saves that grid, including repeats and mirroring. It does not save machine settings or the pass sequence.
4. Play the simulation, use the left and right arrow keys, or click a pass. In **Multicolor slip**, use one yarn at a time and slip in both directions. Knit each yarn out and back on the same needles. Three colors in one design row give six passes. Each stitch is worked twice, so swatch to check height and floats. **Two-color Fair Isle** uses both yarns in one pass per row. Yarn 1 marks the selected needles.

5. For double-bed work, select **Classic**, **Middle-Colors-Twice**, **Heart of Pluto** or **Circular**. The chart marks empty returns and the working range. Use the sliders beside **Needle bed** to align, crop or include background needles and enable continuous repeats. Start row applies to the first repeat only. Hover over a chart stitch for its needle number.

Image reduction can give different palette choices from Qt, especially on photographs and anti-aliased edges. Check the pass chart before knitting. Preferences include chart aspect ratio, minimum stitch width, sound, hardware reporting and language. Existing translations come from Qt. New and untranslated text appears in English.

## Trace a photo or printed chart

Click **Trace** to use any supported image. **Open image**, drop and paste also start tracing for JPEGs and oversized images. Stitch-sized PNGs still open directly. Processing runs locally. Large photos are sampled at up to 3,072 pixels on the longest side.

1. Drag a rectangle around one motif or repeat. Move the four handles to the outer corners and use **Zoom to crop** for finer adjustments. Leave out captions and row numbers.
2. Pick a source type.
   - **Printed blocks** samples the center of each stitch. Try **Find grid** after cropping a regular chart. Check that the lines follow the block edges. For faint grids, curved pages or charts over 256 rows, enter the counts yourself.
   - **Chart symbols** reads blanks, dots, crosses and filled squares on light paper. With four yarns, select each symbol and change its color with the square color picker to match the printed key. With two yarns, all marks become one color.
   - **Artwork or fabric** averages each stitch area. Choose the stitch width first, then adjust the rows for your gauge. Photos of finished knitting approximate the visible motif and can miss stitches at folds or seams.
3. For two yarns, adjust **Ink threshold** to control which cells turn black. For colored art and blocks, three to six yarns use local color clustering. Check the preview before knitting.
4. Select a yarn and paint corrections directly onto the preview. **Undo** reverses a brush stroke. Finish crop and sampling changes before painting because they regenerate the preview.
5. Select **Use pattern**, then **Export PNG**. Each stitch becomes one pixel. Tracing clears mirroring and switches two-color-only modes to multicolor slip when the result needs more yarns. Cancel leaves the current design unchanged.

## Before knitting

- Paste a bitmap, open a file or choose **Library → Try a first swatch**. **Plan yarns** shows yarn order, passes, changes and color reduction. Name yarns and optionally assign feeder labels. Spoken prompts use an installed local English voice with a tone fallback. Quiet mode mutes both. Row notes start with a design row number and a space, one note per line.
- Single-bed float warnings mark gaps of six or more stitches between two uses of a yarn. The red chart bars exclude edge carries. Estimate one full chart from a swatch measured in stitches and **design rows** per 10 cm. The size estimate includes working ribber flanks.
- Use **Needle bed → Stop after design row** for shaping. Finish the section, adjust the working needles, set the next start row and reconnect. API 6 uses a fixed range per connection. Continuous repeat disables the stopping row.
- **Go to pass** selects an absolute pass in the current job. After a disconnect, **Recover** shows the interrupted knitting pass and following selection separately. Confirm what was actually knitted. Reselect the next pass from the indicated side. The wire counter restarts at zero while the yarn, mask and repeat rotation continue from the chosen pass. A wrong-side calibration stops before requesting knitting.
- Recovery and notes are in memory for the loaded job. Changing the pattern or placement resets recovery. Image edits clear row notes and yarn assignments. Exported PNGs contain the chart only.
- The feedback window previews optional machine details. They are unchecked by default. The app does not attach artwork or the port address.

## Using a controller

Close other apps using the serial port. Select the Simulation menu and choose a USB port, search for a Wi-Fi controller or enter a WebSocket address. Confirm the setup before starting. The first traverse selects needles. Follow the yarn prompt for the pass being knitted while the machine selects the next pass. Finish the last physical pass before confirming completion. Stop the carriage before disconnecting.

**Tools** provides an API 6 hardware test and firmware installation. Verify your board, select its USB port and confirm before flashing. The offline images are Uno R3 1.0.0 and Silver Reed ESP32-C3 1.11.1. Linux needs avrdude on PATH for the Uno. The Uno R3 image is incompatible with Uno R4.

This app has a separate profile from [Qt Desktop](https://github.com/Sturla22/ayab-desktop/tree/main). Startup checks can be disabled under Preferences. Tools checks Electron prereleases on Sturla22/ayab-desktop and the latest Uno R3 release on Sturla22/ayab-firmware. Desktop updates open the download for manual installation. Firmware downloads are checked against GitHub's SHA-256 digest. Feedback creates a public issue after submission via an authenticated GitHub CLI, with a browser draft as fallback.

## Run from source

From the repository root on the `electron` branch with Node.js 24, npm and a Python 3.11 virtual environment, run

```sh
git submodule update --init src/main/resources/base/patterns
cd electron
npm ci
python -m pip install -r requirements.txt
python build-tools.py
npm test
npm start
```

Run `npm run smoke` after building to exercise the Electron window with Playwright. On headless Linux, use `xvfb-run -a npm run smoke`. Set `SHOT_DIR` to an existing directory to save screenshots. Run `npm run package` to build for the current platform. The result is in the versioned folder under `release/`. The Python build freezes the existing converters and flash tools. End users do not need Python.

The TypeScript planner and serial controller are independent of the UI. Tests compare the 68 yarn and needle selections for pattern 391 against the Qt reference and exercise CRC, SLIP framing, retry, wrap and completion handling. Electron builds use separate prerelease tags so the Qt stable update feed stays independent.

## Performance checks

Run `npm run benchmark` to measure incremental job heap and live plan buffers, planning, image reduction, controller time and outgoing SLIP bytes per reply. The benchmark uses synthetic requests with a compact-line acknowledgment. It excludes device and USB latency. Use `BENCH_PREVIEW=1 npm run smoke` on Linux to time repeated chart and fabric draws in a test window. Set `BENCH_USB=1` on the [bare Uno test](test/fixture/README.md) to measure 101 encoder diagnostic replies. Compare runs on the same system.

This fork requests compact API 6 lines and repeating masks with start flags `0xA0`. A verified `C1 00 80 74` enables only compact spans. A verified `C1 00 A0 57` also enables `44` packets for masks that repeat a short byte sequence across the bed. A partial final repetition is allowed. Other acknowledgments keep the standard full-width format. Every reply carries its own yarn, flags, mask data and CRC, so retries are independent of earlier packets.

## Real firmware integration

See [USB, two-board fixture and physical swatch tests](test/fixture/README.md) for the opt-in physical suites.

Both Renode tests exercise the production TypeScript controller with the same 11-needle KH-930 job. They discard the first reply to force the firmware to retry, check the exact bytes and solenoid output, then finish with a blank selection. No physical port is opened.

### Uno R3

Use the [AVR-enabled Renode fork](https://github.com/xsession/renode/tree/c32d8fcc6bc3d62c1a52fb1cf7a26e68854db639) and binutils-avr on Linux. The [workflow](../.github/workflows/electron.yml) has the headless build commands. After npm ci, point the runner at the executable and a compiled HEX file.

```sh
export RENODE_AVR=/path/to/renode-avr/renode
npm run test:uno -- /path/to/ayab_monolithic_uno.hex
```

The R3 runner also checks the 68-pass multicolor and six-pass ribber traces against active-low expander outputs at two speeds. For the patched firmware, add `--candidate` after the HEX path to enable the one-step reversal and quit/reinitialization regressions. Add `--compact` alongside `--candidate` for the optimized R3 firmware to verify negotiation and retry a corrupted compact line. For firmware with repeating masks, also add `--periodic` to check a 200-needle traverse with a corrupted packet, retry and final blank. The released v1.0.1 is the straight-traverse baseline and is known to fail the reversal case.

CI verifies and boots the [v1.0.1 release HEX](https://github.com/Sturla22/ayab-firmware/releases/tag/v1.0.1) at address zero. The firmware executes unchanged, including Arduino initialization, interrupts, timers and serial routines. Renode drives Hall voltages on A0/A1 and encoder transitions on D2/D3, sends Electron packets through USART0 and records GPIO register writes to both I²C expander addresses. This excludes the bootloader, USB bridge, physical expander electronics and machine timing.

### Uno R4 WiFi

On Linux, install Renode 1.15.3 and PlatformIO. Clone [the firmware fork](https://github.com/Sturla22/ayab-firmware) in a sibling directory called ayab-firmware and check out ayabAsync. CI pins the tested firmware commit in [the workflow](../.github/workflows/electron.yml). From the electron folder after npm ci, run

```sh
pio run -d ../../ayab-firmware -e uno_r4_wifi
export ARM_PREFIX="$HOME/.platformio/packages/toolchain-gccarmnoneeabi/bin/arm-none-eabi-"
npm run test:renode -- ../../ayab-firmware/.pio/build/uno_r4_wifi/firmware.elf
```

Set RENODE to the executable path if needed. The runner loads the unmodified ELF into Renode's RA4M1 model. It initializes RAM and calls Arduino setup and loop directly. Symbol hooks route UART, clock, pin and I²C calls to the test fixture. PacketSerial, the API, encoder handling, knitter state machine and solenoid mapping run from the firmware. The test excludes board startup, USB hardware, physical timing and the AVR Uno R3.

The Node driver takes two local TCP ports. The first carries SLIP packets. The second accepts carriage stimuli as single bytes (4 for left alignment, 0 to advance time past a retry, 18, 0x81, 1 and 21 for a traverse with a brief reversal) and returns low-bank output writes.
