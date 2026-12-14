"""Run Electron's serial controller against a PlatformIO Uno R4 WiFi build."""
from pathlib import Path
import os
import subprocess as sp
import sys
import tempfile
import socket

here = Path(__file__).resolve().parent
elf = Path(sys.argv[1]).resolve()
prefix = os.environ.get('ARM_PREFIX', 'arm-none-eabi-')


def symbols(binary):
    lines = sp.check_output([prefix + 'nm', '--defined-only', binary], text=True)
    return {name: int(addr, 16) for addr, _, name in (line.split(maxsplit=2) for line in lines.splitlines())}


# The fixture occupies spare flash and RAM in this specific board layout.
fw = symbols(elf)
if fw['__HeapBase'] >= 0x20006000 or fw['setup'] >= 0x30000:
    sys.exit('Review fixture placement for the new firmware layout')
hooks = {
    '_ZN4UART5beginEm': 'ignore', '_ZN7TwoWire5beginEv': 'ignore',
    '_ZN4UART9availableEv': 'available', '_ZN4UART4readEv': 'receive_byte',
    '_ZN4UART5writeEh': 'transmit_byte',
    '_ZN19hardwareAbstraction3I2c4readEhh': 'ignore',
    '_ZN19hardwareAbstraction3I2c6detectEh': 'ack',
    '_ZN19hardwareAbstraction3I2c5writeEhh': 'ack',
    '_ZN19hardwareAbstraction3I2c5writeEhhh': 'expander',
}
for name, replacement in {
    '7pinModeEhh': 'ignore', '12digitalWriteEhh': 'ignore', '11analogWriteEhh': 'ignore',
    '15attachInterruptEhPFvvEi': 'ignore', '17delayMicrosecondsEj': 'ignore',
    '11digitalReadEh': 'digital', '10analogReadEh': 'analog', '6millisEv': 'clock_ms',
}.items():
    hooks['_ZN19hardwareAbstraction8Platform' + name] = replacement

with tempfile.TemporaryDirectory() as tmp:
    path = Path(tmp)
    entry = {'UART_INIT': '_GLOBAL__sub_I__UART1_', 'SETUP': 'setup',
             'LOOP': 'loop', 'IRQ': '_Z22staticInterruptHandlerv'}
    defines = [f'-D{k}=((void(*)(void)){fw[v] | 1:#x})' for k, v in entry.items()]
    sp.run([prefix + 'gcc', '-mthumb', '-mcpu=cortex-m4', '-nostdlib', '-Os',
            '-Wl,-Ttext=0x30000,-Tbss=0x20006000,-e,boot', *defines, here / 'board.c',
            '-o', 'board.elf'], cwd=tmp, check=True)
    board = symbols(path / 'board.elf')
    sp.run([prefix + 'objcopy', '-O', 'binary', 'board.elf', 'board.bin'], cwd=tmp, check=True)
    sp.run([prefix + 'objcopy', '-O', 'binary', '-j', '.data', elf, 'data.bin'], cwd=tmp, check=True)
    commands = ['mach create', 'machine LoadPlatformDescription @platforms/cpus/renesas-r7fa4m1a.repl',
                f'sysbus LoadELF @{elf}', f'sysbus LoadBinary @{path}/board.bin 0x30000',
                f'sysbus LoadBinary @{path}/data.bin 0x20000000']
    ports = []
    for i, name in enumerate(['link', 'motion']):
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            ports.append(str(sock.getsockname()[1]))
        commands += [f'machine LoadPlatformDescriptionFromString "{name}: UART.PL011 @ sysbus {0x50000000 + 4096*i:#x}"',
                     f'emulation CreateServerSocketTerminal {ports[-1]} "{name}Term" false',
                     f'connector Connect sysbus.{name} {name}Term']
    for name, target in hooks.items():
        commands.append(f'sysbus.cpu AddHook {fw[name]:#x} "cpu.SetRegisterUlong(15, {board[target]:#x})"')
    commands += [f'sysbus.cpu SP {fw["__stack"]:#x}', f'sysbus.cpu PC {board["boot"] | 1:#x}', 'start']
    script = path / 'test.resc'
    script.write_text('\n'.join(commands) + '\n')
    # Each family starts with a fresh MCU and fresh socket connections.
    for machine in range(3):
        for motion in ('forward', 'reverse'):
            with sp.Popen([os.environ.get('RENODE', 'renode'), '--disable-xwt', '--console',
                           '--plain', '-e', f'include @{script}'], stdin=sp.PIPE) as proc:
                try:
                    sp.run(['node', here / 'drive.cjs', *ports, str(machine), motion], check=True, timeout=35)
                finally:
                    proc.terminate()
