"use client";
import { useRef, useState } from "react";
export default function Footage({ videos = [], onImported, onUse, projectId }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false),
    [progress, setProgress] = useState(0),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [dragging, setDragging] = useState(false);
  async function upload(files) {
    if (busy || !files.length) return;
    setBusy(true);
    setError("");
    const failures = [];
    let imported = 0;
    for (const file of Array.from(files)) {
      setMessage(`Importing ${file.name}`);
      setProgress(0);
      try {
        const image =
          /\.(jpe?g|png|webp)$/i.test(file.name) ||
          /^image\/(jpeg|png|webp)$/.test(file.type);
        if (file.size > (image ? 25 * 1024 ** 2 : 10 * 1024 ** 3))
          throw new Error(image ? "File exceeds 25 MB" : "File exceeds 10 GB");
        const body = new FormData();
        body.append("video", file, file.name);
        await new Promise((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open("POST", image ? "/api/upload/image" : "/api/upload");
          xhr.setRequestHeader("X-Studio-Client", "local");
          xhr.setRequestHeader("X-Studio-Project", projectId || "");
          xhr.upload.onprogress = (e) => {
            if (e.lengthComputable)
              setProgress(Math.round((e.loaded / e.total) * 100));
          };
          xhr.onload = () => {
            let result;
            try {
              result = JSON.parse(xhr.responseText);
            } catch {
              reject(new Error("Import failed. Try again."));
              return;
            }
            xhr.status === 200
              ? resolve(result)
              : reject(new Error(result.error || "Import failed"));
          };
          xhr.onerror = () =>
            reject(new Error("Connection interrupted. Try again."));
          xhr.send(body);
        });
        imported++;
        await onImported();
      } catch (e) {
        failures.push(`${file.name}: ${e.message}`);
      }
    }
    setBusy(false);
    setMessage(
      imported
        ? `${imported} ${imported === 1 ? "file" : "files"} imported. Ready to use.`
        : "",
    );
    setError(failures.join("\n"));
    if (input.current) input.current.value = "";
  }
  return (
    <section className="footage" aria-label="Source footage">
      <div
        className={"footage-drop " + (dragging ? "is-dragging" : "")}
        onDragOver={(e) => {
          e.preventDefault();
          if (!busy) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          upload(e.dataTransfer.files);
        }}
      >
        <span className="footage-plus" aria-hidden="true">
          ＋
        </span>
        <h2>
          {busy ? "Adding your footage…" : "Drop your videos or images here"}
        </h2>
        <p>
          Saved on this Mac. Videos up to 10 GB. JPEG, PNG or WebP up to 25 MB.
        </p>
        <button
          className="footage-upload"
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          {busy
            ? progress === 100
              ? "Checking video…"
              : `${progress}% copied`
            : "Choose files"}
        </button>
        <input
          className="sr-only"
          ref={input}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,video/*,.mkv,.mov,.mp4,.m4v,.webm,.avi,.mts,.m2ts"
          aria-label="Choose media files"
          disabled={busy}
          onChange={(e) => upload(e.target.files)}
        />
        {busy && (
          <progress value={progress} max={100} aria-label="Import progress" />
        )}
      </div>
      {message && (
        <p className="footage-message" role="status">
          {message}
        </p>
      )}
      {error && (
        <p className="footage-error" role="alert">
          {error}
        </p>
      )}
      {videos.length > 0 && (
        <div className="footage-list">
          {videos.map((v) => (
            <div className="footage-row" key={v.id}>
              <span className="footage-file" aria-hidden="true">
                ▷
              </span>
              <div>
                <strong>{v.name}</strong>
                <small>
                  {v.kind === "image"
                    ? `Image · ${v.width} × ${v.height} · Saved locally`
                    : v.duration > 0
                      ? `${Math.floor(v.duration / 60)}:${String(Math.floor(v.duration % 60)).padStart(2, "0")} · ${v.width} × ${v.height} · Saved locally`
                      : "Import pending"}
                </small>
              </div>
              <button
                disabled={v.kind !== "image" && !v.duration}
                onClick={() => onUse(v.id, v.kind)}
              >
                {v.kind === "image" ? "Use image ↗" : "Use video ↗"}
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
