import { useEffect, useState } from 'react';
import type { DirListing } from '@haven/shared';
import { api } from '../lib/api';

interface Props {
  onPick: (name: string, path: string) => void;
  onClose: () => void;
}

/**
 * "Add project" folder picker. A browser can't give us the absolute path
 * from a native folder dialog (security sandbox), but Haven's server runs on
 * the same machine — so the server browses the filesystem and this modal
 * clicks through it, one directory level at a time.
 */
export function ProjectPicker({ onPick, onClose }: Props) {
  const [listing, setListing] = useState<DirListing | null>(null);
  const [name, setName] = useState('');
  const [manual, setManual] = useState('');
  const [error, setError] = useState<string | null>(null);

  const navigate = (path?: string) => {
    setError(null);
    api
      .browseDirs(path || undefined)
      .then((l) => {
        setListing(l);
        if (l.path) {
          setManual(l.path);
          const base = l.path.split(/[\\/]/).filter(Boolean).pop();
          if (base) setName(base);
        }
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'cannot browse'));
  };

  // start at the user's likely location: drive list on Windows, / elsewhere
  useEffect(() => navigate(), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const canPick = Boolean(listing?.path && name.trim());

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="picker" onClick={(e) => e.stopPropagation()}>
        <div className="picker-head">
          <span className="title">Add project</span>
          <button className="x" onClick={onClose}>✕</button>
        </div>

        <div className="picker-path">
          <input
            value={manual}
            placeholder="…or type a path and press Enter"
            onChange={(e) => setManual(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && navigate(manual.trim())}
            spellCheck={false}
          />
          <button onClick={() => navigate(manual.trim())}>Go</button>
        </div>

        <div className="picker-list">
          {listing?.parent !== null && listing !== null && (
            <div className="picker-row up" onClick={() => navigate(listing.parent || undefined)}>
              <span className="icon">↰</span>..
            </div>
          )}
          {listing?.dirs.map((d) => (
            <div key={d.path} className="picker-row" onClick={() => navigate(d.path)}>
              <span className="icon">▸</span>
              {d.name}
            </div>
          ))}
          {listing && listing.dirs.length === 0 && (
            <div className="picker-empty">no subfolders here</div>
          )}
          {error && <div className="picker-empty" style={{ color: 'var(--danger)' }}>{error}</div>}
        </div>

        <div className="picker-foot">
          <div className="sel" title={listing?.path ?? ''}>
            {listing?.path ?? 'select a drive'}
          </div>
          <input
            className="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="project name"
            spellCheck={false}
          />
          <button
            className="pick"
            disabled={!canPick}
            onClick={() => canPick && onPick(name.trim(), listing!.path!)}
          >
            Open this folder
          </button>
        </div>
      </div>
    </div>
  );
}
