const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const APP_UA = "Xiaoyuzhou/2.75.0 (build:1576; iOS 18.1.0)";

// In-isolate cache for owner refreshed tokens when KV is not bound
let ownerMemoryTokens = {
  accessToken: "",
  refreshToken: "",
  deviceId: "",
  updatedAt: 0,
};

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

function textResponse(text, status = 200, contentType = "text/markdown; charset=utf-8") {
  return new Response(text, {
    status,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "no-store",
    },
  });
}

function safeEqual(a, b) {
  const sa = String(a || "");
  const sb = String(b || "");
  if (!sa || !sb) return false;
  const maxLen = Math.max(sa.length, sb.length);
  let diff = sa.length ^ sb.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (sa.charCodeAt(i) || 0) ^ (sb.charCodeAt(i) || 0);
  }
  return diff === 0;
}

function maskToken(token) {
  const s = String(token || "").trim();
  if (!s) return "";
  if (s.length <= 12) return `${s.slice(0, 3)}...${s.slice(-2)}`;
  return `${s.slice(0, 6)}...${s.slice(-6)}`;
}

function extractEid(input) {
  const s = String(input || "").trim();
  const m = s.match(/\/episode\/([a-fA-F0-9]{24})/);
  if (m) return m[1];
  const m2 = s.match(/\b([a-fA-F0-9]{24})\b/);
  if (m2) return m2[1];
  return "";
}

function decodeHtmlEntities(str) {
  return String(str || "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function stripHtml(raw) {
  if (!raw) return "";
  let s = String(raw)
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/\s*(p|div|li|h[1-6])\s*>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  s = decodeHtmlEntities(s);
  return s
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .join("\n")
    .trim();
}

function formatTs(ms) {
  const totalSec = Math.max(0, Math.floor((ms || 0) / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function toMs(val) {
  if (val == null) return 0;
  if (typeof val === "number") return Math.floor(val);
  const s = String(val).trim();
  if (!s) return 0;
  if (/^\d+$/.test(s)) return parseInt(s, 10);
  const m = s.match(/^(?:(\d+):)?(\d+):(\d+)(?:[.,](\d+))?$/);
  if (m) {
    const h = parseInt(m[1] || "0", 10);
    const mins = parseInt(m[2], 10);
    const secs = parseInt(m[3], 10);
    const frac = (m[4] || "0").padEnd(3, "0").slice(0, 3);
    return (h * 3600 + mins * 60 + secs) * 1000 + parseInt(frac, 10);
  }
  const f = parseFloat(s);
  return Number.isFinite(f) ? Math.floor(f) : 0;
}

function buildApiHeaders(tokens, includeAccess = true, includeRefresh = false) {
  const headers = {
    "User-Agent": APP_UA,
    Accept: "application/json, text/plain, */*",
    "Accept-Language": "zh-CN,zh;q=0.9",
    "x-jike-device-id": tokens.deviceId || crypto.randomUUID().toUpperCase(),
    "x-jike-app-version": "2.75.0",
    ApplicationId: "app.podcast.cosmos",
    "App-Version": "2.75.0",
    OS: "ios",
  };
  if (includeAccess && tokens.accessToken) {
    headers["x-jike-access-token"] = tokens.accessToken.trim();
  }
  if (includeRefresh && tokens.refreshToken) {
    headers["x-jike-refresh-token"] = tokens.refreshToken.trim();
  }
  return headers;
}

async function loadOwnerTokens(env) {
  const deviceId =
    ownerMemoryTokens.deviceId ||
    env.OWNER_DEVICE_ID ||
    crypto.randomUUID().toUpperCase();

  let kvTokens = null;
  if (env.XYZ_KV) {
    try {
      kvTokens = await env.XYZ_KV.get("owner_tokens", "json");
    } catch {
      kvTokens = null;
    }
  }

  return {
    accessToken:
      (kvTokens && kvTokens.accessToken) ||
      ownerMemoryTokens.accessToken ||
      env.OWNER_ACCESS_TOKEN ||
      "",
    refreshToken:
      (kvTokens && kvTokens.refreshToken) ||
      ownerMemoryTokens.refreshToken ||
      env.OWNER_REFRESH_TOKEN ||
      "",
    deviceId: (kvTokens && kvTokens.deviceId) || deviceId,
  };
}

async function saveOwnerTokens(env, tokens) {
  ownerMemoryTokens = {
    accessToken: tokens.accessToken || "",
    refreshToken: tokens.refreshToken || "",
    deviceId: tokens.deviceId || crypto.randomUUID().toUpperCase(),
    updatedAt: Date.now(),
  };
  if (env.XYZ_KV) {
    try {
      await env.XYZ_KV.put("owner_tokens", JSON.stringify(ownerMemoryTokens));
    } catch {
      // Ignore KV write failures silently
    }
  }
}

async function resolveAuthContext(request, env, body = {}) {
  const ownerConfigured = Boolean(
    env.OWNER_PASSWORD && (env.OWNER_REFRESH_TOKEN || env.OWNER_ACCESS_TOKEN)
  );
  const suppliedPass =
    request.headers.get("X-Owner-Password") ||
    body.ownerPassword ||
    new URL(request.url).searchParams.get("key") ||
    "";

  if (ownerConfigured && suppliedPass && safeEqual(suppliedPass, env.OWNER_PASSWORD)) {
    const tokens = await loadOwnerTokens(env);
    return {
      mode: "owner",
      authorized: true,
      tokens,
    };
  }

  const headerAccess = (
    request.headers.get("X-XYZ-Access-Token") ||
    body.accessToken ||
    ""
  ).trim();
  const headerRefresh = (
    request.headers.get("X-XYZ-Refresh-Token") ||
    body.refreshToken ||
    ""
  ).trim();
  const headerDevice = (
    request.headers.get("X-XYZ-Device-Id") ||
    body.deviceId ||
    ""
  ).trim();

  if (headerAccess || headerRefresh) {
    return {
      mode: "byo",
      authorized: true,
      tokens: {
        accessToken: headerAccess,
        refreshToken: headerRefresh,
        deviceId: headerDevice || crypto.randomUUID().toUpperCase(),
      },
    };
  }

  return {
    mode: "none",
    authorized: false,
    wrongOwnerPassword: Boolean(ownerConfigured && suppliedPass),
    tokens: { accessToken: "", refreshToken: "", deviceId: "" },
  };
}

async function refreshTokens(tokens) {
  const refreshToken = (tokens.refreshToken || "").trim();
  if (!refreshToken) {
    return { ok: false, tokens, message: "未提供 x-jike-refresh-token" };
  }

  const attempts = [
    ["POST", "https://api.xiaoyuzhoufm.com/app_auth_tokens.refresh"],
    ["GET", "https://api.xiaoyuzhoufm.com/app_auth_tokens.refresh"],
    ["POST", "https://web-api.xiaoyuzhoufm.com/app_auth_tokens.refresh"],
  ];

  let lastDetail = "";
  for (const [method, url] of attempts) {
    const headers = buildApiHeaders(tokens, true, true);
    if (method === "POST") {
      headers["Content-Type"] = "application/json; charset=utf-8";
    }
    try {
      const resp = await fetch(url, {
        method,
        headers,
        body: method === "POST" ? "{}" : undefined,
      });
      const text = await resp.text();
      let parsed = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = null;
      }

      let newAccess = (resp.headers.get("x-jike-access-token") || "").trim();
      let newRefresh = (resp.headers.get("x-jike-refresh-token") || "").trim();

      if (parsed && typeof parsed === "object") {
        const d = parsed.data || {};
        newAccess =
          newAccess ||
          String(
            parsed["x-jike-access-token"] ||
              parsed.accessToken ||
              d["x-jike-access-token"] ||
              ""
          ).trim();
        newRefresh =
          newRefresh ||
          String(
            parsed["x-jike-refresh-token"] ||
              parsed.refreshToken ||
              d["x-jike-refresh-token"] ||
              ""
          ).trim();
      }

      if (resp.status === 200 && (newAccess || newRefresh)) {
        const nextTokens = {
          ...tokens,
          accessToken: newAccess || tokens.accessToken,
          refreshToken: newRefresh || tokens.refreshToken,
        };
        return {
          ok: true,
          tokens: nextTokens,
          rotated: true,
          message: `Token 刷新成功 (${method} ${new URL(url).hostname})`,
        };
      }
      lastDetail = `${method} ${url} -> HTTP ${resp.status}: ${text.slice(0, 200)}`;
    } catch (err) {
      lastDetail = `${method} ${url} -> ${err.message}`;
    }
  }

  return { ok: false, tokens, message: `Token 刷新失败：${lastDetail}` };
}

function normalizeEpisodeObject(ep, eid, rawComments = []) {
  const pageUrl = `https://www.xiaoyuzhoufm.com/episode/${eid}`;
  const podcast = ep.podcast || {};
  const media = ep.media || {};
  const enclosure = ep.enclosure || {};
  const audioUrl = (media.source && media.source.url) || enclosure.url || "";
  const transcriptObj = ep.transcript || {};
  const transcriptMediaId =
    ep.transcriptMediaId ||
    (typeof transcriptObj === "object" ? transcriptObj.mediaId : "") ||
    ep.mediaKey ||
    media.id ||
    "";

  const comments = (Array.isArray(rawComments) ? rawComments : [])
    .slice(0, 15)
    .map((c) => ({
      id: c.id || "",
      author: (c.author && c.author.nickname) || "听友",
      ipLoc: c.ipLoc || "",
      likeCount: c.likeCount || 0,
      text: c.text || "",
      createdAt: c.createdAt || "",
    }));

  return {
    eid: ep.eid || eid,
    pid: ep.pid || podcast.pid || "",
    pageUrl,
    title: ep.title || "",
    podcastTitle: podcast.title || "",
    podcastAuthor: podcast.author || "",
    podcastBrief: podcast.brief || "",
    episodeCover:
      (ep.image && (ep.image.middlePicUrl || ep.image.picUrl)) ||
      (podcast.image && (podcast.image.middlePicUrl || podcast.image.picUrl)) ||
      "",
    podcastCover:
      (podcast.image && (podcast.image.smallPicUrl || podcast.image.picUrl)) || "",
    duration: ep.duration || 0,
    pubDate: ep.pubDate || "",
    payType: ep.payType || "",
    playCount: ep.playCount || 0,
    clapCount: ep.clapCount || 0,
    commentCount: ep.commentCount || 0,
    favoriteCount: ep.favoriteCount || 0,
    description: ep.description || "",
    shownotesText: stripHtml(ep.shownotes || ep.description || ""),
    audioUrl,
    audioSize: media.size || 0,
    isTranscriptEnabled: Boolean(ep.isTranscriptEnabled || transcriptMediaId),
    transcriptMediaId,
    comments,
  };
}

async function resolveEpisodeViaApi(eid, authCtx, env) {
  const apiTrace = [];
  let tokens = { ...authCtx.tokens };
  if (!tokens.accessToken && tokens.refreshToken) {
    const ref = await refreshTokens(tokens);
    apiTrace.push(`refresh: ${ref.message}`);
    if (ref.ok) {
      tokens = ref.tokens;
      if (authCtx.mode === "owner") await saveOwnerTokens(env, tokens);
    }
  }
  if (!tokens.accessToken) {
    return { episode: null, reason: `未获取到 accessToken（${apiTrace.join("; ") || "请检查 OWNER_REFRESH_TOKEN"}）` };
  }

  const apiUrl = `https://api.xiaoyuzhoufm.com/v1/episode/get?eid=${encodeURIComponent(eid)}`;
  let resp = await fetch(apiUrl, {
    method: "GET",
    headers: buildApiHeaders(tokens, true, false),
  });
  apiTrace.push(`GET v1/episode/get -> HTTP ${resp.status}`);

  if (resp.status === 401 && tokens.refreshToken) {
    const ref = await refreshTokens(tokens);
    apiTrace.push(`retry refresh: ${ref.message}`);
    if (ref.ok) {
      tokens = ref.tokens;
      if (authCtx.mode === "owner") await saveOwnerTokens(env, tokens);
      resp = await fetch(apiUrl, {
        method: "GET",
        headers: buildApiHeaders(tokens, true, false),
      });
      apiTrace.push(`retry GET v1/episode/get -> HTTP ${resp.status}`);
    }
  }

  const text = await resp.text();
  if (!resp.ok) {
    return { episode: null, reason: `${apiTrace.join(" | ")} | body: ${text.slice(0, 200)}` };
  }
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    return { episode: null, reason: `JSON 解析失败: ${text.slice(0, 160)}` };
  }
  const ep = (data && (data.data || data.episode)) || data;
  if (!ep || typeof ep !== "object" || (!ep.eid && !ep.title)) {
    return { episode: null, reason: `返回结构异常: ${text.slice(0, 200)}` };
  }
  return { episode: normalizeEpisodeObject(ep, eid, []), reason: "" };
}

async function resolveEpisode(urlOrEid, authCtx = null, env = {}) {
  const eid = extractEid(urlOrEid);
  if (!eid) {
    throw new Error(
      "未识别到小宇宙单集 ID，请直接粘贴小宇宙分享文字或 episode 链接"
    );
  }

  // Primary path on Cloudflare: use Xiaoyuzhou App API when authenticated (avoids www 403 WAF)
  let apiReason = "";
  if (authCtx && authCtx.authorized) {
    const res = await resolveEpisodeViaApi(eid, authCtx, env);
    if (res.episode) return res.episode;
    apiReason = res.reason || "App API 未返回数据";
  }

  // Fallback: public episode HTML page
  const pageUrl = `https://www.xiaoyuzhoufm.com/episode/${eid}`;
  const resp = await fetch(pageUrl, {
    headers: {
      "User-Agent": BROWSER_UA,
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
      Referer: "https://www.xiaoyuzhoufm.com/",
    },
  });
  if (!resp.ok) {
    if (apiReason) {
      throw new Error(`App 接口解析失败：${apiReason}（且网页兜底返回 HTTP ${resp.status}）`);
    }
    if (resp.status === 403 && (!authCtx || !authCtx.authorized)) {
      throw new Error(
        "小宇宙网页端拦截了云端免登录抓取 (HTTP 403)。请先点右上角「配置凭证」解锁站长口令或填入 Token，即可改走官方 App 接口直连解析！"
      );
    }
    throw new Error(`获取小宇宙单集页面失败 (HTTP ${resp.status})`);
  }
  const pageHtml = await resp.text();
  const match = pageHtml.match(
    /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/
  );
  if (!match) {
    throw new Error("页面中未找到 __NEXT_DATA__，单集可能不存在或已下架");
  }

  const nextData = JSON.parse(match[1]);
  const pageProps = (nextData.props && nextData.props.pageProps) || {};
  const ep = pageProps.episode;
  if (!ep || typeof ep !== "object") {
    throw new Error("未能在页面中解析到 episode 信息");
  }

  return normalizeEpisodeObject(ep, eid, pageProps.comments || []);
}

function findRemoteUrl(obj, depth = 0) {
  if (depth > 6 || obj == null) return "";
  if (typeof obj === "string") {
    return /^https?:\/\//.test(obj.trim()) ? obj.trim() : "";
  }
  if (Array.isArray(obj)) {
    for (const item of obj.slice(0, 5)) {
      const u = findRemoteUrl(item, depth + 1);
      if (u) return u;
    }
    return "";
  }
  if (typeof obj === "object") {
    const keys = [
      "transcriptUrl",
      "subtitleUrl",
      "url",
      "fileUrl",
      "downloadUrl",
      "cdnUrl",
      "mediaUrl",
    ];
    for (const k of keys) {
      if (typeof obj[k] === "string" && /^https?:\/\//.test(obj[k].trim())) {
        return obj[k].trim();
      }
    }
    for (const [k, v] of Object.entries(obj)) {
      if (/transcript|subtitle|data|file|source|media|result/i.test(k)) {
        const u = findRemoteUrl(v, depth + 1);
        if (u) return u;
      }
    }
  }
  return "";
}

function parseSrtOrVtt(text) {
  const segments = [];
  const blocks = String(text || "")
    .trim()
    .split(/\r?\n\r?\n+/);
  for (const block of blocks) {
    const lines = block
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (!lines.length || lines[0].toUpperCase().startsWith("WEBVTT")) continue;
    const tsIdx = lines.findIndex((l) => l.includes("-->"));
    if (tsIdx === -1) continue;
    const parts = lines[tsIdx].split("-->");
    const startMs = toMs(parts[0].trim().split(/\s+/)[0]);
    const endMs = parts[1] ? toMs(parts[1].trim().split(/\s+/)[0]) : startMs;
    const body = lines.slice(tsIdx + 1).join(" ").trim();
    if (body) segments.push({ startMs, endMs, speaker: "", text: body });
  }
  return segments;
}

function normalizeSegment(item) {
  if (!item || typeof item !== "object") return null;
  let text =
    item.text ?? item.content ?? item.transcript ?? item.sentence ?? item.word ?? "";
  if (Array.isArray(text)) {
    text = text
      .map((x) => (typeof x === "object" && x ? x.text || x.word || "" : String(x)))
      .join("");
  }
  text = String(text || "").trim();
  if (!text) {
    for (const subkey of ["words", "sentences", "items", "tokens"]) {
      if (Array.isArray(item[subkey]) && item[subkey].length) {
        text = item[subkey]
          .map((x) =>
            typeof x === "object" && x ? x.text || x.word || x.content || "" : String(x)
          )
          .join("")
          .trim();
        if (text) break;
      }
    }
  }
  if (!text || /^https?:\/\//.test(text)) return null;

  let startRaw = null;
  for (const k of [
    "startMs",
    "startTime",
    "start",
    "beginTime",
    "begin_time",
    "start_time",
    "offset",
    "bg",
    "from",
  ]) {
    if (item[k] != null) {
      startRaw = item[k];
      break;
    }
  }
  let endRaw = null;
  for (const k of ["endMs", "endTime", "end", "end_time", "ed", "to"]) {
    if (item[k] != null) {
      endRaw = item[k];
      break;
    }
  }

  let speaker = "";
  for (const k of ["speakerName", "speaker", "speakerId", "speaker_id", "role", "spk"]) {
    if (item[k] != null && String(item[k]).trim() !== "") {
      speaker = String(item[k]).trim();
      break;
    }
  }

  const startMs = toMs(startRaw);
  const endMs = endRaw != null ? toMs(endRaw) : startMs;
  return { startMs, endMs, speaker, text };
}

function extractSegments(obj, depth = 0) {
  if (depth > 8 || obj == null) return [];
  if (typeof obj === "string") {
    const s = obj.trim();
    if (/^https?:\/\//.test(s)) return [];
    if (s.includes("-->")) return parseSrtOrVtt(s);
    try {
      return extractSegments(JSON.parse(s), depth + 1);
    } catch {
      return s.length > 40 ? [{ startMs: 0, endMs: 0, speaker: "", text: s }] : [];
    }
  }
  if (Array.isArray(obj)) {
    if (!obj.length) return [];
    if (obj.slice(0, 5).every((x) => x && typeof x === "object")) {
      const segs = obj.map(normalizeSegment).filter(Boolean);
      if (segs.length) return segs;
    }
    for (const item of obj) {
      const found = extractSegments(item, depth + 1);
      if (found.length) return found;
    }
    return [];
  }
  if (typeof obj === "object") {
    const preferred = [
      "utterances",
      "sentences",
      "segments",
      "paragraphs",
      "lines",
      "items",
      "subtitles",
      "captions",
      "transcripts",
      "results",
      "list",
      "data",
      "transcript",
      "content",
    ];
    for (const k of preferred) {
      if (obj[k] != null) {
        const found = extractSegments(obj[k], depth + 1);
        if (found.length) return found;
      }
    }
    for (const [k, v] of Object.entries(obj)) {
      if (preferred.includes(k)) continue;
      const found = extractSegments(v, depth + 1);
      if (found.length) return found;
    }
  }
  return [];
}

function maybeScaleSecondsToMs(segments, durationSec) {
  if (!segments.length || !durationSec || durationSec <= 60) return segments;
  const maxStart = Math.max(...segments.map((s) => s.startMs || 0));
  if (maxStart > 0 && maxStart <= durationSec + 120) {
    return segments.map((s) => ({
      ...s,
      startMs: s.startMs * 1000,
      endMs: s.endMs * 1000,
    }));
  }
  return segments;
}

function buildMarkdown(meta, segments, { includeAiPrompt = false, includeComments = false } = {}) {
  const title = (meta && (meta.title || meta.eid)) || "小宇宙播客单集";
  const podcast = (meta && meta.podcastTitle) || "";
  const author = (meta && meta.podcastAuthor) || "";
  const durStr = meta && meta.duration ? formatTs(meta.duration * 1000) : "";
  const pageUrl = (meta && meta.pageUrl) || "";
  const shownotes = (meta && meta.shownotesText ? meta.shownotesText : "").trim();

  const lines = [];
  if (includeAiPrompt) {
    lines.push(
      "以下是一期播客的完整元数据与逐字稿，请先仔细阅读并记住其中的核心论点、案例与细节，随后我会就这期播客的内容与你展开深度讨论。阅读完后先给我一份简明的结构化提纲，再问我想从哪个观点开始聊。",
      "",
      "---",
      ""
    );
  }

  lines.push(`# ${title}`, "");
  if (podcast) {
    lines.push(`- **播客**：${podcast}${author ? `（${author}）` : ""}`);
  }
  if (durStr) lines.push(`- **时长**：${durStr}`);
  if (meta && meta.pubDate) lines.push(`- **发布时间**：${String(meta.pubDate).slice(0, 10)}`);
  if (pageUrl) lines.push(`- **单集链接**：${pageUrl}`);
  lines.push("");

  if (shownotes) {
    lines.push("## Shownotes / 节目简介", "", shownotes, "");
  }

  if (includeComments && meta && Array.isArray(meta.comments) && meta.comments.length) {
    lines.push("## 精选听众热评", "");
    for (const c of meta.comments.slice(0, 8)) {
      lines.push(
        `- **${c.author}**（👍 ${c.likeCount || 0}）：${String(c.text || "").replace(/\s+/g, " ")}`
      );
    }
    lines.push("");
  }

  lines.push("## 完整逐字稿", "");

  if (segments.length) {
    let paraTexts = [];
    let paraStart = segments[0].startMs || 0;
    let paraSpeaker = segments[0].speaker || "";

    const flush = () => {
      if (!paraTexts.length) return;
      const ts = formatTs(paraStart);
      const spk = paraSpeaker ? ` **${paraSpeaker}**：` : " ";
      lines.push(`**[${ts}]**${spk}${paraTexts.join("")}`, "");
    };

    for (const seg of segments) {
      const txt = (seg.text || "").trim();
      if (!txt) continue;
      const spk = seg.speaker || "";
      const startMs = seg.startMs || 0;
      const curLen = paraTexts.reduce((a, b) => a + b.length, 0);
      const speakerChanged = spk !== paraSpeaker;
      const timeGap = startMs - paraStart >= 90_000 && curLen >= 120;
      const tooLong = curLen >= 420;

      if (paraTexts.length && (speakerChanged || timeGap || tooLong)) {
        flush();
        paraTexts = [];
        paraStart = startMs;
        paraSpeaker = spk;
      }
      if (!paraTexts.length) {
        paraStart = startMs;
        paraSpeaker = spk;
      }
      if (
        paraTexts.length &&
        /[A-Za-z0-9]$/.test(paraTexts[paraTexts.length - 1]) &&
        /^[A-Za-z0-9]/.test(txt)
      ) {
        paraTexts.push(" " + txt);
      } else {
        paraTexts.push(txt);
      }
    }
    flush();
  }

  return lines.join("\n").trim() + "\n";
}

async function fetchTranscriptCore(meta, authCtx, env) {
  const eid = meta.eid;
  const mediaId = meta.transcriptMediaId || "";
  let tokens = { ...authCtx.tokens };
  let rotatedTokens = null;
  const trace = [];

  if (!tokens.accessToken && tokens.refreshToken) {
    const ref = await refreshTokens(tokens);
    trace.push(ref.message);
    if (!ref.ok) {
      return {
        ok: false,
        needsAuth: true,
        error: `使用 refreshToken 换取 accessToken 失败：${ref.message}`,
        trace,
      };
    }
    tokens = ref.tokens;
    rotatedTokens = {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    };
    if (authCtx.mode === "owner") {
      await saveOwnerTokens(env, tokens);
    }
  }

  const endpoint = "https://api.xiaoyuzhoufm.com/v1/episode-transcript/get";
  const payloads = [];
  if (eid && mediaId) payloads.push({ eid, mediaId });
  if (eid) payloads.push({ eid });
  if (mediaId) payloads.push({ mediaId });

  async function callApi(payload) {
    const headers = buildApiHeaders(tokens, true, false);
    headers["Content-Type"] = "application/json; charset=utf-8";
    const resp = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    const text = await resp.text();
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    return { status: resp.status, text, parsed };
  }

  let retriedRefresh = false;
  let finalRes = { status: 0, text: "", parsed: null };

  for (const payload of payloads) {
    let res = await callApi(payload);
    trace.push(`POST ${JSON.stringify(payload)} -> HTTP ${res.status}`);

    if (res.status === 401 && tokens.refreshToken && !retriedRefresh) {
      retriedRefresh = true;
      const ref = await refreshTokens(tokens);
      trace.push(ref.message);
      if (ref.ok) {
        tokens = ref.tokens;
        rotatedTokens = {
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
        };
        if (authCtx.mode === "owner") {
          await saveOwnerTokens(env, tokens);
        }
        res = await callApi(payload);
        trace.push(`Retry POST -> HTTP ${res.status}`);
      }
    }

    finalRes = res;
    if (res.status === 200 || res.status === 401) break;
  }

  if (finalRes.status !== 200) {
    const hint =
      finalRes.status === 401
        ? "（鉴权失败：请检查 Token 或站长口令是否有效）"
        : "";
    return {
      ok: false,
      status: finalRes.status,
      needsAuth: finalRes.status === 401,
      error: `官方逐字稿接口返回 HTTP ${finalRes.status} ${hint}`,
      rawPreview: finalRes.text.slice(0, 1500),
      trace,
    };
  }

  const sourceObj = finalRes.parsed != null ? finalRes.parsed : finalRes.text;
  let segments = [];
  let fetchedUrl = "";
  let remotePreview = "";

  const remoteUrl = findRemoteUrl(sourceObj);
  if (remoteUrl) {
    fetchedUrl = remoteUrl;
    const rResp = await fetch(remoteUrl, {
      headers: { "User-Agent": APP_UA },
    });
    trace.push(`GET transcript CDN (${rResp.status})`);
    if (rResp.ok) {
      const rText = await rResp.text();
      remotePreview = rText.slice(0, 1500);
      let rParsed = null;
      try {
        rParsed = JSON.parse(rText);
      } catch {
        rParsed = null;
      }
      segments = extractSegments(rParsed != null ? rParsed : rText);
    }
  }
  if (!segments.length) {
    segments = extractSegments(sourceObj);
  }

  segments = maybeScaleSecondsToMs(segments, Number(meta.duration || 0));
  const charCount = segments.reduce((sum, s) => sum + (s.text || "").length, 0);

  return {
    ok: true,
    status: 200,
    eid,
    mediaId,
    authMode: authCtx.mode,
    fetchedUrl,
    segmentCount: segments.length,
    charCount,
    segments,
    markdown: buildMarkdown(meta, segments, { includeAiPrompt: false }),
    markdownWithPrompt: buildMarkdown(meta, segments, { includeAiPrompt: true }),
    markdownWithPromptAndComments: buildMarkdown(meta, segments, {
      includeAiPrompt: true,
      includeComments: true,
    }),
    rotatedTokens: authCtx.mode === "byo" ? rotatedTokens : null,
    trace,
    rawPreview: finalRes.text.slice(0, 2000),
    remotePreview,
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    // Health & deployment capability discovery
    if (path === "/api/health" && request.method === "GET") {
      const ownerConfigured = Boolean(
        env.OWNER_PASSWORD && (env.OWNER_REFRESH_TOKEN || env.OWNER_ACCESS_TOKEN)
      );
      const authCtx = await resolveAuthContext(request, env);
      return jsonResponse({
        ok: true,
        runtime: "cloudflare-worker",
        ownerModeAvailable: ownerConfigured,
        kvBound: Boolean(env.XYZ_KV),
        authMode: authCtx.mode,
        authorized: authCtx.authorized,
        maskedRefresh:
          authCtx.mode === "byo" ? maskToken(authCtx.tokens.refreshToken) : "",
        maskedAccess:
          authCtx.mode === "byo" ? maskToken(authCtx.tokens.accessToken) : "",
      });
    }

    // Verify owner password or test/refresh BYO token
    if (path === "/api/auth/verify" && request.method === "POST") {
      let body = {};
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ ok: false, error: "无效 JSON" }, 400);
      }

      const authCtx = await resolveAuthContext(request, env, body);
      if (authCtx.wrongOwnerPassword) {
        return jsonResponse({ ok: false, error: "站长口令不正确" }, 200);
      }
      if (!authCtx.authorized) {
        return jsonResponse({ ok: false, error: "请提供站长口令或你自己的 Token" }, 200);
      }

      if (authCtx.mode === "owner") {
        let tokens = authCtx.tokens;
        let msg = "站长口令验证通过，已启用云端私有凭证";
        if (!tokens.accessToken && tokens.refreshToken) {
          const ref = await refreshTokens(tokens);
          if (ref.ok) {
            await saveOwnerTokens(env, ref.tokens);
            msg = "站长口令验证通过，已自动刷新 access token";
          }
        }
        return jsonResponse({ ok: true, mode: "owner", message: msg });
      }

      // BYO mode: optionally refresh if refreshToken provided without accessToken
      let tokens = authCtx.tokens;
      let msg = "本浏览器 Token 已就绪（仅存在你设备本地，服务器不保存）";
      let rotatedTokens = null;
      if (tokens.refreshToken && (!tokens.accessToken || body.doRefresh)) {
        const ref = await refreshTokens(tokens);
        msg = ref.message;
        if (ref.ok) {
          tokens = ref.tokens;
          rotatedTokens = {
            accessToken: tokens.accessToken,
            refreshToken: tokens.refreshToken,
          };
        } else if (!tokens.accessToken) {
          return jsonResponse({ ok: false, error: ref.message }, 200);
        }
      }
      return jsonResponse({
        ok: true,
        mode: "byo",
        message: msg,
        rotatedTokens,
        maskedRefresh: maskToken(tokens.refreshToken),
        maskedAccess: maskToken(tokens.accessToken),
      });
    }

    // Resolve episode metadata (uses App API when authorized, falls back to public HTML)
    if (path === "/api/episode/resolve" && request.method === "POST") {
      try {
        const body = await request.json();
        const authCtx = await resolveAuthContext(request, env, body);
        const episode = await resolveEpisode(body.url || "", authCtx, env);
        return jsonResponse({ ok: true, episode });
      } catch (err) {
        return jsonResponse({ ok: false, error: err.message }, 200);
      }
    }

    // Fetch official transcript (requires owner password OR BYO token headers)
    if (path === "/api/episode/transcript" && request.method === "POST") {
      try {
        const body = await request.json();
        const authCtx = await resolveAuthContext(request, env, body);
        if (authCtx.wrongOwnerPassword) {
          return jsonResponse({ ok: false, needsAuth: true, error: "站长口令不正确" }, 200);
        }
        if (!authCtx.authorized) {
          return jsonResponse({
            ok: false,
            needsAuth: true,
            error: "尚未解锁凭证：请输入站长口令，或在浏览器本地填入你自己的小宇宙 Token。",
          });
        }

        let meta = body.episodeMeta || null;
        const eid = extractEid(body.eid || body.url || (meta && meta.eid) || "");
        if (!eid) {
          return jsonResponse({ ok: false, error: "缺少有效的单集 ID" }, 400);
        }
        if (!meta || !meta.transcriptMediaId) {
          meta = await resolveEpisode(eid, authCtx, env);
        }

        const result = await fetchTranscriptCore(meta, authCtx, env);
        return jsonResponse(result);
      } catch (err) {
        return jsonResponse({ ok: false, error: err.message }, 200);
      }
    }

    // Ultra-fast Android HTTP Shortcuts / iOS Shortcuts endpoint -> returns raw Markdown!
    // Supports GET /api/quick?url=...&prompt=1&comments=1 (with Header X-Owner-Password or ?key=...)
    // or POST /api/quick { url, prompt, comments, ownerPassword, refreshToken, accessToken }
    if (path === "/api/quick" && (request.method === "GET" || request.method === "POST")) {
      try {
        let body = {};
        if (request.method === "POST") {
          const ct = request.headers.get("Content-Type") || "";
          if (ct.includes("application/json")) {
            body = await request.json();
          } else {
            const rawText = await request.text();
            body = { url: rawText };
          }
        }
        const rawUrl =
          body.url ||
          url.searchParams.get("url") ||
          url.searchParams.get("text") ||
          "";
        const includePrompt =
          body.prompt === true ||
          url.searchParams.get("prompt") === "1" ||
          url.searchParams.get("prompt") === "true";
        const includeComments =
          body.comments === true ||
          url.searchParams.get("comments") === "1" ||
          url.searchParams.get("comments") === "true";

        const authCtx = await resolveAuthContext(request, env, body);
        if (!authCtx.authorized) {
          return textResponse(
            "鉴权失败：请在请求头加 X-Owner-Password（或 URL 参数 ?key=你的口令），或传入 X-XYZ-Refresh-Token。",
            401,
            "text/plain; charset=utf-8"
          );
        }

        const meta = await resolveEpisode(rawUrl, authCtx, env);
        const res = await fetchTranscriptCore(meta, authCtx, env);
        if (!res.ok || !res.segments.length) {
          return textResponse(
            `提取失败：${res.error || "该单集暂无可用的官方逐字稿"}`,
            422,
            "text/plain; charset=utf-8"
          );
        }

        const md = buildMarkdown(meta, res.segments, {
          includeAiPrompt: includePrompt,
          includeComments,
        });
        return textResponse(md, 200, "text/markdown; charset=utf-8");
      } catch (err) {
        return textResponse(`提取异常：${err.message}`, 500, "text/plain; charset=utf-8");
      }
    }

    // Fallback to static assets served from ./public
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response("Not Found", { status: 404 });
  },
};
