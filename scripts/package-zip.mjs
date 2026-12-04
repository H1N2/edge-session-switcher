import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = resolve(rootDir, 'dist');
const releaseDir = resolve(rootDir, 'release');

const pkg = JSON.parse(
  readFileSync(resolve(rootDir, 'package.json'), 'utf8'),
);
const manifestPath = resolve(distDir, 'manifest.json');

if (!existsSync(manifestPath)) {
  console.error('Missing dist/manifest.json. Run "npm run build" first.');
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
if (manifest.version !== pkg.version) {
  console.error(
    `Version mismatch: package.json (${pkg.version}) !== dist/manifest.json (${manifest.version})`,
  );
  process.exit(1);
}

mkdirSync(releaseDir, { recursive: true });
const zipName = `${pkg.name}-v${pkg.version}.zip`;
const zipPath = resolve(releaseDir, zipName);

if (existsSync(zipPath)) {
  rmSync(zipPath, { force: true });
}

if (process.platform === 'win32') {
  // Use .NET ZipArchive with POSIX '/' separators so Edge/Chrome validators on Linux accept all nested paths.
  const psScript = [
    'Add-Type -AssemblyName System.IO.Compression',
    'Add-Type -AssemblyName System.IO.Compression.FileSystem',
    `$dist = [System.IO.Path]::GetFullPath(${JSON.stringify(distDir)})`,
    `$zipPath = [System.IO.Path]::GetFullPath(${JSON.stringify(zipPath)})`,
    '$archive = [System.IO.Compression.ZipFile]::Open($zipPath, [System.IO.Compression.ZipArchiveMode]::Create)',
    'try {',
    '  Get-ChildItem -Path $dist -Recurse -File | ForEach-Object {',
    '    $rel = $_.FullName.Substring($dist.Length + 1).Replace("\\", "/")',
    '    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $_.FullName, $rel, [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null',
    '  }',
    '} finally {',
    '  $archive.Dispose()',
    '}',
  ].join('; ');

  execFileSync('powershell', ['-NoProfile', '-Command', psScript], {
    stdio: 'inherit',
  });
} else {
  execFileSync('zip', ['-r', '-q', zipPath, '.'], {
    cwd: distDir,
    stdio: 'inherit',
  });
}

console.log(`✓ Packaged ${zipPath}`);
