# Roadmap – one platform for Surrey Immigration

All parts share the same Supabase database and login, so each new part is a new folder in `apps/`.

1. **Team dashboard** (this) – boss view of staff performance, live. ✅ v1
2. **Email automation** – staff / 3 PM / branch / boss emails from GitHub Actions, logged in the dashboard. ✅ engine moved here (schedule off until switch-over)
3. **Staff portal** – each counselor logs in and sees only their own numbers, pending leads and warnings (role-based rules on the same tables).
4. **Branch manager view** – Ratika / Amanpreet / Jasmine see their branch only.
5. **Own CRM** – leads, clients, files, payments in Supabase; Zoho becomes optional. Start by mirroring Zoho (already done) and adding screens.
6. **Client chat space** – clients log in, chat with their counselor, upload documents (Supabase Storage + Realtime).
7. **Immigration website** – public site (`apps/site`) whose enquiry form writes leads straight in.
