# LChat Mini - flash firmware (+ LittleFS image when present) to the board
# Usage:  pwsh -File tools\flash.ps1              (default port COM3)
#         pwsh -File tools\flash.ps1 -Port COM7
# NOTE: flash mode MUST stay "dio" on this board/module. Flashing with "qio"
#       makes the ROM bootloader die at "ets_loader.c 78" and the board enters
#       a watchdog reset loop with no application log.
param(
    [string]$Port = "COM3",
    [int]$Baud = 921600,
    [string]$FlashMode = "dio",
    [string]$FlashFreq = "80m"
)

$ErrorActionPreference = "Stop"
$proj  = Split-Path -Parent $PSScriptRoot
$build = Join-Path $proj ".pio\build\lchat_mini"
$esptool = Join-Path $proj "..\.pio-core\packages\tool-esptoolpy\esptool.py"

# Pick a python that actually has esptool: the bare `python` on this machine may
# be a bundled interpreter without esptool/pyserial.
$cands = @(
    (Join-Path $env:LOCALAPPDATA "Programs\Python\Python311\python.exe"),
    (Join-Path $env:LOCALAPPDATA "Programs\Python\Python312\python.exe"),
    (Join-Path $env:LOCALAPPDATA "Programs\Python\Python310\python.exe")
)
$py = "python"
foreach ($c in $cands) {
    if (Test-Path -LiteralPath $c) {
        & $c -c "import esptool" 2>$null
        if ($LASTEXITCODE -eq 0) { $py = $c; break }
    }
}

$files = @(
    @{ addr = "0x0";      name = "bootloader.bin" },
    @{ addr = "0x8000";   name = "partitions.bin" },
    @{ addr = "0x10000";  name = "firmware.bin"   },
    @{ addr = "0x610000"; name = "littlefs.bin"   }   # fonts + pinyin dictionary
)

# littlefs.bin is produced by "platformio run -t buildfs" and a plain build deletes it.
# It only needs reflashing when fonts/dictionary changed, so treat it as optional.
if (-not (Test-Path -LiteralPath (Join-Path $build "littlefs.bin"))) {
    Write-Host "NOTE: littlefs.bin not found -> flashing app only (filesystem on the board is kept)."
    Write-Host "      To refresh fonts/dictionary: python -m platformio run -t buildfs , then rerun this script."
    $files = $files | Where-Object { $_.name -ne "littlefs.bin" }
}

foreach ($f in $files) {
    $p = Join-Path $build $f.name
    if (-not (Test-Path -LiteralPath $p)) { throw "missing build artifact: $p  (run: python -m platformio run)" }
}
if (-not (Test-Path -LiteralPath $esptool)) { throw "missing esptool: $esptool" }

$env:PYTHONIOENCODING = "utf-8"
$espArgs = @(
    "-u", $esptool, "--chip", "esp32s3", "-p", $Port, "-b", "$Baud",
    "write_flash", "-z", "--flash_mode", $FlashMode, "--flash_freq", $FlashFreq, "--flash_size", "16MB"
)
foreach ($f in $files) {
    $espArgs += $f.addr
    $espArgs += (Join-Path $build $f.name)
}

Write-Host ("FLASH " + $Port + " @" + $Baud + "  ->  " + $build + "   mode=" + $FlashMode + "/" + $FlashFreq)
& $py @espArgs
if ($LASTEXITCODE -ne 0) { throw "flash failed with exit code $LASTEXITCODE" }
Write-Host "FLASH OK. Board resets automatically; first boot shows the LChat Mini boot screen."
