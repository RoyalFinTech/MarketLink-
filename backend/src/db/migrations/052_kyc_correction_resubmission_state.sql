-- Track whether an applicant is waiting to correct credentials or has resubmitted them.
-- Keep kyc_status='pending' so existing access-control and review queries remain compatible.
ALTER TABLE vendors
  ADD COLUMN IF NOT EXISTS kyc_correction_state VARCHAR(20) NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS kyc_resubmitted_at TIMESTAMPTZ;
ALTER TABLE riders
  ADD COLUMN IF NOT EXISTS kyc_correction_state VARCHAR(20) NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS kyc_resubmitted_at TIMESTAMPTZ;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='vendors_kyc_correction_state_check') THEN
    ALTER TABLE vendors ADD CONSTRAINT vendors_kyc_correction_state_check
      CHECK (kyc_correction_state IN ('none','requested','resubmitted'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='riders_kyc_correction_state_check') THEN
    ALTER TABLE riders ADD CONSTRAINT riders_kyc_correction_state_check
      CHECK (kyc_correction_state IN ('none','requested','resubmitted'));
  END IF;
END $$;
