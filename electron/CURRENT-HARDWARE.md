# AYAB Electron · current hardware plan

Keep the existing API 6 controller, manual yarn changes, USB and PNG workflow. The computer supplies selections. No BLE, companion board or firmware migration is required.

| Order | Deliverable | Acceptance check |
| --- | --- | --- |
| 1 | Editable projects and local autosave | Reopen a multicolor job with the same palette, gauge, notes, placement and masks. Reject invalid files without replacing the current work. |
| 2 | Persistent recovery | Restart Desktop after a disconnect. Distinguish the interrupted pass from the next selection. Confirm the restart point and compare the next mask to uninterrupted knitting. |
| 3 | Knitting screen | Read direction, yarn, feeder, row, pass and notes at a distance. Keep simulation and real hardware clearly distinct. |
| 4 | Simple and advanced setup | A beginner can practice a first swatch. Switching views preserves the plan and makes unusual settings visible. |
| 5 | Motifs and editing | Save a stitch selection and reuse it in another design. Support precise placement and undo. |
| 6 | Gauge preview | Use measured stitches and design rows per 10 cm for preview proportions and physical dimensions. |
| 7 | Shaping | Plan successive widths and row ranges. Stop at section boundaries for manual changes and require a fresh connection. |
| 8 | Trace accuracy | Improve tilted grid recognition and check the existing labeled charts, including all 544 cells of 391. |
| 9 | USB discovery and diagnostics | Identify likely Uno ports, notice plug changes and verify API 6 on request without probing unrelated serial devices. |
| 10 | KH930 verification | Compare the simulated plan, actual controller responses and a physical knitted swatch. Record bench and fabric results separately. |

Run the TypeScript and Electron integration tests after each group of changes. Exercise the bare Uno by explicit USB identity and the compiled firmware in Renode where available. Leave fabric results open until a knitter can observe the machine.

## Verification status

Items 1–9 are implemented in Electron. Item 10 has bench and simulator coverage. **The physical KH930 swatch is still pending.**

- Desktop tests cover file round trips, a simulated disconnect and reload, recovering after opening other work, and matching the resumed needle mask.
- All 85 private JPEGs produced PNG exports identical to their Trace previews. This checks the preview-to-export path. The original photos remain private.
- Automatic sizing matched 12 of 12 labeled grids, including a tilted 31 × 16 chart. Pattern 391 matched 544 of 544 reference cells. The other size checks do not establish cell accuracy.
- A bare Uno R3 running API 6 firmware `1.0.1-3-gf7ab45f` passed three USB sessions and 1,020 round trips including diagnostic and timeout tests. This board was left on its existing firmware.
- Renode ran that firmware build in compact mode, including 68 slip passes, six classic ribber passes, mask comparisons, retry and final blanking. The newer periodic-mask capability check failed on this build. Use the supported transfer mode when reproducing these results.

## KH930 swatch checklist

From the Electron directory with dependencies installed, run these commands with a fresh output folder.

```sh
npm run build
node test/kh930-swatch.cjs ./swatch-391
```

The generator checks every mask byte and yarn against the independent test fixture before writing the two files. This is a verification example. Regular projects use your own images.

1. Open **Project → Open project file** and choose `KH930-391.ayab.json`. Check the KH930, multicolor slip, three copies and 24 working needles from L12 to R12. Rehearse with **Simulation** first.
2. Review `KH930-391.csv`. Each line represents one knitting pass. Read the 24 symbols from L12 to R12 regardless of travel direction. An X means selected. The initial selection traverse is separate and should prepare line 1. While knitting line 1 the controller prepares line 2, and so on.
3. With a prepared swatch and the correct machine setup for slip in both directions, connect and follow the calibration and selection prompts. Compare the prepared needles to each line **before** knitting it. Record any mismatch in Observed, including the pass, side, yarn and needle. Stop and check before proceeding if they differ.
4. Knit out and back with each indicated yarn. Complete pass 68 before confirming completion. Check both edges, floats and the two flower bands. Design rows 10–18 repeat rows 1–9 with pink replacing orange. The design has 18 rows, with two worked stitches per needle per design row.
5. Record the controller and firmware version, machine settings, yarns, observed selections and fabric result. On a second swatch, stop at a known completed pass, reopen Desktop and verify the proposed restart against the fabric and sheet before reselection. Software cannot observe whether a stitch actually formed.
