# User guide by role

Each section says what a role is for, which sidebar items it uses, and how to
do its main tasks. Sidebar names are those of the English screens; the
Swahili screens use the same order. A role sees only the items its
permissions allow, and only the records within its reach (own, assigned,
region or all). [roles-and-access.html](roles-and-access.html) has the full
table.

Every list works the same way: search box and filters at the top, click a
column title to sort, **Export** for Excel, CSV or PDF, and the row menu (three
dots) for view, edit and archive. **Export, Save as report** keeps the list's
filters under a name in **Reports, Saved reports**.

---

## Super Admin

Everything an Admin does, plus:

- **Roles and permissions:** choose, per role and module, how far each action
  reaches. Tick **Admin can edit** on a row to let Admins change that row.
- **Settings, System:** maintenance mode and live boundary walks.
- Creating and changing Admin accounts.

## Admin

Day-to-day running of the company's data.

- **Users:** add a user with a role, region and first password; reset a
  password; deactivate someone who left.
- **Field officers:** assign farmers to an officer from a searchable list of farmers.
- **Farmers, Farms, Farm map:** register and correct records; import farmers or
  farms from Excel (**Import** downloads a template).
- **Surveys:** build a questionnaire, publish it, assign it to officers, and
  review answers in **Responses**.
- **Price references:** current input prices, with the date they apply from.
- **Agro-dealers, Products, Orders, Financial providers:** set up shops and
  institutions and link each to its user account.
- **Trainings, Learning centre, News and publications:** plan sessions,
  publish articles and videos, post announcements.
- **Audit log:** who changed what and when.

## Agronomist

- **Soil samples, Lab results:** follow samples through the lab.
- **Recommendations:** create a plan from approved results, read the draft
  explanation, edit rates and dates, then approve or send back. Only approved
  plans reach the farmer.
- **Crop requirements:** nutrient targets and products used by the calculator.
- **Pest scans:** scans the AI was unsure about wait here. Confirm or correct
  the diagnosis; the farmer sees the answer after the next sync.
- **Pest and disease library, Pesticides:** the advice shown with each scan.
- **Learning centre:** write and publish resources in English and Swahili.
- **Support tickets:** answer, set priority and status, assign to a colleague.
- **Reports:** headline figures and charts by date range.

## Lab Technician

- **Soil samples:** receive samples sent to your lab and start analysis.
- **Lab results:** enter results one by one, or **Import** a whole batch from
  Excel by Sample ID. Errors are shown per row before anything is saved.
- Send results for approval; the agronomist approves them.

## Field Officer

Mostly on the **Android app**, which works without signal:

1. **Sync** at the start of the day with signal, to get your farmers,
   assignments, plans and news.
2. **Farmers:** register a farmer with a photo, then **Add farm**. On the farm,
   tap **Walk** and walk the edge of the field to record its boundary, or mark
   the corners.
3. **Assignments:** open a survey or visit and fill it in.
4. On a farmer: **Soil sample** to record a sample, **Scan** to photograph a
   sick plant, and **Farm records** to log an activity, expense or harvest.
5. **Sync** again when you have signal. The Sync tab shows anything the
   server refused and why; fix it and send again.

On the web you can see your farmers, farms, the farm map, surveys and samples,
and draw a boundary by tapping its corners.

## Farmer

On the **Android app**:

- **Home:** this season so far, the next tasks from your fertilizer plan, your
  latest soil report, money in and out, current input prices and news.
- **Crops:** your plans and their calendar (tick a task when done; reminders
  can be switched on), soil reports and pest scans.
- **Scan** a sick plant: the answer and advice arrive after sync.
- **Farm records:** log activities, expenses and harvests, even offline.
- **Buy inputs:** shops near you, their products and prices; place an order
  and follow it in **My orders**. Payment is agreed with the shop.
- **Money and loans:** profit and loss per crop and season, and your loans.
  **Plan next season** works out costs, income and the break-even price.
- **More:** news, the learning centre, support tickets, and call, WhatsApp
  or email support.

## Agro-dealer

- **Agro-dealers:** your shop's details, location and whether you deliver.
- **Products:** your catalogue with pack sizes, prices and stock.
- **Orders:** new orders arrive as **Placed**. Accept or reject, mark
  **Prepared**, then **Completed** when collected or delivered. Record the
  payment status and a note for the farmer.

## Service Provider

- **Irrigation:** the schedules given to you. The tiles show what is overdue,
  due today and coming up. **Record watering** after each visit; you can pause
  or resume a schedule but not change the plan.

## Financial Service Provider

- **Financial providers:** your institution's details and services.
- **Link requests:** ask a farmer to share their data using their Farmer ID.
  You see the farmer's name, phone and records only after the farmer
  consents, and lose access as soon as they revoke it.

## Management Viewer

- **Dashboard** and **Reports:** figures and charts for any date range.
- View and export every list except Administration. Nothing can be changed.
