export const DEFAULT_ADMIN = "Bleh";

export const AVATARS: Record<string, string> = {
  Bruh: "https://pratik-insta-api.vercel.app/user2",
  Bleh: "https://pratik-insta-api.vercel.app/user1",
};

export const EMOJI_RAIN_TRIGGERS: Record<string, string> = {
  "🗿": "🗿", "🙌": "🙌", "😭": "😭", "😁": "😁", "🤣": "🤣",
  "😅": "😅", "🙏": "🙏", "🛐": "🛐", "🌚": "🌚", "💸": "💸",
  "💀": "💀", "😎": "😎", "👹": "👹", "🧐": "🧐", "🤓": "🤓",
  "😏": "😏", "😔": "😔", "👍": "👍", "🔥": "🔥", "❤️": "❤️",
  "💯": "💯", "🎉": "🎉",
};

export const MEME_TRIGGERS = [
  "gadhi", "pagal aurat", "abbe chal", "hatt",
  "gadhe", "shut up", "nikal", "oyeeee",
  "potty", "haggu", "bruh", "bleh", "wewe", "motki",
];

export const ADMIN_SLASH_COMMANDS = [
  { command: "/kick", description: "Kick Bruh from chat (admin only)" },
  { command: "/ban", description: "Ban Bruh from chat (admin only)" },
  { command: "/unban", description: "Unban Bruh from chat (admin only)" },
  { command: "/mute", description: "Mute Bruh (admin only)" },
  { command: "/unmute", description: "Unmute Bruh (admin only)" },
];

export const AI_COMMANDS = [
  { command: "@ai ", description: "Ask AI a question — text reply" },
  { command: "@ai-image ", description: "Generate an image with AI" },
];

export const SLASH_COMMANDS = [
  { command: "/clear", description: "Clear all messages" },
  { command: "/clear ", description: "Clear N oldest messages (e.g. /clear 50)" },
  { command: "/clear-images", description: "Clear all images" },
  { command: "/clear-videos", description: "Clear all videos" },
  { command: "/clear-media", description: "Clear all images and videos" },
  { command: "/clear-files", description: "Delete all shared files from chat & storage" },
  { command: "/clear-ai", description: "Clear AI replies, @ai mentions, and the messages AI replied to" },
  { command: "/media", description: "Clear games and leaderboard from chat" },
  { command: "/recent ", description: "Delete N most recent messages (e.g. /recent 10)" },
  { command: "/rps", description: "Play Rock Paper Scissors" },
  { command: "/ttt", description: "Play Tic-Tac-Toe" },
  { command: "/chess", description: "Play Chess" },
  { command: "/leaderboard", description: "Show game leaderboard" },
];

// Reduced from 10 to 6 so the quick-reaction bar never overflows on mobile
export const QUICK_EMOJIS = ["❤️", "😂", "😮", "😢", "🔥", "👍"];

export const EMOJI_REGEX = /^(?:\p{Emoji_Presentation}|\p{Emoji}\uFE0F){1,3}$/u;
export const URL_REGEX = /(https?:\/\/[^\s]+)/g;
// stateless — use for .test() to avoid g-flag lastIndex bug
export const URL_TEST = /https?:\/\/[^\s]+/;
export const INLINE_INVISIBLE_REGEX = /\|\|([^|]+)\|\|/;
