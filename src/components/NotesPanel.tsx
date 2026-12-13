import React from 'react';
import { AnalysisResult } from '../engine/analyzer';
import { DiagnosticNote } from '../types/room';
import { AlertTriangle, CheckCircle2, Compass, Info, XCircle } from 'lucide-react';

interface NotesPanelProps {
  analysis: AnalysisResult;
  activeNotesTab: 'all' | 'problem' | 'feng_shui';
  onChangeNotesTab: (tab: 'all' | 'problem' | 'feng_shui') => void;
  onSelect: (id: string | null, kind: 'furniture' | 'wall' | 'opening' | null) => void;
}

export const NotesPanel: React.FC<NotesPanelProps> = ({
  analysis,
  activeNotesTab,
  onChangeNotesTab,
  onSelect,
}) => {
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
      </div>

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
