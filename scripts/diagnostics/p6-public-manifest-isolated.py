"""Inactive fixed four-public-input caller. No activity on import.

Root must separately bind authority/admission and this exact source after review.
Only trusted offline parser code executes, never downloaded package contents.
"""
import argparse
import base64
import platform
import signal
import sysconfig
import zlib
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import socket
import ssl
import urllib.error
import struct
import subprocess
import sys
import threading
import time
import types
import urllib.parse
import urllib.request

HERE = Path(__file__).parent
APPROVED_SCRIPT = HERE / 'p6-public-manifest-isolated.py'
PARSER = 'embedded:d0134596'
PARSER_SHA256 = 'd01345962a4a2c2044d242c877d9285acda1278645f83b1944980134fb234d7b'
PARSER_REVIEW_SHA256 = '9b0957407f0c429209d618bbaa2dfd97f088c14286682bebbac7fc004c10a8e4'
ACTUAL_AUTHORITY_SHA256 = '9ed0ffb0ef6d2db9089488fae8a9479ee22365e44dea64a2b12a485767cdd289'
SCOPE = 'P6_HOSTED_LINUX_FOUR_FIXED_SIGNED_PUBLIC_INPUTS_ONCE'
NAMESPACE = HERE / 'actual-output'
TRANSPORT_SECONDS = 60
PARSER_SECONDS = 45
SETTLE_SECONDS = 10
MANIFEST_CAP = 8388608
PARSER_OUTPUT_CAP = MANIFEST_CAP + 8192
STDERR_CAP = 4096
MAGIC = b'P6DEB01\n'
END = b'END\n'
INPUTS = (
    {'name':'python3-minimal','version':'3.12.3-0ubuntu2.1','bytes':27442,'sha256':'9ba5dd55cdcf6121c147dc5cb87403169b5933e3a56da0de57774f2ce819cf06','url':'https://archive.ubuntu.com/ubuntu/pool/main/p/python3-defaults/python3-minimal_3.12.3-0ubuntu2.1_amd64.deb','final':'https://archive.ubuntu.com/ubuntu/pool/main/p/python3-defaults/python3-minimal_3.12.3-0ubuntu2.1_amd64.deb'},
    {'name':'python3.12-minimal','version':'3.12.3-1ubuntu0.17','bytes':2334634,'sha256':'d452689b9660845345a4c3e05e4ad82c082d5474e04031b7aa47f1a6d5610a6e','url':'https://launchpadlibrarian.net/875581870/python3.12-minimal_3.12.3-1ubuntu0.17_amd64.deb','final':'https://launchpadlibrarian.net/875581870/python3.12-minimal_3.12.3-1ubuntu0.17_amd64.deb'},
    {'name':'libpython3.12-minimal','version':'3.12.3-1ubuntu0.17','bytes':838536,'sha256':'d646ad7112b5adec21ba0e1af015f04ae8ca7f5efdc619622547dd6673c4c14b','url':'https://launchpadlibrarian.net/875581839/libpython3.12-minimal_3.12.3-1ubuntu0.17_amd64.deb','final':'https://launchpadlibrarian.net/875581839/libpython3.12-minimal_3.12.3-1ubuntu0.17_amd64.deb'},
    {'name':'libpython3.12-stdlib','version':'3.12.3-1ubuntu0.17','bytes':2070530,'sha256':'45d3f530ba1f9d6e879ad46b92046fabab13fe50a82450e4f65557a3bbad1489','url':'https://launchpadlibrarian.net/875581840/libpython3.12-stdlib_3.12.3-1ubuntu0.17_amd64.deb','final':'https://launchpadlibrarian.net/875581840/libpython3.12-stdlib_3.12.3-1ubuntu0.17_amd64.deb'},
)
FRAME_CAP = len(MAGIC) + 32 + sum(x['bytes'] for x in INPUTS) + len(END)


class Refusal(Exception):
    pass


def need(condition, code):
    if not condition:
        raise Refusal(code)


def sha(b):
    return hashlib.sha256(b).hexdigest()


def digest(v):
    return type(v) is str and re.fullmatch('[a-f0-9]{64}', v) is not None


def integer(v, low, high):
    return type(v) is int and low <= v <= high


def exact(v, keys):
    need(type(v) is dict and set(v) == set(keys), 'CLOSED_KEYS')


def compact(value):
    return json.dumps(value, separators=(',', ':'), allow_nan=False, ensure_ascii=True).encode()


def unique(pairs):
    result = {}
    for k, v in pairs:
        need(k not in result, 'DUPLICATE_JSON_FIELD')
        result[k] = v
    return result


def loads(raw, cap):
    need(type(raw) is bytes and 0 < len(raw) <= cap and not raw.startswith(b'\xef\xbb\xbf'), 'JSON_CAP_OR_BOM')
    def unsupported(_):
        raise Refusal('NONINTEGER_OR_NONFINITE_JSON')
    try:
        return json.loads(raw.decode('ascii'), object_pairs_hook=unique,
                          parse_constant=unsupported, parse_float=unsupported)
    except Refusal:
        raise
    except Exception:
        raise Refusal('JSON_UNSUPPORTED') from None


def write_new(path, value):
    raw = compact(value) + b'\n'
    with path.open('xb') as f:
        f.write(raw)
        f.flush()
        os.fsync(f.fileno())
    return sha(raw)


def read_capped(path, cap):
    # These are only fixed Root-owned source/admission files, never package paths.
    s = path.lstat()
    need(stat.S_ISREG(s.st_mode) and not path.is_symlink()
         and not (getattr(s,'st_file_attributes',0) & 0x400) and s.st_size <= cap, 'FIXED_ROOT_FILE_TYPE_OR_CAP')
    with path.open('rb') as f:
        raw = f.read(cap + 1)
    need(len(raw) <= cap, 'FIXED_ROOT_FILE_CAP')
    return raw



VERIFIER_IMAGE = 'docker.io/library/python@sha256:7bf6c3111fe094f8ee1a1cbcdc63c4cfb345b0e3df42d5aa9a90b3b4b022ab6d'
PROSPECTIVE_REF = 'refs/heads/codex/diagnostic-p6-linux-public-manifest-stage-20261205'
PROVIDER_KEYS = ('P6_REPOSITORY','P6_REF','P6_HEAD','P6_WORKFLOW_SHA','P6_RUN_ID',
                 'P6_RUN_ATTEMPT','P6_ACTOR_ID','P6_RUNNER_OS','P6_RUNNER_ARCH',
                 'P6_EVENT_NAME','P6_EVENT_CREATED','P6_IMAGE')

def validate_provider_context():
    need(os.environ.get('P6_REPOSITORY') == 'rthunborg/Kopplas'
         and os.environ.get('P6_REF') == PROSPECTIVE_REF
         and os.environ.get('P6_RUNNER_OS') == 'Linux'
         and os.environ.get('P6_RUNNER_ARCH') == 'X64'
         and os.environ.get('P6_EVENT_NAME') == 'push'
         and os.environ.get('P6_EVENT_CREATED') == 'true'
         and os.environ.get('P6_IMAGE') == VERIFIER_IMAGE,'PROVIDER_CONTEXT')
    head = os.environ.get('P6_HEAD','')
    need(re.fullmatch('[a-f0-9]{40}',head) is not None
         and head == os.environ.get('P6_WORKFLOW_SHA'),'PROVIDER_SOURCE_AFFINITY')
    need(os.environ.get('P6_RUN_ATTEMPT') == '1'
         and all(re.fullmatch('[1-9][0-9]{0,19}',os.environ.get(k,'')) is not None
                 for k in ('P6_RUN_ID','P6_ACTOR_ID')),'PROVIDER_ATTEMPT_ACTOR')

def runtime_prerequisite():
    need(sys.executable == '/usr/local/bin/python3.14'
         and sys.implementation.name == 'cpython' and tuple(sys.version_info[:3]) == (3,14,7)
         and sys.platform == 'linux' and platform.machine() == 'x86_64'
         and struct.calcsize('P') == 8 and sysconfig.get_config_var('Py_GIL_DISABLED') in (None,0)
         and sys.flags.isolated == 1 and sys.flags.dont_write_bytecode == 1,'VERIFIER_RUNTIME_UNAVAILABLE')
    import lzma
    from compression import zstd
    value = b'P6_FIXED_CODEC_PREREQUISITE'
    need(lzma.decompress(lzma.compress(value)) == value,'LZMA_PREREQUISITE')
    decoder = zstd.ZstdDecompressor(options={zstd.DecompressionParameter.window_log_max:26})
    result = decoder.decompress(zstd.compress(value),max_length=len(value)+1)
    need(result == value and decoder.eof and decoder.unused_data == b'','ZSTD_PREREQUISITE')

# Fixed trusted source data, never a package/archive input.
PARSER_BYTES = zlib.decompress(base64.b64decode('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',validate=True))

def input_set_sha():
    return sha(compact({'inputs':list(INPUTS), 'retainedInputs':0,
                        'networkInputs':4, 'directNoRedirect':True,
                        'verifierImage':VERIFIER_IMAGE, 'parser':PARSER_SHA256}))


def now():
    return datetime.datetime.now(datetime.timezone.utc)


def window(a):
    try:
        start = datetime.datetime.fromisoformat(a['notBefore'])
        end = datetime.datetime.fromisoformat(a['notAfter'])
    except Exception:
        raise Refusal('ADMISSION_TIME_SHAPE') from None
    need(start.tzinfo is not None and end.tzinfo is not None
         and 0 < (end - start).total_seconds() <= 900
         and start <= now() < end, 'ADMISSION_EXPIRED_OR_WINDOW')


def preflight(admission_sha):
    need(ACTUAL_AUTHORITY_SHA256 is not None, 'ACTUAL_ROOT_AUTHORITY_UNBOUND')
    need(digest(ACTUAL_AUTHORITY_SHA256) and digest(admission_sha), 'EXTERNAL_ROOT_PINS')
    need(Path(__file__).resolve(strict=True) == APPROVED_SCRIPT.resolve(strict=True), 'FIXED_PHYSICAL_CALLER')
    validate_provider_context()
    authority_raw = read_capped(NAMESPACE / 'authority.json',16384)
    need(sha(authority_raw) == ACTUAL_AUTHORITY_SHA256, 'ROOT_AUTHORITY_PIN')
    authority = loads(authority_raw,16384)
    exact(authority,['schemaVersion','operationId','scope','inputSetSHA256','parserSHA256',
                     'parserReviewSHA256','verifierImage','notBefore','notAfter'])
    need(type(authority['schemaVersion']) is int and authority['schemaVersion'] == 1
         and type(authority['operationId']) is str
         and re.fullmatch('[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}',authority['operationId']) is not None
         and authority['scope'] == SCOPE and authority['inputSetSHA256'] == input_set_sha()
         and authority['parserSHA256'] == PARSER_SHA256
         and authority['parserReviewSHA256'] == PARSER_REVIEW_SHA256
         and authority['verifierImage'] == VERIFIER_IMAGE,'ROOT_AUTHORITY_SCOPE')
    window(authority)
    admission_raw = read_capped(NAMESPACE / 'admission.json',16384)
    need(sha(admission_raw) == admission_sha,'ROOT_ADMISSION_PIN')
    a = loads(admission_raw,16384)
    exact(a,['schemaVersion','operationId','scope','authoritySHA256','callerSHA256',
             'parserSHA256','inputSetSHA256','transportHardSeconds','parserHardSeconds','notBefore','notAfter'])
    need(type(a['schemaVersion']) is int and a['schemaVersion'] == 1
         and a['operationId'] == authority['operationId'] and a['scope'] == SCOPE
         and a['authoritySHA256'] == ACTUAL_AUTHORITY_SHA256
         and a['callerSHA256'] == sha(read_capped(Path(__file__),65536))
         and a['parserSHA256'] == PARSER_SHA256 and a['inputSetSHA256'] == input_set_sha()
         and type(a['transportHardSeconds']) is int and a['transportHardSeconds'] == TRANSPORT_SECONDS
         and type(a['parserHardSeconds']) is int and a['parserHardSeconds'] == PARSER_SECONDS
         and a['notBefore'] == authority['notBefore'] and a['notAfter'] == authority['notAfter'],'ROOT_ADMISSION_SCOPE')
    window(a)
    runtime_prerequisite()
    need(sha(PARSER_BYTES) == PARSER_SHA256,'PARSER_SOURCE_PIN')
    return a


def claim_stage(stage, a, admission_sha):
    intent = loads(read_capped(NAMESPACE / 'operation-intent.json',4096), 4096)
    need(intent == intent_record(a, admission_sha), 'ROOT_INTENT_CORRESPONDENCE')
    window(a)
    write_new(NAMESPACE / (stage + '-started.json'), {'schemaVersion':1, 'operationId':a['operationId'],
              'admissionSHA256':admission_sha, 'stage':stage, 'budget':'CONSUMED_BEFORE_STAGE_NO_RETRY'})
    window(a)


def intent_record(a, admission_sha):
    return {'schemaVersion':1, 'operationId':a['operationId'], 'scope':SCOPE,
            'admissionSHA256':admission_sha, 'authoritySHA256':a['authoritySHA256'],
            'inputSetSHA256':input_set_sha(), 'inputs':4, 'retainedLocalReads':0, 'networkPublicReads':4, 'parserAttempts':1,
            'status':'CONSUMED_BEFORE_ANY_EFFECT_NO_RESET'}


def frame(payloads, specs=INPUTS):
    need(type(payloads) is list and len(payloads) == len(specs) == 4, 'FOUR_FRAME_INPUTS')
    parts = [MAGIC]
    for raw, spec in zip(payloads, specs):
        need(type(raw) is bytes and len(raw) == spec['bytes'] and sha(raw) == spec['sha256'], 'ALL_INPUT_PINS_BEFORE_PARSER')
        parts.extend([struct.pack('>Q', len(raw)), raw])
    return b''.join(parts) + END


def unframe(raw, specs=INPUTS):
    expected = len(MAGIC) + 32 + sum(x['bytes'] for x in specs) + len(END)
    need(type(raw) is bytes and len(raw) == expected and raw.startswith(MAGIC), 'FRAME_SECTION_OR_LENGTH')
    cursor = len(MAGIC)
    payloads = []
    for spec in specs:
        size = struct.unpack_from('>Q', raw, cursor)[0]
        cursor += 8
        need(size == spec['bytes'] and cursor + size <= len(raw), 'FRAME_ITEM_LENGTH')
        payload = raw[cursor:cursor + size]
        need(sha(payload) == spec['sha256'], 'FRAME_ITEM_DIGEST')
        payloads.append(payload)
        cursor += size
    need(raw[cursor:] == END, 'FRAME_TRAILING_BYTES')
    return payloads


# Failure schema is disjoint from the unchanged success binary frame/manifest.
FAULT_VERSION = 2
FAULT_CAP = 1024
SAFE_HTTP_STATUS = (200, 301, 302, 303, 307, 308, 400, 401, 403, 404, 405, 407, 408, 410, 429, 500, 502, 503, 504)
FAULT_REASONS = ('PREFLIGHT_UNAVAILABLE','STAGE_CLAIM_UNAVAILABLE','HTTP_STATUS','DNS_FAILURE',
                 'TLS_CERTIFICATE_FAILURE','TLS_OTHER_FAILURE','CONNECTION_FAILURE','SOCKET_TIMEOUT',
                 'PUBLIC_DEADLINE','REDIRECT_POLICY','FINAL_URL_STATUS','DECLARED_LENGTH',
                 'INPUT_SIZE','INPUT_DIGEST','FRAME_OUTPUT_UNAVAILABLE','UNKNOWN')
FAULT_PHASES = ('PREFLIGHT','OPEN','REDIRECT','READ','SIGNED_CHECK','FRAME_OUTPUT','UNKNOWN')
FAULT_HOPS = ('NONE','PRIMARY','RECORDED_LIBRARIAN')


def safe_status(value):
    return value if type(value) is int and value in SAFE_HTTP_STATUS else None


def fault_record(ordinal, hop, phase, reason, status=None):
    result = {'schemaVersion':FAULT_VERSION,'section':'CLOSED_PUBLIC_TRANSPORT_FAULT',
              'inputOrdinal':ordinal,'hop':hop,'phase':phase,'reason':reason,'httpStatus':safe_status(status)}
    validate_fault(result)
    return result


def validate_fault(value):
    exact(value,['schemaVersion','section','inputOrdinal','hop','phase','reason','httpStatus'])
    need(type(value['schemaVersion']) is int and value['schemaVersion'] == FAULT_VERSION
         and value['section'] == 'CLOSED_PUBLIC_TRANSPORT_FAULT'
         and (value['inputOrdinal'] is None or integer(value['inputOrdinal'],1,4))
         and type(value['hop']) is str and value['hop'] in FAULT_HOPS
         and type(value['phase']) is str and value['phase'] in FAULT_PHASES
         and type(value['reason']) is str and value['reason'] in FAULT_REASONS
         and (value['httpStatus'] is None or type(value['httpStatus']) is int
              and value['httpStatus'] in SAFE_HTTP_STATUS), 'CLOSED_TRANSPORT_FAULT_DOMAIN')
    if value['inputOrdinal'] is None:
        need(value['hop'] == 'NONE' and value['phase'] in ('PREFLIGHT','FRAME_OUTPUT','UNKNOWN')
             and value['httpStatus'] is None
             and value['reason'] in ('PREFLIGHT_UNAVAILABLE','STAGE_CLAIM_UNAVAILABLE','FRAME_OUTPUT_UNAVAILABLE','UNKNOWN'),
             'CLOSED_PREINPUT_FAULT')
    else:
        need(value['hop'] in ('PRIMARY','RECORDED_LIBRARIAN')
             and value['phase'] in ('OPEN','REDIRECT','READ','SIGNED_CHECK'), 'CLOSED_FIXED_INPUT_FAULT')
        need(value['hop'] != 'RECORDED_LIBRARIAN' or value['inputOrdinal'] in (2,3,4), 'CLOSED_FIXED_HOP')
        need(value['reason'] not in ('PREFLIGHT_UNAVAILABLE','STAGE_CLAIM_UNAVAILABLE','FRAME_OUTPUT_UNAVAILABLE'),
             'CLOSED_FIXED_REASON')
    required_phase = {'PREFLIGHT_UNAVAILABLE':('PREFLIGHT',),'STAGE_CLAIM_UNAVAILABLE':('PREFLIGHT',),
                      'FRAME_OUTPUT_UNAVAILABLE':('FRAME_OUTPUT',),'REDIRECT_POLICY':('REDIRECT',),
                      'FINAL_URL_STATUS':('OPEN',),'DECLARED_LENGTH':('OPEN',),
                      'INPUT_SIZE':('READ','SIGNED_CHECK'),'INPUT_DIGEST':('SIGNED_CHECK',),
                      'PUBLIC_DEADLINE':('OPEN','READ')}
    if value['reason'] in required_phase:
        need(value['phase'] in required_phase[value['reason']], 'CLOSED_REASON_PHASE')
    return value


class TransportFault(Refusal):
    def __init__(self, value):
        self.closed = validate_fault(value)
        super().__init__('CLOSED_PUBLIC_TRANSPORT_FAULT')


def exception_reason(error):
    # Inspect only typed fields; never stringify/export raw exception values.
    if isinstance(error, urllib.error.HTTPError):
        return 'HTTP_STATUS', safe_status(error.code)
    if isinstance(error, Refusal):
        known = {'PUBLIC_TRANSPORT_DEADLINE':'PUBLIC_DEADLINE','FIXED_OFFICIAL_REDIRECT':'REDIRECT_POLICY',
                 'FIXED_FINAL_PUBLIC_URL':'FINAL_URL_STATUS','PUBLIC_DECLARED_LENGTH':'DECLARED_LENGTH',
                 'PUBLIC_INPUT_CAP':'INPUT_SIZE','PUBLIC_SIGNED_SIZE':'INPUT_SIZE','PUBLIC_SIGNED_DIGEST':'INPUT_DIGEST'}
        key = error.args[0] if len(error.args) == 1 and type(error.args[0]) is str else None
        return known.get(key,'UNKNOWN'), None
    candidate = error.reason if isinstance(error,urllib.error.URLError) else error
    if isinstance(candidate,ssl.SSLCertVerificationError):
        return 'TLS_CERTIFICATE_FAILURE', None
    if isinstance(candidate,ssl.SSLError):
        return 'TLS_OTHER_FAILURE', None
    if isinstance(candidate,socket.gaierror):
        return 'DNS_FAILURE', None
    if isinstance(candidate,(TimeoutError,socket.timeout)):
        return 'SOCKET_TIMEOUT', None
    if isinstance(candidate,ConnectionError):
        return 'CONNECTION_FAILURE', None
    return 'UNKNOWN', None


class DirectFinalResponseOnly(urllib.request.HTTPErrorProcessor):
    # Return every initial response directly; no redirect/error/auth handler dispatch.
    def http_response(self, request, response):
        return response
    https_response = http_response


def fetch_fixed(spec, deadline, ordinal, admission):
    # Still the same four fixed URLs, direct proxy-free egress, sizes and hashes.
    need(integer(ordinal,1,4) and spec == INPUTS[ordinal-1] and spec['url'] == spec['final'],
         'FIXED_INPUT_CORRESPONDENCE')
    context = {'hop':'PRIMARY' if ordinal == 1 else 'RECORDED_LIBRARIAN','phase':'OPEN','httpStatus':None}
    try:
        remaining = deadline - time.monotonic()
        need(remaining > 0, 'PUBLIC_TRANSPORT_DEADLINE')
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), DirectFinalResponseOnly())
        unchecked_open = opener.open
        def admitted_open(request, data=None, timeout=socket._GLOBAL_DEFAULT_TIMEOUT):
            window(admission)
            return unchecked_open(request, data=data, timeout=timeout)
        # Direct final endpoint only; every open rechecks the same admission.
        opener.open = admitted_open
        request = urllib.request.Request(spec['url'], headers={'Accept-Encoding':'identity', 'User-Agent':'Kopplas-fixed-public-manifest-input/1'})
        buffer = bytearray()
        with opener.open(request, timeout=min(15, remaining)) as response:
            context['httpStatus'] = safe_status(response.status)
            need(response.status == 200 and response.url == spec['final'], 'FIXED_FINAL_PUBLIC_URL')
            declared = response.headers.get('Content-Length')
            need(declared is None or declared == str(spec['bytes']), 'PUBLIC_DECLARED_LENGTH')
            context['phase'] = 'READ'
            while True:
                need(time.monotonic() < deadline, 'PUBLIC_TRANSPORT_DEADLINE')
                chunk = response.read(min(65536, spec['bytes'] + 1 - len(buffer)))
                if not chunk:
                    break
                buffer.extend(chunk)
                need(len(buffer) <= spec['bytes'], 'PUBLIC_INPUT_CAP')
        raw = bytes(buffer)
        buffer.clear()
        context['phase'] = 'SIGNED_CHECK'
        need(len(raw) == spec['bytes'], 'PUBLIC_SIGNED_SIZE')
        need(sha(raw) == spec['sha256'], 'PUBLIC_SIGNED_DIGEST')
        return raw
    except Exception as error:
        reason,status = exception_reason(error)
        # A known HTTP error status overrides only the ephemeral observed code.
        if isinstance(error,urllib.error.HTTPError):
            context['httpStatus'] = status
        raise TransportFault(fault_record(ordinal,context['hop'],context['phase'],reason,context['httpStatus'])) from None

def child_transport(a, admission_sha):
    try:
        claim_stage('transport',a,admission_sha)
    except Exception:
        raise TransportFault(fault_record(None,'NONE','PREFLIGHT','STAGE_CLAIM_UNAVAILABLE')) from None
    deadline = time.monotonic() + 55
    payloads = [fetch_fixed(spec,deadline,ordinal,a) for ordinal,spec in enumerate(INPUTS,1)]
    try:
        window(a)
        output = frame(payloads)
        sys.stdout.buffer.write(output)
        sys.stdout.buffer.flush()
    except Exception:
        raise TransportFault(fault_record(None,'NONE','FRAME_OUTPUT','FRAME_OUTPUT_UNAVAILABLE')) from None


def read_stdin_frame():
    raw = sys.stdin.buffer.read(FRAME_CAP + 1)
    need(len(raw) == FRAME_CAP, 'PARSER_INPUT_FRAME_CAP_OR_EOF')
    return unframe(raw)


PARSER_FAULT_CAP = 1024
PARSER_PHASES = ('PREREQUISITE', 'CLAIM', 'FRAME', 'PARSER_SOURCE', 'PARSER_LOAD', 'PROFILE', 'MANIFEST_BOUND', 'POST_WINDOW', 'RESULT_ENCODING')
PARSER_REFUSAL_CODES = ('ACTUAL_PUBLIC_DERIVATION_NOT_ADMITTED', 'AR_COMPRESSION_SIGNATURE', 'AR_FIXED_ARCHIVE_ROLES', 'AR_HEADER_COUNT_OR_EXTENT', 'AR_HEADER_END', 'AR_MAGIC', 'AR_MEMBER_EXTENT', 'AR_MODE', 'AR_NAME_ENCODING', 'AR_NUMERIC_ENCODING', 'AR_NUMERIC_FIELD', 'AR_PADDING', 'AR_PHYSICAL_CLOSURE', 'CLOSED_KEYS', 'COOPERATIVE_DEADLINE', 'DATA_COMPRESSION_ROLE', 'DEBIAN_FORMAT', 'DECOMPRESSION_CAP_TRUNCATION_OR_TRAILING_FRAME', 'DECOMPRESSION_UNSUPPORTED', 'DEPENDENCY_ALTERNATIVE_CAP', 'DEPENDENCY_CLAUSE_CAP', 'DEPENDENCY_FIELD_CAP', 'DEPENDENCY_SYNTAX', 'DEPENDENCY_TEXT', 'EXACT_ACTUAL_SIGNED_PAYLOAD', 'FIXED_SIGNED_ROW', 'FOUR_FIXED_INPUTS', 'FOUR_PAYLOAD_BYTES', 'MANIFEST_OUTPUT_CAP', 'PAYLOAD_PIN_DOMAIN', 'PAYLOAD_SIZE_OR_DIGEST', 'PAYLOAD_TOTAL_CAP', 'PROFILE_MODE', 'SYNTHETIC_ACTUAL_SEPARATION', 'TAR_AGGREGATE_CAP', 'TAR_CHECKSUM', 'TAR_CHECKSUM_FIELD', 'TAR_DATA_EXTENT_OR_PADDING', 'TAR_DIRECTORY_HAS_LINK', 'TAR_DUPLICATE_NOMINAL_PATH', 'TAR_END_OR_TRAILING_ARCHIVE', 'TAR_ENTRY_CAP', 'TAR_GID', 'TAR_GNU_EXTENDED_METADATA_UNSUPPORTED', 'TAR_HARDLINK_TARGET_UNSUPPORTED', 'TAR_LINK_ESCAPES_PACKAGE_NAMESPACE', 'TAR_LINK_TARGET', 'TAR_LINK_TARGET_ROOT', 'TAR_MEMBER_CAP', 'TAR_MEMBER_PATH', 'TAR_MISSING_END', 'TAR_MODE', 'TAR_MTIME', 'TAR_NOMINAL_TEXT_ENCODING', 'TAR_NONREGULAR_DATA', 'TAR_PARENT_NOT_DIRECTORY', 'TAR_PHYSICAL_SIZE', 'TAR_REGULAR_HAS_LINK', 'TAR_STRING_PADDING', 'TAR_TEXT_DOMAIN', 'TAR_UID', 'TAR_UNSUPPORTED_HEADER', 'TAR_UNSUPPORTED_TYPE_OR_EXTENSION')


class ParserFault(Exception):
    def __init__(self, closed):
        super().__init__('CLOSED_PARSER_FAULT')
        self.closed = closed


def parser_fault_record(phase, parser, error):
    # Only the exact class created by the pinned ModuleType loader is eligible.
    reason = 'UNKNOWN'
    kind = 'UNKNOWN'
    if phase == 'MANIFEST_BOUND' and type(parser) is types.ModuleType:
        refusal_class = parser.__dict__.get('Refusal')
        if type(error) is refusal_class:
            args = BaseException.args.__get__(error)
            if type(args) is tuple and len(args) == 1 and type(args[0]) is str and args[0] in PARSER_REFUSAL_CODES:
                reason = args[0]
                kind = 'PINNED_PARSER_REFUSAL'
    value = {'schemaVersion':1, 'section':'CLOSED_PARSER_FAULT', 'phase':phase,
             'kind':kind, 'reason':reason}
    return validate_parser_fault(value)


def validate_parser_fault(value):
    exact(value, ['schemaVersion','section','phase','kind','reason'])
    need(type(value['schemaVersion']) is int and value['schemaVersion'] == 1
         and value['section'] == 'CLOSED_PARSER_FAULT'
         and type(value['phase']) is str and value['phase'] in PARSER_PHASES
         and type(value['kind']) is str and type(value['reason']) is str, 'CLOSED_PARSER_FAULT_DOMAIN')
    if value['kind'] == 'PINNED_PARSER_REFUSAL':
        need(value['phase'] == 'MANIFEST_BOUND' and value['reason'] in PARSER_REFUSAL_CODES,
             'CLOSED_PARSER_REFUSAL_DOMAIN')
    else:
        need(value['kind'] == 'UNKNOWN' and value['reason'] == 'UNKNOWN', 'CLOSED_PARSER_UNKNOWN_DOMAIN')
    return value


def sanitized_parser_diagnostic(trace, stdout, stderr):
    unavailable = {'schemaVersion':1, 'section':'PARSER_FAILURE_DIAGNOSTIC',
                   'availability':'UNAVAILABLE', 'phase':None, 'fault':None,
                   'reason':'NATIVE_OR_CLOSED_PARSER_FAULT_UNAVAILABLE'}
    try:
        exact(trace, ['stage','nativeExit','timedOut','overflow','processSettled','pipesSettled',
                      'stdoutEOF','stderrEOF','writerComplete','pipeError','stdoutBytes','stderrBytes'])
        need(trace['stage'] == 'parser' and type(trace['nativeExit']) is int and trace['nativeExit'] == 2
             and trace['timedOut'] is False and trace['overflow'] is False and trace['pipeError'] is False
             and all(trace[k] is True for k in ('processSettled','pipesSettled','stdoutEOF','stderrEOF','writerComplete'))
             and type(stdout) is bytes and stdout == b''
             and type(trace['stdoutBytes']) is int and trace['stdoutBytes'] == 0
             and type(stderr) is bytes and integer(trace['stderrBytes'],1,PARSER_FAULT_CAP)
             and len(stderr) == trace['stderrBytes'], 'CLOSED_PARSER_NATIVE_CORRESPONDENCE')
        value = validate_parser_fault(loads(stderr,PARSER_FAULT_CAP))
    except Exception:
        return unavailable
    if value['kind'] == 'UNKNOWN':
        # A fixed source phase is observed, but no unknown refusal/message is qualified.
        return {**unavailable, 'phase':value['phase'], 'reason':'PARSER_REFUSAL_NOT_SOURCE_KNOWN'}
    return {'schemaVersion':1, 'section':'PARSER_FAILURE_DIAGNOSTIC',
            'availability':'AVAILABLE', 'phase':value['phase'], 'fault':value, 'reason':'NONE'}


def child_parser(a, admission_sha):
    phase = 'PREREQUISITE'
    parser = None
    try:
        phase = 'PREREQUISITE'
        complete = loads(read_capped(NAMESPACE / 'transport-completion.json',4096), 4096)
        need(complete == {'schemaVersion':1,'section':'TRANSPORT_COMPLETE','operationId':a['operationId'],
                         'admissionSHA256':admission_sha,'inputSetSHA256':input_set_sha(),'inputs':4,'retainedInputs':0,'networkInputs':4,'rawDiskRetention':False}, 'TRANSPORT_PRECEDES_PARSER')
        phase = 'CLAIM'
        claim_stage('parser', a, admission_sha)
        phase = 'FRAME'
        payloads = read_stdin_frame()  # All four already at parent before this child starts.
        phase = 'PARSER_SOURCE'
        code = PARSER_BYTES
        need(sha(code) == PARSER_SHA256, 'PARSER_SOURCE_PIN')
        phase = 'PARSER_LOAD'
        parser = types.ModuleType('fixed_public_manifest_parser')
        parser.__file__ = str(PARSER)
        # Execute only these already pinned local parser bytes, never payload bytes;
        # do not reopen the file through an importer after its integrity check.
        exec(compile(code, str(PARSER), 'exec'), parser.__dict__)
        phase = 'PROFILE'
        profile = {'schemaVersion':1,'mode':'ACTUAL','packages':[
            {'name':n,'version':v,'architecture':'amd64','basename':n+'_'+v+'_amd64.deb','bytes':s,'sha256':h,'depends':d,'preDepends':p}
            for n,v,s,h,d,p in parser.ACTUAL_ROWS]}
        phase = 'MANIFEST_BOUND'
        manifest = parser.manifest_bound(payloads, profile)
        phase = 'POST_WINDOW'
        window(a)
        phase = 'RESULT_ENCODING'
        result = {'schemaVersion':1,'section':'PARSER_COMPLETE','operationId':a['operationId'],
                  'admissionSHA256':admission_sha,'parserSHA256':PARSER_SHA256,'manifest':manifest}
        output = compact(result)
        need(len(output) <= PARSER_OUTPUT_CAP, 'PARSER_OUTPUT_CAP')
        sys.stdout.buffer.write(output)
        sys.stdout.buffer.flush()
    except Exception as error:
        raise ParserFault(parser_fault_record(phase, parser, error)) from None


def child_environment():
    result = {'PATH':'/usr/local/bin:/usr/bin:/bin','LANG':'C','LC_ALL':'C'}
    for key in PROVIDER_KEYS:
        if key in os.environ:
            result[key] = os.environ[key]
    return result


def run_child(stage, admission_sha, input_bytes=None):
    """One owned child, hard wait bound, capped pipes, no process-name cleanup."""
    need(stage in ('transport','parser'), 'FIXED_STAGE')
    seconds = TRANSPORT_SECONDS if stage == 'transport' else PARSER_SECONDS
    cap = FRAME_CAP if stage == 'transport' else PARSER_OUTPUT_CAP
    command = [sys.executable,'-I','-B',str(APPROVED_SCRIPT),'--child',stage,'--admission-sha',admission_sha]
    started = time.monotonic()
    p = subprocess.Popen(command, stdin=subprocess.PIPE if input_bytes is not None else subprocess.DEVNULL,
                         stdout=subprocess.PIPE, stderr=subprocess.PIPE, shell=False,
                         close_fds=True, start_new_session=True, env=child_environment(), cwd=HERE)
    buffers = [bytearray(),bytearray()]
    count = [0,0]
    eof = [False,False]
    errors = []
    overflow = threading.Event()
    writer_ok = [input_bytes is None]
    def group_absent():
        try:
            os.killpg(p.pid,0)
            return False
        except ProcessLookupError:
            return True
        except OSError:
            return False
    def stop_owned():
        # start_new_session owns this fixed trusted child's group; no process-name cleanup.
        try:
            os.killpg(p.pid,signal.SIGKILL)
        except ProcessLookupError:
            pass
        except OSError:
            errors.append('GROUP_STOP')
    def pump(pipe, index, limit):
        try:
            while True:
                b = pipe.read(65536)
                if not b:
                    eof[index] = True
                    break
                count[index] += len(b)
                if len(buffers[index]) + len(b) > limit:
                    overflow.set()
                    stop_owned()
                    break
                buffers[index].extend(b)
        except Exception:
            errors.append('PIPE_READ')
            stop_owned()
        finally:
            try:
                pipe.close()
            except OSError:
                errors.append('PIPE_CLOSE')
                stop_owned()
    def send():
        try:
            view = memoryview(input_bytes)
            for offset in range(0,len(view),65536):
                chunk = view[offset:offset+65536]
                need(p.stdin.write(chunk) == len(chunk), 'PARSER_PIPE_SHORT_WRITE')
            p.stdin.flush()
            p.stdin.close()
            writer_ok[0] = True
        except Exception:
            errors.append('PIPE_WRITE')
            try:
                p.stdin.close()
            except Exception:
                pass
            stop_owned()
    workers = [threading.Thread(target=pump,args=(p.stdout,0,cap),daemon=True),
               threading.Thread(target=pump,args=(p.stderr,1,STDERR_CAP),daemon=True)]
    if input_bytes is not None:
        workers.append(threading.Thread(target=send,daemon=True))
    for worker in workers:
        worker.start()
    timed_out = False
    settled = False
    try:
        p.wait(timeout=max(.001, seconds - (time.monotonic()-started)))
        settled = True
    except subprocess.TimeoutExpired:
        timed_out = True
        stop_owned()
        try:
            p.wait(timeout=SETTLE_SECONDS)
            settled = True
        except subprocess.TimeoutExpired:
            pass
    if not group_absent():
        stop_owned()
    join_end = time.monotonic() + SETTLE_SECONDS
    for worker in workers:
        worker.join(timeout=max(0,join_end-time.monotonic()))
    trace = {'stage':stage,'nativeExit':p.returncode,'timedOut':timed_out,'overflow':overflow.is_set(),
             'processSettled':settled and group_absent(),'pipesSettled':not any(w.is_alive() for w in workers),
             'stdoutEOF':eof[0],'stderrEOF':eof[1],'writerComplete':writer_ok[0],
             'pipeError':bool(errors),'stdoutBytes':count[0],'stderrBytes':count[1]}
    return bytes(buffers[0]),trace,bytes(buffers[1])


def sanitized_transport_diagnostic(trace, stderr):
    # No raw stderr fallback. Failed or unknown native evidence never becomes success.
    unavailable = {'schemaVersion':FAULT_VERSION,'section':'TRANSPORT_FAILURE_DIAGNOSTIC',
                   'availability':'UNAVAILABLE','fault':None,'reason':'MISSING_OR_UNSUPPORTED_CLOSED_FAILURE'}
    try:
        exact(trace, ['stage','nativeExit','timedOut','overflow','processSettled','pipesSettled','stdoutEOF',
                      'stderrEOF','writerComplete','pipeError','stdoutBytes','stderrBytes'])
        need(trace['stage'] == 'transport' and type(trace['nativeExit']) is int and trace['nativeExit'] == 2
             and trace['timedOut'] is False and trace['overflow'] is False
             and all(trace[k] is True for k in ('processSettled','pipesSettled','stdoutEOF','stderrEOF','writerComplete'))
             and trace['pipeError'] is False and type(trace['stdoutBytes']) is int and trace['stdoutBytes'] == 0
             and type(stderr) is bytes and integer(trace['stderrBytes'],1,FAULT_CAP)
             and len(stderr) == trace['stderrBytes'], 'CLOSED_FAULT_NATIVE_CORRESPONDENCE')
        value = validate_fault(loads(stderr,FAULT_CAP))
    except Exception:
        return unavailable
    return {'schemaVersion':FAULT_VERSION,'section':'TRANSPORT_FAILURE_DIAGNOSTIC',
            'availability':'AVAILABLE','fault':value,'reason':'NONE'}


def validate_trace(trace, stage):
    exact(trace, ['stage','nativeExit','timedOut','overflow','processSettled','pipesSettled','stdoutEOF',
                  'stderrEOF','writerComplete','pipeError','stdoutBytes','stderrBytes'])
    cap = FRAME_CAP if stage == 'transport' else PARSER_OUTPUT_CAP
    need(trace['stage'] == stage and type(trace['nativeExit']) is int and trace['nativeExit'] == 0
         and trace['timedOut'] is False and trace['overflow'] is False
         and all(trace[k] is True for k in ('processSettled','pipesSettled','stdoutEOF','stderrEOF','writerComplete'))
         and trace['pipeError'] is False and integer(trace['stdoutBytes'],1,cap)
         and type(trace['stderrBytes']) is int and trace['stderrBytes'] == 0, 'NATIVE_EOF_CAP_OR_SETTLEMENT_UNAVAILABLE')


def validate_manifest(envelope, a, admission_sha):
    exact(envelope, ['schemaVersion','section','operationId','admissionSHA256','parserSHA256','manifest'])
    need(type(envelope['schemaVersion']) is int and envelope['schemaVersion'] == 1
         and envelope['section'] == 'PARSER_COMPLETE' and envelope['operationId'] == a['operationId']
         and envelope['admissionSHA256'] == admission_sha and envelope['parserSHA256'] == PARSER_SHA256,
         'PARSER_SECTION_OR_BINDING')
    m = envelope['manifest']
    exact(m, ['schemaVersion','kind','mode','packages','totalTarBytes','rawPayloadOrTarRetained',
              'filesExtractedOrCodeExecuted','publicDependencyClosureComplete','installedFilesOrOwnersEqualPayload',
              'CPythonRuntimeProven','NodeProfile','P6Acceptance','deadlineBasis','externalTrust'])
    need(type(m['schemaVersion']) is int and m['schemaVersion'] == 1 and m['kind'] == 'FOUR_EXACT_PUBLIC_PAYLOAD_MANIFESTS'
         and m['mode'] == 'ACTUAL' and m['rawPayloadOrTarRetained'] is False
         and m['filesExtractedOrCodeExecuted'] is False and m['publicDependencyClosureComplete'] is False
         and all(m[k] is None for k in ('installedFilesOrOwnersEqualPayload','CPythonRuntimeProven','NodeProfile'))
         and type(m['P6Acceptance']) is int and m['P6Acceptance'] == 0
         and m['deadlineBasis'] == 'COOPERATIVE_30S_ONLY_EXTERNAL_ROOT_HARD_45S_REQUIRED'
         and m['externalTrust'] == 'FIXED_SIGNED_ROW_REFERENCE_NOT_CALLER_AUTHORITY'
         and type(m['packages']) is list and len(m['packages']) == 4, 'PUBLIC_MANIFEST_LIMITS')
    total = 0
    for package, expected in zip(m['packages'], INPUTS):
        exact(package, ['name','version','architecture','basename','payloadBytes','payloadSHA256','control','data','entries','dependencyRelations'])
        need(package['name'] == expected['name'] and package['version'] == expected['version']
             and package['architecture'] == 'amd64' and package['basename'] == expected['name']+'_'+expected['version']+'_amd64.deb'
             and type(package['payloadBytes']) is int and package['payloadBytes'] == expected['bytes']
             and package['payloadSHA256'] == expected['sha256']
             and type(package['entries']) is list and len(package['entries']) <= 4096, 'PARENT_FIXED_PACKAGE_MANIFEST')
        exact(package['control'], ['member','bytes','SHA256','parsedOrExecuted'])
        need(package['control']['member'] in ('control.tar.zst','control.tar.xz')
             and integer(package['control']['bytes'],1,8388608) and digest(package['control']['SHA256'])
             and package['control']['parsedOrExecuted'] is False, 'PARENT_OPAQUE_CONTROL')
        data = package['data']
        exact(data, ['member','compressedBytes','compressedSHA256','tarBytes'])
        need(data['member'] in ('data.tar.zst','data.tar.xz') and integer(data['compressedBytes'],1,8388608)
             and digest(data['compressedSHA256']) and integer(data['tarBytes'],1024,67108864), 'PARENT_DATA_CAPS')
        total += data['tarBytes']
        previous = None
        for row in package['entries']:
            need(type(row) is dict and type(row.get('type')) is str
                 and row['type'] in ('regular','directory','symlink','hardlink'), 'PARENT_ENTRY_TYPE')
            keys = ['path','type','mode','nominalUID','nominalGID','bytes','contentSHA256','linkTarget','nominalTarget']
            if row['type'] in ('symlink','hardlink'):
                keys.append('targetInThisPublicPayload')
            exact(row,keys)
            path = row['path']
            need(type(path) is str and 0 < len(path) <= 4096
                 and all(32 <= ord(c) <= 126 for c in path) and not path.startswith('/') and '\\' not in path
                 and (path == '.' and row['type'] == 'directory' or all(p not in ('','.','..') for p in path.split('/')))
                 and (previous is None or previous < path)
                 and integer(row['mode'],0,0o7777) and integer(row['nominalUID'],0,2**32-1)
                 and integer(row['nominalGID'],0,2**32-1) and integer(row['bytes'],0,16777216), 'PARENT_ENTRY_DOMAIN')
            previous = path
            if row['type'] == 'regular':
                need(digest(row['contentSHA256']) and row['linkTarget'] is None and row['nominalTarget'] is None,
                     'PARENT_REGULAR_ENTRY')
            else:
                need(row['bytes'] == 0 and row['contentSHA256'] is None, 'PARENT_NONREGULAR_ENTRY')
                if row['type'] == 'directory':
                    need(row['linkTarget'] is None and row['nominalTarget'] is None, 'PARENT_DIRECTORY_ENTRY')
                else:
                    need(all(type(row[k]) is str and 0 < len(row[k]) <= 4096
                             and all(32 <= ord(c) <= 126 for c in row[k]) for k in ('linkTarget','nominalTarget'))
                         and type(row['targetInThisPublicPayload']) is bool, 'PARENT_LITERAL_LINK_ENTRY')
        relations = package['dependencyRelations']
        exact(relations, ['depends','preDepends','basis'])
        need(relations['basis'] == 'FIXED_SIGNED_PACKAGE_METADATA_NOT_ELF_OR_ACTUAL_DEPENDENCY_CLOSURE', 'PARENT_DEPENDENCY_BASIS')
        for section in ('depends','preDepends'):
            clauses = relations[section]
            need(type(clauses) is list and len(clauses) <= 64, 'PARENT_DEPENDENCY_CAP')
            for alternatives in clauses:
                need(type(alternatives) is list and 1 <= len(alternatives) <= 8, 'PARENT_ALTERNATIVE_CAP')
                for relation in alternatives:
                    exact(relation,['package','architectureQualifier','operator','version'])
                    need(type(relation['package']) is str and re.fullmatch('[a-z0-9][a-z0-9+.-]{0,255}',relation['package']) is not None
                         and (relation['architectureQualifier'] is None or type(relation['architectureQualifier']) is str
                              and re.fullmatch('[a-z0-9-]{1,64}',relation['architectureQualifier']) is not None)
                         and (relation['operator'] is None and relation['version'] is None or
                              relation['operator'] in ('<<','<=','=','>=','>>') and type(relation['version']) is str
                              and re.fullmatch('[0-9][A-Za-z0-9.+:~_-]{0,255}',relation['version']) is not None), 'PARENT_DEPENDENCY_DOMAIN')
    need(integer(m['totalTarBytes'],0,134217728) and m['totalTarBytes'] == total
         and len(compact(m)) <= MANIFEST_CAP, 'PARENT_AGGREGATE_OUTPUT_CAP')
    return m


def main(argv=None):
    need(ACTUAL_AUTHORITY_SHA256 is not None, 'ACTUAL_ROOT_AUTHORITY_UNBOUND')
    parser = argparse.ArgumentParser()
    parser.add_argument('--admission-sha', required=True)
    parser.add_argument('--child', choices=['transport','parser'])
    args = parser.parse_args(argv)
    try:
        a = preflight(args.admission_sha)
    except Exception:
        if args.child == 'transport':
            raise TransportFault(fault_record(None,'NONE','PREFLIGHT','PREFLIGHT_UNAVAILABLE')) from None
        raise
    if args.child == 'transport':
        child_transport(a,args.admission_sha)
        return
    if args.child == 'parser':
        child_parser(a,args.admission_sha)
        return
    need({p.name for p in NAMESPACE.iterdir()} == {'authority.json','admission.json'}, 'FRESH_FIXED_NAMESPACE')
    global INVOCATION_INTENT_WRITTEN
    write_new(NAMESPACE/'operation-intent.json', intent_record(a,args.admission_sha))
    INVOCATION_INTENT_WRITTEN = True
    raw, transport, stderr = run_child('transport',args.admission_sha)
    write_new(NAMESPACE/'transport-native.json', transport)
    try:
        validate_trace(transport,'transport')
    except Refusal:
        diagnostic = sanitized_transport_diagnostic(transport,stderr)
        write_new(NAMESPACE/'transport-failure-closed.json',diagnostic)
        stderr = None
        raise
    stderr = None
    need(len(raw) == transport['stdoutBytes'], 'TRANSPORT_CAPTURE_COUNT')
    payloads = unframe(raw)  # all four acquired/hash-verified BEFORE parser child
    parser_input = frame(payloads)
    raw = None
    payloads.clear()
    window(a)
    write_new(NAMESPACE/'transport-completion.json', {'schemaVersion':1,'section':'TRANSPORT_COMPLETE',
              'operationId':a['operationId'],'admissionSHA256':args.admission_sha,
              'inputSetSHA256':input_set_sha(),'inputs':4,'retainedInputs':0,'networkInputs':4,'rawDiskRetention':False})
    output, trace, parser_stderr = run_child('parser',args.admission_sha,parser_input)
    parser_input = None
    write_new(NAMESPACE/'parser-native.json', trace)
    try:
        validate_trace(trace,'parser')
    except Refusal:
        try:
            diagnostic = sanitized_parser_diagnostic(trace,output,parser_stderr)
            write_new(NAMESPACE/'parser-failure-closed.json',diagnostic)
        except Exception:
            # Diagnostic persistence never replaces the original native refusal.
            pass
        finally:
            parser_stderr = None
            output = None
        raise
    parser_stderr = None
    need(len(output) == trace['stdoutBytes'], 'PARSER_CAPTURE_COUNT')
    result = loads(output,PARSER_OUTPUT_CAP)
    manifest = validate_manifest(result,a,args.admission_sha)
    window(a)
    output_sha = write_new(NAMESPACE/'public-manifest-closed.json',result)
    write_new(NAMESPACE/'completion.json', {'schemaVersion':1,'section':'COMPLETE','operationId':a['operationId'],
              'admissionSHA256':args.admission_sha,'authoritySHA256':a['authoritySHA256'],
              'parserSHA256':PARSER_SHA256,'closedOutputSHA256':output_sha,'inputs':4,'retainedInputs':0,'networkInputs':4,'parserAttempts':1,
              'rawDiskRetention':False,'publicDependencyClosureComplete':False,'runtimeOrNodeAcceptance':None,'P6Acceptance':0})
    print(json.dumps({'section':'COMPLETE','operationId':a['operationId'],'publicPackages':4,'retainedInputs':0,'networkInputs':4,'P6Acceptance':0}),flush=True)



INVOCATION_INTENT_WRITTEN = False

def retained_native(value,stage):
    exact(value,['stage','nativeExit','timedOut','overflow','processSettled','pipesSettled',
                 'stdoutEOF','stderrEOF','writerComplete','pipeError','stdoutBytes','stderrBytes'])
    need(value['stage'] == stage
         and (value['nativeExit'] is None or integer(value['nativeExit'],-64,255))
         and all(type(value[k]) is bool for k in ('timedOut','overflow','processSettled','pipesSettled',
                  'stdoutEOF','stderrEOF','writerComplete','pipeError'))
         and integer(value['stdoutBytes'],0,PARSER_OUTPUT_CAP+65536)
         and integer(value['stderrBytes'],0,STDERR_CAP+65536),'CLOSED_RETAINED_NATIVE')
    return value

def emit_closed_retention(native):
    # This gate is after the invocation's successful exclusive intent write.
    # No raw stderr/payload/path/exception text is read or retained.
    if not INVOCATION_INTENT_WRITTEN:
        return False
    try:
        intent = loads(read_capped(NAMESPACE/'operation-intent.json',4096),4096)
        roles = {}
        for stage in ('transport','parser'):
            path = NAMESPACE/(stage+'-native.json')
            if path.exists():
                roles[stage+'Native'] = retained_native(loads(read_capped(path,4096),4096),stage)
        need('transportNative' in roles,'CLOSED_TRANSPORT_NATIVE_ABSENT')
        for stage in ('transport','parser'):
            path = NAMESPACE/(stage+'-failure-closed.json')
            if not path.exists():
                continue
            value = loads(read_capped(path,4096),4096)
            if stage == 'transport':
                exact(value,['schemaVersion','section','availability','fault','reason'])
                need(type(value['schemaVersion']) is int and value['schemaVersion'] == FAULT_VERSION
                     and value['section'] == 'TRANSPORT_FAILURE_DIAGNOSTIC','CLOSED_TRANSPORT_SECTION')
                if value['availability'] == 'AVAILABLE':
                    validate_fault(value['fault'])
                    need(value['reason'] == 'NONE','CLOSED_TRANSPORT_REASON')
                else:
                    need(value == {'schemaVersion':FAULT_VERSION,'section':'TRANSPORT_FAILURE_DIAGNOSTIC',
                         'availability':'UNAVAILABLE','fault':None,'reason':'MISSING_OR_UNSUPPORTED_CLOSED_FAILURE'},'CLOSED_TRANSPORT_UNKNOWN')
            else:
                exact(value,['schemaVersion','section','availability','phase','fault','reason'])
                need(type(value['schemaVersion']) is int and value['schemaVersion'] == 1
                     and value['section'] == 'PARSER_FAILURE_DIAGNOSTIC','CLOSED_PARSER_SECTION')
                if value['availability'] == 'AVAILABLE':
                    validate_parser_fault(value['fault'])
                    need(value['phase'] == value['fault']['phase'] and value['reason'] == 'NONE','CLOSED_PARSER_REASON')
                else:
                    need(value['availability'] == 'UNAVAILABLE' and value['fault'] is None
                         and (value['phase'] is None or value['phase'] in PARSER_PHASES)
                         and value['reason'] in ('NATIVE_OR_CLOSED_PARSER_FAULT_UNAVAILABLE','PARSER_REFUSAL_NOT_SOURCE_KNOWN'),'CLOSED_PARSER_UNKNOWN')
            roles[stage+'Failure'] = value
        if native == 0:
            a = loads(read_capped(NAMESPACE/'admission.json',16384),16384)
            envelope = loads(read_capped(NAMESPACE/'public-manifest-closed.json',PARSER_OUTPUT_CAP),PARSER_OUTPUT_CAP)
            validate_trace(roles['transportNative'],'transport')
            validate_trace(roles['parserNative'],'parser')
            validate_manifest(envelope,a,intent['admissionSHA256'])
            roles['publicManifest'] = envelope
        value = {'schemaVersion':1,'section':'P6_HOSTED_PUBLIC_MANIFEST_CLOSED',
                 'operationId':intent['operationId'],'admissionSHA256':intent['admissionSHA256'],
                 'sourceHead':os.environ['P6_HEAD'],'runId':os.environ['P6_RUN_ID'],
                 'attempt':1,'actorId':os.environ['P6_ACTOR_ID'],'verifierImage':VERIFIER_IMAGE,
                 'outerNativeExit':native,'roles':roles,'rawRetained':False,'P6Acceptance':0}
        need(len(compact(value)) <= PARSER_OUTPUT_CAP+16384,'CLOSED_ARTIFACT_CAP')
        write_new(NAMESPACE/'intake.closed.json',value)
        # Upload eligibility is not existence-based: only after validated, exclusive,
        # fsynced and closed output from THIS invocation; any earlier failure returns false.
        # Validated closed data stays in the owned tmpfs namespace.
        # The trusted fixed bootstrap and outer attachment own transfer.
        return True
    except Exception:
        return False

if __name__ == '__main__':
    code = 0
    try:
        main()
    except ParserFault as error:
        sys.stderr.buffer.write(compact(error.closed)+b'\n')
        sys.stderr.buffer.flush()
        code = 2
    except TransportFault as error:
        sys.stderr.buffer.write(compact(error.closed)+b'\n')
        sys.stderr.buffer.flush()
        code = 2
    except Exception:
        # No raw exception or path/message fallback.
        print('{"section":"UNAVAILABLE","reason":"FIXED_CALLER_REFUSED"}',file=sys.stderr)
        code = 2
    if '--child' not in sys.argv:
        retained = emit_closed_retention(code)
        if not retained and code == 0:
            code = 2
    sys.exit(code)
