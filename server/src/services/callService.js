export function createCallService({ CallLog, User, changed = () => {} }) {
  // A history problem must never break a call, so errors are only printed.
  async function record(entry) {
    try {
      await CallLog.create({ ...entry, seen: false });
      changed(entry.callerId);
      changed(entry.calleeId);
    } catch (error) {
      console.error('Could not save call history:', error.message);
    }
  }

  // The newest 50 calls this user made or received.
  async function list(me) {
    const id = String(me._id);
    const rows = [...(await CallLog.find({ callerId: id })), ...(await CallLog.find({ calleeId: id }))]
      .sort((a, b) => b.startedAt - a.startedAt)
      .slice(0, 50);
    const names = new Map();
    for (const row of rows) {
      const peerId = row.callerId === id ? row.calleeId : row.callerId;
      if (!names.has(peerId)) names.set(peerId, (await User.findById(peerId))?.username ?? 'Unknown user');
    }
    return rows.map((row) => {
      const outgoing = row.callerId === id;
      const peerId = outgoing ? row.calleeId : row.callerId;
      return {
        id: String(row._id),
        peerId,
        username: names.get(peerId),
        outgoing,
        outcome: row.outcome,
        video: Boolean(row.video),
        startedAt: row.startedAt,
        seconds: row.seconds,
        unseen: !outgoing && row.outcome === 'missed' && !row.seen,
      };
    });
  }

  async function markSeen(me) {
    for (const row of await CallLog.find({ calleeId: String(me._id), seen: false })) {
      row.seen = true;
      await row.save();
    }
  }

  return { record, list, markSeen };
}