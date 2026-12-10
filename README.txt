MASTERBOOK MEETINGS - SETUP (about 20 minutes, Windows friendly)

A. GITHUB (upload to the TOP LEVEL of the repo, no extra folders)
   index.html and .nojekyll. (001_meetings.sql and the "supabase" folder are for you to copy from; uploading them is optional.)
   Settings > Pages > Deploy from a branch > main > / (root).

B. YOUR KEY (ALREADY DONE: your publishable key is already inside index.html, skip this step)
   Open index.html in Notepad, Ctrl+F "PASTE_YOUR_PUBLISHABLE_KEY_HERE", replace with your Supabase publishable key. Keep the quotes. Never use a service-role key.

C. DATABASE
   Supabase > SQL Editor > paste ALL of 001_meetings.sql > Run. It only adds new mbm_ tables and is safe to run twice.

D. THE OWNER'S LOGIN
   1. Supabase > Authentication > Users > Add user (owner's email + password, tick auto-confirm).
   2. SQL Editor: run   insert into mbm_hosts select id from auth.users where email='OWNER-EMAIL';
   3. Authentication > URL Configuration: set Site URL to your GitHub Pages address.
   4. Open your site, click "Host login", then use Settings, Meeting types, Hours and Time off to set up the business.

E. EMAILS (new function, your old one is left alone)
   1. Supabase > Edge Functions > Deploy a new function > name it exactly: mbm-send-email > paste supabase/functions/mbm-send-email/index.ts > Deploy.
   2. Edge Functions > Secrets: RESEND_API_KEY must exist (you said it does). Add MAIL_FROM like  MasterBook <bookings@yourdomain.co.za>  and SITE_URL = your GitHub Pages address.
   3. Resend only delivers to people other than yourself once your sending domain is verified in Resend.
   4. Make a test booking and check both inboxes.

F. TEST CHECKLIST
   Book a meeting on your phone > see it under Bookings > confirm both emails arrive > cancel with the link from the email > try booking inside 2 hours (should not be offered) > add Time off and confirm those times disappear.
   Nothing here has been run against your live Supabase yet.
