# Handover

This document is for the person at Hyalosustainers who will own Hyalotech
after delivery: what was built, where it runs, what to do each week, and
what is still open.

## 1. What is delivered

| Part | What it is | Where |
|---|---|---|
| Web dashboard | All administration, review, finance, marketplace, knowledge and reports screens, in English and Swahili | `https://hyalotech.hyalosustainers.com` |
| API | `/api/v1` for the Android app (sync, scans, recommendations, exports) | Same address |
| Android app | Field officers and farmers; works offline and syncs | APK built from `mobile/` (deployment guide, section 11) |
| Database | Supabase (Postgres, sign-in, file storage), every rule enforced in the database | Supabase VPS |
| Source code | Web, app, database migrations, tests, documents | Private GitHub repository |

The full list of features is in the [SRS](SRS.md). The [user guide](user-guide.md)
explains each role's screens, and [roles-and-access.html](roles-and-access.html)
shows every role's sidebar and permissions.

## 2. Accounts and secrets

No password, key or token is stored in the repository. Keep them in a secure
handover document (a password manager or a sealed document), and give each
person only what they need. It must hold:

- Super Admin sign-in (email and password) for the web dashboard.
- SSH access to the web VPS and the Supabase VPS (user names and keys).
- Supabase: the anon key, the service role key and the database password
  (all in the Supabase `.env` file on the Supabase VPS).
- The web server secrets file `/etc/hyalotech/web.env` (a copy).
- The AI provider key, if AI explanations and scan diagnosis are switched on.
- GitHub: the repository owner account and the server's read-only deploy key.
- Domain and DNS account for `hyalosustainers.com`.
- The Android signing key, if the app is published with one.

Change the Super Admin password and the database password after handover,
and whenever someone with access leaves.

## 3. First week after handover

1. Apply migrations `0017` to `0024` and deploy the current code
   ([deployment guide](deployment.md), sections 8, 9 and 14).
2. Set up the nightly backup and run one restore check (section 13).
3. Build and install the new Android APK on the field officers' phones.
4. In **Settings**, check the support phone, WhatsApp and email shown in the
   app, and the crop, ward and village lists.
5. In **Roles and permissions**, review what each role may do. The defaults
   are described in [roles-and-access.html](roles-and-access.html).
6. Create the staff accounts in **Users**, and assign field officers to
   farmers in **Field officers**.
7. Switch maintenance mode off in **Settings, System** when ready to open
   the site to everyone.

## 4. Routine work

| When | Task | Who |
|---|---|---|
| Daily | Review pest scans waiting for an agronomist, and recommendations to approve | Agronomist |
| Daily | Answer open support tickets | Support staff |
| Weekly | Check the backup log: `tail /var/log/hyalotech-backup.log` on the Supabase VPS | IT |
| Weekly | Look at **Sync** problems reported by officers (the app's Sync tab lists refused items) | Field supervisor |
| Monthly | Run the restore check (deployment guide, section 13) | IT |
| Monthly | Update **Price references** with current input prices | Admin |
| Monthly | Review **Audit log** for unusual changes, and remove accounts of people who left | Super Admin |
| On release | Apply new migrations, deploy, build a new APK if the app changed | IT |

## 5. How to change common things

| To change | Where |
|---|---|
| What a role can see or do | Roles and permissions (Super Admin; Admin only for rows opened to Admin) |
| A user's role, region or password | Users |
| Which farmers an officer works with | Field officers |
| Support contacts shown in the app | Settings |
| Close the site for maintenance | Settings, System, Maintenance mode |
| Live boundary walks | Settings, System (off by default; tell officers before switching on) |
| Crop nutrient targets used by the fertilizer calculator | Crop requirements |
| Fertilizer products used in plans | Crop requirements, Products tab |
| Pests, diseases and registered pesticides | Pest and disease library, Pesticides |

## 6. Known limits

- **Payments** are recorded, not made: orders and loans store how and whether
  something was paid. Online payment is out of scope.
- **PDF** files come from the browser's print dialog ("Save as PDF"), for
  soil reports and for any list (up to 2,000 rows; use Excel for more).
- **The Android app** works offline for farmers, farms, surveys, soil samples,
  pest scans, activities, expenses and harvests. The marketplace, support
  tickets, profit and loss and loans need a connection; the last copy stays
  readable offline.
- **Web boundary walking** needs signal and the screen kept on; the Android
  app is the main field tool (D-043).
- **The budget planner** on the phone is kept on that phone only.
- **Loans** use flat interest (D-048).
- **AI** explanations and scan diagnosis need an AI provider key. Without it,
  explanations use templates and every scan goes to an agronomist.

Every design decision is recorded in [decisions.md](decisions.md); ideas left
for later are in [future.md](future.md).

## 7. Open points for the company

- Company contact details for the website footer and the app's support links.
- Whether new pest scan IDs should get their own prefix. Farm IDs and scan
  IDs both start with `HF-P-`, so a farm and a scan can have the same number.
- Whether the farm map should use a plainer background without hills and
  other map symbols.
- Whether Farmers should keep the **Farmers** tab (it shows only their own
  record); it can be hidden in Roles and permissions.

## 8. Where to look when something breaks

| Symptom | First check |
|---|---|
| Site does not open | `systemctl status hyalotech-web`, then `journalctl -u hyalotech-web -n 100` on the web VPS |
| Site opens, data does not load | Supabase containers on the Supabase VPS: `docker ps` |
| Phones cannot sync | The site must be on HTTPS; the Sync tab shows the error; maintenance mode blocks sync |
| A user cannot see something | Their role in Users, then that role in Roles and permissions |
| A bad release | `sudo -iu hyalotech bash /opt/hyalotech/src/deploy/rollback.sh` |
