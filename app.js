require("dotenv").config();
const { createApp } = require("./src/app");
const { loadConfig } = require("./src/config");

const config = loadConfig();
const app = createApp({ config });

app.listen(config.port, () => {
  console.log(`Server is running on http://localhost:${config.port}`);
  const missing = [
    !config.youtubeApiKey && "YOUTUBE_API_KEY",
    !config.googleApiKey && "GOOGLE_CUSTOM_SEARCH_API_KEY",
    !config.googleCx && "GOOGLE_CUSTOM_SEARCH_CX",
  ].filter(Boolean);
  if (missing.length) {
    console.warn(`Missing ${missing.join(", ")} — the related sources will report "not configured".`);
  }
});
