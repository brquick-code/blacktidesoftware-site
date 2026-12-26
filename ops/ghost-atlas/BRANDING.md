# Ghost Atlas Social

The purple ghost pin and two-tone name are the standard for Ghost Atlas Social. Use the full name once at the top of each Social page, in email headers and on share graphics. The main Ghost Atlas app keeps its own identity.

## Website

Load `/ghost-atlas/brand/social.css` and use this markup on a dark background.

```html
<span class="gas-brand"><img src="/ghost-atlas/brand/ghost-pin.svg" width="34" height="41" alt=""><span>Ghost Atlas <span>Social</span></span></span>
```

For a centered page header, wrap the mark in `<header class="gas-masthead">`. The pin is decorative next to the full accessible name. Keep the words in title case and on one line at normal text sizes. Allow wrapping when needed for large text. Keep ordinary sentences, browser titles, email subjects and notification text readable as text.

## Appearance

The master is the ghost pin in the brand directory. Keep its proportions and use the same silhouette in all formats. The default header uses a 34 px wide pin with a 10 px gap and 22.4 px system lettering. Use a heavy near-white Ghost Atlas and a lighter lavender Social. Scale the elements together.

| Element | Color | Weight |
| --- | --- | --- |
| Pin and eyes | #C0A4FF | |
| Ghost | #1D1030 | |
| Ghost Atlas | #F6F2FF | 720 |
| Social | #C8B0FB | 470 |
| Dark background | #191426 | |

Email uses the PNG version of the same pin and live text for clients that block images. See [the recovery template](reset-password.html). Check the five branded web surfaces with [the browser tests](../../tests/brand.test.cjs).
