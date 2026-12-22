(() => {
  const MAX_FILES = 5;
  const MAX_TOTAL_BYTES = 50 * 1024 * 1024; // 50 MB
  const MAX_HISTORY_ITEMS = 5;
  const SIZE_EXCEEDED_MSG = "please put any file within 50 Mb";
  const STORAGE_KEY = "skyair_last_5_history_v1";
  const SIDEBAR_WIDTH_KEY = "skyair_sidebar_width_v1";
  const DEFAULT_SIDEBAR_W = 276;
  const MIN_SIDEBAR_W = 210;
  const MAX_SIDEBAR_W = 460;

  const state = {
    selectedFiles: [],
    uploadedFiles: [],
    sessionId: null,
    chunksCreated: 0,
    isUploading: false,
    isAsking: false,
    historyVisible: false, // Hidden by default
    history: [],
    isSliding: false,
  };



  // 1. Load saved chat when the page opens
let chatHistory = JSON.parse(localStorage.getItem("chat_history")) || [];
renderMessages(chatHistory);

// 2. Call this every time a new message is added
function addMessage(sender, text) {
  chatHistory.push({ sender, text });
  localStorage.setItem("chat_history", JSON.stringify(chatHistory));
  renderMessages(chatHistory);
}

// 3. Optional: Clear chat button
function clearChat() {
  localStorage.removeItem("chat_history");
  chatHistory = [];
}

  // DOM References
  const sidebar = document.getElementById("sidebar");
  const sidebarResizer = document.getElementById("sidebarResizer");
  const sidebarBackdrop = document.getElementById("sidebarBackdrop");
  const openSidebarBtn = document.getElementById("openSidebarBtn");
  const closeSidebarBtn = document.getElementById("closeSidebarBtn");

  const scrollTopSidebarBtn = document.getElementById("scrollTopSidebarBtn");
  const scrollTopHeaderBtn = document.getElementById("scrollTopHeaderBtn");
  const slideTopBtn = document.getElementById("slideTopBtn");
  const slideBottomBtn = document.getElementById("slideBottomBtn");
  const chatSlidebar = document.getElementById("chatSlidebar");
  const newChatBtn = document.getElementById("newChatBtn");

  const historyToggleBtn = document.getElementById("historyToggleBtn");
  const historyPanel = document.getElementById("historyPanel");
  const historyCountBadge = document.getElementById("historyCountBadge");
  const historyList = document.getElementById("historyList");
  const clearHistoryBtn = document.getElementById("clearHistoryBtn");
  const headerHistoryBtn = document.getElementById("headerHistoryBtn");
  const headerHistoryLabel = document.getElementById("headerHistoryLabel");

  const sidebarDocsCard = document.getElementById("sidebarDocsCard");
  const indexedMetaText = document.getElementById("indexedMetaText");
  const uploadedFilesList = document.getElementById("uploadedFilesList");

  const chatMain = document.getElementById("chatMain");
  const dragOverlay = document.getElementById("dragOverlay");
  const composerAttachBtn = document.getElementById("composerAttachBtn");
  const attachCountDot = document.getElementById("attachCountDot");
  const fileInput = document.getElementById("fileInput");
  const attachmentTray = document.getElementById("attachmentTray");
  const fileCountBadge = document.getElementById("fileCountBadge");
  const totalSizeText = document.getElementById("totalSizeText");
  const sizeProgressBar = document.getElementById("sizeProgressBar");
  const selectedFilesList = document.getElementById("selectedFilesList");
  const clearFilesBtn = document.getElementById("clearFilesBtn");
  const uploadBtn = document.getElementById("uploadBtn");
  const uploadBtnText = document.getElementById("uploadBtnText");

  const sessionStatusPill = document.getElementById("sessionStatusPill");
  const pipelineModeHint = document.getElementById("pipelineModeHint");
  const chatMessages = document.getElementById("chatMessages");
  const welcomeState = document.getElementById("welcomeState");
  const chatForm = document.getElementById("chatForm");
  const questionInput = document.getElementById("questionInput");
  const sendBtn = document.getElementById("sendBtn");
  const toastContainer = document.getElementById("toastContainer");

  function formatMB(bytes) { return (bytes / (1024 * 1024)).toFixed(2); }
  function formatSize(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${formatMB(bytes)} MB`;
  }
  function formatTime(date = new Date()) {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  function showToast(message, type = "info") {
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.textContent = message;
    toastContainer.appendChild(toast);
    setTimeout(() => toast.remove(), 3800);
  }

  // Adjustable Left Sidebar
  function applySidebarWidth(width) {
    const clamped = Math.max(MIN_SIDEBAR_W, Math.min(MAX_SIDEBAR_W, width));
    document.documentElement.style.setProperty("--sidebar-w", `${clamped}px`);
    return clamped;
  }

  function loadSidebarWidth() {
    try {
      const saved = parseInt(localStorage.getItem(SIDEBAR_WIDTH_KEY), 10);
      if (!Number.isNaN(saved)) applySidebarWidth(saved);
    } catch {}
  }

  function initSidebarResizer() {
    let dragging = false;

    const startDrag = (e) => {
      dragging = true;
      sidebarResizer.classList.add("dragging");
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
      e.preventDefault();
    };

    const onDrag = (e) => {
      if (!dragging) return;
      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      const nextWidth = applySidebarWidth(clientX);
      try { localStorage.setItem(SIDEBAR_WIDTH_KEY, String(nextWidth)); } catch {}
    };

    const stopDrag = () => {
      if (!dragging) return;
      dragging = false;
      sidebarResizer.classList.remove("dragging");
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };

    sidebarResizer.addEventListener("mousedown", startDrag);
    window.addEventListener("mousemove", onDrag);
    window.addEventListener("mouseup", stopDrag);
    sidebarResizer.addEventListener("dblclick", () => {
      const resetW = applySidebarWidth(DEFAULT_SIDEBAR_W);
      try { localStorage.setItem(SIDEBAR_WIDTH_KEY, String(resetW)); } catch {}
      showToast("Sidebar width reset.", "info");
    });
  }

  // Right-Side Slidebar Sync
  function syncSlidebarFromScroll() {
    if (state.isSliding) return;
    const maxScroll = Math.max(0, chatMessages.scrollHeight - chatMessages.clientHeight);
    if (maxScroll === 0) {
      chatSlidebar.value = "100";
      return;
    }
    const pct = Math.round((chatMessages.scrollTop / maxScroll) * 100);
    chatSlidebar.value = String(pct);
  }

  function handleSlidebarInput() {
    state.isSliding = true;
    const maxScroll = Math.max(0, chatMessages.scrollHeight - chatMessages.clientHeight);
    const pct = Number(chatSlidebar.value) / 100;
    chatMessages.scrollTop = pct * maxScroll;
    state.isSliding = false;
  }

  // History (Hidden by default)
  function setHistoryVisibility(visible) {
    state.historyVisible = visible;
    historyPanel.classList.toggle("hidden", !visible);
    historyToggleBtn.setAttribute("aria-expanded", String(visible));
    headerHistoryLabel.textContent = visible ? "Hide History" : "History";
  }

  function loadHistory() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) state.history = parsed.slice(0, MAX_HISTORY_ITEMS);
      }
    } catch { state.history = []; }
    renderHistory();
  }

  function saveHistory() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.history)); } catch {}
  }

  function addHistoryItem(question, msgId, modeLabel) {
    state.history.unshift({ id: msgId, question, time: formatTime(), mode: modeLabel });
    state.history = state.history.slice(0, MAX_HISTORY_ITEMS);
    saveHistory();
    renderHistory();
  }

  function renderHistory() {
    historyCountBadge.textContent = String(state.history.length);
    historyList.innerHTML = "";
    if (!state.history.length) {
      const empty = document.createElement("li");
      empty.className = "history-empty";
      empty.textContent = "No recent questions yet.";
      historyList.appendChild(empty);
      return;
    }
    state.history.forEach((item) => {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "history-item-btn";
      btn.addEventListener("click", () => {
        const target = document.getElementById(item.id);
        closeMobileSidebar();
        if (target) {
          target.scrollIntoView({ behavior: "smooth", block: "center" });
          target.classList.add("highlight");
          setTimeout(() => target.classList.remove("highlight"), 1400);
        } else {
          questionInput.value = item.question;
          autoResizeTextarea();
          updateSendBtn();
          questionInput.focus();
          showToast("Loaded question from recent history.", "info");
        }
      });
      const qSpan = document.createElement("span");
      qSpan.className = "history-q";
      qSpan.textContent = item.question;
      const meta = document.createElement("span");
      meta.className = "history-meta";
      meta.textContent = `${item.mode} · ${item.time}`;
      btn.appendChild(qSpan); btn.appendChild(meta); li.appendChild(btn);
      historyList.appendChild(li);
    });
  }

  function openMobileSidebar() { sidebar.classList.add("open"); sidebarBackdrop.classList.add("open"); }
  function closeMobileSidebar() { sidebar.classList.remove("open"); sidebarBackdrop.classList.remove("open"); }
  function scrollToTop() { chatMessages.scrollTo({ top: 0, behavior: "smooth" }); closeMobileSidebar(); }
  function scrollToBottom() { chatMessages.scrollTo({ top: chatMessages.scrollHeight, behavior: "smooth" }); }

  function updateSessionBadge() {
    if (state.sessionId) {
      sessionStatusPill.classList.remove("mode-default");
      sessionStatusPill.classList.add("mode-uploaded");
      sessionStatusPill.innerHTML = `<span class="status-dot dot-green"></span><span>${state.uploadedFiles.length} doc${state.uploadedFiles.length === 1 ? "" : "s"} active · ${state.chunksCreated} chunks</span>`;
      pipelineModeHint.textContent = "Answering from your uploaded documents";
    } else {
      sessionStatusPill.classList.add("mode-default");
      sessionStatusPill.classList.remove("mode-uploaded");
      sessionStatusPill.innerHTML = `<span class="status-dot dot-blue"></span><span>Ask anytime</span>`;
      pipelineModeHint.textContent = "Ask anytime · Default knowledge base active";
    }
  }

  // File Selection (max 5 .txt, 50 MB total)
  function getSelectedTotalBytes() { return state.selectedFiles.reduce((s, f) => s + f.size, 0); }

  function renderSelectedFiles() {
    const count = state.selectedFiles.length;
    const totalBytes = getSelectedTotalBytes();
    const pct = Math.min(100, (totalBytes / MAX_TOTAL_BYTES) * 100);

    attachmentTray.classList.toggle("hidden", count === 0);
    attachCountDot.classList.toggle("hidden", count === 0);
    attachCountDot.textContent = String(count);

    fileCountBadge.textContent = `${count} / ${MAX_FILES} file${count === 1 ? "" : "s"}`;
    totalSizeText.textContent = `${formatMB(totalBytes)} / 50 MB`;
    sizeProgressBar.style.width = `${pct}%`;
    sizeProgressBar.classList.toggle("warn", pct >= 80 && pct < 100);
    sizeProgressBar.classList.toggle("over", totalBytes > MAX_TOTAL_BYTES);

    selectedFilesList.innerHTML = "";
    state.selectedFiles.forEach((file, idx) => {
      const li = document.createElement("li");
      li.className = "file-chip";
      const name = document.createElement("span");
      name.className = "file-chip-name";
      name.textContent = file.name;
      name.title = file.name;
      const size = document.createElement("span");
      size.className = "file-chip-size";
      size.textContent = formatSize(file.size);
      const rm = document.createElement("button");
      rm.type = "button";
      rm.className = "file-remove-btn";
      rm.setAttribute("aria-label", `Remove ${file.name}`);
      rm.textContent = "×";
      rm.addEventListener("click", () => { state.selectedFiles.splice(idx, 1); renderSelectedFiles(); });
      li.appendChild(name); li.appendChild(size); li.appendChild(rm);
      selectedFilesList.appendChild(li);
    });

    uploadBtn.disabled = count === 0 || totalBytes > MAX_TOTAL_BYTES || state.isUploading;
  }

  function addFiles(fileList) {
    const incoming = Array.from(fileList || []);
    if (!incoming.length) return;
    let rejectedType = 0;
    let rejectedEmpty = 0;
    let working = [...state.selectedFiles];
    let runningBytes = working.reduce((s, f) => s + f.size, 0);

    for (const file of incoming) {
      if (!file.name.toLowerCase().endsWith(".txt")) { rejectedType++; continue; }
      if (file.size === 0) { rejectedEmpty++; continue; }
      if (working.length >= MAX_FILES) {
        showToast(`You can upload a maximum of ${MAX_FILES} .txt files at a time.`, "error");
        break;
      }
      if (runningBytes + file.size > MAX_TOTAL_BYTES) {
        showToast(SIZE_EXCEEDED_MSG, "error");
        break;
      }
      working.push(file);
      runningBytes += file.size;
    }

    if (rejectedType > 0) showToast("Only .txt files are allowed.", "error");
    if (rejectedEmpty > 0) showToast("Empty .txt files were skipped.", "error");
    state.selectedFiles = working;
    renderSelectedFiles();
  }

  // FastAPI POST /upload
  async function uploadDocuments() {
    if (!state.selectedFiles.length || state.isUploading) return;
    if (getSelectedTotalBytes() > MAX_TOTAL_BYTES) {
      showToast(SIZE_EXCEEDED_MSG, "error");
      return;
    }

    state.isUploading = true;
    uploadBtn.disabled = true;
    uploadBtnText.textContent = "Indexing...";

    const formData = new FormData();
    state.selectedFiles.forEach((file) => formData.append("files", file));

    try {
      const res = await fetch("/upload", { method: "POST", body: formData });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || `Upload failed (${res.status}).`);

      state.sessionId = data.session_id;
      state.uploadedFiles = data.files_uploaded || [];
      state.chunksCreated = data.chunks_created || 0;
      state.selectedFiles = [];
      renderSelectedFiles();
      updateSessionBadge();

      sidebarDocsCard.classList.remove("hidden");
      indexedMetaText.textContent = `Indexed · ${data.chunks_created} chunks (${data.total_size_mb} MB)`;
      uploadedFilesList.innerHTML = "";
      state.uploadedFiles.forEach((fname) => {
        const li = document.createElement("li"); li.textContent = fname; uploadedFilesList.appendChild(li);
      });

      appendSystemPill(
        `Uploaded ${state.uploadedFiles.length} file${state.uploadedFiles.length === 1 ? "" : "s"} (${data.total_size_mb} MB) · ${data.chunks_created} chunks ready.`
      );
      showToast("Documents indexed! You can ask questions now.", "success");
    } catch (err) {
      showToast(err.message || "Failed to upload documents.", "error");
    } finally {
      state.isUploading = false;
      uploadBtnText.textContent = "Upload & Index";
      renderSelectedFiles();
    }
  }

  // Message Rendering
  function hideWelcome() { if (welcomeState) welcomeState.style.display = "none"; }

  function appendSystemPill(text) {
    hideWelcome();
    const row = document.createElement("div"); row.className = "message-row system";
    const pill = document.createElement("div"); pill.className = "system-pill"; pill.textContent = text;
    row.appendChild(pill); chatMessages.appendChild(row);
    scrollToBottom();
    setTimeout(syncSlidebarFromScroll, 50);
  }

  function appendMessage(role, text, msgId = null) {
    hideWelcome();
    const row = document.createElement("div"); row.className = `message-row ${role}`;
    if (msgId) row.id = msgId;

    if (role === "assistant") {
      const avatar = document.createElement("div"); avatar.className = "avatar";
      avatar.setAttribute("aria-hidden", "true");
      avatar.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/></svg>`;
      row.appendChild(avatar);
    }

    const bubble = document.createElement("div"); bubble.className = "bubble";
    const content = document.createElement("div"); content.textContent = text; bubble.appendChild(content);
    const footer = document.createElement("div"); footer.className = "bubble-footer";
    const time = document.createElement("span"); time.textContent = formatTime(); footer.appendChild(time);

    if (role === "assistant") {
      const copyBtn = document.createElement("button");
      copyBtn.type = "button"; copyBtn.className = "copy-btn"; copyBtn.textContent = "Copy";
      copyBtn.addEventListener("click", () => copyText(text, copyBtn));
      footer.appendChild(copyBtn);
    }

    bubble.appendChild(footer); row.appendChild(bubble);
    chatMessages.appendChild(row);
    scrollToBottom();
    setTimeout(syncSlidebarFromScroll, 50);
  }

  function appendTypingIndicator() {
    hideWelcome();
    const row = document.createElement("div"); row.className = "message-row assistant";
    const avatar = document.createElement("div"); avatar.className = "avatar";
    avatar.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/></svg>`;
    const bubble = document.createElement("div"); bubble.className = "bubble";
    bubble.innerHTML = `<div class="typing-dots"><span></span><span></span><span></span></div>`;
    row.appendChild(avatar); row.appendChild(bubble);
    chatMessages.appendChild(row);
    scrollToBottom();
    return row;
  }

  function copyText(text, btn) {
    const done = () => { btn.textContent = "Copied"; setTimeout(() => (btn.textContent = "Copy"), 1500); };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
    } else {
      fallbackCopy(text, done);
    }
  }
  function fallbackCopy(text, done) {
    const ta = document.createElement("textarea"); ta.value = text;
    ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); done(); } catch { showToast("Unable to copy text.", "error"); }
    ta.remove();
  }

  // FastAPI POST /ask (works BEFORE or AFTER doc upload)
  async function handleAsk(raw) {
    const question = raw.trim();
    if (!question || state.isAsking) return;

    state.isAsking = true; updateSendBtn();
    const msgId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    appendMessage("user", question, msgId);
    addHistoryItem(question, msgId, state.sessionId ? "Uploaded" : "Default KB");

    questionInput.value = "";
    autoResizeTextarea();
    const typing = appendTypingIndicator();

    try {
      const payload = { question };
      if (state.sessionId) payload.session_id = state.sessionId;

      const res = await fetch("/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      typing.remove();
      if (!res.ok) throw new Error(data.detail || `Request failed (${res.status}).`);
      appendMessage("assistant", data.answer || "No answer returned.");
    } catch (err) {
      typing.remove();
      appendMessage("assistant", `Sorry, I couldn't reach the Skyair pipeline: ${err.message || "Unknown error."}`);
      showToast(err.message || "Failed to get answer.", "error");
    } finally {
      state.isAsking = false;
      updateSendBtn();
    }
  }

  // FastAPI DELETE /sessions/{session_id}
  function resetSession() {
    if (state.sessionId) {
      fetch(`/sessions/${encodeURIComponent(state.sessionId)}`, { method: "DELETE" }).catch(() => {});
    }
    state.sessionId = null; state.uploadedFiles = []; state.chunksCreated = 0; state.selectedFiles = [];
    sidebarDocsCard.classList.add("hidden"); uploadedFilesList.innerHTML = "";
    renderSelectedFiles(); updateSessionBadge();
    Array.from(chatMessages.querySelectorAll(".message-row")).forEach((el) => el.remove());
    if (welcomeState) welcomeState.style.display = "";
    syncSlidebarFromScroll();
    closeMobileSidebar();
    showToast("Started a new chat session.", "info");
  }

  function autoResizeTextarea() {
    questionInput.style.height = "auto";
    questionInput.style.height = `${Math.min(questionInput.scrollHeight, 140)}px`;
  }
  function updateSendBtn() { sendBtn.disabled = state.isAsking || !questionInput.value.trim().length; }

  // Event Listeners
  openSidebarBtn.addEventListener("click", openMobileSidebar);
  closeSidebarBtn.addEventListener("click", closeMobileSidebar);
  sidebarBackdrop.addEventListener("click", closeMobileSidebar);

  scrollTopSidebarBtn.addEventListener("click", scrollToTop);
  scrollTopHeaderBtn.addEventListener("click", scrollToTop);
  slideTopBtn.addEventListener("click", scrollToTop);
  slideBottomBtn.addEventListener("click", scrollToBottom);
  chatMessages.addEventListener("scroll", syncSlidebarFromScroll);
  chatSlidebar.addEventListener("input", handleSlidebarInput);

  newChatBtn.addEventListener("click", resetSession);

  historyToggleBtn.addEventListener("click", () => setHistoryVisibility(!state.historyVisible));
  headerHistoryBtn.addEventListener("click", () => {
    const next = !state.historyVisible;
    setHistoryVisibility(next);
    if (next && window.innerWidth <= 860) openMobileSidebar();
  });
  clearHistoryBtn.addEventListener("click", () => {
    state.history = []; saveHistory(); renderHistory(); showToast("Cleared recent chat history.", "info");
  });

  composerAttachBtn.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", (e) => { addFiles(e.target.files); fileInput.value = ""; });
  clearFilesBtn.addEventListener("click", () => { state.selectedFiles = []; renderSelectedFiles(); });
  uploadBtn.addEventListener("click", uploadDocuments);

  let dragDepth = 0;
  chatMain.addEventListener("dragenter", (e) => { e.preventDefault(); dragDepth++; dragOverlay.classList.remove("hidden"); });
  chatMain.addEventListener("dragover", (e) => e.preventDefault());
  chatMain.addEventListener("dragleave", (e) => { e.preventDefault(); dragDepth = Math.max(0, dragDepth - 1); if (dragDepth === 0) dragOverlay.classList.add("hidden"); });
  chatMain.addEventListener("drop", (e) => { e.preventDefault(); dragDepth = 0; dragOverlay.classList.add("hidden"); if (e.dataTransfer?.files) addFiles(e.dataTransfer.files); });

  questionInput.addEventListener("input", () => { autoResizeTextarea(); updateSendBtn(); });
  questionInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (!sendBtn.disabled) handleAsk(questionInput.value); }
  });
  chatForm.addEventListener("submit", (e) => { e.preventDefault(); handleAsk(questionInput.value); });
  document.querySelectorAll(".starter-chip").forEach((chip) => chip.addEventListener("click", () => handleAsk(chip.getAttribute("data-prompt") || "")));

  // Verify FastAPI connection silently
  fetch("/health").catch(() => null);

  loadSidebarWidth();
  initSidebarResizer();
  loadHistory();
  setHistoryVisibility(false);
  renderSelectedFiles();
  updateSessionBadge();
  syncSlidebarFromScroll();
})();
