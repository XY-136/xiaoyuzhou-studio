const STORAGE_KEYS = {
  ownerPassword: "xyz_studio_owner_password",
  refreshToken: "xyz_studio_refresh_token",
  accessToken: "xyz_studio_access_token",
  deviceId: "xyz_studio_device_id",
  history: "xyz_studio_history_v2",
};

const state = {
  runtime: "unknown",
  ownerModeAvailable: false,
  authorized: false,
  authMode: "none",
  episode: null,
  transcript: null,
  segments: [],
  activeIdx: -1,
};

const $ = (id) => document.getElementById(id);

function showToast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add("hidden"), 2800);
}

function setMsg(elId, msg, type = "warn") {
  const el = $(elId);
  if (!msg) {
    el.classList.add("hidden");
    return;
  }
  el.textContent = msg;
  el.className = `inline-msg ${type}`;
  el.classList.remove("hidden");
}

function escapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatDuration(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function getDeviceId() {
  let id = localStorage.getItem(STORAGE_KEYS.deviceId);
  if (!id) {
    id =
      (crypto && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`).toUpperCase();
    localStorage.setItem(STORAGE_KEYS.deviceId, id);
  }
  return id;
}

function getAuthHeaders() {
  const headers = { "X-XYZ-Device-Id": getDeviceId() };
  const ownerPass = (localStorage.getItem(STORAGE_KEYS.ownerPassword) || "").trim();
  const refreshToken = (localStorage.getItem(STORAGE_KEYS.refreshToken) || "").trim();
  const accessToken = (localStorage.getItem(STORAGE_KEYS.accessToken) || "").trim();
  if (ownerPass) headers["X-Owner-Password"] = ownerPass;
  if (refreshToken) headers["X-XYZ-Refresh-Token"] = refreshToken;
  if (accessToken) headers["X-XYZ-Access-Token"] = accessToken;
  return headers;
}

function saveRotatedTokens(rotated) {
  if (!rotated || typeof rotated !== "object") return;
  if (rotated.accessToken) {
    localStorage.setItem(STORAGE_KEYS.accessToken, rotated.accessToken);
  }
  if (rotated.refreshToken) {
    localStorage.setItem(STORAGE_KEYS.refreshToken, rotated.refreshToken);
  }
}

async function apiGet(path) {
  const resp = await fetch(path, { headers: getAuthHeaders() });
  return await resp.json();
}

async function apiPost(path, body = {}) {
  const resp = await fetch(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...getAuthHeaders(),
    },
    body: JSON.stringify(body),
  });
  return await resp.json();
}

function loadLocalHistory() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.history);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function saveToHistory(ep, hasTranscript = false) {
  if (!ep || !ep.eid) return;
  const list = loadLocalHistory().filter((x) => x.eid !== ep.eid);
  list.unshift({
    eid: ep.eid,
    title: ep.title || ep.eid,
    podcastTitle: ep.podcastTitle || "",
    episodeCover: ep.episodeCover || "",
    duration: ep.duration || 0,
    hasTranscript: Boolean(hasTranscript),
    savedAt: Date.now(),
  });
  try {
    localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(list.slice(0, 25)));
  } catch {
    // Ignore storage quota issues
  }
  renderHistory();
}

function renderHistory() {
  const list = loadLocalHistory();
  const container = $("historyList");
  if (!list.length) {
    container.innerHTML = `<div class="muted small">暂无提取记录</div>`;
    return;
  }
  container.innerHTML = "";
  list.forEach((item) => {
    const div = document.createElement("div");
    div.className = "history-item";
    div.innerHTML = `
      <img src="${escapeHtml(item.episodeCover || "")}" referrerpolicy="no-referrer" alt="" />
      <div style="min-width:0;flex:1">
        <div class="history-title">${escapeHtml(item.title)}</div>
        <div class="muted small">${escapeHtml(item.podcastTitle)} · ${formatDuration(item.duration)}${
          item.hasTranscript ? " · ✅已提取" : ""
        }</div>
      </div>
    `;
    div.addEventListener("click", () => {
      $("urlInput").value = `https://www.xiaoyuzhoufm.com/episode/${item.eid}`;
      switchMobilePane("stage");
      handleResolveAndAutoFetch(true);
    });
    container.appendChild(div);
  });
}

function switchAuthTab(tabName) {
  document.querySelectorAll(".tab").forEach((t) => {
    t.classList.toggle("active", t.dataset.tab === tabName);
  });
  document.querySelectorAll(".tab-pane").forEach((p) => {
    p.classList.toggle("active", p.id === `tab-${tabName}`);
  });
}

function switchMobilePane(paneName) {
  document.querySelectorAll(".mobile-tab").forEach((b) => {
    b.classList.toggle("active", b.dataset.pane === paneName);
  });
  document.querySelectorAll(".mobile-pane").forEach((el) => {
    el.classList.toggle("active", el.dataset.mobilePane === paneName);
  });
}

function setupShortcutHints() {
  const origin = window.location.origin;
  const quickUrl = `${origin}/api/quick?prompt=1&comments=1&url={shared_text}`;
  $("quickApiExample").textContent = quickUrl;

  const bookmarkletCode = `javascript:(function(){window.open('${origin}/?auto=1&url='+encodeURIComponent(location.href),'_blank');})();`;
  $("bookmarkletLink").href = bookmarkletCode;
}

async function refreshHealth() {
  try {
    const res = await apiGet("/api/health");
    state.runtime = res.runtime || "unknown";
    state.ownerModeAvailable = Boolean(res.ownerModeAvailable);
    state.authorized = Boolean(res.authorized);
    state.authMode = res.authMode || "none";

    $("runtimeBadge").textContent =
      state.runtime === "cloudflare-worker"
        ? "Cloudflare 边缘部署 · 电脑/手机通用"
        : "纯本地运行 · 电脑/局域网可用";

    $("authStatusDot").className = `status-dot ${state.authorized ? "on" : "off"}`;

    if (state.authMode === "owner") {
      $("authStatusText").textContent = "站长已解锁";
    } else if (state.authMode === "local") {
      $("authStatusText").textContent = "本机凭证已就绪";
    } else if (state.authMode === "byo") {
      $("authStatusText").textContent = "自带 Token 就绪";
    } else {
      $("authStatusText").textContent = "配置凭证";
    }

    const infoParts = [];
    if (res.maskedRefresh) infoParts.push(`refresh: ${res.maskedRefresh}`);
    if (res.maskedAccess) infoParts.push(`access: ${res.maskedAccess}`);
    $("authSavedInfo").textContent = infoParts.join(" · ");

    // Choose default visible auth tab sensibly
    if (!state.ownerModeAvailable) {
      $("tabBtnOwner").classList.add("hidden");
      switchAuthTab("byo");
    } else {
      $("tabBtnOwner").classList.remove("hidden");
      if (state.authMode === "byo") switchAuthTab("byo");
      else switchAuthTab("owner");
    }
  } catch (e) {
    console.error(e);
  }
}

function renderEpisode(ep) {
  state.episode = ep;
  $("episodeEmpty").classList.add("hidden");
  $("episodeContent").classList.remove("hidden");

  $("epCover").src = ep.episodeCover || "";
  $("epPodcast").textContent = `${ep.podcastTitle || ""}${ep.podcastAuthor ? ` · ${ep.podcastAuthor}` : ""}`;
  $("epTitle").textContent = ep.title || ep.eid;
  $("stageTitle").textContent = ep.title || "官方逐字稿";

  const sizeMb = ep.audioSize ? `${(ep.audioSize / 1024 / 1024).toFixed(1)} MB` : "";
  const badges = [
    `<span class="badge">⏱ ${formatDuration(ep.duration)}</span>`,
    ep.payType ? `<span class="badge">${escapeHtml(ep.payType)}</span>` : "",
    sizeMb ? `<span class="badge">${sizeMb}</span>` : "",
    ep.isTranscriptEnabled
      ? `<span class="badge ok">✓ 有官方逐字稿</span>`
      : `<span class="badge warn">未标记官方逐字稿</span>`,
  ];
  $("epBadges").innerHTML = badges.join("");
  $("epShownotes").textContent = ep.shownotesText || ep.description || "无简介";
  $("downloadAudioLink").href = ep.audioUrl || "#";
  $("openOriginLink").href = ep.pageUrl || "#";

  const cList = $("epComments");
  cList.innerHTML = "";
  if (ep.comments && ep.comments.length) {
    $("commentsSection").classList.remove("hidden");
    ep.comments.slice(0, 10).forEach((c) => {
      const el = document.createElement("div");
      el.className = "comment-item";
      el.innerHTML = `
        <div class="comment-meta">
          <span><strong>${escapeHtml(c.author)}</strong>${c.ipLoc ? ` · ${escapeHtml(c.ipLoc)}` : ""}</span>
          <span>👍 ${c.likeCount || 0}</span>
        </div>
        <div>${escapeHtml(c.text)}</div>
      `;
      cList.appendChild(el);
    });
  } else {
    $("commentsSection").classList.add("hidden");
  }

  const audio = $("audioEl");
  if (ep.audioUrl) {
    audio.src = ep.audioUrl;
    $("playerCover").src = ep.episodeCover || "";
    $("playerCover").classList.remove("hidden");
    $("playerTitle").textContent = ep.title || "";
    $("playerSub").textContent = `${ep.podcastTitle || ""} · 点击逐字稿跳转`;
  }

  $("fetchTranscriptBtn").disabled = false;

  if (ep.cachedTranscript && ep.cachedTranscript.segments && ep.cachedTranscript.segments.length) {
    renderTranscript(ep.cachedTranscript);
  } else {
    state.transcript = null;
    state.segments = [];
    setExportEnabled(false);
    $("transcriptSearchRow").classList.add("hidden");
    setMsg("transcriptNotice", "");
    $("transcriptStats").textContent = ep.isTranscriptEnabled
      ? "单集已解析，准备拉取官方逐字稿..."
      : "该单集未标记官方逐字稿（仍可尝试点击拉取）";
  }
}

function setExportEnabled(enabled) {
  $("copyAiPromptBtn").disabled = !enabled;
  $("copyPlainMdBtn").disabled = !enabled;
  $("downloadMdBtn").disabled = !enabled;
}

function renderTranscript(tr) {
  state.transcript = tr;
  state.segments = tr.segments || [];
  state.activeIdx = -1;

  if (tr.rotatedTokens) {
    saveRotatedTokens(tr.rotatedTokens);
  }

  const debugPayload = {
    status: tr.status,
    authMode: tr.authMode,
    trace: tr.trace || [],
    segmentCount: tr.segmentCount,
    charCount: tr.charCount,
    rawPreview: tr.rawPreview || "",
  };
  $("debugPre").textContent = JSON.stringify(debugPayload, null, 2);
  $("debugDetails").classList.remove("hidden");

  if (!tr.ok) {
    setExportEnabled(false);
    setMsg("transcriptNotice", tr.error || "拉取失败", "warn");
    if (tr.needsAuth) {
      $("authPanel").classList.remove("hidden");
    }
    return;
  }

  if (!state.segments.length) {
    setExportEnabled(false);
    setMsg("transcriptNotice", "接口返回成功，但该单集暂无可用的官方逐字稿正文。", "warn");
    return;
  }

  setMsg(
    "transcriptNotice",
    `拉取成功！共 ${tr.segmentCount} 段，约 ${tr.charCount.toLocaleString()} 字。点「✨ 复制给 AI 讨论」立刻开聊！`,
    "ok"
  );
  $("transcriptStats").textContent = `${tr.segmentCount} 段 · ${tr.charCount.toLocaleString()} 字 · 点段落跳音频`;
  $("transcriptSearchRow").classList.remove("hidden");
  setExportEnabled(true);
  renderSegmentsList("");
  if (state.episode) saveToHistory(state.episode, true);
}

function renderSegmentsList(keyword) {
  const body = $("transcriptBody");
  body.innerHTML = "";
  const kw = (keyword || "").trim().toLowerCase();

  const frag = document.createDocumentFragment();
  state.segments.forEach((seg, idx) => {
    if (kw && !seg.text.toLowerCase().includes(kw) && !(seg.speaker || "").toLowerCase().includes(kw)) {
      return;
    }
    const row = document.createElement("div");
    row.className = "seg-item";
    row.dataset.idx = String(idx);
    const ts = formatDuration((seg.startMs || 0) / 1000);
    const spkHtml = seg.speaker ? `<span class="seg-speaker">${escapeHtml(seg.speaker)}</span>` : "";
    row.innerHTML = `
      <div class="seg-ts">${ts}</div>
      <div class="seg-text">${spkHtml}${escapeHtml(seg.text)}</div>
    `;
    row.addEventListener("click", () => {
      const audio = $("audioEl");
      if (audio.src) {
        audio.currentTime = (seg.startMs || 0) / 1000;
        audio.play().catch(() => {});
      }
      highlightSegment(idx, false);
    });
    frag.appendChild(row);
  });

  if (!frag.childNodes.length) {
    body.innerHTML = `<div class="placeholder-box"><p>没有匹配「${escapeHtml(keyword)}」的内容</p></div>`;
    return;
  }
  body.appendChild(frag);
}

function highlightSegment(idx, scroll = true) {
  if (state.activeIdx === idx) return;
  const prev = $("transcriptBody").querySelector(".seg-item.active");
  if (prev) prev.classList.remove("active");
  state.activeIdx = idx;
  const cur = $("transcriptBody").querySelector(`.seg-item[data-idx="${idx}"]`);
  if (cur) {
    cur.classList.add("active");
    if (scroll && $("autoScrollCheck").checked) {
      cur.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }
}

async function handleResolveAndAutoFetch(autoFetch = true) {
  const url = $("urlInput").value.trim();
  if (!url) {
    showToast("请先粘贴小宇宙单集链接或分享文字");
    return;
  }
  const btn = $("resolveBtn");
  btn.disabled = true;
  btn.textContent = "解析中...";
  setMsg("transcriptNotice", "");

  try {
    const res = await apiPost("/api/episode/resolve", { url });
    if (!res.ok) {
      showToast(res.error || "解析失败");
      setMsg("transcriptNotice", res.error || "解析失败", "warn");
      return;
    }
    renderEpisode(res.episode);
    saveToHistory(res.episode, Boolean(res.episode.cachedTranscript));

    const alreadyHas = Boolean(
      res.episode.cachedTranscript &&
        res.episode.cachedTranscript.segments &&
        res.episode.cachedTranscript.segments.length
    );
    if (autoFetch && !alreadyHas && state.authorized) {
      await handleFetchTranscript(false);
    } else if (autoFetch && !state.authorized) {
      setMsg(
        "transcriptNotice",
        "单集已解析！请先点击右上角「配置凭证」解锁站长口令或填入 Token，再点「⚡ 拉取逐字稿」。",
        "warn"
      );
      $("authPanel").classList.remove("hidden");
    }
  } catch (err) {
    showToast("请求失败：" + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "⚡ 解析提取";
  }
}

async function handleFetchTranscript(forceRefresh = false) {
  if (!state.episode) return;
  const btn = $("fetchTranscriptBtn");
  btn.disabled = true;
  btn.textContent = "拉取中...";
  setMsg("transcriptNotice", "");
  try {
    const res = await apiPost("/api/episode/transcript", {
      eid: state.episode.eid,
      mediaId: state.episode.transcriptMediaId,
      episodeMeta: state.episode,
      forceRefresh,
    });
    renderTranscript(res);
    refreshHealth();
  } catch (err) {
    setMsg("transcriptNotice", "拉取异常：" + err.message, "warn");
  } finally {
    btn.disabled = false;
    btn.textContent = "⚡ 拉取逐字稿";
  }
}

async function copyText(text, okLabel) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(okLabel);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
    showToast(okLabel);
  }
}

// Event bindings
$("resolveForm").addEventListener("submit", (e) => {
  e.preventDefault();
  switchMobilePane("stage");
  handleResolveAndAutoFetch(true);
});

$("pasteGoBtn").addEventListener("click", async () => {
  try {
    const clip = (await navigator.clipboard.readText()).trim();
    if (!clip) {
      showToast("剪贴板为空，请先在小宇宙 App 点「分享 → 复制链接」");
      return;
    }
    $("urlInput").value = clip;
    switchMobilePane("stage");
    handleResolveAndAutoFetch(true);
  } catch {
    $("urlInput").focus();
    showToast("浏览器限制自动读剪贴板，请长按输入框粘贴后点「⚡ 解析提取」");
  }
});

$("fetchTranscriptBtn").addEventListener("click", (e) => {
  handleFetchTranscript(e.shiftKey);
});

$("playNowBtn").addEventListener("click", () => {
  const audio = $("audioEl");
  if (audio.paused) audio.play().catch(() => {});
  else audio.pause();
});

$("speedSelect").addEventListener("change", (e) => {
  $("audioEl").playbackRate = parseFloat(e.target.value);
});

$("audioEl").addEventListener("timeupdate", () => {
  if (!state.segments.length) return;
  const curMs = $("audioEl").currentTime * 1000;
  let found = -1;
  for (let i = 0; i < state.segments.length; i++) {
    if ((state.segments[i].startMs || 0) <= curMs + 300) found = i;
    else break;
  }
  if (found >= 0) highlightSegment(found, true);
});

$("transcriptFilter").addEventListener("input", (e) => {
  renderSegmentsList(e.target.value);
});

$("copyAiPromptBtn").addEventListener("click", () => {
  if (!state.transcript) return;
  const withComments = $("includeCommentsCheck").checked;
  const text =
    withComments && state.transcript.markdownWithPromptAndComments
      ? state.transcript.markdownWithPromptAndComments
      : state.transcript.markdownWithPrompt || state.transcript.markdown;
  copyText(text, "已复制「AI 讨论上下文 + 逐字稿」，快去粘贴给 AI！");
});

$("copyPlainMdBtn").addEventListener("click", () => {
  if (!state.transcript) return;
  copyText(state.transcript.markdown, "已复制纯 Markdown 逐字稿");
});

$("downloadMdBtn").addEventListener("click", () => {
  if (!state.transcript || !state.episode) return;
  const safeName = (state.episode.title || state.episode.eid).replace(/[\\/:*?"<>|]/g, "_");
  const blob = new Blob([state.transcript.markdown], { type: "text/markdown;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${safeName}.md`;
  a.click();
  URL.revokeObjectURL(a.href);
  showToast("已导出 .md 文件");
});

// Drawers & Tabs
$("authToggleBtn").addEventListener("click", () => {
  $("guidePanel").classList.add("hidden");
  $("authPanel").classList.toggle("hidden");
});
$("authCloseBtn").addEventListener("click", () => $("authPanel").classList.add("hidden"));

$("guideToggleBtn").addEventListener("click", () => {
  $("authPanel").classList.add("hidden");
  $("guidePanel").classList.toggle("hidden");
});
$("guideCloseBtn").addEventListener("click", () => $("guidePanel").classList.add("hidden"));

$("copyQuickApiBtn").addEventListener("click", () => {
  copyText($("quickApiExample").textContent, "已复制安卓 HTTP Shortcuts API 地址");
});

document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => switchAuthTab(tab.dataset.tab));
});

document.querySelectorAll(".mobile-tab").forEach((btn) => {
  btn.addEventListener("click", () => switchMobilePane(btn.dataset.pane));
});

$("clearHistoryBtn").addEventListener("click", () => {
  localStorage.removeItem(STORAGE_KEYS.history);
  renderHistory();
  showToast("已清空本机记录");
});

// Auth submit handlers
$("saveOwnerPassBtn").addEventListener("click", async () => {
  const pass = $("ownerPassInput").value.trim();
  if (!pass) {
    setMsg("authMsg", "请输入站长口令", "warn");
    return;
  }
  $("saveOwnerPassBtn").disabled = true;
  try {
    const res = await apiPost("/api/auth/verify", { ownerPassword: pass });
    if (res.ok && res.mode === "owner") {
      localStorage.setItem(STORAGE_KEYS.ownerPassword, pass);
      $("ownerPassInput").value = "";
      setMsg("authMsg", res.message || "站长口令已解锁", "ok");
      await refreshHealth();
      setTimeout(() => $("authPanel").classList.add("hidden"), 900);
    } else {
      setMsg("authMsg", res.error || "口令验证失败", "warn");
    }
  } finally {
    $("saveOwnerPassBtn").disabled = false;
  }
});

$("clearOwnerPassBtn").addEventListener("click", async () => {
  localStorage.removeItem(STORAGE_KEYS.ownerPassword);
  setMsg("authMsg", "已退出站长模式", "ok");
  await refreshHealth();
});

$("saveTokenBtn").addEventListener("click", async () => {
  const refreshToken = $("refreshTokenInput").value.trim();
  const accessToken = $("accessTokenInput").value.trim();
  if (!refreshToken && !accessToken) {
    setMsg("authMsg", "请至少填入 x-jike-refresh-token 或 x-jike-access-token", "warn");
    return;
  }
  $("saveTokenBtn").disabled = true;
  try {
    const res = await apiPost("/api/auth/verify", {
      refreshToken,
      accessToken,
      doRefresh: Boolean(refreshToken && !accessToken),
      saveLocal: true,
    });
    if (res.ok) {
      if (refreshToken) localStorage.setItem(STORAGE_KEYS.refreshToken, refreshToken);
      if (accessToken) localStorage.setItem(STORAGE_KEYS.accessToken, accessToken);
      if (res.rotatedTokens) saveRotatedTokens(res.rotatedTokens);
      $("refreshTokenInput").value = "";
      $("accessTokenInput").value = "";
      setMsg("authMsg", res.message || "Token 已保存到当前设备", "ok");
      await refreshHealth();
      setTimeout(() => $("authPanel").classList.add("hidden"), 900);
    } else {
      setMsg("authMsg", res.error || "Token 验证失败", "warn");
    }
  } finally {
    $("saveTokenBtn").disabled = false;
  }
});

$("clearTokenBtn").addEventListener("click", async () => {
  localStorage.removeItem(STORAGE_KEYS.refreshToken);
  localStorage.removeItem(STORAGE_KEYS.accessToken);
  if (state.runtime === "local-python") {
    await apiPost("/api/auth/clear").catch(() => {});
  }
  setMsg("authMsg", "已清除本机 Token", "ok");
  await refreshHealth();
});

// Boot: register PWA SW + handle Android Share Target / URL params
async function boot() {
  setupShortcutHints();
  renderHistory();
  await refreshHealth();

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }

  const params = new URLSearchParams(window.location.search);
  const sharedInput = [params.get("url"), params.get("text"), params.get("title")]
    .filter(Boolean)
    .join(" ")
    .trim();

  if (sharedInput) {
    $("urlInput").value = sharedInput;
    // Clean URL bar nicely without reloading
    window.history.replaceState({}, "", "/");
    await handleResolveAndAutoFetch(true);
  } else {
    const hist = loadLocalHistory();
    if (hist.length) {
      $("urlInput").value = `https://www.xiaoyuzhoufm.com/episode/${hist[0].eid}`;
    }
  }
}

boot();
