// ONE-TIME SETUP: paste your Supabase publishable (anon) key below. NEVER paste a service-role key here.
export const SUPABASE_URL = "https://ngvpaihjqiljlmlnrojs.supabase.co";
export const SUPABASE_KEY = "PASTE_YOUR_PUBLISHABLE_KEY_HERE";
// Email function adapter. I could not inspect your existing function, so this payload is a GUESS.
// If emails fail, change the body here to match what send-appointment-email expects.
export const EMAIL_FUNCTION = "send-appointment-email";
export const emailPayload = (type, appointmentId) => ({ type, appointment_id: appointmentId });
