package com.lucent.browser.ui

import androidx.compose.ui.graphics.vector.PathParser

/* Lucide React 0.475.0, paths from the project's installed icon set.
ISC License

Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2022.

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
*/

enum class Glyph(private val commands: String) {
    SEARCH("M3 11a8 8 0 1 0 16 0a8 8 0 1 0 -16 0Z m21 21-4.3-4.3"),
    SPARKLES("M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 " +
        "8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 " +
        "14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z M20 3v4 M22 5h-4 M4 17v2 M5 " +
        "18H3"),
    PLUS("M5 12h14 M12 5v14"),
    CHECK("M20 6 9 17l-5-5"),
    X("M18 6 6 18 m6 6 12 12"),
    MENU("M4 12L20 12 M4 6L20 6 M4 18L20 18"),
    ARROW_UP("m5 12 7-7 7 7 M12 19V5"),
    ARROW_LEFT("m12 19-7-7 7-7 M19 12H5"),
    ARROW_RIGHT("M5 12h14 m12 5 7 7-7 7"),
    ARROW_UP_RIGHT("M7 7h10v10 M7 17 17 7"),
    CHEVRON_UP("m18 15-6-6-6 6"),
    CHEVRON_DOWN("m6 9 6 6 6-6"),
    CHEVRON_RIGHT("m9 18 6-6-6-6"),
    HISTORY("M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8 M3 3v5h5 M12 7v5l4 2"),
    BOOKMARK("m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"),
    BOOKMARK_CHECK("m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2Z m9 10 2 2 4-4"),
    BOOKMARK_PLUS("m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z M12 7L12 13 M15 10L9 10"),
    BOOK_OPEN("M12 7v14 M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 " +
        "1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"),
    CLOUD("M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"),
    CLOUD_OFF("m2 2 20 20 M5.782 5.782A7 7 0 0 0 9 19h8.5a4.5 4.5 0 0 0 1.307-.193 M21.532 16.5A4.5 4.5 0 0 0 17.5 " +
        "10h-1.79A7.008 7.008 0 0 0 10 5.07"),
    LAPTOP("M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 " +
        "16"),
    MONITOR("M4 3h16q2 0 2 2v10q0 2 -2 2h-16q-2 0 -2 -2v-10q0 -2 2 -2Z M8 21L16 21 M12 17L12 " +
        "21"),
    SMARTPHONE("M7 2h10q2 0 2 2v16q0 2 -2 2h-10q-2 0 -2 -2v-16q0 -2 2 -2Z M12 18h.01"),
    MONITOR_SMARTPHONE("M18 8V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h8 M10 19v-3.96 3.15 M7 19h5 M18 12h2q2 0 2 2v6q0 2 -2 " +
        "2h-2q-2 0 -2 -2v-6q0 -2 2 -2Z"),
    SEND("M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 " +
        "2 0 0 1 1.112 1.11z m21.854 2.147-10.94 10.939"),
    ELLIPSIS("M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0Z M18 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0Z M4 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 " +
        "0Z"),
    LAYOUT_GRID("M4 3h5q1 0 1 1v5q0 1 -1 1h-5q-1 0 -1 -1v-5q0 -1 1 -1Z M15 3h5q1 0 1 1v5q0 1 -1 1h-5q-1 0 -1 -1v-5q0 -1 1 -1Z " +
        "M15 14h5q1 0 1 1v5q0 1 -1 1h-5q-1 0 -1 -1v-5q0 -1 1 -1Z M4 14h5q1 0 1 1v5q0 1 -1 1h-5q-1 0 -1 -1v-5q0 -1 1 " +
        "-1Z"),
    LIST("M3 12h.01 M3 18h.01 M3 6h.01 M8 12h13 M8 18h13 M8 6h13"),
    ROTATE_CW("M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8 M21 3v5h-5"),
    REFRESH_CW("M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8 M21 3v5h-5 M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 " +
        "1-6.74-2.74L3 16 M8 16H3v5"),
    ROTATE_CCW("M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8 M3 3v5h5"),
    LINK_2("M9 17H7A5 5 0 0 1 7 7h2 M15 7h2a5 5 0 1 1 0 10h-2 M8 12L16 12"),
    EXTERNAL_LINK("M15 3h6v6 M10 14 21 3 M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"),
    FOLDER("M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 " +
        "0 0 0 2 2Z"),
    FOLDERS("M20 17a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3.9a2 2 0 0 1-1.69-.9l-.81-1.2a2 2 0 0 0-1.67-.9H8a2 2 0 0 0-2 2v9a2 2 " +
        "0 0 0 2 2Z M2 8v11a2 2 0 0 0 2 2h14"),
    FOLDER_OPEN("m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 " +
        "2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"),
    FOLDER_INPUT("M2 9V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 " +
        "0 1-2-2v-1 M2 13h10 m9 16 3-3-3-3"),
    PIN("M12 17v5 M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 " +
        "0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 " +
        "1z"),
    PIN_OFF("M12 17v5 M15 9.34V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H7.89 m2 2 20 20 M9 9v1.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 " +
        "0 0 5 15.24V16a1 1 0 0 0 1 1h11"),
    UNDO_2("M9 14 4 9l5-5 M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11"),
    CIRCLE_CHECK("M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0Z m9 12 2 2 4-4"),
    SETTINGS_2("M20 7h-9 M14 17H5 M14 17a3 3 0 1 0 6 0a3 3 0 1 0 -6 0Z M4 7a3 3 0 1 0 6 0a3 3 0 1 0 -6 " +
        "0Z"),
    SETTINGS("M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 " +
        "2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 " +
        "2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 " +
        "1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 " +
        "1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 " +
        "0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z M9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0Z"),
    SLIDERS_HORIZONTAL("M21 4L14 4 M10 4L3 4 M21 12L12 12 M8 12L3 12 M21 20L16 20 M12 20L3 20 M14 2L14 6 M8 10L8 14 M16 18L16 " +
        "22"),
    SHIELD_CHECK("M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 " +
        "1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z m9 12 2 2 4-4"),
    SHIELD("M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 " +
        "1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"),
    IMAGE("M5 3h14q2 0 2 2v14q0 2 -2 2h-14q-2 0 -2 -2v-14q0 -2 2 -2Z M7 9a2 2 0 1 0 4 0a2 2 0 1 0 -4 0Z m21 " +
        "15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"),
    DOWNLOAD("M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M7 10 12 15 17 10 M12 15L12 3"),
    FILE_TEXT("M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z M14 2v4a2 2 0 0 0 2 2h4 M10 9H8 M16 13H8 M16 " +
        "17H8"),
    SHARE_2("M15 5a3 3 0 1 0 6 0a3 3 0 1 0 -6 0Z M3 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0Z M15 19a3 3 0 1 0 6 0a3 3 0 1 0 -6 0Z " +
        "M8.59 13.51L15.42 17.49 M15.41 6.51L8.59 10.49"),
    LANGUAGES("m5 8 6 6 m4 14 6-6 2-3 M2 5h12 M7 2h1 m22 22-5-10-5 10 M14 18h6"),
    TRASH_2("M3 6h18 M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6 M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2 M10 11L10 17 M14 11L14 " +
        "17"),
    MOON("M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"),
    LOCK_KEYHOLE("M11 16a1 1 0 1 0 2 0a1 1 0 1 0 -2 0Z M5 10h14q2 0 2 2v8q0 2 -2 2h-14q-2 0 -2 -2v-8q0 -2 2 -2Z M7 10V7a5 5 0 " +
        "0 1 10 0v3"),
    PAUSE("M15 4h2q1 0 1 1v14q0 1 -1 1h-2q-1 0 -1 -1v-14q0 -1 1 -1Z M7 4h2q1 0 1 1v14q0 1 -1 1h-2q-1 0 -1 -1v-14q0 -1 1 " +
        "-1Z"),
    PLAY("M6 3 20 12 6 21 6 3Z"),
    COMPASS("m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z M2 12a10 10 0 1 " +
        "0 20 0a10 10 0 1 0 -20 0Z"),
    WAVES("M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1 M2 12c.6.5 1.2 1 2.5 1 " +
        "2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1 M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 " +
        "0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"),
    GITHUB("M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 " +
        "1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 " +
        "5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4 M9 18c-4.51 2-5-2-7-2"),
    CIRCLE_PLUS("M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0Z M8 12h8 M12 8v8"),
    PANELS_TOP_LEFT("M5 3h14q2 0 2 2v14q0 2 -2 2h-14q-2 0 -2 -2v-14q0 -2 2 -2Z M3 9h18 M9 21V9"),
    MINUS("M5 12h14"),
    ARCHIVE("M3 3h18q1 0 1 1v3q0 1 -1 1h-18q-1 0 -1 -1v-3q0 -1 1 -1Z M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8 M10 " +
        "12h4"),
    SCAN_SEARCH("M3 7V5a2 2 0 0 1 2-2h2 M17 3h2a2 2 0 0 1 2 2v2 M21 17v2a2 2 0 0 1-2 2h-2 M7 21H5a2 2 0 0 1-2-2v-2 M9 12a3 3 " +
        "0 1 0 6 0a3 3 0 1 0 -6 0Z m16 16-1.9-1.9"),
    ALIGN_JUSTIFY("M3 12h18 M3 18h18 M3 6h18"),
    CORNER_LEFT_UP("M14 9 9 4 4 9 M20 20h-7a4 4 0 0 1-4-4V4"),
    FILE_DOWN("M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z M14 2v4a2 2 0 0 0 2 2h4 M12 18v-6 m9 15 3 3 " +
        "3-3"),
    CIRCLE_USER_ROUND("M18 20a6 6 0 0 0-12 0 M8 10a4 4 0 1 0 8 0a4 4 0 1 0 -8 0Z M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 " +
        "0Z"),
    SQUARE_STACK("M4 10c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h4c1.1 0 2 .9 2 2 M10 16c-1.1 0-2-.9-2-2v-4c0-1.1.9-2 2-2h4c1.1 0 2 .9 " +
        "2 2 M16 14h4q2 0 2 2v4q0 2 -2 2h-4q-2 0 -2 -2v-4q0 -2 2 -2Z");

    // Paths exported as independent SVG elements start relative moves at the viewport origin.
    val path by lazy {
        PathParser().parsePathString(commands.replace(" m", " M0 0m")).toPath()
    }
}
