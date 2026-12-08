"use client";
import { useState } from "react";
export default function Automation({ state, post, video }) {
  const [research, B] = useState(false),
    [topic, T] = useState(""),
    [rules, R] = useState(
      "Start with a clear hook. Preserve factual accuracy. Keep it concise.",
    ),
    [count, C] = useState(3),
    [provider, P] = useState("claude"),
    [mode, M] = useState("original"),
    [format, F] = useState("portrait"),
    [query, Q] = useState(""),
    [channel, H] = useState(""),
    [results, S] = useState([]),
    [error, E] = useState("");
  return (
    <section className="automation">
      <div className="section-label">
        BATCH PRODUCER{" "}
        <button onClick={() => post("/api/emergency-stop")}>
          Stop all work now
        </button>
      </div>
      <div className="batch-grid">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            post("/api/batches", {
              topic,
              rules,
              count: Number(count),
              provider,
              mode,
              format,
              research,
              ...(mode === "clips" ? { videoId: video?.id } : {}),
            });
          }}
        >
          <label>
            Topic
            <input
              required
              value={topic}
              onChange={(e) => T(e.target.value)}
              placeholder="What should these videos cover?"
            />
          </label>
          <label>
            Creative rules
            <textarea
              value={rules}
              onChange={(e) => R(e.target.value)}
              rows={3}
            />
          </label>
          <div className="timings">
            <label>
              Mode
              <select value={mode} onChange={(e) => M(e.target.value)}>
                <option value="original">Original narration</option>
                <option value="clips">Clip selected source</option>
              </select>
            </label>
            <label>
              Provider
              <select value={provider} onChange={(e) => P(e.target.value)}>
                <option value="claude">Claude Code account</option>
                <option value="ollama">Local Ollama</option>
              </select>
            </label>
          </div>
          <div className="timings">
            <label>
              Video count
              <input
                type="number"
                min={1}
                max={20}
                value={count}
                onChange={(e) => C(e.target.value)}
              />
            </label>
            <label>
              Original format
              <select value={format} onChange={(e) => F(e.target.value)}>
                <option value="portrait">Shorts · 9:16</option>
                <option value="landscape">YouTube · 16:9</option>
              </select>
            </label>
          </div>
          <p className="muted tiny">
            Start authorizes this batch to send your topic and rules to the
            selected provider. Clips additionally require transcript sharing.
            Original images use public-domain/CC0 candidates from Wikimedia,
            with title-card fallback. Review output before publishing.
          </p>
          <label className="consent">
            <input
              type="checkbox"
              checked={research}
              onChange={(e) => B(e.target.checked)}
            />
            Research this topic in dedicated Chrome before writing
          </label>
          <button className="primary">Start batch</button>
        </form>
        <div>
          {(state.batches || [])
            .slice()
            .reverse()
            .map((b) => (
              <article key={b.id}>
                <h3>{b.topic}</h3>
                <p>
                  {b.completed.length} / {b.count} completed · {b.status}
                </p>
                {b.error && <p>{b.error}</p>}
                {b.status === "waiting" && (
                  <p>
                    Next attempt: {new Date(b.retryAt).toLocaleString()}{" "}
                    (estimated backoff, not a confirmed quota reset)
                  </p>
                )}
                <div className="actions">
                  {!["done", "paused"].includes(b.status) && (
                    <button onClick={() => post(`/api/batches/${b.id}/pause`)}>
                      Pause after current operation
                    </button>
                  )}
                  {["paused", "waiting"].includes(b.status) && (
                    <button onClick={() => post(`/api/batches/${b.id}/resume`)}>
                      Resume
                    </button>
                  )}
                  {b.mode === "original" &&
                    b.completed.map((c) => (
                      <a key={c.id} href={`/api/originals/${c.id}?download=1`}>
                        {c.title} ↗
                      </a>
                    ))}
                </div>
              </article>
            ))}
          {!state.batches?.length && (
            <p className="muted">
              Sign in to Claude Code on this Mac before starting. The producer
              finishes rendering each video before asking for the next. Closing
              the desktop app stops processing.
            </p>
          )}
        </div>
        <div>
          <div className="section-label">RESEARCH CONNECTIONS</div>
          <button onClick={() => post("/api/research/open")}>
            Open dedicated Chrome
          </button>
          <p className="muted tiny">
            A separate local profile with no access to your personal browser
            cookies. Keep it open for researched batches.
          </p>
          <div className="section-label">YOUTUBE RESEARCH</div>
          <input
            placeholder="Topic to research"
            value={query}
            onChange={(e) => Q(e.target.value)}
          />
          <input
            placeholder="Optional channel ID (UC…)"
            value={channel}
            onChange={(e) => H(e.target.value)}
          />
          <button
            onClick={async () => {
              try {
                E("");
                const r = await fetch(
                  "/api/research/youtube?" +
                    new URLSearchParams({ q: query, channelId: channel }),
                );
                const d = await r.json();
                if (!r.ok) throw new Error(d.error);
                S(d);
              } catch (e) {
                E(e.message);
              }
            }}
          >
            Find videos
          </button>
          <p className="muted tiny">
            Requires YOUTUBE_API_KEY. Discovery only; this API does not provide
            video downloads.
          </p>
          {error && <p>{error}</p>}
          {results.map((r) => (
            <article key={r.id}>
              <a href={r.url} target="_blank" rel="noreferrer">
                {r.title}
              </a>
              <p>{r.channel}</p>
              <button
                onClick={() =>
                  R(
                    rules +
                      "\nResearch reference (verify before making claims): " +
                      r.title +
                      " " +
                      r.url,
                  )
                }
              >
                Add reference to rules
              </button>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
