"""Compare selected public release fields with local source using GET only.

This checks HTTP delivery, titles, canonical links, shared asset references and
bytes, the booking form action, the branded missing route and, when the source
has a `_redirects` file, that every old address answers with its declared
permanent redirect and keeps a test query string. It does not prove complete
content, rendering, JavaScript behavior, or booking delivery.
"""

import argparse
import atexit
import base64
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import math
import os
import select
import socket
import ssl
import subprocess
import sys
import threading
import time
from dataclasses import dataclass, field
from email.message import Message
from http.client import (
    BadStatusLine,
    HTTPConnection,
    HTTPException,
    HTTPSConnection,
    RemoteDisconnected,
)
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urljoin, urlsplit, urlunsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener
import xml.etree.ElementTree as ET
import re


ROOT = Path(__file__).resolve().parents[1]
ASSET_PATHS = (
    "/assets/css/styles.css",
    "/assets/js/main.js",
    "/assets/js/consent.js",
    "/assets/js/analytics-events.js",
)
BOOKING_ROUTES = ("/book-trial/", "/fa/book-trial/", "/tr/book-trial/")
BOOKING_SCRIPT_PATH = "/assets/js/booking-form.js"
OPTIONAL_SUCCESS_ROUTES = ("/fa/success/", "/tr/success/")
NOT_FOUND_ROUTE = "/__tarteel_release_not_found__/"
MAX_RESPONSE_BYTES = 2 * 1024 * 1024
MAX_REDIRECTS = 10
MAX_WORKERS = 8
REDIRECT_STATUSES = {301, 302, 303, 307, 308}
HTML_TYPES = {"text/html", "application/xhtml+xml"}
# Harmless marker query sent to old addresses to prove redirects keep query strings.
# No JavaScript runs, so it never reaches Analytics.
REDIRECT_PROBE_QUERY = "utm_source=release-check&utm_medium=redirect&utm_campaign=keep-query"
JAVASCRIPT_TYPES = {"text/javascript", "application/javascript", "application/x-javascript",
                    "text/ecmascript", "application/ecmascript"}


@dataclass
class VerificationResult:
    checked_pages: int = 0
    checked_assets: int = 0
    checked_not_found: bool = False
    checked_redirects: int = 0
    errors: list[str] = field(default_factory=list)


class CheckFailure(ValueError):
    """A safe diagnostic that never includes a served response or form target."""


class PageParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.references = []
        self.titles = []
        self.canonicals = []
        self.form_actions = []
        self._title_parts = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "title":
            self._title_parts = []
        elif tag == "script" and attrs.get("src"):
            self.references.append(attrs["src"])
        elif tag == "link":
            rel = (attrs.get("rel") or "").lower().split()
            if "stylesheet" in rel:
                self.references.append(attrs.get("href", ""))
            if "canonical" in rel:
                self.canonicals.append(attrs.get("href", ""))
        elif tag == "form" and attrs.get("id") == "trial-form":
            self.form_actions.append(attrs.get("action", ""))

    def handle_data(self, data):
        if self._title_parts is not None:
            self._title_parts.append(data)

    def handle_endtag(self, tag):
        if tag == "title" and self._title_parts is not None:
            self.titles.append(" ".join("".join(self._title_parts).split()))
            self._title_parts = None

    def shared_assets(self):
        references = {path: [] for path in ASSET_PATHS}
        for reference in self.references:
            try:
                path = urlsplit(reference).path
            except ValueError:
                continue
            if path in references:
                references[path].append(reference)
        return references


def validate_base_url(value):
    """Return an explicit origin, permitting plain HTTP only for loopback."""
    message = "base URL must be an HTTPS origin or HTTP localhost/127.0.0.1/[::1] origin"
    if not isinstance(value, str) or not value or any(ord(char) <= 32 or ord(char) == 127 for char in value):
        raise ValueError(message)
    if "\\" in value or "?" in value or "#" in value:
        raise ValueError(message + "; credentials, paths, queries, and fragments are forbidden")
    try:
        parsed = urlsplit(value)
        port = parsed.port
        if (parsed.scheme not in {"https", "http"} or not parsed.hostname
                or parsed.username is not None or parsed.password is not None
                or parsed.path not in {"", "/"} or parsed.netloc.endswith(":")):
            raise ValueError(message)
        if port is not None and not 1 <= port <= 65535:
            raise ValueError(message)
        if parsed.scheme == "http" and parsed.hostname.lower() not in {"localhost", "127.0.0.1", "::1"}:
            raise ValueError(message)
    except ValueError:
        raise ValueError(message + "; credentials, paths, queries, and fragments are forbidden") from None
    return urlunsplit((parsed.scheme, parsed.netloc, "", "", ""))


def _timeout(value):
    try:
        value = float(value)
    except (TypeError, ValueError):
        raise ValueError("timeout must be between 0.1 and 60 seconds") from None
    if not math.isfinite(value) or not 0.1 <= value <= 60:
        raise ValueError("timeout must be between 0.1 and 60 seconds")
    return value


def _origin(value):
    parsed = urlsplit(value)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname or parsed.username is not None:
        raise CheckFailure("cross-origin redirect refused")
    return parsed.scheme, parsed.hostname.lower(), parsed.port or (443 if parsed.scheme == "https" else 80)


def _local_file(root, relative):
    path = (root / relative).resolve()
    try:
        path.relative_to(root)
    except ValueError:
        raise CheckFailure("source path escapes repository") from None
    if not path.is_file():
        raise CheckFailure("required local source file is missing")
    return path


def _parse_page(body, charset="utf-8"):
    parser = PageParser()
    try:
        parser.feed(body.decode(charset))
        parser.close()
    except (UnicodeError, LookupError, ValueError):
        raise CheckFailure("HTML could not be parsed") from None
    return parser


def _redirect_rules(root):
    """Read the static `_redirects` rules; return [] when the file is absent."""
    path = Path(root) / "_redirects"
    if not path.is_file():
        return []
    rules = []
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        parts = line.split()
        if len(parts) != 3 or not parts[2].isdigit() or int(parts[2]) not in REDIRECT_STATUSES:
            raise CheckFailure("_redirects contains a rule without source, destination and redirect status")
        source, destination, status = parts[0], parts[1], int(parts[2])
        if not re.fullmatch(r"/[A-Za-z0-9_.-]+", source):
            raise CheckFailure("_redirects source must be one static path segment")
        if not re.fullmatch(r"/(?:[A-Za-z0-9_-]+/)*", destination):
            raise CheckFailure("_redirects destination must be a root-relative folder with no query string")
        rules.append((source, destination, status))
    return rules


def _source_inventory(root):
    """Read only sitemap routes and two explicit pages; never walk the repo."""
    sitemap = _local_file(root, "sitemap.xml")
    locations = ET.parse(sitemap).getroot().findall(".//{*}loc")
    if not locations:
        raise CheckFailure("sitemap has no canonical routes")
    routes = {}
    for location in locations:
        value = (location.text or "").strip()
        parsed = urlsplit(value)
        if (parsed.scheme != "https" or not parsed.netloc or parsed.username is not None
                or parsed.query or parsed.fragment or not re.fullmatch(r"/(?:[A-Za-z0-9_-]+/)*", parsed.path)):
            raise CheckFailure("sitemap contains an invalid canonical route")
        validate_base_url(urlunsplit((parsed.scheme, parsed.netloc, "", "", "")))
        if parsed.path in routes:
            raise CheckFailure("sitemap contains duplicate routes")
        routes[parsed.path] = value
    if "/book-trial/" not in routes:
        raise CheckFailure("sitemap is missing the booking route")
    routes.setdefault("/success/", None)
    for extra_success in OPTIONAL_SUCCESS_ROUTES:
        if (root / (extra_success.lstrip("/") + "index.html")).is_file():
            routes.setdefault(extra_success, None)
    routes["/404.html"] = None
    pages = {}
    shared = {}
    for route, canonical in routes.items():
        relative = "404.html" if route == "/404.html" else route.lstrip("/") + "index.html"
        path = _local_file(root, relative)
        parser = _parse_page(path.read_bytes())
        if len(parser.titles) != 1 or not parser.titles[0]:
            raise CheckFailure(f"{route}: local page requires one nonempty title")
        if len(parser.canonicals) > 1 or any(not ref for ref in parser.canonicals):
            raise CheckFailure(f"{route}: local canonical reference is invalid")
        if canonical is not None and parser.canonicals != [canonical]:
            raise CheckFailure(f"{route}: local canonical differs from sitemap")
        assets = parser.shared_assets()
        for asset_path, references in assets.items():
            if len(references) != 1:
                raise CheckFailure(f"{route}: local page requires one reference to {asset_path}")
            reference = references[0]
            parsed = urlsplit(reference)
            versions = parse_qs(parsed.query, keep_blank_values=True)
            if (not reference.startswith("/") or reference.startswith("//") or parsed.scheme or parsed.netloc
                    or parsed.fragment or set(versions) != {"v"} or len(versions["v"]) != 1 or not versions["v"][0]):
                raise CheckFailure(f"{route}: {asset_path} requires a root-relative versioned reference")
            if asset_path in shared and shared[asset_path] != reference:
                raise CheckFailure(f"{route}: local shared asset versions are inconsistent for {asset_path}")
            shared[asset_path] = reference
        if route in BOOKING_ROUTES and (len(parser.form_actions) != 1 or not parser.form_actions[0]):
            raise CheckFailure(f"{route}: local trial-form action is missing or ambiguous")
        if route in BOOKING_ROUTES:
            booking_refs = [ref for ref in parser.references if urlsplit(ref).path == BOOKING_SCRIPT_PATH]
            if booking_refs:
                if len(booking_refs) != 1:
                    raise CheckFailure(f"{route}: expected one reference to {BOOKING_SCRIPT_PATH}")
                ref = booking_refs[0]
                parsed = urlsplit(ref)
                versions = parse_qs(parsed.query, keep_blank_values=True)
                if (not ref.startswith("/") or ref.startswith("//") or parsed.scheme or parsed.netloc
                        or parsed.fragment or set(versions) != {"v"} or len(versions["v"]) != 1 or not versions["v"][0]):
                    raise CheckFailure(f"{route}: {BOOKING_SCRIPT_PATH} requires a root-relative versioned reference")
                if BOOKING_SCRIPT_PATH in shared and shared[BOOKING_SCRIPT_PATH] != ref:
                    raise CheckFailure(f"{route}: local shared asset versions are inconsistent for {BOOKING_SCRIPT_PATH}")
                shared[BOOKING_SCRIPT_PATH] = ref
        pages[route] = parser
    assets = {reference: hashlib.sha256(_local_file(root, path.lstrip("/")).read_bytes()).digest()
              for path, reference in shared.items()}
    return pages, assets


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, response, code, message, headers, new_url):
        return None


def _fetch_in_process(opener, url, origin, timeout, follow=True):
    deadline = time.monotonic() + timeout
    try:
        for hops in range(MAX_REDIRECTS + 1):
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise CheckFailure("request timeout")
            request = Request(url, method="GET", headers={
                "User-Agent": "Tarteel-House-Release-Check/1.0", "Accept-Encoding": "identity",
            })
            try:
                response = opener.open(request, timeout=remaining)
            except HTTPError as error:
                response = error
            with response:
                status = response.getcode()
                if status in REDIRECT_STATUSES and not follow:
                    return status, response.headers, b""
                if status in REDIRECT_STATUSES:
                    if hops == MAX_REDIRECTS:
                        raise CheckFailure("redirect limit exceeded (10 hops)")
                    location = response.headers.get("Location")
                    if not location:
                        raise CheckFailure("redirect has no Location")
                    target = urljoin(url, location)
                    if _origin(target) != origin:
                        raise CheckFailure("cross-origin redirect refused; supply the final site origin")
                    url = target
                    continue
                declared = response.headers.get("Content-Length", "")
                if declared.isdigit() and int(declared) > MAX_RESPONSE_BYTES:
                    raise CheckFailure("response exceeds 2 MiB limit")
                chunks = []
                size = 0
                while True:
                    if time.monotonic() >= deadline:
                        raise CheckFailure("response timeout")
                    chunk = response.read1(min(65536, MAX_RESPONSE_BYTES + 1 - size))
                    if not chunk:
                        break
                    chunks.append(chunk)
                    size += len(chunk)
                    if size > MAX_RESPONSE_BYTES:
                        raise CheckFailure("response exceeds 2 MiB limit")
                return status, response.headers, b"".join(chunks)
    except (TimeoutError, socket.timeout):
        raise CheckFailure("request timeout") from None
    except URLError as error:
        if isinstance(error.reason, (TimeoutError, socket.timeout)):
            raise CheckFailure("request timeout") from None
        raise CheckFailure("network request failed") from None
    except (OSError, ValueError, HTTPException) as error:
        if isinstance(error, CheckFailure):
            raise
        raise CheckFailure("network request failed") from None


def _close_connection(connections, key):
    conn = connections.pop(key, None)
    if conn is not None:
        try:
            conn.close()
        except OSError:
            pass


def _fetch_keepalive(connections, ssl_context, url, origin, timeout, follow=True):
    """Same-origin GET with HTTP/1.1 keep-alive and strict hard deadline."""
    deadline = time.monotonic() + timeout
    headers_to_send = {
        "User-Agent": "Tarteel-House-Release-Check/1.0",
        "Accept-Encoding": "identity",
        "Connection": "keep-alive",
    }
    try:
        for hops in range(MAX_REDIRECTS + 1):
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise CheckFailure("request timeout")
            parsed = urlsplit(url)
            scheme = parsed.scheme.lower()
            host = parsed.hostname
            port = parsed.port or (443 if scheme == "https" else 80)
            key = (scheme, host.lower(), port)
            request_target = (parsed.path or "/") + (f"?{parsed.query}" if parsed.query else "")

            response = None
            conn = None
            for attempt in range(2):
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    raise CheckFailure("request timeout")
                conn = connections.get(key)
                reused = conn is not None
                if conn is None:
                    if scheme == "https":
                        conn = HTTPSConnection(host, port, timeout=remaining, context=ssl_context)
                    else:
                        conn = HTTPConnection(host, port, timeout=remaining)
                    connections[key] = conn
                else:
                    conn.timeout = remaining
                    if conn.sock is not None:
                        conn.sock.settimeout(remaining)
                try:
                    conn.request("GET", request_target, headers=headers_to_send)
                    remaining = deadline - time.monotonic()
                    if remaining <= 0:
                        _close_connection(connections, key)
                        raise CheckFailure("request timeout")
                    if conn.sock is not None:
                        conn.sock.settimeout(remaining)
                    response = conn.getresponse()
                    break
                except (RemoteDisconnected, BrokenPipeError, ConnectionResetError, ConnectionAbortedError, BadStatusLine):
                    _close_connection(connections, key)
                    if reused and attempt == 0:
                        continue
                    raise CheckFailure("network request failed") from None
                except (TimeoutError, socket.timeout):
                    _close_connection(connections, key)
                    raise CheckFailure("request timeout") from None
                except (OSError, ValueError, HTTPException):
                    _close_connection(connections, key)
                    raise CheckFailure("network request failed") from None

            status = response.status
            resp_headers = response.headers
            if status in REDIRECT_STATUSES and not follow:
                _close_connection(connections, key)
                return status, resp_headers, b""
            if status in REDIRECT_STATUSES:
                _close_connection(connections, key)
                if hops == MAX_REDIRECTS:
                    raise CheckFailure("redirect limit exceeded (10 hops)")
                location = resp_headers.get("Location")
                if not location:
                    raise CheckFailure("redirect has no Location")
                target = urljoin(url, location)
                if _origin(target) != origin:
                    raise CheckFailure("cross-origin redirect refused; supply the final site origin")
                url = target
                continue

            declared = resp_headers.get("Content-Length", "")
            if declared.isdigit() and int(declared) > MAX_RESPONSE_BYTES:
                _close_connection(connections, key)
                raise CheckFailure("response exceeds 2 MiB limit")

            chunks = []
            size = 0
            try:
                while True:
                    remaining = deadline - time.monotonic()
                    if remaining <= 0:
                        _close_connection(connections, key)
                        raise CheckFailure("response timeout")
                    if conn.sock is not None:
                        conn.sock.settimeout(remaining)
                    chunk = response.read1(min(65536, MAX_RESPONSE_BYTES + 1 - size))
                    if not chunk:
                        break
                    chunks.append(chunk)
                    size += len(chunk)
                    if size > MAX_RESPONSE_BYTES:
                        _close_connection(connections, key)
                        raise CheckFailure("response exceeds 2 MiB limit")
            except (TimeoutError, socket.timeout):
                _close_connection(connections, key)
                raise CheckFailure("response timeout") from None
            except CheckFailure:
                _close_connection(connections, key)
                raise
            except (OSError, ValueError, HTTPException):
                _close_connection(connections, key)
                raise CheckFailure("network request failed") from None

            if response.will_close:
                _close_connection(connections, key)
            return status, resp_headers, b"".join(chunks)
    except CheckFailure:
        raise
    except (TimeoutError, socket.timeout):
        raise CheckFailure("request timeout") from None
    except (OSError, ValueError, HTTPException):
        raise CheckFailure("network request failed") from None


class _WorkerProcess:
    """Reusable killable subprocess bounding DNS, headers, redirects, and body reads."""

    def __init__(self):
        self.proc = subprocess.Popen(
            [sys.executable, str(Path(__file__).resolve()), "--_fetch-worker-loop"],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            bufsize=0,
        )
        self._buf = bytearray()
        self.alive = True

    def kill(self):
        self.alive = False
        if self.proc.poll() is None:
            try:
                self.proc.kill()
            except OSError:
                pass
        for stream in (self.proc.stdin, self.proc.stdout):
            if stream is not None:
                try:
                    stream.close()
                except OSError:
                    pass
        try:
            self.proc.wait(timeout=1)
        except (OSError, subprocess.TimeoutExpired):
            pass

    def close(self):
        self.alive = False
        if self.proc.stdin is not None:
            try:
                self.proc.stdin.close()
            except OSError:
                pass
        if self.proc.stdout is not None:
            try:
                self.proc.stdout.close()
            except OSError:
                pass
        try:
            self.proc.wait(timeout=0.5)
        except (OSError, subprocess.TimeoutExpired):
            self.kill()

    def fetch(self, url, timeout, follow, deadline):
        if not self.alive or self.proc.poll() is not None:
            self.kill()
            raise CheckFailure("network request failed")
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            self.kill()
            raise CheckFailure("request timeout")
        req_line = json.dumps(
            {"url": url, "timeout": max(0.1, min(60.0, remaining)), "follow": bool(follow)},
            separators=(",", ":"),
        ).encode("utf-8") + b"\n"
        try:
            self.proc.stdin.write(req_line)
            self.proc.stdin.flush()
        except OSError:
            self.kill()
            raise CheckFailure("network request failed") from None

        fd = self.proc.stdout.fileno()
        while True:
            newline = self._buf.find(b"\n")
            if newline != -1:
                line = bytes(self._buf[:newline])
                del self._buf[:newline + 1]
                return line
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                self.kill()
                raise CheckFailure("request timeout")
            ready, _, _ = select.select([fd], [], [], remaining)
            if not ready:
                self.kill()
                raise CheckFailure("request timeout")
            try:
                chunk = os.read(fd, 65536)
            except OSError:
                self.kill()
                raise CheckFailure("network request failed") from None
            if not chunk:
                self.kill()
                raise CheckFailure("network request failed")
            self._buf.extend(chunk)


_POOL_LOCK = threading.Lock()
_IDLE_WORKERS: list[_WorkerProcess] = []


def _acquire_worker():
    with _POOL_LOCK:
        while _IDLE_WORKERS:
            worker = _IDLE_WORKERS.pop()
            if worker.alive and worker.proc.poll() is None:
                return worker
            worker.kill()
    try:
        return _WorkerProcess()
    except OSError:
        raise CheckFailure("network request failed") from None


def _release_worker(worker):
    if not worker.alive or worker.proc.poll() is not None:
        worker.kill()
        return
    with _POOL_LOCK:
        if len(_IDLE_WORKERS) < MAX_WORKERS:
            _IDLE_WORKERS.append(worker)
            return
    worker.close()


def _shutdown_workers():
    with _POOL_LOCK:
        workers = list(_IDLE_WORKERS)
        _IDLE_WORKERS.clear()
    for worker in workers:
        worker.close()


atexit.register(_shutdown_workers)


def _fetch(opener, url, origin, timeout, follow=True):
    """Bound DNS, headers, redirects and body reads with a reusable killable worker.

    A socket's inactivity timeout cannot bound trickled headers. Each worker is
    a reusable Python subprocess with HTTP/1.1 keep-alive; if a request exceeds
    its hard deadline, the worker process is immediately killed and reaped.
    """
    if _origin(url) != origin:
        raise CheckFailure("cross-origin redirect refused")
    deadline = time.monotonic() + timeout
    worker = _acquire_worker()
    try:
        raw_line = worker.fetch(url, timeout, follow, deadline)
    except CheckFailure:
        worker.kill()
        raise
    _release_worker(worker)
    try:
        payload = json.loads(raw_line)
        if "error" in payload:
            raise CheckFailure(payload["error"])
        body = base64.b64decode(payload["body"], validate=True)
        if len(body) > MAX_RESPONSE_BYTES:
            raise CheckFailure("response exceeds 2 MiB limit")
        headers = Message()
        headers["Content-Type"] = payload["content_type"]
        if payload.get("location"):
            headers["Location"] = payload["location"]
        return payload["status"], headers, body
    except CheckFailure:
        raise
    except (ValueError, KeyError, TypeError):
        raise CheckFailure("network request failed") from None


def _fetch_worker_loop():
    """Persistent worker loop reading NDJSON GET requests from stdin."""
    connections = {}
    ssl_context = ssl.create_default_context()
    try:
        for raw_line in sys.stdin:
            line = raw_line.strip()
            if not line:
                continue
            try:
                req = json.loads(line)
                url = req["url"]
                timeout = _timeout(req["timeout"])
                follow = bool(req.get("follow", True))
                parsed = urlsplit(url)
                validate_base_url(urlunsplit((parsed.scheme, parsed.netloc, "", "", "")))
                status, headers, body = _fetch_keepalive(
                    connections, ssl_context, url, _origin(url), timeout, follow=follow
                )
                payload = {
                    "status": status,
                    "content_type": headers.get("Content-Type", "text/plain"),
                    "body": base64.b64encode(body).decode("ascii"),
                }
                if not follow and status in REDIRECT_STATUSES:
                    payload["location"] = headers.get("Location", "")
            except CheckFailure as error:
                payload = {"error": str(error)}
            except Exception:
                payload = {"error": "network request failed"}
            sys.stdout.write(json.dumps(payload, separators=(",", ":")) + "\n")
            sys.stdout.flush()
    finally:
        for key in list(connections):
            _close_connection(connections, key)
    return 0


def _fetch_worker(argv):
    """Single-shot pipe protocol retained for compatibility."""
    try:
        if len(argv) not in (2, 3) or (len(argv) == 3 and argv[2] != "first-hop"):
            raise CheckFailure("network request failed")
        url, raw_timeout = argv[:2]
        follow = len(argv) == 2
        parsed = urlsplit(url)
        validate_base_url(urlunsplit((parsed.scheme, parsed.netloc, "", "", "")))
        timeout = _timeout(raw_timeout)
        opener = build_opener(ProxyHandler({}), _NoRedirect())
        status, headers, body = _fetch_in_process(opener, url, _origin(url), timeout, follow=follow)
        payload = {"status": status, "content_type": headers.get("Content-Type", "text/plain"),
                   "body": base64.b64encode(body).decode("ascii")}
        if not follow and status in REDIRECT_STATUSES:
            payload["location"] = headers.get("Location", "")
    except CheckFailure as error:
        payload = {"error": str(error)}
    except Exception:
        payload = {"error": "network request failed"}
    print(json.dumps(payload))
    return 0


def _check_page(result, label, response, expected, statuses, booking=False):
    status, headers, body = response
    if status not in statuses:
        result.errors.append(f"{label}: HTTP {status}; expected " + "/".join(str(value) for value in sorted(statuses)))
        return
    if headers.get_content_type() not in HTML_TYPES:
        result.errors.append(f"{label}: Content-Type must be HTML")
        return
    try:
        served = _parse_page(body, headers.get_content_charset() or "utf-8")
    except CheckFailure as error:
        result.errors.append(f"{label}: {error}")
        return
    if served.titles != expected.titles:
        result.errors.append(f"{label}: title differs from local source")
    if served.canonicals != expected.canonicals:
        result.errors.append(f"{label}: canonical references differ from local source")
    expected_assets, served_assets = expected.shared_assets(), served.shared_assets()
    for path in ASSET_PATHS:
        if served_assets[path] != expected_assets[path]:
            result.errors.append(f"{label}: shared asset reference differs for {path}")
    if booking and served.form_actions != expected.form_actions:
        result.errors.append(f"{label}: trial-form action differs from local source")
    if booking:
        expected_booking_js = [ref for ref in expected.references if urlsplit(ref).path == BOOKING_SCRIPT_PATH]
        served_booking_js = [ref for ref in served.references if urlsplit(ref).path == BOOKING_SCRIPT_PATH]
        if served_booking_js != expected_booking_js:
            result.errors.append(f"{label}: shared asset reference differs for {BOOKING_SCRIPT_PATH}")


def verify_release(base_url, root=ROOT, timeout=10):
    """Return counts and safe failures; this function never submits a form."""
    result = VerificationResult()
    try:
        base_url = validate_base_url(base_url)
        timeout = _timeout(timeout)
    except ValueError as error:
        result.errors.append(f"configuration: {error}")
        return result
    try:
        pages, assets = _source_inventory(Path(root).resolve())
        redirects = _redirect_rules(Path(root).resolve())
    except (OSError, ValueError, ET.ParseError) as error:
        detail = str(error) if isinstance(error, CheckFailure) else "local sources could not be read or parsed"
        result.errors.append(f"source inventory: {detail}")
        return result
    # No cookie handler, JavaScript engine, proxy, or automatic redirect handler.
    opener = build_opener(ProxyHandler({}), _NoRedirect())
    origin = _origin(base_url)

    tasks = []
    for route, expected in pages.items():
        result.checked_pages += 1
        tasks.append(("page", route, base_url + route, True, expected))
    for reference, expected_hash in assets.items():
        result.checked_assets += 1
        tasks.append(("asset", reference, base_url + reference, True, expected_hash))
    for source, destination, expected_status in redirects:
        result.checked_redirects += 1
        tasks.append(("redirect", source, f"{base_url}{source}?{REDIRECT_PROBE_QUERY}", False, (destination, expected_status)))
    result.checked_not_found = True
    tasks.append(("not_found", NOT_FOUND_ROUTE, base_url + NOT_FOUND_ROUTE, True, pages["/404.html"]))

    def run_task(task):
        _, _, url, follow, _ = task
        try:
            return _fetch(opener, url, origin, timeout, follow=follow), None
        except CheckFailure as error:
            return None, error

    is_loopback = origin[1] in {"127.0.0.1", "localhost", "::1"}
    worker_count = 1 if is_loopback else min(MAX_WORKERS, max(1, len(tasks)))
    if worker_count > 1:
        with ThreadPoolExecutor(max_workers=worker_count) as executor:
            outcomes = list(executor.map(run_task, tasks))
    else:
        outcomes = [run_task(task) for task in tasks]

    for (kind, key, _, _, expected_data), (response, error) in zip(tasks, outcomes):
        if kind == "page":
            label = f"page {key}"
            if error is not None:
                result.errors.append(f"{label}: {error}")
            else:
                _check_page(result, label, response, expected_data,
                            {200, 404} if key == "/404.html" else {200},
                            booking=key in BOOKING_ROUTES)
        elif kind == "asset":
            label = f"asset {urlsplit(key).path}"
            if error is not None:
                result.errors.append(f"{label}: {error}")
                continue
            status, headers, body = response
            if status != 200:
                result.errors.append(f"{label}: HTTP {status}; expected 200")
                continue
            types = {"text/css"} if urlsplit(key).path.endswith(".css") else JAVASCRIPT_TYPES
            if headers.get_content_type() not in types:
                result.errors.append(f"{label}: Content-Type does not match CSS/JavaScript")
            if hashlib.sha256(body).digest() != expected_data:
                result.errors.append(f"{label}: SHA-256 bytes differ from local source")
        elif kind == "redirect":
            destination, expected_status = expected_data
            label = f"redirect {key}"
            if error is not None:
                result.errors.append(f"{label}: {error}")
                continue
            status, headers, _ = response
            if status != expected_status:
                result.errors.append(f"{label}: HTTP {status}; expected {expected_status} to {destination}")
                continue
            target = urlsplit(urljoin(base_url + key, headers.get("Location", "")))
            if _origin(urlunsplit((target.scheme, target.netloc, "", "", ""))) != origin:
                result.errors.append(f"{label}: redirect leaves the site origin")
            elif target.path != destination:
                result.errors.append(f"{label}: redirects to {target.path}; expected {destination}")
            elif target.query != REDIRECT_PROBE_QUERY:
                result.errors.append(f"{label}: query string is not kept")
        elif kind == "not_found":
            label = f"missing route {NOT_FOUND_ROUTE}"
            if error is not None:
                result.errors.append(f"{label}: {error}")
            else:
                _check_page(result, label, response, expected_data, {404})
    return result


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="Read-only GET release checks against an explicit site origin.",
        epilog=("Checks sitemap pages plus /success/ and /404.html, HTTP status, HTML titles/canonical links, "
                "four versioned shared references and asset SHA-256 bytes, booking form action, a branded 404, "
                "and one hop of each _redirects rule with a marker query string. "
                "No JavaScript, cookies, form submissions, POST, or external form/SDK requests. "
                "This is not complete content or rendering proof. Same-origin redirects: at most 10 hops; "
                "responses: at most 2 MiB. A failed HTTP/network check is not a website outage diagnosis."),
    )
    parser.add_argument("--base-url", required=True, help="HTTPS site origin, or HTTP loopback origin; no default")
    parser.add_argument("--root", type=Path, default=ROOT, help="Local source root (defaults to this script's repository)")
    parser.add_argument("--timeout", type=float, default=10,
                        help="Hard deadline per GET including redirects/startup, seconds (0.1–60; default 10)")
    args = parser.parse_args(argv)
    try:
        result = verify_release(args.base_url, root=args.root, timeout=args.timeout)
    finally:
        _shutdown_workers()
    state = "FAIL" if result.errors else "PASS"
    print(f"{state}: {result.checked_pages} public pages, {result.checked_assets} shared assets, "
          f"{int(result.checked_not_found)} missing route, {result.checked_redirects} redirects; "
          f"{len(result.errors)} failed checks")
    for error in result.errors:
        print(f"FAIL {error}")
    return 1 if result.errors else 0


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--_fetch-worker-loop":
        raise SystemExit(_fetch_worker_loop())
    if len(sys.argv) > 1 and sys.argv[1] == "--_fetch-worker":
        raise SystemExit(_fetch_worker(sys.argv[2:]))
    raise SystemExit(main())
