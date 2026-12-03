import { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from "react";
import { TelegramIcon } from "@/components/icons/TelegramIcon";
import { Chess } from "chess.js";
import { supabase } from "@/integrations/supabase/client";
import {
  ChessGame, INITIAL_FEN,
  type ChessState,
} from "./GameComponents";
import { format, formatDistanceToNow } from "date-fns";
import { toast } from "@/hooks/use-toast";
import TurnProviderAdmin, { useTurnServers } from "./TurnProviderAdmin";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import RunCat from "@/components/RunCat";
import { encrypt, decrypt, decryptMessages } from "@/lib/crypto";
import type { Database as DB } from "@/integrations/supabase/types";
import {
  Send, Paperclip, LogOut, X, Reply, Pencil, Check, Play, Volume2,
  Mic, Square, Trash2, Pause, Shield, VolumeX, Volume2 as VolumeOn,
  MessageSquareOff, LayoutDashboard, ChevronDown, History, Video,
  UserPlus, UserMinus, Trophy, Gamepad2, Database, Eye,
  Camera, CameraOff, MicOff, FlipHorizontal, Phone, PhoneOff, EyeOff,
  Maximize2, Minimize2, MoreVertical, GripHorizontal, PhoneIncoming, SmilePlus,
  FileText, FileSpreadsheet, FileCode, FileArchive, File as FileIcon, Settings2,
  Sparkles, Image, Film, Layers, Music
} from "lucide-react";

// ─── Chat sub-modules ──────────────────────────────────────────────────────────
import type {
  Message, Reaction, MessageRow, MessageUpdate, MessageInsert,
  ChatBoxProps, GameSession, GameScore, EditHistory, ReplyPreview,
} from "./chat/types";
import { DEFAULT_ADMIN, AVATARS } from "./chat/constants";
import {
  isEmojiOnly, detectFileType, detectFileTypeFromUrl,
  isFullInvisibleMessage, getInvisibleContent, hasInlineInvisible,
  isGameMessage, isCallMessage,
  getGameType, extractYouTubeId, isInstagramUrl, isSpotifyUrl, isAppleMusicUrl,
} from "./chat/utils";
import { isPinterestUrl, usePinterestData } from "./chat/PinterestEmbed";
import {
  InlineInvisibleText, LinkifyText, StorageIndicator, MediaViewer,
  SlashCommandMenu, SlashCommandPopup, VoiceMessagePlayer, FileMessageBubble,
  getFileIcon, getFileTypeLabel, formatFileSize,
} from "./chat/MediaComponents";
import { LinkPreviewCard } from "./chat/LinkPreview";
import {
  IgDotsIcon, IgSmileIcon, ReplyPreviewBlock, ReactionBadge, MessageActionMenu,
  EmojiGifPicker, EmojiReactionPicker, type EmojiGifPickerHandle,
} from "./chat/EmojiReactionPicker";
import type { StarredMediaItem } from "./chat/EmojiReactionPicker";
import { EditHistoryInlinePopup } from "./chat/EditHistoryPopup";
import { VideoCallModal, IncomingCallBanner } from "./chat/VideoCall";
import { useInstagramData } from "./chat/InstagramEmbed";
import {
  RPSGame, type RPSChoice, type RPSState, type TTTState, getRPSWinner,
  checkTTTWinner, TTTGame, LeaderboardMessage, CallMessageBubble,
} from "./chat/LocalGameComponents";
import { AdminPortal } from "./chat/AdminPortal";
import { MobileAdminModal } from "./chat/MobileAdminModal";
import { MediaGroup } from "./chat/MediaGroup";
import { UnreadDivider } from "./chat/UnreadDivider";
import { SpoilerImage } from "./chat/SpoilerImage";
import { downloadFile, copyImageToClipboard } from "@/lib/mediaActions";
type Json = DB["public"]["Tables"]["game_sessions"]["Row"]["state"];


// ─── Instagram Reply Thumbnail (needs hook so must be its own component) ──────
const IgReplyThumb = ({ url }: { url: string }) => {
  const { data } = useInstagramData(url);
  if (!data?.thumbnail_url) return <span className="text-base leading-none">📸</span>;
  return <img src={data.thumbnail_url} alt="ig" className="w-9 h-12 rounded-md object-cover shrink-0" />;
};

// ─── Pinterest Reply Thumbnail ─────────────────────────────────────────────────
const PinReplyThumb = ({ url }: { url: string }) => {
  const data = usePinterestData(url);
  if (!data?.thumbnail_url) return <span className="text-base leading-none">📌</span>;
  return <img src={data.thumbnail_url} alt="pin" className="w-9 h-12 rounded-md object-cover shrink-0" />;
};

// ─── Main ChatBox ─────────────────────────────────────────────────────────────
const ChatBox = ({ userId, userDisplayName, onLogout, onBanned }: ChatBoxProps) => {
  const [isAdmin, setIsAdmin] = useState(false);
  const [otherIsAdmin, setOtherIsAdmin] = useState(false);
  const [otherIsBanned, setOtherIsBanned] = useState(false);
  const otherDisplayName = userDisplayName === "Bruh" ? "Bleh" : "Bruh";

  const [messages, setMessages] = useState<Message[]>([]);
  const [hasOlderMessages, setHasOlderMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const oldestCursorRef = useRef<string | null>(null);
  const replyPreviewCacheRef = useRef<Map<string, { name: string; content: string | null; hasImage: boolean; isInvisible: boolean; imageUrl?: string | null; fileType?: string | null } | null>>(new Map());
  const fetchingReplyIdsRef = useRef<Set<string>>(new Set());
  const MSG_PAGE = 40;

  // ── Pending scroll restore (set when older messages are about to be prepended) ──
  const pendingScrollRestoreRef = useRef<number | null>(null);
  const justPrependedRef = useRef(false);

  // ── Load older messages on scroll-to-top (Instagram style) ─────────────────
  const loadOlderMessages = useCallback(async () => {
    if (loadingOlder || !hasOlderMessages || !oldestCursorRef.current) return;
    setLoadingOlder(true);
    const container = messagesContainerRef.current;
    try {
      const { data: older } = await supabase
        .from("messages")
        .select("*")
        .order("created_at", { ascending: false })
        .lt("created_at", oldestCursorRef.current)
        .limit(40);
      if (older && older.length > 0) {
        const sorted = [...older].reverse();
        const decrypted = await decryptMessages(sorted as unknown as Message[]);
        oldestCursorRef.current = decrypted[0].created_at;
        setHasOlderMessages(older.length === 40);
        // Capture scroll height immediately before committing the prepend
        pendingScrollRestoreRef.current = container?.scrollHeight ?? 0;
        justPrependedRef.current = true;
        setMessages(prev => {
          const existingIds = new Set(prev.map(m => m.id));
          const fresh = decrypted.filter(m => !existingIds.has(m.id));
          return [...fresh, ...prev];
        });
      } else {
        setHasOlderMessages(false);
      }
    } catch { /* ignore */ }
    finally { setLoadingOlder(false); }
  }, [loadingOlder, hasOlderMessages]);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [gameSessions, setGameSessions] = useState<GameSession[]>([]);
  const [gameScores, setGameScores] = useState<GameScore[]>([]);
  const [isMuted, setIsMuted] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [otherOnline, setOtherOnline] = useState(false);
  const [otherLastSeen, setOtherLastSeen] = useState<string | null>(null);
  const [otherTyping, setOtherTyping] = useState(false);
  const [editingMessage, setEditingMessage] = useState<Message | null>(null);
  const [editText, setEditText] = useState("");
  const [editBubbleWidth, setEditBubbleWidth] = useState<number | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [tabFocused, setTabFocused] = useState(() => document.hasFocus());
  const [lastSeenTick, setLastSeenTick] = useState(0);
  const [mediaViewer, setMediaViewer] = useState<{ url: string; type: string; msg?: Message; items?: Array<{ url: string; type: string; msg: Message }>; initialIndex?: number; viewOnce?: boolean } | null>(null);
  const [emojiPickerState, setEmojiPickerState] = useState<{ msgId: string; isMine: boolean; rect?: DOMRect } | null>(null);
  const [actionMenuState, setActionMenuState] = useState<{ msgId: string; isMine: boolean; rect?: DOMRect } | null>(null);
  const [tapVisibleMsgId, setTapVisibleMsgId] = useState<string | null>(null);
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [voiceBlob, setVoiceBlob] = useState<Blob | null>(null);
  const [voicePreviewUrl, setVoicePreviewUrl] = useState<string | null>(null);
  const [showSlashMenu, setShowSlashMenu] = useState(false);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [revealedMessages, setRevealedMessages] = useState<Set<string>>(new Set());
  const [revealedInlineParts, setRevealedInlineParts] = useState<Set<string>>(new Set());
  const [showAdminPortal, setShowAdminPortal] = useState(false);
  const adminButtonRef = useRef<HTMLButtonElement>(null);
  const [adminBtnRect, setAdminBtnRect] = useState<DOMRect | null>(null);
  const [adminMuteStatus, setAdminMuteStatus] = useState(false);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const [videoCallActive, setVideoCallActive] = useState(false);
  const [incomingCall, setIncomingCall] = useState(false);
  const [editHistoryMsgId, setEditHistoryMsgId] = useState<string | null>(null);
  const [editHistoryContent, setEditHistoryContent] = useState<string | null>(null);
  const [editHistoryIsMine, setEditHistoryIsMine] = useState(false);
  const [editHistoryAnchorRect, setEditHistoryAnchorRect] = useState<DOMRect | null>(null);
  const [showSlashCommandPopup, setShowSlashCommandPopup] = useState(false);
  const [isMultiline, setIsMultiline] = useState(false);
  const [showEmojiGifPicker, setShowEmojiGifPicker] = useState(false);
  const emojiGifPickerRef = useRef<EmojiGifPickerHandle>(null);
  const [showCallMenu, setShowCallMenu] = useState(false);
  const [showPresencePopup, setShowPresencePopup] = useState(false);
  const [showTurnSettings, setShowTurnSettings] = useState(false);
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [imagePreviews, setImagePreviews] = useState<string[]>([]);
  const [nextViewOnce, setNextViewOnce] = useState(false);
  const [spoilerStates, setSpoilerStates] = useState<boolean[]>([]);
  const [isSpoiler, setIsSpoiler] = useState(false);
  const imageFilesRef = useRef<File[]>([]);
  useEffect(() => { imageFilesRef.current = imageFiles; }, [imageFiles]);
  const [firstUnreadId, setFirstUnreadId] = useState<string | null>(null);
  const [initialUnreadCount, setInitialUnreadCount] = useState(0);
  const [imgContextMenu, setImgContextMenu] = useState<{ x: number; y: number; url: string } | null>(null);
  const lastSeenIdsRef = useRef<Set<string>>(new Set());
  const [starredUrls, setStarredUrls] = useState<Set<string>>(new Set());
  const [starredItems, setStarredItems] = useState<StarredMediaItem[]>([]);

  const fetchStarred = useCallback(async () => {
    if (!userId) return;
    const { data: rows } = await (supabase as any).from("starred_media").select("*").eq("user_id", userId).order("starred_at", { ascending: false });
    if (rows) {
      setStarredItems((rows as any[]).map((r) => ({ id: r.id, url: r.url, preview: r.preview_url, title: r.title || "" })));
      setStarredUrls(new Set((rows as any[]).map((r) => r.url as string)));
    }
  }, [userId]);

  useEffect(() => { fetchStarred(); }, [fetchStarred]);

  const toggleStar = useCallback(async (url: string, previewUrl: string, title: string, type: "gif" | "sticker") => {
    if (starredUrls.has(url)) {
      await (supabase as any).from("starred_media").delete().eq("user_id", userId).eq("url", url);
      setStarredUrls(prev => { const n = new Set(prev); n.delete(url); return n; });
      setStarredItems(prev => prev.filter(i => i.url !== url));
    } else {
      const { data } = await (supabase as any).from("starred_media").insert({ user_id: userId, type, url, preview_url: previewUrl, title }).select().single();
      const newItem: StarredMediaItem = { id: data?.id || `local-${Date.now()}`, url, preview: previewUrl, title };
      setStarredUrls(prev => new Set([...prev, url]));
      setStarredItems(prev => [newItem, ...prev]);
    }
  }, [userId, starredUrls]);
  const callMenuRef = useRef<HTMLDivElement>(null);
  const presencePopupRef = useRef<HTMLDivElement>(null);
  const dropCatAnchorRef = useRef<HTMLSpanElement>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const editInputRef = useRef<HTMLTextAreaElement>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const presenceChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const isTypingRef = useRef(false);
  const presenceSubscribedRef = useRef(false);
  const typingStalenessRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const missedSessionIdsRef = useRef<Set<string>>(new Set());
  const originalTitleRef = useRef("Nico");
  const originalFaviconRef = useRef("/nico-logo.svg");
  const tabFocusedRef = useRef(document.hasFocus());
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const doubleTapRef = useRef<{ id: string; time: number } | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const msgRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const bubbleRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const innerBubbleRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const getBubbleAnchorRect = useCallback((msgId: string): DOMRect | null => {
    const el = bubbleRefs.current[msgId];
    return el ? el.getBoundingClientRect() : null;
  }, []);
  const objectUrlsRef = useRef<Set<string>>(new Set());
  const isMountedRef = useRef(true);
  const sendButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!showCallMenu) return;
    const handler = (e: MouseEvent) => {
      if (callMenuRef.current && !callMenuRef.current.contains(e.target as Node)) {
        setShowCallMenu(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showCallMenu]);
  const emojiPickerBtnRef = useRef<HTMLButtonElement>(null);
  const callSignalChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    const urlsRef = objectUrlsRef.current;
    return () => { isMountedRef.current = false; urlsRef.forEach(url => URL.revokeObjectURL(url)); urlsRef.clear(); };
  }, []);

  const createTrackedObjectUrl = useCallback((file: File | Blob): string => {
    const url = URL.createObjectURL(file);
    objectUrlsRef.current.add(url);
    return url;
  }, []);

  const revokeTrackedObjectUrl = useCallback((url: string) => {
    if (objectUrlsRef.current.has(url)) { URL.revokeObjectURL(url); objectUrlsRef.current.delete(url); }
  }, []);

  useEffect(() => {
    // Bug 3 fix: read the real favicon from the DOM instead of using a hardcoded filename
    const linkEl = document.querySelector("link[rel='icon']") as HTMLLinkElement;
    if (linkEl) originalFaviconRef.current = linkEl.href;

    const handleFocus = () => {
      tabFocusedRef.current = true;
      setTabFocused(true);
      setUnreadCount(0);
      document.title = originalTitleRef.current;
      const link = document.querySelector("link[rel='icon']") as HTMLLinkElement;
      if (link) link.href = originalFaviconRef.current;
    };
    const handleBlur = () => {
      tabFocusedRef.current = false;
      setTabFocused(false);
    };
    window.addEventListener("focus", handleFocus);
    window.addEventListener("blur", handleBlur);
    return () => { window.removeEventListener("focus", handleFocus); window.removeEventListener("blur", handleBlur); };
  }, []);

  // Tick every 60s so "last seen X ago" updates automatically without a page reload
  useEffect(() => {
    const timer = setInterval(() => setLastSeenTick(t => t + 1), 60000);
    return () => clearInterval(timer);
  }, []);

  // Close presence popup on outside click
  useEffect(() => {
    if (!showPresencePopup) return;
    const handler = (e: MouseEvent) => {
      if (presencePopupRef.current && !presencePopupRef.current.contains(e.target as Node)) {
        setShowPresencePopup(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showPresencePopup]);

  useEffect(() => {
    if (unreadCount > 0 && !tabFocused) {
      document.title = `(${unreadCount}) New message${unreadCount > 1 ? "s" : ""}`;
      const canvas = document.createElement("canvas");
      canvas.width = 32; canvas.height = 32;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#ef4444"; ctx.beginPath(); ctx.arc(16, 16, 14, 0, 2 * Math.PI); ctx.fill();
        ctx.fillStyle = "#fff"; ctx.font = "bold 18px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(unreadCount > 9 ? "9+" : String(unreadCount), 16, 17);
        const link = document.querySelector("link[rel='icon']") as HTMLLinkElement;
        if (link) link.href = canvas.toDataURL();
      }
    }
  }, [unreadCount, tabFocused]);

  // Persist own presence to DB on mount + load other's last seen from DB
  useEffect(() => {
    // Mark self online in DB
    const markOnline = async () => {
      const { error } = await supabase.from("user_presence").upsert(
        { user_name: userDisplayName, is_online: true, last_seen_at: new Date().toISOString() },
        { onConflict: "user_name" }
      );
      if (error) console.error("Presence upsert error:", error);
    };
    markOnline();

    // Load other's last seen from DB
    supabase.from("user_presence").select("last_seen_at, is_online").eq("user_name", otherDisplayName).maybeSingle().then(({ data }) => {
      if (data && !data.is_online && data.last_seen_at) {
        setOtherLastSeen(data.last_seen_at);
      }
    });

    // Heartbeat: update last_seen_at every 30s
    const heartbeat = setInterval(() => {
      supabase.from("user_presence").upsert(
        { user_name: userDisplayName, is_online: true, last_seen_at: new Date().toISOString() },
        { onConflict: "user_name" }
      ).then(({ error }) => { if (error) console.error("Heartbeat error:", error); });
    }, 30000);

    // On page unload, mark offline via fetch with keepalive + clear typing
    const handleBeforeUnload = () => {
      // Clear typing in presence channel
      if (presenceSubscribedRef.current && presenceChannelRef.current) {
        presenceChannelRef.current.track({ user: userDisplayName, online_at: new Date().toISOString(), typing: false });
      }
      const url = `${import.meta.env.VITE_SUPABASE_URL}/rest/v1/user_presence`;
      const body = JSON.stringify({ user_name: userDisplayName, is_online: false, last_seen_at: new Date().toISOString() });
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
        Prefer: "resolution=merge-duplicates",
      };
      fetch(url, { method: "POST", headers, body, keepalive: true }).catch(() => {});
    };
    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      clearInterval(heartbeat);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      // Mark offline on unmount
      supabase.from("user_presence").upsert(
        { user_name: userDisplayName, is_online: false, last_seen_at: new Date().toISOString() },
        { onConflict: "user_name" }
      );
    };
  }, [userDisplayName, otherDisplayName]);

  useEffect(() => {
    const presenceChannel = supabase.channel("online-presence", { config: { presence: { key: userDisplayName } } });
    presenceChannelRef.current = presenceChannel;
    presenceChannel
      .on("presence", { event: "sync" }, () => {
        const state = presenceChannel.presenceState();
        const otherPresence = state[otherDisplayName] as Array<{ online_at?: string; typing?: boolean }> | undefined;
        if (otherPresence && otherPresence.length > 0) {
          setOtherOnline(true); setOtherLastSeen(null);
          const isOtherTyping = !!otherPresence[0]?.typing;
          setOtherTyping(isOtherTyping);
          // Auto-clear typing after 5s staleness
          if (isOtherTyping) {
            if (typingStalenessRef.current) clearTimeout(typingStalenessRef.current);
            typingStalenessRef.current = setTimeout(() => setOtherTyping(false), 5000);
          } else {
            if (typingStalenessRef.current) { clearTimeout(typingStalenessRef.current); typingStalenessRef.current = null; }
          }
        } else {
          setOtherOnline(false); setOtherTyping(false);
          // Fetch last seen from DB since Presence sync doesn't carry the timestamp
          supabase.from("user_presence").select("last_seen_at").eq("user_name", otherDisplayName).maybeSingle().then(({ data }) => {
            if (data?.last_seen_at) setOtherLastSeen(data.last_seen_at);
          });
        }
      })
      .on("presence", { event: "join" }, ({ newPresences }) => {
        const joined = newPresences as Array<{ user?: string }>;
        if (joined.some(p => p.user === otherDisplayName)) {
          setOtherOnline(true); setOtherLastSeen(null);
          supabase.from("user_presence").upsert({ user_name: otherDisplayName, is_online: true, last_seen_at: new Date().toISOString() }, { onConflict: "user_name" });
        }
      })
      .on("presence", { event: "leave" }, ({ leftPresences }) => {
        const left = leftPresences as Array<{ user?: string; online_at?: string }>;
        if (left.some(p => p.user === otherDisplayName)) {
          const lastSeen = new Date().toISOString();
          setOtherOnline(false); setOtherTyping(false); setOtherLastSeen(lastSeen);
          supabase.from("user_presence").upsert(
            { user_name: otherDisplayName, is_online: false, last_seen_at: lastSeen },
            { onConflict: "user_name" }
          );
        }
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          presenceSubscribedRef.current = true;
          await presenceChannel.track({ user: userDisplayName, online_at: new Date().toISOString(), typing: false });
        }
      });

    // Clear typing when tab goes to background
    const handleVisibility = () => {
      if (document.hidden) {
        isTypingRef.current = false;
        if (presenceSubscribedRef.current && presenceChannelRef.current) {
          presenceChannelRef.current.track({ user: userDisplayName, online_at: new Date().toISOString(), typing: false });
        }
        if (typingTimeoutRef.current) { clearTimeout(typingTimeoutRef.current); typingTimeoutRef.current = null; }
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      presenceSubscribedRef.current = false;
      document.removeEventListener("visibilitychange", handleVisibility);
      presenceChannel.untrack();
      supabase.removeChannel(presenceChannel);
    };
  }, [userDisplayName, otherDisplayName]);

  // Listen for incoming call signals
  useEffect(() => {
    const videoCallRoomName = `nest-chat-${[userDisplayName, otherDisplayName].sort().join("-")}`;
    const callChannel = supabase.channel(`call-signal-${videoCallRoomName}`, { config: { broadcast: { self: false } } });
    callSignalChannelRef.current = callChannel;
    callChannel
      .on("broadcast", { event: "call-invite" }, ({ payload }) => {
        if (payload.from === userDisplayName) return;
        if (!videoCallActive) {
          setIncomingCall(true);
        }
      })
      .on("broadcast", { event: "call-decline" }, ({ payload }) => {
        if (payload.from === userDisplayName) return;
        setIncomingCall(false);
      })
      .subscribe();
    return () => { supabase.removeChannel(callChannel); };
  }, [userDisplayName, otherDisplayName, videoCallActive]);


  const broadcastTyping = useCallback((isTyping: boolean) => {
    if (isTypingRef.current === isTyping) return; // no change, skip
    isTypingRef.current = isTyping;
    if (!presenceSubscribedRef.current || !presenceChannelRef.current) return;
    presenceChannelRef.current.track({ user: userDisplayName, online_at: new Date().toISOString(), typing: isTyping });
  }, [userDisplayName]);

  const fetchAdminRoles = useCallback(async () => {
    const { data } = await supabase.from("admin_roles").select("user_name");
    if (data) {
      const adminNames = data.map((r: { user_name: string }) => r.user_name);
      setIsAdmin(adminNames.includes(userDisplayName));
      setOtherIsAdmin(adminNames.includes(otherDisplayName));
    }
  }, [userDisplayName, otherDisplayName]);

  useEffect(() => {
    const fetchData = async () => {
      const [{ data: msgs }, { data: rxns }, { data: sessions }, { data: scores }, { data: muteData }] = await Promise.all([
        supabase.from("messages").select("*").order("created_at", { ascending: false }).limit(40),
        supabase.from("message_reactions").select("*"),
        supabase.from("game_sessions").select("*").order("created_at", { ascending: true }),
        supabase.from("game_scores").select("*"),
        supabase.from("mute_status").select("*").eq("muted_user", userDisplayName).single(),
      ]);
      if (msgs) {
        // msgs arrives newest-first; reverse to get chronological order
        const sorted = [...msgs].reverse();
        const decrypted = await decryptMessages(sorted as unknown as Message[]);
        setMessages(decrypted);
        if (decrypted.length > 0) oldestCursorRef.current = decrypted[0].created_at;
        setHasOlderMessages(msgs.length === 40);
        const firstUnread = decrypted.find(m => m.sender_id !== userId && !m.seen_at);
        if (firstUnread) {
          setFirstUnreadId(firstUnread.id);
          setInitialUnreadCount(decrypted.filter(m => m.sender_id !== userId && !m.seen_at).length);
        }
      }
      if (rxns) setReactions(rxns as unknown as Reaction[]);
      if (sessions) setGameSessions(sessions as unknown as GameSession[]);
      if (scores) setGameScores(scores as unknown as GameScore[]);
      if (muteData) setIsMuted((muteData as { is_muted: boolean }).is_muted);
      const { data: xoiMute } = await supabase.from("mute_status").select("*").eq("muted_user", otherDisplayName).single();
      if (xoiMute) setAdminMuteStatus((xoiMute as { is_muted: boolean }).is_muted);
    };
    fetchData();
    fetchAdminRoles();
  }, [userDisplayName, otherDisplayName, fetchAdminRoles]);

  useEffect(() => {
    if (!tabFocused) return;
    const unseenFromOther = messages.filter((m) => m.sender_id !== userId && !m.seen_at && !lastSeenIdsRef.current.has(m.id));
    if (unseenFromOther.length > 0) {
      const ids = unseenFromOther.map((m) => m.id);
      ids.forEach((id) => lastSeenIdsRef.current.add(id));
      supabase.rpc("mark_messages_seen", { message_ids: ids }).then();
    }
  }, [messages, tabFocused, userId]);

  useEffect(() => {
    const channel = supabase.channel("nest-messages-rt", { config: { broadcast: { self: true } } })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, async (payload) => {
        const raw = payload.new as Message;
        const newMsg = { ...raw, content: await decrypt(raw.content) } as Message;
        setMessages((prev) => {
          // If already exists (real id), skip
          if (prev.some((m) => m.id === newMsg.id)) return prev;
          // Replace any optimistic placeholder from sender
          const hasOptimistic = prev.some((m) => m.id.startsWith("optimistic-") && m.sender_id === newMsg.sender_id && m.content === newMsg.content);
          if (hasOptimistic) return prev.map((m) => m.id.startsWith("optimistic-") && m.sender_id === newMsg.sender_id && m.content === newMsg.content ? newMsg : m);
          return [...prev, newMsg];
        });
        if (newMsg.sender_id !== userId && !tabFocusedRef.current) setUnreadCount((c) => c + 1);
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages" }, async (payload) => {
        const raw = payload.new as Message;
        const updated = { ...raw, content: await decrypt(raw.content) } as Message;
        setMessages((prev) => prev.map((m) => m.id === updated.id ? updated : m));
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "messages" }, (payload) => {
        setMessages((prev) => prev.filter((m) => m.id !== payload.old.id));
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [userId]);

  useEffect(() => {
    const channel = supabase.channel("nest-reactions-rt")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "message_reactions" }, (payload) => {
        const newRxn = payload.new as Reaction;
        setReactions((prev) => { if (prev.some((r) => r.id === newRxn.id)) return prev; return [...prev, newRxn]; });
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "message_reactions" }, (payload) => {
        setReactions((prev) => prev.map((r) => r.id === (payload.new as Reaction).id ? (payload.new as Reaction) : r));
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "message_reactions" }, (payload) => {
        setReactions((prev) => prev.filter((r) => r.id !== payload.old.id));
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, []);

  useEffect(() => {
    const channel = supabase.channel("nest-game-sessions-rt")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "game_sessions" }, (payload) => {
        const s = payload.new as GameSession;
        setGameSessions((prev) => { if (prev.some((g) => g.id === s.id)) return prev; return [...prev, s]; });
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "game_sessions" }, (payload) => {
        setGameSessions((prev) => prev.map((g) => g.id === (payload.new as GameSession).id ? (payload.new as GameSession) : g));
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, []);

  useEffect(() => {
    const channel = supabase.channel("nest-game-scores-rt")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "game_scores" }, (payload) => {
        const s = payload.new as GameScore;
        setGameScores((prev) => { const idx = prev.findIndex((g) => g.player_name === s.player_name && g.game_type === s.game_type); if (idx >= 0) { const next = [...prev]; next[idx] = s; return next; } return [...prev, s]; });
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "game_scores" }, (payload) => {
        const s = payload.new as GameScore;
        setGameScores((prev) => prev.map((g) => g.id === s.id ? s : g));
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, []);

  useEffect(() => {
    const channel = supabase.channel("nest-mute-rt")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "mute_status" }, (payload) => {
        const row = payload.new as { muted_user: string; is_muted: boolean };
        if (row.muted_user === userDisplayName) setIsMuted(row.is_muted);
        if (row.muted_user === otherDisplayName) setAdminMuteStatus(row.is_muted);
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "mute_status" }, (payload) => {
        const row = payload.new as { muted_user: string; is_muted: boolean };
        if (row.muted_user === userDisplayName) setIsMuted(row.is_muted);
        if (row.muted_user === otherDisplayName) setAdminMuteStatus(row.is_muted);
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [userDisplayName, otherDisplayName]);

  useEffect(() => {
    const channel = supabase.channel("nest-admin-roles-rt")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "admin_roles" }, () => fetchAdminRoles())
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "admin_roles" }, () => fetchAdminRoles())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [fetchAdminRoles]);


  // Realtime ban detection — if current user gets banned/kicked, eject them
  useEffect(() => {
    const banChannel = supabase.channel("nest-ban-rt")
      .on("postgres_changes", { event: "*", schema: "public", table: "banned_users" }, (payload) => {
        const row = payload.new as { banned_user?: string; is_banned?: boolean; reason?: string; banned_by?: string } | undefined;
        if (row && row.banned_user === userDisplayName && row.is_banned) {
          onBanned?.({ reason: row.reason, banned_by: row.banned_by });
        }
        if (row && row.banned_user === otherDisplayName) {
          setOtherIsBanned(!!row.is_banned);
        }
      })
      .subscribe();
    return () => { supabase.removeChannel(banChannel); };
  }, [userDisplayName, otherDisplayName, onBanned]);

  // Realtime subscription for user_presence table changes (online/offline)
  useEffect(() => {
    const presenceDbChannel = supabase.channel("nest-user-presence-rt")
      .on("postgres_changes", { event: "*", schema: "public", table: "user_presence", filter: `user_name=eq.${otherDisplayName}` }, (payload) => {
        const row = payload.new as { user_name: string; is_online: boolean; last_seen_at: string } | undefined;
        if (row) {
          if (row.is_online) {
            // Only mark online if heartbeat is recent (within 75s — 30s heartbeat + buffer)
            const lastSeenTime = new Date(row.last_seen_at).getTime();
            const isStale = Date.now() - lastSeenTime > 75000;
            if (!isStale) {
              setOtherOnline(true);
              setOtherLastSeen(null);
            } else {
              setOtherOnline(false);
              setOtherLastSeen(row.last_seen_at);
              setOtherTyping(false);
            }
          } else {
            // is_online=false → immediately mark offline, no stale check needed
            setOtherOnline(false);
            setOtherLastSeen(row.last_seen_at);
            setOtherTyping(false);
          }
        }
      })
      .subscribe();
    return () => { supabase.removeChannel(presenceDbChannel); };
  }, [otherDisplayName]);

  // Staleness clock: every 30s check if other user's last heartbeat is >75s old
  // This catches cases where the user went offline silently (phone sleep, network drop)
  // and the Presence channel never fired a "leave" event
  useEffect(() => {
    const check = async () => {
      const { data } = await supabase
        .from("user_presence")
        .select("last_seen_at, is_online")
        .eq("user_name", otherDisplayName)
        .maybeSingle();
      if (!data) return;
      const ageMs = Date.now() - new Date(data.last_seen_at).getTime();
      const isStale = ageMs > 75000;
      if (isStale) {
        // Their heartbeat is too old — treat as offline regardless of presence signal
        setOtherOnline(false);
        setOtherTyping(false);
        if (!data.last_seen_at) return;
        setOtherLastSeen(data.last_seen_at);
      }
    };
    check(); // run once immediately on mount
    const interval = setInterval(check, 30000);
    return () => clearInterval(interval);
  }, [otherDisplayName]);

  // useEffect to fetch missing game sessions (avoid side effects in render)
  useEffect(() => {
    const ids = Array.from(missedSessionIdsRef.current);
    missedSessionIdsRef.current.clear();
    ids.forEach((msgId) => fetchMissingSession(msgId));
  });

  const initialScrollDoneRef = useRef(false);

  useEffect(() => {
    if (messages.length > 0 && !initialScrollDoneRef.current) {
      initialScrollDoneRef.current = true;
      messagesEndRef.current?.scrollIntoView({ behavior: "instant" as ScrollBehavior });
    }
  }, [messages]);

  // ── Scroll-restore after prepending older messages (runs before paint) ─────
  useLayoutEffect(() => {
    if (pendingScrollRestoreRef.current == null) return;
    const container = messagesContainerRef.current;
    if (container) {
      const prevHeight = pendingScrollRestoreRef.current;
      container.scrollTop = container.scrollHeight - prevHeight;
    }
    pendingScrollRestoreRef.current = null;
    // Clear the "just prepended" guard on the next tick so the auto-scroll
    // effect that fires from the same render is skipped.
    const t = setTimeout(() => { justPrependedRef.current = false; }, 0);
    return () => clearTimeout(t);
  }, [messages]);

  // Track previous message list to detect prepend vs append
  const prevMessagesRef = useRef<Message[]>([]);

  useEffect(() => {
    if (!initialScrollDoneRef.current) return;

    const prev = prevMessagesRef.current;
    const curr = messages;
    prevMessagesRef.current = curr;

    // Skip entirely if we just prepended older messages — the layout effect
    // above has already restored the scroll position.
    if (justPrependedRef.current) return;

    // If the first message changed → messages were PREPENDED (older load)
    if (prev.length > 0 && curr.length > prev.length && curr[0]?.id !== prev[0]?.id) {
      return;
    }

    const lastMsg = curr[curr.length - 1];
    const isOwnMessage = lastMsg?.sender_id === userId;

    const container = messagesContainerRef.current;
    const distFromBottom = container
      ? container.scrollHeight - container.scrollTop - container.clientHeight
      : 0;
    const isNearBottom = distFromBottom < 150;

    if (isOwnMessage && isNearBottom) {
      // Auto-scroll only when user was already near the bottom
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
      setShowScrollDown(false);
      setUnreadCount(0);
    } else if (isOwnMessage) {
      // Own message sent while scrolled up — don't jump
      setShowScrollDown(true);
    } else {
      // Other person's message — never auto-scroll
      setShowScrollDown(true);
      setUnreadCount(prev => prev + 1);
    }
  }, [messages, userId]);

  useEffect(() => {
    const container = messagesContainerRef.current;
    if (!container) return;
    const handleScroll = () => {
      const distFromBottom = container.scrollHeight - container.scrollTop - container.clientHeight;
      const scrolledUp = distFromBottom > 200;
      setShowScrollDown(scrolledUp);
      if (!scrolledUp) setUnreadCount(0);
      // Load older messages when scrolled within 80px of the top
      if (container.scrollTop < 80) loadOlderMessages();
    };
    container.addEventListener("scroll", handleScroll, { passive: true });
    return () => container.removeEventListener("scroll", handleScroll);
  }, [loadOlderMessages]);

  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/") || item.kind === "file") {
          const file = item.getAsFile();
          if (!file) continue;
          e.preventDefault();
          const ft = detectFileType(file);
          if (ft === "image" || ft === "video" || ft === "gif" || ft === "spoiler" || (!["pdf","doc","xls","ppt","zip","html","txt","code","file","audio"].includes(ft))) {
            // Image/video — add to imageFiles (up to 5)
            const cur = imageFilesRef.current;
            if (cur.length >= 5) { toast({ title: "Maximum 5 files reached" }); break; }
            const url = createTrackedObjectUrl(file);
            setImageFiles(prev => [...prev, file]);
            setImagePreviews(prev => [...prev, url]);
            setSpoilerStates(prev => [...prev, false]);
            setImageFile(null); setImagePreview(null);
          } else {
            // Non-media single file
            setImageFile(file);
            if (ft === "audio") setImagePreview("audio-file");
            else setImagePreview("file-" + ft);
            setImageFiles([]); setImagePreviews([]); setSpoilerStates([]);
          }
          break;
        }
      }
    };
    document.addEventListener("paste", handlePaste);
    return () => document.removeEventListener("paste", handlePaste);
  }, [createTrackedObjectUrl]);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (textarea) {
      textarea.style.height = 'auto';
      textarea.style.height = Math.min(textarea.scrollHeight, 200) + 'px';
      setIsMultiline(textarea.scrollHeight > 44);
    }
  }, [text]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const dropped = Array.from(e.dataTransfer.files);
    if (dropped.length === 0) return;
    const mediaFiles = dropped.filter(f => f.type.startsWith("image/") || f.type.startsWith("video/"));
    const nonMedia = dropped.find(f => !f.type.startsWith("image/") && !f.type.startsWith("video/"));
    if (mediaFiles.length > 0) {
      const cur = imageFilesRef.current;
      const remaining = 5 - cur.length;
      if (remaining <= 0) { toast({ title: "Maximum 5 files reached" }); return; }
      const toAdd = mediaFiles.slice(0, remaining);
      if (mediaFiles.length > remaining) toast({ title: "Maximum 5 files", description: `Only ${remaining} more added.` });
      setImageFiles(prev => [...prev, ...toAdd]);
      setImagePreviews(prev => [...prev, ...toAdd.map(f => createTrackedObjectUrl(f))]);
      setSpoilerStates(prev => [...prev, ...toAdd.map(() => false)]);
      setImageFile(null); setImagePreview(null);
      return;
    }
    if (nonMedia) {
      const ft = detectFileType(nonMedia);
      setImageFile(nonMedia);
      if (ft === "audio") setImagePreview("audio-file");
      else if (["pdf", "doc", "xls", "ppt", "zip", "html", "txt", "code", "file"].includes(ft)) setImagePreview("file-" + ft);
      else setImagePreview(createTrackedObjectUrl(nonMedia));
      setImageFiles([]); setImagePreviews([]); setSpoilerStates([]);
    }
  };

  const handleDragOver = (e: React.DragEvent) => { e.preventDefault(); };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const all = Array.from(e.target.files || []);
    if (all.length === 0) return;
    if (fileInputRef.current) fileInputRef.current.value = "";
    const mediaFiles = all.filter(f => f.type.startsWith("image/") || f.type.startsWith("video/"));
    const nonMedia = all.find(f => !f.type.startsWith("image/") && !f.type.startsWith("video/"));
    if (nonMedia) {
      const ft = detectFileType(nonMedia);
      setImageFile(nonMedia);
      if (ft === "audio") setImagePreview("audio-file");
      else if (["pdf", "doc", "xls", "ppt", "zip", "html", "txt", "code", "file"].includes(ft)) setImagePreview("file-" + ft);
      else setImagePreview(createTrackedObjectUrl(nonMedia));
      setImageFiles([]); setImagePreviews([]); setSpoilerStates([]);
      return;
    }
    if (mediaFiles.length === 0) return;
    const cur = imageFilesRef.current;
    const remaining = 5 - cur.length;
    if (remaining <= 0) { toast({ title: "Maximum 5 files reached" }); return; }
    const toAdd = mediaFiles.slice(0, remaining);
    if (mediaFiles.length > remaining) toast({ title: "Maximum 5 files", description: `Only ${remaining} more added.` });
    setImageFiles(prev => [...prev, ...toAdd]);
    setImagePreviews(prev => [...prev, ...toAdd.map(f => createTrackedObjectUrl(f))]);
    setSpoilerStates(prev => [...prev, ...toAdd.map(() => false)]);
    setImageFile(null); setImagePreview(null);
  };

  const clearImage = useCallback(() => {
    if (imagePreview && imagePreview !== "audio-file") revokeTrackedObjectUrl(imagePreview);
    setImagePreview(null); setImageFile(null);
    imagePreviews.forEach(u => revokeTrackedObjectUrl(u));
    setImageFiles([]); setImagePreviews([]); setSpoilerStates([]); setIsSpoiler(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, [imagePreview, imagePreviews, revokeTrackedObjectUrl]);

  const removeFile = useCallback((i: number) => {
    setImagePreviews(prev => { revokeTrackedObjectUrl(prev[i]); return prev.filter((_, idx) => idx !== i); });
    setImageFiles(prev => prev.filter((_, idx) => idx !== i));
    setSpoilerStates(prev => prev.filter((_, idx) => idx !== i));
  }, [revokeTrackedObjectUrl]);

  const toggleSpoilerFile = useCallback((i: number) => {
    setSpoilerStates(prev => prev.map((s, idx) => idx === i ? !s : s));
  }, []);

  const { groupFirstIds, groupSkipIds, msgIdToGroup, msgIdToGroupAll } = useMemo(() => {
    const map = new Map<string, Message[]>();
    const firstSeen = new Map<string, string>();

    // 1. Explicit __GROUP__: multi-select sends
    for (const m of messages) {
      if (!m.content?.startsWith("__GROUP__:")) continue;
      const gId = m.content.slice(10);
      const key = `${m.sender_id}:${gId}`;
      if (!map.has(key)) { map.set(key, []); firstSeen.set(key, m.id); }
      map.get(key)!.push(m);
    }

    // 2. Auto-group consecutive image/video messages from same sender (4+)
    const isAutoGroupable = (m: Message) =>
      !!m.image_url && !m.content &&
      (m.file_type === "image" || m.file_type === "video" || m.file_type === "spoiler" || m.file_type === "gif" || !m.file_type);

    let streak: Message[] = [];
    const flushStreak = () => {
      if (streak.length >= 4) {
        const key = `AUTO:${streak[0].id}`;
        map.set(key, [...streak]);
        firstSeen.set(key, streak[0].id);
      }
      streak = [];
    };
    for (const m of messages) {
      if (m.content?.startsWith("__GROUP__:")) { flushStreak(); continue; }
      if (isAutoGroupable(m)) {
        if (streak.length === 0 || streak[streak.length - 1].sender_id === m.sender_id) {
          streak.push(m);
        } else {
          flushStreak();
          streak = [m];
        }
      } else {
        flushStreak();
      }
    }
    flushStreak();

    const groupFirstIds = new Set(firstSeen.values());
    const groupSkipIds = new Set<string>();
    const msgIdToGroup = new Map<string, Message[]>();
    const msgIdToGroupAll = new Map<string, Message[]>();
    for (const [key, msgs] of map.entries()) {
      msgs.slice(1).forEach(m2 => groupSkipIds.add(m2.id));
      const firstId = firstSeen.get(key)!;
      msgIdToGroup.set(firstId, msgs);
      // Map every member id to the full group so we can detect album replies
      for (const gm of msgs) msgIdToGroupAll.set(gm.id, msgs);
    }
    return { groupFirstIds, groupSkipIds, msgIdToGroup, msgIdToGroupAll };
  }, [messages]);

  const uploadFile = async (file: File): Promise<string | null> => {
    try {
      const ext = file.name.split(".").pop();
      const path = `${userId}/${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from("chat-images").upload(path, file);
      if (error) { toast({ title: "Upload failed", description: error.message, variant: "destructive" }); return null; }
      const { data } = supabase.storage.from("chat-images").getPublicUrl(path);
      return data.publicUrl;
    } catch { toast({ title: "Upload failed", variant: "destructive" }); return null; }
  };

  const uploadFileToSupabase = async (file: File): Promise<{ url: string; fileType: string; meta: string } | null> => {
    setUploadProgress(0);
    try {
      const ext = file.name.split(".").pop() || "bin";
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const path = `${userId}/${Date.now()}_${safeName}`;
      // Upload to dedicated chat-files bucket
      const { error } = await supabase.storage.from("chat-files").upload(path, file);
      if (error) {
        toast({ title: "Upload failed", description: error.message, variant: "destructive" });
        setUploadProgress(null);
        return null;
      }
      const { data } = supabase.storage.from("chat-files").getPublicUrl(path);
      setUploadProgress(null);
      const fileType = detectFileType(file);
      const meta = `${file.name}|${file.size}`;
      return { url: data.publicUrl, fileType, meta };
    } catch (err) {
      toast({ title: "Upload failed", description: err instanceof Error ? err.message : "Unknown error", variant: "destructive" });
      setUploadProgress(null);
      return null;
    }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      mediaRecorder.ondataavailable = (e) => chunks.push(e.data);
      mediaRecorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: "audio/mpeg" });
        if (isMountedRef.current) { setVoiceBlob(blob); setVoicePreviewUrl(createTrackedObjectUrl(blob)); }
      };
      mediaRecorderRef.current = mediaRecorder;
      mediaRecorder.start();
      setIsRecording(true); setRecordingTime(0);
      recordingIntervalRef.current = setInterval(() => setRecordingTime((t) => t + 1), 1000);
    } catch { toast({ title: "Microphone access denied", variant: "destructive" }); }
  };

  const stopRecording = () => {
    mediaRecorderRef.current?.stop();
    setIsRecording(false);
    if (recordingIntervalRef.current) clearInterval(recordingIntervalRef.current);
  };

  const cancelVoice = useCallback(() => {
    setVoiceBlob(null);
    if (voicePreviewUrl) revokeTrackedObjectUrl(voicePreviewUrl);
    setVoicePreviewUrl(null); setRecordingTime(0);
  }, [voicePreviewUrl, revokeTrackedObjectUrl]);

  const sendVoice = async () => {
    if (!voiceBlob) return;
    setSending(true);
    try {
      const file = new File([voiceBlob], `voice-${Date.now()}.mp3`, { type: "audio/mpeg" });
      const url = await uploadFile(file);
      if (url) {
        const optimisticId = `optimistic-${Date.now()}`;
        const optimisticMsg = { id: optimisticId, sender_id: userId, content: null, image_url: url, reply_to_id: replyTo?.id || null, file_type: "audio", created_at: new Date().toISOString(), seen_at: null, edited_at: null } as unknown as Message;
        setMessages((prev) => [...prev, optimisticMsg]);
        const { data: inserted } = await supabase.from("messages").insert({ sender_id: userId, content: null, image_url: url, reply_to_id: replyTo?.id || null, file_type: "audio" } as MessageInsert).select().single();
        if (inserted) {
          setMessages((prev) => prev.map((m) => m.id === optimisticId ? (inserted as unknown as Message) : m));
          backupToDiscord({ content: null, image_url: url, file_type: "audio", reply_to_content: replyTo?.content || null, reply_to_sender: replyTo ? (replyTo.sender_id === userId ? userDisplayName : otherDisplayName) : null, timestamp: (inserted as any).created_at || new Date().toISOString() });
        } else setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
        setReplyTo(null);
      }
    } catch { toast({ title: "Failed to send voice message", variant: "destructive" }); }
    finally { cancelVoice(); setSending(false); }
  };

  const recordGameResult = async (player: string, gameType: string, result: "win" | "loss" | "draw") => {
    try { await supabase.rpc("record_game_result", { p_player: player, p_game_type: gameType, p_result: result }); } catch { /* ignore */ }
  };

  const handleMute = async () => {
    try {
      await supabase.from("mute_status").upsert({ muted_user: otherDisplayName, muted_by: userDisplayName, is_muted: true, muted_at: new Date().toISOString(), unmuted_at: null }, { onConflict: "muted_user" });
      setAdminMuteStatus(true);
      toast({ title: `${otherDisplayName} has been muted` });
    } catch { toast({ title: "Failed to mute", variant: "destructive" }); }
  };

  const handleUnmute = async () => {
    try {
      await supabase.from("mute_status").upsert({ muted_user: otherDisplayName, muted_by: userDisplayName, is_muted: false, unmuted_at: new Date().toISOString() }, { onConflict: "muted_user" });
      setAdminMuteStatus(false);
      toast({ title: `${otherDisplayName} has been unmuted` });
    } catch { toast({ title: "Failed to unmute", variant: "destructive" }); }
  };

  const handleKick = async () => {
    try {
      await (supabase as any).from("banned_users").upsert({ banned_user: otherDisplayName, banned_by: userDisplayName, is_banned: true, banned_at: new Date().toISOString(), reason: "Kicked by admin" }, { onConflict: "banned_user" });
      setOtherIsBanned(true);
      toast({ title: `${otherDisplayName} has been kicked from chat` });
    } catch { toast({ title: "Failed to kick", variant: "destructive" }); }
  };

  const handleBan = async () => {
    try {
      await (supabase as any).from("banned_users").upsert({ banned_user: otherDisplayName, banned_by: userDisplayName, is_banned: true, banned_at: new Date().toISOString(), reason: "Banned by admin" }, { onConflict: "banned_user" });
      setOtherIsBanned(true);
      toast({ title: `${otherDisplayName} has been banned from chat` });
    } catch { toast({ title: "Failed to ban", variant: "destructive" }); }
  };

  const handleUnban = async () => {
    try {
      await (supabase as any).from("banned_users").upsert({ banned_user: otherDisplayName, banned_by: userDisplayName, is_banned: false, unbanned_at: new Date().toISOString() }, { onConflict: "banned_user" });
      setOtherIsBanned(false);
      toast({ title: `${otherDisplayName} has been unbanned` });
    } catch { toast({ title: "Failed to unban", variant: "destructive" }); }
  };

  const handleSelfUnmute = async () => {
    try {
      await supabase.from("mute_status").upsert({ muted_user: userDisplayName, muted_by: userDisplayName, is_muted: false, unmuted_at: new Date().toISOString() }, { onConflict: "muted_user" });
      setIsMuted(false);
      toast({ title: "You unmuted yourself" });
    } catch { toast({ title: "Failed to unmute", variant: "destructive" }); }
  };

  const handleMakeAdmin = async () => {
    try {
      await supabase.from("admin_roles").insert({ user_name: otherDisplayName, granted_by: userDisplayName });
      setOtherIsAdmin(true);
      toast({ title: `${otherDisplayName} is now an admin` });
    } catch { toast({ title: "Failed to grant admin", variant: "destructive" }); }
  };

  const handleRemoveAdmin = async () => {
    try {
      await supabase.from("admin_roles").delete().eq("user_name", otherDisplayName);
      setOtherIsAdmin(false);
      toast({ title: `${otherDisplayName} admin removed` });
    } catch { toast({ title: "Failed to remove admin", variant: "destructive" }); }
  };

  const deleteStorageFile = async (imageUrl: string) => {
    // Extract storage path from public URL for both buckets
    try {
      const filesMatch = imageUrl.match(/chat-files\/(.+?)(\?|$)/);
      if (filesMatch) {
        await supabase.storage.from("chat-files").remove([decodeURIComponent(filesMatch[1])]);
        return;
      }
      const imagesMatch = imageUrl.match(/chat-images\/(.+?)(\?|$)/);
      if (imagesMatch) {
        await supabase.storage.from("chat-images").remove([decodeURIComponent(imagesMatch[1])]);
      }
    } catch { /* ignore storage errors — message deletion still proceeds */ }
  };

  const handleClear = async (count?: number) => {
    if (count && count > 0) {
      // Query DB directly for oldest N messages — don't rely on in-memory state
      const { data: oldest, error: fetchErr } = await supabase
        .from("messages")
        .select("id, image_url")
        .order("created_at", { ascending: true })
        .limit(count);
      if (fetchErr || !oldest || oldest.length === 0) {
        toast({ title: "No messages to clear" });
        return;
      }
      const toDeleteIds = oldest.map((m: { id: string }) => m.id);
      await Promise.all(
        oldest
          .filter((m: { image_url: string | null }) => m.image_url)
          .map((m: { image_url: string | null }) => deleteStorageFile(m.image_url!))
      );
      const { error } = await supabase.from("messages").delete().in("id", toDeleteIds);
      if (!error) {
        setMessages((prev) => prev.filter((m) => !toDeleteIds.includes(m.id)));
        toast({ title: `Cleared ${oldest.length} oldest messages` });
      }
    } else {
      // Full wipe — delete all messages from everyone
      const withFiles = messages.filter(m => m.image_url);
      await Promise.all(withFiles.map(m => deleteStorageFile(m.image_url!)));
      const { error } = await supabase.from("messages").delete().neq("id", "00000000-0000-0000-0000-000000000000");
      if (!error) { setMessages([]); toast({ title: "Chat cleared" }); }
    }
  };
  const handleClearRecent = async (count: number) => {
    if (count <= 0) { toast({ title: "Please specify a positive number" }); return; }
    // Admin can target any message; non-admin only their own
    const sorted = [...messages]
      .filter((m) => isAdmin || m.sender_id === userId)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    const toDelete = sorted.slice(0, count);
    const toDeleteIds = toDelete.map((m) => m.id);
    if (toDeleteIds.length > 0) {
      await Promise.all(toDelete.filter(m => m.image_url).map(m => deleteStorageFile(m.image_url!)));
      const { error } = isAdmin
        ? await supabase.from("messages").delete().in("id", toDeleteIds)
        : await supabase.from("messages").delete().in("id", toDeleteIds).eq("sender_id", userId);
      if (!error) {
        setMessages((prev) => prev.filter((m) => !toDeleteIds.includes(m.id)));
        toast({ title: `Cleared ${toDeleteIds.length} most recent messages` });
      }
    } else {
      toast({ title: "No messages to clear" });
    }
  };
  const handleClearImages = async () => {
    const imgMsgs = messages.filter((m) =>
      m.image_url &&
      (m.file_type === "image" || (!m.file_type && detectFileTypeFromUrl(m.image_url) === "image")) &&
      (isAdmin || m.sender_id === userId)
    );
    await Promise.all(imgMsgs.map(m => deleteStorageFile(m.image_url!)));
    const imgIds = imgMsgs.map((m) => m.id);
    if (imgIds.length > 0) {
      const { error } = isAdmin
        ? await supabase.from("messages").delete().in("id", imgIds)
        : await supabase.from("messages").delete().in("id", imgIds).eq("sender_id", userId);
      if (!error) setMessages((prev) => prev.filter((m) => !imgIds.includes(m.id)));
    }
    toast({ title: "Images cleared" });
  };
  const handleClearVideos = async () => {
    const vidMsgs = messages.filter((m) =>
      m.image_url &&
      (m.file_type === "video" || detectFileTypeFromUrl(m.image_url) === "video") &&
      (isAdmin || m.sender_id === userId)
    );
    await Promise.all(vidMsgs.map(m => deleteStorageFile(m.image_url!)));
    const vidIds = vidMsgs.map((m) => m.id);
    if (vidIds.length > 0) {
      const { error } = isAdmin
        ? await supabase.from("messages").delete().in("id", vidIds)
        : await supabase.from("messages").delete().in("id", vidIds).eq("sender_id", userId);
      if (!error) setMessages((prev) => prev.filter((m) => !vidIds.includes(m.id)));
    }
    toast({ title: "Videos cleared" });
  };
  const handleClearMedia = async () => {
    const mediaMsgs = messages.filter((m) => m.image_url && (isAdmin || m.sender_id === userId));
    await Promise.all(mediaMsgs.map(m => deleteStorageFile(m.image_url!)));
    const mediaIds = mediaMsgs.map((m) => m.id);
    if (mediaIds.length > 0) {
      const { error } = isAdmin
        ? await supabase.from("messages").delete().in("id", mediaIds)
        : await supabase.from("messages").delete().in("id", mediaIds).eq("sender_id", userId);
      if (!error) setMessages((prev) => prev.filter((m) => !mediaIds.includes(m.id)));
    }
    toast({ title: "Media cleared" });
  };
  const handleClearGames = async () => {
    const gameMsgs = messages.filter((m) => isGameMessage(m.content) && (isAdmin || m.sender_id === userId));
    const gameIds = gameMsgs.map((m) => m.id);
    if (gameIds.length > 0) {
      const { error } = isAdmin
        ? await supabase.from("messages").delete().in("id", gameIds)
        : await supabase.from("messages").delete().in("id", gameIds).eq("sender_id", userId);
      if (!error) setMessages((prev) => prev.filter((m) => !gameIds.includes(m.id)));
    }
    toast({ title: "Games & leaderboard cleared" });
  };
  const handleClearFiles = async () => {
    const fileMsgs = messages.filter((m) =>
      m.image_url &&
      ["pdf", "doc", "xls", "ppt", "zip", "html", "txt", "code", "file"].includes(m.file_type || "") &&
      (isAdmin || m.sender_id === userId)
    );
    await Promise.all(fileMsgs.map(m => deleteStorageFile(m.image_url!)));
    const fileIds = fileMsgs.map((m) => m.id);
    if (fileIds.length > 0) {
      const { error } = isAdmin
        ? await supabase.from("messages").delete().in("id", fileIds)
        : await supabase.from("messages").delete().in("id", fileIds).eq("sender_id", userId);
      if (!error) setMessages((prev) => prev.filter((m) => !fileIds.includes(m.id)));
    }
    toast({ title: `${fileIds.length} file${fileIds.length !== 1 ? "s" : ""} deleted from chat & storage` });
  };

  const handleClearAi = async () => {
    // AI-authored replies
    const aiMsgs = messages.filter((m) => m.file_type === "ai" || m.file_type === "ai-image");
    // User messages that mention @ai / @ai-image
    const mentionMsgs = messages.filter((m) =>
      !!m.content && (AI_MENTION_REGEX.test(m.content) || AI_IMAGE_REGEX.test(m.content)) &&
      m.file_type !== "ai" && m.file_type !== "ai-image"
    );
    // User messages the AI replied to (referenced by an AI message's reply_to_id)
    const repliedToIds = new Set(aiMsgs.map((m) => m.reply_to_id).filter(Boolean) as string[]);
    const repliedToMsgs = messages.filter((m) => repliedToIds.has(m.id));

    const toDeleteMap = new Map<string, Message>();
    [...aiMsgs, ...mentionMsgs, ...repliedToMsgs].forEach((m) => toDeleteMap.set(m.id, m));
    // Non-admins can only clear their own AI interactions (messages stored under their own sender_id).
    const toDelete = Array.from(toDeleteMap.values()).filter((m) => isAdmin || m.sender_id === userId);
    const toDeleteIds = toDelete.map((m) => m.id);

    if (toDeleteIds.length === 0) {
      toast({ title: "No AI messages to clear" });
      return;
    }
    await Promise.all(toDelete.filter((m) => m.image_url).map((m) => deleteStorageFile(m.image_url!)));
    const { error } = isAdmin
      ? await supabase.from("messages").delete().in("id", toDeleteIds)
      : await supabase.from("messages").delete().in("id", toDeleteIds).eq("sender_id", userId);
    if (!error) {
      setMessages((prev) => prev.filter((m) => !toDeleteIds.includes(m.id)));
      toast({ title: `Cleared ${toDeleteIds.length} AI-related message${toDeleteIds.length !== 1 ? "s" : ""}` });
    } else {
      toast({ title: "Couldn't clear AI messages", description: error.message, variant: "destructive" });
    }
  };

  const handleRPSMove = async (session: GameSession, choice: RPSChoice) => {
    const state = session.state as unknown as RPSState;
    const isPlayer1 = state.player1 === userDisplayName;
    const newState = { ...state };
    if (!state.player2 && !isPlayer1) newState.player2 = userDisplayName;
    if (isPlayer1) newState.choice1 = choice; else newState.choice2 = choice;
    if (newState.choice1 && newState.choice2) {
      const result = getRPSWinner(newState.choice1, newState.choice2);
      newState.result = result === "draw" ? "draw" : result === "a" ? "player1" : "player2";
      const winnerName = result === "draw" ? null : result === "a" ? state.player1 : (newState.player2 || otherDisplayName);
      await supabase.from("game_sessions").update({ state: newState as unknown as Json, status: "finished", winner: winnerName || "draw", updated_at: new Date().toISOString() }).eq("id", session.id);
      if (result !== "draw") {
        const winner = result === "a" ? state.player1 : (newState.player2 || otherDisplayName);
        const loser = winner === state.player1 ? (newState.player2 || otherDisplayName) : state.player1;
        await recordGameResult(winner, "rps", "win"); await recordGameResult(loser, "rps", "loss");
      } else { await recordGameResult(state.player1, "rps", "draw"); if (newState.player2) await recordGameResult(newState.player2, "rps", "draw"); }
    } else {
      await supabase.from("game_sessions").update({ state: newState as unknown as Json, status: "active", updated_at: new Date().toISOString() }).eq("id", session.id);
    }
  };

  const handleTTTMove = async (session: GameSession, index: number) => {
    const state = session.state as unknown as TTTState;
    const board = [...(state.board || Array(9).fill(null))];
    const newState = { ...state };

    if (!state.player2 && state.player1 !== userDisplayName) {
      newState.player2 = userDisplayName;
    }

    if (newState.currentTurn !== userDisplayName) return;
    if (board[index]) return;

    const mySymbol = newState.player1 === userDisplayName ? "X" : "O";
    board[index] = mySymbol;
    newState.board = board;
    const opponent = newState.player1 === userDisplayName ? (newState.player2 || otherDisplayName) : newState.player1;
    newState.currentTurn = opponent;

    const winner = checkTTTWinner(board);
    const isDraw = !winner && board.every(Boolean);
    if (winner || isDraw) {
      const winnerName = winner ? (winner === "X" ? newState.player1 : (newState.player2 || otherDisplayName)) : "draw";
      await supabase.from("game_sessions").update({ state: newState as unknown as Json, status: "finished", winner: winnerName, updated_at: new Date().toISOString() }).eq("id", session.id);
      if (!isDraw && winnerName !== "draw") {
        const loser = winnerName === newState.player1 ? (newState.player2 || otherDisplayName) : newState.player1;
        await recordGameResult(winnerName, "ttt", "win"); await recordGameResult(loser, "ttt", "loss");
      } else { await recordGameResult(newState.player1, "ttt", "draw"); if (newState.player2) await recordGameResult(newState.player2, "ttt", "draw"); }
    } else {
      await supabase.from("game_sessions").update({ state: newState as unknown as Json, status: "active", updated_at: new Date().toISOString() }).eq("id", session.id);
    }
  };

  const handleChessMove = async (session: GameSession, from: string, to: string, promotion?: string) => {
    const state = session.state as unknown as ChessState;

    if (from === "join" && to === "join") {
      const newState = { ...state, player2: userDisplayName };
      await supabase.from("game_sessions").update({ state: newState as unknown as Json, status: "active", updated_at: new Date().toISOString() }).eq("id", session.id);
      return;
    }

    const game = new Chess(state.fen || INITIAL_FEN);
    const isPlayer1 = state.player1 === userDisplayName;
    const myColor = isPlayer1 ? "w" : "b";
    if (game.turn() !== myColor) return;

    try {
      const move = game.move({ from, to, promotion: promotion || undefined });
      if (!move) return;

      const newFen = game.fen();
      const newMoves = [...(state.moves || []), move.san];
      const newState: ChessState = { ...state, fen: newFen, moves: newMoves };

      if (game.isCheckmate()) {
        const loser = isPlayer1 ? (state.player2 || otherDisplayName) : state.player1;
        await supabase.from("game_sessions").update({ state: newState as unknown as Json, status: "finished", winner: userDisplayName, updated_at: new Date().toISOString() }).eq("id", session.id);
        await recordGameResult(userDisplayName, "chess", "win");
        await recordGameResult(loser, "chess", "loss");
      } else if (game.isStalemate() || game.isDraw()) {
        await supabase.from("game_sessions").update({ state: newState as unknown as Json, status: "finished", winner: "draw", updated_at: new Date().toISOString() }).eq("id", session.id);
        await recordGameResult(state.player1, "chess", "draw");
        if (state.player2) await recordGameResult(state.player2, "chess", "draw");
      } else {
        await supabase.from("game_sessions").update({ state: newState as unknown as Json, status: "active", updated_at: new Date().toISOString() }).eq("id", session.id);
      }
    } catch { /* invalid move */ }
  };

  const handleChessResign = async (session: GameSession) => {
    const state = session.state as unknown as ChessState;
    const opponent = state.player1 === userDisplayName ? (state.player2 || otherDisplayName) : state.player1;
    await supabase.from("game_sessions").update({ status: "finished", winner: `${opponent} (${userDisplayName} resigned)`, updated_at: new Date().toISOString() }).eq("id", session.id);
    await recordGameResult(opponent, "chess", "win");
    await recordGameResult(userDisplayName, "chess", "loss");
  };

  const handleChessNewGame = async (session: GameSession) => {
    const state = session.state as unknown as ChessState;
    const newState: ChessState = {
      fen: INITIAL_FEN,
      player1: state.player2 || otherDisplayName,
      player2: state.player1,
      moves: [],
    };
    await supabase.from("game_sessions").update({ state: newState as unknown as Json, status: "active", winner: null, updated_at: new Date().toISOString() }).eq("id", session.id);
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setText(val);
    setShowSlashMenu((val.startsWith("/") || val.startsWith("@")) && val.length >= 1);
    broadcastTyping(true);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => broadcastTyping(false), 2000);
  };

  const handleSlashSelect = (cmd: string) => { setText(cmd); setShowSlashMenu(false); textareaRef.current?.focus(); };

  const scrollToMessage = async (msgId: string) => {
    const el = msgRefs.current[msgId];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setHighlightedMsgId(msgId);
      setTimeout(() => setHighlightedMsgId(null), 2000);
      return;
    }
    // Message not in DOM — fetch it from DB then load backwards to that point
    const { data: target } = await supabase.from("messages").select("created_at").eq("id", msgId).single();
    if (!target) return;
    const targetTs = (target as { created_at: string }).created_at;
    // Load all messages from targetTs up to the oldest currently loaded, in batches
    let cursor = oldestCursorRef.current;
    let found = false;
    while (cursor && new Date(targetTs) < new Date(cursor)) {
      const { data: batch } = await supabase
        .from("messages")
        .select("*")
        .order("created_at", { ascending: false })
        .lt("created_at", cursor)
        .gte("created_at", targetTs)
        .limit(40);
      if (!batch || batch.length === 0) break;
      const sorted = [...batch].reverse();
      const decrypted = await decryptMessages(sorted as unknown as Message[]);
      oldestCursorRef.current = decrypted[0].created_at;
      setMessages((prev) => {
        const existingIds = new Set(prev.map((m) => m.id));
        const fresh = decrypted.filter((m) => !existingIds.has(m.id));
        return [...fresh, ...prev];
      });
      if (decrypted.some((m) => m.id === msgId)) { found = true; break; }
      cursor = decrypted[0].created_at;
      if (batch.length < 40) break;
    }
    if (found || messages.some((m) => m.id === msgId)) {
      // Wait one frame for DOM to update
      requestAnimationFrame(() => {
        const domEl = msgRefs.current[msgId];
        if (domEl) {
          domEl.scrollIntoView({ behavior: "smooth", block: "center" });
          setHighlightedMsgId(msgId);
          setTimeout(() => setHighlightedMsgId(null), 2000);
        }
      });
    }
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    setShowScrollDown(false);
    setUnreadCount(0);
  };

  // Fire-and-forget Discord backup
  // ── View-once handler ─────────────────────────────────────────────────────
  const openViewOnce = async (msg: Message) => {
    // a. Mark as viewed in DB
    await (supabase.from("messages") as any).update({ viewed_at: new Date().toISOString() }).eq("id", msg.id);
    // b. Optimistically update local state
    setMessages((prev) => prev.map((m) => m.id === msg.id ? { ...m, ...(({ viewed_at: new Date().toISOString() }) as any) } : m));
    // c. Open viewer in view-once (locked) mode
    const ft = msg.file_type || (msg.image_url ? detectFileTypeFromUrl(msg.image_url) : null);
    const type = ft === "video" ? "video" : "image";
    setMediaViewer({ url: msg.image_url!, type, msg, viewOnce: true } as any);
    // d. Auto-delete from storage after brief delay so viewer can load it
    const urlToDelete = msg.image_url!;
    setTimeout(() => { void deleteStorageFile(urlToDelete); }, 3000);
  };

  const backupToDiscord = (msg: {
    content: string | null;
    image_url: string | null;
    file_type: string | null;
    reply_to_content?: string | null;
    reply_to_sender?: string | null;
    timestamp: string;
  }) => {
    const projectId = import.meta.env.VITE_SUPABASE_PROJECT_ID;
    if (!projectId) return;
    fetch(`https://${projectId}.supabase.co/functions/v1/discord-backup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}` },
      body: JSON.stringify({
        sender: userDisplayName,
        sender_avatar: AVATARS[userDisplayName] || null,
        content: msg.content,
        image_url: msg.image_url,
        file_type: msg.file_type,
        reply_to_content: msg.reply_to_content || null,
        reply_to_sender: msg.reply_to_sender || null,
        timestamp: msg.timestamp,
      }),
    }).catch(() => {}); // silent — never block UI

    // Also route media to dedicated channels
    if (msg.image_url) {
      fetch(`https://${projectId}.supabase.co/functions/v1/discord-media-router`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}` },
        body: JSON.stringify({
          sender: userDisplayName,
          sender_avatar: AVATARS[userDisplayName] || null,
          content: msg.content,
          image_url: msg.image_url,
          file_type: msg.file_type,
          reply_to_content: msg.reply_to_content || null,
          reply_to_sender: msg.reply_to_sender || null,
          timestamp: msg.timestamp,
        }),
      }).catch(() => {});
    }
  };

  const handleEmojiSelect = (emoji: string) => {
    setText((prev) => prev + emoji);
    textareaRef.current?.focus();
  };

  const handleGifSelect = async (gifUrl: string) => {
    const isSticker = gifUrl.includes("/stickers/") || gifUrl.includes("sticker");
    const fileType = isSticker ? "sticker" : "gif";
    const optimisticId = `optimistic-${Date.now()}`;
    const optimisticMsg = {
      id: optimisticId, sender_id: userId, content: null, image_url: gifUrl,
      reply_to_id: replyTo?.id || null, file_type: fileType,
      created_at: new Date().toISOString(), seen_at: null, edited_at: null,
    } as unknown as Message;
    setMessages((prev) => [...prev, optimisticMsg]);
    try {
      const { data: inserted } = await supabase.from("messages").insert({
        sender_id: userId, content: null, image_url: gifUrl,
        reply_to_id: replyTo?.id || null, file_type: fileType,
      } as MessageInsert).select().single();
      if (inserted) {
        setMessages((prev) => prev.map((m) => m.id === optimisticId ? (inserted as unknown as Message) : m));
        backupToDiscord({ content: null, image_url: gifUrl, file_type: fileType, reply_to_content: replyTo?.content || null, reply_to_sender: replyTo ? (replyTo.sender_id === userId ? userDisplayName : otherDisplayName) : null, timestamp: (inserted as any).created_at || new Date().toISOString() });
      } else setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
      setReplyTo(null);
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
      toast({ title: `Failed to send ${fileType}`, variant: "destructive" });
    }
  };

  const videoCallRoomName = `nest-chat-${[userDisplayName, otherDisplayName].sort().join("-")}`;

  const startVideoCall = async () => {
    const callChannel = callSignalChannelRef.current;
    callChannel?.send({ type: "broadcast", event: "call-invite", payload: { from: userDisplayName } });
    setVideoCallActive(true);
    setShowAdminPortal(false);
    // Insert call started message into chat
    const callTime = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const callContent = `__CALL_STARTED__:${userDisplayName}:${callTime}`;
    const optimisticId = `optimistic-${Date.now()}`;
    setMessages((prev) => [...prev, { id: optimisticId, sender_id: userId, content: callContent, image_url: null, reply_to_id: null, file_type: null, created_at: new Date().toISOString(), seen_at: null, edited_at: null } as unknown as Message]);
    const { data: inserted } = await supabase.from("messages").insert({ sender_id: userId, content: callContent, reply_to_id: null, file_type: null } as MessageInsert).select().single();
    if (inserted) setMessages((prev) => prev.map((m) => m.id === optimisticId ? (inserted as unknown as Message) : m));
    else setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
  };

  const declineIncomingCall = () => {
    const callChannel = callSignalChannelRef.current;
    callChannel?.send({ type: "broadcast", event: "call-decline", payload: { from: userDisplayName } });
    setIncomingCall(false);
  };

  const acceptIncomingCall = async () => {
    setIncomingCall(false);
    setVideoCallActive(true);
    // Insert call accepted message into chat
    const callTime = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const callContent = `__CALL_ACCEPTED__:${userDisplayName}:${callTime}`;
    const optimisticId = `optimistic-${Date.now()}`;
    setMessages((prev) => [...prev, { id: optimisticId, sender_id: userId, content: callContent, image_url: null, reply_to_id: null, file_type: null, created_at: new Date().toISOString(), seen_at: null, edited_at: null } as unknown as Message]);
    const { data: inserted } = await supabase.from("messages").insert({ sender_id: userId, content: callContent, reply_to_id: null, file_type: null } as MessageInsert).select().single();
    if (inserted) setMessages((prev) => prev.map((m) => m.id === optimisticId ? (inserted as unknown as Message) : m));
    else setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
  };

  const AI_MENTION_REGEX = /@ai\b/i;
  const AI_MENTION_REGEX_G = /@ai\b/gi;
  // Matches "@ai-image ..." — triggers image generation
  const AI_IMAGE_REGEX = /@ai-image\s*/i;
  const AI_IMAGE_REGEX_G = /@ai-image\s*/gi;

  const [aiThinking, setAiThinking] = useState(false);

  // Builds recent conversation history from the shared chat so the AI keeps context
  // across messages, not just when directly replying to its last message.
  const buildAiHistory = (excludeMsgId?: string, limitPairs = 8): { role: "user" | "model"; text: string }[] => {
    const aiMsgs = messages
      .filter((m) => (m.file_type === "ai" || m.file_type === "ai-image") && m.id !== excludeMsgId && m.content)
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
      .slice(-limitPairs);
    const history: { role: "user" | "model"; text: string }[] = [];
    for (const aiMsg of aiMsgs) {
      const userMsg = aiMsg.reply_to_id ? messages.find((m) => m.id === aiMsg.reply_to_id) : null;
      if (userMsg?.content) {
        const cleaned = userMsg.content.replace(AI_MENTION_REGEX_G, " ").replace(AI_IMAGE_REGEX_G, " ").trim();
        if (cleaned) history.push({ role: "user", text: cleaned });
      }
      if (aiMsg.content) history.push({ role: "model", text: aiMsg.content });
    }
    return history;
  };

  const triggerAiReply = async (sourceText: string, replyToId: string | null, history?: { role: "user" | "model"; text: string }[]) => {
    const cleanedPrompt = sourceText.replace(AI_MENTION_REGEX_G, " ").trim() || "Say hello and introduce yourself briefly.";
    const prompt = `${cleanedPrompt} (answer in short)`;
    setAiThinking(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;
      if (!accessToken) {
        toast({ title: "AI didn't respond", description: "You must be signed in.", variant: "destructive" });
        return;
      }
      const res = await fetch("/api/ai-reply", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ prompt, history }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.reply) {
        if (data?.error === "quota_exceeded") {
          const encErr = await encrypt("⚠️ AI quota exceeded for today. Try again later.");
          await supabase.from("messages").insert({ sender_id: userId, content: encErr, reply_to_id: replyToId, file_type: "ai" } as MessageInsert);
        } else if (data?.error === "rate_limited") {
          const encErr = await encrypt("⏳ AI is rate-limited right now. Wait a bit then try again.");
          await supabase.from("messages").insert({ sender_id: userId, content: encErr, reply_to_id: replyToId, file_type: "ai" } as MessageInsert);
        } else {
          toast({ title: "AI didn't respond", description: data?.error || "Please try again.", variant: "destructive" });
        }
        return;
      }
      const aiContent = String(data.reply);
      const encryptedAiContent = await encrypt(aiContent);
      const { error: aiInsertError } = await supabase.from("messages").insert({
        sender_id: userId,
        content: encryptedAiContent,
        reply_to_id: replyToId,
        file_type: "ai",
      } as MessageInsert);
      if (aiInsertError) {
        toast({ title: "AI reply couldn't be saved", description: aiInsertError.message, variant: "destructive" });
      }
    } catch {
      toast({ title: "AI didn't respond", description: "Network error — please try again.", variant: "destructive" });
    } finally {
      setAiThinking(false);
    }
  };

  const triggerAiImage = async (sourceText: string, replyToId: string | null) => {
    const prompt = sourceText.replace(AI_IMAGE_REGEX_G, " ").trim();
    if (!prompt) {
      toast({ title: "Describe what to draw", description: 'e.g. @ai-image a sunset over mountains', variant: "destructive" });
      return;
    }
    setAiThinking(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;
      if (!accessToken) {
        toast({ title: "AI didn't respond", description: "You must be signed in.", variant: "destructive" });
        return;
      }
      const res = await fetch("/api/ai-image", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ prompt }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.imageBase64) {
        if (data?.error === "quota_exceeded") {
          const encErr = await encrypt("⚠️ Gemini monthly quota exceeded. Get a new key at aistudio.google.com/apikey");
          await supabase.from("messages").insert({ sender_id: userId, content: encErr, reply_to_id: replyToId, file_type: "ai" } as MessageInsert);
        } else if (data?.error === "rate_limited") {
          const encErr = await encrypt("⏳ Gemini rate limit hit. Wait a minute then try again.");
          await supabase.from("messages").insert({ sender_id: userId, content: encErr, reply_to_id: replyToId, file_type: "ai" } as MessageInsert);
        } else {
          toast({ title: "AI image failed", description: data?.error || "Please try again.", variant: "destructive" });
        }
        return;
      }
      // Convert base64 PNG → File → upload to chat-images bucket
      const byteStr = atob(data.imageBase64);
      const arr = new Uint8Array(byteStr.length);
      for (let i = 0; i < byteStr.length; i++) arr[i] = byteStr.charCodeAt(i);
      const blob = new Blob([arr], { type: "image/png" });
      const file = new File([blob], `ai-${Date.now()}.png`, { type: "image/png" });
      const imageUrl = await uploadFile(file);
      if (!imageUrl) {
        toast({ title: "AI image couldn't be uploaded", variant: "destructive" });
        return;
      }
      const { error: aiInsertError } = await supabase.from("messages").insert({
        sender_id: userId,
        content: null,
        image_url: imageUrl,
        reply_to_id: replyToId,
        file_type: "ai-image",
      } as MessageInsert);
      if (aiInsertError) {
        toast({ title: "AI image couldn't be saved", description: aiInsertError.message, variant: "destructive" });
      }
    } catch {
      toast({ title: "AI image failed", description: "Network error — please try again.", variant: "destructive" });
    } finally {
      setAiThinking(false);
    }
  };

  const sendMessage = async () => {
    const trimmed = text.trim();
    if (isAdmin) {
      if (trimmed === "/mute") { await handleMute(); setText(""); setShowSlashMenu(false); broadcastTyping(false); return; }
      if (trimmed === "/unmute") { await handleUnmute(); setText(""); setShowSlashMenu(false); broadcastTyping(false); return; }
      if (trimmed === "/kick") { await handleKick(); setText(""); setShowSlashMenu(false); broadcastTyping(false); return; }
      if (trimmed === "/ban") { await handleBan(); setText(""); setShowSlashMenu(false); broadcastTyping(false); return; }
      if (trimmed === "/unban") { await handleUnban(); setText(""); setShowSlashMenu(false); broadcastTyping(false); return; }
    }
    // /recent N - clear newest N messages
    const recentMatch = trimmed.match(/^\/recent\s+(\d+)$/);
    if (recentMatch) { await handleClearRecent(parseInt(recentMatch[1], 10)); setText(""); setShowSlashMenu(false); broadcastTyping(false); return; }
    // /clear N - clear oldest N messages
    const clearMatch = trimmed.match(/^\/clear\s+(\d+)$/);
    if (clearMatch) { await handleClear(parseInt(clearMatch[1], 10)); setText(""); setShowSlashMenu(false); broadcastTyping(false); return; }
    if (trimmed === "/clear") { await handleClear(); setText(""); setShowSlashMenu(false); broadcastTyping(false); return; }
    if (trimmed === "/clear-images") { await handleClearImages(); setText(""); setShowSlashMenu(false); broadcastTyping(false); return; }
    if (trimmed === "/clear-videos") { await handleClearVideos(); setText(""); setShowSlashMenu(false); broadcastTyping(false); return; }
    if (trimmed === "/clear-media") { await handleClearMedia(); setText(""); setShowSlashMenu(false); broadcastTyping(false); return; }
    if (trimmed === "/media") { await handleClearGames(); setText(""); setShowSlashMenu(false); broadcastTyping(false); return; }
    if (trimmed === "/clear-files") { await handleClearFiles(); setText(""); setShowSlashMenu(false); broadcastTyping(false); return; }
    if (trimmed === "/clear-ai") { await handleClearAi(); setText(""); setShowSlashMenu(false); broadcastTyping(false); return; }
    if (trimmed === "/leaderboard") {
      setSending(true);
      try { await supabase.from("messages").insert({ sender_id: userId, content: "__LEADERBOARD__", reply_to_id: replyTo?.id || null } as MessageInsert); setReplyTo(null); }
      catch { toast({ title: "Failed to show leaderboard", variant: "destructive" }); }
      finally { setText(""); setShowSlashMenu(false); broadcastTyping(false); setSending(false); textareaRef.current?.focus(); }
      return;
    }
    if (trimmed === "/rps" || trimmed === "/ttt" || trimmed === "/chess") {
      const gameType = trimmed.slice(1) as "rps" | "ttt" | "chess";
      setSending(true);
      try {
        let initialState: Record<string, unknown>;
        if (gameType === "rps") {
          initialState = { player1: userDisplayName, player2: null, choice1: null, choice2: null, result: null };
        } else if (gameType === "ttt") {
          const startsFirst = Math.random() < 0.5 ? userDisplayName : otherDisplayName;
          initialState = {
            board: Array(9).fill(null),
            player1: userDisplayName,
            player2: null,
            currentTurn: startsFirst,
            startingPlayer: startsFirst,
            startMessage: `${startsFirst} goes first as ${startsFirst === userDisplayName ? "X" : "O"}`,
          };
        } else if (gameType === "chess") {
          initialState = {
            fen: INITIAL_FEN,
            player1: userDisplayName,
            player2: null,
            moves: [],
          };
        } else {
          initialState = {
            player1: userDisplayName,
            player2: null,
            currentTurn: userDisplayName,
            dice: null,
            diceRolled: false,
            pieces: { player1: [0, 0, 0, 0], player2: [0, 0, 0, 0] },
          };
        }
        const { data: msgData } = await supabase.from("messages").insert({ sender_id: userId, content: `__GAME__:${gameType}`, reply_to_id: replyTo?.id || null } as MessageInsert).select().single();
        if (msgData) {
          const { data: sessionData } = await supabase.from("game_sessions").insert({ message_id: (msgData as Message).id, game_type: gameType, created_by: userDisplayName, state: initialState as unknown as Json, status: "waiting" }).select().single();
          if (sessionData) setGameSessions(prev => [...prev, sessionData as unknown as GameSession]);
        }
        setReplyTo(null);
      } catch { toast({ title: "Failed to start game", variant: "destructive" }); }
      finally { setText(""); setShowSlashMenu(false); broadcastTyping(false); setSending(false); textareaRef.current?.focus(); }
      return;
    }
    // ── Multi-file group send ──────────────────────────────────────────────────
    if (imageFiles.length > 0) {
      setSending(true);
      // Single image: send without GROUP tag so auto-grouping works naturally
      if (imageFiles.length === 1) {
        const file = imageFiles[0];
        const ft = spoilerStates[0] ? "spoiler" : detectFileType(file);
        try {
          const imageUrl = await uploadFile(file);
          if (!imageUrl) { setSending(false); return; }
          const caption = text.trim() || null;
          const isViewOnce1 = nextViewOnce && (ft === "image" || ft === "video" || ft === "spoiler");
          const insertPayload1: any = {
            sender_id: userId,
            content: caption,
            image_url: imageUrl,
            reply_to_id: replyTo?.id ?? null,
            file_type: ft,
          };
          if (isViewOnce1) insertPayload1.is_view_once = true;
          const { data: sIns } = await supabase.from("messages").insert(insertPayload1 as MessageInsert).select().single();
          if (!isViewOnce1) {
            backupToDiscord({
              content: caption,
              image_url: imageUrl,
              file_type: ft,
              reply_to_content: replyTo?.content || null,
              reply_to_sender: replyTo ? (replyTo.sender_id === userId ? userDisplayName : otherDisplayName) : null,
              timestamp: (sIns as any)?.created_at || new Date().toISOString(),
            });
          } // view-once: not backed up
          setReplyTo(null); setText("");
        } catch {
          toast({ title: "Failed to send photo", variant: "destructive" });
        } finally {
          setImageFiles([]); setImagePreviews([]); setSpoilerStates([]);
          setNextViewOnce(false);
          setSending(false); broadcastTyping(false); textareaRef.current?.focus();
        }
        return;
      }
      // Multiple images: group send with __GROUP__:uuid tag
      const groupId = crypto.randomUUID();
      try {
        for (let i = 0; i < imageFiles.length; i++) {
          const file = imageFiles[i];
          const imageUrl = await uploadFile(file);
          if (!imageUrl) continue;
          const ft = spoilerStates[i] ? "spoiler" : detectFileType(file);
          const isViewOnceG = nextViewOnce && (ft === "image" || ft === "video" || ft === "spoiler");
          const groupContent = `__GROUP__:${groupId}`;
          const insertPayloadG: any = {
            sender_id: userId,
            content: groupContent,
            image_url: imageUrl,
            reply_to_id: i === 0 ? (replyTo?.id ?? null) : null,
            file_type: ft,
          };
          if (isViewOnceG) insertPayloadG.is_view_once = true;
          const { data: gIns } = await supabase.from("messages").insert(insertPayloadG as MessageInsert).select().single();
          if (!isViewOnceG) {
            backupToDiscord({
              content: null,
              image_url: imageUrl,
              file_type: ft,
              reply_to_content: i === 0 ? (replyTo?.content || null) : null,
              reply_to_sender: i === 0 && replyTo ? (replyTo.sender_id === userId ? userDisplayName : otherDisplayName) : null,
              timestamp: (gIns as any)?.created_at || new Date().toISOString(),
            });
          } // view-once: not backed up
        }
        setReplyTo(null);
        toast({ title: `${imageFiles.length} photos sent` });
      } catch {
        toast({ title: "Failed to send photos", variant: "destructive" });
      } finally {
        setImageFiles([]); setImagePreviews([]); setSpoilerStates([]);
        setNextViewOnce(false);
        setSending(false); broadcastTyping(false); textareaRef.current?.focus();
      }
      return;
    }
    if (!trimmed && !imageFile) return;
    setSending(true);
    try {
      let imageUrl: string | null = null;
      let fileType: string | null = null;
      let fileMeta: string | null = null;
      if (imageFile) {
        const ft = detectFileType(imageFile);
        fileType = ft;
        if (isSpoiler && ft === "image") fileType = "spoiler";
        if (["pdf", "doc", "xls", "ppt", "zip", "html", "txt", "code", "file"].includes(ft)) {
          // Documents go to chat-files bucket with filename+size meta
          const result = await uploadFileToSupabase(imageFile);
          if (!result) { setSending(false); return; }
          imageUrl = result.url;
          fileType = result.fileType;
          fileMeta = result.meta;
        } else {
          // Images/video/audio go to existing chat-images bucket
          imageUrl = await uploadFile(imageFile);
          if (!imageUrl) { setSending(false); return; }
        }
      }
      // For file messages, content = meta (filename|size). For text messages, content = trimmed text.
      const messageContent = fileMeta ?? (trimmed || null);
      // Optimistic insert — show message immediately for sender (unencrypted for local display)
      const optimisticId = `optimistic-${Date.now()}`;
      const optimisticMsg: Message = {
        id: optimisticId,
        sender_id: userId,
        content: messageContent,
        image_url: imageUrl,
        reply_to_id: replyTo?.id || null,
        file_type: fileType,
        created_at: new Date().toISOString(),
        seen_at: null,
        edited_at: null,
      } as unknown as Message;
      setMessages((prev) => [...prev, optimisticMsg]);

      const encryptedContent = await encrypt(messageContent);
      const isViewOnceMain = nextViewOnce && imageUrl != null && (fileType === "image" || fileType === "video" || fileType === "spoiler");
      const mainPayload: any = { sender_id: userId, content: encryptedContent, image_url: imageUrl, reply_to_id: replyTo?.id || null, file_type: fileType };
      if (isViewOnceMain) mainPayload.is_view_once = true;
      const { data: insertedMsg } = await supabase.from("messages").insert(mainPayload as MessageInsert).select().single();
      // Replace optimistic with real message (decrypt to show plaintext locally)
      if (insertedMsg) {
        const decryptedInserted = { ...(insertedMsg as unknown as Message), content: messageContent };
        setMessages((prev) => prev.map((m) => m.id === optimisticId ? decryptedInserted : m));
        if (!isViewOnceMain) {
          backupToDiscord({
            content: messageContent,
            image_url: imageUrl,
            file_type: fileType,
            reply_to_content: replyTo?.content || null,
            reply_to_sender: replyTo ? (replyTo.sender_id === userId ? userDisplayName : otherDisplayName) : null,
            timestamp: (insertedMsg as any).created_at || new Date().toISOString(),
          });
        } // view-once: not backed up
        const isReplyToAi = replyTo?.file_type === "ai";
        if (messageContent && AI_IMAGE_REGEX.test(messageContent)) {
          triggerAiImage(messageContent, (insertedMsg as Message).id);
        } else if (messageContent && AI_MENTION_REGEX.test(messageContent)) {
          triggerAiReply(messageContent, (insertedMsg as Message).id, buildAiHistory());
        } else if (messageContent && isReplyToAi) {
          // Replying directly to an AI message continues the conversation with the AI,
          // even without typing "@ai" again.
          triggerAiReply(messageContent, (insertedMsg as Message).id, buildAiHistory());
        }
      } else {
        // Remove optimistic if insert failed
        setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
      }
    } catch {
      toast({ title: "Failed to send message", variant: "destructive" });
      // Remove any lingering optimistic messages on failure
      setMessages((prev) => prev.filter((m) => !m.id.startsWith("optimistic-")));
    }
    finally { setText(""); clearImage(); setReplyTo(null); setSending(false); setShowSlashMenu(false); broadcastTyping(false); setFirstUnreadId(null); setNextViewOnce(false); textareaRef.current?.focus(); }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  };

  const startEdit = (msg: Message) => {
    const pill = innerBubbleRefs.current[msg.id];
    if (pill) setEditBubbleWidth(pill.offsetWidth);
    setEditingMessage(msg);
    setEditText(msg.content || "");
    setTimeout(() => {
      const el = editInputRef.current;
      if (el) {
        el.focus();
        el.style.height = "auto";
        el.style.height = el.scrollHeight + "px";
        const len = el.value.length;
        el.setSelectionRange(len, len);
      }
    }, 50);
  };
  const saveEdit = async () => {
    if (!editingMessage || !editText.trim()) return;
    const plainEdit = editText.trim();
    const encryptedEdit = await encrypt(plainEdit);
    await supabase.from("message_edit_history").insert({ message_id: editingMessage.id, old_content: editingMessage.content, edited_by: userDisplayName });
    await supabase.from("messages").update({ content: encryptedEdit, edited_at: new Date().toISOString() } as MessageUpdate).eq("id", editingMessage.id);
    // Update local state immediately with plaintext so UI shows correct content
    setMessages((prev) => prev.map((m) => m.id === editingMessage.id ? { ...m, content: plainEdit, edited_at: new Date().toISOString() } : m));
    setEditingMessage(null); setEditText(""); setEditBubbleWidth(null);
  };
  const cancelEdit = () => { setEditingMessage(null); setEditText(""); setEditBubbleWidth(null); };

  const copyMessage = (msg: Message) => {
    // Image-only message — copy the actual image pixels, not the URL
    if (msg.image_url && !msg.content) {
      copyImageToClipboard(msg.image_url);
      return;
    }
    const text = msg.content || "";
    if (!text) { toast({ title: "Nothing to copy" }); return; }
    const done = () => toast({ title: "Copied to clipboard" });
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => {
        const ta = document.createElement("textarea");
        ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
        document.body.appendChild(ta); ta.select();
        try { document.execCommand("copy"); } catch { /* ignore */ }
        document.body.removeChild(ta);
        done();
      });
    } else { done(); }
  };
  const getMsgAnchorRect = useCallback((msgId: string): DOMRect | null => {
    const el = msgRefs.current[msgId];
    return el ? el.getBoundingClientRect() : null;
  }, []);

  const getReplyPreview = (replyId: string) => {
    const msg = messages.find((m) => m.id === replyId);
    if (msg) {
      const isInvis = isFullInvisibleMessage(msg.content);
      const ft = msg.file_type || (msg.image_url ? detectFileTypeFromUrl(msg.image_url) : null);
      const content = isInvis ? "Hidden message" : (msg.content?.startsWith("__GROUP__:") ? null : msg.content);
      const isAi = ft === "ai" || ft === "ai-image";
      return { name: isAi ? "AI" : msg.sender_id === userId ? "You" : otherDisplayName, content, hasImage: !!msg.image_url, isInvisible: isInvis, imageUrl: msg.image_url, fileType: ft };
    }
    // Check cache for messages not in memory
    if (replyPreviewCacheRef.current.has(replyId)) {
      return replyPreviewCacheRef.current.get(replyId) ?? null;
    }
    // Trigger async fetch if not already fetching
    if (!fetchingReplyIdsRef.current.has(replyId)) {
      fetchingReplyIdsRef.current.add(replyId);
      supabase.from("messages").select("*").eq("id", replyId).single().then(async ({ data }) => {
        if (data) {
          const decrypted = await decryptMessages([data as unknown as Message]);
          const m = decrypted[0];
          const isInvis = isFullInvisibleMessage(m.content);
          const ft = m.file_type || (m.image_url ? detectFileTypeFromUrl(m.image_url) : null);
          const cachedContent = isInvis ? "Hidden message" : (m.content?.startsWith("__GROUP__:") ? null : m.content);
          const isAiCached = ft === "ai" || ft === "ai-image";
          replyPreviewCacheRef.current.set(replyId, { name: isAiCached ? "AI" : m.sender_id === userId ? "You" : otherDisplayName, content: cachedContent, hasImage: !!m.image_url, isInvisible: isInvis, imageUrl: m.image_url, fileType: ft });
        } else {
          replyPreviewCacheRef.current.set(replyId, null);
        }
        fetchingReplyIdsRef.current.delete(replyId);
        setMessages((prev) => [...prev]);
      });
    }
    return null;
  };

  const handleReaction = async (msgId: string, emoji: string) => {
    // Find any existing reaction by this user on this message (any emoji)
    const existingAny = reactions.find((r) => r.message_id === msgId && r.user_id === userId);
    const existingSame = existingAny?.emoji === emoji ? existingAny : null;
    try {
      if (existingSame) {
        // Toggle off same emoji
        const { error } = await supabase.from("message_reactions").delete().eq("id", existingSame.id);
        if (!error) setReactions((prev) => prev.filter((r) => r.id !== existingSame.id));
      } else if (existingAny) {
        // Remove old emoji and add new one (single emoji per user)
        await supabase.from("message_reactions").delete().eq("id", existingAny.id);
        setReactions((prev) => prev.filter((r) => r.id !== existingAny.id));
        const { data, error } = await supabase.from("message_reactions").insert({ message_id: msgId, user_id: userId, emoji }).select().single();
        if (!error && data) setReactions((prev) => [...prev, data as unknown as Reaction]);
      } else {
        // No existing reaction — add new
        const { data, error } = await supabase.from("message_reactions").insert({ message_id: msgId, user_id: userId, emoji }).select().single();
        if (!error && data) setReactions((prev) => [...prev, data as unknown as Reaction]);
      }
    } catch { toast({ title: "Failed to react", variant: "destructive" }); }
    setEmojiPickerState(null);
  };

  const handleMsgTap = (msgId: string) => {
    const now = Date.now();
    if (doubleTapRef.current && doubleTapRef.current.id === msgId && now - doubleTapRef.current.time < 300) {
      handleReaction(msgId, "❤️"); doubleTapRef.current = null;
      setTapVisibleMsgId(null);
    } else {
      doubleTapRef.current = { id: msgId, time: now };
      setTapVisibleMsgId(msgId);
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
      tapTimerRef.current = setTimeout(() => setTapVisibleMsgId(null), 2500);
    }
  };

  const handleLongPressStart = (msgId: string, e: React.TouchEvent) => {
    const isMine = messages.find(m => m.id === msgId)?.sender_id === userId;
    longPressTimerRef.current = setTimeout(() => {
      setEmojiPickerState({ msgId, isMine });
    }, 500);
  };
  const handleLongPressEnd = () => {
    if (longPressTimerRef.current) { clearTimeout(longPressTimerRef.current); longPressTimerRef.current = null; }
  };

  const shouldShowAvatar = (index: number): boolean => {
    const msg = messages[index];
    // AI messages are always saved with the asker's sender_id, but the AI is its own
    // distinct "sender" for display purposes — never group it with the asker's own bubbles.
    const isAiMsg = msg.file_type === "ai" || msg.file_type === "ai-image";
    const effId = isAiMsg ? "__ai__" : msg.sender_id;
    if (effId === userId) return false;
    const next = messages[index + 1];
    if (!next) return true;
    const nextIsAiMsg = next.file_type === "ai" || next.file_type === "ai-image";
    const nextEffId = nextIsAiMsg ? "__ai__" : next.sender_id;
    if (nextEffId !== effId) return true;
    const gapMs = new Date(next.created_at).getTime() - new Date(msg.created_at).getTime();
    return gapMs >= 5 * 60 * 1000;
  };

  const lastSeenMsgId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.sender_id === userId && m.seen_at && m.file_type !== "ai" && m.file_type !== "ai-image") return m.id;
    }
    return null;
  }, [messages, userId]);

  // Recomputes every minute via lastSeenTick so the "X ago" string stays fresh
  const lastSeenText = useMemo(() => {
    if (!otherLastSeen) return "offline";
    try {
      const diff = Math.floor((Date.now() - new Date(otherLastSeen).getTime()) / 1000);
      let short: string;
      if (diff < 60) short = "just now";
      else if (diff < 3600) short = `${Math.floor(diff / 60)}m ago`;
      else if (diff < 86400) short = `${Math.floor(diff / 3600)}h ago`;
      else if (diff < 7 * 86400) short = `${Math.floor(diff / 86400)}d ago`;
      else if (diff < 30 * 86400) short = `${Math.floor(diff / (7 * 86400))}w ago`;
      else short = `${Math.floor(diff / (30 * 86400))}mo ago`;
      return `last seen ${short}`;
    } catch {
      return "offline";
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [otherLastSeen, lastSeenTick]);

  const formatRecordingTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const getReactionsForMsg = (msgId: string) => reactions.filter((r) => r.message_id === msgId);
  const getGroupedReactions = (msgReactions: Reaction[]) => {
    const grouped: Record<string, { count: number; hasMyReaction: boolean; reactorNames: string[] }> = {};
    for (const r of msgReactions) {
      if (!grouped[r.emoji]) grouped[r.emoji] = { count: 0, hasMyReaction: false, reactorNames: [] };
      grouped[r.emoji].count++;
      if (r.user_id === userId) grouped[r.emoji].hasMyReaction = true;
      grouped[r.emoji].reactorNames.push(r.user_id === userId ? userDisplayName : otherDisplayName);
    }
    return grouped;
  };

  const toggleRevealMessage = (msgId: string) => {
    setRevealedMessages((prev) => { const next = new Set(prev); if (next.has(msgId)) next.delete(msgId); else next.add(msgId); return next; });
  };
  const toggleRevealInlinePart = (key: string) => {
    setRevealedInlineParts((prev) => { const next = new Set(prev); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  };
  const getSessionForMessage = (msgId: string) => gameSessions.find((s) => s.message_id === msgId) || null;

  const inFlightFetchesRef = useRef<Set<string>>(new Set());
  const fetchMissingSession = useCallback((msgId: string) => {
    if (inFlightFetchesRef.current.has(msgId)) return;
    inFlightFetchesRef.current.add(msgId);
    const attempt = (retries: number) => {
      supabase.from("game_sessions").select("*").eq("message_id", msgId).single().then(({ data }) => {
        if (data) {
          setGameSessions(prev => prev.some(g => g.id === (data as GameSession).id) ? prev : [...prev, data as GameSession]);
          inFlightFetchesRef.current.delete(msgId);
        } else if (retries > 0) {
          setTimeout(() => attempt(retries - 1), 800);
        } else {
          inFlightFetchesRef.current.delete(msgId);
        }
      });
    };
    attempt(5);
  }, []);

  // Chat content
  const chatContent = (
    <div className="flex flex-col h-full">
      <div ref={messagesContainerRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-1 relative z-10" style={{ overflowAnchor: "none" }}>
        {/* ── Infinite scroll: loading spinner + beginning-of-chat marker ── */}
        {loadingOlder && (
          <div className="flex justify-center py-3">
            <div className="w-5 h-5 rounded-full border-2 border-muted-foreground/20 border-t-muted-foreground/60 animate-spin" />
          </div>
        )}

        {messages.map((msg, i) => {
          if (groupSkipIds.has(msg.id)) return null;
          const isFromBot = msg.file_type === "instagram";
          const isAiReply = msg.file_type === "ai" || msg.file_type === "ai-image";
          // AI replies always render on the received side (left), regardless of who asked —
          // the AI is treated as its own distinct sender, never merged into "my" bubble.
          const isMine = msg.sender_id === userId && !isAiReply;
          const showTime = i === 0 || new Date(msg.created_at).getTime() - new Date(messages[i - 1].created_at).getTime() > 300000;
          const replyPreview = msg.reply_to_id ? getReplyPreview(msg.reply_to_id) : null;
          // Detect if the replied-to message is part of an album (group of media)
          const replyAlbum = msg.reply_to_id ? msgIdToGroupAll.get(msg.reply_to_id) : null;
          const isAlbumReply = !!(replyAlbum && replyAlbum.length > 1 && replyAlbum.every(m => !!m.image_url));
          const replyThumb: React.ReactNode = isAlbumReply ? (
            <div className="relative shrink-0" style={{ width: 42, height: 38 }}>
              {replyAlbum!.slice(0, 3).map((gm, i) =>
                gm.file_type === "video" ? (
                  <video
                    key={gm.id}
                    src={gm.image_url!}
                    className="absolute w-8 h-8 rounded-md object-cover"
                    style={{ left: i * 5, top: i * 3, zIndex: 3 - i, outline: "1.5px solid rgba(0,0,0,0.5)" }}
                    preload="metadata"
                    muted
                    playsInline
                  />
                ) : (
                  <img
                    key={gm.id}
                    src={gm.image_url!}
                    alt=""
                    className="absolute w-8 h-8 rounded-md object-cover"
                    style={{ left: i * 5, top: i * 3, zIndex: 3 - i, outline: "1.5px solid rgba(0,0,0,0.5)" }}
                  />
                )
              )}
            </div>
          ) : replyPreview?.fileType === "audio" ? (
            <span className="text-base shrink-0 leading-none">🎵</span>
          ) : replyPreview?.fileType === "video" && replyPreview?.imageUrl ? (
            <video src={replyPreview.imageUrl} className="w-9 h-9 rounded-md object-cover shrink-0" preload="metadata" muted playsInline style={{ pointerEvents: "none" }} />
          ) : ["pdf","doc","xls","ppt","zip","html","txt","code","file"].includes(replyPreview?.fileType || "") ? (
            <div className="w-9 h-9 rounded-md shrink-0 flex items-center justify-center" style={{ background: ({"pdf":"#ef4444","doc":"#3b82f6","xls":"#22c55e","ppt":"#f97316","zip":"#eab308","html":"#a855f7","code":"#a855f7","txt":"#6b7280"} as Record<string,string>)[replyPreview?.fileType||""]||"#6b7280" }}>
              <span className="text-[8px] font-bold text-white uppercase leading-none">{(replyPreview?.fileType||"file").slice(0,4).toUpperCase()}</span>
            </div>
          ) : replyPreview?.imageUrl && !["pdf","doc","xls","ppt","zip","html","txt","code","file"].includes(replyPreview?.fileType || "") ? (
            (() => {
              const rMsg = msg.reply_to_id ? messages.find(m => m.id === msg.reply_to_id) : null;
              if ((rMsg as any)?.is_view_once) return <div className="w-9 h-9 rounded-md bg-muted flex items-center justify-center shrink-0"><EyeOff className="w-4 h-4 text-muted-foreground" /></div>;
              return <img src={replyPreview.imageUrl!} alt="" className="w-9 h-9 rounded-md object-cover shrink-0" />;
            })()
          ) : replyPreview?.content ? (() => {
              const trimmed = replyPreview.content.trim();
              const ytId = extractYouTubeId(trimmed);
              if (ytId) return <img src={`https://img.youtube.com/vi/${ytId}/mqdefault.jpg`} alt="yt" className="w-12 h-9 rounded-md object-cover shrink-0" />;
              if (isInstagramUrl(trimmed)) return <IgReplyThumb url={trimmed} />;
              if (isPinterestUrl(trimmed)) return <PinReplyThumb url={trimmed} />;
              return null;
            })()
          : null;
          const replyRefMsg = msg.reply_to_id ? messages.find(m => m.id === msg.reply_to_id) : null;
          const replyIsViewOnce = !!(replyRefMsg as any)?.is_view_once;
          const replyLabel: React.ReactNode = replyIsViewOnce ? (
            ((replyRefMsg as any)?.file_type === "video" || detectFileTypeFromUrl((replyRefMsg as any)?.image_url || "") === "video") ? "View once video" : "View once photo"
          ) : replyPreview?.isInvisible ? <span className="italic opacity-60">Hidden message</span> :
            isAlbumReply ? `Album · ${replyAlbum!.length} ${replyAlbum!.every(m => m.file_type === "video") ? "videos" : "photos"}` :
            replyPreview?.fileType === "audio" ? "Voice message" :
            replyPreview?.fileType === "video" ? "Video" :
            replyPreview?.fileType === "gif" ? "GIF" :
            replyPreview?.fileType === "sticker" ? "Sticker" :
            ["pdf","doc","xls","ppt","zip","html","txt","code","file"].includes(replyPreview?.fileType || "") ? (replyPreview?.content ? replyPreview.content.split("|")[0] : getFileTypeLabel(replyPreview?.fileType || "file")) :
            (replyPreview?.hasImage && !replyPreview?.content) ? "Photo" :
            replyPreview?.content ? (() => {
              const words = replyPreview.content.split(/\s+/).filter(w => !/^https?:\/\//i.test(w) && w.length < 35);
              if (words.length === 0) {
                const trimmed = replyPreview.content.trim();
                if (extractYouTubeId(trimmed)) return "YouTube video";
                if (isInstagramUrl(trimmed)) return "Instagram post";
                if (isPinterestUrl(trimmed)) return "Pinterest post";
                try { const u = new URL(trimmed); return u.hostname.replace("www.", ""); } catch { return "Link"; }
              }
              const truncated = words.slice(0, 6).join(" ");
              const hadMore = words.length > 6 || replyPreview.content.split(/\s+/).length > words.length;
              return truncated + (hadMore ? "…" : "");
            })() :
            null;
          const isEditing = editingMessage?.id === msg.id;
          const emojiOnly = isEmojiOnly(msg.content) && !msg.image_url;
          const showAvatar = shouldShowAvatar(i);
          const fileType = msg.file_type || (msg.image_url ? detectFileTypeFromUrl(msg.image_url) : null);
          const hasImageCaption = !!(msg.image_url && msg.content && (fileType === "image" || !fileType));
          const msgReactions = getReactionsForMsg(msg.id);
          const groupedReactions = getGroupedReactions(msgReactions);
          const isHighlighted = highlightedMsgId === msg.id;
          const isLastSeen = lastSeenMsgId === msg.id;
          const isGame = isGameMessage(msg.content);
          const isLeaderboard = msg.content === "__LEADERBOARD__";
          const isCall = isCallMessage(msg.content);
          const isGroupMsg = groupFirstIds.has(msg.id);
          const groupMsgs = isGroupMsg ? (msgIdToGroup.get(msg.id) ?? [msg]) : null;
          const isFullInvisible = isFullInvisibleMessage(msg.content);
          const hasInline = !isFullInvisible && hasInlineInvisible(msg.content);
          const isYtOnly = !!(msg.content && !msg.image_url && (() => { const parts = msg.content.trim().split(/\s+/); return parts.length === 1 && extractYouTubeId(parts[0]); })());
          const isIgOnly = !!(msg.content && !msg.image_url && (() => { const parts = msg.content.trim().split(/\s+/); return parts.length >= 1 && parts.some(p => isInstagramUrl(p)) && parts.every(p => isInstagramUrl(p)); })());
          const isSpotifyOnly = !!(msg.content && !msg.image_url && (() => { const parts = msg.content.trim().split(/\s+/); return parts.length === 1 && isSpotifyUrl(parts[0]); })());
          const isAppleMusicOnly = !!(msg.content && !msg.image_url && (() => { const parts = msg.content.trim().split(/\s+/); return parts.length === 1 && isAppleMusicUrl(parts[0]); })());
          const isPinterestOnly = !!(msg.content && !msg.image_url && (() => { const parts = msg.content.trim().split(/\s+/); return parts.length === 1 && isPinterestUrl(parts[0]); })());
          const isLinkOnly = !!(msg.content && !msg.image_url && !isYtOnly && !isIgOnly && !isSpotifyOnly && !isAppleMusicOnly && !isPinterestOnly && (() => { const parts = msg.content.trim().split(/\s+/); return parts.length === 1 && /^https?:\/\/\S+/.test(parts[0]); })());
          const hasYtMixed = !!(msg.content && !msg.image_url && !isYtOnly && (() => { const parts = msg.content.trim().split(/\s+/); return parts.length > 1 && parts.some(p => !!extractYouTubeId(p)); })());
          const hasIgMixed = !!(msg.content && !msg.image_url && !isIgOnly && (() => { const parts = msg.content.trim().split(/\s+/); return parts.length > 1 && parts.some(p => isInstagramUrl(p)) && !parts.every(p => isInstagramUrl(p)); })());
          const isRevealed = revealedMessages.has(msg.id);
          const gameSession = isGame && !isLeaderboard ? getSessionForMessage(msg.id) : null;

          return (
            <div key={msg.id} ref={(el) => { msgRefs.current[msg.id] = el; }}>
              {msg.id === firstUnreadId && <UnreadDivider count={initialUnreadCount} />}
              {showTime && (
                <div className="text-center my-3">
                  <span className="text-[10px] text-muted-foreground bg-muted/50 px-2 py-0.5 rounded-full">
                    {format(new Date(msg.created_at), "MMM d, h:mm a")}
                  </span>
                </div>
              )}
              <div
                className={`flex ${isMine ? "justify-end" : "justify-start"} animate-message-in group ${isHighlighted ? "bg-primary/10 rounded-xl transition-colors duration-500" : ""}`}
                onClick={() => !isFullInvisible && !isGame && !isCall && handleMsgTap(msg.id)}
              >
                {!isMine && (
                  <div className="w-7 mr-1.5 flex items-start shrink-0">
                    {showAvatar && (
                      isAiReply ? (
                        <div className="w-6 h-6 rounded-full bg-[#0d0d0d]/90 backdrop-blur-xl border border-white/10 flex items-center justify-center">
                          <Sparkles size={12} className="text-neutral-300" />
                        </div>
                      ) : (
                        <img src={AVATARS[otherDisplayName]} alt="" className="w-6 h-6 rounded-full bg-muted" />
                      )
                    )}
                  </div>
                )}
                <div className="flex gap-1 max-w-[85%] sm:max-w-[65%] relative">
                  <div className={`relative flex flex-col ${isMine ? "items-end" : "items-start"}`} ref={(el) => { bubbleRefs.current[msg.id] = el; }}>
                    {/* Smart Edit History Popup — opens above or below based on available space */}
                    {editHistoryMsgId === msg.id && (
                      <EditHistoryInlinePopup
                        messageId={msg.id}
                        currentContent={editHistoryContent}
                        isMine={editHistoryIsMine}
                        anchorRect={editHistoryAnchorRect}
                        onClose={() => { setEditHistoryMsgId(null); setEditHistoryAnchorRect(null); }}
                      />
                    )}
                    {emojiPickerState?.msgId === msg.id && (
                      <EmojiReactionPicker msgId={msg.id} isMine={isMine} anchorRect={emojiPickerState.rect} getAnchorRect={() => getMsgAnchorRect(msg.id)} onReact={handleReaction} onClose={() => setEmojiPickerState(null)} messageContent={msg.content} />
                    )}
                    {actionMenuState?.msgId === msg.id && (
                      <MessageActionMenu
                        getAnchorRect={() => actionMenuState!.rect ?? getBubbleAnchorRect(msg.id)}
                        isMine={isMine}
                        onClose={() => setActionMenuState(null)}
                        onCopy={msg.content || msg.image_url ? () => copyMessage(msg) : undefined}
                        onEdit={isMine && msg.content && !isFullInvisible ? () => startEdit(msg) : undefined}
                        onEditHistory={msg.edited_at ? () => { setEditHistoryMsgId(msg.id); setEditHistoryContent(msg.content); setEditHistoryIsMine(isMine); setEditHistoryAnchorRect(getBubbleAnchorRect(msg.id)); } : undefined}
                        createdAt={msg.created_at}
                      />
                    )}
                    <div className="flex items-center gap-1">
                      {isMine && !isGame && !isCall && !isLeaderboard && (
                        <div className={`flex items-center gap-0.5 shrink-0 transition-all duration-150 origin-right ${tapVisibleMsgId === msg.id ? "opacity-100 scale-100" : "opacity-0 scale-90 group-hover:opacity-100 group-hover:scale-100"}`}>
                          {(msg.content || msg.image_url || msg.edited_at) && (
                            <button onClick={(e) => { e.stopPropagation(); const rect = (e.currentTarget as HTMLElement).getBoundingClientRect(); setActionMenuState(actionMenuState?.msgId === msg.id ? null : { msgId: msg.id, isMine: true, rect }); }} className="p-1.5 text-muted-foreground hover:text-foreground rounded-full hover:bg-muted/60 transition-colors" aria-label="More options"><IgDotsIcon className="w-4 h-4" /></button>
                          )}
                          <button onClick={(e) => { e.stopPropagation(); setReplyTo(msg); textareaRef.current?.focus(); setTapVisibleMsgId(null); }} className="p-1.5 text-muted-foreground hover:text-foreground rounded-full hover:bg-muted/60 transition-colors" aria-label="Reply"><Reply className="w-4 h-4" /></button>
                          <button onClick={(e) => { e.stopPropagation(); const rect = (e.currentTarget as HTMLElement).getBoundingClientRect(); setEmojiPickerState({ msgId: msg.id, isMine: true, rect }); }} className="p-1.5 text-muted-foreground hover:text-foreground rounded-full hover:bg-muted/60 transition-colors" aria-label="React"><IgSmileIcon className="w-4 h-4" /></button>
                        </div>
                      )}
                      <div>
                    {isGroupMsg && groupMsgs ? (
                      (() => {
                        const anyViewOnce = groupMsgs.some(gm => (gm as any).is_view_once);
                        if (anyViewOnce) {
                          const allOpened = groupMsgs.every(gm => !!(gm as any).viewed_at);
                          if (allOpened) {
                            return <div className="flex items-center gap-2 px-3 py-2 rounded-2xl bg-muted text-muted-foreground text-sm cursor-default select-none"><EyeOff className="w-4 h-4 shrink-0" /><span>Opened</span></div>;
                          }
                          if (isMine) {
                            return (
                              <div className="flex items-center gap-2 px-3 py-2 rounded-2xl bg-secondary text-foreground text-sm cursor-default select-none opacity-90">
                                <EyeOff className="w-4 h-4 shrink-0" />
                                <div className="flex flex-col items-start">
                                  <span className="font-medium leading-none mb-0.5">View once album</span>
                                  <span className="text-xs text-muted-foreground leading-none">Sent · locked</span>
                                </div>
                              </div>
                            );
                          }
                          return (
                            <button
                              className="flex items-center gap-2 px-3 py-2 rounded-2xl bg-secondary text-foreground text-sm hover:bg-secondary/80 transition-colors"
                              onClick={(e) => { e.stopPropagation(); openViewOnce(groupMsgs[0]); }}
                            >
                              <EyeOff className="w-4 h-4 shrink-0" />
                              <div className="flex flex-col items-start">
                                <span className="font-medium leading-none mb-0.5">View once album</span>
                                <span className="text-xs text-muted-foreground leading-none">Tap to open</span>
                              </div>
                            </button>
                          );
                        }
                        return (
                          <div className="relative">
                            <MediaGroup items={groupMsgs} onOpen={(m) => {
                              const clickedIdx = groupMsgs.findIndex(gm => gm.id === m.id);
                              setMediaViewer({
                                url: m.image_url!,
                                type: m.file_type === "video" ? "video" : "image",
                                msg: m,
                                items: groupMsgs.map(gm => ({ url: gm.image_url!, type: gm.file_type === "video" ? "video" : "image", msg: gm })),
                                initialIndex: clickedIdx >= 0 ? clickedIdx : 0,
                              });
                            }} />
                          </div>
                        );
                      })()
                    ) : isCall ? (
                      <CallMessageBubble content={msg.content!} isMine={isMine} senderName={isMine ? userDisplayName : otherDisplayName} createdAt={msg.created_at} otherDisplayName={otherDisplayName} />
                    ) : isLeaderboard ? (
                      <div className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}>
                        <LeaderboardMessage scores={gameScores} />
                      </div>
                    ) : isGame && gameSession ? (
                      <div className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}>
                        <ReplyPreviewBlock replyPreview={replyPreview} replierIsMine={isMine} msgIsMine={isMine} onJump={() => scrollToMessage(msg.reply_to_id!)} thumb={replyThumb} label={replyLabel} containerStyle="card" />
                        {getGameType(msg.content!) === "rps" && <RPSGame session={gameSession} isMine={isMine} userDisplayName={userDisplayName} otherDisplayName={otherDisplayName} onMove={(choice) => handleRPSMove(gameSession, choice)} />}
                        {getGameType(msg.content!) === "ttt" && <TTTGame session={gameSession} isMine={isMine} userDisplayName={userDisplayName} otherDisplayName={otherDisplayName} onMove={(idx) => handleTTTMove(gameSession, idx)} />}
                        {getGameType(msg.content!) === "chess" && <ChessGame session={gameSession} isMine={isMine} userDisplayName={userDisplayName} otherDisplayName={otherDisplayName} onMove={(from, to, promotion) => handleChessMove(gameSession, from, to, promotion)} onResign={() => handleChessResign(gameSession)} onNewGame={() => handleChessNewGame(gameSession)} />}
                      </div>
                      ) : isGame && !gameSession ? (
                        (() => { missedSessionIdsRef.current.add(msg.id); return (
                          <div className={`rounded-2xl px-3.5 py-2 ${isAiReply ? "bg-[#0d0d0d]/90 backdrop-blur-xl text-neutral-100 rounded-bl-md border border-white/10" : isMine ? "bg-chat-sent text-white rounded-br-md" : "bg-chat-received text-foreground rounded-bl-md"}`}>
                            <ReplyPreviewBlock replyPreview={replyPreview} replierIsMine={isMine} msgIsMine={isMine} onJump={() => scrollToMessage(msg.reply_to_id!)} thumb={replyThumb} label={replyLabel} containerStyle="card" />
                            <p className="text-xs opacity-60">Loading game...</p>
                          </div>
                        ); })()
                    ) : emojiOnly ? (
                      <div className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}>
                        <ReplyPreviewBlock replyPreview={replyPreview} replierIsMine={isMine} msgIsMine={isMine} onJump={() => scrollToMessage(msg.reply_to_id!)} thumb={replyThumb} label={replyLabel} containerStyle="card" />
                        <p className="text-4xl leading-tight">{msg.content}</p>
                      </div>
                    ) : fileType === "gif" && msg.image_url ? (
                      <div className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}>
                        <ReplyPreviewBlock replyPreview={replyPreview} replierIsMine={isMine} msgIsMine={isMine} onJump={() => scrollToMessage(msg.reply_to_id!)} thumb={replyThumb} label={replyLabel} containerStyle="card" />
                        <div className="relative inline-block cursor-pointer rounded-xl overflow-hidden" onClick={(e) => { e.stopPropagation(); setMediaViewer({ url: msg.image_url!, type: "image", msg }); }}>
                          <img src={msg.image_url} alt="GIF" style={{ display: "block", maxWidth: 220, maxHeight: 180, borderRadius: 12 }} />
                          <span className="absolute top-1.5 left-1.5 text-[9px] font-bold px-1.5 py-0.5 rounded" style={{ background: "rgba(0,0,0,0.65)", color: "#fff", letterSpacing: "0.05em" }}>GIF</span>
                          <button
                            onClick={(e) => { e.stopPropagation(); void toggleStar(msg.image_url!, msg.image_url!, "", "gif"); }}
                            className="absolute top-1.5 right-1.5 rounded-full p-0.5"
                            style={{ background: "rgba(0,0,0,0.55)", backdropFilter: "blur(4px)" }}
                          >
                            <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" style={{ fill: starredUrls.has(msg.image_url!) ? "hsl(45,100%,60%)" : "none", stroke: starredUrls.has(msg.image_url!) ? "hsl(45,100%,60%)" : "white", strokeWidth: 1.8 }}><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" /></svg>
                          </button>
                        </div>
                      </div>
                    ) : fileType === "sticker" && msg.image_url ? (
                      <div className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}>
                        <ReplyPreviewBlock replyPreview={replyPreview} replierIsMine={isMine} msgIsMine={isMine} onJump={() => scrollToMessage(msg.reply_to_id!)} thumb={replyThumb} label={replyLabel} containerStyle="card" />
                        <div className="relative inline-block cursor-pointer" onClick={(e) => { e.stopPropagation(); setMediaViewer({ url: msg.image_url!, type: "image", msg }); }}>
                          <img src={msg.image_url} alt="Sticker" style={{ width: 130, height: 130, objectFit: "contain", display: "block", filter: "drop-shadow(0 2px 12px rgba(0,0,0,0.35))" }} />
                          <button
                            onClick={(e) => { e.stopPropagation(); void toggleStar(msg.image_url!, msg.image_url!, "", "sticker"); }}
                            className="absolute top-1 right-1 rounded-full p-0.5"
                            style={{ background: "rgba(0,0,0,0.45)", backdropFilter: "blur(4px)" }}
                          >
                            <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" style={{ fill: starredUrls.has(msg.image_url!) ? "hsl(45,100%,60%)" : "none", stroke: starredUrls.has(msg.image_url!) ? "hsl(45,100%,60%)" : "white", strokeWidth: 1.8 }}><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" /></svg>
                          </button>
                        </div>
                      </div>
                     ) : msg.image_url && (fileType === "image" || fileType === "video" || fileType === "spoiler" || fileType === "ai-image" || !fileType) ? (
                       (() => {
                         const isVO = !!(msg as any).is_view_once;
                         const voViewed = !!(msg as any).viewed_at;
                         const isVOMedia = isVO && (fileType === "image" || fileType === "video" || fileType === "spoiler" || !fileType);
                          if (isVOMedia) {
                            if (voViewed) {
                              return (
                                <div className="flex items-center gap-2 px-3 py-2 rounded-2xl bg-muted text-muted-foreground text-sm cursor-default select-none">
                                  <EyeOff className="w-4 h-4 shrink-0" />
                                  <span>Opened</span>
                                </div>
                              );
                            }
                            if (isMine) {
                              return (
                                <div className="flex items-center gap-2 px-3 py-2 rounded-2xl bg-secondary text-foreground text-sm cursor-default select-none opacity-90">
                                  <EyeOff className="w-4 h-4 shrink-0" />
                                  <div className="flex flex-col items-start">
                                    <span className="font-medium leading-none mb-0.5">{fileType === "video" ? "View once video" : "View once photo"}</span>
                                    <span className="text-xs text-muted-foreground leading-none">Sent · locked</span>
                                  </div>
                                </div>
                              );
                            }
                            return (
                              <button
                                className="flex items-center gap-2 px-3 py-2 rounded-2xl bg-secondary text-foreground text-sm hover:bg-secondary/80 transition-colors"
                                onClick={(e) => { e.stopPropagation(); openViewOnce(msg); }}
                              >
                                <EyeOff className="w-4 h-4 shrink-0" />
                                <div className="flex flex-col items-start">
                                  <span className="font-medium leading-none mb-0.5">{fileType === "video" ? "View once video" : "View once photo"}</span>
                                  <span className="text-xs text-muted-foreground leading-none">Tap to open</span>
                                </div>
                              </button>
                            );
                          }
                         return (
                           <div className="relative inline-flex flex-col max-w-[260px] gap-1">
                             <ReplyPreviewBlock replyPreview={replyPreview} replierIsMine={isMine} msgIsMine={isMine} onJump={() => scrollToMessage(msg.reply_to_id!)} thumb={replyThumb} label={replyLabel} containerStyle="card" />
                             <div className="rounded-xl overflow-hidden w-fit">
                               <div className="relative overflow-hidden bg-black/20">
                                 {isVOMedia && isMine && (
                                   <div className="absolute top-1 left-1 z-10 flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-black/60 text-white text-[10px] font-semibold leading-none pointer-events-none">
                                     <EyeOff className="w-2.5 h-2.5" />
                                     {voViewed ? "Opened" : "1"}
                                   </div>
                                 )}
                                 {fileType === "video" ? (
                                   <div className="cursor-pointer" onClick={(e) => { e.stopPropagation(); setMediaViewer({ url: msg.image_url!, type: "video", msg }); }}>
                                     <video src={msg.image_url} className="block max-w-[260px] max-h-[300px]" preload="metadata" style={{ display: "block" }} />
                                     <div className="absolute inset-0 flex items-center justify-center pointer-events-none"><div className="w-12 h-12 bg-black/50 rounded-full flex items-center justify-center"><Play className="w-6 h-6 text-white ml-0.5" /></div></div>
                                   </div>
                                 ) : fileType === "spoiler" ? (
                                   <SpoilerImage msgId={msg.id} src={msg.image_url} className="block max-w-[260px] max-h-[300px]" onReveal={() => setMediaViewer({ url: msg.image_url!, type: "image", msg })} />
                                 ) : (
                                   <img src={msg.image_url} alt="shared" className="block max-w-[260px] max-h-[300px] cursor-pointer" style={{ display: "block" }} onClick={(e) => { e.stopPropagation(); setMediaViewer({ url: msg.image_url!, type: "image", msg }); }} onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setImgContextMenu({ x: e.clientX, y: e.clientY, url: msg.image_url! }); }} />
                                 )}
                               </div>
                             </div>
                             {msg.content && (
                               <div className={`px-3 py-2 rounded-xl text-sm w-fit max-w-[260px] ${isAiReply ? "bg-[#0d0d0d]/90 backdrop-blur-xl text-neutral-100 self-start border border-white/10" : isMine ? "bg-primary text-primary-foreground self-end" : "bg-muted text-foreground self-start"}`}>
                                 <LinkifyText text={msg.content} isMine={isMine} createdAt={msg.created_at} />
                               </div>
                             )}
                           </div>
                         );
                       })()
                     ) : msg.image_url && ["pdf", "doc", "xls", "ppt", "zip", "html", "txt", "code", "file"].includes(fileType || "") ? (
                      <div className="relative group/file">
                        <ReplyPreviewBlock replyPreview={replyPreview} replierIsMine={isMine} msgIsMine={isMine} onJump={() => scrollToMessage(msg.reply_to_id!)} thumb={replyThumb} label={replyLabel} containerStyle="card" />
                        <FileMessageBubble
                          url={msg.image_url}
                          fileType={fileType || "file"}
                          fileName={msg.content || undefined}
                          isMine={isMine}
                        />
                        {isMine && (
                          <button
                            className="absolute -top-2 -right-2 w-5 h-5 bg-destructive text-destructive-foreground rounded-full flex items-center justify-center opacity-0 group-hover/file:opacity-100 transition-opacity shadow-md z-10"
                            title="Delete file"
                            onClick={async (e) => {
                              e.stopPropagation();
                              await deleteStorageFile(msg.image_url!);
                              await supabase.from("messages").delete().eq("id", msg.id);
                              setMessages((prev) => prev.filter((m) => m.id !== msg.id));
                              toast({ title: "File deleted" });
                            }}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    ) : (isYtOnly || isIgOnly || isSpotifyOnly || isAppleMusicOnly || isPinterestOnly) ? (
                      // Pure rich embed — render naked, no bubble wrapper
                      <div className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}>
                        <ReplyPreviewBlock replyPreview={replyPreview} replierIsMine={isMine} msgIsMine={isMine} onJump={() => scrollToMessage(msg.reply_to_id!)} thumb={replyThumb} label={replyLabel} containerStyle="card" />
                        <LinkifyText text={msg.content!} isMine={isMine} createdAt={msg.created_at} />
                      </div>
                    ) : isLinkOnly ? (
                      // Plain link — SEO/thumbnail card sits OUTSIDE the bubble (above), URL text stays in bubble
                      (() => {
                        const linkUrl = msg.content!.trim();
                        return (
                          <div className={`flex flex-col gap-1 ${isMine ? "items-end" : "items-start"} max-w-[75vw]`}>
                            <ReplyPreviewBlock replyPreview={replyPreview} replierIsMine={isMine} msgIsMine={isMine} onJump={() => scrollToMessage(msg.reply_to_id!)} thumb={replyThumb} label={replyLabel} containerStyle="card" />
                            <LinkPreviewCard url={linkUrl} hideOnFail />
                            <div className={`rounded-2xl px-3.5 py-2 text-sm w-fit max-w-full ${isAiReply ? "bg-[#0d0d0d]/90 backdrop-blur-xl text-neutral-100 rounded-bl-md border border-white/10" : isMine ? "bg-chat-sent text-white rounded-br-md" : "bg-chat-received text-foreground rounded-bl-md"}`} style={{ overflowWrap: "break-word", wordBreak: "break-word" }}>
                              <a href={linkUrl} target="_blank" rel="noopener noreferrer" className={`underline decoration-white/40 hover:decoration-white transition-colors break-all ${isMine ? "text-white" : "text-foreground"}`}>{linkUrl}</a>
                            </div>
                          </div>
                        );
                      })()
                    ) : (hasYtMixed || hasIgMixed) ? (
                      // Mixed embed + text — embed card naked on top, caption bubble below
                      (() => {
                        const wordParts = msg.content!.trim().split(/\s+/);
                        const embedUrl = wordParts.find(p => extractYouTubeId(p) || isInstagramUrl(p))!;
                        const captionText = wordParts.filter(p => !extractYouTubeId(p) && !isInstagramUrl(p)).join(" ").trim();
                        return (
                          <div className={`flex flex-col gap-1 ${isMine ? "items-end" : "items-start"}`}>
                            <ReplyPreviewBlock replyPreview={replyPreview} replierIsMine={isMine} msgIsMine={isMine} onJump={() => scrollToMessage(msg.reply_to_id!)} thumb={replyThumb} label={replyLabel} containerStyle="card" />
                            <LinkifyText text={embedUrl} isMine={isMine} createdAt={msg.created_at} />
                            {captionText && (
                              <div className={`rounded-2xl px-3.5 py-2 text-sm w-fit max-w-[75vw] ${isAiReply ? "bg-[#0d0d0d]/90 backdrop-blur-xl text-neutral-100 rounded-bl-md border border-white/10" : isMine ? "bg-chat-sent text-white rounded-br-md" : "bg-chat-received text-foreground rounded-bl-md"}`} style={{ overflowWrap: "break-word", wordBreak: "break-word" }}>
                                {captionText}
                              </div>
                            )}
                          </div>
                        );
                      })()
                    ) : (
                      <div className={`flex flex-col gap-0 ${isMine ? "items-end" : "items-start"}`}>
                        <ReplyPreviewBlock replyPreview={replyPreview} replierIsMine={isMine} msgIsMine={isMine} onJump={() => scrollToMessage(msg.reply_to_id!)} thumb={replyThumb} label={replyLabel} containerStyle="bubble" />
                      <div ref={(el) => { innerBubbleRefs.current[msg.id] = el; }} className={`rounded-2xl overflow-hidden max-w-[75vw] ${hasImageCaption ? "p-0 w-[260px]" : isEditing ? "px-3.5 py-2" : "px-3.5 py-2 w-fit"} ${isAiReply ? "bg-[#0d0d0d]/90 backdrop-blur-xl text-neutral-100 rounded-bl-md border border-white/10" : isMine ? "bg-chat-sent text-white rounded-br-md" : "bg-chat-received text-foreground rounded-bl-md"}`} style={{ overflowWrap: "break-word", wordBreak: "break-word", ...(isEditing && editBubbleWidth ? { width: editBubbleWidth } : {}) }}>
                        {msg.image_url && fileType === "video" && (
                          <div className="relative rounded-lg overflow-hidden mb-1 cursor-pointer bg-black/20 max-w-[220px]" onClick={(e) => { e.stopPropagation(); setMediaViewer({ url: msg.image_url!, type: "video", msg }); }}>
                            <video src={msg.image_url} className="max-w-full max-h-48 rounded-lg" preload="metadata" />
                            <div className="absolute inset-0 flex items-center justify-center"><div className="w-10 h-10 bg-black/50 rounded-full flex items-center justify-center"><Play className="w-5 h-5 text-white ml-0.5" /></div></div>
                          </div>
                        )}
                        {msg.image_url && fileType === "audio" && <div className="mb-1"><VoiceMessagePlayer url={msg.image_url} isMine={isMine} /></div>}
                        {msg.image_url && fileType === "gif" && (
                          <div className="relative mb-1 inline-block cursor-pointer" onClick={(e) => { e.stopPropagation(); setMediaViewer({ url: msg.image_url!, type: "image", msg }); }}>
                            <img src={msg.image_url} alt="GIF" className="rounded-lg max-w-[220px] max-h-48" style={{ display: "block" }} />
                            <span className="absolute top-1.5 left-1.5 text-[9px] font-bold px-1.5 py-0.5 rounded" style={{ background: "rgba(0,0,0,0.6)", color: "#fff", letterSpacing: "0.05em" }}>GIF</span>
                          </div>
                        )}
                        {msg.image_url && fileType === "sticker" && (
                          <div className="mb-1 cursor-pointer" onClick={(e) => { e.stopPropagation(); setMediaViewer({ url: msg.image_url!, type: "image", msg }); }}>
                            <img src={msg.image_url} alt="Sticker" style={{ width: 120, height: 120, objectFit: "contain", display: "block", filter: "drop-shadow(0 2px 8px rgba(0,0,0,0.3))" }} />
                          </div>
                        )}
                        {msg.image_url && (fileType === "image" || !fileType) && (
                          <img src={msg.image_url} alt="shared" className={`block cursor-pointer ${hasImageCaption ? "w-full" : "rounded-lg mb-1"}`} style={{ maxHeight: 300, objectFit: "cover", ...(hasImageCaption ? {} : { width: 220 }) }} onClick={(e) => { e.stopPropagation(); setMediaViewer({ url: msg.image_url!, type: "image", msg }); }} onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setImgContextMenu({ x: e.clientX, y: e.clientY, url: msg.image_url! }); }} />
                        )}
                        <div className={hasImageCaption ? "px-3.5 pt-1.5 pb-2" : ""}>
                        {isFullInvisible ? (
                          <div className={`cursor-pointer select-none transition-all duration-400 ${isRevealed ? "invisible-message-revealed" : "invisible-message-hidden"}`} onClick={(e) => { e.stopPropagation(); toggleRevealMessage(msg.id); }}>
                            <p className="text-sm whitespace-pre-wrap break-words">{isRevealed ? getInvisibleContent(msg.content!) : "Hidden message..."}</p>
                          </div>
                        ) : isEditing ? (
                          <div className="flex flex-col gap-1 w-full">
                            <textarea
                              ref={editInputRef}
                              value={editText}
                              onChange={(e) => {
                                setEditText(e.target.value);
                                const el = e.currentTarget;
                                el.style.height = "auto";
                                el.style.height = el.scrollHeight + "px";
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); saveEdit(); }
                                if (e.key === "Escape") cancelEdit();
                              }}
                              rows={1}
                              className="bg-background/30 text-sm text-foreground rounded-lg px-2 py-1 outline-none border border-white/40 w-full resize-none overflow-hidden leading-relaxed whitespace-pre-wrap break-words"
                            />
                            <div className="flex justify-end gap-1.5">
                              <button onClick={saveEdit} className="text-white hover:brightness-125"><Check className="w-4 h-4" /></button>
                              <button onClick={cancelEdit} className="text-white/60 hover:text-white"><X className="w-4 h-4" /></button>
                            </div>
                          </div>
                        ) : (
                          msg.content && (
                            <p className="text-sm whitespace-pre-wrap break-words">
                              {hasInline ? (
                                <InlineInvisibleText text={msg.content} msgId={msg.id} revealedParts={revealedInlineParts} onRevealPart={toggleRevealInlinePart} />
                              ) : (
                                <LinkifyText text={msg.content} isMine={isMine} createdAt={msg.created_at} />
                              )}
                            </p>
                          )
                        )}
                        <div className="flex items-center gap-0.5 mt-0.5">
                          {msg.edited_at && (
                            <button onClick={(e) => { e.stopPropagation(); if (editHistoryMsgId === msg.id) { setEditHistoryMsgId(null); setEditHistoryAnchorRect(null); } else { setEditHistoryMsgId(msg.id); setEditHistoryContent(msg.content); setEditHistoryIsMine(isMine); setEditHistoryAnchorRect((e.currentTarget as HTMLElement).getBoundingClientRect()); } }} className="text-[9px] text-white/50 italic hover:text-white/80 transition-colors flex items-center gap-0.5">
                              <History className="w-2.5 h-2.5" /> edited
                            </button>
                          )}
                          {isFullInvisible && !isRevealed && <span className="text-[9px] text-white/50 italic">tap to reveal</span>}
                        </div>
                        </div>
                      </div>
                      </div>
                    )}
                       </div>
                       {!isMine && !isGame && !isCall && !isLeaderboard && (
                         <div className={`flex items-center gap-0.5 shrink-0 transition-all duration-150 origin-left ${tapVisibleMsgId === msg.id ? "opacity-100 scale-100" : "opacity-0 scale-90 group-hover:opacity-100 group-hover:scale-100"}`}>
                           <button onClick={(e) => { e.stopPropagation(); const rect = (e.currentTarget as HTMLElement).getBoundingClientRect(); setEmojiPickerState({ msgId: msg.id, isMine: false, rect }); }} className="p-1.5 text-muted-foreground hover:text-foreground rounded-full hover:bg-muted/60 transition-colors" aria-label="React"><IgSmileIcon className="w-4 h-4" /></button>
                           <button onClick={(e) => { e.stopPropagation(); setReplyTo(msg); textareaRef.current?.focus(); setTapVisibleMsgId(null); }} className="p-1.5 text-muted-foreground hover:text-foreground rounded-full hover:bg-muted/60 transition-colors" aria-label="Reply"><Reply className="w-4 h-4" /></button>
                           {(msg.content || msg.image_url || msg.edited_at) && (
                             <button onClick={(e) => { e.stopPropagation(); const rect = (e.currentTarget as HTMLElement).getBoundingClientRect(); setActionMenuState(actionMenuState?.msgId === msg.id ? null : { msgId: msg.id, isMine: false, rect }); }} className="p-1.5 text-muted-foreground hover:text-foreground rounded-full hover:bg-muted/60 transition-colors" aria-label="More options"><IgDotsIcon className="w-4 h-4" /></button>
                           )}
                         </div>
                       )}
                     </div>
                    {isFromBot && (
                      <span className={`absolute -top-1.5 ${isMine ? "-right-1.5" : "-left-1.5"} bg-blue-500 rounded-full w-5 h-5 flex items-center justify-center z-20 pointer-events-none`}>
                        <TelegramIcon size={13} />
                      </span>
                    )}
                    {Object.keys(groupedReactions).length > 0 && (
                      <div className={`flex flex-wrap gap-1 mt-1 ${isMine ? "justify-end" : "justify-start"}`}>
                        {Object.entries(groupedReactions).map(([emoji, { count, hasMyReaction, reactorNames }]) => (
                          <ReactionBadge key={emoji} emoji={emoji} count={count} isMyReaction={hasMyReaction} reactorNames={reactorNames} onClick={() => handleReaction(msg.id, emoji)} />
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
              {isMine && isLastSeen && (
                <div className="flex justify-end mt-0.5 mr-1 animate-message-in">
                  <img src={AVATARS[otherDisplayName]} alt={`Seen by ${otherDisplayName}`} className="w-4 h-4 rounded-full border border-border" title={`Seen by ${otherDisplayName}`} />
                </div>
              )}
            </div>
          );
        })}

        {otherTyping && !aiThinking && (
          <div className="flex justify-start animate-message-in">
            <div className="flex items-center gap-2 max-w-[80%]">
              <img src={AVATARS[otherDisplayName]} alt={otherDisplayName} className="w-7 h-7 rounded-full bg-muted shrink-0" />
              <div className="bg-chat-received rounded-2xl rounded-bl-md px-4 py-3">
                <div className="flex gap-1 items-center">
                  <span className="w-2 h-2 rounded-full bg-muted-foreground animate-typing-dot" style={{ animationDelay: "0ms" }} />
                  <span className="w-2 h-2 rounded-full bg-muted-foreground animate-typing-dot" style={{ animationDelay: "200ms" }} />
                  <span className="w-2 h-2 rounded-full bg-muted-foreground animate-typing-dot" style={{ animationDelay: "400ms" }} />
                </div>
              </div>
            </div>
          </div>
        )}
        {aiThinking && (
          <div className="flex justify-start animate-message-in">
            <div className="flex items-center gap-2 max-w-[80%]">
              <div className="w-7 h-7 rounded-full bg-[#0d0d0d]/90 backdrop-blur-xl border border-white/10 flex items-center justify-center shrink-0">
                <Sparkles size={14} className="text-neutral-300" />
              </div>
              <div className="bg-[#0d0d0d]/90 backdrop-blur-xl border border-white/10 rounded-2xl rounded-bl-md px-4 py-3">
                <div className="flex gap-1 items-center">
                  <span className="w-2 h-2 rounded-full bg-red-400/80 animate-typing-dot" style={{ animationDelay: "0ms" }} />
                  <span className="w-2 h-2 rounded-full bg-red-400/80 animate-typing-dot" style={{ animationDelay: "200ms" }} />
                  <span className="w-2 h-2 rounded-full bg-red-400/80 animate-typing-dot" style={{ animationDelay: "400ms" }} />
                </div>
              </div>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>


      {replyTo && (
        <div className="px-3 pt-1 relative z-10">
          <div className="flex items-center gap-2 mx-auto max-w-2xl bg-muted/40 border border-border border-b-0 rounded-t-2xl px-3 py-1.5">
            <div className="w-0.5 h-6 rounded-full bg-primary shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-semibold text-primary leading-none mb-0.5">{replyTo.sender_id === userId ? "You" : otherDisplayName}</p>
              <p className="text-[11px] text-muted-foreground truncate leading-none">{isFullInvisibleMessage(replyTo.content) ? "Hidden message" : replyTo.image_url && !replyTo.content ? "📷 Photo" : replyTo.content || "📷 Photo"}</p>
            </div>
            <button onClick={() => setReplyTo(null)} className="shrink-0 w-5 h-5 rounded-full bg-muted hover:bg-muted-foreground/20 flex items-center justify-center transition-colors"><X className="w-3 h-3 text-muted-foreground" /></button>
          </div>
        </div>
      )}

      {imageFiles.length > 0 && (
        <div className="px-3 pt-1 relative z-10">
          <div className={`mx-auto max-w-2xl bg-muted/40 border border-border border-b-0 px-3 pt-2 pb-2.5 ${replyTo ? "rounded-none" : "rounded-t-2xl"}`}>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold text-foreground">{imageFiles.length} file{imageFiles.length !== 1 ? "s" : ""} attached</span>
                {imageFiles.some(f => f.type.startsWith("image/") || f.type.startsWith("video/")) && (
                  <button
                    onClick={() => setNextViewOnce(v => !v)}
                    className={`flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full transition-colors ${nextViewOnce ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted-foreground/20"}`}
                    title="View once"
                  >
                    <EyeOff className="w-2.5 h-2.5" />
                    View once
                  </button>
                )}
              </div>
              <button onClick={clearImage} className="w-5 h-5 rounded-full bg-muted hover:bg-muted-foreground/20 flex items-center justify-center transition-colors" title="Clear all">
                <X className="w-3 h-3 text-muted-foreground" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {imagePreviews.map((url, i) => (
                <div key={i} className="relative shrink-0 w-[72px] h-[72px] rounded-xl overflow-hidden border border-border/50">
                  {imageFiles[i]?.type.startsWith("video/") ? (
                    <video src={url} className={`w-full h-full object-cover ${spoilerStates[i] ? "blur-md" : ""}`} muted />
                  ) : (
                    <img src={url} alt="" className={`w-full h-full object-cover transition-all ${spoilerStates[i] ? "blur-md" : ""}`} />
                  )}
                  <div className="absolute inset-0 bg-black/20 opacity-0 hover:opacity-100 transition-opacity" />
                  <button
                    onClick={() => toggleSpoilerFile(i)}
                    className={`absolute bottom-1 left-1 w-5 h-5 rounded-full flex items-center justify-center transition-colors shadow-sm ${spoilerStates[i] ? "bg-primary text-primary-foreground" : "bg-black/60 text-white hover:bg-black/80"}`}
                    title={spoilerStates[i] ? "Remove spoiler" : "Mark as spoiler"}
                  >
                    <Eye className="w-2.5 h-2.5" />
                  </button>
                  <button
                    onClick={() => removeFile(i)}
                    className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/60 text-white hover:bg-black/80 flex items-center justify-center transition-colors shadow-sm"
                    title="Remove"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {imagePreview && (
        <div className="px-3 pt-1 relative z-10">
          <div className={`flex items-center gap-2 mx-auto max-w-2xl bg-muted/40 border border-border border-b-0 px-3 py-1.5 ${replyTo ? "rounded-none" : "rounded-t-2xl"}`}>
            <div className="w-0.5 h-10 rounded-full bg-primary shrink-0" />
            {/* Thumbnail */}
            {imagePreview === "audio-file" ? (
              <div className="w-9 h-9 rounded-lg bg-muted flex items-center justify-center shrink-0">
                <Volume2 className="w-4 h-4 text-primary" />
              </div>
            ) : imagePreview.startsWith("file-") ? (
              <div className="w-9 h-9 rounded-lg bg-muted flex items-center justify-center shrink-0">
                {getFileIcon(imagePreview.replace("file-", ""))}
              </div>
            ) : imageFile?.type.startsWith("video/") ? (
              <video src={imagePreview} className="w-9 h-9 rounded-lg object-cover shrink-0" muted />
            ) : (
              <img src={imagePreview} alt="" className={`w-9 h-9 rounded-lg object-cover shrink-0 transition-all ${isSpoiler ? "blur-sm" : ""}`} />
            )}
            {/* Label */}
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-semibold text-foreground leading-none mb-0.5 truncate">
                {imageFile?.name || "Attachment"}
              </p>
              <p className="text-[11px] text-muted-foreground leading-none">
                {imagePreview === "audio-file" ? "Audio file"
                  : imagePreview.startsWith("file-") ? getFileTypeLabel(imagePreview.replace("file-", ""))
                  : imageFile?.type.startsWith("video/") ? "Video"
                  : "Photo"}
                {imageFile ? ` · ${formatFileSize(imageFile.size)}` : ""}
                {uploadProgress !== null && uploadProgress < 100 ? ` · ${uploadProgress}%` : ""}
              </p>
            </div>
            {/* Spoiler toggle (images only) */}
            {(imageFile?.type.startsWith("image/") || imageFile?.type.startsWith("video/")) && (
              <button
                onClick={() => setIsSpoiler(v => !v)}
                className={`shrink-0 w-7 h-7 rounded-full flex items-center justify-center transition-colors ${isSpoiler ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted-foreground/20"}`}
                title={isSpoiler ? "Remove spoiler" : "Mark as spoiler"}
              >
                <Eye className="w-3.5 h-3.5" />
              </button>
            )}
            {/* View once toggle (images/videos only) */}
            {(imageFile?.type.startsWith("image/") || imageFile?.type.startsWith("video/")) && (
              <button
                onClick={() => setNextViewOnce(v => !v)}
                className={`shrink-0 w-7 h-7 rounded-full flex items-center justify-center transition-colors ${nextViewOnce ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted-foreground/20"}`}
                title={nextViewOnce ? "Remove view once" : "View once"}
              >
                <EyeOff className="w-3.5 h-3.5" />
              </button>
            )}
            {nextViewOnce && (imageFile?.type.startsWith("image/") || imageFile?.type.startsWith("video/")) && (
              <span className="text-[10px] font-semibold text-primary leading-none shrink-0">View once</span>
            )}
            <button onClick={clearImage} className="shrink-0 w-5 h-5 rounded-full bg-muted hover:bg-muted-foreground/20 flex items-center justify-center transition-colors">
              <X className="w-3 h-3 text-muted-foreground" />
            </button>
          </div>
        </div>
      )}

      {voicePreviewUrl && !isRecording && (
        <div className="px-4 py-2 bg-card border-t border-border flex items-center gap-3 relative z-10">
          <VoiceMessagePlayer url={voicePreviewUrl} isMine={true} />
          <button onClick={cancelVoice} className="p-2 text-muted-foreground hover:text-destructive transition-colors rounded-full hover:bg-destructive/10"><Trash2 className="w-5 h-5" /></button>
        </div>
      )}

      <div className={`px-3 shrink-0 relative z-10 ${(replyTo || imagePreview || imageFiles.length > 0 || (voicePreviewUrl && !isRecording)) ? "pb-3 pt-0" : "py-3"}`}>
        {showSlashMenu && <SlashCommandMenu filter={text} onSelect={handleSlashSelect} isAdmin={isAdmin} />}
        {isMuted ? (
          <div className="flex items-center justify-between gap-2 bg-destructive/10 border border-destructive/30 rounded-full px-4 py-3 mx-auto max-w-2xl">
            <div className="flex items-center gap-2">
              <VolumeX className="w-4 h-4 text-destructive shrink-0" />
              <span className="text-sm text-destructive font-medium">You are muted</span>
            </div>
            <button onClick={handleSelfUnmute} className="text-xs text-green-400 hover:text-green-300 font-medium px-2 py-1 rounded-lg bg-green-500/10 hover:bg-green-500/20 transition-colors flex items-center gap-1">
              <VolumeOn className="w-3 h-3" /> Unmute
            </button>
          </div>
        ) : (
          <div className={`flex items-end gap-2 bg-card border border-border px-4 py-2 mx-auto max-w-2xl relative transition-all duration-200 focus-within:border-border focus-within:shadow-none ${(replyTo || imagePreview || imageFiles.length > 0 || (voicePreviewUrl && !isRecording)) ? "rounded-b-2xl rounded-t-none" : isMultiline ? "rounded-2xl" : "rounded-full"}`}>
            <button onClick={() => fileInputRef.current?.click()} className="p-1.5 text-muted-foreground hover:text-primary transition-colors shrink-0 mb-0.5"><Paperclip className="w-5 h-5" /></button>
            <input type="file" ref={fileInputRef} onChange={handleFileSelect} multiple accept="image/*,video/*,audio/*,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip,.txt,.json,*/*" className="hidden" />
            {!text.trim() && !imageFile && !isRecording && !voicePreviewUrl && (
              <button onClick={startRecording} className="p-1.5 text-muted-foreground hover:text-primary transition-colors shrink-0 mb-0.5"><Mic className="w-5 h-5" /></button>
            )}
            <textarea
              ref={textareaRef}
              value={text}
              onChange={handleTextChange}
              onKeyDown={handleKeyDown}
              placeholder="Message..."
              rows={1}
              className="flex-1 bg-transparent text-foreground placeholder:text-muted-foreground text-sm resize-none outline-none max-h-[200px] py-1"
            />

          {showSlashCommandPopup && (
            <div onClick={(e) => e.stopPropagation()}>
                <SlashCommandPopup onSelect={handleSlashSelect} isAdmin={isAdmin} onClose={() => setShowSlashCommandPopup(false)} />
            </div>
          )}
            {/* Emoji + GIF picker */}
            <div className="relative shrink-0">
              {showEmojiGifPicker && (
                <EmojiGifPicker
                    ref={emojiGifPickerRef}
                    onEmojiSelect={handleEmojiSelect}
                    onGifSelect={handleGifSelect}
                    onClose={() => setShowEmojiGifPicker(false)}
                    anchorRef={emojiPickerBtnRef as React.RefObject<HTMLButtonElement>}
                    starredUrls={starredUrls}
                    starredItems={starredItems}
                    onToggleStar={toggleStar}
                  />
              )}
              <button
                ref={emojiPickerBtnRef}
                onClick={(e) => {
                  e.stopPropagation();
                  if (showEmojiGifPicker) {
                    emojiGifPickerRef.current?.requestClose();
                  } else {
                    setShowEmojiGifPicker(true);
                    setShowSlashCommandPopup(false);
                  }
                }}
                className={`p-1.5 transition-colors mb-0.5 ${showEmojiGifPicker ? "text-primary" : "text-muted-foreground hover:text-primary"}`}
                title="Emoji & GIF"
              >
                <SmilePlus className="w-5 h-5" />
              </button>
            </div>
            <button
              onClick={() => setShowSlashCommandPopup(!showSlashCommandPopup)}
              className={`p-1.5 transition-colors shrink-0 mb-0.5 ${showSlashCommandPopup ? 'text-primary bg-primary/10 rounded-lg' : 'text-muted-foreground hover:text-primary'}`}
              title="Slash Commands"
            >
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
<path fillRule="evenodd" clipRule="evenodd" d="M15.2505 4.9999C15.2508 2.92883 16.93 1.25016 19.0011 1.25049C21.0721 1.25081 22.7508 2.93001 22.7505 5.00108C22.7501 7.07215 21.0709 8.75081 18.9999 8.75049L16.75 8.75013V15.2508L18.9999 15.2505C21.0709 15.2502 22.7501 16.9288 22.7505 18.9999C22.7508 21.071 21.0721 22.7502 19.0011 22.7505C16.93 22.7508 15.2508 21.0721 15.2505 19.0011L15.2501 16.75H8.75084L8.75049 19.0011C8.75016 21.0721 7.07097 22.7508 4.9999 22.7505C2.92883 22.7502 1.25016 21.071 1.25049 18.9999C1.25081 16.9288 2.93001 15.2502 5.00108 15.2505L7.25 15.2508V8.75013L5.00108 8.75049C2.93001 8.75081 1.25081 7.07215 1.25049 5.00108C1.25016 2.93001 2.92883 1.25081 4.9999 1.25049C7.07097 1.25016 8.75016 2.92883 8.75049 4.9999L8.75084 7.25H15.2501L15.2505 4.9999ZM7.25084 7.25L7.25049 5.00013C7.25029 3.75749 6.24277 2.75029 5.00013 2.75049C3.75749 2.75068 2.75029 3.7582 2.75049 5.00084C2.75068 6.24348 3.7582 7.25068 5.00084 7.25049L7.25084 7.25ZM19.0008 2.75049C17.7582 2.75029 16.7507 3.75749 16.7505 5.00013L16.7501 7.25013L19.0001 7.25049C20.2428 7.25068 21.2503 6.24348 21.2505 5.00084C21.2507 3.7582 20.2435 2.75068 19.0008 2.75049ZM8.75 8.75V15.25H15.25V8.75H8.75ZM21.2505 19.0001C21.2503 17.7575 20.2428 16.7503 19.0001 16.7505L16.7501 16.7508L16.7505 19.0008C16.7507 20.2435 17.7582 21.2507 19.0008 21.2505C20.2435 21.2503 21.2507 20.2428 21.2505 19.0001ZM2.75049 19.0001C2.75068 17.7575 3.7582 16.7503 5.00084 16.7505L7.25084 16.7508L7.25049 19.0008C7.25029 20.2435 6.24277 21.2507 5.00013 21.2505C3.75749 21.2503 2.75029 20.2428 2.75049 19.0001Z" fill="currentColor"/>
</svg>
            </button>
            {isRecording ? (
              <div className="flex items-center gap-2 shrink-0 mb-0.5">
                <span className="text-xs text-destructive font-mono animate-pulse">{formatRecordingTime(recordingTime)}</span>
                <button onClick={stopRecording} className="p-2 bg-destructive text-destructive-foreground rounded-full"><Square className="w-4 h-4" /></button>
              </div>
            ) : voicePreviewUrl ? (
              <button ref={sendButtonRef} onClick={sendVoice} disabled={sending} className="p-2 bg-primary text-primary-foreground rounded-full hover:brightness-110 disabled:opacity-30 shrink-0 mb-0.5"><Send className="w-4 h-4" /></button>
            ) : text.trim() || imageFile || imageFiles.length > 0 ? (
              <button ref={sendButtonRef} onClick={sendMessage} disabled={sending} className="p-2 bg-primary text-primary-foreground rounded-full hover:brightness-110 disabled:opacity-30 shrink-0 mb-0.5"><Send className="w-4 h-4" /></button>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex flex-col h-screen bg-background relative" onDrop={handleDrop} onDragOver={handleDragOver}>
      <div className="seamless-pattern" style={{ zIndex: 0 }} />

      {mediaViewer && (
        <MediaViewer
          url={mediaViewer.url}
          type={mediaViewer.type}
          onClose={() => setMediaViewer(null)}
          onSave={!mediaViewer.items && !mediaViewer.viewOnce ? () => downloadFile(mediaViewer.url) : undefined}
          onReply={!mediaViewer.items && mediaViewer.msg && !mediaViewer.viewOnce ? () => { setReplyTo(mediaViewer.msg!); setMediaViewer(null); } : undefined}
          items={mediaViewer.items}
          initialIndex={mediaViewer.initialIndex}
          onSaveItem={mediaViewer.items && !mediaViewer.viewOnce ? (url) => downloadFile(url) : undefined}
          onReplyItem={mediaViewer.items && !mediaViewer.viewOnce ? (msg) => { setReplyTo(msg); setMediaViewer(null); } : undefined}
          viewOnce={mediaViewer.viewOnce}
        />
      )}

      {imgContextMenu && (
        <>
          <div className="fixed inset-0 z-[99998]" onClick={() => setImgContextMenu(null)} />
          <div
            className="fixed z-[99999] bg-popover border border-border rounded-xl shadow-xl py-1 min-w-[160px] overflow-hidden"
            style={{ top: imgContextMenu.y, left: imgContextMenu.x }}
          >
            <button
              className="w-full text-left px-4 py-2 text-sm hover:bg-muted transition-colors flex items-center gap-2"
              onClick={async () => { setImgContextMenu(null); await copyImageToClipboard(imgContextMenu.url); }}
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><rect x="9" y="9" width="13" height="13" rx="2" ry="2" /><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" /></svg>
              Copy image
            </button>
            <button
              className="w-full text-left px-4 py-2 text-sm hover:bg-muted transition-colors flex items-center gap-2"
              onClick={() => { setImgContextMenu(null); downloadFile(imgContextMenu.url); }}
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5 5-5M12 3v12" /></svg>
              Save image
            </button>
          </div>
        </>
      )}

      {/* Video Call - floating */}
      {videoCallActive && (
        <VideoCallModal
          roomName={videoCallRoomName}
          userName={userDisplayName}
          otherName={otherDisplayName}
          isIncoming={false}
          isAdmin={isAdmin}
          onClose={() => setVideoCallActive(false)}
        />
      )}

      {/* Incoming call banner */}
      {incomingCall && !videoCallActive && (
        <IncomingCallBanner
          callerName={otherDisplayName}
          onAccept={acceptIncomingCall}
          onDecline={declineIncomingCall}
        />
      )}

      {/* Legacy EditHistoryDialog removed — now handled inline via EditHistoryInlinePopup */}

      {/* Mobile Admin Portal — center-open modal */}
      {isAdmin && (
        <MobileAdminModal
          open={showAdminPortal}
          onClose={() => setShowAdminPortal(false)}
          buttonRect={adminBtnRect}
          isMuted={adminMuteStatus}
          onMute={handleMute} onUnmute={handleUnmute}
          onClear={handleClear} onClearImages={handleClearImages}
          onClearVideos={handleClearVideos} onClearMedia={handleClearMedia}
          onClearGames={handleClearGames} onClearFiles={handleClearFiles}
          onClearAi={handleClearAi}
          onMakeAdmin={handleMakeAdmin}
          onRemoveAdmin={handleRemoveAdmin}
          otherIsAdmin={otherIsAdmin}
          otherDisplayName={otherDisplayName}
        />
      )}

      {/* Header */}
      <div className={`flex items-center justify-between px-4 py-3 bg-card border-b border-border shrink-0 rounded-b-2xl shadow-sm relative z-[50000]${isAdmin ? " sm:ml-[242px]" : ""}`}>
        <div ref={presencePopupRef} className="relative flex items-center gap-3">
          {/* Clickable trigger: avatar + name/status */}
          <button
            onClick={() => setShowPresencePopup(p => !p)}
            className="flex items-center gap-3 rounded-xl px-1 py-0.5 -mx-1 hover:bg-muted/50 active:bg-muted transition-colors cursor-pointer select-none"
            aria-label="Show presence info"
          >
            <img src={AVATARS[otherDisplayName]} alt={otherDisplayName} className="w-9 h-9 rounded-full bg-muted" />
            <div className="text-left">
              <div className="font-semibold text-foreground text-sm">{otherDisplayName}</div>
              <div className="flex items-center gap-1.5">
                {otherTyping ? (
                  <span className="text-xs text-primary">typing...</span>
                ) : otherOnline ? (
                  <><div className="w-2 h-2 rounded-full bg-online animate-pulse-dot" /><span className="text-xs text-muted-foreground">online</span></>
                ) : (
                  <span className="text-xs text-muted-foreground">{lastSeenText}</span>
                )}
              </div>
            </div>
          </button>

          {/* Presence popup — fixed so it escapes the header stacking context */}
          <div
            className={`absolute top-full left-0 mt-4 z-[9999] min-w-[230px] bg-popover border border-border rounded-2xl shadow-2xl overflow-hidden transition-all duration-200 origin-top-left ${
              showPresencePopup
                ? "opacity-100 scale-100 translate-y-0 pointer-events-auto"
                : "opacity-0 scale-95 -translate-y-1 pointer-events-none"
            }`}
          >
            {/* Popup header */}
            <div className="flex items-center gap-3 px-4 pt-4 pb-3 border-b border-border/60">
              <div className="relative shrink-0">
                <img src={AVATARS[otherDisplayName]} alt={otherDisplayName} className="w-10 h-10 rounded-full bg-muted" />
                <span className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-popover ${otherOnline ? "bg-online" : "bg-muted-foreground/40"}`} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-foreground leading-tight">{otherDisplayName}</p>
                <p className={`text-xs font-medium leading-tight ${otherOnline ? "text-green-500" : "text-muted-foreground"}`}>
                  {otherOnline ? "Online" : "Offline"}
                </p>
              </div>
              {/* RunCat — lives only in the dropdown */}
              <RunCat state={otherTyping ? "running" : otherOnline ? "walking" : "sleeping"} size={40} className="shrink-0" />
            </div>

            {/* Last seen detail */}
            {otherOnline && otherLastSeen ? (
              <div className="px-4 py-3">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70 mb-1">Last session ended</p>
                <p className="text-sm font-medium text-foreground">{format(new Date(otherLastSeen), "EEEE, MMMM d, yyyy")}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{format(new Date(otherLastSeen), "h:mm a")}</p>
              </div>
            ) : !otherOnline && otherLastSeen ? (
              <div className="px-4 py-3">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70 mb-1">Last seen</p>
                <p className="text-sm font-medium text-foreground">{format(new Date(otherLastSeen), "EEEE, MMMM d, yyyy")}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{format(new Date(otherLastSeen), "h:mm a")}</p>
                <p className="text-xs text-muted-foreground/60 mt-1">{lastSeenText}</p>
              </div>
            ) : !otherOnline ? (
              <div className="px-4 py-3">
                <p className="text-xs text-muted-foreground">No activity recorded yet</p>
              </div>
            ) : null}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {/* Video call menu */}
          <div ref={callMenuRef} className="relative">
            <button
              onClick={() => setShowCallMenu(m => !m)}
              className={`flex items-center gap-0.5 p-2 rounded-lg hover:bg-muted transition-colors ${showCallMenu ? "text-green-400 bg-muted" : "text-muted-foreground hover:text-green-400"}`}
              title="Video Call"
            >
              <Video className="w-4 h-4 transition-colors duration-200" />
              <ChevronDown
                className="w-3 h-3 transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)]"
                style={{ transform: showCallMenu ? "rotate(-180deg)" : "rotate(0deg)" }}
              />
            </button>
            <div
              className="absolute right-0 top-full mt-1.5 w-44 rounded-xl border border-white/10 shadow-2xl z-50 overflow-hidden"
              style={{
                background: "rgba(16,10,28,0.97)",
                transition: "opacity 180ms ease, transform 180ms cubic-bezier(0.34,1.56,0.64,1)",
                opacity: showCallMenu ? 1 : 0,
                transform: showCallMenu ? "translateY(0) scale(1)" : "translateY(-6px) scale(0.96)",
                pointerEvents: showCallMenu ? "auto" : "none",
                transformOrigin: "top right",
              }}
            >
              <button
                onClick={() => { setShowCallMenu(false); startVideoCall(); }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs text-white/70 hover:text-white hover:bg-white/8 transition-colors"
              >
                <Video className="w-3.5 h-3.5 text-green-400 shrink-0" />
                Make Call
              </button>
              <div className="h-px bg-white/8" />
              <button
                onClick={() => { setShowCallMenu(false); setShowTurnSettings(true); }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs text-white/70 hover:text-white hover:bg-white/8 transition-colors"
              >
                <Settings2 className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                Call Settings
              </button>
            </div>
          </div>
          {isAdmin && (
            <button
              ref={adminButtonRef}
              onClick={() => {
                setAdminBtnRect(adminButtonRef.current?.getBoundingClientRect() ?? null);
                setShowAdminPortal(true);
              }}
              className="sm:hidden p-2 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
            >
              <LayoutDashboard className="w-4 h-4" />
            </button>
          )}
          <div className="flex items-center gap-2">
            <img src={AVATARS[userDisplayName]} alt={userDisplayName} className="w-6 h-6 rounded-full bg-muted" />
            <span className="text-xs text-muted-foreground hidden sm:inline">
              <span className="text-primary font-medium">{userDisplayName}</span>
            </span>
          </div>
          <button onClick={onLogout} className="p-2 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground">
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main content */}
      {isAdmin ? (
        <div className="flex flex-1 overflow-hidden">
          {/* Left: Admin panel — desktop only */}
          <div className="hidden sm:fixed sm:top-0 sm:left-0 sm:bottom-0 sm:flex sm:w-[242px] sm:flex-col sm:overflow-y-auto admin-panel-bg sm:border-r border-white/5 sm:z-[49998]">
            <div className="flex items-center gap-2 px-4 py-3 border-b border-white/[0.06] shrink-0">
              <div className="flex items-center justify-center w-6 h-6 rounded-lg bg-white/[0.06] shrink-0">
                <Shield className="w-3.5 h-3.5 text-foreground/50" />
              </div>
              <span className="text-[12px] font-bold text-foreground/60 tracking-wide">Admin Panel</span>
            </div>
            <div className="flex-1 overflow-y-auto">
              <AdminPortal
                isMuted={adminMuteStatus}
                onMute={handleMute} onUnmute={handleUnmute}
                onClear={handleClear} onClearImages={handleClearImages}
                onClearVideos={handleClearVideos} onClearMedia={handleClearMedia}
                onClearGames={handleClearGames} onClearFiles={handleClearFiles}
                onClearAi={handleClearAi}
                onMakeAdmin={handleMakeAdmin}
                onRemoveAdmin={handleRemoveAdmin} otherIsAdmin={otherIsAdmin}
                otherDisplayName={otherDisplayName} channelId="desktop"
              />
            </div>
          </div>
          {/* Chat */}
          <div className="flex-1 flex flex-col overflow-hidden relative z-10 min-w-0 sm:ml-[242px]">
            {chatContent}
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col overflow-hidden relative z-10">
          {chatContent}
        </div>
      )}
      <TurnProviderAdmin open={showTurnSettings} onClose={() => setShowTurnSettings(false)} adminName={userDisplayName} />
    </div>
  );
};

export default ChatBox;