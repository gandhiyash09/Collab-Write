const socket = io();

const landingSection = document.getElementById("landing");
const mainApp = document.getElementById("main-app");
const roomInput = document.getElementById("landingRoomId");
const usernameInput = document.getElementById("landingUsername");
const joinBtn = document.getElementById("landingJoinBtn");
const createRoomBtn = document.getElementById("createRoomBtn");
const languageSelect = document.getElementById("languageSelect");
const headerRoomInput = document.getElementById("roomId");
const shareLinkBtn = document.getElementById("shareLinkBtn");
const runBtn = document.getElementById("runBtn");
const commitBtn = document.getElementById("commitBtn");
const commitMessageInput = document.getElementById("commitMessage");
const commitListEl = document.getElementById("commitList");
const copyCodeBtn = document.getElementById("copyCodeBtn");
const downloadCodeBtn = document.getElementById("downloadCodeBtn");
const clearOutputBtn = document.getElementById("clearOutputBtn");
const statusEl = document.getElementById("status");
const notificationsEl = document.getElementById("notifications");
const userListEl = document.getElementById("userList");
const outputEl = document.getElementById("output");
const editorContainer = document.getElementById("editor-wrapper");
const outputWrapper = document.getElementById("output-wrapper");
const viewerBanner = document.getElementById("viewerBanner");

const infoRoomId = document.getElementById("infoRoomId");
const infoLanguage = document.getElementById("infoLanguage");
const infoUserCount = document.getElementById("infoUserCount");
const infoUserRole = document.getElementById("infoUserRole");

let currentRoom = null;
let currentUsername = null;
let currentLanguage = "javascript";
let currentRole = "collaborator";
let ignoreRemote = false;
let isExecuting = false;
let userId = null;
const remoteCursors = {};
const remoteCursorColors = {};
const activeUsers = new Map();
let commitHistory = [];

const editorTextArea = document.getElementById("editor");
if (!editorTextArea) throw new Error("Editor textarea#editor not found.");

const editor = CodeMirror.fromTextArea(editorTextArea, {
  lineNumbers: true,
  mode: "javascript",
  theme: "default",
  tabSize: 2,
  indentUnit: 2,
  autofocus: true,
  lineWrapping: true,
  matchBrackets: true,
  autoCloseBrackets: true,
  extraKeys: {
    Tab: (cm) => cm.execCommand("indentMore"),
    "Ctrl-Space": "autocomplete",
  },
  hintOptions: { hint: CodeMirror.hint.anyword },
});

function getCodeMirrorMode(language) {
  switch (language) {
    case "python":
      return "python";
    case "cpp":
    case "c":
      return "text/x-c++src";
    case "java":
      return "text/x-java";
    default:
      return "javascript";
  }
}

function setEditorMode(language) {
  currentLanguage = language || "javascript";
  editor.setOption("mode", getCodeMirrorMode(currentLanguage));
}

setEditorMode(currentLanguage);

if (languageSelect) {
  languageSelect.addEventListener("change", () => {
    if (languageSelect.value) {
      currentLanguage = languageSelect.value;
      setEditorMode(currentLanguage);
    }
  });
}

function setStatus(text) {
  if (statusEl) statusEl.textContent = text;
}

function notify(text) {
  if (notificationsEl) notificationsEl.textContent = text;
}

const shareLinkDisplay = document.createElement("span");

function updateShareLink(roomId) {
  const query = new URLSearchParams(window.location.search);
  query.set("roomId", roomId);
  if (currentLanguage) query.set("lang", currentLanguage);

  const shareUrl = `${window.location.origin}${window.location.pathname}?${query.toString()}`;
  window.history.replaceState(null, "", shareUrl);

  if (shareLinkBtn) shareLinkBtn.disabled = false;
  shareLinkDisplay.className = "share-link";
  shareLinkDisplay.innerHTML = `<span>${shareUrl}</span>`;

  if (!shareLinkDisplay.parentElement && shareLinkBtn?.parentElement) {
    shareLinkBtn.parentElement.insertBefore(
      shareLinkDisplay,
      shareLinkBtn.nextSibling,
    );
  }
}

function copyShareLink() {
  navigator.clipboard
    .writeText(window.location.href)
    .then(() => notify("Room link copied!"))
    .catch(() => notify("Unable to copy link."));
}

if (shareLinkBtn) {
  shareLinkBtn.disabled = true;
  shareLinkBtn.addEventListener("click", copyShareLink);
}

function updatePermissionUI() {
  const isViewer = currentRole === "viewer";

  editor.setOption("readOnly", isViewer ? "nocursor" : false);
  if (runBtn) runBtn.disabled = isViewer || isExecuting;
  if (commitBtn) commitBtn.disabled = isViewer;
  if (commitMessageInput) commitMessageInput.disabled = isViewer;
  if (languageSelect) languageSelect.disabled = isViewer;

  if (viewerBanner) {
    if (isViewer) viewerBanner.classList.add("visible");
    else viewerBanner.classList.remove("visible");
  }

  if (infoRoomId) infoRoomId.textContent = currentRoom || "-";
  if (infoLanguage) infoLanguage.textContent = currentLanguage || "-";
  if (infoUserRole) {
    infoUserRole.textContent = currentRole;
    infoUserRole.className = "role-pill";
    infoUserRole.classList.add(currentRole);
  }
}

function updateUserList(users) {
  activeUsers.clear();
  (users || []).forEach((user) => {
    if (user?.username) {
      activeUsers.set(user.username, {
        userId: user.userId || user.socketId,
        username: user.username,
        role: user.role || "collaborator",
      });
    }
  });
  renderUserList();
}

function addActiveUser(user) {
  if (user?.username) {
    activeUsers.set(user.username, {
      userId: user.userId,
      username: user.username,
      role: user.role || "collaborator",
    });
    renderUserList();
  }
}

function removeActiveUser(id) {
  if (!id) return;
  for (const [username, user] of activeUsers.entries()) {
    if (user.userId === id) {
      activeUsers.delete(username);
      break;
    }
  }
  renderUserList();
}

function makeRolePill(role) {
  const span = document.createElement("span");
  span.className = `role-pill ${role || "collaborator"}`;
  span.textContent = role || "collaborator";
  return span;
}

function renderUserList() {
  if (!userListEl) return;
  userListEl.innerHTML = "";

  if (activeUsers.size === 0) {
    userListEl.innerHTML = '<div class="user-item">No users yet</div>';
    return;
  }

  const isOwnerRole = currentRole === "owner";

  for (const user of activeUsers.values()) {
    const item = document.createElement("div");
    item.className = "user-item";

    const nameLabel = document.createElement("div");
    nameLabel.textContent =
      user.username === currentUsername
        ? `You(${user.username})`
        : user.username;

    item.appendChild(nameLabel);
    item.appendChild(makeRolePill(user.role));

    if (isOwnerRole && user.username !== currentUsername) {
      const selector = document.createElement("select");
      selector.className = "role-select";

      ["collaborator", "viewer"].forEach((r) => {
        const opt = document.createElement("option");
        opt.value = r;
        opt.textContent = r.charAt(0).toUpperCase() + r.slice(1);
        if (user.role === r) opt.selected = true;
        selector.appendChild(opt);
      });

      selector.addEventListener("change", () =>
        requestRoleChange(user.username, selector.value),
      );
      item.appendChild(selector);
    }

    userListEl.appendChild(item);
  }
}

function requestRoleChange(targetUsername, role) {
  if (currentRole !== "owner" || !currentRoom) {
    notify("Only the room owner can change roles.");
    return;
  }
  socket.emit(
    "set-role",
    { roomId: currentRoom, targetUsername, role },
    (response) => {
      if (!response?.ok) {
        notify(response?.message || "Unable to update role.");
        return;
      }
      notify(`Role updated for ${targetUsername}.`);
    },
  );
}

function getCursorColor(id) {
  if (remoteCursorColors[id]) return remoteCursorColors[id];
  const palette = [
    "#3b82f6",
    "#f97316",
    "#14b8a6",
    "#eab308",
    "#f43f5e",
    "#8b5cf6",
    "#22c55e",
  ];
  const idx =
    Array.from(id).reduce((s, c) => s + c.charCodeAt(0), 0) % palette.length;
  remoteCursorColors[id] = palette[idx];
  return remoteCursorColors[id];
}

function clearRemoteCursor(id) {
  const marker = remoteCursors[id];
  if (marker) {
    marker.clear();
    delete remoteCursors[id];
  }
}

function updateRemoteCursor(id, position, name) {
  clearRemoteCursor(id);
  const pos = editor.posFromIndex(Math.max(0, position));
  const cursorEl = document.createElement("span");

  cursorEl.className = "remote-cursor";
  cursorEl.style.background = getCursorColor(id);
  cursorEl.title = name || `User ${id.slice(0, 4)} `;

  const label = document.createElement("span");
  label.className = "remote-cursor-label";
  label.textContent = name || id.slice(0, 4);
  label.style.background = getCursorColor(id);

  cursorEl.appendChild(label);
  remoteCursors[id] = editor
    .getDoc()
    .setBookmark(pos, { widget: cursorEl, insertLeft: true });
}

function initializeFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const roomId = params.get("roomId") || params.get("room");
  const name = params.get("name");
  const lang = params.get("lang");

  if (roomId && roomInput) roomInput.value = roomId;
  if (name && usernameInput) usernameInput.value = name;
  if (lang && languageSelect) {
    languageSelect.value = lang;
    currentLanguage = lang;
    setEditorMode(lang);
  }
}
initializeFromUrl();

function showApp(roomId) {
  if (landingSection) landingSection.classList.add("hidden");
  if (mainApp) mainApp.classList.remove("hidden");
  if (editorContainer) editorContainer.classList.remove("hidden");
  if (outputWrapper) outputWrapper.classList.remove("hidden");

  if (headerRoomInput) headerRoomInput.value = roomId;
  if (roomInput) roomInput.value = roomId;

  // Note: Refreshing CodeMirror after display change to recalculate gutters
  setTimeout(() => {
    editor.refresh();
  }, 10);
}

function joinRoom(roomId, username) {
  if (!roomId?.trim()) {
    setStatus("Enter a valid room ID.");
    return;
  }
  if (!username?.trim()) {
    setStatus("Enter your display name.");
    return;
  }

  currentRoom = roomId;
  currentUsername = username.trim();
  currentLanguage = languageSelect?.value || "javascript";

  showApp(roomId);
  updateShareLink(roomId);
  setStatus(`Joining ${roomId}…`);
  notify("Connecting…");

  socket.emit(
    "join-room",
    { roomId, username: currentUsername, language: currentLanguage },
    (response) => {
      if (!response?.ok) {
        setStatus("Join failed");
        notify(response?.message || "Unable to join the room.");
        return;
      }
      if (response.language) {
        currentLanguage = response.language;
        setEditorMode(currentLanguage);
        if (languageSelect) languageSelect.value = currentLanguage;
      }
      setStatus(`Editing ${roomId} `);
      notify(`Connected to ${roomId}.`);
    },
  );
}

function createRoomId() {
  return `room-${Math.random().toString(36).slice(2, 10)}`;
}

if (joinBtn) {
  joinBtn.addEventListener("click", (e) => {
    e.preventDefault();
    let roomId = roomInput?.value.trim();
    const username = usernameInput?.value.trim();
    if (!roomId) {
      roomId = createRoomId();
      if (roomInput) roomInput.value = roomId;
    }
    joinRoom(roomId, username);
  });
}

if (createRoomBtn) {
  createRoomBtn.addEventListener("click", (e) => {
    e.preventDefault();
    const roomId = createRoomId();
    if (roomInput) roomInput.value = roomId;
    const username = usernameInput?.value.trim();
    joinRoom(roomId, username);
  });
}

if (runBtn) {
  runBtn.addEventListener("click", async () => {
    if (isExecuting || !currentRoom) return;
    if (currentRole === "viewer") {
      notify("Viewers cannot run code.");
      setStatus("Viewer mode — run disabled.");
      return;
    }

    const code = editor.getValue();
    const lang = currentLanguage || languageSelect?.value || "javascript";

    runBtn.disabled = true;
    if (commitBtn) commitBtn.disabled = true;
    isExecuting = true;
    setStatus("Running…");
    outputEl.textContent = "Running in Docker…";

    try {
      const resp = await fetch("/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, language: lang }),
      });
      const result = await resp.json();

      if (!resp.ok) {
        outputEl.textContent = `Error: ${result.error || result.output || "Execution failed."} `;
        setStatus("Execution error");
        notify("Execution failed.");
        return;
      }

      outputEl.textContent = result.output || "<no output>";
      outputEl.scrollTop = outputEl.scrollHeight;
      setStatus("Done");
      notify("Code executed.");
    } catch (err) {
      outputEl.textContent = err.message || "Failed to reach server.";
      setStatus("Execution error");
      notify("Failed to connect to execution engine.");
    } finally {
      runBtn.disabled = false;
      if (commitBtn) commitBtn.disabled = currentRole === "viewer";
      isExecuting = false;
    }
  });
}

if (clearOutputBtn) {
  clearOutputBtn.addEventListener("click", () => {
    outputEl.textContent = "No output yet.";
    notify("Output cleared.");
  });
}

if (copyCodeBtn) {
  copyCodeBtn.addEventListener("click", () => {
    navigator.clipboard
      .writeText(editor.getValue())
      .then(() => notify("Code copied."))
      .catch(() => notify("Copy failed."));
  });
}

if (downloadCodeBtn) {
  downloadCodeBtn.addEventListener("click", () => {
    const ext =
      currentLanguage === "python"
        ? "py"
        : currentLanguage === "cpp"
          ? "cpp"
          : currentLanguage === "c"
            ? "c"
            : currentLanguage === "java"
              ? "java"
              : "js";
    const name = `code.${ext} `;
    const blob = new Blob([editor.getValue()], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");

    a.download = name;
    a.href = url;
    a.click();

    URL.revokeObjectURL(url);
    notify(`Downloaded ${name}.`);
  });
}

if (commitBtn) {
  commitBtn.addEventListener("click", () => {
    if (!currentRoom) {
      setStatus("Join a room first.");
      return;
    }
    if (currentRole === "viewer") {
      notify("Viewers cannot commit.");
      return;
    }

    const message = commitMessageInput?.value.trim() || "No message";
    socket.emit("create-commit", {
      roomId: currentRoom,
      username: currentUsername,
      message,
      code: editor.getValue(),
    });

    if (commitMessageInput) commitMessageInput.value = "";
    notify("Commit saved.");
  });
}

function renderCommitHistory() {
  if (!commitListEl) return;
  commitListEl.innerHTML = "";

  if (!commitHistory.length) {
    commitListEl.innerHTML = '<div class="user-item">No commits yet</div>';
    return;
  }

  commitHistory
    .slice()
    .reverse()
    .forEach((commit) => {
      const item = document.createElement("div");
      item.className = "user-item commit-item";

      const meta = document.createElement("div");
      meta.className = "commit-meta";

      const author = document.createElement("span");
      author.className = "commit-author";
      author.textContent = commit.username || "Unknown";

      const msg = document.createElement("span");
      msg.className = "commit-msg";
      msg.title = commit.message || "No message";
      msg.textContent = commit.message || "No message";

      const time = document.createElement("span");
      time.className = "commit-time";
      time.textContent = new Date(commit.timestamp).toLocaleString();

      meta.appendChild(author);
      meta.appendChild(msg);
      meta.appendChild(time);

      const previewText = (
        commit.preview || (commit.code || "").split("\n").slice(0, 6).join("\n")
      ).trim();
      const preview = document.createElement("pre");
      preview.className = "commit-preview";
      preview.textContent = previewText || "<empty>";

      const actions = document.createElement("div");
      actions.className = "commit-actions";

      const viewBtn = document.createElement("button");
      viewBtn.type = "button";
      viewBtn.className = "secondary-btn";
      viewBtn.style.cssText = "padding:6px 10px;font-size:.8rem;flex:1;";
      viewBtn.textContent = "View in output";
      viewBtn.addEventListener("click", () => previewCommit(commit));

      const restoreBtn = document.createElement("button");
      restoreBtn.type = "button";
      restoreBtn.className = "secondary-btn";
      restoreBtn.style.cssText = "padding:6px 10px;font-size:.8rem;flex:1;";
      restoreBtn.textContent = "Restore";
      restoreBtn.disabled = currentRole === "viewer";
      restoreBtn.addEventListener("click", () => restoreCommit(commit));

      actions.appendChild(viewBtn);
      actions.appendChild(restoreBtn);

      item.appendChild(meta);
      item.appendChild(preview);
      item.appendChild(actions);
      commitListEl.appendChild(item);
    });
}

function previewCommit(commit) {
  const header = `── Commit snapshot ──\nAuthor: ${commit.username} \nTime: ${new Date(commit.timestamp).toLocaleString()} \nMessage: ${commit.message || "No message"} \n${"─".repeat(40)} \n`;
  outputEl.textContent = header + (commit.code || "<empty commit>");
  outputEl.scrollTop = outputEl.scrollHeight;
  setStatus("Previewing commit");
  notify(`Showing commit by ${commit.username}.`);
}

function restoreCommit(commit) {
  if (currentRole === "viewer") {
    notify("Viewers cannot restore commits.");
    return;
  }

  if (!confirm(`Are you sure you want to restore this version ? `)) return;

  socket.emit("restore-document", {
    roomId: currentRoom,
    code: commit.code || "",
    restorer: currentUsername,
  });
}

socket.on("connect", () => {
  userId = socket.id;
  setStatus("Connected. Enter a room to start.");
  notify("Connected to server.");

  if (currentRoom && currentUsername) {
    notify("Reconnecting to room…");
    socket.emit("join-room", {
      roomId: currentRoom,
      username: currentUsername,
      language: currentLanguage,
    });
  }
});

socket.on("disconnect", () => {
  setStatus("Disconnected — waiting to reconnect…");
  notify("Connection lost.");
});

socket.on("load-document", (payload) => {
  const doc = typeof payload === "string" ? payload : payload?.document;
  const language = typeof payload === "object" ? payload.language : undefined;
  const commits = typeof payload === "object" ? payload.commits : [];
  const role = typeof payload === "object" ? payload.currentRole : undefined;
  const owner = typeof payload === "object" ? payload.owner : undefined;

  if (language) {
    currentLanguage = language;
    setEditorMode(language);
    if (languageSelect) languageSelect.value = language;
  }
  if (role) {
    currentRole = role;
  }

  updatePermissionUI();
  if (Array.isArray(commits)) {
    commitHistory = commits;
    renderCommitHistory();
  }

  ignoreRemote = true;
  editor.setValue(doc || "");
  ignoreRemote = false;

  setStatus(`Editing ${currentRoom} `);

  if (payload?.isRestore) {
    if (payload.restorer && payload.restorer !== currentUsername) {
      notify(`Document restored by ${payload.restorer} `);
    } else {
      notify("Document restored.");
    }
  } else {
    notify(`Document loaded.`);
  }
});

socket.on("receive-edit", (payload) => {
  if (ignoreRemote) return;

  const doc = typeof payload === "string" ? payload : payload?.document;
  const edit = payload?.edit;
  if (typeof doc !== "string") return;

  const currentText = editor.getValue();
  if (currentText === doc) return;

  ignoreRemote = true;

  if (edit) {
    try {
      const fromPos = editor.posFromIndex(edit.from);
      const toPos = editor.posFromIndex(edit.to);
      editor.replaceRange(edit.text, fromPos, toPos);

      if (editor.getValue() !== doc) {
        editor.setValue(doc);
      }
    } catch (err) {
      editor.setValue(doc);
    }
  } else {
    const prevCursor = editor.getCursor();
    editor.setValue(doc);
    const safeLine = Math.min(prevCursor.line, editor.lineCount() - 1);
    const safeCh = Math.min(
      prevCursor.ch,
      editor.getLine(safeLine)?.length ?? 0,
    );
    editor.setCursor({ line: safeLine, ch: safeCh });
  }

  ignoreRemote = false;
});

socket.on("room-info", ({ clients, clientCount }) => {
  if (infoUserCount) infoUserCount.textContent = clientCount || 0;
  updateUserList(clients);

  const me = clients?.find((c) => c.username === currentUsername);
  if (me?.role) {
    currentRole = me.role;
  }

  updatePermissionUI();
});

socket.on("role-changed", ({ role }) => {
  if (role) {
    currentRole = role;
    updatePermissionUI();
    notify(`Your role was changed to "${role}".`);
  }
});

socket.on("commit-history", (commits) => {
  if (Array.isArray(commits)) {
    commitHistory = commits;
    renderCommitHistory();
    notify("Commit history updated.");
  }
});

socket.on("user-joined", ({ userId: joinedId, username, role }) => {
  addActiveUser({ userId: joinedId, username, role });
  if (joinedId !== userId) notify(`${username || "Someone"} joined.`);
});

socket.on("user-left", ({ userId: leftId, username }) => {
  removeActiveUser(leftId);
  if (leftId !== userId) {
    notify(`${username || "Someone"} left.`);
    clearRemoteCursor(leftId);
  }
});

socket.on("room-error", ({ message }) => {
  if (message) {
    notify(message);
    setStatus("Room error");
  }
});

socket.on("user-cursor", ({ userId: remoteId, username, position }) => {
  if (remoteId === userId) return;
  updateRemoteCursor(remoteId, position, username);
});

editor.on("changes", (instance, changes) => {
  if (!currentRoom || ignoreRemote || currentRole === "viewer") return;

  for (const change of changes) {
    const insertedText = change.text.join("\n");
    const removedText = change.removed.join("\n");
    const fromIndex = instance.indexFromPos(change.from);

    // By tracking exact removed text length, we determine toIndex correctly without
    // relying on `indexFromPos(change.to)` which calculates dynamically against the newly shortened text
    const toIndex = fromIndex + removedText.length;

    const edit = { from: fromIndex, to: toIndex, text: insertedText };
    const clientEditId = window.crypto.randomUUID();

    socket.emit(
      "send-edit",
      { roomId: currentRoom, edit, clientEditId },
      (response) => {
        if (!response?.ok) {
          setStatus("Sync issue");
          notify(response?.message || "Edit could not be synced.");
        }
      },
    );
  }
});

editor.on("cursorActivity", (instance) => {
  if (!currentRoom || ignoreRemote) return;
  const cursor = instance.getCursor();
  const index = instance.indexFromPos(cursor);
  socket.emit("cursor-update", { roomId: currentRoom, position: index });
});
