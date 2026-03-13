import smtplib
import imaplib
import uuid
import email
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from datetime import datetime, timedelta
from typing import Optional
import logging

logger = logging.getLogger(__name__)


class EmailService:
    """Handles email sending via SMTP and reply checking via IMAP."""

    def __init__(self):
        self.smtp_host = "smtp.gmail.com"
        self.smtp_port = 587
        self.imap_host = "imap.gmail.com"
        self.imap_port = 993
        self.email_address: Optional[str] = None
        self.app_password: Optional[str] = None
        self.display_name: Optional[str] = None
        self.daily_limit = 50
        self._configured = False

    def configure(
        self,
        email_address: str,
        app_password: str,
        display_name: str = "",
        smtp_host: str = "smtp.gmail.com",
        smtp_port: int = 587,
        imap_host: str = "imap.gmail.com",
        imap_port: int = 993,
        daily_limit: int = 50,
    ):
        """Configure the email service with credentials."""
        self.email_address = email_address
        self.app_password = app_password
        self.display_name = display_name
        self.smtp_host = smtp_host
        self.smtp_port = smtp_port
        self.imap_host = imap_host
        self.imap_port = imap_port
        self.daily_limit = daily_limit
        self._configured = True
        logger.info("Email service configured for %s", email_address)

    @property
    def is_configured(self) -> bool:
        return self._configured

    def send_email(
        self,
        to_email: str,
        subject: str,
        body_html: str,
        body_text: str = None,
        tracking_id: str = None,
        reply_to: str = None,
    ) -> dict:
        """
        Send an email via SMTP.

        Returns dict with:
        - success: bool
        - message_id: str (Message-ID header value)
        - tracking_id: str (UUID for tracking)
        - error: str (if failed, otherwise None)
        """
        if not self._configured:
            return {"success": False, "error": "Email not configured"}

        tracking_id = tracking_id or str(uuid.uuid4())

        msg = MIMEMultipart("alternative")
        msg["From"] = (
            f"{self.display_name} <{self.email_address}>"
            if self.display_name
            else self.email_address
        )
        msg["To"] = to_email
        msg["Subject"] = subject
        msg["X-Tracking-Id"] = tracking_id
        if reply_to:
            msg["Reply-To"] = reply_to

        # Attach plain-text part first (email clients pick the last viable part,
        # so HTML comes second per RFC 2046 ordering convention)
        if body_text:
            msg.attach(MIMEText(body_text, "plain"))

        # Inject an invisible tracking pixel into the HTML body
        if body_html:
            if tracking_id:
                tracking_pixel = (
                    f'<img src="http://localhost:8600/api/email/track/open/{tracking_id}" '
                    f'width="1" height="1" style="display:none" alt="" />'
                )
                if "</body>" in body_html.lower():
                    # Insert just before the closing </body> tag (case-insensitive)
                    idx = body_html.lower().index("</body>")
                    body_html = body_html[:idx] + tracking_pixel + body_html[idx:]
                else:
                    body_html += tracking_pixel
            msg.attach(MIMEText(body_html, "html"))

        try:
            with smtplib.SMTP(self.smtp_host, self.smtp_port, timeout=30) as server:
                server.ehlo()
                server.starttls()
                server.ehlo()
                server.login(self.email_address, self.app_password)
                server.send_message(msg)

            logger.info(
                "Email sent to %s (tracking_id=%s)", to_email, tracking_id
            )
            return {
                "success": True,
                "tracking_id": tracking_id,
                "message_id": msg.get("Message-ID", ""),
                "error": None,
            }
        except smtplib.SMTPAuthenticationError:
            logger.error("SMTP authentication failed for %s", self.email_address)
            return {
                "success": False,
                "error": "Authentication failed. Check your email and app password.",
                "tracking_id": tracking_id,
            }
        except smtplib.SMTPRecipientsRefused as exc:
            logger.error("Recipient refused: %s", to_email)
            return {
                "success": False,
                "error": f"Recipient refused: {exc}",
                "tracking_id": tracking_id,
            }
        except smtplib.SMTPException as exc:
            logger.error("SMTP error sending to %s: %s", to_email, exc)
            return {
                "success": False,
                "error": f"SMTP error: {exc}",
                "tracking_id": tracking_id,
            }
        except OSError as exc:
            logger.error("Network error sending to %s: %s", to_email, exc)
            return {
                "success": False,
                "error": f"Network error: {exc}",
                "tracking_id": tracking_id,
            }
        except Exception as exc:
            logger.error("Unexpected error sending to %s: %s", to_email, exc)
            return {
                "success": False,
                "error": f"Failed to send: {exc}",
                "tracking_id": tracking_id,
            }

    def test_connection(self) -> dict:
        """
        Test SMTP connection without sending an email.

        Returns {"success": bool, "error": str or None}
        """
        if not self._configured:
            return {"success": False, "error": "Email not configured"}

        try:
            with smtplib.SMTP(self.smtp_host, self.smtp_port, timeout=10) as server:
                server.ehlo()
                server.starttls()
                server.ehlo()
                server.login(self.email_address, self.app_password)
            logger.info("SMTP connection test succeeded for %s", self.email_address)
            return {"success": True, "error": None}
        except smtplib.SMTPAuthenticationError:
            return {
                "success": False,
                "error": "Authentication failed. Check your email and app password.",
            }
        except smtplib.SMTPException as exc:
            return {"success": False, "error": f"SMTP error: {exc}"}
        except OSError as exc:
            return {"success": False, "error": f"Network error: {exc}"}
        except Exception as exc:
            return {"success": False, "error": f"Connection test failed: {exc}"}

    def check_replies(self, since_hours: int = 24) -> list[dict]:
        """
        Check for reply emails via IMAP.

        Scans the inbox for messages received in the last ``since_hours`` that
        have an ``In-Reply-To`` header (i.e., they are replies to something we
        sent).

        Returns a list of dicts, each containing:
        - from: sender address
        - subject: email subject
        - date: date string
        - message_id: Message-ID of the reply
        - in_reply_to: Message-ID of the original email being replied to
        """
        if not self._configured:
            return []

        mail = None
        try:
            mail = imaplib.IMAP4_SSL(self.imap_host, self.imap_port)
            mail.login(self.email_address, self.app_password)
            mail.select("INBOX", readonly=True)

            since_date = (datetime.now() - timedelta(hours=since_hours)).strftime(
                "%d-%b-%Y"
            )
            status, message_numbers = mail.search(None, f"(SINCE {since_date})")

            if status != "OK" or not message_numbers or not message_numbers[0]:
                return []

            # Limit to the most recent 50 messages to avoid overwhelming the server
            nums = message_numbers[0].split()[-50:]

            replies: list[dict] = []
            for num in nums:
                try:
                    # Fetch only headers to keep it lightweight
                    status, msg_data = mail.fetch(num, "(RFC822.HEADER)")
                    if status != "OK" or not msg_data or not msg_data[0]:
                        continue

                    raw = (
                        msg_data[0][1]
                        if isinstance(msg_data[0], tuple)
                        else msg_data[0]
                    )
                    msg = (
                        email.message_from_bytes(raw)
                        if isinstance(raw, bytes)
                        else email.message_from_string(raw)
                    )

                    in_reply_to = msg.get("In-Reply-To", "")
                    if in_reply_to:
                        replies.append(
                            {
                                "from": msg.get("From", ""),
                                "subject": msg.get("Subject", ""),
                                "date": msg.get("Date", ""),
                                "message_id": msg.get("Message-ID", ""),
                                "in_reply_to": in_reply_to,
                            }
                        )
                except Exception as exc:
                    logger.warning("Failed to parse message %s: %s", num, exc)
                    continue

            logger.info("Found %d replies in the last %d hours", len(replies), since_hours)
            return replies
        except imaplib.IMAP4.error as exc:
            logger.error("IMAP authentication/protocol error: %s", exc)
            return []
        except OSError as exc:
            logger.error("IMAP network error: %s", exc)
            return []
        except Exception as exc:
            logger.error("IMAP unexpected error: %s", exc)
            return []
        finally:
            if mail is not None:
                try:
                    mail.logout()
                except Exception:
                    pass

    def render_template(self, template_body: str, lead_data: dict) -> str:
        """
        Replace ``{{variable}}`` placeholders with values from lead_data.

        Supported variables (matching Lead model fields):
            first_name, last_name, title, company_name,
            city_name, email, website

        Unknown placeholders are replaced with an empty string.
        None values are converted to empty string.
        """
        result = template_body
        for key, value in lead_data.items():
            placeholder = "{{" + key + "}}"
            result = result.replace(placeholder, str(value) if value is not None else "")
        return result


# Singleton instance — import and call configure() before use.
email_service = EmailService()
