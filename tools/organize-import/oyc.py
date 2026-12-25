"""Read ORGANIZE! Your Collection (Homecraft, 1990s) databases.

NAME.SET  field names: 16-byte slots (14-char name + 2-byte type), up to 22 slots
NAME.DAT  header record: 2 words, then one 16-bit width per field slot, then the record length;
          then fixed-length records: 4-byte status, the fields, then a 12-byte trailer of
          Microsoft Binary Format singles (sort links and the memo number).
NAME.MEM  memos: blocks of 1420 bytes (20 lines of 71 characters); memo N is block N-1.
"""
import struct

def read_set(path):
    d = open(path, 'rb').read()
    names = []
    for i in range(0, 22 * 16, 16):
        chunk = d[i:i+14]
        if len(chunk) < 14 or chunk[0] == 0:
            break
        names.append(chunk.decode('latin-1').strip())
    return names

def mbf(b):
    """Microsoft Binary Format single (QuickBASIC) -> float."""
    if len(b) < 4 or b[3] == 0:
        return 0.0
    m = ((b[2] | 0x80) << 16) | (b[1] << 8) | b[0]
    return (-1 if b[2] & 0x80 else 1) * m / (1 << 24) * 2 ** (b[3] - 128)

def read_db(base_path, names):
    d = open(base_path + '.DAT', 'rb').read()
    vals = [struct.unpack_from('<H', d, i)[0] for i in range(4, 4 + 2 * 30, 2)]
    # the record length follows the widths: 4 status bytes + fields + 13 trailer bytes
    k = next(k for k in range(1, len(vals)) if vals[k] == sum(vals[:k]) + 17)
    reclen, widths = vals[k], vals[:k]
    fields = []          # (name, offset, width), zero-width slots skipped
    pos = 4
    for i, w in enumerate(widths):
        if w:
            fields.append((names[i] if i < len(names) and names[i] else 'FIELD%d' % (i + 1), pos, w))
        pos += w
    trailer = pos
    try:
        mem = open(base_path + '.MEM', 'rb').read()
    except OSError:
        mem = b''
    rows = []
    for off in range(reclen, len(d) - reclen + 1, reclen):
        r = d[off:off + reclen]
        row = {name: r[o:o + w].decode('cp437').rstrip(' \x00') for name, o, w in fields}
        notes_name = next((n for n, _, _ in fields if n == 'NOTES'), None)
        memo = ''
        if notes_name and row[notes_name].startswith('\x01'):
            row[notes_name] = ''
            n = int(mbf(r[trailer + 8:trailer + 12]))
            if n > 0 and mem:
                memo = memo_text(mem, n - 1)
        row['_memo'] = memo
        row['_blank'] = not any(v for k, v in row.items() if not k.startswith('_'))
        rows.append(row)
    return fields, reclen, rows

def memo_text(mem, block):
    B, W = 1420, 71
    raw = mem[block * B:(block + 1) * B].decode('cp437')
    out, prev_full = '', False
    for j in range(0, B, W):
        line = raw[j:j + W]
        text = line.rstrip()
        if not text.strip():
            prev_full = False
            continue
        if out and not prev_full:
            out += ' '
        out += text if prev_full else text.lstrip()
        prev_full = len(text) == W  # a full line means the next one carries on the same word
    return ' '.join(out.split())
