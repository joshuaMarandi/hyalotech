# Web wireframes (low fidelity)

Colours: these wireframes show layout only. The current look is the glass
style of D-051 (translucent panels over a deep navy page, dark by default
with a light mode), defined in `web/src/app/globals.css`. No emoji. Icons
from lucide-react.

## W1 App shell

```
+----------------+---------------------------------------------------------------+
| [logo] Hyalo-  | Dashboard / Overview          [ Search...  Ctrl K ] EN|SW [bell] [JM v] |
| tech      [<<] +---------------------------------------------------------------+
|                |                                                               |
| OVERVIEW       |  Page title                                  [Export] [+ New] |
| > Dashboard    |  Short description in muted text                              |
|                |                                                               |
| PEOPLE & LAND  |  +---------------------------------------------------------+  |
|   Farmers      |  |  page content (cards, table, map, form...)              |  |
|   Farms        |  |                                                         |  |
|   Farm map     |  +---------------------------------------------------------+  |
| FIELD OPS      |                                                               |
|   Surveys  v   |                                                               |
|     Builder    |                                                               |
|     Assignments|                                                               |
|     Responses  |                                                               |
| SOIL & LAB     |                                                               |
| ...            |                                                               |
| ADMINISTRATION |                                                               |
|   Users        |                                                               |
|   Roles        |                                                               |
|   Audit log    |                                                               |
+----------------+---------------------------------------------------------------+
```

Collapsed sidebar shows icons only with tooltips. Groups and items the role
cannot view are not rendered.

## W2 Standard list page (same on every module)

```
 Farmers                                                [Import] [Export v] [+ Add farmer]
 1,284 farmers registered
 +--------------------------------------------------------------------------------+
 | [Search name, phone, ID...]  [Region v] [District v] [Crop v] [Officer v] [Reset] |
 +--------------------------------------------------------------------------------+
 | [ ] | Farmer ID ^ | Name        | Phone        | Region  | Crops        | Status  | ... |
 | [ ] | HF-F-000001 | Neema Mushi | +255 754 ... | Iringa  | Maize, Beans | Active  | [:] |
 | [ ] | HF-F-000002 | Juma Said   | +255 713 ... | Mbeya   | Rice         | Pending | [:] |
 +--------------------------------------------------------------------------------+
 | 2 selected  [Export selected]           Rows 25 v   1-25 of 1,284   [<] 1 2 3 [>] |
 +--------------------------------------------------------------------------------+
```

- Row menu `[:]`: View (Sheet), Edit (Dialog), Delete (AlertDialog).
- Loading: Skeleton rows. Empty: icon, one line, primary action.
- Status badges: coloured dot plus text label.

## W3 Create / edit Dialog

```
 +--------------------------------------------- [x] +
 | Add farmer                                        |
 | Fields marked * are required                      |
 |                                                   |
 | Full name *        [                          ]   |
 | Phone *            [ +255                     ]   |
 |                    Phone must start with +255     |  <- inline Zod error (red)
 | Region *  [ v ]    District * [ v ]               |
 | Ward      [ v ]    Village    [ v ]               |
 | Crops grown        [ Maize x ][ Beans x ][ + ]    |
 | Language           ( ) English  (o) Swahili       |
 |                                                   |
 |                         [Cancel]  [Save farmer]   |
 +---------------------------------------------------+
```

Long forms (farm with map, survey builder settings) use a right-side Sheet.

## W4 Detail Sheet

```
                          +------------------------------------------- [x] +
                          | HF-F-000001  Neema Mushi           [Edit]       |
                          | Active  Iringa / Kilolo / Ilula                 |
                          | [Profile] [Farms 3] [Samples] [Surveys] [Audit] |
                          | ------------------------------------------------ |
                          |  Phone        +255 754 000 111                  |
                          |  Language     Swahili                           |
                          |  Officer      Baraka Mrema                      |
                          +--------------------------------------------------+
```

## W5 Confirm destructive action (AlertDialog)

```
 +------------------------------------------------+
 | Delete farmer HF-F-000002?                      |
 | The farmer and their 2 farms will be archived.  |
 | This can be restored by an administrator.       |
 |                         [Cancel] [Delete]       |  <- Delete in destructive red
 +------------------------------------------------+
```

## W6 Management dashboard

```
 Dashboard                          [Date range v] [Region v]
 +----------+----------+----------+----------+
 | Farmers  | Farms    | Hectares | Officers |
 | 1,284    | 2,031    | 3,412.5  | 18       |
 +----------+----------+----------+----------+
 | Samples  | Pending  | Open     | Orders   |
 | in lab 42| approvals| tickets 7| month 96 |
 +----------+----------+----------+----------+
 +------------------------------+ +----------------------+
 | Registrations over time (line)| | Farms by crop (donut)|
 +------------------------------+ +----------------------+
 +------------------------------+ +----------------------+
 | Soil pH by region (bar)       | | Lab pipeline (h-bar) |
 +------------------------------+ +----------------------+
```

## W7 Farm map

```
 Farm map                       [Region v] [Crop v] [Officer v]   [Boundaries on/off]
 +--------------------------------------------------------------------------------+
 |                                                                                |
 |        (12)          OpenStreetMap tiles, clustered markers,                   |
 |              (4)     polygons in #1D4ED8 outline with flat 15% tint fill        |
 |    (38)                                                                        |
 |                                                         [+] [-]                |
 +--------------------------------------------------------------------------------+
 Click a farm: popup with Farm ID, farmer, crop, size, [Open details].
```

## W8 Profile

```
 Profile
 [Personal details] [Security] [Preferences] [Sessions]
 +-------------------------------------------------------+
 | [avatar] [Change photo]                                |
 | Full name [            ]   Phone [            ]       |
 | Email     owner@...  (read only)  Role  Super Admin   |
 |                                          [Save]        |
 +-------------------------------------------------------+
 Security: current password not needed by Supabase; new password + confirm.
 Preferences: language select; notification switches (email, in-app, SMS).
 Sessions: table of device, IP, last active; [Sign out other sessions].
```

## W9 Roles and permissions (Phase 2)

```
 Roles and permissions
 | Role            | Users | Description                        |  [Edit permissions] |
 Dialog per role:
 | Module / submodule | View | Create | Edit | Delete | Approve | Export | Scope v |
 | Farmers            | [x]  | [x]    | [x]  | [ ]    | [ ]     | [x]    | Region  |
```
