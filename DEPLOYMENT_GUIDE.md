
# 🚀 ELEVATE HOME APP - DEPLOYMENT GUIDE

## Pre-Deployment Checklist

### 1. **Supabase Schema - Run These SQL Scripts**

Execute these in order in Supabase SQL Editor:

**Core Schema (Already Done):**
- ✅ `scripts/004a_expand_users_table.sql`
- ✅ `scripts/004b_create_new_tables.sql`
- ✅ `scripts/004c_rls_policies.sql`
- ✅ `scripts/004d_triggers.sql`

**Loyalty & Scheduling Schema:**
- Run `scripts/005a_loyalty_tables.sql`
- Run `scripts/005b_loyalty_rls.sql`
- Run `scripts/005c_loyalty_triggers.sql`

**Chat History Schema:**
```sql
CREATE TABLE IF NOT EXISTS public.chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  conversation_id UUID NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  title TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own chat messages" ON public.chat_messages FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own chat messages" ON public.chat_messages FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can manage own conversations" ON public.conversations FOR ALL USING (auth.uid() = user_id);

CREATE INDEX idx_chat_messages_user_id ON public.chat_messages(user_id);
CREATE INDEX idx_chat_messages_conversation_id ON public.chat_messages(conversation_id);
CREATE INDEX idx_conversations_user_id ON public.conversations(user_id);
```

### 2. **Supabase Storage Bucket**
- Go to **Supabase > Storage**
- Click **Files** 
- Create bucket named `avatars`
- Settings:
  - Public: **ON**
  - Max size: 5 MB
  - MIME types: `image/jpeg, image/png, image/webp, image/gif`

### 3. **Environment Variables**
Your Supabase keys are already set in Vercel project env vars:
- `NEXT_PUBLIC_SUPABASE_URL` ✅
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` ✅
- `SUPABASE_URL` ✅
- `SUPABASE_SERVICE_ROLE_KEY` ✅

No additional env vars needed (AI uses Vercel AI Gateway by default).

---

## Deployment Steps

### Step 1: Verify All Code is Committed
```bash
git status  # Should show no uncommitted changes
```

### Step 2: Deploy to Vercel

**Option A: Via v0 UI**
- Click **"Publish"** button in top right of v0 editor
- Select your Vercel project: `elevate-home-preorder-app`
- Review changes
- Click **Deploy**

**Option B: Via GitHub (Recommended)**
- All changes automatically committed to `deploy-to-vercel` branch
- Create Pull Request on GitHub
- Vercel will auto-preview
- Merge PR to deploy to production

**Option C: Via Vercel CLI**
```bash
vercel deploy --prod
```

### Step 3: Verify Deployment
1. Vercel will show build logs - verify no errors
2. Check deployment URL: `https://elevate-home-preorder-app.vercel.app`
3. Test key features:
   - ✅ Sign up/login works
   - ✅ Profile persists to database
   - ✅ Chat responds with "Ask ElevateAI"
   - ✅ Avatar uploads to storage
   - ✅ Settings save to database

---

## Features Deployed

### Core Features
✅ **Authentication** - Supabase Auth with email/password  
✅ **Profile Management** - Avatar uploads, full name, tier tracking  
✅ **Comfort Profile** - Happy Number calculation & persistence  
✅ **System Specs** - HVAC efficiency metrics & calculations  
✅ **Dashboard** - Real-time metrics, Happy Number display  

### AI & Chat
✅ **Ask ElevateAI** - White-labeled AI assistant  
✅ **Tool Calling** - Weather lookup, HVAC knowledge base search  
✅ **User Context** - Personalized responses based on system data  
✅ **Chat History** - All conversations saved to database  

### Gamification & Loyalty
✅ **Elevate Credits** - Track loyalty transactions  
✅ **Service Scheduling** - Book appointments (saved to database)  
✅ **Savings Vault** - Rebate management & tracking  
✅ **Weather Integration** - Live Wichita forecast & AQI  

### Database Tables
- `users` - Core user data + credits, tier, Happy Number
- `comfort_profiles` - Preferred temp/humidity + health conditions
- `system_specs` - HVAC system data for efficiency calculations
- `loyalty_ledger` - Credit transactions & history
- `service_appointments` - Scheduled service visits
- `saved_rebates` - User's saved rebates & deals
- `chat_messages` - Conversation history
- `conversations` - Grouped chats

---

## Post-Deployment Validation

### 1. Test as New User
- Sign up at deployed URL
- Upload avatar
- Update comfort profile
- Verify data persists in Supabase

### 2. Test AI Chat
- Ask "How do I reduce energy bills?"
- AI should respond with Wichita context
- Check database for saved messages

### 3. Test Scheduling
- Go to Schedule Service
- Book an appointment
- Verify appears in `service_appointments` table

### 4. Test Loyalty
- Check Elevate Credits page
- Verify credits display (default 175)

---

## Troubleshooting

**"Supabase connection failed"**
- Verify `NEXT_PUBLIC_SUPABASE_URL` & keys in Vercel env vars
- Check Supabase project is active

**"Avatar upload fails"**
- Verify `avatars` bucket exists & is public
- Check bucket MIME types include image formats

**"Chat not responding"**
- Verify `/api/chat` route deployed
- Check browser console for errors
- Ensure user has database record

**"Settings don't save"**
- Verify RLS policies on tables
- Check user is authenticated (`auth.uid()` is set)

---

## Monitoring

### Logs
- **Vercel**: https://vercel.com/dashboard/prj_qVuErBXnlVPQoIUFrxIxcjM8Y2GC
- **Supabase**: Project > Logs tab

### Database
- Monitor row counts in Supabase tables
- Check RLS policies working (users only see own data)

### Performance
- Monitor API response times in Vercel dashboard
- Check database query performance in Supabase

---

## Next Steps (Post-Deployment)

1. **Email Notifications** - Send confirmation emails on appointments
2. **SMS Integration** - Text reminders for scheduled service
3. **Real System Integration** - Connect to Housecall Pro API
4. **Advanced Analytics** - Track user engagement, feature usage
5. **Referral System** - Full referral code tracking & rewards

---

## Support

For issues or questions:
- Check Supabase logs for SQL errors
- Check Vercel deployment logs for runtime errors
- Verify all SQL scripts ran successfully
- Confirm environment variables are set

**Deployment Complete! 🎉**
