"use client";
import { useEffect, useRef, useState } from "react";
export default function ConnectionSettings({ onClose, onSaved }) {
  const sheet = useRef(null);
  const [status, S] = useState({}),
    [values, V] = useState({}),
    [busy, B] = useState(false),
    [error, E] = useState("");
  useEffect(() => {
    window.studioSettings
      ?.status()
      .then(S)
      .catch(() => E("Secure settings are unavailable."));
  }, []);
  useEffect(() => {
    const previous = document.activeElement;
    const element = sheet.current;
    element?.querySelector("button")?.focus();
    const keydown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
      if (event.key !== "Tab") return;
      const focusable = [
        ...element.querySelectorAll(
          "button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href]",
        ),
      ];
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
  }, []);
  async function disconnect(service) {
    B(true);
    E("");
    try {
      await window.studioSettings.save(
        service === "telegram"
          ? {
              TELEGRAM_BOT_TOKEN: "",
              TELEGRAM_USER_ID: "",
              TELEGRAM_CHAT_ID: "",
              TELEGRAM_ALLOW_MAKE: "0",
              TELEGRAM_RESEARCH: "0",
            }
          : { YOUTUBE_API_KEY: "" },
      );
      S(await window.studioSettings.status());
      V({});
      await onSaved();
    } catch (error) {
      E(error.message);
    } finally {
      B(false);
    }
  }
  const field = (key, value) => V((v) => ({ ...v, [key]: value }));
  async function save(e) {
    e.preventDefault();
    if (!window.studioSettings) {
      E("Open the desktop app to save secure settings.");
      return;
    }
    B(true);
    E("");
    try {
      const update = Object.fromEntries(
        Object.entries(values).filter(
          ([k, v]) =>
            v !== "" ||
            ["TELEGRAM_ALLOW_MAKE", "TELEGRAM_RESEARCH"].includes(k),
        ),
      );
      await window.studioSettings.save(update);
      V({});
      await onSaved();
      onClose();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <div
      className="settings-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <section className="settings-sheet" ref={sheet}>
        <button
          className="sheet-close"
          aria-label="Close settings"
          onClick={onClose}
        >
          ×
        </button>
        <p className="eyebrow">PRIVATE CONNECTIONS</p>
        <h2 id="settings-title">Set up once.</h2>
        <p>
          Credentials are encrypted on this Mac. Blank fields keep what’s
          already saved.
        </p>
        <form onSubmit={save}>
          <fieldset>
            <legend>Telegram</legend>
            <label>
              Bot token
              <input
                type="password"
                autoComplete="off"
                value={values.TELEGRAM_BOT_TOKEN || ""}
                onChange={(e) => field("TELEGRAM_BOT_TOKEN", e.target.value)}
                placeholder={
                  status.telegram ? "Saved securely" : "From BotFather"
                }
              />
            </label>
            <div className="field-pair">
              <label>
                Your user ID
                <input
                  inputMode="numeric"
                  value={values.TELEGRAM_USER_ID || ""}
                  onChange={(e) => field("TELEGRAM_USER_ID", e.target.value)}
                  placeholder="Numeric ID"
                />
              </label>
              <label>
                Private chat ID
                <input
                  inputMode="numeric"
                  value={values.TELEGRAM_CHAT_ID || ""}
                  onChange={(e) => field("TELEGRAM_CHAT_ID", e.target.value)}
                  placeholder="Numeric ID"
                />
              </label>
            </div>
            <label className="option-row">
              Allow remote video requests
              <input
                type="checkbox"
                checked={
                  values.TELEGRAM_ALLOW_MAKE !== undefined
                    ? values.TELEGRAM_ALLOW_MAKE === "1"
                    : !!status.remoteMake
                }
                onChange={(e) =>
                  field("TELEGRAM_ALLOW_MAKE", e.target.checked ? "1" : "0")
                }
              />
            </label>
            <label className="option-row">
              Research remotely requested topics
              <input
                type="checkbox"
                checked={
                  values.TELEGRAM_RESEARCH !== undefined
                    ? values.TELEGRAM_RESEARCH === "1"
                    : !!status.remoteResearch
                }
                onChange={(e) =>
                  field("TELEGRAM_RESEARCH", e.target.checked ? "1" : "0")
                }
              />
            </label>
            <small>
              Only your private chat can control the studio. Commands: /status,
              /make topic, /pause ID, /resume ID, /stop.
            </small>
            {status.telegram && (
              <button
                type="button"
                className="quiet-button disconnect-button"
                disabled={busy}
                onClick={() => disconnect("telegram")}
              >
                Disconnect Telegram
              </button>
            )}
          </fieldset>
          <fieldset>
            <legend>YouTube</legend>
            <label>
              API key
              <input
                type="password"
                autoComplete="off"
                value={values.YOUTUBE_API_KEY || ""}
                onChange={(e) => field("YOUTUBE_API_KEY", e.target.value)}
                placeholder={
                  status.youtube
                    ? "Saved securely"
                    : "For topic and channel discovery"
                }
              />
            </label>
            {status.youtube && (
              <button
                type="button"
                className="quiet-button disconnect-button"
                disabled={busy}
                onClick={() => disconnect("youtube")}
              >
                Remove YouTube key
              </button>
            )}
          </fieldset>
          <fieldset>
            <legend>Local model · optional</legend>
            <label>
              Ollama model
              <input
                value={values.OLLAMA_MODEL ?? status.model ?? "qwen3:4b"}
                onChange={(e) => field("OLLAMA_MODEL", e.target.value)}
              />
            </label>
          </fieldset>
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <button
            className="create-button"
            disabled={busy || !status.encrypted}
          >
            {busy ? "Saving…" : "Save connections"}
          </button>
          <small className="vault-note">
            {status.encrypted
              ? "Protected by macOS secure storage."
              : "Secure storage requires the desktop app."}
          </small>
        </form>
      </section>
    </div>
  );
}
