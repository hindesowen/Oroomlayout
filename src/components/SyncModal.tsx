import React, { useState } from 'react';
import { RoomState } from '../types/room';
import { buildRoomInviteUrl, sanitizeRoomId } from '../engine/firebaseSync';
import { encodeRoomShareHash } from '../engine/sync';
import { Check, Cloud, Copy, Download, Link2, RefreshCw, Upload, Users, X } from 'lucide-react';

interface SyncModalProps {
  room: RoomState;
  roomId: string;
  cloudStatus: 'connecting' | 'connected' | 'error';
  cloudError: string | null;
  onSwitchRoom: (nextRoomId: string) => void;
  onPushFullRoom: () => Promise<void>;
  onClose: () => void;
}

export const SyncModal: React.FC<SyncModalProps> = ({
  room,
  roomId,
  cloudStatus,
  cloudError,
  onSwitchRoom,
  onPushFullRoom,
  onClose,
}) => {
  const [roomInput, setRoomInput] = useState(roomId);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [copiedHash, setCopiedHash] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const inviteUrl = buildRoomInviteUrl(roomId);

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2000);
      setStatusMsg(
        `Copied live invite link for room "${roomId}"! Anyone who opens it edits live together.`
      );
    } catch {
      setStatusMsg('Select and copy the invite link box above.');
    }
  };

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const nextId = sanitizeRoomId(roomInput);
    setRoomInput(nextId);
    onSwitchRoom(nextId);
    setStatusMsg(`Switched live collaboration to room "${nextId}".`);
  };

  const handleGenerateStaticHash = async () => {
    const { hash, strippedCount } = await encodeRoomShareHash(room);
    const url = new URL(window.location.href);
    url.hash = hash;
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopiedHash(true);
      setTimeout(() => setCopiedHash(false), 2000);
    } catch {
      // ignore
    }
    setStatusMsg(
      strippedCount > 0
        ? `Static snapshot URL copied (${strippedCount} large photo${strippedCount > 1 ? 's' : ''} omitted).`
        : 'Static snapshot URL copied!'
    );
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(room, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${roomId || 'room'}-layout.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="sync-modal glass-card" onClick={(e) => e.stopPropagation()}>
        <div className="sync-modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Users size={17} color="#30d158" />
            <strong>Live Multi-Device Room Collaboration</strong>
          </div>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="sync-modal-body">
          {/* Primary Firebase Live Collaboration */}
          <section className="sync-section">
            <div className="sync-sec-title">
              <Cloud size={14} color="#0a84ff" />
              <span>Real-Time Room: {roomId}</span>
              <span
                className="live-pill"
                style={
                  cloudStatus === 'connected'
                    ? undefined
                    : cloudStatus === 'connecting'
                    ? { background: 'rgba(245,158,11,0.2)', color: '#fcd34d' }
                    : { background: 'rgba(255,69,58,0.2)', color: '#fecaca' }
                }
              >
                {cloudStatus === 'connected'
                  ? 'LIVE · Firebase RTDB'
                  : cloudStatus === 'connecting'
                  ? 'CONNECTING'
                  : 'OFFLINE / RULES'}
              </span>
            </div>
            <p className="sync-sec-desc">
              Anyone who opens this invite link sees and edits this exact room simultaneously in
              real time — no login required.
            </p>

            <div className="share-url-preview">
              <input
                type="text"
                readOnly
                value={inviteUrl}
                onClick={(e) => e.currentTarget.select()}
              />
              <button
                type="button"
                className="primary-btn compact"
                onClick={handleCopyInvite}
              >
                {copiedInvite ? <Check size={13} /> : <Copy size={13} />}
                <span>{copiedInvite ? 'Copied!' : 'Copy Invite'}</span>
              </button>
            </div>

            <form
              onSubmit={handleJoinRoom}
              style={{ display: 'flex', gap: 6, alignItems: 'flex-end', marginTop: 4 }}
            >
              <label style={{ flex: 1 }}>
                Switch / Create Room ID (?room=...)
                <input
                  type="text"
                  placeholder="main"
                  value={roomInput}
                  onChange={(e) => setRoomInput(e.target.value)}
                />
              </label>
              <button type="submit" className="secondary-btn">
                <RefreshCw size={13} /> Join Room
              </button>
            </form>
          </section>

          {/* Backup & Overwrite Controls */}
          <section className="sync-section">
            <div className="sync-sec-title">Room Actions &amp; Export</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="secondary-btn"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onPushFullRoom();
                    setStatusMsg(`Uploaded full local layout to rooms/${roomId}.`);
                  } catch (e) {
                    setStatusMsg(e instanceof Error ? e.message : 'Upload failed');
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <Upload size={13} /> Force Sync Local → Cloud
              </button>
              <button
                type="button"
                className="secondary-btn"
                onClick={handleGenerateStaticHash}
              >
                {copiedHash ? <Check size={13} /> : <Link2 size={13} />} Snapshot URL
              </button>
              <button type="button" className="secondary-btn" onClick={handleDownloadJson}>
                <Download size={13} /> Export JSON
              </button>
            </div>
          </section>

          {statusMsg && <div className="sync-status ok">{statusMsg}</div>}
          {cloudError && <div className="sync-status err">{cloudError}</div>}
        </div>
      </div>
    </div>
  );
};
