"""
Native Windows PE Icon Resource Embedder (zero external npm/exe dependencies).
Embeds a multi-resolution .ico file directly into a Windows .exe's RT_GROUP_ICON(1)
resource (lang 1033) using kernel32 BeginUpdateResourceW / UpdateResourceW / EndUpdateResourceW.
"""
import ctypes
import struct
import sys
from ctypes import wintypes

RT_ICON = 3
RT_GROUP_ICON = 14
LANG_EN_US = 1033  # MAKELANGID(LANG_ENGLISH, SUBLANG_ENGLISH_US)


def parse_ico(ico_path: str):
    data = open(ico_path, 'rb').read()
    reserved, img_type, count = struct.unpack_from('<HHH', data, 0)
    if reserved != 0 or img_type != 1 or count == 0:
        raise ValueError(f'Invalid ICO header in {ico_path}')
    entries = []
    for i in range(count):
        off = 6 + i * 16
        w, h, color_count, res, planes, bit_count, bytes_in_res, img_offset = struct.unpack_from(
            '<BBBBHHII', data, off
        )
        blob = data[img_offset : img_offset + bytes_in_res]
        entries.append((w, h, color_count, res, planes or 1, bit_count or 32, bytes_in_res, blob))
    return entries


def embed_icon(exe_path: str, ico_path: str) -> None:
    entries = parse_ico(ico_path)
    k32 = ctypes.WinDLL('kernel32', use_last_error=True)

    k32.LoadLibraryExW.argtypes = [wintypes.LPCWSTR, wintypes.HANDLE, wintypes.DWORD]
    k32.LoadLibraryExW.restype = wintypes.HMODULE
    k32.FreeLibrary.argtypes = [wintypes.HMODULE]
    k32.FreeLibrary.restype = wintypes.BOOL

    ENUMRESNAMEPROC = ctypes.WINFUNCTYPE(
        wintypes.BOOL, wintypes.HMODULE, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p
    )
    k32.EnumResourceNamesW.argtypes = [
        wintypes.HMODULE,
        ctypes.c_void_p,
        ENUMRESNAMEPROC,
        ctypes.c_void_p,
    ]
    k32.EnumResourceNamesW.restype = wintypes.BOOL

    # Discover existing RT_ICON integer IDs so we remove stale Electron default icons cleanly
    old_icon_ids = []
    hMod = k32.LoadLibraryExW(exe_path, None, 0x00000002)
    if hMod:
        def cb(_h, _t, name_ptr, _lp):
            if name_ptr < 0x10000:
                old_icon_ids.append(int(name_ptr))
            return True

        proc = ENUMRESNAMEPROC(cb)
        k32.EnumResourceNamesW(hMod, RT_ICON, proc, 0)
        k32.FreeLibrary(hMod)

    k32.BeginUpdateResourceW.argtypes = [wintypes.LPCWSTR, wintypes.BOOL]
    k32.BeginUpdateResourceW.restype = wintypes.HANDLE
    k32.UpdateResourceW.argtypes = [
        wintypes.HANDLE,
        ctypes.c_void_p,
        ctypes.c_void_p,
        wintypes.WORD,
        ctypes.c_void_p,
        wintypes.DWORD,
    ]
    k32.UpdateResourceW.restype = wintypes.BOOL
    k32.EndUpdateResourceW.argtypes = [wintypes.HANDLE, wintypes.BOOL]
    k32.EndUpdateResourceW.restype = wintypes.BOOL

    hUpdate = k32.BeginUpdateResourceW(exe_path, False)
    if not hUpdate:
        err = ctypes.get_last_error()
        raise OSError(f'BeginUpdateResourceW failed for {exe_path} (WinError {err})')

    try:
        # Clear previous Electron RT_ICON resources
        for old_id in old_icon_ids:
            k32.UpdateResourceW(hUpdate, RT_ICON, old_id, LANG_EN_US, None, 0)

        # Build GRPICONDIR + GRPICONDIRENTRY list (14 bytes per entry instead of 16!)
        group_buf = bytearray(struct.pack('<HHH', 0, 1, len(entries)))
        for idx, (w, h, color_count, res, planes, bit_count, bytes_in_res, blob) in enumerate(
            entries, start=1
        ):
            raw_buf = ctypes.create_string_buffer(blob, len(blob))
            ok = k32.UpdateResourceW(hUpdate, RT_ICON, idx, LANG_EN_US, raw_buf, len(blob))
            if not ok:
                err = ctypes.get_last_error()
                raise OSError(f'UpdateResourceW(RT_ICON, {idx}) failed (WinError {err})')
            group_buf += struct.pack(
                '<BBBBHHIH', w, h, color_count, res, planes, bit_count, bytes_in_res, idx
            )

        grp_raw = ctypes.create_string_buffer(bytes(group_buf), len(group_buf))
        ok = k32.UpdateResourceW(hUpdate, RT_GROUP_ICON, 1, LANG_EN_US, grp_raw, len(group_buf))
        if not ok:
            err = ctypes.get_last_error()
            raise OSError(f'UpdateResourceW(RT_GROUP_ICON, 1) failed (WinError {err})')

        if not k32.EndUpdateResourceW(hUpdate, False):
            err = ctypes.get_last_error()
            raise OSError(f'EndUpdateResourceW failed (WinError {err})')
    except Exception:
        k32.EndUpdateResourceW(hUpdate, True)
        raise

    print(f'[embed-exe-icon] Embedded {len(entries)} icon sizes into {exe_path}')


if __name__ == '__main__':
    if len(sys.argv) != 3:
        print('Usage: embed-exe-icon.py <exe_path> <ico_path>', file=sys.stderr)
        sys.exit(2)
    embed_icon(sys.argv[1], sys.argv[2])
