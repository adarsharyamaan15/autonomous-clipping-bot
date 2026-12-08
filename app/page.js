"use client";
import { useEffect, useRef, useState } from "react";
import Projects from "./Projects";
import ScriptReview from "./ScriptReview";
import Editor from "./Editor";
import ConnectionSettings from "./ConnectionSettings";
const defaults = {
  channels: "",
  duration: 34,
  count: 1,
  provider: "ollama",
  rules:
    "Open with a clear hook. Be concise and factually accurate. Avoid clichés.",
  research: true,
  graphicsOnly: false,
  kokoro: true,
  macVoice: "Samantha",
  narrationVersion: 2,
  wordSync: true,
  music: true,
  motionGraphics: true,
  reviewScripts: false,
};
const labels = {
  reviewing: "Scripts ready",
  queued: "Waiting",
  thinking: "Writing",
  producing: "Rendering",
  rendering: "Rendering",
  done: "Ready",
  paused: "Paused",
  waiting: "Waiting for Claude",
};
function MemoryOptions({ memory, post, notify, reportError }) {
  const [enabled, setEnabled] = useState(memory.enabled);
  const [shareWithClaude, setShareWithClaude] = useState(
    memory.shareWithClaude,
  );
  const [instructions, setInstructions] = useState(memory.instructions);
  const [busy, setBusy] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  async function update(clear) {
    setBusy(true);
    try {
      if (clear) {
        await post("/api/memory/clear");
        setEnabled(false);
        setShareWithClaude(false);
        setInstructions("");
        setConfirmClear(false);
      } else {
        await post("/api/memory/settings", {
          enabled,
          shareWithClaude,
          instructions,
        });
      }
      notify(clear ? "Project memory cleared." : "Project memory saved.");
    } catch (error) {
      reportError(error.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="memory-options">
      <summary>Project memory</summary>
      <p>
        Studio remembers recent topics and your feedback within this project.
      </p>
      <label className="option-row">
        Use project memory
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
        />
      </label>
      <label className="option-row">
        Share memory with Claude
        <input
          type="checkbox"
          disabled={!enabled}
          checked={shareWithClaude}
          onChange={(e) => setShareWithClaude(e.target.checked)}
        />
      </label>
      <label className="rules-label" htmlFor="memory-instructions">
        Standing preferences
      </label>
      <textarea
        id="memory-instructions"
        value={instructions}
        maxLength={1000}
        onChange={(e) => setInstructions(e.target.value)}
        placeholder="For example, use shorter captions and open with a concrete example."
      />
      <p>
        {memory.feedback.length} videos with feedback. Leave Claude sharing off
        to use memory with the local model only.
      </p>
      <div className="memory-actions">
        <button type="button" disabled={busy} onClick={() => update(false)}>
          Save memory settings
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => setConfirmClear(!confirmClear)}
        >
          {confirmClear ? "Cancel" : "Clear memory"}
        </button>
      </div>
      {confirmClear && (
        <div className="memory-actions">
          <p>
            Clear preferences, feedback and remembered angles for this project?
          </p>
          <button type="button" disabled={busy} onClick={() => update(true)}>
            Confirm clear
          </button>
        </div>
      )}
    </details>
  );
}

function VideoFeedback({ id, saved, post, notify, reportError }) {
  const [rating, setRating] = useState(saved?.rating || "");
  const [note, setNote] = useState(saved?.note || "");
  const [busy, setBusy] = useState(false);
  async function update(value) {
    setBusy(true);
    try {
      await post("/api/memory/feedback/" + id, {
        rating: value,
        note: value === "remove" ? "" : note,
      });
      if (value === "remove") {
        setRating("");
        setNote("");
      }
      notify(
        value === "remove"
          ? "Feedback removed."
          : "Feedback saved to this project.",
      );
    } catch (error) {
      reportError(error.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="video-feedback">
      <summary>{saved ? "Edit feedback" : "Teach Studio"}</summary>
      <div className="memory-actions">
        <button
          type="button"
          aria-pressed={rating === "keep"}
          onClick={() => setRating("keep")}
        >
          Keep this style
        </button>
        <button
          type="button"
          aria-pressed={rating === "improve"}
          onClick={() => setRating("improve")}
        >
          Needs work
        </button>
      </div>
      <input
        aria-label="Feedback note"
        placeholder="What should Studio repeat or change?"
        value={note}
        maxLength={240}
        onChange={(e) => setNote(e.target.value)}
      />
      <div className="memory-actions">
        <button
          type="button"
          disabled={busy || !rating}
          onClick={() => update(rating)}
        >
          Save feedback
        </button>
        {saved && (
          <button
            type="button"
            disabled={busy}
            onClick={() => update("remove")}
          >
            Remove feedback
          </button>
        )}
      </div>
    </details>
  );
}

export default function Studio() {
  const [generationId, setGenerationId] = useState(null);
  const [showComposer, setShowComposer] = useState(true);
  const [playbackError, setPlaybackError] = useState("");
  const [securitySaving, setSecuritySaving] = useState(false);
  const [toast, setToast] = useState("");
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 8500);
    return () => clearTimeout(timer);
  }, [toast]);
  const [projectId, setProjectId] = useState("");
  const [mediaIds, setMediaIds] = useState([]);
  const [researchQuery, setResearchQuery] = useState(
    "Why does the Moon have craters? NASA",
  );
  const [researchResult, setResearchResult] = useState(null);
  const [researchBusy, setResearchBusy] = useState(false);
  const [mediaSaving, setMediaSaving] = useState("");
  const [savedTopicMedia, setSavedTopicMedia] = useState(null);
  const previewDialog = useRef(null);
  const seenBatchErrors = useRef(null);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false),
    [youtubeUrl, setYoutubeUrl] = useState(""),
    [automaticSource, setAutomaticSource] = useState(false),
    [channelRights, setChannelRights] = useState(false),
    [originalChannelRights, setOriginalChannelRights] = useState(false),
    [rights, setRights] = useState(false),
    [settings, setSettings] = useState(false),
    [mode, setMode] = useState("original"),
    [source, setSource] = useState(""),
    [sharing, setSharing] = useState(false),
    [channel, setChannel] = useState(""),
    [tab, setTab] = useState("create"),
    [state, setState] = useState({ videos: [], clips: [], batches: [] }),
    [connections, setConnections] = useState({}),
    [topic, setTopic] = useState(""),
    [format, setFormat] = useState("portrait"),
    [prefs, setPrefs] = useState(defaults),
    [options, setOptions] = useState(false),
    [error, setError] = useState(""),
    [pending, setPending] = useState(false),
    [preview, setPreview] = useState(null),
    [notice, setNotice] = useState("");
  useEffect(() => {
    if (!state.setup) return;
    const failures = state.batches.filter(
      (batch) => batch.error && ["paused", "waiting"].includes(batch.status),
    );
    const keys = new Set(failures.map((batch) => `${batch.id}:${batch.error}`));
    const fresh =
      seenBatchErrors.current &&
      failures.find(
        (batch) => !seenBatchErrors.current.has(`${batch.id}:${batch.error}`),
      );
    seenBatchErrors.current = keys;
    if (fresh)
      setError(
        fresh.status === "waiting"
          ? "Claude hit its usage limit. Studio will retry automatically."
          : `Video paused. ${fresh.error}`,
      );
  }, [state]);
  const [reloading, setReloading] = useState(false);
  async function reloadStudio() {
    setReloading(true);
    setError("");
    try {
      await Promise.all([refresh(true), check(true)]);
      setToast("Studio is up to date.");
    } catch (error) {
      setError(error.message);
    } finally {
      setReloading(false);
    }
  }
  async function refresh(reportFailure = false) {
    try {
      const r = await fetch("/api/state");
      if (!r.ok) throw new Error("Unable to reach the studio.");
      setState(await r.json());
    } catch (e) {
      if (reportFailure) throw e;
      setError(e.message);
    }
  }
  async function check(reportFailure = false) {
    try {
      const r = await fetch("/api/connections");
      if (!r.ok) throw new Error("Could not refresh connection status.");
      setConnections(await r.json());
    } catch (error) {
      if (reportFailure === true) throw error;
    }
  }
  useEffect(() => {
    const previousTab = sessionStorage.getItem("studio-project-tab");
    if (["create", "library", "connections"].includes(previousTab))
      setTab(previousTab);
    sessionStorage.removeItem("studio-project-tab");
    fetch("/api/preferences")
      .then((r) => {
        if (!r.ok) throw new Error("Could not load preferences");
        return r.json();
      })
      .then((saved) => {
        setPrefs({
          ...defaults,
          ...saved,
          kokoro: saved.narrationVersion === 2 ? saved.kokoro : true,
          narrationVersion: 2,
          reviewScripts: false,
          research: saved.graphicsOnly === undefined ? true : saved.research,
        });
        setChannel(saved.channels || "");
        setPreferencesLoaded(true);
      })
      .catch((e) => setError(e.message));
    refresh();
    check();
    const t = setInterval(refresh, 2500);
    const c = setInterval(check, 20000);
    return () => {
      clearInterval(t);
      clearInterval(c);
    };
  }, []);
  useEffect(() => {
    if (!preferencesLoaded) return;
    const timer = setTimeout(() => {
      fetch("/api/preferences", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Studio-Client": "local",
          "X-Studio-Project": projectId,
        },
        body: JSON.stringify(prefs),
      })
        .then((r) => {
          if (!r.ok)
            throw new Error(
              "Check your options: use 1–20 videos and a valid target length.",
            );
        })
        .catch((e) => setError(e.message));
    }, 350);
    return () => clearTimeout(timer);
  }, [prefs, preferencesLoaded]);
  useEffect(() => {
    if (!preview) return;
    const previous = document.activeElement;
    const element = previewDialog.current;
    element?.querySelector("button")?.focus();
    const keydown = (event) => {
      if (event.key === "Escape") setPreview(null);
      if (event.key !== "Tab") return;
      const focusable = [
        ...element.querySelectorAll(
          "button:not(:disabled), a[href], video, summary, input:not(:disabled)",
        ),
      ].filter((item) => item.getClientRects().length);
      const first = focusable[0],
        last = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    element?.addEventListener("keydown", keydown);
    return () => {
      element?.removeEventListener("keydown", keydown);
      previous?.focus();
    };
  }, [preview]);
  function preference(key, value) {
    setPrefs((p) => ({ ...p, [key]: value }));
  }
  async function post(url, body = {}) {
    setError("");
    const r = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Studio-Client": "local",
        "X-Studio-Project": projectId,
      },
      body: JSON.stringify(body),
    });
    const result = await r.json();
    if (!r.ok) throw new Error(result.error || "Something went wrong.");
    await refresh();
    return result;
  }
  async function action(url) {
    try {
      await post(url);
      await check();
    } catch (e) {
      setError(e.message);
    }
  }
  async function saveTopicMedia(kind) {
    const topic = researchQuery.trim();
    if (!topic || mediaSaving) return;
    setMediaSaving(kind);
    try {
      const { assets } = await post("/api/research/media", { topic, kind });
      setSavedTopicMedia((current) => ({
        topic,
        assets: [
          ...new Map(
            [
              ...(current?.topic === topic ? current.assets : []),
              ...assets,
            ].map((item) => [item.id, item]),
          ).values(),
        ],
      }));
      setNotice(
        assets.length
          ? `${assets.length} ${kind === "image" ? (assets.length === 1 ? "image" : "images") : "video"} saved to your library.`
          : `No downloadable ${kind === "image" ? "images" : "videos"} found for this topic.`,
      );
    } catch (error) {
      setError(error.message);
    } finally {
      setMediaSaving("");
    }
  }
  async function updateSecurity(key, enabled) {
    setSecuritySaving(true);
    try {
      const security = await post("/api/security", {
        ...connections.security,
        [key]: enabled,
      });
      setConnections((current) => ({ ...current, security }));
      if (!enabled)
        setToast(
          key === "chrome"
            ? "Chrome closed. New web research is blocked."
            : "Claude footage transcript access is off. Local clipping is still available.",
        );
    } catch (error) {
      setError(error.message);
    } finally {
      setSecuritySaving(false);
    }
  }
  async function create(e) {
    e.preventDefault();
    if (pending || !topic.trim()) return;
    setPending(true);
    try {
      const authorizedYouTube =
        mode === "original" && !prefs.graphicsOnly && originalChannelRights;
      const readiness = await post("/api/create/check", {
        provider: prefs.provider,
        mode,
        kokoro: prefs.kokoro,
        research: prefs.research,
        wordSync: prefs.wordSync,
        motionGraphics: prefs.motionGraphics !== false,
        youtube: !!(
          (mode === "clips" && automaticSource) ||
          authorizedYouTube ||
          (prefs.research && channel.trim())
        ),
        ...(mode === "clips" && !automaticSource && !youtubeUrl && source
          ? { videoId: source }
          : {}),
      });
      let selectedSource = source;
      if (mode === "clips") {
        if (prefs.provider === "claude" && !sharing)
          throw new Error(
            "Allow transcript sharing to use Claude with this footage.",
          );
        if (automaticSource) {
          if (!channelRights)
            throw new Error(
              "Confirm permission for your selected channels first.",
            );
          const imported = await post("/api/import/discover", {
            topic: topic.trim(),
            channels: channel
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
            authorized: true,
          });
          selectedSource = imported.id;
          setSource(imported.id);
        } else if (youtubeUrl) {
          if (!rights)
            throw new Error(
              "Confirm permission to download and reuse this video.",
            );
          const imported = await post("/api/import/youtube", {
            url: youtubeUrl,
            authorized: true,
          });
          selectedSource = imported.id;
          setSource(imported.id);
          setYoutubeUrl("");
          setRights(false);
        }
        if (!selectedSource) throw new Error("Choose a source video first.");
        if (prefs.provider === "claude" && !sharing)
          throw new Error(
            "Allow transcript sharing to use Claude with this footage.",
          );
        if (prefs.provider === "claude")
          await post(`/api/videos/${selectedSource}/consent`, {
            enabled: true,
          });
      }
      const batch = await post("/api/batches", {
        topic: topic.trim(),
        ...prefs,
        reviewScripts: false,
        format: mode === "clips" ? "portrait" : format,
        mode,
        authorizedYouTube,
        mediaIds: mode === "original" && !prefs.graphicsOnly ? mediaIds : [],
        ...(mode === "clips" ? { videoId: selectedSource } : {}),
        ...(channel.trim()
          ? {
              channelIds: channel
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
            }
          : {}),
      });
      setGenerationId(batch.id);
      setShowComposer(false);
      setTopic("");
      setToast(["Added to your queue.", ...readiness.warnings].join(" "));
    } catch (e) {
      setError(e.message);
    } finally {
      setPending(false);
    }
  }
  const active = state.batches.filter(
    (b) => !["done", "cancelled"].includes(b.status),
  );
  const generation = state.batches.find((batch) => batch.id === generationId);
  const generationStopped =
    generation &&
    ["paused", "waiting", "cancelled"].includes(generation.status);
  const generationDone = generation?.status === "done";
  const outputs = [
    ...state.batches
      .filter((b) => b.mode === "original")
      .flatMap((b) =>
        b.completed.map((c) => ({
          ...c,
          url: `/api/originals/${c.id}`,
          format: b.format,
        })),
      ),
    ...state.clips
      .filter((c) => c.rendered)
      .map((c) => ({ ...c, url: `/api/exports/${c.id}`, format: "portrait" })),
  ];
  return (
    <div className="studio">
      <header className="topbar">
        <button
          className="wordmark"
          onClick={() => setTab("create")}
          aria-label="Studio home"
        >
          <span className="orbit" />
          Studio
        </button>
        <nav aria-label="Main navigation">
          {["create", "library", "connections"].map((t) => (
            <button
              key={t}
              className={tab === t ? "selected" : ""}
              onClick={() => {
                setTab(t);
                setNotice("");
              }}
            >
              {t[0].toUpperCase() + t.slice(1)}
            </button>
          ))}
        </nav>
        <div className="studio-header-actions">
          <button
            className="studio-reload"
            type="button"
            disabled={reloading}
            onClick={reloadStudio}
            aria-label="Reload Studio status"
            title="Refresh projects, jobs and connections"
          >
            {reloading ? "…" : "↻"}
          </button>
          <Projects tab={tab} onChange={setProjectId} />
        </div>
      </header>
      {error && (
        <div className="studio-toast studio-toast-error" role="alert">
          {error}
          <button aria-label="Dismiss error" onClick={() => setError("")}>
            ×
          </button>
        </div>
      )}
      {toast && !error && (
        <div className="studio-toast" role="status">
          {toast}
          <button aria-label="Dismiss message" onClick={() => setToast("")}>
            ×
          </button>
        </div>
      )}
      {tab === "create" && (
        <main className="create-view">
          <div className="blackhole" aria-hidden="true">
            <img src="/black-hole.png" alt="" />
          </div>
          <section className="composer">
            <div
              className={
                "composer-entry " +
                (!showComposer ? "composer-entry-hidden" : "")
              }
              inert={!showComposer}
            >
              <h1>What are we making?</h1>
              <div className="mode-switch">
                <button
                  aria-pressed={mode === "original"}
                  onClick={() => setMode("original")}
                >
                  From an idea
                </button>
                <button
                  aria-pressed={mode === "clips"}
                  onClick={() => {
                    setMode("clips");
                    setFormat("portrait");
                  }}
                >
                  From a video
                </button>
              </div>
              <form onSubmit={create}>
                {mode === "clips" && (
                  <div className="source-picker">
                    <label htmlFor="source">Source video</label>
                    <select
                      id="source"
                      value={source}
                      onChange={(e) => {
                        setSource(e.target.value);
                        setAutomaticSource(false);
                        setSharing(false);
                        setYoutubeUrl("");
                      }}
                      required={!youtubeUrl && !automaticSource}
                    >
                      <option value="">Choose from your library</option>
                      {state.videos
                        .filter((v) => v.kind !== "image")
                        .map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.name}
                          </option>
                        ))}
                    </select>
                    <button type="button" onClick={() => setTab("library")}>
                      Import footage →
                    </button>
                    <details className="youtube-import">
                      <summary>Use an authorized YouTube link</summary>
                      <input
                        type="url"
                        value={youtubeUrl}
                        onChange={(e) => {
                          setYoutubeUrl(e.target.value);
                          setAutomaticSource(false);
                          setRights(false);
                        }}
                        placeholder="https://youtube.com/watch?v=…"
                        aria-label="YouTube video link"
                      />
                      {youtubeUrl && (
                        <label className="sharing-option">
                          <input
                            type="checkbox"
                            checked={rights}
                            onChange={(e) => setRights(e.target.checked)}
                          />
                          I have the permissions required by the rights holder
                          and platform to download and reuse this video.
                        </label>
                      )}
                      <small>
                        No browser cookies or sign-in bypass. Private or
                        restricted videos must be imported locally.
                      </small>
                    </details>
                    <details className="youtube-import">
                      <summary>Choose from my channels automatically</summary>
                      <label className="sharing-option">
                        <input
                          type="checkbox"
                          checked={automaticSource}
                          onChange={(e) => {
                            setAutomaticSource(e.target.checked);
                            setChannelRights(false);
                            setYoutubeUrl("");
                          }}
                        />
                        Find a source for my topic
                      </label>
                      {automaticSource && (
                        <>
                          <input
                            aria-label="Authorized YouTube channels"
                            value={channel}
                            maxLength={1000}
                            onChange={(e) => {
                              setChannel(e.target.value);
                              preference("channels", e.target.value);
                              setChannelRights(false);
                            }}
                            placeholder="@mychannel, @anotherchannel"
                            required
                          />
                          <label className="sharing-option">
                            <input
                              type="checkbox"
                              checked={channelRights}
                              onChange={(e) =>
                                setChannelRights(e.target.checked)
                              }
                            />
                            I have the rights holder and platform permissions to
                            download and reuse videos from these channels.
                          </label>
                          <small>
                            Finds one relevant source, then makes your clips. Up
                            to five channels. Requires the YouTube connection.
                          </small>
                        </>
                      )}
                    </details>
                    {prefs.provider === "claude" && (
                      <label className="sharing-option">
                        <input
                          type="checkbox"
                          checked={sharing}
                          onChange={(e) => setSharing(e.target.checked)}
                        />
                        Allow Claude to read this video’s transcript. Footage
                        stays local.
                      </label>
                    )}
                  </div>
                )}
                {mode === "original" && !prefs.graphicsOnly && (
                  <details className="youtube-import">
                    <summary>
                      Use my media
                      {mediaIds.length ? ` · ${mediaIds.length} selected` : ""}
                    </summary>
                    <button
                      type="button"
                      className="quiet-button"
                      onClick={() => setTab("library")}
                    >
                      Import videos or images
                    </button>
                    {state.videos
                      .filter((v) => v.kind === "image" || v.duration > 0)
                      .map((v) => (
                        <label className="sharing-option" key={v.id}>
                          <input
                            type="checkbox"
                            checked={mediaIds.includes(v.id)}
                            disabled={
                              mediaIds.length >= 12 && !mediaIds.includes(v.id)
                            }
                            onChange={(e) =>
                              setMediaIds((ids) =>
                                e.target.checked
                                  ? [...ids, v.id]
                                  : ids.filter((id) => id !== v.id),
                              )
                            }
                          />
                          {v.name}
                        </label>
                      ))}
                  </details>
                )}
                <label className="sr-only" htmlFor="topic">
                  Video topic
                </label>
                <textarea
                  id="topic"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  maxLength={500}
                  placeholder="A short about the things we never notice…"
                  rows={2}
                  required
                />
                <div className="composer-toolbar">
                  <div className="format-switch" aria-label="Video format">
                    <button
                      type="button"
                      aria-pressed={format === "portrait"}
                      onClick={() => setFormat("portrait")}
                    >
                      <span className="portrait-icon" />
                      Short
                    </button>
                    <button
                      type="button"
                      disabled={mode === "clips"}
                      aria-pressed={format === "landscape"}
                      onClick={() => setFormat("landscape")}
                    >
                      <span className="landscape-icon" />
                      Video
                    </button>
                  </div>
                  <div className="composer-actions">
                    <button
                      className={"options-button " + (options ? "open" : "")}
                      type="button"
                      aria-expanded={options}
                      onClick={() => setOptions(!options)}
                    >
                      Options <span>{options ? "−" : "+"}</span>
                    </button>
                    <button
                      className="create-button"
                      disabled={pending || !topic.trim()}
                    >
                      {pending ? "Starting…" : "Create"} <span>↗</span>
                    </button>
                  </div>
                </div>
                {options && (
                  <div className="options-panel">
                    <div className="option-row">
                      <label htmlFor="count">How many</label>
                      <input
                        id="count"
                        type="number"
                        min={1}
                        max={20}
                        value={prefs.count}
                        onChange={(e) =>
                          preference("count", Number(e.target.value))
                        }
                      />
                    </div>
                    <div className="option-row">
                      <label htmlFor="duration">Target length</label>
                      <select
                        id="duration"
                        value={prefs.duration}
                        onChange={(e) =>
                          preference("duration", Number(e.target.value))
                        }
                      >
                        <option value={30}>30 seconds</option>
                        <option value={34}>34 seconds</option>
                        <option value={45}>45 seconds</option>
                        <option value={60}>1 minute</option>
                        <option value={180}>3 minutes</option>
                        <option value={300}>5 minutes</option>
                      </select>
                    </div>
                    <div className="option-row">
                      <span>Made with</span>
                      <div
                        className="model-picker"
                        role="group"
                        aria-label="Writing model"
                      >
                        {[
                          ["claude", "Claude"],
                          ["ollama", "Local model"],
                        ].map(([value, label]) => (
                          <button
                            type="button"
                            key={value}
                            aria-pressed={prefs.provider === value}
                            onClick={() => preference("provider", value)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <label className="option-row">
                      Research in Chrome
                      <input
                        type="checkbox"
                        checked={prefs.research}
                        onChange={(e) =>
                          preference("research", e.target.checked)
                        }
                      />
                    </label>
                    {state.memory && projectId && (
                      <MemoryOptions
                        memory={state.memory}
                        post={post}
                        notify={setToast}
                        reportError={setError}
                      />
                    )}
                    {(mode === "original"
                      ? [
                          ["kokoro", "Use Kokoro instead of Mac voice"],
                          ["wordSync", "Word highlights and synced cues"],
                          ["music", "Music and sound effects"],
                          ["motionGraphics", "Motion graphics · 54 automatic presets"],
                        ]
                      : [["wordSync", "Word highlights"]]
                    ).map(([key, label]) => (
                      <label className="option-row" key={key}>
                        {label}
                        <input
                          type="checkbox"
                          checked={prefs[key]}
                          onChange={(event) => {
                            const enabled = event.target.checked;
                            preference(key, enabled);
                            if (
                              enabled &&
                              key === "kokoro" &&
                              connections.local?.narration === "macOS"
                            )
                              setToast(
                                "Kokoro is missing. Studio will use the macOS voice until you run Setup Local Tools.",
                              );
                            if (
                              enabled &&
                              key === "wordSync" &&
                              connections.local?.whisper === false
                            )
                              setToast(
                                "Word highlights need Whisper. Run Setup Local Tools to enable them.",
                              );
                            if (!enabled && key === "reviewScripts")
                              setToast(
                                "New videos will render automatically after writing.",
                              );
                          }}
                        />
                      </label>
                    ))}
                    {mode === "original" && !prefs.kokoro && (
                      <label className="option-row">
                        Mac voice
                        <select
                          value={prefs.macVoice}
                          onChange={(event) =>
                            preference("macVoice", event.target.value)
                          }
                        >
                          <option value="Samantha">Samantha · US</option>
                          <option value="Daniel">Daniel · UK</option>
                          <option value="Karen">Karen · Australia</option>
                        </select>
                      </label>
                    )}
                    {mode === "original" && (
                      <label className="option-row">
                        Graphics only
                        <input
                          type="checkbox"
                          checked={prefs.graphicsOnly}
                          onChange={(event) =>
                            preference("graphicsOnly", event.target.checked)
                          }
                        />
                      </label>
                    )}
                    {mode === "original" && (
                      <p className="composer-note">
                        {prefs.graphicsOnly
                          ? "Uses animated graphics. Research follows the Chrome switch."
                          : "Uses your selected media or finds reusable images and video."}
                      </p>
                    )}
                    {(prefs.research ||
                      (mode === "original" && !prefs.graphicsOnly)) && (
                      <div className="option-row">
                        <label htmlFor="channel">
                          YouTube channels <small>optional</small>
                        </label>
                        <input
                          id="channel"
                          className="channel-field"
                          value={channel}
                          onChange={(e) => {
                            setChannel(e.target.value);
                            preference("channels", e.target.value);
                            setOriginalChannelRights(false);
                          }}
                          placeholder="@handles or channel links, comma separated"
                        />
                      </div>
                    )}
                    {mode === "original" &&
                      !prefs.graphicsOnly &&
                      channel.trim() && (
                        <label className="option-row">
                          Download footage from these YouTube channels
                          <input
                            type="checkbox"
                            checked={originalChannelRights}
                            onChange={(e) =>
                              setOriginalChannelRights(e.target.checked)
                            }
                          />
                        </label>
                      )}
                    {mode === "original" &&
                      !prefs.graphicsOnly &&
                      originalChannelRights && (
                        <p className="composer-note">
                          Enable only for channels where you have permission
                          from both the rights holder and YouTube to download
                          and reuse footage.
                        </p>
                      )}
                    <label className="rules-label" htmlFor="rules">
                      Your style
                    </label>
                    <textarea
                      id="rules"
                      value={prefs.rules}
                      onChange={(e) => preference("rules", e.target.value)}
                      rows={3}
                      maxLength={6000}
                    />
                  </div>
                )}
              </form>
              <p className="composer-note">
                {prefs.count === 1 ? "One video" : `${prefs.count} videos`}.{" "}
                {prefs.provider === "claude"
                  ? "Topic and instructions go to Claude."
                  : "Written by your local model."}{" "}
                Rendered here.
              </p>
              {prefs.provider === "claude" && connections.claude === false && (
                <button
                  className="setup-hint"
                  onClick={() => setTab("connections")}
                >
                  Connect Claude once to get started <span>→</span>
                </button>
              )}
              {notice && (
                <p className="notice" role="status">
                  {notice}
                </p>
              )}
            </div>
            {!showComposer && (
              <section
                className={
                  "generation-card " +
                  (generationStopped ? "generation-stopped" : "")
                }
                aria-label="Video generation"
              >
                <div className="generation-orbit" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </div>
                <h1>
                  {generationDone
                    ? "Your video is ready"
                    : generationStopped
                      ? generation.status === "waiting"
                        ? "Waiting to continue"
                        : "Generation paused"
                      : "Video getting generated"}
                </h1>
                <p className="generation-topic">
                  {generation?.topic || "Preparing your video"}
                </p>
                <div className="generation-status" role="status">
                  {generationDone
                    ? "Saved in your library"
                    : generation?.visualImportId
                      ? "Downloading footage"
                      : generation?.stage === "sourcing"
                        ? "Finding visuals"
                        : generation?.research &&
                            !generation.researchResult?.pack
                          ? "Researching your topic"
                          : labels[generation?.status] || "Starting"}
                  {generation?.count > 1
                    ? ` · ${generation.completed.length} of ${generation.count}`
                    : ""}
                </div>
                {generationDone ? (
                  <button
                    className="generation-open"
                    onClick={() => setTab("library")}
                  >
                    Watch your video <span>↗</span>
                  </button>
                ) : (
                  !generationStopped && (
                    <div className="generation-track" aria-hidden="true">
                      <span />
                    </div>
                  )
                )}
              </section>
            )}
            {!showComposer && (
              <button
                className="create-another"
                onClick={() => setShowComposer(true)}
              >
                + Create another video
              </button>
            )}
            {active.length > 0 && (
              <section className="activity" aria-label="Current work">
                {active.slice(-3).map((b) => (
                  <div className="activity-item" key={b.id}>
                    <span className={"status-dot " + b.status} />
                    <div>
                      <strong>{b.topic}</strong>
                      <small>
                        {b.visualImportId && b.status === "queued"
                          ? "Downloading YouTube footage"
                          : b.status === "thinking" && b.stage === "sourcing"
                            ? "Finding images and video"
                            : b.status === "thinking" &&
                                b.research &&
                                !b.researchResult?.pack
                              ? "Researching"
                              : labels[b.status] || b.status}{" "}
                        · {b.completed.length} of {b.count}
                        {b.status === "waiting" && b.retryAt
                          ? " · Retry around " +
                            new Date(b.retryAt).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                          : ""}
                      </small>
                      {b.error && (
                        <details>
                          <summary>Details</summary>
                          <p>{b.error}</p>
                        </details>
                      )}
                      {b.status === "paused" && b.stage === "sourcing" && (
                        <button
                          className="continue-graphics"
                          type="button"
                          onClick={() =>
                            action(`/api/batches/${b.id}/resume-graphics`)
                          }
                        >
                          Continue with graphics only
                        </button>
                      )}
                    </div>
                    <button
                      aria-label={"Cancel " + b.topic}
                      onClick={() => action(`/api/batches/${b.id}/cancel`)}
                    >
                      ×
                    </button>
                    <button
                      onClick={() =>
                        action(
                          `/api/batches/${b.id}/${["paused", "waiting"].includes(b.status) ? "resume" : "pause"}`,
                        )
                      }
                    >
                      {["paused", "waiting"].includes(b.status)
                        ? "Resume"
                        : "Pause"}
                    </button>
                  </div>
                ))}
                {active
                  .filter((b) => b.status === "reviewing")
                  .map((b) => (
                    <ScriptReview
                      key={b.id}
                      batch={b}
                      media={state.videos.filter((item) =>
                        b.mediaIds?.includes(item.id),
                      )}
                      onRender={async (scripts) => {
                        try {
                          await post(`/api/batches/${b.id}/approve`, {
                            scripts,
                          });
                        } catch (e) {
                          setError(e.message);
                        }
                      }}
                    />
                  ))}
                <button
                  className="stop-button"
                  onClick={() => action("/api/emergency-stop")}
                >
                  Stop all
                </button>
              </section>
            )}
          </section>
        </main>
      )}
      {tab === "library" && (
        <main className="content-view">
          <div className="page-heading">
            <div>
              <p className="eyebrow">YOUR WORK</p>
              <h1>Library</h1>
            </div>
            <span>{outputs.length} finished</span>
          </div>
          {outputs.length ? (
            <div className="output-grid">
              {outputs.map((o) => (
                <article key={o.id}>
                  <button
                    className={"video-tile " + o.format}
                    onClick={() => {
                      setPlaybackError("");
                      setPreview(o);
                    }}
                    aria-label={"Preview " + o.title}
                  >
                    <img
                      src={o.url + "/poster"}
                      alt=""
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                      }}
                    />
                    <span>▷</span>
                    <small>{o.format === "portrait" ? "9:16" : "16:9"}</small>
                  </button>
                  <div className="output-meta">
                    <h2>{o.title}</h2>
                    <a href={o.url + "?download=1"}>Save MP4 ↗</a>
                    {o.editable && (
                      <a href={o.url + "/editable"}>Editable ZIP ↗</a>
                    )}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="library-empty">
              <span className="orbit" />
              <h2>Your finished videos will live here.</h2>
              <button onClick={() => setTab("create")}>
                Make your first video →
              </button>
            </div>
          )}
          <details className="source-editor">
            <summary>
              Source footage <span>{state.videos.length} imported</span>
            </summary>
            <Editor
              videos={state.videos}
              projectId={projectId}
              onImported={refresh}
              onUse={(id, kind) => {
                if (kind === "image") {
                  setMediaIds((ids) => [...new Set([...ids, id])].slice(0, 12));
                  setMode("original");
                  setTab("create");
                  return;
                }
                setSource(id);
                setSharing(false);
                setMode("clips");
                setFormat("portrait");
                setAutomaticSource(false);
                setYoutubeUrl("");
                setTab("create");
              }}
            />
          </details>
        </main>
      )}
      {tab === "connections" && (
        <main className="content-view connections-view">
          <div className="page-heading">
            <div>
              <p className="eyebrow">SET UP ONCE</p>
              <h1>Connections</h1>
              <p>Connect what you use. Everything else is optional.</p>
            </div>
          </div>
          <section className="connection-list">
            <div className="connection-row">
              <span className="connection-symbol">◉</span>
              <div>
                <h2>Local tools</h2>
                <p>
                  {connections.local?.modelReady
                    ? `${connections.local.model} installed`
                    : "Run Setup Local Tools to install the free writing model"}{" "}
                  · {connections.local?.narration || "Checking"} narration
                </p>
              </div>
              <button onClick={() => action("/api/connections/local")}>
                Start local model
              </button>
            </div>

            <div className="connection-row">
              <span className="connection-symbol">✳</span>
              <div>
                <h2>Claude</h2>
                <p>
                  {connections.claude
                    ? "Connected with your Claude account."
                    : "Your creative partner for scripts and selections."}
                </p>
              </div>
              <button
                onClick={async () => {
                  try {
                    if (connections.claude) {
                      await check(true);
                      setNotice("Claude connection checked.");
                      return;
                    }
                    await post("/api/connections/claude");
                    setNotice(
                      "Complete sign-in in the browser that opens, then return here.",
                    );
                  } catch (e) {
                    setError(e.message);
                  }
                }}
              >
                {connections.claude ? "Check connection" : "Connect"}
              </button>
            </div>
            <div className="connection-row">
              <span className="connection-symbol chrome-symbol">◉</span>
              <div>
                <h2>Chrome</h2>
                <p>
                  A separate profile for research. Your personal tabs stay
                  private.
                </p>
              </div>
              <button
                disabled={connections.security?.chrome === false}
                onClick={() => action("/api/research/open")}
              >
                Open
              </button>
            </div>
            <div className="connection-row">
              <span className="connection-symbol">↗</span>
              <div>
                <h2>
                  Telegram <small>Optional</small>
                </h2>
                <p>
                  {connections.telegram
                    ? "Configured for your private chat."
                    : "Check progress when you’re away."}
                </p>
              </div>
              <button onClick={() => setSettings(true)}>
                {connections.telegram ? "Manage" : "Set up"}
              </button>
            </div>
            <div className="connection-row">
              <span className="connection-symbol">▷</span>
              <div>
                <h2>
                  YouTube <small>Optional</small>
                </h2>
                <p>Find topics and follow selected channels.</p>
              </div>
              <button onClick={() => setSettings(true)}>
                {connections.youtube ? "Manage" : "Set up"}
              </button>
            </div>
            {connections.security && (
              <div className="security-options">
                <h2>Privacy controls</h2>
                <label className="option-row">
                  Allow research Chrome
                  <input
                    type="checkbox"
                    disabled={securitySaving}
                    checked={connections.security.chrome}
                    onChange={(e) => updateSecurity("chrome", e.target.checked)}
                  />
                </label>
                <label className="option-row">
                  Allow Claude footage transcripts
                  <input
                    type="checkbox"
                    disabled={securitySaving}
                    checked={connections.security.claudeTranscripts}
                    onChange={(e) =>
                      updateSecurity("claudeTranscripts", e.target.checked)
                    }
                  />
                </label>
                <p>
                  Footage still requires permission for each video. These
                  controls apply to every project.
                </p>
              </div>
            )}
          </section>
          {notice && (
            <p className="notice" role="status">
              {notice}
            </p>
          )}
          <form
            className="research-test"
            onSubmit={async (e) => {
              e.preventDefault();
              setResearchBusy(true);
              setResearchResult(null);
              try {
                setResearchResult(
                  await post("/api/research/test", { query: researchQuery }),
                );
              } catch (error) {
                setError(error.message);
              } finally {
                setResearchBusy(false);
              }
            }}
          >
            <label htmlFor="research-query">Try Chrome research</label>
            <input
              id="research-query"
              value={researchQuery}
              onChange={(e) => setResearchQuery(e.target.value)}
              maxLength={500}
              required
            />
            <button disabled={researchBusy}>
              {researchBusy ? "Researching…" : "Research topic"}
            </button>
            <p>
              Searches reference material, news and Reddit discussions. Saves an
              evidence pack locally.
            </p>
            <div className="research-media-actions">
              <button
                type="button"
                disabled={!!mediaSaving || !researchQuery.trim()}
                onClick={() => saveTopicMedia("image")}
              >
                {mediaSaving === "image"
                  ? "Saving images…"
                  : "Save topic images"}
              </button>
              <button
                type="button"
                disabled={!!mediaSaving || !researchQuery.trim()}
                onClick={() => saveTopicMedia("video")}
              >
                {mediaSaving === "video" ? "Saving video…" : "Save topic video"}
              </button>
            </div>
            {savedTopicMedia?.topic === researchQuery.trim() &&
              savedTopicMedia.assets.length > 0 && (
                <details>
                  <summary>
                    {savedTopicMedia.assets.length} files in your library
                  </summary>
                  <ul>
                    {savedTopicMedia.assets.map((asset) => (
                      <li key={asset.id}>
                        {asset.name} · {asset.credit?.license}{" "}
                        <a href={`/api/media/${asset.id}?download=1`}>
                          Download
                        </a>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            {researchResult && (
              <div role="status">
                <strong>
                  {researchResult.sources.length
                    ? `${researchResult.sources.length} sources saved · ${researchResult.stats?.domains || 0} domains · approximately ${researchResult.stats?.estimatedInputTokens || 0} input tokens`
                    : "Search returned no readable approved sources"}
                </strong>
                <button
                  type="button"
                  onClick={() => {
                    setTopic(researchResult.topic);
                    if (savedTopicMedia?.topic === researchResult.topic)
                      setMediaIds(
                        savedTopicMedia.assets
                          .map((asset) => asset.id)
                          .slice(0, 12),
                      );
                    preference("research", true);
                    setMode("original");
                    setTab("create");
                  }}
                >
                  Use this research
                </button>
                <p>
                  {
                    researchResult.sources.filter(
                      (source) => source.kind === "news",
                    ).length
                  }{" "}
                  news articles read · {researchResult.discussions?.length || 0}{" "}
                  Reddit threads found
                </p>
                {!!researchResult.discussions?.length && (
                  <details>
                    <summary>Reddit threads found</summary>
                    <p>
                      Discussion leads for review. Thread comments are excluded
                      from the evidence sent to Claude.
                    </p>
                    {researchResult.discussions.map((link) => (
                      <p key={link}>{link}</p>
                    ))}
                  </details>
                )}
                {researchResult.sources.map((source) => (
                  <div key={source.url}>
                    <h3>{source.title}</h3>
                    {source.publishedAt && (
                      <p>Published {source.publishedAt.slice(0, 10)}</p>
                    )}
                    <p>{source.url}</p>
                    <p>{source.text.slice(0, 350)}…</p>
                  </div>
                ))}
              </div>
            )}
          </form>
          <p className="connection-footnote">
            Your footage stays local. Claude receives only the text you choose
            to share.
          </p>
          <button className="quiet-button" onClick={check}>
            Refresh connection status
          </button>
        </main>
      )}
      {settings && (
        <ConnectionSettings
          onClose={() => setSettings(false)}
          onSaved={async () => {
            await check();
            setNotice("Connections saved securely.");
          }}
        />
      )}
      <footer className="bottom-bar">
        <span>Private by default.</span>
        <span>
          Studio /{" "}
          {tab === "create"
            ? "Create"
            : tab === "library"
              ? "Library"
              : "Connections"}
        </span>
      </footer>
      {preview && (
        <div
          ref={previewDialog}
          className="preview-overlay"
          role="dialog"
          aria-modal="true"
          aria-label={preview.title}
          onClick={() => setPreview(null)}
        >
          <div onClick={(e) => e.stopPropagation()}>
            <button
              className="preview-close"
              onClick={() => setPreview(null)}
              aria-label="Close preview"
            >
              ×
            </button>
            <video
              key={preview.id}
              src={preview.url}
              controls
              autoPlay
              playsInline
              preload="metadata"
              tabIndex={0}
              onError={() =>
                setPlaybackError(
                  "This video could not be loaded. Reopen Studio and try again.",
                )
              }
            />
            {playbackError && <p role="alert">{playbackError}</p>}
            <h2>{preview.title}</h2>
            {preview.quality && (
              <details>
                <summary>
                  Render checks · {preview.quality.uniqueVisuals} visuals
                </summary>
                {preview.quality.warnings.length ? (
                  preview.quality.warnings.map((warning, i) => (
                    <p key={i}>{warning}</p>
                  ))
                ) : (
                  <p>
                    Dimensions, audio and duration checked. Review the video for
                    content and visual quality.
                  </p>
                )}
                <a
                  href={preview.url + "/quality"}
                  target="_blank"
                  rel="noreferrer"
                >
                  View render report ↗
                </a>
              </details>
            )}
            <a href={preview.url + "?download=1"}>Save video ↗</a>
            {state.memory && projectId && (
              <VideoFeedback
                key={preview.id}
                id={preview.id}
                saved={state.memory.feedback.find(
                  (item) => item.id === preview.id,
                )}
                post={post}
                notify={setToast}
                reportError={setError}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
