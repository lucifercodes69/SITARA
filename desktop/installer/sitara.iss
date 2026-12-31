; SITARA installer (Inno Setup 6.6+). Build: ISCC /DAppVersion=x.y.z sitara.iss
#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#define App "..\release\win-unpacked"

[Setup]
AppId=SITARA-DESKTOP
AppName=SITARA
AppVersion={#AppVersion}
AppVerName=SITARA {#AppVersion}
AppPublisher=Ashish Mishra
DefaultDirName={autopf}\SITARA
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\release
OutputBaseFilename=SITARA-Setup-{#AppVersion}
SetupIconFile=..\sitara.ico
UninstallDisplayIcon={app}\SITARA.exe
Compression=lzma2/max
SolidCompression=yes
LZMAUseSeparateProcess=yes
WizardStyle=modern dark includetitlebar hidebevels
WizardBackColor=#000000
WizardSizePercent=120
DisableWelcomePage=no
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes

[Messages]
SetupWindowTitle=SITARA Setup - v{#AppVersion}
WelcomeLabel1=Welcome to SITARA
WelcomeLabel2=File and document tools that work on your own PC, without internet.%n%nClick Next to choose what to install.
WizardSelectComponents=Select Tools to Install
SelectComponentsDesc=Choose what to include in your SITARA installation.
SelectComponentsLabel2=
FinishedHeadingLabel=SITARA is ready
FinishedLabelNoIcons=SITARA has been installed on your computer.
FinishedLabel=SITARA has been installed on your computer.

[Types]
Name: "custom"; Description: "Custom"; Flags: iscustom

[Components]
Name: "core"; Description: "SITARA app, image tools and PDF page tools (required)"; Types: custom; Flags: fixed
Name: "pdf"; Description: "PDF compression and PDF to image"; Types: custom
Name: "pdf\ocr"; Description: "OCR: read text from scans (English, Hindi)"; Types: custom
Name: "office"; Description: "Office conversion: Word, Excel, PowerPoint"; Types: custom

[InstallDelete]
; Running setup again with a part unticked removes that part.
Type: filesandordirs; Name: "{app}\resources\engines"

[Files]
Source: "{#App}\*"; DestDir: "{app}"; Excludes: "\resources\engines\*"; Components: core; Flags: recursesubdirs ignoreversion
Source: "{#App}\resources\engines\qpdf\*"; DestDir: "{app}\resources\engines\qpdf"; Components: core; Flags: recursesubdirs ignoreversion
Source: "{#App}\resources\engines\gs\*"; DestDir: "{app}\resources\engines\gs"; Components: pdf; Flags: recursesubdirs ignoreversion
Source: "{#App}\resources\engines\tesseract\*"; DestDir: "{app}\resources\engines\tesseract"; Components: pdf\ocr; Flags: recursesubdirs ignoreversion
Source: "{#App}\resources\engines\libreoffice\*"; DestDir: "{app}\resources\engines\libreoffice"; Components: office; Flags: recursesubdirs ignoreversion
Source: "panel.bmp"; Flags: dontcopy

[Icons]
Name: "{autoprograms}\SITARA"; Filename: "{app}\SITARA.exe"
Name: "{autodesktop}\SITARA"; Filename: "{app}\SITARA.exe"

[Run]
Filename: "{app}\SITARA.exe"; Description: "Open SITARA"; Flags: nowait postinstall skipifsilent

[Code]
var
  Steps: array[0..3] of TNewStaticText;
  Names: array[0..3] of String;

procedure InitializeWizard;
var
  Side, I, Gap: Integer;
  Panel: TBitmapImage;
  Where: TNewStaticText;
begin
  { A side panel with the logo and the steps, on every page. }
  Side := ScaleX(200);
  WizardForm.ClientWidth := WizardForm.ClientWidth + Side;
  WizardForm.OuterNotebook.SetBounds(Side, WizardForm.OuterNotebook.Top,
    WizardForm.ClientWidth - Side, WizardForm.OuterNotebook.Height);
  WizardForm.Position := poScreenCenter;

  ExtractTemporaryFile('panel.bmp');
  Panel := TBitmapImage.Create(WizardForm);
  Panel.Parent := WizardForm;
  Panel.SetBounds(ScaleX(12), ScaleY(12), Side - ScaleX(24), (Side - ScaleX(24)) * 440 div 420);
  Panel.Stretch := True;
  Panel.Bitmap.LoadFromFile(ExpandConstant('{tmp}\panel.bmp'));

  Names[0] := '1.  Welcome';
  Names[1] := '2.  Choose tools';
  Names[2] := '3.  Installation';
  Names[3] := '4.  Complete';
  for I := 0 to 3 do
  begin
    Steps[I] := TNewStaticText.Create(WizardForm);
    Steps[I].Parent := WizardForm;
    Steps[I].Left := ScaleX(30);
    Steps[I].Top := Panel.Top + Panel.Height + ScaleY(22) + I * ScaleY(28);
  end;

  WizardForm.WizardBitmapImage.Visible := False;
  WizardForm.WizardBitmapImage2.Visible := False;
  WizardForm.WizardSmallBitmapImage.Visible := False;
  Gap := ScaleX(28);
  WizardForm.WelcomeLabel1.SetBounds(Gap, ScaleY(40), WizardForm.OuterNotebook.Width - 2 * Gap, WizardForm.WelcomeLabel1.Height);
  WizardForm.WelcomeLabel2.SetBounds(Gap, WizardForm.WelcomeLabel1.Top + WizardForm.WelcomeLabel1.Height + ScaleY(16),
    WizardForm.OuterNotebook.Width - 2 * Gap, WizardForm.WelcomeLabel2.Height);
  WizardForm.FinishedHeadingLabel.SetBounds(Gap, ScaleY(40), WizardForm.OuterNotebook.Width - 2 * Gap, WizardForm.FinishedHeadingLabel.Height);
  WizardForm.FinishedLabel.SetBounds(Gap, WizardForm.FinishedHeadingLabel.Top + WizardForm.FinishedHeadingLabel.Height + ScaleY(16),
    WizardForm.OuterNotebook.Width - 2 * Gap, ScaleY(60));
  WizardForm.RunList.Left := Gap;
  WizardForm.RunList.Width := WizardForm.OuterNotebook.Width - 2 * Gap;

  { Install location sits on the same page as the tool list. }
  WizardForm.TypesCombo.Visible := False;
  WizardForm.SelectComponentsLabel.Visible := False;
  WizardForm.ComponentsList.Top := 0;
  WizardForm.ComponentsList.Height := WizardForm.SelectComponentsPage.Height - ScaleY(96);

  Where := TNewStaticText.Create(WizardForm);
  Where.Parent := WizardForm.SelectComponentsPage;
  Where.Caption := 'Install location:';
  Where.SetBounds(0, WizardForm.ComponentsList.Height + ScaleY(10), ScaleX(200), ScaleY(18));

  WizardForm.DirBrowseButton.Parent := WizardForm.SelectComponentsPage;
  WizardForm.DirBrowseButton.SetBounds(WizardForm.SelectComponentsPage.Width - ScaleX(90),
    Where.Top + ScaleY(20), ScaleX(90), WizardForm.DirBrowseButton.Height);
  WizardForm.DirEdit.Parent := WizardForm.SelectComponentsPage;
  WizardForm.DirEdit.SetBounds(0, WizardForm.DirBrowseButton.Top,
    WizardForm.DirBrowseButton.Left - ScaleX(8), WizardForm.DirEdit.Height);
  WizardForm.ComponentsDiskSpaceLabel.Top := WizardForm.DirBrowseButton.Top + ScaleY(36);
end;

procedure CurPageChanged(CurPageID: Integer);
var
  I, Now: Integer;
begin
  Now := 0;
  if CurPageID = wpSelectComponents then
  begin
    Now := 1;
    WizardForm.NextButton.Caption := 'Install';
  end;
  if (CurPageID = wpPreparing) or (CurPageID = wpInstalling) then Now := 2;
  if CurPageID = wpFinished then Now := 3;
  for I := 0 to 3 do
  begin
    if I = Now then
    begin
      Steps[I].Font.Style := [fsBold];
      Steps[I].Font.Color := clWhite;
    end
    else
    begin
      Steps[I].Font.Style := [];
      Steps[I].Font.Color := $8A8A8A;
    end;
    Steps[I].Caption := Names[I];
  end;
end;
