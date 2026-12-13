"""User-initiated downloads from the two AYAB release feeds."""

from __future__ import annotations

import hashlib
import json
import platform
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import TYPE_CHECKING

import semver
from PySide6.QtCore import QUrl, QCoreApplication
from PySide6.QtGui import QDesktopServices
from PySide6.QtNetwork import QNetworkAccessManager, QNetworkRequest, QNetworkReply
from PySide6.QtWidgets import QDialog, QFormLayout, QLabel, QPushButton

from . import utils

if TYPE_CHECKING:
    from .ayab import GuiMain

OWNER = "Sturla22"
DESKTOP = f"{OWNER}/ayab-desktop"
FIRMWARE = f"{OWNER}/ayab-firmware"
UNO = "ayab_monolithic_uno.hex"


def tr_(text: str) -> str:
    return QCoreApplication.translate("Updates", text)


def version(tag: str) -> semver.Version:
    return semver.Version.parse(tag.removeprefix("v"))


def installer(tag: str) -> str:
    suffix = {"Darwin": ".dmg", "Windows": ".exe"}.get(platform.system())
    if platform.system() == "Linux" and platform.machine() in ("x86_64", "amd64"):
        suffix = "-x86_64.AppImage"
    return f"AYAB-{tag}{suffix}" if suffix else ""


def release(data: bytes, repo: str) -> tuple[str, str, str]:
    obj = json.loads(data)
    if not isinstance(obj, dict) or obj.get("draft") or obj.get("prerelease"):
        raise ValueError("Expected stable release")
    tag = obj.get("tag_name")
    if not isinstance(tag, str) or version(tag).prerelease:
        raise ValueError("Expected stable version")
    name = UNO if repo == FIRMWARE else installer(tag)
    for asset in obj.get("assets", []):
        if name and asset.get("name") == name:
            url = f"https://github.com/{repo}/releases/download/{tag}/{name}"
            return tag, url, asset.get("digest") or ""
    return tag, "", ""


def verify_hex(data: bytes, digest: str) -> None:
    if not digest or digest != "sha256:" + hashlib.sha256(data).hexdigest():
        raise ValueError("Missing or mismatched release digest")
    if not data.startswith(b":") or not data.rstrip().endswith(b":00000001FF"):
        raise ValueError("Incomplete firmware")


class VersionChecker(QDialog):
    def __init__(self, parent: GuiMain):
        super().__init__(parent)
        self.gui = parent
        self.setWindowTitle(tr_("AYAB updates"))
        self.setMinimumWidth(490)
        self.network = QNetworkAccessManager(self)
        self.network.setAutoDeleteReplies(True)
        self.network.setTransferTimeout(20000)
        self.folder = TemporaryDirectory(prefix="ayab-")
        self.labels: dict[str, QLabel] = {}
        self.buttons: dict[str, QPushButton] = {}
        self.assets: dict[str, tuple[str, str, str]] = {}
        layout = QFormLayout(self)
        layout.setVerticalSpacing(12)
        layout.addRow(QLabel(tr_("Latest stable releases from GitHub") + f" · {OWNER}"))
        for repo, title, action in (
            (DESKTOP, tr_("Desktop"), tr_("Download installer")),
            (FIRMWARE, tr_("Uno firmware"), tr_("Download for flashing…")),
        ):
            self.labels[repo] = QLabel()
            self.buttons[repo] = QPushButton(action)
            layout.addRow(title, self.labels[repo])
            layout.addRow(self.buttons[repo])
        self.buttons[DESKTOP].clicked.connect(self.download_desktop)
        self.buttons[FIRMWARE].clicked.connect(self.download_firmware)
        self.refresh_button = QPushButton(tr_("Check again"))
        self.refresh_button.clicked.connect(self.check)
        layout.addRow(self.refresh_button)
        self.pending = 0

    def open(self) -> None:
        super().open()
        if not self.pending:
            self.check()

    def current(self, repo: str) -> tuple[str, str]:
        if repo == DESKTOP:
            installed = utils.package_version(self.gui.app_context)
            if installed == "999.99.9":
                return "", tr_("Development build")
            return installed, tr_("Installed") + " " + installed
        installed = self.gui.engine.control.firmware_version
        if not installed:
            return "", tr_("Board version unknown")
        return installed, tr_("Last connected") + " " + installed

    def check(self) -> None:
        self.assets.clear()
        for repo in (DESKTOP, FIRMWARE):
            self.labels[repo].setText(tr_("Checking…"))
            self.buttons[repo].setEnabled(False)
            self.fetch(repo, f"https://api.github.com/repos/{repo}/releases/latest")

    def fetch(self, repo: str, url: str, firmware: bool = False) -> None:
        self.pending += 1
        self.refresh_button.setEnabled(False)
        request = QNetworkRequest(QUrl(url))
        request.setRawHeader(b"User-Agent", b"AYAB-Desktop")
        reply = self.network.get(request)
        reply.finished.connect(lambda: self.received(repo, reply, firmware))

    def received(self, repo: str, reply: QNetworkReply, firmware: bool) -> None:
        self.pending -= 1
        self.refresh_button.setEnabled(self.pending == 0)
        label = self.labels[repo]
        current, prefix = self.current(repo)
        if reply.error() != QNetworkReply.NetworkError.NoError:
            if (
                not firmware
                and reply.attribute(QNetworkRequest.Attribute.HttpStatusCodeAttribute)
                == 404
            ):
                label.setText(prefix + "  ·  " + tr_("No published stable release."))
            else:
                label.setText(
                    tr_("Download failed. Check your connection and try again.")
                )
            return
        data = bytes(reply.readAll().data())
        try:
            if firmware:
                tag, _, digest = self.assets[repo]
                verify_hex(data, digest)
                path = Path(self.folder.name) / f"{tag}-{UNO}"
                path.write_bytes(data)
                self.gui.flash.offer_update(tag, str(path))
                label.setText(tr_("Verified. Select the Uno port and confirm Flash."))
                if self.isVisible():
                    self.accept()
                    self.gui.flash.open()
                return
            tag, url, digest = release(data, repo)
            self.assets[repo] = tag, url, digest
            label.setText(prefix + "  ·  " + tr_("Latest") + f" {tag}")
            newer = not current or version(tag) > version(current)
            if not newer:
                label.setText(label.text() + "  ·  " + tr_("Up to date"))
            elif not url or (repo == FIRMWARE and not digest):
                label.setText(label.text() + "  ·  " + tr_("No compatible download"))
            else:
                self.buttons[repo].setEnabled(True)
                if not self.isVisible() and current:
                    self.gui.notify(
                        tr_("Update available. See Help → Check for updates.")
                        + f" ({repo} {tag})"
                    )
        except (ValueError, TypeError, AttributeError, OSError):
            label.setText(tr_("Invalid release or failed download. Check again."))

    def download_desktop(self) -> None:
        if not QDesktopServices.openUrl(QUrl(self.assets[DESKTOP][1])):
            self.labels[DESKTOP].setText(tr_("Could not open your browser."))

    def download_firmware(self) -> None:
        self.buttons[FIRMWARE].setEnabled(False)
        self.labels[FIRMWARE].setText(tr_("Downloading…"))
        self.fetch(FIRMWARE, self.assets[FIRMWARE][1], firmware=True)
