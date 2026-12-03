import type { Database as DB } from "@/integrations/supabase/types";

export type Message = DB["public"]["Tables"]["messages"]["Row"];
export type Reaction = DB["public"]["Tables"]["message_reactions"]["Row"];

export interface MessageRow {
  content: string | null;
  file_type: string | null;
  image_url: string | null;
}

export interface MessageUpdate {
  seen_at?: string;
  content?: string | null;
  edited_at?: string;
  sender_id?: string;
  image_url?: string | null;
  reply_to_id?: string | null;
  file_type?: string | null;
}

export interface MessageInsert {
  sender_id: string;
  content?: string | null;
  image_url?: string | null;
  reply_to_id?: string | null;
  file_type?: string | null;
}

export interface ChatBoxProps {
  userId: string;
  userDisplayName: string;
  onLogout: () => void;
  onBanned?: (info: { reason?: string; banned_by?: string }) => void;
}

export interface GameSession {
  id: string;
  message_id: string;
  game_type: "rps" | "ttt" | "chess";
  created_by: string;
  state: Record<string, unknown>;
  status: "waiting" | "active" | "finished";
  winner: string | null;
  created_at: string;
  updated_at: string;
}

export interface GameScore {
  id: string;
  player_name: string;
  game_type: string;
  wins: number;
  losses: number;
  draws: number;
}

export interface EditHistory {
  id: string;
  message_id: string;
  old_content: string | null;
  edited_by: string;
  edited_at: string;
}

export interface ReplyPreview {
  name: string;
  content: string | null;
  hasImage: boolean;
  isInvisible: boolean;
  imageUrl?: string | null;
  fileType?: string | null;
}
