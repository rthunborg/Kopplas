test "$(node --version)" = v22.23.3
command -v /usr/bin/clang-18
command -v /usr/bin/systemd-run
# OWNED-PARENT-ADMISSION-BEGIN
# Fail closed; parent descriptors and identities bind the one retained tree.
private_root="$(/usr/bin/timeout --signal=TERM --kill-after=1s 2s python3 - <<'PY_OWNED_PARENT' 2>/dev/null
import os, stat, time
MAX_SECONDS = 1.0
MAX_BYTES = 4096
PARENT_COMPONENTS = ('var', 'tmp')
class Refused(Exception):
    pass

def admit_owned_root():
    started = time.monotonic()
    owned = set()
    def live():
        if time.monotonic() - started >= MAX_SECONDS:
            raise Refused()
    def number(value, maximum=18446744073709551615):
        return type(value) is int and 0 <= value <= maximum
    def remember(fd):
        if not number(fd, 2147483647):
            raise Refused()
        owned.add(fd)
        return fd
    def close(fd):
        os.close(fd)
        owned.remove(fd)
    def attributes(fd):
        names = os.listxattr(fd)
        live()
        if type(names) is not list or len(names) > 64 or any(type(n) is not str or len(n) > 256 for n in names):
            raise Refused()
        if 'system.posix_acl_access' in names or 'system.posix_acl_default' in names:
            raise Refused()
    def metadata(fd):
        value = os.fstat(fd)
        live()
        if not all(number(getattr(value, key)) for key in ('st_dev', 'st_ino', 'st_uid', 'st_gid', 'st_mode')) or value.st_ino == 0 or value.st_mode > 131071:
            raise Refused()
        if not stat.S_ISDIR(value.st_mode):
            raise Refused()
        return value
    def executable_mount(fd):
        flag = os.ST_NOEXEC
        value = os.fstatvfs(fd).f_flag
        live()
        if not number(flag) or flag == 0 or not number(value) or value & flag:
            raise Refused()
    def qualify(fd, base):
        value = metadata(fd)
        mode = stat.S_IMODE(value.st_mode)
        if value.st_uid != 0 or not mode & 0o001:
            raise Refused()
        if base:
            if not mode & stat.S_ISVTX or mode & 0o003 != 0o003:
                raise Refused()
            executable_mount(fd)
        elif mode & 0o022:
            raise Refused()
        attributes(fd)
        return (value.st_dev, value.st_ino)
    def open_chain():
        live()
        flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC
        root = remember(os.open('/', flags))
        chain = [root]
        identities = [qualify(root, False)]
        for index, component in enumerate(PARENT_COMPONENTS):
            live()
            fd = remember(os.open(component, flags, dir_fd=chain[-1]))
            chain.append(fd)
            identities.append(qualify(fd, index == 1))
        return chain, identities
    def conserve(expected):
        chain, actual = open_chain()
        if actual != expected:
            raise Refused()
        for fd in reversed(chain):
            close(fd)
    try:
        live()
        creator = os.geteuid()
        if not number(creator, 4294967295) or creator == 0:
            raise Refused()
        chain, identities = open_chain()
        parent = chain[-1]
        entropy = os.urandom(16)
        live()
        if type(entropy) is not bytes or len(entropy) != 16:
            raise Refused()
        name = 'kopplas-owned-' + entropy.hex()
        payload = os.fsencode('/var/tmp/' + name + '\n')
        if type(payload) is not bytes or not 0 < len(payload) <= MAX_BYTES:
            raise Refused()
        conserve(identities)
        live()
        # One exclusive name only: collision is refusal, never retry/removal.
        os.mkdir(name, 0o700, dir_fd=parent)
        live()
        child = remember(os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC, dir_fd=parent))
        created = metadata(child)
        if created.st_uid != creator or stat.S_IMODE(created.st_mode) != 0o700 or created.st_dev != identities[-1][0]:
            raise Refused()
        attributes(child)
        executable_mount(child)
        conserve(identities)
        # Same child device/inode through the anchored descriptor before publication.
        checked = remember(os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC, dir_fd=parent))
        current = metadata(checked)
        if (current.st_dev, current.st_ino, current.st_uid, stat.S_IMODE(current.st_mode)) != (created.st_dev, created.st_ino, creator, 0o700):
            raise Refused()
        close(checked)
        for fd in list(owned):
            close(fd)
        live()
        if os.write(1, payload) != len(payload):
            return 1
        live()
        return 0
    except (Refused, OSError, AttributeError, TypeError, ValueError):
        return 1
    finally:
        for fd in list(owned):
            try:
                os.close(fd)
            except OSError:
                pass
raise SystemExit(admit_owned_root())
PY_OWNED_PARENT
)"
# OWNED-PARENT-ADMISSION-END
generation="$(cat /proc/sys/kernel/random/uuid)"
account="kopplas-${generation:0:20}"
unit="kopplas-fixed-${generation}.service"
source_sha="$(sha256sum tests/diagnostics/fixed-chromium-owned-process.c | cut -d ' ' -f 1)"
node_path="$(readlink -f "$(command -v node)")"
mkdir "$private_root/control" "$private_root/workload" "$private_root/home"
/usr/bin/clang-18 --version > "$private_root/control/compiler.txt"
/usr/bin/ld --version > "$private_root/control/linker.txt"
dpkg-query -W clang-18 binutils libc6-dev linux-libc-dev > "$private_root/control/packages.txt"
/usr/bin/clang-18 -std=c11 -D_GNU_SOURCE -Wall -Wextra -Werror -O2 -fPIE -pie -Wl,-z,relro,-z,now tests/diagnostics/fixed-chromium-owned-process.c -o "$private_root/broker"
sha256sum tests/diagnostics/fixed-chromium-owned-process.c "$private_root/broker" > "$private_root/control/binary-source.txt"
git archive HEAD | tar -x -C "$private_root/workload"
cp -a node_modules "$private_root/workload/node_modules"
mkdir -p "$private_root/home/.cache"
if [ "$FIXED_CHROMIUM_HOSTED_ADMISSION" = application ]; then
  cp -a "$HOME/.cache/ms-playwright" "$private_root/home/.cache/ms-playwright"
  candidate_directory="$(dirname "$(dirname "$ACQUIRED_CHROMIUM")")"
  cp -a "$candidate_directory" "$private_root/$(basename "$candidate_directory")"
  candidate="$private_root/$(basename "$candidate_directory")/chrome-linux64/chrome"
else
  candidate=/not-executed/capability-only
fi
cli_path="$(node -e 'const p=require.resolve("@playwright/test/package.json"); process.stdout.write(require("node:path").join(require("node:path").dirname(p),"cli.js"))')"
cli_relative="${cli_path#"$GITHUB_WORKSPACE/"}"
test "$cli_relative" != "$cli_path"
sudo -n /usr/sbin/useradd --system --user-group --no-create-home --shell /usr/sbin/nologin "$account"
uid="$(id -u "$account")"; gid="$(id -g "$account")"
# GENERATED-NEXT-ENV-BIND-BEGIN
next_env_identity="$(python3 - "$private_root" "$generation" "$source_sha" "$unit" "$node_path" "$candidate" "$cli_relative" "$uid" "$gid" "$FIXED_CHROMIUM_HOSTED_ADMISSION" <<'PY'
import pathlib,sys
root,generation,source,unit,node,candidate,cli,uid,gid,mode=sys.argv[1:]
values=[('generation',generation),('source',source),('unit',unit),('node',node),('repo',root+'/workload'),('candidate',candidate),('cli',root+'/workload/'+cli),('home',root+'/home'),('root',root),('uid',uid),('gid',gid)]
if any('\n' in value or '\r' in value or '\0' in value for _,value in values): raise SystemExit(1)
pathlib.Path(root+'/control/session').write_text(''.join(key+'='+value+'\n' for key,value in values))
if mode == 'application':
    import os, stat, time
    started = time.monotonic()
    descriptors = []
    result = None
    try:
        flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC
        parent = os.open(root, flags)
        descriptors.append(parent)
        workload = os.open('workload', flags, dir_fd=parent)
        descriptors.append(workload)
        values = [os.fstat(parent), os.fstat(workload)]
        if any(not stat.S_ISDIR(value.st_mode) or value.st_uid != os.geteuid() or stat.S_IMODE(value.st_mode) & 0o022 for value in values):
            raise ValueError('binding')
        pairs = [number for value in values for number in (value.st_dev, value.st_ino)]
        if any(type(number) is not int or number < 0 or number > (1 << 64) - 1 for number in pairs) or any(value.st_ino == 0 for value in values):
            raise ValueError('binding')
        entry = os.stat(root, follow_symlinks=False)
        child = os.stat('workload', dir_fd=parent, follow_symlinks=False)
        if (entry.st_dev, entry.st_ino) != (values[0].st_dev, values[0].st_ino) or (child.st_dev, child.st_ino) != (values[1].st_dev, values[1].st_ino):
            raise ValueError('binding')
        result = ' '.join(str(number) for number in pairs) + '\n'
        if len(result.encode('ascii')) > 128 or time.monotonic() - started >= 1.0:
            raise ValueError('binding')
    except Exception:
        result = None
    finally:
        for descriptor in reversed(descriptors):
            try:
                os.close(descriptor)
            except Exception:
                result = None
    if result is None or time.monotonic() - started >= 1.0:
        raise SystemExit(1)
    sys.stdout.write(result)
elif mode != 'capability':
    raise SystemExit(1)
PY
)"
# GENERATED-NEXT-ENV-BIND-END
sudo -n /bin/chown -R root:root "$private_root"
sudo -n /bin/chmod -R a+rX,a-w "$private_root/workload" "$private_root/home"
if [ "$FIXED_CHROMIUM_HOSTED_ADMISSION" = application ]; then
  sudo -n /bin/chmod -R a+rX,a-w "$private_root/$(basename "$candidate_directory")"
fi
sudo -n /bin/chmod 0711 "$private_root"
sudo -n /bin/chmod 0700 "$private_root/control" "$private_root/broker"
sudo -n /bin/chmod 0600 "$private_root/control/session"
for relative in .next tests/e2e/.auth test-results playwright-report; do
  sudo -n /usr/bin/install -d -o "$uid" -g "$gid" -m 0755 "$private_root/workload/$relative"
done
sudo -n /bin/chown "$uid:$gid" "$private_root/home"
sudo -n /bin/chmod 0700 "$private_root/home"
# GENERATED-NEXT-ENV-ADMISSION-BEGIN
# Application-only fixed generated file; parents, code, home and control stay unchanged.
if [ "$FIXED_CHROMIUM_HOSTED_ADMISSION" = application ]; then
  read -r next_env_root_device next_env_root_inode next_env_workload_device next_env_workload_inode <<< "$next_env_identity"
  next_env_admitted="$(sudo -n /usr/bin/timeout --signal=TERM --kill-after=1s 2s /usr/bin/python3 -I - "$private_root" "$uid" "$gid" "$next_env_root_device" "$next_env_root_inode" "$next_env_workload_device" "$next_env_workload_inode" <<'PY_GENERATED_NEXT_ENV'
import os, re, stat, sys, time
MAX_SECONDS = 1.0
MAX_BYTES = 128
started = time.monotonic()
fds = []
ready = False

def checkpoint():
    if time.monotonic() - started >= MAX_SECONDS:
        raise ValueError('deadline')

def call(fn, *args, **kwargs):
    checkpoint()
    result = fn(*args, **kwargs)
    checkpoint()
    return result

def uint(value, positive=False, limit=(1 << 64) - 1):
    if not re.fullmatch(r'0|[1-9][0-9]{0,19}', value):
        raise ValueError('identity')
    number = int(value)
    if number > limit or positive and number == 0:
        raise ValueError('identity')
    return number

def metadata(value):
    for key in ('st_dev', 'st_ino', 'st_uid', 'st_gid', 'st_mode'):
        number = getattr(value, key)
        if type(number) is not int or number < 0 or number > (1 << 64) - 1:
            raise ValueError('metadata')
    if value.st_ino == 0:
        raise ValueError('metadata')
    return value

def identity(value):
    return value.st_dev, value.st_ino

def open_dir(name, parent=None):
    kwargs = {} if parent is None else {'dir_fd': parent}
    fd = call(os.open, name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC, **kwargs)
    fds.append(fd)
    return fd

def permissions(fd):
    value = metadata(call(os.fstat, fd))
    mount = call(os.fstatvfs, fd)
    if type(mount.f_flag) is not int or mount.f_flag & os.ST_NOEXEC:
        raise ValueError('mount')
    names = call(os.listxattr, fd)
    if not isinstance(names, list) or len(names) > 128 or any(type(name) is not str for name in names):
        raise ValueError('acl')
    if sum(len(name.encode('utf8')) for name in names) > 4096 or any(name in ('system.posix_acl_access', 'system.posix_acl_default') for name in names):
        raise ValueError('acl')
    return value

def directory(fd, mode):
    value = permissions(fd)
    if not stat.S_ISDIR(value.st_mode) or value.st_uid != 0 or value.st_gid != 0 or stat.S_IMODE(value.st_mode) != mode:
        raise ValueError('parent')
    return value

def linked(parent, name, fd):
    entry = metadata(call(os.stat, name, dir_fd=parent, follow_symlinks=False))
    value = metadata(call(os.fstat, fd))
    if identity(entry) != identity(value) or entry.st_mode != value.st_mode:
        raise ValueError('substitution')

try:
    if len(sys.argv) != 8 or call(os.geteuid) != 0:
        raise ValueError('authority')
    root, user, group, root_device, root_inode, workload_device, workload_inode = sys.argv[1:]
    if not re.fullmatch(r'/var/tmp/kopplas-owned-[0-9a-f]{32}', root):
        raise ValueError('binding')
    user = uint(user, True, (1 << 32) - 2)
    group = uint(group, True, (1 << 32) - 2)
    expected_root = uint(root_device), uint(root_inode, True)
    expected_workload = uint(workload_device), uint(workload_inode, True)
    for name in ('O_DIRECTORY', 'O_NOFOLLOW', 'O_CLOEXEC', 'O_CREAT', 'O_EXCL', 'ST_NOEXEC'):
        if type(getattr(os, name)) is not int:
            raise ValueError('unsupported')
    base = open_dir('/')
    directory(base, 0o755)
    var = open_dir('var', base)
    directory(var, 0o755)
    tmp = open_dir('tmp', var)
    directory(tmp, 0o1777)
    private_name = root.rsplit('/', 1)[1]
    private = open_dir(private_name, tmp)
    if identity(directory(private, 0o711)) != expected_root:
        raise ValueError('binding')
    workload = open_dir('workload', private)
    if identity(directory(workload, 0o555)) != expected_workload:
        raise ValueError('binding')
    linked(tmp, private_name, private)
    linked(private, 'workload', workload)
    slot = call(os.open, 'next-env.d.ts', os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW | os.O_CLOEXEC, 0o600, dir_fd=workload)
    fds.append(slot)
    value = permissions(slot)
    if not stat.S_ISREG(value.st_mode) or stat.S_IMODE(value.st_mode) != 0o600 or value.st_uid != 0 or value.st_gid != 0 or value.st_size != 0 or value.st_nlink != 1 or value.st_dev != expected_workload[0]:
        raise ValueError('file')
    linked(workload, 'next-env.d.ts', slot)
    linked(tmp, private_name, private)
    linked(private, 'workload', workload)
    call(os.fchown, slot, user, group)
    linked(workload, 'next-env.d.ts', slot)
    call(os.fchmod, slot, 0o600)
    value = permissions(slot)
    if not stat.S_ISREG(value.st_mode) or stat.S_IMODE(value.st_mode) != 0o600 or value.st_uid != user or value.st_gid != group or value.st_size != 0 or value.st_nlink != 1:
        raise ValueError('file')
    linked(workload, 'next-env.d.ts', slot)
    linked(tmp, private_name, private)
    linked(private, 'workload', workload)
    directory(private, 0o711)
    directory(workload, 0o555)
    ready = True
except Exception:
    ready = False
finally:
    for fd in reversed(fds):
        try:
            os.close(fd)
        except Exception:
            ready = False
if time.monotonic() - started >= MAX_SECONDS:
    ready = False
if ready:
    try:
        result = b'next_env_admitted=true\n'
        if len(result) > MAX_BYTES or os.write(1, result) != len(result) or time.monotonic() - started >= MAX_SECONDS:
            ready = False
    except Exception:
        ready = False
raise SystemExit(0 if ready else 1)
PY_GENERATED_NEXT_ENV
  )"
  test "$next_env_admitted" = next_env_admitted=true
fi
# GENERATED-NEXT-ENV-ADMISSION-END
# HOSTED-PATH-METADATA-BASH-BEGIN
# Diagnostic only: one-second collection, two-second TERM, one-second KILL.
# UNKNOWN or unavailable metadata never changes preparation/native execution.
printf '%s\n' 'path_metadata_written=false' >> "$GITHUB_OUTPUT" || :
if [ "$FIXED_CHROMIUM_HOSTED_ADMISSION" = capability ]; then
  if /usr/bin/timeout --signal=TERM --kill-after=1s 2s python3 - "$private_root/workload" "$uid" "$gid" <<'PY_PATH_METADATA' >/dev/null 2>&1
# HOSTED-PATH-METADATA-COLLECTOR-BEGIN
import json, os, stat, sys, time
MAX_SECONDS = 1.0
MAX_BYTES = 4096
MAX_COMPONENTS = 12
SINK_NAME = 'fixed-chromium-hosted-path-admission.json'
class Unknown(Exception):
    pass
def run_metadata():
    start = time.monotonic()
    def live():
        if time.monotonic() - start >= MAX_SECONDS:
            raise Unknown()
    def number(value):
        return type(value) is int and 0 <= value <= 4294967295
    receipt = {'schemaVersion': 1, 'kind': 'hosted-path-metadata', 'collectionState': 'UNKNOWN',
        'reason': 'INPUT', 'workloadCredentials': 'UNOBSERVED', 'intendedUid': None,
        'intendedGid': None, 'collectorIds': None, 'components': []}
    reason = None
    def unknown(value):
        nonlocal reason
        if reason is None:
            reason = value
    try:
        live()
        ids = [os.getuid(), os.geteuid(), os.getgid(), os.getegid()]
        if not all(number(value) for value in ids):
            raise Unknown()
        receipt['collectorIds'] = dict(zip(['uid', 'euid', 'gid', 'egid'], ids))
        path = sys.argv[1]
        uid, gid = sys.argv[2:4]
        if len(sys.argv) != 4 or not uid.isascii() or not gid.isascii() or not uid.isdecimal() or not gid.isdecimal():
            raise Unknown()
        uid, gid = int(uid), int(gid)
        if not number(uid) or not number(gid) or uid == 0 or gid == 0:
            raise Unknown()
        receipt['intendedUid'], receipt['intendedGid'] = uid, gid
        if len(path) > 4096 or not path.startswith('/') or path.startswith('//') or '\\' in path or '\0' in path or '\n' in path or '\r' in path:
            raise Unknown()
        parts = path.split('/')[1:]
        if not parts or parts[-1] != 'workload' or any(part in ('', '.', '..') for part in parts):
            raise Unknown()
        paths = ['/'] + ['/' + '/'.join(parts[:i]) for i in range(1, len(parts) + 1)]
        if len(paths) > MAX_COMPONENTS:
            unknown('DEPTH')
        else:
            for index, component in enumerate(paths):
                row = {'index': index, 'label': 'workload' if index == len(paths) - 1 else
                    'session-root' if index == len(paths) - 2 else 'ancestor', 'uid': None,
                    'gid': None, 'mode': None, 'type': 'UNKNOWN', 'symlink': None, 'aclPresence': 'UNKNOWN'}
                receipt['components'].append(row)
                live()
                try:
                    value = os.lstat(component)
                    live()
                    if not number(value.st_uid) or not number(value.st_gid) or type(value.st_mode) is not int:
                        unknown('FILESYSTEM')
                        break
                    row.update(uid=value.st_uid, gid=value.st_gid, mode=stat.S_IMODE(value.st_mode),
                        symlink=stat.S_ISLNK(value.st_mode), type='symlink' if stat.S_ISLNK(value.st_mode)
                        else 'directory' if stat.S_ISDIR(value.st_mode) else 'other')
                    if row['type'] != 'directory':
                        unknown('SYMLINK' if row['symlink'] else 'FILESYSTEM')
                        break
                    try:
                        names = os.listxattr(component, follow_symlinks=False)
                        live()
                        row['aclPresence'] = 'PRESENT' if 'system.posix_acl_access' in names else 'ABSENT'
                    except OSError:
                        unknown('ACL')
                except OSError:
                    unknown('FILESYSTEM')
                    break
    except Unknown:
        unknown('DEADLINE' if time.monotonic() - start >= MAX_SECONDS else 'INPUT')
    except (OSError, AttributeError, IndexError, ValueError, TypeError):
        unknown('UNSUPPORTED')
    receipt['reason'] = reason or 'NONE'
    receipt['collectionState'] = 'UNKNOWN' if reason else 'COMPLETE'
    parent = sink = None
    try:
        live()
        payload = (json.dumps(receipt, separators=(',', ':')) + '\n').encode('utf8')
        if len(payload) > MAX_BYTES:
            receipt.update(collectionState='UNKNOWN', reason='BYTE_CAP', components=[])
            payload = (json.dumps(receipt, separators=(',', ':')) + '\n').encode('utf8')
        if len(payload) > MAX_BYTES:
            return 1
        parent = os.open(os.environ['RUNNER_TEMP'], os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC)
        info = os.fstat(parent)
        live()
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.geteuid() or info.st_mode & 0o022:
            return 1
        sink = os.open(SINK_NAME, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW | os.O_CLOEXEC,
            0o600, dir_fd=parent)
        info = os.fstat(sink)
        live()
        if not stat.S_ISREG(info.st_mode) or info.st_uid != os.geteuid() or stat.S_IMODE(info.st_mode) != 0o600:
            return 1
        if os.write(sink, payload) != len(payload):
            return 1
        os.fsync(sink)
        os.close(sink)
        sink = None
        live()
        return 0  # Receipt availability only; collectionState may remain UNKNOWN.
    except (OSError, AttributeError, KeyError, Unknown):
        return 1
    finally:
        for fd in (sink, parent):
            if fd is not None:
                try:
                    os.close(fd)
                except OSError:
                    pass
raise SystemExit(run_metadata())
# HOSTED-PATH-METADATA-COLLECTOR-END
PY_PATH_METADATA
  then printf '%s\n' 'path_metadata_written=true' >> "$GITHUB_OUTPUT" || :; else :; fi
fi
# HOSTED-PATH-METADATA-BASH-END
printf '%s\n' "FIXED_CHROMIUM_BROKER_ROOT=$private_root" "FIXED_CHROMIUM_WORKLOAD_REPO=$private_root/workload" "FIXED_CHROMIUM_BROKER_GENERATION=$generation" "FIXED_CHROMIUM_BROKER_SOURCE_SHA256=$source_sha" "FIXED_CHROMIUM_BROKER_UNIT=$unit" >> "$GITHUB_ENV"
