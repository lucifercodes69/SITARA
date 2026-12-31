# Walks through the installer and saves a picture of each page, so its look can be checked.
param([string]$Setup, [string]$Out)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
New-Item -ItemType Directory -Force $Out | Out-Null
$shell = New-Object -ComObject WScript.Shell
function Shot($name) {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $img = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($img)
  $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $img.Save((Join-Path $Out "$name.png")); $g.Dispose(); $img.Dispose()
}
function Press { [void]$shell.AppActivate('SITARA Setup'); Start-Sleep 1; [System.Windows.Forms.SendKeys]::SendWait('{ENTER}') }
Start-Process $Setup -ArgumentList '/CURRENTUSER'
# The large file takes a while to open; wait for the window itself.
for ($i = 0; $i -lt 90; $i++) { Start-Sleep 2; if (Get-Process | Where-Object MainWindowTitle -like 'SITARA Setup*') { break } }
Start-Sleep 5; Shot '1-welcome'
Press; Start-Sleep 4; Shot '2-tools'
Press; Start-Sleep 3; Shot '3-installing'
for ($i = 0; $i -lt 60; $i++) { Start-Sleep 5; if (Test-Path "$env:LOCALAPPDATA\Programs\SITARA\unins000.dat") { break } }
Start-Sleep 10; [void]$shell.AppActivate('SITARA Setup'); Start-Sleep 1; Shot '4-complete'
Get-Process SITARA-Setup* -ErrorAction SilentlyContinue | Stop-Process -Force
