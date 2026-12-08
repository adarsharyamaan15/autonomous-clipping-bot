const fields = new Set([
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_USER_ID",
  "TELEGRAM_CHAT_ID",
  "TELEGRAM_ALLOW_MAKE",
  "TELEGRAM_RESEARCH",
  "YOUTUBE_API_KEY",
  "OLLAMA_MODEL",
]);
function validConfig(input) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new Error("Invalid settings");
  for (const [key, value] of Object.entries(input)) {
    if (!fields.has(key) || typeof value !== "string" || value.length > 1024)
      throw new Error("Invalid setting");
    if (
      ["TELEGRAM_USER_ID", "TELEGRAM_CHAT_ID"].includes(key) &&
      value &&
      !/^\d+$/.test(value)
    )
      throw new Error("Telegram IDs must be numeric");
    if (
      ["TELEGRAM_ALLOW_MAKE", "TELEGRAM_RESEARCH"].includes(key) &&
      !["", "0", "1"].includes(value)
    )
      throw new Error("Invalid toggle");
    if (
      key === "TELEGRAM_BOT_TOKEN" &&
      value &&
      !/^\d+:[A-Za-z0-9_-]+$/.test(value)
    )
      throw new Error("Enter the bot token supplied by BotFather");
    if (
      key === "OLLAMA_MODEL" &&
      value &&
      !/^[a-zA-Z0-9_.:/-]{1,100}$/.test(value)
    )
      throw new Error("Invalid local model name");
  }
  return input;
}
module.exports = { validConfig };
