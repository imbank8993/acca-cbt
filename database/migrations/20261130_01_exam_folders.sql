-- =============================================================================
-- Folder ujian biasa: hanya untuk mengelompokkan ujian (mis. "Placement Test").
-- =============================================================================
--
-- Berbeda dengan folder ASAS/ASAT/AM (cbt_pas_periods), folder ini tidak punya
-- jadwal, ruang, sesi, atau berita acara. Ujian di dalamnya tetap dijalankan
-- sebagai ujian biasa; folder hanya membantu mencari dan memantau.
--
-- Aturan akses sama dengan folder bank soal: pribadi secara bawaan (pembuat dan
-- Admin), dapat ditandai publik agar terlihat staf lain. Mengubah dan menghapus
-- hanya oleh pembuat atau Admin, dan folder hanya dapat dihapus bila kosong
-- (diperiksa di ExamFoldersService; FK RESTRICT menjadi pengaman terakhir).
--
-- Aman dijalankan ulang.
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.cbt_exam_folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.cbt_organizations(id) ON DELETE CASCADE,
  created_by uuid REFERENCES public.cbt_profiles(id) ON DELETE SET NULL,
  name varchar(120) NOT NULL CHECK (length(btrim(name)) > 0),
  is_public boolean NOT NULL DEFAULT false,
  client_request_id uuid,
  client_request_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cbt_exam_folders_id_org_unique UNIQUE (id, organization_id)
);

-- Retry pembuatan folder yang sama tidak menghasilkan folder ganda.
CREATE UNIQUE INDEX IF NOT EXISTS cbt_exam_folders_client_request_unique
  ON public.cbt_exam_folders (organization_id, client_request_id)
  WHERE client_request_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS cbt_exam_folders_org_creator_idx
  ON public.cbt_exam_folders (organization_id, created_by);

ALTER TABLE public.cbt_exams ADD COLUMN IF NOT EXISTS exam_folder_id uuid;

-- FK gabungan: ujian hanya dapat masuk folder dari sekolah yang sama.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
      WHERE conrelid = 'public.cbt_exams'::regclass
        AND conname = 'cbt_exams_exam_folder_org_fkey') THEN
    ALTER TABLE public.cbt_exams
      ADD CONSTRAINT cbt_exams_exam_folder_org_fkey FOREIGN KEY (exam_folder_id, organization_id)
      REFERENCES public.cbt_exam_folders(id, organization_id) ON DELETE RESTRICT;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS cbt_exams_exam_folder_idx
  ON public.cbt_exams (exam_folder_id)
  WHERE exam_folder_id IS NOT NULL;

ALTER TABLE public.cbt_exam_folders ENABLE ROW LEVEL SECURITY;

COMMIT;
