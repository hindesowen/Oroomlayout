import React, { useState } from 'react';
import { AnalysisResult } from '../engine/analyzer';
import { DiagnosticNote, FeatureNote } from '../types/room';
import { AlertTriangle, CheckCircle2, Compass, Info, Plus, Trash2, XCircle } from 'lucide-react';

interface NotesPanelProps {
  analysis: AnalysisResult;
  activeNotesTab: 'all' | 'problem' | 'feng_shui' | 'requests';
  onChangeNotesTab: (tab: 'all' | 'problem' | 'feng_shui' | 'requests') => void;
  onSelect: (id: string | null, kind: 'furniture' | 'wall' | 'opening' | null) => void;
  featureNotes?: FeatureNote[];
  onAddFeatureNote?: (text: string) => void;
  onToggleFeatureNote?: (id: string) => void;
  onDeleteFeatureNote?: (id: string) => void;
}

export const NotesPanel: React.FC<NotesPanelProps> = ({
  analysis,
  activeNotesTab,
  onChangeNotesTab,
  onSelect,
  featureNotes = [],
  onAddFeatureNote,
  onToggleFeatureNote,
  onDeleteFeatureNote,
}) => {
  const [requestDraft, setRequestDraft] = useState('');

  const filteredNotes = analysis.notes.filter((n) =>
    activeNotesTab === 'all' ? true : n.category === activeNotesTab
  );

  const sortedNotes = [...filteredNotes].sort((a, b) => {
    const rank = { error: 0, warning: 1, info: 2, good: 3 };
    return rank[a.severity] - rank[b.severity];
  });

  return (
    <div className="notes-panel-inner">
      <div className="notes-top-meta">
        <span
          className={`score-pill ${
            analysis.fengShuiScore >= 85
              ? 'good'
              : analysis.fengShuiScore >= 65
              ? 'warn'
              : 'bad'
          }`}
        >
          <Compass size={12} /> Feng Shui {analysis.fengShuiScore}/100
        </span>
      </div>

      <div className="notes-tabs">
        <button
          type="button"
          className={activeNotesTab === 'all' ? 'active' : ''}
          onClick={() => onChangeNotesTab('all')}
        >
          All ({analysis.notes.length})
        </button>
        <button
          type="button"
          className={activeNotesTab === 'problem' ? 'active' : ''}
          onClick={() => onChangeNotesTab('problem')}
        >
          Errors ({analysis.problemCount + analysis.warningCount})
        </button>
        <button
          type="button"
          className={activeNotesTab === 'feng_shui' ? 'active' : ''}
          onClick={() => onChangeNotesTab('feng_shui')}
        >
          Feng Shui
        </button>
        <button
          type="button"
          className={activeNotesTab === 'requests' ? 'active' : ''}
          onClick={() => onChangeNotesTab('requests')}
        >
          Requests ({featureNotes.length})
        </button>
      </div>

      {activeNotesTab === 'requests' ? (
        <div className="requests-tab-wrap">
          <form
            className="request-input-row"
            onSubmit={(e) => {
              e.preventDefault();
              const clean = requestDraft.trim();
              if (!clean || !onAddFeatureNote) return;
              onAddFeatureNote(clean);
              setRequestDraft('');
            }}
          >
            <textarea
              className="request-textarea"
              rows={2}
              placeholder="Write a feature, measurement, or shopping request note..."
              value={requestDraft}
              onChange={(e) => setRequestDraft(e.target.value)}
            />
            <button type="submit" className="primary-btn compact" disabled={!requestDraft.trim()}>
              <Plus size={13} /> Add Note
            </button>
          </form>

          <div className="notes-list">
            {featureNotes.length === 0 ? (
              <div className="no-notes-card">
                <Info size={16} color="#0a84ff" />
                <div>
                  <strong>Feature Requests &amp; To-Do Notes</strong>
                  <p>Jot down ideas, items to add, or changes to collaborate on across devices.</p>
                </div>
              </div>
            ) : (
              featureNotes.map((fn) => (
                <div key={fn.id} className={`request-note-item ${fn.done ? 'done' : ''}`}>
                  <label className="request-check-wrap">
                    <input
                      type="checkbox"
                      checked={fn.done}
                      onChange={() => onToggleFeatureNote?.(fn.id)}
                    />
                    <span>{fn.text}</span>
                  </label>
                  <button
                    type="button"
                    className="icon-btn danger"
                    title="Delete Request Note"
                    onClick={() => onDeleteFeatureNote?.(fn.id)}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="notes-list">
          {sortedNotes.length === 0 ? (
            <div className="no-notes-card">
              <CheckCircle2 size={18} color="#30d158" />
              <div>
                <strong>Clean Layout!</strong>
                <p>No spatial overlaps, clearance issues, or notes in this filter.</p>
              </div>
            </div>
          ) : (
            sortedNotes.map((note) => (
              <NoteCard
                key={note.id}
                note={note}
                onFocus={() => {
                  if (note.relatedItemIds.length > 0) {
                    onSelect(note.relatedItemIds[0], 'furniture');
                  } else if (note.relatedOpeningIds && note.relatedOpeningIds.length > 0) {
                    onSelect(note.relatedOpeningIds[0], 'opening');
                  } else if (note.relatedWallIds && note.relatedWallIds.length > 0) {
                    onSelect(note.relatedWallIds[0], 'wall');
                  }
                }}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
};

const NoteCard: React.FC<{ note: DiagnosticNote; onFocus: () => void }> = ({ note, onFocus }) => {
  const icon =
    note.severity === 'error' ? (
      <XCircle size={14} color="#ff453a" />
    ) : note.severity === 'warning' ? (
      <AlertTriangle size={14} color="#ff9f0a" />
    ) : note.severity === 'good' ? (
      <CheckCircle2 size={14} color="#30d158" />
    ) : (
      <Info size={14} color="#0a84ff" />
    );

  return (
    <button type="button" className={`note-card sev-${note.severity}`} onClick={onFocus}>
      <div className="note-head">
        {icon}
        <span className="note-title">{note.title}</span>
      </div>
      <p className="note-msg">{note.message}</p>
      {note.suggestion && <p className="note-tip">Tip: {note.suggestion}</p>}
    </button>
  );
};
