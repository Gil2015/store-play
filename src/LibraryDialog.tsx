import { useEffect, useId, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { parseDataset, previewImport } from './library';
import type { Dataset, ImportPreview } from './library';
import { LibraryConflictError, readLibrary, saveLibrary } from './storage';
import type { LibrarySnapshot } from './storage';

interface LibraryDialogProps {
  snapshot: LibrarySnapshot;
  builtIn: Dataset;
  onClose: () => void;
  onSaved: (snapshot: LibrarySnapshot, message: string) => void;
  onOutdated: (snapshot: LibrarySnapshot) => void;
}

type DialogStep =
  | { type: 'manage' }
  | { type: 'preview'; preview: ImportPreview; revision: number; previousPatch?: string }
  | { type: 'clear'; revision: number };

function downloadDataset(dataset: Dataset) {
  const blob = new Blob([JSON.stringify(dataset, null, 2), '\n'], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const patch = dataset.patch.replace(/[^A-Za-z0-9._-]/g, '_');
  link.href = url;
  link.download = `酒馆战棋-${patch}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

export function LibraryDialog({ snapshot, builtIn, onClose, onSaved, onOutdated }: LibraryDialogProps) {
  const [step, setStep] = useState<DialogStep>({ type: 'manage' });
  const [paste, setPaste] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const headingId = useId();
  const pasteId = useId();
  const dataset = snapshot.dataset;
  const followsSeed = snapshot.followsSeed ?? (snapshot.revision === 0 && dataset !== null);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useEffect(() => {
    heading.current?.focus();
  }, [step.type]);

  function openPreview(text: string) {
    setError('');
    try {
      previewDataset(parseDataset(text));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '无法读取这份 JSON。');
    }
  }

  function previewDataset(incoming: Dataset) {
    setError('');
    setStep({
      type: 'preview',
      preview: previewImport(dataset, incoming),
      revision: snapshot.revision,
      previousPatch: dataset?.patch,
    });
  }

  async function readFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;

    setBusy(true);
    setError('');
    try {
      openPreview(await file.text());
    } catch {
      setError('无法读取这个文件，请重新选择。');
    } finally {
      setBusy(false);
    }
  }

  function backToManage() {
    setError('');
    setStep({ type: 'manage' });
  }

  async function commit(revision: number, nextDataset: Dataset | null, message: string) {
    setBusy(true);
    setError('');
    try {
      const saved = await saveLibrary(revision, nextDataset);
      onSaved(saved, message);
    } catch (failure) {
      if (failure instanceof LibraryConflictError) {
        const latest = await readLibrary().catch(() => undefined);
        if (latest) {
          onOutdated(latest);
          setStep({ type: 'manage' });
          setError('资料库已在另一标签页更新，请重新预览。');
          return;
        }
      }
      setError('保存失败，请稍后重试。');
    } finally {
      setBusy(false);
    }
  }

  const title = step.type === 'manage' ? '资料管理' : step.type === 'preview' ? '导入预览' : '清空资料';

  return (
    <dialog
      ref={dialog}
      className="library-dialog"
      aria-labelledby={headingId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="dialog-shell" aria-busy={busy || undefined}>
        <header className="dialog-header">
          <h2 id={headingId} ref={heading} tabIndex={-1}>{title}</h2>
          <button className="dialog-close" type="button" aria-label="关闭" disabled={busy} onClick={onClose}>
            ×
          </button>
        </header>

        {step.type === 'manage' && (
          <div className="dialog-body">
            <p className="dialog-meta">
              {dataset ? `补丁 ${dataset.patch} · ${dataset.lineups.length} 套阵容 · ${dataset.cards.length} 张卡牌` : '资料库为空'}
            </p>
            <form onSubmit={(event) => { event.preventDefault(); openPreview(paste); }}>
              <div className="dialog-field">
                <label htmlFor={pasteId}>导入 JSON</label>
                <button type="button" className="button button-secondary" disabled={busy} onClick={() => fileInput.current?.click()}>
                  选择文件
                </button>
                <input ref={fileInput} className="dialog-file" type="file" accept=".json,application/json" onChange={readFile} hidden />
              </div>
              <textarea
                id={pasteId}
                className="dialog-textarea"
                rows={5}
                placeholder="也可在此粘贴 JSON"
                value={paste}
                disabled={busy}
                onChange={(event) => { setPaste(event.target.value); setError(''); }}
                spellCheck={false}
              />
              <div className="dialog-actions">
                <button type="submit" className="button button-primary" disabled={busy || !paste.trim()}>预览导入</button>
              </div>
            </form>
            <div className="dialog-actions">
              {!followsSeed && (
                <button type="button" className="button button-secondary" disabled={busy} onClick={() => previewDataset(builtIn)}>
                  导入内置资料
                </button>
              )}
              <button type="button" className="button button-secondary" disabled={!dataset || busy} onClick={() => dataset && downloadDataset(dataset)}>
                导出 JSON
              </button>
              <button
                type="button"
                className="button button-danger"
                disabled={!dataset || busy}
                onClick={() => { setError(''); setStep({ type: 'clear', revision: snapshot.revision }); }}
              >
                清空资料
              </button>
            </div>
          </div>
        )}

        {step.type === 'preview' && (
          <div className="dialog-body">
            <ImportSummary preview={step.preview} previousPatch={step.previousPatch} />
            <div className="dialog-actions">
              {step.preview.mode === 'replace' && dataset && (
                <button type="button" className="button button-secondary" disabled={busy} onClick={() => downloadDataset(dataset)}>
                  导出旧资料
                </button>
              )}
              <button type="button" className="button button-secondary" disabled={busy} onClick={backToManage}>返回</button>
              {step.preview.changed && (
                <button
                  type="button"
                  className={`button ${step.preview.mode === 'replace' && dataset ? 'button-danger' : 'button-primary'}`}
                  disabled={busy}
                  onClick={() => {
                    const { preview, revision } = step;
                    void commit(revision, preview.dataset, `已导入 ${preview.dataset.patch} 资料`);
                  }}
                >
                  {step.preview.mode === 'replace' && dataset ? '确认替换' : '确认导入'}
                </button>
              )}
            </div>
          </div>
        )}

        {step.type === 'clear' && (
          <div className="dialog-body">
            <p className="dialog-meta">清空此浏览器中的 {dataset?.lineups.length ?? 0} 套阵容和卡牌资料？</p>
            <div className="dialog-actions">
              {dataset && (
                <button type="button" className="button button-secondary" disabled={busy} onClick={() => downloadDataset(dataset)}>
                  导出 JSON
                </button>
              )}
              <button type="button" className="button button-secondary" disabled={busy} onClick={backToManage}>返回</button>
              <button type="button" className="button button-danger" disabled={busy} onClick={() => void commit(step.revision, null, '已清空资料')}>
                确认清空
              </button>
            </div>
          </div>
        )}

        {error && <p className="dialog-feedback" role="alert">{error}</p>}
      </div>
    </dialog>
  );
}

function ImportSummary({ preview, previousPatch }: { preview: ImportPreview; previousPatch?: string }) {
  const { dataset, added, updated, addedCards, updatedCards, mode, removed, changed } = preview;
  const replaces = mode === 'replace' && previousPatch;
  const cardSummary = `新增 ${addedCards} 张卡牌 · 更新 ${updatedCards} 张卡牌`;

  return (
    <div className="dialog-preview">
      <p className="dialog-meta">
        {replaces ? `用 ${dataset.patch} 替换 ${previousPatch} · 移除原有 ${removed} 套阵容` : `补丁 ${dataset.patch}`}
      </p>
      {changed ? (
        <>
          <p className="dialog-meta">新增 {added.length} 套阵容 · 更新 {updated.length} 套阵容</p>
          {addedCards + updatedCards > 0 && <p className="dialog-meta">{cardSummary}</p>}
          {added.length + updated.length > 0 && (
            <ul className="dialog-preview-list" aria-label="本次导入的阵容">
              {added.map((lineup) => <li key={lineup.id}><span>新增</span> {lineup.name}</li>)}
              {updated.map((lineup) => <li key={lineup.id}><span>更新</span> {lineup.name}</li>)}
            </ul>
          )}
        </>
      ) : <p className="dialog-meta">这份资料已在库中。</p>}
    </div>
  );
}
