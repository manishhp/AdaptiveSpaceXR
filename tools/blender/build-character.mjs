// Cross-platform launcher for make_character.py (used by `npm run character`).
// Finds Blender via the BLENDER env var, the PATH, or the usual install folders
// on Windows, macOS and Linux, then runs the script headless.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

function candidates() {
  const list = [];
  if (process.env.BLENDER) list.push(process.env.BLENDER);
  if (process.platform === 'win32') {
    for (const root of [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean)) {
      const dir = path.join(root, 'Blender Foundation');
      if (!existsSync(dir)) continue;
      // newest version folder first, e.g. "Blender 5.2"
      for (const v of readdirSync(dir).sort().reverse()) list.push(path.join(dir, v, 'blender.exe'));
    }
    list.push('blender.exe');
  } else if (process.platform === 'darwin') {
    list.push('/Applications/Blender.app/Contents/MacOS/Blender', 'blender');
  } else {
    list.push('blender', '/snap/bin/blender', '/usr/bin/blender');
  }
  return list;
}

const script = path.join('tools', 'blender', 'make_character.py');
const out = path.join('public', 'models', 'character.glb');

for (const exe of candidates()) {
  if (path.isAbsolute(exe) && !existsSync(exe)) continue;
  const r = spawnSync(exe, ['--background', '--factory-startup', '--python', script, '--', out], { stdio: 'inherit' });
  if (r.error && r.error.code === 'ENOENT') continue;
  process.exit(r.status ?? 1);
}
console.error('Blender not found. Install it, or set BLENDER to the full path of the Blender executable.');
process.exit(1);
