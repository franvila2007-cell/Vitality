// Hand-authored types matching supabase/migrations/0001_init.sql.
// TODO once the project is linked: `supabase gen types typescript --linked`
// to replace this with a generated, always-in-sync version.

type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

// @supabase/postgrest-js (2.x) requires each table entry to include
// `Relationships` (used for typed foreign-table joins, which this
// hand-written schema doesn't model) — always empty here since every query
// in this app selects a single table at a time.
type Table<Row, Insert, Update> = { Row: Row; Insert: Insert; Update: Update; Relationships: [] };

type HabitScheduleFields = {
  emoji: string; days: number[] | null; on_date: string | null;
  starts_on: string; archived_on: string | null; added_by: 'coach' | 'client';
};

export type CoachCallKind = 'check_in' | 'info';
export type CoachCallStatus = 'scheduled' | 'done' | 'cancelled' | 'no_show';
export type CoachCallRow = {
  id: string; client_id: string | null; contact_id: string | null; kind: CoachCallKind; starts_at: string; duration_min: number;
  status: CoachCallStatus; note: string; created_at: string; updated_at: string; booked_by: 'coach' | 'client';
  reminded_day_at: string | null; reminded_hour_at: string | null; google_synced_at: string | null;
};
export type CoachSettingsRow = {
  id: number; google_ical_urls: string[]; booking_open_weekday: number; booking_open_time: string; booking_enabled: boolean; updated_at: string;
  call_details: string; reminder_emails_enabled: boolean; reminder_last_run_at: string | null; reminder_last_error: string | null; booking_notify_enabled: boolean;
  google_calendar_id: string; google_sync_last_run_at: string | null; google_sync_last_error: string | null;
  micro_backfill_last_run_at: string | null; video_link: string;
  /** standard price per package key, set by the coach */
  package_prices: Record<string, number>;
};
export type CoachAvailabilityRow = { id: string; weekday: number; start_time: string; end_time: string };

// Project 2027 group programme (0047_project_2027.sql): written only by the server (service role); coach reads/updates.
export type P2027MemberRow = {
  id: string; submission_id: string; created_at: string; status: 'active' | 'paused' | 'finished';
  first_name: string; last_name: string; email: string; whatsapp: string; age: number; gender: string;
  height_cm: number; weight_kg: number; waist_cm: number | null; photo_paths: string[];
  main_goal: string; main_goal_other: string | null; agreed_goal: string; why_it_matters: string;
  job: string; work_hours: string; training_days: string; training_type: string | null; avg_steps: number | null; sleep_hours: number; stress: number;
  meals_per_day: string; foods_love: string | null; foods_avoid: string | null; dietary_choices: string[]; cooking_ability: string; eating_out_per_week: string; alcohol_per_week: string;
  health_notes: string; restrictive_eating: 'yes' | 'no' | 'discuss'; appetite_medication: boolean;
  terms_agreed_at: string; health_consent_at: string; calls_attended: number;
  client_id: string | null; app_invite_sent_at: string | null; app_invite_note: string | null; seen_at: string | null;
};
export type P2027CheckinRow = {
  id: string; submission_id: string; created_at: string; member_id: string; week_number: number;
  weight_kg: number; waist_cm: number | null; avg_steps: number; sessions_completed: number; days_food_logged: number;
  sleep_quality: number; energy: number; hunger: number; stress: number;
  biggest_win: string; biggest_struggle: string; need_from_francesco: string | null; photo_paths: string[]; seen_at: string | null;
};

export type CrmStage = 'lead' | 'contacted' | 'consult' | 'proposal' | 'won' | 'lost' | 'past';
export type CrmActivityKind = 'note' | 'call' | 'message' | 'meeting' | 'email' | 'stage' | 'form' | 'system';
export type CrmContactRow = {
  id: string; full_name: string; email: string | null; phone: string | null; source: string; stage: CrmStage;
  lost_reason: string | null; tags: string[]; value_eur: number | null; next_follow_up: string | null; notes: string;
  client_id: string | null; stage_changed_at: string; last_activity_at: string; created_at: string;
  brand: CrmBrand; package: CrmPackage | null; package_price: number | null; package_start: string | null;
  /** price before a discount; package_price is what they actually pay. null = no discount */
  package_list_price: number | null;
  /** free (complimentary) client: all the perks, no price, no payments, no revenue */
  is_free: boolean;
  /** stopped part-way through: the day, why, and the package price before it was cut down to what they kept */
  stopped_on: string | null; stopped_reason: string | null; price_before_stop: number | null;
  payment_plan: CrmPaymentPlan | null; payment_method: string | null;
  /** list order — IronBodyFit follows the coach's sheet; new contacts go last */
  list_position: number;
};
// Free community check-in (0049_community_checkins.sql): written only by the server; coach reads.
export type CommunityCheckinRow = {
  id: string; submission_id: string; created_at: string;
  first_name: string; last_name: string; email: string;
  scores: Record<string, number>; answers: { goal?: string; struggle?: string; message?: string };
};
export type CrmPaymentPlan = 'full' | 'monthly';
export type CrmBrand = 'vitality' | 'ironbodyfit';
export type CrmPackage = '3_months' | '6_months' | '12_months' | 'meal_plan' | '8_week_challenge';

export type ChallengeIntakeRow = {
  id: string; submission_id: string; cohort: string; full_name: string; email: string; phone: string; instagram: string | null;
  age: number; height_cm: number; weight_kg: number; main_goal: string; health_flag: boolean; agreed_at: string;
  answers: Json; crm_contact_id: string | null; created_at: string;
};

export type ChallengeCheckinRow = {
  id: string; submission_id: string; created_at: string; intake_id: string | null; crm_contact_id: string | null;
  email: string; phone: string | null; full_name: string | null; goal: string | null; week_number: number;
  weight_kg: number | null; waist_cm: number | null; feeling: number | null; answers: Json;
  biggest_win: string; hardest: string | null; need_from_us: string | null; photo_paths: string[]; needs_review: boolean;
};
export type ChallengeMemberGoalRow = {
  email: string; goal: string; start_weight_kg: number | null; start_date: string; full_name: string | null;
  phone: string | null; intake_id: string | null; updated_at: string;
};

export type MealPlanStatus = 'new' | 'in_progress' | 'sent';
export type MealPlanSource = 'ironbodyfit' | 'vitality';
export type GeneratedPlanStatus = 'building' | 'ready' | 'needs_review' | 'failed' | 'generating' | 'generated';

// The 16 micronutrient columns on food_log_entries, all nullable numeric
// (Nullable is the "unset" type — null for Row, and also allowed on
// Insert/Update via Partial<> at each call site).
type MicronutrientFields<Nullable> = {
  fiber_g: number | Nullable; sugar_g: number | Nullable; sodium_mg: number | Nullable;
  calcium_mg: number | Nullable; iron_mg: number | Nullable; potassium_mg: number | Nullable;
  magnesium_mg: number | Nullable; zinc_mg: number | Nullable;
  vitamin_a_mcg: number | Nullable; vitamin_c_mg: number | Nullable; vitamin_d_mcg: number | Nullable;
  vitamin_e_mg: number | Nullable; vitamin_k_mcg: number | Nullable;
  vitamin_b6_mg: number | Nullable; vitamin_b12_mcg: number | Nullable; folate_mcg: number | Nullable;
};

export type Database = {
  public: {
    Views: Record<string, never>;
    Functions: {
      // 0057_account_password_chosen.sql — service-role only
      account_has_password: { Args: { p_user: string }; Returns: boolean };
      // 0028_client_booking.sql — service-role only; throws 'slot_taken', 'already_booked', 'outside_hours', …
      // 0029_call_reminders.sql — service-role only; marks due reminders as sent and returns them
      claim_due_reminders: { Args: { p_now?: string; p_max?: number }; Returns: { r_id: string; r_client: string; r_kind: string; r_starts_at: string; r_minutes: number; r_which: string }[] };
      client_book_call: { Args: { p_client: string; p_kind: string; p_starts_at: string; p_replace?: string | null }; Returns: string };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
    Tables: {
      training_sessions: Table<
        { id: string; user_id: string; date: string; kind: string; title: string | null; duration_min: number | null; distance_km: number | null; effort: number | null; notes: string | null; created_at: string },
        { id?: string; user_id: string; date: string; kind: string; title?: string | null; duration_min?: number | null; distance_km?: number | null; effort?: number | null; notes?: string | null; created_at?: string },
        { id?: string; user_id?: string; date?: string; kind?: string; title?: string | null; duration_min?: number | null; distance_km?: number | null; effort?: number | null; notes?: string | null; created_at?: string }
      >;
      vitality_badges: Table<
        { user_id: string; badge: string; earned_at: string },
        { user_id: string; badge: string; earned_at?: string },
        { user_id?: string; badge?: string; earned_at?: string }
      >;
      academy_progress: Table<
        { client_id: string; course_number: number; completed_at: string },
        { client_id: string; course_number: number; completed_at?: string },
        { client_id?: string; course_number?: number; completed_at?: string }
      >;
      profiles: Table<
        { id: string; role: 'coach' | 'client'; full_name: string; email: string; created_at: string; archived_at: string | null },
        { id: string; role?: 'coach' | 'client'; full_name?: string; email: string; created_at?: string; archived_at?: string | null },
        { id?: string; role?: 'coach' | 'client'; full_name?: string; email?: string; created_at?: string; archived_at?: string | null }
      >;
      client_profiles: Table<
        {
          user_id: string; start_date: string; start_weight: number; current_weight: number; goal_weight: number;
          goal_type: 'lose' | 'gain'; goal_date: string | null; program_length_days: number; pace_config: Json;
          coach_note: string; ibf_enabled: boolean; ibf_baseline: Json; ibf_main_baseline: number;
          updated_by: 'coach' | 'client'; updated_at: string;
        },
        {
          user_id: string; start_date?: string; start_weight?: number; current_weight?: number; goal_weight?: number;
          goal_type?: 'lose' | 'gain'; goal_date?: string | null; program_length_days?: number; pace_config?: Json;
          coach_note?: string; ibf_enabled?: boolean; ibf_baseline?: Json; ibf_main_baseline?: number;
          updated_by?: 'coach' | 'client'; updated_at?: string;
        },
        {
          user_id?: string; start_date?: string; start_weight?: number; current_weight?: number; goal_weight?: number;
          goal_type?: 'lose' | 'gain'; goal_date?: string | null; program_length_days?: number; pace_config?: Json;
          coach_note?: string; ibf_enabled?: boolean; ibf_baseline?: Json; ibf_main_baseline?: number;
          updated_by?: 'coach' | 'client'; updated_at?: string;
        }
      >;
      weight_checkpoints: Table<
        { id: string; user_id: string; month_index: number; weight: number; entered_at: string },
        { id?: string; user_id: string; month_index: number; weight: number; entered_at?: string },
        { id?: string; user_id?: string; month_index?: number; weight?: number; entered_at?: string }
      >;
      targets: Table<
        { user_id: string; calories: number; protein_g: number; carbs_g: number; fat_g: number; water_l: number; steps: number; sleep_hours: number; updated_by: 'coach' | 'client'; updated_at: string },
        { user_id: string; calories?: number; protein_g?: number; carbs_g?: number; fat_g?: number; water_l?: number; steps?: number; sleep_hours?: number; updated_by?: 'coach' | 'client'; updated_at?: string },
        { user_id?: string; calories?: number; protein_g?: number; carbs_g?: number; fat_g?: number; water_l?: number; steps?: number; sleep_hours?: number; updated_by?: 'coach' | 'client'; updated_at?: string }
      >;
      food_log_entries: Table<
        {
          id: string; user_id: string; date: string; logged_at: string; name: string;
          calories: number; protein_g: number; carbs_g: number; fat_g: number;
          original_text: string | null; matched_food: string | null; amount: number | null; unit: string | null;
          estimated: boolean; confidence: number | null; source: 'chat' | 'manual' | 'template';
          quality_score: number | null;
        } & MicronutrientFields<null>,
        {
          id?: string; user_id: string; date: string; logged_at?: string; name: string;
          calories?: number; protein_g?: number; carbs_g?: number; fat_g?: number;
          original_text?: string | null; matched_food?: string | null; amount?: number | null; unit?: string | null;
          estimated?: boolean; confidence?: number | null; source?: 'chat' | 'manual' | 'template';
          quality_score?: number | null;
        } & Partial<MicronutrientFields<null>>,
        {
          id?: string; user_id?: string; date?: string; logged_at?: string; name?: string;
          calories?: number; protein_g?: number; carbs_g?: number; fat_g?: number;
          original_text?: string | null; matched_food?: string | null; amount?: number | null; unit?: string | null;
          estimated?: boolean; confidence?: number | null; source?: 'chat' | 'manual' | 'template';
          quality_score?: number | null;
        } & Partial<MicronutrientFields<null>>
      >;
      daily_metrics: Table<
        { user_id: string; date: string; water_l: number; steps: number; sleep_hours: number },
        { user_id: string; date: string; water_l?: number; steps?: number; sleep_hours?: number },
        { user_id?: string; date?: string; water_l?: number; steps?: number; sleep_hours?: number }
      >;
      // Schedule columns from 0011_habit_schedule.sql — see src/lib/habits.ts.
      habits: Table<
        { id: string; user_id: string; key: string; label: string; tag: string; sort_order: number } & HabitScheduleFields,
        { id?: string; user_id: string; key: string; label: string; tag?: string; sort_order?: number } & Partial<HabitScheduleFields>,
        { id?: string; user_id?: string; key?: string; label?: string; tag?: string; sort_order?: number } & Partial<HabitScheduleFields>
      >;
      habit_completions: Table<
        { user_id: string; habit_id: string; date: string; completed: boolean },
        { user_id: string; habit_id: string; date: string; completed?: boolean },
        { user_id?: string; habit_id?: string; date?: string; completed?: boolean }
      >;
      meal_templates: Table<
        { id: string; user_id: string; name: string; calories: number; protein_g: number; carbs_g: number; fat_g: number; mealtime: 'breakfast' | 'lunch' | 'dinner' | 'snack' | null },
        { id?: string; user_id: string; name: string; calories?: number; protein_g?: number; carbs_g?: number; fat_g?: number; mealtime?: 'breakfast' | 'lunch' | 'dinner' | 'snack' | null },
        { id?: string; user_id?: string; name?: string; calories?: number; protein_g?: number; carbs_g?: number; fat_g?: number; mealtime?: 'breakfast' | 'lunch' | 'dinner' | 'snack' | null }
      >;
      custom_foods: Table<
        { id: string; user_id: string; name: string; calories: number; protein_g: number; carbs_g: number; fat_g: number; default_grams: number; ingredients_text: string | null },
        { id?: string; user_id: string; name: string; calories?: number; protein_g?: number; carbs_g?: number; fat_g?: number; default_grams?: number; ingredients_text?: string | null },
        { id?: string; user_id?: string; name?: string; calories?: number; protein_g?: number; carbs_g?: number; fat_g?: number; default_grams?: number; ingredients_text?: string | null }
      >;
      coach_daily_messages: Table<
        { id: string; user_id: string; date: string; body: string; created_at: string; updated_at: string },
        { id?: string; user_id: string; date: string; body: string; created_at?: string; updated_at?: string },
        { id?: string; user_id?: string; date?: string; body?: string; created_at?: string; updated_at?: string }
      >;
      workouts: Table<
        { id: string; user_id: string; name: string; sort_order: number; created_at: string },
        { id?: string; user_id: string; name: string; sort_order?: number; created_at?: string },
        { id?: string; user_id?: string; name?: string; sort_order?: number; created_at?: string }
      >;
      workout_exercises: Table<
        { id: string; user_id: string; workout_id: string; name: string; sort_order: number; created_at: string },
        { id?: string; user_id: string; workout_id: string; name: string; sort_order?: number; created_at?: string },
        { id?: string; user_id?: string; workout_id?: string; name?: string; sort_order?: number; created_at?: string }
      >;
      workout_sets: Table<
        { id: string; user_id: string; exercise_id: string; date: string; set_number: number; weight_kg: number; reps: number; created_at: string },
        { id?: string; user_id: string; exercise_id: string; date: string; set_number: number; weight_kg: number; reps: number; created_at?: string },
        { id?: string; user_id?: string; exercise_id?: string; date?: string; set_number?: number; weight_kg?: number; reps?: number; created_at?: string }
      >;
      foods_global: Table<
        { name: string; type: 'per100g' | 'perUnit' | 'dish'; data: Json },
        { name: string; type: 'per100g' | 'perUnit' | 'dish'; data: Json },
        { name?: string; type?: 'per100g' | 'perUnit' | 'dish'; data?: Json }
      >;
      food_synonyms: Table<
        { phrase: string; canonical: string },
        { phrase: string; canonical: string },
        { phrase?: string; canonical?: string }
      >;
      chat_pending_state: Table<
        { user_id: string; pending_type: 'unknown_food' | 'mealtime_options'; payload: Json; created_at: string },
        { user_id: string; pending_type: 'unknown_food' | 'mealtime_options'; payload: Json; created_at?: string },
        { user_id?: string; pending_type?: 'unknown_food' | 'mealtime_options'; payload?: Json; created_at?: string }
      >;
      ibf_weekly_scores: Table<
        { user_id: string; week_start_date: string; muscle_group: string; score: number },
        { user_id: string; week_start_date: string; muscle_group: string; score: number },
        { user_id?: string; week_start_date?: string; muscle_group?: string; score?: number }
      >;
      body_stats: Table<
        { user_id: string; waist: number | null; chest: number | null; hips: number | null; arm: number | null; thigh: number | null; bench: number | null; squat: number | null; deadlift: number | null; ohp: number | null; updated_at: string },
        { user_id: string; waist?: number | null; chest?: number | null; hips?: number | null; arm?: number | null; thigh?: number | null; bench?: number | null; squat?: number | null; deadlift?: number | null; ohp?: number | null; updated_at?: string },
        { user_id?: string; waist?: number | null; chest?: number | null; hips?: number | null; arm?: number | null; thigh?: number | null; bench?: number | null; squat?: number | null; deadlift?: number | null; ohp?: number | null; updated_at?: string }
      >;
      rank_overrides: Table<
        { user_id: string; date: string; rank: 'gold' | 'silver' | 'bronze'; set_by: string; set_at: string },
        { user_id: string; date: string; rank: 'gold' | 'silver' | 'bronze'; set_by: string; set_at?: string },
        { user_id?: string; date?: string; rank?: 'gold' | 'silver' | 'bronze'; set_by?: string; set_at?: string }
      >;
      assessments: Table<
        { id: string; submission_id: string; full_name: string; email: string; phone: string; answers: Json; created_at: string },
        { id?: string; submission_id: string; full_name: string; email: string; phone: string; answers: Json; created_at?: string },
        { id?: string; submission_id?: string; full_name?: string; email?: string; phone?: string; answers?: Json; created_at?: string }
      >;
      // CRM (0012_crm.sql) — coach-only; see src/lib/crm.
      crm_contacts: Table<
        CrmContactRow,
        Partial<CrmContactRow> & { full_name: string },
        Partial<CrmContactRow>
      >;
      crm_activities: Table<
        { id: string; contact_id: string; kind: CrmActivityKind; body: string; meta: Json; created_at: string },
        { id?: string; contact_id: string; kind: CrmActivityKind; body?: string; meta?: Json; created_at?: string },
        { id?: string; contact_id?: string; kind?: CrmActivityKind; body?: string; meta?: Json; created_at?: string }
      >;
      crm_payments: Table<
        { id: string; contact_id: string; amount: number; due_on: string; paid_on: string | null; method: string | null; note: string; created_at: string },
        { id?: string; contact_id: string; amount: number; due_on: string; paid_on?: string | null; method?: string | null; note?: string; created_at?: string },
        { id?: string; contact_id?: string; amount?: number; due_on?: string; paid_on?: string | null; method?: string | null; note?: string; created_at?: string }
      >;
      crm_tasks: Table<
        { id: string; contact_id: string; title: string; due_on: string; done_at: string | null; created_at: string },
        { id?: string; contact_id: string; title: string; due_on: string; done_at?: string | null; created_at?: string },
        { id?: string; contact_id?: string; title?: string; due_on?: string; done_at?: string | null; created_at?: string }
      >;
      // Coach calendar (0026_coach_calendar.sql).
      coach_calls: Table<
        CoachCallRow,
        Omit<CoachCallRow, 'id' | 'created_at' | 'updated_at' | 'client_id' | 'contact_id' | 'duration_min' | 'status' | 'note' | 'booked_by' | 'reminded_day_at' | 'reminded_hour_at' | 'google_synced_at'> & Partial<CoachCallRow>,
        Partial<CoachCallRow>
      >;
      coach_availability: Table<
        CoachAvailabilityRow,
        { id?: string; weekday: number; start_time: string; end_time: string },
        Partial<CoachAvailabilityRow>
      >;
      // Who may book calls in the app (0032_client_booking_access.sql): the coach's explicit choice per client.
      client_booking_access: Table<
        { client_id: string; allowed: boolean | null; updated_at: string; academy_allowed: boolean | null; call_limit: number | null; call_limit_since: string | null },
        { client_id: string; allowed?: boolean | null; updated_at?: string; academy_allowed?: boolean | null; call_limit?: number | null; call_limit_since?: string | null },
        { client_id?: string; allowed?: boolean | null; updated_at?: string; academy_allowed?: boolean | null; call_limit?: number | null; call_limit_since?: string | null }
      >;
      coach_settings: Table<
        CoachSettingsRow,
        Partial<CoachSettingsRow>,
        Partial<CoachSettingsRow>
      >;
      coach_calendar_feed: Table<
        { id: number; token: string },
        { id?: number; token?: string },
        { id?: number; token?: string }
      >;
      // Temporary: 8-Week Challenge intake (0018_challenge_intakes.sql).
      challenge_intakes: Table<
        ChallengeIntakeRow,
        Omit<ChallengeIntakeRow, 'id' | 'cohort' | 'health_flag' | 'agreed_at' | 'crm_contact_id' | 'created_at' | 'instagram'> & Partial<ChallengeIntakeRow>,
        Partial<ChallengeIntakeRow>
      >;
      // Temporary: 8-Week Challenge weekly check-ins (0023_challenge_checkins.sql).
      challenge_checkins: Table<
        ChallengeCheckinRow,
        Omit<ChallengeCheckinRow, 'id' | 'created_at' | 'needs_review' | 'photo_paths' | 'answers'> & Partial<ChallengeCheckinRow>,
        Partial<ChallengeCheckinRow>
      >;
      challenge_member_goals: Table<
        ChallengeMemberGoalRow,
        Pick<ChallengeMemberGoalRow, 'email' | 'goal'> & Partial<ChallengeMemberGoalRow>,
        Partial<ChallengeMemberGoalRow>
      >;
      community_checkins: Table<
        CommunityCheckinRow,
        Omit<CommunityCheckinRow, 'id' | 'created_at'> & Partial<CommunityCheckinRow>,
        Partial<CommunityCheckinRow>
      >;
      p2027_members: Table<
        P2027MemberRow,
        Omit<P2027MemberRow, 'id' | 'created_at' | 'status' | 'calls_attended' | 'photo_paths' | 'client_id' | 'app_invite_sent_at' | 'app_invite_note' | 'seen_at'> & Partial<P2027MemberRow>,
        Partial<P2027MemberRow>
      >;
      p2027_checkins: Table<
        P2027CheckinRow,
        Omit<P2027CheckinRow, 'id' | 'created_at' | 'photo_paths' | 'seen_at'> & Partial<P2027CheckinRow>,
        Partial<P2027CheckinRow>
      >;
      meal_plan_requests: Table<
        { id: string; submission_id: string; full_name: string; email: string; phone: string; answers: Json; status: MealPlanStatus; source: MealPlanSource; is_test: boolean; created_at: string },
        { id?: string; submission_id: string; full_name: string; email: string; phone: string; answers: Json; status?: MealPlanStatus; source?: MealPlanSource; is_test?: boolean; created_at?: string },
        { id?: string; submission_id?: string; full_name?: string; email?: string; phone?: string; answers?: Json; status?: MealPlanStatus; source?: MealPlanSource; is_test?: boolean; created_at?: string }
      >;
      meal_photo_library: Table<
        { id: string; dish_key: string; food_key: string; recipe_name: string; url: string; source: string; source_id: string; verdict: 'approved' | 'rejected'; created_at: string },
        { dish_key: string; food_key: string; recipe_name: string; url: string; source: string; source_id: string; verdict: 'approved' | 'rejected'; id?: string; created_at?: string },
        { dish_key?: string; food_key?: string; recipe_name?: string; url?: string; source?: string; source_id?: string; verdict?: 'approved' | 'rejected'; created_at?: string }
      >;
      meal_plan_drafts: Table<
        { id: string; partner: string; location: string; week_of: string; gmail_draft_id: string | null; plan_ids: string[]; status: 'drafted' | 'sent' | 'deleted' | 'failed'; error: string | null; created_at: string; updated_at: string },
        { location: string; week_of: string; id?: string; partner?: string; gmail_draft_id?: string | null; plan_ids?: string[]; status?: 'drafted' | 'sent' | 'deleted' | 'failed'; error?: string | null; created_at?: string; updated_at?: string },
        { location?: string; week_of?: string; partner?: string; gmail_draft_id?: string | null; plan_ids?: string[]; status?: 'drafted' | 'sent' | 'deleted' | 'failed'; error?: string | null; updated_at?: string }
      >;
      gmail_connection: Table<
        { id: number; email: string; refresh_token: string; connected_at: string },
        { email: string; refresh_token: string; id?: number; connected_at?: string },
        { email?: string; refresh_token?: string; connected_at?: string }
      >;
      meal_plans: Table<
        { id: string; request_id: string; version: number; status: GeneratedPlanStatus; stage: string; state: Json; issues: Json; gamma_title: string | null; gamma_prompt: string | null; gamma_id: string | null; gamma_url: string | null; attempts: number; last_error: string | null; locked_until: string | null; notified_at: string | null; library_html: string | null; library_doc_url: string | null; gamma_wait_alerted_at: string | null; gamma_credits_used: number | null; gamma_credits_left: number | null; approved_at: string | null; approved_by: string | null; pdf_path: string | null; drafted_at: string | null; draft_id: string | null; created_at: string; updated_at: string },
        { request_id: string; id?: string; version?: number; status?: GeneratedPlanStatus; stage?: string; state?: Json; issues?: Json; gamma_title?: string | null; gamma_prompt?: string | null; gamma_id?: string | null; gamma_url?: string | null; attempts?: number; last_error?: string | null; locked_until?: string | null; notified_at?: string | null; library_html?: string | null; library_doc_url?: string | null; gamma_wait_alerted_at?: string | null; gamma_credits_used?: number | null; gamma_credits_left?: number | null; approved_at?: string | null; approved_by?: string | null; pdf_path?: string | null; drafted_at?: string | null; draft_id?: string | null; created_at?: string; updated_at?: string },
        { id?: string; request_id?: string; version?: number; status?: GeneratedPlanStatus; stage?: string; state?: Json; issues?: Json; gamma_title?: string | null; gamma_prompt?: string | null; gamma_id?: string | null; gamma_url?: string | null; attempts?: number; last_error?: string | null; locked_until?: string | null; notified_at?: string | null; library_html?: string | null; library_doc_url?: string | null; gamma_wait_alerted_at?: string | null; gamma_credits_used?: number | null; gamma_credits_left?: number | null; approved_at?: string | null; approved_by?: string | null; pdf_path?: string | null; drafted_at?: string | null; draft_id?: string | null; created_at?: string; updated_at?: string }
      >;
      meal_plan_links: Table<
        { id: string; request_id: string; token: string; enabled: boolean; training: string | null; first_opened_at: string | null; last_opened_at: string | null; kitchen: Json; shop_id: string | null; town: string | null; budget: string | null; budget_euro: number | null; cooking: string | null; brands: Json; cook_time: string | null; goal_kg: number | null; reads: Json; routines: Json; ratings: Json; created_at: string; updated_at: string },
        { request_id: string; token: string; id?: string; enabled?: boolean; training?: string | null },
        { token?: string; enabled?: boolean; training?: string | null; first_opened_at?: string | null; last_opened_at?: string | null; kitchen?: Json; shop_id?: string | null; town?: string | null; budget?: string | null; budget_euro?: number | null; cooking?: string | null; brands?: Json; cook_time?: string | null; goal_kg?: number | null; reads?: Json; routines?: Json; ratings?: Json; updated_at?: string }
      >;
      meal_plan_progress: Table<
        { link_id: string; day: string; weight_kg: number | null; hunger: string | null; energy: string | null; updated_at: string },
        { link_id: string; day: string; weight_kg?: number | null; hunger?: string | null; energy?: string | null; updated_at?: string },
        { weight_kg?: number | null; hunger?: string | null; energy?: string | null; updated_at?: string }
      >;
      meal_plan_kitchen_runs: Table<
        { id: string; link_id: string; plan_id: string; slot: string; status: string; asked: Json; recipes: Json; photos: Json; usage: Json; created_at: string },
        { id?: string; link_id: string; plan_id: string; slot: string; status?: string; asked?: Json },
        { status?: string; recipes?: Json; photos?: Json; usage?: Json }
      >;
      meal_plan_shopping: Table<
        { link_id: string; week: string; ingredient_id: string; bought: boolean; paid_cents: number | null },
        { link_id: string; week: string; ingredient_id: string; bought?: boolean; paid_cents?: number | null },
        { bought?: boolean; paid_cents?: number | null }
      >;
      shops: Table<
        { id: string; name: string; live: boolean; created_at: string; kind: string; status: string; website: string | null; online_shop: boolean | null; contact_email: string | null; contact_phone: string | null; contact_note: string | null },
        { id: string; name: string; live?: boolean; kind?: string; status?: string; website?: string | null; online_shop?: boolean | null; contact_email?: string | null; contact_phone?: string | null; contact_note?: string | null },
        { name?: string; live?: boolean; kind?: string; status?: string; website?: string | null; online_shop?: boolean | null; contact_email?: string | null; contact_phone?: string | null; contact_note?: string | null }
      >;
      shop_branches: Table<
        { id: string; key: string; shop_id: string; name: string; address: string | null; town: string; island: string; lat: number | null; lng: number | null; hours: string | null; sources: string[]; confirmed: boolean; checked_on: string; from_osm: boolean; hidden: boolean; note: string | null; edited: boolean; updated_at: string },
        { id?: string; key: string; shop_id: string; name: string; address?: string | null; town: string; island: string; lat?: number | null; lng?: number | null; hours?: string | null; sources?: string[]; confirmed?: boolean; checked_on: string; from_osm?: boolean; hidden?: boolean; note?: string | null; edited?: boolean; updated_at?: string },
        { shop_id?: string; name?: string; address?: string | null; town?: string; island?: string; lat?: number | null; lng?: number | null; hours?: string | null; sources?: string[]; confirmed?: boolean; checked_on?: string; from_osm?: boolean; hidden?: boolean; note?: string | null; edited?: boolean; updated_at?: string }
      >;
      shop_products: Table<
        { shop_id: string; ingredient_id: string; name: string; pack_g: number; price_cents: number; by_weight: boolean; checked_on: string; updated_at: string },
        { shop_id: string; ingredient_id: string; name: string; pack_g: number; price_cents: number; by_weight?: boolean; checked_on: string; updated_at?: string },
        { name?: string; pack_g?: number; price_cents?: number; by_weight?: boolean; checked_on?: string; updated_at?: string }
      >;
      food_costs: Table<
        { ingredient_id: string; band: string; updated_at: string },
        { ingredient_id: string; band: string; updated_at?: string },
        { band?: string; updated_at?: string }
      >;
      meal_plan_client_meals: Table<
        { link_id: string; day: string; slot: string; choice: string | null; choice_plan_id: string | null; eaten: boolean; other: string | null; other_note: string | null; other_kcal: number | null; had: Json; out_order: string | null; water: number | null; updated_at: string },
        { link_id: string; day: string; slot: string; choice?: string | null; choice_plan_id?: string | null; eaten?: boolean; other?: string | null; other_note?: string | null; other_kcal?: number | null; had?: Json; out_order?: string | null; water?: number | null; updated_at?: string },
        { choice?: string | null; choice_plan_id?: string | null; eaten?: boolean; other?: string | null; other_note?: string | null; other_kcal?: number | null; had?: Json; out_order?: string | null; water?: number | null; updated_at?: string }
      >;
      meal_plan_training: Table<
        { link_id: string; day: string; kind: string; minutes: number | null; lifts: Json; details: Json; updated_at: string },
        { link_id: string; day: string; kind: string; minutes?: number | null; lifts?: Json; details?: Json; updated_at?: string },
        { minutes?: number | null; lifts?: Json; details?: Json; updated_at?: string }
      >;
    };
  };
};
