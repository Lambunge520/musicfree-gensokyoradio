/**
 * MusicFree Plugin: Gensokyo Radio Discovery
 * 幻想乡电台 · 曲目发现与推荐
 * Version: 1.3.0
 *
 * IMPORTANT:
 * Gensokyo Radio is a live radio stream. The history page exposes metadata,
 * not individual public on-demand audio URLs. Selecting a history/recommendation
 * entry therefore starts the live station; it cannot guarantee that the named
 * historical track is currently playing.
 *
 * Public streams:
 *   /2 = 64 kbps Opus
 *   /1 = 128 kbps MP3
 *   /3 = 256 kbps MP3
 */

const axios = require("axios");

const NAME = "幻想乡电台";
const SITE = "https://gensokyoradio.net";
const HISTORY_URL = SITE + "/playing/history/";
const STREAMS = {
  low: "https://stream.gensokyoradio.net/2",
  standard: "https://stream.gensokyoradio.net/1",
  high: "https://stream.gensokyoradio.net/3",
  super: "https://stream.gensokyoradio.net/3",
};
const PAGE_SIZE = 25;
const LIVE_ID = "gr-live";
const COVER = SITE + "/favicon.ico";

function text(v) {
  return String(v == null ? "" : v)
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/\s+/g, " ")
    .trim();
}

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededShuffle(items, seed) {
  const out = items.slice();
  let state = hash(seed || "gensokyo");
  for (let i = out.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    const t = out[i];
    out[i] = out[j];
    out[j] = t;
  }
  return out;
}

function splitHistoryLine(line, index) {
  const clean = text(line).replace(/\s+Played\s+.+$/i, "").trim();
  if (!clean) return null;

  let artist = "";
  let title = clean;
  let album = "";

  const dash = clean.indexOf(" - ");
  if (dash > 0) {
    artist = clean.slice(0, dash).trim();
    title = clean.slice(dash + 3).trim();
  }

  // The official history format commonly appends the album in parentheses.
  const albumMatch = title.match(/\s+\(([^()]*(?:\([^()]*\)[^()]*)?)\)\s*$/);
  if (albumMatch) {
    album = albumMatch[1].trim();
    title = title.slice(0, albumMatch.index).trim();
  }

  return {
    id: "gr-history-" + hash(clean + "-" + index),
    title: title || clean,
    artist: artist || "Gensokyo Radio",
    album: album || "幻想乡电台近期播放",
    duration: 0,
    url: STREAMS.standard,
    artwork: COVER,
    isRadioCue: true,
    radioCueText: clean,
  };
}

async function getHistory() {
  const response = await axios.get(HISTORY_URL, {
    timeout: 9000,
    headers: {
      Accept: "text/html,application/xhtml+xml",
      "Cache-Control": "no-cache",
      "User-Agent": "MusicFree-GensokyoRadio-Plugin/1.3.0",
    },
  });

  const html = String(response.data || "");
  const found = [];
  const seen = new Set();
  const anchorRe = /<a\b[^>]*>([\s\S]*?)<\/a>/gi;
  let match;

  while ((match = anchorRe.exec(html)) !== null) {
    const line = text(match[1]);
    if (!/\bPlayed\s+[\w\d]/i.test(line)) continue;
    const item = splitHistoryLine(line, found.length);
    if (!item || seen.has(item.radioCueText)) continue;
    seen.add(item.radioCueText);
    found.push(item);
    if (found.length >= 50) break;
  }

  if (!found.length) {
    throw new Error("未能解析幻想乡电台历史曲目页面，可能是网站结构已更新。");
  }
  return found;
}

function liveItem() {
  return {
    id: LIVE_ID,
    title: "幻想乡电台 · LIVE",
    artist: "Gensokyo Radio",
    album: "东方同人音乐 24 小时电台",
    duration: 0,
    url: STREAMS.standard,
    artwork: COVER,
    isLiveRadio: true,
  };
}

function playlist(id, title, intro, count) {
  return {
    id: "gr-list-" + id,
    title,
    artist: "Gensokyo Radio",
    description: intro,
    coverImg: COVER,
    musicNum: count || 0,
    isGensokyoDiscovery: true,
    discoveryType: id,
  };
}

function getCircle(item) {
  return item.album && item.album !== "幻想乡电台近期播放"
    ? item.album
    : "其他社团";
}

function getArtist(item) {
  return item.artist || "未知艺术家";
}

function makeCircleLists(history) {
  const groups = {};
  history.forEach((item) => {
    const key = getCircle(item);
    if (!groups[key]) groups[key] = [];
    groups[key].push(item);
  });
  return Object.keys(groups)
    .filter((key) => groups[key].length >= 2)
    .sort((a, b) => groups[b].length - groups[a].length)
    .slice(0, 20)
    .map((key) => ({
      id: "circle-" + hash(key),
      title: key,
      description: "来自近期电台播放记录的社团/专辑线索",
      coverImg: COVER,
      musicNum: groups[key].length,
      isGensokyoDiscovery: true,
      discoveryType: "circle",
      discoveryValue: key,
    }));
}

function makeArtistLists(history) {
  const groups = {};
  history.forEach((item) => {
    const key = getArtist(item);
    if (!groups[key]) groups[key] = [];
    groups[key].push(item);
  });
  return Object.keys(groups)
    .filter((key) => groups[key].length >= 2)
    .sort((a, b) => groups[b].length - groups[a].length)
    .slice(0, 20)
    .map((key) => ({
      id: "artist-" + hash(key),
      title: key,
      description: "该艺术家近期在幻想乡电台的播放记录",
      coverImg: COVER,
      musicNum: groups[key].length,
      isGensokyoDiscovery: true,
      discoveryType: "artist",
      discoveryValue: key,
    }));
}

function pageOf(items, page) {
  const p = Math.max(1, Number(page) || 1);
  const start = (p - 1) * PAGE_SIZE;
  return {
    isEnd: start + PAGE_SIZE >= items.length,
    data: items.slice(start, start + PAGE_SIZE),
  };
}

function pageMusic(items, page) {
  const p = Math.max(1, Number(page) || 1);
  const start = (p - 1) * PAGE_SIZE;
  return {
    isEnd: start + PAGE_SIZE >= items.length,
    musicList: items.slice(start, start + PAGE_SIZE),
  };
}

async function resolveDiscoveryList(item) {
  const history = await getHistory();
  const type = item.discoveryType;

  if (type === "recent") return history;
  if (type === "shuffle") {
    const day = new Date().toISOString().slice(0, 10);
    return seededShuffle(history, day + "-gensokyo");
  }
  if (type === "circle") {
    return history.filter((m) => getCircle(m) === item.discoveryValue);
  }
  if (type === "artist") {
    return history.filter((m) => getArtist(m) === item.discoveryValue);
  }
  return history;
}

module.exports = {
  platform: NAME,
  author: "lambunge",
  version: "1.3.0",
  supportedSearchType: ["music", "playlist"],

  hints: {
    importMusicItem: [
      "输入 gensokyo、幻想乡或官网地址，导入 24 小时直播。",
      "注意：历史曲目是发现线索，电台只提供直播流，不保证点选后播放该首历史歌曲。",
    ],
    importPlaylist: [
      "可输入 gensokyo 或幻想乡，导入电台直播。",
    ],
  },

  async search(query, page, type) {
    const q = text(query).toLowerCase();
    const match = !q || [
      "gensokyo", "幻想乡", "幻想鄉", "touhou", "东方", "東方", "radio", "电台",
    ].some((s) => q.includes(s));

    if (type === "playlist") {
      if (!match || Number(page || 1) > 1) return { isEnd: true, data: [] };
      return {
        isEnd: true,
        data: [
          playlist("recent", "幻想乡电台 · 最近播放", "电台最近 50 首播放记录；点击曲目会收听实时直播", 50),
          playlist("shuffle", "幻想乡电台 · 今日随机邂逅", "从最近播放记录中每日重新编排，帮你随机发现东方同人音乐", 50),
        ],
      };
    }

    if (type !== "music") return { isEnd: true, data: [] };
    if (!match || Number(page || 1) > 1) return { isEnd: true, data: [] };
    return { isEnd: true, data: [liveItem()] };
  },

  async getMediaSource(mediaItem, quality) {
    const key = STREAMS[quality] ? quality : "standard";
    return { url: STREAMS[key] };
  },

  async getMusicInfo(musicItem) {
    if (musicItem && musicItem.isRadioCue) {
      return {
        title: musicItem.title,
        artist: musicItem.artist,
        album: musicItem.album,
        duration: 0,
        artwork: musicItem.artwork || COVER,
      };
    }
    return {
      title: "幻想乡电台 · LIVE",
      artist: "Gensokyo Radio",
      album: "东方同人音乐 24 小时电台",
      duration: 0,
      artwork: COVER,
    };
  },

  async getPlaylistInfo(playlistItem, page) {
    const items = await resolveDiscoveryList(playlistItem);
    const result = pageMusic(items, page);
    return {
      isEnd: result.isEnd,
      musicList: result.musicList,
      playlistItem: page <= 1 ? {
        description: (playlistItem.description || "") +
          "\n\n提示：本歌单来自电台历史记录。电台公开提供的是直播流，播放列表中的条目用于音乐发现，不是点播音源。",
        musicNum: items.length,
      } : undefined,
    };
  },

  async getTopLists() {
    const history = await getHistory();
    const circles = makeCircleLists(history);
    const artists = makeArtistLists(history);

    return [
      {
        title: "幻想乡电台 · 电台榜单",
        data: [
          playlist("recent", "最近播放 50 首", "按电台实际播放顺序排列", history.length),
          playlist("shuffle", "随机发现榜", "每日固定随机排序，适合不知道听什么时探索", history.length),
        ],
      },
      {
        title: "幻想乡电台 · 社团与艺术家",
        data: circles.concat(artists).slice(0, 40),
      },
    ];
  },

  async getTopListDetail(topListItem, page) {
    const items = await resolveDiscoveryList(topListItem);
    const result = pageMusic(items, page);
    return {
      isEnd: result.isEnd,
      topListItem: page <= 1 ? topListItem : undefined,
      musicList: result.musicList,
    };
  },

  async getRecommendPlaylistTags() {
    return {
      pinned: [
        { id: "discover-recent", title: "最近播出" },
        { id: "discover-random", title: "随机邂逅" },
      ],
      data: [
        {
          title: "按音乐人探索",
          data: [{ id: "discover-artists", title: "艺术家" }],
        },
        {
          title: "按社团/专辑探索",
          data: [{ id: "discover-circles", title: "社团与专辑" }],
        },
      ],
    };
  },

  async getRecommendPlaylistsByTag(tag, page) {
    const history = await getHistory();
    const id = String(tag && tag.id || "");

    if (id === "discover-recent") {
      return {
        isEnd: true,
        data: [playlist("recent", "最近播放 50 首", "来自幻想乡电台官网的实时历史记录", history.length)],
      };
    }

    if (id === "discover-random") {
      return {
        isEnd: true,
        data: [playlist("shuffle", "今日随机邂逅", "从近期播放曲目中每日重新洗牌", history.length)],
      };
    }

    if (id === "discover-artists") {
      return pageOf(makeArtistLists(history), page);
    }

    if (id === "discover-circles") {
      return pageOf(makeCircleLists(history), page);
    }

    return { isEnd: true, data: [] };
  },

  async importMusicItem(urlLike) {
    const q = text(urlLike).toLowerCase();
    if (!q || /gensokyo|幻想乡|幻想鄉|touhou|radio|电台|電台/.test(q)) {
      return liveItem();
    }
    throw new Error("请输入幻想乡电台官网地址或关键词。");
  },

  async importPlaylist(urlLike) {
    await this.importMusicItem(urlLike);
    return [liveItem()];
  },
};