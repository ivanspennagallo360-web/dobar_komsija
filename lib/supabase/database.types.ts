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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      client_absences: {
        Row: {
          client_id: string
          created_at: string
          created_by: string | null
          end_date: string
          id: string
          note: string | null
          start_date: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          created_by?: string | null
          end_date: string
          id?: string
          note?: string | null
          start_date: string
          updated_at?: string
        }
        Update: {
          client_id?: string
          created_at?: string
          created_by?: string | null
          end_date?: string
          id?: string
          note?: string | null
          start_date?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_absences_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_schedules: {
        Row: {
          anchor_date: string | null
          client_id: string
          created_at: string
          id: string
          interval_days: number | null
          is_active: boolean
          recurrence_type: Database["public"]["Enums"]["recurrence_type"]
          service_type_id: string
          updated_at: string
          weekdays: number[] | null
        }
        ComputedFields: never
        Insert: {
          anchor_date?: string | null
          client_id: string
          created_at?: string
          id?: string
          interval_days?: number | null
          is_active?: boolean
          recurrence_type: Database["public"]["Enums"]["recurrence_type"]
          service_type_id: string
          updated_at?: string
          weekdays?: number[] | null
        }
        Update: {
          anchor_date?: string | null
          client_id?: string
          created_at?: string
          id?: string
          interval_days?: number | null
          is_active?: boolean
          recurrence_type?: Database["public"]["Enums"]["recurrence_type"]
          service_type_id?: string
          updated_at?: string
          weekdays?: number[] | null
        }
        Relationships: [
          {
            foreignKeyName: "client_schedules_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_schedules_service_type_id_fkey"
            columns: ["service_type_id"]
            isOneToOne: false
            referencedRelation: "service_types"
            referencedColumns: ["id"]
          },
        ]
      }
      clients: {
        Row: {
          address: string
          apartment_number: string | null
          archived_at: string | null
          building_type: Database["public"]["Enums"]["building_type"]
          client_type: Database["public"]["Enums"]["client_type"]
          company_name: string | null
          created_at: string
          created_by: string | null
          entrance: string | null
          entry_code: string | null
          floor: string | null
          full_name: string
          id: string
          latitude: number | null
          location_accuracy:
            | Database["public"]["Enums"]["location_accuracy"]
            | null
          longitude: number | null
          notes: string | null
          phone: string | null
          settlement: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address: string
          apartment_number?: string | null
          archived_at?: string | null
          building_type?: Database["public"]["Enums"]["building_type"]
          client_type?: Database["public"]["Enums"]["client_type"]
          company_name?: string | null
          created_at?: string
          created_by?: string | null
          entrance?: string | null
          entry_code?: string | null
          floor?: string | null
          full_name: string
          id?: string
          latitude?: number | null
          location_accuracy?:
            | Database["public"]["Enums"]["location_accuracy"]
            | null
          longitude?: number | null
          notes?: string | null
          phone?: string | null
          settlement?: string
          updated_at?: string
        }
        Update: {
          address?: string
          apartment_number?: string | null
          archived_at?: string | null
          building_type?: Database["public"]["Enums"]["building_type"]
          client_type?: Database["public"]["Enums"]["client_type"]
          company_name?: string | null
          created_at?: string
          created_by?: string | null
          entrance?: string | null
          entry_code?: string | null
          floor?: string | null
          full_name?: string
          id?: string
          latitude?: number | null
          location_accuracy?:
            | Database["public"]["Enums"]["location_accuracy"]
            | null
          longitude?: number | null
          notes?: string | null
          phone?: string | null
          settlement?: string
          updated_at?: string
        }
        Relationships: []
      }
      pickups: {
        Row: {
          cancel_reason: Database["public"]["Enums"]["cancel_reason"] | null
          client_id: string
          completed_at: string | null
          completed_by: string | null
          created_at: string
          id: string
          merged_into_id: string | null
          notes: string | null
          planned_date: string
          reminded_at: string | null
          route_position: number | null
          schedule_id: string | null
          scheduled_date: string
          service_type_id: string
          skip_note: string | null
          skip_reason: Database["public"]["Enums"]["skip_reason"] | null
          source: Database["public"]["Enums"]["pickup_source"]
          status: Database["public"]["Enums"]["pickup_status"]
          status_changed_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cancel_reason?: Database["public"]["Enums"]["cancel_reason"] | null
          client_id: string
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          id?: string
          merged_into_id?: string | null
          notes?: string | null
          planned_date: string
          reminded_at?: string | null
          route_position?: number | null
          schedule_id?: string | null
          scheduled_date: string
          service_type_id: string
          skip_note?: string | null
          skip_reason?: Database["public"]["Enums"]["skip_reason"] | null
          source: Database["public"]["Enums"]["pickup_source"]
          status?: Database["public"]["Enums"]["pickup_status"]
          status_changed_at?: string | null
          updated_at?: string
        }
        Update: {
          cancel_reason?: Database["public"]["Enums"]["cancel_reason"] | null
          client_id?: string
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          id?: string
          merged_into_id?: string | null
          notes?: string | null
          planned_date?: string
          reminded_at?: string | null
          route_position?: number | null
          schedule_id?: string | null
          scheduled_date?: string
          service_type_id?: string
          skip_note?: string | null
          skip_reason?: Database["public"]["Enums"]["skip_reason"] | null
          source?: Database["public"]["Enums"]["pickup_source"]
          status?: Database["public"]["Enums"]["pickup_status"]
          status_changed_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pickups_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pickups_merged_into_id_fkey"
            columns: ["merged_into_id"]
            isOneToOne: false
            referencedRelation: "pickups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pickups_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "client_schedules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pickups_service_type_id_fkey"
            columns: ["service_type_id"]
            isOneToOne: false
            referencedRelation: "service_types"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          full_name: string | null
          id: string
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          full_name?: string | null
          id: string
          phone?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          full_name?: string | null
          id?: string
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          last_success_at: string | null
          p256dh: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          last_success_at?: string | null
          p256dh: string
          user_agent?: string | null
          user_id?: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          last_success_at?: string | null
          p256dh?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      route_days: {
        Row: {
          created_at: string
          day: string
          optimized_at: string | null
          ordered_at: string | null
          prepared_at: string | null
          routing_source: string | null
          start_latitude: number | null
          start_longitude: number | null
          start_source: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day: string
          optimized_at?: string | null
          ordered_at?: string | null
          prepared_at?: string | null
          routing_source?: string | null
          start_latitude?: number | null
          start_longitude?: number | null
          start_source?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          day?: string
          optimized_at?: string | null
          ordered_at?: string | null
          prepared_at?: string | null
          routing_source?: string | null
          start_latitude?: number | null
          start_longitude?: number | null
          start_source?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      service_types: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      add_client_absence: {
        Args: {
          p_client_id: string
          p_end: string
          p_note?: string
          p_start: string
        }
        Returns: string
      }
      apply_pickup_status: {
        Args: {
          p_id: string
          p_marked_at?: string
          p_skip_note?: string
          p_skip_reason?: Database["public"]["Enums"]["skip_reason"]
          p_status: Database["public"]["Enums"]["pickup_status"]
        }
        Returns: undefined
      }
      archive_client: { Args: { p_id: string }; Returns: number }
      belgrade_today: { Args: Record<PropertyKey, never>; Returns: string }
      calendar_day: {
        Args: { p_day: string }
        Returns: {
          absent: boolean
          address: string
          archived: boolean
          cancel_reason: Database["public"]["Enums"]["cancel_reason"]
          client_id: string
          client_type: Database["public"]["Enums"]["client_type"]
          company_name: string
          completed_at: string
          full_name: string
          notes: string
          pickup_id: string
          schedule_id: string
          service_type_id: string
          service_type_name: string
          settlement: string
          skip_note: string
          skip_reason: Database["public"]["Enums"]["skip_reason"]
          source: Database["public"]["Enums"]["pickup_source"]
          status: string
        }[]
      }
      calendar_month: {
        Args: { p_month: string }
        Returns: {
          cancelled: number
          clients: number
          day: string
          done: number
          one_offs: number
          pending: number
          skipped: number
        }[]
      }
      cancel_occurrence: {
        Args: { p_day: string; p_schedule_id: string }
        Returns: string
      }
      cancel_one_off: { Args: { p_id: string }; Returns: undefined }
      claim_due_reminders: {
        Args: { p_day: string }
        Returns: {
          client_id: string
          pickup_id: string
          service_type_id: string
        }[]
      }
      client_pickup_totals: {
        Args: Record<PropertyKey, never>
        Returns: {
          address: string
          archived: boolean
          cancelled: number
          client_id: string
          client_type: Database["public"]["Enums"]["client_type"]
          company_name: string
          full_name: string
          last_picked_up: string
          month_picked_up: number
          no_garbage: number
          settlement: string
          skipped: number
          total_picked_up: number
        }[]
      }
      end_client_absence: { Args: { p_id: string }; Returns: undefined }
      monthly_report: {
        Args: { p_month: string }
        Returns: {
          address: string
          cancelled: number
          client_id: string
          client_type: Database["public"]["Enums"]["client_type"]
          company_name: string
          full_name: string
          no_garbage: number
          picked_up: number
          service_type_id: string
          service_type_name: string
          service_type_sort: number
          settlement: string
          skipped: number
        }[]
      }
      move_service_type: {
        Args: { p_direction: string; p_id: string }
        Returns: undefined
      }
      pickup_stats: {
        Args: { p_bucket: string; p_from: string; p_to: string }
        Returns: {
          absent: number
          cancelled_client: number
          no_garbage: number
          period_start: string
          picked_up: number
          skipped: number
        }[]
      }
      pickup_stats_by_type: {
        Args: { p_from: string; p_to: string }
        Returns: {
          is_active: boolean
          picked_up: number
          service_type_id: string
          service_type_name: string
        }[]
      }
      prepare_today: { Args: Record<PropertyKey, never>; Returns: Json }
      release_merged: {
        Args: {
          p_day: string
          p_id: string
          p_merged_on?: string
          p_position: number
        }
        Returns: string
      }
      reschedule_one_off: {
        Args: { p_date: string; p_id: string }
        Returns: undefined
      }
      restore_occurrence: { Args: { p_id: string }; Returns: undefined }
      save_client: {
        Args: { p_client: Json; p_schedule?: Json }
        Returns: string
      }
      save_optimized_route: {
        Args: {
          p_auto?: boolean
          p_ids: string[]
          p_routing_source?: string
          p_start_lat: number
          p_start_lng: number
          p_start_source: string
        }
        Returns: boolean
      }
      save_push_subscription: {
        Args: {
          p_auth: string
          p_endpoint: string
          p_p256dh: string
          p_user_agent?: string
        }
        Returns: string
      }
      schedule_occurrences: {
        Args: { p_from: string; p_to: string }
        Returns: {
          client_id: string
          day: string
          schedule_id: string
          service_type_id: string
        }[]
      }
      schedule_one_off: {
        Args: {
          p_client_id: string
          p_date: string
          p_notes?: string
          p_service_type_id: string
        }
        Returns: string
      }
      schedule_one_off_new_client: {
        Args: {
          p_client: Json
          p_date: string
          p_notes?: string
          p_service_type_id: string
        }
        Returns: Json
      }
      set_pickup_status: {
        Args: {
          p_id: string
          p_skip_note?: string
          p_skip_reason?: Database["public"]["Enums"]["skip_reason"]
          p_status: Database["public"]["Enums"]["pickup_status"]
        }
        Returns: undefined
      }
      set_route_order: { Args: { p_ids: string[] }; Returns: undefined }
    }
    Enums: {
      building_type: "house" | "apartment_building"
      cancel_reason: "client" | "one_off" | "archived" | "absence"
      client_type: "household" | "business"
      location_accuracy: "exact" | "approximate" | "manual"
      pickup_source: "recurring" | "one_off"
      pickup_status:
        | "pending"
        | "picked_up"
        | "skipped"
        | "no_garbage"
        | "cancelled"
        | "merged"
      recurrence_type: "weekly" | "interval"
      skip_reason: "gate_locked" | "nobody_home" | "no_access" | "other"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      building_type: ["house", "apartment_building"],
      cancel_reason: ["client", "one_off", "archived", "absence"],
      client_type: ["household", "business"],
      location_accuracy: ["exact", "approximate", "manual"],
      pickup_source: ["recurring", "one_off"],
      pickup_status: [
        "pending",
        "picked_up",
        "skipped",
        "no_garbage",
        "cancelled",
        "merged",
      ],
      recurrence_type: ["weekly", "interval"],
      skip_reason: ["gate_locked", "nobody_home", "no_access", "other"],
    },
  },
} as const
