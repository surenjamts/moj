"""One compile or one test per container. Keep stdout reserved for the worker protocol."""
import ctypes
import json
import os
from pathlib import Path
import resource
import signal
import subprocess
import sys
import tempfile
import time


def bounded_output():
    resource.setrlimit(resource.RLIMIT_FSIZE, (cap + 1, cap + 1))


def supervise(command, stdin, stdout):
    start = time.monotonic()
    process = subprocess.Popen(
        command, stdin=stdin, stdout=stdout,
        stderr=stdout if compiling else subprocess.DEVNULL,
        preexec_fn=None if compiling else bounded_output,
        start_new_session=True,
    )
    deadline = start + int(milliseconds) / 1000
    status = "OK"
    while process.poll() is None:
        if os.fstat(stdout.fileno()).st_size > cap:
            status = "OLE"
        elif time.monotonic() >= deadline:
            status = "TLE"
        else:
            time.sleep(0.002)
            continue
        try:
            os.killpg(process.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        process.wait()
    elapsed = round((time.monotonic() - start) * 1000)
    if os.fstat(stdout.fileno()).st_size > cap or process.returncode == -signal.SIGXFSZ:
        status = "OLE"
    elif status == "OK" and process.returncode:
        status = "RE"
    peak = resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss
    return {"status": status, "ms": elapsed, "kb": peak}


# PR_SET_DUMPABLE prevents the child from reopening the supervisor's protocol descriptors.
if ctypes.CDLL(None).prctl(4, 0, 0, 0, 0):
    sys.exit(70)
mode, milliseconds, limit, standard, optimization = sys.argv[1:]
cap = int(limit)
compiling = mode == "compile"
stream = sys.stdin.buffer
executable = Path("main")
with tempfile.TemporaryFile() as inp, tempfile.TemporaryFile() as out:
    if compiling:
        Path("main.cpp").write_bytes(stream.read())
        cmd = ["g++", "-std=" + standard, optimization, "-pipe", "main.cpp", "-o", "main"]
    elif mode == "run":
        size = int.from_bytes(stream.read(4), "big")
        if not 0 < size <= 16 * 1024 * 1024 or executable.write_bytes(stream.read(size)) != size:
            sys.exit(70)
        executable.chmod(0o500)
        inp.write(stream.read())
        inp.seek(0)
        cmd = ["./main"]
    else:
        sys.exit(70)
    result = supervise(cmd, inp, out)
    out.seek(0)
    payload = executable.read_bytes() if compiling and result["status"] == "OK" else out.read(cap)
    sys.stdout.buffer.write(json.dumps(result).encode("ascii") + b"\n" + payload)
