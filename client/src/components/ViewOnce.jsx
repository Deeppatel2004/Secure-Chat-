import { useEffect, useRef } from 'react';

export default function ViewOnce({ url, onClose }) {
  const dialog = useRef(null);
  useEffect(() => dialog.current.showModal(), []);

  return (
    <dialog ref={dialog} onClose={onClose} className="m-auto max-w-[90vw] rounded-2xl border border-line bg-panel p-4 text-text backdrop:bg-black/80">
      <img src={url} alt="View once" className="max-h-[70vh] max-w-full" />
      <p className="mt-2 text-sm text-muted">This closes for good. A screenshot or camera can still copy it.</p>
      <button type="button" onClick={() => dialog.current.close()} className="mt-3 cursor-pointer rounded-lg border border-line px-4 py-2">
        Close
      </button>
    </dialog>
  );
}