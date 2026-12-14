import React, { useState } from 'react';
import { RoomState } from '../types/room';
import {
  encodeRoomShareHash,
  fetchGistRoom,
  getSavedGitHubToken,
  saveGistRoom,
  saveGitHubToken,
  saveLastGistId,
} from '../engine/sync';
import { Check, Cloud, Copy, Download, Link2, RefreshCw, Upload, X } from 'lucide-react';

interface SyncModalProps {
  room: RoomState;
  activeGistId: string | null;
  lastSyncedAt: string | null;
  onClose: () => void;
  onApplySyncedRoom: (next: RoomState, gistId?: string, updatedAt?: string) => void;
  onSetActiveGist: (gistId: string | null, updatedAt?: string | null) => void;
}

export const SyncModal: React.FC<SyncModalProps> = ({
  room,
  activeGistId,
  lastSyncedAt,
  onClose,
  onApplySyncedRoom,
  onSetActiveGist,
}) => {
  const [shareLink, setShareLink] = useState('');
  const [copied, setCopied] = useState(false);
  const [gistInput, setGistInput] = useState(activeGistId || '');
  const [token, setToken] = useState(() => getSavedGitHubToken());
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const handleGenerateShareUrl = async () => {
    setErrMsg(null);
    const { hash, strippedCount } = await encodeRoomShareHash(room);
    const url = new URL(window.location.href);
    url.searchParams.delete('gist');
    url.hash = hash;
    window.history.replaceState(null, '', url.toString());
    const full = url.toString();
    setShareLink(full);
    try {
      await navigator.clipboard.writeText(full);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard blocked in some embedded webviews
    }
    setStatusMsg(
      strippedCount > 0
        ? `Link copied! (${strippedCount} large uploaded photo${strippedCount > 1 ? 's' : ''} omitted from URL — use Cloud Gist below to sync photos too.)`
        : 'Universal share link copied! Anyone opening it on phone or desktop gets this exact layout.'
    );
  };

  const handlePublishGist = async (createNew: boolean) => {
    setBusy(true);
    setErrMsg(null);
    setStatusMsg(null);
    try {
      saveGitHubToken(token);
      const targetId = createNew ? undefined : gistInput.trim() || activeGistId || undefined;
      const res = await saveGistRoom(room, token, targetId);
      setGistInput(res.gistId);
      saveLastGistId(res.gistId);
      onSetActiveGist(res.gistId, res.updatedAt);

      const u = new URL(window.location.href);
      u.searchParams.set('gist', res.gistId);
      u.hash = '';
      window.history.replaceState(null, '', u.toString());
      setShareLink(res.shareUrl);
      try {
        await navigator.clipboard.writeText(res.shareUrl);
      } catch {
        // ignore
      }
      setStatusMsg(
        `Live Cloud Room synced (${res.gistId.slice(0, 8)}…)! Anyone opening the link auto-syncs every 5 seconds.`
      );
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : 'Failed to sync Gist');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinGist = async () => {
    const id = gistInput.trim();
    if (!id) {
      setErrMsg('Enter a GitHub Gist ID or paste a ?gist= link.');
      return;
    }
    const extracted = id.includes('gist=')
      ? new URLSearchParams(id.split('?')[1] || '').get('gist') || id
      : id.split('/').pop() || id;

    setBusy(true);
    setErrMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetchGistRoom(extracted, token);
      if (!res) {
        setErrMsg('No RoomCraft JSON file found in that Gist.');
      } else {
        saveLastGistId(extracted);
        onApplySyncedRoom(res.room, extracted, res.updatedAt);
        const u = new URL(window.location.href);
        u.searchParams.set('gist', extracted);
        u.hash = '';
        window.history.replaceState(null, '', u.toString());
        setGistInput(extracted);
        setStatusMsg(`Joined live Cloud Room ${extracted.slice(0, 8)}…!`);
      }
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : 'Could not load Gist');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadSharedJson = () => {
    const blob = new Blob([JSON.stringify(room, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'shared-room.json';
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg(
      'Downloaded shared-room.json! Put it in public/shared-room.json and push to GitHub so everyone opening your GitHub Pages root URL loads it automatically.'
    );
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="sync-modal glass-card" onClick={(e) => e.stopPropagation()}>
        <div className="sync-modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Cloud size={17} color="#0a84ff" />
            <strong>Live Cross-Device Sync &amp; Collaboration</strong>
          </div>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="sync-modal-body">
          {/* Option 1: Instant URL Hash Sharing */}
          <section className="sync-section">
            <div className="sync-sec-title">1. Instant Cross-Device Link (No Account)</div>
            <p className="sync-sec-desc">
              Encodes your entire room directly into the GitHub Pages URL so anyone opening it on
              mobile or desktop sees the exact same design.
            </p>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="primary-btn"
                onClick={handleGenerateShareUrl}
                style={{ flex: 1 }}
              >
                {copied ? <Check size={14} /> : <Link2 size={14} />}
                <span>{copied ? 'Link Copied!' : 'Copy Shareable URL'}</span>
              </button>
              <button
                type="button"
                className="secondary-btn"
                onClick={handleDownloadSharedJson}
                title="Save as public/shared-room.json in your GitHub repo"
              >
                <Download size={14} /> shared-room.json
              </button>
            </div>
            {shareLink && (
              <div className="share-url-preview">
                <input type="text" readOnly value={shareLink} onClick={(e) => e.currentTarget.select()} />
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => navigator.clipboard?.writeText(shareLink)}
                  title="Copy URL"
                >
                  <Copy size={13} />
                </button>
              </div>
            )}
          </section>

          {/* Option 2: GitHub Gist Live Cloud Room */}
          <section className="sync-section">
            <div className="sync-sec-title">
              2. Live Cloud Room via GitHub Gist{' '}
              {activeGistId && <span className="live-pill">LIVE · 5s Poll</span>}
            </div>
            <p className="sync-sec-desc">
              Everyone with the <code>?gist=...</code> link auto-updates live across all devices
              (viewing needs no login; pushing changes uses your GitHub token with{' '}
              <code>gist</code> scope).
            </p>

            <div className="inline-2">
              <label>
                Cloud Room Gist ID / Link
                <input
                  type="text"
                  placeholder="Paste Gist ID or ?gist=..."
                  value={gistInput}
                  onChange={(e) => setGistInput(e.target.value)}
                />
              </label>
              <label>
                GitHub Token (gist scope, local only)
                <input
                  type="password"
                  placeholder="ghp_... (optional for viewers)"
                  value={token}
                  onChange={(e) => {
                    setToken(e.target.value);
                    saveGitHubToken(e.target.value);
                  }}
                />
              </label>
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
              <button
                type="button"
                className="secondary-btn"
                disabled={busy}
                onClick={handleJoinGist}
              >
                <RefreshCw size={13} /> Load / Join Room
              </button>
              <button
                type="button"
                className="primary-btn"
                disabled={busy || !token.trim()}
                onClick={() => handlePublishGist(false)}
              >
                <Upload size={13} /> {activeGistId ? 'Push Update to Room' : 'Create Live Cloud Room'}
              </button>
              {activeGistId && (
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => {
                    onSetActiveGist(null, null);
                    const u = new URL(window.location.href);
                    u.searchParams.delete('gist');
                    window.history.replaceState(null, '', u.toString());
                    setStatusMsg('Disconnected from live Cloud Room.');
                  }}
                >
                  Leave Room
                </button>
              )}
            </div>
            {lastSyncedAt && (
              <div className="sync-meta">
                Last cloud sync: {new Date(lastSyncedAt).toLocaleTimeString()}
              </div>
            )}
          </section>

          {statusMsg && <div className="sync-status ok">{statusMsg}</div>}
          {errMsg && <div className="sync-status err">{errMsg}</div>}
        </div>
      </div>
    </div>
  );
};
