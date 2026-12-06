Add-Type -AssemblyName System.Speech
try {
  $installed = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers()
  $chosen = $installed | Where-Object { $_.Culture.Name -eq 'zh-CN' } | Select-Object -First 1
  if ($null -eq $chosen) { $chosen = $installed | Select-Object -First 1 }
  if ($null -eq $chosen) { exit 2 }
  $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine($chosen)
  $engine.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))
  $engine.SetInputToDefaultAudioDevice()
  while ($true) {
    $result = $engine.Recognize([TimeSpan]::FromSeconds(10))
    if ($null -ne $result -and $result.Text) {
      [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
      [Console]::WriteLine('TEXT:' + $result.Text)
    }
  }
} catch {
  exit 1
}
