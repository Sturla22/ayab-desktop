# Knitting calculators for AYAB Electron

Research and design recommendations, 14 December 2026. For the implemented features and limits, see the [calculator guide](README.md#knitting-calculators). Public calculator pages and documentation establish what their authors offer. Paid tools were not tested.

## Start with a question the knitter can answer

**Will this motif fit my garment?** Bring the current project, machine, swatch and detected repeat into one worksheet. Show the nearest workable choices side by side, including their actual widths and a picture of both edges. A user who just traced a photo should never have to count the repeat or re-enter the needle bed.

### Worked example using pattern 391

Take a 42 cm panel **including any seam allowance**, a hypothetical blocked swatch of 28 stitches per 10 cm, a KH930 and the eight-stitch tile from [the verification project](test/kh930-swatch.cjs). The unrounded target is 117.6 stitches. These are alternative decisions.

| Choice | Needles | Predicted width | What happens at the edges |
| --- | --- | ---: | --- |
| 14 whole flowers | L56–R56 | 40.0 cm | 2.0 cm too narrow |
| Nearest width, 118 stitches | L59–R59 | 42.1 cm | Trim one column from each side of 15 repeats |
| 15 whole flowers | L60–R60 | 42.9 cm | 0.9 cm wider than requested |

AYAB could also offer 14 repeats with three plain stitches on each side, provided the user chooses the border yarn. That needs actual background stitches in the artwork. Trimming and adding borders give different fabric. Show both, even if their sizes match.

I checked all three table options with [AYAB’s pass planner](src/pattern.ts) and [section settings](src/project.ts). Each one has **18 design rows, 68 knitting passes and 27 yarn changes** excluding the initial load. The initial selection traverse is extra. The first three design rows take two passes each. Row 7 takes six. A reminder after row 8 belongs after knitting pass 30 in an uninterrupted run starting at row 1. Recompute for each actual section and start position.

## What to borrow from machine-knitting calculators

| Reference | Useful idea | AYAB application |
| --- | --- | --- |
| [Knit it Now gauge](https://knititnow.com/tools/gauge-calculator/) and [maximum width](https://knititnow.com/tools/maximum-knitted-width) | Measure between marks on a rested, blocked swatch. Combine gauge with available needles. | Accept raw counts and distances in cm or inches. Save the calculated gauge in the project. Show limits for the active range and the whole machine separately. |
| [Knit it Now stitch multiples](https://knititnow.com/tools/stitch-multiple-calculator) and [Tricotta centering](https://tricotta.com/calculators/centre/) | Compare neighboring valid counts and choose a motif or a join at the center. | Show exact L/R needles, clipped edges, seam stitches and any half-stitch offset. Preserve the design’s center across width changes. |
| [Tricotta shaping](https://tricotta.com/calculators/shaping/) and [KnitGrid](https://knitgrid.knitivo.com/) | Distribute changes and see the resulting outline. | Generate a stepped sleeve outline, section widths and reminders. Distinguish paired edge changes from many transfers across one row. |
| [DesignaKnit interactive knitting](https://softbyte.co.uk/interactiveknitting.htm) and [direction checks](https://softbyte.co.uk/opdtools.htm) | Give timely shaping alerts and account for knitting direction. | Show the upcoming operation in large type. Identify the working side, last completed pass and next range. Stop for manual work where the plan requires it. |
| [My Creative Land](https://mycreativeland.eu/tools) and [Tricotta cone calculator](https://tricotta.com/calculators/yarn/) | Combine strands and calculate stock from a partly used cone. | Compare available grams and length per yarn against the estimated requirement for this project. |

## Translating a hand pattern

[Kniterator](https://www.kniterator.com/) builds garments from measurements and gauge. [Purl Wise](https://www.purl-wise.com/tools/raglan-calculator) distributes stitches for a one-piece top-down sweater. Keep those measurements and checkpoints. On a single flat bed, first decide how the piece will be constructed. [Knit it Now’s conversion tutorial](https://knititnow.com/videos/530/) also asks whether the technique is practical on the machine.

1. Ask whether the input is a body measurement, a finished circumference or one finished flat piece. For a body measurement, add the requested [ease](https://www.craftyarncouncil.com/standards/body-sizing) once. For two equal panels divide the finished circumference by two, then add seam allowances per panel. Front openings, bands and unequal panels need their own widths.
2. Convert pattern counts to dimensions at the original gauge, then to counts at the new gauge. For example, 96 stitches at 24 per 10 cm span 40 cm. At 28 per 10 cm this requires 112 stitches. Convert height independently. A hand pattern of 60 rows at 30 rows per 10 cm represents 20 cm. At 16 AYAB design rows per 10 cm that becomes 32 design rows. These are illustrative gauges.
3. Use a blocked swatch in the actual technique. Label the count as **design rows**. A carriage counter alone is ambiguous in multicolor slip. Use [the existing job and pass functions](src/pattern.ts) to calculate travel and [guidance](src/guidance.ts) for yarn changes. Compare chart height, worked section height and whole garment height explicitly.
4. Round at the end. For repeat width R and a total of B reserved edge stitches, whole-repeat counts are B + k × R. Compare the feasible counts either side of the target. Show the finished measurement and error. If no choice fits, propose narrower panels or a different layout. Never silently scale the artwork.

## Adapting hand-knitting calculations to a flatbed

The same stitch counts can describe very different work. [Worldknits](https://www.worldknits.com/knitting-calculators) separates changes spread **across one row** from sleeve shaping spread **over many rows**. [Knit it Now](https://knititnow.com/tools/) makes the same distinction for machine knitters. The first needs a list of stitch positions for manual transfers or rehanging. The second needs a schedule of edge changes.

### Sleeve taper

[Worldknits](https://www.worldknits.com/knitting-calculators) takes the starting and ending stitch counts and the rows available for shaping. Exclude the cuff and any straight sections. Let the knitter choose those lengths. A set-in sleeve cap needs a separate plan for the armhole curve, as illustrated by [KnitGrid’s panel editor](https://knitgrid.knitivo.com/).

For example, widening a centered sleeve from 48 to 56 stitches takes four paired increases. Over 40 design rows, one possible plan is to add one stitch at each edge **after** rows 8, 16, 24 and 32. The last eight rows stay straight. This maps directly to [AYAB garment sections](README.md#before-knitting).

| Last design row | Working needles | After the final pass |
| ---: | ---: | --- |
| 8 | 48 | Increase both edges to 50 |
| 16 | 50 | Increase both edges to 52 |
| 24 | 52 | Increase both edges to 54 |
| 32 | 54 | Increase both edges to 56 |
| 40 | 56 | Finish the taper |

Show the number of stops before applying a plan. Each width change requires manual shaping and a fresh API 6 connection. An odd difference needs a choice of edge for the extra stitch. Rounding to pairs would change the finished width.

### Necklines

[GaugeGuru](https://gaugeguru.app/tutorials/neckline-shaping-tutorial) uses gauge, width and depth to plan each side. A V uses a regular diagonal. A round neck can start with a center bind-off followed by progressively smaller decreases.

The [321/323 machine manual, pp. 59–61](https://s3.amazonaws.com/xenaknits/machine-pdfs/321-323_instruction_manual.pdf#page=61) shows why a centered width alone loses information. The knitter holds one half, shapes the other, then restores the counter and pattern position for the second half. A useful worksheet would mark the split row, held needles, active neck edge and remaining shoulder stitches for each half. Keep this as guidance until AYAB can represent both halves separately.

### Button bands

Treat pickup and buttonhole placement as two calculations, as [Knit it Now](https://knititnow.com/tools/) does for machine knitting.

- **Pickup.** [Retrowool](https://www.retrowool.co.uk/wp/pick-knit-calculator/) distributes a target stitch count across available edge positions. For a straight, 40 cm blocked edge with 120 row ends and a band gauge of 24 stitches per 10 cm, a band of equal length needs 96 stitches. Mark four of every five row ends to rehang. Check that the 96 needles fit at the chosen placement.
- **Buttonholes.** [Countfolk](https://countfolk.com/knitting-buttonhole-spacing-calculator/) reserves both end margins and the tested width of each opening, then distributes the remainder among the gaps. If the band runs across the bed, show needle ranges measured from the chosen end. If the band grows lengthwise, show rows. Check rib alignment and swatch the opening with the actual button.

## Yarn and time budgets

- **Do I have enough yarn?** [Knit it Now](https://knititnow.com/tools/yarn-estimator) uses the full swatch area and weight. This is different from measuring gauge inside the edge stitches. For comparable fabric, multiply swatch grams by the ratio of project area to swatch area. Sum section areas separately. A 20 × 20 cm sample weighing 16 g predicts 80 g for a 40 × 50 cm panel before allowances. Show the chosen extra allowance separately.
- **Which cone runs out first?** Weigh each cone before and after a representative repeat for per-color consumption. Do not allocate grams by pixel percentages alone. Floats, width, slip passes and backing can change the mix. For available stock, subtract the empty cone weight, then multiply by meters per gram. Record the count system and ply order explicitly because [Kniterate](https://support.kniterate.com/hc/en-us/articles/360005872257-Yarn-count-and-converting-yarn-counts) and [Tricotta](https://tricotta.com/calculators/yarn/) illustrate different conventions. For yarns held together over equal lengths, add grams per meter, then invert for meters per gram.
- **How much work is left?** Use planned passes, yarn changes and section stops. Offer a time estimate only with the knitter’s own timings for similar widths. Keep setup, selection, knitting, yarn changes and manual shaping separate to avoid counting time twice. Require a repeat count or target length for continuous jobs.

## Design priorities

1. **Swatch and fit.** Add a large, offline calculator accessible from Project, Trace and Plan yarns. Let the knitter work in either direction between measurements and stitches, compare whole repeats with a centered crop, and preview before applying. Preserve an undo path. Check inches versus metric, odd widths, partial repeats, both bed sizes and over-width targets.
2. **Sleeves and row instructions.** Generate editable centered [garment sections](README.md#before-knitting) and a printable checklist. Reuse the pass planner to count work. Verify the row 8 example above, a resumed section and a pattern whose colors change after trimming. The current API 6 workflow needs a reconnect for a changed range. Show the number of stops up front.
3. **Yarn, bands and finishing.** Add per-yarn estimates, cone inventory, pickup maps and buttonhole intervals. Preserve swatch assumptions beside estimates. Keep split necklines, short rows, asymmetric pieces and one-piece yokes as worksheets until the application can represent their operations accurately.

Make each result readable at the machine. Show one primary recommendation, the alternatives with their size errors, and a separate action to apply changes. Calculating alone should never alter a live knitting session.
