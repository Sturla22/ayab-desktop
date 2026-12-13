# This file is part of AYAB. Licensed under the GNU GPL v3 or later.

from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

from bitarray import bitarray
from PIL import Image
from PySide6.QtWidgets import QApplication, QLabel, QComboBox

from ..engine.control import Control
from ..engine.engine_fsm import Operation
from ..engine.mode import Mode
from ..engine.options import Alignment
from ..engine.pattern import Pattern
from ..engine.status import Status
from ..knitprogress import KnitProgress
from ..machine import Machine
from ..progressbar import ProgressBar
from .test_control import Config, Parent


YARNS = [0xF1DE88, 0x397467, 0xDC6A15, 0xD86888, 0x334455, 0x334456]


def slip_job(rows, colors, *, mirror=False, start=0, repeat=False, needles=None):
    """Rows of artwork in knitting order, as passed to Pattern by Engine."""
    image = Image.new("RGBA", (len(rows[0]), len(rows)))
    for y, row in enumerate(rows):
        for x, symbol in enumerate(row):
            rgb = YARNS[int(symbol) - 1]
            image.putpixel((x, y), (*rgb.to_bytes(3, "big"), 255))
    options = Config(Machine(0), Mode.SINGLEBED_SLIP, mirror)
    options.num_colors = colors
    options.start_row = start
    options.inf_repeat = repeat
    options.continuous_reporting = False
    options.prefs = Mock()
    options.portname = "Simulation"
    pattern = Pattern(image, options, colors)
    pattern.set_knit_needles(
        *(needles or (0, options.machine.width - 1)), options.machine
    )
    pattern.alignment = Alignment.CENTER
    parent = Parent()
    control = Control(parent, parent.engine)
    control.start(pattern, options, Operation.KNIT)
    assert control.func_selector()
    control.com = Mock()
    return control


def test_stitchworld_391():
    # Full-color flower, then its pink variation.
    flower = ["11111111"] * 3 + [
        "11212111",
        "12212211",
        "22212221",
        "22131221",
        "21333121",
        "11131111",
    ]
    rows = flower + [r.replace("3", "4") for r in flower]
    control = slip_job(rows, 4)
    assert control.pattern.palette == YARNS[:4]
    # StitchWorld 391, bottom to top. One byte per pair, left needle first.
    # Keep this check available without the optional patterns submodule.
    yarns = "1111111122112211221122331122331133" "1111111122112211221122441122441144"
    pairs = bytes.fromhex("ff ff ff d7 28 93 6c 11 ee 29 c6 10 45 82 38 ef 10") * 2
    chart = (
        Path(__file__).resolve().parents[4]
        / "resources/base/patterns/StitchWorld/391.png"
    )
    if chart.exists():
        with Image.open(chart) as reference:
            assert reference.info["Comment"] == "AYAB:" + yarns
            masks = reference.convert("RGB").transpose(Image.FLIP_TOP_BOTTOM)
        assert masks.size == (8, 68)
        selected = bitarray([rgb == (0, 0, 0) for rgb in masks.getdata()])
        assert selected.tobytes() == bytes(b for b in pairs for _ in range(2))
    for line, yarn in enumerate(yarns):
        assert control.cnf_line_API6(line) == (line == 67)
        status = control.status
        assert status.color_symbol == yarn
        assert status.total_rows == 18
        assert status.alt_color is None
        expected = bitarray(f"{pairs[line // 2]:08b}")
        assert status.bits == expected
        # Verify the entire packet, including unselected flanking needles.
        bits = bitarray(control.machine.width, endian="little")
        bits[control.start_needle : control.end_needle] = expected
        control.com.cnf_line_API6.assert_called_with(
            line, int(yarn) - 1, 0, bits.tobytes()
        )


def test_variable_passes_and_start_row():
    control = slip_job(["1213", "3333", "1331"], 4, start=1, repeat=True)
    for line, (row, yarn, mask, number, total) in enumerate(
        [
            (2, "3", "1111", 1, 2),
            (2, "3", "1111", 2, 2),
            (3, "1", "1001", 1, 4),
            (3, "1", "1001", 2, 4),
            (3, "3", "0110", 3, 4),
            (3, "3", "0110", 4, 4),
            (1, "1", "1010", 1, 6),
            (1, "1", "1010", 2, 6),
            (1, "2", "0100", 3, 6),
            (1, "2", "0100", 4, 6),
            (1, "3", "0001", 5, 6),
            (1, "3", "0001", 6, 6),
        ]
    ):
        assert not control.cnf_line_API6(line)
        status = control.status
        assert (status.current_row, status.color_symbol, status.bits.to01()) == (
            row,
            yarn,
            mask,
        )
        assert (status.slip_pass, status.passes_per_row) == (number, total)
        assert status.repeats == int(line >= 6)
        if line == 5:
            assert not control.cnf_line_API6(line)
            assert status.repeats == 0


def test_mirror_and_crop_keep_yarn_numbers():
    control = slip_job(["123456"], 6, mirror=True, needles=(90, 93))
    assert control.pattern.palette == YARNS
    for line in range(8):
        assert control.cnf_line_API6(line) == (line == 7)
        assert control.status.color_symbol == str(2 + line // 2)
        assert control.status.bits.to01() == format(1 << (line // 2), "04b")
        assert control.status.knit_start_needle == 90


def test_wrap_and_retransmission():
    control = slip_job(["123"] * 43, 3)
    for n in [*range(256), 255, 0, 0, 1]:
        assert control.cnf_line_API6(n) == (n == 1 and control.line_block == 1)
    assert control.status.current_row == 43
    assert control.status.slip_pass == 6
    assert control.status.bits.to01() == "001"


def test_manual_yarn_prompts(monkeypatch):
    monkeypatch.setenv("QT_QPA_PLATFORM", "offscreen")
    app = QApplication.instance() or QApplication([])
    combo = QComboBox()
    Mode.add_items(combo)
    assert combo.itemText(Mode.SINGLEBED_SLIP.value) == "Singlebed: Multicolor Slip"
    parent = Parent()
    parent.prefs = Mock()
    parent.prefs.value.return_value = 22
    parent.scene = SimpleNamespace()
    parent.ui = SimpleNamespace(
        graphics_splitter=None,
        label_current_row=QLabel(),
        label_current_color=QLabel(),
        label_selection=QLabel(),
    )
    parent.engine.status.ui = SimpleNamespace(label_progress=QLabel())
    parent.progbar = ProgressBar(parent)
    table = KnitProgress(parent)
    table.start()
    control = slip_job(["1211"], 2)
    for line, prompt in enumerate(
        [
            "Prepare yarn 1",
            "Load yarn 1",
            "Keep yarn 1",
            "Change to yarn 2",
            "Keep yarn 2",
        ]
    ):
        if line == 4:
            control.cnf_final_line_API6(line)
        else:
            control.cnf_line_API6(line)
        for _ in range(2):
            snapshot = Status()
            snapshot.copy(control.status)
            table.update_progress(snapshot)
        assert parent.ui.label_current_color.text() == prompt
        assert table.rowCount() == line + 2
        if line:
            assert table.verticalHeaderItem(2).text().startswith(prompt[-1])
            assert f"Pass {line}/4" in table.verticalHeaderItem(2).text()
        if line == 2:
            assert table.verticalHeaderItem(0).text().startswith("2")
    assert table.verticalHeaderItem(0).text() == "End"
    assert table.columnCount() == 4
    table.start()
    assert table.previousStatus is None
    assert not parent.ui.label_current_color.text()
    app.processEvents()



def test_repeated_last_pass_and_final_blank():
    from ..engine.communication import Token
    from ..engine.engine_fsm import State

    control = slip_job(["1111"], 2)
    control.state = State.RUN_KNIT
    control.check_serial_API6 = Mock(
        side_effect=[(Token.reqLine, line) for line in [0, 1, 1, 2, 2]]
    )
    for _ in range(5):
        control.operate(Operation.KNIT)
    packets = [call.args for call in control.com.cnf_line_API6.call_args_list]
    assert packets[1] == packets[2]
    assert packets[3] == packets[4]
    assert packets[3][2] == 1
    assert control.status.line_number == 2
