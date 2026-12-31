-- REVIEW ONLY. Never auto-apply. Not used by the Node demo.
-- Prerequisites: disposable Supabase/PostgreSQL test DB; run as database owner.
-- Creates a PRIVATE server-only storage foundation, with no client policies or RPC.
-- Future trusted server transactions must lock the round row, validate membership,
-- enforce cutoff, freeze sheets, mark and assign reviewers atomically.
-- Remove manually from a TEST database only: DROP SCHEMA qhl_proto CASCADE;
BEGIN;
CREATE SCHEMA qhl_proto;
REVOKE ALL ON SCHEMA qhl_proto FROM PUBLIC, anon, authenticated;
CREATE TABLE qhl_proto.qhl_rounds (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), fixture jsonb NOT NULL,
 live_slide_id text NOT NULL, high_water integer NOT NULL DEFAULT 0,
 cutoff_after_question integer NOT NULL DEFAULT 3 CHECK(cutoff_after_question BETWEEN 0 AND 10),
 roster_closed boolean NOT NULL DEFAULT false, locked_at timestamptz, version bigint NOT NULL DEFAULT 0
);
CREATE TABLE qhl_proto.qhl_entries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), round_id uuid NOT NULL REFERENCES qhl_proto.qhl_rounds(id),
 mode text NOT NULL CHECK(mode IN ('solo','team','unranked')), display_name text NOT NULL,
 captain_user_id uuid NOT NULL REFERENCES auth.users(id), invite_hash text UNIQUE, UNIQUE(round_id,id)
);
CREATE TABLE qhl_proto.qhl_members (
 entry_id uuid NOT NULL REFERENCES qhl_proto.qhl_entries(id), user_id uuid NOT NULL REFERENCES auth.users(id), round_id uuid NOT NULL,
 PRIMARY KEY(entry_id,user_id), UNIQUE(round_id,user_id),
 FOREIGN KEY(round_id,entry_id) REFERENCES qhl_proto.qhl_entries(round_id,id)
);
CREATE TABLE qhl_proto.qhl_sheets (
 entry_id uuid PRIMARY KEY REFERENCES qhl_proto.qhl_entries(id),
 answers jsonb NOT NULL DEFAULT '["","","","","","","","","",""]', version bigint NOT NULL DEFAULT 0,
 frozen_answers jsonb, marks jsonb, CHECK(jsonb_array_length(answers)=10),
 CHECK(frozen_answers IS NULL OR jsonb_array_length(frozen_answers)=10),
 CHECK(marks IS NULL OR jsonb_array_length(marks)=10)
);
CREATE TABLE qhl_proto.qhl_assignments (
 round_id uuid NOT NULL REFERENCES qhl_proto.qhl_rounds(id), reviewer_entry_id uuid NOT NULL, owner_entry_id uuid NOT NULL,
 PRIMARY KEY(round_id,reviewer_entry_id), UNIQUE(round_id,owner_entry_id), CHECK(reviewer_entry_id<>owner_entry_id),
 FOREIGN KEY(round_id,reviewer_entry_id) REFERENCES qhl_proto.qhl_entries(round_id,id),
 FOREIGN KEY(round_id,owner_entry_id) REFERENCES qhl_proto.qhl_entries(round_id,id)
);
CREATE TABLE qhl_proto.qhl_reviews (
 round_id uuid NOT NULL, reviewer_entry_id uuid NOT NULL,
 question_number integer NOT NULL CHECK(question_number BETWEEN 1 AND 10),
 action text NOT NULL CHECK(action IN ('confirm','flag')), reason text,
 PRIMARY KEY(round_id,reviewer_entry_id,question_number),
 FOREIGN KEY(round_id,reviewer_entry_id) REFERENCES qhl_proto.qhl_assignments(round_id,reviewer_entry_id)
);
CREATE TABLE qhl_proto.qhl_rulings (
 round_id uuid NOT NULL REFERENCES qhl_proto.qhl_rounds(id),
 question_number integer NOT NULL CHECK(question_number BETWEEN 1 AND 10), accepted_variant text NOT NULL,
 PRIMARY KEY(round_id,question_number,accepted_variant)
);
ALTER TABLE qhl_proto.qhl_rounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE qhl_proto.qhl_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE qhl_proto.qhl_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE qhl_proto.qhl_sheets ENABLE ROW LEVEL SECURITY;
ALTER TABLE qhl_proto.qhl_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE qhl_proto.qhl_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE qhl_proto.qhl_rulings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA qhl_proto FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA qhl_proto TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA qhl_proto TO service_role;
COMMIT;
