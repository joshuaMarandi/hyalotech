# Android wireframes (low fidelity)

Same tokens as web. High contrast, no thin text, minimum touch target 48dp.
Header always shows the sync indicator.

## M1 Field officer home (bottom tabs)

```
+------------------------------------+
| Hyalotech        [Offline - 3 pending] |
+------------------------------------+
| Good morning, Baraka               |
| Today: 5 visits, 2 overdue         |
|                                    |
| +--------------------------------+ |
| | Soil baseline survey           | |
| | Neema Mushi  HF-F-000001       | |
| | Due today          [Start]     | |
| +--------------------------------+ |
| +--------------------------------+ |
| | Farm visit                     | |
| | Juma Said   (local, not synced)| |
| | Overdue 1 day      [Start]     | |
| +--------------------------------+ |
|                                    |
+------------------------------------+
| [Tasks] [Farmers] [Add +] [Samples] [Me] |
+------------------------------------+
```

## M2 Survey step (one question per screen for long surveys)

```
+------------------------------------+
| <  Soil baseline        3 of 14    |
| [=========-----------------------] |
|                                    |
| What crop is planted now? *        |
|                                    |
| ( ) Maize                          |
| ( ) Rice                           |
| (o) Beans                          |
| ( ) Other                          |
|                                    |
|                                    |
| [ Back ]              [ Next ]     |
+------------------------------------+
```

## M3 Walk the boundary

```
+------------------------------------+
| <  Farm boundary    [Online]       |
| +--------------------------------+ |
| |   map with live polyline       | |
| |      *---*                     | |
| |     /     \                    | |
| |    *       * <- you            | |
| +--------------------------------+ |
| Points 18   Area 1.42 ha           |
| GPS accuracy 4 m (good)            |
|                                    |
| [ Pause ]  [ Add point ] [ Finish ]|
+------------------------------------+
```

## M4 Sync screen

```
+------------------------------------+
| <  Sync              [Syncing]     |
| Last sync  10:42                   |
| Pending records      3             |
| Pending photos       7  (2.1 MB)   |
| Conflicts            1  [Review]   |
|                                    |
| [        Sync now        ]         |
+------------------------------------+
```

## M5 Farmer home

```
+------------------------------------+
| Hyalotech                 [Online] |
+------------------------------------+
| Season 2026/27 - Maize, 2 farms    |
| +--------------------------------+ |
| | Next application  in 3 days    | |
| | Hyalofert top dressing 50 kg/ha| |
| +--------------------------------+ |
| | Latest soil report  12 Dec     | |
| | pH 5.4 Low   N Deficient       | |
| +--------------------------------+ |
| | Income vs expenses             | |
| | [ bar chart, flat colours ]    | |
| +--------------------------------+ |
+------------------------------------+
| [Home] [Farms] [Scan] [Market] [Help] |
+------------------------------------+
```

## M6 Pest scan result

```
+------------------------------------+
| <  Scan result                     |
| [ photo ]                          |
| Fall armyworm            82%       |
| Maize streak virus       11%       |
| Northern leaf blight      4%       |
|                                    |
| This result is guidance only.      |
| Recommended control: ...           |
|                                    |
| [ Send to agronomist ]             |
+------------------------------------+
```

## M7 Help

```
+------------------------------------+
| Help and support                   |
| [ Call Hyalotech        ]  phone   |
| [ WhatsApp              ]          |
| [ Email                 ]          |
| Learning centre  >                 |
+------------------------------------+
```
