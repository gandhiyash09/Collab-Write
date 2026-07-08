const documentManager = require("../concurrency-engine/documentManager");
const roomManager = require("../concurrency-engine/roomManager");
const roomStore = require("./roomStore");
const processedEdits = {};
const MAX_PROCESSED = 60;

function markProcessed(roomId, clientEditId) {
  if (!clientEditId) return;
  if (!processedEdits[roomId]) processedEdits[roomId] = [];
  processedEdits[roomId].push(clientEditId);
  if (processedEdits[roomId].length > MAX_PROCESSED) {
    processedEdits[roomId].shift();
  }
}

function isProcessed(roomId, clientEditId) {
  if (!clientEditId || !processedEdits[roomId]) return false;
  return processedEdits[roomId].includes(clientEditId);
}

function buildParticipants(roomId) {
  return roomManager.getClients(roomId).map((client) => ({
    ...client,
    role: roomStore.getRole(roomId, client.username) || "collaborator",
  }));
}

function broadcastRoomInfo(io, roomId) {
  const clients = buildParticipants(roomId);
  io.in(roomId).emit("room-info", {
    roomId,
    clientCount: clients.length,
    clients,
  });
}

function sendRoomInfo(socket, roomId) {
  const clients = buildParticipants(roomId);
  socket.emit("room-info", {
    roomId,
    clientCount: clients.length,
    clients,
  });
}

/**
 * Look up username by the current socket.id.
 * With username-keyed roomManager, getClients returns { socketId, username }.
 */
function getClientUsername(roomId, socketId) {
  const client = roomManager
    .getClients(roomId)
    .find((entry) => entry.socketId === socketId);
  return client?.username || null;
}

function isOwner(roomId, username) {
  return roomStore.getOwner(roomId) === username;
}

function setupSocketHandlers(io) {
  io.on("connection", (socket) => {
    socket.on("join-room", (payload, callback = () => {}) => {
      const roomId = typeof payload === "string" ? payload : payload?.roomId;
      const username =
        typeof payload?.username === "string" ? payload.username.trim() : "";
      const reqLanguage =
        typeof payload?.language === "string" ? payload.language : "javascript";

      if (!roomId || !roomId.trim()) {
        const message = "Room ID is required.";
        socket.emit("room-error", { message });
        return callback({ ok: false, message });
      }

      const effectiveUsername = username || `User ${socket.id.slice(0, 4)}`;
      const persistedRoom = roomStore.getRoom(roomId);
      const roomLanguage =
        persistedRoom?.language || reqLanguage || "javascript";
      const persistedDocument = persistedRoom?.document || "";
      const persistedCommits = Array.isArray(persistedRoom?.commits)
        ? persistedRoom.commits
        : [];
      const roomOwner = persistedRoom?.owner || effectiveUsername;

      roomStore.createRoom(roomId, {
        language: roomLanguage,
        document: persistedDocument,
        commits: persistedCommits,
        owner: roomOwner,
        roles: persistedRoom?.roles || {},
      });
      if (!persistedRoom?.owner) {
        roomStore.setOwner(roomId, effectiveUsername);
      }
      roomStore.setLanguage(roomId, roomLanguage);

      const effectiveRole = roomStore.getRole(roomId, effectiveUsername);
      // Evict stale presence entries before joining
      roomManager.removeClientByUsername(roomId, effectiveUsername);

      documentManager.createRoom(roomId, persistedDocument);
      roomManager.addClient(roomId, socket.id, effectiveUsername);
      socket.join(roomId);
      socket.emit("load-document", {
        document: persistedDocument,
        language: roomLanguage,
        commits: persistedCommits,
        currentRole: effectiveRole,
        owner: roomStore.getOwner(roomId),
      });

      sendRoomInfo(socket, roomId);
      socket.to(roomId).emit("user-joined", {
        userId: socket.id,
        username: effectiveUsername,
        role: effectiveRole,
      });
      broadcastRoomInfo(io, roomId);

      callback({
        ok: true,
        roomId,
        language: roomLanguage,
        document: persistedDocument,
        commits: persistedCommits,
        currentRole: effectiveRole,
        owner: roomStore.getOwner(roomId),
      });
    });
    socket.on(
      "send-edit",
      ({ roomId, edit, clientEditId } = {}, callback = () => {}) => {
        const username = getClientUsername(roomId, socket.id);
        const role = username ? roomStore.getRole(roomId, username) : null;

        if (
          !roomId ||
          !edit ||
          typeof edit.from !== "number" ||
          typeof edit.to !== "number" ||
          typeof edit.text !== "string"
        ) {
          return callback({ ok: false, message: "Invalid edit payload." });
        }

        if (role === "viewer") {
          return callback({
            ok: false,
            message: "Viewers cannot edit the document.",
          });
        }
        if (clientEditId && isProcessed(roomId, clientEditId)) {
          return callback({ ok: true, duplicate: true });
        }
        if (clientEditId) markProcessed(roomId, clientEditId);

        const operation = documentManager.enqueueOperation(roomId, edit);
        if (!operation) {
          return callback({ ok: false, message: "Unable to apply edit." });
        }

        const updatedDocument = documentManager.getDocument(roomId);
        roomStore.updateDocument(roomId, updatedDocument);
        socket.to(roomId).emit("receive-edit", {
          document: updatedDocument,
          edit: edit,
        });
        callback({ ok: true, duplicate: false });
      },
    );
    socket.on("cursor-update", ({ roomId, position } = {}) => {
      const username =
        getClientUsername(roomId, socket.id) || `User ${socket.id.slice(0, 4)}`;
      socket.to(roomId).emit("user-cursor", {
        userId: socket.id,
        username,
        position,
      });
    });
    socket.on("set-role", (payload, callback = () => {}) => {
      const roomId = payload?.roomId;
      const targetUsername =
        typeof payload?.targetUsername === "string"
          ? payload.targetUsername.trim()
          : "";
      const role = typeof payload?.role === "string" ? payload.role : "";
      const currentUsername = getClientUsername(roomId, socket.id);

      if (!roomId || !targetUsername || !role) {
        return callback({ ok: false, message: "Missing role request data." });
      }

      if (!isOwner(roomId, currentUsername)) {
        return callback({
          ok: false,
          message: "Only the room owner can change roles.",
        });
      }

      if (targetUsername === currentUsername && role !== "owner") {
        return callback({
          ok: false,
          message: "Owner role cannot be changed.",
        });
      }

      roomStore.setRole(roomId, targetUsername, role);
      const targetClient = roomManager
        .getClients(roomId)
        .find((c) => c.username === targetUsername);
      if (targetClient) {
        io.to(targetClient.socketId).emit("role-changed", { role });
      }

      broadcastRoomInfo(io, roomId);
      callback({ ok: true });
    });
    socket.on("create-commit", (payload) => {
      const roomId = payload?.roomId;
      const socketUsername =
        getClientUsername(roomId, socket.id) || `User ${socket.id.slice(0, 4)}`;
      const message =
        typeof payload?.message === "string"
          ? payload.message.trim()
          : "No message";
      const code = typeof payload?.code === "string" ? payload.code : "";
      const role = roomStore.getRole(roomId, socketUsername);

      if (!roomId || !code) return;
      if (role === "viewer") return;
      const preview = code.split("\n").slice(0, 6).join("\n");

      const commit = {
        roomId,
        username: socketUsername,
        message: message || "No message",
        code,
        preview,
        timestamp: Date.now(),
      };

      roomStore.addCommit(roomId, commit);
      const commits = roomStore.getCommitHistory(roomId);
      io.in(roomId).emit("commit-history", commits);
    });
    socket.on("restore-document", (payload) => {
      const roomId = payload?.roomId;
      const code = typeof payload?.code === "string" ? payload.code : "";
      const restorer = payload?.restorer || "Someone";
      const socketUsername = getClientUsername(roomId, socket.id);
      const role = roomStore.getRole(roomId, socketUsername);

      if (!roomId || role === "viewer") return;

      roomStore.updateDocument(roomId, code);

      documentManager.createRoom(roomId, code);

      const persistedRoom = roomStore.getRoom(roomId);

      io.in(roomId).emit("load-document", {
        document: code,
        language: persistedRoom?.language || "javascript",
        owner: persistedRoom?.owner,
        commits: persistedRoom?.commits || [],
        isRestore: true,
        restorer: restorer,
      });
    });
    socket.on("disconnect", () => {
      socket.rooms.forEach((roomId) => {
        if (roomId === socket.id) return;

        const username = getClientUsername(roomId, socket.id);
        roomManager.removeClient(roomId, socket.id);
        socket.to(roomId).emit("user-left", { userId: socket.id, username });
        broadcastRoomInfo(io, roomId);

        if (roomManager.getClients(roomId).length === 0) {
          delete processedEdits[roomId];
        }
      });
    });
  });
}

module.exports = setupSocketHandlers;
