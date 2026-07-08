const fs = require("fs");
const fsPromises = require("fs/promises");
const path = require("path");

const storePath = path.join(__dirname, "rooms.json");
let rooms = {};

function loadStore() {
  try {
    if (fs.existsSync(storePath)) {
      const data = fs.readFileSync(storePath, "utf8");
      rooms = JSON.parse(data || "{}");
    }
  } catch (error) {
    console.error(
      `Failed to parse or read rooms data from ${storePath}. Resetting to empty state.`,
      error,
    );
    rooms = {};
  }
}

async function saveStore() {
  try {
    await fsPromises.writeFile(
      storePath,
      JSON.stringify(rooms, null, 2),
      "utf8",
    );
  } catch (error) {
    console.error("Failed to persist room store to disk:", error);
  }
}

function ensureRoom(roomId, initial = {}) {
  if (!roomId || typeof roomId !== "string") {
    console.warn(`Invalid roomId provided to ensureRoom: ${roomId}`);
    return;
  }

  if (!rooms[roomId]) {
    rooms[roomId] = {
      language: initial.language || "javascript",
      document: initial.document || "",
      commits: initial.commits || [],
      owner: typeof initial.owner === "string" ? initial.owner : null,
      roles: initial.roles || {},
    };
  } else {
    if (!rooms[roomId].owner && typeof initial.owner === "string") {
      rooms[roomId].owner = initial.owner;
    }
  }

  return rooms[roomId];
}

function getRoom(roomId) {
  if (!rooms[roomId]) {
    return null;
  }
  return { ...rooms[roomId], roomId };
}

function createRoom(roomId, options = {}) {
  const room = ensureRoom(roomId, options);
  saveStore();
  return room;
}

function updateDocument(roomId, document) {
  if (!rooms[roomId]) {
    console.warn(
      `Attempted to update document for non-existent room: ${roomId}`,
    );
    return;
  }
  rooms[roomId].document = document;
  saveStore();
}

function setLanguage(roomId, language) {
  if (!rooms[roomId] || typeof language !== "string") {
    console.warn(
      `Invalid language update. Room: ${roomId}, Language: ${language}`,
    );
    return;
  }
  rooms[roomId].language = language;
  saveStore();
}

function addCommit(roomId, commit) {
  if (!rooms[roomId]) {
    console.warn(`Attempted to add commit to non-existent room: ${roomId}`);
    return;
  }
  rooms[roomId].commits = rooms[roomId].commits || [];
  rooms[roomId].commits.push(commit);
  saveStore();
}

function getCommitHistory(roomId) {
  return rooms[roomId]?.commits || [];
}

function getDocument(roomId) {
  return rooms[roomId]?.document || "";
}

function getOwner(roomId) {
  return rooms[roomId]?.owner || null;
}

function setOwner(roomId, username) {
  if (!rooms[roomId] || typeof username !== "string" || !username.trim()) {
    console.warn(`Invalid owner payload. Room: ${roomId}, User: ${username}`);
    return;
  }
  const normalized = username.trim();
  rooms[roomId].owner = normalized;
  rooms[roomId].roles = rooms[roomId].roles || {};
  rooms[roomId].roles[normalized] = "owner";
  saveStore();
}

function getRole(roomId, username) {
  if (!rooms[roomId] || typeof username !== "string") return null;
  const normalized = username.trim();
  if (rooms[roomId].owner === normalized) {
    return "owner";
  }
  return (
    rooms[roomId].roles?.[normalized] ||
    (rooms[roomId].owner ? "collaborator" : "owner")
  );
}

function setRole(roomId, username, role) {
  if (!rooms[roomId] || typeof username !== "string" || !username.trim()) {
    console.warn(`Invalid setRole target. Room: ${roomId}, User: ${username}`);
    return;
  }
  if (!["owner", "collaborator", "viewer"].includes(role)) {
    console.warn(`Invalid role assignment: ${role}`);
    return;
  }

  const normalized = username.trim();
  if (rooms[roomId].owner === normalized) {
    return;
  }

  rooms[roomId].roles = rooms[roomId].roles || {};
  rooms[roomId].roles[normalized] = role;
  saveStore();
}

function getRoles(roomId) {
  return rooms[roomId]?.roles ? { ...rooms[roomId].roles } : {};
}

loadStore();

module.exports = {
  getRoom,
  createRoom,
  updateDocument,
  setLanguage,
  addCommit,
  getCommitHistory,
  getDocument,
  getOwner,
  setOwner,
  getRole,
  setRole,
  getRoles,
};
