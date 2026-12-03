import { useRef, useState } from 'react';
import { usePersistentState } from '../hooks/usePersistentState';
import { usePinchZoom } from '../hooks/usePinchZoom';
import { clampZoom, PANEL_ZOOM } from '../lib/zoom';

type Device = 'fit' | 'tablet' | 'phone';

/** Viewport sizes the frame is rendered at, before zoom. */
const DEVICES: Record<Exclude<Device, 'fit'>, { w: number; h: number }> = {
  tablet: { w: 820, h: 1180 },
  phone: { w: 390, h: 844 },
};

interface Props {
  projectId: string | null;
}

/**
 * Live preview of the project's own dev server (e.g. http://localhost:3000)
 * in an iframe, at fit / tablet / phone size, with zoom.
 *
 * Gesture caveat, and why the stage has margins: a pinch that lands ON the
 * iframe goes to the page inside it — browsers don't let the parent intercept
 * touches inside another document. So pinch works on the toolbar and on the
 * stage around a device frame; the −/+ buttons work everywhere.
 */
export function PreviewPanel({ projectId }: Props) {
  // URL remembered per project: each repo has its own dev server port
  const [url, setUrl] = usePersistentState<string>(`haven.preview.url.${projectId ?? 'none'}`, '');
  const [draft, setDraft] = useState(url);
  const [device, setDevice] = usePersistentState<Device>('haven.preview.device', 'fit');
  const [zoom, setZoom] = usePersistentState<number>('haven.zoom.preview', 1);
  const [reloadKey, setReloadKey] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);

  usePinchZoom(rootRef, { value: zoom, onChange: setZoom, range: PANEL_ZOOM });

  // keep the input in sync when switching projects
  const [lastUrl, setLastUrl] = useState(url);
  if (url !== lastUrl) {
    setLastUrl(url);
    setDraft(url);
  }

  const go = () => {
    let next = draft.trim();
    // "localhost:3000" → "http://localhost:3000": saves typing on a phone keyboard
    if (next && !/^https?:\/\//i.test(next)) next = `http://${next}`;
    setDraft(next);
    setUrl(next);
    setReloadKey((k) => k + 1);
  };

  const step = (d: number) => setZoom(clampZoom(zoom + d, PANEL_ZOOM));

  // Size the iframe at its "real" viewport, then scale it visually. The wrapper
  // takes the scaled size so the stage scrolls correctly around it.
  const dev = device === 'fit' ? null : DEVICES[device];
  const frameStyle: React.CSSProperties = dev
    ? { width: dev.w, height: dev.h, transform: `scale(${zoom})` }
    : { width: `${100 / zoom}%`, height: `${100 / zoom}%`, transform: `scale(${zoom})` };
  const wrapStyle: React.CSSProperties = dev
    ? { width: dev.w * zoom, height: dev.h * zoom }
    : { width: '100%', height: '100%' };

  return (
    <div className="preview" ref={rootRef}>
      <div className="preview-bar">
        <input
          className="preview-url"
          value={draft}
          placeholder="localhost:3000"
          inputMode="url"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && go()}
        />
        <button className="pv-btn" onClick={go} title="Load">Go</button>
        <button className="pv-btn" onClick={() => setReloadKey((k) => k + 1)} title="Reload" disabled={!url}>⟳</button>
        <div className="pv-seg">
          {(['fit', 'tablet', 'phone'] as const).map((d) => (
            <button key={d} className={device === d ? 'on' : ''} onClick={() => setDevice(d)}>
              {d}
            </button>
          ))}
        </div>
        <div className="pv-zoom">
          <button className="pv-btn" onClick={() => step(-0.1)} title="Zoom out">−</button>
          <button className="pv-pct" onClick={() => setZoom(1)} title="Reset to 100%">
            {Math.round(zoom * 100)}%
          </button>
          <button className="pv-btn" onClick={() => step(0.1)} title="Zoom in">+</button>
        </div>
        {url && (
          <a className="pv-btn" href={url} target="_blank" rel="noreferrer" title="Open in new tab">↗</a>
        )}
      </div>

      <div className={`preview-stage ${dev ? 'device' : 'fit'}`}>
        {url ? (
          <div className="preview-wrap" style={wrapStyle}>
            <iframe key={reloadKey} src={url} title="Preview" className="preview-frame" style={frameStyle} />
          </div>
        ) : (
          <div className="preview-empty">
            <div className="big">PREVIEW</div>
            <div>Enter the URL of this project's dev server</div>
            <div className="dim">e.g. localhost:3000 · pinch or Ctrl+scroll here to zoom</div>
          </div>
        )}
      </div>
    </div>
  );
}
