// roomManager.js
// Tracks active participants per room.

const rooms = {};

function ensureRoom(roomId) {
  if (!rooms[roomId]) {
    rooms[roomId] = {
      byUsername: new Map(),
      createdAt: Date.now(),
    };
  }
  return rooms[roomId];
}

/**
 * Add or update a client presence entry.
 * Keys by username to handle reconnections without duplicate entries.
 */
function addClient(roomId, socketId, username) {
  const room = ensureRoom(roomId);
  const name = username || `User ${socketId.slice(0, 4)}`;
  room.byUsername.set(name, { socketId, username: name });
}

/**
 * Remove a client by socketId.
 * Validates the current stored socketId to prevent late disconnects from evicting active sessions.
 */
function removeClient(roomId, socketId) {
  const room = rooms[roomId];
  if (!room) return;

  for (const [username, entry] of room.byUsername.entries()) {
    if (entry.socketId === socketId) {
      room.byUsername.delete(username);
      break;
    }
  }
}

/**
 * Evict a user by username.
 */
function removeClientByUsername(roomId, username) {
  const room = rooms[roomId];
  if (!room || !username) return;
  room.byUsername.delete(username);
}

/**
 * Returns an array of { socketId, username } for all active participants.
 */
function getClients(roomId) {
  const room = rooms[roomId];
  if (!room) return [];
  return Array.from(room.byUsername.values());
}

function hasRoom(roomId) {
  return Boolean(rooms[roomId]);
}

module.exports = {
  ensureRoom,
  addClient,
  removeClient,
  removeClientByUsername,
  getClients,
  hasRoom,
};
