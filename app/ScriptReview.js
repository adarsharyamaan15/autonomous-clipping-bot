"use client";
import { useState } from "react";

export default function ScriptReview({ batch, media, onRender }) {
  const [scripts, setScripts] = useState(batch.scripts);
  const [busy, setBusy] = useState(false);
  const sources = batch.researchResult?.pack?.sources || [];
  function updateScene(scriptIndex, sceneIndex, changes) {
    setScripts((current) =>
      current.map((script, i) =>
        i === scriptIndex
          ? {
              ...script,
              scenes: script.scenes.map((scene, j) =>
                j === sceneIndex ? { ...scene, ...changes } : scene,
              ),
            }
          : script,
      ),
    );
  }
  return (
    <details className="script-review">
      <summary>Review {scripts.length} scripts</summary>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          try {
            await onRender(scripts);
          } finally {
            setBusy(false);
          }
        }}
      >
        {scripts.map((script, i) => (
          <details key={i}>
            <summary>{script.title}</summary>
            {script.scenes.map((scene, j) => {
              const asset = media.find((item) => item.id === scene.visualId);
              return (
                <div className="review-scene" key={j}>
                  <label>
                    Scene {j + 1} narration
                    <textarea
                      rows={3}
                      required
                      maxLength={1500}
                      value={scene.narration}
                      onChange={(event) =>
                        updateScene(i, j, { narration: event.target.value })
                      }
                    />
                  </label>
                  {media.length > 0 && (
                    <div className="review-visual">
                      <label>
                        Visual
                        <select
                          value={asset?.id || ""}
                          onChange={(event) =>
                            updateScene(i, j, {
                              visualId: event.target.value || undefined,
                              visualStart: undefined,
                            })
                          }
                        >
                          <option value="">Auto select</option>
                          {media.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      {asset?.kind === "image" && (
                        <label>
                          Image motion
                          <select
                            value={scene.visualMotion || ""}
                            onChange={(event) =>
                              updateScene(i, j, {
                                visualMotion: event.target.value || undefined,
                              })
                            }
                          >
                            <option value="">Auto</option>
                            <option value="push">Push in</option>
                            <option value="pull">Pull back</option>
                            <option value="hold">Hold still</option>
                          </select>
                        </label>
                      )}
                      {asset && asset.kind !== "image" && (
                        <label>
                          Start time (seconds)
                          <input
                            type="number"
                            min={0}
                            max={Math.min(asset.duration, 36000)}
                            step="0.1"
                            value={scene.visualStart ?? ""}
                            placeholder="0"
                            onChange={(event) =>
                              updateScene(i, j, {
                                visualStart:
                                  event.target.value === ""
                                    ? undefined
                                    : Number(event.target.value),
                              })
                            }
                          />
                        </label>
                      )}
                    </div>
                  )}
                  {scene.sourceIds?.length > 0 && (
                    <small>Sources {scene.sourceIds.join(", ")}</small>
                  )}
                </div>
              );
            })}
          </details>
        ))}
        {!!sources.length && (
          <details>
            <summary>Research references</summary>
            <ul>
              {sources.map((source) => (
                <li key={source.id}>
                  {source.id} · {source.title}
                  <small>{source.url}</small>
                </li>
              ))}
            </ul>
          </details>
        )}
        <button disabled={busy}>
          {busy ? "Starting…" : "Make these videos"}
        </button>
      </form>
    </details>
  );
}
