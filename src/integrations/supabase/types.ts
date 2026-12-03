export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      admin_roles: {
        Row: {
          granted_at: string
          granted_by: string
          id: string
          user_name: string
        }
        Insert: {
          granted_at?: string
          granted_by: string
          id?: string
          user_name: string
        }
        Update: {
          granted_at?: string
          granted_by?: string
          id?: string
          user_name?: string
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          id: string
          key: string
          updated_at: string
          updated_by: string | null
          value: string
        }
        Insert: {
          id?: string
          key: string
          updated_at?: string
          updated_by?: string | null
          value: string
        }
        Update: {
          id?: string
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: string
        }
        Relationships: []
      }
      banned_users: {
        Row: {
          banned_at: string
          banned_by: string
          banned_user: string
          id: string
          is_banned: boolean
          reason: string | null
          unbanned_at: string | null
        }
        Insert: {
          banned_at?: string
          banned_by: string
          banned_user: string
          id?: string
          is_banned?: boolean
          reason?: string | null
          unbanned_at?: string | null
        }
        Update: {
          banned_at?: string
          banned_by?: string
          banned_user?: string
          id?: string
          is_banned?: boolean
          reason?: string | null
          unbanned_at?: string | null
        }
        Relationships: []
      }
      bot_session: {
        Row: {
          key: string
          last_admin_seen_at: string | null
          last_notified_at: string | null
          notified: boolean
          updated_at: string
        }
        Insert: {
          key: string
          last_admin_seen_at?: string | null
          last_notified_at?: string | null
          notified?: boolean
          updated_at?: string
        }
        Update: {
          key?: string
          last_admin_seen_at?: string | null
          last_notified_at?: string | null
          notified?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      effect_triggers: {
        Row: {
          created_at: string
          effect_type: string
          id: string
          trigger_value: string
          user_name: string
        }
        Insert: {
          created_at?: string
          effect_type: string
          id?: string
          trigger_value: string
          user_name: string
        }
        Update: {
          created_at?: string
          effect_type?: string
          id?: string
          trigger_value?: string
          user_name?: string
        }
        Relationships: []
      }
      game_scores: {
        Row: {
          created_at: string
          draws: number
          game_type: string
          id: string
          losses: number
          player_name: string
          updated_at: string
          wins: number
        }
        Insert: {
          created_at?: string
          draws?: number
          game_type: string
          id?: string
          losses?: number
          player_name: string
          updated_at?: string
          wins?: number
        }
        Update: {
          created_at?: string
          draws?: number
          game_type?: string
          id?: string
          losses?: number
          player_name?: string
          updated_at?: string
          wins?: number
        }
        Relationships: []
      }
      game_sessions: {
        Row: {
          created_at: string
          created_by: string
          game_type: string
          id: string
          message_id: string | null
          state: Json
          status: string
          updated_at: string
          winner: string | null
        }
        Insert: {
          created_at?: string
          created_by: string
          game_type: string
          id?: string
          message_id?: string | null
          state?: Json
          status?: string
          updated_at?: string
          winner?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          game_type?: string
          id?: string
          message_id?: string | null
          state?: Json
          status?: string
          updated_at?: string
          winner?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "game_sessions_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      message_edit_history: {
        Row: {
          edited_at: string
          edited_by: string
          id: string
          message_id: string
          old_content: string | null
        }
        Insert: {
          edited_at?: string
          edited_by: string
          id?: string
          message_id: string
          old_content?: string | null
        }
        Update: {
          edited_at?: string
          edited_by?: string
          id?: string
          message_id?: string
          old_content?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "message_edit_history_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      message_reactions: {
        Row: {
          created_at: string
          emoji: string
          id: string
          message_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          emoji: string
          id?: string
          message_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          emoji?: string
          id?: string
          message_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "message_reactions_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          content: string | null
          created_at: string
          edited_at: string | null
          file_type: string | null
          group_id: string | null
          id: string
          image_url: string | null
          is_spoiler: boolean
          is_view_once: boolean
          reply_to_id: string | null
          seen_at: string | null
          sender_id: string
          viewed_at: string | null
        }
        Insert: {
          content?: string | null
          created_at?: string
          edited_at?: string | null
          file_type?: string | null
          group_id?: string | null
          id?: string
          image_url?: string | null
          is_spoiler?: boolean
          is_view_once?: boolean
          reply_to_id?: string | null
          seen_at?: string | null
          sender_id: string
          viewed_at?: string | null
        }
        Update: {
          content?: string | null
          created_at?: string
          edited_at?: string | null
          file_type?: string | null
          group_id?: string | null
          id?: string
          image_url?: string | null
          is_spoiler?: boolean
          is_view_once?: boolean
          reply_to_id?: string | null
          seen_at?: string | null
          sender_id?: string
          viewed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "messages_reply_to_id_fkey"
            columns: ["reply_to_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      mute_status: {
        Row: {
          id: string
          is_muted: boolean
          muted_at: string
          muted_by: string
          muted_user: string
          unmuted_at: string | null
        }
        Insert: {
          id?: string
          is_muted?: boolean
          muted_at?: string
          muted_by: string
          muted_user: string
          unmuted_at?: string | null
        }
        Update: {
          id?: string
          is_muted?: boolean
          muted_at?: string
          muted_by?: string
          muted_user?: string
          unmuted_at?: string | null
        }
        Relationships: []
      }
      starred_media: {
        Row: {
          id: string
          preview_url: string
          starred_at: string
          title: string
          type: string
          url: string
          user_id: string
        }
        Insert: {
          id?: string
          preview_url: string
          starred_at?: string
          title?: string
          type: string
          url: string
          user_id: string
        }
        Update: {
          id?: string
          preview_url?: string
          starred_at?: string
          title?: string
          type?: string
          url?: string
          user_id?: string
        }
        Relationships: []
      }
      user_notify_prefs: {
        Row: {
          enabled: boolean
          shared_secret: string | null
          tg_webhook_url: string | null
          updated_at: string
          user_name: string
        }
        Insert: {
          enabled?: boolean
          shared_secret?: string | null
          tg_webhook_url?: string | null
          updated_at?: string
          user_name: string
        }
        Update: {
          enabled?: boolean
          shared_secret?: string | null
          tg_webhook_url?: string | null
          updated_at?: string
          user_name?: string
        }
        Relationships: []
      }
      user_presence: {
        Row: {
          id: string
          is_online: boolean
          last_seen_at: string
          user_name: string
        }
        Insert: {
          id?: string
          is_online?: boolean
          last_seen_at?: string
          user_name: string
        }
        Update: {
          id?: string
          is_online?: boolean
          last_seen_at?: string
          user_name?: string
        }
        Relationships: []
      }
      user_read_state: {
        Row: {
          last_read_at: string
          updated_at: string
          user_name: string
        }
        Insert: {
          last_read_at?: string
          updated_at?: string
          user_name: string
        }
        Update: {
          last_read_at?: string
          updated_at?: string
          user_name?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      current_display_name: { Args: never; Returns: string }
      is_admin: { Args: never; Returns: boolean }
      mark_messages_seen: {
        Args: { message_ids: string[] }
        Returns: undefined
      }
      record_game_result: {
        Args: { p_game_type: string; p_player: string; p_result: string }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
