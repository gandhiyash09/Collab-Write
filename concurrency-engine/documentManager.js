const rooms = {};

function createRoom(roomId, initialDocument = "") {
  if (!roomId) return;

  rooms[roomId] = {
    document: initialDocument,
    operations: [],
    queue: [],
    processing: false,
  };
}

function getRoom(roomId) {
  return rooms[roomId] || null;
}

function enqueueOperation(roomId, edit) {
  if (!roomId || !edit) {
    return null;
  }

  const room = getRoom(roomId);
  if (!room) {
    return null;
  }

  const from = Math.max(0, Math.min(edit.from, room.document.length));
  const to = Math.max(from, Math.min(edit.to, room.document.length));

  const operation = {
    text: edit.text,
    from,
    to,
    timestamp: Date.now(),
  };

  room.queue.push(operation);
  processQueue(roomId);
  return operation;
}

function processQueue(roomId) {
  const room = rooms[roomId];
  if (!room || room.processing) {
    return;
  }

  room.processing = true;

  while (room.queue.length > 0) {
    const operation = room.queue.shift();
    applyOperation(room, operation);
    room.operations.push(operation);
  }

  room.processing = false;
}

function applyOperation(room, operation) {
  const before = room.document.slice(0, operation.from);
  const after = room.document.slice(operation.to);

  room.document = before + operation.text + after;
}

function getDocument(roomId) {
  return rooms[roomId]?.document || "";
}

module.exports = {
  createRoom,
  enqueueOperation,
  getDocument,
};
