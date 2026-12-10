// MASTER BOOK — appointment email notifications
// Deploy as: supabase/functions/send-appointment-email/index.ts
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const resendKey = Deno.env.get("RESEND_API_KEY");
    const fromEmail = Deno.env.get("MASTER_BOOK_FROM_EMAIL") || "MASTER BOOK <notifications@resend.dev>";

    if (!resendKey) throw new Error("Email provider is not configured. Add RESEND_API_KEY to Supabase Edge Function secrets.");

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return new Response(JSON.stringify({ error: "Authentication required." }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) return new Response(JSON.stringify({ error: "Invalid session." }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const { appointment_id, action } = await req.json();
    if (!appointment_id || !["confirmed", "cancelled"].includes(action)) {
      return new Response(JSON.stringify({ error: "A valid appointment_id and action are required." }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const admin = createClient(supabaseUrl, serviceRoleKey);
    const { data: appointment, error: appointmentError } = await admin
      .from("appointments")
      .select("id, client_id, business_id, service_id, start_at, end_at, status, businesses(name,email,owner_id), services(name,price)")
      .eq("id", appointment_id)
      .single();

    if (appointmentError || !appointment) throw new Error("Appointment not found.");
    const isClient = appointment.client_id === user.id;
    const isBusinessOwner = appointment.businesses?.owner_id === user.id;
    if (!isClient && !isBusinessOwner) {
      return new Response(JSON.stringify({ error: "You are not allowed to send notifications for this appointment." }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const { data: clientAuth } = await admin.auth.admin.getUserById(appointment.client_id);
    const { data: ownerAuth } = await admin.auth.admin.getUserById(appointment.businesses.owner_id);
    const clientEmail = clientAuth?.user?.email;
    const ownerEmail = appointment.businesses.email || ownerAuth?.user?.email;
    const recipients = [...new Set([clientEmail, ownerEmail].filter(Boolean))];

    if (!recipients.length) throw new Error("No recipient email addresses are available.");

    const date = new Date(appointment.start_at);
    const dateLabel = new Intl.DateTimeFormat("en-ZA", { dateStyle: "full", timeStyle: "short", timeZone: "Africa/Johannesburg" }).format(date);
    const businessName = appointment.businesses?.name || "Your business";
    const serviceName = appointment.services?.name || "Appointment";
    const isCancelled = action === "cancelled";
    const subject = isCancelled ? `Appointment cancelled — ${businessName}` : `Booking confirmed — ${businessName}`;
    const heading = isCancelled ? "Your appointment has been cancelled" : "Your appointment is confirmed";
    const intro = isCancelled
      ? "The appointment below has been cancelled in MASTER BOOK."
      : "Your appointment has been successfully booked in MASTER BOOK.";

    const html = `
      <div style="margin:0;padding:36px 16px;background:#f3f6fb;font-family:Arial,sans-serif;color:#14213d">
        <div style="max-width:620px;margin:auto;background:#ffffff;border:1px solid #e5eaf2;border-radius:18px;overflow:hidden">
          <div style="padding:28px 32px;background:#101f43;color:#ffffff">
            <div style="font-size:12px;letter-spacing:3px;font-weight:bold;color:#f5ad22">MASTER BOOK</div>
            <h1 style="font-size:26px;margin:14px 0 0">${heading}</h1>
          </div>
          <div style="padding:30px 32px">
            <p style="font-size:15px;line-height:1.7">${intro}</p>
            <div style="margin:24px 0;padding:20px;background:#f5f7fb;border-radius:12px">
              <p style="margin:0 0 12px"><strong>Business:</strong> ${escapeHtml(businessName)}</p>
              <p style="margin:0 0 12px"><strong>Service:</strong> ${escapeHtml(serviceName)}</p>
              <p style="margin:0 0 12px"><strong>Date and time:</strong> ${escapeHtml(dateLabel)}</p>
              <p style="margin:0"><strong>Reference:</strong> ${escapeHtml(appointment.id)}</p>
            </div>
            <p style="font-size:13px;line-height:1.6;color:#64748b">This is an automated message from MASTER BOOK. Please do not reply directly to this email.</p>
          </div>
          <div style="padding:18px 32px;background:#f8fafc;color:#64748b;font-size:12px">Appointments made masterful.</div>
        </div>
      </div>`;

    const resendResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Authorization": `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: fromEmail, to: recipients, subject, html }),
    });
    const resendResult = await resendResponse.json();
    if (!resendResponse.ok) throw new Error(resendResult.message || "Email provider rejected the message.");

    return new Response(JSON.stringify({ success: true, email_id: resendResult.id }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (error) {
    console.error("send-appointment-email:", error);
    return new Response(JSON.stringify({ error: error.message || "Unable to send email." }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c] as string));
}
