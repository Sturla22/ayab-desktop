# AYAB Electron

An alternative desktop app for single-bed Brother machines using AYAB API 6. This is a preview. Start in **Simulation**. USB operation has been tested against the protocol, but physical knitting has not been verified.

![AYAB Electron showing the Nordic bloom sample](preview.png)

## Try a pattern

1. Open or drop a PNG, JPEG, WebP or BMP. Each pixel represents one stitch. Use flat colors and two to six yarns for predictable results. The image must be 2–200 stitches wide (112 on a KH-270) and at most 2,000 rows tall.
2. Select your Brother model, knitting mode, horizontal repeats, start row and needle offset. Check the range on the needle bed. Row 1 is the bottom of your artwork. In slip mode, yarn numbers follow first appearance from the bottom left. Mirroring preserves the numbers.
3. Choose a yarn swatch to change its color. **Fabric** approximates a knitted surface. **Chart** shows the exact grid. **Export PNG** saves that grid, including repeats and mirroring. It does not save machine settings or the pass sequence.
4. Play the simulation, use the left and right arrow keys, or click a pass. In **Multicolor slip**, use one yarn at a time and slip in both directions. Knit each yarn out and back on the same needles. Three colors in one design row give six passes. Each stitch is worked twice, so swatch to check height and floats. **Two-color Fair Isle** uses both yarns in one pass per row. Yarn 1 marks the selected needles.

## Using a controller

Close other apps using the serial port. Select the simulation menu, refresh ports and choose the API 6 controller. Confirm the setup before starting. Use the knitting carriage. The first traverse selects needles. Follow the yarn prompt for the pass being knitted while the machine selects the next pass. Finish the last physical pass before confirming completion. Stop the carriage before disconnecting.

This app uses a separate Electron profile. It leaves Qt settings, patterns and firmware alone. The feedback button opens a public GitHub issue draft. Help links to both release pages. Use the Qt app on [main](https://github.com/Sturla22/ayab-desktop/tree/main) for ribber modes, wireless connections, diagnostics and firmware flashing.

## Run from source

From the repository root on the `electron` branch with Node.js 24 or newer and npm, run

```sh
cd electron
npm ci
npm test
npm start
```

Run `npm run smoke` after building to exercise the Electron window with Playwright. On headless Linux, use `xvfb-run -a npm run smoke`. Set `SHOT_DIR` to an existing directory to save screenshots. Run `npm run package` to build for the current platform. The result is in `release/`.

The TypeScript planner and serial controller are independent of the UI. Tests compare the 68 yarn and needle selections for pattern 391 against the Qt reference and exercise CRC, SLIP framing, retry, wrap and completion handling. Electron builds use separate prerelease tags so the Qt stable update feed stays independent.
