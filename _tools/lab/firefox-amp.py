import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory


snap = Path("/snap/bin/firefox")
firefox = str(snap) if snap.exists() else "firefox"
profile_root = Path.home() / "snap/firefox/common" if snap.exists() else None
if profile_root:
    profile_root.mkdir(parents=True, exist_ok=True)

with TemporaryDirectory(prefix="lab-amp-", dir=profile_root) as profile:
    settings = Path(profile) / "user.js"
    settings.write_text('user_pref("media.cubeb_latency_mtg_frames", 256);\n')
    subprocess.run([firefox, "--no-remote", "--profile", profile, "http://localhost:4177/#amp"], check=True)
