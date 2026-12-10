# MASTER BOOK – setup (Windows, beginner friendly)
1. **Run the database file once:** Supabase dashboard → SQL Editor → paste `supabase/migrations/001_masterbook_additive.sql` → Run. It only ADDS tables starting with `mb_`; it changes nothing existing.
2. **Add your key:** open `js/config.js` in Notepad, replace `PASTE_YOUR_PUBLISHABLE_KEY_HERE` with your publishable key (Supabase → Settings → API). Never use the service-role key.
3. **Supabase → Authentication → URL Configuration:** set Site URL to your GitHub Pages address (https://YOURNAME.github.io/REPO/).
4. **Upload:** extract the ZIP, then in your repo choose Add file → Upload files, drag in EVERYTHING (including the hidden `.github` and `.nojekyll`; if Windows hides them, enable View → Hidden items). Commit to `main`.
5. **GitHub → Settings → Pages → Source: GitHub Actions.** Wait for the green tick in the Actions tab.
6. **Make yourself admin:** register, copy your id from Authentication → Users, run the commented `update mb_profiles...` line at the bottom of the SQL.

## Testing (nothing has been run live yet)
Register → confirm email → apply as adviser → log in as admin and set status to `listed_unverified` or `verified` → as another user, book a slot → cancel it.
## Email
`js/config.js` holds a GUESSED payload for `send-appointment-email`. Check your function's code (Supabase → Edge Functions) and edit `emailPayload`. Failures show a notice but never block booking.
