import gzip
import html
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = BASE_DIR / "public"
CACHE_DIR = BASE_DIR / "cache"
CONFIG_PATH = BASE_DIR / "config.local.json"
CACHE_DIR.mkdir(parents=True, exist_ok=True)

BROWSER_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
APP_UA = "Xiaoyuzhou/2.75.0 (build:1576; iOS 18.1.0)"
DEFAULT_HOST = os.environ.get("XYZ_HOST", "127.0.0.1")
DEFAULT_PORT = int(os.environ.get("XYZ_PORT", "8765"))


def load_config() -> dict:
    if CONFIG_PATH.exists():
        try:
            data = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                if not data.get("deviceId"):
                    data["deviceId"] = str(uuid.uuid4()).upper()
                return data
        except Exception:
            pass
    return {"deviceId": str(uuid.uuid4()).upper()}


def save_config(cfg: dict) -> None:
    if not cfg.get("deviceId"):
        cfg["deviceId"] = str(uuid.uuid4()).upper()
    CONFIG_PATH.write_text(
        json.dumps(cfg, ensure_ascii=False, indent=2), encoding="utf-8"
    )


def mask_token(token: str) -> str:
    if not token:
        return ""
    if len(token) <= 12:
        return token[:3] + "..." + token[-2:]
    return token[:6] + "..." + token[-6:]


def extract_eid(text: str) -> str:
    text = (text or "").strip()
    m = re.search(r"/episode/([a-fA-F0-9]{24})", text)
    if m:
        return m.group(1)
    m2 = re.search(r"\b([a-fA-F0-9]{24})\b", text)
    if m2:
        return m2.group(1)
    return ""


def strip_html(raw: str) -> str:
    if not raw:
        return ""
    s = re.sub(r"<\s*br\s*/?>", "\n", raw, flags=re.I)
    s = re.sub(r"</\s*(p|div|li|h[1-6])\s*>", "\n", s, flags=re.I)
    s = re.sub(r"<[^>]+>", "", s)
    s = html.unescape(s)
    lines = [line.strip() for line in s.splitlines()]
    return "\n".join([line for line in lines if line]).strip()


def http_request(
    url: str,
    method: str = "GET",
    headers: dict | None = None,
    json_body: dict | None = None,
    timeout: int = 25,
) -> tuple[int, dict, bytes]:
    req_headers = {"Accept-Encoding": "gzip"}
    if headers:
        req_headers.update(headers)
    data = None
    if json_body is not None:
        data = json.dumps(json_body, ensure_ascii=False).encode("utf-8")
        req_headers.setdefault("Content-Type", "application/json; charset=utf-8")

    req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read()
            if resp.headers.get("Content-Encoding", "").lower() == "gzip" or raw[:2] == b"\x1f\x8b":
                try:
                    raw = gzip.decompress(raw)
                except Exception:
                    pass
            resp_headers = {k.lower(): v for k, v in resp.headers.items()}
            return resp.status, resp_headers, raw
    except urllib.error.HTTPError as e:
        raw = e.read()
        if (e.headers and e.headers.get("Content-Encoding", "").lower() == "gzip") or raw[:2] == b"\x1f\x8b":
            try:
                raw = gzip.decompress(raw)
            except Exception:
                pass
        resp_headers = {k.lower(): v for k, v in (e.headers.items() if e.headers else [])}
        return e.code, resp_headers, raw


def build_api_headers(cfg: dict, include_access: bool = True, include_refresh: bool = False) -> dict:
    headers = {
        "User-Agent": APP_UA,
        "Accept": "application/json, text/plain, */*",
        "Accept-Language": "zh-CN,zh;q=0.9",
        "x-jike-device-id": cfg.get("deviceId") or str(uuid.uuid4()).upper(),
        "x-jike-app-version": "2.75.0",
        "ApplicationId": "app.podcast.cosmos",
        "App-Version": "2.75.0",
        "OS": "ios",
    }
    if include_access and cfg.get("accessToken"):
        headers["x-jike-access-token"] = cfg["accessToken"].strip()
    if include_refresh and cfg.get("refreshToken"):
        headers["x-jike-refresh-token"] = cfg["refreshToken"].strip()
    return headers


def try_parse_json(raw: bytes):
    text = raw.decode("utf-8", errors="replace").strip()
    if not text:
        return None, ""
    try:
        return json.loads(text), text
    except Exception:
        return None, text


def refresh_tokens(cfg: dict, persist: bool = True) -> tuple[bool, dict, str]:
    refresh_token = (cfg.get("refreshToken") or "").strip()
    if not refresh_token:
        return False, cfg, "未配置 x-jike-refresh-token"

    attempts = [
        ("POST", "https://api.xiaoyuzhoufm.com/app_auth_tokens.refresh"),
        ("GET", "https://api.xiaoyuzhoufm.com/app_auth_tokens.refresh"),
        ("POST", "https://web-api.xiaoyuzhoufm.com/app_auth_tokens.refresh"),
    ]
    last_detail = ""
    for method, url in attempts:
        headers = build_api_headers(cfg, include_access=True, include_refresh=True)
        status, resp_headers, raw = http_request(
            url,
            method=method,
            headers=headers,
            json_body={} if method == "POST" else None,
        )
        parsed, text = try_parse_json(raw)
        new_access = resp_headers.get("x-jike-access-token", "").strip()
        new_refresh = resp_headers.get("x-jike-refresh-token", "").strip()
        if isinstance(parsed, dict):
            new_access = new_access or str(
                parsed.get("x-jike-access-token")
                or parsed.get("accessToken")
                or (parsed.get("data") or {}).get("x-jike-access-token", "")
                or ""
            ).strip()
            new_refresh = new_refresh or str(
                parsed.get("x-jike-refresh-token")
                or parsed.get("refreshToken")
                or (parsed.get("data") or {}).get("x-jike-refresh-token", "")
                or ""
            ).strip()
        if status == 200 and (new_access or new_refresh):
            if new_access:
                cfg["accessToken"] = new_access
            if new_refresh:
                cfg["refreshToken"] = new_refresh
            cfg["updatedAt"] = int(time.time())
            if persist:
                save_config(cfg)
            return True, cfg, f"Token 刷新成功 ({method} {urllib.parse.urlparse(url).netloc})"
        last_detail = f"{method} {url} -> HTTP {status}: {text[:240]}"

    return False, cfg, f"Token 刷新失败：{last_detail}"


def resolve_episode(url_or_eid: str) -> dict:
    eid = extract_eid(url_or_eid)
    if not eid:
        raise ValueError("无法识别小宇宙单集 ID，请粘贴小宇宙单集链接或 App 分享文字")

    page_url = f"https://www.xiaoyuzhoufm.com/episode/{eid}"
    status, _, raw = http_request(
        page_url,
        method="GET",
        headers={
            "User-Agent": BROWSER_UA,
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
        },
    )
    if status != 200:
        raise RuntimeError(f"抓取单集页面失败，HTTP {status}")

    page_html = raw.decode("utf-8", errors="replace")
    m = re.search(
        r'<script id="__NEXT_DATA__" type="application/json">(.*?)</script>',
        page_html,
        re.S,
    )
    if not m:
        raise RuntimeError("页面中未找到 __NEXT_DATA__，可能单集不存在")

    next_data = json.loads(m.group(1))
    page_props = next_data.get("props", {}).get("pageProps", {})
    ep = page_props.get("episode")
    if not isinstance(ep, dict):
        raise RuntimeError("页面数据中未找到 episode 详情")

    podcast = ep.get("podcast") or {}
    media = ep.get("media") or {}
    enclosure = ep.get("enclosure") or {}
    audio_url = (media.get("source") or {}).get("url") or enclosure.get("url") or ""
    transcript_obj = ep.get("transcript") or {}
    transcript_media_id = (
        ep.get("transcriptMediaId")
        or (transcript_obj.get("mediaId") if isinstance(transcript_obj, dict) else "")
        or ep.get("mediaKey")
        or media.get("id")
        or ""
    )

    comments_out = []
    for c in (page_props.get("comments") or [])[:15]:
        if not isinstance(c, dict):
            continue
        author = c.get("author") or {}
        comments_out.append(
            {
                "id": c.get("id", ""),
                "author": author.get("nickname", "听友"),
                "ipLoc": c.get("ipLoc", ""),
                "likeCount": c.get("likeCount", 0),
                "text": c.get("text", ""),
                "createdAt": c.get("createdAt", ""),
            }
        )

    episode_info = {
        "eid": ep.get("eid") or eid,
        "pid": ep.get("pid") or podcast.get("pid", ""),
        "pageUrl": page_url,
        "title": ep.get("title", ""),
        "podcastTitle": podcast.get("title", ""),
        "podcastAuthor": podcast.get("author", ""),
        "podcastBrief": podcast.get("brief", ""),
        "episodeCover": (ep.get("image") or {}).get("middlePicUrl")
        or (ep.get("image") or {}).get("picUrl")
        or (podcast.get("image") or {}).get("middlePicUrl")
        or (podcast.get("image") or {}).get("picUrl")
        or "",
        "podcastCover": (podcast.get("image") or {}).get("smallPicUrl")
        or (podcast.get("image") or {}).get("picUrl")
        or "",
        "duration": ep.get("duration", 0),
        "pubDate": ep.get("pubDate", ""),
        "payType": ep.get("payType", ""),
        "playCount": ep.get("playCount", 0),
        "clapCount": ep.get("clapCount", 0),
        "commentCount": ep.get("commentCount", 0),
        "favoriteCount": ep.get("favoriteCount", 0),
        "description": ep.get("description", ""),
        "shownotesText": strip_html(ep.get("shownotes", "") or ep.get("description", "")),
        "audioUrl": audio_url,
        "audioSize": media.get("size", 0),
        "isTranscriptEnabled": bool(ep.get("isTranscriptEnabled")),
        "transcriptMediaId": transcript_media_id,
        "comments": comments_out,
        "cachedAt": int(time.time()),
    }

    (CACHE_DIR / f"{eid}_meta.json").write_text(
        json.dumps(episode_info, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    cached_transcript_path = CACHE_DIR / f"{eid}_transcript.json"
    if cached_transcript_path.exists():
        try:
            ct = json.loads(cached_transcript_path.read_text(encoding="utf-8"))
            segs = ct.get("segments") or []
            if segs and not (len(segs) == 1 and str(segs[0].get("text", "")).startswith("http")):
                episode_info["cachedTranscript"] = ct
        except Exception:
            pass

    return episode_info


def to_ms(val) -> int:
    if val is None:
        return 0
    if isinstance(val, (int, float)):
        return int(val)
    s = str(val).strip()
    if not s:
        return 0
    if s.isdigit():
        return int(s)
    m = re.match(r"^(?:(\d+):)?(\d+):(\d+)(?:[.,](\d+))?$", s)
    if m:
        h = int(m.group(1) or 0)
        mins = int(m.group(2))
        secs = int(m.group(3))
        frac = m.group(4) or "0"
        ms = int(frac.ljust(3, "0")[:3])
        return ((h * 3600 + mins * 60 + secs) * 1000) + ms
    try:
        return int(float(s))
    except Exception:
        return 0


def format_ts(ms: int) -> str:
    total_sec = max(0, int(ms // 1000))
    h, rem = divmod(total_sec, 3600)
    m, s = divmod(rem, 60)
    if h > 0:
        return f"{h:02d}:{m:02d}:{s:02d}"
    return f"{m:02d}:{s:02d}"


def parse_srt_or_vtt(text: str) -> list[dict]:
    segments = []
    blocks = re.split(r"\r?\n\r?\n+", text.strip())
    for block in blocks:
        lines = [l.strip() for l in block.splitlines() if l.strip()]
        if not lines or lines[0].upper().startswith("WEBVTT"):
            continue
        ts_idx = next((i for i, l in enumerate(lines) if "-->" in l), -1)
        if ts_idx == -1:
            continue
        parts = lines[ts_idx].split("-->")
        start_ms = to_ms(parts[0].strip().split()[0])
        end_ms = to_ms(parts[1].strip().split()[0]) if len(parts) > 1 else start_ms
        body = " ".join(lines[ts_idx + 1 :]).strip()
        if body:
            segments.append({"startMs": start_ms, "endMs": end_ms, "speaker": "", "text": body})
    return segments


def find_remote_url(obj, depth=0) -> str:
    if depth > 6 or obj is None:
        return ""
    if isinstance(obj, str):
        return obj.strip() if re.match(r"^https?://", obj.strip()) else ""
    if isinstance(obj, dict):
        for k in ("transcriptUrl", "subtitleUrl", "url", "fileUrl", "downloadUrl", "cdnUrl", "mediaUrl"):
            v = obj.get(k)
            if isinstance(v, str) and re.match(r"^https?://", v.strip()):
                return v.strip()
        for k, v in obj.items():
            if any(w in k.lower() for w in ("transcript", "subtitle", "data", "file", "source", "media", "result")):
                found = find_remote_url(v, depth + 1)
                if found:
                    return found
    elif isinstance(obj, list):
        for item in obj[:5]:
            found = find_remote_url(item, depth + 1)
            if found:
                return found
    return ""


def normalize_segment_item(item: dict) -> dict | None:
    if not isinstance(item, dict):
        return None
    text = (
        item.get("text")
        or item.get("content")
        or item.get("transcript")
        or item.get("sentence")
        or item.get("word")
        or ""
    )
    if isinstance(text, list):
        text = "".join(
            str(x.get("text", x.get("word", "")) if isinstance(x, dict) else x)
            for x in text
        )
    text = str(text).strip()
    if not text:
        for subkey in ("words", "sentences", "items", "tokens"):
            sub = item.get(subkey)
            if isinstance(sub, list) and sub:
                joined = "".join(
                    str(x.get("text", x.get("word", x.get("content", ""))) if isinstance(x, dict) else x)
                    for x in sub
                ).strip()
                if joined:
                    text = joined
                    break
    if not text or re.match(r"^https?://", text):
        return None

    start_raw = next(
        (item[k] for k in ("startMs", "startTime", "start", "beginTime", "begin_time", "start_time", "offset", "bg", "from") if k in item and item[k] is not None),
        None,
    )
    end_raw = next(
        (item[k] for k in ("endMs", "endTime", "end", "end_time", "ed", "to") if k in item and item[k] is not None),
        None,
    )
    speaker = next(
        (str(item[k]).strip() for k in ("speakerName", "speaker", "speakerId", "speaker_id", "role", "spk") if item.get(k) is not None and str(item.get(k)).strip() != ""),
        "",
    )
    start_ms = to_ms(start_raw)
    end_ms = to_ms(end_raw) if end_raw is not None else start_ms
    return {"startMs": start_ms, "endMs": end_ms, "speaker": speaker, "text": text}


def extract_segments_from_obj(obj, depth=0) -> list[dict]:
    if depth > 8 or obj is None:
        return []
    if isinstance(obj, str):
        s = obj.strip()
        if re.match(r"^https?://", s):
            return []
        if "-->" in s:
            return parse_srt_or_vtt(s)
        try:
            return extract_segments_from_obj(json.loads(s), depth + 1)
        except Exception:
            return [{"startMs": 0, "endMs": 0, "speaker": "", "text": s}] if len(s) > 40 else []
    if isinstance(obj, list):
        if not obj:
            return []
        if all(isinstance(x, dict) for x in obj[:5]):
            segs = [norm for x in obj if (norm := normalize_segment_item(x))]
            if segs:
                return segs
        for x in obj:
            found = extract_segments_from_obj(x, depth + 1)
            if found:
                return found
        return []
    if isinstance(obj, dict):
        list_keys = (
            "utterances", "sentences", "segments", "paragraphs", "lines",
            "items", "subtitles", "captions", "transcripts", "results",
            "list", "data", "transcript", "content",
        )
        for k in list_keys:
            if k in obj and obj[k] is not None:
                found = extract_segments_from_obj(obj[k], depth + 1)
                if found:
                    return found
        for k, v in obj.items():
            if k not in list_keys:
                found = extract_segments_from_obj(v, depth + 1)
                if found:
                    return found
    return []


def maybe_scale_seconds_to_ms(segments: list[dict], episode_duration_sec: int) -> list[dict]:
    if not segments:
        return segments
    max_start = max((s.get("startMs", 0) for s in segments), default=0)
    if episode_duration_sec > 60 and 0 < max_start <= episode_duration_sec + 120:
        for s in segments:
            s["startMs"] = int(s["startMs"] * 1000)
            s["endMs"] = int(s["endMs"] * 1000)
    return segments


def build_markdown(
    meta: dict,
    segments: list[dict],
    include_ai_prompt: bool = False,
    include_comments: bool = False,
) -> str:
    title = meta.get("title") or meta.get("eid") or "未知单集"
    podcast = meta.get("podcastTitle") or ""
    author = meta.get("podcastAuthor") or ""
    duration_sec = int(meta.get("duration") or 0)
    dur_str = format_ts(duration_sec * 1000) if duration_sec else ""
    page_url = meta.get("pageUrl") or ""
    shownotes = (meta.get("shownotesText") or "").strip()

    lines = []
    if include_ai_prompt:
        lines.extend(
            [
                "以下是一期播客的完整元数据与逐字稿，请先仔细阅读并记住其中的核心论点、案例与细节，随后我会就这期播客的内容与你展开深度讨论。阅读完后先给我一份简明的结构化提纲，再问我想从哪个观点开始聊。",
                "",
                "---",
                "",
            ]
        )

    lines.append(f"# {title}")
    lines.append("")
    if podcast:
        lines.append(f"- **播客**：{podcast}" + (f"（{author}）" if author else ""))
    if dur_str:
        lines.append(f"- **时长**：{dur_str}")
    if meta.get("pubDate"):
        lines.append(f"- **发布时间**：{meta['pubDate'][:10]}")
    if page_url:
        lines.append(f"- **单集链接**：{page_url}")
    lines.append("")

    if shownotes:
        lines.extend(["## Shownotes / 节目简介", "", shownotes, ""])

    if include_comments and meta.get("comments"):
        lines.extend(["## 精选听众热评", ""])
        for c in meta["comments"][:8]:
            txt = re.sub(r"\s+", " ", str(c.get("text", ""))).strip()
            lines.append(f"- **{c.get('author', '听友')}**（👍 {c.get('likeCount', 0)}）：{txt}")
        lines.append("")

    lines.extend(["## 完整逐字稿", ""])

    if segments:
        para_texts = []
        para_start = segments[0]["startMs"]
        para_speaker = segments[0].get("speaker", "")

        def flush_para():
            if not para_texts:
                return
            ts = format_ts(para_start)
            spk = f" **{para_speaker}**：" if para_speaker else " "
            lines.extend([f"**[{ts}]**{spk}{''.join(para_texts)}", ""])

        for seg in segments:
            spk = seg.get("speaker", "")
            start_ms = seg.get("startMs", 0)
            txt = seg.get("text", "").strip()
            if not txt:
                continue
            speaker_changed = spk != para_speaker
            cur_len = sum(len(x) for x in para_texts)
            time_gap = (start_ms - para_start) >= 90_000 and cur_len >= 120
            too_long = cur_len >= 420
            if para_texts and (speaker_changed or time_gap or too_long):
                flush_para()
                para_texts = []
                para_start = start_ms
                para_speaker = spk
            if not para_texts:
                para_start = start_ms
                para_speaker = spk
            if para_texts and re.search(r"[A-Za-z0-9]$", para_texts[-1]) and re.match(r"^[A-Za-z0-9]", txt):
                para_texts.append(" " + txt)
            else:
                para_texts.append(txt)
        flush_para()

    return "\n".join(lines).strip() + "\n"


def fetch_official_transcript(
    eid: str,
    media_id: str,
    auth_cfg: dict,
    persist_tokens: bool = True,
    force_refresh: bool = False,
) -> dict:
    meta_path = CACHE_DIR / f"{eid}_meta.json"
    meta = {}
    if meta_path.exists():
        try:
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
        except Exception:
            meta = {}
    if not meta or not meta.get("transcriptMediaId"):
        meta = resolve_episode(eid)
    if not media_id:
        media_id = meta.get("transcriptMediaId", "")

    cache_path = CACHE_DIR / f"{eid}_transcript.json"
    if not force_refresh and cache_path.exists():
        try:
            cached = json.loads(cache_path.read_text(encoding="utf-8"))
            segs = cached.get("segments") or []
            if segs and not (len(segs) == 1 and str(segs[0].get("text", "")).startswith("http")):
                cached["fromCache"] = True
                if not cached.get("markdownWithPromptAndComments"):
                    cached["markdownWithPromptAndComments"] = build_markdown(
                        meta, segs, include_ai_prompt=True, include_comments=True
                    )
                return cached
        except Exception:
            pass

    cfg = dict(auth_cfg)
    if not cfg.get("accessToken") and not cfg.get("refreshToken"):
        return {
            "ok": False,
            "error": "尚未配置登录凭证。请先点击右上角「配置凭证」填入你的 Token。",
            "needsAuth": True,
        }

    trace = []
    rotated = None
    if not cfg.get("accessToken") and cfg.get("refreshToken"):
        ok_ref, cfg, ref_msg = refresh_tokens(cfg, persist=persist_tokens)
        trace.append(ref_msg)
        if not ok_ref:
            return {"ok": False, "error": ref_msg, "needsAuth": True, "trace": trace}
        rotated = {"accessToken": cfg.get("accessToken", ""), "refreshToken": cfg.get("refreshToken", "")}

    url = "https://api.xiaoyuzhoufm.com/v1/episode-transcript/get"
    payloads = []
    if eid and media_id:
        payloads.append({"eid": eid, "mediaId": media_id})
    if eid:
        payloads.append({"eid": eid})
    if media_id:
        payloads.append({"mediaId": media_id})

    def call_with_payload(body: dict):
        headers = build_api_headers(cfg, include_access=True, include_refresh=False)
        status, _, raw = http_request(url, method="POST", headers=headers, json_body=body)
        parsed, text = try_parse_json(raw)
        return status, parsed, text

    retried = False
    final_status, final_parsed, final_text = 0, None, ""

    for payload in payloads:
        status, parsed, text = call_with_payload(payload)
        trace.append(f"POST {payload} -> HTTP {status}")
        if status == 401 and cfg.get("refreshToken") and not retried:
            retried = True
            ok_ref, cfg, ref_msg = refresh_tokens(cfg, persist=persist_tokens)
            trace.append(ref_msg)
            if ok_ref:
                rotated = {"accessToken": cfg.get("accessToken", ""), "refreshToken": cfg.get("refreshToken", "")}
                status, parsed, text = call_with_payload(payload)
                trace.append(f"Retry POST -> HTTP {status}")
        final_status, final_parsed, final_text = status, parsed, text
        if status in (200, 401):
            break

    if final_status != 200:
        return {
            "ok": False,
            "status": final_status,
            "error": f"官方逐字稿接口返回 HTTP {final_status}",
            "rawPreview": final_text[:1500],
            "trace": trace,
            "needsAuth": final_status == 401,
        }

    source_obj = final_parsed if final_parsed is not None else final_text
    segments = []
    fetched_url = ""
    remote_raw_preview = ""

    remote_url = find_remote_url(source_obj)
    if remote_url:
        fetched_url = remote_url
        r_status, _, r_raw = http_request(remote_url, method="GET", headers={"User-Agent": APP_UA})
        trace.append(f"GET transcript CDN ({r_status})")
        if r_status == 200:
            r_parsed, r_text = try_parse_json(r_raw)
            remote_raw_preview = r_text[:1500]
            segments = extract_segments_from_obj(r_parsed if r_parsed is not None else r_text)
    if not segments:
        segments = extract_segments_from_obj(source_obj)

    segments = maybe_scale_seconds_to_ms(segments, int(meta.get("duration") or 0))
    total_chars = sum(len(s.get("text", "")) for s in segments)
    md_plain = build_markdown(meta, segments, include_ai_prompt=False)
    md_prompt = build_markdown(meta, segments, include_ai_prompt=True)
    md_prompt_comments = build_markdown(meta, segments, include_ai_prompt=True, include_comments=True)

    result = {
        "ok": True,
        "status": final_status,
        "eid": eid,
        "mediaId": media_id,
        "authMode": "local" if persist_tokens else "byo",
        "fromCache": False,
        "fetchedUrl": fetched_url,
        "segmentCount": len(segments),
        "charCount": total_chars,
        "segments": segments,
        "markdown": md_plain,
        "markdownWithPrompt": md_prompt,
        "markdownWithPromptAndComments": md_prompt_comments,
        "rotatedTokens": rotated if not persist_tokens else None,
        "trace": trace,
        "rawPreview": final_text[:2000],
        "remotePreview": remote_raw_preview,
        "savedAt": int(time.time()),
    }

    if segments:
        cache_path.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
        (CACHE_DIR / f"{eid}_transcript.md").write_text(md_plain, encoding="utf-8")

    return result


class RequestHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        sys.stderr.write(f"[XYZ] {self.address_string()} - {fmt % args}\n")

    def send_json(self, payload: dict, status: int = 200):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def send_text(self, text: str, status: int = 200, content_type: str = "text/markdown; charset=utf-8"):
        body = text.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def read_json_body(self) -> dict:
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0:
            return {}
        return json.loads(self.rfile.read(length).decode("utf-8"))

    def resolve_request_auth(self, body: dict | None = None):
        body = body or {}
        h_refresh = (self.headers.get("X-XYZ-Refresh-Token") or body.get("refreshToken") or "").strip()
        h_access = (self.headers.get("X-XYZ-Access-Token") or body.get("accessToken") or "").strip()
        h_dev = (self.headers.get("X-XYZ-Device-Id") or body.get("deviceId") or "").strip()
        local_cfg = load_config()
        if local_cfg.get("accessToken") or local_cfg.get("refreshToken"):
            return "local", local_cfg, True
        if h_refresh or h_access:
            return (
                "byo",
                {
                    "refreshToken": h_refresh,
                    "accessToken": h_access,
                    "deviceId": h_dev or local_cfg.get("deviceId"),
                },
                False,
            )
        return "none", local_cfg, True

    def serve_static(self, rel_path: str):
        if rel_path in ("", "/"):
            rel_path = "/index.html"
        target = (PUBLIC_DIR / rel_path.lstrip("/")).resolve()
        if not str(target).startswith(str(PUBLIC_DIR.resolve())) or not target.is_file():
            self.send_error(HTTPStatus.NOT_FOUND, "Not found")
            return
        ext_map = {
            ".html": "text/html; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".js": "application/javascript; charset=utf-8",
            ".svg": "image/svg+xml",
            ".png": "image/png",
            ".json": "application/manifest+json; charset=utf-8" if target.name == "manifest.json" else "application/json; charset=utf-8",
        }
        ctype = ext_map.get(target.suffix.lower(), "application/octet-stream")
        data = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        qs = urllib.parse.parse_qs(parsed.query)

        if path == "/api/health":
            mode, cfg, _ = self.resolve_request_auth()
            self.send_json(
                {
                    "ok": True,
                    "runtime": "local-python",
                    "ownerModeAvailable": False,
                    "authMode": mode,
                    "authorized": mode != "none",
                    "maskedAccess": mask_token(cfg.get("accessToken", "")),
                    "maskedRefresh": mask_token(cfg.get("refreshToken", "")),
                }
            )
            return

        if path == "/api/quick":
            raw_url = (qs.get("url") or qs.get("text") or [""])[0]
            inc_prompt = (qs.get("prompt") or ["0"])[0] in ("1", "true")
            inc_comments = (qs.get("comments") or ["0"])[0] in ("1", "true")
            mode, cfg, persist = self.resolve_request_auth()
            if mode == "none":
                self.send_text("本机尚未配置小宇宙 Token", 401, "text/plain; charset=utf-8")
                return
            try:
                meta = resolve_episode(raw_url)
                res = fetch_official_transcript(meta["eid"], meta.get("transcriptMediaId", ""), cfg, persist_tokens=persist)
                if not res.get("ok") or not res.get("segments"):
                    self.send_text(res.get("error", "提取失败"), 422, "text/plain; charset=utf-8")
                    return
                md = build_markdown(meta, res["segments"], include_ai_prompt=inc_prompt, include_comments=inc_comments)
                self.send_text(md, 200)
            except Exception as e:
                self.send_text(f"提取异常：{e}", 500, "text/plain; charset=utf-8")
            return

        self.serve_static(path)

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        try:
            body = self.read_json_body()
        except Exception as e:
            self.send_json({"ok": False, "error": f"无效 JSON: {e}"}, 400)
            return

        if path in ("/api/auth/verify", "/api/auth/save"):
            cfg = load_config()
            access = (body.get("accessToken") or "").strip()
            refresh = (body.get("refreshToken") or "").strip()
            if access:
                cfg["accessToken"] = access
            if refresh:
                cfg["refreshToken"] = refresh
            if not cfg.get("accessToken") and not cfg.get("refreshToken"):
                self.send_json({"ok": False, "error": "请填入 Token"}, 200)
                return
            cfg["updatedAt"] = int(time.time())
            save_config(cfg)
            msg = "凭证已保存到本机 config.local.json"
            if refresh and (not access or body.get("doRefresh")):
                ok_ref, cfg, ref_msg = refresh_tokens(cfg, persist=True)
                msg = ref_msg
                if not ok_ref and not cfg.get("accessToken"):
                    self.send_json({"ok": False, "error": msg}, 200)
                    return
            self.send_json(
                {
                    "ok": True,
                    "mode": "local",
                    "message": msg,
                    "maskedAccess": mask_token(cfg.get("accessToken", "")),
                    "maskedRefresh": mask_token(cfg.get("refreshToken", "")),
                }
            )
            return

        if path == "/api/auth/clear":
            cfg = load_config()
            cfg.pop("accessToken", None)
            cfg.pop("refreshToken", None)
            save_config(cfg)
            self.send_json({"ok": True, "message": "已清除本机凭证"})
            return

        if path == "/api/episode/resolve":
            try:
                info = resolve_episode(body.get("url", ""))
                self.send_json({"ok": True, "episode": info})
            except Exception as e:
                self.send_json({"ok": False, "error": str(e)}, 200)
            return

        if path == "/api/episode/transcript":
            eid = extract_eid(body.get("eid", "") or body.get("url", ""))
            media_id = (body.get("mediaId") or "").strip()
            force = bool(body.get("forceRefresh", False))
            if not eid:
                self.send_json({"ok": False, "error": "缺少有效单集 ID"}, 400)
                return
            mode, cfg, persist = self.resolve_request_auth(body)
            try:
                res = fetch_official_transcript(eid, media_id, cfg, persist_tokens=persist, force_refresh=force)
                self.send_json(res)
            except Exception as e:
                self.send_json({"ok": False, "error": str(e)}, 200)
            return

        self.send_json({"ok": False, "error": "未知接口"}, 404)


def main():
    port = DEFAULT_PORT
    if len(sys.argv) > 1 and sys.argv[1].isdigit():
        port = int(sys.argv[1])
    server = ThreadingHTTPServer((DEFAULT_HOST, port), RequestHandler)
    print(f"Xiaoyuzhou Studio running at http://{DEFAULT_HOST}:{port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()


if __name__ == "__main__":
    main()
