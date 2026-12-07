import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { ARCHITECTURE_FILES } from './blueprints.ts';

interface ZipEntryInput {
  name: string;
  data: Buffer | string;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function getDosDateTime(date = new Date()): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getFullYear());
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);
  const dosTime = (hours << 11) | (minutes << 5) | seconds;
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;
  return { dosTime, dosDate };
}

export function createZipArchive(entries: ZipEntryInput[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;
  const { dosTime, dosDate } = getDosDateTime();

  for (const entry of entries) {
    const cleanName = entry.name.replace(/^\/+/, '');
    const nameBuf = Buffer.from(cleanName, 'utf8');
    const rawData = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data, 'utf8');
    const compressed = zlib.deflateRawSync(rawData, { level: 6 });
    const useDeflate = compressed.length < rawData.length;
    const payload = useDeflate ? compressed : rawData;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(rawData);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(rawData.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, payload);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(rawData.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

export function sanitizeOriginUrl(rawOrigin: string | undefined, fallbackHost?: string): string {
  const candidate = (rawOrigin || '').trim();
  if (candidate) {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Fall through to host fallback
    }
  }
  const safeHost = (fallbackHost || 'localhost:3000').replace(/[^a-zA-Z0-9.:-]/g, '');
  const proto = safeHost.startsWith('localhost') || safeHost.startsWith('127.') ? 'http' : 'https';
  return `${proto}://${safeHost}`;
}

function readPublicAsset(filename: string): Buffer | null {
  const fullPath = path.resolve(process.cwd(), 'public', filename);
  if (!fs.existsSync(fullPath)) return null;
  return fs.readFileSync(fullPath);
}

export function buildAndroidApkProjectZip(serverOrigin: string): Buffer {
  const safeOrigin = sanitizeOriginUrl(serverOrigin);
  const root = 'neha-ai-android-apk';
  const entries: ZipEntryInput[] = [];

  entries.push({
    name: `${root}/settings.gradle.kts`,
    data: `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "NehaAI"
include(":app")
`,
  });

  entries.push({
    name: `${root}/gradle.properties`,
    data: `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
kotlin.code.style=official
android.nonTransitiveRClass=true
`,
  });

  entries.push({
    name: `${root}/build.gradle.kts`,
    data: `plugins {
    id("com.android.application") version "8.5.2" apply false
    id("org.jetbrains.kotlin.android") version "1.9.24" apply false
}
`,
  });

  entries.push({
    name: `${root}/app/build.gradle.kts`,
    data: `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.neha.ai"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.neha.ai"
        minSdk = 24
        targetSdk = 34
        versionCode = 1
        versionName = "2.0.0"

        buildConfigField("String", "NEHA_API_URL", "\\"${safeOrigin}\\"")
        buildConfigField("String", "NEHA_TOKEN", "\\"\\"")
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.activity:activity-ktx:1.9.2")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("com.squareup.retrofit2:retrofit:2.11.0")
    implementation("com.squareup.retrofit2:converter-gson:2.11.0")
}
`,
  });

  entries.push({
    name: `${root}/app/proguard-rules.pro`,
    data: `# Keep Neha AI Retrofit models
-keep class com.neha.ai.** { *; }
`,
  });

  entries.push({
    name: `${root}/app/src/main/AndroidManifest.xml`,
    data: `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.RECORD_AUDIO" />
    <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />

    <application
        android:allowBackup="true"
        android:icon="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:roundIcon="@mipmap/ic_launcher"
        android:supportsRtl="true"
        android:usesCleartextTraffic="true"
        android:theme="@style/Theme.AppCompat.DayNight.NoActionBar">

        <activity
            android:name=".MainActivity"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`,
  });

  entries.push({
    name: `${root}/app/src/main/res/values/strings.xml`,
    data: `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">Neha AI</string>
</resources>
`,
  });

  const icon512 = readPublicAsset('pwa-512x512.png');
  const icon192 = readPublicAsset('pwa-192x192.png');
  if (icon512) {
    entries.push({
      name: `${root}/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png`,
      data: icon512,
    });
  }
  if (icon192) {
    entries.push({
      name: `${root}/app/src/main/res/mipmap-xhdpi/ic_launcher.png`,
      data: icon192,
    });
  }

  const androidFiles = ARCHITECTURE_FILES.filter((f) => f.group === 'Android');
  for (const file of androidFiles) {
    const baseName = path.basename(file.path);
    entries.push({
      name: `${root}/app/src/main/java/com/neha/ai/${baseName}`,
      data: file.code,
    });
  }

  let hostOnly = 'localhost';
  try {
    hostOnly = new URL(safeOrigin).host;
  } catch {
    hostOnly = 'localhost';
  }

  entries.push({
    name: `${root}/twa-manifest.json`,
    data: JSON.stringify(
      {
        packageId: 'com.neha.ai.twa',
        host: hostOnly,
        name: 'Neha AI',
        launcherName: 'Neha AI',
        display: 'standalone',
        themeColor: '#030B17',
        navigationColor: '#030B17',
        backgroundColor: '#030B17',
        enableNotifications: true,
        startUrl: '/',
        iconUrl: `${safeOrigin}/pwa-512x512.png`,
        maskableIconUrl: `${safeOrigin}/pwa-maskable-512x512.png`,
        webManifestUrl: `${safeOrigin}/manifest.webmanifest`,
      },
      null,
      2,
    ),
  });

  entries.push({
    name: `${root}/.github/workflows/build-apk.yml`,
    data: `name: Build Neha AI Android APK

on:
  workflow_dispatch:
  push:
    branches: [ main, master ]

jobs:
  build-apk:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: 17
      - uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: '8.7'
      - name: Generate Gradle Wrapper & Build Debug APK
        run: |
          gradle wrapper --gradle-version 8.7
          ./gradlew assembleDebug --no-daemon
      - name: Upload NehaAI-debug.apk
        uses: actions/upload-artifact@v4
        with:
          name: NehaAI-debug-apk
          path: app/build/outputs/apk/debug/*.apk
`,
  });

  entries.push({
    name: `${root}/BUILD_APK_README.md`,
    data: `# Neha AI — Android APK Build Package

Configured Server URL: ${safeOrigin}

## Option 1: Build APK with Android Studio
1. Extract this folder and open it in **Android Studio**.
2. Wait for Gradle sync to complete.
3. Click **Build -> Build Bundle(s) / APK(s) -> Build APK(s)**.
4. Your APK will be generated at \`app/build/outputs/apk/debug/app-debug.apk\`.

## Option 2: Build APK Automatically in GitHub Actions (No Local Android Studio Required)
1. Push this extracted folder to a GitHub repository.
2. Open the **Actions** tab and run **Build Neha AI Android APK**.
3. Download the compiled \`NehaAI-debug-apk\` artifact containing \`app-debug.apk\`.

## Option 3: Wrap the Live PWA into a Signed APK via Bubblewrap
\`\`\`bash
npm install -g @bubblewrap/cli
bubblewrap init --manifest=${safeOrigin}/manifest.webmanifest
bubblewrap build
\`\`\`
`,
  });

  return createZipArchive(entries);
}

export function buildWindowsAppProjectZip(serverOrigin: string): Buffer {
  const safeOrigin = sanitizeOriginUrl(serverOrigin);
  const root = 'neha-ai-windows-app';
  const entries: ZipEntryInput[] = [];

  const winFiles = ARCHITECTURE_FILES.filter((f) => f.group === 'Windows-PC');
  for (const file of winFiles) {
    const baseName = path.basename(file.path);
    entries.push({
      name: `${root}/${baseName}`,
      data: file.code,
    });
  }

  const ico = readPublicAsset('favicon.ico');
  if (ico) {
    entries.push({
      name: `${root}/neha-icon.ico`,
      data: ico,
    });
  }

  entries.push({
    name: `${root}/requirements.txt`,
    data: `pyttsx3>=2.90
requests>=2.31.0
SpeechRecognition>=3.10.4
websockets>=12.0
pyserial>=3.5
pyinstaller>=6.10.0
`,
  });

  entries.push({
    name: `${root}/Launch_Neha_AI_Desktop.bat`,
    data: [
      '@echo off',
      'title Neha AI Desktop Launcher',
      `set NEHA_URL=${safeOrigin}`,
      'if exist "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" (',
      '  start "" "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" --app=%NEHA_URL%',
      '  exit /b 0',
      ')',
      'if exist "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe" (',
      '  start "" "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe" --app=%NEHA_URL%',
      '  exit /b 0',
      ')',
      'if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" (',
      '  start "" "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" --app=%NEHA_URL%',
      '  exit /b 0',
      ')',
      'start "" "%NEHA_URL%"',
      '',
    ].join('\r\n'),
  });

  entries.push({
    name: `${root}/Create_Desktop_Shortcut.ps1`,
    data: `$WshShell = New-Object -ComObject WScript.Shell
$DesktopPath = [Environment]::GetFolderPath("Desktop")
$ShortcutPath = Join-Path $DesktopPath "Neha AI.lnk"
$Edge86 = "$env:ProgramFiles(x86)\\Microsoft\\Edge\\Application\\msedge.exe"
$Edge64 = "$env:ProgramFiles\\Microsoft\\Edge\\Application\\msedge.exe"
$Chrome = "$env:ProgramFiles\\Google\\Chrome\\Application\\chrome.exe"

$Target = if (Test-Path $Edge86) { $Edge86 } elseif (Test-Path $Edge64) { $Edge64 } elseif (Test-Path $Chrome) { $Chrome } else { "msedge.exe" }
$Shortcut = $WshShell.CreateShortcut($ShortcutPath)
$Shortcut.TargetPath = $Target
$Shortcut.Arguments = "--app=${safeOrigin}"
$IconFile = Join-Path $PSScriptRoot "neha-icon.ico"
if (Test-Path $IconFile) {
    $Shortcut.IconLocation = $IconFile
}
$Shortcut.WorkingDirectory = $PSScriptRoot
$Shortcut.Description = "Neha AI Cross-Platform Desktop Workspace"
$Shortcut.Save()
Write-Host "Created Desktop shortcut at $ShortcutPath"
`,
  });

  entries.push({
    name: `${root}/build_windows_exe.bat`,
    data: [
      '@echo off',
      'title Build NehaAI.exe for Windows',
      'echo Installing Python dependencies and PyInstaller...',
      'python -m pip install --upgrade pip',
      'pip install -r requirements.txt',
      `set NEHA_API_URL=${safeOrigin}`,
      'echo.',
      'echo Compiling NehaAI.exe (Native Voice + Desktop Client)...',
      'pyinstaller --noconfirm --onefile --name "NehaAI" --icon="neha-icon.ico" neha_win11_client.py',
      'echo.',
      'echo Build complete! Check dist\\NehaAI.exe',
      'pause',
      '',
    ].join('\r\n'),
  });

  entries.push({
    name: `${root}/.github/workflows/build-windows-exe.yml`,
    data: `name: Build NehaAI Windows EXE

on:
  workflow_dispatch:
  push:
    branches: [ main, master ]

jobs:
  build-exe:
    runs-on: windows-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: '3.11'
      - name: Install dependencies
        run: |
          python -m pip install --upgrade pip
          pip install -r requirements.txt
      - name: Build NehaAI.exe
        run: |
          pyinstaller --noconfirm --onefile --name "NehaAI" --icon="neha-icon.ico" neha_win11_client.py
      - name: Upload NehaAI.exe
        uses: actions/upload-artifact@v4
        with:
          name: NehaAI-windows-exe
          path: dist/NehaAI.exe
`,
  });

  entries.push({
    name: `${root}/BUILD_WINDOWS_README.md`,
    data: `# Neha AI — Windows 10/11 App & EXE Builder Package

Configured Server URL: ${safeOrigin}

## Option 1: Instant Windows Desktop App Window (Zero Compilation)
- Double-click **Launch_Neha_AI_Desktop.bat** to open Neha AI in its own standalone Windows app window.
- Or right-click **Create_Desktop_Shortcut.ps1** -> **Run with PowerShell** to pin **Neha AI** to your Windows Desktop.

## Option 2: Compile a Standalone \`NehaAI.exe\` Binary
1. Ensure Python 3.10+ is installed on Windows.
2. Double-click **build_windows_exe.bat**.
3. PyInstaller will compile \`dist\\NehaAI.exe\` using \`neha-icon.ico\`.
`,
  });

  return createZipArchive(entries);
}
