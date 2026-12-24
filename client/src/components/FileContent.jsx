import { useEffect, useState } from 'react';
import { IMAGE_TYPES, openFile } from '../encryption/files.js';

const sizeText = (bytes) => (bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

export default function FileContent({ file }) {
  const isImage = IMAGE_TYPES.includes(file.mime);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');

  const fail = (e) => setError(e.status === 404 ? 'This file is no longer available.' : 'Could not open this file.');

  // Images are unlocked as soon as they are shown.
  useEffect(() => {
    if (!isImage) return;
    let made = '';
    let closed = false;
    openFile(file)
      .then((blob) => {
        if (closed) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      })
      .catch(fail);
    return () => {
      closed = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [file.id]);

  async function save() {
    try {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(await openFile(file));
      link.download = file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      setError('');
    } catch (e) {
      fail(e);
    }
  }

  return (
    <div className="min-w-40">
      {isImage && url && <img src={url} alt={file.name} className="mb-1 max-h-72 max-w-full rounded-lg" />}
      {isImage && !url && !error && <p className="text-sm">Loading image...</p>}
      <button type="button" onClick={save} className="cursor-pointer text-left break-all underline">
        {file.name}
      </button>
      <p className="text-xs opacity-75">{sizeText(file.size)}</p>
      {error && <p role="alert" className="text-sm italic">{error}</p>}
    </div>
  );
}