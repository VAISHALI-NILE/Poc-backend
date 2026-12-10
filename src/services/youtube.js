const { calculateYoutubeScore } = require("../scoring");
const { notConfigured, fromUpstream } = require("../lib/errors");
const { clean } = require("../lib/text");

const PAGE_SIZE = 24;

function createYoutubeService({ http, apiKey }) {
  return async function searchVideos(query, pageToken = "") {
    if (!apiKey) throw notConfigured("YouTube");

    try {
      const search = await http.get("https://www.googleapis.com/youtube/v3/search", {
        params: {
          part: "snippet",
          type: "video",
          maxResults: PAGE_SIZE,
          q: query,
          key: apiKey,
          ...(pageToken ? { pageToken } : {}),
        },
      });

      const items = (search.data?.items || []).filter((item) => item.id?.videoId);
      const nextPageToken = search.data?.nextPageToken || null;
      if (items.length === 0) return { videos: [], nextPageToken: null };

      const stats = await http.get("https://www.googleapis.com/youtube/v3/videos", {
        params: {
          part: "statistics,contentDetails",
          id: items.map((item) => item.id.videoId).join(","),
          key: apiKey,
        },
      });

      // The videos endpoint does not guarantee order, so join on the video id
      // (the original code matched by array index, which mixed up statistics).
      const statsById = new Map(
        (stats.data?.items || []).map((item) => [item.id, item])
      );

      const videos = items
        .map((item) => {
          const id = item.id.videoId;
          const detail = statsById.get(id) || {};
          const statistics = detail.statistics || {};
          const video = {
            id,
            title: clean(item.snippet?.title),
            url: `https://www.youtube.com/watch?v=${id}`,
            thumbnail:
              item.snippet?.thumbnails?.medium?.url ||
              item.snippet?.thumbnails?.default?.url ||
              "",
            channel: clean(item.snippet?.channelTitle),
            description: clean(item.snippet?.description),
            publishedAt: item.snippet?.publishedAt || null,
            duration: detail.contentDetails?.duration || null,
            views: parseInt(statistics.viewCount, 10) || 0,
            likes: parseInt(statistics.likeCount, 10) || 0,
            // Kept on each item for clients built against the original API.
            nextPageToken,
          };
          video.score = calculateYoutubeScore(video);
          return video;
        })
        .sort((a, b) => b.score - a.score);

      return { videos, nextPageToken };
    } catch (error) {
      throw fromUpstream(error, "YouTube");
    }
  };
}

module.exports = { createYoutubeService };
