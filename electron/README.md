# AYAB Electron

The fork publishes a Windows x64 portable executable and a Linux x86-64 AppImage. Both run alongside Qt Desktop.

An alternative desktop app for single-bed and ribber work on Brother machines using AYAB API 6. This is a preview. Start in **Simulation**. The controller has been exercised with virtual ports, compiled firmware in Renode and a physical bare Uno R3 running API 6. The Linux Uno installer and diagnostic commands were tested over USB. Physical knitting still needs testing.

![AYAB Electron showing the Nordic bloom sample](preview.png)

## Open the offline user guide

Choose **Help (?) → User guide** or press **F1**. The guide opens in a separate window so you can read alongside your pattern. Opening it leaves the simulation and controller running. In **Trace** and **Calculators**, choose **Guide** for the current tool.

Choose **Preferences → Language**, then **Done** and reopen the guide with **F1**. The interface, tour and offline guide support the same 13 locales as Qt Desktop, including US and UK English. Changes apply when you close Preferences. Your filenames, patterns, yarn names and notes stay as you entered them.

Press **Ctrl+F** to search all topics and **Enter** to open the first match. Choose **Aa** for larger text or **Print guide** for the complete manual. The separate **AYAB manual** link opens the project website.

## From a book photo to the first pass

Save a copy of any project in progress. Keep **Simulation** selected. Choose your machine and knitting mode, then **Knit with me** (K). You can skip ahead or return to any step.

1. **Start with a pattern** → **Trace a photo or chart**. Pick a chart, check the corners and count the stitches. For a split chart, use **Join photos** with two straight, closely cropped photos in reading order. Choose the direction and adjust the overlap until the seam lines up. This join needs manual alignment.
2. In Trace, check the yarn key. Paint a wrong stitch and choose **Find similar** to review cells with the same original class and a matching symbol or similar color. Conflicting examples are ignored. The examples stay in this crop and are discarded when the grid is rebuilt. **Use pattern** returns you to the assistant.
3. **Check your pattern** shows long floats, lone stitches surrounded by a single color, differences in nearly mirrored motifs and inconsistencies in repeats. A brightness warning identifies yarns that may be hard to tell apart. The cross marks a suggested change. **Preview correction** opens it in the editor with Undo available. A float suggestion adds a visible stitch, and a change to the base image affects every copy. Skip intentional details. Check the result again after applying any edit.
4. **Machine setup** shows the working range, yarns and expected needle selection. Expand **Selected needles** for a list. The carriage sketch highlights the controls for your technique. It’s a schematic. Confirm the control locations on your carriage before starting. See [AYAB carriage and threading notes](https://www.ayab-knitting.com/tips-n-tricks/) and use the matching ribber manual for two beds.
5. **Practice without a machine**. Choose a starting side and follow the selection arrow. Load the yarn shown and make the return trip. A wrong direction or missing yarn leaves the practice pass unchanged. The diagram uses the same needle selections as the controller. It cannot sense the actual machine, tension or fabric. Closing practice leaves your saved pass alone.

For a real interruption, stop the carriage. Open **Recover** or use **Troubleshooting**. Enter the first design row you need to knit again, then choose the exact pass if part of that row is complete. Compare neighboring rows, the selected needles, yarn and carriage side with your work. A direction appears only when known. Confirm the pass before reconnecting.

## Choosing a machine

The machine selector keeps the model name in your project. The controller receives the matching AYAB family. **Machine setup** and **Recover** show the full AYAB range, the position of your work on the bed, and a close-up of the individual selected needles. Check the range and starting side against the actual carriage before restarting. A restart requires a new selection pass.

| Brother models | API 6 family | AYAB range | Setup check |
| --- | --- | --- | --- |
| KH-910, KH-950i | 0 | L100–R100 | Check the right turn mark and digital right sensor. |
| KH-900, KH-930, KH-940, KH-965i | 1 | L100–R100 | Check end needle selection. On [KH-930 and KH-940](https://fab.cba.mit.edu/classes/865.18/people/geletina/knitting/brother_kh930-kh940_user_guide.pdf#page=18), KC II allows pattern-controlled end needles. |
| KH-270 | 2 | L56–R56 | The [9 mm bulky machine](https://manualzz.com/doc/6274491/brother-kh-270-knitting-machine-service-manual) has 114 physical needles. AYAB addresses the central 112. |

For KH-270, open **Library → Diamond** for a 28 × 16 three-yarn slip swatch. Four repeats fill the AYAB range. **Full bed** opens a 112 × 8 two-yarn Fair Isle check for testing the edges in Simulation. In **Calculators**, an empty gauge starts with an example of 14 stitches and 18 design rows per 10 cm. At that gauge 112 stitches measure 80 cm. Replace the example or a previously saved gauge with your own blocked swatch in the chosen technique.

## Take the guided tour

Choose **Start tour** on first launch or **Help (?) → Take the tour** whenever the machine and simulation are idle. Follow the highlights with **Next** and **Back** or the right and left arrow keys. **Esc** exits at any time. The tour leaves your pattern, pass and connection unchanged.

To practice afterward, check that the connection menu says **Simulation**. Press the right arrow once and watch the yarn and direction at the bottom of the window.

## Try a pattern

1. Open or drop a PNG, JPEG, WebP, GIF, BMP, TIFF, PAT, STP or CUT. Keep the matching PAL file beside a CUT file. **Library** includes bundled patterns and the five most recent files. **Edit** offers rotation, reflection, stretching, repeat, inversion, flips and undo/redo. Each pixel represents one stitch. Use flat colors and two to six yarns for predictable results. The finished pattern must be 2–200 stitches wide (112 on a KH-270) and at most 2,000 rows tall. JPEGs and larger pictures open the tracing window.
2. Select your Brother model, knitting mode, horizontal repeats, start row and needle offset. Check the range on the needle bed. Row 1 is the bottom of your artwork. In slip mode, yarn numbers follow first appearance from the bottom left. Mirroring preserves the numbers.
3. Choose a yarn swatch to change its color. **Fabric** approximates a knitted surface. **Chart** shows the exact grid. **Export PNG** saves that grid, including repeats and mirroring. It does not save machine settings or the pass sequence.
4. Play the simulation, use the left and right arrow keys, or click a pass. In **Multicolor slip**, use one yarn at a time and slip in both directions. Knit each yarn out and back on the same needles. Three colors in one design row give six passes. Each stitch is worked twice, so swatch to check height and floats. **Two-color Fair Isle** uses both yarns in one pass per row. Yarn 1 marks the selected needles.

5. For double-bed work, select **Classic**, **Middle-Colors-Twice**, **Heart of Pluto** or **Circular**. The chart marks empty returns and the working range. Use the sliders beside **Needle bed** to align, crop or include background needles and enable continuous repeats. Start row applies to the first repeat only. Hover over a chart stitch for its needle number.

Image reduction can give different palette choices from Qt, especially on photographs and anti-aliased edges. Check the pass chart before knitting. Preferences include chart aspect ratio, minimum stitch width, sound, hardware reporting and language. Electron translations live in `locales/`, keyed by US English text. The build checks matching keys and numbered placeholders across translations and generates UK spelling. See `guide/` for the corresponding help topics.

## Save and resume a project

**Project → Save project file** downloads an editable `.ayab.json` copy. Reopen it with **Open project file** or drop it into AYAB. A project includes the stitch image, palette, machine setup, placement, yarn names, feeders, row notes, gauge, garment sections and pass position. Keep the source photograph separately. Undo history, uncommitted dialog edits, device addresses and the local motif library stay outside the file.

The latest design and pass reopen locally in Simulation. Save a named file before replacing a design you want to keep. A separate checkpoint preserves the last unfinished machine session across other designs and practice runs. **Project → Recover last machine session** opens it for review. The first selection of a new hardware session replaces that checkpoint. AYAB never reconnects automatically.

In **Needle bed → Repeat & mirror**, choose the number of horizontal copies or use **Fit repeats** for as many whole copies as the chosen range allows. Check the preview before applying. The chart labels show the first and last artwork needles. The green bar shows all working needles, including any background on a ribber. **Rotate & flip** opens the image editor for vertical flips and quarter turns. **Advanced** also provides direct controls for repeats, offset and mirroring. **Full-screen knitting** beside the bottom playback controls enlarges the direction, yarn, pass and row notes. Use **Back to design** to return.

### Make a garment from several pieces

1. Open the chart for your first piece. Choose **Project → Garment project** and name the garment and the piece.
2. Choose **Add project file** for an existing single-piece project. Or open **Add a piece** to copy the current piece. A **Linked mirror** reflects placement, the chart and left/right instructions. Written notes stay as written. Use **Update from** to refresh a linked piece yourself. This resets its progress and keeps its journal. Unlink a copy before removing its source.
3. Open **Row instructions**. For a sleeve starting with 84 stitches, enter 84 under **Cast on**, then add an increase at row 6, one stitch each side, every 6 rows, 28 times. Enter 140 under **Final stitches** to check the result. Add another row with a note for the first color change.
4. Select the piece you want to knit and choose **Apply**. The piece opens in Simulation at its saved pass. Check the displayed instructions and the needle range before starting. Mark **Done** yourself when you finish the real piece. Use **Photo journal → Add entry** to keep a dated note or reduced photo with it.
5. Choose **Project → Save project file** to keep the whole garment, including photos. **Details → Save piece only** exports the selected chart as a single-piece project, leaving out garment instructions, links and journal entries.

Instructions refer to design rows, counted from the bottom. Perform the indicated operation **once before the first pass** of that row. Increasing adds working stitches. Decreasing or holding subtracts them. Count a return to work as an increase and add a note explaining the transfer. Instructions are reminders only. Use the section plan to change the working needle range. Check discrepancies before connecting to hardware. You can rehearse in Simulation while correcting the counts.

**Resize a copy** previews a separate chart from measurements in cm and gauge per 10 cm. It scales the full design, section plan, notes and instructions. Verify rounding, shaping and motif repeats against your swatch. For whole repeats or a new taper, use **Calculators**. Creating a panel while working on a garment adds a piece.

A garment is a version 2 `.ayab.json` file with a title, an active piece index and up to 64 pieces. Each piece contains a version 1 project, completion flag, instructions and journal. Links refer to earlier pieces by zero-based index. See `src/garment.ts` for the format. `test/marius.cjs` builds a seven-piece jacket rehearsal from measurements and original test marks. It deliberately leaves a four-stitch discrepancy in the fronts. Run `npm test` and then `GARMENT_CHECKS=1 npm run smoke` for the offline Electron walkthrough. No account, knitting machine or external pattern library is needed.

### Keep a swatch with a project

Use **Project → Swatch notebook**. Enter tension, stitches and design rows per 10 cm, notes and an optional photo. **Save swatch** adds a local snapshot including the current pattern, yarn names, settings and pass. One star marks the same machine and mode. Two stars also indicate matching yarn names. Compare the tension and material before choosing **Apply gauge**.

To reuse a saved setup on a fresh chart, select its swatch and choose **Use machine, yarns and gauge**. This also applies the tension, colors and feeder labels. Check that yarn numbers agree. The knitting mode and yarn count must match.

Choose **Save project with photo** to take that entry to another computer as a single project. The file includes your notes and a reduced JPEG of the swatch, so check them before sharing. Keep the original photo separately. Opening the file restores the project in Simulation. To keep a local notebook entry on the other computer, open the notebook and save the swatch there.

## Knitting calculators

Open the calculator icon beside **Edit** or use **Project → Calculators**. Choose centimeters or inches. Gauge is expressed per 10 cm or per 4 inches, with the small difference converted automatically. Values shown without a saved gauge are examples. Replace them with measurements from a washed, blocked swatch in your technique.

1. **Swatch gauge** takes counts and measured distances between marks. Count design rows, even when the carriage makes several passes for each row. **Apply gauge** updates your project and Fabric preview.
2. **Fit pattern** uses the base image and suggests an exact horizontal repeat when available. To use part of the image, specify the number of stitches from its left edge. Enter a finished panel width including seam allowances. Compare actual sizes and needle ranges, choose whole repeats, trim the edges or add plain stitches in a chosen yarn. With an eight-stitch tile, 28 stitches per 10 cm and a 42 cm target, compare 112, 118 and 120 stitches.
3. **Convert pattern** recalculates one flat piece from hand-pattern counts and gauge, finished dimensions or machine counts. Review the rounded size. The chart repeats and crops to cover the piece. This does not translate stitch instructions or reshape a motif.
4. **Shape a piece** distributes paired edge changes across design rows. For a 48 to 56 stitch taper over 40 rows, shape after rows 8, 16, 24 and 32. After finishing each section, make the transfers by hand, confirm **Next section** and reconnect. The separate across-row transfer and plain stockinette short-row worksheets are manual guides.
5. **Garments** creates a scarf, seamed gathered hat, pair of seamed mittens or drop-shoulder boat-neck sweater from the current design. For mittens, enter finished measurements including the desired ease. Save the hand and thumb separately and knit two of each. Leave the marked rows open in the hand seam, attach the thumb tube and gather the tips. Shape by hand. For a sweater, enter total ease, seam allowance per edge and the upper arm circumference including ease. Save the body and sleeve separately from the same worksheet. Knit two of each. Check seam lengths, openings, shaping stops and finished size before knitting.
6. **Yarn & cones** uses the full sample area and measured yarn weight. For colorwork, weigh each cone before and after making a representative swatch. Include a reserve. **My cones** saves named length and weight measurements on this computer. Reweigh and update manually. Nothing is deducted automatically. To combine two strands, enter the combined sample mass and both lengths in meters per 100 grams.
7. **Knitting time** counts planned passes and changes. Enter your own timings. Choose the whole job, the displayed pass onward or all saved single-bed sections. For continuous jobs enter a finite number of passes. Include the first yarn and selection traverse in setup time.
8. **Bands & buttons** maps pickups along an edge and distributes openings after margins. **Neck & arms** gives a suggested round or V opening with cumulative edge counts. These are manual planning aids. Check rib alignment, carriage side and holding technique yourself.

**Save worksheet** downloads an offline HTML sheet to open and print. **Save panel** exports a separate editable project. **Open panel** replaces the draft after confirmation and starts in Simulation. Each new panel uses a centered range and a fresh pass plan. Check the yarn order, notes and feeders before connecting. Use **Project → Restore project before calculator** to undo the most recent replacement during this session. Save named originals before making several panels. Worksheet entries are temporary. Saved panels include gauge, artwork and sections.

See [research and worked examples](KNITTING-CALCULATORS.md) for the calculations and machine limits.

## Make the pattern easier to see

- **Preferences** includes high contrast, alternative preview colors, optional English tooltips, keyboard shortcuts and speech speed. Preview colors leave the yarn assignments and exported PNG unchanged.
- **Help → Knitting glossary** accepts English and translated terms. In a translated interface use **Feedback → Report translation problem** to add the original and translated wording to a draft. Review it before posting.

- Select **Aa** in the header for larger text and controls. AYAB remembers this setting on the computer.
- At **100%**, the preview fits the whole design to the available space, preserving the stitch proportions. The pass chart moves beside tall patterns when that gives you larger stitches. Choose **Enlarge** in the preview toolbar to hide setup and passes together. Press the same button to restore them.
- In Trace, **Enlarge painting** gives the editor the whole window. **Show original** brings the photo back. **Fit** shows the whole design. **Fill** enlarges it to fill the editing area so you can scroll through the details.
- For precise edits, tab to the stitch canvas. The arrow keys move the outlined stitch, **1–6** select a yarn, and **Space** paints. Check the column, row and current yarn above the canvas.

## Trace a photo or printed chart

Click **Trace** to use any supported image. **Open image**, drop and paste also start tracing for JPEGs and oversized images. Stitch-sized PNGs still open directly. Processing runs locally. Large photos are sampled at up to 3,072 pixels on the longest side.

The guide lets you revisit any available step. **Choose** opens first for large images loaded with **Trace**. Other imports start on **Adjust**. **Correct** opens the full stitch editor and **Knit** previews the fabric without connecting to a controller.

1. Select a numbered chart on the page or in the list. The app looks for separate areas of ink, tries to straighten solid frames and estimates the grid. Check the overlay before continuing. Faint grids, tilted pages, decorative borders and captions can confuse it. **Crop by hand** returns to the current crop. Drag a rectangle around the pattern. Leave out captions and row numbers. Include at least three copies to check a repeat. Move the four handles to the outside edges and use **Zoom to crop** for finer adjustments.
2. Choose a source and check the overlay against the original.
   - **Printed blocks** samples the middle of each cell. **Find grid** estimates the stitch and row counts and reports alternatives if nearby crops disagree. Enter them yourself for faint grids or charts over 256 rows. For two inks with similar brightness choose **Separate by color**.
   - **Chart symbols** recognizes blank, dot, cross and fill. With two yarns all marks use the same yarn. To teach different symbols, finish aligning the chart, choose the yarn count and press **Learn key**. Teaching starts automatically for three, five or six yarns. Choose **Suggest key** for a starting set of examples, or click one example cell *inside the chart* per yarn, including the background. Use the yarn buttons to replace examples, then **Apply key**. For close matches, compare the highlighted cell with the green examples and accept the alternative yarn or keep the current one.
   - **Punchcard** starts at 24 × 60. Exclude side holes, set the active width and try **Count rows**. Select **Light holes** for a dark card on light backing. **Trim joins** removes pairs of fully punched rows at the ends. Check for intentional solid rows. Set **First row from bottom** on the remaining card to rotate the starting row.
   - **Knitted fabric** uses a flat crop and your measured stitches and rows per 10 cm. Try **Find stitches** for a texture estimate or enter a known width and press **Fit rows**. Once the counts are right, try **Follow stitches** to curve the grid along visible loops. Press again to restore straight lines. This is experimental. It needs a regular texture with at least four image pixels per stitch along the measured axis. Folds, seams and stripes can mislead the estimate. Try a smaller crop if the grid drifts. Check repeated motifs and correct the stitches before knitting.
   - **Artwork** averages the area of each stitch. Set the width and adjust the row count for your gauge.
3. For paper, try **Even lighting** for shadows and **Page curve** for bowed rows. Adjust **Ink threshold** where available. On ruled charts, set the counts first, then use **Snap to grid** to adjust each crop edge independently by up to six image pixels. This helps when a small chart is shifted by a pixel or two. Compare the overlay and **Revert snap** if necessary. Finish these adjustments before teaching or painting. Retracing resets the key and edits.
4. For printed blocks, artwork and fabric, **Learn key → Suggest key** picks examples closest to each color cluster. Replace any example by selecting a yarn and clicking the original, then **Apply key**. **Review** steps through up to 500 uncertain stitches near a threshold or between yarns. A taught key opens review automatically when needed. **Accept** applies the alternative and **Keep** leaves the cell alone. Select **Done** to stop reviewing. Select a yarn to paint corrections or use the square picker to change its color. **Undo** reverses a brush stroke or an accepted suggestion.
5. Optionally open **Repeats**. **Find repeat** suggests a width and height, or enter your own. **Check stitches** compares matching positions across copies. It highlights a difference on both views when at least three samples are available and two thirds agree. Choose **Accept** or **Keep** for each. Intentional variations and errors repeated in every copy need your judgment. **Extract tile** previews the lower-left repeat. **Restore chart** returns to the full design.
6. Check the size, colors and orientation in **Knit**. Printed pass charts such as Brother 391 are binary needle selections. Their margin numbers and yarn sequence are not inferred. Select **Use pattern** or **Use tile**, then **Export PNG**. Each stitch becomes one pixel. Tracing clears mirroring and switches two-color-only modes to multicolor slip when the result needs more yarns. Cancel leaves the current design unchanged.

## Edit individual stitches

Choose **Create motif** inside the stitch editor for a diamond, rectangle outline, oval, star, patterned border, lettering or a two-yarn stencil from an SVG. Choose width, height, yarns and a border variation. Check the preview, choose **Place motif** and click its top left stitch. The background yarn replaces existing stitches inside the rectangle. Use Undo to try another placement.

Open **Edit → Edit pixels** to paint an existing design, including a stitch-sized PNG. The same controls are available under **Paint** in Trace.

- Select a yarn below the canvas. Click a pixel or drag to draw a continuous stroke. Right-click or Alt-click a pixel to pick its yarn. The square color picker recolors every stitch of the selected yarn. **+ Yarn** appears when the palette has room under the yarn limit.
- In **Correct** or **Edit pixels**, **Select** a motif by clicking its opposite corners, dragging across it, or using arrows and Space twice. **Copy** and **Move** take the top left destination. Move fills vacated stitches with yarn 1. **Tile design** repeats the selection across the whole chart, including partial copies along the edges.
- Use **Select → My motifs**, name the selection and choose **Save selection**. In another chart, open **My motifs**, map each color to a yarn, check the preview and choose **Place motif**. Pick its top left corner in the chart. Undo reverses the placement. The library is stored on this computer.
- **Repeat strokes** paints matching positions at the selection's spacing. **Mirror left/right** and **Mirror top/bottom** reflect strokes across the design. Each stroke or placement takes one undo. **Clear selection** leaves the stitches intact.
- Zoom in with **+**. **Grid** shows cell boundaries when the stitches are large enough. Use **Ctrl+Z** and **Ctrl+Y** or the arrow buttons to undo and redo strokes. Grid lines and review markers never appear in the PNG.
- The editor works on the base pattern with its current yarn colors, before mirroring, placement and repeats. **Cancel** discards the session. **Apply edits** commits the yarn-colored image as one undoable image edit and clears row notes and yarn assignments. Check the yarn order before knitting. **Export PNG** saves a copy of the resulting chart.

## Before knitting

- Paste a bitmap, open a file or choose **Library → Try a first swatch**. **Plan yarns** shows yarn order, passes, changes and color reduction. Name yarns and optionally assign feeder labels. Spoken prompts use an installed local voice in the selected language with a tone fallback. Quiet mode mutes both. Row notes start with a design row number and a space, one note per line.
- Single-bed float warnings mark gaps of six or more stitches between two uses of a yarn. The red chart bars exclude edge carries. Estimate one full chart from a swatch measured in stitches and **design rows** per 10 cm. The size estimate includes working ribber flanks. Applying both gauge values changes the proportions of the Fabric preview. Check the result against a swatch since the preview cannot predict tension or drape.
- Use **Needle bed → Stop after design row** for shaping. Finish the section, adjust the working needles, set the next start row and reconnect. API 6 uses a fixed range per connection. Continuous repeat disables the stopping row.
- For several widths, open **Project → Plan garment sections**. Enter one end row and centered needle count per line. For example, `8 60` followed by `16 56` uses 60 needles through row 8 and 56 for rows 9–16. Use enough repeats to cover the widest single-bed section. Choose a section to load it. After the last pass, shape by hand, load the next section and reconnect.
- **Go to pass** selects an absolute pass in the current job. After a disconnect, **Recover** shows the interrupted knitting pass and following selection separately. Confirm what was actually knitted. Reselect the next pass from the indicated side. The wire counter restarts at zero while the yarn, mask and repeat rotation continue from the chosen pass. A wrong-side calibration stops before requesting knitting.
- If you undo stitches, use **Previous pass**, **Start of row** or **Next pass** to select the first pass to re-knit. Check the yarn and carriage side before choosing **Use this pass**. Changing the pattern or placement resets the current position. Image edits clear row notes, yarn assignments and garment sections.
- **Feedback → Copy feedback** puts a report on your clipboard without signing in or posting anything. Paste it into a message or email and send it yourself. The report includes the app version and platform. The feedback window previews optional machine details. They are unchecked by default. The app does not attach artwork or the port address.

## Using a controller

Close other apps using the serial port. Select the Simulation menu and choose a USB port, search for a Wi-Fi controller or enter a WebSocket address. Confirm the setup before starting. The first traverse selects needles. Follow the yarn prompt for the pass being knitted while the machine selects the next pass. Finish the last physical pass before confirming completion. Stop the carriage before disconnecting.

The Connection window refreshes USB choices while open and labels likely Uno boards. Choose **Check selected controller** to verify API 6 and read the Hall sensors and encoder. Discovery only lists ports. See the [current hardware plan and KH930 swatch checklist](CURRENT-HARDWARE.md) for the printable pass sheet and test project.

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

Run `npm run smoke` after building to exercise the Electron window with Playwright. On Linux the tests run headlessly by default. Use `AYAB_HEADLESS=0 npm run smoke` to watch them. Set `MACHINE_CHECKS=1` to run only the machine matrix. Set `SHOT_DIR` to an existing directory to save screenshots. Run `npm run package` to build for the current platform. The result is in the versioned folder under `release/`. The Python build freezes the existing converters and flash tools. End users do not need Python.

To check a local collection of JPEGs after building, run `TRACE_IMAGES=/path/to/folder npm run smoke` on Linux or set `$env:TRACE_IMAGES` in PowerShell before running `npm run smoke`. This runs the album check in place of the regular smoke suite. It imports each JPEG in the folder, applies the default trace and checks that the PNG export matches the preview. No images are saved by the test. Check the grid and yarn assignments separately against a known pattern.

### Measure tracing accuracy privately

After `npm run build`, run `npm run benchmark:trace -- /path/to/cases.json`. Keep the manifest, photos and output outside the checkout. Each case points to a local opaque JPEG or PNG relative to the manifest. Use coordinates at the image's native resolution. For comparison with the app, use images up to 3,072 pixels on the long side.

```json
[
  {
    "id": "small-grid",
    "split": "validation",
    "file": "scan.png",
    "crop": [20, 30, 100, 80],
    "size": [5, 4],
    "rows": ["01010", "10101", "01010", "10101"],
    "repeat": [2, 2]
  }
]
```

- Supply a crop as left, top, width and height or four coordinate pairs clockwise from the top left. Size is stitches and rows. Optional rows are zero-based yarn numbers in image order, top first. For the 8 × 68 reference in the tests use `"reference": "391"` instead of rows. Optional settings include `mode`, `colors`, `cutoff`, `gauge` (rows per stitch) and trace `options`. Defaults are printed blocks, two yarns and threshold 155.
- Each JSON result scores the manual crop and, if a proposal overlaps at least 75% by intersection over union, the closest detected region. This simulates a person picking a numbered chart. Check `correctSize` first. Repeat and stitch comparisons use the reference dimensions to separate sampling errors from size errors. Corrections count mismatching cells before manual edits. Compare the same yarn order across runs.
- Time in milliseconds covers detection and scoring the proposed crop after decoding. Memory is the running peak RSS of the benchmark process. Keep development and unseen validation cases separate. A successful album export alone says nothing about recognition accuracy.

The TypeScript planner and serial controller are independent of the UI. Tests compare the 68 yarn and needle selections for pattern 391 against the Qt reference and exercise CRC, SLIP framing, retry, wrap and completion handling. Electron builds use separate prerelease tags so the Qt stable update feed stays independent.

## Performance checks

Run `npm run benchmark` to measure incremental job heap and live plan buffers, planning, image reduction, controller time and outgoing SLIP bytes per reply. The benchmark uses synthetic requests with a compact-line acknowledgment. It excludes device and USB latency. Use `BENCH_PREVIEW=1 npm run smoke` on Linux to time repeated chart and fabric draws in a test window. Set `BENCH_USB=1` on the [bare Uno test](test/fixture/README.md) to measure 101 encoder diagnostic replies. Compare runs on the same system.

This fork requests compact API 6 lines and repeating masks with start flags `0xA0`. A verified `C1 00 80 74` enables only compact spans. A verified `C1 00 A0 57` also enables `44` packets for masks that repeat a short byte sequence across the bed. A partial final repetition is allowed. Other acknowledgments keep the standard full-width format. Every reply carries its own yarn, flags, mask data and CRC, so retries are independent of earlier packets.

## Real firmware integration

See [USB, two-board fixture and physical swatch tests](test/fixture/README.md) for the opt-in physical suites.

Both Renode suites use the production TypeScript controller with the KH-910, KH-930 and KH-270 families. On each bed they drop the first 11-needle job response, check the firmware retry, both output banks and the final blank. R4 runs straight travel and a one-step reversal separately. A reversal can clear an output, so that case checks the set of activated pins and that the line advances only once. It cannot establish stitch quality when reversing mid-row. No physical port is opened.

On R3 each family also runs Fair Isle with a right-side restart, multicolor slip, Classic, Middle-Colors-Twice, Heart of Pluto, Circular and all 68 passes of pattern 391. The tests compare decoded expander writes against fixed masks for each direction. The candidate build also exercises compact transfers, repeated rows, damaged frames and cancellation. The Electron smoke test checks all seven model names in every mode, including large-text setup and row recovery.

### Uno R3

Use the [AVR-enabled Renode fork](https://github.com/xsession/renode/tree/c32d8fcc6bc3d62c1a52fb1cf7a26e68854db639) and binutils-avr on Linux. The [workflow](../.github/workflows/electron.yml) has the headless build commands. After npm ci, point the runner at the executable and a compiled HEX file.

```sh
export RENODE_AVR=/path/to/renode-avr/renode
npm run test:uno -- /path/to/ayab_monolithic_uno.hex
```

The R3 runner also checks the 68-pass multicolor and six-pass ribber traces against active-low expander outputs at two speeds. For the patched firmware, add `--candidate` after the HEX path to enable the one-step reversal and quit/reinitialization regressions. Add `--compact` alongside `--candidate` for the optimized R3 firmware to verify negotiation and retry a corrupted compact line. For firmware with repeating masks, also add `--periodic` to check a 200-needle traverse with a corrupted packet, retry and final blank. The released v1.0.1 is the straight-traverse baseline and is known to fail the reversal case.

CI verifies and boots the [v1.0.1 release HEX](https://github.com/Sturla22/ayab-firmware/releases/tag/v1.0.1) at address zero. The firmware executes unchanged, including Arduino initialization, interrupts, timers and serial routines. Renode drives Hall voltages on A0/A1, the digital right sensor on family 0 and encoder transitions on D2/D3, sends Electron packets through USART0 and records GPIO register writes to both I²C expander addresses. This excludes the bootloader, USB bridge, physical expander electronics and machine timing.

### Uno R4 WiFi

On Linux, install Renode 1.15.3 and PlatformIO. Clone [the firmware fork](https://github.com/Sturla22/ayab-firmware) in a sibling directory called ayab-firmware and check out ayabAsync. CI pins the tested firmware commit in [the workflow](../.github/workflows/electron.yml). From the electron folder after npm ci, run

```sh
pio run -d ../../ayab-firmware -e uno_r4_wifi
export ARM_PREFIX="$HOME/.platformio/packages/toolchain-gccarmnoneeabi/bin/arm-none-eabi-"
npm run test:renode -- ../../ayab-firmware/.pio/build/uno_r4_wifi/firmware.elf
```

Set RENODE to the executable path if needed. The runner loads the unmodified ELF into Renode's RA4M1 model. It initializes RAM and calls Arduino setup and loop directly. Symbol hooks route UART, clock, pin and I²C calls to the test fixture. PacketSerial, the API, encoder handling, knitter state machine and solenoid mapping run from the firmware. The test excludes board startup, USB hardware, physical timing and the AVR Uno R3.

The Node driver takes two local TCP ports. The first carries SLIP packets. The second accepts carriage stimuli as single bytes (4 for left alignment, 0 to advance time past a retry, 18, 0x81, 1 and 21 for a traverse with a brief reversal) and returns low-bank output writes.
