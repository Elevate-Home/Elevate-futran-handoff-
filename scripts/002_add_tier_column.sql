-- Safety migration: Add tier column if it doesn't exist
-- Default value is 'free' for all new users

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'users' AND column_name = 'tier'
    ) THEN
        ALTER TABLE users ADD COLUMN tier TEXT DEFAULT 'free' CHECK (tier IN ('free', 'vip'));
    END IF;
END $$;

-- Update any existing users without a tier to 'free'
UPDATE users SET tier = 'free' WHERE tier IS NULL;
