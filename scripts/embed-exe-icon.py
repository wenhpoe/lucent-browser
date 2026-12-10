"""
Native Windows PE Icon & VersionInfo Resource Embedder (zero external npm/exe dependencies).
1. Embeds a multi-resolution .ico file into RT_GROUP_ICON(1) / RT_ICON (lang 1033).
2. Writes a genuine VS_VERSION_INFO (RT_VERSION=16, id=1, lang=1033) resource so Windows
   Task Manager & Explorer show "Lucent" / "Lucent Browser" instead of "Electron".
"""
import argparse
import ctypes
import struct
import sys
from ctypes import wintypes

RT_ICON = 3
RT_GROUP_ICON = 14
RT_VERSION = 16
LANG_EN_US = 1033  # MAKELANGID(LANG_ENGLISH, SUBLANG_ENGLISH_US)


def pad4_from_block_start(body: bytearray, header_len: int = 6) -> None:
    rem = (header_len + len(body)) % 4
    if rem:
        body.extend(b'\x00' * (4 - rem))


def build_version_block(key: str, value_bytes: bytes, value_type: int, value_len: int, children: bytes = b'') -> bytes:
    body = bytearray()
    body.extend(key.encode('utf-16le') + b'\x00\x00')
    if value_bytes:
        pad4_from_block_start(body)
        body.extend(value_bytes)
    if children:
        pad4_from_block_start(body)
        body.extend(children)
    total_len = 6 + len(body)
    header = struct.pack('<HHH', total_len, value_len, value_type)
    return header + bytes(body)


def build_string_entry(key: str, value: str) -> bytes:
    val_u16 = value.encode('utf-16le') + b'\x00\x00'
    # wValueLength for String structures is in UTF-16 WCHARs including null terminator
    return build_version_block(key, val_u16, 1, len(value) + 1)


def join_aligned_children(blocks) -> bytes:
    out = bytearray()
    for i, b in enumerate(blocks):
        if i > 0:
            rem = len(out) % 4
            if rem:
                out.extend(b'\x00' * (4 - rem))
        out.extend(b)
    return bytes(out)


def parse_version_quad(ver_str: str):
    parts = [int(p) if p.isdigit() else 0 for p in ver_str.strip().lstrip('vV').split('.')]
    while len(parts) < 4:
        parts.append(0)
    return parts[:4]


def build_vs_version_info(
    version: str,
    description: str,
    product: str,
    company: str,
    internal_name: str,
    original_filename: str,
) -> bytes:
    v0, v1, v2, v3 = parse_version_quad(version)
    ver_ms = ((v0 & 0xFFFF) << 16) | (v1 & 0xFFFF)
    ver_ls = ((v2 & 0xFFFF) << 16) | (v3 & 0xFFFF)
    ver_quad_str = f'{v0}.{v1}.{v2}.{v3}'

    fixed_info = struct.pack(
        '<13I',
        0xFEEF04BD,  # dwSignature
        0x00010000,  # dwStrucVersion
        ver_ms,      # dwFileVersionMS
        ver_ls,      # dwFileVersionLS
        ver_ms,      # dwProductVersionMS
        ver_ls,      # dwProductVersionLS
        0x0000003F,  # dwFileFlagsMask
        0x00000000,  # dwFileFlags
        0x00040004,  # dwFileOS (VOS_NT_WINDOWS32)
        0x00000001,  # dwFileType (VFT_APP)
        0x00000000,  # dwFileSubtype
        0x00000000,  # dwFileDateMS
        0x00000000,  # dwFileDateLS
    )

    strings = [
        ('CompanyName', company),
        ('FileDescription', description),
        ('FileVersion', ver_quad_str),
        ('InternalName', internal_name),
        ('LegalCopyright', f'Copyright (C) {company}'),
        ('OriginalFilename', original_filename),
        ('ProductName', product),
        ('ProductVersion', version),
    ]
    string_children = join_aligned_children([build_string_entry(k, v) for k, v in strings])
    string_table = build_version_block('040904B0', b'', 1, 0, string_children)
    string_file_info = build_version_block('StringFileInfo', b'', 1, 0, string_table)

    translation_val = struct.pack('<HH', 0x0409, 0x04B0)
    var_entry = build_version_block('Translation', translation_val, 0, len(translation_val))
    var_file_info = build_version_block('VarFileInfo', b'', 1, 0, var_entry)

    children = join_aligned_children([string_file_info, var_file_info])
    return build_version_block('VS_VERSION_INFO', fixed_info, 0, len(fixed_info), children)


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


def embed_resources(
    exe_path: str,
    ico_path: str,
    version: str,
    description: str,
    product: str,
    company: str,
    internal_name: str,
    original_filename: str,
) -> None:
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
        # 1. Clear stale Electron RT_ICON resources & write Lucent multi-res icons
        for old_id in old_icon_ids:
            k32.UpdateResourceW(hUpdate, RT_ICON, old_id, LANG_EN_US, None, 0)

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

        # 2. Replace Electron RT_VERSION resource with Lucent VersionInfo
        ver_blob = build_vs_version_info(
            version=version,
            description=description,
            product=product,
            company=company,
            internal_name=internal_name,
            original_filename=original_filename,
        )
        ver_raw = ctypes.create_string_buffer(ver_blob, len(ver_blob))
        ok = k32.UpdateResourceW(hUpdate, RT_VERSION, 1, LANG_EN_US, ver_raw, len(ver_blob))
        if not ok:
            err = ctypes.get_last_error()
            raise OSError(f'UpdateResourceW(RT_VERSION, 1) failed (WinError {err})')

        if not k32.EndUpdateResourceW(hUpdate, False):
            err = ctypes.get_last_error()
            raise OSError(f'EndUpdateResourceW failed (WinError {err})')
    except Exception:
        k32.EndUpdateResourceW(hUpdate, True)
        raise

    print(
        f'[embed-exe-icon] Embedded {len(entries)} icon sizes & VersionInfo '
        f'("{description}" / "{product}" v{version}) into {exe_path}'
    )


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Embed Lucent icon and PE VersionInfo into exe')
    parser.add_argument('exe_path')
    parser.add_argument('ico_path')
    parser.add_argument('--version', default='1.0.2')
    parser.add_argument('--description', default='Lucent')
    parser.add_argument('--product', default='Lucent Browser')
    parser.add_argument('--company', default='Lucent Studio')
    parser.add_argument('--internal-name', default='Lucent')
    parser.add_argument('--original-filename', default='Lucent.exe')
    args = parser.parse_args()
    embed_resources(
        args.exe_path,
        args.ico_path,
        args.version,
        args.description,
        args.product,
        args.company,
        args.internal_name,
        args.original_filename,
    )
