# MASTER BOOK

A modern appointment-booking platform using a static frontend and Supabase.

## Files
- `index.html`, `styles.css`, `app.js`: website frontend.
- `config.js`: Supabase project URL and public anon key.
- `supabase/functions/send-appointment-email/index.ts`: secure appointment email notifications.
- `supabase-admin-setup.sql`: optional platform-admin setup.

## Configure the website
1. Open `config.js`.
2. Add the Supabase Project URL and anon/public key from **Supabase → Project Settings → API**.
3. Never put the `service_role` key in `config.js` or browser code.

## Enable appointment emails (Resend)
The website calls the `send-appointment-email` Supabase Edge Function after an appointment is confirmed or cancelled. The function emails the client and the business contact address (or the business owner's account email).

1. Create a Resend account at https://resend.com/ and create an API key.
2. In Supabase, open **Edge Functions** and deploy a function named `send-appointment-email` using the file at `supabase/functions/send-appointment-email/index.ts`.
   - If using the Supabase CLI, from this project folder run:
     `supabase functions deploy send-appointment-email`
3. Add these Edge Function secrets in Supabase (Edge Functions → Secrets, or with the CLI):
   - `RESEND_API_KEY` = your Resend API key
   - `MASTER_BOOK_FROM_EMAIL` = a sender address verified in Resend, for example `MASTER BOOK <appointments@your-verified-domain.co.za>`
   Supabase automatically provides `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions in the hosted environment. Do not expose the service-role key.
4. Verify your sending domain in Resend before sending to real customers. Resend's `notifications@resend.dev` sender is only a testing fallback and is not suitable for production delivery.
5. Test with two email accounts: book an appointment, check both inboxes, then cancel it and check both inboxes again.

## Important
- Email delivery is separate from booking. If email sending fails, the booking/cancellation remains saved; check the Edge Function logs and Resend dashboard.
- The Edge Function checks the signed-in user is either the appointment's client or the business owner before sending.
- The frontend expects `create_booking` to return the new appointment ID (UUID or an object containing `id` / `appointment_id`) so it can request the confirmation email.
- Ensure your existing Supabase schema uses `appointments.client_id`, `appointments.business_id`, `appointments.service_id`, `appointments.start_at`, `appointments.end_at`, `businesses.owner_id`, and `services.name`. The function's select expects the relationships between appointments, businesses and services to be defined by foreign keys.
- This package does not include your Supabase database's original core schema migrations; retain the SQL scripts already used to create your current database.
