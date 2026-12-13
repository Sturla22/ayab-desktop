"""Send user-written feedback to the Desktop issue tracker."""

from urllib.parse import urlencode

from PySide6.QtCore import QCoreApplication, QProcess, QProcessEnvironment, QUrl
from PySide6.QtGui import QDesktopServices
from PySide6.QtWidgets import (
    QDialog,
    QFormLayout,
    QLabel,
    QLineEdit,
    QPlainTextEdit,
    QPushButton,
    QWidget,
)

from .version_checker import DESKTOP


def tr_(text: str) -> str:
    return QCoreApplication.translate("Feedback", text)


class Feedback(QDialog):
    def __init__(self, parent: QWidget):
        super().__init__(parent)
        self.setWindowTitle(tr_("Send feedback"))
        self.resize(530, 380)
        layout = QFormLayout(self)
        notice = QLabel(
            tr_("Feedback is public on GitHub. Leave out personal information.")
        )
        notice.setWordWrap(True)
        layout.addRow(notice)
        layout.addRow(QLabel(f"github.com/{DESKTOP}/issues"))
        self.title = QLineEdit()
        self.title.setMaxLength(256)
        self.body = QPlainTextEdit()
        self.body.setPlaceholderText(tr_("What happened? What did you expect?"))
        layout.addRow(tr_("Title"), self.title)
        layout.addRow(tr_("Details"), self.body)
        self.status = QLabel(tr_("Posting uses your signed-in GitHub CLI account."))
        self.status.setWordWrap(True)
        layout.addRow(self.status)
        self.post = QPushButton(tr_("Post public issue"))
        self.browser = QPushButton(tr_("Review in browser…"))
        layout.addRow(self.browser, self.post)
        for button in (self.post, self.browser):
            button.setAutoDefault(False)
        self.post.clicked.connect(self.submit)
        self.browser.clicked.connect(self.review)
        self.process = QProcess(self)
        env = QProcessEnvironment.systemEnvironment()
        env.insert("GH_PROMPT_DISABLED", "1")
        env.insert("GH_HOST", "github.com")
        self.process.setProcessEnvironment(env)
        self.process.finished.connect(self.finished_post)
        self.process.errorOccurred.connect(self.failed)

    def contents(self) -> tuple[str, str]:
        return self.title.text().strip(), self.body.toPlainText().strip()

    def submit(self) -> None:
        title, body = self.contents()
        if not title or not body:
            self.status.setText(tr_("Enter a title and details before posting."))
            return
        self.set_busy(True)
        self.status.setText(tr_("Posting…"))
        self.process.start(
            "gh",
            [
                "issue",
                "create",
                "--repo",
                DESKTOP,
                "--title=" + title,
                "--body-file",
                "-",
            ],
        )
        self.process.write(body.encode("utf-8"))
        self.process.closeWriteChannel()

    def set_busy(self, busy: bool) -> None:
        for widget in (self.post, self.browser, self.title, self.body):
            widget.setEnabled(not busy)

    def failed(self) -> None:
        self.set_busy(False)
        self.status.setText(
            tr_(
                "Could not confirm posting. Check GitHub before retrying. "
                "Sign in with gh auth login or use Review in browser."
            )
        )

    def finished_post(self, code: int, result: QProcess.ExitStatus) -> None:
        url = (
            bytes(self.process.readAllStandardOutput().data())
            .decode(errors="replace")
            .strip()
        )
        self.process.readAllStandardError()
        if (
            code
            or result != QProcess.ExitStatus.NormalExit
            or not url.startswith(f"https://github.com/{DESKTOP}/issues/")
        ):
            self.failed()
            return
        self.set_busy(False)
        self.title.clear()
        self.body.clear()
        self.status.setText(tr_("Posted to GitHub") + " — " + url)

    def review(self) -> None:
        title, body = self.contents()
        query = urlencode({"title": title, "body": body})
        url = QUrl(f"https://github.com/{DESKTOP}/issues/new?{query}")
        if url.toEncoded().size() > 8000:
            self.status.setText(
                tr_("Draft too long for a browser link. Shorten it or use the CLI.")
            )
        elif not QDesktopServices.openUrl(url):
            self.status.setText(tr_("Could not open your browser."))
        else:
            self.status.setText(tr_("Review and submit the draft on GitHub."))
