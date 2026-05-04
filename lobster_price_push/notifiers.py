"""
推送通道：企业微信 Webhook、钉钉 Webhook、Slack Webhook、邮件 SMTP、自定义 Webhook。
"""
from __future__ import annotations

import hashlib
import hmac
import base64
import json
import logging
import smtplib
import ssl
import time
from abc import ABC, abstractmethod
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from typing import List, Optional
from urllib.parse import quote_plus

import httpx

from models import IndexSnapshot
from report_generator import ReportGenerator

logger = logging.getLogger(__name__)


class BaseNotifier(ABC):
    name: str = "base"

    @abstractmethod
    def send(self, snapshot: IndexSnapshot, report_gen: ReportGenerator) -> bool:
        ...

    def _log_result(self, ok: bool, detail: str = "") -> None:
        if ok:
            logger.info("[%s] 推送成功 %s", self.name, detail)
        else:
            logger.error("[%s] 推送失败 %s", self.name, detail)


class WeChatWorkNotifier(BaseNotifier):
    """企业微信群机器人 Webhook 推送（markdown 消息）。"""
    name = "企业微信"

    def __init__(self, webhook_url: str):
        self.webhook_url = webhook_url

    def send(self, snapshot: IndexSnapshot, report_gen: ReportGenerator) -> bool:
        md = report_gen.render_markdown(snapshot)
        payload = {
            "msgtype": "markdown",
            "markdown": {"content": md}
        }
        try:
            resp = httpx.post(self.webhook_url, json=payload, timeout=10.0)
            data = resp.json()
            ok = data.get("errcode", -1) == 0
            self._log_result(ok, str(data))
            return ok
        except Exception as e:
            self._log_result(False, str(e))
            return False


class DingTalkNotifier(BaseNotifier):
    """钉钉自定义机器人 Webhook 推送（markdown 消息，可选加签）。"""
    name = "钉钉"

    def __init__(self, webhook_url: str, secret: str = ""):
        self.webhook_url = webhook_url
        self.secret = secret

    def _sign(self) -> dict:
        if not self.secret:
            return {}
        timestamp = str(round(time.time() * 1000))
        string_to_sign = f"{timestamp}\n{self.secret}"
        hmac_code = hmac.new(
            self.secret.encode("utf-8"),
            string_to_sign.encode("utf-8"),
            digestmod=hashlib.sha256
        ).digest()
        sign = quote_plus(base64.b64encode(hmac_code))
        return {"timestamp": timestamp, "sign": sign}

    def send(self, snapshot: IndexSnapshot, report_gen: ReportGenerator) -> bool:
        md = report_gen.render_markdown(snapshot)
        params = self._sign()
        payload = {
            "msgtype": "markdown",
            "markdown": {
                "title": snapshot.index_name,
                "text": md
            }
        }
        try:
            resp = httpx.post(self.webhook_url, params=params, json=payload, timeout=10.0)
            data = resp.json()
            ok = data.get("errcode", -1) == 0
            self._log_result(ok, str(data))
            return ok
        except Exception as e:
            self._log_result(False, str(e))
            return False


class SlackNotifier(BaseNotifier):
    """Slack Incoming Webhook 推送。"""
    name = "Slack"

    def __init__(self, webhook_url: str):
        self.webhook_url = webhook_url

    def send(self, snapshot: IndexSnapshot, report_gen: ReportGenerator) -> bool:
        text = report_gen.render_text(snapshot)
        payload = {"text": f"```\n{text}\n```"}
        try:
            resp = httpx.post(self.webhook_url, json=payload, timeout=10.0)
            ok = resp.text == "ok"
            self._log_result(ok, resp.text)
            return ok
        except Exception as e:
            self._log_result(False, str(e))
            return False


class EmailNotifier(BaseNotifier):
    """SMTP 邮件推送（支持 HTML 邮件 + 纯文本回退）。"""
    name = "邮件"

    def __init__(
        self,
        smtp_host: str,
        smtp_port: int,
        smtp_user: str,
        smtp_password: str,
        from_addr: str,
        to_addrs: List[str],
        use_ssl: bool = True,
    ):
        self.smtp_host = smtp_host
        self.smtp_port = smtp_port
        self.smtp_user = smtp_user
        self.smtp_password = smtp_password
        self.from_addr = from_addr
        self.to_addrs = to_addrs
        self.use_ssl = use_ssl

    def send(self, snapshot: IndexSnapshot, report_gen: ReportGenerator) -> bool:
        html_body = report_gen.render_html(snapshot)
        text_body = report_gen.render_text(snapshot)
        subject = (
            f"【{snapshot.index_name}】{snapshot.snapshot_time.strftime('%Y-%m-%d')} "
            f"今日指数 {snapshot.index_value:.2f} | {snapshot.trend_emoji}{snapshot.trend_label}"
        )
        msg = MIMEMultipart("alternative")
        msg["Subject"] = subject
        msg["From"] = self.from_addr
        msg["To"] = ", ".join(self.to_addrs)
        msg.attach(MIMEText(text_body, "plain", "utf-8"))
        msg.attach(MIMEText(html_body, "html", "utf-8"))

        try:
            if self.use_ssl:
                ctx = ssl.create_default_context()
                with smtplib.SMTP_SSL(self.smtp_host, self.smtp_port, context=ctx) as server:
                    server.login(self.smtp_user, self.smtp_password)
                    server.sendmail(self.from_addr, self.to_addrs, msg.as_string())
            else:
                with smtplib.SMTP(self.smtp_host, self.smtp_port) as server:
                    server.starttls()
                    server.login(self.smtp_user, self.smtp_password)
                    server.sendmail(self.from_addr, self.to_addrs, msg.as_string())
            self._log_result(True, f"收件人: {self.to_addrs}")
            return True
        except Exception as e:
            self._log_result(False, str(e))
            return False


class CustomWebhookNotifier(BaseNotifier):
    """通用自定义 Webhook 推送（发送 JSON 格式快照数据）。"""
    name = "自定义Webhook"

    def __init__(self, webhook_url: str, method: str = "POST", extra_headers: Optional[dict] = None):
        self.webhook_url = webhook_url
        self.method = method.upper()
        self.extra_headers = extra_headers or {}

    def send(self, snapshot: IndexSnapshot, report_gen: ReportGenerator) -> bool:
        payload = snapshot.to_dict()
        payload["report_text"] = report_gen.render_text(snapshot)
        headers = {"Content-Type": "application/json"}
        headers.update(self.extra_headers)
        try:
            if self.method == "POST":
                resp = httpx.post(self.webhook_url, json=payload, headers=headers, timeout=10.0)
            else:
                resp = httpx.get(self.webhook_url, params={"data": json.dumps(payload)}, headers=headers, timeout=10.0)
            ok = resp.is_success
            self._log_result(ok, f"HTTP {resp.status_code}")
            return ok
        except Exception as e:
            self._log_result(False, str(e))
            return False


def build_notifiers(config: dict) -> List[BaseNotifier]:
    """工厂函数：根据配置构建所有启用的通知器列表。"""
    notifiers: List[BaseNotifier] = []

    if url := config.get("WECHAT_WORK_WEBHOOK_URL", "").strip():
        notifiers.append(WeChatWorkNotifier(webhook_url=url))
        logger.info("已启用推送渠道：企业微信")

    if url := config.get("DINGTALK_WEBHOOK_URL", "").strip():
        secret = config.get("DINGTALK_SECRET", "").strip()
        notifiers.append(DingTalkNotifier(webhook_url=url, secret=secret))
        logger.info("已启用推送渠道：钉钉")

    if url := config.get("SLACK_WEBHOOK_URL", "").strip():
        notifiers.append(SlackNotifier(webhook_url=url))
        logger.info("已启用推送渠道：Slack")

    smtp_host = config.get("EMAIL_SMTP_HOST", "").strip()
    email_to = config.get("EMAIL_TO", "").strip()
    if smtp_host and email_to:
        notifiers.append(EmailNotifier(
            smtp_host=smtp_host,
            smtp_port=int(config.get("EMAIL_SMTP_PORT", 465)),
            smtp_user=config.get("EMAIL_SMTP_USER", ""),
            smtp_password=config.get("EMAIL_SMTP_PASSWORD", ""),
            from_addr=config.get("EMAIL_FROM", config.get("EMAIL_SMTP_USER", "")),
            to_addrs=[e.strip() for e in email_to.split(",") if e.strip()],
            use_ssl=config.get("EMAIL_USE_SSL", "true").lower() == "true",
        ))
        logger.info("已启用推送渠道：邮件")

    if url := config.get("CUSTOM_WEBHOOK_URL", "").strip():
        method = config.get("CUSTOM_WEBHOOK_METHOD", "POST")
        headers_raw = config.get("CUSTOM_WEBHOOK_HEADERS", "").strip()
        extra_headers = json.loads(headers_raw) if headers_raw else {}
        notifiers.append(CustomWebhookNotifier(webhook_url=url, method=method, extra_headers=extra_headers))
        logger.info("已启用推送渠道：自定义Webhook")

    if not notifiers:
        logger.warning("未配置任何推送渠道，报告仅本地保存。")

    return notifiers
