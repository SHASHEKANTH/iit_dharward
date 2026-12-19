// Generated from the hi-skill-dev schema (Supabase type generator), 20 Dec 2026.
// Regenerate after every migration instead of editing by hand. Tables added in M1 and M2
// were added by hand from information_schema and checked against it.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      ai_tasks: {
        Row: {
          id: string
          type: string
          status: string
          subject_type: string
          subject_id: string
          owner_id: string | null
          dedupe_key: string
          needs_ai: boolean
          attempts: number
          max_attempts: number
          run_after: string
          heartbeat_at: string | null
          locked_by: string | null
          stage: string | null
          progress: number
          error: string | null
          provider_meta: Json
          created_at: string
          updated_at: string
          completed_at: string | null
        }
        Insert: { [_ in never]: never }
        Update: { [_ in never]: never }
        Relationships: []
      }
      ai_task_events: {
        Row: {
          id: number
          task_id: string
          at: string
          status: string
          stage: string | null
          progress: number | null
          message: string | null
        }
        Insert: { [_ in never]: never }
        Update: { [_ in never]: never }
        Relationships: [
          {
            foreignKeyName: "ai_task_events_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "ai_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      project_extractions: {
        Row: {
          project_id: string
          student_id: string
          task_id: string | null
          repository_url: string | null
          commit_sha: string | null
          files_read: number
          chunks: number
          chars: number
          skipped: Json
          signals: Json
          extracted_at: string
        }
        Insert: { [_ in never]: never }
        Update: { [_ in never]: never }
        Relationships: []
      }
      evidence_chunks: {
        Row: {
          id: string
          project_id: string
          student_id: string
          file_id: string | null
          source_kind: string
          path: string
          commit_sha: string | null
          page: number | null
          line_start: number | null
          line_end: number | null
          method: string
          content: string
          is_contribution: boolean
          created_at: string
        }
        Insert: { [_ in never]: never }
        Update: { [_ in never]: never }
        Relationships: []
      }
      project_analyses: {
        Row: {
          project_id: string
          student_id: string
          task_id: string | null
          summary: string
          limitations: string[]
          model_ref: Json
          prompt_version: string
          created_at: string
        }
        Insert: { [_ in never]: never }
        Update: { [_ in never]: never }
        Relationships: []
      }
      evidence_findings: {
        Row: {
          id: string
          student_id: string
          project_id: string | null
          skill_id: string | null
          aspect: string
          kind: string
          statement: string
          explanation: string
          suggested_level: number | null
          confidence: string
          confidence_reason: string | null
          limitation: string | null
          source_refs: Json
          produced_by: string
          model_ref: Json | null
          task_id: string | null
          status: string
          created_at: string
        }
        Insert: { [_ in never]: never }
        Update: { [_ in never]: never }
        Relationships: [
          {
            foreignKeyName: "evidence_findings_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evidence_findings_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      application_events: {
        Row: {
          actor_id: string | null
          application_id: string
          at: string
          id: number
          reason: string | null
          stage: Database["public"]["Enums"]["application_stage"]
        }
        Insert: {
          actor_id?: string | null
          application_id: string
          at?: string
          id?: never
          reason?: string | null
          stage: Database["public"]["Enums"]["application_stage"]
        }
        Update: {
          actor_id?: string | null
          application_id?: string
          at?: string
          id?: never
          reason?: string | null
          stage?: Database["public"]["Enums"]["application_stage"]
        }
        Relationships: [
          {
            foreignKeyName: "application_events_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "job_applications"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          actor_role: Database["public"]["Enums"]["user_role"] | null
          after: Json | null
          at: string
          before: Json | null
          id: number
          reason: string | null
          request_id: string | null
          subject_id: string | null
          subject_type: string | null
        }
        Insert: {
          action: string
          actor_id?: string | null
          actor_role?: Database["public"]["Enums"]["user_role"] | null
          after?: Json | null
          at?: string
          before?: Json | null
          id?: never
          reason?: string | null
          request_id?: string | null
          subject_id?: string | null
          subject_type?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_role?: Database["public"]["Enums"]["user_role"] | null
          after?: Json | null
          at?: string
          before?: Json | null
          id?: never
          reason?: string | null
          request_id?: string | null
          subject_id?: string | null
          subject_type?: string | null
        }
        Relationships: []
      }
      companies: {
        Row: {
          created_at: string
          created_by: string | null
          data_origin: Database["public"]["Enums"]["data_origin"]
          description: string | null
          id: string
          location: string | null
          name: string
          status: string
          updated_at: string
          verified_at: string | null
          verified_by: string | null
          website: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          data_origin?: Database["public"]["Enums"]["data_origin"]
          description?: string | null
          id?: string
          location?: string | null
          name: string
          status?: string
          updated_at?: string
          verified_at?: string | null
          verified_by?: string | null
          website?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          data_origin?: Database["public"]["Enums"]["data_origin"]
          description?: string | null
          id?: string
          location?: string | null
          name?: string
          status?: string
          updated_at?: string
          verified_at?: string | null
          verified_by?: string | null
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "companies_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "companies_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      job_applications: {
        Row: {
          cover_note: string | null
          id: string
          job_id: string
          shared: Json
          stage: Database["public"]["Enums"]["application_stage"]
          stage_reason: string | null
          student_id: string
          submitted_at: string
          updated_at: string
        }
        Insert: {
          cover_note?: string | null
          id?: string
          job_id: string
          shared?: Json
          stage?: Database["public"]["Enums"]["application_stage"]
          stage_reason?: string | null
          student_id: string
          submitted_at?: string
          updated_at?: string
        }
        Update: {
          cover_note?: string | null
          id?: string
          job_id?: string
          shared?: Json
          stage?: Database["public"]["Enums"]["application_stage"]
          stage_reason?: string | null
          student_id?: string
          submitted_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_applications_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_applications_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      job_skills: {
        Row: {
          job_id: string
          min_level: number
          requirement: string
          skill_id: string
        }
        Insert: {
          job_id: string
          min_level?: number
          requirement?: string
          skill_id: string
        }
        Update: {
          job_id?: string
          min_level?: number
          requirement?: string
          skill_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_skills_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_skills_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
        ]
      }
      jobs: {
        Row: {
          closed_reason: string | null
          closes_at: string | null
          company_id: string
          created_at: string
          created_by: string | null
          data_origin: Database["public"]["Enums"]["data_origin"]
          description: string
          experience: string
          id: string
          location: string
          published_at: string | null
          salary_max: number | null
          salary_min: number | null
          status: Database["public"]["Enums"]["job_status"]
          title: string
          updated_at: string
          work_mode: Database["public"]["Enums"]["work_mode"]
        }
        Insert: {
          closed_reason?: string | null
          closes_at?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          data_origin?: Database["public"]["Enums"]["data_origin"]
          description: string
          experience?: string
          id?: string
          location: string
          published_at?: string | null
          salary_max?: number | null
          salary_min?: number | null
          status?: Database["public"]["Enums"]["job_status"]
          title: string
          updated_at?: string
          work_mode: Database["public"]["Enums"]["work_mode"]
        }
        Update: {
          closed_reason?: string | null
          closes_at?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          data_origin?: Database["public"]["Enums"]["data_origin"]
          description?: string
          experience?: string
          id?: string
          location?: string
          published_at?: string | null
          salary_max?: number | null
          salary_min?: number | null
          status?: Database["public"]["Enums"]["job_status"]
          title?: string
          updated_at?: string
          work_mode?: Database["public"]["Enums"]["work_mode"]
        }
        Relationships: [
          {
            foreignKeyName: "jobs_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "jobs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      project_files: {
        Row: {
          bytes: number
          created_at: string
          file_name: string
          id: string
          is_contribution: boolean
          mime: string | null
          project_id: string
          storage_key: string
          student_id: string
        }
        Insert: {
          bytes: number
          created_at?: string
          file_name: string
          id?: string
          is_contribution?: boolean
          mime?: string | null
          project_id: string
          storage_key: string
          student_id: string
        }
        Update: {
          bytes?: number
          created_at?: string
          file_name?: string
          id?: string
          is_contribution?: boolean
          mime?: string | null
          project_id?: string
          storage_key?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_files_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_files_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_skills: {
        Row: {
          project_id: string
          skill_id: string
        }
        Insert: {
          project_id: string
          skill_id: string
        }
        Update: {
          project_id?: string
          skill_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_skills_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_skills_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          live_url: string | null
          technologies: string[]
          version: number
          previous_version_id: string | null
          analysis_status: string
          created_at: string
          id: string
          personal_contribution: string | null
          problem: string | null
          repository_url: string | null
          status: string
          student_id: string
          submitted_at: string | null
          team_size: number | null
          title: string
          updated_at: string
        }
        Insert: {
          live_url?: string | null
          technologies?: string[]
          version?: number
          previous_version_id?: string | null
          analysis_status?: string
          created_at?: string
          id?: string
          personal_contribution?: string | null
          problem?: string | null
          repository_url?: string | null
          status?: string
          student_id: string
          submitted_at?: string | null
          team_size?: number | null
          title: string
          updated_at?: string
        }
        Update: {
          live_url?: string | null
          technologies?: string[]
          version?: number
          previous_version_id?: string | null
          analysis_status?: string
          created_at?: string
          id?: string
          personal_contribution?: string | null
          problem?: string | null
          repository_url?: string | null
          status?: string
          student_id?: string
          submitted_at?: string | null
          team_size?: number | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "projects_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      recruiter_accounts: {
        Row: {
          created_at: string
          created_by: string | null
          user_id: string
          username: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          user_id: string
          username: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          user_id?: string
          username?: string
        }
        Relationships: [
          {
            foreignKeyName: "recruiter_accounts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recruiter_accounts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      recruiter_profiles: {
        Row: {
          company_id: string
          created_at: string
          full_name: string
          job_title: string | null
          user_id: string
        }
        Insert: {
          company_id: string
          created_at?: string
          full_name: string
          job_title?: string | null
          user_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          full_name?: string
          job_title?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recruiter_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recruiter_profiles_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      skill_aliases: {
        Row: {
          alias: string
          skill_id: string
        }
        Insert: {
          alias: string
          skill_id: string
        }
        Update: {
          alias?: string
          skill_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "skill_aliases_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
        ]
      }
      skill_prerequisites: {
        Row: {
          prerequisite_id: string
          skill_id: string
        }
        Insert: {
          prerequisite_id: string
          skill_id: string
        }
        Update: {
          prerequisite_id?: string
          skill_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "skill_prerequisites_prerequisite_id_fkey"
            columns: ["prerequisite_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "skill_prerequisites_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
        ]
      }
      skill_categories: {
        Row: {
          name: string
          description: string | null
          sort_order: number
          created_at: string
        }
        Insert: {
          name: string
          description?: string | null
          sort_order?: number
          created_at?: string
        }
        Update: {
          name?: string
          description?: string | null
          sort_order?: number
          created_at?: string
        }
        Relationships: []
      }
      skills: {
        Row: {
          category: string
          code: string | null
          created_at: string
          id: string
          name: string
          status: string
        }
        Insert: {
          category: string
          code?: string | null
          created_at?: string
          id?: string
          name: string
          status?: string
        }
        Update: {
          category?: string
          code?: string | null
          created_at?: string
          id?: string
          name?: string
          status?: string
        }
        Relationships: []
      }
      student_profiles: {
        Row: {
          college: string | null
          course: string | null
          specialisation: string | null
          graduation_year: number | null
          experience: string | null
          github_url: string | null
          portfolio_url: string | null
          preferred_locations: string[]
          preferred_work_modes: Database["public"]["Enums"]["work_mode"][]
          employment_types: string[]
          available_from: string | null
          open_to_relocation: boolean
          about: string | null
          created_at: string
          discoverable: boolean
          discoverable_since: string | null
          education: string | null
          location: string | null
          preferred_language: string
          target_role: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          college?: string | null
          course?: string | null
          specialisation?: string | null
          graduation_year?: number | null
          experience?: string | null
          github_url?: string | null
          portfolio_url?: string | null
          preferred_locations?: string[]
          preferred_work_modes?: Database["public"]["Enums"]["work_mode"][]
          employment_types?: string[]
          available_from?: string | null
          open_to_relocation?: boolean
          about?: string | null
          created_at?: string
          discoverable?: boolean
          discoverable_since?: string | null
          education?: string | null
          location?: string | null
          preferred_language?: string
          target_role?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          college?: string | null
          course?: string | null
          specialisation?: string | null
          graduation_year?: number | null
          experience?: string | null
          github_url?: string | null
          portfolio_url?: string | null
          preferred_locations?: string[]
          preferred_work_modes?: Database["public"]["Enums"]["work_mode"][]
          employment_types?: string[]
          available_from?: string | null
          open_to_relocation?: boolean
          about?: string | null
          created_at?: string
          discoverable?: boolean
          discoverable_since?: string | null
          education?: string | null
          location?: string | null
          preferred_language?: string
          target_role?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      student_documents: {
        Row: {
          id: string
          student_id: string
          kind: string
          title: string
          issuer: string | null
          issued_on: string | null
          skill_id: string | null
          file_name: string
          storage_key: string
          bytes: number
          mime: string | null
          created_at: string
        }
        Insert: {
          id?: string
          student_id: string
          kind: string
          title: string
          issuer?: string | null
          issued_on?: string | null
          skill_id?: string | null
          file_name: string
          storage_key: string
          bytes: number
          mime?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          student_id?: string
          kind?: string
          title?: string
          issuer?: string | null
          issued_on?: string | null
          skill_id?: string | null
          file_name?: string
          storage_key?: string
          bytes?: number
          mime?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_documents_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
        ]
      }
      student_skill_events: {
        Row: {
          id: number
          student_id: string
          skill_id: string
          at: string
          kind: string
          claimed_level: number | null
          evidence_level: number | null
          state_labels: string[] | null
          note: string | null
        }
        Insert: {
          id?: number
          student_id: string
          skill_id: string
          at?: string
          kind: string
          claimed_level?: number | null
          evidence_level?: number | null
          state_labels?: string[] | null
          note?: string | null
        }
        Update: {
          id?: number
          student_id?: string
          skill_id?: string
          at?: string
          kind?: string
          claimed_level?: number | null
          evidence_level?: number | null
          state_labels?: string[] | null
          note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "student_skill_events_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
        ]
      }
      student_skills: {
        Row: {
          years_experience: number | null
          experience_note: string | null
          claimed_at: string
          claimed_level: number
          evidence_level: number | null
          skill_id: string
          state_labels: string[]
          student_id: string
          updated_at: string
        }
        Insert: {
          years_experience?: number | null
          experience_note?: string | null
          claimed_at?: string
          claimed_level: number
          evidence_level?: number | null
          skill_id: string
          state_labels?: string[]
          student_id: string
          updated_at?: string
        }
        Update: {
          years_experience?: number | null
          experience_note?: string | null
          claimed_at?: string
          claimed_level?: number
          evidence_level?: number | null
          skill_id?: string
          state_labels?: string[]
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_skills_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_skills_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
        ]
      }
      support_messages: {
        Row: {
          created_at: string
          id: string
          message: string
          reply_to: string
          status: string
          topic: string
        }
        Insert: {
          created_at?: string
          id?: string
          message: string
          reply_to: string
          status?: string
          topic: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string
          reply_to?: string
          status?: string
          topic?: string
        }
        Relationships: []
      }
      users: {
        Row: {
          created_at: string
          data_origin: Database["public"]["Enums"]["data_origin"]
          display_name: string | null
          id: string
          role: Database["public"]["Enums"]["user_role"]
          status: Database["public"]["Enums"]["user_status"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          data_origin?: Database["public"]["Enums"]["data_origin"]
          display_name?: string | null
          id: string
          role?: Database["public"]["Enums"]["user_role"]
          status?: Database["public"]["Enums"]["user_status"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          data_origin?: Database["public"]["Enums"]["data_origin"]
          display_name?: string | null
          id?: string
          role?: Database["public"]["Enums"]["user_role"]
          status?: Database["public"]["Enums"]["user_status"]
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      student_activity: {
        Row: {
          student_id: string | null
          at: string | null
          kind: string | null
          title: string | null
          ref: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      admin_log: {
        Args: { p_action: string; p_reason?: string; p_subject_id: string; p_subject_type: string }
        Returns: number
      }
      revise_project: {
        Args: { p_project: string }
        Returns: string
      }
      request_project_analysis: {
        Args: { p_project: string }
        Returns: string
      }
      admin_set_user_status: {
        Args: {
          p_reason: string
          p_status: Database["public"]["Enums"]["user_status"]
          p_user: string
        }
        Returns: undefined
      }
    }
    Enums: {
      application_stage:
        | "applied"
        | "under_review"
        | "shortlisted"
        | "interview"
        | "not_selected"
        | "withdrawn"
      data_origin: "live" | "demo_fixture" | "imported"
      job_status: "draft" | "imported_unverified" | "confirmed" | "closed" | "expired"
      user_role: "student" | "recruiter" | "admin"
      user_status: "active" | "suspended" | "deletion_pending"
      work_mode: "on_site" | "hybrid" | "remote"
    }
    CompositeTypes: { [_ in never]: never }
  }
}

type PublicSchema = Database["public"]
export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"]
export type TablesInsert<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T]["Insert"]
export type TablesUpdate<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T]["Update"]
export type Enums<T extends keyof PublicSchema["Enums"]> = PublicSchema["Enums"][T]
