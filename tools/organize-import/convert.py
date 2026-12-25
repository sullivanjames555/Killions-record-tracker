"""Turn Dad's ORGANIZE! Your Collection databases into CSV files for Killion's Record Shelf.

Usage: python3 -I convert.py <folder with LIBRARY.SET/.DAT/.MEM ...> <output folder>
"""
import csv, os, re, sys, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import oyc

SRC, OUT = sys.argv[1], sys.argv[2]
DBS = ['LIBRARY', 'HUNDRED', 'PRE 1955 TOP HITS', 'COUNTRY', 'HOLIDAY']

MUSIC = {'I': 'Instrumental', 'N': 'Novelty', 'S': 'Spoken word', 'F': 'Foreign language', 'X': 'Christmas', 'C': 'Comedy'}
COND = {'E': ('VG+', 'Excellent'), 'G': ('VG', 'Good'), 'F': ('Fair', 'Fair'), 'P': ('Poor', 'Poor')}
PS_COND = {'E': 'Excellent', 'G': 'Good', 'F': 'Fair', 'P': 'Poor', 'B': 'B', 'BD': 'BD'}
MONTHS = 'January February March April May June July August September October November December'.split()
SMALL = {'a', 'an', 'and', 'the', 'of', 'in', 'on', 'at', 'to', 'for', 'or', 'by', 'from', 'with'}
KEEP_UPPER = {'UB', 'TV', 'DJ', 'USA', 'U.S.A.', 'UK', 'LA', 'NY', 'KC', 'ABC', 'RCA', 'MGM', 'EMI', 'OK', 'II', 'III', 'IV', 'VI',
              'MC', 'AC/DC', 'ELO', 'REO', 'INXS', 'UFO', 'BTO', 'ZZ', 'MFSB', 'B.J.', 'J.J.', 'T.', 'O.C.', 'CC', 'ABBA', 'SOS', 'NBC', 'CBS', 'A&M', 'BMG', 'DMX', 'LL', 'TLC', 'NWA'}


def title_case(s, label=False):
    s = ' '.join(s.split())
    out = []
    for i, w in enumerate(s.split(' ')):
        core = w.strip('"(),!?')
        if core.upper() in KEEP_UPPER or re.fullmatch(r"([A-Z]\.){2,}", core) or (label and len(core) <= 3 and core.isalpha()):
            out.append(w); continue
        lw = w.lower()
        if i and lw in SMALL:
            out.append(lw); continue
        # capitalise after the start, an opening bracket/quote, a hyphen or a slash: "rock-a-billy" -> "Rock-A-Billy"
        out.append(re.sub(r"(^|[\s\"(\-/])([a-z])", lambda m: m.group(1) + m.group(2).upper(), lw))
    t = ' '.join(out)
    t = re.sub(r"'S\b", "'s", t)  # Don't / Herman's
    return t


# Groups whose names are lists, written with commas: keep the order
LISTS = ('EARTH, WIND & FIRE', 'BLOOD, SWEAT & TEARS', 'CROSBY, STILLS', 'EMERSON, LAKE & PALMER', 'PETER, PAUL & MARY',
         'ASHTON, GARDNER & DYKE', 'DINO, DESI & BILLY', 'DANCER, PRANCER & NERVOUS', 'BUFFALO, SPRINGFIELD')
CONNECT = re.compile(r'^(.*?)(\s+(?:&|AND|WITH|FEAT\.?|FEATURING)\s+.*)?$')


def artist_name(a):
    """'PRESLEY, ELVIS' -> 'Elvis Presley'. Returns (name, aside) where aside is any (...) remark."""
    a = ' '.join(a.split())
    a = re.sub(r'"\s*([^"]*?)\s*"', r'"\1"', a)              # "TENNESSEE " ERNIE
    a = re.sub(r'\s*,\s*', ', ', a).strip(', ')
    asides = re.findall(r'\(([^)]*)\)', a)
    a = ' '.join(re.sub(r'\([^)]*\)', ' ', a).split()).strip(', ')
    aside = '; '.join(x for x in asides if re.search(r'[A-Z]{3,}', x) and not re.fullmatch(r'\d+(ST|ND|RD|TH)?( DAY, THE)?', x))
    if a.startswith('BUFFALO, SPRINGFIELD'):
        return 'Buffalo Springfield', aside
    if ', ' not in a or ' SEE ' in a or a.startswith(LISTS):
        return tidy(title_case(a)), aside
    if '/' in a:
        a = re.sub(r'\s*/\s*', ' & ', a)                     # KNIGHT, GLADYS/ THE PIPS
    parts = a.split(', ')
    last, first, rest = parts[0], parts[1], ', '.join(parts[2:])
    if first == 'THE' or first.startswith('THE '):          # BEATLES, THE / EMOTIONS, THE AND EARTH, WIND & FIRE
        name = 'THE ' + last + first[3:] + (', ' + rest if rest else '')
    else:
        m = CONNECT.match(first)
        fname, tail = m.group(1), m.group(2) or ''
        if rest.endswith(' OF'):                             # BROWN, ARTHUR, THE CRAZY WORLD OF
            name = f'{rest} {fname} {last}{tail}'
        elif rest.endswith(', THE') or rest == 'THE':        # CHARLES, RAY, ORCHESTRA, THE
            name = f'THE {fname} {last}{tail} {rest[:-5] if rest != "THE" else ""}'
        elif re.fullmatch(r'(JR|SR)\.?|I{2,3}', rest):
            name = f'{fname} {last}{tail}, {rest}'
        elif rest and re.match(r'^(&|AND|WITH)\b', rest):    # HALL, DARYL, & JOHN OATES
            name = f'{fname} {last}{tail} {rest}'
        else:                                                # BLACK, BILL, COMBO / GEILS, J., BAND
            name = f'{fname} {last}{tail}' + (f' {rest}' if rest else '')
    return tidy(title_case(' '.join(name.split()))), aside


def tidy(n):
    n = re.sub(r"\bMc([a-z])", lambda m: 'Mc' + m.group(1).upper(), n)
    n = re.sub(r"\bO'([a-z])", lambda m: "O'" + m.group(1).upper(), n)
    return n[:1].upper() + n[1:]


def year_of(*dates):
    for d in dates:
        m = re.match(r'^(\d\d)/', d or '')
        if m:
            yy = int(m.group(1))
            return str(2000 + yy if yy <= 25 else 1900 + yy)
    return ''


def date_words(d):
    m = re.match(r'^(\d\d)/(\d\d)/(\d\d)$', d or '')
    if not m:
        return ''
    yy, mm, dd = map(int, m.groups())
    if not 1 <= mm <= 12:
        return ''
    return f'{MONTHS[mm - 1]} {dd}, {2000 + yy if yy <= 25 else 1900 + yy}'


# Short forms from the Billboard chart books he copied from
LABELS = {'UNITED ART.': 'United Artists', 'ABC-PARA.': 'ABC-Paramount', 'SCOTTI BR.': 'Scotti Bros.', 'SCOTTI BROS.': 'Scotti Bros.',
          'EMI-MAN.': 'EMI-Manhattan', 'PRIVATE S.': 'Private Stock', 'PHIL. INT.': 'Philadelphia International', 'PAISLEY P.': 'Paisley Park',
          'CBS ASSOC.': 'CBS Associated', 'WORLD ART.': 'World Artists', 'CANADIAN A.': 'Canadian-American', 'MIDLAND I.': 'Midland International',
          'ARIOLA AM.': 'Ariola America', 'RAINY WED.': 'Rainy Wednesday', 'TETRAGRAMM.': 'Tetragrammaton', 'VERVE FORE.': 'Verve Forecast',
          'TOTAL EXP.': 'Total Experience', 'CONSTELL.': 'Constellation', 'DEF AMER.': 'Def American', 'ATL.ART.': 'Atlantic Artists',
          'WARNER': 'Warner Bros.', 'WARNER BROS.': 'Warner Bros.', 'I.R.S.': 'I.R.S.', 'T.K.': 'T.K.', 'B.T. PUPPY': 'B.T. Puppy',
          'PHIL-L.A.': 'Phil-L.A. of Soul', 'S.P.Q.R.': 'S.P.Q.R.', '20TH CENTURY': '20th Century', '20TH FOX': '20th Century Fox'}


def split_label(ln):
    toks = ln.split()
    i = len(toks)
    while i > 0 and re.search(r'\d', toks[i - 1]):
        i -= 1
    name = ' '.join(toks[:i])
    nice = LABELS.get(name.upper()) or '-'.join(title_case(p, label=True) for p in name.split('-'))
    return nice, ' '.join(toks[i:])


def money(v):
    try:
        n = float(v)
        return n if n > 0 else 0.0
    except ValueError:
        return 0.0


def num(v):
    return int(v) if (v or '').strip().isdigit() else 0


def build(row, db):
    g = lambda k: row.get(k, '') or ''
    title = re.sub(r'\s*/\s*$', '', g('TITLE'))          # "BUTTERFLIES/" marks a two-sided hit
    name, aside = artist_name(g('ARTIST'))
    ln = ' '.join(g('LABEL & NUM').split())
    mark = ''
    while ln and not re.search(r'[A-Za-z0-9]', ln.split()[-1]):
        mark = ln.split()[-1] + mark
        ln = ' '.join(ln.split()[:-1])
    label, catno = split_label(ln)
    notes = []
    if row['_memo']:
        notes.append(row['_memo'])
    if aside:
        notes.append('Artist note: ' + aside)
    for extra in (g('NOTES'), g('CODE WORDS')):
        if extra and extra.upper() not in ('SEE MEMO', 'SEE MEMO PS'):
            notes.append(extra)
    if mark and mark != '/':
        notes.append('Mark after the catalog number in the old program: ' + mark)
    mt = g('MUSIC TYPE')
    kinds = [MUSIC[c] for c in mt if c in MUSIC]
    if kinds:
        notes.append('Type: ' + ', '.join(kinds))
    copies = [n for c, n in (('ISSUE O-N', 'original'), ('ISSUE R', 'reissue'), ('ISSUE P', 'promo')) if g(c) and g(c) not in ('0',)]
    if g('ISSUE R') == 'R' or g('ISSUE P') == 'P':
        notes.append('Copies: ' + ', '.join(sorted(set(copies), key=['original', 'reissue', 'promo'].index)))
    cond = g('RECORD COND.')
    cond_csv = COND.get(cond, ('', ''))[0]
    if cond and cond not in COND:
        notes.append('Old condition code: ' + cond)
    elif cond:
        notes.append('Record condition: ' + COND[cond][1])
    if g('LABEL COND.'):
        notes.append('Label condition code: ' + g('LABEL COND.'))
    ps = g('PICTURE SLEEVE')
    have = {'Y': 'Yes', 'N': 'No'}.get(ps, '')
    if ps and ps not in ('Y', 'N'):
        notes.append('Picture sleeve code in old program: ' + ps)
    if g('PS CONDITION'):
        notes.append('Picture sleeve condition: ' + PS_COND.get(g('PS CONDITION'), g('PS CONDITION')))
    rv, pv = money(g('RECORD VALUE')), money(g('PS VALUE'))
    if pv:
        notes.append(f'Old value: record ${rv:,.2f} + picture sleeve ${pv:,.2f}')
    elif rv:
        notes.append(f'Old value: ${rv:,.2f}')
    # Billboard chart history
    chart = []
    d40, d100 = g('DEBUT TOP 40'), g('DEBUT TOP 100') or g('DEBUT DATE 100') or g('DEBUT DATE')
    peak, attop = num(g('PEAK POS')), num(g('WKS AT TOP POS'))
    w40, w100 = num(g('WEEKS CHR 40')), num(g('WKS CHR 100') or g('WKS CHR'))
    if peak:
        chart.append(f'peaked at #{peak}' + (f' ({attop} week{"s" if attop != 1 else ""} at #{peak})' if attop else ''))
    if date_words(d40):
        chart.append(f'entered the Top 40 {date_words(d40)}' + (f', {w40} weeks' if w40 else ''))
    if date_words(d100):
        chart.append(f'entered the Hot 100 {date_words(d100)}' + (f', {w100} weeks' if w100 else ''))
    if chart:
        notes.append('Billboard: ' + '; '.join(chart))
    if db != 'LIBRARY':
        notes.append(f'From the "{title_case(db)}" list in the old program')
    return {
        'Artist': name,
        'Title': tidy(title_case(title)) if title else '',
        'Year': year_of(d100, d40),
        'Label': label,
        'Catalog Number': catno,
        'Format': '7" Vinyl',
        'Condition': cond_csv,
        'Picture Sleeve': have,
        'Value': f'{rv + pv:.2f}' if rv + pv else '',
        'Notes': '\n'.join(notes),
        '_label_num': ln.upper(),
        '_is_bside': g('RECORD VALUE') == 'B-SIDE',
        '_graded': bool(cond),
        '_db': db,
        '_title_raw': title,
    }


rows_by_db = {}
for db in DBS:
    names = oyc.read_set(os.path.join(SRC, db + '.SET'))
    _, _, rows = oyc.read_db(os.path.join(SRC, db), names)
    rows_by_db[db] = [build(r, db) for r in rows if not r['_blank'] and (r.get('ARTIST') or r.get('TITLE')) and not r['ARTIST'].startswith(('\x01', '\x02'))]

# "SEE TEMPO, NINO" entries are cross-references in the old program, not records
xref = 0
for db in DBS:
    before = len(rows_by_db[db])
    rows_by_db[db] = [r for r in rows_by_db[db] if r['Title'] or r['Label'] or r['Catalog Number']]
    xref += before - len(rows_by_db[db])
lib = rows_by_db['LIBRARY']
# A "B-SIDE" row is the flip side of a record already listed: same disc, so note it on that record.
by_num = collections.defaultdict(list)
for r in lib:
    if not r['_is_bside'] and r['_label_num']:
        by_num[r['_label_num']].append(r)
merged = 0
keep = []
for r in lib:
    if r['_is_bside'] and by_num.get(r['_label_num']):
        a = by_num[r['_label_num']][0]
        a['Notes'] = (a['Notes'] + '\n' if a['Notes'] else '') + f'Flip side also charted: {r["Title"]}' + (f' ({r["Notes"].splitlines()[-1]})' if r['Notes'].startswith('Billboard') else '')
        merged += 1
    else:
        keep.append(r)
lib = keep

seen = {(r['_label_num'], r['_title_raw'].upper()) for r in lib}
main, check, dup = list(lib), [], 0
for db in DBS[1:]:
    for r in rows_by_db[db]:
        key = (r['_label_num'], r['_title_raw'].upper())
        if key in seen:
            dup += 1; continue
        seen.add(key)
        (main if r['_graded'] else check).append(r)

cols = ['Artist', 'Title', 'Year', 'Label', 'Catalog Number', 'Format', 'Condition', 'Picture Sleeve', 'Value', 'Notes']
os.makedirs(OUT, exist_ok=True)
def write(name, rows):
    with open(os.path.join(OUT, name), 'w', newline='', encoding='utf-8-sig') as f:
        w = csv.DictWriter(f, fieldnames=cols, extrasaction='ignore')
        w.writeheader()
        for r in sorted(rows, key=lambda r: (re.sub(r'^the ', '', r['Artist'].lower()), r['Year'], r['Title'].lower())):
            w.writerow(r)
write("Killion's records - import this.csv", main)
write("Killion's records - not graded, check first.csv", check)

total = sum(float(r['Value']) for r in main if r['Value'])
print(f'LIBRARY rows: {len(rows_by_db["LIBRARY"])}, flip sides merged into their record: {merged}')
print(f'other lists: ' + ', '.join(f'{db} {len(rows_by_db[db])}' for db in DBS[1:]) + f'; already in LIBRARY: {dup}')
print(f'cross-references left out: {xref}')
print(f'import file: {len(main)} records (old values total ${total:,.2f}); check file: {len(check)} ungraded entries')
print('picture sleeves:', collections.Counter(r['Picture Sleeve'] or '-' for r in main))
print('conditions:', collections.Counter(r['Condition'] or '-' for r in main))
