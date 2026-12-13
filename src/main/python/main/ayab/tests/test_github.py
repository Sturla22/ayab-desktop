import hashlib
import json
from types import SimpleNamespace
from unittest.mock import Mock
from urllib.parse import parse_qs, urlsplit

import pytest
from PySide6.QtCore import QByteArray
from PySide6.QtNetwork import QNetworkReply
from PySide6.QtWidgets import QApplication, QWidget

from .. import feedback, version_checker
from ..feedback import Feedback
from ..version_checker import DESKTOP, FIRMWARE, UNO, VersionChecker, release, version


@pytest.fixture
def window(monkeypatch):
    monkeypatch.setenv("QT_QPA_PLATFORM", "offscreen")
    app = QApplication.instance() or QApplication([])
    gui = QWidget()
    gui.app_context = Mock()
    gui.notify = Mock()
    gui.flash = Mock()
    gui.engine = SimpleNamespace(control=SimpleNamespace(firmware_version="1.0.0"))
    monkeypatch.setattr(version_checker.utils, "package_version", lambda _: "v1.0.0")
    yield gui
    gui.close()
    app.processEvents()


def test_feedback_only_posts_user_text(window, monkeypatch):
    dialog = Feedback(window)
    dialog.submit()
    assert "Enter" in dialog.status.text()
    dialog.title.setText("Carriage & yarn")
    dialog.body.setPlainText("Hello\nÞráður + 2?")
    opened = Mock(return_value=True)
    monkeypatch.setattr(feedback.QDesktopServices, "openUrl", opened)
    dialog.review()
    url = urlsplit(bytes(opened.call_args.args[0].toEncoded()).decode())
    assert url.path == f"/{DESKTOP}/issues/new"
    assert parse_qs(url.query) == {
        "title": ["Carriage & yarn"],
        "body": ["Hello\nÞráður + 2?"],
    }
    # Replace the process, never call a real GitHub client from tests.
    process = dialog.process = Mock()
    dialog.submit()
    process.start.assert_called_once_with(
        "gh",
        [
            "issue",
            "create",
            "--repo",
            DESKTOP,
            "--title=Carriage & yarn",
            "--body-file",
            "-",
        ],
    )
    process.write.assert_called_once_with("Hello\nÞráður + 2?".encode())
    dialog.failed()
    assert dialog.body.toPlainText()
    assert dialog.post.isEnabled()
    process.readAllStandardOutput.return_value = QByteArray(
        f"https://github.com/{DESKTOP}/issues/42\n".encode()
    )
    dialog.finished_post(0, feedback.QProcess.ExitStatus.NormalExit)
    assert dialog.contents() == ("", "")
    assert "issues/42" in dialog.status.text()


def reply(data, status=200):
    r = Mock()
    r.error.return_value = (
        QNetworkReply.NetworkError.NoError
        if status == 200
        else QNetworkReply.NetworkError.ContentNotFoundError
    )
    r.attribute.return_value = status
    r.readAll.return_value = QByteArray(data)
    return r


def metadata(name, tag="v1.2.0", digest=""):
    return json.dumps(
        dict(tag_name=tag, assets=[dict(name=name, digest=digest)])
    ).encode()


@pytest.mark.parametrize(
    "system,suffix",
    [("Darwin", ".dmg"), ("Windows", ".exe"), ("Linux", "-x86_64.AppImage")],
)
def test_installer_matches_platform(monkeypatch, system, suffix):
    monkeypatch.setattr(version_checker.platform, "system", lambda: system)
    monkeypatch.setattr(version_checker.platform, "machine", lambda: "x86_64")
    name = "AYAB-v1.2.0" + suffix
    _, url, _ = release(metadata(name), DESKTOP)
    assert (
        url
        == f"https://github.com/Sturla22/ayab-desktop/releases/download/v1.2.0/{name}"
    )
    assert version("v1.10.0") > version("1.9.0")
    assert not release(metadata("wrong.exe"), DESKTOP)[1]
    for tag in ["invalid", "1.0.0-beta"]:
        with pytest.raises(ValueError):
            release(metadata(name, tag), DESKTOP)


def test_updates_and_verified_handoff(window):
    dialog = VersionChecker(window)
    dialog.fetch = Mock()
    dialog.open()
    for repo in (DESKTOP, FIRMWARE):
        dialog.fetch.assert_any_call(
            repo, f"https://api.github.com/repos/{repo}/releases/latest"
        )
        dialog.received(repo, reply(b"", 404), False)
        assert not dialog.buttons[repo].isEnabled()
        assert "No published" in dialog.labels[repo].text()
    data = b":0100000000FF\n:00000001FF\n"
    digest = "sha256:" + hashlib.sha256(data).hexdigest()
    for content in (b"bad", data):
        dialog.check()
        dialog.received(DESKTOP, reply(metadata("unused", "1.0.0")), False)
        assert "Up to date" in dialog.labels[DESKTOP].text()
        dialog.received(FIRMWARE, reply(metadata(UNO, digest=digest)), False)
        assert dialog.buttons[FIRMWARE].isEnabled()
        dialog.download_firmware()
        dialog.fetch.assert_called_with(
            FIRMWARE,
            f"https://github.com/{FIRMWARE}/releases/download/v1.2.0/{UNO}",
            firmware=True,
        )
        dialog.received(FIRMWARE, reply(content), True)
        if content != data:
            window.flash.offer_update.assert_not_called()
    window.flash.open.assert_called_once()
    window.flash.execute_flash_command.assert_not_called()
    tag, path = window.flash.offer_update.call_args.args
    assert tag == "v1.2.0"
    with open(path, "rb") as image:
        assert image.read() == data


def test_stable_release_required_and_unexpected_data(window):
    dialog = VersionChecker(window)
    dialog.fetch = Mock()
    for bad in [
        b"not JSON",
        b'{"draft":true}',
        b'{"tag_name":"2.0.0","prerelease":true}',
    ]:
        dialog.check()
        for repo in (DESKTOP, FIRMWARE):
            dialog.received(repo, reply(bad), False)
            assert not dialog.buttons[repo].isEnabled()
            assert "Invalid" in dialog.labels[repo].text()


def test_update_opens_installer_in_browser(window, monkeypatch):
    dialog = VersionChecker(window)
    dialog.fetch = Mock()
    monkeypatch.setattr(version_checker.platform, "system", lambda: "Windows")
    opened = Mock(return_value=True)
    monkeypatch.setattr(version_checker.QDesktopServices, "openUrl", opened)
    dialog.check()
    dialog.received(DESKTOP, reply(metadata("AYAB-v1.2.0.exe")), False)
    opened.assert_not_called()
    dialog.buttons[DESKTOP].click()
    assert opened.call_args.args[0].toString().endswith("/v1.2.0/AYAB-v1.2.0.exe")
