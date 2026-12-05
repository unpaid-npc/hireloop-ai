from __future__ import annotations

import asyncio
import html
import smtplib
from email.message import EmailMessage

from app.core.config import get_settings


class SmtpDeliveryError(RuntimeError):
    """Raised when live SMTP email delivery fails or is unconfigured."""


def _build_email_shell(
    *,
    eyebrow: str,
    status_badge: str,
    title: str,
    intro_html: str,
    body_html: str,
    footer_note: str,
) -> str:
    return (
        "<!doctype html>"
        "<html lang='en'>"
        "<body style='margin:0;padding:0;background-color:#f6f3f1;"
        "font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;"
        "color:#242424;'>"
        "<table role='presentation' width='100%' cellpadding='0' cellspacing='0' "
        "style='background-color:#f6f3f1;padding:36px 16px;'>"
        "<tr><td align='center'>"
        "<table role='presentation' width='100%' cellpadding='0' cellspacing='0' "
        "style='max-width:560px;background-color:#ffffff;border:1px solid #cecac8;"
        "border-radius:24px;overflow:hidden;'>"
        "<tr><td style='height:3px;background-color:#2b59d1;'></td></tr>"
        "<tr><td style='padding:32px 32px 16px 32px;'>"
        "<table role='presentation' width='100%' cellpadding='0' cellspacing='0'><tr>"
        "<td align='left' valign='middle'>"
        "<table role='presentation' cellpadding='0' cellspacing='0'><tr>"
        "<td style='width:24px;height:24px;background-color:#f6f3f1;border:1px solid #cecac8;"
        "border-radius:9999px;text-align:center;vertical-align:middle;'>"
        "<span style='display:inline-block;width:7px;height:7px;background-color:#2b59d1;"
        "border-radius:9999px;'></span>"
        "</td>"
        "<td style='padding-left:10px;font-family:Georgia,Cambria,Times New Roman,serif;"
        "font-size:21px;font-weight:400;color:#242424;letter-spacing:-0.02em;'>"
        "hireloop</td>"
        "</tr></table>"
        "</td>"
        "<td align='right' valign='middle'>"
        "<span style='display:inline-block;padding:5px 12px;border-radius:9999px;"
        "border:1px solid #cecac8;background-color:#f6f3f1;"
        "font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;"
        "font-size:10px;font-weight:400;letter-spacing:0.08em;text-transform:uppercase;"
        f"color:#4e4d4d;'>{status_badge}</span>"
        "</td>"
        "</tr></table>"
        "<p style='margin:28px 0 0 0;"
        "font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;"
        "font-size:11px;font-weight:400;letter-spacing:0.1em;"
        f"text-transform:uppercase;color:#797776;'>{eyebrow}</p>"
        "<h1 style='margin:10px 0 0 0;font-family:Georgia,Cambria,Times New Roman,serif;"
        "font-size:30px;line-height:1.2;font-weight:400;"
        f"letter-spacing:-0.02em;color:#242424;'>{title}</h1>"
        "<p style='margin:14px 0 0 0;"
        "font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;"
        "font-size:13.5px;line-height:1.55;font-weight:400;"
        f"color:#4e4d4d;'>{intro_html}</p>"
        "</td></tr>"
        f"<tr><td style='padding:12px 32px 28px 32px;'>{body_html}</td></tr>"
        "<tr><td style='padding:20px 32px;border-top:1px solid #cecac8;background-color:#f6f3f1;'>"
        "<p style='margin:0;"
        "font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;"
        "font-size:12px;line-height:1.5;color:#797776;'>"
        f"{footer_note}</p>"
        "<p style='margin:8px 0 0 0;"
        "font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;"
        "font-size:10px;letter-spacing:0.1em;text-transform:uppercase;color:#797776;'>"
        "HIRELOOP AI &middot; HUMAN-IN-THE-LOOP</p>"
        "</td></tr>"
        "</table>"
        "</td></tr></table>"
        "</body></html>"
    )


def _send_message_sync(msg: EmailMessage) -> None:
    settings = get_settings()
    if not settings.is_smtp_configured:
        raise SmtpDeliveryError(
            "Dedicated HireLoop SMTP email is not configured in src/backend/.env."
        )
    try:
        with smtplib.SMTP(settings.smtp_host.strip(), settings.smtp_port, timeout=15) as server:
            server.ehlo()
            if settings.smtp_use_tls:
                server.starttls()
                server.ehlo()
            server.login(settings.smtp_username.strip(), settings.smtp_password.strip())
            server.send_message(msg)
    except (OSError, smtplib.SMTPException) as exc:
        raise SmtpDeliveryError(
            "Failed to send email via HireLoop SMTP. Check SMTP credentials and port."
        ) from exc


def _send_otp_sync(recipient_email: str, full_name: str, otp_code: str) -> None:
    settings = get_settings()
    sender = (settings.smtp_from_email or settings.smtp_username).strip()
    safe_name = html.escape(full_name.strip() or "there")
    safe_otp = html.escape(otp_code)

    msg = EmailMessage()
    msg["Subject"] = f"{otp_code} is your HireLoop AI verification code"
    msg["From"] = f"HireLoop AI <{sender}>"
    msg["To"] = recipient_email
    msg.set_content(
        f"Hi {full_name},\n\n"
        f"Your HireLoop AI 6-digit verification code is: {otp_code}\n\n"
        "This code expires in 10 minutes. Never share this code with anyone.\n"
        "If you did not request this code, you can safely ignore this email.\n\n"
        "- HireLoop AI"
    )

    body_html = (
        "<div style='background-color:#cfdaf5;border:1px solid #cecac8;border-radius:18px;"
        "padding:26px 20px;text-align:center;'>"
        "<p style='margin:0 0 10px 0;"
        "font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;"
        "font-size:10.5px;letter-spacing:0.1em;text-transform:uppercase;"
        "color:#4e4d4d;'>One-Time Verification Code</p>"
        "<p style='margin:0;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;"
        f"font-size:36px;font-weight:500;letter-spacing:0.28em;color:#242424;'>{safe_otp}</p>"
        "<div style='margin:16px 0 0 0;'>"
        "<span style='display:inline-block;padding:5px 12px;border-radius:9999px;"
        "background-color:#f6f3f1;border:1px solid #34c77b;"
        "font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;"
        "font-size:10.5px;letter-spacing:0.08em;text-transform:uppercase;color:#125835;'>"
        "&#9679; Valid for 10 minutes</span>"
        "</div>"
        "</div>"
        "<p style='margin:18px 0 0 0;"
        "font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;"
        "font-size:12.5px;line-height:1.55;color:#4e4d4d;'>"
        "Never share this code with anyone. HireLoop AI will never ask for it over chat or phone."
        "</p>"
    )
    html_content = _build_email_shell(
        eyebrow="EMAIL VERIFICATION",
        status_badge="6-DIGIT OTP",
        title="Confirm your HireLoop AI account",
        intro_html=(
            f"Hi <strong style='color:#242424;font-weight:500;'>{safe_name}</strong>, "
            "enter the 6-digit code below to verify your email address and unlock your workspace."
        ),
        body_html=body_html,
        footer_note="If you did not request this verification code, you can safely ignore this email.",
    )
    msg.add_alternative(html_content, subtype="html")
    _send_message_sync(msg)


def _send_welcome_sync(recipient_email: str, full_name: str) -> None:
    settings = get_settings()
    sender = (settings.smtp_from_email or settings.smtp_username).strip()
    safe_name = html.escape(full_name.strip() or "there")

    msg = EmailMessage()
    msg["Subject"] = "Welcome to HireLoop AI - Your account is ready"
    msg["From"] = f"HireLoop AI <{sender}>"
    msg["To"] = recipient_email
    msg.set_content(
        f"Welcome to HireLoop AI, {full_name}!\n\n"
        "Your email has been verified and your account is ready.\n\n"
        "Here is how to get started:\n"
        "1. Personal Document Vault: Upload your resume and personal records once.\n"
        "2. Browser Extension: Connect your Chrome extension to autofill career portals safely.\n"
        "3. Career Job Portal: Discover roles, check fit, generate verified PDFs, and track applications.\n\n"
        "- Team HireLoop AI"
    )

    body_html = (
        "<table role='presentation' width='100%' cellpadding='0' cellspacing='0'>"
        "<tr><td style='background-color:#f6f3f1;border:1px solid #cecac8;border-radius:16px;"
        "padding:18px 20px;'>"
        "<p style='margin:0;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;"
        "font-size:10px;letter-spacing:0.1em;text-transform:uppercase;color:#797776;'>"
        "01 &middot; PERSONAL DOCUMENT VAULT</p>"
        "<p style='margin:6px 0 0 0;font-family:Georgia,Cambria,Times New Roman,serif;"
        "font-size:19px;font-weight:400;line-height:1.25;color:#242424;'>"
        "Upload once, review every fact</p>"
        "<p style='margin:6px 0 0 0;"
        "font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;"
        "font-size:12.5px;line-height:1.5;color:#4e4d4d;'>"
        "Upload your resume and personal details once. Approve every extracted fact before it is used.</p>"
        "</td></tr>"
        "<tr><td style='height:10px;'></td></tr>"
        "<tr><td style='background-color:#cfdaf5;border:1px solid #cecac8;border-radius:16px;"
        "padding:18px 20px;'>"
        "<p style='margin:0;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;"
        "font-size:10px;letter-spacing:0.1em;text-transform:uppercase;color:#4e4d4d;'>"
        "02 &middot; BROWSER EXTENSION</p>"
        "<p style='margin:6px 0 0 0;font-family:Georgia,Cambria,Times New Roman,serif;"
        "font-size:19px;font-weight:400;line-height:1.25;color:#242424;'>"
        "Connect Chrome with one click</p>"
        "<p style='margin:6px 0 0 0;"
        "font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;"
        "font-size:12.5px;line-height:1.5;color:#242424;'>"
        "Connect the Chrome extension so your approved Vault facts and resumes fill forms with you in control.</p>"
        "</td></tr>"
        "<tr><td style='height:10px;'></td></tr>"
        "<tr><td style='background-color:#f6f3f1;border:1px solid #cecac8;border-radius:16px;"
        "padding:18px 20px;'>"
        "<p style='margin:0;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;"
        "font-size:10px;letter-spacing:0.1em;text-transform:uppercase;color:#797776;'>"
        "03 &middot; CAREER JOB PORTAL</p>"
        "<p style='margin:6px 0 0 0;font-family:Georgia,Cambria,Times New Roman,serif;"
        "font-size:19px;font-weight:400;line-height:1.25;color:#242424;'>"
        "Evaluate fit &amp; tailor verified PDFs</p>"
        "<p style='margin:6px 0 0 0;"
        "font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;"
        "font-size:12.5px;line-height:1.5;color:#4e4d4d;'>"
        "Search live job boards, evaluate role fit, tailor honest PDFs, and track every application stage.</p>"
        "</td></tr>"
        "</table>"
    )
    html_content = _build_email_shell(
        eyebrow="ACCOUNT VERIFIED",
        status_badge="ACTIVE",
        title=f"Welcome to HireLoop AI, {safe_name}",
        intro_html=(
            "Your email is verified and your account is live. All three parts of HireLoop AI "
            "are now unlocked and synced to your profile."
        ),
        body_html=body_html,
        footer_note="You received this email because you verified your new HireLoop AI account.",
    )
    msg.add_alternative(html_content, subtype="html")
    _send_message_sync(msg)


async def send_otp_email(recipient_email: str, full_name: str, otp_code: str) -> None:
    """Deliver a styled 6-digit verification OTP via the configured dedicated HireLoop SMTP inbox."""
    await asyncio.to_thread(_send_otp_sync, recipient_email, full_name, otp_code)


async def send_welcome_email(recipient_email: str, full_name: str) -> None:
    """Deliver a branded welcome email after account verification succeeds."""
    await asyncio.to_thread(_send_welcome_sync, recipient_email, full_name)
