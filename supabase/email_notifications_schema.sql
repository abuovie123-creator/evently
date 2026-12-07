-- ==============================================================================
-- EMAIL NOTIFICATIONS, EDITABLE TEMPLATES & ADMIN ACTIVITY TRIGGERS
-- ==============================================================================
-- Run this script in your Supabase Dashboard -> SQL Editor.
-- Safe to re-run: uses IF NOT EXISTS and ON CONFLICT DO NOTHING for seed data.
-- ==============================================================================

-- 1. Add optional metadata column to notifications for rich email variables
ALTER TABLE public.notifications
    ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

-- 2. Editable Email Templates Table (Admin-managed)
CREATE TABLE IF NOT EXISTS public.email_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    target_role TEXT NOT NULL DEFAULT 'user' CHECK (target_role IN ('user', 'admin')),
    subject TEXT NOT NULL,
    body_html TEXT NOT NULL,
    variables TEXT[] DEFAULT '{}',
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.email_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can manage email templates" ON public.email_templates;
CREATE POLICY "Admins can manage email templates"
    ON public.email_templates
    FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

-- 3. Email Delivery / Dry-Run Logs Table
CREATE TABLE IF NOT EXISTS public.email_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    notification_id UUID REFERENCES public.notifications(id) ON DELETE SET NULL,
    recipient_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    recipient_email TEXT NOT NULL,
    template_slug TEXT NOT NULL,
    subject TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('logged', 'sent', 'failed', 'skipped')),
    provider TEXT NOT NULL DEFAULT 'dry-run',
    error_message TEXT,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.email_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can view email logs" ON public.email_logs;
CREATE POLICY "Admins can view email logs"
    ON public.email_logs
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

-- 4. Seed Default Email Templates (won't overwrite admin edits on re-run)
INSERT INTO public.email_templates (slug, name, description, target_role, subject, body_html, variables, is_enabled)
VALUES
(
    'message_new',
    'New Message Alert',
    'Sent to a client or planner when they receive a new chat message.',
    'user',
    'New message from {{sender_name}} on Evently',
    '<div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; padding: 32px; background: #FAF8F3; color: #1C1A16; border: 1px solid #D4C5A9;">
  <h2 style="margin: 0 0 12px; font-weight: 600;">You have a new message</h2>
  <p style="font-family: Arial, sans-serif; font-size: 14px; line-height: 1.6;">Hello {{recipient_name}},</p>
  <p style="font-family: Arial, sans-serif; font-size: 14px; line-height: 1.6;"><strong>{{sender_name}}</strong> sent you a message:</p>
  <blockquote style="font-family: Arial, sans-serif; font-size: 14px; background: #F5F0E8; border-left: 3px solid #C4A55A; padding: 12px 16px; margin: 16px 0;">{{message_preview}}</blockquote>
  <p style="margin: 24px 0;"><a href="{{login_url}}" style="display: inline-block; background: #1C1A16; color: #FAF8F3; padding: 12px 24px; text-decoration: none; font-family: Arial, sans-serif; font-size: 12px; text-transform: uppercase; letter-spacing: 1px;">Log in to Reply</a></p>
</div>',
    ARRAY['recipient_name', 'sender_name', 'message_preview', 'login_url'],
    TRUE
),
(
    'booking_new',
    'New Booking Request (Planner)',
    'Sent to a planner when a client submits a new booking request.',
    'user',
    'New booking request from {{client_name}}',
    '<div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; padding: 32px; background: #FAF8F3; color: #1C1A16; border: 1px solid #D4C5A9;">
  <h2 style="margin: 0 0 12px; font-weight: 600;">New Booking Request</h2>
  <p style="font-family: Arial, sans-serif; font-size: 14px; line-height: 1.6;">Hello {{recipient_name}},</p>
  <p style="font-family: Arial, sans-serif; font-size: 14px; line-height: 1.6;">You received a new booking request from <strong>{{client_name}}</strong> for <strong>{{event_type}}</strong> ({{event_date}}).</p>
  <p style="font-family: Arial, sans-serif; font-size: 14px; line-height: 1.6;">Please log in to your dashboard to accept or respond to this booking request.</p>
  <p style="margin: 24px 0;"><a href="{{login_url}}" style="display: inline-block; background: #1C1A16; color: #FAF8F3; padding: 12px 24px; text-decoration: none; font-family: Arial, sans-serif; font-size: 12px; text-transform: uppercase; letter-spacing: 1px;">Log in to Accept Booking</a></p>
</div>',
    ARRAY['recipient_name', 'client_name', 'event_type', 'event_date', 'login_url'],
    TRUE
),
(
    'booking_update',
    'Booking Status Update (Client)',
    'Sent to a client when their booking request is accepted, declined, or updated.',
    'user',
    'Your booking for {{event_type}} has been {{status}}',
    '<div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; padding: 32px; background: #FAF8F3; color: #1C1A16; border: 1px solid #D4C5A9;">
  <h2 style="margin: 0 0 12px; font-weight: 600;">Booking Status Update</h2>
  <p style="font-family: Arial, sans-serif; font-size: 14px; line-height: 1.6;">Hello {{recipient_name}},</p>
  <p style="font-family: Arial, sans-serif; font-size: 14px; line-height: 1.6;">Your booking for <strong>{{event_type}}</strong> with <strong>{{planner_name}}</strong> has been updated to: <strong>{{status}}</strong>.</p>
  <p style="margin: 24px 0;"><a href="{{login_url}}" style="display: inline-block; background: #1C1A16; color: #FAF8F3; padding: 12px 24px; text-decoration: none; font-family: Arial, sans-serif; font-size: 12px; text-transform: uppercase; letter-spacing: 1px;">View Booking</a></p>
</div>',
    ARRAY['recipient_name', 'planner_name', 'event_type', 'status', 'event_date', 'login_url'],
    TRUE
),
(
    'subscription_update',
    'Subscription Updated',
    'Sent to a planner when their subscription plan changes.',
    'user',
    'Your Evently subscription has been updated',
    '<div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; padding: 32px; background: #FAF8F3; color: #1C1A16; border: 1px solid #D4C5A9;">
  <h2 style="margin: 0 0 12px; font-weight: 600;">Subscription Updated</h2>
  <p style="font-family: Arial, sans-serif; font-size: 14px; line-height: 1.6;">Hello {{recipient_name}},</p>
  <p style="font-family: Arial, sans-serif; font-size: 14px; line-height: 1.6;">{{message}}</p>
  <p style="margin: 24px 0;"><a href="{{login_url}}" style="display: inline-block; background: #1C1A16; color: #FAF8F3; padding: 12px 24px; text-decoration: none; font-family: Arial, sans-serif; font-size: 12px; text-transform: uppercase; letter-spacing: 1px;">Open Dashboard</a></p>
</div>',
    ARRAY['recipient_name', 'message', 'login_url'],
    TRUE
),
(
    'new_signup',
    'Admin: New User Registered',
    'Sent to admin when a new client or planner registers on the platform.',
    'admin',
    '[Admin] New {{user_role}} registered: {{user_name}}',
    '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 28px; background: #111111; color: #FAF8F3; border: 1px solid #333;">
  <h2 style="margin: 0 0 12px; color: #C4A55A;">New User Registration</h2>
  <p style="font-size: 14px; line-height: 1.6;">A new user has joined Evently:</p>
  <ul style="font-size: 14px; line-height: 1.8;">
    <li><strong>Name:</strong> {{user_name}}</li>
    <li><strong>Email:</strong> {{user_email}}</li>
    <li><strong>Role:</strong> {{user_role}}</li>
  </ul>
  <p style="margin: 20px 0;"><a href="{{login_url}}" style="display: inline-block; background: #C4A55A; color: #111111; padding: 10px 20px; text-decoration: none; font-size: 12px; font-weight: bold; text-transform: uppercase;">Open Admin Dashboard</a></p>
</div>',
    ARRAY['user_name', 'user_email', 'user_role', 'login_url'],
    TRUE
),
(
    'new_booking',
    'Admin: New Booking Request',
    'Sent to admin whenever any client submits a booking request.',
    'admin',
    '[Admin] New booking request: {{client_name}} -> {{planner_name}}',
    '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 28px; background: #111111; color: #FAF8F3; border: 1px solid #333;">
  <h2 style="margin: 0 0 12px; color: #C4A55A;">New Booking Activity</h2>
  <p style="font-size: 14px; line-height: 1.6;"><strong>{{client_name}}</strong> requested a booking with <strong>{{planner_name}}</strong> for <strong>{{event_type}}</strong> ({{event_date}}).</p>
  <p style="margin: 20px 0;"><a href="{{login_url}}" style="display: inline-block; background: #C4A55A; color: #111111; padding: 10px 20px; text-decoration: none; font-size: 12px; font-weight: bold; text-transform: uppercase;">View in Admin</a></p>
</div>',
    ARRAY['client_name', 'planner_name', 'event_type', 'event_date', 'login_url'],
    TRUE
),
(
    'new_transaction',
    'Admin: New Payment / Transaction',
    'Sent to admin when a payment is completed via Paystack or Flutterwave.',
    'admin',
    '[Admin] New payment received ({{amount}})',
    '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 28px; background: #111111; color: #FAF8F3; border: 1px solid #333;">
  <h2 style="margin: 0 0 12px; color: #C4A55A;">New Payment Received</h2>
  <p style="font-size: 14px; line-height: 1.6;">{{message}}</p>
  <p style="margin: 20px 0;"><a href="{{login_url}}" style="display: inline-block; background: #C4A55A; color: #111111; padding: 10px 20px; text-decoration: none; font-size: 12px; font-weight: bold; text-transform: uppercase;">View Transactions</a></p>
</div>',
    ARRAY['message', 'amount', 'user_name', 'login_url'],
    TRUE
),
(
    'bank_transfer',
    'Admin: Bank Transfer / Ad Boost Payment',
    'Sent to admin when a user submits a manual bank transfer for ad boosts, tier upgrades, or subscriptions.',
    'admin',
    '[Admin] Bank transfer payment proof from {{user_name}}',
    '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 28px; background: #111111; color: #FAF8F3; border: 1px solid #333;">
  <h2 style="margin: 0 0 12px; color: #C4A55A;">Bank Transfer Submitted</h2>
  <p style="font-size: 14px; line-height: 1.6;">{{message}}</p>
  <p style="margin: 20px 0;"><a href="{{login_url}}" style="display: inline-block; background: #C4A55A; color: #111111; padding: 10px 20px; text-decoration: none; font-size: 12px; font-weight: bold; text-transform: uppercase;">Review Payment</a></p>
</div>',
    ARRAY['message', 'user_name', 'amount', 'login_url'],
    TRUE
),
(
    'platform_alert',
    'Admin: Platform / Support Activity',
    'Sent to admin for support tickets and general platform alerts.',
    'admin',
    '[Admin] {{title}}',
    '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 28px; background: #111111; color: #FAF8F3; border: 1px solid #333;">
  <h2 style="margin: 0 0 12px; color: #C4A55A;">{{title}}</h2>
  <p style="font-size: 14px; line-height: 1.6;">{{message}}</p>
  <p style="margin: 20px 0;"><a href="{{login_url}}" style="display: inline-block; background: #C4A55A; color: #111111; padding: 10px 20px; text-decoration: none; font-size: 12px; font-weight: bold; text-transform: uppercase;">Open Admin</a></p>
</div>',
    ARRAY['title', 'message', 'login_url'],
    TRUE
)
ON CONFLICT (slug) DO NOTHING;

-- 5. Enrich Notification Triggers with Metadata + Admin Notifications
-- 5a. New Booking -> Notify Planner AND Admins
CREATE OR REPLACE FUNCTION public.handle_new_booking_notification()
RETURNS TRIGGER AS $$
DECLARE
    v_client_name TEXT;
    v_planner_name TEXT;
    v_event_date TEXT;
    v_admin RECORD;
BEGIN
    SELECT COALESCE(full_name, email, 'A client') INTO v_client_name
    FROM public.profiles WHERE id = NEW.client_id;

    SELECT COALESCE(full_name, email, 'Planner') INTO v_planner_name
    FROM public.profiles WHERE id = NEW.planner_id;

    v_event_date := COALESCE(TO_CHAR(NEW.event_date::date, 'Mon DD, YYYY'), 'TBD');

    -- Notify Planner
    INSERT INTO public.notifications (user_id, type, title, message, link_url, metadata)
    VALUES (
        NEW.planner_id,
        'booking_new',
        'New Booking Request',
        'You have received a new booking request from ' || v_client_name || ' for a ' || NEW.event_type || '.',
        '/dashboard/planner/bookings',
        jsonb_build_object(
            'booking_id', NEW.id,
            'client_name', v_client_name,
            'planner_name', v_planner_name,
            'event_type', NEW.event_type,
            'event_date', v_event_date
        )
    );

    -- Notify Admins
    FOR v_admin IN SELECT id FROM public.profiles WHERE role = 'admin' LOOP
        INSERT INTO public.notifications (user_id, type, title, message, link_url, metadata)
        VALUES (
            v_admin.id,
            'new_booking',
            'New Booking Request',
            v_client_name || ' requested a booking with ' || v_planner_name || ' for ' || NEW.event_type || '.',
            '/dashboard/admin',
            jsonb_build_object(
                'booking_id', NEW.id,
                'client_name', v_client_name,
                'planner_name', v_planner_name,
                'event_type', NEW.event_type,
                'event_date', v_event_date
            )
        );
    END LOOP;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 5b. Booking Status Update -> Notify Client with Metadata
CREATE OR REPLACE FUNCTION public.handle_booking_status_notification()
RETURNS TRIGGER AS $$
DECLARE
    v_planner_name TEXT;
    v_event_date TEXT;
BEGIN
    IF (OLD.status IS DISTINCT FROM NEW.status) THEN
        SELECT COALESCE(full_name, email, 'Your planner') INTO v_planner_name
        FROM public.profiles WHERE id = NEW.planner_id;

        v_event_date := COALESCE(TO_CHAR(NEW.event_date::date, 'Mon DD, YYYY'), 'TBD');

        INSERT INTO public.notifications (user_id, type, title, message, link_url, metadata)
        VALUES (
            NEW.client_id,
            'booking_update',
            'Booking Status Update',
            'Your booking for ' || NEW.event_type || ' has been ' || NEW.status || '.',
            '/dashboard/client#bookings',
            jsonb_build_object(
                'booking_id', NEW.id,
                'planner_name', v_planner_name,
                'event_type', NEW.event_type,
                'status', NEW.status,
                'event_date', v_event_date
            )
        );
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 5c. New Message -> Notify Recipient with Sender & Message Preview
CREATE OR REPLACE FUNCTION public.handle_new_message_notification()
RETURNS TRIGGER AS $$
DECLARE
    recipient_id UUID;
    v_sender_name TEXT;
    v_preview TEXT;
BEGIN
    SELECT
        CASE
            WHEN client_id = NEW.sender_id THEN planner_id
            ELSE client_id
        END INTO recipient_id
    FROM public.conversations
    WHERE id = NEW.conversation_id;

    IF recipient_id IS NOT NULL THEN
        SELECT COALESCE(full_name, email, 'Someone') INTO v_sender_name
        FROM public.profiles WHERE id = NEW.sender_id;

        v_preview := LEFT(COALESCE(NEW.content, ''), 240);

        INSERT INTO public.notifications (user_id, type, title, message, link_url, metadata)
        VALUES (
            recipient_id,
            'message_new',
            'New Message from ' || v_sender_name,
            'You have received a new message from ' || v_sender_name || '.',
            '/dashboard/messages',
            jsonb_build_object(
                'conversation_id', NEW.conversation_id,
                'sender_id', NEW.sender_id,
                'sender_name', v_sender_name,
                'message_preview', v_preview
            )
        );
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 5d. New User Signup -> Notify Admins
CREATE OR REPLACE FUNCTION public.handle_admin_new_user_notification()
RETURNS TRIGGER AS $$
DECLARE
    v_admin RECORD;
    v_name TEXT;
    v_role TEXT;
BEGIN
    v_name := COALESCE(NEW.full_name, NEW.email, 'New User');
    v_role := COALESCE(NEW.role, 'client');

    IF v_role <> 'admin' THEN
        FOR v_admin IN SELECT id FROM public.profiles WHERE role = 'admin' LOOP
            INSERT INTO public.notifications (user_id, type, title, message, link_url, metadata)
            VALUES (
                v_admin.id,
                'new_signup',
                'New User Registered',
                v_name || ' (' || v_role || ') just created an account.',
                '/dashboard/admin#users',
                jsonb_build_object(
                    'user_id', NEW.id,
                    'user_name', v_name,
                    'user_email', COALESCE(NEW.email, ''),
                    'user_role', v_role
                )
            );
        END LOOP;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_profile_created_admin_notification ON public.profiles;
CREATE TRIGGER on_profile_created_admin_notification
    AFTER INSERT ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.handle_admin_new_user_notification();

-- 5e. New Payment / Bank Transfer / Ad Boost / Tier Upgrade -> Notify Admins ONLY
CREATE OR REPLACE FUNCTION public.handle_admin_payment_notification()
RETURNS TRIGGER AS $$
DECLARE
    v_admin RECORD;
    v_user_name TEXT;
    v_type TEXT;
    v_title TEXT;
    v_amount TEXT;
BEGIN
    SELECT COALESCE(full_name, email, 'A user') INTO v_user_name
    FROM public.profiles WHERE id = NEW.profile_id;

    v_amount := COALESCE(NEW.amount::text, '0');
    v_type := CASE WHEN NEW.status = 'approved' THEN 'new_transaction' ELSE 'bank_transfer' END;
    v_title := CASE
        WHEN NEW.status = 'approved' THEN 'New Payment Received'
        ELSE 'New Bank Transfer Submitted'
    END;

    FOR v_admin IN SELECT id FROM public.profiles WHERE role = 'admin' LOOP
        INSERT INTO public.notifications (user_id, type, title, message, link_url, metadata)
        VALUES (
            v_admin.id,
            v_type,
            v_title,
            v_user_name || ' submitted a payment of ' || v_amount || ' for ' || COALESCE(NEW.target_tier, 'plan/boost') || ' (' || COALESCE(NEW.status, 'pending') || ').',
            '/dashboard/admin/transactions',
            jsonb_build_object(
                'transfer_id', NEW.id,
                'user_name', v_user_name,
                'amount', v_amount,
                'target_tier', COALESCE(NEW.target_tier, ''),
                'status', COALESCE(NEW.status, 'pending')
            )
        );
    END LOOP;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_bank_transfer_admin_notification ON public.bank_transfers;
CREATE TRIGGER on_bank_transfer_admin_notification
    AFTER INSERT ON public.bank_transfers
    FOR EACH ROW EXECUTE FUNCTION public.handle_admin_payment_notification();
