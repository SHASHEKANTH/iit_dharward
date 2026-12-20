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
          logo_path: string | null
          review_note: string | null
          reviewed_at: string | null
          verification_requested_at: string | null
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
          logo_path?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          verification_requested_at?: string | null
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
          logo_path?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          verification_requested_at?: string | null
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
          paused_at: string | null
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
          paused_at?: string | null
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
          paused_at?: string | null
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
          google_email: string | null
          google_changed_at: string | null
          created_at: string
          created_by: string | null
          user_id: string
          username: string
        }
        Insert: {
          google_email?: string | null
          google_changed_at?: string | null
          created_at?: string
          created_by?: string | null
          user_id: string
          username: string
        }
        Update: {
          google_email?: string | null
          google_changed_at?: string | null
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
      study_materials: {
        Row: {
          bytes: number
          course: string | null
          created_at: string
          exam_year: number | null
          file_name: string
          id: string
          kind: string
          processed_at: string | null
          semester: number | null
          skill_id: string | null
          storage_key: string
          student_id: string
          subject: string | null
          title: string
          topic: string | null
          updated_at: string
        }
        Insert: {
          bytes: number
          course?: string | null
          created_at?: string
          exam_year?: number | null
          file_name: string
          id?: string
          kind: string
          processed_at?: string | null
          semester?: number | null
          skill_id?: string | null
          storage_key: string
          student_id: string
          subject?: string | null
          title: string
          topic?: string | null
          updated_at?: string
        }
        Update: {
          bytes?: number
          course?: string | null
          created_at?: string
          exam_year?: number | null
          file_name?: string
          id?: string
          kind?: string
          processed_at?: string | null
          semester?: number | null
          skill_id?: string | null
          storage_key?: string
          student_id?: string
          subject?: string | null
          title?: string
          topic?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "study_materials_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
        ]
      }
      material_extractions: {
        Row: {
          chars: number
          extracted_at: string
          languages: Json
          material_id: string
          needs_review: boolean
          ocr_available: boolean
          pages_needing_ocr: number[]
          pages_read: number
          pages_total: number
          skipped: Json
          student_id: string
          task_id: string | null
          topics: Json
        }
        Insert: {
          chars?: number
          extracted_at?: string
          languages?: Json
          material_id: string
          needs_review?: boolean
          ocr_available?: boolean
          pages_needing_ocr?: number[]
          pages_read?: number
          pages_total?: number
          skipped?: Json
          student_id: string
          task_id?: string | null
          topics?: Json
        }
        Update: {
          chars?: number
          extracted_at?: string
          languages?: Json
          material_id?: string
          needs_review?: boolean
          ocr_available?: boolean
          pages_needing_ocr?: number[]
          pages_read?: number
          pages_total?: number
          skipped?: Json
          student_id?: string
          task_id?: string | null
          topics?: Json
        }
        Relationships: [
          {
            foreignKeyName: "material_extractions_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: true
            referencedRelation: "study_materials"
            referencedColumns: ["id"]
          },
        ]
      }
      material_chunks: {
        Row: {
          content: string
          id: string
          line_end: number | null
          line_start: number | null
          material_id: string
          method: string
          page: number | null
          student_id: string
        }
        Insert: {
          content: string
          id?: string
          line_end?: number | null
          line_start?: number | null
          material_id: string
          method: string
          page?: number | null
          student_id: string
        }
        Update: {
          content?: string
          id?: string
          line_end?: number | null
          line_start?: number | null
          material_id?: string
          method?: string
          page?: number | null
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "material_chunks_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "study_materials"
            referencedColumns: ["id"]
          },
        ]
      }
      material_questions: {
        Row: {
          id: string
          marks: number | null
          material_id: string
          needs_review: boolean
          number: string
          page: number | null
          position: number
          student_id: string
          text: string
        }
        Insert: {
          id?: string
          marks?: number | null
          material_id: string
          needs_review?: boolean
          number: string
          page?: number | null
          position: number
          student_id: string
          text: string
        }
        Update: {
          id?: string
          marks?: number | null
          material_id?: string
          needs_review?: boolean
          number?: string
          page?: number | null
          position?: number
          student_id?: string
          text?: string
        }
        Relationships: [
          {
            foreignKeyName: "material_questions_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "study_materials"
            referencedColumns: ["id"]
          },
        ]
      }
      practice_tests: {
        Row: {
          id: string
          student_id: string
          title: string
          subject: string | null
          material_ids: string[]
          topics: string[]
          skill_ids: string[]
          question_types: string[]
          difficulty: string
          question_count: number
          duration_minutes: number
          marks_per_question: number
          language: string
          show_answers: boolean
          use_exam_questions: boolean
          generated_count: number
          notes: Json
          model_ref: Json | null
          generated_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          student_id: string
          title: string
          subject?: string | null
          material_ids: string[]
          topics?: string[]
          skill_ids: string[]
          question_types: string[]
          difficulty: string
          question_count: number
          duration_minutes: number
          marks_per_question?: number
          language?: string
          show_answers?: boolean
          use_exam_questions?: boolean
          generated_count?: number
          notes?: Json
          model_ref?: Json | null
          generated_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          student_id?: string
          title?: string
          subject?: string | null
          material_ids?: string[]
          topics?: string[]
          skill_ids?: string[]
          question_types?: string[]
          difficulty?: string
          question_count?: number
          duration_minutes?: number
          marks_per_question?: number
          language?: string
          show_answers?: boolean
          use_exam_questions?: boolean
          generated_count?: number
          notes?: Json
          model_ref?: Json | null
          generated_at?: string | null
          created_at?: string
        }
        Relationships: []
      }
      assessment_attempts: {
        // Read-only here: attempts are created and changed only through functions.
        Row: {
          id: string
          student_id: string
          assessment_id: string | null
          mode: string
          status: string
          title: string
          language: string
          duration_seconds: number | null
          started_at: string | null
          deadline_at: string | null
          submitted_at: string | null
          auto_submitted: boolean
          show_answers: string
          score: number | null
          max_score: number | null
          practice_test_id: string | null
          created_at: string
        }
        Insert: never
        Update: never
        Relationships: []
      }
      career_roles: {
        Row: {
          created_at: string
          description: string | null
          id: string
          name: string
          origin: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
          origin?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          origin?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      role_skills: {
        Row: {
          created_at: string
          criteria: string | null
          importance: string
          required_level: number
          role_id: string
          skill_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          criteria?: string | null
          importance: string
          required_level: number
          role_id: string
          skill_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          criteria?: string | null
          importance?: string
          required_level?: number
          role_id?: string
          skill_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_skills_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "career_roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "role_skills_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
        ]
      }
      student_goal_skills: {
        Row: {
          created_at: string
          skill_id: string
          student_id: string
        }
        Insert: {
          created_at?: string
          skill_id: string
          student_id: string
        }
        Update: {
          created_at?: string
          skill_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_goal_skills_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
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
          description: string | null
          id: string
          name: string
          status: string
        }
        Insert: {
          category: string
          description?: string | null
          code?: string | null
          created_at?: string
          id?: string
          name: string
          status?: string
        }
        Update: {
          category?: string
          description?: string | null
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
          target_role_id: string | null
          education_level: string | null
          interests: string[]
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
          target_role_id?: string | null
          education_level?: string | null
          interests?: string[]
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
          target_role_id?: string | null
          education_level?: string | null
          interests?: string[]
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
          {
            foreignKeyName: "student_profiles_target_role_id_fkey"
            columns: ["target_role_id"]
            isOneToOne: false
            referencedRelation: "career_roles"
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
          assessed_level: number | null
          assessed_at: string | null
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
      student_assessment_catalog: { Args: never; Returns: Json }
      retry_material_processing: { Args: { p_material: string }; Returns: string }
      start_practice_test: { Args: { p_test: string }; Returns: string }
      practice_test_review: { Args: { p_test: string }; Returns: Json }
      retry_practice_test: { Args: { p_test: string }; Returns: string }
      delete_practice_test: { Args: { p_test: string }; Returns: undefined }
      attempt_review: { Args: { p_attempt: string }; Returns: Json }
      start_graded_attempt: { Args: {p_assessment:string; p_language:string}; Returns:string }
      attempt_state: { Args:{p_attempt:string}; Returns:Json }
      save_answer: { Args:{p_attempt:string;p_question:string;p_response:Json;p_flagged:boolean}; Returns:Json }
      submit_attempt: { Args:{p_attempt:string}; Returns:Json }
      publish_generated_exam: { Args:{p_exam:string}; Returns:undefined }
      recruiter_google_status: { Args: never; Returns: string }
      request_company_verification: { Args: never; Returns: string }
      admin_review_company: {
        Args: { p_company: string; p_decision: string; p_reason?: string | null }
        Returns: string
      }
      employer_company_status: {
        Args: never
        Returns: { company_name: string; status: string; review_note: string | null; reviewed_at: string | null }[]
      }
      duplicate_job: { Args: { p_job: string }; Returns: string }
      register_employer_company: {
        Args: {
          p_company: string
          p_full_name: string
          p_job_title?: string | null
          p_website?: string | null
          p_location?: string | null
          p_description?: string | null
        }
        Returns: string
      }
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
