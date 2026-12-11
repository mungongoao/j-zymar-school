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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      faltas_alunos: {
        Row: {
          faltas: number
          id: string
          student_id: number
          trimestre: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          faltas?: number
          id?: string
          student_id: number
          trimestre: number
          updated_at?: string
        }
        Update: {
          faltas?: number
          id?: string
          student_id?: number
          trimestre?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "faltas_alunos_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      grades: {
        Row: {
          exame_escrito: number | null
          exame_oral: number | null
          faltas: number
          id: string
          mac: number | null
          npt: number | null
          qualitativo: string | null
          student_id: number
          subject_id: string
          trimestre: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          exame_escrito?: number | null
          exame_oral?: number | null
          faltas?: number
          id?: string
          mac?: number | null
          npt?: number | null
          qualitativo?: string | null
          student_id: number
          subject_id: string
          trimestre: number
          updated_at?: string
        }
        Update: {
          exame_escrito?: number | null
          exame_oral?: number | null
          faltas?: number
          id?: string
          mac?: number | null
          npt?: number | null
          qualitativo?: string | null
          student_id?: number
          subject_id?: string
          trimestre?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "grades_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grades_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      guardian_students: {
        Row: {
          created_at: string
          guardian_id: string
          id: string
          student_id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          guardian_id: string
          id?: string
          student_id: number
        }
        Update: {
          created_at?: string
          guardian_id?: string
          id?: string
          student_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "guardian_students_guardian_id_fkey"
            columns: ["guardian_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guardian_students_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      institution_settings: {
        Row: {
          ano_lectivo: string
          boletim_coord_manha: string
          boletim_coord_tarde: string
          cor_fundo: string
          cor_paginas: string
          cor_texto: string
          direccao_municipal: string
          id: number
          logo_url: string | null
          ministerio: string
          nome_escola: string
          pauta_direccao: string
          pauta_pedagogico: string
          republica: string
        }
        ComputedFields: never
        Insert: {
          ano_lectivo?: string
          boletim_coord_manha?: string
          boletim_coord_tarde?: string
          cor_fundo?: string
          cor_paginas?: string
          cor_texto?: string
          direccao_municipal?: string
          id?: number
          logo_url?: string | null
          ministerio?: string
          nome_escola?: string
          pauta_direccao?: string
          pauta_pedagogico?: string
          republica?: string
        }
        Update: {
          ano_lectivo?: string
          boletim_coord_manha?: string
          boletim_coord_tarde?: string
          cor_fundo?: string
          cor_paginas?: string
          cor_texto?: string
          direccao_municipal?: string
          id?: number
          logo_url?: string | null
          ministerio?: string
          nome_escola?: string
          pauta_direccao?: string
          pauta_pedagogico?: string
          republica?: string
        }
        Relationships: []
      }
      password_recovery_requests: {
        Row: {
          created_at: string
          handled_at: string | null
          handled_by: string | null
          id: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          account_code: string
          cargo_pretendido: string
          created_at: string
          deleted_at: string | null
          email: string | null
          genero: string | null
          id: string
          must_change_password: boolean
          nome: string
          status: string
          telefone: string | null
          telefone_status: string
          telefone_validado_em: string | null
          telefone_validado_por: string | null
        }
        ComputedFields: never
        Insert: {
          account_code?: string
          cargo_pretendido?: string
          created_at?: string
          deleted_at?: string | null
          email?: string | null
          genero?: string | null
          id: string
          must_change_password?: boolean
          nome?: string
          status?: string
          telefone?: string | null
          telefone_status?: string
          telefone_validado_em?: string | null
          telefone_validado_por?: string | null
        }
        Update: {
          account_code?: string
          cargo_pretendido?: string
          created_at?: string
          deleted_at?: string | null
          email?: string | null
          genero?: string | null
          id?: string
          must_change_password?: boolean
          nome?: string
          status?: string
          telefone?: string | null
          telefone_status?: string
          telefone_validado_em?: string | null
          telefone_validado_por?: string | null
        }
        Relationships: []
      }
      students: {
        Row: {
          bi: string
          classe: string
          created_at: string
          deleted_at: string | null
          estado: string
          genero: string
          id: number
          idade: number | null
          nome: string
          telefone: string
          turma: string
        }
        ComputedFields: never
        Insert: {
          bi?: string
          classe: string
          created_at?: string
          deleted_at?: string | null
          estado?: string
          genero: string
          id?: never
          idade?: number | null
          nome: string
          telefone?: string
          turma?: string
        }
        Update: {
          bi?: string
          classe?: string
          created_at?: string
          deleted_at?: string | null
          estado?: string
          genero?: string
          id?: never
          idade?: number | null
          nome?: string
          telefone?: string
          turma?: string
        }
        Relationships: []
      }
      subjects: {
        Row: {
          classe: string
          created_at: string
          extra: boolean
          id: string
          nome: string
          ordem: number
        }
        ComputedFields: never
        Insert: {
          classe: string
          created_at?: string
          extra?: boolean
          id?: string
          nome: string
          ordem?: number
        }
        Update: {
          classe?: string
          created_at?: string
          extra?: boolean
          id?: string
          nome?: string
          ordem?: number
        }
        Relationships: []
      }
      teacher_access_control: {
        Row: {
          allowed_weekdays: number[]
          enabled: boolean
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          allowed_weekdays?: number[]
          enabled?: boolean
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          allowed_weekdays?: number[]
          enabled?: boolean
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "teacher_access_control_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teacher_access_control_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      teacher_assignments: {
        Row: {
          id: string
          subject_id: string
          turmas: string[]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          subject_id: string
          turmas?: string[]
          user_id: string
        }
        Update: {
          id?: string
          subject_id?: string
          turmas?: string[]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "teacher_assignments_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      teacher_daily_usage: {
        Row: {
          last_heartbeat_at: string | null
          session_active: boolean
          updated_at: string
          usage_date: string
          used_seconds: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          last_heartbeat_at?: string | null
          session_active?: boolean
          updated_at?: string
          usage_date: string
          used_seconds?: number
          user_id: string
        }
        Update: {
          last_heartbeat_at?: string | null
          session_active?: boolean
          updated_at?: string
          usage_date?: string
          used_seconds?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "teacher_daily_usage_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      can_edit_grade: {
        Args: { _subject: string; _user_id: string }
        Returns: boolean
      }
      can_grade: { Args: { _subject: string; _uid: string }; Returns: boolean }
      can_grade_student: {
        Args: { _student: number; _subject: string; _uid: string }
        Returns: boolean
      }
      can_view_grade: {
        Args: { _student: number; _subject: string; _uid: string }
        Returns: boolean
      }
      can_view_student: {
        Args: { _student: number; _uid: string }
        Returns: boolean
      }
      can_view_subject: {
        Args: { _subject: string; _user_id: string }
        Returns: boolean
      }
      credenciar_usuario: {
        Args: { _role: Database["public"]["Enums"]["app_role"]; _uid: string }
        Returns: undefined
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_approved: { Args: { _user_id: string }; Returns: boolean }
      is_coordinator: { Args: { _user_id: string }; Returns: boolean }
      is_guardian_of: {
        Args: { _student_id: number; _user_id: string }
        Returns: boolean
      }
      is_staff: { Args: { _user_id: string }; Returns: boolean }
      purgar_lixo_expirado: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      restaurar_utilizador: { Args: { _uid: string }; Returns: undefined }
      revogar_usuario: { Args: { _uid: string }; Returns: undefined }
      set_all_teachers_access: { Args: { _enabled: boolean }; Returns: number }
      set_own_gender: { Args: { _genero: string }; Returns: undefined }
      set_teacher_access: {
        Args: { _allowed_weekdays?: number[]; _enabled: boolean; _uid: string }
        Returns: undefined
      }
      staff_teacher_statistics: {
        Args: Record<PropertyKey, never>
        Returns: {
          genero: string
          subject_id: string
          user_id: string
        }[]
      }
      teacher_daily_limit_seconds: { Args: { _at?: string }; Returns: number }
      teacher_usage_heartbeat: {
        Args: Record<PropertyKey, never>
        Returns: {
          allowed_weekdays: number[]
          enabled: boolean
          limit_seconds: number
          remaining_seconds: number
          session_active: boolean
          usage_date: string
          used_seconds: number
        }[]
      }
      teacher_usage_pause: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      teacher_usage_start: {
        Args: Record<PropertyKey, never>
        Returns: {
          allowed_weekdays: number[]
          enabled: boolean
          limit_seconds: number
          remaining_seconds: number
          session_active: boolean
          usage_date: string
          used_seconds: number
        }[]
      }
      teacher_usage_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          allowed_weekdays: number[]
          enabled: boolean
          limit_seconds: number
          remaining_seconds: number
          session_active: boolean
          usage_date: string
          used_seconds: number
        }[]
      }
      validar_telefone_utilizador: {
        Args: { p_user_id: string }
        Returns: boolean
      }
    }
    Enums: {
      app_role:
        | "admin"
        | "pedagogico"
        | "coordenador"
        | "professor"
        | "encarregado"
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
      app_role: [
        "admin",
        "pedagogico",
        "coordenador",
        "professor",
        "encarregado",
      ],
    },
  },
} as const
