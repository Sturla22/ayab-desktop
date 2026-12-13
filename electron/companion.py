"""Keep the Qt edition's format converters and flashing commands shared."""
from contextlib import redirect_stdout
from pathlib import Path
import platform
import sys
from PIL import Image
from pattern_import import PatPatternConverter, StpPatternConverter, CutPatternConverter
from flashing_tool import create_tool


class Resources:
    def get_resource(self, path):
        return str(Path(sys.executable).parent / Path(path).name)


def convert(path):
    converter = {'.pat': PatPatternConverter, '.stp': StpPatternConverter,
                 '.cut': CutPatternConverter}.get(path.suffix.lower())
    if converter is None:
        return Image.open(path)
    args = [str(path)]
    if converter == CutPatternConverter:
        for ext in ['.pal', '.PAL']:
            if path.with_suffix(ext).exists():
                args.append(str(path.with_suffix(ext)))
                break
    return converter(debug=False).pattern2im(*args)


if __name__ == '__main__':
    if sys.argv[1] == 'convert':
        with redirect_stdout(sys.stderr):
            image = convert(Path(sys.argv[2]))
        image.convert('RGBA').save(sys.stdout.buffer, 'PNG')
    elif sys.argv[1] == 'flash':
        _, _, board, port, firmware = sys.argv
        create_tool(board).flash(platform.system(), port, firmware, Resources())
    else:
        sys.exit('Expected convert or flash')
