# Palettes and fonts

The starter's cards are drawn in **paper**. To use another palette, replace each paper value in every card you write
with the same role's value below (the values are written inline, so a find-and-replace per value does it). One palette
for the whole set. The `Styles` page of the canvas shows the three side by side.

| Role | Used for | paper | mint | night |
| --- | --- | --- | --- | --- |
| Ground | the card's background; text on the accent pill | `#F5F0E6` | `#E4F1EA` | `#161A2E` |
| Surface | boxes and the light comparison column | `#FFFDF8` | `#FFFFFF` | `#222842` |
| Ink | text; the dark comparison column and the first diagram step | `#1E1B18` | `#0F2E22` | `#F4EFE6` |
| Muted | header, footer, subtitles, explanations in lists | `#5F574D` | `#3D5C4F` | `#B4B0C6` |
| Accent | page number, pills, rules, numbers, arrows | `#B83A26` | `#11704F` | `#F2B544` |
| Highlight | the highlighter under key words; the tick on the dark column | `#F2CB57` | `#FFDF6E` | `#5A4A1E` |
| Line | header rule, list rules | `#DDD3C1` | `#C3DCCF` | `#363C5E` |
| Slot | the cover's empty picture slot | `#E9E1D2` | `#D3E7DC` | `#2B3152` |

On **night** the dark comparison column and the first diagram step take Ink (`#F4EFE6`) as their background, which
makes them the light ones: give their text Ground (`#161A2E`), as the starter does, and they read correctly.

All text pairs pass 4.5:1: Ink and Muted on Ground and Surface, Accent on Ground, Ground on Accent, Ink on Highlight.
Keep it that way if the person asks for their own colours.

## Fonts

| Palette | Headings (`font-family` on titles, statements, quotations, big numbers) | Body |
| --- | --- | --- |
| paper | `'Noto Serif SC', 'Songti SC', serif` | `'Noto Sans SC', 'PingFang SC', 'Hiragino Sans GB', sans-serif` |
| mint | `'Noto Sans SC', 'PingFang SC', sans-serif` | the same |
| night | `'Noto Serif SC', 'Songti SC', serif` | the same |

Each card loads both families from Google Fonts in its `<helmet>` (the only remote files a design may load); keep that
`<link>` as it is. For a Japanese or Korean book, swap in Noto Serif JP / KR and Noto Sans JP / KR in the link and the
`font-family` values.
